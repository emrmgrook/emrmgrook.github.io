// Phone Watcher - "possible same person" (face, and clothes + build) and number plates, run ON THIS PHONE only.
// Limits, the same as the laptop version:
//  - faces and bodies only for people this watcher itself recorded in YOUR door / entrance / room zone,
//    compared only with this watcher's own earlier events on this phone. No names, no online lookup.
//  - plates only for cars that stop or come back in YOUR street zone. No owner lookup.
//  - everything stays in this phone's browser storage and is deleted after 90 days, unless you mark it evidence.
// Results are HINTS for you to check, never proof. They run only on an alert's picture, not on every frame.
import { idb } from './tg.js';

export const KEEP_DAYS = 90;
const FACE_LIKELY = 0.45, FACE_MAYBE = 0.55;   // face-api distance (smaller = more alike)
let fa = null, faceReady = null, plateReady = null, ort = null, pdet = null, pocr = null, pcfg = null;

// ---------- faces (face-api: tiny face finder + 128-number face description) ----------
export async function loadFaces(base = 'models/face') {
  if (faceReady) return faceReady;
  faceReady = (async () => {
    fa = await import('./vendor/face-api.esm-nobundle.js');   // uses the page's one TensorFlow.js (import map in index.html)
    await fa.nets.tinyFaceDetector.loadFromUri(base);
    await fa.nets.faceLandmark68TinyNet.loadFromUri(base);
    await fa.nets.faceRecognitionNet.loadFromUri(base);
    return true;
  })().catch(e => { faceReady = null; throw e; });
  return faceReady;
}
// crop of one person (box in 0-1 units) from a canvas or video, enlarged so the face finder sees it well
export function cropCanvas(src, box, maxSide = 480, pad = 0.08) {
  const W = src.videoWidth || src.width, H = src.videoHeight || src.height;
  const x = Math.max(0, (box[0] - pad * box[2]) * W), y = Math.max(0, (box[1] - pad * box[3]) * H);
  const w = Math.min(W - x, box[2] * (1 + 2 * pad) * W), h = Math.min(H - y, box[3] * (1 + 2 * pad) * H);
  const s = Math.min(3, maxSide / Math.max(w, h));
  const c = document.createElement('canvas'); c.width = Math.max(8, Math.round(w * s)); c.height = Math.max(8, Math.round(h * s));
  c.getContext('2d').drawImage(src, x, y, w, h, 0, 0, c.width, c.height); return c;
}
export async function faceOf(personCanvas) {
  await loadFaces();
  const r = await fa.detectAllFaces(personCanvas, new fa.TinyFaceDetectorOptions({ inputSize: 416, scoreThreshold: 0.4 })).withFaceLandmarks(true).withFaceDescriptors();
  if (!r.length) return null;
  const best = r.sort((a, b) => b.detection.box.area - a.detection.box.area)[0];
  const b = best.detection.box;
  if (b.width < 24) return { small: true };
  const c = document.createElement('canvas'); const p = 0.25;
  const x = Math.max(0, b.x - b.width * p), y = Math.max(0, b.y - b.height * p), w = Math.min(personCanvas.width - x, b.width * (1 + 2 * p)), h = Math.min(personCanvas.height - y, b.height * (1 + 2 * p));
  c.width = 160; c.height = Math.round(160 * h / w); c.getContext('2d').drawImage(personCanvas, x, y, w, h, 0, 0, c.width, c.height);
  return { vec: Array.from(best.descriptor), score: Math.round(best.detection.score * 100) / 100, size: Math.round(b.width), thumb: await toBlob(c) };
}
export function faceDistance(a, b) { let s = 0; for (let i = 0; i < a.length; i++) s += (a[i] - b[i]) ** 2; return Math.sqrt(s); }

