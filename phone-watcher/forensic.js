// Phone Watcher - police-ready evidence ON THIS PHONE.
// Every original picture and clip gets a SHA-256 fingerprint the moment it is saved, and a line in a custody log.
// The custody log is a chain (each line carries the fingerprint of the line before), so a changed or removed line shows.
// Ordinary watching stays ordinary until you mark an INCIDENT: then a case gathers every related event, picture, clip,
// plate read and possible match, locks them (never deleted), and makes a signed package with VERIFY files.
// Possible matches are hints, never an identification. Nothing is looked up anywhere.
import { idb } from './tg.js';
import { plateNear } from './ident.js';
import { makeZip } from './zip.js';
import { VERSION } from './rules.js';

const enc = new TextEncoder();
export const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
export async function sha256(data) { const buf = data instanceof Blob ? await data.arrayBuffer() : typeof data === 'string' ? enc.encode(data) : data; return hex(await crypto.subtle.digest('SHA-256', buf)); }
export const software = () => 'Phone Watcher ' + VERSION;
export function device() { const ua = navigator.userAgent; const m = ua.match(/\(([^)]+)\)/); return (m ? m[1] : ua).slice(0, 120); }
export function stamp(t = Date.now()) { const d = new Date(t), z = -d.getTimezoneOffset(), p = n => String(Math.floor(Math.abs(n))).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + 'T' + p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds()) + '.' + String(d.getMilliseconds()).padStart(3, '0') + (z >= 0 ? '+' : '-') + p(z / 60) + ':' + p(z % 60); }

// ---------- the clock: compared with the web host's clock (so the times hold up) ----------
export const clock = { offsetMs: null, checkedAt: '', source: 'web host clock' };
export async function checkClock(url = 'files.json') {
  try { const t0 = Date.now(); const r = await fetch(url, { method: 'HEAD', cache: 'no-store' }); const d = r.headers.get('date'); const t1 = Date.now();
    if (d) { clock.offsetMs = Math.round((t0 + t1) / 2 - Date.parse(d)); clock.checkedAt = stamp(); } } catch { }
  return clock;
}
export function clockText() { return clock.offsetMs === null ? 'phone clock (not compared yet)' : 'phone clock, ' + (Math.abs(clock.offsetMs) < 2000 ? 'within 2 s of' : Math.round(clock.offsetMs / 1000) + ' s different from') + ' the web host clock (checked ' + clock.checkedAt + ')'; }

// ---------- custody log ----------
let chain = Promise.resolve();
export function addCustody(action, item = '', sha = '', detail = '') {
  chain = chain.then(async () => {
    const all = await idb.all('custody'); const last = all[all.length - 1];
    const e = { n: (last ? last.n : 0) + 1, at: stamp(), action, item: String(item), sha256: sha, detail, device: device(), software: software(), prev: last ? last.hash : 'start' };
    e.hash = await sha256([e.prev, e.n, e.at, e.action, e.item, e.sha256, e.detail, e.device, e.software].join('|'));
    await idb.put('custody', e); return e;
  }).catch(() => null);
  return chain;
}
export async function checkCustody(list = null) {
  const all = list || await idb.all('custody'); let prev = all.length ? all[0].prev : 'start';
  for (const c of all) { const h = await sha256([c.prev, c.n, c.at, c.action, c.item, c.sha256, c.detail, c.device, c.software].join('|')); if (c.prev !== prev || h !== c.hash) return { ok: false, n: c.n }; prev = c.hash; }
  return { ok: true, n: all.length };
}

// ---------- originals and copies ----------
export async function saveMedia(kind, blob, ev, extra = {}) {
  const sha = await sha256(blob);
  const rec = { at: Date.now(), kind, mime: blob.type || 'application/octet-stream', blob, sha256: sha, bytes: blob.size, event: ev ? ev.id : null,
    role: extra.from ? 'derived' : 'original', from: extra.from || null, how: extra.how || '', meta: { ...(extra.meta || {}), device: device(), software: software(), clock: clockText(), saved: stamp() }, evidence: !!(ev && ev.evidence) };
  rec.id = await idb.put('media', rec);
  await addCustody(rec.role === 'original' ? 'recorded (original saved, fingerprint taken)' : 'copy made (' + extra.how + ')', kind + ' #' + rec.id, sha, (ev ? 'event #' + ev.id + ' ' : '') + rec.bytes + ' bytes');
  return rec;
}
export async function saveEvent(e, extra = {}) {
  const rec = { at: e.at || Date.now(), type: e.type, level: e.level, text: e.text, box: e.box || null, media: [], person: null, matches: [], plate: '', plateConf: 0, case: '', evidence: false, ...extra };
  rec.id = await idb.put('events', rec); return rec;
}
export async function updateEvent(id, fn) { const e = await idb.get('events', id); if (!e) return null; fn(e); await idb.put('events', e); return e; }

