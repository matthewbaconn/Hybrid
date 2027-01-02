// HQ v2 live state (Matthew, Nov 29, 2026: "a single /api/hq-state JSON endpoint powering every widget on HQ so you
// can read the entire live state of the business in one call"). GET /api/hq-state?box=<64 hex>.
//
// What it holds: COUNTS only from the Mileset database (members, Founding 100, activation, retention, stalled members,
// sign-ups per source, site visits, the daily funnel history, server event totals), Vesper's sealed heartbeat and
// sealed office exactly as stored (this Worker can't read them: only HQ's key opens them), when Vesper's relay last
// checked in, and GitHub's public pull request and check lists for this repo. Never a member's name, email, id,
// workout, Strava or Garmin data, or anything a member typed. The repo is public, so this file is too.
//
// Who can read it: whoever holds an HQ mailbox name (the SHA-256 that HQ derives from its private key) that Vesper is
// actually writing to. That is Matthew's HQ and Vesper's own server; a stranger with a made-up name gets a 404.
// It only reads: nothing here sends, spends, merges or changes anything.
import { downloadsState } from "./hq_downloads.mjs";
import { pathState } from "./hq_path.mjs";
import { publicEventsSQL } from "./events_safe.mjs";
import { metaBlock, metaStats } from "./meta_pixel.mjs";
import { SITE_PAGES, REAL_KINDS } from "./visits.mjs";
import { trainedIn, trainedEver, trainedCounts } from "./trained.mjs";
import { revenueState } from "./revenue.mjs";
import { aiCosts } from "./ai_costs.mjs";
import { activeState } from "./active_today.mjs";
import { billsState, storeState, weekBefore } from "./hq_money.mjs";

export const HQ_STATE_VERSION = 2;
// a real person's visit: one of the REAL_KINDS on one of the site's pages (fixed strings from api/visits.mjs, never input)
const REAL_VISIT = "(kind IN (" + REAL_KINDS.map(k => "'" + k + "'").join(", ") + ") AND (path IN (" +
  [...SITE_PAGES].map(p => "'" + p.replace(/'/g, "") + "'").join(", ") + ") OR path LIKE '/founding/%'))";
const GH_REPO = "matthewbaconn/Hybrid";

// Sources HQ shows but this endpoint has no live feed for yet. HQ prints them as "not connected yet", never as a number.
export const NOT_CONNECTED = [
  ["claude_usage", "Claude plan usage and the Monday reset", "Anthropic doesn't offer a usage feed for the Claude plan yet."],
  ["actions_minutes", "GitHub Actions minutes for Vesper's private repo", "Needs a GitHub billing read token on Vesper's server. Mileset's own repo is public, so its runs don't use minutes."],
  ["meta_ads", "Meta Ads spend, reach and clicks", "Vesper's server has no Meta Ads access yet."],
  ["tiktok", "TikTok reach, clicks and followers", "No TikTok data feed is connected."],
  ["ig_reach", "Instagram reach and link clicks", "Vesper's feed carries the follower count only; reach and clicks aren't pulled yet."],
];

/** Dec 22: the tables that hold nothing but an account's id, dates and labels. Deleting an account now clears them too (api/worker.js).
    leftAfterDelete counts the rows still here from accounts deleted before that. It only counts; clearing them is a separate yes. */
export const ID_ONLY = ["lifecycle_mail", "member_trained", "not_members", "admin_log", "ai_inflight", "done_auto", "push_ios"];
const GONE = "NOT IN (SELECT id FROM users)";
async function leftAfterDelete(DB){
  const out = {}, safe = async (f, fb) => { try { return await f(); } catch(e){ return fb; } };
  for (const t of ID_ONLY) out[t] = await safe(async () => +(await DB.prepare("SELECT COUNT(*) AS n FROM " + t + " WHERE user_id " + GONE +
    (t === "admin_log" ? " AND kind = 'welcome'" : "")).first()).n, null);   // the other admin_log rows are approval links, not members
  out.ai_spend = await safe(async () => +(await DB.prepare("SELECT COUNT(*) AS n FROM ai_spend WHERE k GLOB 'u:*' AND substr(k, 14) " + GONE).first()).n, null);   // "u:2026-12-22:<id>"
  return out;
}

const iso = ms => new Date(ms).toISOString();

