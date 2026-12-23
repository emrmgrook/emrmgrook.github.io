// Phone Watcher - the page. Camera, on-phone AI, zones, clips, Telegram, battery and "still watching" messages.
import { Watcher, DEFAULTS, colourName, VERSION } from './rules.js';
import * as tg from './tg.js';
import * as id from './ident.js';
import * as F from './forensic.js';
import { Listener } from './sound.js';
import * as LAB from './lab.js';
import { analyseReport } from './privacy-report.js';

const $ = x => document.getElementById(x);
const PERSON_ZONE_TYPES = new Set(['room-entry', 'door', 'entered', 'child-alone', 'face-hidden', 'crouching', 'pacing']);   // faces only for people at YOUR door or in the room
const CAR_TYPES = new Set(['car-stopped', 'car-returned']);
const MORE = { place: '', audio: true, clips: true, voice: false, voiceText: 'Warning. You are being recorded and the owner has been told.',
  lowPower: false, heartbeatHours: 3, armDelaySec: 30, clipSec: 12, faces: true, plates: true, sounds: true };
const S = { ...DEFAULTS, ...MORE, ...JSON.parse(localStorage.getItem('pw_settings') || '{}') };
let zones = JSON.parse(localStorage.getItem('pw_zones') || '{"door":[],"street":[]}');
const cars = JSON.parse(localStorage.getItem('pw_cars') || '[]');
const W = new Watcher(S, zones, cars);
const st = { stream: null, det: null, pose: null, running: false, busy: false, tick: 0, timer: 0, drawing: '', pts: [], wake: null,
  rec: null, seg: null, prevSeg: null, pending: [], lastBeat: 0, startAt: 0, armAt: 0, base: null, baseOff: 0, tamper: 0, battWarned: {}, today: { alerts: 0 } };
const video = $('video'), ov = $('overlay'), octx = ov.getContext('2d');
window.__pw = { W, S, st, tg, id, F, handle: e => handleEvent(e), analyse: () => analyse(), exportCase: (c, o) => doExport(c, o), openCase: (e, t, n) => F.openCase(e, t, n), blurred: (e) => blurredCopy(e, false), note: (c, n) => addNote(c, n), search: () => runSearch(), analyse: (c) => analyseCase(c), checkPicture: (f) => photoCheck(f, null, null) };   // used by the self-test

// ---------------- start-up ----------------
init();
async function init() {
  $('ver').textContent = 'v' + VERSION;
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => { });
  tg.onLog(t => log(t, 'alert'));
  try { await takeSetupLink(); } catch (e) { log('Set-up link problem: ' + (e.message || e)); }   // never stop the page loading
  const b = await tg.loadBot(); showBot(b);
  for (const k of ['place', 'voiceText']) { $('s_' + k).value = S[k]; $('s_' + k).onchange = e => saveS(k, e.target.value); }
  for (const k of ['audio', 'clips', 'voice', 'lowPower', 'kids', 'faces', 'plates', 'sounds']) if ($('s_' + k)) { $('s_' + k).checked = !!S[k]; $('s_' + k).onchange = e => { saveS(k, e.target.checked); if (k === 'lowPower') setDim(e.target.checked && st.running); } }
  for (const k of ['heartbeatHours', 'loiterSec', 'watchSec', 'carStopSec', 'bagLeftSec', 'armDelaySec']) { $('s_' + k).value = S[k]; $('s_' + k).onchange = e => saveS(k, Number(e.target.value)); }
  $('s_mode').value = S.mode; $('s_mode').onchange = e => { saveS('mode', e.target.value); showArm(); };
  $('start').onclick = start; $('stopb').onclick = () => stop('you tapped Stop'); $('arm').onclick = toggleArm; $('dimb').onclick = () => setDim(true); $('dim').onclick = () => setDim(false);
  $('zdoor').onclick = () => beginZone('door'); $('zstreet').onclick = () => beginZone('street'); $('zdone').onclick = endZone; $('zclear').onclick = () => { zones = { door: [], street: [] }; saveZones(); };
  ov.addEventListener('pointerdown', zoneTap);
  $('t_save').onclick = async () => { const v = $('t_token').value.trim(); if (!v) return; await tg.setToken(v); $('t_token').value = ''; showBot(await tg.loadBot()); };
  $('t_chat').value = tg.getChat(); $('t_chat').onchange = e => { tg.setChat(e.target.value); showBot({ hasToken: true, chat: e.target.value }); };
  $('t_find').onclick = findChannel; $('t_test').onclick = testSend; $('t_forget').onclick = async () => { await tg.forgetSecret('bot'); showBot(await tg.loadBot()); };
  showArm(); drawOverlay([]); id.expireOld().catch(() => { }); F.checkClock(); F.signKey().catch(() => { });
  $('q_go').onclick = runSearch; $('q_voice').onclick = voiceSearch; $('evbox').addEventListener('toggle', evidenceOpened); $('s_pin').onclick = setPin;
  $('q_text').addEventListener('keydown', ev => { if (ev.key === 'Enter') runSearch(); });
  window.addEventListener('online', () => tg.flushQueue());
  document.addEventListener('visibilitychange', onVisible); window.addEventListener('pagehide', () => { if (st.running) tg.beacon(stoppedText('the page was closed or left the screen')); });
  setInterval(() => tg.flushQueue().then(n => { if (n) log(n + ' waiting message(s) sent'); }), 60000);
  if (localStorage.getItem('pw_running') === '1') status('Watching stopped when the page was left. Tap Start watching to watch again.');
}
function saveS(k, v) { S[k] = v; W.setSettings(S); localStorage.setItem('pw_settings', JSON.stringify(S)); }
function saveZones() { localStorage.setItem('pw_zones', JSON.stringify(zones)); W.setZones(zones); drawOverlay([]); }
// the laptop setup shows a QR code; scanning it opens this page with the bot key and channel after the # (never sent to the web host)
async function takeSetupLink() {
  if (!location.hash.includes('k=')) return;
  const p = new URLSearchParams(location.hash.slice(1));
  history.replaceState(null, '', location.pathname + location.search);   // takes the key out of the address bar and history
  if (p.get('k')) await tg.setToken(p.get('k'));
  if (p.get('c')) tg.setChat(p.get('c'));
  if (p.get('p')) saveS('place', p.get('p'));
  status('Set up from your laptop: bot key saved (locked on this phone) and the Travel Phone Watch channel is set.');
}
function showBot(b) { $('t_state').textContent = (b.hasToken ? 'Bot key: saved (locked on this phone). ' : 'Bot key: not set. ') + (b.chat ? 'Channel: ' + b.chat : 'Channel: not set.'); $('t_chat').value = b.chat || ''; }
async function findChannel() {
  const box = $('chlist'); box.textContent = 'Looking...';
  try {
    const v = $('t_token').value.trim(); if (v) { await tg.setToken(v); $('t_token').value = ''; }
    const list = await tg.findChannels(); box.textContent = list.length ? '' : 'No channel seen yet. Post \"hello\" in Travel Phone Watch, then tap Find again.';
    for (const c of list) { const b = document.createElement('button'); b.textContent = c.title + '  (' + c.id + ')'; b.onclick = () => { tg.setChat(c.id); showBot({ hasToken: true, chat: c.id }); box.textContent = ''; }; box.appendChild(b); }
  } catch (e) { box.textContent = 'Could not ask Telegram: ' + (e.message || e) + '. You can type the channel ID instead.'; }
}
async function testSend() { const r = await tg.send('sendMessage', { text: 'Phone Watcher is connected' + (S.place ? ' (' + S.place + ')' : '') + '. Alerts from this phone come here.' }, null, '', '', false); $('t_state').textContent = r === 'no-bot' ? ('Test: no bot on this phone yet (' + (tg.hasToken() ? 'bot key saved' : 'bot key missing') + ', ' + (tg.getChat() ? 'channel set' : 'channel missing') + '). On the laptop run Show-Phone-QR, scan it with the iPhone camera and open the link in Safari, then use this page in Safari.') : 'Test: ' + r; }

