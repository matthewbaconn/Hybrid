// HQ Redesign B layout & screenshot suite: node tests/hq_b_layout.mjs
// Verifies all six tabs, Behind the scenes and every page behind a link at 1440x900 (desktop) and 390x844 (phone):
// - Phone uses a bottom tab bar and stacked rows instead of tables
// - Text never under 12px on every page
// - Full Approvals queue with description, preview pictures, Approve and Decline
// - Zero horizontal overflow or clipped cards
// - Working row buttons (Open, Reply, Retry)
// - Saves a picture of every section when SHOTS=<folder> is set (made-up numbers only)
import { chromium } from "playwright";
import { fileURLToPath } from "node:url";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import { testKdf } from "./hq_pc.mjs";

const here = p => fileURLToPath(new URL(p, import.meta.url));
const SHOT_DIR = process.env.SHOTS ? path.resolve(process.env.SHOTS) : fs.mkdtempSync(path.join(os.tmpdir(), "hq-shots-"));
fs.mkdirSync(SHOT_DIR, {recursive: true});

const errs = [], ok = [], check = (c, what) => { (c ? ok : errs).push(what); if (!c) console.log("FAIL " + what); };
const KEYB = crypto.randomBytes(32), KEY = KEYB.toString("base64url");
const KDF = testKdf();
const jpg = f => "data:image/jpeg;base64," + fs.readFileSync(here(f)).toString("base64");
const PV = {mobile: jpg("fixtures/hq-preview-phone.jpg"), desktop: jpg("fixtures/hq-preview-desktop.jpg")};   // the app with a made-up member
const seal = (obj, aad) => {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv("aes-256-gcm", KEYB, iv);
  c.setAAD(Buffer.from(aad));
  const ct = Buffer.concat([c.update(JSON.stringify(obj)), c.final(), c.getAuthTag()]);
  return {iv: iv.toString("base64url"), ct: ct.toString("base64url")};
};
const open = (env, aad) => {
  const b = Buffer.from(env.ct, "base64url"), d = crypto.createDecipheriv("aes-256-gcm", KEYB, Buffer.from(env.iv, "base64url"));
  d.setAAD(Buffer.from(aad)); d.setAuthTag(b.subarray(b.length - 16));
  return JSON.parse(Buffer.concat([d.update(b.subarray(0, b.length - 16)), d.final()]).toString());
};
const dayAgo = n => { const d = new Date(); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10); };
const iso = m => new Date(Date.now() - m * 60000).toISOString().slice(0, 19) + "Z";
const now = () => Date.now() / 1000;

// "back": pages behind a link; they have a way back instead of a tab
const TABS = [
  {tab: "overview", file: "01-home", subs: ["overview", "launch"], back: ["incidents"]},
  {tab: "approvals", file: "02-approvals", subs: ["queue"], back: []},
  {tab: "money", file: "03-money", subs: ["main"], back: ["follow", "bills"]},
  {tab: "members", file: "04-members", subs: ["all"], back: ["people", "problems"]},
  {tab: "app", file: "05-app", subs: ["main"], back: ["checks", "ai", "shipped"]},
  {tab: "growth", file: "06-growth", subs: ["main"], back: ["sources", "emails", "creators", "social", "search", "ads"]},
  {tab: "system", file: "07-behind-the-scenes", subs: ["main"], back: ["agents", "workers", "usage", "devices", "keys", "budgets", "missing", "logs"]}
];

const LAUNCH = {now: new Date().toISOString(), db_ms: 9, cron_last_ok: new Date(Date.now() - 5 * 60e3).toISOString(), people: {signups: 3, hour: 1, plan: 3, workout: 2, iphone: 2, web: 1, sources: {ig_bio: 2, direct: 1}, yesterday: {by_now: 2, whole: 4}},
  money: {trials: {n: 1, iphone: 1, web: 0}, paid: {n: 0, cents: 0, refunds: 0, iphone: 0, web: 0}, no_pro: 0, checked: new Date().toISOString()},
  health: {server_errors: 0, server_errors_hour: 0, door_errors: 0, door_slow: 0, slow: 0, routes: [], app_errors_web: 0, app_errors_iphone: 0, iphone_errors_on: true, refused: {signup: {}, login: {}}, links: {}, links_ok: 4, mail_failed: 0, welcome_ok: 3, push_failed: 0, db_busy: 0}, ai: {today_usd: 0.31, cap_usd: 10, stopped: {cap: 0, person: 0, busy: 0}}};
