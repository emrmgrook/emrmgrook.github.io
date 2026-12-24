// investigate.js - Scam-Shield (Archangel lab): lawful case-building from material the scammer SENT you, plus public records.
// It never touches anyone's device. It only reads text you paste and looks up public registries. Needs core.js (ScamCore).
var ScamInv = (function () {
  'use strict';
  function uniq(a) { var s = {}, o = []; a.forEach(function (x) { var k = x.toLowerCase(); if (!s[k]) { s[k] = 1; o.push(x); } }); return o; }
  // pull indicators out of pasted scam material (text, email with headers, call notes)
  function extract(text) {
    text = String(text || ''); var C = (typeof ScamCore !== 'undefined') ? ScamCore : null;
    var emails = uniq(text.match(/[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}/g) || []);
    var urls = C ? uniq(C.links(text)) : [];
    var domains = uniq(urls.map(function (u) { return C.registrable(C.hostOf(/^https?:/i.test(u) ? u : 'http://' + u)); }).filter(Boolean));
    var ips = uniq(text.match(/\b\d{1,3}(?:\.\d{1,3}){3}\b/g) || []);
    // phone numbers (AU + international), keep ones with >=8 digits
    var phones = uniq((text.match(/(?:\+?\d[\d\s().\-]{7,}\d)/g) || []).map(function (p) { return p.trim(); }).filter(function (p) { return (p.replace(/\D/g, '').length >= 8) && !/^https?/i.test(p); }));
    // bank: BSB + account (AU), and IBAN
    var bsb = uniq(text.match(/\b\d{3}[-\s]?\d{3}\b(?=[\s,:]*(?:acc|a\/c|account|\d))/gi) || []);
    var iban = uniq(text.match(/\b[A-Z]{2}\d{2}[A-Z0-9]{10,30}\b/g) || []);
    // crypto wallets
    var btc = uniq(text.match(/\b(?:bc1[a-z0-9]{20,}|[13][a-km-zA-HJ-NP-Z1-9]{25,34})\b/g) || []);
    var eth = uniq(text.match(/\b0x[a-fA-F0-9]{40}\b/g) || []);
    // remote-access app names, gift-card brands (what they asked for)
    var apps = uniq(text.match(/\b(anydesk|teamviewer|quick ?assist|ultraviewer|rustdesk|supremo|logmein)\b/gi) || []);
    var pay = uniq(text.match(/\b(gift ?cards?|itunes|google ?play|steam|bitcoin|crypto|usdt|wire|western union|moneygram|payid)\b/gi) || []);
    // header: From / Received-from / Return-Path (if they pasted an email source)
    var from = (text.match(/^from:\s*(.+)$/im) || [])[1] || '';
    var returnPath = (text.match(/return-path:\s*<?([^>\s]+)/i) || [])[1] || '';
    var originIp = (text.match(/received:[^\n]*\[(\d{1,3}(?:\.\d{1,3}){3})\]/i) || [])[1] || '';
    if (originIp && ips.indexOf(originIp) < 0) ips.push(originIp);
    return { emails: emails, urls: urls, domains: domains, ips: ips, phones: phones, bsb: bsb, iban: iban, btc: btc, eth: eth, apps: apps, pay: pay, from: from, returnPath: returnPath, originIp: originIp };
  }
  // name the operation's tactic + money path from what was found and the check score
  function playbook(ind, checkHits) {
    var L = [], flagText = (checkHits || []).map(function (h) { return h.why; }).join(' ');
    if (ind.apps.length) L.push({ k: 'Remote-access attack', v: 'They asked for ' + ind.apps.join(', ') + ': they want to watch your screen or move money while you watch a fake page.' });
    if (/safe account/i.test(flagText) || ind.bsb.length || ind.iban.length) L.push({ k: 'Money path: bank transfer', v: (ind.bsb.concat(ind.iban).join(', ') || 'a bank account') + ' - report this account to your bank; they can trace and may recall it.' });
    if (ind.btc.length || ind.eth.length || /crypto|bitcoin|usdt/i.test(flagText)) L.push({ k: 'Money path: crypto', v: (ind.btc.concat(ind.eth).join(', ') || 'a crypto wallet') + ' - crypto wallets are public; police and exchanges can follow the chain.' });
    if (/gift ?card|itunes|google ?play|steam/i.test(flagText)) L.push({ k: 'Money path: gift cards', v: 'No real business or agency takes gift cards. A dead giveaway.' });
    if (ind.domains.length) L.push({ k: 'Fake website', v: ind.domains.join(', ') + ' - trace each (below) for the host and country; report to the registrar and to the real brand.' });
    if (/arrest|warrant|deport|police|court/i.test(flagText)) L.push({ k: 'Authority threat', v: 'They pose as the ATO, police or immigration and threaten arrest. No agency does this by phone.' });
    if (/hi mum|new number|lost my phone/i.test(flagText)) L.push({ k: 'Family impersonation', v: '"Hi Mum / new number". Always call the real person on their known number.' });
    if (/guaranteed|returns?|invest|withdraw/i.test(flagText)) L.push({ k: 'Investment / withdrawal-fee', v: 'High returns, then a fee to withdraw. Check ASIC Moneysmart; the platform is fake.' });
    if (!L.length) L.push({ k: 'Not clear yet', v: 'Paste more of what they sent (the full email with headers, the link, the account they gave) to build the picture.' });
    return L;
  }
  function targets(ind) { // what to trace (domains + ips), de-duplicated
    return uniq(ind.domains.concat(ind.ips));
  }
  // your own exposure: public breach-check services (links only; nothing is sent from here)
  var EXPOSURE = [
    ['Have I Been Pwned', 'haveibeenpwned.com', 'https://haveibeenpwned.com', 'Type your email to see which known data breaches had it. Free. Turn on "Notify me" to be told of new ones.'],
    ['Have I Been Pwned - phone & passwords', 'haveibeenpwned.com', 'https://haveibeenpwned.com', 'Also checks if a password of yours has appeared in a breach (do not type a password you still use elsewhere).'],
    ['IDCARE (if your ID was in a breach)', '1800 595 160', 'tel:1800595160', 'Free Australian service. After Optus/Medibank-type breaches they make a plan and help replace documents.'],
    ['Report & recover (ACSC)', 'cyber.gov.au', 'https://www.cyber.gov.au/report-and-recover', 'Steps if your details are out there: lock accounts, watch for follow-up scams.'],
    ['Credit ban (if ID stolen)', 'equifax / illion / Experian', '', 'You can put a free 21-day (or longer) ban on your credit file so no one opens accounts in your name.']
  ];
  return { extract: extract, playbook: playbook, targets: targets, uniq: uniq, EXPOSURE: EXPOSURE };
})();
if (typeof module !== 'undefined') module.exports = ScamInv;