// ---------------- watching ----------------
async function start() {
  if (st.running) return;
  status('Starting the camera...');
  try {
    st.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: S.lowPower ? 640 : 1280 }, height: { ideal: S.lowPower ? 480 : 720 } }, audio: !!S.audio });
  } catch (e) {
    try { st.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false }); log('Sound is off: the microphone was not allowed.'); }
    catch (e2) { status('The camera did not start: ' + (e2.message || e2) + '. Allow the camera for this page in Safari (aA > Website Settings > Camera).'); return; }
  }
  video.srcObject = st.stream; await video.play().catch(() => { });
  await new Promise(r => { if (video.videoWidth) r(); else video.onloadedmetadata = r; });
  video.width = video.videoWidth; video.height = video.videoHeight;   // the pose finder reads these
  if (!st.det) {
    status('Loading the on-phone AI (first time can take a minute)...');
    try {
      try { await tf.setBackend('webgl'); } catch { await tf.setBackend('cpu'); }
      await tf.ready();
      st.det = await cocoSsd.load({ base: 'lite_mobilenet_v2', modelUrl: 'models/ssd/model.json' });
      st.pose = await poseDetection.createDetector(poseDetection.SupportedModels.PoseNet, { architecture: 'MobileNetV1', outputStride: 16, inputResolution: { width: 257, height: 257 }, multiplier: 0.75, quantBytes: 2, modelUrl: 'models/posenet/model-stride16.json' });
    } catch (e) { status('The AI did not load: ' + (e.message || e)); return; }
  }
  if (S.faces) id.loadFaces().catch(e => log('Face hints are off: ' + e.message));
  if (S.plates) id.loadPlates().catch(() => log('Plate reading is off: the laptop setup did not copy the plate models here.'));
  st.running = true; st.startAt = Date.now(); st.lastBeat = Date.now(); localStorage.setItem('pw_running', '1');
  if (S.voice && 'speechSynthesis' in window) speechSynthesis.speak(new SpeechSynthesisUtterance('Phone watcher on'));   // unlocks speech on iPhone
  await keepAwake(); startSegment(); watchBattery(); st.lastTick = Date.now();
  if (S.sounds && st.stream.getAudioTracks().length) { try { st.ear = new Listener(st.stream, e => handleEvent(soundLevel(e))); } catch (e) { log('Listening is off: ' + e.message); } }
  F.addCustody('watching started', S.place || 'phone', '', modeText() + '; camera ' + camLabel() + '; ' + F.clockText());
  $('start').hidden = true; $('stopb').hidden = false; $('dot').className = 'dot on';
  if (S.mode === 'room' && S.armed) armSoon();
  status('Watching' + (S.place ? ' at ' + S.place : '') + '. Keep this page open and the phone on the charger.');
  tg.send('sendMessage', { text: 'Phone Watcher started watching' + (S.place ? ' at ' + S.place : '') + ' (' + modeText() + ').' });
  if (S.lowPower) setDim(true);
  loop();
}
function stop(why, quiet = false) {
  if (!st.running) return;
  st.running = false; clearTimeout(st.timer); localStorage.setItem('pw_running', '0');
  try { st.rec && st.rec.state !== 'inactive' && st.rec.stop(); } catch { }
  st.stream && st.stream.getTracks().forEach(t => t.stop()); st.stream = null;
  st.wake && st.wake.release().catch(() => { }); st.wake = null; if (st.ear) { st.ear.stop(); st.ear = null; }
  F.addCustody('watching stopped', S.place || 'phone', '', why);
  $('start').hidden = false; $('stopb').hidden = true; $('dot').className = 'dot'; setDim(false);
  status('Not watching (' + why + ').'); if (!quiet) tg.send('sendMessage', { text: stoppedText(why) });
}
function stoppedText(why) { return 'Phone Watcher STOPPED watching' + (S.place ? ' at ' + S.place : '') + ' at ' + new Date().toLocaleTimeString() + ': ' + why + '. Open the page and tap Start watching to watch again.'; }
function modeText() { return S.mode === 'room' ? 'room mode, ' + (S.armed ? 'armed' : 'not armed') : 'balcony / doorway mode'; }
function loop() {
  if (!st.running) return;
  st.timer = setTimeout(async () => {
    const gap = Date.now() - (st.lastTick || Date.now());
    if (gap > 15000) { F.addCustody('watching gap (the phone paused the page)', S.place || 'phone', '', F.stamp(st.lastTick) + ' to ' + F.stamp(Date.now())); log('Gap in watching: ' + Math.round(gap / 1000) + ' s'); }
    st.lastTick = Date.now();
    try { await analyse(); } catch (e) { log('Check error: ' + (e.message || e)); } loop(); }, S.lowPower ? 1500 : 600);
}
async function analyse() {
  if (st.busy || !st.det || !video.videoWidth) return; st.busy = true;
  try {
    st.tick++; const vw = video.videoWidth, vh = video.videoHeight;
    const preds = await st.det.detect(video, 20, 0.45);
    const dets = preds.map(p => ({ cls: p.class, score: p.score, box: [p.bbox[0] / vw, p.bbox[1] / vh, p.bbox[2] / vw, p.bbox[3] / vh] }));
    const small = grab(160);
    for (const d of dets) if (['car', 'truck', 'bus', 'motorcycle'].includes(d.cls)) d.colour = avgColour(small, d.box);
    let poses = [];
    if (dets.some(d => d.cls === 'person') && st.tick % (S.lowPower ? 3 : 2) === 0) {
      const ps = await st.pose.estimatePoses(video, { maxPoses: 5, flipHorizontal: false, scoreThreshold: 0.3 });
      poses = ps.map(p => ({ keypoints: p.keypoints.map(k => ({ name: k.name, x: k.x / vw, y: k.y / vh, score: k.score })) }));
    }
    const armedNow = !(S.mode === 'room' && st.armAt && Date.now() < st.armAt);
    W.setSettings({ ...S, armed: S.armed && armedNow });
    const evs = W.update(Date.now(), dets, poses); const people = dets.filter(d => d.cls === 'person').map(d => d.box);
    for (const e of evs) e.people = people;   // kept so bystanders can be blurred in copies shared beyond the police
    if (!$('dim').style.display || $('dim').style.display === 'none') drawOverlay(dets);
    checkTamper(small);
    for (const e of evs) handleEvent(e);
    heartbeat(); if (st.tick % 600 === 0) { F.checkClock(); F.keepRoom(); }
  } finally { st.busy = false; }
}
function grab(w) { const c = document.createElement('canvas'); c.width = w; c.height = Math.round(w * video.videoHeight / video.videoWidth); c.getContext('2d').drawImage(video, 0, 0, c.width, c.height); return c; }
function avgColour(c, b) {
  const g = c.getContext('2d'), x = Math.round((b[0] + b[2] * 0.25) * c.width), y = Math.round((b[1] + b[3] * 0.3) * c.height), w = Math.max(1, Math.round(b[2] * 0.5 * c.width)), h = Math.max(1, Math.round(b[3] * 0.35 * c.height));
  const d = g.getImageData(x, y, w, h).data; let r = 0, gg = 0, bb = 0, n = 0;
  for (let i = 0; i < d.length; i += 4) { r += d[i]; gg += d[i + 1]; bb += d[i + 2]; n++; }
  return n ? colourName(r / n, gg / n, bb / n) : '';
}
// the view changed a lot (phone moved, covered, or lights off)
function checkTamper(c) {
  const s = sig(c); if (!st.base || (st.tamper === 0 && Date.now() - st.baseOff > 120000)) { st.base = s; st.baseOff = Date.now(); }
  let d = 0; for (let i = 0; i < s.length; i++) d += Math.abs(s[i] - st.base[i]); d /= s.length;
  if (d > 60) { st.tamper++; if (st.tamper === 4) handleEvent({ type: 'tamper', level: 'alert', text: 'REVIEW THIS: the camera view changed a lot (phone moved, covered, or the lights went off).', at: Date.now() }); }
  else st.tamper = 0;
}
function sig(c) { const t = document.createElement('canvas'); t.width = 16; t.height = 12; const g = t.getContext('2d'); g.drawImage(c, 0, 0, 16, 12); const d = g.getImageData(0, 0, 16, 12).data; const o = []; for (let i = 0; i < d.length; i += 4) o.push((d[i] + d[i + 1] + d[i + 2]) / 3); return o; }

