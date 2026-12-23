-- Dec 23, 2026: at 4:01 AM Garmin answered "too many requests" partway through the daily watch send. Changed workouts had already
-- been taken off before the new copy existed, and nothing tried again until the next day (api/worker.js garminWorkouts).
-- old: copies on Garmin still to be taken off, [[schedule id, workout id], ...]. NULL = none.
-- wk_due: when this link's workouts are sent next; NULL = nothing waiting. The default is in the past, so every link is
-- checked once when this ships and whoever is missing workouts gets them back.
-- wk_tries: tries in a row that didn't finish. wk_tidy: 1 once left-over Mileset copies were looked for on Garmin.
ALTER TABLE garmin_workouts ADD COLUMN old TEXT;
ALTER TABLE garmin_links ADD COLUMN wk_due TEXT DEFAULT '2026-12-23T00:00:00.000Z';
ALTER TABLE garmin_links ADD COLUMN wk_tries INTEGER NOT NULL DEFAULT 0;
ALTER TABLE garmin_links ADD COLUMN wk_tidy INTEGER;
