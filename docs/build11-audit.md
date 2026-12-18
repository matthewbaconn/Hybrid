# Build 11 audit (Dec 18, 2026)

> **Step 3 status (same day):** every item below is fixed on `claude/build11-final` except C-01 and C-03 (the coach adding workouts), which are being built on `claude/build11-coach` and will be merged in. Item F-07 was added after the audit, at Matthew's request.
> - Before and after pictures: `docs/build11-fixes/<id>/`.
> - The 7 layout changes members see have option A built in, with 2 to 3 options each in `docs/build11-options/` (README there).
> - Matthew's call on F-06: keep the cut every day.
> - The new automatic check is `tests/build_audit_check.mjs`.

Step 1 and 2 of "make build 11 the final build for a while". Audit only: no app code changed. Branch `claude/build11-final`, cut from `origin/main` at `3d052f9` (APP_VERSION 288, sw.js CACHE `hybrid-v288`).

## Summary

| | Count |
|---|---|
| Issues found | **24** (+ F-07 added in step 3: 25) |
| Blocks build 11 | 3 |
| Annoying | 8 |
| Polish | 13 |
| Members see it | 23 (24 with F-07; only N-01, the build number, is internal) |
| Plain wording / bug fix (before and after pictures in step 3) | 15 |
| Layout change members see (2 or 3 picture options first) | 9 |

### The five known build 11 items

