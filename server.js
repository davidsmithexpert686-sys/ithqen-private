'use strict';
const express = require('express');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { Pool, types } = require('pg');
const argon2 = require('argon2');
const nodemailer = require('nodemailer');
types.setTypeParser(20, v => Number(v));   // BIGINT -> number

/* ---------- Configuration (see README) ---------- */
const PORT = Number(process.env.PORT || 3000);
const BASE_URL = (process.env.BASE_URL || `http://localhost:${PORT}`).replace(/\/$/, '');
const PROD = process.env.NODE_ENV === 'production';
const IDLE_MS = 30 * 60e3, ABSOLUTE_MS = 12 * 3600e3, RESET_MS = 3600e3;
const DEFAULT_INVITE_HOURS = Number(process.env.INVITE_TTL_HOURS || 72);
const COOKIE = 'ithqen_sid';
const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) { console.error('DATABASE_URL is not set. Add your Postgres connection string (see README).'); process.exit(1); }
const SECRET = process.env.DATA_SECRET || '';
if (PROD && SECRET.length < 24) { console.error('DATA_SECRET must be set to a long secret phrase (24+ characters) in production.'); process.exit(1); }
const KEY = crypto.scryptSync(SECRET || 'development-only-secret', 'ithqen-field-key', 32);

const ROLES = {
  admin:  { label: 'Administrator', perms: ['account:view', 'withdrawals:request', 'access:manage'] },
  member: { label: 'Member',        perms: ['account:view', 'withdrawals:request'] },
  viewer: { label: 'Viewer',        perms: ['account:view'] }
};

/* ---------- Database ---------- */
const local = /localhost|127\.0\.0\.1/.test(DATABASE_URL);
const pool = new Pool({ connectionString: DATABASE_URL, max: 5,
  ssl: (local || /sslmode=/.test(DATABASE_URL)) ? undefined : { rejectUnauthorized: false } });
const q = (sql, p = []) => pool.query(sql, p);
const one = async (sql, p) => (await q(sql, p)).rows[0];
const all = async (sql, p) => (await q(sql, p)).rows;
async function tx(fn) {
  const c = await pool.connect();
  try { await c.query('BEGIN'); const r = await fn((s, p = []) => c.query(s, p)); await c.query('COMMIT'); return r; }
  catch (e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); }
}
const SCHEMA = `
CREATE TABLE IF NOT EXISTS users(id SERIAL PRIMARY KEY, email TEXT NOT NULL UNIQUE, pw_hash TEXT NOT NULL, role TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active', created_at BIGINT NOT NULL, last_login BIGINT);
CREATE TABLE IF NOT EXISTS sessions(id SERIAL PRIMARY KEY, sid_hash TEXT NOT NULL UNIQUE, user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at BIGINT NOT NULL, last_seen BIGINT NOT NULL, ip TEXT, ua TEXT);
CREATE TABLE IF NOT EXISTS invitations(id SERIAL PRIMARY KEY, email TEXT NOT NULL, role TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE,
  invited_by TEXT, created_at BIGINT NOT NULL, expires_at BIGINT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', accepted_at BIGINT);
CREATE TABLE IF NOT EXISTS resets(token_hash TEXT PRIMARY KEY, user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS logins(id SERIAL PRIMARY KEY, user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE, at BIGINT NOT NULL, ip TEXT, ua TEXT);
CREATE TABLE IF NOT EXISTS notifications(id SERIAL PRIMARY KEY, user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE, cat TEXT NOT NULL,
  title TEXT NOT NULL, body TEXT NOT NULL, at BIGINT NOT NULL, read BOOLEAN NOT NULL DEFAULT FALSE);
CREATE TABLE IF NOT EXISTS account(id INT PRIMARY KEY CHECK (id=1), data JSONB NOT NULL);
CREATE TABLE IF NOT EXISTS withdrawals(id SERIAL PRIMARY KEY, ref TEXT NOT NULL UNIQUE, user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount_cents BIGINT NOT NULL, dest_enc BYTEA NOT NULL, dest_bank TEXT, dest_country TEXT, dest_last4 TEXT,
  stage INT NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'open', note TEXT, created_at BIGINT NOT NULL, updated_at BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS wd_documents(id SERIAL PRIMARY KEY, withdrawal_id INT NOT NULL REFERENCES withdrawals(id) ON DELETE CASCADE,
  kind TEXT NOT NULL, filename TEXT NOT NULL, mime TEXT NOT NULL, size INT NOT NULL, data_enc BYTEA NOT NULL, created_at BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS transactions(id SERIAL PRIMARY KEY, ref TEXT NOT NULL UNIQUE, at BIGINT NOT NULL, description TEXT NOT NULL,
  amount_cents BIGINT NOT NULL, status TEXT NOT NULL, withdrawal_id INT REFERENCES withdrawals(id) ON DELETE SET NULL);`;