// ---------- signing key (made once on this phone; the private part can't be taken out of the browser) ----------
export async function signKey() {
  let k = await idb.get('keys', 'sign');
  if (!k) { k = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']); await idb.put('keys', k, 'sign'); const j = await publicJwk(k); await addCustody('signing key created on this phone', 'public-key.jwk', await sha256('EC|' + j.x + '|' + j.y), 'ECDSA P-256'); }
  return k;
}
export async function publicJwk(k) { k = k || await signKey(); const j = await crypto.subtle.exportKey('jwk', k.publicKey); return { kty: 'EC', crv: 'P-256', x: j.x, y: j.y, use: 'sig' }; }
export async function keyFingerprint() { const j = await publicJwk(); return (await sha256('EC|' + j.x + '|' + j.y)).slice(0, 16); }

// ---------- search: by time, type, words, plate or case ----------
import { TYPES, typeOf, parseWhen } from './search-core.js';
export { TYPES, typeOf, parseWhen };
export async function search({ from = null, to = null, type = '', words = '', caseNo = '' } = {}) {
  let ev = await idb.all('events'); const w = (words || '').toLowerCase().trim();
  const cm = (caseNo || (w.match(/\b(case|incident)\s+([\w-]+)/) || [])[2] || '').toUpperCase();
  if (cm) { const c = (await idb.all('cases')).find(x => x.no === cm || x.no.endsWith('-' + cm.padStart(2, '0')) || String(x.id) === cm); return c ? ev.filter(e => c.events.includes(e.id)) : []; }
  if (from) ev = ev.filter(e => e.at >= +from); if (to) ev = ev.filter(e => e.at <= +to);
  const ty = type || typeOf(w);
  if (ty === 'plate') { const p = (w.match(/\b([a-z0-9]{4,8})\b(?!.*\b[a-z0-9]{4,8}\b)/i) || [])[1]; ev = ev.filter(e => e.plate && (!p || /^(plate|plates|cars?)$/i.test(p) || plateNear(e.plate, p.toUpperCase()))); }
  else if (ty && TYPES[ty]) ev = ev.filter(e => TYPES[ty].includes(e.type));
  return ev.sort((a, b) => b.at - a.at);
}

// ---------- cases ----------
export async function openCase(eventId, title, notes = '', minutes = 30) {
  const all = await idb.all('events'), cases = await idb.all('cases'); const e0 = all.find(e => e.id === eventId); if (!e0) return null;
  const d = new Date(e0.at), ymd = d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');
  const no = 'PW-' + ymd + '-' + String(cases.filter(c => c.no.startsWith('PW-' + ymd)).length + 1).padStart(2, '0');
  const from = e0.at - minutes * 60000, to = e0.at + minutes * 60000; const why = {};
  for (const e of all) if (e.at >= from && e.at <= to) why[e.id] = 'in the time of the incident';
  const seed = all.filter(e => why[e.id]);
  for (const s of seed) {
    if (s.plate) for (const e of all) if (!why[e.id] && e.plate && plateNear(e.plate, s.plate) && Math.abs(e.at - s.at) < 90 * 86400000) why[e.id] = 'same number plate ' + s.plate + ' (a plate read, check it)';
    if (s.person) for (const e of all) if (!why[e.id] && e.person && (s.matches.includes(e.person) || (e.matches || []).includes(s.person))) why[e.id] = 'possibly the same person (a hint, not an identification)';
  }
  const ids = Object.keys(why).map(Number);
  const c = { no, title: title || 'Incident ' + d.toLocaleString(), notes, opened: stamp(), from: stamp(from), to: stamp(to), events: ids, why, exported: '' };
  c.id = await idb.put('cases', c);
  for (const id of ids) { const e = await updateEvent(id, x => { x.evidence = true; x.case = x.case ? x.case + ',' + no : no; }); if (e) for (const m of e.media) { const r = await idb.get('media', m); if (r) { r.evidence = true; await idb.put('media', r); } } }
  for (const s of ['people', 'plates']) for (const r of await idb.all(s)) if (ids.some(i => all.find(e => e.id === i && (e.person === r.id || e.plateId === r.id)))) { r.evidence = true; await idb.put(s, r); }
  await addCustody('case opened', no, '', c.title + '; ' + ids.length + ' event(s) locked as evidence (' + seed.length + ' in the time, ' + (ids.length - seed.length) + ' related)');
  return c;
}

// ---------- the signed police package (a .zip made on the phone) ----------
const ext = m => m.includes('mp4') ? 'mp4' : m.includes('webm') ? 'webm' : m.includes('png') ? 'png' : 'jpg';
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
export async function exportCase(caseId, opts = {}) {
  const c = await idb.get('cases', caseId); if (!c) throw new Error('no such case');
  const events = (await idb.all('events')).filter(e => c.events.includes(e.id)).sort((a, b) => a.at - b.at);
  const files = [], out = [], names = {};
  for (const e of events) for (const mid of e.media) {
    const m = await idb.get('media', mid); if (!m || names[mid]) continue;
    const t = new Date(m.at).toISOString().replace(/[:T]/g, '-').slice(0, 19);
    const name = (m.role === 'original' ? 'originals/' : 'derived/') + t + '_' + m.kind.replace(/\W+/g, '-') + '_' + m.id + '.' + ext(m.mime); names[mid] = name;
    const now = await sha256(m.blob);
    files.push({ file: name, sha256: now, bytes: m.bytes, role: m.role, kind: m.kind, time: stamp(m.at), event: e.id, recorded_sha: m.role === 'original' ? m.sha256 : '', recorded_at: m.role === 'original' ? m.meta.saved : '', made_from: m.from ? 'media #' + m.from : '', how: m.how, device: m.meta.device, camera: m.meta.camera || '', clock: m.meta.clock, meta: m.meta });
    out.push({ name, data: m.blob }); await addCustody('copied into case ' + c.no, name, now, now === m.sha256 ? 'same fingerprint as when saved ' + m.meta.saved : 'DIFFERENT from the fingerprint when saved');
  }
  const kf = await keyFingerprint();
  const made = { at: stamp(), by: opts.owner || '', software: software(), device: device(), timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, clock: clockText(), key_fingerprint: kf };
  const rows = events.map((e, i) => ({ n: i + 1, time: stamp(e.at), what: e.text, why_in_case: c.why[e.id], plate: e.plate, plate_conf: e.plateConf, hints: e.hints || '', picture: (e.media.map(id => names[id]).filter(n => n && /\.(jpg|png)$/.test(n))[0]) || '' }));
  const handover = opts.handover || '';
  const summary = summaryHtml(c, rows, made, files, handover, opts.place || '');
  const text = ['INCIDENT REPORT - CASE ' + c.no, '', c.title, c.notes ? 'Notes: ' + c.notes : '', 'Place: ' + (opts.place || ''), 'Time: ' + c.from + ' to ' + c.to, 'Prepared ' + made.at + ' with ' + made.software + ' on ' + made.device, 'Clock: ' + made.clock, '', 'TIMELINE',
    ...rows.map(r => r.n + '. ' + r.time + ': ' + r.what + (r.plate ? ' Plate read ' + r.plate + ' (' + Math.round(r.plate_conf * 100) + '% sure).' : '') + ' In this case because: ' + r.why_in_case), '', 'Possible matches are hints made by software, not an identification of anyone.', 'Every file has a SHA-256 fingerprint in manifest.json, which is digitally signed. Open VERIFY.html (or run VERIFY.bat on Windows) to check.'].join('\r\n');
  const reports = [{ name: 'SUMMARY.html', data: new Blob([summary], { type: 'text/html' }) }, { name: 'SUMMARY-English.txt', data: new Blob(['\uFEFF' + text], { type: 'text/plain' }) }];
  if (handover) reports.push({ name: 'HANDOVER.txt', data: new Blob([handover], { type: 'text/plain' }) });
  if ((c.notes_log || []).length) reports.push({ name: 'NOTES.txt', data: new Blob(['\uFEFFEXAMINER NOTES - CASE ' + c.no + '\r\n\r\n' + c.notes_log.map(n => n.at + '  ' + n.text + '\r\n    (fingerprint ' + n.sha256 + ')').join('\r\n')], { type: 'text/plain' }) });
  reports.push({ name: 'METADATA.txt', data: new Blob(['\uFEFF' + metadataText(c, files)], { type: 'text/plain' }) });
  if (c.analysis) {
    reports.push({ name: 'ANALYSIS.html', data: new Blob([analysisHtml(c, files)], { type: 'text/html' }) });
    const rows = ['clip,seconds_into_clip,recorded_time,frame_sha256_320x240,look_hash']; for (const [mid, list] of Object.entries(c.analysis.frames || {})) for (const f of list) rows.push(mid + ',' + f.t + ',' + f.wall + ',' + f.sha + ',' + f.dhash);
    reports.push({ name: 'FRAMES.csv', data: new Blob([rows.join('\r\n')], { type: 'text/csv' }) });
  }
  reports.push({ name: 'HANDOVER-FORM.html', data: new Blob([handoverForm(c, made, files)], { type: 'text/html' }) });
  for (const r of reports) files.push({ file: r.name, sha256: await sha256(r.data), bytes: r.data.size, role: 'report', kind: 'report' });
  await addCustody('case package made for ' + c.no, c.no, '', files.length + ' file(s); signed with key ' + kf);
  const manifest = { format: 'archangel-evidence-1', case: { no: c.no, title: c.title, notes: c.notes, opened: c.opened, from: c.from, to: c.to, place: opts.place || '' }, made, files, events: rows,
    note: 'Originals are exactly as saved on the phone (fingerprint taken at that moment). Derived copies are marked pictures or crops made from the originals. Possible matches are software hints, not identification.' };
  const mb = enc.encode(JSON.stringify(manifest, null, 1)); const k = await signKey();
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, k.privateKey, mb));
  const custody = (await idb.all('custody')).map(x => JSON.stringify({ n: x.n, at: x.at, action: x.action, item: x.item, sha256: x.sha256, detail: x.detail, device: x.device, software: x.software, prev: x.prev, hash: x.hash })).join('\n') + '\n';
  const all = [...out, ...reports, { name: 'manifest.json', data: mb }, { name: 'manifest.sig', data: enc.encode(btoa(String.fromCharCode(...sig))) }, { name: 'public-key.jwk', data: enc.encode(JSON.stringify(await publicJwk(k))) }, { name: 'custody.jsonl', data: enc.encode(custody) }, ...(opts.tools || [])];
  const sums = []; for (const f of all) sums.push((await sha256(f.data)) + '  ' + f.name);
  all.push({ name: 'SHA256SUMS.txt', data: enc.encode(sums.join('\n') + '\n') });
  const zip = await makeZip(all.map(f => ({ name: 'Evidence_' + c.no + '/' + f.name, data: f.data })));
  const zipSha = await sha256(zip);
  await addCustody('zip made for ' + c.no, 'Evidence_' + c.no + '.zip', zipSha, '');
  c.exported = stamp(); await idb.put('cases', c);
  return { zip, name: 'Evidence_' + c.no + '.zip', sha: zipSha, files: files.length, originals: files.filter(f => f.role === 'original').length };
}
function analysisHtml(c, files) {
  const a = c.analysis, pics = files.filter(f => /route picture|error-level map|frame still/.test(f.kind));
  return '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Analysis ' + esc(c.no) + '</title><style>body{font-family:Arial,sans-serif;margin:24px;color:#111}h1{font-size:21px}h2{font-size:16px;margin-top:20px}td,th{border:1px solid #999;padding:5px;font-size:12px;vertical-align:top}table{border-collapse:collapse;width:100%}img{max-width:320px}.box{border:1px solid #c00;padding:8px}</style></head><body>' +
    '<h1>Forensic analysis - case ' + esc(c.no) + '</h1><p>Run ' + esc(a.at) + ' on the phone with Phone Watcher. Methods: routes from the recorded positions; height compared with a marked door of known height; speed along a marked stretch of known length; error level analysis (picture saved again at 90%, difference shown); copy-move search (repeated patches); picture file details; frame fingerprints (SHA-256 of each decoded frame at 320x240 and a look-alike hash); gaps between clips.</p>' +
    '<div class="box">Heights and speeds are ESTIMATES with the ranges shown. Photo checks are signs to look into, not proof. Possible matches are hints, not identification.</div>' +
    '<h2>What happened, in order</h2><p>' + a.lines.map(esc).join('<br>') + '</p>' +
    (a.heights.length ? '<h2>Height estimates</h2><table><tr><th>Event</th><th>Estimate</th><th>Range</th><th>How sure</th><th>Note</th></tr>' + a.heights.map(h => '<tr><td>' + h.event + '</td><td>' + h.metres + ' m</td><td>' + h.low + ' to ' + h.high + ' m</td><td>' + esc(h.sure) + '</td><td>' + esc(h.note) + '</td></tr>').join('') + '</table>' : '') +
    (a.speeds.length ? '<h2>Speed estimates</h2><table><tr><th>Event</th><th>Estimate</th><th>Range</th><th>Note</th></tr>' + a.speeds.map(s => '<tr><td>' + s.event + '</td><td>' + s.kmh + ' km/h</td><td>' + s.low + ' to ' + s.high + ' km/h</td><td>' + esc(s.note) + '</td></tr>').join('') + '</table>' : '') +
    '<h2>Picture checks</h2><table><tr><th>Picture</th><th>Result</th></tr>' + a.checks.map(p => '<tr><td>#' + p.media + '</td><td>' + esc(p.text) + '</td></tr>').join('') + '</table>' +
    '<h2>Clips</h2><p>' + esc(a.gaps.text) + '<br>Every frame\'s fingerprint and recorded time is in FRAMES.csv.</p>' +
    (pics.length ? '<h2>Pictures made by the analysis (copies; the originals are unchanged)</h2>' + pics.map(f => '<p>' + esc(f.kind) + ' - ' + esc(f.how) + '<br><img src="' + esc(f.file) + '"></p>').join('') : '') + '</body></html>';
}
function metadataText(c, files) {
  return ['FILE DETAILS - CASE ' + c.no, 'One block per file: what it is, when and how it was made, and its SHA-256 fingerprint.', ''].concat(files.map(f => [f.file, '  kind: ' + f.kind + ' (' + f.role + ')', '  bytes: ' + f.bytes, '  SHA-256: ' + f.sha256,
    f.recorded_sha ? '  fingerprint when saved: ' + f.recorded_sha + ' at ' + f.recorded_at : '', f.made_from ? '  made from: ' + f.made_from + ' - ' + f.how : '', f.camera ? '  camera: ' + f.camera : '', f.device ? '  device: ' + f.device : '', f.clock ? '  clock: ' + f.clock : '', f.time ? '  time: ' + f.time : '',
    f.meta && f.meta.start ? '  recording from ' + f.meta.start + ' to ' + f.meta.end + ' (' + f.meta.seconds + ' s, ' + f.meta.format + ', ' + f.meta.width + 'x' + f.meta.height + (f.meta.fps ? ', ' + f.meta.fps + ' frames a second' : '') + ')' : ''].filter(Boolean).join('\r\n'))).join('\r\n\r\n');
}
function handoverForm(c, made, files) {
  const line = '<td style="height:28px"></td>';
  return '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Hand-over form ' + esc(c.no) + '</title><style>body{font-family:Arial,sans-serif;margin:24px}table{border-collapse:collapse;width:100%}td,th{border:1px solid #444;padding:6px;font-size:13px;text-align:left}</style></head><body>' +
    '<h1 style="font-size:20px">Evidence hand-over (chain of custody) - case ' + esc(c.no) + '</h1><p>' + esc(c.title) + '<br>Package made ' + esc(made.at) + ' with ' + esc(made.software) + '. Signing key fingerprint ' + esc(made.key_fingerprint) + '. ' + files.filter(f => f.role === 'original').length + ' original file(s).</p>' +
    '<p>Fingerprint of the .zip or folder (from the VERIFY result or the custody log): ________________________________</p>' +
    '<table><tr><th>Date and time</th><th>Released by (name, signature)</th><th>Received by (name, police station, badge or ID, signature)</th><th>What was handed over (USB stick, folder, zip)</th><th>Purpose / reference number</th></tr>' + ('<tr>' + line.repeat(5) + '</tr>').repeat(5) + '</table>' +
    '<p style="font-size:12px">Print this page (or save it as PDF), fill one row each time the evidence changes hands, and keep a copy. The original recording device is kept unchanged by the owner.</p></body></html>';
}
function summaryHtml(c, rows, made, files, handover, place) {
  return '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Case ' + esc(c.no) + '</title><style>body{font-family:Arial,sans-serif;margin:24px;color:#111}h1{font-size:22px}h2{font-size:17px;margin-top:22px}table{border-collapse:collapse;width:100%}td,th{border:1px solid #999;padding:6px;font-size:12px;vertical-align:top}img{max-width:240px;max-height:180px}.s{color:#444;font-size:11px}.box{border:1px solid #c00;padding:8px;margin:10px 0}</style></head><body>' +
    '<h1>Incident report - case ' + esc(c.no) + '</h1><p><b>' + esc(c.title) + '</b><br>' + (c.notes ? 'Owner\'s notes: ' + esc(c.notes) + '<br>' : '') + 'Place: ' + esc(place) + '<br>Time of the incident: ' + esc(c.from) + ' to ' + esc(c.to) + '<br>Prepared: ' + esc(made.at) + ' with ' + esc(made.software) + ' on ' + esc(made.device) + '<br>Clock: ' + esc(made.clock) + ' (time zone ' + esc(made.timezone) + ')</p>' +
    '<div class="box">Possible matches in this report (face, build, clothes, number plate) are HINTS made by software. They are NOT an identification of anyone. The recordings are the record.</div>' +
    '<h2>Timeline</h2><table><tr><th>#</th><th>Time</th><th>What was recorded and why it was flagged</th><th>Why it is in this case</th><th>Picture</th></tr>' +
    rows.map(r => '<tr><td>' + r.n + '</td><td>' + esc(r.time) + '</td><td>' + esc(r.what) + (r.plate ? '<div class="s">Plate read: ' + esc(r.plate) + ' (' + Math.round(r.plate_conf * 100) + '% sure, a software read)</div>' : '') + (r.hints ? '<div class="s">' + esc(r.hints).replace(/\n/g, '<br>') + '</div>' : '') + '</td><td>' + esc(r.why_in_case) + '</td><td>' + (r.picture ? '<img src="' + esc(r.picture) + '">' : '') + '</td></tr>').join('') +
    '</table><h2>Files</h2><table><tr><th>File</th><th>Kind</th><th>SHA-256 fingerprint</th><th>Same as when saved?</th></tr>' +
    files.filter(f => f.role !== 'report').map(f => '<tr><td>' + esc(f.file) + '</td><td>' + esc(f.kind) + (f.role === 'derived' ? '<div class="s">Copy made from ' + esc(f.made_from) + ': ' + esc(f.how) + '</div>' : '') + '</td><td style="font-family:monospace;font-size:10px">' + esc(f.sha256) + '</td><td>' + (f.role === 'original' ? (f.recorded_sha === f.sha256 ? 'Yes, saved ' + esc(f.recorded_at) : 'DIFFERENT') : '') + '</td></tr>').join('') +
    '</table><h2>How to check this package</h2><p>Open VERIFY.html in a browser and choose this folder, or run VERIFY.bat on Windows. It checks the digital signature on manifest.json (signing key fingerprint ' + esc(made.key_fingerprint) + '), the fingerprint of every file, the custody log chain (custody.jsonl) and SHA256SUMS.txt.</p>' +
    (handover ? '<h2>Handing it over</h2><p class="s">' + esc(handover).replace(/\r?\n/g, '<br>') + '</p>' : '') + '</body></html>';
}

// ---------- keep the phone from filling up: oldest ordinary clips go first; evidence is never deleted ----------
export async function keepRoom(maxShare = 0.6) {
  try {
    const est = navigator.storage && navigator.storage.estimate ? await navigator.storage.estimate() : null; if (!est || !est.quota) return 0;
    if (est.usage < est.quota * maxShare) return 0;
    let n = 0; for (const m of (await idb.all('media')).filter(x => !x.evidence && x.kind === 'video').sort((a, b) => a.at - b.at).slice(0, 20)) { await idb.del('media', m.id); await addCustody('deleted (phone storage full, not evidence)', m.kind + ' #' + m.id, m.sha256, ''); n++; }
    return n;
  } catch { return 0; }
}
