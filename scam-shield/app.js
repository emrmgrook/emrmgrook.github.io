// app.js - Scam-Shield (Archangel lab): the phone web app. Learn, check, defend, help, report. All on the phone, no login.
import { makeZip } from './zip.js';
const VERSION = '1.0.0', D = window.SS_DATA, C = window.ScamCore, $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const nowIso = () => new Date().toISOString(), tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
$('ver').textContent = 'v' + VERSION;
const desk = document.documentElement.classList.contains('desk'); $('deskBtn').textContent = desk ? 'Phone view' : 'Desktop view';
$('deskBtn').onclick = () => { localStorage.setItem('ss.desk', desk ? '0' : '1'); location.reload(); };
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
$('oneRule').innerHTML = '<b>The one rule.</b> If someone contacts YOU and makes you afraid or rushed about money, stop. Hang up or don\'t reply. Check it yourself on a number or app you already have. That ends almost every scam.';

// saved store
const dbP = new Promise((ok, no) => { const r = indexedDB.open('scamshield', 1); r.onupgradeneeded = () => r.result.createObjectStore('items', { keyPath: 'id', autoIncrement: true }); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const tx = async m => (await dbP).transaction('items', m).objectStore('items');
const req = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
async function sha256(s) { const b = s instanceof Blob ? await s.arrayBuffer() : new TextEncoder().encode(String(s)); const h = new Uint8Array(await crypto.subtle.digest('SHA-256', b)); let o = ''; for (const x of h) o += (x < 16 ? '0' : '') + x.toString(16); return o; }
async function save(kind, note, data, type = 'text/plain') { const blob = data instanceof Blob ? data : new Blob([data], { type }); const h = await sha256(blob); return req((await tx('readwrite')).add({ kind, note, when: nowIso(), tz, blob, type, sha256: h })); }
function toast(t) { const d = document.createElement('div'); d.textContent = t; d.style.cssText = 'position:fixed;left:50%;bottom:30px;transform:translateX(-50%);background:#2f7cf6;color:#fff;padding:10px 16px;border-radius:20px;z-index:9'; document.body.appendChild(d); setTimeout(() => d.remove(), 1800); }

// tabs
document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => { document.querySelectorAll('#tabs button').forEach(x => x.classList.toggle('on', x === b)); document.querySelectorAll('.tab').forEach(t => t.classList.toggle('on', t.id === b.dataset.t)); if (b.dataset.t === 'saved') listSaved(); if (b.dataset.t === 'home') dash(); });

// dashboard
async function dash() { const all = await req((await tx('readonly')).getAll()), q = JSON.parse(localStorage.getItem('ss.quiz') || 'null');
  const groups = [
    ['CHECK SOMETHING', 'g-check', [['brain','Scam Brain','Paste anything, it names the scam'],['check','Check a message','A text or email'],['shop','Shop check','Is this shop real?'],['email','Email forensics','Who really sent it'],['calls','Call check','What a number is']]],
    ['PROTECT YOURSELF', 'g-protect', [['protect','Protect me','Hide your IP and device'],['shield','Shield phone','Lock it down'],['exposure','What they took','Lock-down list']]],
    ['TRACE & REPORT', 'g-trace', [['investigate','Investigate','Trace their accounts & sites'],['call','On a call','What to do right now'],['report','Report','Scamwatch, IDCARE, bank']]],
    ['LEARN', 'g-learn', [['guide','Quick guide','What do I do?'],['learn','Learn', D.course.length + ' scam types'],['quiz','Practice', q ? q.right + '/' + q.of + ' last time' : 'Test yourself'],['victim','Help someone','Walk them through it']]],
    ['KEEP', 'g-report', [['community','Community','Warn your family'],['saved','Saved', all.length + ' saved']]]
  ];
  let html = '';
  for (const [head, cls, items] of groups) { html += '<div class="ghead">' + head + '</div>'; html += items.map(([t,n,s]) => '<button class="gtile ' + cls + '" data-go="' + t + '"><b>' + esc(n) + '</b><span>' + esc(s) + '</span></button>').join(''); }
  $('homeGrid').innerHTML = html;
  $('homeGrid').querySelectorAll('.gtile').forEach(t => t.onclick = () => document.querySelector('#tabs button[data-t=' + t.dataset.go + ']').click());
}
dash();

// Home hero buttons
$('heroLink').onclick = () => document.querySelector('#tabs button[data-t=shop]').click();
$('heroGuide').onclick = () => document.querySelector('#tabs button[data-t=guide]').click();

// Protect me tab
$('ipBtn').onclick = async () => { $('ipOut').innerHTML = '<div class="item">Checking...</div>'; try { const r = await fetch('https://api.ipify.org?format=json', { cache: 'no-store' }); const j = await r.json(); $('ipOut').innerHTML = '<div class="item ok"><b>Your current public IP: ' + esc(j.ip) + '</b><br><span class="small">If your VPN is ON, this is the VPN\'s IP, not your home one, so you\'re masked. If it looks like your home IP, turn your VPN on and check again.</span></div>'; } catch (e) { $('ipOut').innerHTML = '<div class="item check">Could not check (need internet). Turn your VPN on, then try again.</div>'; } };
$('protShield').onclick = () => document.querySelector('#tabs button[data-t=shield]').click();
const PN_CC = [['+61','Australia'],['+1','USA/Canada'],['+44','United Kingdom'],['+91','India'],['+234','Nigeria'],['+233','Ghana'],['+92','Pakistan'],['+63','Philippines'],['+62','Indonesia'],['+86','China'],['+7','Russia/Kazakhstan'],['+380','Ukraine'],['+27','South Africa'],['+971','UAE'],['+60','Malaysia'],['+64','New Zealand'],['+353','Ireland'],['+49','Germany']];
const PN_AU = { '02':'NSW/ACT','03':'VIC/TAS','07':'QLD','08':'SA/WA/NT','04':'mobile (Australia-wide)' };
$('pnGo').onclick = () => { let n = ($('pnNum').value || '').replace(/[^\d+]/g,''); if (!n) return; if (n[0] !== '+') { if (n[0] === '0') n = '+61' + n.slice(1); } const hit = PN_CC.filter(c => n.startsWith(c[0])).sort((a,b)=>b[0].length-a[0].length)[0];
  let out = hit ? 'Country: <b>' + esc(hit[1]) + '</b> (' + hit[0] + ')' : 'Country: unknown dialing code for ' + esc(n);
  if (hit && hit[0] === '+61') { const area = '0' + n.slice(3,4); if (PN_AU[area]) out += '<br>State/type: ' + PN_AU[area]; }
  $('pnOut').innerHTML = '<div class="item ' + (hit ? 'ok' : 'check') + '">' + out + '<br><span class="small">A number can be spoofed, so this is where the code says it is, not proof. A live call\'s true number is carrier-and-police only.</span></div>'; };

// Check
let lastCheck = null;
$('chkGo').onclick = () => { const text = $('chkIn').value.trim(); if (!text) return; const r = C.check(text, { sender: $('chkSender').value.trim() }); lastCheck = { text, sender: $('chkSender').value.trim(), r };
  $('chkOut').innerHTML = '<div class="item ' + r.level + '"><b>' + esc(r.verdict) + '</b></div>' + (r.hits.length ? '<p class="small">Why:</p>' + r.hits.map(h => '<div class="item ' + (h.w >= 4 ? 'high' : h.w >= 2 ? 'check' : 'low') + '">' + esc(h.why) + (h.link ? '<br><span class="small">' + esc(h.link) + '</span>' : '') + '</div>').join('') : '') + '<p class="small">A clean result is not a promise. If anyone is rushing you about money, slow down and check on a number you already have.</p><button id="chkSave2">Save this</button>';
  $('chkSave2').onclick = $('chkSave').onclick; };
$('chkSave').onclick = async () => { if (!lastCheck) return toast('Check something first'); await save('message', lastCheck.r.level + ' (' + lastCheck.r.score + '): ' + lastCheck.text.slice(0, 60), JSON.stringify(lastCheck, null, 1), 'application/json'); toast('Saved'); };

// Learn
$('learnBox').innerHTML = D.course.map(c => '<details><summary>' + esc(c.title) + '</summary><p class="small">' + esc(c.hook) + '</p><p><b>How it works:</b> ' + esc(c.how) + '</p><p><b>Warning signs:</b></p><ul>' + c.flags.map(f => '<li>' + esc(f) + '</li>').join('') + '</ul><p><b>What to do:</b></p><ul>' + c.stop.map(f => '<li>' + esc(f) + '</li>').join('') + '</ul></details>').join('');

// On a call
$('callBox').innerHTML = '<ol class="big">' +
  ['<b>Don\'t act while they\'re talking.</b> Scams need speed. Nothing they say is so urgent you can\'t hang up and check.',
   '<b>Say "I\'ll call you back."</b> A real bank, telco or agency is always fine with this. A scammer will push hard not to let you.',
   '<b>Hang up and call back the number YOU know</b> (the back of your card, the official website, your last bill). Use another phone if you can: scammers can stay on the line after you think you hung up.',
   '<b>Never install an app they ask for</b> (AnyDesk, TeamViewer, Quick Assist) and never read out a code that was texted to you.',
   '<b>Never "move money to a safe account".</b> There is no such thing. That account is theirs.',
   '<b>If you want to waste their time (legal here):</b> you may keep them talking and record the call, since you\'re part of it. Don\'t follow any instruction, don\'t install anything, don\'t give real details. Note the number, names, accounts and what they say, then report it.'
  ].map(s => '<li>' + s + '</li>').join('') + '</ol>';
$('decide').innerHTML = '<p><b>Did they contact you first?</b> If yes, treat it as a scam until you prove otherwise.</p><p><b>Is there fear or a deadline?</b> That\'s the tell. Slow it down.</p><p><b>Do they want a payment, a code, remote access, or your login?</b> Stop. No real organisation needs those from a call they made to you.</p><p><b>Still unsure?</b> Hang up, wait, and check on a number or app you already have. You lose nothing by calling back.</p>';

// Practice quiz
let qi = 0, qans = [];
function renderQuiz() {
  if (qi >= D.quiz.length) { const g = C.gradeQuiz(qans, D.quiz); localStorage.setItem('ss.quiz', JSON.stringify({ right: g.right, of: g.of }));
    $('quizBox').innerHTML = '<div class="item ' + (g.pass ? 'ok' : 'check') + '"><b>' + g.right + ' out of ' + g.of + '.</b> ' + (g.pass ? 'Sharp eye.' : 'Worth another go: the ones you missed are the ones that catch people.') + '</div>' + g.rows.map((r, i) => '<div class="item ' + (r.ok ? 'ok' : 'high') + '">' + (i + 1) + '. you said ' + (r.your ? 'scam' : 'safe') + ', it was ' + (r.correct ? 'scam' : 'safe') + '. ' + esc(r.why) + '</div>').join(''); return; }
  const q = D.quiz[qi]; $('quizBox').innerHTML = '<div class="card"><p class="small">' + (qi + 1) + ' of ' + D.quiz.length + '</p><p>' + esc(q.text) + '</p><div class="row"><button id="qScam" class="go">Scam</button><button id="qSafe">Safe</button></div></div><div id="qWhy"></div>';
  const pick = v => { qans[qi] = v; const ok = v === q.scam; $('qWhy').innerHTML = '<div class="item ' + (ok ? 'ok' : 'high') + '">' + (ok ? 'Right. ' : 'Actually ' + (q.scam ? 'a scam. ' : 'safe. ')) + esc(q.why) + '</div><button id="qNext" class="go">Next</button>'; $('qNext').onclick = () => { qi++; renderQuiz(); }; };
  $('qScam').onclick = () => pick(true); $('qSafe').onclick = () => pick(false);
}
renderQuiz(); $('quizReset').onclick = () => { qi = 0; qans = []; renderQuiz(); $('quizOut').innerHTML = ''; };

// Help someone
$('vConsent').innerHTML = '<b>First:</b> ' + esc(D.victim.consent);
$('victimBox').innerHTML = '<ol class="big">' + D.victim.steps.map(s => '<li><b>' + esc(s[0]) + '</b><br>' + esc(s[1]) + '</li>').join('') + '</ol>';

// Report
const contacts = arr => arr.map(c => '<div class="item"><b>' + esc(c[0]) + '</b><br>' + (c[2] ? '<a href="' + c[2] + '" style="color:#7fb2ff">' + esc(c[1]) + '</a>' : esc(c[1])) + '</div>').join('');
$('reportBox').innerHTML = contacts(D.report);
let rpText = '';
$('rpGo').onclick = () => { const L = ['SCAM REPORT', '', 'Date: ' + new Date().toLocaleString() + ' (' + tz + ')', '', 'What happened:', $('rpStory').value || '[in your own words]'];
  if (lastCheck) { L.push('', 'The message / call:', lastCheck.text, '', 'Warning signs found: ' + lastCheck.r.hits.map(h => h.why).join('; ')); }
  L.push('', 'Money lost: [amount, or none]', 'Paid by: [card / transfer / gift card / crypto / none]', 'Their number / email / account: [if known]', '', 'Reported to: Scamwatch, my bank' + (/\bID|licence|passport|medicare\b/i.test($('rpStory').value) ? ', IDCARE' : ''));
  rpText = L.join('\r\n'); $('rpOut').textContent = rpText; };
$('rpShare').onclick = async () => { if (!rpText) $('rpGo').click(); try { await navigator.share({ text: rpText, title: 'Scam report' }); } catch (e) { try { await navigator.clipboard.writeText(rpText); toast('Copied'); } catch (e2) { } } };

// One-tap report to the public / official record
function rpPrefill() { if (lastCheck && !$('rpMsg').value) $('rpMsg').value = lastCheck.text || ''; }
$('rpSms').onclick = () => { rpPrefill(); const num = ($('rpNum').value || '').trim(), msg = ($('rpMsg').value || '').trim();
  const body = (num ? 'Scam text from ' + num + ':\n' : 'Scam text:\n') + (msg || '[paste the message]');
  $('rpRepOut').innerHTML = '<div class="item ok">Opening Messages to <b>7226</b> (Australia\'s official scam-SMS line), filled in. Just hit send. If it doesn\'t open, make a new text to <b>7226</b> yourself and paste the scam text.</div>';
  location.href = 'sms:7226&body=' + encodeURIComponent(body); };
$('rpSw').onclick = () => { $('rpRepOut').innerHTML = '<div class="item ok">Opening the Scamwatch report form. Fill in what you can - you don\'t need their real name.</div>'; window.open('https://www.scamwatch.gov.au/report-a-scam', '_blank'); };
$('rpCyber').onclick = () => { $('rpRepOut').innerHTML = '<div class="item ok">Opening ReportCyber, the police cybercrime report. Use this if you lost money or gave details - it goes to law enforcement.</div>'; window.open('https://www.cyber.gov.au/report', '_blank'); };
$('rpFb').onclick = () => { $('rpRepOut').innerHTML = '<div class="item ok">If the scam is on Facebook or Instagram, tap the <b>...</b> on the message, post or profile and choose <b>Report</b> &gt; Scam or fraud. This opens Meta\'s help if you need it.</div>'; window.open('https://www.facebook.com/help/', '_blank'); };
$('rpPub').onclick = () => { const num = ($('rpNum').value || '').trim(); if (!num) { $('rpRepOut').innerHTML = '<div class="item check">Type the number first, then this shows what others have reported about it.</div>'; return; }
  $('rpRepOut').innerHTML = '<div class="item ok">Opening public reports for ' + esc(num) + '. If people have flagged it, you\'ll see it here, and you can add your report.</div>';
  window.open('https://www.google.com/search?q=' + encodeURIComponent('"' + num + '" scam OR spam'), '_blank'); };

$('rpTgGo').onclick = () => { let h = ($('rpTg').value || '').trim().replace(/^@/, '').replace(/^https?:\/\/t\.me\//i, ''); if (!h) { $('rpRepOut').innerHTML = '<div class="item check">Type the Telegram handle first (the @name they gave you).</div>'; return; }
  $('rpRepOut').innerHTML = '<div class="item ok">Opening Telegram to <b>@' + esc(h) + '</b>. In Telegram, tap the name at the top, then the ... menu, then <b>Report</b> &gt; Scam. You can also forward their messages to <b>@notoscam</b>.</div>';
  window.open('https://t.me/' + encodeURIComponent(h), '_blank'); };

// jump from a Scam Brain result straight to the report block, carrying the message + any handle/number
function goReport(text) { const t = text || '';
  if (!$('rpMsg').value) $('rpMsg').value = t;
  const tg = (t.match(/@([A-Za-z0-9_]{4,})/) || [])[0]; if (tg && !$('rpTg').value) $('rpTg').value = tg;
  const ph = (t.match(/\+?\d[\d ]{7,}\d/) || [])[0]; if (ph && !$('rpNum').value) $('rpNum').value = ph.trim();
  document.querySelector('#tabs button[data-t=report]').click(); window.scrollTo(0, 0); }


// Community + flyer (simple PDF)
$('commBox').innerHTML = D.community.map(c => '<div class="item"><b>' + esc(c[0]) + '</b><br>' + esc(c[1]) + '</div>').join('');
function flyerPdf() {
  const enc = new TextEncoder(), W = 595, H = 842, M = 48; let y = H - 60, ops = ['BT /F2 22 Tf ' + M + ' ' + y + ' Td (Stay Scam-Safe) Tj ET']; y -= 34;
  const line = (s, sz, b) => { const words = s.split(' '); let ln = ''; const flush = () => { if (ln) { ops.push('BT /' + (b ? 'F2' : 'F1') + ' ' + sz + ' Tf ' + M + ' ' + y + ' Td (' + ln.replace(/[()\\]/g, '\\$&').replace(/[^\x20-\x7e]/g, '?') + ') Tj ET'); y -= sz + 5; ln = ''; } };
    words.forEach(w => { if ((ln + ' ' + w).length > (sz > 12 ? 48 : 62)) flush(); ln = (ln + ' ' + w).trim(); }); flush(); };
  D.community.forEach(c => { y -= 6; line(c[0], 14, true); line(c[1], 11, false); });
  y -= 10; line('Report: scamwatch.gov.au   IDCARE 1800 595 160   Your bank (card back)   000 if it is happening now', 11, true);
  const content = enc.encode(ops.join('\n')), objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + W + ' ' + H + '] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>'];
  const parts = [enc.encode('%PDF-1.4\n')]; let len = parts[0].length; const xref = [];
  objs.forEach((o, i) => { xref.push(len); const p = enc.encode((i + 1) + ' 0 obj\n' + o + '\nendobj\n'); parts.push(p); len += p.length; });
  xref.push(len); const c6 = [enc.encode('6 0 obj\n<< /Length ' + content.length + ' >>\nstream\n'), content, enc.encode('\nendstream\nendobj\n')]; c6.forEach(p => { parts.push(p); len += p.length; });
  const x = 'xref\n0 7\n0000000000 65535 f \n' + xref.map(o => ('000000000' + o).slice(-10) + ' 00000 n \n').join('') + 'trailer\n<< /Size 7 /Root 1 0 R >>\nstartxref\n' + len + '\n%%EOF'; parts.push(enc.encode(x));
  let tot = 0; parts.forEach(p => tot += p.length); const all = new Uint8Array(tot); let o = 0; parts.forEach(p => { all.set(p, o); o += p.length; }); return new Blob([all], { type: 'application/pdf' });
}
$('commFlyer').onclick = async () => { const pdf = flyerPdf(), f = new File([pdf], 'Stay-Scam-Safe.pdf', { type: 'application/pdf' }); if (navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f], title: 'Stay Scam-Safe' }); return; } catch (e) { } } const a = document.createElement('a'); a.href = URL.createObjectURL(pdf); a.download = f.name; a.click(); };