// ---------------- an alert ----------------
async function handleEvent(e) {
  e.at = e.at || Date.now();
  if (e.type === 'track-end') { for (const x of (await tg.idb.all('events')).filter(x => x.trackId === e.trackId && x.at >= e.track.first - 1000 && x.at <= e.at)) { x.track = e.track; await tg.idb.put('events', x); } return; }
  st.today.alerts++; log(e.text, e.level); $('dot').className = e.level === 'red' ? 'dot red' : 'dot on';
  if (e.level === 'log') return;
  if (e.level === 'red') { setTimeout(() => { if (st.running) $('dot').className = 'dot on'; }, 15000); if (S.voice) say(S.voiceText); }
  const ev = await F.saveEvent(e, { place: S.place, mode: modeText(), people: e.people || [], track: e.track || null, trackId: e.trackId || null, cls: e.cls || '', ref: S.ref || null, cal: S.cal || null });
  const when = new Date(e.at).toLocaleString();
  const head = e.text + '\n' + when + (S.place ? ' - ' + S.place : '') + ' (' + modeText() + ')';
  const [photo, clean] = await snapshot(e.box, e.level);
  const orig = await F.saveMedia('photo', await jpeg(clean, 0.95), ev, { meta: camMeta() });
  const marked = await F.saveMedia('photo (marked)', photo, ev, { from: orig.id, how: 'red or amber box and the time drawn on a copy of the original picture' });
  await F.updateEvent(ev.id, x => x.media.push(orig.id, marked.id));
  const sent = tg.send('sendPhoto', { caption: (head + '\nOriginal picture fingerprint (SHA-256): ' + orig.sha256.slice(0, 16) + '... kept on the phone.').slice(0, 1000) }, photo, 'photo', 'photo.jpg');
  if (S.clips && st.rec) st.pending.push({ e, ev: ev.id, head, seg: st.seg ? st.seg.start : Date.now() });
  sent.then(r => F.addCustody('marked copy sent to Telegram (' + r + ')', 'photo (marked) #' + marked.id, marked.sha256, tg.getChat()));
  // the slower checks run after the alert picture has gone, and only on this picture
  if (e.box && PERSON_ZONE_TYPES.has(e.type) && S.faces) {
    try {
      const r = await id.rememberPerson(clean, e.box, e, { faces: S.faces });
      const tx = id.personHintText(r); log(tx.split('\n').pop());
      let fm = null; if (r.face && r.face.thumb) fm = await F.saveMedia('face picture', r.face.thumb, ev, { from: orig.id, how: 'the face cut out of the original picture' });
      await F.updateEvent(ev.id, x => { x.person = r.id; x.matches = r.hints.map(h => h.id); x.hints = tx; if (fm) x.media.push(fm.id); });
      const m = r.hints.find(h => h.kind === 'face' && h.thumb);
      if (m && r.face && r.face.thumb) tg.send('sendPhoto', { caption: ('Possible same person (a hint to check, not proof):\n' + tx).slice(0, 1000) }, await sideBySide(r.face.thumb, m.thumb), 'photo', 'match.jpg');
      else tg.send('sendMessage', { text: tx });
    } catch (err) { log('Face check did not run: ' + (err.message || err)); }
  }
  if (e.box && CAR_TYPES.has(e.type) && S.plates) {
    const r = await id.rememberPlate(clean, e.box, e);
    const tx = id.plateHintText(r); log(tx.split('\n')[0]);
    let pm = null; if (r.thumb && r.text) pm = await F.saveMedia('plate picture', r.thumb, ev, { from: orig.id, how: 'the number plate cut out of the original picture and enlarged 3 times' });
    await F.updateEvent(ev.id, x => { if (r.sure) { x.plate = r.text; x.plateConf = r.conf; } x.plateNote = tx; if (pm) x.media.push(pm.id); });
    if (r.thumb && r.text) tg.send('sendPhoto', { caption: tx.slice(0, 1000) }, r.thumb, 'photo', 'plate.jpg'); else tg.send('sendMessage', { text: tx });
  }
}
function soundLevel(e) { if (e.type === 'sound' && !(S.mode === 'room' && S.armed)) e.level = 'log'; return e; }
function camLabel() { const v = st.stream && st.stream.getVideoTracks()[0]; return v ? (v.label || 'phone camera') : 'phone camera'; }
function camMeta() { const v = st.stream && st.stream.getVideoTracks()[0], s = v && v.getSettings ? v.getSettings() : {}; return { camera: camLabel(), width: video.videoWidth, height: video.videoHeight, fps: s.frameRate || '', facing: s.facingMode || '', place: S.place, mode: modeText(), taken: F.stamp() }; }
function jpeg(c, q) { return new Promise(r => c.toBlob(r, 'image/jpeg', q)); }
async function snapshot(box, level) {
  const c = document.createElement('canvas'); c.width = video.videoWidth || 640; c.height = video.videoHeight || 480;
  const g = c.getContext('2d'); g.drawImage(video, 0, 0, c.width, c.height);
  const full = document.createElement('canvas'); full.width = c.width; full.height = c.height; full.getContext('2d').drawImage(c, 0, 0);
  if (box) { g.strokeStyle = level === 'red' ? '#ff3030' : '#ffb020'; g.lineWidth = Math.max(3, c.width / 200); g.strokeRect(box[0] * c.width, box[1] * c.height, box[2] * c.width, box[3] * c.height); }
  g.fillStyle = '#000a'; g.fillRect(0, c.height - 34, c.width, 34); g.fillStyle = '#fff'; g.font = '20px sans-serif'; g.fillText(new Date().toLocaleString() + (S.place ? '  ' + S.place : ''), 10, c.height - 10);
  // the marked picture goes to Telegram; the clean one is for the face and plate checks
  return [await new Promise(r => c.toBlob(b => r(b), 'image/jpeg', 0.85)), full];
}
async function sideBySide(a, b) {
  const [ia, ib] = await Promise.all([blobImg(a), blobImg(b)]); const h = 220, wa = Math.round(ia.width * h / ia.height), wb = Math.round(ib.width * h / ib.height);
  const c = document.createElement('canvas'); c.width = wa + wb + 10; c.height = h + 30; const g = c.getContext('2d'); g.fillStyle = '#111'; g.fillRect(0, 0, c.width, c.height);
  g.drawImage(ia, 0, 0, wa, h); g.drawImage(ib, wa + 10, 0, wb, h); g.fillStyle = '#fff'; g.font = '16px sans-serif'; g.fillText('now', 6, h + 22); g.fillText('earlier', wa + 16, h + 22);
  return new Promise(r => c.toBlob(r, 'image/jpeg', 0.85));
}
function blobImg(b) { return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(b); }); }
function say(t) { try { const u = new SpeechSynthesisUtterance(t); u.rate = 0.95; speechSynthesis.cancel(); speechSynthesis.speak(u); } catch { } }

