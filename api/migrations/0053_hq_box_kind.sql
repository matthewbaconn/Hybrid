-- Dec 8, 2026: HQ marks its own tab reads (members, the Approvals list, previews, the inbox) with k = 'r', so they get their
-- own hourly allowance in the mailbox and never use up the one approvals and commands need (HQ said "Vesper's mailbox is
-- full" after a busy night of approvals). NULL = a command, as every existing row is. Add-only: existing rows are untouched.
ALTER TABLE hq_box ADD COLUMN k TEXT;
