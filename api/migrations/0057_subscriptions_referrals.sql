-- Renumbered Dec 10 from 0055 (main had taken 0055/0056 first; never run on the live database).
-- Build 2 (iOS App Store ready): paid subscriptions (StoreKit 2 / Stripe), Founding 100 entitlement,
-- creator referrals (30-day free month + 30% commission tracking), Sign in with Apple ID (apple_sub),
-- and per-day food photo quota (resetting at midnight in the member's local timezone).

ALTER TABLE users ADD COLUMN plan TEXT;
ALTER TABLE users ADD COLUMN source TEXT;
ALTER TABLE users ADD COLUMN expires_at TEXT;
ALTER TABLE users ADD COLUMN trial INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN apple_orig_tx_id TEXT;
ALTER TABLE users ADD COLUMN stripe_customer_id TEXT;
ALTER TABLE users ADD COLUMN apple_sub TEXT;
-- referral_code and referral_free_until already come from 0055_creators.sql (creator gift pages, Dec 9).

CREATE INDEX IF NOT EXISTS idx_users_apple_sub ON users (apple_sub);
CREATE INDEX IF NOT EXISTS idx_users_apple_orig_tx ON users (apple_orig_tx_id);
CREATE INDEX IF NOT EXISTS idx_users_referral_code ON users (referral_code);

CREATE TABLE IF NOT EXISTS food_photo_usage (
  user_id TEXT NOT NULL,
  date TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, date)
);

CREATE TABLE IF NOT EXISTS subscription_payments (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  tx_id TEXT UNIQUE,
  source TEXT NOT NULL,
  product_id TEXT,
  referral_code TEXT,
  amount_cents INTEGER NOT NULL DEFAULT 0,
  net_cents INTEGER NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'USD',
  commission_cents INTEGER NOT NULL DEFAULT 0,
  commission_eligible INTEGER NOT NULL DEFAULT 0,
  paid_at TEXT NOT NULL,
  period_end TEXT,
  created TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sub_pay_user ON subscription_payments (user_id, paid_at);
CREATE INDEX IF NOT EXISTS idx_sub_pay_ref ON subscription_payments (referral_code, paid_at);

-- Mark the first 100 real members (before Jan 1, 2027 EST) as Founding members (free for life).
UPDATE users
SET plan = 'founding', source = 'founding', expires_at = NULL, trial = 0
WHERE plan IS NULL
  AND id IN (
    SELECT id FROM users
    WHERE email NOT LIKE '%@example.com'
      AND id NOT IN (SELECT user_id FROM not_members)
      AND created < '2027-01-01T05:00:00.000Z'
    ORDER BY created ASC
    LIMIT 100
  );
