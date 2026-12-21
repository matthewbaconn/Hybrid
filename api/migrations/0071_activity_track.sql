-- Colored route maps (Dec 21, 2026). activities.track: a thinned point-by-point copy of a workout (api/track.mjs) from
-- Garmin, an Apple Health route the iPhone app read, or a run tracked in Mileset with GPS on: the
-- route, time and distance, plus heart rate, elevation and power when the watch sent them. NULL for every other source (Strava's
-- is read from Strava when the member opens the workout and never stored) and for workouts from before today. Add-only; it goes
-- with the workout's row when the workout, the Garmin link or the account is deleted.
ALTER TABLE activities ADD COLUMN track TEXT;
