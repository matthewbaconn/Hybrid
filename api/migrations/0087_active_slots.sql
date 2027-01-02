-- Dec 30, 2026 (Boss: "I want to be able to see the people active today and all the statistics for that"). HQ compares
-- today with yesterday up to the same time, and users.last_seen only keeps a member's newest visit. So the 15-minute job
-- writes down how many were active so far that day. Totals only: no member id, name or detail is in this table.
-- day = Eastern date, hm = Eastern time it was counted. api/active_today.mjs thins days that are over to their last row.
CREATE TABLE IF NOT EXISTS active_slots (
  day TEXT NOT NULL,
  hm TEXT NOT NULL,
  active INTEGER NOT NULL,
  opened INTEGER NOT NULL,
  trained INTEGER NOT NULL,
  food INTEGER NOT NULL,
  PRIMARY KEY (day, hm)
);
