# Metrics: one definition of "trained"

Matthew, Dec 7, 2026: "3 numbers disagree ... write ONE definition ... use that single function for HQ, ceo_state, the
morning brief and HQ alerts."

## The definition

A member **trained on a day** when that day has any completed workout:

1. an in-app check-off (`done`), or
2. a lift log (`lift_logs`), or
3. a workout in `activities`: logged by hand, or synced from Garmin, Wahoo or any other linked device **except Strava** (Dec 21, 2026, see Strava below).

Rules that go with it:

- Only days **on or after the member's sign-up day** count. A Strava or Garmin history import of older runs is not
  training with Mileset (Matthew, Nov 18: "accurate measurements of actual member behavior").
- A workout both Garmin and Strava reported is stored **once** (the Garmin copy replaces the Strava one when it
  arrives), so it is counted once.
- Real members only. The owner and test accounts (`@example.com`, `not_members`) are left out.
- "Matched to a planned day" is not checked: plan days are built in the app from each member's profile and cannot be
  queried on the server. Any workout on or after sign-up counts, planned or not.
- Counts only. No member id, name, email or workout leaves the code that counts them.

## The one function

`api/trained.mjs` holds the definition (`trainedIn`, `trainedEver`, `trained7d`) and `trainedCounts(env, real)`:

| Number | Meaning |
|---|---|
| `trained_ever` | members who trained on any day since joining |
| `trained_7d` | members who trained in the last 7 days (today and the 6 days before) |
| `workouts_7d` | training days in the last 7 days: one per member per day, however many check-offs, lifts or synced workouts that day held (a run checked off and synced counts once) |
| `synced_7d` | workouts that came from a linked device in the last 7 days, per source, never Strava: `{"garmin": {"members": n, "workouts": n}, "whoop": {...}}` |

Everything that reports a trained count builds its SQL from `trainedIn`:

- `funnelCounts` in `api/worker.js`: `trained`, `trained_7d`, the 3-day activation number and the "stuck" split. The
  cron writes them (and `workouts_7d`, `synced_7d`) into `funnel_daily` every 15 minutes.
- `sourceCounts`: `trained` per sign-up source, so the sources add up to the total.
- `hqState` in `api/hq_state.mjs`: HQ's first-workout tile, the week 1 / week 2 retention and the "haven't trained yet"
  card, plus a live `training` block with the four numbers above.

## Active today (Dec 30, 2026)

Boss: "I want to be able to see the people active today and all the statistics for that." One definition, in
`api/active_today.mjs`. A real member is **active today** when, since midnight Eastern, they opened the app
(`users.last_seen`, or they joined), trained (a workout dated today, by the rules above, never Strava) or logged a food for today.

