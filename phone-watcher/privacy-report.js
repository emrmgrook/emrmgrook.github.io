// Phone Watcher - phone safety: reads the iPhone's own App Privacy Report (Settings > Privacy & Security > App Privacy Report,
// "Save App Privacy Report"). iOS records it all the time: which app used the microphone, camera, location, photos and
// contacts, when and for how long, and which internet addresses each app contacted. Pure logic (tested on the PC).
// A finding is something to look at, not proof of spyware.

export const KNOWN = ['com.apple.', 'net.whatsapp.WhatsApp', 'ph.telegra.Telegraph', 'com.facebook.Messenger', 'us.zoom.videomeetings', 'com.microsoft.skype', 'com.google.Maps',
  'com.burbn.instagram', 'com.zhiliaoapp.musically', 'com.toyopagroup.picaboo', 'org.whispersystems.signal', 'com.viber', 'com.google.GoogleMobile', 'com.google.ios.youtube', 'com.ring.'];
const SENSITIVE = ['microphone', 'camera', 'screenRecording', 'contacts', 'photos', 'location'];
export function isKnown(id, extra = []) { return [...KNOWN, ...extra].some(k => k && (k.endsWith('.') ? id.startsWith(k) : id === k)); }
export function parseReport(text) {
  const acc = [], net = [], open = new Map(); let bad = 0;
  for (const line of String(text || '').split(/\r?\n/)) {
    const s = line.trim(); if (!s || s[0] !== '{') continue; let j; try { j = JSON.parse(s); } catch { bad++; continue; }
    if (j.type === 'access' || j.accessor) {
      const app = (j.accessor && (j.accessor.identifier || j.accessor.bundleID)) || j.bundleID || 'unknown', cat = j.category || 'unknown', t = Date.parse(j.timeStamp || j.timestamp || '');
      const key = (j.identifier || '') + '|' + app + '|' + cat;
      if (j.kind === 'intervalBegin') open.set(key, t);
      else if (j.kind === 'intervalEnd') { const b = open.get(key); open.delete(key); acc.push({ app, cat, start: isFinite(b) ? b : t, end: t }); }
      else acc.push({ app, cat, start: t, end: t });
    } else if (j.type === 'networkActivity' || j.domain) {
      net.push({ app: j.bundleID || (j.accessor && j.accessor.identifier) || 'unknown', domain: j.domain || '', hits: Number(j.hits) || 1, t: Date.parse(j.timeStamp || j.firstTimeStamp || '') });
    }
  }
  for (const [key, b] of open) { const [, app, cat] = key.split('|'); acc.push({ app, cat, start: b, end: b, open: true }); }
  return { acc, net, bad };
}
// nightStart/nightEnd in hours (local time); trusted = extra bundle IDs you know
export function analyseReport(text, { trusted = [], nightStart = 0, nightEnd = 5, longMin = 30, tzOffsetMin = null } = {}) {
  const { acc, net, bad } = parseReport(text), apps = {}, flags = [];
  const hour = t => { const d = new Date(t); return tzOffsetMin === null ? d.getHours() : new Date(t + tzOffsetMin * 60000).getUTCHours(); };
  for (const a of acc) {
    const x = apps[a.app] = apps[a.app] || { app: a.app, known: isKnown(a.app, trusted), uses: {}, seconds: {}, night: 0, longest: 0, domains: new Set(), hits: 0 };
    x.uses[a.cat] = (x.uses[a.cat] || 0) + 1; const sec = Math.max(0, (a.end - a.start) / 1000); x.seconds[a.cat] = (x.seconds[a.cat] || 0) + sec;
    const h = hour(a.start); const atNight = nightStart <= nightEnd ? h >= nightStart && h < nightEnd : h >= nightStart || h < nightEnd;
    if (atNight && ['microphone', 'camera', 'screenRecording'].includes(a.cat)) x.night++;
    if (['microphone', 'camera'].includes(a.cat)) x.longest = Math.max(x.longest, sec);
    if (a.open && ['microphone', 'camera'].includes(a.cat)) flags.push({ level: 'look', app: a.app, text: a.app + ' started using the ' + a.cat + ' and the report shows no end' });
  }
  for (const n of net) { const x = apps[n.app] = apps[n.app] || { app: n.app, known: isKnown(n.app, trusted), uses: {}, seconds: {}, night: 0, longest: 0, domains: new Set(), hits: 0 }; if (n.domain) x.domains.add(n.domain); x.hits += n.hits; }
  for (const x of Object.values(apps)) {
    const mic = x.uses.microphone || 0, cam = x.uses.camera || 0, scr = x.uses.screenRecording || 0;
    if (!x.known && (mic || cam || scr)) flags.push({ level: 'check', app: x.app, text: 'an app you have not marked as known used the ' + [mic && 'microphone (' + mic + ' times)', cam && 'camera (' + cam + ' times)', scr && 'screen recording'].filter(Boolean).join(' and ') + ': ' + x.app });
    if (x.night) flags.push({ level: x.known ? 'look' : 'check', app: x.app, text: x.app + ' used the microphone or camera ' + x.night + ' time(s) between ' + nightStart + ':00 and ' + nightEnd + ':00' });
    if (x.longest >= longMin * 60) flags.push({ level: x.known ? 'look' : 'check', app: x.app, text: x.app + ' kept the microphone or camera on for ' + Math.round(x.longest / 60) + ' minutes in one go' });
    if (!x.known && x.domains.size >= 25) flags.push({ level: 'look', app: x.app, text: x.app + ' contacted ' + x.domains.size + ' different internet addresses' });
  }
  const order = { check: 0, look: 1 }; flags.sort((a, b) => order[a.level] - order[b.level]);
  const table = Object.values(apps).map(x => ({ app: x.app, known: x.known, microphone: x.uses.microphone || 0, camera: x.uses.camera || 0, location: x.uses.location || 0, contacts: x.uses.contacts || 0, photos: x.uses.photos || 0, night: x.night, longestMin: Math.round(x.longest / 60), domains: x.domains.size })).sort((a, b) => (b.microphone + b.camera) - (a.microphone + a.camera));
  const span = acc.length ? [Math.min(...acc.map(a => a.start)), Math.max(...acc.map(a => a.end))] : null;
  return { flags, table, accesses: acc.length, network: net.length, unreadable: bad, span,
    summary: !acc.length && !net.length ? 'The file had no App Privacy Report lines. Save the report again from Settings and pick the .ndjson file.' : flags.filter(f => f.level === 'check').length ? flags.filter(f => f.level === 'check').length + ' thing(s) to CHECK and ' + flags.filter(f => f.level === 'look').length + ' to look at.' : flags.length ? 'Nothing that needs checking; ' + flags.length + ' small thing(s) to look at.' : 'Nothing unusual: only apps you know used the microphone and camera, at normal times.' };
}
