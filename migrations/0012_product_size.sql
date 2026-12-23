-- Migration 0012: an optional free-text size on products (AD2-2).
-- Decision D6 (2026-12-22): no variants for now. A product that comes in a
-- size says it here ("Adjustable", "Size 7", "18 inch"); material and colour
-- already exist.

ALTER TABLE products ADD COLUMN size TEXT;
