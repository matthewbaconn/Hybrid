# Crowd test (Dec 27, 2026)

How many members the server can hold, and what gives first. Everything runs on one machine with made-up members: a local
SQLite stands in for D1, and phones, AI, email, Garmin, Strava and Stripe are stand-ins inside the test (`tests/crowd/app.mjs`),
so it costs nothing and reaches nobody. Never point it at the live app.

    node tests/crowd/check.mjs                         # what was fixed stays fixed (15 seconds)
    node tests/crowd/run.mjs 1000 cron                 # the 15-minute job
    node tests/crowd/run.mjs 5000 crowd 20,40          # that many members opening the app every second
    node tests/crowd/run.mjs 1000 routes               # one of each request, alone

Read the numbers with care: calls, counts and errors are exact. Milliseconds are this machine's, not Cloudflare's, so compare
them with each other, never with the live app.

| What | Before | After |
|---|---|---|
| 15-minute job at 6 PM, everyone in one time zone: members before Cloudflare's 10,000-call limit | about 800 | about 1,150 |
| Calls on a quiet run, 1,000 members | 6,074 | about 400 |
| Friends' feed, database time, 5,000 members | 29 ms | 1.2 ms |
| 40 app opens a second, 10,000 members | 444 ms, database 76% busy | 77 ms, 26% |
| One Garmin delivery with 150 members | 0 stored (50 before our Garmin key is set) | 150 stored |

Next limits, in order: the 10,000 calls again (a setting in wrangler.toml, needs the paid plan); the hourly sign-up numbers,
one question that holds the database for over a second at 5,000 members; check-offs from watches, 25 members a run
(`api/autodone.mjs`); 20 AI answers at once (`AI_INFLIGHT`).
