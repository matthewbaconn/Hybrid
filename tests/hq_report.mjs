// HQ "AI report" export (hq/report.js): node tests/hq_report.mjs   (no network; SHOTS=dir saves screenshots)
// 1. The pure builder, in node: every exported number equals the number in its source (a fake /api/hq-state, Vesper
//    office and heartbeat), 7/14/30-day comparisons come from the daily history, missing data is named (never zero),
//    and planted private data (a member's email and name in a worker summary, a member invite source tag, his agenda,
//    exams, devices, a key-like string) never reaches the Markdown or the JSON.
// 2. In HQ on a phone and a desktop: the "AI report" button opens the sheet, the freshness list and the missing list
//    show, Download JSON gives the same numbers, nothing scrolls sideways, no console errors. Locked HQ (no key) still
//    builds a report that says the private sources are unavailable instead of inventing them.
// Everything below is a TEST-ONLY fixture, encrypted with a throwaway key; it is never published.
import { chromium } from "playwright";
import { fileURLToPath } from "node:url";
import http from "node:http";
import fs from "node:fs";
import vm from "node:vm";
import crypto from "node:crypto";
const here = p => fileURLToPath(new URL(p, import.meta.url)), SHOTS = process.env.SHOTS || "";
if (SHOTS) fs.mkdirSync(SHOTS, {recursive: true});
const errs = [], ok = [], check = (c, what) => { (c ? ok : errs).push(what); if (!c) console.log("FAIL " + what); };
const iso = m => new Date(Date.now() - m * 60000).toISOString().slice(0, 19) + "Z", day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);

// ---------- fixture ----------
const PII = ["jane.runner@gmail.com", "Jane Runner", "member_invite_jane", "sk-ant-api03-SECRETSECRET", "Organic Chemistry exam", "555-867-5309", "Boston Marathon 2027"];
const HIST = Array.from({length: 31}, (_, i) => [day(i - 30), 20 + i, 15 + Math.floor(i / 2), 8 + Math.floor(i / 3), 4]);   // 31 days ascending; today = 50 signed up
const STATE = () => ({v: 2, now: new Date().toISOString(), founding: {max: 100, claimed: 47, left: 53, ends: "2027-01-01T05:00:00Z"},
  members: {total: 50, signed_up: 50, plan: 30, trained: 18, trained_7d: 9, stuck: 12, stuck_back: 3, stuck_push: 5, stuck_linked: 2},
  revenue: {any: false, mrr_cents: 0, paying: 0, trials: {}, this_month: {}}, activation: {signed_up: 50, first_workout: 18, with_plan: 30, rate: 36, within_72h: {eligible: 40, trained: 10}},
  app_ai: {since: day(-17), today_usd: 0.06, cap_usd: 10, month_usd: 3.21, total_usd: 3.21, calls: 1200, days: [], features: [["food", 2.4, 800], ["ask", 0.81, 400]]},
  training: {trained_ever: 18, trained_7d: 9, workouts_7d: 23, synced_7d: {garmin: {members: 3, workouts: 7}}},
  retention: {eligible: 25, week1: 12, week2: 7}, stalled_72h: {total: 21, with_plan: 11, app_emailed: 19},
  signups: {d1: 2, d7: 9, last_at: iso(90)}, sources: {ig_bio: {signed_up: 10, trained: 4, w1_7d: 3, w2_7d: 2}, member_invite_jane_3: {signed_up: 2, trained: 1, w1_7d: 1, w2_7d: 0}, member_invite_bob: {signed_up: 1, trained: 0, w1_7d: 0, w2_7d: 0}},
  visits: {site_7d: 410, app_7d: 120, raw_7d: 2900, real_only: true, days: Array.from({length: 14}, (_, i) => [day(i - 13), 30, 9]),
    real_visitors_7d: 140, app_visitors_7d: 44, real_visitors_by_source_7d: {ig: 60, unknown: 80}, visitor_days: Array.from({length: 14}, (_, i) => [day(i - 13), i < 7 ? 10 : 20, 6])},
  amb_apps_new: 2, amb_apps_7d: 3, guest_steps_7d: {door: 90, q1: 40, made: 12}, history: HIST,
  server: {cron_last_ok: iso(4), events_24h: [{kind: "email", ok: 31, failed: 1}]},
  vesper: {relay_last_seen: iso(1), office_at: iso(2)}, github: {ok: true, pulls: [], runs: []},
  meta_pixel: {on: true}, not_connected: []});
