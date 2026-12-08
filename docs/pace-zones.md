# Training paces: where they come from

Written Dec 8, 2026, with the "Training paces" setting (branch `claude/custom-pace-zones`).

## The pipeline

Every run target in Mileset comes from one object, `plan.P` (seconds per mile per effort: `E` easy range, `L` long range,
`M` marathon, `H` half, `T` threshold, `I` interval, `R` repetition, `G` goal). Everything reads it: the session cards,
Today, the Garmin export (`garminWorkout`), the calendar feed (`calIcs`), the voice coach (`plPace`), the coach's
context and the grading of finished workouts (`assess`).

1. **Setup** (`fitnessFrom`, plan.js). One marathon-pace number, everything else derived from it with Riegel
   (`t2 = t1 × (d2/d1)^1.06`):
   - a recent race or time trial (setup step 2, optional), or
   - a typed easy pace: marathon pace = easy − 80 s/mi, or
   - neither ("leave it blank"): a guess from weekly miles (easy 11:30 under 10 mi, 10:30 under 25, 9:30 above;
     profiles older than Nov 17 use 10:00).
   Then `E = M+60…M+110`, `L = M+45…M+100`, `T = (10K pace + half pace) / 2`, `I = 5K pace − 5`, `R = 5K pace − 25`.
2. **Synced runs** (`autoPaces` / `applyAuto`, Dec 2). Each Monday the last 8 weeks of runs move that one number:
   plan workouts by rep pace vs target (weighted by the effort rating), easy runs by pace × heart rate against the
   member's own first runs (or the effort rating with no watch). At most 1.5% faster / 2% slower a week, 8% overall
   from the profile; a race or time trial resets it at once.
3. **Workout feedback** (`feedback`). A workout more than 6 s/mi faster than target nudges that effort 5 s/mi faster
   and adds a rep; slower nudges it 5 s/mi easier. Capped at ±15 s/mi.
4. **Effort ratings** (`rpe`, `feel`). Steer 2 and 3 when there's no pace data, and weight workout evidence: a fast
   workout rated 9–10/10 counts little.
5. **Readiness** (`readiness`, `ADJ`). On low days the session text says to do one rep fewer and run the slow end of
   the range, or swap for easy. It doesn't change the numbers. **Heat** slows outdoor workout paces by a percentage.
6. **Your own paces** (new, below) sit on top of 1–2. 3–5 still apply on top of them, unchanged.

## Why a fit runner can get paces that are too easy

- **No race at setup.** Most members pick "None yet". Then paces come from a typed easy pace or the mileage guess.
  A fit runner who types a relaxed 9:30 easy pace, or runs 25+ miles a week and leaves it blank, gets marathon pace
  8:10 and interval pace ~7:06/mi, whatever their real 5K is. A 21:00 5K runner should be doing intervals near 6:40.
- **Easy pace is a weak signal.** Easy runs are run by feel and vary a lot between runners of the same fitness, so
  "easy − 80 s" can be a minute off at the fast end.
- **Auto-paces throw out the strongest evidence.** A workout whose reps are more than 10% faster than target is
  skipped as "a GPS glitch or a different workout" (`autoPaces`). The runner who is most under-paced is exactly the
  one whose reps come in 10%+ fast, so the plan never learns from them.
- **Slow catch-up.** Even counted evidence moves paces at most 1.5% a week and 8% in all, only on Mondays, and a hard
  effort rating (9–10/10) on a fast workout shrinks its weight to 0.1.
- **Feedback is capped** at 15 s/mi per effort.
- **Riegel from a long race** under-predicts short-distance speed for runners whose strength is speed.

The fix for all of these: let the member say what their paces are, or give a race time and derive them properly.

## Your own paces (`profile.paceZones`)

- Settings > Coaching and training > Training paces: five fields (easy, steady/marathon, threshold/tempo, interval/5K,
  repetition/mile), each showing its auto value. Empty = auto. "Reset to auto" per field, "Reset all to auto".
- Stored as a short history, newest last: `[{from: "YYYY-MM-DD", E, M, T, I, R, race}]`, seconds per mile (metric
  members type per km; it's converted). `E` is the fast end of easy; the range runs 50 s/mi slower, long runs 15 s/mi
  either side of that. Half pace and goal pace (without a typed goal time) are derived from the five; race predictions
  follow the race used, else the interval pace.
- **Never changes the past.** An entry applies to sessions dated on or after its `from`: the save day, or tomorrow when
  today's run is already done. `HP.paceAt(plan, date)` gives each session the paces it had. Finished workouts are
  still graded against the targets they were run to. The ±15 s/mi feedback nudges restart from zero on new paces.
- **Checks.** Each zone must be at least 3 s/mi faster than the one before. Out-of-range values are refused in the app
  (easy 5:00–20:00/mi … repetition 3:15–14:00/mi) and clamped in plan.js if one ever gets through.
- **Race helper.** 5K/10K/half/marathon time → VDOT (Daniels & Gilbert): `VO2 = −4.60 + 0.182258v + 0.000104v²`,
  `%max = 0.8 + 0.1894393e^(−0.012778t) + 0.2989558e^(−0.1932605t)`. Training paces are the speeds at 70% (easy, fast
  end), 88% (threshold), 97.5% (interval) and 105% (repetition) of VDOT; marathon pace is the predicted marathon.
  Matches Daniels' VDOT 50 table within a few seconds (tests/pace_zones.mjs). Shown before anything is saved.
- Flows to: session cards, Today, Training paces, Garmin workouts (re-sent on save, as any profile change), the
  calendar feed, the voice coach, the coach's context.
- Tests: `node tests/pace_zones.mjs` (zone math, validation, overrides into workouts/Garmin/calendar, past kept, the
  Settings screen in the browser). `--shots <dir>` saves light and dark pictures.

## Sign-up: add a "Know your paces? Add a recent race time" step?

**Recommendation: no new step.** Setup already asks it: step 2 ("Where is your running now?") has "A recent race or
time trial" with 5K / 10K / Half / Marathon / None yet and a time box, optional. A separate step would ask the same
question twice.

Numbers used (Vesper `read_ceo_state`, live funnel, Dec 7, 2026): 26 members, 24 built a plan (92%), 2 with no plan
48 h after sign-up, 11 trained (42% activation), 7 with a plan but no workout after 48 h. The drop that costs members
is after the plan is built (24 → 11), not inside setup (26 → 24), and with 26 members a one-step change can't be
measured: one member is ~4 points. Adding a screen to the part of the funnel that works, to fix a problem that only
shows up weeks later, is the wrong trade. Per-step guest drop-off (`guest_steps_7d` on `/api/admin/funnel`) needs the
owner's login and wasn't read for this.

What would help instead (not built): when a member picks "None yet", a one-line nudge on Training paces after their
first workout ("Ran a race recently? Set your paces from it"), which asks once they've already activated.

Because the step isn't worth adding, nothing was built behind a flag.
