-- Dec 21, 2026: the readiness score counts recent training, but never from Strava's data. When a workout reaches Mileset through
-- Strava first and then from Apple Health, the Strava row stays (its map and splits) and Apple Health's own numbers go here, as JSON
-- {src, type, minutes, avg_hr, sport}. 'x' on an Apple Health row: Strava wrote that workout into Apple Health, so it isn't counted.
-- Add-only: every existing row starts empty and nothing else changes.
ALTER TABLE activities ADD COLUMN wear TEXT;
