// data.js - Scam-Shield (Archangel lab): the course, the red-flag rules, the quiz and the reporting contacts. Plain data, no page code.
var SS_DATA = {
  // ---------- COURSE: one card per scam type ----------
  course: [
    { id: 'remote', title: 'Fake bank / "your account is being hacked"', hook: 'The one that got the seniors on YouTube.',
      how: 'Someone rings (or emails, or texts) saying they are from your bank, Telstra, Amazon, the ATO or Microsoft. They say your account or computer is under attack and only they can stop it. They sound calm and official and stay on the line. They get you to install a "support" app (AnyDesk, TeamViewer, Quick Assist) so they can "see the problem", then they watch you log in, or move your money while you watch a fake screen.',
      flags: ['They rang you, not the other way round.', 'They create fear and a clock ("acting now or you lose everything").', 'They ask you to install an app so they can see your screen.', 'They ask you to log in to your bank while they watch, or to "move your money to a safe account".', 'They tell you not to hang up or not to tell the bank staff.'],
      stop: ['Hang up. A real bank is happy for you to call back.', 'Call the number on the BACK OF YOUR CARD, from another phone if you can (scammers can stay on the line).', 'Never install a remote app for someone who rang you.', 'No real bank ever asks you to move money to a "safe account". That account is theirs.'] },
    { id: 'sms', title: 'Text message scams (toll, parcel, "mum I lost my phone")', hook: 'The most common one right now.',
      how: 'A text says a parcel is held, a toll is unpaid, a fine is due, or "Hi Mum, I dropped my phone, this is my new number, can you pay a bill for me?". It has a link or a new number. The link opens a page that looks real and asks for your card or your login.',
      flags: ['A link in a text asking you to pay or log in.', 'A "new number" from family asking for money or codes.', 'Australia Post, linkt, myGov etc. do not text payment links.', 'The web address is slightly wrong (auspost-track.com, not auspost.com.au).'],
      stop: ['Do not tap the link. Delete it, or report it by forwarding to 0429 999 888 (Scamwatch SMS).', 'For "Hi Mum", ring the person on their OLD number or video-call them to check.', 'Go to the real app or type the real address yourself (auspost.com.au, my.gov.au).'] },
    { id: 'email', title: 'Email (phishing, invoices, "your password")', hook: 'How most big hacks start.',
      how: 'An email looks like it is from a company you use. It says there is a problem, a refund, an invoice, or that your password leaked, and asks you to click and log in. The login page is fake and steals your password. Business version: a real supplier emails a new bank account for an invoice (the supplier was hacked).',
      flags: ['A link to log in or "verify" your account.', 'The sender address is not the real company domain (look after the @).', 'A changed bank account on an invoice (always phone the supplier on a known number to check).', 'Attachments you did not expect (.html, .zip, .pdf asking you to log in).'],
      stop: ['Do not click. Open the app or type the real address yourself.', 'Hover a link (or press and hold on a phone) to see where it really goes.', 'Turn on two-factor sign-in on your email and bank.', 'For a changed invoice account, phone the supplier on a number you already had.'] },
    { id: 'invest', title: 'Investment & crypto ("too good to be true")', hook: 'The one that loses people the most money.',
      how: 'An ad, a message, or a new online "friend" shows a trading or crypto platform making big, steady returns. You start small and can "withdraw" at first. Then they push you to put in more, and when you try to take it out there are "taxes" or "fees" to pay first. The platform is fake.',
      flags: ['Guaranteed or very high returns with no risk.', 'Pressure to invest more, fast.', 'You can only pay in by crypto, gift cards or a transfer to a personal account.', 'You must pay a fee or tax before you can withdraw.', 'A celebrity "endorsement" or a romance that leads to investing.'],
      stop: ['Check the business on ASIC and the ASIC "investor alert list" / Moneysmart before paying anything.', 'If you must pay to get your money out, it is a scam.', 'Never invest on the word of someone you only met online.'] },
    { id: 'romance', title: 'Romance & friendship', hook: 'Slow, and it hurts the most.',
      how: 'Someone warm meets you on a dating app or social media. Over weeks or months they build trust and never quite video-call. Then an emergency comes up: a hospital bill, a stuck shipment, a plane ticket, or a "great investment" they want to share with you.',
      flags: ['Never meets or video-calls, always an excuse.', 'Declares strong feelings quickly.', 'Asks for money, gift cards or crypto, or to help "receive" money for them.', 'Wants to move off the app to chat privately.'],
      stop: ['Do a reverse image search of their photos.', 'Never send money or receive money for someone you have not met.', 'Talk to a friend or family member about it: scammers try to keep you secret.'] },
    { id: 'techscare', title: 'Tech support pop-ups', hook: 'The loud blue screen.',
      how: 'A web page or pop-up fills the screen with warnings and a loud alarm, says your computer is infected, and gives a number to call "Microsoft" or "Apple". The number is the scammer, who then wants remote access and a payment.',
      flags: ['A pop-up with a phone number telling you to call now.', 'A siren or a voice you cannot close.', 'They want remote access and payment (often gift cards).'],
      stop: ['Microsoft and Apple never put a phone number in a pop-up.', 'Close the browser (on iPhone: swipe it away; on a PC: Alt+F4, or restart). The warning is just a web page.', 'Never call the number or install anything.'] },
    { id: 'authority', title: 'Government & police threats (ATO, myGov, visa, "warrant")', hook: 'Fear of authority.',
      how: 'A call or message claims to be the ATO, Services Australia, the police, or immigration, says you owe money or have a warrant, and threatens arrest or deportation unless you pay now, often by gift cards, crypto or transfer.',
      flags: ['Threats of arrest, deportation or a frozen account.', 'Demand to pay immediately, in gift cards, crypto or to a personal account.', 'Pressure not to hang up or not to tell anyone.'],
      stop: ['No government agency takes gift cards or threatens instant arrest.', 'Hang up and call the agency on its official number (ato.gov.au, servicesaustralia.gov.au).', 'They cannot arrest you over the phone.'] },
    { id: 'marketplace', title: 'Buying & selling online (Marketplace, Gumtree)', hook: 'Everyday trades.',
      how: 'As a seller: a "buyer" overpays or wants to use a courier and sends a fake payment email. As a buyer: a too-cheap item, paid by bank transfer, never arrives. Also fake "PayID upgrade to business account" texts.',
      flags: ['Payment by bank transfer or gift card for a private sale.', 'A "courier" or "PayID" that needs you to pay a fee first.', 'Pressure to move off the platform.', 'An overpayment and a request to refund the difference.'],
      stop: ['Use the platform\'s own payment and keep it in the app.', 'PayID never charges a fee to "upgrade". That text is a scam.', 'See the item in person for local sales where you can.'] },
    { id: 'job', title: 'Job & task scams', hook: 'New and spreading fast.',
      how: 'A message offers easy work from home: "like" videos, rate products, or complete "tasks" on an app, for good pay. You earn a little, then the app says you must deposit your own money to unlock more tasks or withdraw your earnings. The money is gone.',
      flags: ['Unsolicited job offer by text or WhatsApp.', 'You have to pay or deposit to earn or to withdraw.', 'Pay in crypto.', 'Vague employer, no real interview.'],
      stop: ['A real job never asks you to pay to work.', 'Stop as soon as they ask for a deposit.', 'Report the number and block it.'] }
  ],
  // ---------- RED-FLAG RULES for the Check tab (message / email / call) ----------
  rules: [
    { re: /\b(anydesk|teamviewer|quick ?assist|ultraviewer|remote ?desktop|rustdesk|supremo|logmein)\b/i, w: 5, why: 'asks for a remote-access app: a huge red flag if someone contacted you' },
    { re: /\b(gift ?cards?|itunes|google ?play|steam ?card|apple ?card|voucher)\b/i, w: 5, why: 'payment in gift cards: no real company or government does this' },
    { re: /\b(bitcoin|btc|crypto|usdt|ethereum|binance|wallet address|atm)\b/i, w: 3, why: 'payment in crypto' },
    { re: /\b(safe account|secure account|move your (money|funds)|transfer your (money|funds))\b/i, w: 5, why: '"move your money to a safe account": that account belongs to the scammer' },
    { re: /\b(arrest|warrant|deport|lawsuit|legal action|court|police)\b/i, w: 4, why: 'threat of arrest or legal action: a pressure tactic' },
    { re: /\b(urgent|immediately|within \d+ (hours|minutes)|act now|final notice|suspend|suspended|blocked|locked)\b/i, w: 2, why: 'creates urgency and fear' },
    { re: /\b(verify|confirm|update|reactivate) (your )?(account|details|identity|payment|card|password)\b/i, w: 3, why: 'asks you to "verify" details: a sign of phishing' },
    { re: /\b(one.?time|otp|verification|security|2fa|sms) code\b/i, w: 5, why: 'asks for a one-time / security code: never give these to anyone' },
    { re: /\b(unpaid )?(toll|parcel|package|delivery|customs|postage) (fee|held|pending|on hold)\b/i, w: 3, why: 'parcel / toll text: a common fake' },
    { re: /\b(hi mum|hi dad|new number|lost my phone|this is my new)\b/i, w: 4, why: '"Hi Mum / new number": the family-impersonation scam' },
    { re: /\b(guaranteed|risk.?free|double your|high returns?|profit|investment opportunity)\b/i, w: 3, why: 'promises guaranteed or high returns' },
    { re: /\b(fee|tax|charge) (to|before) (withdraw|release|unlock|receive)\b/i, w: 5, why: 'a fee to get your own money out: always a scam' },
    { re: /\b(do ?n.?t|don't|never) (tell|hang up|call|contact) (the bank|anyone|your family|staff)\b/i, w: 5, why: 'tells you to keep it secret or stay on the line' },
    { re: /\b(paypal|paypal id|payid) (upgrade|business|pending|verify)\b/i, w: 3, why: 'fake PayID / PayPal "upgrade": PayID never charges a fee' },
    { re: /\b(microsoft|apple|windows) (support|security|technician)\b/i, w: 3, why: 'claims to be Microsoft/Apple support' }
  ],
  // link / sender checks run in code (see core.js): look-alike domains, IP links, url shorteners, mismatched sender
  brands: ['auspost.com.au', 'linkt.com.au', 'my.gov.au', 'ato.gov.au', 'servicesaustralia.gov.au', 'commbank.com.au', 'nab.com.au', 'anz.com.au', 'westpac.com.au', 'paypal.com.au', 'paypal.com', 'amazon.com.au', 'netflix.com', 'telstra.com.au', 'optus.com.au', 'ebay.com.au'],
  shorteners: ['bit.ly', 'tinyurl.com', 't.co', 'goo.gl', 'ow.ly', 'is.gd', 'buff.ly', 'rb.gy', 'cutt.ly', 'shorturl.at'],
  // ---------- QUIZ: real-looking messages, spot scam or safe ----------
  quiz: [
    { text: 'AusPost: your parcel is held due to an unpaid fee of $1.29. Pay here to release: http://auspost-redelivery.info/pay', scam: true, why: 'AusPost never texts payment links, and the address is not auspost.com.au.' },
    { text: 'Hi Mum, I dropped my phone in the sink, this is my temporary number. Can you pay my phone bill today? I\'ll pay you back.', scam: true, why: 'The classic family-impersonation scam. Call the person on their old number to check.' },
    { text: 'Your appointment with Dr Lee is confirmed for Tuesday 10am. Reply 1 to confirm, 2 to cancel.', scam: false, why: 'A normal appointment reminder: no link, no payment, no urgency.' },
    { text: 'ATO: you have an outstanding tax debt. A warrant for your arrest will be issued unless you call 03 9xxx now and pay by gift card.', scam: true, why: 'The ATO never threatens arrest by phone or takes gift cards.' },
    { text: 'This is CommBank. We blocked a $920 payment to "BJ Electronics". If this wasn\'t you, do nothing. If it was you, reply YES.', scam: false, why: 'A real fraud alert asks you to confirm, not to move money or log in. Still, if unsure, call the number on your card.' },
    { text: 'Congratulations! You\'ve been selected for a part-time job rating products. Earn $300/day. To start, deposit $50 to activate your account.', scam: true, why: 'A real job never asks you to pay to start. "Task" / job scam.' },
    { text: 'Microsoft Security Alert: your PC is infected! Call 1800-xxx-xxx immediately. Do not restart your computer.', scam: true, why: 'Microsoft never puts a phone number in a pop-up. Close the browser.' },
    { text: 'Your Netflix payment failed. Update your card at netflix.com to keep watching.', scam: false, why: 'The address is the real netflix.com. Still safest to open the app yourself rather than tap a link.' },
    { text: 'I\'m a licensed trader. My clients make 15% a month, guaranteed. Start with $200 and watch it grow. Withdraw anytime.', scam: true, why: 'Guaranteed high returns with no risk do not exist. Investment scam.' },
    { text: 'linkt: you have an unpaid toll. To avoid a fine, pay $4.50 at linkt-pay.com within 24 hours.', scam: true, why: 'The real site is linkt.com.au, and the 24-hour threat is pressure. Fake.' }
  ],
  // ---------- UNWANTED SALES CALLS (telemarketers) ----------
  sales: {
    recognise: ['They are selling a product or service (energy, solar, insurance, broadband, charity, "your warranty").', 'They keep going after you say no and talk over you.', 'A "special deal, today only" to rush you.', 'They dodge a straight answer to "what company are you, and what is your number?".'],
    stop: ['Say once, clearly: "I\'m not interested. Please remove me from your list and do not call again." In Australia they must comply.', 'You do not owe them a conversation. It is fine to say that and hang up.', 'Do not say "yes" to open-ended questions ("can you hear me?") and do not agree to anything or give any detail.'],
    tools: [
      ['Do Not Call Register (free, government)', 'donotcall.gov.au', 'https://www.donotcall.gov.au', 'Register your mobile and home number. Within 30 days, Australian telemarketers are banned from calling you.'],
      ['iPhone: Silence Unknown Callers', 'Settings > Apps > Phone', '', 'Unknown numbers go to voicemail; people in your Contacts still ring through.'],
      ['Your carrier\'s call filter', 'Telstra / Optus / etc.', '', 'Free scam-and-nuisance call blocking; turn it on in the carrier\'s app or ask them.'],
      ['Report breaches to ACMA', 'acma.gov.au', 'https://www.acma.gov.au/consumer-complaints', 'If a telemarketer calls after you registered or after you said stop, report them. This is how fines happen.']
    ]
  },
  // ---------- REPORTING (Australia) ----------
  report: [
    ['In danger now, or it\'s happening live', '000', 'tel:000'],
    ['Scamwatch (report any scam)', 'scamwatch.gov.au/report', 'https://www.scamwatch.gov.au/report-a-scam'],
    ['ReportCyber (online crime, money lost)', 'cyber.gov.au/report', 'https://www.cyber.gov.au/report-and-recover/report'],
    ['IDCARE (free help if your ID or money is at risk)', '1800 595 160', 'tel:1800595160'],
    ['Your bank (if money moved or card details given)', 'the number on the back of your card', ''],
    ['Forward a scam TEXT to Scamwatch', '0429 999 888', 'sms:0429999888'],
    ['Report a scam EMAIL', 'report@submit.spam.acma.gov.au', 'mailto:report@submit.spam.acma.gov.au'],
    ['National Anti-Scam Centre', 'scamwatch.gov.au', 'https://www.scamwatch.gov.au'],
    ['Lifeline (if it\'s hit you hard)', '13 11 14', 'tel:131114']
  ],
  // ---------- HELP A VICTIM (with their permission) ----------
  victim: {
    consent: 'Only help someone who asks you to or clearly says yes. Do not log in to their accounts or move their money for them unless they are beside you and agree each step. Write down the date and that they agreed.',
    steps: [
      ['Stop the bleeding', 'If money just moved: phone their bank now (card back) and ask to recall the payment and freeze the account. Minutes matter. Ask the bank to check for any new payee or changed details.'],
      ['Cut the scammer off', 'If a remote app (AnyDesk, TeamViewer, Quick Assist) was installed: turn the device\'s internet off, then uninstall the app. Do not log in to anything until it\'s gone.'],
      ['Secure the accounts', 'From a clean device, change the passwords for email first, then bank and myGov. Turn on two-factor. Sign out all other devices. Check email for sneaky forwarding rules.'],
      ['Protect their identity', 'If ID documents were shared (licence, Medicare, passport): call IDCARE 1800 595 160 (free). They make a plan and can help replace documents and put flags on credit.'],
      ['Report it', 'Scamwatch and ReportCyber (below). Keep a reference number.'],
      ['Watch for the "recovery" scam', 'Victims often get a second call offering to "recover" the lost money for a fee. That is the same scammers again. Never pay to get money back.'],
      ['Be kind', 'Shame keeps people silent and makes it worse. Anyone can be caught. Praise them for telling you.']
    ]
  },
  // ---------- COMMUNITY (a short talk / flyer, with permission) ----------
  community: [
    ['The one rule', 'If someone contacts YOU and creates fear or hurry about money, stop. Hang up. Check it yourself on a number or app you already have.'],
    ['Three things no real organisation does', 'Ask you to install a screen-sharing app. Ask for a one-time code. Ask you to move money to a "safe account" or pay in gift cards or crypto.'],
    ['Slow it down', 'Scams need speed. "I\'ll call you back" ends almost all of them. A real bank or agency is happy for you to call back.'],
    ['Talk about it', 'Scammers tell you to keep it secret. Telling a friend or family member is the best defence.'],
    ['Where to go', 'Scamwatch to report, IDCARE 1800 595 160 for free help, your bank for money, 000 if it\'s happening now.']
  ]
};
if (typeof module !== 'undefined') module.exports = SS_DATA;
