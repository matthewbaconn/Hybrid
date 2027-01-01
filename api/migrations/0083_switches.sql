-- one-word switches the server reads while it runs (Dec 31, 2026). 'jan1' = 'off' closes the January 1 features again within a minute (api/jan1.mjs). Empty = as planned
CREATE TABLE IF NOT EXISTS switches (name TEXT PRIMARY KEY, value TEXT NOT NULL, at TEXT NOT NULL);
