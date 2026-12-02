-- One-change approve links (Matthew, Dec 1, 2026: approve from the chat). Add-only.
-- h is the SHA-256 of the link's secret part (the part after #t=), so this table never holds a usable link.
-- rec is what Vesper signed for the page (the change, its plain description, what Face ID signs); ans is the first
-- Face ID answer the page sent (a passkey assertion, not a secret); res is Vesper's signed result. Rows go after 2 days.
CREATE TABLE IF NOT EXISTS hq_ok (h TEXT PRIMARY KEY, rec TEXT NOT NULL, sig TEXT NOT NULL, ans TEXT, res TEXT, created TEXT NOT NULL, expires TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS hq_ok_created ON hq_ok (created);
