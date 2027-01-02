-- Emails Boss writes in HQ (Jan 1, 2027): the words and the one-time id that stops a second tap from sending twice. Who got it is in
-- lifecycle_mail (kind "h:<id>"), which already goes when an account is deleted. New table only; no existing row changes.
CREATE TABLE IF NOT EXISTS hq_mail (
  id TEXT PRIMARY KEY,
  subject TEXT NOT NULL,
  message TEXT NOT NULL,
  created TEXT NOT NULL,
  sent INTEGER NOT NULL DEFAULT 0
);