const PRIV = {v: 1, t: iso(2), o: {runs_today: 14, ok_today: 12, failed_today: 2, working: ["growth-sprint"], attention: ["social"], plan_min_today: 95, spend: {by_model: {sonnet: 1.2}}},
  d: [{id: "growth-sprint", s: "w", last: iso(20), next: iso(-40), runs: 3, min: 30, ok7: 11, fail7: 1, sum: "Emailed jane.runner@gmail.com (Jane Runner) about her race; call 555-867-5309", hist: [[iso(20), "ok", "Drafted 3 posts", ""]], jobs: [[12, "Grow the invite loop", "doing"]]},
      {id: "social", s: "f", last: iso(200), next: iso(120), runs: 1, min: 5, ok7: 2, fail7: 3, sum: "Buffer refused the post sk-ant-api03-SECRETSECRET", hist: [], jobs: []}],
  f: [[iso(20), "growth-sprint", "ok", "Drafted 3 posts"]], a: [{k: "email", title: "Send the Friday email", why: "waiting 1 day"}],
  money: {today: 1.4, today_cap: 5, month: 31.5, month_cap: 150}, inc: {rows: [["Garmin sync slow", "medium", "open", "3 delayed"]]},
  me: {agenda: ["Organic Chemistry exam"]}, g: {ig: [812, day(-1)]}, jobs: [[12, "Grow the invite loop", "growth-sprint", "doing"]],
  x: {roles: {"growth-sprint": {name: "Growth Sprint", cron: "0 * * * *", model: "sonnet"}, social: {name: "Social", cron: "0 9 * * *", model: "haiku"}},
      exps: [["E7", "running", "Invite card on Today", "10 invites/wk", "4 so far"]], outreach: {total: 6, by_status: {sent: 4, replied: 1}, sent_total: 4, paused: false}},
  hq2: {mode: "normal", holds: [], mrr: 0, exams: ["Organic Chemistry exam"], races: ["Boston Marathon 2027"], dev: {mac: {ts: iso(1)}},
    directive: [{id: "d1", text: "Fill the Founding 100 before Jan 1", done: ""}, {id: "d2", text: "Old item", done: "2026-12-01"}],
    obj: {"growth-sprint": "20 sign-ups a week from Instagram"}, brief: {lines: ["Sign-ups steady; activation is the bottleneck"]},
    quiet: {today: 1, items: [{at: iso(30), text: "Push to member Jane Runner failed"}]}, social: {ig_followers: [800, day(-2)], queue: [[day(1), "ig", "Post A"], [day(2), "ig", "Post B"]]}}};
const TEL = {at: Math.floor(Date.now() / 1000) - 30, spend: {today: 1.4, cap: 5, limit: 5, month: 31.5, month_cap: 150, paused: false, reason: ""}, apv: {waiting: 3}, incidents: 0};
const ORDER = [{n: 501, t: "Fix: Garmin badge", open: true, draft: false, c: iso(60), b: "Matthew asked"}, {n: 499, t: "Site: lead the page title", open: false, m: iso(300), c: iso(900), b: ""},
  {n: 470, t: "HQ: approvals", open: false, m: new Date(Date.now() - 20 * 864e5).toISOString(), c: iso(99999), b: ""}];
const AUDIT = "# Mileset feature audit\n\n**In short: 113 member-facing features in 11 groups (one line each below).**\n\n## 1. Sign-up and setup\n- Welcome screen with the pitch. More detail here.\n- Sample runner mode: a demo plan.\n\n## Rule for pre-built changes: previews\n- not a feature\n";

// ---------- 1. the pure builder in node ----------
const ctx = {console}; ctx.globalThis = ctx; vm.createContext(ctx); vm.runInContext(fs.readFileSync(here("../hq/report.js"), "utf8"), ctx);
const R = ctx.HQReport;
check(R && typeof R.build === "function", "report.js exposes HQReport.build in node");
const rep = R.build({now: Date.now(), hs: STATE(), priv: PRIV, tel: TEL, order: ORDER, runs: [{name: "nightly", st: "failure", at: iso(100)}, {name: "nightly", st: "success", at: iso(2000)}, {name: "api", st: "success", at: iso(50)}],
  docs: {audit: AUDIT}, merged: {d7: 12, d14: 20, d30: 41}, loadedAt: {audit: Date.now(), merged: Date.now(), order: Date.now()}});