| # | Item | Status on main today |
|---|---|---|
| 1 | AI coach can ADD workouts | **Not on main.** The server only passes back move, change, open and plan, so an "add" never reaches the app, and the app shows "That change isn't possible" (C-01). #662 has the full server + plan + test work but clashes with main and failed the real-AI test. #675 is app-only and works for one exact sentence (C-03). |
| 2 | Weight and goal weight right after "lose weight" | **Partly done.** #658 (merged Dec 17) asks "Track your weight?" after Create my plan. Only a Yes opens the weight and goal step. A No skips it, so someone who picked Lose weight is never asked their goal weight (O-01). |
| 3 | Height box cut to 2 digits | **Fixed at normal text size** (#653's fix came in with #658). Still cut with a bigger iPhone Text Size: "11.5" shows as "11." on a 375-wide iPhone (S-02). |
| 4 | Tab bar covers the Body and goals form | **Still happens while typing.** With the keyboard up, the tab bar sits over the Weight and Goal weight boxes (S-01). At the end of the page with no keyboard, nothing is covered at normal text size. #681 fixes the keyboard case. #668 adds more room at the bottom. |
| 5 | The coach fix in #675 | **Not ready.** Merges cleanly with main, but no server change, no plan.js change, no tests, and only a few exact sentences work. Details under C-03. |

### How this was checked, and what could not be

- **Checked in a browser.** A local copy of this checkout was opened in Playwright **WebKit** (Safari's engine) at iPhone size, 393x852 (iPhone 15) and 375x667 (iPhone SE), in light and dark. It ran both as the web app and as the iPhone app: `window.Capacitor` was faked, so the app's `native-ios` CSS and `isNativeIOS` code paths ran. The member was made up (Alex, a half marathon plan with lifting, losing weight; Garmin and Strava linked). The API was answered in the browser: no live API, no real member, no AI calls. Coach replies were written by hand to match what the server can send. The clock was fixed to Thursday Dec 17, 2026, 9am ET.
- **Every screen and tab was visited**: 51 screens per mode and theme, 4 combinations, plus 375-wide, metric, and a bigger-text run with the root font at 21.6px, which is how the iPhone app applies Larger Text (`MilesetViewController.applyTextSize`). Each screen was scrolled to the very bottom. The checks covered sideways scroll, text cut off in its box, inputs too narrow for their value, anything under the tab bar or coach bar, wording patterns ("1 days", NaN, undefined, double spaces, old brand, jargon, imperial units for a metric member), page errors, console errors and failed requests.
- **Every button was tapped** on every screen (iPhone app, dark): 45 per screen at most. Logout, delete, buy, share, camera and similar buttons were skipped. With the right test data: **no page errors, no console errors, no failed requests.** The taps that "changed nothing" were checked by hand. Each was a button that was already selected (Dark when already dark, a day already open) or a change outside the page area (theme, units), so **no dead buttons were found.** A code check also found that every `data-act` in index.html has a handler.
- **Could not be checked (no Mac, no iOS simulator on this machine):** the real iPhone keyboard (S-01 is an emulation: the page shrinks by a 336px keyboard, as `"Keyboard": {"resize": "native"}` does), safe-area insets and the home bar (`env(safe-area-inset-*)` is 0 in a browser; the code uses it on the tab bar and page padding), the status bar style, StoreKit prices and purchase (the iPhone paywall shows "Can't load plans" without StoreKit, B-02), HealthKit, push permission, native Sign in with Apple and Google, the native share sheet, haptics, and swipe-back feel. Transitions were looked at only in still pictures, so "smoothness" was not judged. Findings marked "Native iOS: unverified" need one pass on a real iPhone or TestFlight build.
- Full-page pictures show the floating tab bar where the screen ended when the picture was taken. That spot is not a bug by itself.
- Not reported again (fixed in builds 5 to 9, still passing `tests/build9_audit.mjs`): units on weight and wind, double food logging, sign-up day in UTC, timer past 60 min, developer error text, double taps on Restore and Apple Health.

### Build number

- `ios/App/App.xcodeproj/project.pbxproj` on main still says `CURRENT_PROJECT_VERSION = 5` and `MARKETING_VERSION = 1.0` (both Debug and Release). Info.plist reads them (`$(CURRENT_PROJECT_VERSION)`). No workflow or script sets the build number.
- `docs/` has summaries for builds 3, 4 and 5, plus `tests/build9_audit.mjs` and the #628 "Build 9 audit" commit. There is nothing in the repo about build 10. Builds 6 to 10 must have been numbered by hand in Xcode and never committed (N-01).
- Web side: `APP_VERSION = "288"` (index.html), `CACHE = "hybrid-v288"` (sw.js). #675, #681, #668 and #671 each set 289, so whichever lands second has to bump again.

## Issues by screen

Fields: **Severity** (blocks / annoying / polish) · **Members see** · **Native iOS** (same / differs / unverified) · **Theme** · **Fix type**: "wording/bug" gets before and after pictures in step 3; "layout" means members see a layout change, so 2 or 3 picture options come first.

### Coach

**C-01 · The coach can't add a workout.** Asking for "an extra strength session today" or "a 3 mile easy run Saturday" gets a swap or a dead line, never an Add button.
- Blocks · Members see: yes · Native iOS: same (server side) · Both themes
- Pictures: [coach/C-01-light.png](build11-audit/coach/C-01-light.png), [C-01-dark](build11-audit/coach/C-01-dark.png) (an "add" reply on main shows "That change isn't possible on your plan right now"), [C-02-light](build11-audit/coach/C-02-light.png), [C-02-dark](build11-audit/coach/C-02-dark.png) (what the live server can send instead: a swap).
- Code: `api/worker.js` `askAnything`, the `actions` map (about line 1747) keeps only `move`, `change`, `open` and `plan`, and the prompt lists no add action. `index.html` `askLabel` returns null for `type: "add"`. `plan.js` has no `applyAdds`.
- Fix: bring #662's server part (`askAddAction`, the `add` line in the prompt), plan.js (`makeAddSession`, `cleanAdds`, `applyAdds` in `finishPlan`) and tests onto main. Re-run the real-AI coach workflow. Fix type: layout (a new Add card in the coach), so options first.

**C-03 · Open PRs #662 and #675: what is done and what is missing.**
- #662 (`claude/coach-add-workout`, 3 commits, 8 files: api/worker.js, plan.js, index.html, sw.js, tests/ask.mjs, ask_real.mjs, d1_local.mjs, move_skip.mjs). **Done:** the server accepts an `add` action (kinds easy, long, workout, lift, bike, swim, cardio, walk, hyrox; miles or km; checked against the plan), plan.js applies adds everywhere the plan is built (Garmin push, calendar feed, weekly targets), "Added by you." with Remove, and a What's new entry. **Missing:** it **conflicts with main** in index.html and sw.js, and the ship gate's real-AI run 50150848342 ended "NOT READY TO RELEASE" ("brain: disagree" answer form, and one food-guilt safety answer went off the question).
- #675 (`upgrade/77-fix-hybrid-662-ai-coach-can-add`, 1 commit, index.html and sw.js only). It **merges cleanly** with main. **Done:** an Add card with Not now / Confirm / Undo, saving `profile.adds`, rebuilding the plan in the app, and moving adds with a swap. **Missing:** (a) no server change, so the AI still can't propose an add, and only sentences matching one local pattern work ("add an extra strength session today" works; "Can you add an easy run on Saturday?" goes to the AI and gets "I can't add workouts", picture C-03b). (b) No plan.js change, so the server's own copy of the plan (Garmin push, calendar feed, weekly email, watch auto-check-off) never sees the added workout. (c) The card reads "Add Strength · full body (45 min) **on Today**" with a capital T. (d) No tests. (e) APP_VERSION 289 clashes with #681, #668 and #671. Its own body says the server AI fix and iPhone check are still to do.
- Tests that cover it: `tests/ask.mjs` (mocked coach, action filtering), `tests/ask_real.mjs` (real-AI stress test, the "Coach bar, real AI stress test" workflow), `tests/change_workout_sheet.mjs` (the change sheet the coach opens) and `tests/move_skip.mjs`. Only #662 adds add-workout cases (to ask.mjs, ask_real.mjs, move_skip.mjs and d1_local.mjs). #675 adds none.
- Blocks · Members see: yes (when merged) · Native iOS: same, checked in WebKit with the iPhone app flag · Both themes
- Pictures: [coach/C-03a-pr675-light.png](build11-audit/coach/C-03a-pr675-light.png) / [dark](build11-audit/coach/C-03a-pr675-dark.png), [C-03b-pr675-light](build11-audit/coach/C-03b-pr675-light.png) / [dark](build11-audit/coach/C-03b-pr675-dark.png)
- Fix: use #662 as the base (rebased on main), take #675's Undo and conflict handling where it is better, drop the local sentence pattern (`askExtra`), write "today" in lower case, and land everything as one PR. Fix type: layout (same card as C-01).

### Onboarding and plan builder

**O-01 · Picking "Lose weight" doesn't always ask your weight and goal weight.** The question comes after "Create my plan", and only if you answer Yes to "Track your weight?". Saying No goes straight to the first week with no goal weight.
- Annoying · Members see: yes (new members) · Native iOS: same · Both themes
- Pictures: [onboarding/O-01a](build11-audit/onboarding/O-01a-light.png) (Lose weight picked), [O-01b](build11-audit/onboarding/O-01b-light.png) (the Track your weight? question), [O-01c](build11-audit/onboarding/O-01c-light.png) (after No: straight to Your first week). Dark: [a](build11-audit/onboarding/O-01a-dark.png) [b](build11-audit/onboarding/O-01b-dark.png) [c](build11-audit/onboarding/O-01c-dark.png).
- Code: index.html, the `wtnext` click handler (`setup.step = on && d1NeedsBody(setup) ? -4 : -3`), `d1NeedsBody`, `renderD1Body`, `weightQuestion`.
- Fix: when Lose weight is picked, show "Your weight and goal" whether they want the trend chart or not (tracking can stay a separate switch), placed right after the goal screen. Fix type: layout (step order), so options first.

**O-02 · Sign-up asks "Where did you hear about Mileset?" with the option "Matthew told me".** A stranger from an ad won't know who Matthew is. (Seen in the page text. The picture shows the question; the option is further down the list.)
- Polish · Members see: yes (new sign-ups) · Native iOS: same · Both
- Picture: [onboarding/O-02-light.png](build11-audit/onboarding/O-02-light.png) / [dark](build11-audit/onboarding/O-02-dark.png)
- Code: index.html `SRC_Q`. Fix: "From the founder", or keep the label and only show it with a `?src=` link. Wording.

### Settings: Body and goals

**S-01 · The tab bar covers the Weight and Goal weight boxes while you type** (open build 11 item 4).
- Blocks · Members see: yes · Native iOS: differs (the iPhone app shrinks the page for the keyboard, so the floating tab bar rides on top of the keyboard). This is an emulation, not a real keyboard. · Both
- Picture: [settings-body-goals/S-01-light.png](build11-audit/settings-body-goals/S-01-light.png) / [dark](build11-audit/settings-body-goals/S-01-dark.png). Measured on the iPhone app at 393 and 375 wide: Height, Age, Weight and Goal weight all end up under the bar when iOS scrolls the box just above the keyboard.
- Code: index.html has no rule that hides `.tabbar` while a box is focused. Only `#pf-name` gets extra `--kb-h` padding (CSS `.wrap:has(#pf-name)`). The `keyboardWillShow` listener sets `--kb-h`.
- Fix: #681's part (hide the tab bar while a text box is focused, `body.kb-open`, and scroll the box above the keyboard), on every form, not just Body and goals. Bug fix.

**S-02 · The height box still cuts the inches with a bigger iPhone Text Size** (open build 11 item 3). At normal text it fits ("11.5" needs 24px of 33 to 37). At the 2nd-largest standard Text Size on a 375-wide iPhone, "11.5" shows as "11.". At 320 wide it is cut even at normal size. Metric cm (3 digits) fits.
- Annoying · Members see: yes · Native iOS: differs (the app scales text with iPhone Text Size; the web app doesn't) · Both
- Picture: [settings-body-goals/S-02-light.png](build11-audit/settings-body-goals/S-02-light.png) / [dark](build11-audit/settings-body-goals/S-02-dark.png)
- Code: index.html CSS `.hgt` / `.two:has(.hgt...)` (about line 1027), `bodyFields` and `renderD1Body` (same layout in sign-up).
- Fix: give Height its own full-width row (ft and in boxes at least 4 characters wide), with Age next to Weight. Fix type: layout, so options.

**S-03 · The "Track my weight" switch is drawn as a green square under its label**, not as a switch next to it. Height and Age also put "Optional" on its own line here, unlike sign-up.
- Annoying · Members see: yes (Body and goals, the screen What's new sends people to) · Native iOS: same (WebKit) · Both
- Picture: [settings-body-goals/S-03-light.png](build11-audit/settings-body-goals/S-03-light.png) / [dark](build11-audit/settings-body-goals/S-03-dark.png)
- Code: `.card.form input{width:100%}` (about line 2790) and `.form label{display:grid}` (line 414) override `.wt-toggle input` (line 2859) in `profileForm`.
- Fix: `.card.form .wt-toggle{display:flex}` and `.card.form .wt-toggle input{width:48px;height:28px}`. Bug fix.

### Settings: other screens

**S-06 · Settings shows "Founding Member #37" twice**: a badge on the name card and its own Membership row right under it.
- Polish · Members see: yes (Founding members) · Native iOS: same · Both
- Picture: [settings/S-06-light.png](build11-audit/settings/S-06-light.png) / [dark](build11-audit/settings/S-06-dark.png)
- Code: index.html `me-card` (about line 9826) and the Membership group. Fix: keep the badge and drop the row for Founding members. Fix type: layout (small).

**S-07 · Apple Health says "Workouts starting within 5 minutes of a Garmin or Strava activity are automatically deduplicated."** That is jargon.
- Polish · Members see: yes · Native iOS: same (iPhone-app screen) · Both
- Picture: [settings-devices/S-07-light.png](build11-audit/settings-devices/S-07-light.png) / [dark](build11-audit/settings-devices/S-07-dark.png)
- Code: index.html, the `hnote` line about 10392. Fix: "A workout your Garmin or Strava already sent shows up once." Wording.

**S-08 · Notifications says "Notifications" twice** (the title, then a small heading inside a box with stray lines). "(optional)" is written in a different style from the rest of the app (build 9 made it "Optional"). With a bigger iPhone Text Size the box is cut off on the right ("Mile", "turn one").
- Annoying · Members see: yes · Native iOS: differs (the cut only shows with the iPhone app's Larger Text) · Both
- Pictures: normal [settings-notifications/S-08a-light.png](build11-audit/settings-notifications/S-08a-light.png) / [dark](build11-audit/settings-notifications/S-08a-dark.png), bigger text [S-08b-light](build11-audit/settings-notifications/S-08b-light.png) / [dark](build11-audit/settings-notifications/S-08b-dark.png)
- Code: index.html `set-notif` screen (the notification fieldset inside `.card`). Fix: drop the inner heading and the fieldset border, `min-width:0` on the fieldset, and "Optional". Bug fix.

### Today

**T-01 · "This week" shows a lone "run" under "3 done".** It's the last workout's name with "Morning" stripped off. With no workouts, the tile reads "Log one, or sync Strava" (code only), which leaves out Garmin, Oura, WHOOP and Apple Health, and Strava is on a waitlist.
- Polish · Members see: yes · Native iOS: same · Both
- Picture: [today/T-01-light.png](build11-audit/today/T-01-light.png) / [dark](build11-audit/today/T-01-dark.png)
- Code: index.html `weekS` (about line 6641). Fix: "Last: Morning run" (keep the name whole) and "Log one, or link your watch". Wording.

**T-02 · "Week 4 · Build · lighter"** on Today, at the top of Plan and on Weekly miles ("Build · lighter · week 4 of 16"). "lighter" tacked on reads like a typo.
- Polish · Members see: yes · Native iOS: same · Both
- Picture: [plan/T-02-light.png](build11-audit/plan/T-02-light.png) / [dark](build11-audit/plan/T-02-dark.png)
- Code: plan.js `phase = phase + " · lighter"` (about line 186). Fix: "Week 4 · Build · easier week". Wording.

**T-03 · The first-workout card says "Start with my phone talks you through it", but the button says "Start it now".** It also says "Workouts from Strava or Garmin check off on their own" (Oura, WHOOP and Apple Health are left out). The missed-workout card says "If not, life happens: move it to a day you can do it."
- Polish · Members see: yes (new members) · Native iOS: same · Both
- Picture: [today/T-03-light.png](build11-audit/today/T-03-light.png) / [dark](build11-audit/today/T-03-dark.png)
- Code: index.html first-workout line (`hfirst`, about line 6450) and the not-checked-off card (about line 6337). Fix: "Start it now talks you through it", "Workouts from your watch or ring check off on their own", "Didn't get to it? Move it to another day." Wording.

### Food (Fuel)

**F-01 · Food has three names and two diaries.** The tab is "Food", Today's card is "Fuel", and its screen is "Fuel and food". That screen has its own food log and add box, and calls the meal "Snack" where the Food tab says "Snacks".
- Annoying · Members see: yes · Native iOS: same · Both
- Pictures: [food/F-01-light.png](build11-audit/food/F-01-light.png) / [dark](build11-audit/food/F-01-dark.png) ("Fuel and food" screen), [F-01b-light](build11-audit/food/F-01b-light.png) / [dark](build11-audit/food/F-01b-dark.png) (Today's "Fuel" card)
- Code: index.html `SCR_T.fuel`, `renderScreen` `s === "fuel"`, `MEAL_H` (line 5385). Fix: call it Food everywhere, and have Today's card open the Food tab (one diary). Fix type: layout, so options.

**F-06 · On an easy day the calorie target equals maintenance, but the screen says it includes a 400-calorie deficit.** The test member is losing weight: the base is 2,020, maintenance 2,420, and the target shown is 2,420. The easy-day carb minimum (1.76 g per lb) adds the deficit back.
- Annoying · Members see: yes (everyone losing weight, on easy days) · Native iOS: same · Both
- Picture: [food/F-03-light.png](build11-audit/food/F-03-light.png) / [dark](build11-audit/food/F-03-dark.png) (same picture as F-03)
- Code: plan.js `fuel()`, `if (load){ const fl = r5(W * CARB_LOAD[load]); if (carb < fl){ carb = fl; cal = ... } }` (about line 1770).
- Fix: when cutting, take the carb minimum out of fat or the deficit text, or base it on goal weight. **Needs Matthew's call on the rule.** Bug fix.

**F-02 · Three different calorie numbers on three screens**: Today 2,420, Meal prep "2,520 cal", Weight and calories "Your average target: 2,556".
- Polish · Members see: yes · Native iOS: same · Both
- Picture: [food/F-02-light.png](build11-audit/food/F-02-light.png) / [dark](build11-audit/food/F-02-dark.png)
- Code: index.html `mealTargets()` and the `at` average in `bodyCards`. Fix: label them ("a typical day", "average of the last 7 days") or use one number. Wording.

**F-03 · Awkward sentences on the Fuel screen**: "Losing at a muscle-safe pace. Same deficit." and "With your day on your feet some of the day".
- Polish · Members see: yes · Native iOS: same · Both
- Picture: [food/F-03-light.png](build11-audit/food/F-03-light.png) / [dark](build11-audit/food/F-03-dark.png)
- Code: plan.js line 1701 (`Same deficit.`), index.html the fuel card's maintenance line (the `daily` words). Fix: "Losing at a muscle-safe pace, so the deficit stays the same." and "On your feet some of the day, maintenance is about 2,420." Wording.

**F-04 · Race fueling spells it "practise"** (British). The rest of the app is American English.
- Polish · Members see: yes · Native iOS: same · Both
- Picture: [food/F-04-light.png](build11-audit/food/F-04-light.png) / [dark](build11-audit/food/F-04-dark.png)
- Code: index.html about line 5881. Fix: "practice". Wording.

**F-05 · The Food tab's "7-day average" is just today's half-finished day** when only today is logged ("1,045 of 2,420"). It reads like you under-ate all week.
- Polish · Members see: yes · Native iOS: same · Both
- Picture: [food/F-05-light.png](build11-audit/food/F-05-light.png) / [dark](build11-audit/food/F-05-dark.png)
- Fix: leave today out of the average, or hide the card until 2 full days are logged. Bug fix.

**F-07 · With the AI coach off, the food photo disappears** (added Dec 18 at Matthew's request: a new member saw "The AI coach is off in Settings, so photo and text reads are hidden."). A meal photo or typed meal is its own read: only that photo or text goes to AI, never the member's training or health data, and the server's `/api/food/analyze` doesn't check the coach switch. Settings already says "Food photo estimates and race search only send what you type or snap."
- Annoying · Members see: yes · Native iOS: same · Both
- Pictures: [build11-fixes/F-07/before-light.png](build11-fixes/F-07/before-light.png) / [after](build11-fixes/F-07/after-light.png)
- Code: index.html, the food add sheet (`const ai = aiOn() && aiSt.on`) and the first-meal setup step.
- Fix (done): Photo and Describe it show whatever the coach setting. With the coach off, a photo always goes through the "Send meal photo to AI?" OK screen first, on the web too. A line says the coach stays off and only that photo or those words are read. Bug fix.

### Plan

**P-02 · Calendar chips cut off the distance** ("Tempo …"), so you can't see how far the workout is. With bigger iPhone text, "Easy 4.5" and "Long 10" are cut too.
- Annoying · Members see: yes · Native iOS: same (worse with Larger Text) · Both
- Picture: [plan/P-02-light.png](build11-audit/plan/P-02-light.png) / [dark](build11-audit/plan/P-02-dark.png)
- Code: index.html `.cl` (line 2643, `text-overflow:ellipsis`) and the calendar chip text. Fix: shorter labels ("T 4.5", "Hills 4") or let the chip wrap to 2 lines. Fix type: layout, so options.

### Activities and the after-workout sheet

**P-01 · The after-workout sheet has two Share buttons** (top right and next to Save).
- Polish · Members see: yes · Native iOS: same · Both
- Picture: [activities/P-01-light.png](build11-audit/activities/P-01-light.png) / [dark](build11-audit/activities/P-01-dark.png)
- Code: index.html `apl-sh-top` (line 4366) and the bottom share button in the same sheet. Fix: keep one. Fix type: layout (small).

### What's new

**W-01 · What's new has 102 entries, 49 older than two weeks, and some now say the wrong thing.** "Pinch to zoom anywhere" (the iPhone app turns pinch zoom off). "Tap Add Shortcut" (the iPhone app says "No Shortcut needed"). "Food log ... in More" (Food has its own tab). "Tap Ask your coach above the tabs". "Weather ... right under the greeting". "Sleep and HRV from your iPhone" and "Check off a workout in one tap" each appear twice. CLAUDE.md says to drop entries older than about two weeks.
- Annoying · Members see: yes (More > What's new) · Native iOS: same · Both
- Picture: [whats-new/W-01-light.png](build11-audit/whats-new/W-01-light.png) / [dark](build11-audit/whats-new/W-01-dark.png)
- Code: index.html `NEWS`. Fix: keep the last two weeks, and remove or reword the entries that are now wrong. Wording.

### Paywall and billing

A paywall exists: `openPaywall` in the iPhone app and `openWebUpgrade` on the web, both from `upgradeFeature`.

**B-01 · The web upgrade sheet doesn't match the iPhone paywall.** It is a generic "Mileset / Train smarter every day" sheet, and the yearly price "(~$6.67/mo)" wraps onto a second line inside the button.
- Polish · Members see: yes (web only, not the iPhone build) · Native iOS: n/a · Both
- Pictures: [paywall/B-01-web-light.png](build11-audit/paywall/B-01-web-light.png) / [dark](build11-audit/paywall/B-01-web-dark.png). For comparison, the iPhone paywall: [B-02-ios-light](build11-audit/paywall/B-02-ios-light.png) / [dark](build11-audit/paywall/B-02-ios-dark.png). It shows "Can't load plans from the App Store right now" only because StoreKit can't run here. Not a finding; prices and purchase are **unverified**.
- Code: index.html `openWebUpgrade` (about line 3343). Fix: the same headline and benefit list as the iPhone paywall, and shorter button text. Fix type: layout, so options.

### iPhone app only (read from code)

**N-01 · The build number in the repo is 5.** Builds 6 to 10 were numbered by hand in Xcode and never committed. Build 11 needs `CURRENT_PROJECT_VERSION = 11` in both build configurations, or an upload can be rejected as a duplicate or lower build.
- Polish · Members see: no · Native iOS: differs · n/a
- Code: `ios/App/App.xcodeproj/project.pbxproj` (2 lines each for `CURRENT_PROJECT_VERSION` and `MARKETING_VERSION`). Fix: set 11 in step 3. Wording/bug.

Other native paths that were read in code but **could not be run** here: `isNativeIOS` appears 89 times.
- `nativeChrome` sets the status bar and keyboard to match Light/Dark.
- `keyboardWillShow` sizes only the coach sheet (`--kb-h`). Other forms rely on the page shrinking, which is S-01.
- Safe areas: the tab bar uses `bottom: calc(10px + env(safe-area-inset-bottom))` and page padding adds the same inset, so they should move together. Unverified.
- The TestFlight/iPhone-beta card is hidden in the app (`iosBeta`, "never inside the iPhone app itself"). Apple Health connects natively (`MilesetHealthKit`).
- `upgradeFeature` sends iPhone members to the StoreKit paywall, never the web price sheet. That is right for App Review.
- Larger Text scales the whole page's rem size (`MilesetViewController.applyTextSize`), which is what causes S-02, S-08 and P-02 at bigger sizes.

## Open PRs that touch the same things (not fixed here)

| PR | State vs main | Overlap with this audit |
|---|---|---|
| #681 Phone layout check + keyboard/tap-target fixes | mergeable | Fixes S-01 (tab bar hidden while typing, box scrolled above the keyboard) and 44px tap targets. Adds `tests/phone_layout_check.mjs`. APP_VERSION 289. |
| #675 Coach can add (Codex) | mergeable | C-01 and C-03. APP_VERSION 289. |
| #662 Coach can add | **conflicts** (index.html, sw.js) | C-01 and C-03. Failed the real-AI test. |
| #668 Invite stats error + screens behind the bottom bar | mergeable | Raises `.wrap` bottom padding to `max(124px, 7.75rem)` (helps with Larger Text). Invite stats handle missing weeks. APP_VERSION 289. |
| #671 Weather "Best time to run" shows tomorrow | mergeable | A Today bug not checked here (weather needs a live forecast). APP_VERSION 289. |
| #653 Lose-weight step, height width, Body and goals padding | **conflicts** | Already on main through #658. Can be closed. |
| #652 Phone layout check | **conflicts** | Replaced by #681. |
| #654, #655 Onboarding tests for the weight step | mergeable | #681 says main's tests already cover them. |
| #665 Apple Health / push refusal reason codes | mergeable | Server only. No conflict with app fixes. |
| #643, #649 (Apple Health Shortcut removal, sign-up copy) | unknown | Touch the same wording as S-07 and O-02. Check before step 3. |
| #579 (old build 6 coach) | unknown | Stale. Overlaps the coach. |

#675, #681, #668 and #671 all set APP_VERSION and CACHE to 289. The step 3 PR should take the next free number when it lands.

## How to re-run

`tools/build11_audit_shots.mjs` is the crawler used here. It is kept for step 3: before and after pictures, and the automatic check.

```
node tools/build11_audit_shots.mjs                              # 393x852, web + iPhone app, light + dark, pictures to e2e-shots/build11
W=375 H=667 node tools/build11_audit_shots.mjs                  # small iPhone
ROOTFS=21.6px MODES=ios node tools/build11_audit_shots.mjs      # bigger iPhone Text Size
UNITS=metric node tools/build11_audit_shots.mjs                 # metric member
SWEEP=1 (default) taps every button; SWEEP=0 for pictures and checks only
```

It serves this checkout locally, answers the API in the browser with a made-up member, and adds a test-only hook (`window.__t`) to the copy it serves, never to the app file. It writes `findings*.json` with every cut box, sideways scroll, covered control, wording slip and error.