// Investigate
const INV = window.ScamInv;
$('expBox').innerHTML = INV.EXPOSURE.map(e => '<div class="item"><b>' + esc(e[0]) + '</b> ' + (e[2] ? '<a href="' + e[2] + '" style="color:#7fb2ff">' + esc(e[1]) + '</a>' : esc(e[1])) + '<br><span class="small">' + esc(e[3]) + '</span></div>').join('');
let lastCase = null;
async function rdap(u) { try { const r = await fetch(u, { headers: { Accept: 'application/rdap+json' } }); if (!r.ok) throw 0; return await r.json(); } catch (e) { return null; } }
function owner(j) { if (!j) return null; let reg = '', country = j.country || '', abuse = '';
  (function walk(es){ (es||[]).forEach(e=>{ const roles=(e.roles||[]).join(','); const v=e.vcardArray&&e.vcardArray[1]||[]; let fn=''; v.forEach(x=>{ if(x[0]==='fn')fn=x[3]; if(x[0]==='email'&&roles.includes('abuse'))abuse=x[3]; }); if(/registrar/.test(roles))reg=fn; walk(e.entities); }); })(j.entities);
  return { name: j.name || reg || (j.handle||''), country: country, abuse: abuse, range: j.startAddress ? j.startAddress+' - '+j.endAddress : '' }; }
