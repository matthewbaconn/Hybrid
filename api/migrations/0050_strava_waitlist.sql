-- Strava waitlist (Dec 6, 2026, Matthew: "Strava: keep the 10-athlete cap (it's Strava's limit). Change the 'ask Matthew'
-- message to a waitlist"). A member who taps Connect Strava while Strava's app is full is added here (once) and is told
-- a spot will be offered to them. When a spot opens, the 15-minute cron sends ONE push (notified = when) and the app
-- shows a Connect button; Strava's own approval screen still needs the member's tap. Deleted when they connect.
-- Add-only: nothing existing changes.
CREATE TABLE IF NOT EXISTS strava_waitlist (
  user_id  TEXT PRIMARY KEY,
  created  TEXT NOT NULL,
  notified TEXT
);
