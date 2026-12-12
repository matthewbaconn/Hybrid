-- Dec 11, 2026: watch workouts check themselves off, and iPhone notifications through Apple (APNs). Add-only.
-- done_auto: sessions the server marked done because a synced workout matched the plan (api/autodone.mjs). One row per
--   member and session key (YYYY-MM-DD-i), written once. Because the row stays, a session the member later unticks is
--   never added back. act_id = the matched activity; NULL means the member had already checked it off themselves when the
--   server saw the synced workout (recorded only so a later untick isn't undone; it still counts as an in-app check-off).
-- push_ios: the iPhone app's APNs device tokens. env = 'prod' (App Store / TestFlight) or 'dev' (Xcode builds, sandbox).
CREATE TABLE IF NOT EXISTS done_auto (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  act_id TEXT,
  created TEXT NOT NULL,
  PRIMARY KEY (user_id, key)
);
CREATE TABLE IF NOT EXISTS push_ios (
  token TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  env TEXT NOT NULL DEFAULT 'prod',
  created TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS push_ios_user ON push_ios(user_id);
