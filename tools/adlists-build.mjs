// Ad Shield list builder - run every day by GitHub (see .github/workflows/adlists.yml). Archangel lab, 25 Dec 2026.
// Downloads the free HaGeZi lists, joins them (one line per address with its letters: a=ads/trackers, p=pop-ups,
// t=threats, f=fake shops, n=Apple tracking, g=gambling, x=adult, b=VPN/proxy tricks), splits them into 1024 small
// files so the Cloudflare filter only reads the one it needs, and writes them to the folder given (default: out).
import fs from 'node:fs'; import path from 'node:path';
const OUT = process.argv[2] || 'out', SHARDS = 1024;
const H = (n) => [`https://cdn.jsdelivr.net/gh/hagezi/dns-blocklists@latest/wildcard/${n}-onlydomains.txt`, `https://raw.githubusercontent.com/hagezi/dns-blocklists/main/wildcard/${n}-onlydomains.txt`];
export const SOURCES = [['a', 'pro'], ['p', 'popupads'], ['t', 'tif.medium'], ['f', 'fake'], ['n', 'native.apple'], ['g', 'gambling'], ['x', 'nsfw'], ['b', 'doh-vpn-proxy-bypass']];
export function fnv(s) { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return h >>> 0; }
export const shardOf = (d) => (fnv(d) % SHARDS).toString(16).padStart(3, '0');
export const okName = (d) => /^[a-z0-9_-]+(\.[a-z0-9_-]+)+$/.test(d) && d.length < 254;
export function parse(t) { const out = []; for (let l of t.split('\n')) { l = l.trim().toLowerCase(); if (!l || l[0] === '#' || l[0] === '!') continue; l = l.replace(/^\*\./, '').split(/\s+/).pop(); if (okName(l)) out.push(l); } return out; }
export function build(lists) { // lists: [[letter, [domains]]]
  const map = new Map(); for (const [c, ds] of lists) for (const d of ds) map.set(d, (map.get(d) || '') + c);
  const shards = Array.from({ length: SHARDS }, () => []); for (const [d, f] of map) shards[fnv(d) % SHARDS].push(d + ' ' + f);
  return { map, shards };
}
async function get(name) { for (const u of H(name)) { try { const r = await fetch(u, { signal: AbortSignal.timeout(180000) }); if (!r.ok) throw new Error(r.status); const d = parse(await r.text()); if (d.length < 50) throw new Error('only ' + d.length); return d; } catch (e) { console.log(name, u, 'failed:', e.message); } } return null; }
if (process.argv[1] && process.argv[1].endsWith('adlists-build.mjs')) {
  const lists = [], counts = {}, missing = [];
  for (const [c, n] of SOURCES) { const d = await get(n); if (d) { lists.push([c, d]); counts[c] = d.length; console.log(n, d.length); } else missing.push(n); }
  if (!counts.a || !counts.t) { console.log('The main lists did not download, so nothing is changed today.'); process.exit(1); }
  const { map, shards } = build(lists);
  fs.mkdirSync(path.join(OUT, 's'), { recursive: true });
  shards.forEach((s, i) => fs.writeFileSync(path.join(OUT, 's', i.toString(16).padStart(3, '0') + '.txt'), s.join('\n') + '\n'));
  fs.writeFileSync(path.join(OUT, 'counts.json'), JSON.stringify({ built: new Date().toISOString(), total: map.size, counts, missing }));
  console.log('done:', map.size, 'addresses in', SHARDS, 'files', missing.length ? 'missing: ' + missing.join(', ') : '');
}
