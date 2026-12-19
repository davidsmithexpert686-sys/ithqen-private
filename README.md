# ITHQEN: private, invitation-only access

## Run it
    npm install
    npm start
On first start the console prints a one-time **setup code**. Open `/setup`, enter the code, then choose your own
email and password. That account becomes the administrator. After that `/setup` is closed and there is no public registration.

## Configure (copy `.env.example`, set the variables in your host)
- `BASE_URL` – the public https address (used in invitation and reset links).
- `NODE_ENV=production` – turns on Secure cookies and HSTS. Serve only over HTTPS.
- `TRUST_PROXY=1` – when behind one reverse proxy.
- `SMTP_*`, `MAIL_FROM` – to email invitations and reset links. Without SMTP, the invitation link is shown once to the
  administrator to share privately, and reset links are written to the server console.
- `INVITE_TTL_HOURS` – default invitation lifetime (the admin can pick 24 h, 3 d or 7 d per invitation).

## What is enforced on the server
- Passwords: argon2id, 12+ characters. Invitation, reset and session tokens are random 256-bit values; only SHA-256 hashes are stored.
- Sessions: HttpOnly, SameSite=Strict cookies; 30-minute idle and 12-hour absolute timeouts; suspending a user ends their sessions.
- Invitations: single-use, expiring, revocable. Reset links: single-use, 1 hour.
- Roles: `admin` (manage access), `member` (view + request withdrawals), `viewer` (view only), checked on every API call.
- The dashboard page, its script and the account data are only served to signed-in users.
- Rate limits on sign-in, setup, reset and invitation acceptance. CSRF header and Origin check on all writes. Strict CSP.
- Admins cannot suspend, demote or remove themselves, so one administrator always remains.

## Not included yet
Two-factor authentication, server-side storage of withdrawal requests (the withdrawal flow is still a front-end prototype),
and an audit log. Account figures come from `account.json`; replace it with your real data source.
Back up `data/ithqen.db`. Run a single instance (SQLite); the rate limiter is in memory.
