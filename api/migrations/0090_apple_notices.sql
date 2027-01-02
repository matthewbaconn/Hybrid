-- Every message Apple's store sends about a subscription, and the purchase each iPhone hands over, kept in the order Apple
-- signed them (api/apple_notice.mjs). Apple can send late, twice or out of order; with this the newest one decides.
-- No member id and nothing personal: Apple's own purchase numbers, dates and kinds.
CREATE TABLE IF NOT EXISTS apple_notices (
  id TEXT PRIMARY KEY,
  sub_id TEXT NOT NULL,
  tx_id TEXT,
  kind TEXT NOT NULL,
  subtype TEXT,
  product_id TEXT,
  effect TEXT,
  period_end TEXT,
  trial INTEGER NOT NULL DEFAULT 0,
  signed_ms INTEGER NOT NULL,
  received TEXT NOT NULL,
  test INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_apple_notices_sub ON apple_notices (sub_id, signed_ms);
