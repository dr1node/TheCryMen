CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY,
  email VARCHAR(254) NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role VARCHAR(16) NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  mfa_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  mfa_secret_encrypted TEXT,
  mfa_setup_expires_at TIMESTAMPTZ,
  mfa_last_counter BIGINT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (
    (mfa_enabled = TRUE AND mfa_secret_encrypted IS NOT NULL AND mfa_setup_expires_at IS NULL)
    OR
    (mfa_enabled = FALSE)
  )
);
