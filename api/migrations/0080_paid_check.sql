-- "Does everyone who pays have Pro?" (Dec 24, 2026, Boss: "Yes, build the check"). Add only: no existing row changes.
-- What api/paid_check.mjs found, so each case is alerted once and HQ can show a count. No member id, name, email or amount.
CREATE TABLE IF NOT EXISTS paid_check (
  case_id TEXT PRIMARY KEY,            -- one payment or one subscription, by the store's own id
  kind TEXT NOT NULL,                  -- missing (paid, no Pro) | extra (Pro left on after a refund or the end) | apple (an Apple purchase no account has claimed) | run (the last good look)
  seen_at TEXT NOT NULL,
  alerted_at TEXT,                     -- when the owner's phone got it; NULL = not yet
  open INTEGER NOT NULL DEFAULT 1      -- 0 = put right since
);