const md = R.markdown(rep), js = JSON.stringify(rep);
if (SHOTS){ fs.writeFileSync(SHOTS + "/report.md", md); fs.writeFileSync(SHOTS + "/report.json", JSON.stringify(rep, null, 2)); }
const S0 = STATE();
check(rep.membership.real_members.value === S0.members.total && rep.membership.real_members.kind === "verified", "real members = hq-state members.total (50), verified");
check(rep.membership.founding_100.claimed.value === 47 && rep.membership.founding_100.left.value === 53, "Founding 100 claimed/left copied from hq-state");
check(rep.membership.new_members_7d.value === 9 && rep.membership.new_members_24h.value === 2, "new members 24h/7d copied");
const H = rep.membership.history.signed_up;
check(H.now === 50 && H.d7.change === 7 && H.d14.change === 14 && H.d30.change === 30, "7/14/30-day comparisons from the daily history (+7, +14, +30)");
const pj = {...rep.membership.founding_100.projection.value, kind: rep.membership.founding_100.projection.kind, basis: rep.membership.founding_100.projection.note};
check(pj.kind === "estimate" && pj.per_day === 1 && pj.days_to_fill === 53 && /Linear/.test(pj.basis), "Founding 100 projection is labelled an estimate with its basis (1/day, 53 days)");
check(rep.engagement.trained_ever.value === 18 && rep.engagement.weekly_active_trained_7d.value === 9 && rep.engagement.workouts_7d.value === 23, "trained ever / 7d / workouts copied from training block");
check(rep.engagement.activation_rate_pct.value === 36, "activation rate copied (36%)");
check(rep.engagement.retention_week1_week2.value.week2 === 7 && rep.engagement.retention_week1_week2.value.week2_pct === 28, "retention week 2 = 7 of 25 (28%)");
{ const r2 = R.build({now: Date.now(), hs: {...STATE(), active_today: {day: "2026-12-30", active: 6, opened: 5, trained: 4, food: 2, yesterday: null, days: [["2026-12-29", 7, 3, 1]]}}, priv: null, tel: null, order: [], runs: [], docs: {audit: null}, merged: null, loadedAt: {}}).engagement.daily_active_members;
  check(r2.kind === "verified" && r2.value.active === 6 && r2.value.past_days_active[0][1] === 7, "daily active members come from the live count once the server sends it"); }
check(rep.engagement.daily_active_members.kind === "missing" && rep.engagement.nutrition_engagement.kind === "missing", "daily active and nutrition engagement are named as missing, not zero");
check(rep.marketing.site_unique_visitors_7d.value === 140 && rep.marketing.site_page_views_7d.value === 410, "site visitors 140 and page views 410 copied");
const wow = rep.marketing.site_visitors_week_over_week.value; check(wow.current === 140 && wow.previous === 70, "visitors week over week from the daily rows (140 vs 70)");
check(rep.marketing.visit_to_signup_7d_pct.kind === "estimate" && rep.marketing.visit_to_signup_7d_pct.value === 6.4, "visit-to-signup is an estimate (9 / 140 = 6.4%)");
const src = rep.marketing.signups_by_source_all_time.value;
check(src.member_invite && src.member_invite.signed_up === 3 && !Object.keys(src).some(k => /jane|bob/.test(k)), "member invite sources folded together (3), no member names");
check(rep.marketing.instagram_followers.value === 812, "Instagram followers from Vesper's growth block");
check(rep.marketing.instagram_reach_and_clicks.kind === "missing", "Instagram reach is named missing");
check(rep.finance.revenue_mrr.value === 0 && rep.finance.revenue_mrr.kind === "verified", "MRR is a verified $0");
check(rep.finance.ai_spend_workers.value.today_usd === 1.4 && rep.finance.ai_spend_workers.value.month_usd === 31.5, "AI spend today/month from the heartbeat");
check(rep.finance.in_app_ai_cost.kind === "estimate" && rep.finance.in_app_ai_cost.value.total_usd === 3.21 && rep.finance.in_app_ai_cost.value.by_feature_30d_usd.food === 2.4, "the app's own AI spend is exported as an estimate, apart from Vesper's");
check(rep.finance.operating_expenses_and_subscriptions.kind === "missing", "operating expenses named missing");
{ const hs = STATE(); hs.bills = [{key: "codex", cents: 2000, every: "month"}, {key: "domain", cents: 2400, every: "year"}]; hs.revenue = {...hs.revenue, failed_charges: 2, week: [2208, 1104]}; hs.week_before = {joined: 4, trained: 8};
  hs.store = {at: iso(10), live: true, version: "1.0", rating: 4.5, ratings: 6, reviews: {week: 1, latest: [{stars: 5, title: "Private title", text: "Private words", at: iso(20)}]}};
  const r = R.build({now: Date.now(), hs, priv: PRIV, tel: TEL, order: ORDER, runs: [], docs: {audit: AUDIT}, merged: {}, loadedAt: {}}), f = r.finance, t = JSON.stringify(r);
  check(f.operating_expenses_and_subscriptions.value.monthly_usd === 22 && f.operating_expenses_and_subscriptions.kind === "reported", "typed bills are exported by the month, a yearly one as a twelfth");
  check(f.failed_charges_30d.value === 2 && f.after_fees_by_week_usd.value.the_7d_before === 11.04, "failed charges and the week before in money");
  check(t.includes("8 trained, 4 joined"), "the week before in members");
  check(/"rating":4.5/.test(t) && !/Private (title|words)/.test(t), "the App Store rating is exported, a review's words never are"); }