/** Unique visitors from site_visitors rows [{day, site, src, n}] since `from` (inclusive). Pure (tests/visits.mjs). */
export function visitorsBlock(rows, from){
  const out = {real_visitors_7d: 0, app_visitors_7d: 0, real_visitors_by_source_7d: {}, visitor_days: []}, perDay = {};
  for (const r of rows || []){
    const k = +r.n || 0; if (k <= 0) continue;
    const d = perDay[r.day] || (perDay[r.day] = [r.day, 0, 0]);
    if (r.site === "app") d[2] += k; else d[1] += k;
    if (r.day < from) continue;
    if (r.site === "app"){ out.app_visitors_7d += k; continue; }
    out.real_visitors_7d += k;
    out.real_visitors_by_source_7d[r.src] = (out.real_visitors_by_source_7d[r.src] || 0) + k;
  }
  out.visitor_days = Object.values(perDay).sort((a, b) => a[0] < b[0] ? -1 : 1);
  return out;
}
const day = ms => iso(ms).slice(0, 10);

/** Sealed rows, compact. iv/ct are opaque AES-GCM; `at` is the time the Worker stored it. */
const sealed = r => r ? {id: r.id, iv: r.iv, ct: r.ct, at: r.at} : null;

// GitHub's public lists for this repo, cached at Cloudflare's edge for 2 minutes so HQ's polling never runs into
// GitHub's anonymous rate limit. A failure is reported as {ok:false}; HQ then reads GitHub itself, as it always did.
async function github(env){
  if (env.HQ_GITHUB === "off") return {ok: false, why: "off"};
  const base = (env.HQ_GITHUB_BASE || "https://api.github.com") + "/repos/" + GH_REPO;
  const get = async p => { const r = await fetch(base + p, {headers: {Accept: "application/vnd.github+json", "User-Agent": "mileset-hq"}, cf: {cacheTtl: 120, cacheEverything: true}});
    if (!r.ok) throw new Error("github " + r.status); return r.json(); };
  try {
    const [pulls, runs] = await Promise.all([get("/pulls?state=all&sort=updated&direction=desc&per_page=30"), get("/actions/runs?branch=main&per_page=30")]);
    return {ok: true,
      pulls: (pulls || []).map(p => ({n: p.number, t: String(p.title || "").slice(0, 200), url: p.html_url, ref: (p.head && p.head.ref) || "", sha: (p.head && p.head.sha) || "",
        draft: !!p.draft, open: p.state === "open", c: p.created_at, m: p.merged_at, b: String(p.body || "").slice(0, 700)})),
      runs: ((runs && runs.workflow_runs) || []).map(w => ({name: w.name, st: w.conclusion || w.status, at: w.updated_at || w.created_at, url: w.html_url, title: String(w.display_title || "").slice(0, 160)}))};
  } catch(e){ return {ok: false, why: String(e && e.message || "error").slice(0, 40)}; }
}

/**
 * Build the whole state. `d` brings the Worker's own helpers so every count uses exactly the rules the rest of the
 * app uses: REAL (real members only), funnelCounts, sourceCounts, foundingLeft, FOUNDING_MAX, FOUNDING_END.
 */
// Dec 23: does this kind of job work again since its newest failure? One or two failures: it worked once after them. Three
// or more: none for 3 hours and it worked 3 times since (the same rule Vesper's incidents use). Member emails that must
// arrive always stay on the list for the whole day. null = nothing failed, or it can't be told. Pure (tests/hq_broken.mjs).
const MUST_ARRIVE = new Set(["welcome_mail", "pw_reset_mail", "bulk_mail"]);
export function worksAgain(kind, failed, s, nowMs){
  if (!(failed > 0) || !s || !s.last_fail) return null;
  if (MUST_ARRIVE.has(kind)) return false;
  const ok = +s.ok_since || 0;
  return failed < 3 ? ok >= 1 : ok >= 3 && nowMs - Date.parse(s.last_fail) >= 3 * 3600e3;
}