function makeFixtures(){
  const hist = [];
  [[9, 4, 3], [10, 5, 3], [10, 5, 4], [12, 6, 4], [13, 7, 5], [13, 7, 6], [15, 8, 6], [16, 9, 7], [18, 11, 8], [19, 12, 9], [19, 13, 10], [21, 14, 10], [23, 15, 11], [24, 16, 12]].forEach((h, k) => hist.push([dayAgo(13 - k), ...h, 2]));   // sums to the totals below
  const visDays = [];
  for (let i = 13; i >= 0; i--) visDays.push([dayAgo(i), 25 + (i % 7) * 5, 8 + (i % 3) * 2]);
  // made-up revenue for the pictures and layout only; REV=0 shows HQ before anyone has paid
  const REV0 = {any: false, charging: false, charging_from: "2027-01-01T05:00:00.000Z", week: [0, 0], failed_charges: 0, cancelled_month: 0, month: "2026-12", mrr_cents: 0, paying: 0, trials: {running: 0, finished: 0, became_paid: 0}, founding_charged: 0, other_currency: 0, test_left_out: 0, pro_check: {stripe_checked: new Date(Date.now() - 6e5).toISOString(), missing: 0, extra: 0}};
  const REV1 = {any: true, charging: true, charging_from: "2027-01-01T05:00:00.000Z", week: [9120, 7410], failed_charges: 1, month: "2027-02", mrr_cents: 22117, mrr_apple_cents: 17554, mrr_web_cents: 4563, paying: 19, paying_apple: 15, paying_web: 4, paying_yearly: 2, new_month: 8, cancelled_month: 2, leaving: 1,
    trials: {running: 6, finished: 21, became_paid: 12}, this_month: {gross_cents: 30082, refunds_cents: 1299, fees_cents: 2998, net_cents: 25785, apple_net_cents: 14354, web_net_cents: 11431}, all_time: {net_cents: 46312}, apple_fee_pct: 15, other_currency: 1, founding_charged: 0, test_left_out: 3, pro_check: {stripe_checked: new Date(Date.now() - 6e5).toISOString(), missing: 1, extra: 2}};
  const HS = {
    revenue: process.env.REV === "0" ? REV0 : REV1,
    app_ai: {since: dayAgo(9), today_usd: 0.31, cap_usd: 10, month: process.env.REV === "0" ? "2026-12" : "2027-02", month_usd: 4.1, total_usd: 9.6, calls: 900, days: Array.from({length: 10}, (_, i) => [dayAgo(9 - i), 0.2 + i / 50, 40]), features: [["food", 3.1, 700], ["ask", 1, 200]]},
    founding: {claimed: 24, max: 100, left: 76, ends: "2027-01-01"},
    activation: {signed_up: 24, with_plan: 16, first_workout: 12, first_meal: null, within_72h: {trained: 8, eligible: 12}},
    signups: {d7: 6}, training: {trained_7d: 11, workouts_7d: 29},
    retention: {week2: 4, eligible: 10}, stalled_72h: {total: 5}, week_before: {joined: 4, trained: 8}, problems: {waiting: 2},
    bills: [{key: "server", cents: 1200, every: "month"}, {key: "domain", cents: 2400, every: "year"}], store: {at: iso(40), live: true, version: "1.0", rating: 4.8, ratings: 6, reviews: {week: 1, latest: [{stars: 5, title: "Test title", text: "Made-up review for the test.", at: iso(900)}]}},
    active_today: {day: dayAgo(0), hm: "13:10", members: 24, active: 7, opened: 6, trained: 3, food: 4, foods: 11, checkin: 2, coach: 1, joined: 1, synced_only: 1, opened_7d: 14, opened_30d: 22, yesterday: {day: dayAgo(1), hm: "13:10", active: 5, opened: 5, trained: 2, food: 3}, days: []},
    guest_steps_7d: 34, visits: {site_7d: 410, app_7d: 96, days: visDays, real_visitors_7d: 77, visitor_days: Array.from({length: 14}, (_, i) => [dayAgo(13 - i), 8 + i % 5])},
    history: hist,
    sources: {ig_bio: {signed_up: 11, trained: 7, w2_7d: 4}, meta_intro: {signed_up: 7, trained: 3, w2_7d: 2}, direct: {signed_up: 6, trained: 2, w2_7d: 1}},
    creators: [{code: "maya", name: "Maya Test", visits: 48, signed_up: 9, started: 6, active: true}],
    meta_pixel: {website_on: true, server_on: true, server: {sent_24h: 3, sent_7d: 12, failed_7d: 0}, meta_d7: {PageView: 412, CompleteRegistration: 12}},
    server: {cron_last_ok: iso(25), events_24h: [{kind: "garmin_push", ok: 14, failed: 1}, {kind: "emails", ok: 9, failed: 0}, {kind: "weekly", ok: 24, failed: 0}]}
  };
  const desks = {
    worker: {id: "worker", s: "w", last: iso(4), next: iso(-56), runs: 10, min: 145, sum: "Ship gate checking open PRs"},
    "growth-sprint": {id: "growth-sprint", s: "x", last: iso(95), next: iso(-20), runs: 2, min: 18, sum: "Stalled on outreach draft"},
    instagram: {id: "instagram", s: "i", last: iso(180), next: iso(-120), runs: 1, min: 12, sum: "Queued daily reel"}
  };
  const sc = {cards: [
    {key: "social", name: "Organic social", verdict: "up", num: "7 sign-ups, 3 first workouts", kpi: {kpi: "Daily IG reels + captions", rate_pct: 70, target_pct: 80}},
    {key: "retention", name: "Retention", value: 11, of: 24, verdict: "flat", kpi: {value: 11, of: 24, rate_pct: 46, target_pct: 60}}
  ], retired: [], ai_today: 0.42, ai_limit: 5, slots: ["08:30", "14:00"]};
  const PRIV = {v: 1, t: iso(1), d: Object.values(desks), f: [[iso(20), "worker", "ok", "Ship gate checked PR #721"], [iso(70), "growth-sprint", "failed", "Outreach worker timed out"]], a: [], money: {today: 1.45, today_cap: 5},
    // the real row Vesper sends: id, severity, state, dept, owner, title, evidence, opened, due, pr, escalation, regressions, last note, closed
    inc: {rows: [["inc-strava", "high", "fixing", "Engineering", "worker", "Strava workouts are arriving late", "14 minutes behind at 2:10 PM", iso(45), iso(-600), "https://github.com/matthewbaconn/Hybrid/pull/722", 0, 0, "Fix is in review", ""]]}, x: {exps: [["E12", "running", "Test Founding 100 onboarding card", "", "2026-12-28"]]},
    hq2: {mode: "normal", duet: {t: iso(10), n24: 12}, scorecard: sc, dev: {stark: {ts: iso(3), ok: true, busy: false}, mac: {ts: iso(2000), ok: true}},
      ads: {ready: true, today: 1.27, cap: 5, pause_at: 10, spend_total: 28.5, clicks_total: 155, signups_total: 3, last_sync: {at: iso(15), ok: true}, outside: [],
        card: {mode: "live", at: iso(15), campaigns: [{id: "c1", name: "Mileset Intro Reel", status: "active", daily_cap: 5, src: ["meta_intro"], signups: 3, cps: 8.68, today: {spend: 1.27, impressions: 140, reach: 130, link_clicks: 12, cpc: 0.11, ctr: 8.5, cpm: 9.07, freq: 1.07}, d7: {spend: 24, impressions: 2100, reach: 1800, link_clicks: 120, cpc: 0.2, ctr: 5.7, cpm: 11.4, freq: 1.16}, life: {spend: 26.04, impressions: 2300, reach: 1900, link_clicks: 146, cpc: 0.18, ctr: 6.3, cpm: 11.3, freq: 1.2}, ads: []}]}},
      appstore: {at: iso(30), items: [{id: "as1", area: "Build", text: "TestFlight build uploaded", status: "verified", proof: "Build 1.0.4"}, {id: "as2", area: "Privacy", text: "Submit App Store review", status: "pending", his: true}]}}};
  const items = [
    {id: "golive:720", kind: "golive", n: 720, sha: "sha720", title: "Rest-day recovery card on Today", st: "waiting", at: now() - 400, url: "https://github.com/matthewbaconn/Hybrid/pull/720", sign: "golive:720|sha720",
     details: "Shows a calm rest-day recovery card with hydration and stretch tips. To undo it, say undo 720.", shots: ["mobile", "desktop"]},
    {id: "install:721", kind: "install", n: 721, sha: "sha721", title: "Vesper Retry router upgrade", st: "waiting", at: now() - 300, url: "https://github.com/matthewbaconn/Hybrid/pull/721", sign: "install:721|sha721"}
  ];
  return {HS, desks, sc, PRIV, items};
}

