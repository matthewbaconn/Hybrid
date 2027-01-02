# Mileset

Mileset plans running and lifting together and tracks food in the same app. Answer a few questions (race or goal,
current running, lifting days, schedule) and get a week-by-week plan with paces, strength days and food targets that
rise on training days. It also plans HYROX, triathlon, swim and cycling events, and general fitness.

- **iPhone:** [Mileset Training & Nutrition in the App Store](https://apps.apple.com/us/app/mileset-training-nutrition/id6845660114)
- **Android or a computer:** https://app.milesetapp.com/ (runs in the browser; there is no Google Play app)
- **Website:** https://milesetapp.com/
- **Prices:** a free plan, or Mileset Pro at $12.99 a month or $79.99 a year. What each one has: https://milesetapp.com/pricing
- **Watches and apps:** Garmin, Apple Health, WHOOP and Oura connect now. Strava has a waitlist. Details: https://milesetapp.com/devices

Current as of January 1, 2027. Older pull requests in this repo describe offers and limits that no longer apply, and
many describe ideas that never shipped. The website is the source for what Mileset does and costs today.

## Tracking

- **Morning check-in:** five taps (sleep, sleep quality, soreness, energy, stress) give a readiness score.
  Green trains as planned, amber trims the session, red makes the day easy and moves the workout.
- **Workouts:** connect Garmin, Apple Health, WHOOP or Oura (Strava has a waitlist), or log them by hand.
  A logged workout checks off the planned session and adds its calories to the day.
- **Calories:** base target from the 7-day average weight (about 13 cal/lb, minus 400 when cutting) plus
  logged training (75% of it when cutting). Food can be logged for any of the last 30 days.
- **Weight:** morning weigh-ins, 7-day average, weekly change and distance to goal on the Training tab.

## Coaching and notifications

- **Runs adjust from how the last ones went:** workout reps (Strava laps, or the rep pace typed in) vs target move
  the next workouts' paces 5 s/mi (max ±15) and add a rep after a too-easy workout; easy runs that are too fast
  get a note; an on-target long run makes the next one's last mile steady.
- **Weekly calorie rules:** deficit starts at 400, then ±150 a week from the weight trend (250–750), every 8th
  week a diet break, maintenance at the goal weight. Hard days are at most 250 under.
- **AI coach notes:** a short review after each workout and a note after the morning check-in (12 a day max).
- **Notifications** (Settings → Notifications; on iPhone, install to the home screen first): morning check-in
  reminder, a summary after each workout, Monday recap, bedtime reminder. A Cloudflare schedule runs every
  15 minutes; Strava tells the server about new activities, with an hourly backup sync.
- The plan logic is in `plan.js`, shared by the app and the server.

## Connect Strava

Strava limits how many athletes a new app can connect, so new members join a waitlist. The Worker keeps the limit in
`STRAVA_CAP` (wrangler.toml); keep it in step with strava.com/settings/api. To switch the button on: set the Strava app's Authorization Callback Domain to
`hybrid-api.hybridapp.workers.dev`, add repository secrets `STRAVA_CLIENT_ID` and `STRAVA_CLIENT_SECRET`,
then run "Deploy API".

## Accounts and backend

People sign up with email and password. Their plan, checked-off sessions and food log are saved on the
server, so they follow them to any phone. Food photos and descriptions are read by AI on the server;
the AI key never reaches the app. The free plan has 1 meal photo estimate a day, and Pro has up to 30.

The backend is in `api/`: a Cloudflare Worker with a D1 database (`api/migrations/`). The
"Deploy API" workflow deploys it from three repository secrets: `CLOUDFLARE_API_TOKEN`,
`CLOUDFLARE_ACCOUNT_ID` and `ANTHROPIC_API_KEY`. Settings → Delete my account removes a person's
account and all their data.
