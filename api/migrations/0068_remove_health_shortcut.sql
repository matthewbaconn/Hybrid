-- These tables only held Shortcut credentials. Keep imported activity and health rows.
INSERT OR IGNORE INTO app_config (key, value, updated_at)
SELECT 'apple_health_shortcut_connections_removed', CAST(COUNT(*) AS TEXT), datetime('now') FROM import_keys;

DELETE FROM import_keys;
DELETE FROM apple_setup;

-- D1 migrates before the Worker switches versions. Keep the old Worker from recreating credentials.
CREATE TRIGGER IF NOT EXISTS retire_shortcut_import_keys
BEFORE INSERT ON import_keys
BEGIN
  SELECT RAISE(IGNORE);
END;

CREATE TRIGGER IF NOT EXISTS retire_shortcut_setup_codes
BEFORE INSERT ON apple_setup
BEGIN
  SELECT RAISE(IGNORE);
END;
