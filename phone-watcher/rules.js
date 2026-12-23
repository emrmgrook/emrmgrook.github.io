// Phone Watcher - the watching rules. Pure logic (no camera, no page), so it can be tested on the PC with node.
// Everything is in "screen units": x and y from 0 to 1 across the camera picture.
// A finding is a SIGN to review, never proof. Nothing here judges people by how they look.

export const VERSION = '1.0.0';

export const DEFAULTS = {
  mode: 'street',          // 'room' = hotel room / unit inside (anyone who appears is an alarm while armed); 'street' = balcony / doorway
  armed: true,             // room mode only: armed when you are out of the room
  loiterSec: 60,           // someone stays in the street zone this long
  watchSec: 20,            // stays and keeps facing this way
  carStopSec: 20,          // a car, van, bus or motorbike stays still this long
  bagLeftSec: 60,          // a bag stays with no one near it
  bagAloneSec: 20,
  kids: true,              // child-sized person going out with no adult-sized person near
  childRatio: 0.66,
  crowdMin: 8,             // this many people at once = crowd notice
  slowFactor: 0.35,        // a vehicle slows to this share of its speed in the street zone
  cooldownSec: 90,         // the same kind of message at most once in this time (red alarms are not held back)
  minFrames: 2,            // a thing must be seen in this many checks before it counts
};

export const GROUPS = {
  person: 'person',
  car: 'vehicle', truck: 'vehicle', bus: 'vehicle', motorcycle: 'vehicle', bicycle: 'bike',
  backpack: 'bag', handbag: 'bag', suitcase: 'bag',
  'cell phone': 'phone', cat: 'animal', dog: 'animal', bird: 'animal',
};

const KEEP_MS = { person: 4000, vehicle: 10000, bag: 15000, bike: 4000, animal: 4000, phone: 1500 };

export function centre(b) { return [b[0] + b[2] / 2, b[1] + b[3] / 2]; }
export function feet(b) { return [b[0] + b[2] / 2, b[1] + b[3]]; }
export function iou(a, b) {
  const x1 = Math.max(a[0], b[0]), y1 = Math.max(a[1], b[1]);
  const x2 = Math.min(a[0] + a[2], b[0] + b[2]), y2 = Math.min(a[1] + a[3], b[1] + b[3]);
  const i = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  const u = a[2] * a[3] + b[2] * b[3] - i;
  return u > 0 ? i / u : 0;
}
// share of box a that lies inside box b
export function inside(a, b) { const x1 = Math.max(a[0], b[0]), y1 = Math.max(a[1], b[1]), x2 = Math.min(a[0] + a[2], b[0] + b[2]), y2 = Math.min(a[1] + a[3], b[1] + b[3]); const ar = a[2] * a[3]; return ar > 0 ? Math.max(0, x2 - x1) * Math.max(0, y2 - y1) / ar : 0; }
export function dist(p, q) { return Math.hypot(p[0] - q[0], p[1] - q[1]); }
// point inside a polygon [[x,y],...] (ray casting)
export function inPoly(pt, poly) {
  if (!poly || poly.length < 3) return false;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if (((yi > pt[1]) !== (yj > pt[1])) && (pt[0] < (xj - xi) * (pt[1] - yi) / ((yj - yi) || 1e-9) + xi)) inside = !inside;
  }
  return inside;
}
// a person is "in" a zone when their feet or the middle of their body is inside it
export function boxIn(box, poly) { return inPoly(feet(box), poly) || inPoly(centre(box), poly); }