$('invGo').onclick = async () => {
  const text = $('invIn').value.trim(); if (!text) return; const ind = INV.extract(text), chk = C.check(text, { sender: ind.from || ind.returnPath }), pb = INV.playbook(ind, chk.hits);
  lastCase = { when: nowIso(), ind, score: chk.score, playbook: pb, traces: [] };
  const rows = [['Emails', ind.emails], ['Phone numbers', ind.phones], ['Websites', ind.domains], ['Server addresses', ind.ips], ['Bank (BSB/account)', ind.bsb.concat(ind.iban)], ['Crypto wallets', ind.btc.concat(ind.eth)], ['Remote apps asked for', ind.apps], ['Payment they wanted', ind.pay]].filter(r => r[1].length);
  $('invOut').innerHTML = '<div class="item ' + chk.level + '"><b>' + esc(chk.verdict) + '</b></div>' +
    '<h2 style="font-size:16px">What they used</h2>' + (rows.length ? rows.map(r => '<div class="item"><b>' + esc(r[0]) + ':</b> ' + r[1].map(esc).join(', ') + '</div>').join('') : '<p class="small">No numbers, accounts or links found. Paste more (the full email source helps).</p>') +
    '<h2 style="font-size:16px">Their playbook</h2>' + pb.map(p => '<div class="item check"><b>' + esc(p.k) + ':</b> ' + esc(p.v) + '</div>').join('') +
    '<h2 style="font-size:16px">Who is behind it (public records)</h2><div id="invTrace"><p class="small">Looking up ' + INV.targets(ind).length + ' address(es)...</p></div><button id="invSave2">Save case</button>';
  $('invSave2').onclick = () => $('invSave').onclick();
  const tgs = INV.targets(ind), tr = $('invTrace'); if (!tgs.length) { tr.innerHTML = '<p class="small">No website or server address to trace. Report the phone number and account to the police and your bank.</p>'; return; }
  let html = '';
  for (const t of tgs.slice(0, 6)) {
    const isIp = /^\d+\.\d+\.\d+\.\d+$/.test(t); let o = owner(await rdap(isIp ? 'https://rdap.org/ip/' + t : 'https://rdap.org/domain/' + t));
    if (!isIp && (!o || !o.name)) { const d = await rdap('https://cloudflare-dns.com/dns-query?name=' + encodeURIComponent(t) + '&type=A').catch(() => null); }
    lastCase.traces.push({ t, o });
    html += '<div class="item">' + esc(t) + ': ' + (o ? (esc(o.name || 'owner hidden') + (o.country ? ', ' + esc(o.country) : '') + (o.abuse ? '<br><span class="small">report to: ' + esc(o.abuse) + '</span>' : '') + (o.range ? '<br><span class="small">' + esc(o.range) + '</span>' : '')) : 'could not look up now (try again online)') + '</div>';
    tr.innerHTML = html;
  }
  tr.innerHTML = html + '<p class="small">The owner is often hidden behind a privacy service. The police and the registrar (the "report to" address) can get the real account. That is the legal way to the person.</p>';
};
$('invSave').onclick = async () => { if (!lastCase) return toast('Investigate something first'); await save('case', 'scam case: ' + lastCase.playbook.map(p => p.k).join(', ').slice(0, 60), JSON.stringify(lastCase, null, 1), 'application/json'); toast('Case saved'); };


