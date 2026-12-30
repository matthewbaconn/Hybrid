-- The member story in a Friday email (Dec 23, 2026, api/friday_specials.mjs): one row per Friday that has one. Nothing shows without
-- said_yes, the day that member said yes to the finished words and photo. It lives here, never in the public repo, and goes with
-- the member's account. Add-only.
CREATE TABLE IF NOT EXISTS member_stories (
  date TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  about TEXT NOT NULL,
  quote TEXT NOT NULL,
  stats TEXT,
  photo TEXT,
  said_yes TEXT
);
