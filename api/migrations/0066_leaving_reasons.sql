-- Dec 15, 2026 (Matthew: "Add all three", the "why are you leaving?" box): the optional answer a member types when they
-- delete their account. It is kept after the account is gone, so it holds no user id, email or name: only when, how
-- many days they had been a member, and what they typed (300 characters at most). Owner-only read: /api/admin/leaving.
CREATE TABLE IF NOT EXISTS leaving_reasons (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, days INTEGER, reason TEXT NOT NULL);
