-- HQ Revenue (Dec 21, 2026, Boss: "can you add a section for revenue"). Add only; no row changes.
-- test = 1: an Apple sandbox / TestFlight / App Review purchase or a Stripe test-mode payment. HQ never counts those.
ALTER TABLE subscription_payments ADD COLUMN test INTEGER NOT NULL DEFAULT 0;

-- What the payment rows can't say: when a free trial began and ends, and when a member turned renewal off.
-- One row per subscription: 'apple:<original transaction id>' or 'stripe:<customer id>'. Deleted with the account.
CREATE TABLE IF NOT EXISTS subscription_status (
  sub_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  source TEXT NOT NULL,
  test INTEGER NOT NULL DEFAULT 0,
  trial_started TEXT,
  trial_ends TEXT,
  cancelled_at TEXT,
  updated TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sub_status_user ON subscription_status (user_id);