// Call check
const CALL = window.ScamCall;
let trusted = JSON.parse(localStorage.getItem('ss.trusted') || '[]');
function drawTrusted() { $('trustedList').innerHTML = trusted.length ? trusted.map((t, i) => '<div class="item"><b>' + esc(t.name) + '</b>: ' + esc(t.number) + ' <button data-del="' + i + '">remove</button></div>').join('') : '<p class="small">No trusted numbers yet.</p>';
  $('trustedList').querySelectorAll('[data-del]').forEach(b => b.onclick = () => { trusted.splice(+b.dataset.del, 1); localStorage.setItem('ss.trusted', JSON.stringify(trusted)); drawTrusted(); }); }
drawTrusted();

// Unknown / private call wizard
const uka = {};
function drawUk() {
  $('ukCard').innerHTML = CALL.QUESTIONS.map(q => '<div class="q"><div>' + esc(q.q) + '</div><div class="row"><button data-uk="' + q.id + '" data-v="yes" class="' + (uka[q.id] === true ? 'on' : '') + '">Yes</button><button data-uk="' + q.id + '" data-v="no" class="' + (uka[q.id] === false ? 'on' : '') + '">No</button></div></div>').join('') + '<div id="ukOut"></div>';
  $('ukCard').querySelectorAll('[data-uk]').forEach(b => b.onclick = () => { uka[b.dataset.uk] = b.dataset.v === 'yes'; drawUk(); showUk(); });
  showUk();
}
function showUk() { if (!Object.keys(uka).length) return; const r = CALL.unknownCall(uka), lvl = r.risk >= 99 ? 'high' : r.risk >= 3 ? 'high' : r.risk >= 1 ? 'check' : 'ok';
  $('ukOut').innerHTML = '<div class="item ' + lvl + '"><b>' + esc(r.verdict) + '</b></div>' + r.reasons.map(x => '<div class="item ' + lvl + '">' + esc(x) + '</div>').join('') + '<div class="item"><b>Safe next step:</b> ' + esc(r.advice) + '</div>'; }