// ---------------- clips: the camera is recorded in short pieces; an alert sends the piece before and the piece with it ----------------
function startSegment() {
  if (!st.running || typeof MediaRecorder === 'undefined') return;
  const type = ['video/mp4', 'video/webm;codecs=vp8', 'video/webm'].find(t => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t)) || '';
  let rec; try { rec = new MediaRecorder(st.stream, { mimeType: type, videoBitsPerSecond: S.lowPower ? 600000 : 1200000 }); } catch (e) { log('Clips are off on this phone: ' + e.message); return; }
  const chunks = [], seg = { start: Date.now(), type: rec.mimeType || type || 'video/mp4' };
  rec.ondataavailable = ev => { if (ev.data && ev.data.size) chunks.push(ev.data); };
  rec.onstop = () => {
    seg.end = Date.now(); seg.blob = new Blob(chunks, { type: seg.type });
    const prev = st.prevSeg; st.prevSeg = seg;
    const due = st.pending.filter(p => p.seg <= seg.start); st.pending = st.pending.filter(p => !due.includes(p));
    if (due.length) sendClip(due, prev, seg);
    startSegment();
  };
  st.rec = rec; st.seg = seg; rec.start();
  setTimeout(() => { try { rec.state !== 'inactive' && rec.stop(); } catch { } }, S.clipSec * 1000);
}
async function sendClip(due, prev, seg) {
  const ext = seg.type.includes('mp4') ? 'mp4' : 'webm', head = due.map(d => d.head.split('\n')[0]).join(' / ');
  const parts = [prev && prev.blob && prev.blob.size ? prev : null, seg].filter(Boolean);
  const first = await tg.idb.get('events', due[0].ev);
  for (const [i, p] of parts.entries()) {
    const m = await F.saveMedia('video', p.blob, first, { meta: { ...camMeta(), start: F.stamp(p.start), end: F.stamp(p.end), seconds: Math.round((p.end - p.start) / 100) / 10, format: p.type } });
    for (const d of due) await F.updateEvent(d.ev, x => x.media.push(m.id));
    const cap = 'Clip ' + (i + 1) + ' of ' + parts.length + (parts.length > 1 ? (i === 0 ? ' (just before)' : ' (the moment)') : '') + ': ' + head + '\nRecorded ' + new Date(p.start).toLocaleTimeString() + ' to ' + new Date(p.end).toLocaleTimeString() + '. Original fingerprint: ' + m.sha256.slice(0, 16) + '...';
    const r = ext === 'mp4' ? tg.send('sendVideo', { caption: cap.slice(0, 1000), supports_streaming: true }, p.blob, 'video', 'clip' + (i + 1) + '.mp4') : tg.send('sendDocument', { caption: cap.slice(0, 1000) }, p.blob, 'document', 'clip' + (i + 1) + '.webm');
    r.then(x => F.addCustody('clip sent to Telegram (' + x + ')', 'video #' + m.id, m.sha256, tg.getChat()));
  }
}

