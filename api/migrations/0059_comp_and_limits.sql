-- Build 4: Owner complimentary access ("Give free access" in HQ), audit log,
-- weekly free-tier coach quota, and hot-path indexes from load testing.

ALTER TABLE users ADD COLUMN comp_note TEXT;
ALTER TABLE users ADD COLUMN comp_by TEXT;
ALTER TABLE users ADD COLUMN comp_at TEXT;

CREATE TABLE IF NOT EXISTS comp_log (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  email TEXT,
  action TEXT NOT NULL,
  expires_at TEXT,
  note TEXT,
  by_user_id TEXT NOT NULL,
  by_email TEXT,
  created TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_comp_log_user ON comp_log (user_id, created);

CREATE TABLE IF NOT EXISTS coach_weekly_usage (
  user_id TEXT NOT NULL,
  week_start TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, week_start)
);

CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions (user_id);
CREATE INDEX IF NOT EXISTS idx_food_user_date ON food (user_id, date);
CREATE INDEX IF NOT EXISTS idx_activities_user_date ON activities (user_id, date);
