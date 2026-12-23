-- Migration 0008: managing admin accounts (docs/SECURITY.md §1 and §4).
--
-- disabled_at: set when an admin is turned off. A disabled account can't
--   sign in and its sessions stop working at once (worker/auth.ts).
-- must_change_password: 1 while the password is a temporary one an admin
--   handed over (an invite or a reset). Until it is changed only "who am I",
--   change password and log out work.
-- temp_password_expires_at: a temporary password stops working after this
--   time (72 hours after it was issued). NULL for ordinary passwords.
--
-- Existing accounts get the defaults: active, ordinary password.

ALTER TABLE users ADD COLUMN disabled_at TEXT;
ALTER TABLE users ADD COLUMN must_change_password INTEGER NOT NULL DEFAULT 0
  CHECK (must_change_password IN (0, 1));
ALTER TABLE users ADD COLUMN temp_password_expires_at TEXT;

-- An admin "can act" when they are on and have chosen their own password. The
-- "always one admin who can act" guard counts only these rows.
CREATE INDEX users_active_admins ON users (disabled_at, must_change_password)
  WHERE role = 'admin';
