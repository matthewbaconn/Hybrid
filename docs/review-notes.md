# App Review Notes — Mileset (iOS)

## Paste this into App Store Connect (Build 12)
Apple's Notes box holds about 4,000 characters, and the sections further down are longer than that together. Paste only this block. The rest of this file is background.

```
WHAT MILESET DOES
Mileset is a training and food tracking app for people who run and lift. It makes one weekly running and strength plan, with daily calorie and macro targets that follow the training. It works with Apple Health, Garmin, WHOOP, Oura and Strava. No watch is needed for this review.

SIGN IN
Use the demo account in the Sign-In Information above. It has a half marathon and lifting plan, sample workouts, check-ins, food logs, two friends, one friend request and a run club. The other people in it are made up.

SETTINGS
Tap the profile photo at the top, then All settings.

PAID PLANS
- Paid plans open to everyone on Jan 1, 2027. Until then only this demo account has the free limits on, so you can see the paywall now.
- Open it: All settings > Upgrade to Mileset Pro. A second meal photo on the same day in Food also opens it.
- Monthly $12.99 and Yearly $79.99, each with a 7-day free trial. Restore purchases is in All settings.
- Free: training plan, manual food log, 1 connected device, 1 meal photo a day, 3 coach questions a week.
- Pro: a plan that adjusts itself, all devices, up to 30 meal photos and 40 coach questions a day, meal prep and grocery list.
- Members who joined before Jan 1, 2027 as Founding 100 are free for life, set on our server, so they see no purchase screen. The demo account is not one of them.

NEW IN BUILD 13
This demo account has the next five now; every member gets them when Build 13 is released.

RACE DAY PLAN
Today > tap the race name at the top > Race day plan.

VO2 MAX AND EFFORT
Progress > More detail > Easy and hard time shows a VO2 max estimate from the member's own runs, labelled as an estimate and not a lab test. Any workout in Activities shows its effort out of 10.

NEXT MEAL
Food shows a suggested size for the next meal under today's calories, from what was already logged. Simple arithmetic on the phone, no AI.

WEEK IN REVIEW
A short card on Today, Sunday evening to Wednesday, after a full week on a plan. Worked out on the phone, no AI. It won't show on other days.

CLASSES
Plan > Adjust plan > Classes: pick the sport, days and length of a class you go to every week, then Update my plan. The plan then counts that class and builds the week around it.

MOVING WORKOUTS (NEW IN BUILD 13)
Plan: hold a day and drag it onto another day of that week. Plan > Adjust plan > Swap two weeks. On for this demo account now, for every member when Build 13 is released.

APPLE HEALTH
Never asked for at launch. All settings > Devices and apps > Apple Health > Connect, then Sync now. Saving meals to Apple Health is a separate switch, off by default.

NOTIFICATIONS
Sent by our server, with one switch: All settings > Notifications. iOS asks for permission only after the member taps Allow at sign-up, turns the switch on, or starts a free trial. The only reminder the iPhone sets itself is "Your free trial ends in 2 days".

AI
Meal photos and coach questions go to our AI provider, Anthropic, only after the member agrees on a permission screen. The coach can be turned off in All settings > Coaching and training. Every coach answer has a Report answer button. Health advice is general, not medical.

FRIENDS AND CLUBS (GUIDELINE 1.2)
Activities > Friends. Optional and off until turned on. No public feed, no search by name, no private messages. Friends can comment on a workout shared with them. Accounts are 18+.
- Filter: names, club text, workout titles and comments go through a word filter. Profile photos are checked before friends see them.
- Report: on a friend, workout, club or comment. Reported photos and comments are hidden at once. A person looks at every report within 24 hours.
- Block: on a friend or club member. You no longer see each other.
- Health data and food are never shared. Members share one workout at a time, or turn on automatic sharing with friends (off by default). That switch is new in Build 13: this review account has it now, every member gets it when Build 13 is released. A route is shared only if the member turns it on.
- Contact: hello@milesetapp.com

ACCOUNT DELETION
All settings > Account and profile > Delete account. It deletes the member's data, revokes Sign in with Apple, and links to Apple subscription settings if there is a subscription.

STRAVA
Strava limits how many athletes a new app can connect, so it may say Strava is at capacity. Every flow above works without it.
```

