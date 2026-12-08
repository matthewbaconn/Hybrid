-- Guest steps (Dec 2, 2026, Matthew: "Turn site visits into sign-ups"; growth sprint's Dec 1 ask): how many signed-out
-- visitors reach each step between the app's front door and a new account, per day and per first ?src= tag group.
-- Counts only: no IP, no cookie, no account, nothing about the person. Add-only: one new table, nothing else touched.
CREATE TABLE IF NOT EXISTS guest_steps (
  day  TEXT NOT NULL,
  src  TEXT NOT NULL,
  step TEXT NOT NULL,
  n    INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, src, step)
);
