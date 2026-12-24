// forensics.js - Scam-Shield (Archangel lab): email-header forensics (unmask the true source) + device hardening + data-exposure.
// All offline, reads only what you paste or tick. Needs core.js (ScamCore) for registrable/hostOf.
var ScamFx = (function () {
  'use strict';
  var C = (typeof ScamCore !== 'undefined') ? ScamCore : { registrable: function (h) { return h; }, hostOf: function (u) { return (String(u).match(/@([^\s>]+)/) || [])[1] || u; } };
  // ---------- Email header forensics ----------
  function header(text, name) { var re = new RegExp('^' + name + ':[ \\t]*([\\s\\S]*?)(?=\\n[\\w-]+:|\\n\\n|$)', 'im'); var m = String(text || '').match(re); return m ? m[1].replace(/\s+/g, ' ').trim() : ''; }
  function authResult(text) {
    var ar = header(text, 'Authentication-Results') + ' ' + header(text, 'ARC-Authentication-Results') + ' ' + header(text, 'Received-SPF');
    function find(k) { var m = ar.match(new RegExp(k + '=(pass|fail|softfail|neutral|none|permerror|temperror|bestguesspass)', 'i')); return m ? m[1].toLowerCase() : ''; }
    return { spf: find('spf'), dkim: find('dkim'), dmarc: find('dmarc'), raw: ar.trim() };
  }
  function originIp(text) { // earliest external "Received: from ... [ip]"
    var lines = String(text || '').split(/\n(?=[Rr]eceived:)/).filter(function (l) { return /^received:/i.test(l); }), ips = [];
    lines.forEach(function (l) { var m = l.match(/\[(\d{1,3}(?:\.\d{1,3}){3})\]/); if (m && !/^(10|127|192\.168|172\.(1[6-9]|2\d|3[01]))\./.test(m[1])) ips.push(m[1]); });
    return ips.length ? ips[ips.length - 1] : ''; // the bottom-most Received is the first hop (the sender)
  }
  function analyseEmail(text) {
    var from = header(text, 'From'), returnPath = header(text, 'Return-Path').replace(/[<>]/g, ''), replyTo = header(text, 'Reply-To'),
      fromAddr = (from.match(/[\w.%+\-]+@[\w.\-]+/) || [''])[0], fromDom = C.registrable((fromAddr.split('@')[1] || '').toLowerCase()),
      rpDom = C.registrable((returnPath.split('@')[1] || '').toLowerCase()), rtAddr = (replyTo.match(/[\w.%+\-]+@[\w.\-]+/) || [''])[0], rtDom = C.registrable((rtAddr.split('@')[1] || '').toLowerCase());
    var auth = authResult(text), ip = originIp(text), flags = [], risk = 0;
    if (auth.spf === 'fail' || auth.spf === 'softfail') { risk += 3; flags.push({ w: 3, why: 'SPF ' + auth.spf + ': the sending server is NOT one this domain allows. The sender is likely forged.' }); }
    if (auth.dkim === 'fail') { risk += 3; flags.push({ w: 3, why: 'DKIM fail: the message signature did not check out. It may have been tampered with or forged.' }); }
    if (auth.dmarc === 'fail') { risk += 4; flags.push({ w: 4, why: 'DMARC fail: this is a strong sign the "from" address was forged. A real message from this brand would pass.' }); }
    if (auth.spf === 'pass' && auth.dkim === 'pass') flags.push({ w: -2, why: 'SPF and DKIM pass: the sending server and signature match the from domain (this part is genuine; the content can still be a scam).' });
    if (rpDom && fromDom && rpDom !== fromDom) { risk += 2; flags.push({ w: 2, why: 'The Return-Path (' + rpDom + ') is a different domain from the From (' + fromDom + '): replies and bounces go elsewhere.' }); }
    if (rtDom && fromDom && rtDom !== fromDom) { risk += 2; flags.push({ w: 2, why: 'Reply-To points to ' + rtDom + ', not ' + fromDom + ': your reply would go to a different place than it appears.' }); }
    if (!auth.raw && !ip) flags.push({ w: 1, why: 'No authentication headers found. Paste the FULL email source (in Gmail: ... > Show original) so this can read them.' });
    var verdict = risk >= 4 ? 'The sender was very likely FORGED' : risk >= 2 ? 'Warning signs in the headers - treat the sender as unproven' : (auth.spf === 'pass' || auth.dkim === 'pass') ? 'The sending domain checks out (but the content can still be a scam)' : 'Not enough header data to judge the sender';
    flags.sort(function (a, b) { return b.w - a.w; });
    return { from: from, fromDomain: fromDom, returnPath: returnPath, replyTo: replyTo, auth: auth, originIp: ip, flags: flags, risk: risk, verdict: verdict };
  }
  // ---------- Device hardening ("Shield my phone") ----------
  var HARDEN = [
    { id: 'update', t: 'Install the latest iOS', why: 'Updates close the security holes scammers and spyware use.', how: 'Settings > General > Software Update. Turn on Automatic Updates.' },
    { id: 'twofa', t: 'Two-factor on Apple Account', why: 'Stops anyone signing in to your iCloud with just your password.', how: 'Settings > your name > Sign-In & Security > Two-Factor Authentication: On.' },
    { id: 'sdp', t: 'Stolen Device Protection', why: 'Blocks changes to your account even if someone knows your passcode.', how: 'Settings > Face ID & Passcode > Stolen Device Protection: On.' },
    { id: 'passcode', t: 'A strong passcode (6+ digits)', why: 'A 4-digit code is guessed in minutes.', how: 'Settings > Face ID & Passcode > Change Passcode > Custom Numeric Code.' },
    { id: 'profiles', t: 'Remove unknown profiles', why: 'A rogue profile can watch all your traffic. You should have none unless work/school added one.', how: 'Settings > General > VPN & Device Management: remove anything you did not add.' },
    { id: 'appstore', t: 'Apps only from the App Store', why: 'Side-loaded or "configuration" apps are a main way phones get spyware.', how: 'Never install an app from a link, a text, or someone on a call. Only the App Store.' },
    { id: 'links', t: 'Don\'t tap links in messages', why: 'The next click is how watching a video or reading an email turns into a hack.', how: 'Open the app or type the address yourself. On Safari keep Fraudulent Website Warning on (Settings > Apps > Safari).' },
    { id: 'adp', t: 'Advanced Data Protection', why: 'End-to-end encrypts your iCloud backup so only you can read it.', how: 'Settings > your name > iCloud > Advanced Data Protection: On.' },
    { id: 'privacyreport', t: 'Turn on App Privacy Report', why: 'Shows which app used your mic, camera and which servers it contacted - your early warning.', how: 'Settings > Privacy & Security > App Privacy Report: On. Check it weekly (Scam-Shield reads it in Sweep).' },
    { id: 'simlock', t: 'SIM PIN + carrier account PIN', why: 'Stops a SIM-swap, where a scammer takes over your number to beat two-factor.', how: 'Settings > Mobile > SIM PIN. Ask your carrier for a port-out / SIM-swap lock on the account.' },
    { id: 'lockdown', t: 'Lockdown Mode (only if targeted)', why: 'Blocks the paths the worst spyware uses. For people at real risk.', how: 'Settings > Privacy & Security > Lockdown Mode.' },
    { id: 'silence', t: 'Silence Unknown Callers', why: 'Cuts scam and nuisance calls; saved contacts still ring.', how: 'Settings > Apps > Phone > Silence Unknown Callers.' }
  ];
  function hardenScore(done) { var open = HARDEN.filter(function (h) { return done[h.id] !== true; }); return { of: HARDEN.length, done: HARDEN.length - open.length, open: open,
    text: open.length ? open.length + ' of ' + HARDEN.length + ' still to turn on. Each one closes a door.' : 'All ' + HARDEN.length + ' protections are on. Well shielded.' }; }
  // ---------- Data-exposure tracker: what they may have taken, and what to lock down ----------
  var EXPOSURE_ITEMS = {
    password: { label: 'A password', lock: ['Change it now, and anywhere else you reused it.', 'Turn on two-factor there.', 'Sign out all other devices.'] },
    card: { label: 'Card number / CVV', lock: ['Call your bank (card back): cancel and reissue the card.', 'Watch the statement for small "test" charges.'] },
    bank: { label: 'Bank login / account + BSB', lock: ['Call your bank now: change the login, check for new payees, add a transfer lock.', 'Turn on bank two-factor.'] },
    licence: { label: 'Driver licence', lock: ['Call IDCARE 1800 595 160 - they advise on replacing it and flags.', 'In SA, Service SA can reissue with a new number.'] },
    medicare: { label: 'Medicare number', lock: ['Report to Services Australia; they can issue a new number.', 'Call IDCARE 1800 595 160.'] },
    passport: { label: 'Passport', lock: ['Report to the Australian Passport Office; it can be cancelled and reissued.', 'IDCARE can help.'] },
    myid: { label: 'myGov / myID / TFN', lock: ['Change your myGov password and turn on the myGov code.', 'Call the ATO if your TFN was shared; they can flag it.'] },
    otp: { label: 'A one-time code', lock: ['Whatever the code was for, change that password now and check for new logins/devices.'] },
    remote: { label: 'Let them onto my device (AnyDesk etc.)', lock: ['Turn internet off, uninstall the remote app, change passwords from another device.', 'Run the spyware check (Sweep > Deep phone).'] },
    address: { label: 'Home address / phone / DOB', lock: ['On their own these can seed more scams; be alert to targeted calls.', 'Consider a credit ban if combined with ID documents.'] }
  };
  function exposurePlan(selected) {
    var out = [], hi = { card: 1, bank: 1, remote: 1, otp: 1, password: 1 };
    (selected || []).forEach(function (k) { var it = EXPOSURE_ITEMS[k]; if (it) out.push({ key: k, label: it.label, urgent: !!hi[k], lock: it.lock }); });
    out.sort(function (a, b) { return (b.urgent ? 1 : 0) - (a.urgent ? 1 : 0); });
    var head = out.some(function (x) { return x.urgent; }) ? 'Act on the urgent items now (money and access first).' : out.length ? 'Lock these down, then report.' : 'Nothing selected.';
    return { head: head, items: out };
  }
  return { header: header, analyseEmail: analyseEmail, authResult: authResult, originIp: originIp, HARDEN: HARDEN, hardenScore: hardenScore, EXPOSURE_ITEMS: EXPOSURE_ITEMS, exposurePlan: exposurePlan };
})();
if (typeof module !== 'undefined') module.exports = ScamFx;
