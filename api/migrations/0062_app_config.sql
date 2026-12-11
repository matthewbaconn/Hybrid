-- Dec 11, 2026: small app-wide settings that must switch without a deploy. First key: ios_beta_url, the TestFlight
-- public link for the iPhone beta (api/worker.js iosBetaUrl). One row per key; no member data.
CREATE TABLE IF NOT EXISTS app_config (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT);
