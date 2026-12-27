// engine.js - Photo Clear: photo clearing that runs on the phone itself (no upload). Works on {data,width,height} RGBA.
(function (G) {
  const clamp = (v) => v < 0 ? 0 : v > 255 ? 255 : v;
  function boxBlur(src, w, h, r) { // separable box blur on one Float32 channel
    const tmp = new Float32Array(w * h), out = new Float32Array(w * h), d = 2 * r + 1;
    for (let y = 0; y < h; y++) { let s = 0; const o = y * w; for (let x = -r; x <= r; x++) s += src[o + Math.min(w - 1, Math.max(0, x))]; for (let x = 0; x < w; x++) { tmp[o + x] = s / d; s += src[o + Math.min(w - 1, x + r + 1)] - src[o + Math.max(0, x - r)]; } }
    for (let x = 0; x < w; x++) { let s = 0; for (let y = -r; y <= r; y++) s += tmp[Math.min(h - 1, Math.max(0, y)) * w + x]; for (let y = 0; y < h; y++) { out[y * w + x] = s / d; s += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x]; } }
    return out;
  }
  const split = (img) => { const n = img.width * img.height, c = [new Float32Array(n), new Float32Array(n), new Float32Array(n)]; for (let i = 0; i < n; i++) { c[0][i] = img.data[4 * i]; c[1][i] = img.data[4 * i + 1]; c[2][i] = img.data[4 * i + 2]; } return c; };
  const join = (img, c) => { const n = img.width * img.height; for (let i = 0; i < n; i++) { img.data[4 * i] = clamp(c[0][i]); img.data[4 * i + 1] = clamp(c[1][i]); img.data[4 * i + 2] = clamp(c[2][i]); } return img; };
  // measure: brightness, haze (dark channel), grain (difference from 3x3 blur on flat areas), colour cast
  function measure(img) {
    const { width: w, height: h, data } = img, n = w * h; const step = Math.max(1, Math.floor(Math.sqrt(n / 40000)));
    let sum = 0, cnt = 0, dark = 0, rs = 0, gs = 0, bs = 0; const L = new Float32Array(n);
    for (let i = 0; i < n; i++) L[i] = 0.299 * data[4 * i] + 0.587 * data[4 * i + 1] + 0.114 * data[4 * i + 2];
    const B = boxBlur(L, w, h, 1); let noise = [];
    for (let y = 1; y < h - 1; y += step) for (let x = 1; x < w - 1; x += step) { const i = y * w + x; sum += L[i]; cnt++; dark += Math.min(data[4 * i], data[4 * i + 1], data[4 * i + 2]); rs += data[4 * i]; gs += data[4 * i + 1]; bs += data[4 * i + 2]; const g = Math.abs(L[i + 1] - L[i - 1]) + Math.abs(L[i + w] - L[i - w]); if (g < 12) noise.push(Math.abs(L[i] - B[i])); }
    noise.sort((a, b) => a - b); const grain = noise.length ? noise[Math.floor(noise.length / 2)] * 1.4826 : 0;
    return { bright: sum / cnt, haze: dark / cnt, grain, cast: [rs / cnt, gs / cnt, bs / cnt] };
  }
  function plan(m) { return { dehaze: m.haze > 70 ? Math.min(0.8, (m.haze - 50) / 120) : 0, denoise: Math.min(1, m.grain / 6), brighten: m.bright < 90 ? Math.min(1, (110 - m.bright) / 80) : 0, balance: Math.max(...m.cast) - Math.min(...m.cast) > 18 ? 0.7 : 0, contrast: 0.5, sharpen: m.grain > 5 ? 0.35 : 0.6 }; }
  function dehaze(img, amt) { // dark channel prior, coarse transmission, guided-ish smoothing
    if (amt <= 0) return img; const { width: w, height: h, data } = img, n = w * h; const dc = new Float32Array(n); for (let i = 0; i < n; i++) dc[i] = Math.min(data[4 * i], data[4 * i + 1], data[4 * i + 2]);
    const r = Math.max(3, Math.round(Math.min(w, h) / 80)); let mn = dc.slice(); const tmp = new Float32Array(n);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let m = 255; for (let k = Math.max(0, x - r); k <= Math.min(w - 1, x + r); k += 2) m = Math.min(m, mn[y * w + k]); tmp[y * w + x] = m; }
    for (let x = 0; x < w; x++) for (let y = 0; y < h; y++) { let m = 255; for (let k = Math.max(0, y - r); k <= Math.min(h - 1, y + r); k += 2) m = Math.min(m, tmp[k * w + x]); mn[y * w + x] = m; }
    const sorted = Array.from(mn.filter((_, i) => i % 7 === 0)).sort((a, b) => b - a); const A = Math.max(150, sorted[Math.floor(sorted.length * 0.001)] || 220);
    const t = boxBlur(mn.map((v) => 1 - amt * 0.95 * v / A), w, h, r);
    for (let i = 0; i < n; i++) { const tt = Math.max(0.35, t[i]); for (let c = 0; c < 3; c++) data[4 * i + c] = clamp((data[4 * i + c] - A) / tt + A); } return img;
  }
  function denoise(img, amt) { // edge-preserving: blend toward a blur only where the local difference is small (grain), keep edges
    if (amt <= 0) return img; const { width: w, height: h } = img; const c = split(img); const k = 8 + 26 * amt;
    for (let ch = 0; ch < 3; ch++) { const b = boxBlur(boxBlur(c[ch], w, h, 1 + Math.round(amt * 2)), w, h, 1); for (let i = 0; i < c[ch].length; i++) { const d = c[ch][i] - b[i]; const wgt = Math.exp(-(d * d) / (2 * k * k)); c[ch][i] = b[i] + d * (1 - wgt * (0.6 + 0.4 * amt)); } }
    return join(img, c);
  }
  function balance(img, amt) { if (amt <= 0) return img; const m = measure(img).cast; const g = (m[0] + m[1] + m[2]) / 3; const f = m.map((v) => 1 + amt * (g / Math.max(1, v) - 1)); const d = img.data; for (let i = 0; i < d.length; i += 4) { d[i] = clamp(d[i] * f[0]); d[i + 1] = clamp(d[i + 1] * f[1]); d[i + 2] = clamp(d[i + 2] * f[2]); } return img; }
  function levels(img, brighten, contrast) { // stretch 0.5%..99.5%, gamma lift for dark photos
    const d = img.data, hist = new Uint32Array(256); for (let i = 0; i < d.length; i += 4) hist[(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) | 0]++;
    const n = d.length / 4; let a = 0, s = 0; while (a < 255 && (s += hist[a]) < n * 0.005 * contrast) a++; let b = 255; s = 0; while (b > 0 && (s += hist[b]) < n * 0.005 * contrast) b--;
    if (b - a < 30) { a = 0; b = 255; } const gam = 1 - 0.45 * brighten; const lut = new Uint8ClampedArray(256); for (let v = 0; v < 256; v++) lut[v] = 255 * Math.pow(Math.min(1, Math.max(0, (v - a) / (b - a))), gam);
    for (let i = 0; i < d.length; i += 4) { d[i] = lut[d[i]]; d[i + 1] = lut[d[i + 1]]; d[i + 2] = lut[d[i + 2]]; } return img;
  }
  function clarity(img, amt) { if (amt <= 0) return img; const { width: w, height: h } = img; const c = split(img); const r = Math.max(4, Math.round(Math.min(w, h) / 60)); for (let ch = 0; ch < 3; ch++) { const b = boxBlur(boxBlur(c[ch], w, h, r), w, h, r); for (let i = 0; i < c[ch].length; i++) c[ch][i] += amt * 0.6 * (c[ch][i] - b[i]); } return join(img, c); }
  function sharpen(img, amt) { if (amt <= 0) return img; const { width: w, height: h } = img; const c = split(img); for (let ch = 0; ch < 3; ch++) { const b = boxBlur(c[ch], w, h, 1); for (let i = 0; i < c[ch].length; i++) { const d = c[ch][i] - b[i]; if (Math.abs(d) > 2) c[ch][i] += amt * 1.6 * d; } } return join(img, c); }
  function upscale2(img) { // bicubic (Catmull-Rom) 2x
    const { width: w, height: h, data } = img, W = w * 2, H = h * 2, out = new Uint8ClampedArray(W * H * 4);
    const cr = (p0, p1, p2, p3, t) => p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)));
    const px = (x, y, c) => data[4 * (Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))) + c];
    for (let Y = 0; Y < H; Y++) { const sy = (Y + 0.5) / 2 - 0.5, y0 = Math.floor(sy), ty = sy - y0; for (let X = 0; X < W; X++) { const sx = (X + 0.5) / 2 - 0.5, x0 = Math.floor(sx), tx = sx - x0; for (let c = 0; c < 3; c++) { const r = []; for (let j = -1; j <= 2; j++) r.push(cr(px(x0 - 1, y0 + j, c), px(x0, y0 + j, c), px(x0 + 1, y0 + j, c), px(x0 + 2, y0 + j, c), tx)); out[4 * (Y * W + X) + c] = cr(r[0], r[1], r[2], r[3], ty); } out[4 * (Y * W + X) + 3] = 255; } }
    return { width: W, height: H, data: out };
  }
  // average several frames of a still scene (video): grain drops by about the square root of the frame count
  function stack(frames) { const n = frames.length, d0 = frames[0].data, out = new Uint8ClampedArray(d0.length); for (let i = 0; i < d0.length; i++) { if ((i & 3) === 3) { out[i] = 255; continue; } const v = []; for (const f of frames) v.push(f.data[i]); v.sort((a, b) => a - b); out[i] = n >= 5 ? (v[Math.floor(n / 2) - 1] + v[Math.floor(n / 2)] + v[Math.ceil(n / 2)]) / 3 : v.reduce((s, x) => s + x, 0) / n; } return { width: frames[0].width, height: frames[0].height, data: out }; }
  function run(img, s) { denoise(img, s.denoise); dehaze(img, s.dehaze); denoise(img, s.denoise * 0.6); balance(img, s.balance); levels(img, s.brighten, 0.5 + s.contrast); clarity(img, s.contrast * 0.6); sharpen(img, s.sharpen); return s.upscale ? upscale2(img) : img; }
  G.PhotoClear = { measure, plan, dehaze, denoise, balance, levels, clarity, sharpen, upscale2, stack, run, boxBlur };
})(typeof window !== 'undefined' ? window : globalThis);
