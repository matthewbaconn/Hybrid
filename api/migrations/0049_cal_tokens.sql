-- Live calendar link (Dec 6, 2026, Matthew: "every member's planned workouts show in Apple Calendar, Google Calendar
-- and Outlook and keep updating when the plan changes"). One private, random link per member who turns it on:
-- GET /api/cal/<token>.ics serves only that member's planned workouts. token: 24 random bytes (192 bits), base64url.
-- Reset replaces the token (the old link stops working); Turn off deletes the row. Add-only; nothing existing changes.
CREATE TABLE IF NOT EXISTS cal_tokens (
  user_id    TEXT PRIMARY KEY,
  token      TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL
);
