-- Unique website visitors per day, per source label (Dec 6, 2026, Matthew: "make the site visit count show real people
-- only ... Count unique visitors per day, not page loads"). Counts only: no IP, no user agent, no person. site is
-- 'site' (milesetapp.com) or 'app' (the app's front door); src is one fixed label from api/visits.mjs VISIT_SOURCES.
-- Add-only; nothing existing changes.
CREATE TABLE IF NOT EXISTS site_visitors (
  day  TEXT NOT NULL,
  site TEXT NOT NULL,
  src  TEXT NOT NULL,
  n    INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, site, src)
);
