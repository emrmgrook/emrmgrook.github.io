// Phone Watcher - understanding a typed or spoken search: the time, and the kind of event. Pure logic (tested on the PC).
export const TYPES = { person: ['room-entry', 'door', 'entered', 'loiter', 'watching', 'filming', 'child-alone'], entry: ['room-entry', 'entered', 'door'], car: ['car-stopped', 'car-returned'],
  behaviour: ['loiter', 'watching', 'filming'], bag: ['bag-left'], child: ['child-alone'], camera: ['tamper', 'power', 'power-low'] };
export function typeOf(words) {
  const t = ' ' + (words || '').toLowerCase() + ' ';
  if (/\b(plates?|rego|registration)\b/.test(t)) return 'plate'; if (/\b(cars?|vehicles?|van|truck|ute)\b/.test(t)) return 'car';
  if (/\b(watch\w*|film\w*|loiter\w*|staring|behaviou?r)\b/.test(t)) return 'behaviour'; if (/\b(bags?|backpack|suitcase|left behind)\b/.test(t)) return 'bag';
  if (/\b(child|kid|kids)\b/.test(t)) return 'child'; if (/\b(enter\w*|came in|went in|door|room)\b/.test(t)) return 'entry'; if (/\b(people|person|someone|man|woman)\b/.test(t)) return 'person';
  if (/\b(moved|covered|unplugged|battery|tamper\w*)\b/.test(t)) return 'camera'; return '';
}
// "today 2pm to 3pm", "yesterday", "last 3 hours", "since 9am", "this morning" -> {from, to}
export function parseWhen(text, now = new Date()) {
  const t = (text || '').toLowerCase(); let day = new Date(now); day.setHours(0, 0, 0, 0);
  if (/yesterday/.test(t)) day = new Date(day.getTime() - 86400000);
  const dm = t.match(/\b(\d{1,2})[\/.-](\d{1,2})(?:[\/.-](\d{2,4}))?\b/); if (dm) { const y = dm[3] ? (dm[3].length === 2 ? 2000 + +dm[3] : +dm[3]) : now.getFullYear(); day = new Date(y, +dm[2] - 1, +dm[1]); }
  const last = t.match(/last\s+(\d+)\s*(min|minute|minutes|hour|hours|h|day|days)/); if (last) { const n = +last[1], u = last[2][0] === 'm' ? 60000 : last[2][0] === 'h' ? 3600000 : 86400000; return { from: new Date(now - n * u), to: now }; }
  const tm = s => { const m = s.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/); if (!m) return null; let h = +m[1]; const mi = +(m[2] || 0); if (m[3] === 'pm' && h < 12) h += 12; if (m[3] === 'am' && h === 12) h = 0; const d = new Date(day); d.setHours(h, mi, 0, 0); return d; };
  const range = t.match(/(?:from\s+|between\s+)?(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)\s*(?:to|and|until|till|-)\s*(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)/);
  if (range) { let a = tm(range[1]), b = tm(range[2]); if (!/am|pm/.test(range[1]) && /pm/.test(range[2]) && a.getHours() < 12 && a.getHours() + 12 <= b.getHours()) a.setHours(a.getHours() + 12); if (b <= a) b = new Date(b.getTime() + 43200000); return { from: a, to: b }; }
  const since = t.match(/since\s+(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)/); if (since) return { from: tm(since[1]), to: now };
  const part = { morning: [6, 12], afternoon: [12, 17], evening: [17, 21], night: [21, 30] }; for (const k in part) if (t.includes(k)) { const a = new Date(day), b = new Date(day); a.setHours(part[k][0]); b.setHours(part[k][1]); return { from: a, to: b }; }
  if (/today|yesterday|\d[\/.-]\d/.test(t)) return { from: day, to: new Date(day.getTime() + 86400000 - 1) };
  return null;
}
