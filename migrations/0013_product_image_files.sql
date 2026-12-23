-- Migration 0013: product photos kept in R2 (AD2-3).
-- r2_key is the object's name in the FILES bucket (products/<product>/<image>).
-- It is NULL for a picture that is a plain address (url), such as the files in
-- public/. For an uploaded photo, url is /api/product-images/<id>.

ALTER TABLE product_images ADD COLUMN r2_key TEXT;
