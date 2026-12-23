-- Migration 0009: re-checking an admin's password (docs/SECURITY.md §1, D12).
--
-- reauthed_at: when the person last typed their password again on this
-- session, to unlock a risky admin action (inviting an admin, changing a
-- role, turning an admin off, resetting a password). NULL means they haven't
-- since signing in; signing in counts as typing it (created_at).
--
-- Admin sessions also end 12 hours after sign-in without being extended;
-- that rule reads created_at and needs no column.

ALTER TABLE sessions ADD COLUMN reauthed_at TEXT;
