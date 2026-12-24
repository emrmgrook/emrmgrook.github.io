// calls.js - Scam-Shield (Archangel lab): judge a phone number (Australia) as likely genuine or likely spam. No page code.
// It cannot see live calls (Apple blocks that); it classifies a number you type or paste, against your own trusted list.
var ScamCall = (function () {
  'use strict';
  var STATE = { '02': 'NSW / ACT', '03': 'VIC / TAS', '07': 'QLD', '08': 'SA / WA / NT' };
  function norm(raw) {
    var s = String(raw || '').trim(); var withheld = /^(withheld|private|no caller id|unknown|anonymous|blocked|hidden)$/i.test(s);
    if (withheld) return { withheld: true, digits: '', display: s };
    var intl = /^\+/.test(s) || /^00/.test(s), d = s.replace(/[^\d+]/g, '');
    if (/^\+61/.test(d)) d = '0' + d.slice(3); else if (/^0061/.test(d)) d = '0' + d.slice(4);
    var foreign = (intl && !/^0/.test(d) && !/^61/.test(String(s).replace(/[^\d]/g, '')));
    return { withheld: false, digits: d.replace(/\+/g, ''), display: s, foreign: foreign, cc: foreign ? (s.match(/^\+?(\d{1,3})/) || [])[1] : '' };
  }
  // classify: {kind, label, risk 0-3, note}
  function classify(raw, trusted) {
    var n = norm(raw), t = (trusted || []).some(function (x) { return x.number && norm(x.number).digits && norm(x.number).digits === n.digits; });
    if (t) { var who = (trusted.find(function (x) { return norm(x.number).digits === n.digits; }) || {}).name || 'your trusted list'; return { kind: 'trusted', label: 'On your trusted list (' + who + ')', risk: 0, note: 'A number you saved as genuine.' }; }
    if (n.withheld) return { kind: 'withheld', label: 'Withheld / No Caller ID', risk: 1, note: 'Could be a real caller who hides their number (a hospital, a doctor, sometimes the police) or a scammer. Let it go to voicemail: a genuine caller about something real usually leaves a message.' };
    if (n.foreign) return { kind: 'foreign', label: 'Overseas number' + (n.cc ? ' (+' + n.cc + ')' : ''), risk: 3, note: 'An overseas call about a local matter (your bank, the ATO, a parcel, a job) is almost always a scam. Most scam call centres are overseas.' };
    var d = n.digits;
    if (!/^\d+$/.test(d) || d.length < 5) return { kind: 'unknown', label: 'Could not read this number', risk: 1, note: 'Type it with the area code, e.g. 08 8xxx xxxx or 04xx xxx xxx.' };
    if (/^1900/.test(d)) return { kind: 'premium', label: 'Premium-rate 1900 number', risk: 3, note: 'These charge high fees per minute. No real service calls you from one. Do not call it back.' };
    if (/^19/.test(d)) return { kind: 'premium', label: 'Premium-rate number', risk: 3, note: 'Charges high fees. Do not call back.' };
    if (/^180/.test(d) || /^1800/.test(d)) return { kind: 'freecall', label: '1800 free-call business line', risk: 1, note: 'A business or service line. Real ones exist, but scammers quote 1800 numbers too. If they ring you, check the number on the company\'s real website before trusting it.' };
    if (/^13/.test(d)) return { kind: 'service', label: '13 / 1300 business line', risk: 1, note: 'A business or service line. Legitimate for many companies, but a scammer can read one out. Check it on the company\'s own website.' };
    if (/^04/.test(d) || /^05/.test(d)) return { kind: 'mobile', label: 'Australian mobile', risk: 1, note: 'A mobile. Remember the displayed number can be faked ("spoofed"), so a local mobile is not proof it is local. If it matters, let it go to voicemail.' };
    var ac = d.slice(0, 2);
    if (STATE[ac]) return { kind: 'landline', label: 'Landline, ' + STATE[ac], risk: 1, note: 'A fixed line in ' + STATE[ac] + '. Hospitals, clinics, the police and government use these. Still, the display can be spoofed, so judge by whether you expected a call and whether they leave a message.' };
    if (/^1/.test(d)) return { kind: 'service', label: 'Special service number', risk: 1, note: 'A service number. Check who it belongs to before trusting it.' };
    return { kind: 'other', label: 'Number ' + d, risk: 1, note: 'Could not place it as a standard Australian number. Be careful and verify.' };
  }
  // overall lean for a number + optional context (did they leave a voicemail? were you expecting a call?)
  function judge(raw, trusted, ctx) {
    ctx = ctx || {}; var c = classify(raw, trusted), risk = c.risk;
    var reasons = [c.note];
    if (c.kind === 'trusted') return { verdict: 'genuine', label: c.label, risk: 0, reasons: reasons, advice: 'Answer it.' };
    if (ctx.voicemail === true && c.kind !== 'foreign' && c.kind !== 'premium') { risk = Math.max(0, risk - 1); reasons.push('They left a voicemail: genuine callers usually do, scammers usually do not.'); }
    if (ctx.voicemail === false) { risk = Math.min(3, risk + 0); reasons.push('No voicemail: if it were important and real, they would normally leave one.'); }
    if (ctx.expecting === true) { risk = Math.max(0, risk - 1); reasons.push('You were expecting a call about something: more likely genuine, but confirm who they are.'); }
    if (ctx.askedMoney === true) { risk = 3; reasons.push('They asked for money, a code, remote access or your details: treat as a scam whoever they appear to be.'); }
    var verdict = risk >= 3 ? 'likely scam' : risk === 2 ? 'be careful' : risk === 1 ? 'unsure' : 'likely genuine';
    var advice = risk >= 3 ? 'Do not call back and do not act. If they claimed to be your bank/an agency, hang up and call the number on your card or their real website.'
      : risk <= 1 && c.kind !== 'withheld' ? 'Probably fine, but if they ask for money, codes or access, stop. Verify on a number you already have.'
      : 'Let it go to voicemail. If it is real, they will leave a message, and you can call back the official number, not this one.';
    return { verdict: verdict, label: c.label, kind: c.kind, risk: risk, reasons: reasons, advice: advice };
  }
  // Guided helper for an UNKNOWN or PRIVATE call where you don't know the number. Judge by behaviour, not the number.
  // a = {answered, namedOrg, gaveReference, askedMoney, pressure, happyCallBack, leftVoicemail} each true/false/undefined
  var QUESTIONS = [
    { id: 'askedMoney', q: 'Did they ask for money, a payment, gift cards, crypto, a bank transfer, a one-time code, a password, or to install an app so they can see your screen?', weightYes: 99 },
    { id: 'pressure', q: 'Did they pressure you - say act now, don\'t hang up, don\'t tell the bank or your family, or threaten arrest / a fine / cutting off a service?', weightYes: 99 },
    { id: 'happyCallBack', q: 'Are they happy for you to hang up and call the organisation back on its official number?', weightNo: 3, weightYes: -2 },
    { id: 'namedOrg', q: 'Did they clearly say who they are - the organisation and a person, that you can check (a hospital, your ward, a named police station)?', weightNo: 2, weightYes: -1 },
    { id: 'gaveReference', q: 'Did they give something you can verify - a reference / case number, or a reason that matches something real in your life right now (your reported theft, your car)?', weightNo: 1, weightYes: -2 },
    { id: 'leftVoicemail', q: 'If you did not answer: did they leave a voicemail?', weightNo: 1, weightYes: -1 }
  ];
  function unknownCall(a) {
    a = a || {}; var risk = 0, reasons = [];
    if (a.askedMoney === true) { risk = 99; reasons.push('They asked for money, a code, or remote access. That alone makes it a scam, whoever they claim to be. A real organisation never does this on a call they made to you.'); }
    if (a.pressure === true) { risk = Math.max(risk, 99); reasons.push('They pressured you or told you not to hang up or not to tell anyone. Genuine callers never do this.'); }
    if (risk < 99) {
      if (a.happyCallBack === false) { risk += 3; reasons.push('They did not want you to hang up and call the official number back. A real caller is always fine with that.'); }
      if (a.happyCallBack === true) { risk -= 2; reasons.push('They were happy for you to call the official number back - a good sign, but still do it.'); }
      if (a.namedOrg === false) { risk += 2; reasons.push('They did not clearly say who they are in a way you can check.'); }
      if (a.gaveReference === false) { risk += 1; reasons.push('No reference or reason you can verify.'); }
      if (a.gaveReference === true) { risk -= 2; reasons.push('They gave a reference or a reason that matches something real - more likely genuine.'); }
      if (a.leftVoicemail === false) { risk += 1; reasons.push('No voicemail. A real caller about something real usually leaves one.'); }
      if (a.leftVoicemail === true) { risk -= 1; reasons.push('They left a voicemail - genuine callers usually do.'); }
    }
    risk = Math.max(0, risk);
    var verdict = risk >= 99 ? 'This is a scam' : risk >= 3 ? 'Treat it as a scam' : risk >= 1 ? 'Unsure - verify before trusting' : 'Likely genuine, but verify';
    var safe = 'Do not act on this call and do not use any number it gave you. If it could be real (the police about your car, the hospital), look up the organisation\'s official number yourself and call that, quoting any reference. That confirms it whatever number called.';
    var step = risk >= 3 ? 'Hang up. ' + safe : safe;
    return { risk: risk, verdict: verdict, reasons: reasons, advice: step };
  }
  // Build an ACMA complaint from logged nuisance calls (user is on the Do Not Call Register).
  function acmaComplaint(calls, me) {
    me = me || {}; var L = ['COMPLAINT - telemarketing calls to a number on the Do Not Call Register', '',
      'My name: ' + (me.name || '[your name]'), 'My number (registered on the Do Not Call Register): ' + (me.number || '[your number]'),
      'This number has been on the Do Not Call Register since ' + (me.since || '[date / "over 30 days"]') + '.', '',
      'I have received the following unsolicited telemarketing calls to it:'];
    (calls || []).forEach(function (c, i) { L.push('  ' + (i + 1) + '. ' + (c.date || '[date]') + (c.time ? ' ' + c.time : '') + ' - from ' + (c.number || 'number withheld') + (c.company ? ', claiming to be ' + c.company : '') + (c.about ? ', selling ' + c.about : '') + (c.askedStop ? '. I asked them to stop and remove me.' : '.')); });
    L.push('', 'These calls breach the Do Not Call Register Act. I ask ACMA to investigate.', '', 'Submit at: acma.gov.au/consumer-complaints');
    return L.join('\r\n');
  }
  return { norm: norm, classify: classify, judge: judge, unknownCall: unknownCall, acmaComplaint: acmaComplaint, QUESTIONS: QUESTIONS, STATE: STATE };
})();
if (typeof module !== 'undefined') module.exports = ScamCall;
