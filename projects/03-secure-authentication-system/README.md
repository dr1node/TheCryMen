# 03 - Secure Authentication System

An educational Node.js/Express authentication service backed by PostgreSQL. It demonstrates server-side sessions, Argon2id password hashing, CSRF protection, rate-limited sign-in, optional TOTP MFA, and role-based authorization.

## Features

- Registration and sign-in with normalized email addresses and bounded passphrases.
- Argon2id password hashes; password values are never returned or logged.
- PostgreSQL-backed user records and server-side session storage.
- Session ID rotation after registration, sign-in, and MFA verification.
- HttpOnly, SameSite=Strict cookies; Secure cookies in production.
- Session-bound CSRF tokens for state-changing JSON requests.
- IP-based rate limits on registration, sign-in, and MFA verification.
- TOTP MFA setup, confirmation, sign-in challenge, and disable flow. MFA secrets are encrypted at rest with AES-256-GCM and accepted time steps cannot be replayed.
- User/admin roles with an admin-only summary endpoint.
- Responsive profile page and authenticator setup QR code.

## Run locally

Requirements: Node.js 20+, npm, and PostgreSQL 16+ (or Docker Compose).

1. Copy `.env.example` to `.env`. Set a unique local `POSTGRES_PASSWORD`, use the same value in `DATABASE_URL`, and replace `SESSION_SECRET` and `MFA_ENCRYPTION_KEY`.
2. Generate secrets with Node:

   ```powershell
   node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"
   ```

   Use one generated value for `MFA_ENCRYPTION_KEY`, and generate a separate session secret:

   ```powershell
   node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"
   ```

   If deploying behind a trusted TLS proxy, set `HOST=0.0.0.0` and configure the proxy so the app is not exposed directly.
3. If using Docker, run `docker compose up -d db` from this project directory. Otherwise, create a local PostgreSQL database/user matching `DATABASE_URL`.
4. Install dependencies and start the app:

   ```powershell
   npm install
   npm start
   ```

5. Open `http://localhost:3000`. Create a test account; never use a real account password.

The schema is created at startup. The session table is created by `connect-pg-simple`.

## Promote a local test user to admin

Public registration always creates a `user`. A database operator may promote a test account explicitly:

```sql
UPDATE users SET role = 'admin' WHERE email = 'your-test-email@example.invalid';
```

Refresh the profile to see the updated role; protected requests load the current role from PostgreSQL. Never expose database credentials or grant public registration the admin role.

## Security notes and limitations

- **Threat model:** protect password hashes, encrypted TOTP secrets, session cookies, and role boundaries. The main risks are credential guessing, session fixation, cross-site requests, TOTP replay, database exposure, and privilege escalation. Controls include Argon2id, rate limits, session rotation, CSRF tokens, encrypted MFA secrets, one-time TOTP counters, parameterized SQL, and server-side authorization. Remaining risks include the in-memory rate-limit store, operator-managed MFA-key rotation, and the absence of account recovery.
- This is a learning project, not a production-ready identity provider. It does not include email verification, password reset, recovery codes, login history, or MFA key rotation.
- Rate limiting uses an in-memory store; it is appropriate only for a single local process. Replace it with a shared store before running multiple instances.
- In production, use HTTPS, a trusted TLS-terminating proxy, a least-privilege database account, TLS to PostgreSQL, secure secret management, backups, and monitoring. `DATABASE_SSL=true` is required in production.
- `MFA_ENCRYPTION_KEY` must remain stable while encrypted MFA secrets exist. Rotating it requires re-encrypting those secrets.
- MFA setup and disable require a recent sign-in. A setup key is shown once in the page; treat it as a credential.
- The default role is `user`. Authorization is checked on the server for every protected request; hiding admin UI is not a security control.

See the project tests with `npm test`. They use a repository simulator for route flows; run against a real PostgreSQL instance before deployment.
