-- Dec 8: a Strava link whose sign-in Strava stopped accepting is marked 'reconnect' (the app shows a Reconnect button and
-- the member gets one push), instead of syncing silently never again. last_hook: when a Strava notice last fetched one
-- activity directly (unsigned posts are rate limited per member).
ALTER TABLE strava_links ADD COLUMN status TEXT;
ALTER TABLE strava_links ADD COLUMN last_hook TEXT;
