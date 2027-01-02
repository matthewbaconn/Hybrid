"use strict";
/* AI business report (Dec 9, 2026; Matthew: "a single feature in HQ that allows me to export the complete, accurate state
   of Mileset at any time and give it to any AI for an independent business assessment").
   One button in HQ's header ("AI report") opens a sheet with Copy (Markdown), Download Markdown and Download JSON.
   Built ONLY from what HQ already reads, refreshed the moment the sheet opens: /api/hq-state (live database counts),
   Vesper's sealed office and heartbeat (opened on this device with the HQ key), GitHub's public lists for this repo,
   and the repo's own docs/feature-audit.md. No new endpoint, no AI call, nothing stored or sent anywhere: the report
   exists only on this page until he copies or downloads it.
   Privacy: aggregate counts only. Never a member's name, email, id, health, food or workout data. Free text written by
   workers passes through scrub() (emails, links, handles, phone numbers, invite codes out), sign-up sources that carry
   a member's name are folded together, and personal blocks (his agenda, exams, races, devices, member lists) are never
   read. The pure part (build, markdown) runs in node too: tests/hq_report.mjs. */
// eslint-disable-next-line no-undef
const HQ_CORE = typeof HQ !== "undefined" ? HQ : null;   // core.js's top-level const, read by name (it isn't on window)
(function(root){
const VERSION = 1, DAY = 864e5;
const RAW_MAIN = "https://raw.githubusercontent.com/matthewbaconn/Hybrid/main/";
const GH_SEARCH = "https://api.github.com/search/issues?per_page=1&q=";

// ---------- small helpers (pure) ----------
const num = v => v == null || v === "" || !isFinite(+v) ? null : +v;
const toMs = t => t == null || t === "" ? NaN : typeof t === "number" ? (t < 1e12 ? t * 1000 : t) : Date.parse(t);
const isoOf = t => { const m = toMs(t); return isFinite(m) ? new Date(m).toISOString() : null; };
const pct = (a, b) => num(a) != null && num(b) > 0 ? Math.round(1000 * a / b) / 10 : null;
const ageMin = (t, now) => { const m = toMs(t); return isFinite(m) ? Math.max(0, Math.round((now - m) / 60e3)) : null; };
/** Free text written by a worker or Vesper, made safe to hand to any AI: no emails, links, @handles, phone numbers,
 *  long ids or invite codes. Aggregate business text stays. */
function scrub(s, n = 240){ let t = String(s == null ? "" : s);
  t = t.replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "[email]").replace(/\bhttps?:\/\/\S+/gi, "[link]").replace(/(^|[\s(])@[A-Za-z0-9_.]{2,}/g, "$1[handle]")
    .replace(/(?<![\w-])(\+?\d{1,2}[\s.-]?)?\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}(?![\w-])/g, "[number]").replace(/\bmember_invite_[a-z0-9_]+/gi, "member_invite").replace(/\b[0-9a-f]{24,}\b/gi, "[id]")
    .replace(/\b(sk|pk|rk|re|ghp|gho|github_pat|xox[a-z])[-_][A-Za-z0-9_-]{8,}/g, "[secret]").replace(/\s+/g, " ").trim();
  return t.length > n ? t.slice(0, n - 1).trimEnd() + "…" : t; }
// Words a worker's summary may capitalize that are never a person (products, tools, places in the app, days, months).
const KEEP = new Set(("Mileset HYBRD Vesper Duet Claude Code Stark HQ Matthew Founding Instagram Facebook Meta Buffer Garmin Strava Apple Health Oura Whoop WHOOP Wahoo " +
  "Resend Gmail Google Search Console Cloudflare Worker GitHub Anthropic Haiku Sonnet Opus Pinterest TikTok Threads Reddit YouTube Runna Fuelin Endorphins TrainingPeaks HYROX " +
  "Today Plan Plans Coach Food Workouts Workout Activities Progress Recovery Settings More Home Growth Money Office Approvals System Logs Members Member Sign Signup Welcome Day " +
  "Week Weekly Monday Tuesday Wednesday Thursday Friday Saturday Sunday January February March April May June July August September October November December Jan Feb Mar Apr Jun Jul Aug Sep Sept Oct Nov Dec " +
  "Ship Gate Dev Lead Product Social Scorecard Audit Nightly Sprint Graphics Review Drill Email Emails Push Ads Pixel Calculator Marathon Half Triathlon Running Lifting Strength " +
  "The A An And Or But If When Then So No Not All Every Each New Old First Last Next One Two Three Fix Fixed Added Drafted Sent Posted Queued Shipped Merged Opened Built Ran Checked Updated " +
  "Started Finished Failed Skipped Paused Waiting Live Website Site App Page Pages Blog Post Posts Reel Reels Story Stories Carousel Caption Bio Link Links Invite Invites Referral Ambassador Ambassadors " +
  "Outreach Partner Partners Experiment Experiments Idea Ideas Brief Report Draft Queue Spend Budget Cap Error Errors Test Tests Check Checks Deploy Release Preview US USA ET UTC AM PM OK").split(" "));
/** scrub() plus a name filter, for free text that Vesper or a worker wrote (it can mention a member by name): every
 *  Capitalized word that isn't the first word of a sentence and isn't a known product, tool or calendar word becomes
 *  [name]. It over-redacts on purpose. */
function scrubP(s, n = 240){ const t = scrub(s, 4000);
  const out = t.replace(/\b([A-Z][a-z'’]{1,20})\s+([A-Z][a-z'’]{1,20})\b/g, (m, a, b) => KEEP.has(a) || KEEP.has(b) ? m : "[name]")   // "First Last", anywhere
    .replace(/(^|[.!?:]\s+|[\s("'\[/-])([A-Z][a-z'’]{1,20})\b/g, (m, pre, w) => /^$|[.!?:]\s+$/.test(pre) || KEEP.has(w) ? m : pre + "[name]")
    .replace(/(^|[.!?:]\s+)([A-Z][a-z'’]{1,20})(?=\s+(said|says|signed|joined|replied|emailed|asked|wrote|is|was|has|had|hasn't|didn't|logged|ran|trained|finished|quit|left|got|wants|needs|messaged|commented|DM'?d)\b)/g,
      (m, pre, w) => KEEP.has(w) ? m : pre + "[name]")                                                   // "Jane said ..." at a sentence start
    .replace(/\[name\](\s+\[name\])+/g, "[name]");
  return out.length > n ? out.slice(0, n - 1).trimEnd() + "…" : out; }
/** Sign-up source labels: an invite source carries the inviting member's first name, so they are folded into one. */
function srcKey(k){ k = String(k == null ? "" : k).trim().toLowerCase(); if (/^member_invite_/.test(k)) return "member_invite";
  if (!k || k === "none" || k === "direct") return "unknown"; return scrub(k, 48); }
/** A metric: value plus what kind of fact it is. kind: verified (counted from the database, GitHub or a system log),
 *  estimate (computed here from verified numbers), reported (written by Vesper or a worker), missing (no data). */
const M = (value, kind, source, period, note) => { if (value === undefined) value = null;
  if (value == null) note = "No data from " + source + " right now" + (note ? ". About this number: " + note : ".");   // never a silent blank
  return {value, kind: value == null ? "missing" : kind, source, ...(period ? {period} : {}), ...(note ? {note} : {})}; };
const missing = (source, why) => ({value: null, kind: "missing", source, note: why});

/** Compare a daily series against 7, 14 and 30 days before its latest day. rows: [[day, value], ...] (any order).
 *  Exact day matches only: a window with no row says so rather than borrowing a neighbouring day. */
function compare(rows){ const R = (rows || []).filter(r => r && /^\d{4}-\d\d-\d\d/.test(r[0]) && num(r[1]) != null).sort((a, b) => a[0] < b[0] ? -1 : 1);
  if (!R.length) return null; const last = R[R.length - 1], at = Date.parse(last[0].slice(0, 10) + "T12:00:00Z"), out = {as_of: last[0].slice(0, 10), now: +last[1]};
  for (const n of [7, 14, 30]){ const d = new Date(at - n * DAY).toISOString().slice(0, 10), r = R.find(x => x[0].slice(0, 10) === d);
    out["d" + n] = r ? {then: +r[1], change: +last[1] - +r[1], day: d} : {then: null, change: null, day: d, note: "no data for that day"}; }
  return out; }
/** Sum of a daily series over the last n days ending at `end` (inclusive), and the n days before that. */
function windowSums(rows, idx, n, end){ const R = (rows || []).filter(r => r && r[0]); if (!R.length) return null;
  const e = end || R.map(r => r[0]).sort().pop(), eMs = Date.parse(e + "T12:00:00Z"), inW = (d, a, b) => { const t = Date.parse(String(d).slice(0, 10) + "T12:00:00Z"); return t > eMs - a * DAY && t <= eMs - b * DAY; };
  const cur = R.filter(r => inW(r[0], n, 0)), prev = R.filter(r => inW(r[0], 2 * n, n)), sum = L => L.reduce((t, r) => t + (num(r[idx]) || 0), 0);
  return {days: n, through: e, current: sum(cur), previous: prev.length === n ? sum(prev) : null, days_with_data: cur.length, previous_days_with_data: prev.length}; }

// ---------- static company context (from CLAUDE.md and docs/feature-audit.md; reviewed Dec 9, 2026) ----------
const CONTEXT = {
  what: "Mileset (renamed from HYBRD Running on Nov 13, 2026) makes training plans and AI nutrition and coaching for runners, triathletes, HYROX and hybrid athletes. Plans adapt to sleep, HRV and workouts from Garmin, Strava and Apple Health.",
  focus: "Mainly hybrid training and nutrition/food tracking (founder decision, Dec 7, 2026).",
  audience: "Runners, triathletes, HYROX and hybrid (running + lifting) athletes. Problems it speaks to: fueling long runs, balancing lifting with mileage, training through bad sleep, hitting a race goal.",
  model: "Free while building: the Founding 100 (the first 100 members before Jan 1, 2027) are free for life. From Jan 1, 2027 Mileset Pro is $12.99 a month or $79.99 a year with a 7-day free trial.",
  positioning: "Competitors the team tracks: Runna, Fuelin, Endorphins, TrainingPeaks. Mileset's angle: one plan for running and lifting together, with food and recovery built in, adapting to wearable data.",
  founder: "Solo founder (Matthew): a full-time nursing student and marathoner who builds Mileset between school and work, often from his phone.",
  channels: "Web app (app.milesetapp.com, installable to the Home Screen), website (milesetapp.com), Instagram @milesetapp, member email from hello@milesetapp.com via Resend. No native App Store app yet.",
  stack: "Single-page web app (index.html + plan.js) on Cloudflare Pages; Cloudflare Worker API with a D1 (SQLite) database, cron jobs, Strava/Garmin sync, Resend email and web push; Anthropic models for the in-app coach (every call through a per-account and whole-app daily dollar cap). GitHub repo (public), pull requests only, protected main.",
  team: [
    ["Matthew", "Founder and owner. Approves anything public, anything that spends money, and security changes, in HQ with his owner passcode."],
    ["Vesper", "The chief-of-staff system on its own server (vesper-relay). Runs the scheduled AI workers, keeps the run log, spend cap and approvals list, writes HQ's sealed office, sends alerts."],
    ["AI workers (Vesper's roles)", "Scheduled Claude agents with one job each (dev lead, product lead, growth, social, ship gate, nightly audit, scorecard and others). Listed under Employees with their own runs, results and failures."],
    ["Ship gate", "The hourly worker that independently tests every pull request, merges internal ones, and pre-checks public ones for Matthew's yes."],
    ["Claude Duet", "Matthew's main Claude conversation; plans and works with him and reads the shared Vesper event feed."],
    ["Claude Code", "Coding sessions that build features and fixes on claude/ branches and open pull requests; never merge their own app changes."],
    ["Stark", "An agent that drives a signed-in Chrome on a laptop for browser-only work."],
    ["HQ", "This page: the command center that shows the live state, approvals and costs, and exports this report."]],
};
const DEFINITIONS = [
  ["Real member", "An account that is not the owner's and not a test account (@example.com or listed as not a member)."],
  ["Trained", "A real member with any completed workout on or after their sign-up day: an in-app check-off, a lift log, or a logged or synced workout (Strava, Garmin and others). A workout reported by both Garmin and Strava counts once. docs/metrics.md."],
  ["trained_7d", "Real members who trained in the last 7 days (today and the 6 days before). The closest thing to weekly active members."],
  ["workouts_7d", "Training days in the last 7 days, one per member per day."],
  ["Activation rate", "Real members who ever trained ÷ real members."],
  ["Week 1 / week 2 retention", "Of plan holders who joined 14+ days ago: how many trained in days 0-6 after joining, and how many in days 7-13."],
  ["Stalled 72h", "Real members who joined more than 72 hours ago and have never trained."],
  ["Site visitors", "Unique real visitors per day (one per browser per day; robots, tests, scanners and the founder's own browsers excluded). Page views are a separate, larger number."],
  ["Founding 100", "The first 100 members who join before Jan 1, 2027 are free for life. 'Claimed' is from the live counter."],
  ["AI spend", "Dollars spent on Anthropic models by Vesper's workers, from Vesper's own spend log, against its daily cap."],
  ["Merged change", "A pull request merged into main (goes live through the deploy pipeline)."]];

// ---------- the report (pure: everything comes in through `inp`) ----------
/** inp: {now, hs, priv, tel, pub, order, runs, live, docs: {audit}, merged: {d7, d14, d30}, loadedAt: {...}} */
function build(inp){
  const now = inp.now || Date.now(), hs = inp.hs || null, P = inp.priv || null, T = inp.tel || null, h2 = (P && P.hq2) || {}, x = (P && P.x) || {}, o = (P && P.o) || {};
  const at = inp.loadedAt || {}, DB = "Mileset database via /api/hq-state", VS = "Vesper's sealed office", GH = "GitHub (public repo)";
  // ---- freshness of every source ----
  const fr = (name, ok, t, staleMin, why) => { const a = ok ? ageMin(t, now) : null;
    return {source: name, status: !ok ? "unavailable" : a != null && a > staleMin ? "stale" : "fresh", as_of: ok ? isoOf(t) : null, age_minutes: a, ...(why && !ok ? {why} : {})}; };
  const sources = [
    fr(DB, !!hs, hs && hs.now, 10, "HQ couldn't reach /api/hq-state (or this device has no HQ key)."),
    fr(VS, !!P, P && P.t, 180, "The office is sealed with the HQ key; it opens only on a device holding it."),
    fr("Vesper heartbeat (spend, approvals)", !!T, T && T.at, 15, "No heartbeat from Vesper's relay yet."),
    fr(GH + ": pull requests and workflow runs", !!(inp.order && inp.order.length), at.order || (hs && hs.now), 30, "GitHub's list didn't load."),
    fr(GH + ": merged-change counts", !!(inp.merged && inp.merged.d7 != null), at.merged, 30, "GitHub search didn't answer (rate limit or offline)."),
    fr("docs/feature-audit.md (main)", !!(inp.docs && inp.docs.audit), at.audit, 1440, "The feature list didn't load from GitHub.")];

  const f = (hs && hs.members) || {}, act = (hs && hs.activation) || {}, tr = (hs && hs.training) || null, ret = (hs && hs.retention) || null, st = (hs && hs.stalled_72h) || null;
  const fo = (hs && hs.founding) || (inp.live ? {max: inp.live.max, left: inp.live.left, claimed: now < Date.parse("2027-01-01T05:00:00Z") && num(inp.live.max) != null && num(inp.live.left) != null ? inp.live.max - inp.live.left : null} : {});
  const hist = ((hs && hs.history) || []).map(r => ({day: r[0], signed_up: num(r[1]), plan: num(r[2]), trained: num(r[3]), stuck: num(r[4])}));
  const series = k => hist.map(r => [r.day, r[k]]);

  // ---- membership ----
  const sCmp = compare(series("signed_up")), daysLeft = fo.ends ? Math.ceil((toMs(fo.ends) - now) / DAY) : Math.ceil((Date.parse("2027-01-01T05:00:00Z") - now) / DAY);
  let proj = null;
  { const c = sCmp && (sCmp.d14.change != null ? [sCmp.d14.change, 14] : sCmp.d7.change != null ? [sCmp.d7.change, 7] : null), left = num(fo.left);
    if (c && left != null){ const rate = c[0] / c[1];
      proj = {basis: "Linear: real sign-ups over the last " + c[1] + " days (" + c[0] + ") ÷ " + c[1] + ". Not a forecast model; it assumes the recent pace holds.",
        per_day: Math.round(rate * 100) / 100, spots_left: left, days_to_fill: rate > 0 ? Math.ceil(left / rate) : null,
        fills_on: rate > 0 ? new Date(now + Math.ceil(left / rate) * DAY).toISOString().slice(0, 10) : null, deadline: "2027-01-01", days_to_deadline: daysLeft,
        on_pace: rate > 0 ? Math.ceil(left / rate) <= daysLeft : false, needed_per_day: daysLeft > 0 ? Math.round(100 * left / daysLeft) / 100 : null}; } }
  const membership = {
    real_members: M(num(f.total), "verified", DB, "all time"),
    signed_up_funnel: M(num(act.signed_up), "verified", DB, "all time", "Real members in the funnel count (same rule as real_members; small differences are timing)."),
    new_members_24h: M(hs && hs.signups ? num(hs.signups.d1) : null, "verified", DB, "last 24 hours"),
    new_members_7d: M(hs && hs.signups ? num(hs.signups.d7) : null, "verified", DB, "last 7 days"),
    last_signup_at: M(hs && hs.signups ? hs.signups.last_at : null, "verified", DB),
    founding_100: {max: M(num(fo.max), "verified", DB), claimed: M(num(fo.claimed), "verified", DB), left: M(num(fo.left), "verified", DB),
      deadline: "2027-01-01", days_to_deadline: daysLeft, projection: proj ? M((({basis, ...rest}) => rest)(proj), "estimate", "computed from the daily history", null, proj.basis) : missing("computed", "Not enough daily history to project.")},
    history: {kind: "verified", source: DB + " (funnel_daily: one snapshot of running totals per UTC day, last 30 days)",
      signed_up: sCmp, with_plan: compare(series("plan")), trained: compare(series("trained")),
      daily: hist}};

  // ---- engagement ----
  const engagement = {
    with_plan: M(num(act.with_plan), "verified", DB, "all time"),
    trained_ever: M(tr ? num(tr.trained_ever) : num(act.first_workout), "verified", DB, "all time"),
    activation_rate_pct: M(act.rate != null ? +act.rate : pct(act.first_workout, act.signed_up), "verified", DB, "all time"),
    activation_within_72h: M(act.within_72h ? {eligible: num(act.within_72h.eligible), trained: num(act.within_72h.trained), pct: pct(act.within_72h.trained, act.within_72h.eligible)} : null, "verified", DB, "members past their first 72 hours"),
    weekly_active_trained_7d: M(tr ? num(tr.trained_7d) : num(f.trained_7d), "verified", DB, "last 7 days", "Members who trained. Members who only logged food or opened the app aren't counted here." + (hs && hs.week_before ? " In the 7 days before: " + hs.week_before.trained + " trained, " + hs.week_before.joined + " joined." : "")),
    workouts_7d: M(tr ? num(tr.workouts_7d) : null, "verified", DB, "last 7 days"),
    synced_workouts_7d_by_source: M(tr && tr.synced_7d && Object.keys(tr.synced_7d).length ? tr.synced_7d : null, "verified", DB, "last 7 days"),
    retention_week1_week2: M(ret ? {eligible: num(ret.eligible), week1: num(ret.week1), week2: num(ret.week2), week1_pct: pct(ret.week1, ret.eligible), week2_pct: pct(ret.week2, ret.eligible)} : null, "verified", DB, "plan holders who joined 14+ days ago"),
    path_to_paying_everyone: M(hs && hs.path && hs.path.path && hs.path.path.all ? Object.fromEntries(hs.path.path.all.steps.map(x => [x.k, x.n])) : null, "verified", DB, "last 28 full days", "join, plan, train (first workout), paid; docs/metrics.md, Where people drop off"),
    stalled_72h_never_trained: M(st ? {total: num(st.total), with_plan: num(st.with_plan), emailed_by_app: num(st.app_emailed)} : null, "verified", DB),
    stuck_detail: M(f.stuck != null ? {plan_never_trained: num(f.stuck), came_back_later: num(f.stuck_back), push_on: num(f.stuck_push), device_linked: num(f.stuck_linked), nudged: num(f.stuck_nudged)} : null, "verified", DB),
    // Dec 30: api/active_today.mjs, counts only
    daily_active_members: hs && hs.active_today ? M((({day, active, opened, trained, food, yesterday, days}) => ({day, active, opened, trained, logged_food: food, yesterday_same_time: yesterday, past_days_active: (days || []).map(r => [r[0], r[1]])}))(hs.active_today), "verified", DB, "today so far, Eastern day", "Opened the app, trained or logged food. An iPhone woken by Apple Health also counts as opened.") : missing("not reported yet", "The app's server hasn't sent today's active count."),
    nutrition_engagement: missing("not instrumented", "Food-log usage isn't aggregated into HQ's live read (members' food logs are private and not exported)."),
    signed_out_visitors_plan_steps_7d: M(hs && hs.guest_steps_7d && Object.keys(hs.guest_steps_7d).length ? hs.guest_steps_7d : null, "verified", DB, "last 7 days", "Signed-out visitors reaching each plan-first step (door, q1-q4, form, made).")};

  // ---- marketing ----
  const V = (hs && hs.visits) || {}, vd = (V.visitor_days || []).map(r => [r[0], num(r[1]), num(r[2])]), pv = (V.days || []).map(r => [r[0], num(r[1]), num(r[2])]);
  const srcs = {}; for (const [k, v] of Object.entries((hs && hs.sources) || {})){ const kk = srcKey(k), s = srcs[kk] || (srcs[kk] = {signed_up: 0, trained: 0, w1_7d: 0, w2_7d: 0});
    for (const c of ["signed_up", "trained", "w1_7d", "w2_7d"]) s[c] += num(v && v[c]) || 0; }
  const vs7 = num(V.real_visitors_7d), su7 = hs && hs.signups ? num(hs.signups.d7) : null;
  const sc = h2.scorecard || null, so = h2.social || {}, ads = h2.ads || null, g = (P && P.g) || {}, soc = (P && P.soc) || {};
  const igF = soc.ig && soc.ig.followers != null ? [soc.ig.followers, soc.ig.read] : g.ig || so.ig_followers || null;
  const marketing = {
    site_unique_visitors_7d: M(vs7, "verified", DB, "last 7 days", "Real people only."),
    app_unique_visitors_7d: M(num(V.app_visitors_7d), "verified", DB, "last 7 days"),
    site_page_views_7d: M(num(V.site_7d), "verified", DB, "last 7 days"),
    app_page_views_7d: M(num(V.app_7d), "verified", DB, "last 7 days"),
    all_page_loads_7d_incl_bots: M(num(V.raw_7d), "verified", DB, "last 7 days", "Every page load of any kind, robots and tests included. Not a traffic number."),
    unique_visitors_by_source_7d: M(V.real_visitors_by_source_7d && Object.keys(V.real_visitors_by_source_7d).length ? Object.fromEntries(Object.entries(V.real_visitors_by_source_7d).map(([k, v]) => [srcKey(k), v])) : null, "verified", DB, "last 7 days"),
    site_visitors_week_over_week: M(vd.length ? windowSums(vd, 1, 7) : null, "verified", DB, "7 days vs the 7 before", "Only 14 days of daily visitor history reach HQ, so 30-day comparisons aren't available."),
    visitor_days: M(vd.length ? vd : null, "verified", DB, "last 14 days", "[day, site unique visitors, app unique visitors]"),
    page_view_days: M(pv.length ? pv : null, "verified", DB, "last 14 days", "[day, site page views, app page views]"),
    visit_to_signup_7d_pct: M(vs7 > 0 && su7 != null ? pct(su7, vs7) : null, "estimate", "computed", "last 7 days", "New members ÷ unique site visitors. Rough: some members sign up in the app without visiting the site, and one person can be two visitors (phone and laptop)."),
    signups_by_source_all_time: M(Object.keys(srcs).length ? srcs : null, "verified", DB, "all time", "Per ?src= tag or the member's own answer. trained = ever trained; w1_7d / w2_7d = 1+ / 2+ workout days in their first week (plan holders). Member invite tags are folded together."),
    instagram_followers: M(igF ? num(igF[0]) : null, "verified", "Instagram via Vesper", igF && igF[1] ? "as of " + String(igF[1]).slice(0, 10) : null),
    instagram_posts_scheduled: M(Array.isArray(so.queue) ? so.queue.length : null, "verified", "Buffer queue via Vesper", "upcoming", "Count only."),
    instagram_reach_and_clicks: missing("not connected", "Vesper's feed carries the follower count only; reach, saves and link clicks aren't pulled yet."),
    meta_ads: M(ads ? {connected: !!ads.ready, live: ads.live ? scrubObj(ads.live) : null, card: ads.card ? scrubObj(ads.card) : null} : null, "verified", "Meta Ads read via Vesper (read-only)"),
    meta_pixel: M(hs && hs.meta_pixel ? scrubObj(hs.meta_pixel) : null, "verified", DB),
    problem_reports_waiting: M(hs && hs.problems ? num(hs.problems.waiting) : null, "verified", DB),
    ambassador_applications: M(hs ? {new_unreviewed: num(hs.amb_apps_new), last_7d: num(hs.amb_apps_7d)} : null, "verified", DB),
    outreach: M(x.outreach ? scrubObj(x.outreach, 0, scrubP) : null, "verified", VS, null, "Counts of the outreach queue by status (no names or messages)."),
    growth_workers_scorecard: M(sc && sc.cards ? sc.cards.map(c => ({worker: scrub(c.name || c.key, 60), kpi: scrub(c.kpi, 80), number: num(c.number != null ? c.number : c.value), of: num(c.of),
      signups: num(c.signups), first_workouts: num(c.first_workouts), invited: num(c.invited), replied: num(c.replied), verdict: scrub(c.verdict, 60)})) : null,
      "reported", "Vesper's worker scorecard", "today", "Numbers come from the scorecard's own counts; verdicts are the scorecard's judgment."),
    tiktok: missing("not connected", "No TikTok data feed is connected.")};

  // ---- employees (Vesper's AI workers) ----
  const roles = x.roles || {}, desks = (P && P.d) || [], obj = h2.obj || {}, w7 = x.work7 || {};
  const SDESK = {w: "working", i: "idle", f: "failed", x: "failed", p: "paused", o: "off", r: "retired"};
  const retired = new Set(((sc && sc.retired) || []).map(r => typeof r === "string" ? r : r.key));
  const employees = {
    note: "Each worker is a scheduled AI agent run by Vesper. Run counts, results and failures are from Vesper's run log (verified). 'summary', 'did' and 'objective' are the worker's own words (reported, not independently verified).",
    roster: desks.filter(d => !d.drill).map(d => { const r = roles[d.id] || {}, w = w7[d.id] || {}, card = sc && sc.cards ? sc.cards.find(c => c.key === d.id) : null;
      return {id: d.id, name: scrub(r.name || d.id, 90), state: SDESK[d.s] || scrub(d.s, 20), retired: retired.has(d.id), model: r.model || d.model || null, schedule: r.cron || null,
        last_run: isoOf(d.last), next_run: isoOf(d.next), runs_today: num(d.runs), minutes_today: num(d.min),
        results_7d: {ok: num(d.ok7 != null ? d.ok7 : w.ok), failed: num(d.fail7 != null ? d.fail7 : w.failed)},
        objective: obj[d.id] ? scrubP(obj[d.id], 300) : null, last_summary: d.sum ? scrubP(d.sum) : null,
        recent: (d.hist || []).slice(0, 4).map(h => ({at: isoOf(h[0]), result: scrub(h[1], 20), summary: scrubP(h[2], 200)})),
        assigned: (d.jobs || []).map(j => ({task: scrubP(j[1], 160), status: scrub(j[2], 40)})),
        ...(card ? {scorecard: {did: (card.did || []).map(s => scrubP(s, 160)), next: scrubP(card.next, 160), doing: scrubP(card.doing, 160), what_went_wrong: scrubP(card.wrong, 160)}} : {})}; }),
    today: P && P.o ? {runs: num(o.runs_today), ok: num(o.ok_today), failed: num(o.failed_today), working_now: (o.working || []).length, needs_attention: (o.attention || []).map(s => scrub(s, 40)), minutes: num(o.plan_min_today)} : null,
    late_runs: desks.filter(d => !d.drill && toMs(d.next) > 0 && toMs(d.next) < toMs(P && P.t) - 30 * 60e3 && !/^[por]$/.test(d.s)).map(d => ({id: d.id, was_due: isoOf(d.next)})),
    recent_log: ((P && P.f) || []).slice(0, 20).map(r => ({at: isoOf(r[0]), worker: scrub(r[1], 40), result: scrub(r[2], 20), summary: scrubP(r[3], 200)})),
    independent_verification_queue: x.verify ? x.verify.slice(0, 12).map(v => ({id: scrub(v[0], 20), what: scrubP(v[3], 160), state: v[4]})) : null,
    seven_day_audit: x.sevenday ? {goal: x.sevenday.goal, days: (x.sevenday.days || []).map(d => ({day: d[0], pass: !!d[1], fails: (d[2] || []).map(s => scrubP(s, 120))}))} : null};
  if (!P) employees.roster = missing(VS, "Open HQ on a device with the HQ key to include the workers.");

  // ---- finance ----
  const ts = (T && T.spend) || null, mo = (P && P.money) || {}, osp = o.spend || {};
  const rev = (hs && hs.revenue) || null;
  const finance = {
    // Dec 21: Mileset's own payment records (api/revenue.mjs). Test purchases, Founding and comped members are left out.
    revenue_mrr: M(rev ? rev.mrr_cents / 100 : null, "verified", "Mileset API (payment records)", "monthly", rev && !rev.any ? "Nobody has paid yet, so $0 is a real figure, not a missing feed." : "Before store fees; a yearly plan counts as a twelfth per month."),
    paying_customers: M(rev ? rev.paying : null, "verified", "Mileset API (payment records)", null, rev && !rev.any ? "Nobody has paid yet." : "Founding and comped members are free and not counted."),
    // Dec 24 (api/paid_check.mjs): counts only
    paid_without_pro: M(rev && rev.pro_check ? rev.pro_check.missing : null, "verified", "Mileset API (payments compared with Stripe and Apple records)", "now", rev && rev.pro_check ? "Pro still on after a full refund or an ended plan: " + rev.pro_check.extra + "." : null),
    revenue_detail: M(rev && rev.any ? {new_this_month: rev.new_month, cancelled_this_month: rev.cancelled_month, trials: rev.trials, after_fees_this_month_usd: rev.this_month.net_cents / 100, mrr_apple_usd: rev.mrr_apple_cents / 100, mrr_web_usd: rev.mrr_web_cents / 100} : null, "verified", "Mileset API (payment records)", "this month", "Store fees are estimates: Apple's cut and Stripe's standard card fee."),
    ai_spend_workers: M(ts || mo.today != null ? {today_usd: num(ts ? ts.today : mo.today), daily_cap_usd: num(ts ? ts.cap : (h2.spend && h2.spend.daily_cap)), month_usd: num(ts ? ts.month : mo.month),
      month_cap_usd: num(ts ? ts.month_cap : mo.month_cap), paused: ts ? !!ts.paused : null, pause_reason: ts ? scrub(ts.reason || "", 40) : null} : null, "verified", ts ? "Vesper heartbeat (spend log)" : VS, "today and month to date"),
    ai_spend_by_model_today: M(osp.by_model || null, "verified", VS, "today"),
    ai_spend_by_job_today: M(osp.by_job ? scrubObj(osp.by_job) : null, "verified", VS, "today"),
    growth_workers_ai_today_usd: M(sc && sc.ai_today != null ? +sc.ai_today : null, "verified", "Vesper's worker scorecard", "today", sc && sc.ai_limit ? "Limit $" + sc.ai_limit + "/day" : null),
    // Dec 22: the app's own AI calls (hq-state app_ai, api/ai_costs.mjs), apart from Vesper's spend above
    in_app_ai_cost: M(hs && hs.app_ai && hs.app_ai.since ? {today_usd: hs.app_ai.today_usd, daily_cap_usd: hs.app_ai.cap_usd, month_usd: hs.app_ai.month_usd, total_usd: hs.app_ai.total_usd, calls: hs.app_ai.calls, since: hs.app_ai.since,
      by_feature_30d_usd: Object.fromEntries(hs.app_ai.features.map(f => [f[0], f[1]]))} : null, "estimate", "Mileset API (AI spend guard)", "today (UTC day), month (Eastern) and total", "The app's own estimate from token counts and its price list, not Anthropic's bill. Not included in ai_spend_workers."),
    // Dec 31: the regular bills he typed in HQ > Money (hq-state bills, api/hq_money.mjs), a yearly one as a twelfth. Only the untyped ones are named.
    operating_expenses_and_subscriptions: hs && Array.isArray(hs.bills) && hs.bills.length ? M({monthly_usd: +(hs.bills.reduce((a, b) => a + (b.every === "year" ? b.cents / 12 : b.cents), 0) / 100).toFixed(2), bills: hs.bills.map(b => ({bill: b.key, usd: b.cents / 100, every: b.every}))}, "reported", "Typed by the owner in HQ, Money", "monthly", "Only the bills typed in so far, so this isn't the full cost and no profit figure should be drawn from it. Mileset's AI and Vesper's AI are counted on their own lines.")
      : missing("not typed in yet", "Claude plan, Codex, Vesper's server, Cloudflare, Resend, Apple developer membership, web address and GitHub aren't recorded in any system HQ reads, so no profit figure can be given. The owner can type them in HQ, Money, Your bills."),
    failed_charges_30d: M(rev && rev.failed_charges != null ? rev.failed_charges : null, "verified", "Mileset API (payment records)", "last 30 days", "Members whose last charge failed and hasn't gone through since. A count only."),
    after_fees_by_week_usd: M(rev && Array.isArray(rev.week) ? {last_7d: rev.week[0] / 100, the_7d_before: rev.week[1] / 100} : null, "verified", "Mileset API (payment records)", "last 7 days and the 7 before"),
    meta_ads_spend: M(ads && ads.card && ads.card.spend != null ? num(ads.card.spend) : null, "verified", "Meta Ads read via Vesper", null, ads && ads.ready ? null : "Meta Ads isn't connected to Vesper's server yet."),
    budget: M(ts || mo.today_cap != null ? {daily_cap_usd: num(ts ? ts.cap : mo.today_cap), monthly_cap_usd: num(ts ? ts.month_cap : mo.month_cap), month_used_pct: pct(ts ? ts.month : mo.month, ts ? ts.month_cap : mo.month_cap)} : null, "verified", "Vesper spend caps")};

  // ---- product ----
  const order = inp.order || [], tnow = now, within = (t, d) => isFinite(toMs(t)) && tnow - toMs(t) <= d * DAY;
  const mergedL = order.filter(p => p.m).sort((a, b) => a.m < b.m ? 1 : -1), openL = order.filter(p => p.open);
  const pr = p => ({n: p.n, title: scrub(p.t, 160), merged_at: p.m ? isoOf(p.m) : undefined, opened_at: p.open ? isoOf(p.c) : undefined, draft: p.open ? !!p.draft : undefined,
    waits_for_matthew: p.open ? /^\s*NEEDS MATTHEW/i.test(p.b || "") || /ship gate: pre-checked/i.test(p.b || "") : undefined, type: /^fix\b/i.test(p.t) ? "fix" : /^(site|seo)\b/i.test(p.t) ? "website" : /^hq\b/i.test(p.t) ? "hq" : "change"});
  const audit = inp.docs && inp.docs.audit ? auditSummary(inp.docs.audit) : null;
  const product = {
    features: audit ? M(audit, "verified", "docs/feature-audit.md on main", null, "Maintained with every release; each line condensed.") : missing("docs/feature-audit.md", "Didn't load."),
    merged_changes_count: M(inp.merged && inp.merged.d7 != null ? {d7: inp.merged.d7, d14: inp.merged.d14, d30: inp.merged.d30} : null, "verified", GH + " search", "7 / 14 / 30 days", "All merged pull requests: app, website, HQ, tests and docs."),
    recent_releases_14d: M(mergedL.filter(p => within(p.m, 14)).map(pr), "verified", GH, "last 14 days", "From the most recent " + order.length + " pull requests GitHub lists."),
    open_changes: M(openL.map(pr), "verified", GH),
    whats_live_today: M(Array.isArray(h2.live) && h2.live.length ? h2.live.map(s => scrubP(s, 200)) : null, "reported", VS, "today"),
    roadmap_backlog: M(P && P.jobs ? P.jobs.slice(0, 20).map(j => ({id: scrub(j[0], 12), task: scrubP(j[1], 160), owner: scrub(j.length > 3 ? j[2] : "", 30) || null, status: scrub(j.length > 3 ? j[3] : j[2], 60)})) : null, "reported", VS + " (backlog)"),
    ideas_pipeline: M(h2.ideas ? scrubObj(h2.ideas, 0, scrubP) : null, "reported", VS, null, "Ideas from workers' research: not built, not validated."),
    open_bug_fixes: M(openL.filter(p => /^fix\b/i.test(p.t)).length, "verified", GH, null, "Open pull requests titled 'Fix'. There is no separate bug tracker."),
    quiet_failures: M(h2.quiet ? {today: num(h2.quiet.today), recent: (h2.quiet.items || []).slice(-10).map(i => ({at: isoOf(i.at), what: scrubP(i.text, 160)}))} : null, "verified", "Vesper's quiet-failure log"),
    customer_feedback: missing("not in HQ", "Member replies and in-app feedback live in Vesper's member-voice file and the inbox; HQ doesn't aggregate them yet."),
    app_store: hs && hs.store && hs.store.live ? M({version: hs.store.version, rating: hs.store.ratings ? hs.store.rating : null, ratings: hs.store.ratings, new_reviews_7d: hs.store.reviews ? hs.store.reviews.week : null, read_at: hs.store.at}, "verified", "The App Store's public page (US)", null, "iPhone crashes aren't sent to HQ.")
      : missing("not in the App Store yet, or not read yet", "HQ reads the App Store's public page every 3 hours. iPhone crashes aren't sent to HQ."),
    app_store_downloads: hs && hs.downloads && hs.downloads.on && hs.downloads.days.length ? M({first_downloads_total: hs.downloads.total, since: hs.downloads.since, by_day: hs.downloads.days, days_missing: hs.downloads.missing, read_at: hs.downloads.at}, "verified", "Apple's daily sales report", null, "First downloads only: no updates, no re-downloads. One day behind.")
      : missing(hs && hs.downloads && hs.downloads.on ? "Apple hasn't sent a day yet" : "not connected", "HQ reads Apple's daily sales report once its key is on the server.")};

  // ---- operations ----
  const runs = inp.runs || [], seen = {}, latest = [];
  for (const r of runs){ if (seen[r.name]) continue; seen[r.name] = 1; latest.push({workflow: scrub(r.name, 60), result: r.st, at: isoOf(r.at)}); }
  const ev = (hs && hs.server && hs.server.events_24h) || [], inc = ((P && P.inc && P.inc.rows) || []).filter(r => r[2] !== "closed");
  const relayAge = T && T.at ? ageMin(T.at, now) : hs && hs.vesper && hs.vesper.relay_last_seen ? ageMin(hs.vesper.relay_last_seen, now) : null;
  const operations = {
    approvals_waiting_on_matthew: M(T && T.apv ? num(T.apv.waiting) : P ? (P.a || []).length : null, "verified", T && T.apv ? "Vesper heartbeat" : VS, "now"),
    asks_waiting: M(P ? (P.a || []).slice(0, 15).map(a => ({kind: scrub(a.k, 20), title: scrubP(a.title, 160), waiting: scrubP(a.why, 160)})) : null, "verified", VS, "now"),
    hourly_cron_last_ok: M(hs && hs.server ? isoOf(hs.server.cron_last_ok) : null, "verified", DB),
    server_events_24h: M(ev.length ? ev.map(e => ({kind: scrub(e.kind, 40), ok: num(e.ok), failed: num(e.failed)})) : null, "verified", DB, "last 24 hours"),
    garmin: M(hs && hs.garmin ? scrubObj(hs.garmin) : null, "verified", DB, "last 24 hours", "data_in_24h counts Garmin's inbound health pushes; workouts_out counts our workout sends to the watch (on_watch: links with a workout on the calendar)."),
    workflows_latest: M(latest.length ? latest : null, "verified", GH, "latest run of each workflow on main"),
    failing_workflows: M(latest.filter(r => /failure|timed_out|cancelled|startup_failure/.test(r.result)).map(r => r.workflow), "verified", GH),
    vesper_relay_minutes_since_checkin: M(relayAge, "verified", "Vesper heartbeat", null, "Normally checks in every minute."),
    incidents_open: M(P ? inc.map(r => ({title: scrubP(r[0], 160), severity: r[1], state: r[2], detail: scrubP(r[3], 200)})) : null, "verified", VS),
    incidents_24h: M(T && T.incidents != null ? scrubObj(T.incidents) : null, "verified", "Vesper heartbeat", "last 24 hours"),
    vesper_health: M(x.health ? scrubObj(x.health, 0, scrubP) : null, "reported", "Vesper's own health report"),
    spend_breaker: M(T && T.breaker != null ? scrubObj(T.breaker) : null, "verified", "Vesper heartbeat"),
    mode: M(h2.mode || null, "verified", VS, null, "Vesper's operating mode (normal, paused, ...)."),
    overdue_runs: M(employees.late_runs, "verified", VS, null, "Worker runs that were due but haven't happened.")};

  // ---- strategy ----
  const dir = Array.isArray(h2.directive) ? h2.directive : [];
  const strategy = {
    founder_directive: M(dir.length ? dir.map(d => ({item: scrubP(d.text, 240), done: d.done ? String(d.done).slice(0, 10) : null})) : null, "verified", VS + " (the founder's own directive list)"),
    worker_objectives: M(Object.keys(obj).length ? Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, scrubP(v, 300)])) : null, "reported", VS),
    experiments: M(x.exps ? x.exps.slice(0, 20).map(e => ({id: scrub(e[0], 20), status: scrub(e[1], 40), what: scrubP(e[2], 200), target: scrubP(e[3], 120), result: scrubP(e[4], 160)})) : null, "reported", VS + " (experiment list)"),
    milestones: [{what: "Founding 100 closes", date: "2027-01-01", status: fo.left != null ? fo.left + " of " + (fo.max || 100) + " spots left" : "unknown"}],
    vesper_brief: M(h2.brief && Array.isArray(h2.brief.lines) && h2.brief.lines.length ? h2.brief.lines.map(s => scrubP(s, 240)) : null, "reported", "Vesper's AI-written brief", null, "An AI summary: check it against the verified numbers.")};

  // ---- executive summary: only computed from the verified numbers above, plus clearly labelled reports ----
  const v = mm => mm && mm.value;
  const concerns = [], wins = [];
  const fail = operations.failing_workflows.value || [];
  if (fail.length) concerns.push(fail.length + " GitHub workflow(s) failing on their latest run: " + fail.join(", ") + ".");
  if (relayAge != null && relayAge > 15) concerns.push("Vesper's relay hasn't checked in for " + relayAge + " minutes.");
  if (inc.length) concerns.push(inc.length + " open incident(s).");
  if (employees.late_runs && employees.late_runs.length) concerns.push(employees.late_runs.length + " worker run(s) overdue.");
  const ar = v(engagement.activation_rate_pct); if (ar != null && ar < 50) concerns.push("Only " + ar + "% of real members have ever trained (activation).");
  const stl = v(engagement.stalled_72h_never_trained); if (stl && stl.total) concerns.push(stl.total + " members joined 72+ hours ago and have never trained.");
  if (proj && !proj.on_pace && proj.spots_left > 0) concerns.push("At the recent pace (" + proj.per_day + "/day) the Founding 100 won't fill by Jan 1, 2027; it needs about " + proj.needed_per_day + " sign-ups a day.");
  const fsp = v(finance.ai_spend_workers); if (fsp && fsp.paused) concerns.push("Vesper's paid work is paused by the spend cap (" + (fsp.pause_reason || "cap") + ").");
  const md7 = inp.merged && inp.merged.d7; if (md7 != null) wins.push(md7 + " changes merged in the last 7 days" + (inp.merged.d30 != null ? " (" + inp.merged.d30 + " in 30 days)" : "") + ".");
  if (sCmp && sCmp.d7.change != null) wins.push(sCmp.d7.change + " new real members in the last 7 days of daily history (" + sCmp.d7.then + " → " + sCmp.now + ").");
  const relN = (product.recent_releases_14d.value || []).filter(p => p.type !== "hq").slice(0, 6).map(p => "#" + p.n + " " + p.title);
  const summary = {
    health: {members: v(membership.real_members), founding_claimed: v(membership.founding_100.claimed), founding_left: v(membership.founding_100.left), new_7d: v(membership.new_members_7d),
      activation_pct: ar, trained_7d: v(engagement.weekly_active_trained_7d), site_visitors_7d: v(marketing.site_unique_visitors_7d), revenue_mrr: v(finance.revenue_mrr),
      ai_spend_today_usd: fsp ? fsp.today_usd : null, ai_spend_month_usd: fsp ? fsp.month_usd : null, approvals_waiting: v(operations.approvals_waiting_on_matthew)},
    accomplishments_verified: wins.concat(relN.length ? ["Recent releases: " + relN.join("; ")] : []),
    concerns_computed: concerns,
    priorities: dir.filter(d => !d.done).map(d => scrubP(d.text, 200)).slice(0, 8),
    vesper_brief_reported: v(strategy.vesper_brief)};

  const missingList = [];
  const walk = (o2, path) => { if (!o2 || typeof o2 !== "object") return; if (o2.kind === "missing" && "value" in o2){ missingList.push({metric: path, why: o2.note || o2.source}); return; }
    if (!Array.isArray(o2)) for (const [k, val] of Object.entries(o2)) walk(val, path ? path + "." + k : k); };
  const report = {meta: {title: "Mileset AI business report", report_version: VERSION, generated_at: new Date(now).toISOString(),
      generated_by: "Mileset HQ (Export AI report). No AI was used to build it; every number is copied from the systems named in 'source'.",
      kinds: {verified: "Counted by a system (database, GitHub, Vesper's logs)", estimate: "Computed here from verified numbers; the basis is stated", reported: "Written by Vesper or an AI worker; not independently verified", missing: "No data; the note says why"},
      privacy: "Aggregate business data only. No member names, emails, ids, health, food or workout records; no keys, tokens or secrets. Worker free text is scrubbed of emails, links, handles and numbers.",
      exclusions: "Test accounts, the owner's account and bots are excluded from member and visitor counts where the systems support it (see definitions).",
      sources}, executive_summary: summary, company_context: CONTEXT, membership, engagement, marketing, employees, finance, product, operations, strategy, definitions: DEFINITIONS.map(([term, meaning]) => ({term, meaning}))};
  walk(report, ""); report.meta.missing = missingList;
  return report; }

/** A copy of an object with every string scrubbed (used for blocks whose shape Vesper may extend). */
function scrubObj(o, d = 0, fn = scrub){ if (o == null || d > 5) return null; if (typeof o === "string") return fn(o, 240); if (typeof o !== "object") return o;
  if (Array.isArray(o)) return o.slice(0, 30).map(v => scrubObj(v, d + 1, fn));
  const out = {}; for (const [k, v] of Object.entries(o)){ if (/token|secret|key|pass|email|name|handle|phone|uid|user|member_id/i.test(k) && !/^(kpi|key)$/.test(k)) continue; out[k] = scrubObj(v, d + 1, fn); } return out; }

/** docs/feature-audit.md, condensed: the summary line, each section with its features cut to one line, and the gaps. */
function auditSummary(md){ const out = {summary: "", sections: []}; let cur = null;
  for (const ln of String(md || "").split("\n")){
    const h = ln.match(/^##\s+(.*)/); if (h){ cur = {title: h[1].trim(), items: []}; out.sections.push(cur); continue; }
    if (!out.summary && /\*\*In short:/.test(ln)) out.summary = ln.replace(/\*\*/g, "").trim();
    const b = ln.match(/^\s*-\s+(.*)/); if (b && cur){ let t = b[1].replace(/`/g, "").replace(/\*\*/g, ""); const cutAt = t.search(/[.:;](\s|$)/); if (cutAt > 30) t = t.slice(0, cutAt + 1); cur.items.push(scrub(t, 200)); } }
  out.sections = out.sections.filter(s => s.items.length && !/rule for|previews/i.test(s.title)); return out; }

// ---------- Markdown ----------
function markdown(r){
  const L = [], p = s => L.push(s), fmt = mm => { if (!mm || typeof mm !== "object" || !("kind" in mm)) return valStr(mm);
    if (mm.kind === "missing") return "_not available: " + (mm.note || mm.source) + "_";
    return valStr(mm.value) + " `" + mm.kind + "`" + (mm.period ? " · " + mm.period : "") + (mm.note ? " · " + mm.note : ""); };
  const row = (label, mm) => p("- **" + label + "**: " + fmt(mm));
  const S = r.executive_summary, m = r.meta;
  p("# " + m.title); p("");
  p("Generated " + m.generated_at + " (UTC) by Mileset HQ. " + m.generated_by); p("");
  p("**How to read this report.** Every number carries a tag: " + Object.entries(m.kinds).map(([k, d]) => "`" + k + "` = " + d).join("; ") + ". " + m.privacy + " " + m.exclusions); p("");
  p("**Suggested prompt for the AI:** You are an independent business analyst. Using only this report, assess Mileset's health, name the 3 biggest risks and the 3 highest-leverage moves for the next 30 days, audit the AI workers' productivity against measurable outcomes (members, activation, retention), and say which missing data would change your conclusions. Treat `reported` items as claims to check against `verified` numbers."); p("");
  p("## Data freshness"); p("");
  p("| Source | Status | As of (UTC) | Age |"); p("|---|---|---|---|");
  for (const s of m.sources) p("| " + s.source + " | " + s.status + (s.why ? " (" + s.why + ")" : "") + " | " + (s.as_of || "–") + " | " + (s.age_minutes != null ? s.age_minutes + " min" : "–") + " |");
  p("");
  p("## 1. Executive summary"); p("");
  p("**Current health (verified):**"); for (const [k, val] of Object.entries(S.health)) p("- " + k.replace(/_/g, " ") + ": " + valStr(val)); p("");
  p("**Recent accomplishments (verified):**"); for (const s of S.accomplishments_verified) p("- " + s); if (!S.accomplishments_verified.length) p("- none recorded"); p("");
  p("**Major concerns (computed from verified numbers):**"); for (const s of S.concerns_computed) p("- " + s); if (!S.concerns_computed.length) p("- none flagged by the checks"); p("");
  p("**Strategic priorities (the founder's open directive items):**"); for (const s of S.priorities) p("- " + s); if (!S.priorities.length) p("- not available"); p("");
  if (S.vesper_brief_reported) { p("**Vesper's brief (`reported`, AI-written):**"); for (const s of S.vesper_brief_reported) p("- " + s); p(""); }
  const C = r.company_context;
  p("## 2. Company context `static`"); p("");
  for (const k of ["what", "focus", "audience", "model", "positioning", "founder", "channels", "stack"]) p("- **" + k[0].toUpperCase() + k.slice(1) + "**: " + C[k]);
  p("- **How the team works together**:"); for (const [who, what] of C.team) p("  - " + who + ": " + what); p("");
  const sec = (n, title, obj, skip) => { p("## " + n + ". " + title); p(""); for (const [k, val] of Object.entries(obj)){ if (skip && skip.includes(k)) continue;
      if (val && typeof val === "object" && !("kind" in val) && !Array.isArray(val)){ p("**" + label(k) + "**"); for (const [k2, v2] of Object.entries(val)) row(label(k2), v2); p(""); } else row(label(k), val); } p(""); };
  sec(3, "Membership", r.membership, ["history"]);
  const H = r.membership.history; p("**Comparisons (" + H.source + ", `verified`):**"); p("");
  p("| Metric | Now | vs 7 days | vs 14 days | vs 30 days |"); p("|---|---|---|---|---|");
  for (const k of ["signed_up", "with_plan", "trained"]){ const c = H[k]; if (!c){ p("| " + label(k) + " | – | – | – | – |"); continue; }
    const cell = w => w.change == null ? "no data" : (w.change >= 0 ? "+" : "") + w.change + " (from " + w.then + ")"; p("| " + label(k) + " (as of " + c.as_of + ") | " + c.now + " | " + cell(c.d7) + " | " + cell(c.d14) + " | " + cell(c.d30) + " |"); }
  p("");
  sec(4, "Engagement", r.engagement); sec(5, "Marketing", r.marketing, ["visitor_days", "page_view_days"]);
  p("## 6. Employees (AI workers)"); p(""); p(r.employees.note); p("");
  const E = r.employees;
  if (Array.isArray(E.roster)){ p("| Worker | State | Last run | Runs today | OK / failed (7d) | Objective (reported) |"); p("|---|---|---|---|---|---|");
    for (const w of E.roster) p("| " + w.name + (w.retired ? " (retired)" : "") + " | " + w.state + " | " + (w.last_run || "–") + " | " + valStr(w.runs_today) + " | " + valStr(w.results_7d.ok) + " / " + valStr(w.results_7d.failed) + " | " + (w.objective || "–").replace(/\|/g, "/") + " |");
    p(""); for (const w of E.roster){ if (!w.last_summary && !w.assigned.length && !w.scorecard) continue; p("**" + w.name + "**");
      if (w.last_summary) p("- Last summary (`reported`): " + w.last_summary);
      for (const h of w.recent) p("- " + (h.at || "") + " · " + h.result + " · " + h.summary);
      if (w.assigned.length) p("- Assigned: " + w.assigned.map(a => a.task + " [" + a.status + "]").join("; "));
      if (w.scorecard){ if (w.scorecard.did.length) p("- Did (`reported`): " + w.scorecard.did.join("; ")); if (w.scorecard.next) p("- Next: " + w.scorecard.next); if (w.scorecard.what_went_wrong) p("- What went wrong: " + w.scorecard.what_went_wrong); }
      p(""); } }
  else row("Roster", E.roster);
  if (E.today) p("- **Today**: " + valStr(E.today));
  p("- **Overdue runs**: " + (E.late_runs.length ? E.late_runs.map(l => l.id + " (due " + l.was_due + ")").join(", ") : "none"));
  if (E.seven_day_audit) p("- **Nightly audit, last 7 days**: " + E.seven_day_audit.days.map(d => d.day + " " + (d.pass ? "pass" : "FAIL" + (d.fails.length ? " (" + d.fails.join("; ") + ")" : ""))).join(" · "));
  if (E.recent_log.length){ p(""); p("**Recent run log (verified results; summaries are the workers' own words):**"); for (const e of E.recent_log) p("- " + e.at + " · " + e.worker + " · " + e.result + " · " + e.summary); }
  p("");
  sec(7, "Finance", r.finance);
  p("## 8. Product"); p("");
  const F = r.product.features.value;
  if (F){ p("**Current features (`verified`, docs/feature-audit.md):** " + F.summary); p("");
    for (const s of F.sections){ p("_" + s.title + "_"); for (const it of s.items) p("- " + it); p(""); } }
  else row("Features", r.product.features);
  for (const [k, val] of Object.entries(r.product)){ if (k === "features") continue;
    if (Array.isArray(val.value) && val.value.length && typeof val.value[0] === "object"){ p("**" + label(k) + "** `" + val.kind + "`" + (val.period ? " · " + val.period : "") + (val.note ? " · " + val.note : ""));
      for (const it of val.value) p("- " + Object.entries(it).filter(([, z]) => z !== undefined && z !== null && z !== "").map(([a, z]) => a === "n" ? "#" + z : a === "title" || a === "task" ? z : a + ": " + z).join(" · ")); p(""); }
    else row(label(k), val); }
  p("");
  sec(9, "Operations", r.operations);
  sec(10, "Strategy", r.strategy);
  p("## Missing or not yet instrumented"); p("");
  for (const x of m.missing) p("- **" + x.metric + "**: " + x.why); p("");
  p("## Metric definitions"); p(""); for (const d of r.definitions) p("- **" + d.term + "**: " + d.meaning); p("");
  p("_End of report. Structured data with the same numbers: the JSON export from HQ._");
  return L.join("\n"); }
const label = k => { const s = String(k).replace(/_/g, " "); return s.charAt(0).toUpperCase() + s.slice(1); };
function valStr(v){ if (v == null) return "–"; if (typeof v === "number") return String(Math.round(v * 100) / 100); if (typeof v !== "object") return String(v);
  if (Array.isArray(v)) return v.length ? v.map(valStr).join("; ") : "none";
  return Object.entries(v).filter(([, z]) => z != null && z !== "").map(([k, z]) => k.replace(/_/g, " ") + " " + (typeof z === "object" ? "(" + valStr(z) + ")" : valStr(z))).join(", ") || "–"; }

const API = {build, markdown, scrub, scrubP, srcKey, compare, windowSums, auditSummary, VERSION};
if (typeof module !== "undefined" && module.exports) module.exports = API;
root.HQReport = API;

// ---------- the button and sheet (browser only) ----------
// core.js declares HQ with a top-level const: a global name, but not a property of window
const HQ = typeof root.HQ !== "undefined" ? root.HQ : typeof HQ_CORE !== "undefined" ? HQ_CORE : null;
if (typeof document === "undefined" || !HQ) return;
const S = HQ.S;
let last = null, busy = false;
async function getText(url){ const r = await fetch(url, {cache: "no-store"}); if (!r.ok) throw new Error("http " + r.status); return r.text(); }
async function mergedCounts(){ const out = {}, repo = "repo:matthewbaconn/Hybrid+is:pr+is:merged+merged:>=";
  await Promise.all([7, 14, 30].map(async n => { const d = new Date(Date.now() - n * DAY).toISOString().slice(0, 10);
    const r = await fetch(GH_SEARCH + repo + d, {cache: "no-store", headers: {Accept: "application/vnd.github+json"}}); if (!r.ok) throw new Error("http " + r.status);
    out["d" + n] = (await r.json()).total_count; }));
  return out; }
async function generate(){
  busy = true; paint();
  const loadedAt = {};
  const [, audit, merged] = await Promise.all([
    HQ.syncNow(true).catch(() => null),
    getText(RAW_MAIN + "docs/feature-audit.md?t=" + Math.floor(Date.now() / 3e5)).then(t => { loadedAt.audit = Date.now(); return t; }).catch(() => null),
    mergedCounts().then(c => { loadedAt.merged = Date.now(); return c; }).catch(() => null)]);
  loadedAt.order = S.orderAt || null;
  const rep = build({now: Date.now(), hs: S.hs || null, priv: S.priv || null, tel: S.tel || null, pub: S.pub || null, order: S.order || [], runs: S.runs || [], live: S.live || null,
    docs: {audit}, merged, loadedAt});
  last = {rep, md: markdown(rep), json: JSON.stringify(rep, null, 2)}; busy = false; paint(); }
const fileName = ext => "mileset-ai-report-" + new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-") + "." + ext;
function download(text, ext, type){ const b = new Blob([text], {type}), u = URL.createObjectURL(b), a = document.createElement("a");
  a.href = u; a.download = fileName(ext); document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000); }
async function copy(){ if (!last) return; try { await navigator.clipboard.writeText(last.md); HQ.toast("Copied the AI report. Paste it into ChatGPT, Claude or Gemini.", "ok"); }
  catch(e){ const ta = document.createElement("textarea"); ta.value = last.md; ta.setAttribute("readonly", ""); ta.style.cssText = "position:fixed;opacity:0;top:0";
    document.body.appendChild(ta); ta.select(); let ok = false; try { ok = document.execCommand("copy"); } catch(_){} ta.remove();
    HQ.toast(ok ? "Copied the AI report." : "This browser blocked copying. Use Download Markdown instead.", ok ? "ok" : "warn"); } }
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"})[c]);
let sheet = null;
function ensure(){
  if (!document.getElementById("rp-css")){ const st = document.createElement("style"); st.id = "rp-css";
    st.textContent = "#rp-btn{display:none}" +
      "#rp{position:fixed;inset:0;z-index:70;display:flex;align-items:flex-end;justify-content:center;background:rgba(0,0,0,.6)} #rp[hidden]{display:none}" +
      "@media(min-width:700px){#rp{align-items:center}}" +
      "#rp .rp-s{box-sizing:border-box;width:min(600px,100%);max-height:88vh;overflow:auto;overscroll-behavior:contain;background:var(--card);border:1px solid var(--line2);border-radius:20px 20px 0 0;padding:18px calc(18px + var(--sr,0px)) calc(22px + var(--sb,0px)) calc(18px + var(--sl,0px));display:grid;gap:14px}" +
      "@media(min-width:700px){#rp .rp-s{border-radius:20px}}" +
      "#rp h2{margin:0;font-size:19px} #rp p{margin:0;color:var(--mut);font-size:14.5px} #rp .rp-h{display:flex;align-items:center;gap:12px} #rp .rp-h > div{flex:1;min-width:0}" +
      "#rp .rp-x{flex:none;width:40px;height:40px;border-radius:12px;border:1px solid var(--line2);background:#1d1d26;color:var(--ink2);font-size:22px;line-height:1}" +
      "#rp .rp-b{display:grid;grid-template-columns:1fr 1fr;gap:10px} #rp .rp-b .btn.yes{grid-column:1/-1}" +
      "#rp ul{margin:0;padding:0;list-style:none;display:grid;gap:6px} #rp li{display:flex;gap:10px;align-items:baseline;font-size:13.5px;color:var(--ink2)} #rp li i{flex:none;width:9px;height:9px;border-radius:50%;background:var(--off);transform:translateY(1px)}" +
      "#rp li[data-h=fresh] i{background:var(--ok)} #rp li[data-h=stale] i{background:var(--warn)} #rp li[data-h=unavailable] i{background:var(--bad)} #rp li span{color:var(--dim)}" +
      "#rp h3{margin:2px 0 0;font-size:13px;font-weight:650;color:var(--dim);text-transform:uppercase;letter-spacing:.04em} #rp .rp-m li{display:block;color:var(--mut)} #rp .rp-m b{color:var(--ink2);font-weight:650}" +
      "#rp .rp-t{font-variant-numeric:tabular-nums;color:var(--ink2);font-size:14px}";
    document.head.appendChild(st); }
  const top = document.querySelector("#bar .top");
  if (top && !document.getElementById("rp-btn")){ const b = document.createElement("button"); b.id = "rp-btn"; b.type = "button"; b.textContent = "AI report";
    b.title = "Export an AI business report"; b.hidden = true;   /* opened from Behind the scenes > AI report (Dec 31) */
    b.setAttribute("aria-haspopup", "dialog"); b.addEventListener("click", open); top.appendChild(b); }
  if (!sheet){ sheet = document.createElement("div"); sheet.id = "rp"; sheet.hidden = true;
    sheet.innerHTML = '<div class="rp-s" role="dialog" aria-modal="true" aria-labelledby="rp-t"><div class="rp-h"><div><h2 id="rp-t">AI business report</h2><p>The whole state of Mileset as one file for ChatGPT, Claude, Gemini or any AI. Counts only: no member names, health or food data, no keys.</p></div><button class="rp-x" type="button" aria-label="Close">×</button></div><div id="rp-body"></div></div>';
    sheet.addEventListener("click", e => { if (e.target === sheet || e.target.closest(".rp-x")) close();
      const a = e.target.closest("[data-rp]"); if (!a || a.disabled) return; const k = a.dataset.rp;
      if (k === "copy") copy(); else if (k === "md") download(last.md, "md", "text/markdown"); else if (k === "json") download(last.json, "json", "application/json"); else if (k === "again") generate(); });
    document.addEventListener("keydown", e => { if (e.key === "Escape" && !sheet.hidden) close(); });
    document.body.appendChild(sheet); } }
function open(){ ensure(); sheet.hidden = false; document.documentElement.classList.add("lb-lock"); if (!busy) generate(); }
function close(){ sheet.hidden = true; document.documentElement.classList.remove("lb-lock"); }
function paint(){ if (!sheet) return; const B = sheet.querySelector("#rp-body"), r = last && last.rep, dis = busy || !last ? " disabled" : "";
  let h = '<div class="rp-b"><button class="btn yes" data-rp="copy"' + dis + '>Copy AI report</button><button class="btn" data-rp="md"' + dis + '>Download Markdown</button><button class="btn" data-rp="json"' + dis + '>Download JSON</button></div>';
  if (busy) h += '<p class="rp-t">Pulling live data…</p>';
  else if (r){ const t = new Date(r.meta.generated_at);
    h += '<p class="rp-t">Generated ' + esc(t.toLocaleString([], {weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit"})) + ' · ' + esc(Math.round(last.md.length / 1000)) + 'k characters · <button class="so" data-rp="again" style="color:var(--sky);font-weight:650">Refresh</button></p>';
    h += '<h3>Data freshness</h3><ul>' + r.meta.sources.map(s => '<li data-h="' + esc(s.status) + '"><i></i><div>' + esc(s.source) + ' <span>· ' + esc(s.status === "unavailable" ? "unavailable" + (s.why ? ": " + s.why : "") : s.status + (s.age_minutes != null ? ", " + (s.age_minutes < 60 ? s.age_minutes + " min old" : Math.round(s.age_minutes / 60) + " h old") : "")) + '</span></div></li>').join("") + '</ul>';
    h += '<h3>Not available (' + r.meta.missing.length + ')</h3><ul class="rp-m">' + r.meta.missing.map(x => '<li><b>' + esc(x.metric.split(".").pop().replace(/_/g, " ")) + '</b>: ' + esc(x.why) + '</li>').join("") + '</ul>'; }
  B.innerHTML = h; }
function boot(){ try { ensure(); } catch(e){ console.error(e); } }
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})(typeof window !== "undefined" ? window : globalThis);
