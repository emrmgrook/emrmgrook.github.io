// brain.js - Scam-Shield "Scam Brain": one on-device expert engine. Fully offline, no server, no login, no AI weights.
// Reads any message/email/shop/call-notes, names the scam family + stage, the manipulation tactic, the scammer's
// likely NEXT move, your counter-move, a safe exit script, and what evidence to grab. Learns locally from logged scams.
// Reuses ScamCore / ScamInv / ScamFx / ScamShop / ScamCall when present; degrades gracefully if one is missing.
var ScamBrain = (function () {
  'use strict';
  var C = (typeof ScamCore !== 'undefined') ? ScamCore : null;
  var INV = (typeof ScamInv !== 'undefined') ? ScamInv : null;
  // --- Scam family knowledge base (AU-focused) ---
  // sig: {re, w}. tactic/next/counter/exit are plain English. grab: evidence to capture. kind: channel hint.
  var FAMILIES = [
    { id: 'bank', name: 'Bank or card impersonation',
      sig: [[/\b(commbank|cba|westpac|anz|nab|bank|ing|bankwest|macquarie)\b/i, 2], [/\b(suspicious|unusual|unauthoris|fraud|locked|blocked|verify your account|secure your account)\b/i, 2], [/\b(one.?time|verification|security) code\b/i, 3], [/\btransfer (your|the) (money|funds)\b/i, 3], [/\bsafe account\b/i, 4]],
      tactic: 'Authority + fear: they pose as your bank and say your money is at risk so you act before you think.',
      next: 'They will read you a case number, then ask you to read back a code they just texted, or to "move your money to a safe account". Both hand them your money.',
      counter: 'Hang up / stop. Your bank never asks for a code or for you to move money to a "safe account". Call the number on the back of your card yourself.',
      exit: 'Say: "I will call the bank myself on the number on my card." Then hang up. Do not read any code aloud.',
      grab: ['the phone number or sender', 'any case/reference number they gave', 'the account or BSB they want money sent to'] },
    { id: 'gov', name: 'Government impersonation (ATO / myGov / Centrelink / police / Medicare)',
      sig: [[/\b(ato|tax office|mygov|centrelink|services australia|medicare|police|court|warrant|afp|home affairs|immigration|visa)\b/i, 3], [/\b(owe|debt|fine|arrest|deport|suspend|legal action|unpaid)\b/i, 2], [/\bpay (now|immediately|today)\b/i, 2], [/\b(gift ?card|voucher|bitcoin|crypto)\b/i, 4]],
      tactic: 'Authority + fear of arrest/deportation to panic you into paying fast.',
      next: 'They will demand payment by gift card, crypto or transfer, and threaten arrest or deportation if you hang up.',
      counter: 'No government body takes gift cards or threatens instant arrest by phone. Hang up and call the agency on its official number from its website.',
      exit: 'Say: "I will contact the agency directly." Hang up. Never pay by gift card or crypto.',
      grab: ['the caller ID / number', 'the agency they claimed', 'the payment method and account they demanded'] },
    { id: 'delivery', name: 'Parcel / delivery scam (AusPost, Toll, DHL, Linkt)',
      sig: [[/\b(auspost|australia post|toll|dhl|fedex|startrack|parcel|package|delivery|customs|linkt|etoll|toll notice)\b/i, 3], [/\b(redeliver|reschedule|small fee|pay.*(fee|toll|customs)|update.*address|held at)\b/i, 2], [/https?:\/\/|click|link/i, 1]],
      tactic: 'A tiny, believable fee on a parcel you might really be expecting, to harvest your card.',
      next: 'The link opens a fake AusPost/Linkt page asking for a small fee and your full card details, which they then charge heavily.',
      counter: 'Never pay a "redelivery fee" by link. Check the tracking on the courier\'s real website or app yourself.',
      exit: 'Delete it. If you might have a parcel, open the courier app directly, not the link.',
      grab: ['the sender number/email', 'the link address (do not open it)', 'which courier they faked'] },
    { id: 'remote', name: 'Tech-support / remote-access scam',
      sig: [[/\b(microsoft|apple|telstra|optus|nbn|norton|mcafee|support|technician|refund department)\b/i, 2], [/\b(virus|hacked|infected|compromis|suspicious activity on your)\b/i, 2], [/\b(anydesk|teamviewer|ultraviewer|remote|install.*(app|software)|give.*access|allow access)\b/i, 4], [/\brefund.*(too much|overpaid|accidentally)\b/i, 3]],
      tactic: 'They invent a virus or an "accidental refund" to get you to install remote-control software and watch you bank.',
      next: 'They will have you install AnyDesk/TeamViewer, then open your banking "to fix the refund" and move your money while you watch.',
      counter: 'Never install remote software for an unexpected caller. No real company calls about a virus. Turn the device off if one is already connected.',
      exit: 'Say "No" and hang up. If you installed anything, turn internet off, remove the app, run the Sweep spyware check, and call your bank.',
      grab: ['the number/company claimed', 'the app they told you to install', 'anything they did on your screen'] },
    { id: 'family', name: 'Family impersonation ("Hi Mum" / stranded relative)',
      sig: [[/\b(hi mum|hi dad|hey mum|hey dad|it'?s me|this is my new number|lost my phone|new number)\b/i, 3], [/\b(can you (help|pay|transfer)|urgent|locked out|pay this bill|send money|need money)\b/i, 3], [/\bwhatsapp\b/i, 1]],
      tactic: 'Pretends to be your child/relative on a "new number" in a small crisis, using your love and urgency.',
      next: 'They will ask you to pay a bill or transfer money right now because they "can\'t access their banking".',
      counter: 'Call the person on their known number, or ask something only they would know. Do not pay until you have spoken to them.',
      exit: 'Say: "I\'ll call you on your normal number first." A real family member will be fine with that.',
      grab: ['the new number', 'the account they asked you to pay', 'screenshots of the chat'] },
    { id: 'invest', name: 'Investment / crypto scam',
      sig: [[/\b(invest|investment|crypto|bitcoin|trading|forex|returns|profit|portfolio|broker|guaranteed)\b/i, 2], [/\b(guaranteed|double your|high return|risk.?free|insider|get rich|%.*(week|day|month))\b/i, 3], [/\b(withdraw.*(fee|tax)|pay.*(tax|fee).*(withdraw|release))\b/i, 4]],
      tactic: 'Greed + fake proof: shows made-up profits so you deposit more, then blocks withdrawals behind "fees".',
      next: 'Your "account" will show big gains, but to withdraw they will demand a tax or fee first, and keep inventing more.',
      counter: 'Guaranteed/high returns are always a scam. Check the firm on ASIC\'s MoneySmart and its warning list. Withdraw nothing more.',
      exit: 'Stop depositing. You cannot "unlock" money by paying a fee; that is more of the scam.',
      grab: ['the platform/app name and website', 'the "account manager" and number', 'the wallet/account you sent to'] },
    { id: 'romance', name: 'Romance scam',
      sig: [[/\b(love|darling|my dear|soulmate|god brought|destiny)\b/i, 2], [/\b(never.?met|can'?t video|camera (broke|not working)|on a (rig|ship|deployment|contract overseas))\b/i, 3], [/\b(send|need) money|customs|hospital|flight ticket|gift card|crypto\b/i, 3]],
      tactic: 'Builds a fast, deep romance, never meets or video-calls, then a crisis needs money.',
      next: 'A sudden emergency (hospital, customs, travel) will need money by transfer, gift card or crypto.',
      counter: 'Someone who won\'t video-call and asks for money is a scam. Do a reverse-image search of their photos.',
      exit: 'Stop sending money and talk to someone you trust about it. Block if you\'re sure.',
      grab: ['their profile and photos', 'the account/wallet you sent to', 'the platform you met on'] },
    { id: 'job', name: 'Job / task scam',
      sig: [[/\b(work from home|easy money|part.?time job|earn \$?\d+.*(day|week)|task|commission|rate|reviews?)\b/i, 2], [/\b(telegram|whatsapp).*(job|task|hr|recruit)/i, 2], [/\b(deposit|top up|pay.*(unlock|upgrade).*task|recharge your account)\b/i, 4]],
      tactic: 'Easy "tasks" pay a little at first, then you must deposit your own money to "unlock" bigger tasks.',
      next: 'After small early payouts, they will say you must top up or deposit to continue, and that money is gone.',
      counter: 'A real job never asks you to pay to work. Stop at the first "deposit to continue".',
      exit: 'Withdraw nothing more and leave. Report the recruiter.',
      grab: ['the recruiter handle and platform', 'the "company" name', 'the account you deposited to'] },
    { id: 'market', name: 'Marketplace / overpayment scam',
      sig: [[/\b(gumtree|marketplace|facebook|ebay|buyer|seller|courier|shipping agent)\b/i, 2], [/\b(overpaid|sent too much|refund the difference|pay.*(courier|shipping) first|zip ?pay|payid)\b/i, 3]],
      tactic: 'A "buyer" overpays with a fake receipt, or asks you to pay a courier, to get real money off you.',
      next: 'They\'ll send a fake payment screenshot and ask you to refund the "extra" or pay a courier fee.',
      counter: 'Only trust money you can see in your own bank balance, not a screenshot. Meet local, cash, no couriers.',
      exit: 'Refuse to send anything until the money is really in your account. Block if pushed.',
      grab: ['the buyer/seller profile', 'the fake receipt', 'the account they want you to pay'] },
    { id: 'phish', name: 'Phishing login / account verify',
      sig: [[/\b(verify|confirm|update|reactivate|re.?activate|validate).*(account|details|login|password|payment)\b/i, 2], [/\b(suspend|close|limit|lock|expire).*(account|access)\b/i, 2], [/\b(click|sign in|log ?in|tap the link|within 24 hours)\b/i, 2], [/https?:\/\//i, 1]],
      tactic: 'Fear of losing an account to make you log in on a fake page that steals your password.',
      next: 'The link leads to a look-alike login that captures your password and two-factor code.',
      counter: 'Never log in from a link. Open the app or type the real address yourself. Check the sender in Email forensics.',
      exit: 'Delete it. If you entered a password, change it now and turn on two-factor.',
      grab: ['the sender address', 'the link (don\'t open)', 'which brand was faked'] },
    { id: 'refund', name: 'Subscription / refund / billing scam',
      sig: [[/\b(subscription|renewal|invoice|receipt|order #?\d+|your payment of|auto.?renew|norton|mcafee|geek squad|paypal)\b/i, 2], [/\b(charged|billed|debited|renew).*(\$|aud|usd)\d/i, 2], [/\b(call|dispute|cancel|refund).*(number|us|within)\b/i, 2]],
      tactic: 'A fake "you were charged" notice to make you phone them, then they run the remote-access/refund scam.',
      next: 'If you call the number, they become "tech support" and ask to remote in to "process your refund".',
      counter: 'Don\'t call the number on the notice. Check your real bank/PayPal for any charge. There is none.',
      exit: 'Delete it. If you called and installed anything, follow the remote-access steps.',
      grab: ['the number on the notice', 'the company faked', 'the invoice/order number'] },
    { id: 'prize', name: 'Prize / lottery / inheritance',
      sig: [[/\b(you(.?ve| have)? won|winner|prize|lottery|jackpot|inheritance|beneficiary|unclaimed funds|compensation)\b/i, 3], [/\b(claim|release|processing|clearance).*(fee|tax|payment)\b/i, 3]],
      tactic: 'A windfall you never entered, with a small "fee" to release it, which you never see again.',
      next: 'They will ask for a release/tax fee, then invent more fees each time you pay.',
      counter: 'You can\'t win a draw you never entered, and real prizes never need an upfront fee.',
      exit: 'Delete it. Pay nothing.',
      grab: ['the sender', 'the "fee" account', 'the organisation faked'] },
    { id: 'threat', name: 'Blackmail / sextortion threat',
      sig: [[/\b(i have (your|a)|recorded you|webcam|your password is|i know what you|compromising|explicit|intimate)\b/i, 3], [/\b(pay|bitcoin|btc|crypto|\d+ hours|or i will (send|post|share))\b/i, 3]],
      tactic: 'Fear and shame: claims to have embarrassing footage to force a crypto payment.',
      next: 'A countdown and a bitcoin address, threatening to send footage to your contacts.',
      counter: 'These are mass-sent bluffs; they have nothing. Do not reply or pay. Keep the message as evidence.',
      exit: 'Do not pay or reply. Report it to ReportCyber. If it names a real password, change it everywhere.',
      grab: ['the message in full', 'the bitcoin/crypto address', 'any password they quoted'] },
    { id: 'charity', name: 'Fake charity / donation',
      sig: [[/\b(donate|donation|charity|appeal|disaster|flood|bushfire|orphan|sick child)\b/i, 2], [/\b(urgent|today|gift card|crypto|direct transfer|personal account)\b/i, 2]],
      tactic: 'Compassion + urgency after a disaster, routed to a personal account.',
      next: 'They\'ll push for an immediate transfer or gift card to a personal account.',
      counter: 'Give only through the charity\'s own official website. Check it on the ACNC register.',
      exit: 'Don\'t pay on the spot. Look the charity up yourself and give directly.',
      grab: ['who contacted you', 'the account/wallet', 'the charity name claimed'] }
  ];

  // Learned signatures from the lab department (optional). extra = { familyId: [[regexSource,weight],...], ... }
  function applyExtra(extra) {
    if (!extra) return 0; var n = 0;
    FAMILIES.forEach(function (f) { var add = extra[f.id]; if (add && add.length) add.forEach(function (p) { try { f.sig.push([new RegExp(p[0], 'i'), p[1] || 2]); n++; } catch (e) {} }); });
    return n;
  }

  function stageOf(text) {
    var t = String(text || '');
    if (/\b(one.?time|verification|security) code|gift ?card|bitcoin|crypto|transfer|bsb|wire|anydesk|teamviewer|install|deposit|pay (now|the fee)|release fee|processing fee\b/i.test(t))
      return { id: 'extract', label: 'EXTRACT - they are reaching for your money/code/access RIGHT NOW. This is the dangerous step.' };
    if (/\b(urgent|immediately|within \d+ ?(h|hour|minute)|today only|arrest|suspend|locked|final notice|act now|or (you|we) will)\b/i.test(t))
      return { id: 'pressure', label: 'PRESSURE - they are rushing and scaring you. Slow right down; urgency is the trick.' };
    if (/https?:\/\/|click|link|sign in|log ?in|verify|confirm\b/i.test(t))
      return { id: 'hook', label: 'HOOK - a link or request to lure you in. Do not click or reply yet.' };
    return { id: 'contact', label: 'CONTACT - first approach. Stay cool and find out who it really is.' };
  }
  function classify(text) {
    var scored = FAMILIES.map(function (f) {
      var s = 0, hits = 0; f.sig.forEach(function (p) { if (p[0].test(text)) { s += p[1]; hits++; } });
      return { f: f, score: s, hits: hits };
    }).filter(function (x) { return x.score > 0; }).sort(function (a, b) { return b.score - a.score; });
    return scored;
  }
  // local learning: counts of families seen, kept by caller in localStorage; brain just reads/writes a plain object
  function learn(store, familyId) { store = store || {}; store[familyId] = (store[familyId] || 0) + 1; return store; }
  function analyse(text, opts) {
    opts = opts || {}; text = String(text || '');
    var scored = classify(text), top = scored[0], stage = stageOf(text);
    var redFlags = (C && C.check) ? (C.check(text).flags || C.check(text).reasons || []) : [];
    var extracted = (INV && INV.extract) ? INV.extract(text) : null;
    var seen = opts.seen && top ? (opts.seen[top.f.id] || 0) : 0;
    var out = { stage: stage, scored: scored, extracted: extracted, redFlags: redFlags, seenBefore: seen };
    if (!top || top.score < 2) {
      out.family = null;
      out.verdict = scored.length ? 'Some scam signs, but no clear type. Treat anything asking for money, a code or access as a scam.' : 'No strong scam signature found. Still never pay, share a code, or install anything for an unexpected contact.';
      out.plan = ['Do not pay, share a code, or click anything yet.', 'If it claims to be a company or person, contact them yourself on a number you already have.'];
      return out;
    }
    var f = top.f;
    out.family = { id: f.id, name: f.name, tactic: f.tactic, next: f.next, counter: f.counter, exit: f.exit, grab: f.grab };
    out.confidence = top.score >= 6 ? 'high' : top.score >= 3 ? 'likely' : 'possible';
    out.verdict = (out.confidence === 'high' ? 'This is a ' : 'This looks like a ') + f.name + '.' + (seen ? ' You\'ve logged this type ' + seen + ' time(s) before.' : '');
    out.plan = [f.counter, 'Their likely next move: ' + f.next, 'Safe exit: ' + f.exit];
    out.also = scored.slice(1, 3).map(function (x) { return x.f.name; });
    return out;
  }
  return { FAMILIES: FAMILIES, classify: classify, stageOf: stageOf, analyse: analyse, learn: learn, applyExtra: applyExtra };
})();
if (typeof module !== 'undefined') module.exports = ScamBrain;
