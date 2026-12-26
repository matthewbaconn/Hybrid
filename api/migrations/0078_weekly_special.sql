-- The Friday surprises (Dec 23, 2026, api/friday_specials.mjs): which one this week's draft is, as JSON {kind, count}. Empty on a
-- usual Friday. Kept with the draft so the email that goes out is the one Matthew saw. Add-only; no member data.
ALTER TABLE weekly_drafts ADD COLUMN special TEXT;