export async function hqState(env, box, d, nowMs = Date.now()){
  const DB = env.DB;
  const [tel, state] = await Promise.all([
    DB.prepare("SELECT id, iv, ct, created AS at FROM hq_box WHERE box = ? AND d = 'tel' ORDER BY id DESC LIMIT 1").bind(box).first(),
    DB.prepare("SELECT id, iv, ct, created AS at FROM hq_box WHERE box = ? AND d = 'state' ORDER BY id DESC LIMIT 1").bind(box).first()]);
  if (!tel && !state) return null;                                      // not a mailbox Vesper writes to

  const REAL = d.REAL, P = "EXISTS(SELECT 1 FROM profiles p WHERE p.user_id = u.id)", D0 = "substr(u.created, 1, 10)";
  // Dec 7: one definition of "trained" for every number HQ shows (api/trained.mjs, docs/metrics.md)
  const TRAINED_ON = (lo, hi) => trainedIn(lo, hi, "u");
  const NEVER = "NOT " + trainedEver("u");
  const c72 = iso(nowMs - 3 * 864e5), c14 = iso(nowMs - 14 * 864e5), c7 = iso(nowMs - 7 * 864e5), c1 = iso(nowMs - 864e5);
  const safe = async (f, fb) => { try { return await f(); } catch(e){ return fb; } };

  const [funnel, sources, open, members, stalled, ret, signups, visits, hist, events, cron, gh, guest, amb, uniq, mx24, mx7, mxFail, mxOk, mxStats, tc, prob, since] = await Promise.all([
    safe(() => d.funnelCounts(env), null),
    safe(() => d.sourceCounts(env), {}),
    safe(() => d.foundingLeft(env, 0), null),   // at 0: spots nobody took. Called with the time now it says 0 once the offer has ended, which read as "100 claimed"
    safe(async () => (await DB.prepare("SELECT COUNT(*) AS n FROM users u WHERE " + REAL("u.")).first()).n, null),
    // Card 1: members past 72 hours since joining with zero workouts (no check-off, no workout synced/logged since joining)
    safe(() => DB.prepare("SELECT COUNT(*) AS total, SUM(" + P + ") AS with_plan, " +
      "SUM(EXISTS(SELECT 1 FROM lifecycle_mail lm WHERE lm.user_id = u.id AND lm.kind = 'first_workout' AND lm.ok = 1)) AS app_emailed " +
      "FROM users u WHERE " + REAL("u.") + " AND u.created <= ? AND " + NEVER).bind(c72).first(), null),
    // Week 1 vs week 2: plan holders who joined 14+ days ago, trained in days 0-6 / days 7-13 after joining
    safe(() => DB.prepare("SELECT COUNT(*) AS eligible, SUM(" + TRAINED_ON(D0, "date(u.created, '+7 days')") + ") AS w1, " +
      "SUM(" + TRAINED_ON("date(u.created, '+7 days')", "date(u.created, '+14 days')") + ") AS w2 FROM users u WHERE " + REAL("u.") + " AND " + P + " AND u.created <= ?").bind(c14).first(), null),
    safe(() => DB.prepare("SELECT SUM(u.created >= ?) AS d1, SUM(u.created >= ?) AS d7, MAX(u.created) AS last_at FROM users u WHERE " + REAL("u.")).bind(c1, c7).first(), null),
    // Dec 1 (Matthew: "It should be real people that actually go on my website"): visits = real people only (a phone,
    // computer or in-app browser, on one of the site's real pages; api/visits.mjs). Read from the labelled counts, so the
    // days before the fix are cleaned too. raw = every page load of any kind (robots, tests, scanners, our own browsers).
    safe(async () => (await DB.prepare("SELECT day, SUM(CASE WHEN " + REAL_VISIT + " AND path NOT LIKE 'app:%' THEN n ELSE 0 END) AS site, " +
      "SUM(CASE WHEN " + REAL_VISIT + " AND path LIKE 'app:%' THEN n ELSE 0 END) AS app, SUM(n) AS raw " +
      "FROM page_view_kinds WHERE day >= ? GROUP BY day ORDER BY day").bind(day(nowMs - 13 * 864e5)).all()).results, []),
    safe(async () => (await DB.prepare("SELECT day, signed_up, plan, trained, stuck FROM funnel_daily ORDER BY day DESC LIMIT 30").all()).results, []),
    safe(async () => (await DB.prepare(publicEventsSQL("")).all()).results, []),
    safe(async () => (await DB.prepare("SELECT MAX(ts) AS at FROM events WHERE kind = 'cron' AND ok = 1").first()).at, null),
    github(env),
    // Dec 2: guest steps, signed-out visitors per plan-first step (door, q1-q4, form, made), last 7 days, counts only
    safe(async () => (await DB.prepare("SELECT step, SUM(n) AS n FROM guest_steps WHERE day >= ? GROUP BY step").bind(day(nowMs - 6 * 864e5)).all()).results, []),
    // Dec 3: ambassador applications, counts only (no names)
    safe(() => DB.prepare("SELECT SUM(status = 'new') AS n_new, SUM(created >= ?) AS d7 FROM ambassador_apps").bind(iso(nowMs - 7 * 864e5)).first(), null),
    // Dec 6: unique real visitors per day (site_visitors, migration 0048), by site and source label, last 14 days
    safe(async () => (await DB.prepare("SELECT day, site, src, SUM(n) AS n FROM site_visitors WHERE day >= ? GROUP BY day, site, src").bind(day(nowMs - 13 * 864e5)).all()).results, []),
    // Dec 7: Meta Pixel card. The server's copies of sign-ups sent to Meta (events kind meta_capi, codes only) and Meta's own totals
    safe(async () => (await DB.prepare("SELECT ok, COUNT(*) AS n FROM events WHERE kind = 'meta_capi' AND ts > ? GROUP BY ok").bind(c1).all()).results, []),
    safe(async () => (await DB.prepare("SELECT ok, COUNT(*) AS n FROM events WHERE kind = 'meta_capi' AND ts > ? GROUP BY ok").bind(c7).all()).results, []),
    safe(() => DB.prepare("SELECT ts, detail FROM events WHERE kind = 'meta_capi' AND ok = 0 ORDER BY ts DESC LIMIT 1").first(), null),
    safe(async () => (await DB.prepare("SELECT MAX(ts) AS at FROM events WHERE kind = 'meta_capi' AND ok = 1").first()).at, null),
    safe(() => metaStats(env), null),
    // Dec 7: the one true workout count, live (same function the app's daily row and Vesper's ceo_state use)
    safe(() => trainedCounts(env, REAL), null),
    // Dec 22: problem reports not marked done yet (Settings, Report a problem), counts only: the words open for the owner alone
    safe(() => DB.prepare("SELECT COUNT(*) AS n, MAX(created) AS at FROM reports WHERE text NOT LIKE 'Nightly test report.%'").first(), null),
    // Dec 23 (Matthew: "Fix the list"): per kind, the newest failure and how many times it worked after that
    safe(async () => (await DB.prepare("WITH f AS (SELECT kind, MAX(ts) AS last_fail FROM events WHERE ok = 0 AND ts > ? GROUP BY kind) " +
      "SELECT f.kind, f.last_fail, (SELECT COUNT(*) FROM events e WHERE e.kind = f.kind AND e.ok = 1 AND e.ts > f.last_fail) AS ok_since FROM f").bind(c1).all()).results, [])]);

  // Dec 10: Garmin, both directions kept apart. garmin_links.last_push and events kind garmin_push are Garmin's INBOUND
  // health pushes (dailies, sleeps): they never showed that our OUTBOUND workout send ran. Outbound = garmin_workouts rows
  // and events kind garmin_workout ("nothing planned" = an ok run with no session in the next 7 days). Counts only.
  const [gl, gs] = await Promise.all([
    safe(() => DB.prepare("SELECT COUNT(*) AS links, SUM(last_push > ?) AS data_in_24h, " +
      "SUM(EXISTS(SELECT 1 FROM garmin_workouts w WHERE w.user_id = g.user_id AND w.date >= ? AND w.schedule_id IS NOT NULL)) AS on_watch, " +
      "SUM(NOT EXISTS(SELECT 1 FROM garmin_workouts w WHERE w.user_id = g.user_id)) AS never_sent FROM garmin_links g").bind(c1, day(nowMs - 864e5)).first(), null),
    safe(() => DB.prepare("SELECT SUM(ok = 1 AND detail NOT LIKE '%nothing planned%') AS sent_ok, SUM(ok = 1 AND detail LIKE '%nothing planned%') AS nothing_planned, " +
      "SUM(ok = 0) AS failed FROM events WHERE kind = 'garmin_workout' AND ts > ?").bind(c1).first(), null)]);
  const n = v => +v || 0, f = funnel || {};
  const v7 = visits.filter(r => r.day >= day(nowMs - 6 * 864e5));
  const claimed = open == null ? null : d.FOUNDING_MAX - open, left = open == null ? null : iso(nowMs) >= d.FOUNDING_END ? 0 : open;
  return {
    v: HQ_STATE_VERSION, now: iso(nowMs),
    founding: {max: d.FOUNDING_MAX, claimed, left, ends: d.FOUNDING_END},
    members: {total: members, ...f},
    activation: {signed_up: n(f.signed_up), first_workout: n(f.trained), with_plan: n(f.plan),
                 // Dec 9: the one "started" count (api/trained.mjs startedEver), the same funnelCounts number funnel_daily.started and ceo_state carry
                 started: n(f.started),
                 rate: f.signed_up ? Math.round(1000 * n(f.trained) / f.signed_up) / 10 : null,
                 within_72h: {eligible: n(f.act72_eligible), trained: n(f.act72)}},
    training: tc ? {trained_ever: n(tc.trained_ever), trained_7d: n(tc.trained_7d), workouts_7d: n(tc.workouts_7d), synced_7d: tc.synced_7d || {}} : null,
    active_today: await safe(() => activeState(env, REAL, nowMs), null),   // Dec 30: who is active today against yesterday by the same time (api/active_today.mjs); counts only
    retention: ret ? {eligible: n(ret.eligible), week1: n(ret.w1), week2: n(ret.w2)} : null,
    stalled_72h: stalled ? {total: n(stalled.total), with_plan: n(stalled.with_plan), app_emailed: n(stalled.app_emailed)} : null,
    signups: signups ? {d1: n(signups.d1), d7: n(signups.d7), last_at: signups.last_at || null} : null,
    sources: sources || {},
    visits: {site_7d: v7.reduce((t, r) => t + n(r.site), 0), app_7d: v7.reduce((t, r) => t + n(r.app), 0), raw_7d: v7.reduce((t, r) => t + n(r.raw), 0),
             real_only: true, days: visits.map(r => [r.day, n(r.site), n(r.app)]),
             // Dec 6 (Matthew: "Count unique visitors per day, not page loads. Keep page views as a second number"):
             // site_7d / app_7d above stay the page views; these are people, one per browser per day (api/visits.mjs)
             ...visitorsBlock(uniq, day(nowMs - 6 * 864e5))},
    problems: prob ? {waiting: n(prob.n), last_at: prob.at || null} : null,
    amb_apps_new: amb ? n(amb.n_new) : 0, amb_apps_7d: amb ? n(amb.d7) : 0,
    guest_steps_7d: Object.fromEntries(guest.map(r => [r.step, n(r.n)])),
    history: hist.slice().reverse().map(r => [r.day, n(r.signed_up), n(r.plan), n(r.trained), n(r.stuck)]),
    garmin: gl ? {links: n(gl.links), data_in_24h: n(gl.data_in_24h),
                  workouts_out: {on_watch: n(gl.on_watch), never_sent: n(gl.never_sent), runs_24h: n(gs && gs.sent_ok), nothing_planned_24h: n(gs && gs.nothing_planned), failed_24h: n(gs && gs.failed)}} : null,
    server: {cron_last_ok: cron, events_24h: events.map(r => ({kind: r.kind, ok: r.ok_24h, failed: n(r.failed_24h), working: worksAgain(r.kind, n(r.failed_24h), since.find(x => x.kind === r.kind), nowMs)}))},
    vesper: {relay_last_seen: tel ? tel.at : null, office_at: state ? state.at : null, tel: sealed(tel), state: sealed(state)},
    github: gh,
    meta_pixel: metaBlock(env, mx24, mx7, mxFail, mxOk, mxStats),
    left_after_delete: await leftAfterDelete(DB),   // Dec 22: ID-only rows from accounts deleted before the delete cleared them (counts only)
    creators: await safe(() => d.creatorStats ? d.creatorStats(env) : [], []),   // Dec 9: per-creator visits, sign-ups and started (counts only)
    revenue: await safe(() => revenueState(env, d, nowMs), null),   // Dec 21: MRR, paying members, trials (api/revenue.mjs); counts and totals only
    week_before: await safe(() => weekBefore(env, REAL, nowMs), null),   // Dec 31: joined and trained in the 7 days before these, to compare (api/hq_money.mjs)
    bills: await safe(() => billsState(env), null),   // Dec 31: the regular bills he typed in HQ > Money
    store: await safe(() => storeState(env), null),   // Dec 31: the App Store's public rating and reviews, no reviewer names
    downloads: await safe(() => downloadsState(env, nowMs), null),   // Dec 31: first downloads a day from Apple's sales report (api/hq_downloads.mjs)
    path: await safe(() => pathState(env), null),   // Jan 1: where people drop off, who stays, why people stop (api/hq_path.mjs); totals only
    app_ai: await safe(() => aiCosts(env, nowMs), null),   // Dec 22: what the app's own AI calls cost, its own estimate (api/ai_costs.mjs); dollars and counts only
    not_connected: NOT_CONNECTED.map(([key, what, why]) => ({key, what, why})),
  };
}