// ---------------- evidence: search, incidents (cases), notes, blurred copies, police package ----------------
async function evidenceOpened() {
  if (!$('evbox').open) return;
  if (localStorage.getItem('pw_pin') && !st.pinOk) { const p = prompt('Evidence PIN'); if (!(await pinOk(p))) { $('evbox').open = false; F.addCustody('wrong evidence PIN', 'evidence', '', ''); return; } st.pinOk = true; }
  F.addCustody('evidence opened on the phone', 'evidence', '', ''); runSearch(); listCases();
}
async function pinHash(p) { return F.sha256('pw-pin|' + p); }
async function pinOk(p) { return !!p && (await pinHash(p)) === localStorage.getItem('pw_pin'); }
async function setPin() {
  const p = prompt('New evidence PIN (4 or more digits). Leave empty to remove it.'); if (p === null) return;
  if (!p) { if (localStorage.getItem('pw_pin') && !(await pinOk(prompt('Old PIN')))) { log('Wrong PIN'); return; } localStorage.removeItem('pw_pin'); F.addCustody('evidence PIN removed', 'evidence', '', ''); log('Evidence PIN removed'); return; }
  if (p.length < 4) { log('The PIN needs 4 or more digits'); return; }
  localStorage.setItem('pw_pin', await pinHash(p)); F.addCustody('evidence PIN set', 'evidence', '', ''); log('Evidence PIN set');
}
function voiceSearch() {
  const R = window.SpeechRecognition || window.webkitSpeechRecognition; if (!R) { log('Voice search is not available in this browser; type instead.'); return; }
  const r = new R(); r.lang = navigator.language || 'en-AU'; r.onresult = ev => { $('q_text').value = ev.results[0][0].transcript; runSearch(); }; r.onerror = () => log('Did not catch that.'); r.start();
}
async function runSearch() {
  const w = $('q_text').value.trim(), when = F.parseWhen(w);
  const from = $('q_from').value ? new Date($('q_from').value) : when ? when.from : null, to = $('q_to').value ? new Date($('q_to').value) : when ? when.to : null;
  const list = await F.search({ from, to, type: $('q_type').value, words: w });
  const box = $('results'); box.textContent = list.length ? '' : 'Nothing found.';
  for (const e of list.slice(0, 60)) {
    const row = document.createElement('div'); row.className = 'clip';
    const sp = document.createElement('span'); sp.textContent = new Date(e.at).toLocaleString() + ' - ' + e.text.slice(0, 90) + (e.plate ? ' [plate ' + e.plate + ']' : '') + (e.case ? ' [case ' + e.case + ']' : '') + (e.evidence ? ' (evidence)' : ''); row.appendChild(sp);
    btn(row, 'View', () => viewEvent(e)); btn(row, 'Incident', () => markIncident(e)); btn(row, 'Blurred copy', () => blurredCopy(e));
    box.appendChild(row);
  }
  return list;
}
function btn(row, label, fn) { const b = document.createElement('button'); b.textContent = label; b.onclick = fn; row.appendChild(b); }
async function viewEvent(e) {
  const ms = (await Promise.all(e.media.map(m => tg.idb.get('media', m)))).filter(Boolean);
  for (const m of ms.filter(m => m.role === 'original')) await F.addCustody('viewed on the phone', m.kind + ' #' + m.id, m.sha256, '');
  const files = ms.map(m => new File([m.blob], m.kind.replace(/\W+/g, '-') + '-' + m.id + '.' + (m.mime.includes('mp4') ? 'mp4' : m.mime.includes('webm') ? 'webm' : 'jpg'), { type: m.mime }));
  if (navigator.canShare && navigator.canShare({ files })) { try { await navigator.share({ files }); F.addCustody('shared from the phone (copies)', 'event #' + e.id, '', files.length + ' file(s)'); } catch { } return; }
  for (const f of files) window.open(URL.createObjectURL(f), '_blank');
}
async function markIncident(e) {
  const title = prompt('Short title for this incident', e.text.slice(0, 60)); if (title === null) return;
  const notes = prompt('What happened (optional)', '') || ''; const mins = Number(prompt('Gather everything from how many minutes before and after?', '30')) || 30;
  const c = await F.openCase(e.id, title, notes, mins); log('Case ' + c.no + ' opened: ' + c.events.length + ' event(s) locked as evidence.');
  tg.send('sendMessage', { text: 'Case ' + c.no + ' opened on the phone: ' + title + '. ' + c.events.length + ' event(s) locked as evidence.' }); listCases(); runSearch();
}
async function listCases() {
  const box = $('cases'); const all = (await tg.idb.all('cases')).reverse(); box.textContent = all.length ? '' : 'No cases yet. Find the moment above and tap Incident.';
  for (const c of all) {
    const row = document.createElement('div'); row.className = 'clip';
    const sp = document.createElement('span'); sp.textContent = c.no + ' - ' + c.title + ' (' + c.events.length + ' events' + (c.exported ? ', package made' : '') + (c.released ? ', hold released' : '') + ')'; row.appendChild(sp);
    btn(row, 'Note', () => addNote(c)); btn(row, 'Police package', () => doExport(c.id)); btn(row, 'Release hold', () => releaseHold(c));
    box.appendChild(row);
  }
}
async function addNote(c, text = null) {
  const n = text || prompt('Examiner note for ' + c.no + ' (what you saw, who you spoke to, what you did)'); if (!n) return;
  const x = await tg.idb.get('cases', c.id); const at = F.stamp(); const h = await F.sha256(at + '|' + n); (x.notes_log = x.notes_log || []).push({ at, text: n, sha256: h }); await tg.idb.put('cases', x);
  await F.addCustody('examiner note added to ' + c.no, c.no, h, n.slice(0, 200)); log('Note added to ' + c.no);
}
async function releaseHold(c) {
  if (localStorage.getItem('pw_pin') && !(await pinOk(prompt('Evidence PIN to release the hold')))) { log('Wrong PIN'); return; }
  if (!confirm('Release the evidence hold on ' + c.no + '? Its recordings can then be deleted after 90 days like ordinary ones. The case record and custody log stay.')) return;
  const others = (await tg.idb.all('cases')).filter(x => x.id !== c.id && !x.released).flatMap(x => x.events);
  for (const id2 of c.events) if (!others.includes(id2)) { const e = await F.updateEvent(id2, x => { x.evidence = false; }); if (e) for (const m of e.media) { const r = await tg.idb.get('media', m); if (r) { r.evidence = false; await tg.idb.put('media', r); } } }
  const x = await tg.idb.get('cases', c.id); x.released = F.stamp(); await tg.idb.put('cases', x); await F.addCustody('legal hold released', c.no, '', ''); listCases();
}
// a copy for sharing beyond the police: everyone except the person in the event is blurred; the original stays untouched
async function blurredCopy(e, share = true) {
  const ms = (await Promise.all(e.media.map(m => tg.idb.get('media', m)))).filter(m => m && m.kind === 'photo'); if (!ms.length) { log('No picture for this event'); return null; }
  const o = ms[0], img = await blobImg(o.blob), c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
  let n = 0; for (const b of (e.people || [])) { if (e.box && Math.abs(b[0] - e.box[0]) < 0.01 && Math.abs(b[1] - e.box[1]) < 0.01) continue; pixelate(g, b, c.width, c.height); n++; }
  const blob = await jpeg(c, 0.9); const m = await F.saveMedia('photo (bystanders blurred)', blob, e, { from: o.id, how: n + ' other person(s) blurred for sharing beyond the police; the original is unchanged' });
  await F.updateEvent(e.id, x => x.media.push(m.id));
  if (!share) return m;
  const f = new File([blob], 'blurred-' + e.id + '.jpg', { type: 'image/jpeg' });
  if (navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f] }); F.addCustody('blurred copy shared', 'photo #' + m.id, m.sha256, ''); } catch { } } else window.open(URL.createObjectURL(f), '_blank');
  return m;
}
function pixelate(g, b, W, H) { const x = b[0] * W, y = b[1] * H, w = Math.max(4, b[2] * W), h = Math.max(4, b[3] * H); const t = document.createElement('canvas'); t.width = Math.max(2, Math.round(w / 16)); t.height = Math.max(2, Math.round(h / 16)); t.getContext('2d').drawImage(g.canvas, x, y, w, h, 0, 0, t.width, t.height); g.imageSmoothingEnabled = false; g.drawImage(t, 0, 0, t.width, t.height, x, y, w, h); g.imageSmoothingEnabled = true; }
// brightened copy for viewing (kept apart from the original)
async function enhancedCopy(o, ev) {
  const img = await blobImg(o.blob), c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height), p = d.data; let lo = 255, hi = 255; const hist = new Array(256).fill(0);
  for (let i = 0; i < p.length; i += 4) hist[(p[i] * 0.3 + p[i + 1] * 0.59 + p[i + 2] * 0.11) | 0]++;
  let acc = 0; const n = p.length / 4; for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc > n * 0.01 && lo === 255) lo = v; if (acc > n * 0.99) { hi = v; break; } }
  const k = 255 / Math.max(1, hi - lo); for (let i = 0; i < p.length; i += 4) for (let j = 0; j < 3; j++) p[i + j] = Math.max(0, Math.min(255, (p[i + j] - lo) * k));
  g.putImageData(d, 0, 0); return F.saveMedia('photo (enhanced)', await jpeg(c, 0.92), ev, { from: o.id, how: 'levels stretched (darkest 1% to black, brightest 1% to white) for viewing; the original is unchanged' });
}
async function doExport(caseId, opts = {}) {
  const c = await tg.idb.get('cases', caseId); log('Making the police package for ' + c.no + '...');
  for (const id2 of c.events) {
    const e = await tg.idb.get('events', id2); if (!e) continue; const ms = (await Promise.all(e.media.map(m => tg.idb.get('media', m)))).filter(Boolean);
    if (!ms.some(m => m.kind === 'photo (enhanced)')) { const o = ms.find(m => m.kind === 'photo'); if (o) { const m = await enhancedCopy(o, e); await F.updateEvent(e.id, x => x.media.push(m.id)); } }
  }
  const tool = async n => { try { const r = await fetch('forensic/' + n); return r.ok ? { name: n, data: await r.blob() } : null; } catch { return null; } };
  const tools = (await Promise.all(['VERIFY.html', 'VERIFY.ps1', 'VERIFY.bat', 'PLAYER.txt'].map(tool))).filter(Boolean);
  const ho = await tool('HANDOVER.txt'); const handover = ho ? await ho.data.text() : '';
  const r = await F.exportCase(caseId, { place: S.place, handover, tools, ...opts });
  log('Police package ' + r.name + ': ' + r.originals + ' original file(s), fingerprint ' + r.sha.slice(0, 16) + '...');
  if (opts.noShare) return r;
  const f = new File([r.zip], r.name, { type: 'application/zip' });
  if (navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f], title: r.name }); F.addCustody('package shared from the phone', r.name, r.sha, 'Save to Files, AirDrop or a USB stick'); } catch { } }
  else { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = r.name; a.click(); F.addCustody('package downloaded', r.name, r.sha, ''); }
  return r;
}

