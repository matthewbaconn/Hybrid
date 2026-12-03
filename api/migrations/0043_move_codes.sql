-- Sign-in link codes (Dec 3, 2026, security): a link that moves a login to another address (#move=) used to carry the
-- member's own session token. It now carries a one-time code that lives two minutes and is worth one sign-in.
-- Only a hash of the code is stored, and a code dies with the session that made it (log out, password change or reset). Add-only: one new table, no existing row touched.
CREATE TABLE IF NOT EXISTS move_codes (
  code_hash TEXT PRIMARY KEY,
  user_id   TEXT NOT NULL,
  created   TEXT NOT NULL,
  session_hash TEXT NOT NULL DEFAULT ''   -- the session that made the code: it must still be signed in when the code is used
);
CREATE INDEX IF NOT EXISTS move_codes_user ON move_codes (user_id);
