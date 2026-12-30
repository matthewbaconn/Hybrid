-- Dec 26 (Boss: a simple list of creators in HQ, "on my phone and computer and it brings up new leads"). Add-only: two new tables.
-- creator_leads: one row per person we'd like to promote Mileset. Owner only (api/leads.mjs); nothing public ever reads it.
-- Not to be confused with `creators` (0055), the public gift pages.
CREATE TABLE IF NOT EXISTS creator_leads (
  id TEXT PRIMARY KEY,
  platform TEXT NOT NULL,         -- instagram, tiktok, youtube, email, other
  who TEXT NOT NULL,              -- the handle in small letters without @, or the name for someone without one: no one is listed twice
  handle TEXT,
  name TEXT,
  url TEXT,
  niche TEXT,
  followers INTEGER,
  why TEXT,                       -- why they fit, in a sentence
  offer TEXT,                     -- what they were offered, in a few words
  tag TEXT,                       -- the ?src= tag in their link
  comment TEXT,                   -- a comment to leave on a post first
  msg TEXT,                       -- the message to send
  msg_2027 TEXT,                  -- the message to use from Jan 1, 2027, when "free for life" ends
  note TEXT,
  status TEXT NOT NULL DEFAULT 'new',   -- new, messaged, talking, joined, promoting, no
  up_on TEXT,                     -- the day (Eastern) a new one came up in HQ; empty = still waiting its turn
  first_at TEXT,                  -- first and last contact, YYYY-MM-DD
  last_at TEXT,
  next_on TEXT,                   -- remind him on this day
  created TEXT NOT NULL,
  updated TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS creator_leads_who ON creator_leads (platform, who);
CREATE INDEX IF NOT EXISTS creator_leads_status ON creator_leads (status, up_on);
-- every move from one bucket to another, with its day
CREATE TABLE IF NOT EXISTS creator_lead_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  lead_id TEXT NOT NULL,
  at TEXT NOT NULL,
  status TEXT NOT NULL,
  by_who TEXT NOT NULL            -- hq (his tap) or vesper (Claude, through Vesper)
);
CREATE INDEX IF NOT EXISTS creator_lead_log_lead ON creator_lead_log (lead_id, id);
