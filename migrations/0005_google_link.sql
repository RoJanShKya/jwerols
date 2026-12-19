-- Migration 0005: connect Google to an existing password account.
--
-- When Google confirms an email that already belongs to a password account,
-- we don't merge them (our sign-up never proved that email was theirs).
-- Instead the confirmed Google identity waits here, for 10 minutes, behind a
-- random token held in a private cookie. If the same browser then logs in
-- with that account's password, the two are linked. Only the SHA-256 of the
-- token is stored.

CREATE TABLE oauth_pending_links (
  token_hash TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  subject TEXT NOT NULL,
  email TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX oauth_pending_links_expires ON oauth_pending_links (expires_at);