/* ---------- Helpers ---------- */
const file = (...p) => path.join(__dirname, ...p);
const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(file(f), 'utf8')); } catch { return d; } };
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const newToken = () => crypto.randomBytes(32).toString('base64url');
const norm = e => String(e || '').trim().toLowerCase();
const validEmail = e => e.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);
const now = () => Date.now();
const same = (a, b) => crypto.timingSafeEqual(Buffer.from(sha(a)), Buffer.from(sha(b)));
const hashPw = pw => argon2.hash(pw, { type: argon2.argon2id });
let DUMMY_HASH; argon2.hash('dummy-password-for-timing', { type: argon2.argon2id }).then(h => DUMMY_HASH = h);
const encrypt = buf => { const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', KEY, iv); const ct = Buffer.concat([c.update(buf), c.final()]); return Buffer.concat([iv, c.getAuthTag(), ct]); };
const decrypt = buf => { const d = crypto.createDecipheriv('aes-256-gcm', KEY, buf.subarray(0, 12)); d.setAuthTag(buf.subarray(12, 28)); return Buffer.concat([d.update(buf.subarray(28)), d.final()]); };
const fail = (status, error) => Object.assign(new Error(error), { status, expose: true });

function passwordProblem(pw, email) {
  pw = String(pw || '');
  if (pw.length < 12) return 'Use at least 12 characters.';
  if (pw.length > 128) return 'Use no more than 128 characters.';
  const local = email ? email.split('@')[0] : '';
  if (local.length > 3 && pw.toLowerCase().includes(local)) return 'Do not include your email name in the password.';
  if (/^(.)\1+$/.test(pw)) return 'Choose a less repetitive password.';
  return null;
}
const hits = new Map();
const limit = (name, max, windowMs, keyFn) => (req, res, next) => {
  const key = name + ':' + keyFn(req), t = now(); let h = hits.get(key);
  if (!h || h.reset < t) h = { n: 0, reset: t + windowMs };
  h.n++; hits.set(key, h);
  if (h.n > max) return res.status(429).json({ error: 'Too many attempts. Please wait and try again later.' });
  next();
};
setInterval(() => { const t = now(); for (const [k, v] of hits) if (v.reset < t) hits.delete(k); }, 60e3).unref();
const byIp = req => req.ip, byIpEmail = req => req.ip + '|' + norm(req.body && req.body.email);

const mailer = process.env.SMTP_HOST ? nodemailer.createTransport({
  host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT || 587), secure: Number(process.env.SMTP_PORT) === 465,
  auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
  connectionTimeout: 8000, greetingTimeout: 8000, socketTimeout: 10000 }) : null;
async function sendMail(to, subject, text) {
  if (!mailer) return false;
  try { await mailer.sendMail({ from: process.env.MAIL_FROM || process.env.SMTP_USER || 'ITHQEN <no-reply@localhost>', to, subject, text }); return true; }
  catch (e) { console.error('Mail error:', e.message); return false; }
}
async function notify(run, userId, cat, title, body) { await run('INSERT INTO notifications(user_id,cat,title,body,at) VALUES($1,$2,$3,$4,$5)', [userId, cat, title, body, now()]); }
async function notifyAdmins(cat, title, body) { for (const a of await all("SELECT id FROM users WHERE role='admin' AND status='active'")) await notify(q, a.id, cat, title, body); }

