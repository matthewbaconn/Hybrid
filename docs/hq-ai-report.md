# HQ: Export AI business report

Matthew, Dec 9, 2026: "a single feature in HQ that allows me to export the complete, accurate state of Mileset at any
time and give it to any AI for an independent business assessment."

## Where it is

HQ (app.milesetapp.com/hq/), the **AI report** button at the top right of the header, on every tab. It opens a sheet:

- **Copy AI report**: the whole report as Markdown on the clipboard, ready to paste into ChatGPT, Claude or Gemini.
  It starts with a suggested prompt for the AI.
- **Download Markdown** / **Download JSON**: the same report as a file (`mileset-ai-report-<time>.md` / `.json`).
- When it was generated, how fresh each source is (fresh, stale or unavailable), and every number that isn't available
  with the reason. **Refresh** rebuilds it.

## How it works

`hq/report.js`, in the browser only. Opening the sheet refreshes HQ's own reads and builds the report from them:

| Source | What it gives |
|---|---|
| `/api/hq-state` (api/hq_state.mjs) | the bills typed in HQ > Money, failed charges, the App Store's public rating, members, Founding 100, sign-ups, activation, training, retention, stalled members, visitors, sources, 30 days of `funnel_daily`, server events |
| Vesper's sealed office and heartbeat (opened on the device with the HQ key) | workers (runs, results, failures, objectives, summaries), spend vs caps, approvals waiting, incidents, directive, experiments, backlog |
| GitHub (public repo) | open and recently merged pull requests, latest workflow runs, merged counts for 7 / 14 / 30 days |
| `docs/feature-audit.md` on main | the current feature list, condensed |

No new endpoint, no database change, no AI call, no cost. Nothing is stored or sent: the report exists on the page until
it is copied or downloaded. Without the HQ key the private sources show as unavailable; nothing is guessed.

## Accuracy rules

Every number carries a kind: `verified` (counted by a system), `estimate` (computed from verified numbers, with its
basis, e.g. the Founding 100 projection and visit-to-sign-up rate), `reported` (written by Vesper or a worker) or
`missing` (with why). Missing data is never shown as zero. Definitions follow docs/metrics.md.

## Privacy rules

Counts only. Never a member's name, email, id, health, food or workout data, never keys or tokens. Sign-up sources that
carry an inviting member's name are folded into `member_invite`. Free text written by workers or Vesper passes a
filter that removes emails, links, handles, phone numbers, long ids, key-like strings and likely names (it over-redacts
on purpose). His agenda, exams, races, devices and member lists are never read.

## Not instrumented yet (what the report lists as missing)

Daily active members, nutrition/food-log engagement, Instagram reach and clicks, TikTok, Meta Ads spend (until Meta is
connected to Vesper), any regular bill not typed into HQ > Money yet, customer feedback
(lives in Vesper's member-voice file), App Store downloads and iPhone crashes.

## Tests

`node tests/hq_report.mjs` (fixture with known numbers and planted private data; checks every exported number against
its source, the 7/14/30-day comparisons, the missing list, the privacy filter, and the sheet on a phone and a desktop).
`NO_BROWSER=1` runs only the node part. Locally, `CHROME=<path to chrome>` uses an installed Chrome.

## For Claude Duet and other sessions

Sessions can't open HQ (it needs the HQ key on Matthew's device). To give an AI the report, Matthew taps **AI report >
Copy** in HQ and pastes it. When building on it, keep the report built from HQ's existing reads; a new number belongs in
`/api/hq-state` or Vesper's office first, then one line in `hq/report.js`.
