-- Community (Dec 21, 2026; Matthew: "make like your own profile ... add friends ... share your runs and create run clubs").
-- Add only: no existing row changes. Everything is off until a member turns it on and shares a workout by hand.
-- api/community.mjs is the only code that reads these tables for another member; tests/community.mjs proves who sees what.
CREATE TABLE IF NOT EXISTS community_profiles (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  handle TEXT NOT NULL UNIQUE,
  handle_key TEXT NOT NULL UNIQUE,     -- the "looks the same" form, so nobody can pass as someone else
  name TEXT NOT NULL,
  focus TEXT,                          -- one of a fixed list, never free text
  status TEXT NOT NULL DEFAULT 'on',   -- on | off (the member turned it off) | suspended (the owner did)
  medals INTEGER NOT NULL DEFAULT 0,   -- 1 = friends may see the medals (off until the member turns it on)
  race INTEGER NOT NULL DEFAULT 0,     -- 1 = friends in the same race may see it (off until the member turns it on)
  inbox_at TEXT,                       -- when the Notifications bell was last opened
  salt TEXT NOT NULL,                  -- moves the hidden circle off the true start of a route
  created TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS community_friends (
  from_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  to_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending',   -- pending | accepted | declined (the sender still sees "sent") | dropped (declined, then taken back)
  created TEXT NOT NULL,
  PRIMARY KEY (from_id, to_id)
);
CREATE INDEX IF NOT EXISTS community_friends_to ON community_friends(to_id, status);
CREATE TABLE IF NOT EXISTS community_blocks (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  blocked_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created TEXT NOT NULL,
  PRIMARY KEY (user_id, blocked_id)
);
CREATE INDEX IF NOT EXISTS community_blocks_other ON community_blocks(blocked_id);
CREATE TABLE IF NOT EXISTS community_shares (
  id TEXT PRIMARY KEY,
  activity_id TEXT NOT NULL UNIQUE,    -- no foreign key: when a watch's copy replaces another copy, the share moves to it
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  route TEXT,                          -- JSON list of encoded lines, already cut around the start and finish; NULL = no map
  lifts INTEGER NOT NULL DEFAULT 0,    -- 1 = friends see the logged lifts of a strength workout
  hidden INTEGER NOT NULL DEFAULT 0,   -- 1 = taken down after reports
  created TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS community_shares_user ON community_shares(user_id);
-- the clubs (crews) a workout was shared with, fixed at the moment of sharing: a club joined later never sees older workouts
CREATE TABLE IF NOT EXISTS community_share_clubs (
  share_id TEXT NOT NULL REFERENCES community_shares(id) ON DELETE CASCADE,
  crew_id TEXT NOT NULL REFERENCES crews(id) ON DELETE CASCADE,
  PRIMARY KEY (share_id, crew_id)
);
CREATE INDEX IF NOT EXISTS community_share_clubs_crew ON community_share_clubs(crew_id);
CREATE TABLE IF NOT EXISTS community_kudos (
  share_id TEXT NOT NULL REFERENCES community_shares(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created TEXT NOT NULL,
  PRIMARY KEY (share_id, user_id)
);
CREATE TABLE IF NOT EXISTS community_reports (
  id TEXT PRIMARY KEY,
  reporter_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  target_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  share_id TEXT,
  crew_id TEXT,
  photo_id TEXT,
  reason TEXT NOT NULL,                -- one of a fixed list
  status TEXT NOT NULL DEFAULT 'open', -- open | dismissed | removed | suspended
  created TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS community_reports_open ON community_reports(status, created);
-- which app wrote an Apple Health workout (strava | oura | garmin | other). NULL = not known, and then it can't be shared.
ALTER TABLE activities ADD COLUMN origin TEXT;
-- profile photos: small pictures (320 px, location stripped) that only accepted friends can load; one row per member
CREATE TABLE IF NOT EXISTS community_photos (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  id TEXT,                             -- random, new for every photo; NULL = no photo now
  data TEXT,                           -- the JPEG as base64
  held INTEGER NOT NULL DEFAULT 0,     -- 1 = reported: nobody else sees it until the owner decides
  removed INTEGER NOT NULL DEFAULT 0,  -- photos the owner took down; at 2 this member can't add another
  updated TEXT NOT NULL
);
-- notifications about what other people did: a short queue, so a burst of kudos becomes one push and nothing goes out at night
CREATE TABLE IF NOT EXISTS community_pings (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,   -- who gets it
  kind TEXT NOT NULL,                  -- request | accepted | kudos | club
  from_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  ref TEXT NOT NULL DEFAULT '',        -- the share or the club
  created TEXT NOT NULL,
  sent TEXT,                           -- when it went out (or was dropped); kept so the same thing never notifies twice
  PRIMARY KEY (user_id, kind, from_id, ref)
);
CREATE INDEX IF NOT EXISTS community_pings_due ON community_pings(sent, created);
-- run clubs (crews) that can be shared by link: what the club is about, and one weekly meetup. All empty for existing crews.
ALTER TABLE crews ADD COLUMN about TEXT;
ALTER TABLE crews ADD COLUMN meet_day INTEGER;     -- 0 = Monday ... 6 = Sunday; NULL = no meetup
ALTER TABLE crews ADD COLUMN meet_time TEXT;       -- HH:MM where the club is
ALTER TABLE crews ADD COLUMN meet_place TEXT;      -- members only
ALTER TABLE crews ADD COLUMN meet_tz TEXT;
ALTER TABLE crews ADD COLUMN meet_skip TEXT;       -- the one date that is called off
CREATE TABLE IF NOT EXISTS community_going (
  crew_id TEXT NOT NULL REFERENCES crews(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  PRIMARY KEY (crew_id, date, user_id)
);
-- a personal invite link: works for two weeks and 20 people, then it stops
CREATE TABLE IF NOT EXISTS community_links (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  code TEXT NOT NULL UNIQUE,
  until TEXT NOT NULL,
  uses INTEGER NOT NULL DEFAULT 20
);
-- Train together: one friend invited to one workout. Only what the inviter and the friend chose to send is kept here, never a plan.
CREATE TABLE IF NOT EXISTS community_trains (
  id TEXT PRIMARY KEY,
  from_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  to_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  time TEXT,
  place TEXT,
  kind TEXT NOT NULL,                  -- one of a fixed list, never free text
  mi REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending',   -- pending | yes | no | off
  to_kind TEXT,                        -- what the friend's own plan says that day, sent when they say yes
  to_mi REAL NOT NULL DEFAULT 0,
  created TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS community_trains_one ON community_trains(from_id, to_id, date, kind);
CREATE INDEX IF NOT EXISTS community_trains_to ON community_trains(to_id, date);