// ---------------- staying on: screen awake, battery, "still watching" ----------------
async function keepAwake() { try { if ('wakeLock' in navigator) st.wake = await navigator.wakeLock.request('screen'); } catch { } }
function onVisible() {
  if (document.visibilityState === 'hidden') { if (st.running) { tg.beacon(stoppedText('the page left the screen (phone locked, another app opened, or Safari closed)')); stop('the page left the screen', true); } }
  else if (localStorage.getItem('pw_running') === '1' && !st.running) status('Watching stopped when the page was left. Tap Start watching to watch again.');
}
async function watchBattery() {
  if (!navigator.getBattery) { log('This phone does not let web pages read the battery (iPhone). Keep it on the charger; you get a "still watching" message every ' + S.heartbeatHours + ' h.'); return; }
  try {
    const b = await navigator.getBattery(); const check = () => {
      if (!st.running) return;
      if (!b.charging && !st.battWarned.unplug) { st.battWarned.unplug = 1; handleEvent({ type: 'power', level: 'alert', text: 'The phone is NOT charging (unplugged?). Battery ' + Math.round(b.level * 100) + '%.', at: Date.now() }); }
      if (b.charging) st.battWarned.unplug = 0;
      if (!b.charging && b.level < 0.2 && !st.battWarned.low) { st.battWarned.low = 1; handleEvent({ type: 'power-low', level: 'alert', text: 'Battery low: ' + Math.round(b.level * 100) + '% and not charging. Watching will stop when it runs out.', at: Date.now() }); }
    };
    b.addEventListener('chargingchange', check); b.addEventListener('levelchange', check); check(); st.battery = b;
  } catch { }
}
function heartbeat() {
  const h = Number(S.heartbeatHours) || 0; if (!h || Date.now() - st.lastBeat < h * 3600000) return; st.lastBeat = Date.now();
  const b = st.battery ? Math.round(st.battery.level * 100) + '%' + (st.battery.charging ? ' charging' : ' NOT charging') : 'not readable on iPhone';
  tg.queueCount().then(q => tg.send('sendMessage', { text: 'Phone Watcher is still watching' + (S.place ? ' at ' + S.place : '') + ' since ' + new Date(st.startAt).toLocaleString() + ' (' + modeText() + '). Alerts: ' + st.today.alerts + '. People passing: ' + W.counts.passing + '. Vehicles passing: ' + W.counts.vehicles + '. Battery: ' + b + '.' + (q ? ' Waiting to send: ' + q + '.' : '') }));
  localStorage.setItem('pw_cars', JSON.stringify(W.carHistory.slice(-500)));
}

// ---------------- room arming ----------------
function showArm() { $('arm').hidden = S.mode !== 'room'; $('arm').textContent = S.armed ? 'Disarm (I am back in the room)' : 'Arm the room (I am leaving)'; }
function armSoon() { st.armAt = Date.now() + (Number(S.armDelaySec) || 0) * 1000; if (S.armDelaySec > 0) status('Room arms in ' + S.armDelaySec + ' seconds. Leave the room now.'); }
function toggleArm() { saveS('armed', !S.armed); if (S.armed) armSoon(); showArm(); log(S.armed ? 'Room armed' : 'Room disarmed'); if (st.running) tg.send('sendMessage', { text: 'Phone Watcher: room ' + (S.armed ? 'ARMED' : 'disarmed') + (S.place ? ' at ' + S.place : '') + '.' }); }

// ---------------- screen ----------------
function setDim(on) { $('dim').style.display = on ? 'flex' : 'none'; }
function status(t) { $('status').textContent = t; }
function log(t, level = '') { const d = document.createElement('div'); d.className = level; d.textContent = new Date().toLocaleTimeString() + '  ' + t; const L = $('log'); L.prepend(d); while (L.children.length > 80) L.lastChild.remove(); }
function fit() { const r = ov.getBoundingClientRect(); ov.width = Math.round(r.width * devicePixelRatio); ov.height = Math.round(r.height * devicePixelRatio); }
// where the picture sits inside the overlay (the video is letterboxed)
function frameRect() { const vw = video.videoWidth || 4, vh = video.videoHeight || 3, s = Math.min(ov.width / vw, ov.height / vh); return { x: (ov.width - vw * s) / 2, y: (ov.height - vh * s) / 2, w: vw * s, h: vh * s }; }
function drawOverlay(dets) {
  fit(); const f = frameRect(); octx.clearRect(0, 0, ov.width, ov.height); octx.lineWidth = 2 * devicePixelRatio;
  const poly = (pts, col) => { if (!pts.length) return; octx.strokeStyle = col; octx.fillStyle = col + '33'; octx.beginPath(); pts.forEach(([x, y], i) => i ? octx.lineTo(f.x + x * f.w, f.y + y * f.h) : octx.moveTo(f.x + x * f.w, f.y + y * f.h)); octx.closePath(); octx.fill(); octx.stroke(); };
  poly(zones.door, '#ff4d4f'); poly(zones.street, '#4da3ff'); if (st.drawing) poly(st.pts, '#ffffff');
  const seg = (p, q, col, label) => { octx.strokeStyle = col; octx.beginPath(); octx.moveTo(f.x + p[0] * f.w, f.y + p[1] * f.h); octx.lineTo(f.x + q[0] * f.w, f.y + q[1] * f.h); octx.stroke(); octx.fillStyle = col; octx.fillText(label, f.x + q[0] * f.w + 4, f.y + q[1] * f.h); };
  if (S.ref) seg(S.ref.top, S.ref.bottom, '#3ccf7a', S.ref.metres + ' m'); if (S.cal) seg(S.cal.a, S.cal.b, '#3ccf7a', S.cal.metres + ' m');
  octx.font = (13 * devicePixelRatio) + 'px sans-serif';
  for (const d of dets) { octx.strokeStyle = d.cls === 'person' ? '#ffb020' : '#3ccf7a'; octx.strokeRect(f.x + d.box[0] * f.w, f.y + d.box[1] * f.h, d.box[2] * f.w, d.box[3] * f.h); octx.fillStyle = octx.strokeStyle; octx.fillText(d.cls + (d.colour ? ' ' + d.colour : ''), f.x + d.box[0] * f.w + 3, f.y + d.box[1] * f.h - 4); }
}
function beginZone(which) { st.drawing = which; st.pts = []; $('zdone').hidden = false; $('hint').style.display = 'block'; $('hint').textContent = 'Tap each corner of the ' + which + ' zone on the picture, then tap Done.'; }
function zoneTap(ev) { if (!st.drawing) return;
  if (st.drawing === 'ref' || st.drawing === 'cal') { const r = ov.getBoundingClientRect(), f = frameRect(); st.pts.push([Math.max(0, Math.min(1, ((ev.clientX - r.left) * devicePixelRatio - f.x) / f.w)), Math.max(0, Math.min(1, ((ev.clientY - r.top) * devicePixelRatio - f.y) / f.h))]); drawOverlay([]); measureTap(); return; } const r = ov.getBoundingClientRect(), f = frameRect(); const x = ((ev.clientX - r.left) * devicePixelRatio - f.x) / f.w, y = ((ev.clientY - r.top) * devicePixelRatio - f.y) / f.h; st.pts.push([Math.max(0, Math.min(1, x)), Math.max(0, Math.min(1, y))]); drawOverlay([]); }
function endZone() { if (st.pts.length >= 3) { zones[st.drawing] = st.pts; saveZones(); log('Saved the ' + st.drawing + ' zone'); } else log('A zone needs at least 3 corners'); st.drawing = ''; st.pts = []; $('zdone').hidden = true; $('hint').style.display = 'none'; drawOverlay([]); }

