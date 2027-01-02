-- Jan 1, 2027: which iPhone build a member's app last opened with (16 = version 1.1), so we know when an old version is no longer
-- used and the server may stop supporting it. Add-only; empty until their iPhone app opens again.
ALTER TABLE users ADD COLUMN iphone_build TEXT;