check(rep.product.merged_changes_count.value.d30 === 41, "merged changes 7/14/30 from GitHub search");
check(rep.product.recent_releases_14d.value.length === 1 && rep.product.recent_releases_14d.value[0].n === 499, "releases in 14 days: only #499 (the 20-day-old one is left out)");
check(rep.product.features.value.sections.length === 1 && rep.product.features.value.sections[0].items.length === 2, "feature audit condensed (the previews rule section isn't a feature)");
check(rep.operations.approvals_waiting_on_matthew.value === 3, "approvals waiting from the heartbeat (3)");
check(rep.operations.failing_workflows.value.join() === "nightly", "failing workflows use each workflow's latest run only");
check(rep.employees.roster.length === 2 && rep.employees.roster[0].results_7d.ok === 11 && rep.employees.roster[1].results_7d.failed === 3, "worker runs and failures from Vesper's run log");
check(rep.executive_summary.priorities.length === 1 && /Founding 100/.test(rep.executive_summary.priorities[0]), "priorities = open directive items only");
check(rep.executive_summary.concerns_computed.some(c => /nightly/.test(c)) && rep.executive_summary.concerns_computed.some(c => /36%/.test(c)), "concerns computed from verified numbers");
check(rep.meta.sources.every(s => s.status === "fresh"), "every source fresh in the full fixture");
for (const p of PII) check(!md.includes(p) && !js.includes(p), "private value never exported: " + p);
check(!/exams|races|"dev"|agenda/.test(js), "his agenda, exams, races and devices are never read into the report");
check(/\| Signed up \(as of/.test(md) && /## Missing or not yet instrumented/.test(md) && /## Metric definitions/.test(md) && /## Data freshness/.test(md), "Markdown has comparisons, missing list, definitions and freshness");
for (const h of ["Executive summary", "Company context", "Membership", "Engagement", "Marketing", "Employees", "Finance", "Product", "Operations", "Strategy"]) check(md.includes(". " + h), "Markdown section: " + h);
for (const [inp, bad] of [["Emailed Jane about her race", "Jane"], ["Priya said the plan is too hard. Drafted a reply", "Priya"], ["Follow-up for (Marcus) sent", "Marcus"],
  ["Reply from Dana Whitfield logged", "Whitfield"], ["Marcus replied: thanks", "Marcus"]]) check(!R.scrubP(inp).includes(bad) && /\[name\]/.test(R.scrubP(inp)), "name filter removes " + bad + " from \"" + inp + "\"");
check(R.scrubP("Drafted 3 Instagram posts for Friday and queued them in Buffer. Garmin sync fixed") === "Drafted 3 Instagram posts for Friday and queued them in Buffer. Garmin sync fixed", "name filter keeps product, tool and day words");
check(R.scrub("Run on 2026-12-09 at 10:00, 3 posts") ==="Run on 2026-12-09 at 10:00, 3 posts", "scrub keeps dates and plain counts");

// locked: no office, no heartbeat
const lk = R.build({now: Date.now(), hs: null, priv: null, tel: null, order: [], runs: [], docs: {audit: null}, merged: null, loadedAt: {}});
check(lk.meta.sources.filter(s => s.status === "unavailable").length === 6, "locked HQ: all six sources say unavailable");
check(lk.membership.real_members.kind === "missing" && lk.employees.roster.kind === "missing", "locked HQ: numbers are missing, never invented");
check(!/NaN|undefined/.test(R.markdown(lk)) && !/NaN|undefined/.test(md), "no NaN or undefined in either Markdown");

// ---------- 2. in HQ (browser) ----------
const KEYB = crypto.randomBytes(32), KEY = KEYB.toString("base64url"), BOX = crypto.createHash("sha256").update("mileset-hq-box-v1:" + KEY).digest("hex");
const seal = (obj, aad) => { const iv = crypto.randomBytes(12), c = crypto.createCipheriv("aes-256-gcm", KEYB, iv); c.setAAD(Buffer.from(aad));
  const ct = Buffer.concat([c.update(JSON.stringify(obj)), c.final(), c.getAuthTag()]); return {iv: iv.toString("base64url"), ct: ct.toString("base64url")}; };
const PUB = {v: 1, t: iso(1), ok: true, r: [["growth-sprint", "w", iso(20), iso(-40), 3]], tl: []};
let srvUrl = null;
function serve(){ if (srvUrl) return srvUrl;
  const TYPES = {html: "text/html", js: "text/javascript", json: "application/json", png: "image/png", css: "text/css", webmanifest: "application/manifest+json"};
  const srv = http.createServer((q, r) => { const f = here("../") + decodeURIComponent(new URL(q.url, "http://x").pathname).replace(/^\/+/, "").replace(/\/$/, "/index.html");
    if (f.includes("..") || !fs.existsSync(f) || fs.statSync(f).isDirectory()){ r.writeHead(404); return r.end(); }
    r.writeHead(200, {"Content-Type": TYPES[f.split(".").pop()] || "application/octet-stream"}); fs.createReadStream(f).pipe(r); });
  return srvUrl = new Promise(k => srv.listen(0, "127.0.0.1", () => k(`http://127.0.0.1:${srv.address().port}`))); }
async function run(name, ctxOpt){
  const browser = await chromium.launch(process.env.CHROME ? {executablePath: process.env.CHROME} : {}), bc = await browser.newContext({...ctxOpt, acceptDownloads: true}), page = await bc.newPage(), cErr = [];
  page.on("console", m => { if (m.type() === "error" && !/favicon|404|ERR_FAILED/.test(m.text())) cErr.push(m.text()); }); page.on("pageerror", e => cErr.push(String(e)));
  const json = (route, obj, status = 200) => route.fulfill({status, contentType: "application/json", headers: {"access-control-allow-origin": "*"}, body: JSON.stringify(obj)});
  await bc.route(/^https:\/\//, async route => { const q = route.request(), u = q.url();
    if (/\/api\/hq-state\?box=/.test(u)) return new URL(u).searchParams.get("box") === BOX ? json(route, {...STATE(), vesper: {relay_last_seen: iso(1), office_at: iso(2), tel: {id: 3, at: iso(1), ...seal(TEL, "mileset-hq-tel-v1")}, state: {id: 8, at: iso(2), ...seal(PRIV, "mileset-hq-v1")}}, github: {ok: true, pulls: ORDER, runs: []}}) : json(route, {error: "no"}, 404);
    if (/search\/issues/.test(u)){ const d = (u.match(/merged:%3E=([\d-]+)|merged:>=([\d-]+)/) || [])[1] || ""; const n = (Date.now() - Date.parse(d)) / 864e5; return json(route, {total_count: n < 10 ? 12 : n < 20 ? 20 : 41}); }
    if (/feature-audit\.md/.test(u)) return route.fulfill({status: 200, contentType: "text/plain", headers: {"access-control-allow-origin": "*"}, body: AUDIT});
    if (/hq-data\/hq\.json|contents\/hq\.json/.test(u)) return json(route, PUB);
    if (/hq-full\.json/.test(u)) return json(route, {v: 1, ...seal(PRIV, "mileset-hq-v1")});
    if (/\/pulls\?/.test(u)) return json(route, []);
    if (/check-runs/.test(u)) return json(route, {check_runs: []});
    if (/actions\/runs/.test(u)) return json(route, {workflow_runs: []});
    if (/\/api\/founding/.test(u)) return json(route, {left: 53, max: 100, members: 50});
    if (/\/api\/me$/.test(u)) return json(route, {error: "no"}, 401);
    if (/\/api\/hq\/tel\//.test(u)) return json(route, {tel: {id: 3, ...seal(TEL, "mileset-hq-tel-v1")}, now: new Date().toISOString()});
    if (/\/api\/hq\/box\//.test(u)) return q.method() === "POST" ? json(route, {id: 1}, 201) : json(route, {rows: []});
    return route.fulfill({status: 404, body: ""}); });
  const BASE = (await serve()) + "/hq/", T = w => name + ": " + w;
  await page.goto(BASE + "#k=" + KEY); await page.reload();
  await page.click("#behind").catch(() => {});                 // Dec 31: AI report opens from Behind the scenes
  if (!(await page.waitForSelector("#t-system [data-report]", {timeout: 9000}).catch(() => null))){
    check(false, T("AI report button visible (" + JSON.stringify(await page.evaluate(() => { const b = document.getElementById("rp-btn"), t = document.querySelector("#bar .top");
      return {btn: !!b, rect: b && b.getBoundingClientRect().toJSON(), top: t && getComputedStyle(t).display, report: typeof window.HQReport, hq: typeof window.HQ}; })) + "; " + cErr.slice(0, 3).join(" | ") + ")"));
    await browser.close(); return; }
  await page.waitForFunction(() => window.HQ && HQ.S.hs && HQ.S.priv, null, {timeout: 9000}).catch(() => {});
  await page.click("#t-system [data-report]"); await page.waitForSelector("#rp:not([hidden])");
  await page.waitForFunction(() => { const b = document.querySelector('#rp [data-rp="json"]'); return b && !b.disabled; }, null, {timeout: 15000}).catch(() => {});
  const txt = await page.innerText("#rp");
  check(/Copy AI report/.test(txt) && /Download Markdown/.test(txt) && /Download JSON/.test(txt), T("sheet shows Copy, Download Markdown and Download JSON"));
  check(/Generated/.test(txt) && /Data freshness/i.test(txt) && /Not available/i.test(txt), T("sheet shows the time, data freshness and what's not available"));
  check(!/unavailable/.test(txt.split(/Not available/i)[0]), T("every source loaded (none unavailable)"));
  const [dl] = await Promise.all([page.waitForEvent("download"), page.click('#rp [data-rp="json"]')]);
  const got = JSON.parse(fs.readFileSync(await dl.path(), "utf8"));
  check(/^mileset-ai-report-.*\.json$/.test(dl.suggestedFilename()), T("JSON file name"));
  check(got.membership.real_members.value === 50 && got.engagement.weekly_active_trained_7d.value === 9 && got.finance.ai_spend_workers.value.today_usd === 1.4 && got.operations.approvals_waiting_on_matthew.value === 3,
    T("downloaded JSON numbers match the live sources (members 50, trained 7d 9, spend $1.40, 3 approvals)"));
  check(got.employees.roster.length === 2 && got.product.merged_changes_count.value.d7 === 12, T("JSON carries the workers (from the sealed office) and GitHub counts"));
  const raw = JSON.stringify(got); for (const p of PII) check(!raw.includes(p), T("downloaded JSON has no " + p));
  const [dm] = await Promise.all([page.waitForEvent("download"), page.click('#rp [data-rp="md"]')]);
  const mdT = fs.readFileSync(await dm.path(), "utf8"); check(/^# Mileset AI business report/.test(mdT) && /\.md$/.test(dm.suggestedFilename()), T("Markdown download"));
  check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), T("no sideways scroll"));
  if (SHOTS) await page.screenshot({path: `${SHOTS}/report-${name}.png`});
  await page.click("#rp .rp-x"); check(await page.locator("#rp").isHidden(), T("sheet closes"));
  check(!cErr.length, T("no console errors" + (cErr.length ? ": " + cErr.slice(0, 3).join(" | ") : "")));
  await browser.close(); }
const PHONE = {viewport: {width: 390, height: 844}, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"};
if (!process.env.NO_BROWSER){ await run("phone", PHONE); await run("desktop", {viewport: {width: 1366, height: 900}}); }
console.log(ok.length + " passed, " + errs.length + " failed");
if (errs.length){ console.log("FAILED:\n- " + errs.join("\n- ")); process.exit(1); }
console.log("HQ AI report OK: numbers match their sources, missing data named, no private data, phone + desktop");
process.exit(0);
