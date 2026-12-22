-- Sleep stages (Dec 21, 2026): minutes of deep, REM, light sleep and awake time for each tracker's own night, so Recovery
-- can show last night's stages. Only filled when the tracker sends stages (Garmin, Oura, WHOOP, Polar); every other night
-- stays NULL and the app shows no stages for it. Add-only: four new empty columns, no existing row changes.
ALTER TABLE health_nights ADD COLUMN deep_m INTEGER;
ALTER TABLE health_nights ADD COLUMN rem_m INTEGER;
ALTER TABLE health_nights ADD COLUMN light_m INTEGER;
ALTER TABLE health_nights ADD COLUMN awake_m INTEGER;