async function runViewport(name, ctxOpt, prefix){
  const browser = await chromium.launch(process.env.CHROME ? {executablePath: process.env.CHROME} : {});
  const ctx = await browser.newContext(ctxOpt);
  const page = await ctx.newPage(); page.setDefaultTimeout(8000);
  const cErr = [], box = [], {HS, PRIV, items} = makeFixtures();
  const srch = {t: dayAgo(0), src: "Google Search Console", sites: [{key: "milesetapp.com", kind: "Website", tracked: true, pos: 14, impr: 210, clicks: 18, ctr: 0.085, wk: {impr: [110, 90], clicks: [10, 8], pos: [14, 16]}, days: [[dayAgo(2), 4, 40, 15], [dayAgo(1), 6, 70, 14]], queries: [["hybrid training plan", 11, 80, 7, "/"]]}], ideas: [], tried: []};
  const soc = {at: iso(30), every_h: 6, ig: {ok: true, user: "milesetapp", count: 21, followers: 142, d7: {views: 920, reach: 610, interactions: 44, taps: 18}, posts: [{kind: "Reel", cap: "Hybrid taper week explained", t: dayAgo(1), reach: 310, views: 480, likes: 24, comments: 3, url: "https://www.instagram.com/reel/test"}]}, fb: {ok: true, name: "Mileset", followers: 31, d7: {views: 110, engaged: 12}, posts: []}, tt: {why: "Not linked"}};
  const officePayload = {...PRIV, soc, srch, use: {days: [dayAgo(1), dayAgo(0)], roles: {worker: [[8, 90], [10, 145]]}, duet: {days: [8, 12], full: 0}}};
  const threads = [{id: "th1", s: "Run club Founding 100 promo", who: "Maya Coach", dom: "endurance.test", st: "replied", turn: true, ts: now() - 60, snip: "Happy to share with our Saturday run!", msgs: [{k: "us", ts: now() - 180, t: "Hey Maya!"}, {k: "them", by: "Maya", ts: now() - 60, t: "Happy to share with our Saturday run!"}]}];
  const say = (c, st, extra) => box.push({id: box.length + 101, d: "out", cid: c.command_id + ":" + box.length, ...seal({command_id: c.command_id, status: st, ...extra}, "mileset-hq-ack-v1")});
  page.on("console", m => { if (m.type() === "error" && !/favicon|404|ERR_FAILED/.test(m.text())) cErr.push(m.text()); });
  page.on("pageerror", e => cErr.push(String(e)));

  const json = (route, obj, status = 200) => route.fulfill({status, contentType: "application/json", headers: {"access-control-allow-origin": "*"}, body: JSON.stringify(obj)});
  await ctx.route(/^https:\/\//, async route => {
    const q = route.request(), u = q.url();
    if (/\/api\/hq-state/.test(u)) return json(route, HS);
    if (/\/api\/hq\/launch/.test(u)) return json(route, LAUNCH);
    if (/hq-data\/hq\.json|contents\/hq\.json/.test(u)) return json(route, {v: 1, t: iso(1), ok: true, r: Object.values(PRIV.d), tl: [[iso(15), "worker", 1]]});
    if (/hq-full\.json/.test(u)) return json(route, {v: 1, ...seal(officePayload, "mileset-hq-v1")});
    if (/\/pulls\?/.test(u)) return json(route, [
      {number: 720, title: "Rest-day recovery card on Today", html_url: "https://github.com/matthewbaconn/Hybrid/pull/720", head: {ref: "claude/720", sha: "sha720"}, draft: false, state: "open", created_at: iso(100), body: "NEEDS MATTHEW: recovery"},
      {number: 721, title: "Vesper Retry router upgrade", html_url: "https://github.com/matthewbaconn/Hybrid/pull/721", head: {ref: "claude/721", sha: "sha721"}, draft: false, state: "open", created_at: iso(90), body: "NEEDS MATTHEW: retry"}
    ]);
    if (/check-runs/.test(u)) return json(route, {check_runs: [{name: "Ship Gate Guard", status: "completed", conclusion: "success"}]});
    if (/actions\/runs/.test(u)) return json(route, {workflow_runs: [{id: 501, name: "HQ check", status: "completed", conclusion: "failure", created_at: iso(30), html_url: "https://github.com/matthewbaconn/Hybrid/actions/runs/501"}]});
    if (/\/api\/hq\/tel\//.test(u)) return json(route, {tel: {id: 1, ...seal({at: Math.round(now()) - 10, can: ["reply", "retry"], tasks: [{id: "t-41", title: "Add the carb counter test", st: "failed", at: now() - 5400}], spend: {today: 1.45, cap: 5, month: 12.4, month_cap: 17, paused: false}, pc_kdf: KDF,
      apv: {v: 1, waiting: items.length, passcode: true, w: items}}, "mileset-hq-tel-v1")}, now: new Date().toISOString()});
    if (/\/api\/hq\/box\//.test(u)){
      if (q.method() === "OPTIONS") return route.fulfill({status: 204, headers: {"access-control-allow-origin": "*", "access-control-allow-headers": "content-type"}});
      if (q.method() === "POST"){
        const b = JSON.parse(q.postData()), c = open(b, "mileset-hq-cmd-v1");
        if (c.t === "read" && c.q === "approvals") say(c, "completed", {result: {title: "Approvals", lines: [], items, passcode: {set: true, locked_until: 0, kdf: KDF}, inbox: [{id: "n1", at: now() - 60, text: "2 PRs ready for review.", urgent: false}]}});
        else if (c.t === "read" && c.q === "preview") say(c, "completed", {result: {img: c.v === "desktop" ? PV.desktop : PV.mobile, v: c.v}});
        else if (c.t === "read" && c.q === "mail") say(c, "completed", {result: {synced: now() - 30, counts: {replied: 1}, turn: 1, rows: threads}});
        else if (c.t === "read") say(c, "completed", {result: {fin: {burn: 21.4, run30: 21.4, days: Array.from({length: 30}, (_, k) => [dayAgo(29 - k), k === 29 ? 1.45 : +(0.35 + ((k * 7) % 11) / 10).toFixed(2)]), by_job: {worker: 12.1}}}});
        else say(c, "completed", {say: "OK"});
        return json(route, {id: box.length}, 201);
      }
      const since = +new URL(u).searchParams.get("since") || 0;
      return json(route, {rows: box.filter(r => r.id > since)});
    }
    return route.fulfill({status: 404, body: ""});
  });

  const BASE = (await serve()) + "/hq/", T = m => `${name}: ${m}`;
  await page.goto(BASE + "#k=" + KEY);
  await page.waitForFunction(() => HQ.S.hs && HQ.v2 && HQ.v2.approvals() && HQ.v2.approvals().items.length > 0, null, {timeout: 12000});
  await page.waitForTimeout(400);

  // Verify phone bottom tab bar & desktop sidebar geometry
  const navGeo = await page.evaluate(ph => {
    const sb = document.querySelector(".sidebar"), nav = document.querySelector("#tabs"), btns = [...nav.querySelectorAll("button")];
    const nr = nav.getBoundingClientRect(), sr = sb.getBoundingClientRect();
    if (ph) return {
      ok: sr.top > innerHeight * 0.7 && sr.bottom <= innerHeight + 2 && nav.scrollWidth <= nav.clientWidth + 1 && btns.every(b => b.getBoundingClientRect().right <= innerWidth + 1 && Math.abs(b.getBoundingClientRect().top - btns[0].getBoundingClientRect().top) < 3),
      say: `bottom=${Math.round(sr.top)}..${Math.round(sr.bottom)}/${innerHeight}, nav=${nav.clientWidth}/${nav.scrollWidth}`
    };
    return {
      ok: sr.left <= 2 && sr.width >= 200 && sr.height >= innerHeight - 2 && btns.every((b, i) => i === 0 || b.getBoundingClientRect().top >= btns[i - 1].getBoundingClientRect().bottom - 2),
      say: `sidebar=${Math.round(sr.width)}x${Math.round(sr.height)}`
    };
  }, /phone/.test(name));
  check(navGeo.ok, T((/phone/.test(name) ? "Bottom tab bar fits cleanly" : "Desktop sidebar fits cleanly") + ` (${navGeo.say})`));

  for (const spec of TABS){
    await page.click(spec.tab === "system" ? "#behind" : `#tabs [data-tab="${spec.tab}"]`);
    if (spec.tab === "approvals") await page.waitForFunction(() => {
      const imgs = [...document.querySelectorAll("#t-approvals [data-apid='golive:720'] .shots img")];
      return imgs.length === 2 && imgs.every(i => i.complete && i.naturalWidth > 0);
    }, null, {timeout: 12000}).catch(() => {});
    if (spec.tab === "overview") await page.waitForSelector("#hneeds [data-mail]", {timeout: 15000});
    await page.waitForTimeout(350);
    if (prefix && process.env.REV !== "0") await page.screenshot({path: path.join(prefix === "light" ? os.tmpdir() : SHOT_DIR, `${prefix}-${spec.file}.png`), fullPage: false});
    if (prefix === "light") check(await page.evaluate(() => getComputedStyle(document.body).backgroundColor === "rgb(12, 13, 16)" && getComputedStyle(document.documentElement).colorScheme === "dark"), T(`${spec.tab}: HQ stays dark when the phone is in light mode`));

    if (spec.tab === "approvals"){
      const apInfo = await page.evaluate(() => {
        const card = document.querySelector("#t-approvals [data-apid='golive:720']");
        if (!card) return {ok: false, why: "no card"};
        const imgs = [...card.querySelectorAll(".shots img")];
        const hasDesc = /rest-day recovery card/i.test(card.innerText);
        const hasBtns = !!card.querySelector("[data-apyes]") && !!card.querySelector("[data-apno]");
        const imgOk = imgs.length === 2 && imgs.every(i => i.complete && i.naturalWidth > 0);
        return {ok: imgOk && hasDesc && hasBtns, why: `imgs=${imgs.length}(${imgs.map(i => i.naturalWidth).join(",")}) desc=${hasDesc} btns=${hasBtns}`};
      });
      check(apInfo.ok, T(`Approvals queue shows description, both preview pictures, Approve and Decline (${apInfo.why})`));
    }

    for (const sub of [...spec.subs, ...spec.back]){
      const hid = spec.back.includes(sub);
      if (spec.subs.length > 1 && !hid){ const sb = page.locator(`#subtabBar [data-subtab="${sub}"]`); check((await sb.count()) === 1, T(`${spec.tab} -> ${sub} has its own tab`)); await sb.click(); }
      else await page.evaluate(([t, u]) => HQ.v2.setTab(t, u), [spec.tab, sub]);
      await page.waitForTimeout(220);
      check((await page.locator("#subtabBar [data-back]").count()) === (hid ? 1 : 0), T(`${spec.tab}/${sub}: ${hid ? "has a way back" : "needs no way back"}`));
      if (prefix && process.env.SHOTS) await page.screenshot({path: path.join(SHOT_DIR, `${prefix}-${spec.file}-${sub}${process.env.REV === "0" ? "-before-anyone-pays" : ""}.png`), fullPage: true});
      const words = await page.innerText(`#t-${spec.tab}`); check(words.trim().length > 20 && !/NaN|undefined|\bnull\b|\[object/.test(words), T(`${spec.tab}/${sub}: says something, and nothing broken (${(words.match(/.{0,30}(NaN|undefined|\bnull\b|\[object).{0,20}/) || [""])[0]})`));
      if (spec.tab === "money" && sub === "main") check(process.env.REV === "0" ? /Nobody has paid yet/.test(words) && /last compared with Stripe/.test(words) && /Everyone who paid has Pro/.test(words) && /start January 1/.test(words) && /\$0\.00/.test(words)
        : /\$221\.17/.test(words) && /1 person paid or started a trial and doesn't have Pro/.test(words) && /2 people still have Pro/.test(words) && /12 of 21/.test(words) && /\$300\.82\s+Real/.test(words) && /−\$12\.99\s+Real/.test(words) && /−\$29\.98\s+Estimate/.test(words) && /\$257\.85/.test(words) && /1 member pays in another currency/.test(words)
          && /−\$4\.10\s+Estimate/.test(words) && /−\$12\.40\s+Estimate/.test(words) && /−\$12\.00\s+You typed it/.test(words) && /−\$2\.00\s+You typed it/.test(words) && /\$227\.35/.test(words) && /1 charge failed/.test(words), T("Money: every line labelled, and the totals add up: " + words.replace(/\s+/g, " ").slice(0, 900)));
      const layout = await page.evaluate(ph => {
        const docSw = document.documentElement.scrollWidth, iw = window.innerWidth;
        const mainClips = [...document.querySelectorAll("main section:not([hidden]) .card, main section:not([hidden]) .hsec, main section:not([hidden]) .kpi-strip, main section:not([hidden]) .mrow, main section:not([hidden]) .beat, #bar button")]
          .filter(el => el.getBoundingClientRect().width > 0 && el.getBoundingClientRect().right > iw + 2)
          .map(el => el.id || el.className);
        const smallText = [];
        for (const el of document.querySelectorAll("body *")){
          if (el.closest("[hidden], svg, .sr-only")) continue;
          const r = el.getBoundingClientRect();
          if (r.width <= 0 || r.height <= 0) continue;
          const hasDirectText = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim().length > 0);
          if (!hasDirectText) continue;
          const cs = getComputedStyle(el);
          if (cs.visibility === "hidden" || cs.display === "none") continue;
          const fs = parseFloat(cs.fontSize);
          if (fs < 11.99) smallText.push(`${el.tagName}.${el.className}:${fs}px("${el.textContent.trim().slice(0, 20)}")`);
        }
        const stackedOk = !ph || [...document.querySelectorAll("main section:not([hidden]) .table-wrap")].every(tw => {
          const th = tw.querySelector("thead");
          const tr = tw.querySelector("tbody tr");
          return (!th || getComputedStyle(th).display === "none") && (!tr || getComputedStyle(tr).display === "grid");
        });
        return {overflow: docSw > iw + 1, docSw, iw, mainClips, smallText, stackedOk};
      }, /phone/.test(name));
      check(!layout.overflow && !layout.mainClips.length, T(`${spec.tab}/${sub}: zero horizontal overflow (${layout.docSw}/${layout.iw}, clips: ${layout.mainClips.join(",")})`));
      check(!layout.smallText.length, T(`${spec.tab}/${sub}: all visible text >= 12px` + (layout.smallText.length ? " (" + layout.smallText.slice(0, 4).join(", ") + ")" : "")));
      if (/phone/.test(name)) check(layout.stackedOk, T(`${spec.tab}/${sub}: tables stack as rows on phone`));
    }

  }

  // Every button and link in every section does something: it changes the page, opens a real address or sends a command.
  if (name === "desktop") for (const spec of TABS) for (const sub of [...spec.subs, ...spec.back]){
    const go = async () => { await page.evaluate(([t, u]) => { for (const x of document.querySelectorAll("#mi-sheet [data-mi-close], #lb-sheet [data-lb-close], [data-ao-exit]")) x.click(); const rp = document.getElementById("rp"); if (rp) rp.hidden = true; HQ.v2.setTab(t, u); }, [spec.tab, sub]); await page.waitForTimeout(60); };
    await go(); const n = await page.locator(`#t-${spec.tab} button:visible, #t-${spec.tab} summary:visible, #t-${spec.tab} a:visible`).count(), dead = [];
    for (let i = 0; i < n; i++){ await go();
      const what = await page.evaluate(async ([t, i]) => { const L = [...document.querySelectorAll(`#t-${t} button, #t-${t} summary, #t-${t} a`)].filter(x => x.getClientRects().length), b = L[i]; if (!b || b.disabled) return "";
        const lab = b.textContent.trim().slice(0, 30) || b.getAttribute("aria-label") || b.className;
        if (b.tagName === "A") return /^https:\/\//.test(b.href) ? "" : lab;
        if (b.getAttribute("aria-pressed") === "true" || b.closest(".ao-stage")) return "";   // already the chosen one; the office picture draws on a canvas (tests/hq_office.mjs covers it)
        let hit = 0; const ob = new MutationObserver(() => hit++); ob.observe(document.body, {subtree: true, childList: true, attributes: true, characterData: true});
        b.click(); await new Promise(k => setTimeout(k, 90)); ob.disconnect(); return hit ? "" : lab; }, [spec.tab, i]);
      if (what) dead.push(what); }
    check(!dead.length, T(`${spec.tab}/${sub}: every button does something (${n} checked${dead.length ? ", dead: " + dead.join(" | ") : ""})`)); }
  if (name === "desktop"){ await page.evaluate(() => { localStorage.removeItem("hq-retry-at"); }); await page.reload(); await page.waitForFunction(() => HQ.S.hs && HQ.v2.approvals() && HQ.v2.can("retry")); }

  // Test interactive buttons across sections
  await page.click("#tabs [data-tab='overview']");
  await page.waitForSelector("#hneeds [data-mail]", {timeout: 15000});
  await page.click("#hneeds [data-mail]");
  await page.waitForSelector("#mi-sheet:not([hidden])");
  check((await page.locator("#mi-sheet [data-mi-reply-input], #mi-sheet [data-mi-open]").count()) >= 1, T("Home Reply button opens Mail Desk"));
  await page.click("#mi-sheet [data-mi-close]");

  await page.click("#tabs [data-tab='approvals']");
  await page.waitForSelector("#t-approvals a[href*='/pull/']");
  check(/^https:\/\/github\.com\/matthewbaconn\/(Hybrid|vesper-relay)\/pull\/\d+$/.test(await page.getAttribute("#t-approvals a[href*='/pull/']", "href") || ""), T("An approval links to its GitHub page"));

  await page.click("#tabs [data-tab='overview']");
  await page.click("#hlook button.pg-l");
  await page.waitForSelector("#incidents [data-retry-kind=incident]");
  await page.click("#incidents [data-retry-kind=incident]");
  await page.waitForTimeout(200);
  check(await page.isDisabled("#incidents [data-retry-kind=incident]"), T("What's broken: Retry turns into a rest period"));
  await page.click("#subtabBar [data-back]"); await page.waitForTimeout(200);
  check((await page.innerText("#pageTitle")) === "Home" && await page.isVisible("#hlook"), T("Back goes to the page he came from"));

  check(!cErr.length, T("No console/page errors (" + cErr.slice(0, 2).join(" | ") + ")"));
  await browser.close();
}

