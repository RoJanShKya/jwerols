-- Migration 0007: the audit log. One row for every change an admin makes:
-- who, what, which record, what it was before and after, and when
-- (docs/SECURITY.md §4). The server stamps the actor and the time; a request
-- body can't set either.
--
-- Append-only: the triggers below refuse any UPDATE or DELETE, so history is
-- never rewritten. (A later migration that has to remove rows, for a data
-- deletion request, drops them on purpose and says why.)
--
-- actor_id has no foreign key: deleting an account must not erase what that
-- account did. It is a users.id, or "system" for the app's own jobs.
-- before_json and after_json hold only what changed, never a password, token
-- or hash (worker/audit.ts removes those and caps the size).

CREATE TABLE audit_log (
  id TEXT PRIMARY KEY,
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  actor_id TEXT NOT NULL,
  -- "product.update", "user.role.set": what happened, in lower-case words.
  action TEXT NOT NULL,
  -- The kind of record and its id ("product", "6f1c...").
  entity TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  before_json TEXT,
  after_json TEXT
);
CREATE INDEX audit_log_at ON audit_log (at DESC);
CREATE INDEX audit_log_entity ON audit_log (entity, entity_id, at DESC);
CREATE INDEX audit_log_actor ON audit_log (actor_id, at DESC);

CREATE TRIGGER audit_log_no_update BEFORE UPDATE ON audit_log
BEGIN
  SELECT RAISE(ABORT, 'audit_log is append-only');
END;

CREATE TRIGGER audit_log_no_delete BEFORE DELETE ON audit_log
BEGIN
  SELECT RAISE(ABORT, 'audit_log is append-only');
END;
