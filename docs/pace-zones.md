# Training paces: where they come from (Dec 8, 2026)

Every run target in Mileset comes from one table, `plan.P` (seconds per mile), built in `plan.js`. The workout screen,
the Today card, the Garmin export (`garminWorkout`), the voice coach (`plPace`), treadmill speeds and the run grading
(`assess` / `feedback`) all read it. Change `plan.P` and every one of them follows.

## How `plan.P` is built

1. **Setup** (`fitnessFrom`): one number, the race the member gave at sign-up (5K, 10K, half or marathon). With no race,
   a typed easy pace (marathon pace = easy - 80 s), or a guess from weekly miles (9:30 to 11:30 easy).
   Riegel (exponent 1.06) turns it into 5K / 10K / half / marathon times, and the zones are:
   easy and long = marathon pace + 45 to 110 s, threshold = between 10K and half pace, interval = 5K pace - 5 s,
   fast = 5K pace - 25 s, goal pace = the goal time (or the predicted time).
2. **Paces that follow your runs** (`autoPaces` / `applyAuto`, Dec 2): once a week it re-scores that one number from the
   last 8 weeks. Evidence: a race or time trial (counts at once), plan workouts with laps or a typed work pace, easy runs
   with heart rate, or a typed effort. Moves at most 1.5% faster a week and 8% overall.
3. **Workout feedback** (`feedback`): a workout more than 6 s/mi off target moves that zone 5 s for the next ones, at most 15 s.
4. **Day adjustments**: heat slows outdoor targets by a share of the pace; low readiness says "run the reps at the slow end of
   the range" (the ±5 s band) or swaps the session; a pause eases the first week back.
5. **New: your own paces** (`applyPaces`, this change): a zone the member sets in Settings replaces steps 1 and 2 for that
   zone from the day it is set. Steps 3 and 4 still apply on top, by exactly the same amounts as before.

## Why a fit runner can get paces that are too easy

- **One old race, extrapolated.** Every zone hangs off a single result. A marathon is the worst one to start from: it is
  slowed by heat, fueling, pacing and low mileage, and Riegel then carries that down to 5K and interval paces. A runner
  whose speed is ahead of their marathon gets interval targets that are too slow. Example (made up): a 3:38 marathon gives
  intervals at 7:14/mi; the same runner's 21:40 5K would give 6:47/mi.
- **The auto update often can't see the evidence.** It needs heart rate on easy runs, laps on plan workouts, or a typed
  effort. Runs synced from Strava without heart rate and without an effort rating count for nothing. Base-phase workouts
  (the first weeks) are not graded at all, and runs over 50 ft of climb per mile are left out.
- **It moves slowly by design.** At most 1.5% faster a week, 8% in all, only on Mondays, so a big mismatch takes weeks to close.
- **Quick easy runs look like a problem, not fitness.** An easy or long run more than 20 s/mi faster than the easy range is
  marked "too hard", which never makes the paces faster.
- **No way to say so, until now.** The member could not set a pace anywhere; the only lever was re-entering a race in setup,
  which rebuilds the whole plan.

Paces are only half of "not hard enough": the early base weeks deliberately use short progression runs and fartleks.
Setting paces fixes the targets, not the session mix.

## The change

- Settings > Coaching and training > **Training paces**: easy, steady / marathon, threshold / tempo, interval / 5K and
  repetition / mile, typed in the member's units. Blank = auto, with the auto pace shown next to each box. "Reset to auto"
  per zone and for all. Stored as `profile.paces = {E, M, T, I, R, at}` in seconds per mile.
- **Fill from a recent race**: 5K, 10K, half or marathon. VDOT (Daniels & Gilbert): easy at 67% of VDOT, marathon from the
  predicted marathon time, threshold 88%, interval 98%, repetition = interval - 6 s per 400 m. Checked against Daniels'
  tables (VDOT 40 and 50) in `tests/pace_zones.mjs`. The zones are shown first and saved only with Save paces.
- **Checks**: easy slower than steady, steady than threshold, threshold than interval, interval than repetition (3 s apart
  at least); 3:00 to 20:00 per mile, clamped again when the plan is built. A typed zone that passes an auto one is refused
  with the auto pace named ("Repetition / mile is on auto at 6:54: set it too").
- **Past and completed workouts never change**: `paceOn(plan, date, done)` gives the paces in use before `at` (and keeps
  the previous set, one level back, after a second change or a reset). Grading of past runs uses them too, and earlier
  feedback nudges to a zone the member set are dropped from that day.
- Half pace is re-derived between threshold and marathon; race-day goal pace stays the goal time.

## Sign-up: should we add "Know your paces? Add a recent race time"?

**Recommendation: no new step.** Sign-up already asks exactly this. The "running now" step (guest step `q2`, setup step 1)
has "A recent race or time trial: 5K, 10K, Half, Marathon, None yet" with a time box, and an optional easy pace when the
answer is None yet. The member in this report answered it. The problem was what we did with the answer, which this change
fixes after sign-up, where it costs no one a step.

Numbers used (production D1, read Dec 8, 2026, counts only):

| Guest step (since Nov 8) | Visitors | From previous |
|---|---|---|
| door (app front door) | 479 | |
| q1 goal and race | 39 | 8% |
| q2 running now (has the race question) | 30 | 77% |
| q3 strength and body | 30 | 100% |
| q4 training days | 30 | 100% |
| made an account | 31 | |

Signed-up members with a plan: 24 of 26 (`funnel_daily`, Dec 8). The drop is at the front door (92% leave before the first
question) and q1 to q2 (23%). Once someone is past q2, nobody has quit on a question, including the race question that
already exists. A second race question would ask for the same thing again, and every screen before the account form is a
place a visitor can leave. With 30 people a month reaching q2, an A/B test could not detect a difference of a few people
either way.

The existing question gets answered: 24 of 46 saved profiles have a race time and 4 more an easy pace (the rest are mostly
plans without much running). One caveat: the "Plan your first week" first-run variant (`FR_SPLIT`, 50/50 for signed-out
visitors) skips these questions, so its members start from a mileage guess. No profile has come through it yet
(`fr: "week"`: 0). If that variant starts producing members, the place to ask is after the account exists, not a new
sign-up screen.

If we want more members to give a race: put a link to Training paces in the first-week email or on the Today card after
their first synced run, not in sign-up. No flag was built, because there is nothing to put behind it.
