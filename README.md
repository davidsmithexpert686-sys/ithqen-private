# ITHQEN: private, invitation-only access

Storage is Postgres (`DATABASE_URL`). Nothing is kept on the web server's disk, so redeploys do not lose data.

## Settings (set as environment variables on your host)
See `.env.example`. `DATABASE_URL`, `DATA_SECRET`, `BASE_URL`, `NODE_ENV`, `TRUST_PROXY` and `SETUP_CODE` are needed.
`ORG_NAME`, `CONTACT_EMAIL`, `GOVERNING_LAW` and `REGULATORY_STATEMENT` fill the legal documents; until set, they show
"[to be provided by the operator]". Add the `SMTP_*` settings to email invitations and password resets.

## First run
`npm install`, `npm start`, open `/setup`, enter `SETUP_CODE`, choose your email and password.
The opening balance is read once from `account.json` when the database is first created. After that, the balance
changes only when an administrator marks a withdrawal Completed.

## Editing content
- `fees.json`: list real fees only, e.g. `[{"name":"Wire fee","amount":"$25.00","purpose":"Cost of the bank transfer","channel":"Card payment inside this app"}]`. Empty means no fees.
- `documents.json`: the Privacy policy and Terms of service text. These are drafts. Have a qualified lawyer review them for your jurisdiction and business before relying on them.

## Withdrawals
Customers enter an amount and destination, upload three documents (encrypted at rest) and submit. Administrators review them
under Access, then Approve verification, Mark completed (records a ledger transaction and lowers the balance) or Reject with a reason.
Marking completed does not move money; do it only after you have sent the funds.

## Security summary
argon2id passwords; random single-use invitation and reset tokens stored only as hashes; HttpOnly SameSite=Strict sessions with idle and
absolute timeouts; role checks on every request; rate limits; CSRF header and Origin checks; strict CSP; AES-256-GCM encryption for
withdrawal destinations and documents. Not included: two-factor sign-in, an audit log.
