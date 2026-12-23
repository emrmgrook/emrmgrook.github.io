// Phone Watcher - Telegram sending, the waiting queue, and the bot key kept locked on this phone.
// The bot key is typed once, then kept ENCRYPTED in this browser (AES-GCM with a key the browser will not let anyone export).
// It is never put in the web page files, never sent anywhere except api.telegram.org.

const DB = 'phone-watcher', VER = 4;
let dbp = null;
function db() {
  if (dbp) return dbp;
  dbp = new Promise((res, rej) => {
    const r = indexedDB.open(DB, VER);
    r.onupgradeneeded = () => {
      const d = r.result;
      for (const s of ['keys', 'secrets', 'queue', 'clips', 'people', 'plates', 'media', 'events', 'custody', 'cases']) if (!d.objectStoreNames.contains(s)) d.createObjectStore(s, ['keys', 'secrets'].includes(s) ? undefined : { keyPath: 'id', autoIncrement: true });
    };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
  return dbp;
}
async function op(store, mode, fn) {
  const d = await db();
  return new Promise((res, rej) => { const tx = d.transaction(store, mode); const st = tx.objectStore(store); let out; const r = fn(st); if (r) r.onsuccess = () => { out = r.result; }; tx.oncomplete = () => res(out); tx.onerror = () => rej(tx.error); });
}
export const idb = {
  get: (s, k) => op(s, 'readonly', st => st.get(k)),
  put: (s, v, k) => op(s, 'readwrite', st => k === undefined ? st.put(v) : st.put(v, k)),
  del: (s, k) => op(s, 'readwrite', st => st.delete(k)),
  all: (s) => op(s, 'readonly', st => st.getAll()),
  clear: (s) => op(s, 'readwrite', st => st.clear()),
};

async function lockKey() {
  let k = await idb.get('keys', 'main');
  if (!k) { k = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']); await idb.put('keys', k, 'main'); }
  return k;
}
export async function saveSecret(name, text) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await lockKey(), new TextEncoder().encode(text));
  await idb.put('secrets', { iv, data }, name);
}
export async function readSecret(name) {
  const v = await idb.get('secrets', name); if (!v) return '';
  try { return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: v.iv }, await lockKey(), v.data)); } catch { return ''; }
}
export async function forgetSecret(name) { await idb.del('secrets', name); }

let token = '', chat = '';
export async function loadBot() { token = (await readSecret('bot').catch(() => '')) || token;   // keep a key already in memory if the phone would not store it
  chat = localStorage.getItem('pw_chat') || ''; return { hasToken: !!token, chat }; }
export function setChat(c) { chat = (c || '').trim(); localStorage.setItem('pw_chat', chat); }
export function getChat() { return chat; }
export function hasBot() { return !!(token && chat); }
const API = () => 'https://api.telegram.org/bot' + token + '/';

// send one Telegram message. If the phone is offline or Telegram can't be reached, it waits in the queue.
// returns 'sent', 'sent-unconfirmed' (Telegram answered in a way this page can't read) or 'queued'
export async function send(method, fields = {}, file = null, fileField = '', fileName = '', queue = true) {
  if (!hasBot()) return 'no-bot';
  const fd = new FormData(); fd.append('chat_id', chat);
  for (const [k, v] of Object.entries(fields)) fd.append(k, typeof v === 'object' ? JSON.stringify(v) : String(v));
  if (file) fd.append(fileField, file, fileName);
  try {
    const r = await fetch(API() + method, { method: 'POST', body: fd });
    const j = await r.json().catch(() => ({}));
    if (j.ok) return 'sent';
    if (r.status >= 400 && r.status < 500 && r.status !== 429) { log('Telegram refused it: ' + (j.description || r.status)); return 'refused'; }
  } catch (e) {
    if (navigator.onLine) {
      // the page could not read Telegram's answer; send it once more in the simple way, which can't be read back
      try { await fetch(API() + method, { method: 'POST', body: fd, mode: 'no-cors' }); return 'sent-unconfirmed'; } catch { }
    }
  }
  if (queue) { await idb.put('queue', { method, fields, file, fileField, fileName, at: Date.now() }); return 'queued'; }
  return 'failed';
}
export async function queueCount() { return (await idb.all('queue')).length; }
let flushing = false;
export async function flushQueue() {
  if (flushing || !hasBot() || !navigator.onLine) return 0;
  flushing = true; let n = 0;
  try {
    const items = await idb.all('queue');
    for (const q of items) {
      const f = { ...q.fields };
      if (f.caption) f.caption = '(sent late, from ' + new Date(q.at).toLocaleString() + ') ' + f.caption;
      if (f.text) f.text = '(sent late, from ' + new Date(q.at).toLocaleString() + ') ' + f.text;
      const r = await send(q.method, f, q.file, q.fileField, q.fileName, false);
      if (r === 'sent' || r === 'sent-unconfirmed' || r === 'refused') { await idb.del('queue', q.id); n++; } else break;
    }
  } finally { flushing = false; }
  return n;
}
// a last message when the page is closed or hidden (the browser sends it even while leaving)
export function beacon(text) {
  if (!hasBot()) return false;
  try { return navigator.sendBeacon(API() + 'sendMessage?chat_id=' + encodeURIComponent(chat) + '&text=' + encodeURIComponent(text)); } catch { return false; }
}
// find channels the bot has seen (post "hello" in Travel Cam first)
export async function findChannels(tok) {
  const t = tok || token;
  const r = await fetch('https://api.telegram.org/bot' + t + '/getUpdates?allowed_updates=' + encodeURIComponent('["channel_post","message","my_chat_member"]'));
  const j = await r.json(); if (!j.ok) throw new Error(j.description || 'Telegram said no');
  const seen = new Map();
  for (const u of j.result) {
    const c = (u.channel_post || u.message || u.my_chat_member || {}).chat; if (c && (c.type === 'channel' || c.type === 'supergroup')) seen.set(String(c.id), c.title || String(c.id));
  }
  return [...seen].map(([id, title]) => ({ id, title }));
}
export async function setToken(t) { token = (t || '').trim(); if (token) { try { await saveSecret('bot', token); } catch (e) { console.warn('bot key kept for this visit only: ' + (e.message || e)); } } }
export function hasToken() { return !!token; }
export async function testBot() {
  const r = await fetch(API() + 'getMe'); const j = await r.json(); if (!j.ok) throw new Error(j.description || 'bad bot key');
  return j.result.username;
}
let logFn = () => { };
export function onLog(fn) { logFn = fn; }
function log(t) { logFn(t); }
