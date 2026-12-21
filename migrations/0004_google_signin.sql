-- Migration 0004: sign in with Google.
--
-- oauth_identities links a Google account (its stable "sub" id, never its
-- email, which can change) to one of our users. A person who signs in with
-- Google gets a normal users row; they have no password, so the row holds a
-- random one nobody knows (see worker/routes/google.ts).
--
-- oauth_states holds one in-flight sign-in per row: only the SHA-256 of the
-- random `state` is stored, plus the PKCE verifier and nonce. A row is used
-- once (deleted when Google sends the person back) and expires after 10
-- minutes.

CREATE TABLE oauth_identities (
  provider TEXT NOT NULL,
  subject TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (provider, subject)
);
CREATE INDEX oauth_identities_user ON oauth_identities (user_id);

CREATE TABLE oauth_states (
  state_hash TEXT PRIMARY KEY,
  verifier TEXT NOT NULL,
  nonce TEXT NOT NULL,
  next TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX oauth_states_expires ON oauth_states (expires_at);