-- the fast a member is on, or their last one (Jan 1, 2027; api/fast.mjs). One row per member, no history is kept. told = the "Fast done" notification was handled
CREATE TABLE IF NOT EXISTS fasts (user_id TEXT PRIMARY KEY, started_at TEXT NOT NULL, hours INTEGER NOT NULL, ends_at TEXT NOT NULL, told INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS fasts_due ON fasts (told, ends_at);
