# Plan for Matthew's yes: workers, homepage proof, outreach address

Written Dec 6, 2026, from the audit in `docs/audit-2026-12.md`. Nothing here is built or changed yet. Each part says
what changes, what it costs, how to undo it, and what you'd be saying yes to. Meta ads are left alone.

## 1. Cut and merge workers

**Goal:** fewer runs that only report, so the cards and HQ show what actually moves members. Today about 25 roles and
jobs run, and four of them produce real results: the ship gate, the app's 15-minute cron, Claude Duet's sends, and the
tests and backups.

**What would change**

| Today | After | Why |
|---|---|---|
| Ship gate boots Opus every hour, 24/7 | Still hourly, but Vesper checks for a ready PR first (a free GitHub read). No ready PR means no run. | 173 of 338 runs in 14 days found nothing to do |
| CEO shift (Mon/Thu), product lead (daily), dev lead (Mon/Wed/Fri), growth sprint (daily): 4 Opus roles | **One "build lead" run a day** (11:43 ET). It reads the scorecard and funnel, picks the single biggest leak, and ships one fix or page as a PR. | The four mostly re-read the same numbers, and wrote 0–1 PRs a week between them |
| Nightly audit, daily 02:43 | Sundays, plus any night after a failure alarm (the new job alarms feed it) | Weekday runs built nothing (already your Dec 4 rule for upgrades) |
| Search worker, daily 06:19 | **Cut.** Vesper's own Search Console pull (`gsc.py`) keeps the data | No run log, no commits |
| Seven growth cards, each with its own "move" and angle ledger | **One growth card** with three numbers (sign-ups by source, first workouts, replies). Sources stay split by tag so you can see what works. | All seven were "flat". Six handed their move to the same role, and social handed its move to a role retired Dec 3 |
| Worker "workday" drafts, 3× a day | **Cut** | Gated off every day: they need $1.50 left of a $0.62 cap, and nothing reads the drafts |
| Experiments quota (5 a week, 30 a day allowed) | Log an experiment only when something is sent or posted. No quota. | 111 logged, 54 never sent, 0 won |
| Scout, clubs and community as separate cards | Folded into Duet's outreach loop. Community stays parked until a device with a browser can read forums. | Duet does all the sending, and the cards only scored it |
| Auto-retry of a failed ship gate run | Off for the `worker` role (the retry always fails) | Today's "Claude couldn't retry worker" |

**Stays as is:** the app's 15-minute cron and weekly member email, Duet, the nightly test, the 3× daily sign-up test,
the D1 backup, the heartbeat, the QA sentinel and Vesper's free plain-code jobs.

**Cost:** saves money and limits. That's roughly 2.5 fewer hours of Opus runs a day on your Claude plan, and fewer CI
minutes (the CI backlog timed out a SHIP IT today). No new spending.

**Risk:** the merged build lead does less "thinking out loud". The growth card loses its per-worker history, but it's
archived in `status/` and stays readable.

**Undo:** each step is its own small PR, so "undo <n>" restores any one role. The cloud triggers are paused, not
deleted, so they can be switched back on.

**Order (one PR each, about a day apart, watching the cards in between):**
1. Ship gate pre-check and the retry fix.
2. Cut the search worker and the workday drafts.
3. The experiments rule.
4. One growth card.
5. Merge the four Opus roles into the build lead.

## 2. Homepage proof section

**Goal:** give a cold visitor a reason to trust Mileset before the "Build my free plan" button. Today 243 visits a week
turn into about 4 sign-ups, and the page has no press, no member voices and no FAQ.

**What would change (milesetapp.com homepage only)**
- **Press line under the hero:** "As featured in The 5K Runner", linked to the article. PR #338 already adds it to the
  footer, so this moves it up where people look first.
- **Real numbers, read live:** "<n> athletes training with Mileset · <n> Founding spots left", from the same counts HQ
  shows. Never rounded up or padded (hard rule 4).
- **Member quotes: only real ones, with permission.** None are collected yet. Step one is an email from you to the 3–5
  members who trained most, asking for one sentence and whether we may show their first name. The section shows no
  quotes until at least two arrive.
- **A 5-question FAQ** (also marked up for Google):
  - Is it free?
  - What do I need to start?
  - Which watches and apps does it work with?
  - What happens to my data?
  - How is it different from Runna or a spreadsheet plan?
- **Footer:** a legal name and city next to © 2026 Mileset, so the site doesn't look anonymous.
- **Buttons:** "Open the app" in the nav and footer becomes "Build my free plan", the same as the hero, each with its
  own `?src=` tag so we can see which button works.

**Cost:** none. **Measure:** visit → sign-up from `real_visitors_7d` for 14 days before and after. Keep it if sign-ups
per 100 real visitors go up.

**Undo:** one PR, "undo <n>".

**What you'd be saying yes to:** the copy and layout (you'd see phone and desktop previews in HQ first), and sending
the quote-request email to the top members.

## 3. A separate address for outreach

**Goal:** cold outreach (creators, clubs, gyms) shouldn't be able to drag down the address members' welcome and
password-reset emails come from. Today both go out from hello@milesetapp.com, and 33 cold emails went out from it on
Dec 6 alone.

**What would change**
- **A new sending subdomain**, for example `outreach.milesetapp.com`, verified in Resend. You'd add 3–4 DNS records in
  Cloudflare (SPF, DKIM, return-path); I'd give you the exact values. hello@milesetapp.com stays for members only.
- **Outreach emails go out as "Matthew at Mileset" <matthew@outreach.milesetapp.com>.** Replies still go to the inbox
  you read today.
- **The send tool picks the address by tag:** outreach tags (`em_`, `amb_`, `club_`, `gym_`, `outreach_`, bumps) use
  the outreach address, and member replies keep hello@. This touches the protected email code, so it comes to you as
  an install tap.
- **Warm-up:** at most 5 outreach emails a day in week 1, 10 a day in week 2, then the current cap. The bounce list
  (being built now) applies to both addresses.
- **DMARC:** after 2 weeks of clean reports, move from `p=none` to `p=quarantine` for the whole domain.

**Cost: check first.** Resend's free plan allows one domain, and a subdomain counts as a second domain. If you're on
the free plan, this needs Resend Pro ($20 a month). If you're already on a paid plan, it's $0. If you'd rather not pay,
the free alternative is to keep hello@ but cap outreach at 10 a day, with bounce handling plus the new job alarms
watching for complaints.

**Undo:** switch the send tool back to hello@ (one line). The DNS records can stay without doing any harm.

**What you'd be saying yes to:** the DNS records, the Resend plan (if it costs money), and the protected install.
