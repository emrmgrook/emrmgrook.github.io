# VERIFY.ps1 - checks an Archangel evidence package (Camera-Watch, Travel-Watch or Phone Watcher). Read-only: it changes nothing.
# It checks: 1) the signature on manifest.json, 2) every file's SHA-256 fingerprint, 3) the custody log chain, 4) SHA256SUMS.txt.
param([string]$Path = '')
if (-not $Path) { $Path = $PSScriptRoot }; if (-not $Path) { $Path = (Get-Location).Path }
$ok = $true; $notes = @()
function Say([string]$t, [string]$c = 'Gray') { Write-Host $t -ForegroundColor $c }
function Bad([string]$t) { $script:ok = $false; Say ('PROBLEM: ' + $t) 'Red' }
function Good([string]$t) { Say ('OK: ' + $t) 'Green' }
function B64u([string]$s) { $s = $s.Replace('-', '+').Replace('_', '/'); while ($s.Length % 4) { $s += '=' }; return [Convert]::FromBase64String($s) }
function ShaFile([string]$f) { return (Get-FileHash -LiteralPath $f -Algorithm SHA256).Hash.ToLowerInvariant() }
function ShaText([string]$s) { $h = [Security.Cryptography.SHA256]::Create(); return (($h.ComputeHash((New-Object Text.UTF8Encoding($false)).GetBytes($s)) | ForEach-Object { $_.ToString('x2') }) -join '') }
Say ('Checking the evidence package in: ' + $Path) 'Cyan'
$mf = Join-Path $Path 'manifest.json'
if (-not (Test-Path -LiteralPath $mf)) { Bad 'manifest.json is missing, so this is not a complete package.'; Say 'RESULT: PROBLEMS FOUND' 'Red'; exit 1 }
$bytes = [IO.File]::ReadAllBytes($mf); $m = [Text.Encoding]::UTF8.GetString($bytes).TrimStart([char]0xFEFF) | ConvertFrom-Json
Say ('Case: ' + $m.case.no + ' - ' + $m.case.title)
Say ('Made: ' + $m.made.at + ' by ' + $m.made.software + ' on ' + $m.made.device)
# 1 signature
try {
  $k = Get-Content -LiteralPath (Join-Path $Path 'public-key.jwk') -Raw | ConvertFrom-Json; $sig = [Convert]::FromBase64String(((Get-Content -LiteralPath (Join-Path $Path 'manifest.sig') -Raw).Trim()))
  $v = $false
  if ($k.kty -eq 'RSA') {
    $rsa = [Security.Cryptography.RSA]::Create(); $p = New-Object Security.Cryptography.RSAParameters; $p.Modulus = B64u $k.n; $p.Exponent = B64u $k.e; $rsa.ImportParameters($p)
    $v = $rsa.VerifyData($bytes, $sig, [Security.Cryptography.HashAlgorithmName]::SHA256, [Security.Cryptography.RSASignaturePadding]::Pkcs1)
  } elseif ($k.kty -eq 'EC') {
    $ep = New-Object Security.Cryptography.ECParameters; $ep.Curve = [Security.Cryptography.ECCurve+NamedCurves]::nistP256
    $q = New-Object Security.Cryptography.ECPoint; $q.X = B64u $k.x; $q.Y = B64u $k.y; $ep.Q = $q
    $ec = [Security.Cryptography.ECDsa]::Create($ep); $v = $ec.VerifyData($bytes, $sig, [Security.Cryptography.HashAlgorithmName]::SHA256)
  }
  $fp = ShaText ($k.kty + '|' + $(if ($k.kty -eq 'RSA') { $k.n } else { $k.x + '|' + $k.y }))
  if ($v) { Good ('the signature on manifest.json is valid (signing key fingerprint ' + $fp.Substring(0, 16) + '). The list of files and fingerprints has not been changed since it was signed.') } else { Bad 'the signature on manifest.json does NOT match. The manifest was changed after it was signed, or the key file is not the one that signed it.' }
} catch { Bad ('the signature could not be checked: ' + $_.Exception.Message) }
# 2 files
$n = 0; foreach ($f in @($m.files)) {
  $n++; $p = Join-Path $Path ($f.file -replace '/', [IO.Path]::DirectorySeparatorChar)
  if (-not (Test-Path -LiteralPath $p)) { Bad ($f.file + ' is missing.'); continue }
  $h = ShaFile $p
  if ($h -ne $f.sha256) { Bad ($f.file + ' has CHANGED: its fingerprint is ' + $h + ', the manifest says ' + $f.sha256 + '.') }
  elseif ($f.recorded_sha -and $f.recorded_sha -ne $h) { Bad ($f.file + ' does not match the fingerprint taken when it was recorded (' + $f.recorded_at + ').') }
}
if ($ok) { Good ([string]$n + ' file(s): every fingerprint matches the signed manifest' + $(if (@($m.files | Where-Object { $_.recorded_sha }).Count) { ', and ' + @($m.files | Where-Object { $_.recorded_sha }).Count + ' original(s) also match the fingerprint taken at the moment they were recorded' } else { '' }) + '.') }
# 3 custody chain
$cf = Join-Path $Path 'custody.jsonl'
if (Test-Path -LiteralPath $cf) {
  $prev = 'start'; $i = 0; $broken = $false; $first = $true
  foreach ($line in [IO.File]::ReadAllLines($cf)) {
    $line = $line.TrimStart([char]0xFEFF); if (-not $line.Trim()) { continue }; $i++; $c = $line | ConvertFrom-Json
    if ($first) { $prev = [string]$c.prev; $first = $false }
    $at = [regex]::Match($line, '"at":"([^"]*)"').Groups[1].Value
    $calc = ShaText (([string]$c.prev) + '|' + $c.n + '|' + $at + '|' + $c.action + '|' + $c.item + '|' + $c.sha256 + '|' + $c.detail + '|' + $c.device + '|' + $c.software)
    if ($c.prev -ne $prev -or $calc -ne $c.hash) { Bad ('custody log entry ' + $c.n + ' (' + $c.at + ') was changed or an entry before it was removed.'); $broken = $true; break }
    $prev = [string]$c.hash
  }
  if (-not $broken) { Good ('custody log: ' + [string]$i + ' entries, every entry is linked to the one before (no entry changed or removed).') }
} else { Say 'Note: no custody log in this package.' 'Yellow' }
# 4 SHA256SUMS.txt
$sf = Join-Path $Path 'SHA256SUMS.txt'
if (Test-Path -LiteralPath $sf) { $bad = 0; foreach ($l in [IO.File]::ReadAllLines($sf)) { if ($l -match '^([0-9a-f]{64})\s+(.+)$') { $p = Join-Path $Path ($Matches[2] -replace '/', [IO.Path]::DirectorySeparatorChar); if (-not (Test-Path -LiteralPath $p) -or (ShaFile $p) -ne $Matches[1]) { $bad++; Bad ($Matches[2] + ' does not match SHA256SUMS.txt.') } } }; if (-not $bad) { Good 'SHA256SUMS.txt matches every file it lists.' } }
Say ''
if ($ok) { Say 'RESULT: ALL CHECKS PASSED - the files are the same as when the package was made and signed.' 'Green'; exit 0 } else { Say 'RESULT: PROBLEMS FOUND - see the lines marked PROBLEM.' 'Red'; exit 1 }
