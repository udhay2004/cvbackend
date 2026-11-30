// middleware/spamGuard.js
//
// Stops bot submissions on the public forms (contact, partners, projects,
// marketplace, guide downloads). Bots were posting straight to the API with
// random-letter names ("ZhuFdwnSjwgNufWshTVQO"), random-letter expertise text
// and Gmail addresses with dots sprinkled through them (Gmail ignores dots, so
// "t.o.weke@gmail.com" lands in the same inbox as "toweke@gmail.com" while
// looking like a new address to us).
//
// Checks, in order:
//   1. Rate limit: at most RATE_MAX submissions per IP per RATE_WINDOW_MS.
//   2. Honeypot: the site's forms carry a hidden "_hp" field that people never
//      see. Bots that fill every field fill it too.
//   3. Timing: the forms send "_t", the milliseconds the page was open before
//      submitting. A missing value means the request didn't come from our
//      forms (or the page is an old cached copy); under MIN_FILL_MS is a bot.
//   4. Content: random-letter tokens, long consonant runs in names, and Gmail
//      addresses with 3+ dots.
//
// Bot-only signals (honeypot, too fast) get a fake success so the bot moves on
// without learning anything. Signals a real person could trip get a 400 with a
// message they can act on. Nothing is saved in either case.

const RATE_WINDOW_MS = 15 * 60 * 1000;
const RATE_MAX = 8;
const MIN_FILL_MS = 2500;

const NAME_FIELDS = ['name', 'fullName', 'contactName'];
const EMAIL_FIELDS = ['email', 'contactEmail'];
const TEXT_FIELDS = [
  ...NAME_FIELDS, 'organization', 'company', 'companyName', 'marketsText', 'expertiseText',
  'bio', 'title', 'summary', 'details', 'description',
];

// ip -> array of submission timestamps inside the window
const hits = new Map();
setInterval(() => {
  const cutoff = Date.now() - RATE_WINDOW_MS;
  for (const [ip, times] of hits) {
    const recent = times.filter((t) => t > cutoff);
    if (recent.length) hits.set(ip, recent); else hits.delete(ip);
  }
}, 5 * 60 * 1000).unref();

function rateLimited(ip) {
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter((t) => t > now - RATE_WINDOW_MS);
  recent.push(now);
  hits.set(ip, recent);
  return recent.length > RATE_MAX;
}

// One word, 10+ letters, with 3+ capitals after the first letter:
// "CbpktvTpyyJllQBHzmCf", "ZhuFdwnSjwgNufWshTVQO". Real names and phrases
// ("McDonald", "Healthcare") don't look like this.
function isRandomToken(value) {
  const v = value.trim();
  if (!/^[A-Za-z]{10,}$/.test(v)) return false;
  return (v.slice(1).match(/[A-Z]/g) || []).length >= 3;
}

// Six consonants in a row inside a name: "Rgpndqzwv", "Zwhqffxy".
function hasConsonantRun(value) {
  return /[bcdfghjklmnpqrstvwxz]{6,}/i.test(value);
}

function isDottedGmail(email) {
  const m = /^([^@]+)@(gmail|googlemail)\.com$/i.exec(email.trim());
  return !!m && (m[1].match(/\./g) || []).length >= 3;
}

function contentReason(body) {
  for (const f of TEXT_FIELDS) {
    if (typeof body[f] === 'string' && isRandomToken(body[f])) return `random token in ${f}`;
  }
  for (const f of NAME_FIELDS) {
    if (typeof body[f] === 'string' && hasConsonantRun(body[f])) return `gibberish ${f}`;
  }
  for (const f of EMAIL_FIELDS) {
    if (typeof body[f] === 'string' && isDottedGmail(body[f])) return `dotted gmail in ${f}`;
  }
  return null;
}

function spamGuard(req, res, next) {
  const body = req.body || {};
  const ip = req.ip;
  const drop = (reason) =>
    console.warn(`[spamGuard] Dropped ${req.method} ${req.originalUrl} from ${ip}: ${reason}`);

  if (rateLimited(ip)) {
    drop('rate limit');
    return res.status(429).json({ error: 'Too many submissions. Please try again in a few minutes.' });
  }

  if (body._hp) {
    drop('honeypot filled');
    return res.status(201).json({ success: true });
  }

  const t = Number(body._t);
  if (!Number.isFinite(t)) {
    drop('no _t field');
    return res.status(400).json({ error: 'Please refresh the page and submit the form again.' });
  }
  if (t < MIN_FILL_MS) {
    drop(`filled in ${t}ms`);
    return res.status(201).json({ success: true });
  }

  const reason = contentReason(body);
  if (reason) {
    drop(reason);
    return res.status(400).json({
      error: "We couldn't accept this submission. Please check your name and email, or write to us at anil.gupta@theconnectventures.com.",
    });
  }

  next();
}

module.exports = spamGuard;
module.exports._test = { isRandomToken, hasConsonantRun, isDottedGmail, contentReason };
