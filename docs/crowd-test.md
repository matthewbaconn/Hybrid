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

## Launch day (Dec 31, 2026)

A crowd of new people on top of 5,000 members, each doing the whole first visit: website, questions, account (email, Google or
Apple in turn), plan, food, workout, Apple Health, coach, check-in. `tests/crowd/launch.mjs` has the four ways to run it.

    node tests/crowd/launch.mjs 5000 rush 3,8,15       # that many new people every second
    node tests/crowd/launch.mjs 2000 midnight 300      # across January 1, midnight Eastern
    node tests/crowd/launch.mjs 1000 wifi 40           # that many people on one network in 20 seconds
    node tests/crowd/launch.mjs 2000 full              # what a member reads when each limit is reached

- 15 new people a second plus 60 members opening the app every second: everyone got an account, accounts took under 0.1 s,
  the database was 23% busy with about 3,000 questions a second. Cloudflare's own rule of thumb for the kind of store under D1 is
  about 1,000 a second, so count on about 5 new people a second (18,000 an hour), not 15.
- Midnight: 300 sign-ups in the 12 seconds around it, nobody on the wrong side of the offer.
- AI answers wait in line from about 5 new people a second (20 at once), then "Lots of people are logging right now".
- Dec 31 fix: when D1's line is full it refuses new questions. Each is asked again with growing pauses for up to 8 seconds
  (`api/d1_busy.mjs`). With one question in five refused, 21 of 60 people got an account before and all 60 after.
