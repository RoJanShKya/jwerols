-- Migration 0006: roles. Every account is a customer unless an admin has been
-- made. The role is read from this column on every request (never from the
-- request or a cookie), and sign-up never sets it: the first admin is made
-- with scripts/make-admin.mjs, later ones by another admin (docs/SECURITY.md
-- §1 and §4).
--
-- The CHECK lists the allowed roles, so adding one later is one migration.
-- Existing accounts get the default and stay customers.

ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'customer'
  CHECK (role IN ('customer', 'admin'));
