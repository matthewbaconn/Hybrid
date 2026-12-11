-- The Friday email's feature boxes (Dec 11, 2026): which What's new entries this week's email shows (hero first), as
-- JSON [{icon, title, line, link, kind, fresh}], picked by api/weekly_features.mjs when the draft is written. Kept with
-- the draft so the send uses the same boxes, and so later weeks don't show the same older feature again.
-- Add-only; no member data.
ALTER TABLE weekly_drafts ADD COLUMN cards TEXT;
