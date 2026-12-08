-- Sleep source (Dec 5, 2026): members with more than one sleep tracker pick which one Mileset uses (settings.sleep_src).
-- health_daily keeps one merged row a day; health_nights keeps each tracker's own night beside it so the pick can be
-- shown without re-asking the trackers. Add-only: no existing table or row changes. The seed copies each existing
-- night's numbers under the source that already owns that day.
CREATE TABLE IF NOT EXISTS health_nights (
  user_id TEXT NOT NULL,
  date TEXT NOT NULL,
  source TEXT NOT NULL,
  sleep_h REAL,
  rhr INTEGER,
  hrv INTEGER,
  sleep_score INTEGER,
  recovery INTEGER,
  updated TEXT,
  PRIMARY KEY (user_id, date, source)
);
INSERT OR IGNORE INTO health_nights (user_id, date, source, sleep_h, rhr, hrv, sleep_score, recovery, updated)
  SELECT user_id, date, source, sleep_h, rhr, hrv, sleep_score, recovery, updated FROM health_daily
  WHERE sleep_h IS NOT NULL AND source IS NOT NULL AND source != '';