// is this pose facing the camera? nose and both eyes seen, shoulders spread
export function facingCamera(kp) {
  if (!kp) return null;
  const g = n => kp.find(k => k.name === n && (k.score ?? 1) >= 0.3);
  const nose = g('nose'), le = g('left_eye'), re = g('right_eye'), ls = g('left_shoulder'), rs = g('right_shoulder');
  if (!nose && !le && !re) return (ls || rs) ? false : null;   // only the back or nothing usable
  if (nose && le && re) {
    if (ls && rs) { const sw = Math.abs(ls.x - rs.x), ew = Math.abs(le.x - re.x); return sw > 0 && ew / sw > 0.12; }
    return true;
  }
  return false;
}
// hands raised to face level (holding something up)
export function handsUp(kp) {
  if (!kp) return false;
  const g = n => kp.find(k => k.name === n && (k.score ?? 1) >= 0.3);
  const ls = g('left_shoulder'), rs = g('right_shoulder'), lw = g('left_wrist'), rw = g('right_wrist');
  const sy = Math.min(ls ? ls.y : 9, rs ? rs.y : 9);
  if (sy > 1) return false;
  return !!((lw && lw.y < sy) || (rw && rw.y < sy));
}

export class Watcher {
  constructor(settings = {}, zones = {}, history = []) {
    this.s = { ...DEFAULTS, ...settings };
    this.zones = { door: zones.door || [], street: zones.street || [] };
    this.tracks = [];
    this.nextId = 1;
    this.lastSent = {};
    this.carHistory = history;            // [{cls, colour, at}] stopped vehicles, kept by the page
    this.counts = { passing: 0, vehicles: 0, alerts: 0 };
    this.adultH = [];                      // [time, height, feetY] of adult-sized people, for the child check
  }
  setZones(z) { this.zones = { door: z.door || [], street: z.street || [] }; }
  setSettings(s) { this.s = { ...this.s, ...s }; }

