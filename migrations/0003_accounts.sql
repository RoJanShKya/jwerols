-- Migration 0003: customer accounts, sign-in sessions and sign-in attempt
-- counters (rate limits). Passwords are never stored: only a PBKDF2 hash,
-- its salt and iteration count. Sessions store only the SHA-256 of the cookie
-- token, so a database leak doesn't hand out sign-ins.

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  -- Always lower-case (the API lower-cases it before every lookup).
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  password_iterations INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  refreshed_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX sessions_user ON sessions (user_id);
CREATE INDEX sessions_expires ON sessions (expires_at);

CREATE TABLE login_attempts (
  key TEXT PRIMARY KEY,
  window_start TEXT NOT NULL,
  count INTEGER NOT NULL
);
CREATE INDEX login_attempts_window ON login_attempts (window_start);