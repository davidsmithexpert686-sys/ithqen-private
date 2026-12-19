'use strict';
const express = require('express');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const Database = require('better-sqlite3');
const argon2 = require('argon2');
const nodemailer = require('nodemailer');

/* ---------- Configuration (see .env.example) ---------- */
const PORT = Number(process.env.PORT || 3000);
const BASE_URL = (process.env.BASE_URL || `http://localhost:${PORT}`).replace(/\/$/, '');
const PROD = process.env.NODE_ENV === 'production';
const IDLE_MS = 30 * 60e3;          // sign out after 30 minutes of inactivity
const ABSOLUTE_MS = 12 * 3600e3;    // and never keep a session longer than 12 hours
const RESET_MS = 60 * 60e3;         // password reset links last 1 hour
const DEFAULT_INVITE_HOURS = Number(process.env.INVITE_TTL_HOURS || 72);
const COOKIE = 'ithqen_sid';

const ROLES = {
  admin:  { label: 'Administrator', perms: ['account:view', 'withdrawals:request', 'access:manage'] },
  member: { label: 'Member',        perms: ['account:view', 'withdrawals:request'] },
  viewer: { label: 'Viewer',        perms: ['account:view'] }
};

/* ---------- Database ---------- */
fs.mkdirSync(path.join(__dirname, 'data'), { recursive: true });
const db = new Database(process.env.DB_PATH || path.join(__dirname, 'data', 'ithqen.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.exec(`
CREATE TABLE IF NOT EXISTS users(
  id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE COLLATE NOCASE, pw_hash TEXT NOT NULL,
  role TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'active', created_at INTEGER NOT NULL, last_login INTEGER);
CREATE TABLE IF NOT EXISTS sessions(
  id INTEGER PRIMARY KEY, sid_hash TEXT NOT NULL UNIQUE, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL, last_seen INTEGER NOT NULL, ip TEXT, ua TEXT);
CREATE TABLE IF NOT EXISTS invitations(
  id INTEGER PRIMARY KEY, email TEXT NOT NULL COLLATE NOCASE, role TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE,
  invited_by TEXT, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending', accepted_at INTEGER);
CREATE TABLE IF NOT EXISTS resets(
  token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS logins(
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, at INTEGER NOT NULL, ip TEXT, ua TEXT);
`);

/* ---------- Helpers ---------- */
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const newToken = () => crypto.randomBytes(32).toString('base64url');
const norm = e => String(e || '').trim().toLowerCase();
const validEmail = e => e.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);
const now = () => Date.now();
const same = (a, b) => { const x = Buffer.from(sha(a)), y = Buffer.from(sha(b)); return crypto.timingSafeEqual(x, y); };
const hashPw = pw => argon2.hash(pw, { type: argon2.argon2id });
let DUMMY_HASH; argon2.hash('dummy-password-for-timing', { type: argon2.argon2id }).then(h => DUMMY_HASH = h);

function passwordProblem(pw, email) {
  pw = String(pw || '');
  if (pw.length < 12) return 'Use at least 12 characters.';
  if (pw.length > 128) return 'Use no more than 128 characters.';
  if (email && pw.toLowerCase().includes(email.split('@')[0]) && email.split('@')[0].length > 3) return 'Do not include your email name in the password.';
  if (/^(.)\1+$/.test(pw)) return 'Choose a less repetitive password.';
  return null;
}

/* Simple in-memory rate limiter */
const hits = new Map();
const limit = (name, max, windowMs, keyFn) => (req, res, next) => {
  const key = name + ':' + keyFn(req), t = now(); let h = hits.get(key);
  if (!h || h.reset < t) h = { n: 0, reset: t + windowMs };
  h.n++; hits.set(key, h);
  if (h.n > max) return res.status(429).json({ error: 'Too many attempts. Please wait and try again later.' });
  next();
};
setInterval(() => { const t = now(); for (const [k, v] of hits) if (v.reset < t) hits.delete(k); }, 60e3).unref();
const byIp = req => req.ip;
const byIpEmail = req => req.ip + '|' + norm(req.body && req.body.email);

/* Mail: sends only when SMTP is configured */
const mailer = process.env.SMTP_HOST ? nodemailer.createTransport({
  host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT || 587), secure: Number(process.env.SMTP_PORT) === 465,
  auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined
}) : null;
async function sendMail(to, subject, text) {
  if (!mailer) return false;
  try { await mailer.sendMail({ from: process.env.MAIL_FROM || 'ITHQEN <no-reply@localhost>', to, subject, text }); return true; }
  catch (e) { console.error('Mail error:', e.message); return false; }
}

/* ---------- App ---------- */
const app = express();
app.disable('x-powered-by');
if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY) || process.env.TRUST_PROXY);
app.use(express.json({ limit: '10kb' }));

app.use((req, res, next) => {
  res.set({
    'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    ...(PROD ? { 'Strict-Transport-Security': 'max-age=31536000; includeSubDomains' } : {})
  });
  next();
});

/* CSRF defence: cookies are SameSite=Strict, and state-changing requests need a custom header and a same-origin Origin. */
app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  if (['GET', 'HEAD'].includes(req.method)) return next();
  const origin = req.get('origin');
  if (req.get('x-requested-with') !== 'ithqen' || (origin && origin !== new URL(BASE_URL).origin && origin !== `${req.protocol}://${req.get('host')}`))
    return res.status(403).json({ error: 'Request blocked.' });
  next();
});

/* Sessions */
function cookies(req) { const o = {}; (req.headers.cookie || '').split(';').forEach(p => { const i = p.indexOf('='); if (i > 0) o[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim()); }); return o; }
function startSession(req, res, userId) {
  const sid = newToken(), t = now();
  db.prepare('INSERT INTO sessions(sid_hash,user_id,created_at,last_seen,ip,ua) VALUES(?,?,?,?,?,?)')
    .run(sha(sid), userId, t, t, req.ip, String(req.get('user-agent') || '').slice(0, 200));
  res.cookie(COOKIE, sid, { httpOnly: true, sameSite: 'strict', secure: PROD, path: '/', maxAge: ABSOLUTE_MS });
}
app.use((req, res, next) => {
  const sid = cookies(req)[COOKIE]; if (!sid) return next();
  const row = db.prepare(`SELECT s.id sid_id, s.created_at, s.last_seen, u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.sid_hash=?`).get(sha(sid));
  const t = now();
  if (!row || row.status !== 'active' || t - row.last_seen > IDLE_MS || t - row.created_at > ABSOLUTE_MS) {
    if (row) db.prepare('DELETE FROM sessions WHERE id=?').run(row.sid_id);
    res.clearCookie(COOKIE, { path: '/' }); return next();
  }
  if (t - row.last_seen > 60e3) db.prepare('UPDATE sessions SET last_seen=? WHERE id=?').run(t, row.sid_id);
  req.user = { id: row.id, email: row.email, role: row.role, perms: ROLES[row.role].perms };
  req.sessionRowId = row.sid_id;
  next();
});
const needAuth = (req, res, next) => req.user ? next() : res.status(401).json({ error: 'Please sign in.' });
const needPerm = perm => (req, res, next) => (req.user && req.user.perms.includes(perm)) ? next() : res.status(req.user ? 403 : 401).json({ error: req.user ? 'You do not have permission to do this.' : 'Please sign in.' });

/* ---------- First-run setup (administrator) ---------- */
const userCount = () => db.prepare('SELECT COUNT(*) c FROM users').get().c;
let SETUP_CODE = null;
if (userCount() === 0) {
  SETUP_CODE = process.env.SETUP_CODE || crypto.randomBytes(9).toString('base64url');
  console.log('\n  ITHQEN is not set up yet.');
  console.log(`  Open ${BASE_URL}/setup and enter this one-time setup code:\n\n      ${SETUP_CODE}\n`);
}
app.post('/api/setup', limit('setup', 10, 15 * 60e3, byIp), async (req, res) => {
  const email = norm(req.body.email), pw = String(req.body.password || '');
  if (userCount() > 0 || !SETUP_CODE) return res.status(403).json({ error: 'Setup has already been completed.' });
  if (!same(String(req.body.code || ''), SETUP_CODE)) return res.status(403).json({ error: 'The setup code is not correct.' });
  if (!validEmail(email)) return res.status(400).json({ error: 'Enter a valid email address.' });
  const prob = passwordProblem(pw, email); if (prob) return res.status(400).json({ error: prob });
  const hash = await hashPw(pw);
  const create = db.transaction(() => { if (userCount() > 0) throw new Error('done');
    return db.prepare('INSERT INTO users(email,pw_hash,role,created_at) VALUES(?,?,?,?)').run(email, hash, 'admin', now()).lastInsertRowid; });
  let id; try { id = create(); } catch { return res.status(403).json({ error: 'Setup has already been completed.' }); }
  SETUP_CODE = null; startSession(req, res, id); res.json({ ok: true });
});

/* ---------- Sign in / out ---------- */
app.post('/api/login', limit('login', 8, 15 * 60e3, byIpEmail), limit('login-ip', 40, 15 * 60e3, byIp), async (req, res) => {
  const email = norm(req.body.email), pw = String(req.body.password || '').slice(0, 256);
  const u = email ? db.prepare('SELECT * FROM users WHERE email=?').get(email) : null;
  let ok = false; try { ok = await argon2.verify(u ? u.pw_hash : DUMMY_HASH, pw); } catch {}
  if (!u || !ok || u.status !== 'active') return res.status(401).json({ error: 'Incorrect email or password, or this account is not active.' });
  startSession(req, res, u.id);
  const t = now(); db.prepare('UPDATE users SET last_login=? WHERE id=?').run(t, u.id);
  db.prepare('INSERT INTO logins(user_id,at,ip,ua) VALUES(?,?,?,?)').run(u.id, t, req.ip, String(req.get('user-agent') || '').slice(0, 200));
  res.json({ ok: true });
});
app.post('/api/logout', (req, res) => {
  const sid = cookies(req)[COOKIE]; if (sid) db.prepare('DELETE FROM sessions WHERE sid_hash=?').run(sha(sid));
  res.clearCookie(COOKIE, { path: '/' }); res.json({ ok: true });
});

/* ---------- Password recovery ---------- */
app.post('/api/forgot', limit('forgot', 5, 3600e3, byIp), async (req, res) => {
  const email = norm(req.body.email);
  const u = validEmail(email) ? db.prepare("SELECT * FROM users WHERE email=? AND status='active'").get(email) : null;
  if (u) {
    const tok = newToken(); db.prepare('DELETE FROM resets WHERE user_id=?').run(u.id);
    db.prepare('INSERT INTO resets VALUES(?,?,?)').run(sha(tok), u.id, now() + RESET_MS);
    const link = `${BASE_URL}/reset/${tok}`;
    const sent = await sendMail(u.email, 'Reset your ITHQEN password', `Use this link to choose a new password. It works once and expires in 1 hour.\n\n${link}\n\nIf you did not ask for this, you can ignore this email.`);
    if (!sent) console.log(`\n  [SMTP not configured] Password reset link for ${u.email}:\n  ${link}\n`);
  }
  res.json({ ok: true });   // identical response whether or not the account exists
});
const resetRow = tok => db.prepare('SELECT * FROM resets WHERE token_hash=? AND expires_at>?').get(sha(String(tok)), now());
app.get('/api/reset/:token', (req, res) => resetRow(req.params.token) ? res.json({ ok: true }) : res.status(410).json({ error: 'This link is invalid or has expired.' }));
app.post('/api/reset', limit('reset', 10, 15 * 60e3, byIp), async (req, res) => {
  const r = resetRow(req.body.token); if (!r) return res.status(410).json({ error: 'This link is invalid or has expired.' });
  const u = db.prepare('SELECT * FROM users WHERE id=?').get(r.user_id);
  const prob = passwordProblem(req.body.password, u.email); if (prob) return res.status(400).json({ error: prob });
  const hash = await hashPw(String(req.body.password));
  db.transaction(() => { db.prepare('UPDATE users SET pw_hash=? WHERE id=?').run(hash, u.id);
    db.prepare('DELETE FROM resets WHERE user_id=?').run(u.id); db.prepare('DELETE FROM sessions WHERE user_id=?').run(u.id); })();
  res.json({ ok: true });
});

/* ---------- Invitations ---------- */
const inviteRow = tok => db.prepare("SELECT * FROM invitations WHERE token_hash=? AND status='pending' AND expires_at>?").get(sha(String(tok)), now());
app.get('/api/invite/:token', (req, res) => { const i = inviteRow(req.params.token);
  i ? res.json({ email: i.email }) : res.status(410).json({ error: 'This invitation is invalid, has expired or was already used.' }); });
app.post('/api/invite/accept', limit('accept', 10, 15 * 60e3, byIp), async (req, res) => {
  const i = inviteRow(req.body.token); if (!i) return res.status(410).json({ error: 'This invitation is invalid, has expired or was already used.' });
  const prob = passwordProblem(req.body.password, i.email); if (prob) return res.status(400).json({ error: prob });
  const hash = await hashPw(String(req.body.password));
  let id; try {
    id = db.transaction(() => {
      const claimed = db.prepare("UPDATE invitations SET status='accepted', accepted_at=? WHERE id=? AND status='pending'").run(now(), i.id);
      if (!claimed.changes) throw new Error('used');   // single use, even under concurrent requests
      return db.prepare('INSERT INTO users(email,pw_hash,role,created_at) VALUES(?,?,?,?)').run(i.email, hash, i.role, now()).lastInsertRowid;
    })();
  } catch { return res.status(409).json({ error: 'This invitation could not be accepted.' }); }
  startSession(req, res, id); res.json({ ok: true });
});

/* ---------- Authenticated user ---------- */
app.get('/api/me', needAuth, (req, res) => res.json({ email: req.user.email, role: req.user.role, roleLabel: ROLES[req.user.role].label, permissions: req.user.perms }));
app.get('/api/account', needPerm('account:view'), (req, res) => res.json(JSON.parse(fs.readFileSync(path.join(__dirname, 'account.json'), 'utf8'))));
app.get('/api/me/security', needAuth, (req, res) => res.json({
  sessions: db.prepare('SELECT id,created_at,last_seen,ip,ua FROM sessions WHERE user_id=? ORDER BY last_seen DESC').all(req.user.id).map(s => ({ ...s, current: s.id === req.sessionRowId })),
  history: db.prepare('SELECT at,ip,ua FROM logins WHERE user_id=? ORDER BY at DESC LIMIT 10').all(req.user.id) }));
app.post('/api/me/sessions/revoke-others', needAuth, (req, res) => { db.prepare('DELETE FROM sessions WHERE user_id=? AND id<>?').run(req.user.id, req.sessionRowId); res.json({ ok: true }); });
app.post('/api/me/password', needAuth, limit('pw', 8, 15 * 60e3, byIp), async (req, res) => {
  const u = db.prepare('SELECT * FROM users WHERE id=?').get(req.user.id);
  let ok = false; try { ok = await argon2.verify(u.pw_hash, String(req.body.current || '')); } catch {}
  if (!ok) return res.status(403).json({ error: 'Your current password is not correct.' });
  const prob = passwordProblem(req.body.next, u.email); if (prob) return res.status(400).json({ error: prob });
  const hash = await hashPw(String(req.body.next));
  db.transaction(() => { db.prepare('UPDATE users SET pw_hash=? WHERE id=?').run(hash, u.id); db.prepare('DELETE FROM sessions WHERE user_id=? AND id<>?').run(u.id, req.sessionRowId); })();
  res.json({ ok: true });
});

/* ---------- Administrator controls ---------- */
const admin = needPerm('access:manage');
app.get('/api/admin/users', admin, (req, res) => res.json({ roles: Object.fromEntries(Object.entries(ROLES).map(([k, v]) => [k, { label: v.label, perms: v.perms }])), me: req.user.id,
  users: db.prepare('SELECT id,email,role,status,created_at,last_login FROM users ORDER BY created_at').all() }));
app.get('/api/admin/invitations', admin, (req, res) => res.json(db.prepare('SELECT id,email,role,invited_by,created_at,expires_at,status,accepted_at FROM invitations ORDER BY created_at DESC LIMIT 100').all()
  .map(i => ({ ...i, status: i.status === 'pending' && i.expires_at < now() ? 'expired' : i.status }))));
app.post('/api/admin/invitations', admin, async (req, res) => {
  const email = norm(req.body.email), role = String(req.body.role || '');
  const hours = Math.min(Math.max(parseInt(req.body.hours || DEFAULT_INVITE_HOURS, 10) || DEFAULT_INVITE_HOURS, 1), 168);
  if (!validEmail(email)) return res.status(400).json({ error: 'Enter a valid email address.' });
  if (!ROLES[role]) return res.status(400).json({ error: 'Choose a valid access level.' });
  if (db.prepare('SELECT 1 FROM users WHERE email=?').get(email)) return res.status(409).json({ error: 'This person already has an account.' });
  db.prepare("UPDATE invitations SET status='revoked' WHERE email=? AND status='pending'").run(email);
  const tok = newToken(), t = now(), link = `${BASE_URL}/invite/${tok}`;
  const id = db.prepare('INSERT INTO invitations(email,role,token_hash,invited_by,created_at,expires_at) VALUES(?,?,?,?,?,?)').run(email, role, sha(tok), req.user.email, t, t + hours * 3600e3).lastInsertRowid;
  const emailed = await sendMail(email, 'You have been invited to ITHQEN', `You have been invited to a private ITHQEN account.\n\nUse this one-time link to create your password. It expires in ${hours} hours.\n\n${link}\n\nIf you were not expecting this, ignore this email.`);
  res.json({ id, link, emailed, expires_at: t + hours * 3600e3 });   // the link is shown once and never stored in readable form
});
app.post('/api/admin/invitations/:id/revoke', admin, (req, res) => {
  const r = db.prepare("UPDATE invitations SET status='revoked' WHERE id=? AND status='pending'").run(req.params.id);
  r.changes ? res.json({ ok: true }) : res.status(404).json({ error: 'Only pending invitations can be revoked.' }); });
function target(req, res) {
  const u = db.prepare('SELECT * FROM users WHERE id=?').get(req.params.id);
  if (!u) { res.status(404).json({ error: 'User not found.' }); return null; }
  if (u.id === req.user.id) { res.status(400).json({ error: 'You cannot change your own access.' }); return null; }
  return u;
}
app.post('/api/admin/users/:id/suspend', admin, (req, res) => { const u = target(req, res); if (!u) return;
  db.transaction(() => { db.prepare("UPDATE users SET status='suspended' WHERE id=?").run(u.id); db.prepare('DELETE FROM sessions WHERE user_id=?').run(u.id); })(); res.json({ ok: true }); });
app.post('/api/admin/users/:id/reactivate', admin, (req, res) => { const u = target(req, res); if (!u) return;
  db.prepare("UPDATE users SET status='active' WHERE id=?").run(u.id); res.json({ ok: true }); });
app.post('/api/admin/users/:id/remove', admin, (req, res) => { const u = target(req, res); if (!u) return;
  db.prepare('DELETE FROM users WHERE id=?').run(u.id); res.json({ ok: true }); });
app.post('/api/admin/users/:id/role', admin, (req, res) => { const u = target(req, res); if (!u) return;
  if (!ROLES[req.body.role]) return res.status(400).json({ error: 'Choose a valid access level.' });
  db.transaction(() => { db.prepare('UPDATE users SET role=? WHERE id=?').run(req.body.role, u.id); })(); res.json({ ok: true }); });

app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));

/* ---------- Pages ---------- */
const file = (...p) => path.join(__dirname, ...p);
const page = (res, f) => res.set('Cache-Control', 'no-store').sendFile(file(f));
app.get('/', (req, res) => page(res, 'public/landing.html'));
app.get('/assets/auth.js', (req, res) => res.sendFile(file('public/auth.js')));
app.get(['/login', '/forgot', '/invite/:token', '/reset/:token'], (req, res) => (req.user && req.path === '/login') ? res.redirect('/app') : page(res, 'public/auth.html'));
app.get('/setup', (req, res) => userCount() > 0 ? res.redirect('/login') : page(res, 'public/auth.html'));
/* Everything below is private: it is never served without a valid session. */
app.get('/app', (req, res) => req.user ? page(res, 'private/app.html') : res.redirect('/login'));
app.get('/assets/app.js', needAuth, (req, res) => res.set('Cache-Control', 'no-store').sendFile(file('private/app.js')));
app.use((req, res) => res.status(404).type('text').send('Not found'));

app.listen(PORT, () => console.log(`ITHQEN listening on ${BASE_URL}`));