/* ---------- App ---------- */
const app = express();
app.disable('x-powered-by');
if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY) || process.env.TRUST_PROXY);
app.use((req, res, next) => (req.method === 'POST' && /\/documents$/.test(req.path) ? express.json({ limit: '6mb' }) : express.json({ limit: '10kb' }))(req, res, next));
app.use((req, res, next) => { req.body = req.body || {}; next(); });
app.use((req, res, next) => {
  res.set({
    'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    ...(PROD ? { 'Strict-Transport-Security': 'max-age=31536000; includeSubDomains' } : {}) });
  next();
});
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
async function startSession(req, res, userId) {
  const sid = newToken(), t = now();
  await q('INSERT INTO sessions(sid_hash,user_id,created_at,last_seen,ip,ua) VALUES($1,$2,$3,$4,$5,$6)', [sha(sid), userId, t, t, req.ip, String(req.get('user-agent') || '').slice(0, 200)]);
  res.cookie(COOKIE, sid, { httpOnly: true, sameSite: 'strict', secure: PROD, path: '/', maxAge: ABSOLUTE_MS });
}
app.use(async (req, res, next) => {
  const sid = cookies(req)[COOKIE]; if (!sid) return next();
  const row = await one('SELECT s.id sid_id, s.created_at sc, s.last_seen, u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.sid_hash=$1', [sha(sid)]);
  const t = now();
  if (!row || row.status !== 'active' || t - row.last_seen > IDLE_MS || t - row.sc > ABSOLUTE_MS) {
    if (row) await q('DELETE FROM sessions WHERE id=$1', [row.sid_id]);
    res.clearCookie(COOKIE, { path: '/' }); return next();
  }
  if (t - row.last_seen > 60e3) await q('UPDATE sessions SET last_seen=$1 WHERE id=$2', [t, row.sid_id]);
  req.user = { id: row.id, email: row.email, role: row.role, perms: ROLES[row.role].perms }; req.sessionRowId = row.sid_id;
  next();
});
const needAuth = (req, res, next) => req.user ? next() : res.status(401).json({ error: 'Please sign in.' });
const needPerm = perm => (req, res, next) => (req.user && req.user.perms.includes(perm)) ? next() : res.status(req.user ? 403 : 401).json({ error: req.user ? 'You do not have permission to do this.' : 'Please sign in.' });
const admin = needPerm('access:manage');

/* ---------- First-run setup ---------- */
const userCount = async () => (await one('SELECT COUNT(*)::int c FROM users')).c;
let SETUP_CODE = null;
app.post('/api/setup', limit('setup', 10, 15 * 60e3, byIp), async (req, res) => {
  const email = norm(req.body.email), pw = String(req.body.password || '');
  if (!SETUP_CODE || await userCount() > 0) return res.status(403).json({ error: 'Setup has already been completed.' });
  if (!same(String(req.body.code || ''), SETUP_CODE)) return res.status(403).json({ error: 'The setup code is not correct.' });
  if (!validEmail(email)) return res.status(400).json({ error: 'Enter a valid email address.' });
  const prob = passwordProblem(pw, email); if (prob) return res.status(400).json({ error: prob });
  const hash = await hashPw(pw);
  let id; try { id = await tx(async run => { await run('SELECT pg_advisory_xact_lock(1)');
    if ((await run('SELECT COUNT(*)::int c FROM users')).rows[0].c > 0) throw new Error('done');
    const uid = (await run('INSERT INTO users(email,pw_hash,role,created_at) VALUES($1,$2,$3,$4) RETURNING id', [email, hash, 'admin', now()])).rows[0].id;
    await notify(run, uid, 'account', 'Welcome to ITHQEN', 'Your administrator account is ready. Use Access to invite people.'); return uid; }); }
  catch { return res.status(403).json({ error: 'Setup has already been completed.' }); }
  SETUP_CODE = null; await startSession(req, res, id); res.json({ ok: true });
});

/* ---------- Sign in / out ---------- */
app.post('/api/login', limit('login', 8, 15 * 60e3, byIpEmail), limit('login-ip', 40, 15 * 60e3, byIp), async (req, res) => {
  const email = norm(req.body.email), pw = String(req.body.password || '').slice(0, 256);
  const u = email ? await one('SELECT * FROM users WHERE email=$1', [email]) : null;
  let ok = false; try { ok = await argon2.verify(u ? u.pw_hash : DUMMY_HASH, pw); } catch {}
  if (!u || !ok || u.status !== 'active') return res.status(401).json({ error: 'Incorrect email or password, or this account is not active.' });
  await startSession(req, res, u.id);
  const t = now(), ua = String(req.get('user-agent') || '').slice(0, 200);
  await q('UPDATE users SET last_login=$1 WHERE id=$2', [t, u.id]);
  await q('INSERT INTO logins(user_id,at,ip,ua) VALUES($1,$2,$3,$4)', [u.id, t, req.ip, ua]);
  await notify(q, u.id, 'security', 'New sign-in', 'You signed in to your account.');
  res.json({ ok: true });
});
app.post('/api/logout', async (req, res) => {
  const sid = cookies(req)[COOKIE]; if (sid) await q('DELETE FROM sessions WHERE sid_hash=$1', [sha(sid)]);
  res.clearCookie(COOKIE, { path: '/' }); res.json({ ok: true });
});

/* ---------- Password recovery ---------- */
app.post('/api/forgot', limit('forgot', 5, 3600e3, byIp), async (req, res) => {
  const email = norm(req.body.email);
  const u = validEmail(email) ? await one("SELECT * FROM users WHERE email=$1 AND status='active'", [email]) : null;
  if (u) {
    const tok = newToken(); await q('DELETE FROM resets WHERE user_id=$1', [u.id]);
    await q('INSERT INTO resets VALUES($1,$2,$3)', [sha(tok), u.id, now() + RESET_MS]);
    const link = `${BASE_URL}/reset/${tok}`;
    const sent = await sendMail(u.email, 'Reset your ITHQEN password', `Use this link to choose a new password. It works once and expires in 1 hour.\n\n${link}\n\nIf you did not ask for this, you can ignore this email.`);
    if (!sent) console.log(`\n  [email not configured] Password reset link for ${u.email}:\n  ${link}\n`);
  }
  res.json({ ok: true });
});
const resetRow = tok => one('SELECT * FROM resets WHERE token_hash=$1 AND expires_at>$2', [sha(String(tok)), now()]);
app.get('/api/reset/:token', async (req, res) => (await resetRow(req.params.token)) ? res.json({ ok: true }) : res.status(410).json({ error: 'This link is invalid or has expired.' }));
app.post('/api/reset', limit('reset', 10, 15 * 60e3, byIp), async (req, res) => {
  const r = await resetRow(req.body.token); if (!r) return res.status(410).json({ error: 'This link is invalid or has expired.' });
  const u = await one('SELECT * FROM users WHERE id=$1', [r.user_id]);
  const prob = passwordProblem(req.body.password, u.email); if (prob) return res.status(400).json({ error: prob });
  const hash = await hashPw(String(req.body.password));
  await tx(async run => { await run('UPDATE users SET pw_hash=$1 WHERE id=$2', [hash, u.id]); await run('DELETE FROM resets WHERE user_id=$1', [u.id]); await run('DELETE FROM sessions WHERE user_id=$1', [u.id]); });
  res.json({ ok: true });
});

/* ---------- Invitations ---------- */
const inviteRow = tok => one("SELECT * FROM invitations WHERE token_hash=$1 AND status='pending' AND expires_at>$2", [sha(String(tok)), now()]);
app.get('/api/invite/:token', async (req, res) => { const i = await inviteRow(req.params.token);
  i ? res.json({ email: i.email }) : res.status(410).json({ error: 'This invitation is invalid, has expired or was already used.' }); });
app.post('/api/invite/accept', limit('accept', 10, 15 * 60e3, byIp), async (req, res) => {
  const i = await inviteRow(req.body.token); if (!i) return res.status(410).json({ error: 'This invitation is invalid, has expired or was already used.' });
  const prob = passwordProblem(req.body.password, i.email); if (prob) return res.status(400).json({ error: prob });
  const hash = await hashPw(String(req.body.password));
  let id; try {
    id = await tx(async run => {
      const c = await run("UPDATE invitations SET status='accepted', accepted_at=$1 WHERE id=$2 AND status='pending'", [now(), i.id]);
      if (!c.rowCount) throw new Error('used');
      const uid = (await run('INSERT INTO users(email,pw_hash,role,created_at) VALUES($1,$2,$3,$4) RETURNING id', [i.email, hash, i.role, now()])).rows[0].id;
      await notify(run, uid, 'account', 'Welcome to ITHQEN', 'Your private access is active.'); return uid; });
  } catch { return res.status(409).json({ error: 'This invitation could not be accepted.' }); }
  await notifyAdmins('account', 'Invitation accepted', `${i.email} accepted their invitation.`);
  await startSession(req, res, id); res.json({ ok: true });
});

/* ---------- Account data, documents, notifications ---------- */
async function accountData() {
  const a = (await one('SELECT data FROM account WHERE id=1')).data;
  const txs = await all('SELECT ref,at,description,amount_cents,status FROM transactions ORDER BY at DESC LIMIT 200');
  const fees = readJson('fees.json', []);
  return { holder: a.holder, currency: a.currency, status: a.status, identityVerified: !!a.identityVerified,
    balance: a.balance_cents / 100, held: a.held_cents / 100, pending: a.pending_cents / 100,
    transactions: txs.map(t => ({ ref: t.ref, at: t.at, description: t.description, amount: t.amount_cents / 100, status: t.status })), charges: fees };
}
app.get('/api/me', needAuth, (req, res) => res.json({ email: req.user.email, role: req.user.role, roleLabel: ROLES[req.user.role].label, permissions: req.user.perms }));
app.get('/api/account', needPerm('account:view'), async (req, res) => res.json(await accountData()));
app.get('/api/documents/:name', (req, res) => {
  const d = readJson('documents.json', {})[req.params.name]; if (!d) return res.status(404).json({ error: 'Not found.' });
  const env = { ORG_NAME: process.env.ORG_NAME, CONTACT_EMAIL: process.env.CONTACT_EMAIL, GOVERNING_LAW: process.env.GOVERNING_LAW, REGULATORY_STATEMENT: process.env.REGULATORY_STATEMENT };
  const fill = s => s.replace(/\{\{(\w+)\}\}/g, (m, k) => env[k] || '[to be provided by the operator]');
  res.json({ title: d.title, updated: d.updated, sections: d.sections.map(s => ({ h: s.h, p: s.p.map(fill) })) });
});
app.get('/api/notifications', needAuth, async (req, res) => res.json(await all('SELECT id,cat,title,body,at,read FROM notifications WHERE user_id=$1 ORDER BY at DESC, id DESC LIMIT 50', [req.user.id])));
app.post('/api/notifications/read', needAuth, async (req, res) => {
  const id = parseInt(req.body.id, 10);
  await q(id ? 'UPDATE notifications SET read=TRUE WHERE user_id=$1 AND id=$2' : 'UPDATE notifications SET read=TRUE WHERE user_id=$1', id ? [req.user.id, id] : [req.user.id]);
  res.json({ ok: true });
});
app.get('/api/me/security', needAuth, async (req, res) => res.json({
  sessions: (await all('SELECT id,created_at,last_seen,ip,ua FROM sessions WHERE user_id=$1 ORDER BY last_seen DESC', [req.user.id])).map(s => ({ ...s, current: s.id === req.sessionRowId })),
  history: await all('SELECT at,ip,ua FROM logins WHERE user_id=$1 ORDER BY at DESC LIMIT 10', [req.user.id]) }));
app.post('/api/me/sessions/revoke-others', needAuth, async (req, res) => { await q('DELETE FROM sessions WHERE user_id=$1 AND id<>$2', [req.user.id, req.sessionRowId]); res.json({ ok: true }); });
app.post('/api/me/password', needAuth, limit('pw', 8, 15 * 60e3, byIp), async (req, res) => {
  const u = await one('SELECT * FROM users WHERE id=$1', [req.user.id]);
  let ok = false; try { ok = await argon2.verify(u.pw_hash, String(req.body.current || '')); } catch {}
  if (!ok) return res.status(403).json({ error: 'Your current password is not correct.' });
  const prob = passwordProblem(req.body.next, u.email); if (prob) return res.status(400).json({ error: prob });
  const hash = await hashPw(String(req.body.next));
  await tx(async run => { await run('UPDATE users SET pw_hash=$1 WHERE id=$2', [hash, u.id]); await run('DELETE FROM sessions WHERE user_id=$1 AND id<>$2', [u.id, req.sessionRowId]); });
  await notify(q, u.id, 'security', 'Password changed', 'Your password was changed and your other sessions were signed out.');
  res.json({ ok: true });
});

/* ---------- Withdrawals (customer side) ---------- */
const KINDS = ['id', 'addr', 'own'];
const cents = s => { const r = String(s || '').replace(/[,\s$]/g, ''); return /^\d+(\.\d{1,2})?$/.test(r) ? Math.round(parseFloat(r) * 100) : null; };
const wdPublic = (w, kinds) => ({ id: w.id, ref: w.ref, amount: w.amount_cents / 100, stage: w.stage, status: w.status, note: w.note,
  bank: w.dest_bank, country: w.dest_country, last4: w.dest_last4, created_at: w.created_at, updated_at: w.updated_at, docs: kinds || [] });
const canWd = needPerm('withdrawals:request');
async function myWd(req) { const w = await one('SELECT * FROM withdrawals WHERE id=$1 AND user_id=$2', [parseInt(req.params.id, 10) || 0, req.user.id]); if (!w) throw fail(404, 'Request not found.'); return w; }
app.get('/api/withdrawals', canWd, async (req, res) => {
  const ws = await all('SELECT * FROM withdrawals WHERE user_id=$1 ORDER BY created_at DESC LIMIT 50', [req.user.id]);
  const docs = await all('SELECT withdrawal_id, kind FROM wd_documents WHERE withdrawal_id = ANY($1::int[])', [ws.map(w => w.id)]);
  res.json(ws.map(w => wdPublic(w, docs.filter(d => d.withdrawal_id === w.id).map(d => d.kind))));
});
app.post('/api/withdrawals', canWd, limit('wd', 20, 3600e3, byIp), async (req, res) => {
  const amount = cents(req.body.amount), d = req.body.dest || {};
  const a = (await one('SELECT data FROM account WHERE id=1')).data, avail = a.balance_cents - a.held_cents - a.pending_cents;
  if (!amount || amount <= 0) return res.status(400).json({ error: 'Enter a valid amount.' });
  if (amount > avail) return res.status(400).json({ error: 'The amount is more than your available balance.' });
  const dest = { bank: String(d.bank || '').trim().slice(0, 100), name: String(d.name || '').trim().slice(0, 100), acct: String(d.acct || '').trim(), swift: String(d.swift || '').trim().toUpperCase(), country: String(d.country || '').trim().slice(0, 60) };
  if (!dest.bank) return res.status(400).json({ error: 'Enter the name of the receiving bank.' });
  if (dest.name.toLowerCase().replace(/\s+/g, ' ') !== a.holder.toLowerCase()) return res.status(400).json({ error: `The account holder name must match the name on your ITHQEN account: ${a.holder}.` });
  if (!/^[A-Za-z0-9 -]{6,34}$/.test(dest.acct)) return res.status(400).json({ error: 'Enter a valid account number or IBAN (6 to 34 letters and numbers).' });
  if (dest.swift && !/^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(dest.swift)) return res.status(400).json({ error: 'A SWIFT/BIC code has 8 or 11 characters.' });
  if (!dest.country) return res.status(400).json({ error: 'Enter the country of the bank.' });
  if (await one("SELECT 1 FROM withdrawals WHERE user_id=$1 AND status='open'", [req.user.id])) return res.status(409).json({ error: 'You already have an open withdrawal request.' });
  const ref = 'WD-' + crypto.randomBytes(5).toString('hex').toUpperCase(), t = now();
  const w = await one('INSERT INTO withdrawals(ref,user_id,amount_cents,dest_enc,dest_bank,dest_country,dest_last4,created_at,updated_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$8) RETURNING *',
    [ref, req.user.id, amount, encrypt(Buffer.from(JSON.stringify(dest))), dest.bank, dest.country, dest.acct.replace(/[\s-]/g, '').slice(-4), t]);
  await notify(q, req.user.id, 'withdrawals', 'Withdrawal request started', `${ref} for $${(amount / 100).toFixed(2)}. Verification documents are needed.`);
  res.json(wdPublic(w, []));
});
function sniff(buf) {
  if (buf.subarray(0, 4).toString() === '%PDF') return ['application/pdf', 'pdf'];
  if (buf.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))) return ['image/png', 'png'];
  if (buf.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return ['image/jpeg', 'jpg'];
  return null;
}
app.post('/api/withdrawals/:id/documents', canWd, async (req, res) => {
  const w = await myWd(req); if (w.status !== 'open' || w.stage !== 0) throw fail(409, 'Documents can only be added before submission.');
  const kind = String(req.body.kind || ''); if (!KINDS.includes(kind)) throw fail(400, 'Unknown document type.');
  const buf = Buffer.from(String(req.body.data || ''), 'base64');
  if (!buf.length) throw fail(400, 'The file is empty.'); if (buf.length > 4 * 1024 * 1024) throw fail(413, 'Files can be up to 4 MB.');
  const kindInfo = sniff(buf); if (!kindInfo) throw fail(400, 'Upload a PDF, PNG or JPEG file.');
  const name = String(req.body.name || 'document').replace(/[^\w. -]/g, '_').slice(0, 80);
  await tx(async run => { await run('DELETE FROM wd_documents WHERE withdrawal_id=$1 AND kind=$2', [w.id, kind]);
    await run('INSERT INTO wd_documents(withdrawal_id,kind,filename,mime,size,data_enc,created_at) VALUES($1,$2,$3,$4,$5,$6,$7)', [w.id, kind, name, kindInfo[0], buf.length, encrypt(buf), now()]); });
  res.json({ ok: true });
});
app.post('/api/withdrawals/:id/submit', canWd, async (req, res) => {
  const w = await myWd(req); if (w.status !== 'open' || w.stage !== 0) throw fail(409, 'This request has already been submitted.');
  const have = (await all('SELECT kind FROM wd_documents WHERE withdrawal_id=$1', [w.id])).map(d => d.kind);
  if (!KINDS.every(k => have.includes(k))) throw fail(400, 'Upload all three documents first.');
  await q('UPDATE withdrawals SET stage=1, updated_at=$1 WHERE id=$2', [now(), w.id]);
  await notify(q, req.user.id, 'withdrawals', 'Withdrawal awaiting review', `${w.ref} was submitted and is now Awaiting Review.`);
  await notifyAdmins('withdrawals', 'Withdrawal needs review', `${w.ref} from ${req.user.email} for $${(w.amount_cents / 100).toFixed(2)}.`);
  res.json({ ok: true });
});
app.post('/api/withdrawals/:id/cancel', canWd, async (req, res) => {
  const w = await myWd(req); if (w.status !== 'open' || w.stage >= 2) throw fail(409, 'This request can no longer be cancelled.');
  await q("UPDATE withdrawals SET status='cancelled', updated_at=$1 WHERE id=$2", [now(), w.id]);
  await notify(q, req.user.id, 'withdrawals', 'Withdrawal cancelled', `${w.ref} was cancelled. Your balance was not changed.`);
  res.json({ ok: true });
});

/* ---------- Administrator controls ---------- */
app.get('/api/admin/users', admin, async (req, res) => res.json({ roles: Object.fromEntries(Object.entries(ROLES).map(([k, v]) => [k, { label: v.label, perms: v.perms }])), me: req.user.id,
  users: await all('SELECT id,email,role,status,created_at,last_login FROM users ORDER BY created_at') }));
app.get('/api/admin/invitations', admin, async (req, res) => res.json((await all('SELECT id,email,role,invited_by,created_at,expires_at,status,accepted_at FROM invitations ORDER BY created_at DESC LIMIT 100'))
  .map(i => ({ ...i, status: i.status === 'pending' && i.expires_at < now() ? 'expired' : i.status }))));
app.post('/api/admin/invitations', admin, async (req, res) => {
  const email = norm(req.body.email), role = String(req.body.role || '');
  const hours = Math.min(Math.max(parseInt(req.body.hours || DEFAULT_INVITE_HOURS, 10) || DEFAULT_INVITE_HOURS, 1), 168);
  if (!validEmail(email)) return res.status(400).json({ error: 'Enter a valid email address.' });
  if (!ROLES[role]) return res.status(400).json({ error: 'Choose a valid access level.' });
  if (await one('SELECT 1 FROM users WHERE email=$1', [email])) return res.status(409).json({ error: 'This person already has an account.' });
  await q("UPDATE invitations SET status='revoked' WHERE email=$1 AND status='pending'", [email]);
  const tok = newToken(), t = now(), link = `${BASE_URL}/invite/${tok}`;
  const id = (await one('INSERT INTO invitations(email,role,token_hash,invited_by,created_at,expires_at) VALUES($1,$2,$3,$4,$5,$6) RETURNING id', [email, role, sha(tok), req.user.email, t, t + hours * 3600e3])).id;
  const emailed = await sendMail(email, 'You have been invited to ITHQEN', `You have been invited to a private ITHQEN account.\n\nUse this one-time link to create your password. It expires in ${hours} hours.\n\n${link}\n\nIf you were not expecting this, ignore this email.`);
  res.json({ id, link, emailed, mail: !mailer ? 'off' : emailed ? 'sent' : 'failed', expires_at: t + hours * 3600e3 });
});
app.post('/api/admin/invitations/:id/revoke', admin, async (req, res) => {
  const r = await q("UPDATE invitations SET status='revoked' WHERE id=$1 AND status='pending'", [parseInt(req.params.id, 10) || 0]);
  r.rowCount ? res.json({ ok: true }) : res.status(404).json({ error: 'Only pending invitations can be revoked.' }); });
async function target(req) {
  const u = await one('SELECT * FROM users WHERE id=$1', [parseInt(req.params.id, 10) || 0]);
  if (!u) throw fail(404, 'User not found.'); if (u.id === req.user.id) throw fail(400, 'You cannot change your own access.'); return u;
}
app.post('/api/admin/users/:id/suspend', admin, async (req, res) => { const u = await target(req);
  await tx(async run => { await run("UPDATE users SET status='suspended' WHERE id=$1", [u.id]); await run('DELETE FROM sessions WHERE user_id=$1', [u.id]); }); res.json({ ok: true }); });
app.post('/api/admin/users/:id/reactivate', admin, async (req, res) => { const u = await target(req); await q("UPDATE users SET status='active' WHERE id=$1", [u.id]); res.json({ ok: true }); });
app.post('/api/admin/users/:id/remove', admin, async (req, res) => { const u = await target(req); await q('DELETE FROM users WHERE id=$1', [u.id]); res.json({ ok: true }); });
app.post('/api/admin/users/:id/role', admin, async (req, res) => { const u = await target(req);
  if (!ROLES[req.body.role]) throw fail(400, 'Choose a valid access level.'); await q('UPDATE users SET role=$1 WHERE id=$2', [req.body.role, u.id]); res.json({ ok: true }); });

/* Withdrawal review queue */
app.get('/api/admin/withdrawals', admin, async (req, res) => {
  const ws = await all('SELECT w.*, u.email FROM withdrawals w JOIN users u ON u.id=w.user_id ORDER BY (w.status=\'open\') DESC, w.created_at DESC LIMIT 100');
  const docs = await all('SELECT withdrawal_id, kind FROM wd_documents WHERE withdrawal_id = ANY($1::int[])', [ws.map(w => w.id)]);
  res.json(ws.map(w => ({ ...wdPublic(w, docs.filter(d => d.withdrawal_id === w.id).map(d => d.kind)), email: w.email })));
});
app.get('/api/admin/withdrawals/:id', admin, async (req, res) => {
  const w = await one('SELECT w.*, u.email FROM withdrawals w JOIN users u ON u.id=w.user_id WHERE w.id=$1', [parseInt(req.params.id, 10) || 0]);
  if (!w) throw fail(404, 'Request not found.');
  res.json({ ...wdPublic(w), email: w.email, dest: JSON.parse(decrypt(w.dest_enc).toString()),
    documents: await all('SELECT id,kind,filename,mime,size FROM wd_documents WHERE withdrawal_id=$1 ORDER BY kind', [w.id]) });
});
app.get('/api/admin/withdrawals/:id/documents/:docId', admin, async (req, res) => {
  const d = await one('SELECT * FROM wd_documents WHERE id=$1 AND withdrawal_id=$2', [parseInt(req.params.docId, 10) || 0, parseInt(req.params.id, 10) || 0]);
  if (!d) throw fail(404, 'Document not found.');
  res.set({ 'Content-Type': d.mime, 'Content-Disposition': `attachment; filename="${d.filename}"`, 'Content-Security-Policy': 'sandbox', 'Cache-Control': 'no-store' });
  res.send(decrypt(d.data_enc));
});
app.post('/api/admin/withdrawals/:id/action', admin, async (req, res) => {
  const act = String(req.body.action || ''), note = String(req.body.note || '').trim().slice(0, 300);
  const w = await one('SELECT * FROM withdrawals WHERE id=$1', [parseInt(req.params.id, 10) || 0]);
  if (!w) throw fail(404, 'Request not found.'); if (w.status !== 'open') throw fail(409, 'This request is closed.');
  const amt = `$${(w.amount_cents / 100).toFixed(2)}`;
  if (act === 'approve') {
    if (w.stage !== 1) throw fail(409, 'Only requests awaiting review can be approved.');
    await tx(async run => { await run('UPDATE withdrawals SET stage=2, note=NULL, updated_at=$1 WHERE id=$2', [now(), w.id]);
      await run("UPDATE account SET data = jsonb_set(data,'{identityVerified}','true') WHERE id=1");
      await notify(run, w.user_id, 'withdrawals', 'Verification approved', `${w.ref} (${amt}) passed review and is now Processing.`); });
  } else if (act === 'complete') {
    if (w.stage !== 2) throw fail(409, 'Only requests being processed can be completed.');
    try { await tx(async run => {
      const a = (await run('SELECT data FROM account WHERE id=1 FOR UPDATE')).rows[0].data;
      if (a.balance_cents < w.amount_cents) throw fail(409, 'The account balance is lower than this request.');
      a.balance_cents -= w.amount_cents; await run('UPDATE account SET data=$1 WHERE id=1', [a]);
      const c = await run("UPDATE withdrawals SET stage=3, status='completed', updated_at=$1 WHERE id=$2 AND stage=2 AND status='open'", [now(), w.id]);
      if (!c.rowCount) throw fail(409, 'This request changed. Refresh and try again.');
      await run('INSERT INTO transactions(ref,at,description,amount_cents,status,withdrawal_id) VALUES($1,$2,$3,$4,$5,$6)', ['TX-' + crypto.randomBytes(5).toString('hex').toUpperCase(), now(), `Withdrawal ${w.ref}`, -w.amount_cents, 'Completed', w.id]);
      await notify(run, w.user_id, 'withdrawals', 'Withdrawal completed', `${w.ref} for ${amt} is complete and your balance was updated.`); }); }
    catch (e) { throw e.status ? e : fail(500, 'Could not complete the request.'); }
  } else if (act === 'reject') {
    if (!note) throw fail(400, 'Add a reason so the customer knows what to do next.');
    await tx(async run => { await run("UPDATE withdrawals SET status='rejected', note=$1, updated_at=$2 WHERE id=$3", [note, now(), w.id]);
      await notify(run, w.user_id, 'withdrawals', 'Withdrawal not approved', `${w.ref} was not approved. Reason: ${note}`); });
  } else throw fail(400, 'Unknown action.');
  res.json({ ok: true });
});

app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));

