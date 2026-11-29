-- "Where did you hear about Mileset?" is asked of every new member at sign-up (Nov 29, 2026). When they pick "Other",
-- the few words they type go here (up to 60 characters). Add-only: one new nullable column, no existing row changes.
ALTER TABLE users ADD COLUMN src_note TEXT;
