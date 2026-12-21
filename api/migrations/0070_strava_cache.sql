-- Dec 21, 2026: Strava's API Policy (6.2) allows keeping Strava data for at most 7 days, so workouts from Strava become a
-- 7-day copy that is read again from Strava when the member opens the app (api/strava_cache.mjs). Add-only.
-- activities.fetched_at: when a Strava row was last read from Strava (NULL for every other source).
-- strava_links.loaded_at: the last time the member's whole Strava window was read; load_try: the last try (one at a time);
--   off_at: when Strava stopped accepting the sign-in (the link and what came from it are deleted two weeks later).
-- done_auto.src: which app the matched workout came from, so a check-off that came from Strava can go when Strava goes,
--   and is left out of every statistic (policy 5.4).
-- strava_own: what the member typed on a Strava workout themselves (name, effort, notes, tag, shoes, how it felt). It is
--   theirs, not Strava's, so it stays and is put back when the workout is read again. act_id is a one-way fingerprint
--   (stravaActId), so no Strava id, date or number is kept here.
ALTER TABLE activities ADD COLUMN fetched_at TEXT;
UPDATE activities SET fetched_at = created WHERE source = 'strava';
ALTER TABLE strava_links ADD COLUMN loaded_at TEXT;
ALTER TABLE strava_links ADD COLUMN load_try TEXT;
ALTER TABLE strava_links ADD COLUMN off_at TEXT;
ALTER TABLE done_auto ADD COLUMN src TEXT;
UPDATE done_auto SET src = (SELECT a.source FROM activities a WHERE a.id = done_auto.act_id) WHERE act_id IS NOT NULL;
CREATE TABLE IF NOT EXISTS strava_own (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  act_id TEXT NOT NULL,
  title TEXT, rpe INTEGER, venue TEXT, descr TEXT, type_set TEXT, tag TEXT, note TEXT, gear_id TEXT,
  review TEXT,
  PRIMARY KEY (user_id, act_id)
);
-- The switch for deleting expired copies. Starts off: it is turned on once reading again from Strava is seen working live.
INSERT OR IGNORE INTO app_config (key, value) VALUES ('strava_expire', 'off');
-- Strava's own line in the daily totals we kept (policy 5.4: no statistics on Strava data, even as totals).
UPDATE funnel_daily SET synced_7d = json_remove(synced_7d, '$.strava') WHERE synced_7d LIKE '%"strava"%';
-- Who we can't say "hasn't trained" about: a member with Strava linked may train there, and that is in no count. A list of ids
-- only, for the "hasn't trained yet" lists (Vesper never reads strava_links itself).
CREATE VIEW IF NOT EXISTS trained_unknown AS SELECT user_id FROM strava_links;
