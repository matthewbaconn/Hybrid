-- The day-7 question (backlog #4, Nov 30, 2026): one tap on Today a week after joining, "What almost made you quit?"
-- (or "What's kept you from starting?" for a member who hasn't trained yet). Each member's own answer lives in their
-- settings (q7, q7k); the nightly stores only the TOTALS here, as JSON {"<quit|start>:<answer>": n}. No member is named,
-- no free text is collected. Add-only: one new nullable column on the totals table; no other table is touched.
ALTER TABLE funnel_daily ADD COLUMN q7 TEXT;
