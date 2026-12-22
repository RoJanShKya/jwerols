-- Migration 0010: hide a category from the shop (AD2-5). A hidden category,
-- and the ones under it, leave the shop's menus, suggestions and category
-- pages. Its products stay in the shop's full list and in search. Times are
-- ISO strings; NULL means shown.
ALTER TABLE categories ADD COLUMN hidden_at TEXT;
