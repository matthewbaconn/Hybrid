-- Apple Health v2 (Dec 7, 2026): the iPhone Shortcut sends the last 7 days on every run. Each Apple Health sample is kept
-- once, by its own id, so re-sends never double anything and a missed day fills itself in. Add only: no existing row changes.
CREATE TABLE IF NOT EXISTS health_samples (
  user_id TEXT NOT NULL REFERENCES users(id),   -- account deletion clears this table by name (api/worker.js)
  uid TEXT NOT NULL,          -- Apple's sample UUID when the Shortcut sends one, otherwise a hash of the sample's own fields
  kind TEXT NOT NULL,         -- sleep | hrv | rhr
  date TEXT NOT NULL,         -- the member's local day it counts for (sleep: the morning the night ended)
  t0 TEXT,                    -- start, UTC
  t1 TEXT,                    -- end, UTC (sleep)
  value REAL,
  stage TEXT,                 -- sleep: asleep | inbed
  created TEXT NOT NULL,
  PRIMARY KEY (user_id, uid)
);
CREATE INDEX IF NOT EXISTS health_samples_day ON health_samples(user_id, kind, date);
-- one-time setup codes: the app makes one, the Shortcut trades it for its own key on its first run (30 minutes, used once)
CREATE TABLE IF NOT EXISTS apple_setup (
  code_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),   -- account deletion clears this table by name (api/worker.js)
  created TEXT NOT NULL
);
ALTER TABLE import_keys ADD COLUMN v2_last TEXT;      -- last Shortcut v2 run that got through
ALTER TABLE import_keys ADD COLUMN last_err TEXT;     -- the last problem a run hit, in plain words (cleared by a good run)
ALTER TABLE strava_links ADD COLUMN apple_on TEXT;    -- member chose "Apple Watch runs through Strava"
ALTER TABLE strava_links ADD COLUMN apple_seen TEXT;  -- last time a Strava workout recorded on an Apple Watch / Apple Health arrived
