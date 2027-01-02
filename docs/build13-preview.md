# Build 13 preview list

**Released January 1, 2027 with version 479 (#877): every name below is open to members, listed one by one in `BUILD13_OPEN`
(`api/wrangler.toml`); `connectask` starts counting on `CONNECT_FROM` (2027-01-01).** To switch one feature off, take its name out of that
list and deploy; nothing else changes and nothing a member saved is lost. `nav` needs `simple`. The rest of this page is how the features
were held, and how to hold the next ones.

Matthew, Dec 23, 2026: new Build 13 features stay off for members, on the web and in the beta, until Apple approves Build 13.
Bug fixes don't wait; they ship as usual.

One list holds all of them: `api/build13.mjs`. While a feature is on it, two accounts have it: Apple's review account
(`not_members` rows with `why = 'review'`) and Matthew's own (so he can try it on TestFlight). Everyone else has nothing.
The list only reads `not_members`. **Never add an account to `not_members` to give it a feature**: that table decides who
counts as a member.

## Put a feature on the list
1. Add its short name to `BUILD13` in `api/build13.mjs`.
2. On the server, before anything it does: `if (!(await B13.ok(env, user.id, "name"))) throw new HttpError(404, "Not found.");`
   Code outside `api/worker.js` gets `B13` passed in (see `b13` in `api/community.mjs`). A name that isn't on the list throws.
3. In the app, draw it only when `me.features.name` is true (`/api/me` sends every name). A feature that lives only in the
   app needs just this step and step 1.
4. No What's new entry while it's held.
5. If it does something in the background or for other people's screens, check there too, not only on its own button.
6. Test both sides: `--var BUILD13_OPEN:name` for on, no variable for held (`tests/auto_share.mjs` does both).
7. Add it to the table below and name it in Apple's review notes.

## Apple's review notes for Build 13 must name every held feature
Apple doesn't allow hidden features. `docs/review-notes.md` must say, for each row below: what it is, where to find it, that the
review account has it now, and that every member gets it when Build 13 is released. The server half has to be live (merged,
still held) before Build 13 is submitted, or the reviewer won't see it.

| Name | Feature | Where the reviewer finds it | In the review notes |
| --- | --- | --- | --- |
| `autoshare` | Share workouts automatically (#852) | Activities > Friends, and your own profile | Yes |
| `raceplan` | Race day plan: a pace for every mile, fuel and race morning | Today > the race name at the top > Race day plan | Yes |
| `nextmeal` | The next meal's size, from what was already eaten | Food, at the bottom of today's calories | Yes |
| `weekreview` | The week in review: what went well, one thing to work on, the week ahead | Today, Sunday evening to Wednesday, after a full week on a plan (if a workout was missed yesterday, More for you) | Yes |
| `effort` | VO2 max estimate, and effort out of 10 on every workout | Progress > More detail > Easy and hard time, and any workout in Activities | Yes |
| `simple` | Simpler screens: Today, Progress, Log a workout, Plan, paces for new runners, "I'm not running yet" at sign-up | Every tab. The sign-up button shows only once the name is open to everyone (nobody is signed in there) | Yes |
| `classes` | Classes: the plan counts a class you go to every week (#858) | Plan > Adjust plan > Classes | Yes |
| `weekswap` | Swap two weeks of a plan | Plan > Adjust plan > Swap two weeks | Yes |
| `dragday` | Drag a day to another day of the week | Plan: press and hold a day, then move your finger | Yes |
| `eatplan` | Food numbers in sign-up and Plan: each day's calories to eat | Plan: under each day. The sign-up box shows once the name is open to everyone (or right after the account is made) | Yes |
| `longdays` | Long ride day and long run day, picked apart (triathlon plans only) | Plan > Adjust plan > Long days, on a triathlon plan (Adjust plan > Goals changes the race). The sign-up wording shows once the name is open to everyone | Yes |
| `weekmix` | How many swims, rides and runs each week (triathlon plans only) | Plan > Adjust plan > Each week, on a triathlon plan | Yes |
| `tabtips` | A short guide the first time each tab is opened: one or two steps pointing at the real thing, with Skip | Today, Plan, Food, Progress and Activities, once each. When the name is open, only members in their first 30 days get them | Yes |
| `calmstart` | A calmer start: after "Your plan is ready", one question (when do you start?) instead of four pages, less text on day one, one card on an empty Activities tab | A new account, once the name is open to everyone (or the setup of an early account) | Yes |
| `widget` | Home and lock screen widget: today's workout and the calories left. The iPhone's widget list can't hide it, so a held account's widget says it isn't on yet | Hold the Home Screen > Edit > Add Widget > Mileset (open Mileset once first) | Yes |
| `overlays` | Share overlays: a page of see-through pictures (up to five layouts for a run, four for a lift, at least two for anything), tap to copy, or drag one onto your own photo. Start and finish of a route stay hidden. Replaces the older share screen and its full pictures. Drawn only in the app (`share_looks.js`) | Any workout in Activities > Share | Yes |
| `whyrep` | Why a coach answer was reported: "Report answer" asks what was wrong (four choices, an optional line). Closing it still sends the report | Ask the coach anything > Report answer under the answer | Yes |
| `hrpace` | Pace vs heart rate: "Compare at" lets you pick a heart rate instead of easy runs. Runs that averaged within 5 beats of it count. Saved in `settings.phr_at` | Progress > Easy and hard time, needs a few runs with a heart rate | No, it can show Garmin runs |
| `offplan` | Workouts that weren't planned are warm gray with a plus: in the month, beside "Did" and "Also done" on a day, and in the color key | Plan > calendar button, after logging a workout on a rest day | Yes |
| `ride3` | A new 70.3 or full-distance plan starts at three rides a week for a member who trains 12 or more hours on six days and runs 8 or more miles a week. Stamped once when a plan starts, so a plan under way never changes. Open it only once the iPhone app with this `plan.js` is out, or the phone and the web show different weeks |
| `moveone` | Move asks what to move on a day with two or more workouts: Whole day, Run, Strength. One workout can move while the rest stays, also when the rest is already done. Saved in `profile.swaps` as `[from, to, "s", key, type]` |
| `countday` | "Was this from another day?" on a workout and on its day: a workout done early or late, from a watch too, counts as the one planned on another day within a week. The plan moves; the recorded workout and its date don't change |
| `plyo` | Three plyometric sessions under Change workout (two listed on a strength day, all found by searching). A plan never adds one |
| `livescan` | Live barcode scanning: Scan opens the camera inside the app and reads the barcode by itself. A photo or the number still work. No new permission and no new iPhone code; try it on a real iPhone before release | Food > Scan | Yes |
| `hardnext` | After a hard workout, the next day's session gets easier if the two clash (hard legs, then a tempo run). Today says why, with Undo, and the food planned for that workout moves with it. By itself on Pro; a suggestion with one tap on Free. Workouts from Strava never count | Today, the morning after a workout rated 8 or more out of 10 (log one for yesterday in Activities) | Yes |
| `hardgarmin` | Not a screen: lets workouts from Garmin count for `hardnext`. Its own name so `hardnext` can open first. The Today line then carries Garmin's credit. **Nobody has it, not even the two early accounts, and `"all"` leaves it off: only its own name opens it, once Garmin has had notice** | Nothing to find | No, it's part of `hardnext` |
| `setorder` | Set order in strength workouts: every set of one exercise, or one set of each in turn. One choice for all strength workouts; the guided timer, Garmin and Apple Watch follow it. Off = one exercise at a time, as always | Plan > a strength day still to do, above Start guided | Yes |
| `eachset` | A weight and reps for each set: in the guided timer (plus, minus or type) and in both log forms (Same every set / Each set), with the numbers kept while you train. Sets in the timer: fix a set, switch the order or pick what's next, for this workout only. My workouts: Start guided and Change order. Off = one weight and reps an exercise, as always | Plan > a strength day > Start guided, or Log weights and reps; Plan > My workouts | Yes |
| `liftgap` | Strength two days in a row: after a moved strength workout is done, one card offers a better day for the next one. It opens the Move sheet, nothing moves by itself | Today or Plan, after moving a strength day next to another one and doing it | Yes |
| `friendmap` | A real street map behind the route of a workout shared to Friends (until then the route is drawn on a plain background). The start and finish stay hidden. Shows Garmin routes to other people in a new way, so it waits for the Garmin notice: open it by name only, never through `BUILD13_OPEN = "all"`. The card names Garmin beside the workout's day, above the map | Activities > Friends, on a shared run or ride with its map on | Yes |
| `clean` | Simpler screens: one main thing on top, then short rows with a number each; a tap opens the details. Recovery, Progress, Food, Plan, today's workout, a finished workout, Activities, and Profile with Settings on one page. Open it together with `simple`, which its Progress page builds on. Today, the tabs and the coach button are a separate piece of work | Any of those screens; Profile is the round button at the top | Not yet: opens with Build 13, by name |
| `depth` | Full Sleep, HRV and Resting heart rate pages: week, month and 3 months, a number on every bar of the week. Can show Garmin data, so it opens only after Garmin's notice period or an earlier yes | Recovery > Sleep, HRV or Resting heart rate | Not yet: opens with Build 13, by name |
| `nav` | The new bottom bar and Today, opened together, never one without the other. The coach (red M) sits above five tabs with Today first; scrolling folds them into one row (current tab, coach, +). Nothing solid sits behind the bars: the page shows through and only the bars are frosted (solid with Reduce Transparency, which the iPhone app passes on from `MilesetViewController.swift`). The + knows what's next that day. Short coach notes on Plan and Food. Today in three tiles (Recovery, Sleep, Fuel). The coach screen writes first. "Notifications are off" is one slim row under today's workout; its X closes it for good on that phone (the settings stay in Profile). Members who knew the old bar see "Your buttons moved" once. Needs `simple`. Can show Garmin data (Today, Plan and Food name Garmin), so it opens by name, only after Garmin's notice period or an earlier yes, never through `"all"` | Any tab. Test: `tests/nav_bar.mjs` | Yes, Dec 30 |
| `nowatch` | Day one without a watch: the first-week watch step becomes the morning check-in once someone says they have no watch, and Done sits beside Start. No card is added | Today, on a new account with nothing connected: tap "No watch? Check in instead" | Yes |
| `connectask` | **Off for everyone, the two early accounts included, and "all" doesn't open it: open it by name, together with its date.** One small reminder to connect a watch or ring, a week into the plan: a notification (11:00 AM their time, Tuesday to Saturday, on a day with nothing else from us) and one slim row under today's workout (Matthew, Dec 30: "Build them both") that stays until its X, a tap or a connected device, then never again (`api/connect_ask.mjs`). **Also needs `CONNECT_FROM` = the day Build 13 reaches members (YYYY-MM-DD); empty means nobody gets it, even with the name open.** Members whose first week ended before that day never get it | Today, on an account whose plan began 7 or more days ago with nothing connected | Yes, Dec 30 |
| `fasting` | The fasting timer on Food (Jan 1, 2027). "Start a fast" under the log buttons: 12, 14 or 16 hours from the last meal. While it runs, a timer takes the calories' place and logging today's food asks first; one tap ends it. "Fast done" comes once, outside the 3 a day because the member set the timer, and waits for the morning in quiet hours. Not offered under 18, in the carb-load days or on race day. Free for everyone; Matthew can still change that before release | Food, then Start a fast | Yes |
| `easyplan` | Change my plan (one short page for days, sports, goal, easy week and time off) and What's next? at the end of a plan. Comes with the update after January 1, web and iPhone together, not with version 479 | Plan > Change my plan; Today in a plan's last week |
| `weekrow` | The week at the top of Today, one line that changes through the day, and only the next workout as a big card (the others, and finished ones, are one row each). With no watch, two tiles: How do you feel? and what's left to eat. Needs `nav`. "all" doesn't open it: open it by name on the day the iPhone build that carries it is released, so the website and the iPhone app change together (Jan 1, 2027) | Today | No |
| `applebar` | Apple's own glass tab bar in the iPhone app on iOS 26, in place of ours. Needs `nav` and the iPhone build that carries `MilesetBarPlugin.swift`; any other phone keeps our bar. "all" doesn't open it: open it by name only after Boss has tried it on a real iPhone. Take the name out of `BUILD13_OPEN` and our bar is back at the next open. |

What's new for `weekrow`, ready to paste on release day with a new id: `["cal", "Your week, at the top of Today", "See what's done and what's next. The line under it changes through the day.", "today", null, "<id>"],`

What's new for `nowatch`, ready to paste: `["heart", "No watch? Check in instead", "Tell Mileset how you slept and feel, and you get a recovery score each morning.", "today", null, "<id>"],`

## Release, once Apple approves Build 13
List the names to open in `BUILD13_OPEN` in `api/wrangler.toml`, comma-separated, and add the What's new entries in
the same pull request. Never use `"all"`: names that can show Garmin data open one by one, after Garmin has had notice. As a safety net, `"all"` skips `depth`, `friendmap`, `nav` and `hrpace` (`GARMIN_WAIT` in `api/build13.mjs`), and `hardgarmin`, `connectask`, `weekrow` and `applebar`. Missing or empty means held. Later, take the names and checks out.

**Don't leave these out:** `setorder`, `eachset`, `liftgap`, `moveone`, `countday` and `tabtips` were promised to the member who asked for
them. All six must be named, or that member gets only part of the list.

**Before the iPhone build:** `SIZE_FROM` in `plan.js` (#890, food for short workouts) is not on the held list. It is a date, 2027-01-04,
and it switches by itself on that day for everyone. Set it to the day Build 13 reaches members. If the new date is later than 2027-01-04,
move `START` in `tests/fuel_size.mjs` too.

### The pop-up after an update (Jan 1, 2027)
An existing member sees `NEWS` by itself only through this pop-up: up to three big things with a picture, everything else under "smaller updates".
The full list stays in Profile. For each title that deserves a place, add a line to `NEWS_UP` (index.html): short title (24 letters at most), one short line, picture name
if it's one of the big ones, and Apple's symbol. Keep the smaller ones to about eight; a title without a line shows only in Profile. Never a fix. A
release with only small things shows no pop-up; they come along with the next one.
- Pictures: `node tools/update-pop-pic.mjs` (usage at the top of the file) makes `brand/up-<name>-light.webp` and `-dark.webp` from two screenshots.
  The ones from Jan 1 were taken on Linux, so their letters are Inter. Retake them on a Mac before the release that first shows the pop-up.
- The iPhone app draws its own (`ios/App/App/MilesetUpdatePlugin.swift`), so a new look for it needs a new iPhone build. Words and pictures come with the page.
- Tests: `tests/update_pop.mjs`; the real app in a simulator: `tools/update-pop-sim/run.sh` on a Mac.

### What's new entries, ready to paste (top of `NEWS`, with the release id; set `NEW_ID` to it)
```js
["share", "New share overlays", "Open any workout and tap Share. Tap a design to copy it, then paste it over your photo or Story. Stats picks what shows.", "activities", null, "<id>"],
["barcode", "Just point at the barcode", "Tap Scan on Food and hold the camera over the barcode. It reads by itself, no photo needed.", "food", null, "<id>"],
["cal", "Your classes, in your plan", "Go to a swim class, run club or yoga every week? Tap Adjust plan, then Classes. Your plan counts it and builds the rest of your week around it.", "plan", null, "<id>"],
["bike", "Pick your long ride and long run days", "Training for a triathlon? Tap Adjust plan, then Long days. Your plan puts each one on the day you pick.", "plan", null, "<id>"],
["swim", "Choose your swims, rides and runs", "Training for a triathlon? Tap Adjust plan, then Each week. Pick how many of each you want and your plan builds the week around them.", "plan", null, "<id>"],
["swap", "Move workouts by dragging", "Hold a day on Plan and drag it to another day. To trade two whole weeks, tap Adjust plan, then Swap two weeks.", "plan", null, "<id>"],
["flag", "A plan for race day", "Tap your race at the top of Today, then Race day plan: a pace for every mile, when to take your fuel, and your race morning.", "today", null, "<id>"],
["star2", "Your week in review", "From Sunday evening, Today shows what went well, one thing to work on and the week ahead.", "today", null, "<id>"],
["fork", "How big should your next meal be?", "Food shows it under today's calories, from what you've eaten so far.", "food", null, "<id>"],
["trend", "VO2 max and effort", "On Progress, tap Easy and hard time for your VO2 max estimate. Every workout now shows its effort out of 10.", "training", null, "<id>"],
["phone", "Mileset on your Home Screen", "See today's workout and your calories left without opening the app. Hold your iPhone's Home Screen, tap Edit, then Add Widget, and pick Mileset.", null, null, "<id>"],
["user", "Share workouts automatically", "On Activities, tap Friends, and choose whether your workouts post to your friends on their own.", "activities", null, "<id>"],
["pin", "Real maps in Friends", "Share a run or ride with its map on, and your friends see it on a street map. Where you start and finish stays hidden.", "activities", null, "<id>"],
["fork", "What to eat, in your plan", "Plan shows how many calories to eat each day. Harder days get more.", "plan", null, "<id>"],
["check", "Simpler screens", "Today, Plan and Progress show the main things first. Everything else is under More.", "today", null, "<id>"],
["heart", "Compare pace at one heart rate", "On Progress, open Easy and hard time and pick a heart rate under Pace vs heart rate, like 150 bpm.", "training", null, "<id>"],
["cal", "Spot your extra workouts", "Workouts that weren't in your plan now show in gray with a plus. Open the calendar on Plan to see them.", "plan", null, "<id>"],
["pencil", "Seconds, and a wrong date fixed", "Log a workout to the second. Got the time, distance or date wrong? Open the workout, tap Edit, then Edit details.", "activities", null, "<id>"],
["swap", "Move just the run or the strength", "Hold a day on Plan, tap Move this workout, then pick Run or Strength. The rest of the day stays.", "plan", null, "<id>"],
["check", "Did a workout early or late?", "Open it in Activities and tap the link under Was this from another day. Your plan counts it for the day you meant.", "activities", null, "<id>"],
["bolt", "Plyometric sessions", "On a strength day, tap Change workout and scroll to Plyometrics, or search for jumps.", "plan", null, "<id>"],
["bike", "Three rides a week for long triathlons", "Already running, and training 12 hours or more on six days? New 70.3 and full-distance plans now start with three rides a week. Tap Adjust plan, then Each week, to pick your own numbers.", "plan", null, "<id>"],
["swap", "Your plan reacts to hard workouts", "Hard legs yesterday? If today's workout would clash, Pro makes it easier and Today says why, with Undo. On Free, Today suggests the easier version.", "today", null, "<id>"],
["dumbbell", "Pick the order of your sets", "Open a strength workout and choose One set of each to go around your exercises in rounds. The timer and your watch follow it.", "plan", null, "<id>"],
["swap", "Room between strength days", "If a move puts strength two days in a row, Mileset offers a better day for the next one. Nothing moves until you tap.", "plan", null, "<id>"],
["check", "Cleaner screens", "Each screen shows the main thing on top, then short rows with a number each. Tap a row for the details.", "training", null, "<id>"],
["heart", "Sleep, HRV and resting heart rate", "Each has its own page now, with your week, month and 3 months. Open Progress, then Recovery, and tap one.", "training", null, "<id>"],
["plus", "A new bottom bar", "Today is on the left and your coach is right above it. Tap + from any tab to add food, a workout or your weight. The tabs fold as you scroll; tap the round button to open them.", "today", null, "<id>"],
["bell", "Tell us what was wrong", "Coach got something wrong? Tap Report answer and pick why, so we can fix it.", null, null, "<id>"],
```
"Cleaner screens" goes with `clean` (use it in place of "Simpler screens" if both open together). The Sleep, HRV and resting heart
rate line goes with `depth`, only on the day `depth` opens. "A new bottom bar" goes with `nav`.

With `clean` on, the profile photo opens one Profile page and there is no "All settings" row. The paths in docs/review-notes.md already say so
(version 473), so if `clean` is ever left out, change them back before pasting. The block must stay under 4,000 characters.

`tabtips` and `calmstart` get no line: only new members see them, and they have no What's new list to read yet.

Check each line against the screen before release: this is a draft, written while the features were held.

## All of Build 13 on one branch (Dec 23)
`claude/project-thread-9ws1tj` holds #852, #857, #858, #859, #860, #861, #863, #866, #868, #869, #885 and #890 on top of main (#826, the new
look card, was already there with its own switch, `NEW_LOOK`). `api/worker.js` must import `build13.mjs` once only.

Before it merges, and again after taking main:
- `node tests/plan_saved_same.mjs`: every member's saved plan comes out the same as on main (needs `origin/main` fetched).
- `node tests/every_button.mjs`, then again with `B13=0`, `THEME=light` and `W=320 H=568`.
- The usual tests twice: as is, and with `BUILD13_OPEN = "all"`. A test of the held side fails on the second run by design.

## After Build 13: HYROX leg days (Dec 30, plan version 7)
New HYROX plans keep a leg day off the day before a hard session (`hyroxLegs` in plan.js, `tests/plan_hyrox_legs.mjs`). Merge it only when the
iPhone app with the same plan.js reaches members: an older app would show a version 7 plan in the version 6 order.
