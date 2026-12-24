// shops.js - Scam-Shield: "Is this shop real or a scam?" checker for sites you reach from an ad/link.
// Offline URL + page heuristics; domain age comes from a public RDAP lookup done in app.js and passed in.
// Reuses ScamCore (registrable, linkFlags) when present. All lawful: public records + your own page text.
var ScamShop = (function () {
  'use strict';
  var C = (typeof ScamCore !== 'undefined') ? ScamCore : null;
  var BLOCK = {};
  function setBlocklist(arr) { BLOCK = {}; (arr || []).forEach(function (d) { BLOCK[String(d).toLowerCase().replace(/^www\./, '')] = 1; }); return Object.keys(BLOCK).length; }
  function registrable(h) { return C && C.registrable ? C.registrable(h) : String(h || '').toLowerCase(); }
  function parseUrl(u) {
    u = String(u || '').trim(); if (!u) return null;
    if (!/^[a-z][a-z0-9+.\-]*:\/\//i.test(u)) u = 'http://' + u; // tolerate "shop.com/x"
    var m = u.match(/^([a-z]+):\/\/([^\/\s:]+)(:\d+)?([^\s]*)$/i); if (!m) return null;
    return { scheme: m[1].toLowerCase(), host: m[2].toLowerCase(), path: m[4] || '', url: u };
  }
  var RISKY_TLD = { top: 1, xyz: 1, buzz: 1, click: 1, click2: 0, shop: 0.5, store: 0.5, online: 0.5, site: 0.5, live: 0.5, cyou: 1, sbs: 1, rest: 0.5, monster: 1 };
  var BIG_BRANDS = ['amazon', 'ebay', 'paypal', 'apple', 'nike', 'adidas', 'bunnings', 'kmart', 'woolworths', 'coles', 'jbhifi', 'harveynorman', 'dyson', 'rayban', 'lego', 'samsung', 'myer', 'auspost', 'australiapost'];
  function urlFlags(url) {
    var p = parseUrl(url); if (!p) return { ok: false, flags: [{ w: 1, why: "That doesn't look like a web address. Paste the whole thing from the browser bar." }], score: 1, host: '', reg: '' };
    var f = [], s = 0, host = p.host, reg = registrable(host), tld = (reg.split('.').pop() || '');
    if (BLOCK[reg] || BLOCK[host]) { s += 6; f.push({ w: 6, why: 'This exact site is on a known-scam list. Do not use it.' }); }
    if (p.scheme !== 'https') { s += 2; f.push({ w: 2, why: 'The page is not secure (no https). A real shop that takes payment always uses https.' }); }
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) { s += 4; f.push({ w: 4, why: 'The address is a bare number (an IP), not a shop name. Almost always a scam or a trap.' }); }
    if (C && C.linkFlags) { (C.linkFlags(p.url) || []).forEach(function (x) { var w = x.w || x.weight || 2; s += w; f.push({ w: w, why: x.why || x.text || String(x) }); }); }
    else {
      BIG_BRANDS.forEach(function (b) { var sub = host.replace(/\.[^.]+$/, ''); if (sub.indexOf(b) >= 0 && reg.indexOf(b) !== 0 && p.path.toLowerCase().indexOf(b) < 0) { s += 3; f.push({ w: 3, why: 'Uses the name "' + b + '" in the address but the real site is not ' + b + '. Classic look-alike.' }); } });
    }
    if (RISKY_TLD[tld]) { var w = RISKY_TLD[tld] >= 1 ? 2 : 1; s += w; f.push({ w: w, why: 'Ends in .' + tld + ', a cheap domain scam shops favour (real brands rarely use it).' }); }
    var core = reg.split('.')[0] || '';
    if ((core.match(/-/g) || []).length >= 3) { s += 1; f.push({ w: 1, why: 'Lots of hyphens in the name - common in throwaway scam shops.' }); }
    if (/\d{3,}/.test(core)) { s += 1; f.push({ w: 1, why: 'A long run of numbers in the name - unusual for a real shop.' }); }
    if (host.split('.').length >= 4) { s += 1; f.push({ w: 1, why: 'A long chain of words before the real domain - check the real site is the last two parts: ' + reg + '.' }); }
    return { ok: true, flags: f, score: s, host: host, reg: reg, scheme: p.scheme, url: p.url, path: p.path };
  }
  var PAGE_RED = [
    { re: /\b(7\d|8\d|9\d|100)\s*%\s*off\b/i, w: 3, why: 'Huge discount (70%+ off). Fake shops lure with prices too good to be true.' },
    { re: /today only|ends tonight|sale ends in|only \d+ left|limited stock|flash sale|clearance ending/i, w: 2, why: 'Countdown / "today only" pressure - a standard scam-shop tactic to rush you.' },
    { re: /\b(bank transfer|wire transfer|western union|moneygram|bitcoin|crypto|usdt|gift ?cards?|zelle|osko|pay ?id to)\b/i, w: 4, why: 'Asks to pay by transfer, crypto or gift card. A real shop takes card/PayPal; these payments can never be clawed back.' },
    { re: /@(gmail|hotmail|outlook|yahoo|proton|icloud)\.[a-z.]+/i, w: 2, why: 'The only contact is a free email (gmail/hotmail). Real shops use an address at their own domain.' },
    { re: /100% (genuine|authentic|original)|authenticity guaranteed|brand new sealed/i, w: 1, why: 'Over-the-top "100% genuine" claims - often a sign of fakes.' },
    { re: /liquidation|warehouse clearance|government seized|closing down sale/i, w: 2, why: '"Liquidation / closing down" framing is a common fake-shop story.' },
    { re: /no refunds|all sales final|final sale only/i, w: 2, why: 'Says no refunds at all - a real Australian shop cannot refuse a refund for a faulty item (Consumer Law).' }
  ];
  function pageFlags(text) { var f = [], s = 0; text = String(text || ''); if (!text.trim()) return { flags: [], score: 0 };
    PAGE_RED.forEach(function (r) { if (r.re.test(text)) { s += r.w; f.push({ w: r.w, why: r.why }); } });
    if (/\babn\b\s*:?\s*(\d[ \d]{8,})/i.test(text)) { s -= 1; f.push({ w: -1, why: 'Shows an ABN - a small reassurance (you can check it free at abr.business.gov.au).' }); }
    return { flags: f, score: s };
  }
  function ageVerdict(creationISO, nowMs) {
    if (!creationISO) return { days: null, w: 0, why: '' };
    var t = Date.parse(creationISO); if (isNaN(t)) return { days: null, w: 0, why: '' };
    var days = Math.floor(((nowMs || Date.now()) - t) / 86400000);
    if (days < 0) days = 0;
    if (days < 30) return { days: days, w: 5, why: 'The website was registered only ' + days + ' day' + (days === 1 ? '' : 's') + ' ago. A brand-new site selling cheap goods is the strongest sign of a scam shop.' };
    if (days < 180) return { days: days, w: 3, why: 'The website is young (about ' + Math.round(days / 30) + ' month' + (days < 60 ? '' : 's') + ' old). Treat it with caution.' };
    if (days < 365) return { days: days, w: 1, why: 'The website is under a year old (' + days + ' days). Not proof of a scam, but worth care.' };
    return { days: days, w: -2, why: 'The website has been registered for ' + Math.round(days / 365) + '+ year(s) - a reassuring sign (scam shops are usually brand new).' };
  }
  function verdict(score) {
    return score >= 8 ? { level: 'high', text: 'Very likely a SCAM shop. Do not pay or enter any details.' }
      : score >= 4 ? { level: 'check', text: 'Several warning signs. Treat as unsafe until you can prove it is real.' }
      : score >= 1 ? { level: 'low', text: 'A couple of small flags. Check it out before paying.' }
      : { level: 'ok', text: 'No obvious scam signs here - but still pay only by card/PayPal and never by transfer or gift card.' };
  }
  function shopCheck(url, pageText, age) {
    var u = urlFlags(url), pg = pageFlags(pageText), av = age || { w: 0, why: '', days: null };
    var flags = u.flags.concat(pg.flags); if (av.why) flags.push({ w: av.w, why: av.why });
    var score = u.score + pg.score + (av.w || 0);
    flags.sort(function (a, b) { return b.w - a.w; });
    return { host: u.host, reg: u.reg, ok: u.ok, score: score, flags: flags, verdict: verdict(score), ageDays: av.days, checkUrl: u.url, scheme: u.scheme };
  }
  // What did the site get from me?
  var GOT = {
    looked: { urgent: false, label: 'I only looked at the page', say: ['Just viewing a page gives a site only your IP address and browser type - the same thing every website sees. That alone cannot scam you. You are fine; just don\'t go back and pay.'] },
    details: { urgent: false, label: 'I typed my name / email / phone / address', say: ['They now have those details and may use them for follow-up scam calls, texts and emails.', 'Be alert; don\'t act on anything "about your order". Log the number/email in the call tab if they contact you.'] },
    account: { urgent: true, label: 'I made an account (set a password)', say: ['Change that password now, and anywhere you reused it. Turn on two-factor there.'] },
    card: { urgent: true, label: 'I entered my card / paid', say: ['Call your bank now (number on the back of the card): cancel and reissue the card, and tell them it was a scam shop.', 'Watch for small "test" charges. Open the "What they took" tab for the full list.'] },
    installed: { urgent: true, label: 'It told me to install an app / allow access', say: ['Turn internet off, remove that app, and run the spyware check in the Sweep app.', 'Change important passwords from a different device.'] }
  };
  function dataGot(keys) {
    var out = (keys || []).map(function (k) { return GOT[k] ? { key: k, urgent: GOT[k].urgent, label: GOT[k].label, say: GOT[k].say } : null; }).filter(Boolean);
    out.sort(function (a, b) { return (b.urgent ? 1 : 0) - (a.urgent ? 1 : 0); });
    var head = out.length === 0 ? 'Tell me what you did on the site.' : out.some(function (x) { return x.urgent; }) ? 'Act on the urgent items now.' : (out.length === 1 && out[0].key === 'looked') ? 'Good - you gave them nothing that matters.' : 'Here is what to do.';
    return { head: head, items: out };
  }
  return { parseUrl: parseUrl, urlFlags: urlFlags, pageFlags: pageFlags, ageVerdict: ageVerdict, verdict: verdict, shopCheck: shopCheck, GOT: GOT, dataGot: dataGot, setBlocklist: setBlocklist };
})();
if (typeof module !== 'undefined') module.exports = ScamShop;