  // dets: [{cls, box:[x,y,w,h], score, colour?}], poses: [{keypoints:[{name,x,y,score}], box}], now: ms
  update(now, dets, poses = []) {
    const out = [];
    const items = dets.filter(d => GROUPS[d.cls]).map(d => ({ ...d, group: GROUPS[d.cls] }));
    // match detections to tracks of the same group
    const used = new Set();
    for (const d of items) {
      let best = null, bestScore = 0;
      for (const t of this.tracks) {
        if (t.group !== d.group || used.has(t.id) || t.gone) continue;
        const sc = iou(t.box, d.box) + (dist(centre(t.box), centre(d.box)) < 0.12 ? 0.25 : 0);
        if (sc > bestScore) { bestScore = sc; best = t; }
      }
      if (best && bestScore >= 0.2) { this.#move(best, d, now); used.add(best.id); }
      else { const t = this.#newTrack(d, now); used.add(t.id); }
    }
    // poses go to the person they overlap most
    for (const p of poses) {
      const pb = p.box || poseBox(p.keypoints); if (!pb) continue;
      let best = null, bi = 0;
      // the pose belongs to the person box that holds most of it
      for (const t of this.tracks) if (t.group === 'person' && t.last === now) { const v = inside(pb, t.box); if (v > bi) { bi = v; best = t; } }
      if (best && bi > 0.5) this.#pose(best, p.keypoints, now);
    }
    const phones = items.filter(d => d.group === 'phone');
    for (const t of this.tracks) if (t.group === 'person' && t.last === now) {
      const top = [t.box[0], t.box[1], t.box[2], t.box[3] * 0.45];
      if (phones.some(ph => iou(top, ph.box) > 0 || inPoly(centre(ph.box), rect(top)))) t.phoneUp = (t.phoneUp || 0) + 1;
    }
    // rules on live tracks
    for (const t of this.tracks) if (!t.gone && t.last === now) this.#rules(t, now, out);
    // a crowd, or many people moving away fast at the same moment (scatter)
    const people = this.tracks.filter(t => t.group === 'person' && !t.gone && t.last === now && t.frames >= this.s.minFrames);
    if (people.length >= this.s.crowdMin) out.push({ type: 'crowd', level: 'alert', text: 'REVIEW THIS: a crowd of ' + people.length + ' people in view.', box: null });
    const fast = people.filter(t => { const p = t.path, n = p.length; if (n < 3) return false; const a = p[n - 3], b = p[n - 1], dt = (b[0] - a[0]) / 1000; return dt > 0 && Math.hypot(b[1] - a[1], b[2] - a[2]) / dt > 0.25; });
    if (fast.length >= 4) out.push({ type: 'scatter', level: 'alert', text: 'REVIEW THIS (signs, not proof): ' + fast.length + ' people moved away fast at the same moment.', box: null });
    // tracks that ended
    for (const t of this.tracks) {
      if (t.gone) continue;
      if (now - t.last > (KEEP_MS[t.group] || 4000)) { t.gone = true; this.#ended(t, now, out); }
    }
    this.tracks = this.tracks.filter(t => !t.gone || now - t.last < 120000);
    if (this.tracks.length > 300) this.tracks = this.tracks.slice(-300);
    return this.#gate(out, now);
  }

  #newTrack(d, now) {
    const t = { id: this.nextId++, group: d.group, cls: d.cls, box: d.box, first: now, last: now, frames: 1, path: [[now, ...centre(d.box)]], boxes: [[now, ...d.box]],
      colour: d.colour || '', stillSince: now, stillAt: centre(d.box), fired: new Set(), poseN: 0, faceN: 0, handsN: 0, phoneUp: 0,
      doorSeen: false, doorLast: false, streetSince: 0, nearSince: now };
    this.#zones(t, now);
    this.tracks.push(t); return t;
  }
  #move(t, d, now) {
    t.box = d.box; t.last = now; t.frames++; t.path.push([now, ...centre(d.box)]); if (t.path.length > 400) t.path.shift();
    t.boxes.push([now, ...d.box]); if (t.boxes.length > 400) t.boxes.shift();   // the whole route, for the forensic lab
    if (d.colour) t.colour = d.colour;
    if (dist(centre(d.box), t.stillAt) > 0.04) { t.stillAt = centre(d.box); t.stillSince = now; }
    this.#zones(t, now);
  }
  #zones(t, now) {
    const inDoor = boxIn(t.box, this.zones.door), inStreet = boxIn(t.box, this.zones.street);
    t.doorLast = inDoor; if (inDoor) t.doorSeen = true;
    if (inStreet) { if (!t.streetSince) t.streetSince = now; } else t.streetSince = 0;
    if (t.group === 'person') {
      if (this.#childSized(t, now) === false) t.adultish = true;   // adult-sized people keep teaching the size check
    }
  }
  #pose(t, kp, now) {
    const f = facingCamera(kp);
    if (f !== null) { t.poseN++; if (f) t.faceN++; else t.awayN = (t.awayN || 0) + 1; }
    if (handsUp(kp)) t.handsN++;
    if (crouching(kp)) t.crouchN = (t.crouchN || 0) + 1;
    if (handOverFace(kp)) t.hideN = (t.hideN || 0) + 1;
  }
  // true = child-sized, false = adult-sized, null = can't tell yet
  #childSized(t, now) {
    const h = t.box[3], fy = t.box[1] + t.box[3];
    this.adultH = this.adultH.filter(a => now - a[0] < 30 * 60000);
    const ref = this.adultH.filter(a => Math.abs(a[2] - fy) < 0.15).map(a => a[1]).sort((a, b) => a - b);
    if (ref.length < 3) {
      // with no reference yet, only a body that fills most of the picture height counts as adult-sized
      if (h > 0.55) { this.adultH.push([now, h, fy]); return false; }
      return null;
    }
    const med = ref[Math.floor(ref.length / 2)];
    if (h >= med * 0.85) { this.adultH.push([now, h, fy]); if (this.adultH.length > 500) this.adultH.shift(); return false; }
    return h < med * this.s.childRatio ? true : null;
  }

  #rules(t, now, out) {
    const s = this.s, ok = t.frames >= s.minFrames, z = this.zones, hasStreet = z.street.length >= 3, hasDoor = z.door.length >= 3;
    if (!ok) return;
    const fire = (key, ev) => { if (t.fired.has(key)) return; t.fired.add(key); out.push({ ...ev, trackId: t.id, track: trackOf(t), box: t.box, cls: t.cls }); };
    if (t.group === 'person') {
      if (s.mode === 'room' && s.armed) fire('room', { type: 'room-entry', level: 'red', text: 'RED ALARM: someone is in the room' + (t.doorSeen ? ' (came in by the door)' : '') + '.' });
      if (hasDoor && t.doorLast && s.mode !== 'room') fire('door', { type: 'door', level: 'alert', text: 'Someone is at the door.' });
      const stay = t.streetSince ? (now - t.streetSince) / 1000 : 0;
      if (hasStreet && stay >= s.loiterSec) fire('loiter', { type: 'loiter', level: 'alert', text: 'REVIEW THIS (signs, not proof): someone has stayed in the street zone for ' + Math.round(stay) + ' seconds.' });
      if (hasStreet && stay >= s.watchSec && t.poseN >= 6 && t.faceN / t.poseN >= 0.7)
        fire('watch', { type: 'watching', level: 'alert', text: 'REVIEW THIS (signs, not proof): someone stayed ' + Math.round(stay) + ' seconds and kept facing this way (' + Math.round(100 * t.faceN / t.poseN) + '% of the time).' });
      if ((t.phoneUp >= 3 && (t.faceN >= 2 || t.handsN >= 2)) && (hasStreet ? t.streetSince : true))
        fire('film', { type: 'filming', level: 'alert', text: 'REVIEW THIS (signs, not proof): someone held a phone up while facing this way.' });
    }
    if (t.group === 'person') {
      const stay = (now - t.first) / 1000, nearDoor = hasDoor && (t.doorSeen || t.doorLast);
      if (t.crouchN >= 4 && (nearDoor || (hasStreet && t.streetSince))) fire('crouch', { type: 'crouching', level: 'alert', text: 'REVIEW THIS (signs, not proof): someone crouched down ' + (nearDoor ? 'at the door' : 'in the street zone') + ' for a while.' });
      if (nearDoor && stay >= 15 && t.poseN >= 6 && (t.awayN || 0) / t.poseN >= 0.9) fire('hidden', { type: 'face-hidden', level: 'alert', text: 'REVIEW THIS (signs, not proof): someone stayed at the door ' + Math.round(stay) + ' seconds keeping their face away from the camera.' });
      if (nearDoor && stay >= 15 && (t.hideN || 0) >= Math.max(4, t.poseN * 0.4)) fire('hidden2', { type: 'face-hidden', level: 'alert', text: 'REVIEW THIS (signs, not proof): someone at the door kept a hand over their face.' });
      if (stay >= 20 && turns(t.path, now - 60000) >= 3 && (nearDoor || (hasStreet && t.streetSince))) fire('pace', { type: 'pacing', level: 'alert', text: 'REVIEW THIS (signs, not proof): someone walked back and forth several times ' + (nearDoor ? 'at the door' : 'in front') + '.' });
      // someone in the street zone while a child-sized person is near the door
      if (hasStreet && t.streetSince && t.adultish && (now - t.streetSince) / 1000 >= 8 && this.tracks.some(c => c !== t && c.group === 'person' && !c.gone && now - c.last < 1500 && this.#childSized(c, now) === true))
        fire('childwatch', { type: 'child-watched', level: 'alert', text: 'Someone has stopped in the street zone while a child-sized person is near (size is a guess). Recording.' });
    }
    if (t.group === 'vehicle' && (hasStreet ? t.streetSince : true) && t.path.length >= 6 && !t.fired.has('stop')) {
      const v = speeds(t.path); if (v.first > 0.02 && v.min < v.first * this.s.slowFactor && v.last > v.min * 1.5)
        fire('slow', { type: 'vehicle-slowed', level: 'alert', text: 'A ' + (t.colour ? t.colour + ' ' : '') + t.cls + ' slowed right down in front, then drove on. Recorded.' });
    }
    if (t.group === 'vehicle') {
      const still = (now - t.stillSince) / 1000, inSt = hasStreet ? !!t.streetSince : true;
      if (inSt && still >= s.carStopSec && !t.fired.has('stop')) {
        const name = (t.colour ? t.colour + ' ' : '') + t.cls;
        const same = this.carHistory.filter(h => h.cls === t.cls && h.colour && h.colour === t.colour && now - h.at > 5 * 60000 && now - h.at < 7 * 86400000);
        this.carHistory.push({ cls: t.cls, colour: t.colour, at: now }); if (this.carHistory.length > 500) this.carHistory.shift();
        fire('stop', { type: 'car-stopped', level: 'alert', text: 'A ' + name + ' stopped and has stayed ' + Math.round(still) + ' seconds.' });
        if (same.length) fire('return', { type: 'car-returned', level: 'alert', text: 'REVIEW THIS (signs, not proof): a similar-looking ' + name + ' also stopped here ' + same.length +
          ' time(s) in the last 7 days (last ' + ago(now - same[same.length - 1].at) + '). Same colour and type only, not a number plate check.' });
      }
    }
    if (t.group === 'bag') {
      const still = (now - t.stillSince) / 1000;
      const near = this.tracks.some(p => p.group === 'person' && !p.gone && now - p.last < 1500 && dist(centre(p.box), centre(t.box)) < 0.15);
      if (near) t.nearSince = now;
      const alone = (now - t.nearSince) / 1000;
      if (still >= s.bagLeftSec && alone >= s.bagAloneSec)
        fire('bag', { type: 'bag-left', level: 'alert', text: 'REVIEW THIS (signs, not proof): a ' + t.cls + ' has stayed in one place for ' + Math.round(still) + ' seconds with no one near it.' });
    }
  }

  #ended(t, now, out) {
    if (t.fired.size) out.push({ type: 'track-end', level: 'log', text: '', trackId: t.id, track: trackOf(t), box: t.box, cls: t.cls });   // the full route, once it is over
    if (t.group === 'person' && t.frames >= this.s.minFrames) {
      const hasDoor = this.zones.door.length >= 3;
      const viaDoor = hasDoor && t.doorLast;
      if (viaDoor && this.s.mode !== 'room') out.push({ type: 'entered', level: this.s.armed ? 'red' : 'alert', text: (this.s.armed ? 'RED ALARM: ' : '') + 'someone went in through the door.', trackId: t.id, track: trackOf(t), box: t.box, cls: t.cls });
      if (this.s.kids) {
        const child = this.#childSized(t, now) === true;
        const leftEdge = viaDoor || (this.zones.street.length >= 3 && t.streetSince);
        const adultNear = this.tracks.some(p => p !== t && p.group === 'person' && p.adultish && now - p.last < 10000);
        if (child && leftEdge && !adultNear) out.push({ type: 'child-alone', level: 'red', text: 'A child-sized person went out ' + (viaDoor ? 'through the door' : 'into the street zone') + ' with no adult-sized person near (size is a guess).', trackId: t.id, track: trackOf(t), box: t.box, cls: t.cls });
      }
      if (!t.fired.size && !viaDoor) this.counts.passing++;
    }
    if (t.group === 'vehicle' && t.frames >= this.s.minFrames && !t.fired.has('stop')) this.counts.vehicles++;
  }

  // one of each kind per cooldown; red always goes
  #gate(out, now) {
    const keep = [];
    for (const e of out) {
      if (e.type === 'track-end') { keep.push({ ...e, at: now }); continue; }
      if (e.level !== 'red' && this.lastSent[e.type] && now - this.lastSent[e.type] < this.s.cooldownSec * 1000) continue;
      this.lastSent[e.type] = now; this.counts.alerts++; keep.push({ ...e, at: now });
    }
    return keep;
  }
}