$('vmTip').innerHTML = '<b>Turn on Live Voicemail</b> (Settings &gt; Apps &gt; Phone &gt; Live Voicemail). When you don\'t answer, you see the message written out on your screen as they speak, so you read who it is in real time and pick up if it\'s genuine. This is how you handle a private number you can\'t call back: you read what they say instead. Real callers leave a message; most scammers hang up.';
drawUk();

$('tAdd').onclick = () => { const name = $('tName').value.trim(), number = $('tNum').value.trim(); if (!name || !number) return toast('Name and number'); trusted.push({ name, number }); localStorage.setItem('ss.trusted', JSON.stringify(trusted)); $('tName').value = ''; $('tNum').value = ''; drawTrusted(); };
$('silenceTip').innerHTML = 'iPhone\'s "Silence Unknown Callers" silences every number that is NOT in your Contacts (or one you recently called). That is why a hospital or the police went silent: they were not saved. Fix: save the real numbers in Contacts (and in your trusted list below), then they ring through and only un-saved numbers go quiet. Settings &gt; Apps &gt; Phone &gt; Silence Unknown Callers.';
// Nuisance-call log + ACMA complaint
let ncLog = JSON.parse(localStorage.getItem('ss.nclog') || '[]');
function drawNc() { $('ncList').innerHTML = ncLog.length ? ncLog.map((c, i) => '<div class="item">' + esc(c.date) + ' - ' + esc(c.number || 'withheld') + (c.company ? ', ' + esc(c.company) : '') + (c.about ? ', ' + esc(c.about) : '') + (c.askedStop ? ' (asked to stop)' : '') + ' <button data-ncdel="' + i + '">remove</button></div>').join('') : '<p class="small">No calls logged yet.</p>';
  $('ncList').querySelectorAll('[data-ncdel]').forEach(b => b.onclick = () => { ncLog.splice(+b.dataset.ncdel, 1); localStorage.setItem('ss.nclog', JSON.stringify(ncLog)); drawNc(); }); }
