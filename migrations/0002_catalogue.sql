-- Migration 0002: the catalogue. Categories, products and their images.
-- New tables only, so nothing existing changes. Prices are whole NPR (no
-- paisa). Times are ISO strings. Product ids are crypto.randomUUID(); the
-- category ids are their slugs, so the seeded rows below are stable.
--
-- Variants (size, metal) are a later migration; for now colour and material
-- are optional columns because not every product has them (earrings have no
-- size, a scarf has no metal).

CREATE TABLE categories (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  parent_id TEXT REFERENCES categories (id),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX categories_parent ON categories (parent_id, sort_order);

CREATE TABLE products (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  sku TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  category_id TEXT NOT NULL REFERENCES categories (id),
  price INTEGER NOT NULL CHECK (price >= 0),
  sale_price INTEGER CHECK (sale_price IS NULL OR (sale_price >= 0 AND sale_price < price)),
  material TEXT,
  color TEXT,
  stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
  is_featured INTEGER NOT NULL DEFAULT 0 CHECK (is_featured IN (0, 1)),
  is_bestseller INTEGER NOT NULL DEFAULT 0 CHECK (is_bestseller IN (0, 1)),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'active', 'archived')),
  seo_title TEXT,
  seo_description TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX products_category ON products (category_id, status, created_at);
CREATE INDEX products_status_created ON products (status, created_at);

CREATE TABLE product_images (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products (id) ON DELETE CASCADE,
  url TEXT NOT NULL,
  alt TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX product_images_product ON product_images (product_id, sort_order);

-- The shop's category tree (docs/design/storefront-brief.md). The owner can
-- change it from the admin area later.
INSERT INTO categories (id, slug, name, parent_id, sort_order) VALUES
  ('jewellery', 'jewellery', 'Jewellery', NULL, 1),
  ('accessories', 'accessories', 'Accessories', NULL, 2),
  ('earrings', 'earrings', 'Earrings', 'jewellery', 1),
  ('necklaces', 'necklaces', 'Necklaces', 'jewellery', 2),
  ('rings', 'rings', 'Rings', 'jewellery', 3),
  ('bracelets', 'bracelets', 'Bracelets', 'jewellery', 4),
  ('bangles', 'bangles', 'Bangles', 'jewellery', 5),
  ('anklets', 'anklets', 'Anklets', 'jewellery', 6),
  ('pendants', 'pendants', 'Pendants', 'jewellery', 7),
  ('jewellery-sets', 'jewellery-sets', 'Jewellery sets', 'jewellery', 8),
  ('hair-accessories', 'hair-accessories', 'Hair accessories', 'accessories', 1),
  ('handbags', 'handbags', 'Handbags', 'accessories', 2),
  ('wallets', 'wallets', 'Wallets', 'accessories', 3),
  ('sunglasses', 'sunglasses', 'Sunglasses', 'accessories', 4),
  ('watches', 'watches', 'Watches', 'accessories', 5),
  ('belts', 'belts', 'Belts', 'accessories', 6),
  ('scarves', 'scarves', 'Scarves', 'accessories', 7),
  ('keychains', 'keychains', 'Keychains', 'accessories', 8);
