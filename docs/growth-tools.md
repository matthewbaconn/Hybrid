# Growth tools (Dec 1, 2026)

Matthew asked for the free, open-source tools that help build and market Mileset ("Just the free ones").
Picked from the growth stack research doc (Dec 1). Paid tools, tools that need a card and tools with ban or
terms risk were left out. Workers read this before reaching for a new tool.

## In use

| Tool | What it does for Mileset | Where | Cost |
|---|---|---|---|
| Unlighthouse (MIT) | Runs Lighthouse on every page of milesetapp.com and lists the slowest pages and failing SEO checks, so SEO and site workers fix what Google actually sees | `node tools/site-audit.mjs` (summary in `site-audit/summary.md`) | Free, no account |
| PostHog (free cloud plan, separate PR #233) | Sign-up to first-logged-workout funnel by `?src=` link, so growth workers see which Reels and outreach bring members who train, not just clicks | `api/growth_tools.mjs`, server-side only | Free up to 1M events a month; extra events are dropped, never billed |
| Sentry (free Developer plan, separate PR #233) | Server and cron errors in one inbox, scrubbed, so bugs get fixed before members report them | `api/growth_tools.mjs` | Free plan; the automatic 14-day Business trial ends on its own, no card |

PostHog and Sentry arrive with PR #233 and are off until their keys are Worker secrets (`POSTHOG_KEY`, `SENTRY_DSN`). The accounts are on
milesetapp@gmail.com (made Dec 1). Keys never go in this repo, a PR, a log or a chat; refer to them by name only.

### Errors in the app (Dec 26, 2026)
The app posts its own errors to `/api/app-error`; `appError()` in `api/growth_tools.mjs` decides what is kept, then they go to the event log
(`app_error`, for example "web TypeError plan") and to Sentry. At most 100 a day together, so the free plan holds. The iPhone app sends none
while `APP_ERRORS_IOS` (wrangler.toml) is "off". Before turning it on, App Store Connect > App Privacy needs Diagnostics > Other Diagnostic
Data (App Functionality, not linked to the user, not tracking), with the same entry in `ios/App/App/PrivacyInfo.xcprivacy` in the next build.

### Site audit, for workers
- Weekly, or after a PR that changes `home/`: `node tools/site-audit.mjs --pages 40`. Read `site-audit/summary.md`.
- Fix SEO checks that fail on many pages first (titles, meta descriptions, canonical, crawlable links), then the
  slowest pages. Website changes the public sees follow the usual rule: plain description and preview to Matthew first.
- Scans carry the `ms_own=1` cookie, so they never count as visits and never show in Clarity.
- Needs Chrome: it uses an installed Chrome if it finds one and downloads one otherwise; `CHROME_PATH` forces a specific one.
- Re-read an earlier scan without scanning again: `node tools/site-audit.mjs --summarize site-audit`.
- Treat "couldn't run" checks and pages with no detailed report as unknown, not passing.
- `npx` pins Unlighthouse itself, not everything it pulls in; the first run needs the internet.

### PostHog, what it receives
Events, all sent by the Worker (nothing runs in the browser but one small POST of our own to `/api/first-run`; no script, no cookie):
- `signed_up`: the `?src=` tag and `variant` (`week` or `current`, the first run the member saw, when known).
- `workout_logged`: hand-logged workouts only, the workout type only.
- `first_workout` (Dec 4): the first workout a member checks off in the app (the `done` table, never a synced Strava or Garmin run),
  with `variant` only (`none` if they never saw the first run). No type, miles or date.
- `first_run_step` (Dec 4): one per step a signed-out visitor reaches, props `step`, `variant`, `src` (the link group: home, calc, ig... never a
  handle or free text). Steps for `week` (the new first run, days and goal then your week): `fr_days` (days question shown), `fr_goal` (a race
  distance or lift focus picked), `fr_week_seen` (the week shown), `fr_save` (Save my plan tapped), `fr_signed_up` (account created). Steps for
  `current` (the welcome page and questions): `door`, `q1` to `q4`, `d1_ask`, `d1_show`, `form`, `made`. The funnel to compare is
  `fr_days` to `fr_signed_up` against `door` to `made`, then `signed_up` to `first_workout` by `variant`.
- `onboarding_step` (Dec 7): one per step of the post-plan setup guide, props `step` (gear, start, first, day1, flow), `act` (seen, connect, connected,
  skip, next, today, tomorrow, jan1, monday, keep, start, done, cal, open, resume, close), `dev` for a connect (strava, garmin, apple, oura, whoop) and `via`
  (auto, settings, meta_day1). Codes only. The same line goes to the events table (kind `onboarding_step`). Test accounts (@example.com) are not sent.
- `$identify` (Dec 4): sent once at sign-up. It ties the visitor's anonymous id to the member's id and sets the person property
  `first_run_variant`.
The person is a one-way hash of the member id. The anonymous visitor is a random 32-character code the browser keeps in
localStorage (`hp-fid`); the Worker hashes it (SHA-256 with a fixed prefix, like member ids) before it goes to PostHog. Never an email, name,
IP, the days, goal or race date a visitor picked, workout numbers, or any Strava or Garmin data. The split: the app gives each new
signed-out visitor `week` or `current` once (`FR_SPLIT = 0.5` in `index.html`, set it to 1 to give everyone `week`; `?fr=week` or
`?fr=current` picks one for testing; automated browsers always get `current` and send nothing). `/api/first-run` is rate limited like
`/api/guest-step` and drops unknown steps, variants and ids. `tests/growth_tools.mjs` checks all of it. Workers will read it through PostHog's
hosted MCP once a read-only personal API key exists; making that key is an account-security step, so it waits for Matthew.
A `first_workout` can repeat if a member un-checks their only check-off and checks one again; count people, not events.

### Meta Pixel (Dec 7, 2026), what it receives
Pixel `2638138973279384` (dataset "Mileset Webite"), so Meta ads can optimize for sign-ups. Code: `api/meta_pixel.mjs`
(website, added by the Worker like Clarity) and the `px` block in index.html (app). Test: `tests/meta_pixel.mjs`.
- Website pages: base code + one `PageView`. Not on `/embed/` pages or our own browsers (`ms_own`, `?me=1`).
- App: only while signed out, one `PageView` on a clean address (link tags like `?src=` only), and `CompleteRegistration`
  once after `/api/signup` returns the new account, with a random `eventID` (also kept per browser in `ms-px-cr`). For a
  later Conversions API copy, send the same ID from the server to dedupe. Never for automated browsers.
- Server copy (Conversions API, Dec 7): `/api/signup` sends the same `CompleteRegistration` with the app's event ID
  (`px` in the sign-up body: eid, fbc from `?fbclid=`, trimmed url), the user agent, `action_source: website`. Never the
  IP. Needs the `META_CAPI_TOKEN` GitHub secret (api.yml copies it to Cloudflare; `REFRESH_KEYS` to replace it later).
  `META_TEST_CODE` (TEST + digits) sends to Events Manager > Test events. Logged as events kind `meta_capi`.
- HQ: Overview > Meta Pixel card (hq-state `meta_pixel`): on/off, server copies sent/failed, Meta's own 7-day totals.
- Never: email, name, phone, member IDs, invite codes or sign-in/reset links. `autoConfig` is off, `disableConfigLoading`
  stops the remote settings (form-field matching), and automatic advanced matching is off on the dataset.

## Strava: workers stay off Strava data
Checked Strava's own pages on Dec 1, 2026 (API Agreement and API Policy, both effective June 1, 2026):
- API Policy §5.3: no use of Strava Data "in connection with the development, training, evaluation, or operation of
  any AI Application", including "ingestion into a context window or working memory", and including data "derived
  from, aggregated from, anonymized from, or generated using Strava Data".
- §5.3 exempts only the Strava MCP, and §3.5 allows that MCP only for a subscriber's "personal use of their own
  Strava data"; it "may not be used to enable, any commercial or third-party access".
- §5.4: no processing of Strava Data "for the purposes of analytics", even aggregated or anonymized, and no combining
  it with other customer data. So Strava workouts never go to PostHog or HQ funnels.
- §2.3: a user's Strava Data may be shown only to that user. §6.2: cache at most 7 days. Built Dec 21, 2026 (`api/strava_cache.mjs`, `tests/strava_cache.mjs`).
- The brand guidelines (revised Sep 29, 2025) have no AI rule.

What this means: no worker, routine or Claude session reads Strava data (members' or Matthew's) for business work,
including through the Strava connector. The app's existing rule stands: Strava data never goes into AI prompts and is
shown only to its athlete (CLAUDE.md hard rule 3).

## Left out, and why
- DataForSEO ($50 top-up), aeo-tracker (paid AI API keys), Claude Code review action (API usage), asc CLI (Apple's
  $99 a year), Better Stack (vendor account, not open source): cost money or need a card.
- GEO Optimizer Action: small, young repo; revisit once it's more widely used.
- IndexNow and Bing AI Performance: free, but need a public key file on the site or Bing Webmaster verification,
  which put something under Matthew's name; ask him first.
- Remotion: out of scope for this pass.
- instagrapi, TikTok-Api, uploader bots, scrapers: account ban or terms risk.
