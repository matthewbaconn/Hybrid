-- Full workout details (Dec 22, 2026): what the watch sent beyond the columns above (cadence, power, height, pool lengths, WHOOP
-- strain, heart rate over time), one small JSON object per workout, written by api/act_stats.mjs. Add-only: existing rows keep NULL.
-- Strava's numbers are never written here: they are read when the owner opens the workout.
ALTER TABLE activities ADD COLUMN stats TEXT;
