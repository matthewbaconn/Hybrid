-- Dec 15, 2026 (incident fail-health_import): the old Apple Health Shortcut's link key gets its own column, so connecting
-- the new Shortcut (POST /api/apple/sync) and making a link (POST /api/import-key) no longer overwrite each other's key.
-- Add-only: existing rows keep their key_hash; link_hash starts empty.
ALTER TABLE import_keys ADD COLUMN link_hash TEXT;
