-- each set's own weight and reps, when they differ: JSON [[lb, reps], ...]. Empty = every set the same, as before (Dec 30, 2026)
ALTER TABLE lift_logs ADD COLUMN each TEXT;