// ---------------- the forensic lab: routes, height and speed estimates, photo checks, frame-by-frame review ----------------
function labInit() {
  $('labbox').addEventListener('toggle', async () => { if (!$('labbox').open) return; const sel = $('lab_case'); sel.textContent = ''; for (const c of (await tg.idb.all('cases')).reverse()) { const o = document.createElement('option'); o.value = c.id; o.textContent = c.no + ' - ' + c.title; sel.appendChild(o); } });
  $('lab_run').onclick = async () => { const id2 = Number($('lab_case').value); if (!id2) { log('Open a case first (Evidence, Incident).'); return; } $('lab_out').textContent = 'Working...'; const r = await analyseCase(id2); $('lab_out').textContent = r.lines.join('\n'); };
  $('lab_frames').onclick = async () => { const id2 = Number($('lab_case').value); const c = id2 && await tg.idb.get('cases', id2); if (!c) return; const vids = []; for (const e of c.events) { const ev = await tg.idb.get('events', e); for (const m of ev ? ev.media : []) { const r = await tg.idb.get('media', m); if (r && r.kind === 'video') vids.push([r, ev]); } } if (!vids.length) { log('No clips in this case'); return; } openViewer(vids, 0); };
  $('lab_pic').onchange = ev => { const f = ev.target.files[0]; if (f) checkPicture(f); };
  $('cal_door').onclick = () => beginMeasure('ref'); $('cal_road').onclick = () => beginMeasure('cal');
  $('fv_close').onclick = () => { $('viewer').style.display = 'none'; const v = $('fv_video'); v.pause(); };
}
// marking a known size on the picture: the door (2 taps: top and bottom) or a stretch of road (2 taps)
function beginMeasure(kind) { st.drawing = kind; st.pts = []; $('zdone').hidden = true; $('hint').style.display = 'block'; $('hint').textContent = kind === 'ref' ? 'Tap the TOP of the door frame, then the BOTTOM (where it meets the floor).' : 'Tap two points along the road or footpath whose distance you know (for example two power poles).'; }
function measureTap() {
  if (st.pts.length < 2) return false;
  const [a, b] = st.pts, kind = st.drawing; st.drawing = ''; st.pts = []; $('hint').style.display = 'none';
  const m = Number(prompt(kind === 'ref' ? 'How tall is the door, in metres? (a standard door is 2.04)' : 'How far apart are the two points, in metres?', kind === 'ref' ? '2.04' : '10'));
  if (!(m > 0)) return true;
  if (kind === 'ref') saveS('ref', { top: a[1] < b[1] ? a : b, bottom: a[1] < b[1] ? b : a, metres: m }); else saveS('cal', { a, b, metres: m });
  F.addCustody(kind === 'ref' ? 'height reference marked' : 'distance reference marked', S.place || 'phone', '', m + ' m; points ' + JSON.stringify([a, b])); log('Measurement saved: ' + m + ' m'); drawOverlay([]); return true;
}
async function analyseCase(caseId) {
  const c = await tg.idb.get('cases', caseId), lines = [], checks = [], frames = {}, clips = []; F.addCustody('forensic analysis started', c.no, '', '');
  const events = (await Promise.all(c.events.map(i => tg.idb.get('events', i)))).filter(Boolean);
  for (const e of events) {
    const ms = (await Promise.all(e.media.map(m => tg.idb.get('media', m)))).filter(Boolean), photo = ms.find(m => m.kind === 'photo');
    const tr = e.track && e.track.boxes && e.track.boxes.length ? e.track : null;
    if (tr && e.ref && (e.cls === 'person' || !e.cls)) { const bx = tr.boxes.map(b => b.slice(1)).sort((p, q) => Math.abs(p[1] + p[3] - e.ref.bottom[1]) - Math.abs(q[1] + q[3] - e.ref.bottom[1]))[0]; e.height = LAB.heightEstimate(bx, e.ref); }
    if (tr && e.cal && /car|truck|bus|motorcycle/.test(e.cls || '')) e.speed = LAB.speedEstimate(tr.boxes.map(b => [b[0], b[1] + b[3] / 2, b[2] + b[4] / 2]), e.cal);
    if (photo && !ms.some(m => m.kind === 'route picture') && tr) { const r = await routePicture(photo, tr, e); e.media.push(r.id); }
    if (photo) {
      const pc = await photoCheck(photo.blob, e, photo.id); e.photoCheck = pc.summary; checks.push({ media: photo.id, ...pc.summary }); if (pc.map) e.media.push(pc.map.id);
    }
    for (const v of ms.filter(m => m.kind === 'video')) { clips.push({ start: v.meta.start, end: v.meta.end, id: v.id }); if (!frames[v.id]) { frames[v.id] = await frameFingerprints(v); } }
    await tg.idb.put('events', e);
  }
  const gaps = LAB.gapCheck(clips), rec = LAB.reconstruct(events);
  lines.push('WHAT HAPPENED, IN ORDER', ...rec, '', 'CLIPS: ' + gaps.text);
  for (const [k, f] of Object.entries(frames)) lines.push('Clip #' + k + ': ' + LAB.frameCheck(f.list).text);
  for (const p of checks) lines.push('Picture #' + p.media + ': ' + p.text);
  const analysis = { at: F.stamp(), lines, gaps, frames: Object.fromEntries(Object.entries(frames).map(([k, f]) => [k, f.list])), checks, heights: events.filter(e => e.height).map(e => ({ event: e.id, ...e.height })), speeds: events.filter(e => e.speed).map(e => ({ event: e.id, ...e.speed })) };
  const x = await tg.idb.get('cases', caseId); x.analysis = analysis; await tg.idb.put('cases', x);
  await F.addCustody('forensic analysis finished', c.no, await F.sha256(JSON.stringify(analysis)), lines.length + ' lines; ' + Object.keys(frames).length + ' clip(s) frame-fingerprinted');
  return analysis;
}
async function routePicture(photo, tr, ev) {
  const img = await blobImg(photo.blob), c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
  g.lineWidth = Math.max(3, c.width / 250); g.strokeStyle = '#ffb020'; g.beginPath();
  tr.boxes.forEach((b, i) => { const x = (b[1] + b[3] / 2) * c.width, y = (b[2] + b[4]) * c.height; i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.stroke();
  const f = tr.boxes[0], l = tr.boxes[tr.boxes.length - 1]; g.font = Math.round(c.width / 45) + 'px sans-serif';
  for (const [b, label, col] of [[f, 'first seen ' + new Date(tr.first).toLocaleTimeString(), '#3ccf7a'], [l, 'last seen ' + new Date(tr.last).toLocaleTimeString(), '#ff4d4f']]) { const x = (b[1] + b[3] / 2) * c.width, y = (b[2] + b[4]) * c.height; g.fillStyle = col; g.beginPath(); g.arc(x, y, c.width / 100, 0, 7); g.fill(); g.fillStyle = '#000a'; g.fillRect(x + 8, y - 24, g.measureText(label).width + 10, 28); g.fillStyle = '#fff'; g.fillText(label, x + 13, y - 4); }
  return F.saveMedia('route picture', await jpeg(c, 0.9), ev, { from: photo.id, how: 'the route of the ' + (tr.cls || 'person') + ' from ' + tr.boxes.length + ' recorded positions drawn on a copy of the original picture' });
}
// error levels, copy-move and the file's own details; the error map is kept as a labelled copy
async function photoCheck(blob, ev, fromId) {
  const info = LAB.jpegInfo(await blob.arrayBuffer()), img = await blobImg(blob), W = Math.min(800, img.width), H = Math.round(img.height * W / img.width);
  const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, W, H); const a = g.getImageData(0, 0, W, H);
  const re = await blobImg(await jpeg(c, 0.9)); g.drawImage(re, 0, 0); const b = g.getImageData(0, 0, W, H); const ela = LAB.elaStats(a.data, b.data, W, H);
  const map = g.createImageData(W, H); for (let i = 0; i < map.data.length; i += 4) { const d = Math.min(255, (Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2])) * 6); map.data[i] = d; map.data[i + 1] = d; map.data[i + 2] = d; map.data[i + 3] = 255; } g.putImageData(map, 0, 0);
  const s = document.createElement('canvas'), sw = 128, sh = Math.round(128 * H / W); s.width = sw; s.height = sh; const sg = s.getContext('2d', { willReadFrequently: true }); sg.drawImage(img, 0, 0, sw, sh); const p = sg.getImageData(0, 0, sw, sh).data, gray = new Uint8Array(sw * sh); for (let i = 0; i < gray.length; i++) gray[i] = (p[i * 4] * 0.3 + p[i * 4 + 1] * 0.59 + p[i * 4 + 2] * 0.11) | 0;
  const cm = LAB.copyMove(gray, sw, sh);
  const summary = { file: info, ela, copymove: cm, text: 'error levels: ' + ela.verdict + '; copy-move: ' + cm.verdict + '; file: ' + (info.jpeg ? 'JPEG, saved at about ' + info.quality + '% quality' : 'not a JPEG') + (info.notes.length ? '; ' + info.notes.join('; ') : '') };
  let m = null; if (ev) m = await F.saveMedia('error-level map', await jpeg(c, 0.9), ev, { from: fromId, how: 'error level analysis: the picture saved again at 90% and the difference brightened 6 times; bright patches re-compress differently' });
  return { summary, map: m };
}
async function checkPicture(file) {
  const r = await photoCheck(file, null, null); const box = $('lab_out');
  box.textContent = 'Checked "' + file.name + '" (' + file.size + ' bytes, fingerprint ' + (await F.sha256(file)).slice(0, 16) + '...):\n' + r.summary.text + '\nThese are signs to look into, not proof either way.';
  const id2 = Number($('lab_case').value); if (!id2 || !confirm('Add this picture to the selected case as a received item?')) return;
  const who = prompt('Who sent it, and how (for example: neighbour John, WhatsApp, 23 Dec 8pm)?', '') || 'not given';
  const ev = await F.saveEvent({ type: 'received', level: 'alert', text: 'Picture received from ' + who + ': ' + file.name, at: Date.now() }, { evidence: true, case: '' });
  const m = await F.saveMedia('received picture', file, ev, { meta: { received_from: who, name: file.name, check: r.summary.text } }); await F.updateEvent(ev.id, x => { x.media.push(m.id); x.photoCheck = r.summary; });
  const c = await tg.idb.get('cases', id2); c.events.push(ev.id); c.why[ev.id] = 'received from ' + who; await tg.idb.put('cases', c);
  await F.addCustody('received item added to ' + c.no, file.name, m.sha256, 'from ' + who); log('Added to ' + c.no);
}
// decodes the clip frame by frame (up to 15 s at 10 frames a second) and fingerprints each frame: its exact time, a SHA-256 of
// its pixels (320 x 240 copy) and a "looks the same" hash. Repeated or jumping frames show a frozen camera or a cut.
async function frameFingerprints(m, maxFrames = 150) {
  const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.src = URL.createObjectURL(m.blob);
  await new Promise(r => { v.onloadeddata = r; v.onerror = r; setTimeout(r, 8000); });
  let dur = v.duration; if (!isFinite(dur)) { v.currentTime = 1e6; await new Promise(r => { v.onseeked = r; setTimeout(r, 3000); }); dur = v.duration || v.currentTime || 12; v.currentTime = 0; }
  const step = Math.max(0.1, dur / maxFrames), c = document.createElement('canvas'); c.width = 320; c.height = 240; const g = c.getContext('2d', { willReadFrequently: true });
  const t9 = document.createElement('canvas'); t9.width = 9; t9.height = 8; const g9 = t9.getContext('2d', { willReadFrequently: true }); const list = []; const start = Date.parse(m.meta.start || '') || m.at;
  for (let t = 0; t < dur && list.length < maxFrames; t += step) {
    v.currentTime = t; await new Promise(r => { v.onseeked = r; setTimeout(r, 1500); });
    g.drawImage(v, 0, 0, 320, 240); const px = g.getImageData(0, 0, 320, 240).data; g9.drawImage(v, 0, 0, 9, 8); const q = g9.getImageData(0, 0, 9, 8).data, gray = []; for (let i = 0; i < q.length; i += 4) gray.push((q[i] + q[i + 1] + q[i + 2]) / 3);
    list.push({ t: Math.round(t * 1000) / 1000, wall: F.stamp(start + t * 1000), sha: (await F.sha256(px.buffer)).slice(0, 32), dhash: LAB.dHash(gray) });
  }
  URL.revokeObjectURL(v.src); return { list, check: LAB.frameCheck(list) };
}
// frame-by-frame viewer with the recorded time of each frame, zoom, and "save this frame" (a labelled still)
async function openViewer(vids, i) {
  const [m, ev] = vids[i], v = $('fv_video'); v.src = URL.createObjectURL(m.blob); $('viewer').style.display = 'flex'; st.viewer = { vids, i, m, ev, zoom: 1 };
  const fps = Number(m.meta.fps) || 30, start = Date.parse(m.meta.start || '') || m.at;
  const show = () => { $('fv_time').textContent = 'Clip #' + m.id + ' (' + (i + 1) + ' of ' + vids.length + ')  recorded ' + F.stamp(start + v.currentTime * 1000) + '  (' + v.currentTime.toFixed(3) + ' s into the clip)'; };
  v.ontimeupdate = show; v.onseeked = show; show(); F.addCustody('viewed frame by frame', 'video #' + m.id, m.sha256, '');
  $('fv_prev').onclick = () => { v.pause(); v.currentTime = Math.max(0, v.currentTime - 1 / fps); };
  $('fv_next').onclick = () => { v.pause(); v.currentTime = v.currentTime + 1 / fps; };
  $('fv_play').onclick = () => v.paused ? v.play() : v.pause();
  $('fv_zoom').onclick = () => { st.viewer.zoom = st.viewer.zoom >= 4 ? 1 : st.viewer.zoom * 2; v.style.transform = 'scale(' + st.viewer.zoom + ')'; };
  $('fv_other').onclick = () => openViewer(vids, (i + 1) % vids.length);
  $('fv_save').onclick = async () => {
    const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight; c.getContext('2d').drawImage(v, 0, 0);
    const at = F.stamp(start + v.currentTime * 1000), s = await F.saveMedia('frame still', await new Promise(r => c.toBlob(r, 'image/png')), ev, { from: m.id, how: 'frame at ' + v.currentTime.toFixed(3) + ' s into the original clip (recorded ' + at + '), saved without changes as PNG' });
    await F.updateEvent(ev.id, x => x.media.push(s.id)); log('Frame saved (' + at + ')');
  };
}
labInit();

