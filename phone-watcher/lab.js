// Phone Watcher - the forensic lab: measuring and checking. Pure logic (no page), tested on the PC with node.
// Every number here is an ESTIMATE with its range and the reason; the recordings stay the record.

// ---------- height from a measured reference (a door frame you marked, of known height) ----------
// box = [x, y, w, h] of the person (0-1 units); ref = { top:[x,y], bottom:[x,y], metres }
// Works for someone standing close to the plane of the reference (next to the door). Further from it, the error grows.
export function heightEstimate(box, ref) {
  if (!ref || !ref.top || !ref.bottom || !ref.metres) return null;
  const refH = Math.abs(ref.bottom[1] - ref.top[1]); if (refH < 0.02) return null;
  const feet = box[1] + box[3], dy = Math.abs(feet - ref.bottom[1]), dx = Math.abs(box[0] + box[2] / 2 - ref.bottom[0]);
  const m = ref.metres * box[3] / refH;
  const spread = 0.04 + dy * 1.2 + Math.min(0.1, dx * 0.15);   // closer to the door's foot = surer
  return { metres: round(m, 2), low: round(m * (1 - spread), 2), high: round(m * (1 + spread), 2), sure: dy < 0.04 ? 'good' : dy < 0.1 ? 'fair' : 'weak',
    note: 'Compared with the marked door (' + ref.metres + ' m). Shoes, hair, hats and bending change it; ' + (dy < 0.04 ? 'the person stood level with the door' : 'the person was ' + (dy < 0.1 ? 'a little' : 'well') + ' in front of or behind the door, so it is less sure') + '.' };
}
// ---------- speed from a measured distance on the ground (two marked points, known metres apart) ----------
// path = [[ms, x, y], ...] of the vehicle's middle; cal = { a:[x,y], b:[x,y], metres }
export function speedEstimate(path, cal) {
  if (!cal || !cal.a || !cal.b || !cal.metres || !path || path.length < 3) return null;
  const ux = cal.b[0] - cal.a[0], uy = cal.b[1] - cal.a[1], L = Math.hypot(ux, uy); if (L < 0.02) return null;
  const mPerUnit = cal.metres / L, v = [];
  for (let i = 1; i < path.length; i++) {
    const dt = (path[i][0] - path[i - 1][0]) / 1000; if (dt <= 0) continue;
    const along = ((path[i][1] - path[i - 1][1]) * ux + (path[i][2] - path[i - 1][2]) * uy) / L;   // movement along the measured line
    v.push(Math.abs(along) * mPerUnit / dt * 3.6);
  }
  if (v.length < 2) return null; const s = [...v].sort((a, b) => a - b), q = p => s[Math.min(s.length - 1, Math.floor(p * s.length))];
  return { kmh: round(q(0.5), 0), low: round(q(0.2), 0), high: round(q(0.8), 0), slowest: round(s[0], 0), fastest: round(s[s.length - 1], 0),
    note: 'Measured along the marked line (' + cal.metres + ' m). Only the part of the movement along that line counts; the clip\'s frame rate limits how exact it is.' };
}
// ---------- error level analysis (ELA): areas that were pasted in or edited often re-compress differently ----------
// a, b = RGBA bytes of the picture and of the same picture saved again at a known quality
export function elaStats(a, b, w, h, cell = 16) {
  const gx = Math.ceil(w / cell), gy = Math.ceil(h / cell), grid = new Float32Array(gx * gy), cnt = new Uint32Array(gx * gy); let sum = 0, max = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, d = (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2])) / 3;
    sum += d; if (d > max) max = d; const g = Math.floor(y / cell) * gx + Math.floor(x / cell); grid[g] += d; cnt[g]++;
  }
  const means = Array.from(grid, (v, i) => v / (cnt[i] || 1)).sort((x, y) => x - y), med = means[Math.floor(means.length / 2)] || 0, top = means[Math.floor(means.length * 0.99)] || 0;
  const ratio = med > 0.05 ? top / med : top > 1 ? 10 : 1;
  return { mean: round(sum / (w * h), 2), max: round(max, 1), hotspot: round(ratio, 1),
    verdict: ratio > 6 ? 'some areas re-compress very differently from the rest: look at the bright patches (they CAN mean editing, but also sharp edges or text)' : ratio > 3.5 ? 'a few areas stand out a little; usually edges or fine detail' : 'even: no sign of pasted-in areas' };
}
// ---------- copy-move: the same patch of picture appearing twice (something cloned to hide or add) ----------
// gray = brightness 0-255 of a small copy of the picture (w x h); returns pairs of matching blocks far apart
export function copyMove(gray, w, h, B = 8) {
  const seen = new Map(), pairs = [];
  for (let y = 0; y + B <= h; y += B / 2) for (let x = 0; x + B <= w; x += B / 2) {
    let s = 0, s2 = 0, q = []; for (let yy = 0; yy < B; yy += B / 2) for (let xx = 0; xx < B; xx += B / 2) { let m = 0; for (let j = 0; j < B / 2; j++) for (let i = 0; i < B / 2; i++) m += gray[(y + yy + j) * w + x + xx + i]; m /= (B * B / 4); q.push(m); s += m; s2 += m * m; }
    const v = s2 / q.length - (s / q.length) ** 2; if (v < 60) continue;   // flat sky or wall: copies mean nothing there
    const key = q.map(m => Math.round(m / 6)).join(',');
    const o = seen.get(key); if (o && Math.hypot(o[0] - x, o[1] - y) > B * 4) pairs.push([o[0], o[1], x, y]); else if (!o) seen.set(key, [x, y]);
  }
  // pairs that move the same way together are a real clone; single ones are chance
  const shift = new Map(); for (const p of pairs) { const k = Math.round((p[2] - p[0]) / B) + ',' + Math.round((p[3] - p[1]) / B); shift.set(k, (shift.get(k) || 0) + 1); }
  const best = [...shift.entries()].sort((a, b) => b[1] - a[1])[0];
  return { pairs: pairs.length, cluster: best ? best[1] : 0, shift: best ? best[0] : '', verdict: best && best[1] >= 6 ? 'a patch of the picture appears twice (' + best[1] + ' matching blocks moved by the same amount): possible copy-and-paste editing' : 'no repeated patches found' };
}
// ---------- what the picture file says about itself (EXIF) and how it was saved (JPEG quality) ----------
export function jpegInfo(buf) {
  const d = new DataView(buf instanceof ArrayBuffer ? buf : buf.buffer), out = { jpeg: false, exif: {}, quality: null, tables: 0, notes: [] };
  if (d.byteLength < 4 || d.getUint16(0) !== 0xFFD8) { out.notes.push('not a JPEG picture'); return out; }
  out.jpeg = true; let p = 2; const q0 = [];
  while (p + 4 <= d.byteLength) {
    if (d.getUint8(p) !== 0xFF) break; const mk = d.getUint8(p + 1), len = d.getUint16(p + 2); if (mk === 0xDA || len < 2) break;
    if (mk === 0xE1 && d.getUint32(p + 4) === 0x45786966) Object.assign(out.exif, readExif(d, p + 10, len - 8));
    if (mk === 0xDB) { let q = p + 4; while (q < p + 2 + len) { const pt = d.getUint8(q), prec = pt >> 4, n = prec ? 128 : 64; out.tables++; if ((pt & 15) === 0) for (let i = 0; i < 64; i++) q0.push(prec ? d.getUint16(q + 1 + i * 2) : d.getUint8(q + 1 + i)); q += 1 + n; } }
    p += 2 + len;
  }
  if (q0.length >= 64) { const avg = q0.slice(0, 64).reduce((a, b) => a + b, 0) / 64; const s = avg * 100 / 57.6; out.quality = Math.max(1, Math.min(100, Math.round(s <= 100 ? (200 - s) / 2 : 5000 / s))); }
  const e = out.exif, sw = (e.Software || '').toLowerCase();
  if (/photoshop|gimp|lightroom|snapseed|picsart|facetune|canva|pixelmator|affinity|editor/.test(sw)) out.notes.push('saved by editing software: ' + e.Software);
  if (e.DateTime && e.DateTimeOriginal && e.DateTime !== e.DateTimeOriginal) out.notes.push('changed after it was taken (taken ' + e.DateTimeOriginal + ', saved ' + e.DateTime + ')');
  if (!Object.keys(e).length) out.notes.push('no camera details inside (often removed by messaging apps, which re-save pictures)');
  if (e.Make || e.Model) out.notes.push('camera: ' + [e.Make, e.Model].filter(Boolean).join(' '));
  if (e.GPS) out.notes.push('has location (GPS) data');
  return out;
}
const TAGS = { 0x010F: 'Make', 0x0110: 'Model', 0x0131: 'Software', 0x0132: 'DateTime', 0x9003: 'DateTimeOriginal', 0x9004: 'DateTimeDigitized', 0xA002: 'Width', 0xA003: 'Height', 0x8825: 'GPS', 0x8769: 'ExifIFD' };
function readExif(d, t, len) {
  const out = {}; if (t + 8 > d.byteLength) return out; const le = d.getUint16(t) === 0x4949, u16 = o => d.getUint16(t + o, le), u32 = o => d.getUint32(t + o, le);
  const ifd = (off, depth) => {
    if (off + 2 > len || depth > 2) return; const n = u16(off);
    for (let i = 0; i < n; i++) {
      const e = off + 2 + i * 12; if (e + 12 > len) break; const tag = u16(e), type = u16(e + 2), cnt = u32(e + 4), name = TAGS[tag]; if (!name) continue;
      if (tag === 0x8769) { ifd(u32(e + 8), depth + 1); continue; } if (tag === 0x8825) { out.GPS = true; continue; }
      if (type === 2) { const vo = cnt > 4 ? u32(e + 8) : e + 8; let s = ''; for (let k = 0; k < cnt - 1 && vo + k < len; k++) s += String.fromCharCode(d.getUint8(t + vo + k)); out[name] = s.trim(); }
      else if (type === 3) out[name] = u16(e + 8); else if (type === 4) out[name] = u32(e + 8);
    }
  };
  ifd(u32(4), 0); return out;
}
// ---------- the clips: is any time missing between them? ----------
export function gapCheck(clips) {
  const c = clips.filter(x => x.start && x.end).map(x => ({ ...x, s: Date.parse(x.start), e: Date.parse(x.end) })).sort((a, b) => a.s - b.s), gaps = [];
  for (let i = 1; i < c.length; i++) { const g = (c[i].s - c[i - 1].e) / 1000; if (g > 1.5) gaps.push({ from: c[i - 1].end, to: c[i].start, seconds: round(g, 1) }); }
  const cover = c.length ? (c[c.length - 1].e - c[0].s) / 1000 : 0;
  return { clips: c.length, covered: round(cover, 1), gaps, text: c.length ? (gaps.length ? gaps.length + ' gap(s) between clips: ' + gaps.map(g => g.seconds + ' s after ' + g.from).join('; ') : 'no gaps between the clips (' + round(cover, 1) + ' s covered)') : 'no clips' };
}
// ---------- what happened, in order, from the events and their tracks ----------
export function reconstruct(events) {
  const L = []; const fmt = t => new Date(t).toLocaleTimeString();
  for (const e of [...events].sort((a, b) => a.at - b.at)) {
    const tr = e.track; let s = fmt(e.at) + ' - ' + e.text;
    if (tr && tr.boxes && tr.boxes.length > 1) {
      const a = tr.boxes[0], b = tr.boxes[tr.boxes.length - 1], dir = b[1] + b[3] / 2 - (a[1] + a[3] / 2), side = b[1] + b[3] / 2 > 0.5 ? 'right' : 'left';
      s += ' Seen ' + fmt(tr.first) + ' to ' + fmt(tr.last) + ' (' + round((tr.last - tr.first) / 1000, 0) + ' s), moving ' + (Math.abs(dir) < 0.05 ? 'very little' : dir > 0 ? 'to the right' : 'to the left') + ', last seen on the ' + side + '.';
    }
    if (e.height) s += ' Height estimate ' + e.height.metres + ' m (' + e.height.low + ' to ' + e.height.high + ').';
    if (e.speed) s += ' Speed estimate ' + e.speed.kmh + ' km/h (' + e.speed.low + ' to ' + e.speed.high + ').';
    if (e.plate) s += ' Plate read ' + e.plate + '.';
    L.push(s);
  }
  return L;
}
// a small "looks the same" fingerprint of a frame (difference hash), to spot repeated or dropped frames
export function dHash(gray9x8) { let h = ''; for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) h += gray9x8[y * 9 + x] > gray9x8[y * 9 + x + 1] ? '1' : '0'; return parseInt(h.slice(0, 32), 2).toString(16).padStart(8, '0') + parseInt(h.slice(32), 2).toString(16).padStart(8, '0'); }
export function frameCheck(frames) {
  // frames: [{t, sha, dhash}] in time order; repeated identical frames or sudden jumps are noted
  let repeats = 0, jumps = 0; const ham = (a, b) => { let n = 0; for (let i = 0; i < a.length; i++) { let x = parseInt(a[i], 16) ^ parseInt(b[i], 16); while (x) { n += x & 1; x >>= 1; } } return n; };
  for (let i = 1; i < frames.length; i++) { if (frames[i].sha === frames[i - 1].sha) repeats++; else if (ham(frames[i].dhash, frames[i - 1].dhash) > 28) jumps++; }
  return { frames: frames.length, repeats, jumps, text: frames.length + ' frames fingerprinted; ' + repeats + ' exact repeats (a still scene or a frozen camera), ' + jumps + ' sudden changes (a cut, a light switched, or something passing close)' };
}
function round(v, n) { const k = 10 ** n; return Math.round(v * k) / k; }