// ---------- clothes + build (a light "possibly the same person" sign; clothes can change, so weak) ----------
// colour mix of the upper body and the lower body, 8 hue groups + dark/grey/light, and body height
export function bodySig(personCanvas, box) {
  const c = personCanvas, g = c.getContext('2d'); const W = c.width, H = c.height;
  const part = (y0, y1) => {
    const d = g.getImageData(Math.round(W * 0.2), Math.round(H * y0), Math.max(1, Math.round(W * 0.6)), Math.max(1, Math.round(H * (y1 - y0)))).data;
    const hst = new Array(11).fill(0);
    for (let i = 0; i < d.length; i += 16) hst[bin(d[i], d[i + 1], d[i + 2])]++;
    const n = hst.reduce((a, b) => a + b, 0) || 1; return hst.map(v => v / n);
  };
  return { top: part(0.2, 0.5), legs: part(0.55, 0.9), h: box[3], feet: box[1] + box[3] };
}
function bin(r, g, b) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, s = mx === mn ? 0 : (mx - mn) / (255 - Math.abs(mx + mn - 255) || 1);
  if (s < 0.2) return l < 70 ? 8 : l < 170 ? 9 : 10;
  const d = mx - mn; let h; if (mx === r) h = ((g - b) / d) % 6; else if (mx === g) h = (b - r) / d + 2; else h = (r - g) / d + 4;
  return Math.floor(((h * 60 + 360) % 360) / 45);
}
export function bodyLike(a, b) {
  const cos = (x, y) => { let d = 0, nx = 0, ny = 0; for (let i = 0; i < x.length; i++) { d += x[i] * y[i]; nx += x[i] ** 2; ny += y[i] ** 2; } return d / (Math.sqrt(nx * ny) || 1); };
  const clothes = (cos(a.top, b.top) + cos(a.legs, b.legs)) / 2;
  const sameSpot = Math.abs(a.feet - b.feet) < 0.12;
  const build = sameSpot ? 1 - Math.min(1, Math.abs(a.h - b.h) / Math.max(a.h, b.h)) : 0.85;
  return Math.round((clothes * 0.8 + build * 0.2) * 100) / 100;
}

// ---------- remember a person from an alert, and look for earlier ones ----------
export async function rememberPerson(src, box, ev, opts = {}) {
  const pc = cropCanvas(src, box); const body = bodySig(pc, box);
  let face = null; try { if (opts.faces !== false) face = await faceOf(pc); } catch (e) { face = { error: String(e.message || e) }; }
  const all = await idb.all('people'); const now = ev.at || Date.now(); const hints = [];
  for (const p of all) {
    if (now - p.at < 2 * 60000) continue;                      // the same visit
    if (face && face.vec && p.face && p.face.vec) {
      const d = faceDistance(face.vec, p.face.vec);
      if (d < FACE_MAYBE) hints.push({ kind: 'face', d: Math.round(d * 100) / 100, sure: d < FACE_LIKELY ? 'likely' : 'maybe', at: p.at, text: p.text, id: p.id, thumb: p.face.thumb });
    } else if (p.body) {
      const s = bodyLike(body, p.body); if (s >= 0.93 && now - p.at < 3 * 86400000) hints.push({ kind: 'body', s, at: p.at, text: p.text, id: p.id });
    }
  }
  hints.sort((a, b) => (a.kind === 'face' ? a.d : 2 - a.s) - (b.kind === 'face' ? b.d : 2 - b.s));
  const id = await idb.put('people', { at: now, text: ev.text, type: ev.type, face: face && face.vec ? face : null, body, evidence: false });
  return { id, face, hints: hints.slice(0, 3), seenBefore: hints.length };
}
export function personHintText(r) {
  if (!r) return '';
  const out = [];
  if (r.face && r.face.vec) out.push('Face found (' + r.face.size + ' px).'); else if (r.face && r.face.small) out.push('Face too small to compare.'); else out.push('No clear face (body only).');
  for (const h of r.hints) {
    const when = new Date(h.at).toLocaleString();
    if (h.kind === 'face') out.push('Possibly the SAME PERSON as ' + when + ' (face, ' + h.sure + ', distance ' + h.d + '). A hint to check, not proof.');
    else out.push('Similar clothes and build as ' + when + ' (' + Math.round(h.s * 100) + '% alike). Weak hint: clothes are not a person.');
  }
  if (!r.hints.length) out.push('Not matched to anyone this phone recorded before.');
  return out.join('\n');
}

