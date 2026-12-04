-- Dec 3, 2026: direct links to more devices (Oura, WHOOP, COROS, Polar, Suunto, Wahoo), one row per member per device.
-- Add only: nothing existing changes. api/devices.mjs lists the devices; each stays hidden until its keys are set.
CREATE TABLE IF NOT EXISTS device_links (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  ext_user_id TEXT,
  access_token TEXT NOT NULL,
  refresh_token TEXT,
  expires_at INTEGER,
  connected TEXT NOT NULL,
  last_sync TEXT,
  last_try TEXT,
  status TEXT,
  PRIMARY KEY (user_id, provider)
);
CREATE INDEX IF NOT EXISTS device_links_ext ON device_links (provider, ext_user_id);
-- which device a sign-in is for (Garmin and Strava rows leave it empty)
ALTER TABLE oauth_states ADD COLUMN provider TEXT;
-- the device's own daily recovery or readiness score, 0 to 100 (WHOOP recovery, Oura readiness, Polar recharge)
ALTER TABLE health_daily ADD COLUMN recovery INTEGER;
