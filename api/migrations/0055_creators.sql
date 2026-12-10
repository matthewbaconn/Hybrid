-- Dec 9: creator gift pages (app.milesetapp.com/c/<code>). Add-only: two new tables, two new nullable columns on users.
-- creators: one row per creator; HQ adds and edits them (owner only). Public reads show active rows only.
CREATE TABLE IF NOT EXISTS creators (
  code TEXT PRIMARY KEY,          -- lowercase letters, digits and dashes, 2-24 characters, never 8 hex characters (that is a member invite)
  name TEXT NOT NULL,
  photo_url TEXT,
  clip_url TEXT,                  -- optional short muted looping MP4
  active INTEGER NOT NULL DEFAULT 1,
  created TEXT NOT NULL,
  updated TEXT
);
-- visits to /c/<code> per day (real browsers only, counts only)
CREATE TABLE IF NOT EXISTS creator_visits (
  code TEXT NOT NULL,
  day TEXT NOT NULL,
  n INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (code, day)
);
-- who signed up with a creator's code, and until when their free month runs (sign-up time + 30 days).
-- Stored only: there is no paywall yet. iOS build 2 reads referral_code; the paywall must honor referral_free_until.
-- Founding 100 members stay free for life whatever these hold.
ALTER TABLE users ADD COLUMN referral_code TEXT;
ALTER TABLE users ADD COLUMN referral_free_until TEXT;
-- one test creator, inactive: its page shows nothing until Matthew switches it on in HQ
INSERT OR IGNORE INTO creators (code, name, photo_url, clip_url, active, created) VALUES ('test-creator', 'Test Creator', 'brand/creator-test.svg', NULL, 0, '2026-12-09T00:00:00.000Z');
