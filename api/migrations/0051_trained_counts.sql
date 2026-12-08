-- One true workout count (Dec 7, 2026, Matthew: "3 numbers disagree ... one definition"). funnel_daily gets two more
-- COUNT columns from the single "trained" definition in api/trained.mjs (docs/metrics.md): training days in the last 7 days,
-- and workouts synced from linked devices in the last 7 days per source (JSON: {"strava": {"members": n, "workouts": n}}).
-- Add-only: no existing row or column changes; rows written before this keep NULL here.
ALTER TABLE funnel_daily ADD COLUMN workouts_7d INTEGER;
ALTER TABLE funnel_daily ADD COLUMN synced_7d TEXT;