/* ---------- Pages ---------- */
const page = (res, f) => res.set('Cache-Control', 'no-store').sendFile(file(f));
app.get('/', (req, res) => page(res, 'landing.html'));
app.get('/assets/auth.js', (req, res) => res.sendFile(file('auth.js')));
app.get(['/privacy', '/terms', '/forgot', '/invite/:token', '/reset/:token'], (req, res) => page(res, 'auth.html'));
app.get('/login', (req, res) => req.user ? res.redirect('/app') : page(res, 'auth.html'));
app.get('/setup', async (req, res) => (await userCount()) > 0 ? res.redirect('/login') : page(res, 'auth.html'));
app.get('/app', (req, res) => req.user ? page(res, 'app.html') : res.redirect('/login'));
app.get('/assets/app.js', needAuth, (req, res) => res.set('Cache-Control', 'no-store').sendFile(file('app.js')));
app.use((req, res) => res.status(404).type('text').send('Not found'));
app.use((err, req, res, next) => {
  if (!err.expose) console.error(err);
  const status = err.type === 'entity.too.large' ? 413 : (err.status || 500);
  const msg = err.type === 'entity.too.large' ? 'That file is too large.' : (err.expose ? err.message : 'Something went wrong. Please try again.');
  res.status(status).json({ error: msg });
});

