-- "Started" (Dec 9, 2026, Matthew approved: a first meal counts as getting started). funnel_daily gets one more COUNT column
-- from the single "started" definition in api/trained.mjs (docs/metrics.md): real members who logged a workout, synced a
-- workout from Garmin or Strava, or logged a meal, on or after their sign-up day. Vesper's ceo_state reads it as funnel.started.
-- Add-only: no existing row or column changes; rows written before this keep NULL here.
ALTER TABLE funnel_daily ADD COLUMN started INTEGER;