drawNc();
$('ncAdd').onclick = () => { const c = { date: new Date().toISOString().slice(0, 10), number: $('ncNum').value.trim(), company: $('ncCo').value.trim(), about: $('ncAbout').value.trim(), askedStop: $('ncStop').checked }; ncLog.push(c); localStorage.setItem('ss.nclog', JSON.stringify(ncLog)); $('ncNum').value = ''; $('ncCo').value = ''; $('ncAbout').value = ''; $('ncStop').checked = false; drawNc(); toast('Logged'); };
$('ncBuild').onclick = async () => { if (!ncLog.length) return toast('Log at least one call first'); const name = localStorage.getItem('ss.rpName') || ''; const t = CALL.acmaComplaint(ncLog, { name, since: 'over 30 days' });
  $('ncOut').style.display = 'block'; $('ncOut').textContent = t; await save('complaint', 'ACMA complaint, ' + ncLog.length + ' call(s)', t); toast('Complaint built and saved'); try { await navigator.share({ text: t, title: 'ACMA complaint' }); } catch (e) { } };
const sd = D.sales;
$('salesCard').innerHTML = '<b>How to know one:</b><ul>' + sd.recognise.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul><b>How to end it:</b><ul>' + sd.stop.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul><b>Cut them off for good:</b>' + sd.tools.map(t => '<div class="item">' + esc(t[0]) + ' - ' + (t[2] ? '<a href="' + t[2] + '" style="color:#7fb2ff">' + esc(t[1]) + '</a>' : esc(t[1])) + '<br><span class="small">' + esc(t[3]) + '</span></div>').join('');
$('spoofCard').innerHTML = 'Scammers can make your phone DISPLAY any number, often a local one close to yours ("neighbour spoofing"). That shown number is usually a real stranger\'s, so calling a missed one back reaches an innocent person who never called you. No app can reveal the true number behind a spoofed call - only the phone carrier can, for the police. So: don\'t call unknown missed numbers back; report scam calls to your telco and Scamwatch; and judge a call by what they ask for, not by the number shown.';
let lastCall = null;
$('callGo').onclick = () => { const raw = $('callNum').value.trim(); if (!raw) return; const j = CALL.judge(raw, trusted, { voicemail: $('ctxVm').checked || undefined, expecting: $('ctxExp').checked || undefined, askedMoney: $('ctxMoney').checked || undefined }); lastCall = { raw, j };
  const lvl = j.verdict === 'likely scam' ? 'high' : j.verdict === 'be careful' ? 'check' : j.verdict === 'genuine' || j.verdict === 'likely genuine' ? 'ok' : 'low';
  $('callOut').innerHTML = '<div class="item ' + lvl + '"><b>' + esc(j.label) + ' - ' + esc(j.verdict) + '</b></div>' + j.reasons.map(r => '<div class="item ' + lvl + '">' + esc(r) + '</div>').join('') + '<div class="item"><b>What to do:</b> ' + esc(j.advice) + '</div>'; };
$('callAdd').onclick = () => { const raw = $('callNum').value.trim(); if (!raw) return toast('Enter a number'); const name = prompt('Save this number as (name):'); if (name) { trusted.push({ name, number: raw }); localStorage.setItem('ss.trusted', JSON.stringify(trusted)); drawTrusted(); toast('Saved. Add it to Contacts too.'); } };


// Email forensics


// Optional learned data shipped by the lab department (keeps app standalone if absent)
(async function loadLearned() {
  try { const r = await fetch('data/brain_extra.json', { cache: 'no-store' }); if (r.ok) { const j = await r.json(); if (window.ScamBrain && j) window.ScamBrain.applyExtra(j); } } catch (e) {}
  try { const r2 = await fetch('data/blocklist.json', { cache: 'no-store' }); if (r2.ok) { const j2 = await r2.json(); if (window.ScamShop && j2) window.ScamShop.setBlocklist(j2.domains || j2); } } catch (e) {}
})();

