-- Jan 1, 2027: the people who joined after the Launch day page went live (Dec 31, 11:53 AM ET) and before 0085. Each sign-up already left
-- a dated note, signup_from = iphone or web, with no name on it. Only the new, empty joined_on is filled, and only when exactly one
-- note and one person fall in the same few seconds; two people in the same moment stay unknown. Nothing else about a member changes.
UPDATE users SET joined_on = (SELECT e.detail FROM events e WHERE e.kind = 'signup_from' AND ABS(julianday(e.ts) - julianday(users.created)) * 86400 < 5)
WHERE joined_on IS NULL AND created >= '2026-12-31T16:50:00.000Z'
  AND (SELECT COUNT(*) FROM events e WHERE e.kind = 'signup_from' AND e.detail IN ('iphone', 'web') AND ABS(julianday(e.ts) - julianday(users.created)) * 86400 < 5) = 1
  AND (SELECT COUNT(*) FROM users o WHERE o.created >= '2026-12-31T16:50:00.000Z' AND ABS(julianday(o.created) - julianday(users.created)) * 86400 < 10) = 1;
