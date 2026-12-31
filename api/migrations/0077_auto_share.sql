-- Share workouts automatically (Dec 23, 2026; Matthew: "turn on all my activities get shared to the friends tab ... like Strava").
-- Add only: no existing row changes, and it is off for everyone until they switch it on. api/community.mjs (autoShare) reads these.
ALTER TABLE community_profiles ADD COLUMN auto_from TEXT;                          -- when it was switched on; NULL = off. Older workouts are never shared by it
ALTER TABLE community_profiles ADD COLUMN auto_day TEXT;                           -- that day where the member is, so a watch's old history stays out
ALTER TABLE community_profiles ADD COLUMN auto_map INTEGER NOT NULL DEFAULT 0;     -- 1 = with the map (start and finish cut off, as always)
ALTER TABLE community_profiles ADD COLUMN auto_lifts INTEGER NOT NULL DEFAULT 0;   -- 1 = with the logged lifts
ALTER TABLE community_shares ADD COLUMN auto INTEGER NOT NULL DEFAULT 0;           -- 0 = by hand, 1 = by the switch, 2 = by the switch with the map on (a route that arrives late is added)
-- workouts the member took back: the switch never shares these again
CREATE TABLE IF NOT EXISTS community_private (
  activity_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS community_private_user ON community_private(user_id);
