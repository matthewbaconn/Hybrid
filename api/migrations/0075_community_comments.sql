-- Comments on a friend's shared workout (Dec 22, 2026; Matthew: "i want people to be able to comment on peoples activites").
-- Add only: no existing row changes. api/community_comments.mjs decides who sees what; tests/community.mjs proves it.
CREATE TABLE IF NOT EXISTS community_comments (
  id TEXT PRIMARY KEY,
  share_id TEXT NOT NULL REFERENCES community_shares(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  text TEXT NOT NULL,
  hidden INTEGER NOT NULL DEFAULT 0,   -- 1 = reported: nobody sees it until the owner of Mileset decides
  created TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS community_comments_share ON community_comments(share_id, created);
CREATE INDEX IF NOT EXISTS community_comments_user ON community_comments(user_id);
ALTER TABLE community_profiles ADD COLUMN comments INTEGER NOT NULL DEFAULT 1;   -- 0 = this member turned comments off on their workouts
ALTER TABLE community_reports ADD COLUMN comment_id TEXT;
ALTER TABLE community_reports ADD COLUMN quote TEXT;   -- the reported comment as it was, so deleting it is no way around a report; emptied once decided