// ---------------- phone safety: the iPhone's own App Privacy Report, read and checked here ----------------
function safetyInit() {
  $('sf_trusted').value = localStorage.getItem('pw_trusted') || ''; $('sf_trusted').onchange = e => localStorage.setItem('pw_trusted', e.target.value);
  $('sf_file').onchange = async ev => {
    const f = ev.target.files[0]; if (!f) return; const text = await f.text(), sha = await F.sha256(f);
    const r = analyseReport(text, { trusted: ($('sf_trusted').value || '').split(/[\s,]+/).filter(Boolean) }); st.safety = { r, name: f.name, sha };
    const L = [r.summary, ''];
    for (const fl of r.flags) L.push((fl.level === 'check' ? 'CHECK: ' : 'Look: ') + fl.text);
    L.push('', 'Apps that used the microphone or camera (times):');
    for (const a of r.table.filter(a => a.microphone || a.camera)) L.push('  ' + a.app + (a.known ? '' : '  (not marked as known)') + ': microphone ' + a.microphone + ', camera ' + a.camera + (a.night ? ', at night ' + a.night : '') + (a.longestMin ? ', longest ' + a.longestMin + ' min' : ''));
    if (r.span) L.push('', 'The report covers ' + new Date(r.span[0]).toLocaleString() + ' to ' + new Date(r.span[1]).toLocaleString() + ' (iOS keeps about 7 days).');
    L.push('', 'If an app is yours, add it to "Apps I know" so it is not flagged again. If you do not know an app: delete it, restart the phone, and run the laptop scan (Phone-Watcher.bat, option 7).');
    $('sf_out').textContent = L.join('\n');
    F.addCustody('phone safety check (App Privacy Report)', f.name, sha, r.summary);
  };
  $('sf_save').onclick = () => { if (!st.safety) return; const b = new Blob([$('sf_out').textContent], { type: 'text/plain' }); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'phone-safety-check-' + new Date().toISOString().slice(0, 10) + '.txt'; a.click(); };
}
safetyInit();
