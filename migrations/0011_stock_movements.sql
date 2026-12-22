-- Migration 0011: the stock history (AD2-4). One row for every change to a
-- product's stock: how much it moved, what it is now, why, and who did it.
-- Orders will write rows here too, so stock can always be explained.
--
-- Append-only, like the audit log: the triggers refuse any UPDATE or DELETE.
-- actor_id has no foreign key, so removing an account never erases what it
-- did; it is a users.id, or "system" for the app's own jobs.

CREATE TABLE stock_movements (
  id TEXT PRIMARY KEY,
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  product_id TEXT NOT NULL REFERENCES products (id),
  -- Units added (positive) or taken away (negative). Never 0.
  delta INTEGER NOT NULL CHECK (delta != 0),
  -- The stock after this change.
  stock_after INTEGER NOT NULL CHECK (stock_after >= 0),
  reason TEXT NOT NULL
    CHECK (reason IN ('received', 'sold', 'damaged', 'returned', 'correction')),
  actor_id TEXT NOT NULL
);
CREATE INDEX stock_movements_product ON stock_movements (product_id, at DESC);

CREATE TRIGGER stock_movements_no_update BEFORE UPDATE ON stock_movements
BEGIN
  SELECT RAISE(ABORT, 'stock_movements is append-only');
END;

CREATE TRIGGER stock_movements_no_delete BEFORE DELETE ON stock_movements
BEGIN
  SELECT RAISE(ABORT, 'stock_movements is append-only');
END;