- `/api/hq-state` `active_today` has the counts. HQ home shows active, trained and logged food; Members, filtered to
  Active today, shows the rest. `/api/admin/members` (owner's sign-in only) has the names and what each did (`today`).
- Yesterday is compared **up to the same time of day**. `last_seen` forgets yesterday's visit when someone comes back, so
  the 15-minute job keeps totals in `active_slots` (migration 0083, no member ids). There is no history before it went live.
- The sign-up day is the Eastern one here, so someone who joins at 9 PM and trains counts that evening. The other counts
  use the UTC sign-up day.
- Known limit: iOS can wake the app when Apple Health gets a workout, and that request also moves `last_seen`.

## The owner's Members screen

`memberTraining` in `api/trained.mjs` groups the same training days per member for More > Members (owner only):
trained, first workout, workouts in the last 7 days, total and last workout. Its trained count equals `trained_ever`, and
the screen shows HQ's `trained_ever`, `trained_7d` and `workouts_7d` from `trainedCounts`, so the numbers match. Nothing from
it goes to Vesper. `tests/members_page.mjs` checks the match against `/api/hq-state`.

## Who reads it

- **HQ** reads `/api/hq-state`: `activation.first_workout` is `trained_ever`; the "First workout" tile shows all
  three numbers.
- **Vesper** reads the newest `funnel_daily` row: `ceo_state.json` shows `funnel.trained_ever`, `trained_7d`,
  `workouts_7d`, `synced_7d` and (Dec 9) `started`. `logged_first_workout` is the same number as `trained_ever`. The morning brief and HQ
  alerts use those fields and give totals only.
- **Vesper, per member** (Dec 11, migration 0063): the cron copies "trained" into `member_trained` (member id, first
  and last day trained, no workout details). Vesper's not-started list, power users and milestones read it, so a member
  who trains through watch sync counts as started even though Vesper can't read `activities`.

## Started (Dec 9, 2026)

Matthew approved: "make a new member's first meal count as getting started". One definition, in `api/trained.mjs`
(`startedIn`, `startedEver`):

A member has **started** once, on or after their sign-up day, they:

1. logged a workout: an in-app check-off (`done`), a lift log (`lift_logs`) or a workout logged by hand (`activities`,
   source `manual`), or
2. synced a workout from Garmin (`activities`, source `garmin`; not Strava since Dec 21), or
3. logged a meal (`food`).

Every real member counts, plan or not. Oura, WHOOP and Apple Health on their own don't make a member started.

`funnelCounts` sums it as `started`. That one number goes to:

- **HQ**: `/api/hq-state` `activation.started`, the "Started" stage on HQ home ("X of N started").
- **Vesper**: `funnel_daily.started` (migration 0056), which `ceo_state.json` shows as `funnel.started`.

`logged_first_workout` / `trained_ever` stay exactly as they were, as their own count. `tests/started.mjs` checks the
definition against a seeded database and that HQ and funnel_daily carry the same number.

## Numbers that are NOT "trained"

- `logged_anything` in ceo_state: any log at all (food, weight, check-in, workout). It is never lower than
  `trained_ever` and answers a different question ("did they use the app").
- Week 2 retention ("7 of 25 still training"): of plan holders 14+ days in, how many trained in days 7-13 after
  joining. Same definition, a different window and a different denominator.
- `active_d7`: any activity at all in the first week (food, check-in, login included).

## Where people drop off (Jan 1, 2027)

HQ > Members > Where people drop off. `api/hq_path.mjs` counts it about once an hour into one `app_config` row (`hq_path`), totals only;
the page reads it from `/api/hq-state` (`path`), and Vesper's daily HQ check reads the same row, so both always agree.

- The path: the last 28 full days. iPhone: downloads (Apple, Pacific days, one day late), first opens (`iphone_first_opens`), sign-ups,
  plans, first workout (trained, as defined above), paying. Website: visitors and opens of the sign-up page instead of the first two.
  First opens are counted since January 1, 2027, 11:56 PM ET (#1120) and include app reviewers and reinstalls. Earlier days show as not counted. Opens of the sign-up page include test robots until #1119 is live.
- Who stays: of plan holders, who trained in days 0 to 6, 7 to 13, 14 to 20 and 21 to 27 after joining. Only people who have had the whole week.
- Planned workouts done, missed and skipped: added up once a night, for people who used Mileset in the last 2 weeks, without anyone who has
  Strava connected.
- A real drop: the last 14 days against the 28 before, down a quarter or more, at least 30 people in both, and under 1 in 100 by chance.
  Vesper looks into it only when it is there two mornings in a row (`vesper/hq_drops.py`).
- A number with no source is null and shown as not connected, never 0.

## Checked off in the app (Dec 11, 2026)

Since Dec 11 the server checks a planned session off by itself when a synced workout (Garmin, Strava, Oura, Apple
Health and the rest) matches it, the same match the app shows (`api/autodone.mjs`, table `done_auto`, migration 0065).
`checked_off` (funnel_daily, the owner's Members funnel) means "checked off in the app" and leaves those server
check-offs out: a `done` row whose key is in `done_auto` with an activity id is not counted. A session the member had
already ticked before the watch synced stays theirs (its `done_auto` row has no activity id). `trained`, `trained_7d`,
`workouts_7d` and `started` are unchanged: the synced workout already counted, so nothing is counted twice. Before
migration 0065 runs, `checked_off` counts every `done` row as before. `stuck_push` (notifications on) counts a web push
subscription or an iPhone app token (`push_ios`).

## Strava

Strava data never goes into AI prompts, and since Dec 21, 2026 it is in no count either: Strava's API Policy 5.4 bars using it
for analytics, even as totals. `COUNTED` and `COUNTED_DONE` in `api/trained.mjs` leave out Strava workouts and the sessions the
server checked off because of one (`done_auto.src = 'strava'`). So a member who only trains through Strava counts as trained
once they check off a session, log a lift or log a workout in Mileset, and the counts step down on the day this went live.
"Not trained" can't be read as "didn't train" for a member with Strava linked: don't email them as if they were quiet. The view
`trained_unknown` (migration 0070) lists those member ids and nothing else.

# Revenue

`api/revenue.mjs` is the one place revenue is counted (HQ > Growth > Revenue, and the AI report). It reads
`subscription_payments` (one row per charge, a refund is a negative row) and `subscription_status` (trial dates, the day
renewal was turned off). `tests/revenue.mjs` checks every number against test Apple and Stripe webhooks.

- **MRR**: each active paid plan's price before store fees; a yearly plan counts as a twelfth.
- **After fees** is an estimate: Apple's rate from `APPLE_NET_RATE` (default keeps 85%), Stripe 2.9% + 30 cents. Don't sum
  `net_cents`: it is only filled in for members who came through a creator code.
- **Cancelled**: renewal turned off, refunded, or the paid time ran out, on the day it happened.
- Left out: Founding and comped members, the owner, robots, Apple sandbox and Stripe test-mode purchases (`test = 1`).

## Does everyone who pays have Pro?

`api/paid_check.mjs` (Dec 24, 2026) runs in the 15-minute job. It reads Stripe's running subscriptions directly, so a payment is
caught even when Stripe's messages never reach us, and our own Apple records plus any Apple notice no account has claimed. Someone
who paid or started a trial and has no Pro after 30 minutes becomes one alert on the owner's phone; if Stripe can't be read for 3
hours, that is an alert too. Pro left on after a full refund or an ended plan is only a count in HQ > Revenue. It never changes a
member. What it can't see: an iPhone purchase that neither Apple's notice nor the app told us about. `tests/paid_check.mjs`.
- Totals only. No member id, name or email leaves the code that counts them.