## What Mileset Does
Mileset is a hybrid athlete training and food-tracking app for runners and strength athletes. It puts nutrition first—tracking daily food logs, AI meal photo estimates (with explicit user consent), and training-responsive calorie and macro targets—alongside one unified weekly running + lifting plan synced with Apple Health, Garmin, WHOOP, Oura, or Strava.

## Demo Account for App Review
- **Email:** `<APP_REVIEW_EMAIL>` (seeded default: `reviewer@milesetapp.com` — works immediately **without** connecting any wearable or watch)
- **Password:** `<APP_REVIEW_PASSWORD>` *(provided in App Store Connect Review Notes at submission; never committed to the repository)*

Seeded demo data included on first sign-in:
- Complete hybrid half-marathon + lifting training week (runs, lifts, paces, warmups)
- 7 days of sample completed workouts & daily morning readiness check-ins
- Multi-day sample food logs (breakfast, lunch, dinner, snacks + macro totals)
- Friends and a club (Build 11): two friends with shared workouts, one waiting friend request, and a run club with a weekly meetup. All made-up people
- Marked as `not_members` (`why = 'review'`) on the server so reviewer activity never alters member metrics or HQ alerts.

## Native iOS Features (Capacitor + Swift Plugins)
1. **Native Apple Health (`MilesetHealthKit`):** Connects only when tapped in Settings > Devices and apps (never on first launch). Reads workouts, distance, duration, HR avg/max, active energy, steps, resting HR, HRV, and sleep; deduplicates against Garmin/Strava; optional write-back of logged workouts and dietary nutrition (separate opt-in toggle).
2. **StoreKit 2 In-App Purchases (`MilesetStoreKit`):** Native paywall sheet with **Mileset Monthly** (`mileset_monthly`, $12.99/mo, 7-day free trial) and **Mileset Yearly** (`mileset_yearly`, $79.99/yr, 7-day free trial), product pricing fetched from StoreKit, **Restore purchases**, and **Manage subscription**. Zero external Stripe/web links appear anywhere inside the iOS app.
3. **Sign in with Apple (`MilesetAppleAuth`):** Equal option alongside email login/signup (Guideline 4.8); exchanges authorization code for a sealed refresh token and revokes it via Apple's `/auth/revoke` REST API on account deletion.
4. **Push notifications (APNs, `@capacitor/push-notifications`):** Workout, recovery and friends notifications are sent by our server, with one **Allow notifications** switch in **Settings -> Notifications** and no times to set. iOS asks for permission only after the member taps Allow at sign-up, turns that switch on, or starts a free trial. The only reminder the iPhone schedules itself (`@capacitor/local-notifications`) is "Your free trial ends in 2 days", set when a trial starts.
5. **Native Haptics (`@capacitor/haptics`):** Tactile feedback on completing workouts and saving meals.
6. **Native Share Sheet (`@capacitor/share` + `@capacitor/filesystem`):** Exports crisp PNG workout recap cards to the iOS Share Sheet.
7. **Offline Mode:** Caches Today's plan locally so launching without cellular/Wi-Fi renders a clear offline banner and today's schedule instead of a blank screen.

## How to Test Key Flows
1. **Free vs. Paid Features:**
   - **Free:** Fixed training plan, manual workout logging, manual food logging & daily totals, morning check-in note, **1 active device connection**, **1 AI meal photo read per day**, **3 AI coach questions per week**, and last **30 days of history**.
   - **Mileset (Paid / Trial / Founding 100 / Comped):** Auto-adjusting plan, dynamic training-day calorie/macro targets, all devices connected, **up to 30 AI meal photo reads/day**, weekly meal prep + grocery list, race search & taper planning, Garmin workout push to watch, up to 40 coach questions a day, and full history.
   - To view the paywall immediately while free (`PAYWALL_ENABLED=1`), tap **Upgrade** in Settings > Account, try a 2nd meal photo in **Food**, or tap **Weekly meal prep**.