// Scam Brain (front door)
const BRAIN = window.ScamBrain;
let brainSeen = JSON.parse(localStorage.getItem('ss.brainSeen') || '{}');
let lastBrain = null;
function brainRender(r) {
  const conf = r.family ? (r.confidence === 'high' ? 'high' : r.confidence === 'likely' ? 'check' : 'low') : 'check';
  let h = '<div class="item ' + conf + '"><b>' + esc(r.verdict) + '</b></div>';
  h += '<div class="item"><b>Stage:</b> ' + esc(r.stage.label) + '</div>';
  if (r.family) {
    h += '<div class="item"><b>The trick:</b> ' + esc(r.family.tactic) + '</div>';
    h += '<div class="item high"><b>What to do:</b><ul>' + r.plan.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul></div>';
    h += '<div class="item"><b>Say this:</b> "' + esc(r.family.exit.replace(/^Say: ?"?|"$/g, '')) + '"</div>';
    h += '<div class="item"><b>Grab as evidence:</b> ' + esc(r.family.grab.join('; ')) + '</div>';
    if (r.also && r.also.length) h += '<p class="small">Could also be: ' + esc(r.also.join(', ')) + '.</p>';
  } else {
    h += '<div class="item check"><ul>' + r.plan.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul></div>';
  }
  if (r.extracted) {
    const ex = r.extracted, bits = [];
    ['emails','phones','accounts','bsb','crypto','domains','ips','urls'].forEach(k => { if (ex[k] && ex[k].length) bits.push(ex[k].length + ' ' + k); });
    if (bits.length) h += '<p class="small">Collected from it: ' + esc(bits.join(', ')) + '. Open Investigate to trace them.</p>';
  }
  h += '<div class="row"><button id="brRep" class="go">Report this scam</button></div>';
  return h;
}
$('brGo').onclick = () => { const t = $('brIn').value; if (!t.trim()) return; const r = BRAIN.analyse(t, { seen: brainSeen }); lastBrain = r; $('brOut').innerHTML = brainRender(r); const rb = $('brRep'); if (rb) rb.onclick = () => goReport($('brIn').value); };
$('brLog').onclick = () => { if (!lastBrain) return toast('Check something first'); if (lastBrain.family) { brainSeen = BRAIN.learn(brainSeen, lastBrain.family.id); localStorage.setItem('ss.brainSeen', JSON.stringify(brainSeen)); } save('scam', 'scam brain: ' + (lastBrain.family ? lastBrain.family.name : 'unclassified'), $('brIn').value, 'text/plain'); toast('Logged - the brain will know this type next time'); };


// Shop check
const SHOP = window.ScamShop;
let lastShop = null;
async function rdapAge(reg) {
  try {
    const r = await fetch('https://rdap.org/domain/' + encodeURIComponent(reg), { headers: { 'accept': 'application/rdap+json' } });
    if (!r.ok) return null;
    const j = await r.json();
    const ev = (j.events || []).find(e => /registration/i.test(e.eventAction));
    return ev ? ev.eventDate : null;
  } catch (e) { return null; }
}
$('shGo').onclick = async () => {
  const url = $('shUrl').value.trim(); if (!url) return;
  $('shOut').innerHTML = '<div class="item">Checking the address...</div>';
  const uf = SHOP.urlFlags(url);
  let age = { w: 0, why: '', days: null };
  if (uf.ok && uf.reg && navigator.onLine) { $('shOut').innerHTML = '<div class="item">Looking up how old ' + esc(uf.reg) + ' is...</div>'; const iso = await rdapAge(uf.reg); age = SHOP.ageVerdict(iso); }
  const r = SHOP.shopCheck(url, $('shPage').value, age); lastShop = r;
  $('shOut').innerHTML = '<div class="item ' + r.verdict.level + '"><b>' + esc(r.verdict.text) + '</b></div>' +
    '<div class="item"><b>Site:</b> ' + esc(r.reg || '-') + (r.ageDays != null ? '  <b>Age:</b> ' + r.ageDays + ' days' : (navigator.onLine ? '  <b>Age:</b> not found' : '  (connect to the internet to look up the age)')) + '</div>' +
    (r.flags.length ? r.flags.map(x => '<div class="item ' + (x.w >= 3 ? 'high' : x.w >= 1 ? 'check' : 'ok') + '">' + esc(x.why) + '</div>').join('') : '<div class="item ok">No red flags in the address or page.</div>') +
    '<p class="small">Trace where it is registered in the Investigate tab (paste ' + esc(r.reg || 'the domain') + ').</p>';
};
$('shSave').onclick = () => { if (!lastShop) return toast('Check a shop first'); save('shop', 'shop check: ' + lastShop.reg + ' - ' + lastShop.verdict.text, JSON.stringify(lastShop, null, 1), 'application/json'); toast('Saved'); };
const gotSel = {};
$('shGot').innerHTML = Object.keys(SHOP.GOT).map(k => '<label class="q" style="display:block"><input type="checkbox" data-got="' + k + '" style="width:auto"> ' + esc(SHOP.GOT[k].label) + '</label>').join('');
$('shGot').querySelectorAll('[data-got]').forEach(b => b.onclick = () => { gotSel[b.dataset.got] = b.checked; });
$('shGotGo').onclick = () => { const sel = Object.keys(gotSel).filter(k => gotSel[k]); const g = SHOP.dataGot(sel);
  $('shGotOut').innerHTML = g.items.length ? '<div class="item ' + (g.items.some(i=>i.urgent)?'check':'ok') + '"><b>' + esc(g.head) + '</b></div>' + g.items.map(it => '<div class="item ' + (it.urgent ? 'high' : 'ok') + '"><b>' + esc(it.label) + (it.urgent ? ' (urgent)' : '') + '</b><ul>' + it.say.map(l => '<li>' + esc(l) + '</li>').join('') + '</ul></div>').join('') : '<p class="small">Tick what you did on the site.</p>'; };