let srvUrl = null;
function serve(){
  if (srvUrl) return srvUrl;
  const TYPES = {html: "text/html", js: "text/javascript", css: "text/css", json: "application/json", png: "image/png", webmanifest: "application/manifest+json"};
  const srv = http.createServer((q, r) => {
    const f = here("../") + decodeURIComponent(new URL(q.url, "http://x").pathname).replace(/^\/+/, "").replace(/\/$/, "/index.html");
    if (f.includes("..") || !fs.existsSync(f) || fs.statSync(f).isDirectory()){ r.writeHead(404); return r.end(); }
    r.writeHead(200, {"Content-Type": TYPES[f.split(".").pop()] || "application/octet-stream"});
    fs.createReadStream(f).pipe(r);
  });
  return srvUrl = new Promise(k => srv.listen(0, "127.0.0.1", () => k(`http://127.0.0.1:${srv.address().port}`)));
}

// One screen size on its own: node tests/hq_b_layout.mjs desktop | phone | "small phone" | "phone in light mode"
const want = n => !process.argv[2] || process.argv[2] === n;
const IPHONE = {isMobile: true, hasTouch: true, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"};
if (want("desktop")) await runViewport("desktop", {viewport: {width: 1440, height: 900}, deviceScaleFactor: 2}, "desktop");
if (want("phone")) await runViewport("phone", {viewport: {width: 390, height: 844}, deviceScaleFactor: 2, ...IPHONE}, "iphone");
if (want("small phone")) await runViewport("small phone", {viewport: {width: 320, height: 640}, ...IPHONE}, "");
if (want("phone in light mode")) await runViewport("phone in light mode", {viewport: {width: 390, height: 844}, colorScheme: "light", ...IPHONE}, "light");
console.log(ok.length + " passed, " + errs.length + " failed");
if (errs.length){ console.log("FAILED:\n- " + errs.join("\n- ")); process.exit(1); }
console.log("HQ B Layout OK: six tabs, Behind the scenes and every page behind a link: bottom tab bar + stacked rows on phone, >=12px text.");
process.exit(0);
