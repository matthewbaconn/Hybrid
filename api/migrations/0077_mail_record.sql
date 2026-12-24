-- Dec 23, 2026: the one record of emails to a member (api/mail_rules.mjs) also has to know which rows were a phone notification,
-- so a notification never uses up a member's emails. Add-only; every row already here keeps its values and counts as an email.
ALTER TABLE lifecycle_mail ADD COLUMN via TEXT NOT NULL DEFAULT 'mail';
CREATE INDEX IF NOT EXISTS lifecycle_mail_sent ON lifecycle_mail (sent_at);