const FX = window.ScamFx;
let lastEm = null;
$('emGo').onclick = () => { const text = $('emIn').value; if (!text.trim()) return; const r = FX.analyseEmail(text); lastEm = r;
  const lvl = r.risk >= 4 ? 'high' : r.risk >= 2 ? 'check' : /checks out/.test(r.verdict) ? 'ok' : 'low';
  $('emOut').innerHTML = '<div class="item ' + lvl + '"><b>' + esc(r.verdict) + '</b></div>' +
    '<div class="item"><b>From:</b> ' + esc(r.from || '-') + '<br><b>Really sent by server:</b> ' + esc(r.originIp || 'not shown') + '<br><b>SPF:</b> ' + esc(r.auth.spf || '-') + '  <b>DKIM:</b> ' + esc(r.auth.dkim || '-') + '  <b>DMARC:</b> ' + esc(r.auth.dmarc || '-') + '</div>' +
    r.flags.map(x => '<div class="item ' + (x.w >= 3 ? 'high' : x.w >= 1 ? 'check' : 'ok') + '">' + esc(x.why) + '</div>').join('') +
    (r.originIp ? '<p class="small">Trace that server address in Investigate to see the host and country.</p>' : '');
};
$('emSave').onclick = () => { if (!lastEm) return toast('Check an email first'); save('email', 'email forensics: ' + lastEm.verdict, JSON.stringify(lastEm, null, 1), 'application/json'); toast('Saved'); };
// Shield phone
const shieldDone = JSON.parse(localStorage.getItem('ss.shield') || '{}');
function drawShield() { const sc = FX.hardenScore(shieldDone);
  $('shieldOut').innerHTML = '<div class="item ' + (sc.done === sc.of ? 'ok' : 'check') + '"><b>' + esc(sc.text) + '</b></div>';
  $('shieldList').innerHTML = FX.HARDEN.map(h => '<div class="q"><label class="small"><input type="checkbox" data-sh="' + h.id + '" ' + (shieldDone[h.id] ? 'checked' : '') + ' style="width:auto"> <b>' + esc(h.t) + '</b></label><div class="small">' + esc(h.why) + '</div><div class="fix">' + esc(h.how) + '</div></div>').join('');
  $('shieldList').querySelectorAll('[data-sh]').forEach(b => b.onclick = () => { shieldDone[b.dataset.sh] = b.checked; localStorage.setItem('ss.shield', JSON.stringify(shieldDone)); drawShield(); }); }
drawShield();
// Data exposure
const expSel = {};
$('expItems').innerHTML = Object.keys(FX.EXPOSURE_ITEMS).map(k => '<label class="q" style="display:block"><input type="checkbox" data-ex="' + k + '" style="width:auto"> ' + esc(FX.EXPOSURE_ITEMS[k].label) + '</label>').join('');
$('expItems').querySelectorAll('[data-ex]').forEach(b => b.onclick = () => { expSel[b.dataset.ex] = b.checked; });
$('expGo').onclick = () => { const sel = Object.keys(expSel).filter(k => expSel[k]); const p = FX.exposurePlan(sel);
  $('expPlan').innerHTML = p.items.length ? '<div class="item check"><b>' + esc(p.head) + '</b></div>' + p.items.map(it => '<div class="item ' + (it.urgent ? 'high' : 'check') + '"><b>' + esc(it.label) + (it.urgent ? ' (urgent)' : '') + '</b><ul>' + it.lock.map(l => '<li>' + esc(l) + '</li>').join('') + '</ul></div>').join('') + '<button id="expSave">Save this plan</button>' : '<p class="small">Tick what they got.</p>';
  const es = $('expSave'); if (es) es.onclick = () => save('exposure', 'lock-down plan: ' + p.items.map(i => i.label).join(', '), JSON.stringify(p, null, 1), 'application/json') && toast('Saved'); };
$('expLinks').innerHTML = INV.EXPOSURE.map(e => '<div class="item"><b>' + esc(e[0]) + '</b> ' + (e[2] ? '<a href="' + e[2] + '" style="color:#7fb2ff">' + esc(e[1]) + '</a>' : esc(e[1])) + '<br><span class="small">' + esc(e[3]) + '</span></div>').join('');

// Saved
async function listSaved() { const q = ($('sFind').value || '').toLowerCase(), all = (await req((await tx('readonly')).getAll())).filter(i => !q || (i.note + i.kind).toLowerCase().includes(q)).reverse();
  $('savedList').innerHTML = all.length ? all.map(i => '<div class="item"><b>' + esc(i.kind) + '</b> ' + new Date(i.when).toLocaleString() + '<br>' + esc(i.note) + '<br><span class="small">SHA-256 ' + i.sha256.slice(0, 16) + '...</span></div>').join('') : '<p class="small">Nothing saved yet. Save a checked message or a report, and it\'s kept here with a fingerprint for the police.</p>'; }
$('sGo').onclick = listSaved;