// ---------- number plates (onnxruntime-web + the two free plate models the laptop copies here) ----------
export async function loadPlates(base = 'models/plates') {
  if (plateReady) return plateReady;
  plateReady = (async () => {
    const r = await fetch(base + '/plate.json'); if (!r.ok) throw new Error('plate models were not copied here by the laptop setup');
    pcfg = await r.json();
    if (!globalThis.ort) await addScript('vendor/ort.wasm.min.js');
    ort = globalThis.ort; ort.env.wasm.wasmPaths = new URL('vendor/', location.href).href; ort.env.wasm.numThreads = 1;
    pdet = await ort.InferenceSession.create(base + '/plate_detector.onnx', { executionProviders: ['wasm'] });
    pocr = await ort.InferenceSession.create(base + '/plate_reader.onnx', { executionProviders: ['wasm'] });
    return true;
  })().catch(e => { plateReady = null; throw e; });
  return plateReady;
}
export function letterbox(rgb, W, H, S) {
  const r = Math.min(S / W, S / H), nw = Math.round(W * r), nh = Math.round(H * r), dx = Math.floor((S - nw) / 2), dy = Math.floor((S - nh) / 2);
  const out = new Float32Array(3 * S * S).fill(114 / 255);
  for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) {
    const sx = Math.min(W - 1, Math.floor(x / r)), sy = Math.min(H - 1, Math.floor(y / r)), i = (sy * W + sx) * 4, o = (y + dy) * S + (x + dx);
    out[o] = rgb[i] / 255; out[S * S + o] = rgb[i + 1] / 255; out[2 * S * S + o] = rgb[i + 2] / 255;
  }
  return { data: out, r, dx, dy };
}
export function parseDetections(data, dims, lb, W, H, minScore = 0.4) {
  const cols = dims[dims.length - 1], rows = data.length / cols, found = [];
  for (let i = 0; i < rows; i++) {
    const v = Array.from(data.slice(i * cols, (i + 1) * cols)); let x1, y1, x2, y2, score;
    if (cols === 7) [, x1, y1, x2, y2, , score] = v; else if (cols === 6) [x1, y1, x2, y2, score] = v; else continue;
    if (!(score >= minScore)) continue;
    const ux = q => Math.max(0, Math.min(W, (q - lb.dx) / lb.r)), uy = q => Math.max(0, Math.min(H, (q - lb.dy) / lb.r));
    found.push({ x1: ux(x1), y1: uy(y1), x2: ux(x2), y2: uy(y2), score });
  }
  return found.sort((a, b) => b.score - a.score);
}
export function decodePlate(probs, slots, alphabet, pad) {
  const n = alphabet.length; let text = '', conf = 1, used = 0;
  for (let s = 0; s < slots; s++) {
    let bi = 0, bp = -1; for (let k = 0; k < n; k++) { const p = probs[s * n + k]; if (p > bp) { bp = p; bi = k; } }
    const c = alphabet[bi]; if (c === pad) continue; text += c; conf *= bp; used++;
  }
  return { text, conf: used ? Math.pow(conf, 1 / used) : 0 };
}
// read the plate of one car on a canvas or video (box in 0-1 units)
export async function readPlate(src, box) {
  await loadPlates();
  const car = cropCanvas(src, box, 640, 0.04); const W = car.width, H = car.height;
  const rgb = car.getContext('2d').getImageData(0, 0, W, H).data;
  const S = pcfg.size || 384, lb = letterbox(rgb, W, H, S);
  const r = await pdet.run({ [pdet.inputNames[0]]: new ort.Tensor('float32', lb.data, [1, 3, S, S]) });
  const o = r[pdet.outputNames[0]]; const boxes = parseDetections(o.data, o.dims, lb, W, H);
  if (!boxes.length) return { text: '', conf: 0, note: 'no plate found on the car' };
  const b = boxes[0], h = pcfg.h || 64, w = pcfg.w || 128, ch = (pcfg.color || 'rgb') === 'grayscale' ? 1 : 3;
  const pc = document.createElement('canvas'); pc.width = w; pc.height = h;
  pc.getContext('2d').drawImage(car, b.x1, b.y1, Math.max(1, b.x2 - b.x1), Math.max(1, b.y2 - b.y1), 0, 0, w, h);
  const px = pc.getContext('2d').getImageData(0, 0, w, h).data, inp = new Uint8Array(h * w * ch);
  for (let i = 0, j = 0; i < px.length; i += 4) { if (ch === 1) inp[j++] = Math.round(px[i] * 0.299 + px[i + 1] * 0.587 + px[i + 2] * 0.114); else { inp[j++] = px[i]; inp[j++] = px[i + 1]; inp[j++] = px[i + 2]; } }
  const q = await pocr.run({ [pocr.inputNames[0]]: new ort.Tensor('uint8', inp, [1, h, w, ch]) });
  const n = pcfg.alphabet.length; let t = null;
  for (const name of pocr.outputNames) if (q[name].data.length === pcfg.slots * n) { t = q[name]; break; }
  if (!t) t = q[pocr.outputNames[0]];
  const d = decodePlate(Array.from(t.data), pcfg.slots, pcfg.alphabet, pcfg.pad || '_');
  const crop = document.createElement('canvas'); crop.width = Math.max(2, Math.round((b.x2 - b.x1) * 3)); crop.height = Math.max(2, Math.round((b.y2 - b.y1) * 3));
  crop.getContext('2d').drawImage(car, b.x1, b.y1, b.x2 - b.x1, b.y2 - b.y1, 0, 0, crop.width, crop.height);
  return { ...d, conf: Math.round(d.conf * 100) / 100, found: Math.round(b.score * 100) / 100, thumb: await toBlob(crop) };
}
// plates that differ by at most one letter count as "maybe the same" (a misread letter)
export function plateNear(a, b) {
  if (!a || !b) return false; if (a === b) return true; if (Math.abs(a.length - b.length) > 1) return false;
  if (a.length === b.length) { let d = 0; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) d++; return d <= 1; }
  const [s, l] = a.length < b.length ? [a, b] : [b, a];
  for (let i = 0; i < l.length; i++) if (l.slice(0, i) + l.slice(i + 1) === s) return true; return false;
}
export async function rememberPlate(src, box, ev, minConf = 0.6) {
  let p; try { p = await readPlate(src, box); } catch (e) { return { text: '', note: String(e.message || e) }; }
  const all = await idb.all('plates'); const now = ev.at || Date.now();
  const sure = p.text && p.text.length >= 4 && p.conf >= minConf;
  const before = sure ? all.filter(x => now - x.at > 5 * 60000 && plateNear(x.plate, p.text)) : [];
  if (sure) await idb.put('plates', { at: now, plate: p.text, conf: p.conf, text: ev.text, thumb: p.thumb, evidence: false });
  return { ...p, sure, before };
}
export function plateHintText(r) {
  if (!r) return '';
  if (!r.text) return 'Plate: not readable (' + (r.note || 'too far, dark or at an angle') + ').';
  if (!r.sure) return 'Plate: unsure reading "' + r.text + '" (' + Math.round(r.conf * 100) + '% sure), not kept.';
  let t = 'Plate (a hint to check): ' + r.text + ' (' + Math.round(r.conf * 100) + '% sure).';
  if (r.before.length) t += '\nThis plate (or one letter different) stopped here before: ' + r.before.slice(-5).map(x => new Date(x.at).toLocaleString() + (x.plate !== r.text ? ' as ' + x.plate : '')).join('; ') + '.';
  return t + ' No owner lookup is done.';
}

// ---------- keep 90 days, unless marked evidence ----------
export async function expireOld(days = KEEP_DAYS, now = Date.now()) {
  let n = 0;
  for (const s of ['people', 'plates', 'clips', 'media', 'events']) for (const x of await idb.all(s)) if (!x.evidence && now - x.at > days * 86400000) { await idb.del(s, x.id); n++; }
  return n;
}
export async function markEvidence(store, id, on = true) { const x = await idb.get(store, id); if (x) { x.evidence = on; await idb.put(store, x); } }

function addScript(src) { return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('could not load ' + src)); document.head.appendChild(s); }); }
function toBlob(c, q = 0.85) { return new Promise(res => c.toBlob(b => res(b), 'image/jpeg', q)); }
