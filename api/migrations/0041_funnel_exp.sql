-- In-app experiments, graded by Vesper at day 7 (Dec 1, 2026; first one: app-d1-prompt, the Day 1 sheet for members with a
-- plan and no first workout). Each member's own exposure lives in their settings (d1p, d1p_at, d1p_n); the nightly stores
-- only TOTALS here, as JSON {"<experiment tag>": {"shown": n, "tapped": n, "skipped": n, "trained": n, "trained_7d": n,
-- "since": "<first day shown>"}}. No member is named. Add-only: one new nullable column on the totals table; nothing else changes.
ALTER TABLE funnel_daily ADD COLUMN exp TEXT;
