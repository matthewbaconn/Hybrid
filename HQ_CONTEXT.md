# HQ_CONTEXT: how Mileset's command center fits together

HQ (`/hq/` on the app's address) is the owner's 24/7 command center. HQ v2 (Nov 29, 2026) shows the whole business in
three tabs: **Overview**, **Growth & Money** and **System & Logs**, under a slim heartbeat bar. This file is the
permanent map for any Claude session working on it. The repo is public: no secrets, keys, member data or account
numbers belong here.

## Layout (Dec 7 cleanup, Matthew: "not as scattered all over the place")
Each fact lives in one place. **Home**: the core, the course from visit to week 2 (with the not-yet-trained count), Needs you (approvals + the mail
desk's replies), From Vesper (Vesper's messages; read every 45 s while HQ is open), Today, Growth workers, then the charts. **Growth & Money**:
Search, Social media, scorecard, sources, Money, accounts, Meta Pixel, usage. **Approvals**: only the list to approve. **System & Logs**: what HQ
can't see yet, devices, workers, server, tools, log. The mail desk is read as soon as HQ opens and every 90 s after.

## The pieces

| Piece | What it is | How HQ sees it |
|---|---|---|
| **Mileset** | The app (`index.html`, `plan.js`) and its Cloudflare Worker API (`api/worker.js`, D1 database `hybrid`). Training plans and coaching for runners and hybrid athletes. | Live counts through `/api/hq-state` |
| **Founding 100** | The first 100 members before Jan 1, 2027 are free for life (`FOUNDING_MAX`, `FOUNDING_END` in the Worker). | `founding` in `/api/hq-state` |
| **Garmin sync** | Workouts arrive from Garmin (and Strava, Apple Health). When both Garmin and Strava have a workout, the Garmin copy is kept. | Counted as training in activation and retention |
| **Strong at 180** | The owner's own plan page. **Off limits**: HQ never reads, shows or changes it. | Not shown |
| **Claude Duet** | Claude as the owner's chief of staff, on the Claude Ultra plan. Drafts outreach for approval; never sends on its own. | Heartbeat dot. Ultra usage % has no live source yet ("not connected yet"). The Growth tab's Duet usage panel shows runs and minutes per day for the scheduled Claude jobs; Claude Duet's own work shows as pieces of work logged per day (one per thing its chats, threads and routines finish; Claude reports no minutes for Duet) |
| **Vesper Relay** | Mileset's backend engine (separate `vesper-relay` repo). Runs the scheduled workers, the ship gate, the spend ledger and the encrypted HQ mailbox, and offers MCP tools to Claude. | Sealed heartbeat (`tel`) and sealed private office (`state`) in the HQ mailbox, plus `hq.json` / `hq-full.json` on the `vesper/hq-data` branch |
| **Mac** | The owner's Mac. Vesper runs jobs on it with `trigger_mac`. | `hq2.dev.mac` in the office, if Vesper sends it |
| **Stark** | The owner's Windows laptop. Vesper runs jobs on it with `trigger_stark`. | `hq2.dev.stark` |
| **Govee lights** | Smart lights. Vesper controls them with `control_govee`. | `hq2.dev.govee`, if Vesper sends it |

### Vesper's MCP tools (as of Nov 29)
The original plan named 10; Vesper offers these 22 today:
`read_ceo_state`, `read_worker_scorecard`, `refresh_scorecard`, `read_lessons`, `read_roadmap`, `save_idea`,
`read_next_moves`, `mark_move_done`, `read_stalled_members`, `log_experiment`, `read_experiments`, `log_event`,
`read_recent_events`, `read_member_voice`, `read_device_results`, `trigger_mac`, `trigger_stark`, `control_govee`, `alert`,
`meta_get_top_organic_posts`, `meta_stage_or_launch_ad`, `meta_sync_ad_insights` (the Meta ads engine, vesper-relay `metaads.py`).
HQ's System & Logs tab lists them (`TOOLS` in `hq/v2.js`); keep that list in step when a tool is added or removed.
A tool shows Ready while Vesper Relay's heartbeat is healthy, or Vesper can report each tool in `hq2.tools`.

## Files
- `hq/index.html` + `hq/v2.js`: HQ v2 (the page and its drawing code).
- `hq/board.js`: the live board at the top of the Office tab (Dec 1). The business flow (site visits, sign-ups, first
  workouts, active members from `/api/hq-state`, with today's agent jobs under the stage each helps), three lanes
  (Running now, Waiting on you, Done today) and the team, where tapping anyone opens their day, next run and failures.
  Reads `tel.ev` (the shared activity feed's last 24 h: `[time, source, category, summary]`, newest first, 40 at most)
  and `tel.run` (workers mid-run: `[role, started]`) from Vesper's minute heartbeat, plus Approvals' waiting list,
  the office desks and the worker run feed. Built once and patched in place (keyed rows, counted numbers), so it never
  flickers; when the heartbeat is old it says so and dims. Read-only. Tested in `tests/hq_v2.mjs` (6c).
- `hq/office.js`: the live office above the live board (Dec 1). A canvas scene with a room per team (your corner
  office, front office, growth floor, engineering, strategy, machine room) joined by a red running track. Every agent
  is a person at a desk (Stark and the Mac are robots): typing while working, coffee when idle, head down when asleep,
  an empty chair when paused, a red ring when stuck. Bubbles show what each is doing (desk status, `tel.run` and the
  shared feed via `HQ.board.events()`); new finished work pops a bubble. Waiting approvals are a paper stack and flag on
  your desk, and the agent who asked walks over the track with the paper. Tap anyone for the board's day sheet, your
  desk for Approvals. "Full screen" (or `/hq/?office`) opens `#ao-amb`, a desk-monitor display: the scene, a ticker
  (members, first workouts, Founding spots left, sign-ups in 24 h from `/api/hq-state`), the waiting strip, a running
  activity line, the clock, and a screen wake lock. Sign-in is untouched (the device's key, as everywhere in HQ).
  Hooks in by wrapping `HQ.board.draw`, so v2.js and board.js stay as they are. About 30 frames a second, paused when
  the tab is hidden or the scene is off screen; reduced motion stops walking and swaying. Read-only. `HQ.office` has
  test hooks. Tested in `tests/hq_v2.mjs` (6d).
- `hq/inbox.js`: the mail desk (Dec 3). A desk in the front office (and a mail button on the office controls) opens a
  sheet with real people's replies to our emails first, "Your turn" when the last word is theirs, every email we sent
  as replied / waiting (under 7 days) / no answer / bounced, filters by status and outreach batch (`?src=` tag), and
  the whole thread on tap (ours, theirs, ours after). "Reply in Gmail" opens the thread in Gmail; nothing sends,
  drafts or changes mail from HQ. Data is the sealed Tier 1 read `q:"mail"` (vesper-relay `vesper/hqmail.py`, built on
  the server's read-only inbox archive), held in memory only; the device keeps just which thread ids were opened
  (`hq-mail-seen`) for the new-reply badge on the desk. `HQ.inbox` has test hooks. Tested in `tests/hq_v2.mjs` (6e).
- `hq/leads.js`: Creators (Dec 26). The people we ask to promote Mileset, in buckets with a filter by offer. Reads and
  changes `/api/admin/leads` (`api/leads.mjs`, owner sign-in only); Vesper adds people over the signed
  `/api/admin/leads-sync`. Up to 10 waiting people come up as New a day. It never messages anyone, keeps no email
  address or phone number, and has no delete. Tested in `tests/hq_leads.mjs`, with made-up people only.
- `hq/core.js`: shared data layer (key handling, sealing, mailbox, sync loop, plain-English helpers). Used by v2 and the old floor.
- `hq/floor/`: the v1 "command floor", kept as a fallback (`hq/ui.js`).
- `api/hq_state.mjs`: the `/api/hq-state` endpoint. `api/worker.js` routes it.
- `hq/signup-test.js`: the daily sign-up test alert (Dec 1). Reads the latest finished run on main of
  `.github/workflows/signup-test.yml` (`tests/signup_flow.mjs`: milesetapp.com > app > plan > account > Today, then the
  @example.com test account is deleted) from GitHub's public API, at most every 15 minutes. A failed run is a red alert
  naming the broken step (the run's "Sign-up test" annotation); no run for 26 h is amber. HQ only, never Telegram.
  Tested by `tests/hq_signup_alert.mjs`.
- `tests/hq_state.mjs` (endpoint, local API), `tests/hq_v2.mjs` (page, phone + desktop), `tests/hq_floor.mjs` (old floor). CI: `.github/workflows/hq-check.yml`.

## The key and the mailbox
The owner opens HQ from Vesper's private link (`#k=<key>`). The key stays on the device (`localStorage` `hq-k`) and is
never sent anywhere. The mailbox name is `sha256("mileset-hq-box-v1:" + key)`. Everything private travels sealed with
AES-256-GCM: Vesper's heartbeat (`aad mileset-hq-tel-v1`), its office (`mileset-hq-v1`), HQ's commands
(`mileset-hq-cmd-v1`) and Vesper's answers (`mileset-hq-ack-v1`). The server only ever stores sealed envelopes.

## `/api/hq-state`: the whole live state in one read
`GET /api/hq-state?box=<mailbox name>` (rate limited; 400 for a bad name, 404 for a mailbox Vesper doesn't write to).
Counts only, never names, emails or ids. Real members only (`REAL()`: no test or owner accounts).

```
{ v: 2, now,
  founding:   {max, claimed, left, ends},
  members:    {total, ...funnel counts},
  activation: {signed_up, first_workout, with_plan, rate, within_72h: {eligible, trained}},
  retention:  {eligible, week1, week2},            // plan holders 14+ days in: trained days 0-6, then 7-13
  stalled_72h:{total, with_plan, app_emailed},     // 72+ h in, no workout yet; how many got the app's own email
  signups:    {d1, d7, last_at},
  sources:    {<source>: {signed_up, trained, w1_7d, w2_7d}},
  visits:     {site_7d, app_7d, days: [[day, site, app]]},
  history:    [[day, signed_up, plan, trained, stuck]],   // last 30 days
  server:     {cron_last_ok, events_24h: [{kind, ok, failed}]},
  vesper:     {relay_last_seen, office_at, tel: <sealed>, state: <sealed>},   // HQ opens these on the device
  github:     {ok, pulls: [...], runs: [...]},     // public lists, cached at the edge
  not_connected: [{key, what, why}] }              // figures with no live source, shown as "not connected yet"
```

## What Vesper can add to its office (`hq2`) to light up more of HQ
HQ already reads these if present; until then it says "not connected yet" or "not reporting yet", never a made-up number.
- `hq2.dev.{mac,stark,govee}`: `{ts, ok, busy, on}` from each device's last check-in.
- `hq2.scorecard`: the `read_worker_scorecard` object (`cards`, `retired`, `at`). Ranks the Worker Scorecard and counts active vs retired workers.
- `P.use` (top level of the office, not `hq2`): `{days, roles: {role: [[runs, minutes] x7]}, duet: {today, from, days: [count or null x7], full}}` from `status/log/*.jsonl` and the activity feed, last 7 ET days with today last. Feeds the Duet usage panel; without it the panel shows today and 7-day totals from `d` and `x.work7`.
- `hq2.claude`: `{pct, reset_at}` for Claude Ultra usage. Without it the bar shows a countdown to Monday.
- `hq2.actions`: `{used, cap}` GitHub Actions minutes for the month (budget 2,000).
- `hq2.mrr`: monthly recurring revenue, once pricing is live.
- `hq2.social.{ig,fb,tt}`: `{reach, clicks}` per channel. Sign-ups per channel come from the app's own tagged links.
- `soc` (top level of the office, Dec 1): the **Social media** section at the top of Growth & Money. Vesper's `social.py`
  reads Instagram and the Facebook Page every 6 hours, GET only, never an ad account. `{at, every_h, fol: [[day, ig, fb]],
  ig: {ok, err, user, followers, count, d7: {views, reach, engaged, interactions, taps}, reach_days: [[day, n]],
  posts: [{t, kind, cap, url, reach, views, likes, comments, saves, shares}]}, fb: {ok, err, name, followers, d7: {views,
  engaged, follows, visits}, view_days, posts}, tt: {connected: false, why}}`. Captions' first words and post links only,
  never a key. Overview's Social channels card and Social accounts fall back to these 7-day numbers and followers.
  TikTok shows "Not connected yet" until a Mileset TikTok is connected and read.
- Founder emails waiting for approval go in the office's asks (`a`) as `{k: "email", id, who, title, trigger, preview}`.
  `who` is a first name only. Never put an email address in the office.
- `hq2.ads`: the $5.00/day Meta ads engine. `{ready, missing: [key names], blocked, cap, pause_at, dest, synced_at,
  live, staged, recent, today, spend_total, clicks_total, signups_total}`. Key names only, never values or the ad
  account number. Until `ready`, "What we're missing" shows the one-step setup card with `META_ADS_TOKEN`,
  `META_AD_ACCOUNT_ID` and `META_PAGE_ID`; once ready, Money & Burn shows today's ad spend against $5.00.
- A staged ad goes in the asks (`a`) as `{k: "ad", id, title, cost: 5, url, why}`. Its Approve sends the sealed
  command `{t: "ad", id, v: "launch", budget: 5}` (Reject: `v: "reject"`). Vesper turns that one ad on only for exactly
  $5.00/day; it pauses itself at $5.00 spent in a day and at $10 spent with no sign-ups, then stages the next post.

## Guardrails (the owner's words, Nov 29)
- Never send outbound emails, spend ad budget, delete data, merge risky changes or upgrade servers without the
  owner's explicit approval in the Ship Gate. HQ's Approve and Reject only hand the decision to Vesper through the
  mailbox (`ship`, `hold`, `install`, `ad` or a plain text command); Vesper's own approval path carries it out. HQ itself
  sends, spends, merges and changes nothing.
- Always check Gmail (the milesetapp inbox and the hello@ inbox) before staging a stalled-member email, so no member gets
  duplicate outreach. The app already sends its own first-workout email (`stalled_72h.app_emailed`).
- The $5.00 daily spend cap and the 2,000-minute monthly GitHub Actions budget are enforced automatically by Vesper.
  HQ shows amber at 80% and the hard pause at 100%.
- Never use the Meta ad account the owner has ruled out.
- App changes ship only through the hourly ship gate; changes marked `NEEDS MATTHEW` wait for his OK.
- Plain English on the Overview and Growth tabs; raw logs only in System & Logs.

## The owner's decisions (Nov 29, 2026)
He picked these on Nov 29 ("Yes, go with your picks"). Keep every HQ change in line with them.
1. **Email approval:** reviewed outreach and member nudge emails send without asking (up to 15 first-time emails a
   day). Replies stay on cards. Every other outbound email waits for his Approve in HQ.
2. **72-hour stalled-member check-ins: off.** The app's own first-workout email covers it; nothing extra is sent.
3. **One brain:** Claude Duet decides; Vesper computes and carries out. Vesper stops its own planning alongside Duet.
4. **The HQ approval is the final OK.** No second confirmation in Telegram. HQ's approvals need his owner passcode (Dec 3; it replaced Face ID/passkeys), typed for each action and set only over SSH, because the HQ key alone also sits in a browser profile Stark drives. Since Dec 4 it is asked ONLY on approvals (approving or rejecting installs, SHIP ITs and approval cards, plus saving a key, a member action or a higher spend cap); lights, device controls, refreshes, views and typed requests never ask, and anything they'd need his OK for lands on the Approvals list instead (vesper/hqbox.py needs_pw, hq/core.js needsPw).
5. **Old member emails:** new ones stop going into the repo and the current files are cleaned; git history is not
   rewritten.

Also decided Nov 29 ("I want that"): one daily approval batch in HQ instead of a text per change, and small low-risk
changes such as website wording keep shipping through the hourly ship gate on their own, shown in HQ afterward.

## Search on Google (Dec 1, 2026)
Matthew: "set up a spot on the hq that shows all my sites and where they are when searched up on google like how far
back, for all my sites, and also all the visits ... we should have a workler that is trying to figure out how to
maximize clicks and relevancy of sites so they are clicked on more".
- `hq/search.js` draws the "Search on Google" section at the top of Growth & Money (hooked into `PANES.growth` in
  `hq/v2.js`). One card per site (milesetapp.com, app.milesetapp.com, hybrdrunning.com, app.hybrdrunning.com): Google
  page ("Page 6, about result #51"), times shown, clicks, click rate, this week vs last, a daily chart, the searches it
  shows for, and real visits from `/api/hq-state` (site_7d / app_7d).
- Data: the sealed office's `srch` block, built by vesper-relay `vesper/search.py` from `status/search-rank.json`. The
  daily search worker (a Claude Code routine, 6:19am ET) refreshes that file from Google Search Console through
  Windsor.ai, and adds title/description ideas. It proposes only: any change to a public page comes to Matthew as a
  preview with a plain description first.
- A site Search Console can't read says "Not tracked" with the reason, never zeros. Tests: `tests/hq_search.mjs`
  (fixture `tests/hq_search_fixture.mjs`, also used by `tests/hq_v2.mjs`).