2. **Apple Health:** Open **Settings -> Devices and apps -> Apple Health -> Connect** (never prompted at launch), approve categories, tap **Sync now**. To test nutrition write-back, enable **Save logged meals to Apple Health**.
3. **Subscriptions & Sandbox IAP:** Open **Settings -> Account and profile -> Upgrade** (or hit a paywall trigger) to test `$12.99/mo` or `$79.99/yr` with 7-day free trial, or tap **Restore purchases**. **Founding 100** members (signed up prior to Jan 1, 2027) and owner-granted **Comp** accounts are unlocked server-side without an IAP prompt.
4. **AI Privacy Consent:** Before sending any meal photo to AI, Mileset shows an explicit permission sheet allowing the member to decline (no photo leaves the device if declined).
5. **In-App Account Deletion:** Open **Settings -> Account and profile -> Delete account**. Explains everything deleted, reminds active Apple subscribers to cancel via Apple Settings with a direct deep link, revokes Sign in with Apple refresh tokens, deletes member data, and signs out.

6. **Friends and clubs (new in Build 11, Guideline 1.2):** Open **Activities -> Friends**.
   - **What it is:** optional and off until a member turns it on. Only accepted friends (or a club they joined) see what a member shares: one workout at a time, or every new workout once the member turns on **Share workouts automatically** (Build 13; the review account has the switch now, every member gets it when Build 13 is released; off by default, a sheet says what friends will see before it goes on, any workout can be kept private, Strava and Oura workouts are left out). No public feed, no search by name, no strangers' posts, no private messages. Friends can leave short comments on a workout that was shared with them; each member can switch comments off.
   - **Terms first:** the profile, Start a club and Join a club screens each state the Terms before the button. Accounts are 18+.
   - **Filter:** names, usernames, nicknames, club names, descriptions, meetup places, workout titles and comments go through a word filter. Every profile photo is checked before friends can see it.
   - **Report:** open a friend, a shared workout or a club, or tap a comment -> **Report** -> pick a reason. A reported photo or comment is hidden at once. A person looks at every report within 24 hours, removes the content and suspends the member if needed.
   - **Block:** open a friend or a club member -> **Block**. Both people disappear for each other everywhere.
   - **Contact:** hello@milesetapp.com is on the report screen and in the Terms.
   - **Delete:** members delete their own comments and any comment on their own workout. Turning the profile off hides everything; deleting the account deletes the profile, photo, friends, kudos, comments and shared workouts.
   - **Health data:** sleep, heart rate, recovery, weight and food are never shared. A route is shared only if the member switches it on, with the start and finish cut off.

## Metadata & Compliance Links
- **Bundle ID:** `com.milesetapp.app` · **Device Family:** iPhone only (`TARGETED_DEVICE_FAMILY = 1`)
- **Encryption:** `ITSAppUsesNonExemptEncryption = NO`
- **Privacy Policy:** `https://milesetapp.com/privacy` · **Terms of Use:** `https://milesetapp.com/terms` · **Support:** `https://milesetapp.com/support`
- **No Ad Tracking:** Meta Pixel & Meta Conversions API are completely disabled inside the iOS app.

## Notes for this review (Dec 2026)
- **Seeing the paid plans:** paid plans open for everyone on Jan 1, 2027. Until then only this demo account has the free limits switched on, so the reviewer sees the paywall from **Settings → Account and profile → Upgrade**, when adding a second meal photo in a day in **Food**, or from **Weekly meal prep**. Purchases run in the Apple sandbox.
- **Founding 100:** members who joined before Jan 1, 2027 are free for life, granted on our server; they never see a purchase screen. The demo account is not one of them.
- **Strava:** Strava limits new apps to a small number of athletes until it approves the app, so connecting Strava may show "Strava is full right now". Apple Health and the seeded demo data cover every flow without it.
- **AI:** meal photos and coach questions go to Anthropic only after the member says yes on a permission screen; both can be turned off in Settings, and every coach answer has a Report button.
- **Simpler screens (new in Build 13):** Today, Progress, Plan and Log a workout show less at once; everything else is one tap away in **Change today**, **Log something**, **More for you**, **More detail**, **More details** and **More tools**. Runners without a known pace see "Easy, slow enough to talk" instead of a pace, on the phone and in workouts sent to a watch. No feature was added or removed. This review account has them now; every member gets them, and new members get an **I'm not running yet** button at sign-up, when Build 13 is released.
