-- Dec 11, 2026: one row per real member who has trained, by the ONE "trained" definition (api/trained.mjs: a check-off,
-- a lift log or a synced/logged workout, on or after sign-up). The cron refreshes it. It holds only the member's id and
-- the first and last day they trained, never what the workout was, so Vesper can count a watch-synced member as
-- started without reading activities (which it is blocked from).
CREATE TABLE IF NOT EXISTS member_trained (user_id TEXT PRIMARY KEY, first_day TEXT NOT NULL, last_day TEXT NOT NULL, updated TEXT NOT NULL);
