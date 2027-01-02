-- Dec 31, 2026 (Boss: "people get the app versus the webapp"): where a member joined, and when each kind of app last opened.
-- Add-only. Nobody is filled in by guessing: everyone who joined before this stays empty until their app opens again.
ALTER TABLE users ADD COLUMN joined_on TEXT;   -- 'iphone' or 'web', saved at sign-up
ALTER TABLE users ADD COLUMN iphone_at TEXT;   -- last time the iPhone app opened this account
ALTER TABLE users ADD COLUMN web_at TEXT;      -- last time the web app did
