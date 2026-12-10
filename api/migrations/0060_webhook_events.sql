-- Deduplicate webhook events (Apple Server Notifications V2 UUID & Stripe event ID) to block replay attacks
CREATE TABLE IF NOT EXISTS webhook_events (
  id TEXT PRIMARY KEY,
  source TEXT NOT NULL,
  created TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_webhook_events_created ON webhook_events(created);
