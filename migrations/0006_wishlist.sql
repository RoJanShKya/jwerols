-- Migration 0006: the wishlist. One row per person and product they saved.
-- New table only, so nothing existing changes. Deleting a person or a product
-- removes its rows. Draft and archived products stay in the table but are not
-- listed (worker/routes/account.ts), so they come back if the product does.

CREATE TABLE wishlist_items (
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES products (id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (user_id, product_id)
);
CREATE INDEX wishlist_items_user ON wishlist_items (user_id, created_at);
