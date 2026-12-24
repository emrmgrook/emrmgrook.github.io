// core.js - Scam-Shield (Archangel lab): the checking maths, no page code (tested on the PC). Needs data.js (SS_DATA).
var ScamCore = (function () {
  'use strict';
  function registrable(host) { var p = String(host || '').toLowerCase().replace(/^www\./, '').split('.'); if (p.length <= 2) return p.join('.'); var two = p.slice(-2).join('.'), tlds = { 'com.au': 1, 'net.au': 1, 'org.au': 1, 'gov.au': 1, 'edu.au': 1, 'co.uk': 1, 'co.nz': 1 }; return tlds[two] ? p.slice(-3).join('.') : two; }
  function hostOf(u) { var m = String(u).match(/https?:\/\/([^\/\s?#:]+)/i); return m ? m[1].toLowerCase() : ''; }
  // edit distance (small, for look-alike brand domains)
  function lev(a, b) { var m = a.length, n = b.length, d = []; for (var i = 0; i <= m; i++) d[i] = [i]; for (var j = 0; j <= n; j++) d[0][j] = j;
    for (i = 1; i <= m; i++) for (j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[m][n]; }
  function links(text) { var out = [], m;
    var ip = /https?:\/\/\d{1,3}(?:\.\d{1,3}){3}(?:\/[^\s]*)?/gi; while (m = ip.exec(text)) out.push(m[0]);
    var re = /\b((?:https?:\/\/)?(?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/[^\s]*)?)/gi; while (m = re.exec(text)) { var s = m[1]; if (/@/.test(text.slice(Math.max(0, m.index - 1), m.index + 1))) continue; out.push(s); } return out; }
  // look at every link: look-alike of a known brand, raw IP, shortener, risky ending, or brand word in the path not the host
  function linkFlags(text) {
    var fl = [], D = (typeof SS_DATA !== 'undefined') ? SS_DATA : { brands: [], shorteners: [] };
    links(text).forEach(function (raw) {
      var u = /^https?:\/\//i.test(raw) ? raw : 'http://' + raw, host = hostOf(u), reg = registrable(host);
      if (/^https?:\/\/\d+\.\d+\.\d+\.\d+/.test(u)) fl.push({ w: 4, why: 'a link to a numeric address (' + host + '): real companies use names', link: raw });
      if (D.shorteners.indexOf(reg) >= 0) fl.push({ w: 2, why: 'a shortened link (' + reg + ') hides where it really goes', link: raw });
      if (/\.(zip|mov|xyz|top|club|online|info|rest|cfd|icu|click|link)$/i.test(reg)) fl.push({ w: 2, why: 'an unusual web ending (' + reg + ') often used by scams', link: raw });
      D.brands.forEach(function (b) {
        var bname = b.split('.')[0]; if (reg === b) return;
        if (new RegExp('\\b' + bname + '\\b', 'i').test(host) || (reg.split('.')[0] && lev(reg.split('.')[0], bname) <= 2 && bname.length > 3 && reg.split('.')[0] !== bname))
          fl.push({ w: 5, why: 'a look-alike of ' + b + ' (the real one is ' + b + ', this is ' + reg + ')', link: raw });
        else { var path = u.slice(('http://' + host).length); if (new RegExp('\\b' + bname + '\\b', 'i').test(path) && reg !== b) fl.push({ w: 3, why: '"' + bname + '" is in the link but the real website is ' + reg + ', not ' + b, link: raw }); }
      });
    });
    // de-duplicate
    var seen = {}, out = []; fl.forEach(function (f) { var k = f.why + f.link; if (!seen[k]) { seen[k] = 1; out.push(f); } }); return out;
  }
  function check(text, opt) {
    opt = opt || {}; var hits = [], D = (typeof SS_DATA !== 'undefined') ? SS_DATA : { rules: [] };
    D.rules.forEach(function (r) { if (r.re.test(text)) hits.push({ w: r.w, why: r.why }); });
    hits = hits.concat(linkFlags(text));
    // sender vs claimed brand (email): e.g. body says "CommBank" but From is gmail.com
    if (opt.sender) { var sh = registrable(hostOf('http://' + String(opt.sender).split('@').pop()));
      (D.brands || []).forEach(function (b) { var bn = b.split('.')[0]; if (new RegExp('\\b' + bn + '\\b', 'i').test(text) && sh && sh !== b && sh.indexOf(bn) < 0) hits.push({ w: 4, why: 'the message says it is from ' + bn + ', but the sender address is ' + sh }); });
      if (/\b(gmail|outlook|hotmail|yahoo|proton|icloud)\./i.test(sh) && /\b(bank|ato|mygov|paypal|amazon|netflix|support|security|refund|invoice)\b/i.test(text)) hits.push({ w: 3, why: 'a company message sent from a free email address (' + sh + ')' });
    }
    var seen = {}, u = []; hits.forEach(function (h) { if (!seen[h.why]) { seen[h.why] = 1; u.push(h); } }); hits = u;
    var score = hits.reduce(function (a, h) { return a + h.w; }, 0);
    hits.sort(function (a, b) { return b.w - a.w; });
    var level = score >= 8 ? 'high' : score >= 4 ? 'check' : score >= 1 ? 'low' : 'ok';
    return { score: score, level: level, hits: hits,
      verdict: level === 'high' ? 'Very likely a SCAM. Do not reply, tap any link, call any number in it, or pay.' :
        level === 'check' ? 'This has scam warning signs. Treat it as a scam until you have checked it yourself.' :
        level === 'low' ? 'One small warning sign. Be careful: if in doubt, check it on a number or app you already have.' :
        'No common scam signs found. That is not a guarantee: if someone is rushing you about money, still slow down and check.' };
  }
  // quiz scoring
  function gradeQuiz(answers, quiz) { var right = 0, rows = (quiz || []).map(function (q, i) { var ok = answers[i] === q.scam; if (ok) right++; return { i: i, your: answers[i], correct: q.scam, ok: ok, why: q.why }; });
    return { right: right, of: (quiz || []).length, rows: rows, pass: right >= Math.ceil((quiz || []).length * 0.8) }; }
  return { check: check, linkFlags: linkFlags, links: links, registrable: registrable, hostOf: hostOf, lev: lev, gradeQuiz: gradeQuiz };
})();
if (typeof module !== 'undefined') module.exports = ScamCore;
