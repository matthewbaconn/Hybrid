-- AI spend guard (Dec 4, 2026; api/ai_guard.mjs). Add-only: no existing table or row changes.
-- ai_spend.k: "g:<day>" all of Mileset, "u:<day>:<account>" one account, "f:<day>:<feature>" one feature,
-- "a:<day>" / "x:<day>" the day's alerts already sent. micros = millionths of a US dollar. No content, only amounts.
CREATE TABLE IF NOT EXISTS ai_spend (
  k TEXT PRIMARY KEY,
  micros INTEGER NOT NULL DEFAULT 0,
  calls INTEGER NOT NULL DEFAULT 0
);
-- calls to the AI provider in flight right now (a lease per call; expires on its own if a worker dies mid-call)
CREATE TABLE IF NOT EXISTS ai_inflight (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  feature TEXT NOT NULL,
  expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS ai_inflight_user ON ai_inflight(user_id, expires);
CREATE INDEX IF NOT EXISTS ai_inflight_exp ON ai_inflight(expires);
