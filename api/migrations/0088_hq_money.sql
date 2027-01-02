-- Dec 31, 2026 (Boss: HQ should "show everything a developer/founder would want to see, like costs, activity, revenue").
-- hq_bills: what each regular bill costs, typed by the owner in HQ > Money. One row per bill, amounts in US cents.
-- failed_at: when a renewal charge last failed, cleared once a payment goes through. Existing rows stay as they are.
CREATE TABLE IF NOT EXISTS hq_bills (
  key TEXT PRIMARY KEY,
  cents INTEGER NOT NULL,
  every TEXT NOT NULL DEFAULT 'month',
  updated TEXT NOT NULL
);
ALTER TABLE subscription_status ADD COLUMN failed_at TEXT;
