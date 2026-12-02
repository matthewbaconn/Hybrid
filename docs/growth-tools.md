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
Two events, sent by the Worker: `signed_up` (with the `?src=` tag) and `workout_logged` (hand-logged workouts only,
the workout type only). The person is a one-way hash of the member id. Never an email, name, IP, workout numbers,
or any Strava or Garmin data. Workers will read it through PostHog's hosted MCP once a read-only personal API key
exists; making that key is an account-security step, so it waits for Matthew.

## Strava: workers stay off Strava data
Checked Strava's own pages on Dec 1, 2026 (API Agreement and API Policy, both effective June 1, 2026):
- API Policy §5.3: no use of Strava Data "in connection with the development, training, evaluation, or operation of
  any AI Application", including "ingestion into a context window or working memory", and including data "derived
  from, aggregated from, anonymized from, or generated using Strava Data".
- §5.3 exempts only the Strava MCP, and §3.5 allows that MCP only for a subscriber's "personal use of their own
  Strava data"; it "may not be used to enable, any commercial or third-party access".
- §5.4: no processing of Strava Data "for the purposes of analytics", even aggregated or anonymized, and no combining
  it with other customer data. So Strava workouts never go to PostHog or HQ funnels.
- §2.3: a user's Strava Data may be shown only to that user. §6.2: cache at most 7 days.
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