/* ---------- Start ---------- */
(async () => {
  await q(SCHEMA);
  const a = readJson('account.json', {});
  await q('INSERT INTO account(id,data) VALUES(1,$1) ON CONFLICT DO NOTHING', [{ holder: a.holder || 'Account holder', currency: a.currency || 'USD', status: a.status || 'Active',
    identityVerified: false, balance_cents: Math.round((a.balance || 0) * 100), held_cents: Math.round((a.held || 0) * 100), pending_cents: Math.round((a.pending || 0) * 100) }]);
  if (process.env.SET_BALANCE) {
    const v = Number(process.env.SET_BALANCE);
    if (isFinite(v) && v >= 0) {
      await q("UPDATE account SET data = jsonb_set(data,'{balance_cents}',to_jsonb($1::bigint)) WHERE id=1", [Math.round(v * 100)]);
      console.log(`  Balance set to $${v.toFixed(2)} from SET_BALANCE. Remove that setting once the new figure appears.`);
    } else console.log('  SET_BALANCE ignored: it is not a valid number.');
  }
  if (await userCount() === 0) {
    SETUP_CODE = process.env.SETUP_CODE || crypto.randomBytes(9).toString('base64url');
    console.log(`\n  ITHQEN is not set up yet. Open ${BASE_URL}/setup and enter your setup code.`);
    if (!process.env.SETUP_CODE) console.log(`  One-time setup code: ${SETUP_CODE}\n`);
  }
  console.log(`  Email delivery: ${mailer ? 'configured' : 'not configured (invitation links are shown to the administrator)'}`);
  app.listen(PORT, () => console.log(`ITHQEN listening on ${BASE_URL}`));
})().catch(e => { console.error('Startup failed:', e.message); process.exit(1); });