export function crouching(kp) {
  const g = n => (kp || []).find(k => k.name === n && (k.score ?? 1) >= 0.3);
  const h = g('left_hip') || g('right_hip'), k = g('left_knee') || g('right_knee'), s = g('left_shoulder') || g('right_shoulder');
  return !!(h && k && s && (k.y - h.y) < (h.y - s.y) * 0.35);
}
export function handOverFace(kp) {
  const g = n => (kp || []).find(k => k.name === n && (k.score ?? 1) >= 0.3);
  const nose = g('nose') || g('left_eye') || g('right_eye'), lw = g('left_wrist'), rw = g('right_wrist'), ls = g('left_shoulder'), rs = g('right_shoulder');
  if (!nose || !ls || !rs) return false; const sw = Math.abs(ls.x - rs.x) || 0.05;
  return [lw, rw].some(w => w && Math.hypot(w.x - nose.x, w.y - nose.y) < sw * 0.6);
}
// direction changes (left-right) in the path since a time
export function turns(path, since) {
  const p = path.filter(q => q[0] >= since); let n = 0, dir = 0;
  for (let i = 2; i < p.length; i++) { const dx = p[i][1] - p[i - 2][1]; if (Math.abs(dx) < 0.03) continue; const d = Math.sign(dx); if (dir && d !== dir) n++; dir = d; }
  return n;
}
// speed (screen widths per second) at the start, the slowest, and the latest
export function speeds(path) {
  const v = []; for (let i = 1; i < path.length; i++) { const dt = (path[i][0] - path[i - 1][0]) / 1000; if (dt > 0) v.push(Math.hypot(path[i][1] - path[i - 1][1], path[i][2] - path[i - 1][2]) / dt); }
  if (v.length < 4) return { first: 0, min: 0, last: 0 };
  const avg = a => a.reduce((x, y) => x + y, 0) / a.length; const k = Math.max(2, Math.floor(v.length / 4));
  let min = Infinity; for (let i = k; i + 2 <= v.length - k + 2 && i + 2 <= v.length; i++) min = Math.min(min, avg(v.slice(i, i + 2)));
  return { first: avg(v.slice(0, k)), min: min === Infinity ? avg(v) : min, last: avg(v.slice(-k)) };
}
// a copy of a track's route (up to 120 points) to keep with the event
export function trackOf(t) { const b = t.boxes || []; const step = Math.max(1, Math.ceil(b.length / 120)); return { id: t.id, cls: t.cls, first: t.first, last: t.last, colour: t.colour || '', boxes: b.filter((_, i) => i % step === 0 || i === b.length - 1).map(x => x.map((v, j) => j ? Math.round(v * 1000) / 1000 : v)) }; }
export function poseBox(kp) {
  const pts = (kp || []).filter(k => (k.score ?? 1) >= 0.3); if (pts.length < 3) return null;
  const xs = pts.map(k => k.x), ys = pts.map(k => k.y);
  const x = Math.min(...xs), y = Math.min(...ys); return [x, y, Math.max(...xs) - x, Math.max(...ys) - y];
}
function rect(b) { return [[b[0], b[1]], [b[0] + b[2], b[1]], [b[0] + b[2], b[1] + b[3]], [b[0], b[1] + b[3]]]; }
export function ago(ms) {
  const m = Math.round(ms / 60000); if (m < 60) return m + ' min ago';
  const h = Math.round(m / 60); if (h < 48) return h + ' h ago'; return Math.round(h / 24) + ' days ago';
}
// plain colour name from average r,g,b of a vehicle's middle part
export function colourName(r, g, b) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, s = mx === mn ? 0 : (mx - mn) / (255 - Math.abs(mx + mn - 255) || 1);
  if (s < 0.18) return l < 60 ? 'black' : l < 140 ? 'grey' : l < 200 ? 'silver' : 'white';
  let h; const d = mx - mn;
  if (mx === r) h = ((g - b) / d) % 6; else if (mx === g) h = (b - r) / d + 2; else h = (r - g) / d + 4;
  h = (h * 60 + 360) % 360;
  if (h < 15 || h >= 340) return 'red'; if (h < 40) return l < 110 ? 'brown' : 'orange'; if (h < 70) return 'yellow';
  if (h < 160) return 'green'; if (h < 200) return 'teal'; if (h < 255) return 'blue'; return 'purple';
}
