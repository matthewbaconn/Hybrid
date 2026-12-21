# Mileset feature audit

Every feature Mileset has today, in plain words. **Check this before pitching or building anything**: if it's listed
here, it already exists, so make it easier to find or better rather than building it again.

Written Dec 1, 2026 (Matthew: "Do a deep review dive audit of the app just to see what it offers"), from the code on
main (app version 149: index.html, plan.js, api/worker.js, home/, hq/). Update it in the same PR whenever a feature
ships or goes away. Vesper's daily feature scout (vesper-relay `vesper/featurescout.py`) and the product lead's gap
scan read this file and the scout-have block at the bottom, and never pitch what's listed.

**Focus (Matthew, Dec 7, 2026):** Mileset is mainly hybrid training and nutrition/food tracking. Pitch first and build what
makes one of those better, simpler or easier to start; everything listed outside them stays, but isn't grown or put up front.
Good ideas outside the two can still go to him, labelled "Outside focus" and listed after the rest; never built without his yes.

**In short: 117 member-facing features in 11 groups (one line each below).** The biggest gap is between building a plan and doing the
first workout (below).

## 1. Sign-up and setup
- First run split (Dec 4): signed-out visitors get a variant once (`hp-fr` in localStorage, 50/50, `FR_SPLIT` in index.html; `?fr=week` or `?fr=current` to force). `week` opens on "Plan your first week": tap the days you can train (3 to 6), pick a goal (a race: 5K, 10K, half or marathon plus a race date, or lifting: build muscle, get stronger, lose fat and keep muscle) and the start day (Today, Tomorrow, Next Monday, Jan 1; `?start=jan1` pre-picks it). The next screen shows the 7 days from the start day built by plan.js with one plain line under each hard day (why it sits there), a change-long-run-day row, then Save my plan and the normal sign-up (no new fields). Profiles carry `fr: "week"`, which makes plan.js space hard days apart and keep heavy legs off the day before the long run (only for those profiles). Food, meal prep, grocery list and the HYROX calculator are not in the first run (they are in More: Food log and calorie targets, Meal prep and grocery list, HYROX calculator). `current` is the welcome page and questions below. PostHog first-run events by variant: docs/growth-tools.md.
- Welcome screen with the pitch, Founding 100 spots left, See my Day 1 first, Build my free plan, Create account, Log in, Look around with a sample runner.
- Day 1 preview before sign-up (Dec 3): a visitor taps a goal (plus a race date for a race), lifting days and a long-run day, sees tomorrow's workout and their first week built by plan.js, then "Save my plan, free for life" (plain "Save my plan" once the live Founding count is 0) opens the normal sign-up with the plan and the ?src= tag carried. Visitors only. Site visitors (Dec 3): a plan button on milesetapp.com (?go=plan, ?src=home..., a site referrer, or ?goal=5k/10k/half/marathon/fitness without a goal time) opens this Day 1 screen with the goal already tapped; "Skip, answer the full plan questions" goes to question 1 with the goal kept. Sports at sign-up (Dec 6): both quick screens ask the sport first (Running, Triathlon, Cycling, Swimming, HYROX, plus Lifting on the first-week screen), plus Other, where you type your sport (CrossFit, Orangetheory, Pilates…) and get an everyday plan with that sport scheduled by name and strength and rest around it (p.cardio "own", p.otherSport; also "My own sport" under Favorite cardio in the full questions), then its distance (run 5K to marathon or no race; tri Sprint, Olympic, 70.3, 140.6; ride 50K, metric century, century; swim 1500 m, 5K, 10K); the welcome chips add Triathlon, Cycling and Swimming, and ?goal=hyrox/tri_*/bike/swim site links open the quick screen with that sport tapped. Lose weight/maintain/build muscle, trail and calculator results with a goal time still open on question 1.
- Sample runner mode: a demo plan with sample workouts and watch data, nothing saved.
- Website calculator handoff: `?goal=` and `?gt=` pre-fill the goal and goal time.
- Sign-up source and referral capture (`?src=`, `?ref=`, referring site), sent with sign-up.
- Creator gift pages (Dec 9, `claude/wonderful-einstein-ubjuoc`, waits for Matthew's yes): `app.milesetapp.com/c/<code>` (or `?ref=<code>` / `?src=creator_<code>` on the app) shows a signed-out visitor "A gift from <creator>": the creator's round photo, a month of Mileset free, three checks and Get started into the normal sign-up, over the creator's clip (or photo) blurred and darkened with a slight drift. Creators (code, name, photo, optional clip, on/off) live in the `creators` table and are added or edited in HQ (Growth, "Creator pages", owner only). An unknown or switched-off code shows the normal page. The code is kept 30 days in the browser and sent as `referral_code` with the sign-up; the member gets `referral_code` and `referral_free_until` (sign-up + 30 days), shown in `/api/me` for iOS build 2. Stored only: there is no paywall yet, and Founding 100 members stay free for life regardless. A `referral_signup` event is logged and HQ shows visits, sign-ups and started per creator. `tests/creators.mjs`.
- Sign in with Google (Dec 7, 2026): "Continue with Google" on log in and sign-up, on (Dec 7: `GOOGLE_CLIENT_ID` in api/wrangler.toml, Google Cloud project mileset-search); empty turns it off; a new account still needs the 18+ / terms box. Sign in with Apple: not built (needs a paid Apple developer account).
- Password managers (Dec 7): the log-in and sign-up forms are marked for iCloud Keychain and Google Password Manager, so phones offer to save the password and fill it next time. Passwords save under app.milesetapp.com (every link and browser tab lands there); a Home Screen icon from before the Nov 21 move still runs at app.hybrdrunning.com, so its log-in and sign-up screens show a note pointing to the new address. `.well-known/assetlinks.json` tells Google Password Manager both addresses share logins.
- "Connects to" logos (Strava badge, Garmin, WHOOP, Oura, Wahoo, each in its own wordmark; Wahoo comes in through Strava until its direct link is live): welcome screen foot and under the sign-up buttons (moved from the top of the form Dec 7); no box behind them in light mode, Strava's orange badge there.
- Create account: first name, email, password, optional "where did you hear about Mileset", 18+ and terms checkbox.
- Plan preview on the sign-up screen ("Preview your hybrid week") when the plan was built first.
- Log in, password reset by emailed link (1 hour), Terms, Health and safety, Privacy.
- Consent gate for older accounts without accepted terms.
- Old-domain move from app.hybrdrunning.com to app.milesetapp.com.
- Setup wizard, 4 steps with a progress bar, saved and resumed for signed-in members. Running goals (Dec 10, plan engine v3, `NEEDS MATTHEW` PR): one question per screen instead (goal and race date, miles a week now, peak week with a suggested number from goal + current, a recent race or easy pace, run days, short days with a mile or minute cap for work shifts, lifting days (the plan's 2 picked to start) and experience, long-run day and start, about you), then a plan preview: phase timeline, weekly-miles bar chart, paces, a sample build week, and the peak and short days editable there. `tests/run_setup.mjs`, shared walk `tests/run_walk.mjs`.
- "Tell your coach what you want": free text parsed on the phone into goal, miles, run and lift days.
- Goals: Get fitter (lose, maintain, gain), 5K, 10K, Half, Marathon, 50K trail/ultra, Run fitter, HYROX, Sprint, Olympic, 70.3, 140.6, swim events (1500 m, 5K, 10K), cycling events (50K, metric century, century).
- Find my race: worldwide race search that sets goal, date, name and city (signed-in members only).
- Race date and optional goal time.
- Fitness step: miles a week, longest run, a recent race or easy pace; hours a week, swim level and longest ride for multisport; activity level and favourite cardio for everyday plans.
- Keep my running mileage switch and slider for everyday strength plans.
- Strength and body step: lifting days and experience, height, age, weight, goal weight (with healthy guardrails), sex, daily activity.
- Lay out your week: a 7-day grid of Run and Lift chips, double days, long-run day, tips.
- Where do you usually train (city or location) for weather and heat-adjusted paces.
- The start day is also asked on the first screen of the new first run (above).
- Pick your start day on the last step: Today, Tomorrow, Next Monday or Jan 1 (Jan 1 shows from mid-November). Days before it stay empty, Today shows "Your plan starts <date>" with what's first, and morning, bedtime and weekly pushes wait until then. `?start=jan1` or `?src=start-jan` pre-picks Jan 1. Change it in Settings > Race, training days and lifting.
- Building your plan screen, then "Your plan is saved. Day 1 is on Today."
- Setup guide after the plan (Dec 7; first meal step Dec 9): four full-screen steps. 0 Log your first meal (Dec 9): today's calorie and protein target, one button that opens the Food tab's own add sheet and photo picker (snap or pick a photo, then Add food reads and saves it), then the flow comes back showing the meal and what's left today; Skip for now goes on to the gear step. Then the original three steps, one tap each, all skippable, with progress dots and slide transitions. 1 Connect your gear (Garmin, Strava for COROS and Zwift, Apple Health; Oura and WHOOP for recovery; Wahoo, Polar and Suunto shown as coming soon), the existing connect flows, each marked Connected when done; a connect that leaves for Strava or Garmin comes back to the same screen. 2 When do you start (Today, Tomorrow, Jan 1, each showing what's first that day; shifts the plan like the start-day picker). 3 Your first workout: name, goal, a week preview and the session with one button (Start opens the phone coach for a run, Mark done for anything else, Add to calendar for a later start; on a rest day the next workout moves up to today). Opens on its own after a first plan, mid-flow (resumes where they stopped, any phone), and once for members who joined in the last 14 days without a workout; never after it is finished or closed. `?src=meta_day1` sign-ups land on the first-workout step. Settings > Setup guide opens it any time. Progress in settings.onb; `onboarding_step` events (POST /api/onboarding). Haptics on iPhone.
- Day 1 done (Dec 7): the first workout ever (Mark done, I did it, or the phone coach) shows a short "Day 1 done." screen with what's next.
- First-plan reminder sheet ("Day 1 is today" with Start Day 1 now, or "Want a reminder?"), with the iPhone Add to Home Screen guide.
- Day-1 card on Today with Start Day 1 now, See the workout, I did it, Link your watch.
- First-workout card on rest days (See it in your plan, Link your watch).
- First check-off toast ("The first one is the hardest").

## 2. Today screen
- Coach greeting that fits the day.
- Weather strip with the best 3 hours to run.
- Race countdown with week and phase, or week and phase pills.
- Sync line (Garmin, Strava, notifications).
- Plan not started (including a chosen future start day) and plan complete cards.
- Paused-plan card (with the time-off reason) with I'm back: start today; no morning check-in card while on time off.
- Source question for older members.
- AI coach consent card for Garmin members.
- Readiness card: watch readiness ring with sleep, HRV and resting HR against your normal, the coach's morning note, or a 5-question morning check-in, or Waiting for your watch.
- Cycle-aware training card for women (opt-in, stays on the phone).
- Today's workout cards with a big full-width Done (Dec 11, was I did it; on a lift day it opens "How did the lift go?": Did it as planned saves the suggested weight and the planned reps for each lift, bodyweight lifts reps only, lifts with no weight known yet left out, then checks it off; Change opens the lift log with those values typed in), See the workout, "Also today" for a second session, rest day.
- Can't do it today? Move it. Sick, hurt or away? Pause your plan (opens Time off).
- "Did you do today's Mileset lift?" (Dec 11): when a watch synced a strength workout that matches today's (or, if not answered, yesterday's) lift and no weights are logged, Today asks once: Did it as planned, Change, or Not now (hidden for that date, on the device).
- "Want a nudge to train?" (Dec 11): asked once on Today after the plan is built while notifications are off (at most 2 a day, never overnight): Turn on (web push, or Apple's push in the iPhone app) or Not now (saved on the account as `settings.notif_ask`); then a small card on Today asks again at most once every 7 days while they're off.
- Not checked off: did you do it? (I did it, Move it, Skip it) for the last 3 days.
- Training partner ask after the 3rd training day.
- Day-7 question ("What almost made you quit?") with a tip card.
- Fuel tile, morning weigh-in, Workouts, Weight and This week tiles.
- Fuel, then train card (Dec 19): on Today, once food is logged today or yesterday and today's session is still open with nothing checked off in the last 2 days, one card opens the workout; Not now hides it for the day. In-app only, no AI, push or email (tests/food_to_workout.mjs).
- Invite card (Bring 2 training partners) and Tomorrow preview.
- After a synced workout, the Edit workout sheet opens once; What's new; notification ask.

## 3. Plans and how they adapt
- Week card with phase, dates, 7-day strip that slides with your finger between weeks (springs back on a short drag; arrows glide it too) and weekly stats.
- Day cards with steps, pace, heart-rate zone or feel targets, fuel tips, the reason for the session, Move, Change workout, lift swaps, log weights and reps, Mark as done, and how it went.
- Base, build, peak and taper phases, an easier week every 4th, capped long runs, tapers by distance, gentler first weeks, walk-run intervals for beginners. Plan engine v3 (Dec 10, `plan.js` run3/buildRun3, PLAN_V 3): running plans climb from current miles to the chosen peak (`peak`) about 8-10% a week, a lighter week every 3rd (age 50+ or under 15 mi) or 4th, peak held 2-3 weeks, taper 3 weeks marathon/50K, 2 half, 1 10K/5K; no race = rolling base/build blocks. If the race is too close it caps below the peak and says so in one line. About 80% easy; strides/hills in base, threshold and intervals in build, race pace in peak; long run +1 mi a week up to ~30%, with medium-long runs at high mileage. Paces are VDOT-style zones from a recent race (or estimated) and follow logged/synced runs. Short days (`shortDays`) keep their cap and the miles move to open days; no hard run the day after heavy legs. Missed or extra weeks reshape the next 1-2 weeks (`adapt3`), never jumping volume. Carbs follow the day's load (rest/easy/hard/long). Existing running members keep every past week; weeks from Dec 21, 2026 (`V3_FROM`) rebuild on v3 from their recent volume, keeping days and lifting; the Garmin push sends them. `tests/plan_v3.mjs`.
- Lifting 0 to 4 days a week with full, lower, upper, durability and size splits; upper body the day before the long run.
- Your own week layout followed exactly, double days included.
- Drills for your sport (Dec 7): an Other member's typed sport maps to a family (field, court, ice hockey, combat, climbing, functional fitness, yoga/Pilates, dance, snow and skating, paddling, golf, hiking, or general; `HP.sportFamily` in plan.js). Sport days get a warm-up, "Your <sport> practice or game" and optional 10-15 min solo drills by phase; one sport session a week (when there are 2+) becomes a support session in the same slot and minutes (speed & agility, rounds, climber's strength, legs & balance...); lift days swap one or two exercises toward the sport (Nordic curls and Copenhagen planks for field sports, calves and face pulls for court, push work for climbers). Beginners get no sprints or deep jumps. Coach bar chip "What should I work on for <sport>?". tests/sport_drills.mjs.
- Readiness adaptation: amber trims the session, red means easy or rest.
- Rough night: easier options as buttons.
- Heat, wind and cold: today's outdoor paces (workouts, easy and long runs) slow for temperature and dew point (heat), wind over 6 mph (0.4% per mph, up to 5%) and cold under 32°F (0.2% per degree, up to 3%), with a note on the card; treadmill runs and other days unchanged.
- Shorter base for seasoned runners (Dec 8): a race time plus 20+ mi a week means 15% of the build in base weeks (at least one) instead of 40%, so real workouts start sooner. Weeks from Dec 14 on; mileage unchanged (tests/short_base.mjs).
- Pace feedback: paces adjust from how recent workouts went; an extra rep when they came in fast.
- Paces that follow your runs (Dec 2): every Monday the fitness behind all paces is re-scored from logged and synced runs (workouts vs target and effort, easy runs pace x heart rate or typed effort), max 1.5% faster / 2% slower a week and 8% overall; a race or time trial resets it right away; treadmill, trail, hilly, walk and glitch runs left out; Today card and Training paces note when they move; switch on Training paces. Dec 8: runs with no heart rate count too (4+ mi runs that keep coming in quicker than the easy range), base-week sessions count by feel, and paces from a mileage guess may come down 15% (tests/pace_evidence.mjs).
- Run by pace, heart rate or feel; treadmill per run or as the default.
- Your own training paces (Dec 8): Settings, Coaching and training, Training paces: easy, steady/marathon, threshold/tempo, interval/5K and repetition/mile, each showing its auto pace; a typed pace overrides that zone from today (workout screens, Garmin workouts, voice coach), Reset to auto per zone or all; fill every zone from a recent 5K/10K/half/marathon (VDOT-style), previewed before saving; order checked, 3:00-20:00/mi; past and completed workouts keep their paces.
- Move a day within a week, put it back, move a missed day forward, skip. Move and Skip work on every workout type (run, long run, strength, HYROX, swim, bike, cross-training; Dec 10). A skipped workout stays on the plan as "Skipped" (profile.skips), is not missed or overdue, leaves the week's miles, the watch (removed on the next Garmin push) and the day's food target, and nothing is added in its place; Put it back undoes it. The move sheet suggests the best open day (no hard day beside it, not the day before the long run).
- Time off (Dec 10; was Pause the plan, 3 days to 2 weeks): reason (sick, injured, surgery or recovery, travel, other), a start day up to a week back, until 3 days / 1 week / 2 weeks / a date (up to 13 weeks) or until I'm back (open, 120 days at most). Paused days rest and aren't missed; morning check-in, wake, bedtime, weekly and stress pushes stay quiet (HP.pauseOn guards in api/worker.js). Nothing missed is put back: the next 7 days (under a week off) or 14 days (a week or more) ease in from 80% down to 40% of planned miles by length of time off, injury and surgery a step lower, travel a step higher, all runs easy (HP.rampOf). End early (I'm back), extend or change dates. From Today, Settings > Coaching and training > Time off, or press and hold a day in the Plan tab's 7-day row (that menu also has Move and Skip).
- Week view colors (Dec 10, colors reworked the same day): under each date in the Plan tab's 7-day row and in the month calendar, one block per session colored by kind: easy run blue, tempo or intervals amber, long run indigo, strength red, cardio or cross-training cyan, race day a gold diamond, rest a small grey dot. States: solid = done, outline = planned, faded and struck = missed, thin line = skipped, grey hatch = time off, grey dashes = busy. Checked for contrast in light and dark and under the three common color-blindness types (tests/cat_colors.mjs; race also differs by shape). A key under the row, tucked away until opened (hy-wkkey); the small kind dots on day cards use the same colors.
- Month calendar (Dec 10): the calendar button in the Plan header opens a month grid; each day shows its workouts as short labels in their kind's color ("Easy 3", "Tempo 5", "Long 8", "Lift", Rest, Busy, Off, an added race by name; at most 2, then +N); swipe or arrows change month, tap the month name to jump to any month or year, Today comes back, tap a day to open it on Plan. Its ⋯ sheet: Pause training (opens Time off), Add race or event, Mark busy days, Move a workout, Show/hide color key, Weekly totals.
- Added races (Dec 10): profile.events [{date, name}], up to 20. That day becomes one race session (gold diamond), the day before turns easy; the goal race date can also be changed there, rebuilding the plan from this week (HP.applyEvents).
- Busy days (Dec 10): profile.busy, up to 120 dates the member can't train. That day's workouts move to the best open day in the same week (rest day first, later before earlier, never two hard sessions on one day, no leg day before the long run); with no room they stay skipped, not missed. Time off wins over busy (HP.applyBusy).
- Send to watch (Dec 10): a row on the Plan tab under the week's totals opens one sheet: Garmin sends the next 7 days (same as Settings, Devices and apps; Connect or Reconnect when needed); Apple Health shows Coming soon (not live).
- Weekly totals (Dec 10): in the calendar's ⋯ sheet, each plan week's done vs planned miles and sessions, this week highlighted.
- Change goal, rebuild from this week, logs kept.

## 4. Workouts (running and strength)
- Today's session screen with Outside or Treadmill (Dec 8: a card with each step's belt speed and incline, km/h for metric, hill sprints at 6%; the Garmin workout's steps carry the same belt speed and incline), heat note, race splits and race fueling on race day.
- Start with my phone: a voice coach that calls each step, counts down, vibrates, tracks GPS distance, keeps the screen awake; finishing (half the planned time or more) saves the workout, checks off the session and opens the how-did-it-feel sheet by itself; finishing earlier opens a pre-filled log.
- Start guided (Dec 7) on lift days and on circuit, HYROX and rounds days: a full-screen timer. Lifts: exercise, "Set 2 of 4" and reps, Done set starts a rest countdown (the plan's rest, else about 2–2½ min for main lifts, 75 s accessories, 60 s core), Skip rest and +30 s, next-exercise preview, timed holds count down. Rounds: the session's own words ("N rounds, X s on and Y s off: a · b", "N × X min, Y rest", "N × (…)", HYROX rotating stations) become a work/rest timeline with a 3-2-1 at each change; untimed parts wait for Done. Pause, end early, then Save and check off (minutes, and for lifts the weights form after). Voice coach and beeps are two switches on the timer and in Settings, Coaching and training, shared with Start with my phone and kept on the phone (hy-voice, hy-beep); vibrates where the phone allows; keeps the screen awake.
- Strength sessions with a Swap per exercise, log weights and reps, suggested next weight and reps.
- My workouts: build up to 30 custom workouts, log them, see progress per exercise.
- Log a workout: run, strength, bike, swim or another sport; an easy-ish sport can stand in for an easy run.
- Check-off by tap; Strava, Garmin and other watch workouts check off on their own, in the app and (Dec 11) on the server too (`api/autodone.mjs`: every cron run matches workouts synced in the last 3 hours to the plan, so emails, HQ and pushes count them; a session the member unticks is never added back).
- Change workout: pick from the library, swap exercises or make your own; syncs to Garmin.
- Edit workout: name, how it went, sport, tag, feel, private notes, shoes.
- Workout recap after each workout: centred hero with the session's numbers, streak, the week as one segment per planned session, coach's note, what's next, effort, ask your coach, share, then Done and Back to my week (Plan tab).

## 5. Activities, progress and recovery
- Activities feed grouped by week with filters, maps, heart rate, climb, effort and how it compared with the plan.
- Grade-adjusted pace (Dec 5): hilly runs show what the pace is worth on flat ground, on the feed card ("8:43/mi on flat") and the run's page, estimated from total climb; hidden on flat, treadmill, indoor and glitchy runs.
- Workout detail: big map, rename, splits with the fastest lap, AI review, share image, delete, View on Strava.
- Cardiac drift (Dec 15): every run of 20 minutes or more with lap heart rate shows how much heart rate climbs for the same pace, first half against second half: Steady heart (under 5%), Some drift (5 to 10%) or Big drift (over 10%), with a note when the laps were intervals. The first 5 minutes are left out as a warm-up before the halves are cut (Dec 16), and the card says so.
- Export workouts as CSV (Activities, bottom): every workout all time plus logged lifts, in miles; share sheet on phones, download elsewhere.
- Progress chart: 12 weeks of run miles or training time.
- Race prediction against your goal.
- Training load (this week against your last 4) and fitness, fatigue and form.
- Where your time went (30 days): easy, moderate, hard and heart-rate zone time.
- Personal records: longest run, fastest mile, 5K and 10K pace, biggest week.
- Strength progress per lift with sparklines.
- Plan details: race predictions, training paces, weekly miles or hours, weight and calories, your setup.
- Progress tab, version A (Dec 22, Build 11): large title Progress with a Recovery | Progress switch that remembers the last side. Progress: a status word (Building, Holding, Recovering, Easing off, Overreaching) from fitness and form, the fitness ring with its 6-week change and form, Load / Plan done / Streak tiles, fitness and fatigue for 14 days, the race prediction against the goal, weekly volume for 8 weeks (run, strength, other), Easy vs hard this week (aim about 80% easy), strength per lift with estimated one-rep max (Epley), records with stars; the older cards stay under More numbers.
- Recovery (same tab, Dec 22): readiness ring with a chip and one sentence naming today's plan, What's driving it (HRV, resting HR, sleep, recent load against your normal), Body Battery and Stress for Garmin, WHOOP recovery for WHOOP, HRV / sleep / resting HR charts (tap for 7, 14, 30 or 90 days with low, high and average; only the last 3 weeks are kept), Muscle freshness (legs, upper body, core over 72 hours from plan lifts, logged lifts and runs), a note that sleep stages, SpO2 and skin temp aren't saved yet, and how the plan adapts.
- Sleep stages on Recovery (Dec 22, Build 11): under the 7-night sleep chart, last night's deep, REM and light sleep as one bar and a plain list (time and percent), hours asleep and awake time, the source and the typical adult ranges. Only when the night's own tracker sent all three stages: Garmin, Oura, WHOOP and Polar (server: migration 0069, `health_nights.deep_m/rem_m/light_m/awake_m`, never sent to the AI). Apple Health nights show no stages yet (the Shortcut collapses stages to "asleep"). tests/sleep_stages.mjs.

## 6. Food and fueling
- Fuel today: calories left and protein, carbs and fat against targets set from your body, activity and training. Protein is 0.9 g per lb of body weight (1.0 when gaining); when losing toward a goal more than 15% below current weight it is 1.0 g per lb of goal weight, with a one-line why under the macros.
- Food log for the last 30 days by meal.
- AI food read from a description or a photo.
- Manual entry and barcode scan (Open Food Facts).
- Meal prep and grocery list: 2 AI preps a week sized to your targets, for your eating style.
- More menu shortcuts (Dec 4): Food log and calorie targets (the Fuel screen), Meal prep and grocery list, and the HYROX calculator (opens milesetapp.com/hyrox-pace-calculator in a new tab). None of them is part of the first run.
- Food tab (Dec 6, `food` in the bottom bar): one place for everything food. A 7-day strip (tap a day to see its meals, each bar is how much of that day's target was eaten), calories left as a ring with protein, carbs and fat bars, what training adds to that day's target ("Long run day · +480 cal", from the plan's planned burn until a workout is logged), the day's meals by Breakfast, Lunch, Dinner and Snacks with remove, one Add food button (a sheet with photo, describe, scan a barcode, recent foods, or type the numbers; photo and describe stay when the AI coach is off: only that photo or text is read, and a photo asks "Send meal photo to AI?" first (build 11, Dec 18)), a 7-day average of calories and protein against the targets (full days only, today not counted, build 11), and Plan ahead rows to Meal prep, Grocery list and Race fueling. It reads the same food log, targets and plan as the Food targets screen (was Fuel and food; Today's card is "Food" and opens this tab, build 11) and adds no AI calls, endpoints or data. The bar is Plan, Food, Today (dead centre), Progress, Activities; More and Settings sit in the Profile sheet (option C, Dec 19): a round button with the member's initials on Today's large-title row (at the header's right on the other tabs; no ••• or gear, and no watch badge on Today) slides up an iOS page sheet with the member's account row, Goal race and Connected tiles (the linked watch and when it last updated, opening Devices and apps), then grouped lists: Training (My workouts, Log a workout, Find a race, Meal prep and groceries, More), Settings (Devices and apps, Coaching and training, Notifications, All settings), Support (What's new, Help and support) and Log out. Every row opens a screen that already existed; Today's readiness and Add food tiles sit in a row under the countdown.
- Add food from Today (Dec 8, `todayfood` in index.html): the Add food button at the top of Today opens the Food tab with three choices: scan a barcode, take a photo of your food (read straight away, no extra tap; shown when the AI coach is on), or enter it yourself. A link opens the other ways (describe it, recent foods). Once the food is added the sheet closes on the food diary and the new entry lights up for a moment. Before this, the Today button sent every photo to the barcode reader, so a photo of a plate always failed.
- Race fueling and hydration plan (carbs, fluid and sodium per hour, gels and bottles).
- Sweat test.
- Weigh-ins with a 7-day average, body weight chart, calories over the last 7 days, 14-day calorie check.
- Fuel tips before, during and after each session.

## 7. AI coach
- Message your coach: a chat that knows your plan, workouts, sleep and recovery, with suggested questions.
- Coach bar (Dec 8): a slim glass bar above the tabs; tapping it grows the chat out of the bar and closing shrinks it back in (swipe down also closes).
- The coach can offer to move a day, change a workout or open a screen; nothing changes until you tap.
- Change your week through the coach (Dec 14, 2026): ask for different run, cardio or training days, exact lifting days or a number of lifting days, a new long-run day or a new race date; the coach offers the change, the member sees the new week Monday to Sunday and taps Confirm, and the plan rebuilds from today the same way Settings > Race, training days and lifting does (logs stay, Undo on the toast). Same rules as setup per plan type (askWeekOf in index.html; askPlanAction in api/worker.js checks what the AI sends).
- Tell your coach how you feel; Go deeper with your coach on the detail screens; Ask about this on reviews.
- AI morning note, workout reviews and meal preps.
- AI opt-in switch. Strava data never goes to the AI.

## 8. Watches and apps
- Strava: connect, auto-sync, sync now; COROS, Polar, Suunto, Wahoo and Zwift come through Strava.
- Strava waitlist (Dec 6, 2026): Strava caps the app at 10 connected athletes. A member who hits the cap is put on a waitlist, sees "On the Strava waitlist · #n" instead of a Connect button, and gets one push (and a Connect button) when a spot opens. One tap connects; Strava's own approval screen still needs them.
- Garmin: connect; workouts, sleep, HRV, resting HR and stress come in; the next 7 days of workouts go to your watch with targets, updated when the plan changes.
- Apple Health, two paths on one screen (Dec 7, 2026; Settings, Devices and apps, Apple Health). Workouts: Apple Watch runs through Strava (one tap connects Strava, then two picture steps turn on Strava's own Health sync); the server spots a Strava workout recorded on an Apple Watch and shows "Apple Health connected · last synced X ago" with Sync now. Recovery (optional): an iPhone Shortcut for sleep, resting HR, HRV (and weight, steps on the current Shortcut). The server also takes the Apple Health to Mileset Shortcut v2 at /api/apple/sync: a one-time setup code on its first run, the last 7 days on every run, each sample stored once by id so missed days fix themselves, partial posts saved with reasons, workouts from both Strava and the Shortcut counted once. The v2 Shortcut's link isn't published yet (SHORTCUT2_URL), so the screen shows the current Shortcut's steps until it is. Status per path, a Fix it button, and a Today nudge after 48 h with no recovery sync. Tested by tests/apple_v2.mjs and tests/apple_health.mjs.
  - Recovery Shortcut published (Dec 8): `SHORTCUT2_URL` is the real iCloud link (Matthew built it; checked action by action). The daily automation card says Alarm, Is Stopped. Today shows one Apple Health row on an iPhone with the v2 Shortcut: "Sync last night" (runs it) until today's sync is in, and after 48 h quiet the reminder with Sync now and Fix it; Not now hides it for the day (tests/apple_health.mjs part 7).
- Direct device links, built Dec 3, 2026 and hidden until each maker's keys are set (Oura and WHOOP are live since Dec 5; Wahoo goes live on its Production keys; Polar and Suunto wait on keys and show "Coming soon"): Oura, WHOOP, Polar, Suunto, Wahoo, plus COROS once its docs are checked. Connect and disconnect in Settings; workouts, sleep, resting HR, HRV, sleep score and recovery/readiness come in (14 days on connect, then every 2 hours). Garmin wins over a device, a device over Strava; device data never goes to the AI coach or crew boards for now. Wahoo (Dec 7, 2026): also a webhook (<worker>/api/wahoo/webhook, checked against WAHOO_WEBHOOK_TOKEN) brings a finished ride or run in within moments; WAHOO_ENV "production" (live for every member once the keys are set; "sandbox" would limit it to the owner); WAHOO_PLANS "1" would also ask for plans_write (off, nothing sends plans yet). tests/wahoo.mjs.
- Official partner logos (Dec 5, 2026), kept quiet: one muted logo row with no label (Dec 8, Matthew: it read "Works with Compatible with Strava"; white Strava, Garmin and WHOOP logos, Oura as text) on the homepage and sign-up screens, and a 36px Garmin or WHOOP tile on its Devices card. Where a workout came from is plain text ("Thursday · Garmin"); recovery says "From WHOOP". Strava, Garmin, Oura, WHOOP and Apple Health use one small red-outline Connect button; Polar and Suunto say "Coming soon" in muted text (Wahoo too until its keys are set, then Connect). Oura has no logo (its files are only in its brand portal). Files and sources: brand/README.txt; checked by tests/brand.mjs.
- Weather (Open-Meteo) with city search or your location and your usual run time.
- Shoes with mileage.

## 9. Reminders and emails
- Two-a-day budget (Dec 11, `api/member_push.mjs`): every member reminder push shares a limit of 2 a member's local day, never the same kind twice, none from 22:00 to 07:00 (opened up for an earlier chosen morning or a later bedtime); a lower-ranked push gives way to a higher one still due that day. New pushes: an evening reminder (18:00) only if today's workout isn't done, "Workout checked off" after a watch workout checks itself off, and on Sundays a recap of the week at 18:00 in place of the evening reminder; Settings > Notifications has switches for the evening reminder and the Sunday recap. In the iPhone app the same pushes come through Apple's push service (Settings > Notifications > Training reminders; needs `APNS_KEY` and `APNS_KEY_ID`), which replaces the app's own fixed "Time to train" local reminder; the meal reminder stays local. Tapping one opens Today or Training.
- Push reminders, each with its own switch: morning check-in or readiness on waking, recap after each workout, Garmin stress nudge, Monday weekly recap (counted in the plan's own unit: miles for running plans, ride time for cycling, yards for swimming, sessions and minutes for everyday, lifting and own-sport plans), bedtime, test push.
- "Your first workout is waiting": one push, or an email if notifications are off, 12+ hours after the plan if nothing is done.
- Welcome email with the Founding Member number.
- Day-7 email to members with no plan and no activity.
- Weekly member email of what's new (Fridays), sent from "The Mileset Team" (Dec 16; welcome, first-workout, plan and trial emails are signed The Mileset Team too, written as "we"): the member's name and one line on their week at the top, then feature boxes picked by impact (one big box with a drawn preview of that screen, two small ones; only live features, food tracking always in; an older strong feature comes back when a week has nothing big; api/weekly_features.mjs, api/weekly_mail.mjs, icons in brand/email/), and one red Open Mileset button, one-off member updates, unsubscribe in every email.
- Live calendar link (Dec 6): Settings > Notifications > Your calendar > Sync to calendar makes one private link per member (`/api/cal/<token>.ics` on the API, table `cal_tokens`, migration 0049). Buttons: Apple Calendar (webcal://), Google Calendar (calendar.google.com ?cid=), Copy link (Outlook and others). The calendar holds the member's planned workouts from 7 days ago to 8 weeks ahead at their usual run time, built by `HP.calIcs` in plan.js, and calendar apps refresh it every few hours (member-facing words never say "subscribe": Matthew, Dec 6, it sounds paid), so plan changes show up on their own. Reset link (old link stops working) and Turn off. The one-time 14-day download (Dec 1, `mileset-workouts.ics`, 30-minute alerts) stays as "Download once", and is the only option for guests and the sample runner. `tests/cal_feed.mjs`, `tests/calendar_add.mjs`.

## 10. Sharing, invites and crews
- Share images: stats, big numbers, route, splits, heart rate and photo card.
- Invite a friend with your link, your invite stats, and a reward (a plan review from Matthew) after 2 friends build a plan.
- Founding 100 banner and Founding Member badge.
- Crews: private groups with a weekly challenge and leaderboard.

## 11. Settings, help and the app itself
- Account and profile: body and goals, email, password, delete account.
- Coaching and training: race, training days and lifting; pause; heart-rate zones; running preferences; AI switch.
- Devices and apps (Dec 8, 2026 redesign): grouped lists like the rest of Settings. Linked first (status and last sync), then Connect a watch or app (the whole row is the button; Join waitlist when Strava is full), then Works through Strava and Works through Apple Health as compact rows, then Workouts on your watch and Sleep and recovery from, and Disconnect rows at the bottom. Light and Dark.
- Notifications; Help, Report a problem, FAQ, How Mileset works.
- What's new with "Show me" links.
- Tab bar (Dec 8): frosted glass in Dark and Light, a red highlight that slides to the tab you tap, the Mileset mark on Today.
- Appearance: Dark (default), Light or System (follows the phone), in Settings > Appearance; saved on the device, applied before the first paint so it never flashes.
- Units (Dec 7): Imperial (mi, min/mi, lb, ft, in, °F, oz) or Metric (km, min/km, kg, m, cm, °C, ml), in Settings > Units and asked at the top of setup ("Miles or kilometers?"). Saved on the account (`settings.units_pref`; missing = imperial, so everyone before Dec 7 stays on miles); a new sign-up gets metric when the device locale isn't US, Liberia or Myanmar. Stored and plan data stay in miles, sec/mile and lb: one shared utility (`units.js`, `HU`) converts at display and input, plan text included. Switching re-renders at once and re-sends the Garmin next 7 days with km step names (distances and pace targets were already meters and m/s); the voice coach calls splits per km; the AI coach is told the unit; pushes and the weekly push follow it. CSV export stays in miles.
- Install to the Home Screen (Android one tap, iPhone guide); opens a saved copy when the network is slow; updates itself; refreshes on a new day.

## Not member-facing (for reference)
- Website: home page, race pace, fueling and HYROX calculators, training load check, plan pages (5K beginners, half for lifters, marathon that adapts to sleep, HYROX, triathlon), comparison pages, train together, ambassadors, links, partner club and gym pages.
- Embeddable HYROX calculator (Dec 6): other sites can drop the calculator in with one iframe from `/embed/hyrox-pace-calculator` (same math as the main page via `home/hyrox-math.js`; no cookies, storage, Clarity or visit counting). Only `/embed/` pages may be framed (`api/security.mjs`). A "Powered by Mileset" link under it opens `/hyrox-pace-calculator?src=embed&site=<host>` in a new tab; the main calculator page has an "Add this calculator to your site" section with a copy button. `tests/embed_calc.mjs`.
- Free plan PDFs (Dec 6): "Download the free PDF" on /hyrox-training-plan (8 weeks) and /half-marathon-plan-for-lifters (10 weeks), no email gate; files in `home/plans/`, built by `tools/plan-pdfs.mjs`, each ends with a plan-builder link tagged `?src=pdf_hyrox` or `?src=pdf_half`. `tests/plan_pdfs.mjs`.
- Website ambassador applications: "Apply to be an ambassador" on the home page and /ambassadors#apply opens a short form (name, email, Instagram or TikTok, sport, training); saved by `/api/apply` (spam checks, one per email per 30 days), Matthew gets a push and an email, owner-only `/api/admin/applications` lists them, HQ state counts new ones.
- Home page sample week: pick a goal (half, 5K, marathon, HYROX, triathlon, get fitter) and the week changes; the main button opens a plan for that goal.
- Members screen in the app (Matthew only, More > Members, Dec 7): each member's linked apps (Strava, Garmin, Apple Health, Oura, WHOOP, COROS, Polar, Suunto, Wahoo) with last sync and a red flag when a link needs a reconnect or has sent nothing for 48h+; training by the one trained definition (first workout, last 7 days, total, last); plan, sport, race, food logging, check-ins; join date, source, Founding number, sign-in, email status. Filters: not trained, no plan after 48h, linked app broken; sort newest or most active. Totals match HQ.
- HQ (Matthew only): overview, growth and money, office live board, approvals with his owner passcode, system and logs.
  AI report (Dec 9): the header's "AI report" button exports the whole business state (counts only) as Markdown or JSON for any AI (docs/hq-ai-report.md).
- Tracking: sign-up source, page views, the daily funnel (signed up, plan, trained, 72-hour activation, day-7 active).

## Not built yet (often asked for elsewhere)
Workout export as FIT or GPX files (CSV export is built), workouts that work fully offline, a home-screen widget, native
Wear OS, Coros or Polar links (they come through Strava today), Apple Health workouts straight from the
Shortcut (built on the server, waiting for the v2 Shortcut link), training load that counts lifting, HYROX station workouts with distance
targets. The daily feature scout ranks these against what people ask for.

## Biggest gap: from plan to first workout
HQ funnel, Dec 1, 2026: **18 members, 15 built a plan, 6 logged a first workout (33%)**. The drop is after the plan:
9 of the 15 who built one never trained. Zero sign-ups in the last 7 days.

What gets in the way, from the code:
1. **Landing on a rest day.** The plan starts on Monday of this week, so a new member can open Today on a rest day with nothing to do but "See it in your plan". The Day-1 reminder sheet only shows when today has a session.
2. **Body stats are required for every goal.** Height, age and weight must be typed before the account, even for a 5K runner; it's the only step with several required fields.
3. **iPhone members leave Day 1 with no reminder.** Notifications on iPhone need Add to Home Screen first, so most iPhone visitors get no reminder at all; the server's one "first workout" push or email is the only nudge, and a failed push is never retried.
4. ~~**Today is crowded on day 1** (pause, invite and fuel cards before any training).~~ Fixed Dec 7 (claude/day-one-today): until the first logged workout, Today shows only the workout (or Your first workout with Do it today on a rest day), a not-checked-off day, the AI-consent ask, the header's Add food button (Dec 9) and the coach bar; the rest comes back after the first workout.
5. ~~**Lift-only logs don't count.** Logging weights without tapping I did it still reads as "never trained".~~ Fixed Dec 7 (claude/fix-lift-counts): saving a lift session's weights checks it off, and the app and HQ funnel count logged lift sets as training.
6. ~~**The phone-run path needs an extra Save** at the end and misses the first-workout toast.~~ Fixed Dec 2 (claude/fix-phone-run-logs-itself): a finished phone session logs and checks off by itself.
7. **Race search is hidden before sign-up**, so a visitor who skips the date gets a plan for a made-up race 12 weeks out.

Pre-built fixes waiting for Matthew's yes (Dec 1): Do it today on a new member's rest day (1), quicker plan setup with
height and age optional for race goals (2), and add workouts to the phone's calendar (3).

## Rule for pre-built changes: previews
Matthew, Dec 1, 2026: "When I tell you to do something, I want you to do it and then send me a preview of it, not just
a bunch of words. I want a preview of what it looks like, or what it does, or how it works, in simple, plain language,
and then I'll approve it." Every change built for his yes comes with phone and desktop screenshots of the preview
build, before and after, plus the 2-4 sentence plain description: add a scene to `tests/preview_shots.mjs` and push
the `claude/preview-shots` branch with your branch in `PREVIEW_BRANCHES`; the pictures land on the branch
`preview-out/<run id>`.

<!-- scout-have:start -->
run_and_lift, reschedule, pause_injury, own_workouts, nutrition, audio_cues, beginner, price, social, hr_zones,
readiness, progress_stats, treadmill, race_plan, adaptive_paces, day1_preview, first_run_week, calendar_sync, metric_units, sport_drills, guided_timer, custom_paces, peak_build, short_days, plan_preview, watch_autocomplete, push_budget, ios_push, cardiac_drift
<!-- scout-have:end -->
