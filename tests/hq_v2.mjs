// HQ v2 (hq/index.html + hq/core.js + hq/v2.js): node tests/hq_v2.mjs   (no network needed; SHOTS=dir saves screenshots)
// Serves the repo, fakes /api/hq-state, Vesper's feeds, GitHub and the HQ mailbox, then checks on an iPhone-sized phone
// and a desktop: the heartbeat bar, plain-English alerts, the three tabs, the Ship Gate (Approve/Reject only hand the
// decision to Vesper, sealed with the key), live numbers (never hard-coded), "not connected yet" for figures with no
// source, no member email addresses on screen, no sideways scroll and no console errors.
// Everything below is a TEST-ONLY fixture, encrypted with a throwaway key; it is never published.
import { chromium } from "playwright";
import { fileURLToPath } from "node:url";
import http from "node:http";
import fs from "node:fs";
import crypto from "node:crypto";
import { testKdf, pcIs } from "./hq_pc.mjs";
import { SRCH } from "./hq_search_fixture.mjs";   // Search on Google (hq/search.js)
// "Today" on the live board is the browser's local day. Pin this test (Node and the browser) to a fixed-offset zone where
// it is about midday now, so a run just after midnight doesn't push the last hour's fixture activity into "yesterday".
const TZ_OFF = (o => o > 12 ? o - 24 : o)(12 - new Date().getUTCHours()), TZID = TZ_OFF === 0 ? "Etc/UTC" : `Etc/GMT${TZ_OFF > 0 ? "-" : "+"}${Math.abs(TZ_OFF)}`;
process.env.TZ = TZID;
const here = p => fileURLToPath(new URL(p, import.meta.url)), SHOTS = process.env.SHOTS || "";
// Mail desk pictures also go into the CI log as JPEG text (test data only), so a session that can't download artifacts can still show them.
// A review picture of one HQ card: HQ redraws cards when data refreshes, which can detach the element mid-shot.
// Re-find it and try again; after 3 tries skip the picture (it is for review only, never a test result).
const pic = async (page, sel, opts) => { for (let i = 0; i < 3; i++) { try { return await page.locator(sel).screenshot({timeout: 8000, ...opts}); } catch (e) { if (i === 2) { console.log(`picture skipped: ${sel} (${String(e.message).split("\n")[0]})`); return null; } await page.waitForTimeout(400); } } };
const logShot = async (page, name, el) => { if (!process.env.GITHUB_ACTIONS) return; const b = await (el ? page.locator(el).screenshot({type: "jpeg", quality: 72}) : page.screenshot({type: "jpeg", quality: 72})); console.log(`SHOT ${name}.jpg ${b.toString("base64")}`); };
if (SHOTS) fs.mkdirSync(SHOTS, {recursive: true});
const errs = [], ok = [], check = (c, what) => { (c ? ok : errs).push(what); if (!c) console.log("FAIL " + what); };
const KEYB = crypto.randomBytes(32), KEY = KEYB.toString("base64url"), BOX = crypto.createHash("sha256").update("mileset-hq-box-v1:" + KEY).digest("hex");
const seal = (obj, aad) => { const iv = crypto.randomBytes(12), c = crypto.createCipheriv("aes-256-gcm", KEYB, iv); c.setAAD(Buffer.from(aad));
  const ct = Buffer.concat([c.update(JSON.stringify(obj)), c.final(), c.getAuthTag()]); return {iv: iv.toString("base64url"), ct: ct.toString("base64url")}; };
const open = (env, aad) => { const b = Buffer.from(env.ct, "base64url"), d = crypto.createDecipheriv("aes-256-gcm", KEYB, Buffer.from(env.iv, "base64url")); d.setAAD(Buffer.from(aad)); d.setAuthTag(b.subarray(b.length - 16));
  return JSON.parse(Buffer.concat([d.update(b.subarray(0, b.length - 16)), d.final()]).toString()); };
const iso = m => new Date(Date.now() - m * 60000).toISOString().slice(0, 19) + "Z", day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const todayAt = h => { const d = new Date(); d.setHours(h, 0, 0, 0); return Math.min(d.getTime(), Date.now() - 60e3); };

const SC = {day: day(0), at: iso(60), retired: [{key: "clubs", name: "Run clubs & gyms"}], cards: [
  {key: "retention", name: "Retention", number: "members who logged a first workout", value: 6, of: 18, verdict: "flat", kpi: {kpi: "members who logged a first workout", value: 9, of: 18, rate_pct: 50, target_pct: 60}},
  {key: "social", name: "Organic social", value: 1, of: 5, num: "5 sign-ups, 1 first workout", verdict: "up", kpi: {kpi: "bio clicks to sign-ups", value: 5, of: null, rate_pct: null, target_pct: 5}},
  {key: "clubs", name: "Run clubs & gyms", value: 0, of: 0, verdict: "flat", kpi: {kpi: "sign-ups from club links", value: 0, of: null}},
  // Vesper #399 (Dec 1): growth workers carry a text number in `num` and no usable value/of
  {key: "seo", name: "Search & app store", num: "0 sign-ups, 0 first workouts", verdict: "down", kpi: {kpi: "sign-ups from site pages (% = logged a first workout)", value: null, of: null, rate_pct: null, target_pct: 30}}]};
const PRIV = {v: 1, t: iso(1),
  d: [{id: "worker", s: "i", last: iso(20), next: iso(-37), runs: 7}, {id: "growth-sprint", s: "i", last: iso(200), next: iso(-600), runs: 1},
      {id: "instagram", s: "p", last: iso(5000), next: "", runs: 0}, {id: "scorecard", s: "p", last: iso(11000), next: "", runs: 0}],
  f: [[iso(20), "worker", "ok", "TEST ship gate: #118 live"], [iso(90), "growth-sprint", "failed", "TEST growth-sprint timeout in status/growth.json"]],
  a: [{k: "email", id: "nudge-17", who: "Ana Runner", title: "First-workout check-in", trigger: "No workout 72 hours after joining", preview: "Hi Ana, it's Matthew. What got in the way of Day 1? TEST", why: "Gmail checked: no earlier mail to her"},
      {k: "pr", repo: "vesper-relay", n: 77, title: "TEST Vesper upgrade", url: "", why: "protected: needs your tap"},
      {k: "ad", id: "ad7", title: "Run your top post as a $5.00/day Meta ad", cost: 5, url: "", why: "TEST Reel with 12 saves, 4 shares and 900 reach."}],
  money: {today: 0.67, today_cap: 5, month: 8.27, month_cap: 17}, inc: {rows: []}, x: {exps: [["E7", "running", "TEST Reel hook: lifting and mileage in one week", "sign-ups from the tag", "2026-12-14", "running"], ["E5", "stopped", "TEST old carousel", "", "", "stopped"]]},
  loop: {week: {logged: 2, quota: 5, behind: 3}, measuring: 1, won: [{action: "TEST bio link to the plan builder", tag: "ig_bio", signed_up: 3, trained: 2}], flopped: [{action: "TEST story poll", tag: "ig_poll", signed_up: 0, trained: 0}], moves: []},
  use: {days: [-6, -5, -4, -3, -2, -1, 0].map(day), duet: {today: 14, from: iso(60 * 40), days: [null, null, null, 31, 44, 52, 14], full: 4},
        roles: {worker: [[24, 96], [24, 53], [25, 144], [11, 5], [16, 314], [24, 214], [11, 222]], audit: [[1, 18], [1, 13], [1, 29], [1, 12], [1, 20], [1, 30], [1, 16]],
                "growth-sprint": [[1, 5], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0]]}},
  hq2: {mode: "normal", holds: [], approved: [], scorecard: SC, directive: [{id: "D1", text: "Directive checklist in HQ", done: "2026-12-02"}, {id: "D2", text: "Retention email off", done: ""}], dev: {stark: {ts: Date.now() / 1000 - 120, busy: false, mic_ok: true}, mac: {ts: Date.now() / 1000 - 3 * 86400}}, duet: {t: iso(12), n24: 5}, social: {ig_followers: [412, day(-1)], queue: [[iso(-300), "ig", "TEST post"]]},
        brief: {lines: ["TEST overnight: the ship gate shipped one fix."]},
        ads: {ready: false, missing: ["META_ADS_TOKEN", "META_AD_ACCOUNT_ID"], blocked: false, cap: 5, pause_at: 10, live: null, staged: [], recent: [], today: 0, spend_total: 0, clicks_total: 0, signups_total: 0}},
  // Dec 1: HQ's Social section (Vesper's social.py, read only)
  soc: {at: iso(30), every_h: 6, fol: [[day(-3), 70, 0], [day(-2), 71, 0], [day(-1), 72, 0], [day(0), 73, 0]], tt: {connected: false, why: "No Mileset TikTok account is connected yet."},
    ig: {ok: true, user: "milesetapp", followers: 73, following: 40, count: 21, read: iso(30), d7: {views: 195, reach: 55, engaged: 12, interactions: 26},
      reach_days: Array.from({length: 14}, (_, i) => [day(i - 14), [3, 9, 20, 111, 6, 14, 8, 40, 12, 5, 7, 96, 15, 6][i]]),
      posts: [{t: iso(3 * 1440), kind: "Reel", cap: "TEST Leg day ruined your tempo run? Here's the fix", url: "https://www.instagram.com/reel/test1/", reach: 38, views: 90, likes: 4, comments: 0, saves: 1, shares: 0},
        {t: iso(10 * 1440), kind: "Carousel", cap: "TEST 5 hybrid sessions for a busy week", url: "https://www.instagram.com/p/test2/", reach: 96, views: 140, likes: 9, comments: 2}]},
    fb: {ok: true, name: "Mileset", followers: 0, likes: 0, read: iso(30), d7: {views: 5, engaged: 1}, view_days: [[day(-1), 4]],
      posts: [{t: iso(2 * 1440), kind: "Post", cap: "TEST Founding 100 is open", url: "https://www.facebook.com/test3", views: 7, likes: 2, comments: 1}]}}};
PRIV.srch = SRCH;   // Vesper's search worker block: the "Search on Google" section on Growth & Money (tests/hq_search.mjs has the rest)
// Dec 3: the mail desk (hq/inbox.js), Vesper's q "mail" read (vesper-relay vesper/hqmail.py). TEST people, example.com only.
const ts = h => Math.round(Date.now() / 1000 - h * 3600);
const MSG = (k, h, t, by) => ({k, ts: ts(h), by: by || (k === "us" ? "Us" : "Ana Ruiz"), t});
const MAIL = {title: "Mail desk", lines: ["2 replies to our emails, 1 waiting on us."], counts: {replied: 2, inbound: 1, waiting: 1, no_answer: 1, bounced: 1}, turn: 1,
  synced: ts(0.05), tracker: "https://docs.google.com/spreadsheets/d/TESTSHEET/edit", wait_days: 7, tags: ["gyms-dec1", "runclub-dec1"], rows: [
  {id: "g101", s: "TEST Mileset for your run club", who: "Ana Ruiz", dom: "example.com", st: "replied", turn: true, unread: 1, n: 3, lp: ts(2), ts: ts(2), tag: "runclub-dec1", snip: "Love this, can we get a group code for the club?",
   gm: "https://mail.google.com/mail/u/0/#all/18c0ffee", msgs: [MSG("us", 50, "Hi Ana, TEST invite: https://milesetapp.com/?src=runclub-dec1"), MSG("them", 30, "Sounds great, who is it for?"), MSG("us", 28, "Hybrid athletes who run and lift."), MSG("auto", 27, "Automatic reply (out of office or similar).", "Ana Ruiz"), MSG("them", 2, "Love this, can we get a group code for the club?")]},
  {id: "g102", s: "TEST Quick idea for your gym", who: "Ben Ito", dom: "example.org", st: "replied", turn: false, unread: 0, n: 2, lp: ts(30), ts: ts(20), tag: "gyms-dec1", snip: "Thanks, we'll share it.",
   gm: "https://mail.google.com/mail/u/0/#all/18c0ffef", msgs: [MSG("us", 60, "Hi Ben, TEST"), MSG("them", 30, "Thanks, we'll share it.", "Ben Ito"), MSG("us", 20, "Great, thank you!")]},
  {id: "g103", s: "TEST Question about my plan", who: "Cy Moss", dom: "example.net", st: "inbound", turn: false, unread: 0, n: 2, lp: ts(40), ts: ts(39), tag: "", snip: "How do I move my long run?", gm: "",
   msgs: [MSG("them", 40, "How do I move my long run?", "Cy Moss"), MSG("us", 39, "Tap the run, then Move.")]},
  {id: "g104", s: "TEST Quick idea for your gym", who: "Dee", dom: "example.com", st: "waiting", turn: false, unread: 0, n: 1, lp: 0, ts: ts(48), tag: "gyms-dec1", snip: "Hi Dee, TEST", gm: ""},
  {id: "g105", s: "TEST Quick idea for your gym", who: "Eli", dom: "example.com", st: "no_answer", turn: false, unread: 0, n: 1, lp: 0, ts: ts(300), tag: "gyms-dec1", snip: "Hi Eli, TEST", gm: ""},
  {id: "g106", s: "TEST Quick idea for your gym", who: "Fay", dom: "example.com", st: "bounced", turn: false, unread: 0, n: 2, lp: 0, ts: ts(70), tag: "gyms-dec1", snip: "Hi Fay, TEST", gm: ""}]};
const MAILTH = {g106: {...MAIL.rows[5], msgs: [MSG("us", 72, "Hi Fay, TEST"), MSG("bounce", 70, "Delivery failed: this email never reached them.", "Mail Delivery")]}};
// Dec 25: what a phone alert's link opens. A stranger's first email, a help desk's answer with a second new email beside it, and one not there yet
const KEYS = {kay: "a1".repeat(8), desk: "b2".repeat(8), late: "c3".repeat(8)};
MAILTH.g201 = {id: "g201", s: "TEST Half marathon question", who: "Kay Lin", dom: "example.com", st: "inbound", turn: true, unread: 1, n: 1, lp: ts(0.1), ts: ts(0.1), tag: "", snip: "", gm: "https://mail.google.com/mail/u/0/#all/18c0fff0", msgs: [MSG("them", 0.1, "Which week should I start?", "Kay Lin")]};
MAILTH["k" + KEYS.kay] = MAILTH.g201;
MAILTH["k" + KEYS.desk] = {...MAILTH.g201, id: "g202", s: "TEST Logo permission", who: "Partner helpdesk", turn: false, ro: true, msgs: [MSG("them", 0.1, "Yes, you may use the logo.", "Partner helpdesk")]};
const pull = (n, t, ref, o) => ({n, t, url: "https://github.com/matthewbaconn/Hybrid/pull/" + n, ref, sha: "sha" + n, draft: false, open: true, c: iso(5000 - n), m: null, b: "Plain summary of change " + n + ".", ...(o || {})});
const PULLS = [pull(2, "TEST feature change", "claude/feature"), pull(1, "TEST held change", "claude/smoke", {b: "NEEDS MATTHEW: adds a workflow.\n\nRuns a phone test."}),
  pull(5, "TEST shipped change", "claude/done", {open: false, m: iso(120)})];
const RUNS = [{name: "Nightly check", st: "success", at: iso(600), url: "", title: ""}, {name: "Smoke test", st: "success", at: iso(700), url: "", title: ""}, {name: "hq_check", st: "skipped", at: iso(800), url: "", title: ""}];
const PUB = {v: 1, t: iso(1), ok: true, r: [["worker", "i", iso(20), iso(-37), 7], ["growth-sprint", "i", iso(200), iso(-600), 1], ["instagram", "p", iso(5000), "", 0], ["graphics", "p", iso(12000), "", 0]],
  tl: [[new Date(todayAt(1)).toISOString(), "worker", true], [new Date(todayAt(2)).toISOString(), "audit", true], [new Date(todayAt(3)).toISOString(), "growth-sprint", false]]};

// Passcode stand-in (Dec 3): a change sent from HQ now asks for the owner passcode in a prompt. This init script answers
// that prompt like a person would (types the throwaway passcode below, taps Confirm); window.__pwNo = true makes the next
// prompt get Cancel instead. window.__pwAsks counts prompts; tests/hq_approvals.mjs covers the prompt itself in depth.
const PW = "test-only-passcode-Zq81", KDF = testKdf();
const FACE = pw => { window.__pwAsks = 0; window.__pwSeen = [];
  new MutationObserver(() => { const ov = document.getElementById("pw-ov"); if (!ov || ov.dataset.seen) return; ov.dataset.seen = "1"; window.__pwAsks++;
    const i = ov.querySelector("input"); window.__pwSeen.push(i.type + "|" + i.autocomplete);
    setTimeout(() => { if (window.__pwNo){ window.__pwNo = false; ov.querySelector(".pw-no").click(); } else { i.value = pw; ov.querySelector(".pw-go").click(); } }, 20); })
    .observe(document, {childList: true, subtree: true}); };
// Dec 3: HQ never sends the passcode: a change carries pc = {m, r}, made in the browser from the passcode and Vesper's
// public salts (pc_kdf in the heartbeat). faceCheck checks every sealed command the way Vesper does (tests/hq_pc.mjs).
// Dec 4: only approvals (HQ.needsPw) carry it; every other command (lights, devices, reads, hold, focus...) carries none.
const faceCheck = async (page, cs, pw) => { const need = await page.evaluate(cs => cs.map(c => HQ.needsPw(c)), cs);
  const ch = cs.filter((c, i) => need[i]), fr = cs.filter((c, i) => !need[i]), seen = await page.evaluate(() => ({ok: window.__pwSeen.every(s => s === "password|off"), asks: window.__pwAsks}));
  return {n: ch.length, free: fr.length, bad: ch.filter(c => !pcIs(c, pw, KDF) || c.pk || c.pkw).length + cs.filter(c => "pw" in c).length,
    reads: fr.filter(c => "pw" in c || "pc" in c || c.pk).length, ...seen}; };

const window_cr = [];   // creator saves the page sent
async function run(name, ctxOpt, phone){
  PRIV.hq2.duet.t = iso(12);   // each run gets a fresh clock, so a slow first run doesn't turn "12 min ago" into 13 on the second
  const browser = await chromium.launch(), ctx = await browser.newContext({timezoneId: TZID, ...ctxOpt}), page = await ctx.newPage(), cmds = [], box = [], cErr = [];
  await page.addInitScript(FACE, PW);
  let telAge = 20, spendToday = 0.67, claimed = 18, ends = null, checksGuard = "success", hsCalls = 0;
  const say = (c, st, extra) => box.push({id: box.length + 101, d: "out", cid: c.command_id + ":" + box.length, ...seal({command_id: c.command_id, status: st, ...extra}, "mileset-hq-ack-v1")});
  const FIN = {range: "30d", burn: 21.4, revenue: 0, revenue_note: "TEST no paid plans yet.", net: -21.4, run30: 26.6, days: Array.from({length: 30}, (_, i) => [day(i - 29), i % 7 ? 0.4 + i / 40 : 0]), by_job: {chat: 9.1, "growth-sprint": 6.0, worker: 3.3}, by_model: {}, cap: 5, warn_pct: 80};
  const vesper = c => { if (c.t === "read" && c.q === "mail"){ say(c, "running", {tier: 1}); setTimeout(() => say(c, "completed", {ok: true, result: c.tid ? {title: "Mail desk", lines: ["x"], thread: MAILTH[c.tid] || null, ...(c.tid === "k" + KEYS.desk ? {more: [{id: "g201", who: "Kay Lin", s: "TEST Half marathon question"}]} : {})} : MAIL}), 250); return; }
    if (c.t === "read"){ say(c, "completed", {ok: true, result: {title: "Finance", lines: ["burn"], fin: FIN}}); return; }
    say(c, "awaiting_telegram_approval", {say: "Waiting for your OK.", tier: 2}); };
  let evs = [[iso(4), "duet", "content", "Claude Code: wrote this week's Reel captions"], [iso(5), "stark", "browser", "Instagram post failed: upload didn't go through"],
    [iso(30), "vesper", "outreach", "Sent 3 founding invites, one to test.runner@example.com"], [iso(50), "mac", "research", "Checked run club pages for new sign-up links"],
    [iso(70), "vesper", "member_email", "Day 1 nudge went to 2 new members"]];
  const tel = () => ({can: ["reply", "retry"], pc_kdf: KDF, ev: evs, run: [["growth-sprint", iso(3)]], at: Math.round(Date.now() / 1000) - telAge, spend: {today: spendToday, cap: 5, limit: 5, paused: spendToday >= 5, reason: spendToday >= 5 ? "cap reached" : "", month: 8.27, month_cap: 17}});
  const state = () => { hsCalls++; return {v: 2, now: new Date().toISOString(), founding: {max: 100, claimed, left: ends ? 0 : 100 - claimed, ends}, members: {total: claimed, active_d7: 7},
    activation: {signed_up: claimed, first_workout: 9, with_plan: 15, rate: Math.round(1000 * 9 / claimed) / 10, within_72h: {eligible: 7, trained: 1}}, retention: {eligible: 10, week1: 6, week2: 3},
    problems: {waiting: 2, last_at: iso(40)}, stalled_72h: {total: 7, with_plan: 5, app_emailed: 6}, signups: {d1: 1, d7: 3, last_at: iso(300)}, sources: {ig: {signed_up: 5, trained: 1, w1_7d: 1, w2_7d: 0}, fb: {signed_up: 2, trained: 1, w1_7d: 1, w2_7d: 1}, unknown: {signed_up: 11, trained: 7, w1_7d: 5, w2_7d: 3}, ig_bio: {signed_up: 1, trained: 1, w1_7d: 1, w2_7d: 0}, member_invite_chloe_1: {signed_up: 1, trained: 0, w1_7d: 0, w2_7d: 0}},
    visits: {site_7d: 415, app_7d: 120, days: Array.from({length: 14}, (_, i) => [day(i - 13), 30 + i, 8])}, history: Array.from({length: 10}, (_, i) => [day(i - 9), 10 + i, 8 + i, 4 + (i >> 1), 2]),
    server: {cron_last_ok: iso(30), events_24h: [{kind: "push", ok: 12, failed: 0}, {kind: "weekly_email", ok: 1, failed: 0}]},
    vesper: {relay_last_seen: iso(telAge / 60), office_at: iso(1), tel: {id: 9, at: iso(telAge / 60), ...seal(tel(), "mileset-hq-tel-v1")}, state: {id: 8, at: iso(1), ...seal(PRIV, "mileset-hq-v1")}},
    github: {ok: true, pulls: PULLS, runs: RUNS},
    meta_pixel: {pixel_id: "2638138973279384", website_on: true, server_on: true, server: {sent_24h: 3, failed_24h: 0, sent_7d: 11, failed_7d: 1, last_ok: new Date().toISOString(), last_fail: {at: new Date(Date.now() - 2 * 864e5).toISOString(), code: "http 400"}},
      meta_d7: {PageView: 412, CompleteRegistration: 12}, meta_why: null, events_manager: "https://business.facebook.com/events_manager2/list/dataset/2638138973279384/overview"},
    app_ai: {since: day(-17), today_usd: 0.0621, cap_usd: 10, month: "2026-12", month_usd: 3.21, total_usd: 3.21, calls: 1200, days: Array.from({length: 18}, (_, i) => [day(i - 17), i === 4 ? 0 : 0.1 + i / 100, 60]), features: [["food", 2.4, 800], ["morning", 0.5, 300], ["ask", 0.31, 99], ["photo", 0.0004, 1]]},
    creators: [{code: "maya", name: "Maya Test", photo: "https://cdn.example.test/m.jpg", clip: null, active: true, visits: 40, signed_up: 7, started: 5}, {code: "test-creator", name: "Test Creator", photo: "brand/creator-test.svg", clip: null, active: false, visits: 0, signed_up: 0, started: 0}],
    revenue: {any: false, charging: false, charging_from: "2027-01-01T05:00:00.000Z", month: "2026-12", mrr_cents: 0, paying: 0, trials: {running: 0, finished: 0, became_paid: 0}}, not_connected: [{key: "claude_usage", what: "Claude Ultra usage", why: "no live source reaches HQ yet"}, {key: "meta_ads", what: "Meta Ads", why: "no server access yet"}]}; };
  page.on("console", m => { if (m.type() === "error" && !/favicon|404|ERR_FAILED/.test(m.text())) cErr.push(m.text()); }); page.on("pageerror", e => cErr.push(String(e)));
  const json = (route, obj, status = 200) => route.fulfill({status, contentType: "application/json", headers: {"access-control-allow-origin": "*"}, body: JSON.stringify(obj)});
  await ctx.route(/^https:\/\//, async route => { const q = route.request(), u = q.url();
    if (/\/api\/hq-state\?box=/.test(u)) return new URL(u).searchParams.get("box") === BOX ? json(route, state()) : json(route, {error: "No HQ here."}, 404);
    if (/hq-data\/hq\.json|contents\/hq\.json/.test(u)) return json(route, PUB);
    if (/hq-full\.json/.test(u)) return json(route, {v: 1, ...seal(PRIV, "mileset-hq-v1")});
    if (/\/pulls\?/.test(u)) return json(route, PULLS.map(p => ({number: p.n, title: p.t, html_url: p.url, head: {ref: p.ref, sha: p.sha}, draft: p.draft, state: p.open ? "open" : "closed", created_at: p.c, merged_at: p.m, body: p.b})));
    if (/check-runs/.test(u)) return json(route, {check_runs: [{name: "Ship Gate Guard", status: "completed", conclusion: checksGuard}, {name: "checks", status: "completed", conclusion: "success"}]});
    if (/actions\/runs/.test(u)) return json(route, {workflow_runs: []});
    if (/\/api\/admin\/creators$/.test(u) && q.method() === "POST"){ window_cr.push(JSON.parse(q.postData() || "{}")); return json(route, {creators: [{code: "maya", name: "Maya Test", photo: null, clip: null, active: true, visits: 40, signed_up: 7, started: 5}, {code: "kai", name: "Kai New", photo: null, clip: null, active: true, visits: 0, signed_up: 0, started: 0}]}); }
    if (/\/api\/founding/.test(u)) return json(route, {left: 100 - claimed, max: 100, members: claimed});
    if (/\/api\/me$/.test(u)) return json(route, {error: "no"}, 401);
    if (/\/api\/hq\/tel\//.test(u)) return json(route, {tel: {id: 9, ...seal(tel(), "mileset-hq-tel-v1")}, now: new Date().toISOString()});
    if (/\/api\/hq\/box\//.test(u)){
      if (q.method() === "OPTIONS") return route.fulfill({status: 204, headers: {"access-control-allow-origin": "*", "access-control-allow-headers": "content-type"}});
      if (q.method() === "POST"){ const b = JSON.parse(q.postData()), c = open(b, "mileset-hq-cmd-v1"); cmds.push(c); vesper(c); return json(route, {id: cmds.length}, 201); }
      const since = +new URL(u).searchParams.get("since") || 0; return json(route, {rows: box.filter(r => r.id > since)}); }
    return route.fulfill({status: 404, body: ""}); });
  const srvBase = await serve(), BASE = srvBase + "/hq/", T = w => name + ": " + w, shot = n => SHOTS ? page.screenshot({path: `${SHOTS}/${name}-${n}.png`, fullPage: true}) : null;
  // Redesign B (Dec 21): each section has pages (sub-tabs), so a card is opened the way a link in HQ opens it (HQ.v2.goTo).
  const at = async card => { await page.evaluate(c => HQ.v2.goTo("#" + c), card); await page.waitForSelector("#" + card); };
  const txt = async s => { const c = (/^#([\w-]+)/.exec(s) || [])[1];
    if (c && await page.evaluate(k => { const e = document.getElementById(k); return !!(typeof HQ !== "undefined" && HQ.v2 && HQ.v2.WHERE[k]) && !(e && e.getClientRects().length); }, c)) await at(c).catch(() => {});
    return page.innerText(s, {timeout: 5000}).catch(() => ""); };
  const wait = (fn, arg, ms) => page.waitForFunction(fn, arg, {timeout: ms || 9000}).catch(() => {});

  // 1. locked: unlock card, heartbeat bar, three tabs, nothing private
  await page.goto(BASE); await page.waitForSelector("#beats .beat");
  check(await page.isVisible("#lock") && /private link/.test(await txt("#lock")), T("without the key HQ says how to unlock"));
  // Dec 29: the link field took the whole row, so "Unlock" split across two lines on a phone
  { const size = page.viewportSize();
    for (const w of phone ? [320, 375, 390, 430] : [size.width]){ await page.setViewportSize({width: w, height: size.height}); await page.waitForTimeout(80);
      const u = await page.evaluate(() => { const b = document.querySelector("#ugo"), i = document.querySelector("#ukey"), r = document.createRange(); r.selectNodeContents(b);
        const box = b.getBoundingClientRect(), f = i.getBoundingClientRect(), c = document.querySelector("#lock").getBoundingClientRect();
        return {lines: new Set([...r.getClientRects()].map(x => Math.round(x.top))).size, inside: box.right <= c.right && f.right <= box.left, field: Math.round(f.width)}; });
      check(u.lines === 1 && u.inside && u.field >= 120, T(`sign-in at ${w} wide: "Unlock" is on one line beside the link field ${JSON.stringify(u)}`)); }
    await page.setViewportSize(size); }
  check(await page.locator("#tabs [role=tab]").count() === 8 && /Creators/.test(await txt("#tabs")) && /Home/.test(await txt("#tabs")) && /Approvals/.test(await txt("#tabs")) && /Members/.test(await txt("#tabs")) && /\bApp\b/.test(await txt("#tabs")) && /Growth/.test(await txt("#tabs")) && /Team/.test(await txt("#tabs")) && /Settings/.test(await txt("#tabs")), T("eight tabs: Home, Approvals, Members, App, Growth, Creators, Team, Settings"));
  check(await page.evaluate(ph => { const b = [...document.querySelectorAll("#tabs [role=tab]")].map(x => x.getBoundingClientRect()), n = document.querySelector("#tabs").getBoundingClientRect();
    return ph ? (n.top > innerHeight * 0.7 && n.bottom <= innerHeight + 2 && b.every(r => Math.abs(r.top - b[0].top) < 2 && r.height >= 40 && r.right <= innerWidth + 1))
              : b.every((r, i) => i === 0 || r.top >= b[i - 1].bottom - 2); }, phone), T(phone ? "all eight tabs fit on a phone bottom tab bar" : "eight tabs stack in the desktop sidebar"));
  const locked = await page.content();   // GitHub's public change list may show; nothing from Vesper's sealed office may
  check(!/\bAna\b|nudge-17|TEST Vesper upgrade|TEST overnight|TEST ship gate|growth\.json|TEST post/.test(locked), T("without the key no private words are shown"));
  await shot("1-locked");

  // 2. unlock with the private link
  await page.goto(BASE + "#k=" + KEY); await page.reload();
  await wait(() => /Vesper Relay/.test(document.querySelector("#beats").textContent) && document.querySelector('[data-beat=relay]').dataset.h === "ok");
  const bar = await txt("#beats");
  check(await page.getAttribute("[data-beat=relay]", "data-h") === "ok" && /seen \d+s ago/.test(bar), T("heartbeat: Vesper Relay green with a last-seen time"));
  check(/active · last activity 12 min ago · jobs 238 min · Duet 14 done today/.test(bar) && !/not connected/.test(bar) && await page.getAttribute("[data-beat=claude]", "data-h") === "ok", T("heartbeat: Claude/Duet shows its last activity from Vesper's feed, never 'not connected'"));
  check(await page.getAttribute("[data-beat=stark]", "data-h") === "ok" && await page.getAttribute("[data-beat=mac]", "data-h") === "off" && /asleep or off · seen 3 days ago/.test(bar), T("heartbeat: Stark green from its check-in, a Mac quiet for 3 days is grey 'asleep or off', not red"));
  check(/Workers/.test(bar) && /3 active · 3 paused · 1 retired/.test(bar), T("heartbeat: active, paused and retired workers (" + (bar.match(/\d+ active[^\n]*/) || [""])[0] + ")"));
  check(await page.getAttribute("[data-beat=workers]", "data-h") === "ok" && !(await txt("#alerts")), T("no alert while everything is on time, and none for paused roles"));
  check(hsCalls > 0, T("the page reads /api/hq-state"));

  // 2b. How Mileset is doing: bar graphs he can read and tap, from /api/hq-state only
  await page.click("#tabs [data-tab=growth]"); await page.click("#subtabBar [data-subtab=founding]"); await page.waitForSelector("#t-growth #pulse");   // Dec 10: read the Growth pane's copy only (a slow load can leave a hidden fallback #pulse on Home). Dec 9: the charts moved from Home to the top of Growth & Money
  await wait(() => document.querySelectorAll("#t-growth #pulse [data-chart=mem] .vcol").length > 0);
  const mem = "#t-growth #pulse [data-chart=mem]", vis = "#t-growth #pulse [data-chart=vis]", ro = s => txt(s + " .ro");
  check(await page.locator(mem + " .vcol").count() === 9 && /Last 9 days: 9 joined · 4 first workouts/.test(await ro(mem)), T("graph: new members and first workouts per day, from the nightly running totals (" + await ro(mem) + ")"));
  check(await page.locator(vis + " .vcol").count() === 14 && /Last 14 days: 511 website visits · 112 app visits/.test(await ro(vis)), T("graph: visits per day, website and app stacked (" + await ro(vis) + ")"));
  check(await page.locator("#t-growth #pulse .fgrid i").count() === 100 && await page.locator("#t-growth #pulse .fgrid i.on").count() === 18, T("graph: Founding 100 as 100 squares, 18 filled"));
  const pu = await txt("#t-growth #pulse");
  check(!/From joining to training/.test(pu) && /Where members come from/.test(pu) && /Instagram/.test(pu) && !/_/.test(pu), T("graph: where members come from, in plain words (the funnel lives in the course above)"));
  await page.locator(mem + " .vcol").nth(8).click(); await page.waitForTimeout(100);
  const r1 = await ro(mem);
  check(/^[A-Z][a-z]{2} \d{1,2}: 1 joined · \d+ first workouts?$/.test(r1.trim()) && await page.locator(mem + " .vcol.on").count() === 1, T("tapping a bar shows that day's exact numbers (" + r1.trim() + ")"));
  await page.locator(mem + " .vcol").nth(8).click(); await page.waitForTimeout(100);
  check(/Last 9 days/.test(await ro(mem)) && !(await page.locator(mem + " .vcol.on").count()), T("tapping the same bar again goes back to the totals"));
  await page.click("#t-growth #pulse [data-range='28']"); await page.waitForTimeout(150);
  check(await page.getAttribute("#t-growth #pulse [data-range='28']", "aria-pressed") === "true" && await page.locator(vis + " .vcol").count() === 14, T("4-week button switches the range (visits stay at the 14 days the server keeps)"));
  await page.click("#t-growth #pulse [data-range='14']"); await page.waitForTimeout(150);
  await shot("2b-pulse");
  await page.click("#tabs [data-tab=overview]"); await page.waitForSelector("#home");

  // 3. Home (Dec 9 reorganization): Needs you, Growth, Retention, Experiments, Workers and system health, Activity log
  await wait(() => /Members\s*18/.test((document.querySelector("#hkpi") || {}).textContent || ""));
  const home = await txt("#home");
  const order = await page.$$eval("#home > section", L => L.map(e => e.id));
  check(order.join(",") === "hkpi,hneeds,hbroken,hgrowth,hretention,hexp,hsys,hlog", T("home: eight sections in order (" + order.join(",") + ")"));
  check(await page.$$eval("#home > section", L => L.every(e => e.querySelectorAll("h2").length <= 1)), T("home: one heading per section"));
  check(/needs? (you|Matthew)|Nothing needs/i.test(await txt("#hneeds")), T("home: Needs you says what waits, or that nothing does"));
  check(/2 problems reported/.test(await txt("#hneeds")) && await page.locator('#hneeds [data-go="members#problems"]').count() === 1, T("home: Needs you says members reported problems, and Open goes to them"));
  const kp = await txt("#hkpi"), gr = await txt("#hgrowth");
  check(/Members\s*18/.test(kp) && /Active this week/.test(kp) && /Founding 100\s*18\s*of 100 spots taken, 82 left/.test(kp) && /First workout rate\s*50%/.test(kp) && /Ads spend/.test(gr) && /Google search clicks/.test(gr), T("home: members, active, Founding and first workout rate on top; ads and Google clicks in Growth (" + (kp + gr).replace(/\s+/g, " ").slice(0, 160) + ")"));
  check(/Sign-ups by source/i.test(gr) && /Instagram/.test(gr) && !/_/.test(gr) && await page.locator("#hgrowth .hbars li").count() >= 1, T("home Growth: sign-ups by source, in plain words"));
  const rt = await txt("#hretention");
  check(/Stalled members\s*7/.test(rt) && /First workout in 3 days/.test(rt) && /First meal logged/.test(rt) && /week 2\s*30%/i.test(rt), T("home Retention: stalled 7, first workout in 3 days, first meal, week 2 at 30% (" + rt.replace(/\s+/g, " ").slice(0, 160) + ")"));
  check(/Not measured yet/.test(rt), T("home Retention: first meal says not measured yet, never a made-up 0"));
  { const ex = await txt("#hexp");
    check(/E7/.test(ex) && /Reel hook/.test(ex) && /Review 2026-12-14/.test(ex) && !/old carousel/.test(ex), T("home Experiments: running ones with their review date, stopped ones left out (" + ex.replace(/\s+/g, " ").slice(0, 140) + ")"));
    check(/Won[\s\S]*bio link/.test(ex) && /Flopped[\s\S]*story poll/.test(ex) && /1 still measuring/.test(ex), T("home Experiments: results as won, flopped and still measuring")); }
  check(!/Founding|Active this week|First workout rate/.test(rt + gr) && !/Stalled|week 2/.test(kp + gr) && (await page.$$eval("#home .kpi-lbl, #home .htl", L => { const t = L.map(e => e.textContent.trim()); return t.length === new Set(t).size; })), T("home: no number shows in two sections"));
  check(await page.locator(["#hchannels", "#hmoney", "#social", "#founding", "#details", "#pulse", "#hcore", "#hcourse"].map(x => "#t-overview " + x).join(", ")).count() === 0, T("home: no old core, course, charts, channels or spend copies on Home"));
  check(!(await page.locator("#hsys details").evaluate(d => d.open)) && !(await page.locator("#hlog details").evaluate(d => d.open)), T("home: workers/system and the activity log start collapsed"));
  { // Dec 9 HQ check: a fold a render opened by itself (red) was saved as if tapped open and stayed open after the red cleared.
    const saved = await page.evaluate(async () => { const d = document.querySelector("#hsys details"); d.open = true;
      await new Promise(r => setTimeout(r, 30)); const v = HQ.v2.homeCtx().isOpen("home:sys"); d.open = false; await new Promise(r => setTimeout(r, 30)); return v; });
    check(saved === false, T("home: a fold opened by a render, not a tap, isn't saved as tapped open (" + saved + ")")); }
  check(/All normal|to look at|problem/.test(await txt("#hsys summary")) && /update/.test(await txt("#hlog summary")), T("home: the collapsed headers still say how things stand"));
  await page.click("#hsys summary"); await page.waitForTimeout(80);
  const hw = await txt("#hworkers");
  check(await page.locator("#hworkers .hlb li").count() >= 2 && !/Clubs/i.test(hw.split("\n").filter(l => /retired/i.test(l)).join("")), T("home: growth workers ranked, retired ones left out"));
  if (await page.locator("#hworkers .hwb").count()){ await page.click("#hworkers .hwb >> nth=0"); await page.waitForTimeout(60);
    check(await page.getAttribute("#hworkers .hwb >> nth=0", "aria-expanded") === "true" && await page.locator("#hworkers .hlb li.open .hwx").isVisible(), T("home: tapping a worker opens its detail"));
    await page.click("#hworkers .hwb >> nth=0"); }
  await page.click("#hlog summary"); await page.waitForTimeout(80);
  check(await page.locator("#hlog .hfeed li").count() >= 1 && /Reel captions/.test(await txt("#hlog")) && !/Claude Code:/.test(await txt("#hlog")), T("home: the activity log in plain words, newest first"));
  check(await page.locator("#home #inbox").count() === 1 && /From Vesper/i.test(await txt("#inbox")), T("home: Vesper's messages sit in the activity log"));
  check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), T("home: nothing scrolls sideways"));
  if (SHOTS){ await page.evaluate(() => scrollTo(0, 0)); await page.locator("#home").screenshot({path: `${SHOTS}/${name}-3b-home-open.png`}).catch(() => {}); }
  await page.click("#hsys summary"); await page.click("#hlog summary"); await page.waitForTimeout(80);
  await page.click("#tabs [data-tab=approvals]"); await page.waitForTimeout(120);
  check(await page.getAttribute("#tabs [data-tab=approvals]", "aria-selected") === "true", T("home: the Approvals tab opens"));
  await page.click("#tabs [data-tab=overview]"); await page.waitForTimeout(120);
  await page.evaluate(() => scrollTo(0, 0)); if (SHOTS){ await page.screenshot({path: `${SHOTS}/${name}-3a-home.png`}); for (let i = 0; ; i++) try { await page.locator("#home").screenshot({path: `${SHOTS}/${name}-3a-home-all.png`}); break; } catch(e){ if (i >= 2 || !/not attached/.test(String(e))) throw e; await page.waitForTimeout(150); } }   // HQ redraws #home when fresh data lands; take the picture again
  await at("money"); await page.waitForSelector("#money");
  await wait(() => /AI cost per member who trained/.test(document.querySelector("#money").textContent) && /\$2\.38/.test(document.querySelector("#money").textContent));
  const mo = await txt("#money");
  check(await page.locator("#money .bars i").count() === 30 && /\$2\.38/.test(mo), T("Money: 30-day spend chart and AI cost per member who trained ($21.40 ÷ 9)"));
  const ap = await txt("#app-ai");
  check(/\$0\.06 of \$10\.00/.test(ap) && /\$3\.21/.test(ap) && /Food logging/.test(ap) && /\$2\.40/.test(ap) && /under \$0\.01/.test(ap) && /Estimated by the app/.test(ap) && !/NaN|undefined|null/.test(ap), T("Mileset app AI: today, total and what it went to, labelled as estimates: " + ap.slice(0, 200)));
  check(await page.locator("#app-ai .bars i").count() === 18 && !/\$3\.21/.test(await txt("#money")), T("Mileset app AI: a bar per day, kept apart from Vesper's spend"));
  if (SHOTS){ const b = await pic(page, "#app-ai"); if (b) fs.writeFileSync(`${SHOTS}/${name}-app-ai.png`, b); }
  // Dec 27: money in next to costs. Nobody has paid here; costs nobody records are named Missing and never get a number
  const pn = await txt("#pnl"), miss = await page.$$eval("#pnl .mrow[data-src=miss] .pn", L => L.map(e => e.textContent));
  check(/December so far/.test(pn) && /Members paid\s+Nobody has paid yet\. Paid plans start January 1\.\s+\$0\.00\s+Real/.test(pn) && /Mileset app AI[^$]*−\$3\.21\s+Estimate/.test(pn) && /Vesper's AI[^$]*−\$8\.27\s+Estimate/.test(pn) && /Left after these two costs[^$]*−\$11\.48/.test(pn) && !/NaN|undefined|null/.test(pn), T("Money in and out: $0 in is real, both AI costs are estimates, and they add up: " + pn.slice(0, 420)));
  check(miss.length === 10 && miss.every(v => v.trim() === "Missing") && /Not profit\. The costs below aren't in it\./.test(pn) && /Claude plan/.test(pn) && /Cloudflare/.test(pn), T("Money in and out: ten costs named Missing with no number, and the total says it leaves them out (" + miss.length + ")"));
  check(await page.$$eval("#pnl .pn .pill", L => L.every(e => e.getBoundingClientRect().height < 30)), T("Money in and out: every tag stays on one line"));
  if (SHOTS){ const b = await pic(page, "#pnl"); if (b) fs.writeFileSync(`${SHOTS}/${name}-pnl.png`, b); }
  const vals = await page.$$eval("#money .bars .val", L => L.map(e => e.textContent.trim()));
  check(vals.length === 30 && vals.every(v => /^\$\d+\.\d\d$/.test(v)) && vals[29] === "$1.13", T("every bar in the spend chart shows its own number (last day " + vals[29] + ")"));
  check(!/\d{4}-\d\d-\d\d/.test(await txt("#money .axis")), T("chart dates read like Nov 29, not 2026-11-29"));
  check(/GitHub Actions minutes/.test(mo) && /2,000/.test(mo) && !/MRR/.test(mo), T("Money & Burn: Actions minutes vs 2,000, and MRR lives in Growth, Revenue only"));
  // Dec 7: the Meta Pixel card (api/meta_pixel.mjs metaBlock), counts only
  { const px = await txt("#pixel");
    check(/Meta Pixel/.test(px) && /Website and sign-up screens\s*On/.test(px) && /Server copy of each sign-up\s*On/.test(px), T("Meta Pixel card says the website pixel and the server copy are on"));
    check(/Sign-ups sent by the server\s*3/.test(px) && /11/.test(px) && /1 failed/.test(px) && /http 400/.test(px), T("Meta Pixel card shows sign-ups sent, failures and the last error code"));
    check(/Page views\s*412/.test(px) && /Sign-ups\s*12/.test(px), T("Meta Pixel card shows Meta's own 7-day totals"));
    check(await page.evaluate(() => { const a = document.querySelector("#pixel a"); return !!a && a.href.startsWith("https://business.facebook.com/events_manager2/") && a.target === "_blank" && /noopener/.test(a.rel); }), T("Meta Pixel card links Events Manager in a new tab"));
    if (SHOTS) await pic(page, "#pixel", {path: `${SHOTS}/${name}-pixel.png`}); }
  // Dec 9: the creator pages card (counts per creator, and the owner-only add/edit form)
  { window_cr.length = 0; const cr = await txt("#creators");
    check(/Creator pages/.test(cr) && /Maya Test/.test(cr) && /\/c\/maya · on/.test(cr) && /\/c\/test-creator · off/.test(cr), T("Creator pages card lists each creator with its link and on/off"));
    check(await page.evaluate(() => [...document.querySelectorAll("#creators tbody tr")].map(r => [...r.querySelectorAll("td.num")].map(c => c.textContent.trim()).join(",")).join("|")) === "40,7,5|0,0,0", T("Creator pages card shows visits, sign-ups and started for each"));
    check(!(await page.locator("#cr-code").count()) && /sign in to Mileset on this device as the owner/.test(cr), T("without the owner's sign-in there is no add/edit form"));
    await page.evaluate(() => { HQ.S.me = {owner: true}; localStorage.setItem("hp-token", "owner-token"); }); await page.click("#tabs [data-tab=overview]"); await at("creators"); await page.waitForSelector("#cr-code");
    await page.click('[data-cr-edit="maya"]'); check(await page.inputValue("#cr-code") === "maya" && await page.inputValue("#cr-name") === "Maya Test", T("Edit fills the form with that creator"));
    await page.fill("#cr-code", "kai"); await page.fill("#cr-name", "Kai New"); await page.fill("#cr-photo", "https://cdn.example.test/k.jpg"); await page.click("[data-cr-save]"); await page.waitForFunction(() => /Saved/.test((document.querySelector("#cr-msg") || {}).textContent || ""));
    check(window_cr.length === 1 && window_cr[0].code === "kai" && window_cr[0].name === "Kai New" && window_cr[0].photo_url === "https://cdn.example.test/k.jpg" && window_cr[0].active === true, T("Save sends the creator to the owner-only endpoint"));
    check(/Kai New/.test(await txt("#creators")) && /app\.milesetapp\.com\/c\/kai/.test(await txt("#cr-msg")), T("after Save the list shows the new creator and its link"));
    if (SHOTS) await page.locator("#creators").screenshot({path: `${SHOTS}/${name}-creators.png`, timeout: 8000}).catch(() => {});   // a picture for review only: HQ redrawing under it is not a failure
    await page.evaluate(() => { HQ.S.me = null; localStorage.removeItem("hp-token"); }); }
  await at("socials");
  check(await page.locator("#socials").count() === 1 && await page.locator("#channels").count() === 1, T("Growth & Money has the Social media section and the accounts card"));
  await at("missing"); await page.waitForSelector("#missing");
  const ms = await txt("#missing");
  check(!/Stage All Nudges/i.test(ms), T("What we're missing: no Stage All Nudges button"));
  check(/can't see yet/.test(ms) && /Meta Ads/.test(ms), T("What we're missing: missing data pipes listed"));
  const msReady = await page.evaluate(() => HQ.v2.missing({ready: true, missing: [], blocked: false}));
  check(!/Meta Ads/.test(msReady), T("What we're missing: once Vesper reports its Meta keys, Meta Ads leaves the can't-see list"));
  const ad = await txt("#ads-setup"), pill = k => page.locator(`#ads-setup p:has(code:text-is("${k}")) .pill`).innerText();
  check(/One step/.test(ad) && /META_ADS_TOKEN/.test(ad) && /META_AD_ACCOUNT_ID/.test(ad) && /META_PAGE_ID/.test(ad) && !/\d{9,}/.test(ad), T("What we're missing: the Meta ads setup card names the 3 server keys (no account numbers)"));
  check(await pill("META_ADS_TOKEN") === "Missing" && await pill("META_AD_ACCOUNT_ID") === "Missing" && await pill("META_PAGE_ID") === "Set", T("setup card: each key shows Missing or Set from Vesper's own report"));

  await page.click("#tabs [data-tab=overview]"); await page.waitForSelector("#gate");
  // 4. Ship Gate: only things waiting for him, with big Approve / Reject
  await wait(() => /Ship Gate Guard: Pass/.test(document.querySelector("#gate").textContent));
  const gate = await txt("#gate");
  check(/TEST held change/.test(gate) && !/TEST feature change/.test(gate) && /Ship Gate Guard: Pass/.test(gate), T("Ship Gate: the app change that needs him, with a plain Pass from the Ship Gate Guard"));
  check(/Email to Ana\b/.test(gate) && !/Ana Runner/.test(gate) && /72 hours/.test(gate) && /TEST Vesper upgrade/.test(gate), T("Ship Gate: founder email (first name, 72h trigger) and the Vesper upgrade"));
  check(/background tasks ran automatically today/.test(gate) && /3 background tasks/.test(gate) && !(await page.isVisible("#gate details.auto li")), T("Ship Gate: routine runs fold into one collapsed line"));
  const yes = page.locator('#gate .item:has-text("TEST held change") [data-dec=yes]'), hb = await yes.boundingBox();
  check(hb && hb.height >= 48, T("Approve buttons are large (" + (hb ? Math.round(hb.height) : 0) + "px tall)"));
  await page.click('#gate details.pv summary'); check(await page.isVisible('#gate details.pv div'), T("the email preview expands"));
  await yes.click(); await page.waitForTimeout(150);
  check(/Tap again to approve/.test(await txt('#gate .item:has-text("TEST held change")')) && !cmds.some(c => c.t === "ship"), T("one tap arms Approve; nothing is sent yet"));
  await page.locator('#gate .item:has-text("TEST held change") [data-dec=yes]').click();
  await wait(() => !/TEST held change/.test(document.querySelector("#gate .gate").textContent.split("Approved")[0]));
  await page.waitForTimeout(1200);
  check(cmds.some(c => c.t === "ship" && c.n === 1), T("second tap hands Approve to Vesper as a sealed ship command (Vesper's own approval path)"));
  check(/Approved app change #1/.test(await txt("#gate")), T("the decision shows as sent, and the card leaves the gate"));
  const em = page.locator('#gate .item:has-text("Email to Ana") [data-dec=no]'); await em.click(); await page.waitForTimeout(100); await page.locator('#gate .item:has-text("Email to Ana") [data-dec=no]').click();
  await wait(() => true, null, 300); await page.waitForTimeout(500);
  const rj = cmds.find(c => c.t === "text" && /^Rejected in HQ: the email to Ana/.test(c.text));
  check(rj && /\[nudge-17\]/.test(rj.text) && !cmds.some(c => /send/i.test(c.t)), T("Reject on an email only records the decision with Vesper; nothing is sent"));
  const adCard = page.locator('#gate .item:has-text("$5.00/day Meta ad")');
  check(/\$5\.00\/day/.test(await adCard.innerText()) && /spend/i.test(await adCard.innerText()), T("Ship Gate: the staged Meta ad waits as a Spend card at $5.00/day"));
  await adCard.locator("[data-dec=yes]").click(); await page.waitForTimeout(100);
  check(!cmds.some(c => c.t === "ad"), T("one tap on the ad arms Approve; nothing is sent yet"));
  await page.locator('#gate .item:has-text("$5.00/day Meta ad") [data-dec=yes]').click(); await page.waitForTimeout(500);
  check(cmds.some(c => c.t === "ad" && c.id === "ad7" && c.v === "launch" && c.budget === 5) && !cmds.some(c => c.t === "text" && /Meta ad/.test(c.text)), T("second tap sends the sealed ad command for that one ad at $5.00/day"));
  check(/Approved the \$5\.00\/day Meta ad/.test(await txt("#gate")), T("the ad decision shows as sent"));
  check(!/[\w.+-]+@[\w-]+\.[\w.]+/.test(await page.innerText("body")), T("no email address anywhere on the page"));
  await shot("2-overview");

  // 5. alerts: relay misses its window, spend nears the cap
  telAge = 1300; spendToday = 4.2; await page.evaluate(() => HQ.syncNow());
  await wait(() => document.querySelector("[data-beat=relay]").dataset.h === "bad");
  const al = await txt("#hneeds");   // Dec 9: on Home the alerts are listed under Needs you
  check(await page.getAttribute("[data-beat=relay]", "data-h") === "bad" && /Vesper Relay hasn't checked in for \d+m/.test(al), T("relay misses its heartbeat window: red dot and a plain-English alert"));
  check(/84% of the \$5\.00 cap/.test(al), T("spend at 80%+ raises an amber alert"));
  spendToday = 5; await page.evaluate(() => HQ.syncNow()); await wait(() => /reached the \$5\.00 cap/.test(document.querySelector("#hneeds").textContent));
  check(/reached the \$5\.00 cap/.test(await txt("#hneeds")) && /paused/i.test(await txt("#hneeds")) && await page.locator("#alerts").isHidden(), T("spend at 100%: the hard-pause alert shows once on Home, under Needs you"));
  await shot("3-alerts");
  telAge = 20; spendToday = 0.67; claimed = 19; await page.evaluate(() => HQ.syncNow()); await wait(() => /19\s*of 100 spots/.test(document.querySelector("#hkpi").textContent));
  check(/19\s*of 100 spots/.test(await txt("#hkpi")), T("Founding numbers are live, never hard-coded (18 becomes 19)"));
  ends = "2026-01-01T05:00:00.000Z"; await page.evaluate(() => HQ.syncNow()); await wait(() => /offer ended/.test(document.querySelector("#hkpi").textContent));
  check(/19\s*of 100 spots taken, offer ended/.test(await txt("#hkpi")), T("once the Founding offer is over, HQ keeps the spots really taken and says it ended"));
  ends = null; await page.evaluate(() => HQ.syncNow()); await wait(() => /81 left/.test(document.querySelector("#hkpi").textContent));

  // 6. Growth & Money
  await at("score"); await page.waitForSelector("#score");
  const sc = await txt("#score"), rows = await page.$$eval("#score .hbar b", L => L.map(b => b.textContent));
  check(rows[0] === "Retention" && rows.includes("Run clubs & gyms") && /retired/.test(sc), T("Worker Scorecard ranked by progress to target, retired worker shown (" + rows.join(", ") + ")"));
  const scv = await page.$$eval("#score .hbar", L => Object.fromEntries(L.map(h => [h.querySelector("b").textContent, h.querySelector(".v").textContent])));
  check(scv["Retention"] === "9 / 18" && scv["Organic social"] === "5 sign-ups, 1 first workout" && scv["Search & app store"] === "0 sign-ups, 0 first workouts" && !/\bof\b|None|undefined|null|NaN/.test(Object.values(scv).join(" ")), T("scorecard numbers: growth workers show their sign-ups text, Retention keeps value / of (" + JSON.stringify(scv) + ")"));
  if (SHOTS) await pic(page, "#score", {path: `${SHOTS}/${name}-4b-score.png`, style: "#bar, #toast { visibility: hidden !important; }"});
  const dir = await page.$$eval("#score .drow", L => L.map(r => r.textContent.trim()));
  check(dir.length === 2 && /^✓\s*Directive checklist in HQ · done Dec 2/.test(dir[0]) && /^○\s*Retention email off$/.test(dir[1]) && /1 of 2 done/.test(sc + await txt("#score")),
    T("directive checklist: shown inside the Growth workers card, ticks and done dates (" + JSON.stringify(dir) + ")"));
  check(await page.getAttribute('#score .row:has-text("Run clubs") .meter', "data-h") === "off" && await page.getAttribute('#score .row:has-text("Organic social") .meter', "data-h") === "ok", T("scorecard colors: winners green, auto-retired gray"));
  check(/Instagram followers/.test(await txt("#channels")) && /\b73\b/.test(await txt("#channels")) && /Not connected yet/.test(await txt("#channels")), T("channel breakdown with Meta Ads and TikTok marked not connected"));
  const soc = await txt("#socials");
  check(/Social media/.test(soc) && /\b73\b/.test(soc) && /@milesetapp · 21 posts/.test(soc) && /Mileset Page/.test(soc) && /195/.test(soc) && /Accounts reached/.test(soc), T("Social media: Instagram and Facebook followers and the last 7 days"));
  check((await page.$$eval('#socials [data-soc=instagram] .sposts .row', L => L.length)) === 2 && /Reel/.test(soc) && /38 reached · 90 views · 4 likes · 0 comments · 1 save(?!s)/.test(soc) && (await page.$$eval('#socials a.so', L => L.map(a => a.target + " " + a.rel + " " + a.href))).every(x => /^_blank noopener noreferrer https:\/\/www\.(instagram|facebook)\.com\//.test(x)), T("Social media: recent posts with their numbers and an Open link to each"));
  check(/TikTok/.test(await txt('#socials [data-soc=tiktok]')) && /Not connected yet/.test(await txt('#socials [data-soc=tiktok]')) && await page.locator("#socials .bars").count() === 2 && /Read only/.test(soc), T("Social media: TikTok says not connected yet, followers and reach charts, read only"));
  if (SHOTS) await pic(page, "#socials", {path: `${SHOTS}/${name}-4a-social.png`, style: "#bar, #toast { visibility: hidden !important; }"});
  check(/Friend's invite/.test(await txt("#sources")) && /Direct visit/.test(await txt("#sources")) && /Instagram/.test(await txt("#sources")) && !/_/.test(await txt("#sources")) && /415 website/.test(await txt("#history")) && await page.locator("#history .bars").count() === 2, T("sign-up sources in plain words, daily spend history and visits"));
  check(await page.locator("#history .bars .val").count() === 44 && (await page.$$eval("#history .bars:not(.money) .val", L => L.map(e => e.textContent)))[13] === "51", T("every bar in Day by day shows its number (30 spend + 14 visits)"));
  // 6a. Duet usage (Matthew, Dec 1: "make sure that we're tracking the duet usage on my headquarters")
  const us = await txt("#usage"), uro = await txt("#usage [data-chart=use] .ro");
  check(/Duet usage/.test(us) && /Today\s*238 min\s*12 runs/.test(us) && /Last 7 days\s*1,191 min\s*143 runs/.test(us) && /Most used this week\s*Ship gate\s*1,048 min/.test(us),
    T("Duet usage: today and the last 7 days of Claude plan minutes and runs, from Vesper's run log (" + us.split("\n").slice(0, 8).join(" / ") + ")"));
  check(await page.locator("#usage [data-chart=use] .vcol").count() === 7 && await page.locator("#usage [data-chart=use] .vcol.on").count() === 1
    && await page.locator("#usage [data-chart=use] .vcol").nth(6).getAttribute("class").then(c => /\bon\b/.test(c)) && /: 238 min$/.test(uro.trim()), T("Duet usage: 7 daily bars with today highlighted (" + uro.trim() + ")"));
  await page.locator("#usage [data-chart=use] .vcol").nth(6).click(); await page.waitForTimeout(100);
  check(/Last 7 days: 1191 min/.test(await txt("#usage [data-chart=use] .ro")), T("Duet usage: tapping today again shows the week's total"));
  check(/Ship gate\s*11 runs · 222 min\s*135 runs · 1,048 min/.test(await txt('#usage tr[data-use="worker"]')) && /Nightly audit/.test(us) && /Growth Sprint\s*–\s*1 run · 5 min/.test(await txt('#usage tr[data-use="growth-sprint"]')), T("Duet usage: a row per job with today and the week"));
  check(/Claude Duet itself/.test(us) && !/Not tracked/.test(us) && /7:30 brief/.test(us) && /counts work, not time/.test(us), T("Duet usage: Duet's own part shows real counts, never 'Not tracked'"));
  const dk = await txt("#usage h3 + .kv");
  check(/Today\s*14\s*pieces of work logged/.test(dk) && /Last 7 days\s*141\s*at least, counting began/.test(dk) && /Last activity\s*12 min ago\s*active today/.test(dk), T("Duet usage: Duet's work today, this week (marked 'at least' before counting began) and last activity (" + dk.replace(/\s+/g, " ") + ")"));
  check(await page.locator("#usage [data-chart=duet] .vcol").count() === 4 && /: 14 pieces of work$/.test((await txt("#usage [data-chart=duet] .ro")).trim())
    && await page.locator("#usage [data-chart=duet] .vcol").nth(3).getAttribute("class").then(c => /\bon\b/.test(c)), T("Duet usage: a bar per day since counting began, today highlighted"));
  await shot("4-growth");

  // 6a. Dec 1: Meta Ads shows Vesper's real status and the ad he boosted himself; workers show Did today / Next
  const adsBefore = PRIV.hq2.ads, cardsBefore = SC.cards;
  PRIV.hq2.ads = {ready: true, missing: [], blocked: false, cap: 5, pause_at: 10, synced_at: iso(25), last_sync: {at: iso(25), ok: true, error: ""}, live: null, staged: [], recent: [], today: 0, spend_total: 0, clicks_total: 0, signups_total: 0,
    card: {mode: "live", at: iso(25), error: "", campaigns: [   // Dec 7: the Meta ads card, with the numbers Meta reported for ad account ...7489 on Dec 7
      {id: "c_intro", name: "Mileset intro Reel to sign-up (Dec 3)", status: "active", daily_cap: 5, end: "2026-12-11T02:00:00Z", src: ["ig_intro_ad"], signups: 0, cps: null, today: {spend: 1.27, impressions: 135, reach: 128, link_clicks: 13, cpc: 0.1, ctr: 9.63, cpm: 9.41, freq: 1.05}, d7: {spend: 24.77, impressions: 2174, reach: 1830, link_clicks: 133, cpc: 0.19, ctr: 6.12, cpm: 11.39, freq: 1.19}, life: {spend: 26.04, impressions: 2309, reach: 1891, link_clicks: 146, cpc: 0.18, ctr: 6.32, cpm: 11.28, freq: 1.22},
       ads: [{id: "a_intro", name: "Intro Reel v1", status: "active", src: "ig_intro_ad", signups: 0, cps: null, today: {spend: 1.27, impressions: 135, reach: 128, link_clicks: 13, cpc: 0.1, ctr: 9.63, cpm: 9.41, freq: 1.05}, d7: {spend: 24.77, impressions: 2174, reach: 1830, link_clicks: 133, cpc: 0.19, ctr: 6.12, cpm: 11.39, freq: 1.19}, life: {spend: 26.04, impressions: 2309, reach: 1891, link_clicks: 146, cpc: 0.18, ctr: 6.32, cpm: 11.28, freq: 1.22}}]},
      {id: "c_leg3", name: "Leg day direct to sign-up v3 (Dec 3)", status: "paused", daily_cap: null, end: "2026-12-08T04:59:00Z", src: [], signups: null, cps: null, today: {spend: 0, impressions: 0, reach: 0, link_clicks: 0, cpc: null, ctr: null, cpm: null, freq: null}, d7: {spend: 0, impressions: 0, reach: 0, link_clicks: 0, cpc: null, ctr: null, cpm: null, freq: null}, life: {spend: 0, impressions: 0, reach: 0, link_clicks: 0, cpc: null, ctr: null, cpm: null, freq: null},
       ads: [{id: "a_leg3", name: "Leg day direct to sign-up v3", status: "campaign_paused", src: "", signups: null, cps: null, today: {spend: 0, impressions: 0, reach: 0, link_clicks: 0, cpc: null, ctr: null, cpm: null, freq: null}, d7: {spend: 0, impressions: 0, reach: 0, link_clicks: 0, cpc: null, ctr: null, cpm: null, freq: null}, life: {spend: 0, impressions: 0, reach: 0, link_clicks: 0, cpc: null, ctr: null, cpm: null, freq: null}}]},
      {id: "c_leg", name: "Leg day boost v2 (Dec 1)", status: "paused", daily_cap: null, end: "2026-12-08T04:59:00Z", src: [], signups: null, cps: null, today: {spend: 0, impressions: 0, reach: 0, link_clicks: 0, cpc: null, ctr: null, cpm: null, freq: null}, d7: {spend: 2.43, impressions: 138, reach: 134, link_clicks: 9, cpc: 0.27, ctr: 6.52, cpm: 17.61, freq: 1.03}, life: {spend: 2.43, impressions: 138, reach: 134, link_clicks: 9, cpc: 0.27, ctr: 6.52, cpm: 17.61, freq: 1.03},
       ads: [{id: "a_leg", name: "Instagram post: Leg day used to wreck my long...", status: "campaign_paused", src: "", signups: null, cps: null, today: {spend: 0, impressions: 0, reach: 0, link_clicks: 0, cpc: null, ctr: null, cpm: null, freq: null}, d7: {spend: 2.43, impressions: 138, reach: 134, link_clicks: 9, cpc: 0.27, ctr: 6.52, cpm: 17.61, freq: 1.03}, life: {spend: 2.43, impressions: 138, reach: 134, link_clicks: 9, cpc: 0.27, ctr: 6.52, cpm: 17.61, freq: 1.03}}]}]},
    outside: [{id: "52551338018998", name: "Instagram post: Leg day used to wreck my long...", status: "active", created: iso(200), today: {spend: 0, impressions: 0, reach: 0, clicks: 0}, total: {spend: 0, impressions: 0, reach: 0, clicks: 0}, signups: null, app_link: false, cta: "view_instagram_profile", error: false}]};
  SC.cards = SC.cards.map(c => ({...c, did: ["re-scored: 1 of 5 sign-ups from social that go on to train (up)", "drafted today's piece of \"lead with the first workout\" (saved for review, not sent)"], did_at: "08:36", model: "plain code, Sonnet",
    next: "this afternoon: check today's draft against its limits and the retired angles", draft: c.key === "social" ? "Leg day used to wreck my long run. Not anymore." : "", draft_check: ""}));
  Object.assign(SC, {slots: ["8:35", "14:05", "19:05"], ai_today: 0.09, ai_limit: 0.6, models_today: {Sonnet: {runs: 7, usd: 0.09}}});
  await page.reload(); await at("channels"); await page.waitForSelector("#channels");
  await wait(() => /Leg day/.test(document.querySelector("#channels").textContent));
  const chm = await txt("#channels");
  check(/Connected/.test(chm) && /Checked/.test(chm) && /Leg day used to wreck/.test(chm) && /Meta is still getting it ready/.test(chm) && /Instagram profile, not the app/.test(chm) && !/can't reach Meta/.test(chm) && !/\d{12,}/.test(chm),
    T("Meta Ads: connected with the last check, the leg-day boost from Ads Manager with spend, reach, clicks and sign-ups (no ids)"));
  await at("adscard"); await wait(() => /intro Reel/.test((document.querySelector("#adscard") || {}).textContent || ""));
  const adc = await txt("#adscard"), cell = (r, i) => page.locator(`#adscard .adc[data-k=c_intro] > table tr:has(td:text-is("${r}")) td`).nth(i).innerText();
  check(/Live/.test(adc) && /Last updated/.test(adc) && /Mileset intro Reel to sign-up/.test(adc) && /Intro Reel v1/.test(adc) && /Running/.test(adc) && /Daily cap \$5\.00\/day/.test(adc) && /Never delivered/.test(adc) && /ends /.test(adc) && /Leg day boost v2/.test(adc) && /Paused/.test(adc),
    T("Meta ads card: live, last updated, each campaign with status, daily cap and end date"));
  check(await cell("Spend", 1) === "$1.27" && await cell("Spend", 2) === "$24.77" && await cell("Spend", 3) === "$26.04" && await cell("Impressions", 3) === "2,309" && await cell("Reach", 3) === "1,891"
    && await cell("Frequency", 3) === "1.22" && await cell("Link clicks", 3) === "146" && await cell("CPC", 3) === "$0.18" && await cell("CTR", 3) === "6.32%" && await cell("CPM", 3) === "$11.28",
    T("Meta ads card: spend today / 7 days / lifetime, impressions, reach, frequency, link clicks, CPC, CTR and CPM"));
  check(await cell("Sign-ups", 1) === "?src=ig_intro_ad" && await cell("Sign-ups", 2) === "0" && await cell("Cost per sign-up", 2) === "none for $26.04"
    && await page.locator('#adscard .adc[data-k=c_leg] > table tr:has(td:text-is("CPC")) td').nth(1).innerText() === "–" && await page.locator("#adscard details[data-k=a_intro]:not([open])").count() === 1 && await page.locator("#adscard .adc[data-k=c_leg3] table").count() === 0
    && !/\d{12,}|NaN|Infinity|undefined/.test(adc), T("Meta ads card: sign-ups from ?src=ig_intro_ad, 'none for $26.04' with no sign-ups, '–' for no clicks, a lone ad folded (same numbers), a never-run campaign as one line, no ids, NaN or Infinity"));
  const g = (c, r, i) => page.locator(`#adscard .adc[data-k=${c}] > table tr:has(td:text-is("${r}")) td`).nth(i).getAttribute("data-g");
  check(await g("c_intro", "CPC", 3) === "good" && await g("c_intro", "CTR", 3) === "good" && await g("c_intro", "CPM", 3) === "good" && await g("c_intro", "Frequency", 3) === "good"
    && await g("c_intro", "Cost per sign-up", 2) === "bad" && await g("c_leg", "CPM", 3) === "okay" && await g("c_leg", "CPC", 1) === null && await g("c_leg", "Cost per sign-up", 2) === null
    && await g("c_intro", "Spend", 3) === null && await g("c_intro", "Reach", 3) === null && /needs a look/.test(adc),
    T("Meta ads card: green/yellow/red on CPC, CTR, CPM, frequency and cost per sign-up ($26 with no sign-ups is red), none on spend or reach, none with no data, and a key"));
  const gc = await page.evaluate(() => [...document.querySelectorAll("#adscard td[data-g]")].map(e => e.dataset.g + "=" + getComputedStyle(e).color));
  check(gc.some(x => x === "good=rgb(63, 207, 142)") && gc.some(x => x.startsWith("okay=rgb(245, 184, 74)")) && gc.some(x => x.startsWith("bad=rgb(255, 90, 106)")), T("Meta ads card: good is green, okay yellow, needs a look red"));
  if (SHOTS){ await page.evaluate(() => document.getElementById("bar").style.position = "static"); await pic(page, "#adscard", {path: SHOTS + "/" + name + "-meta-ads-card.png"}); await page.evaluate(() => document.getElementById("bar").style.position = ""); }
  const scw = await txt("#score");
  check(/Did today:/.test(scw) && /Next:/.test(scw) && /Sonnet/.test(scw) && /Draft for review/.test(scw) && /run on their own at 8:35, 14:05, 19:05/.test(scw) && /AI today: \$0\.09 of \$0\.60/.test(scw) && !/on your go|waiting on you/i.test(scw),
    T("Growth workers: each shows Did today and Next, the models used, and the daily runs (never 'waiting on you')"));
  await shot("4b-growth-live");
  await at("money");   // Money lives in Settings, Budgets. It was on Growth & Money before the redesign
  check(/Your own ad from Ads Manager is running/.test(await txt("#money")), T("Money: an ad made in Ads Manager is mentioned beside the engine's cap"));
  await shot("4c-overview-live");
  PRIV.hq2.ads = {...adsBefore, card: {mode: "reported", at: null, error: "no Meta key on the server", lines: [{t: iso(300), source: "duet", summary: "Claude Code: Intro Reel v1 budget lowered to $5/day, ends Thu Dec 10 9 PM ET"}]}};
  SC.cards = cardsBefore; for (const k of ["slots", "ai_today", "ai_limit", "models_today"]) delete SC[k];
  await page.reload(); await at("adscard"); await page.waitForSelector("#adscard");
  await wait(() => /Last reported/.test(document.querySelector("#adscard").textContent));
  const adr = await txt("#adscard");
  check(/Last reported/.test(adr) && /Not a live read/.test(adr) && /no Meta key/.test(adr) && /budget lowered to \$5\/day/.test(adr) && /5 h ago/.test(adr) && !/Live\b/.test(adr.replace(/live read/i, "")),
    T("Meta ads card: with no Meta key, the latest ads notes labelled 'last reported' with their time"));
  if (SHOTS){ await page.evaluate(() => document.getElementById("bar").style.position = "static"); await pic(page, "#adscard", {path: SHOTS + "/" + name + "-meta-ads-card-reported.png"}); await page.evaluate(() => document.getElementById("bar").style.position = ""); }
  PRIV.hq2.ads = adsBefore;
  await page.reload(); await at("score"); await page.waitForSelector("#score");

  // 6b. The office: one desk per agent with live status; paused and retired look calm, not broken
  await at("office"); await page.waitForSelector("#office .desk");
  const desk = id => txt(`#office .desk[data-desk="${id}"]`), of = await txt("#office");
  check(/Front office/.test(of) && /Workers/.test(of) && /Computers/.test(of) && /\d+ working · \d+ idle · \d+ paused/.test(of), T("office: front office, workers and computers, with a one-line headcount"));
  check(/Working/.test(await desk("duet")) && /Last activity 12 min ago · 5 updates today/.test(await desk("duet")), T("office: Claude Duet's desk shows Working and its last activity"));
  check(/Online/.test(await desk("vesper")) && /Next ship gate/.test(await desk("vesper")), T("office: Vesper online, with the next ship gate time"));
  check(await page.getAttribute('#office .desk[data-desk="instagram"]', "data-st") === "paused" && /Paused/.test(await desk("instagram")) && /Turned off, no runs scheduled/.test(await desk("instagram")) && !/missed|late|stuck/i.test(await desk("instagram")), T("office: a paused worker reads Paused and turned off, never missed or stuck"));
  check(/Online|Busy/.test(await desk("stark")) && /Asleep or off/.test(await desk("mac")) && await page.getAttribute('#office .desk[data-desk="mac"]', "data-st") === "asleep", T("office: Stark online, a quiet Mac is grey 'Asleep or off'"));
  await page.click('#office .desk[data-desk="worker"] summary'); await page.waitForTimeout(100);
  check(await page.isVisible('#office .desk[data-desk="worker"] .dh, #office .desk[data-desk="worker"] .dh0'), T("office: tapping a desk opens its last few jobs"));
  await shot("4b-office");

  // 6c. The live board (Matthew, Dec 1: "build it but make it smooth and steady and live, it shouldnt be confusing")
  await page.waitForSelector("#live .stage b[data-n]"); await wait(() => [...document.querySelectorAll("#live .stage b[data-n]")].map(b => b.textContent).join() === "415,3,9,7");
  const lv = await txt("#live"), lane = n => txt(`#live [data-lane=${n}]`);
  check(/Live · updated/.test(await txt("#live .lv-st")) && await page.getAttribute("#live .lv-st", "data-h") === "ok", T("live board: says it's live and how fresh"));
  check(/People find us[\s\S]*415[\s\S]*They join[\s\S]*3[\s\S]*First workout[\s\S]*9[\s\S]*Keep training[\s\S]*7/i.test(lv), T("live board: the business flow shows visits, sign-ups, first workouts and active members"));
  check(/Claude Duet/.test(await lane("run")) && /Growth Sprint/.test(await lane("run")) && /Next up:/.test(await lane("run")), T("live board: Running now shows Duet, the worker mid-run and who's next"));
  check(/Waiting on you/.test(await lane("wait")) && await page.locator("#live [data-list=wait] li").count() >= 1, T("live board: Waiting on you lists what needs him"));
  const dn = await lane("done");
  check(/Reel captions/.test(dn) && !/Claude Code:/.test(dn) && /Sent 3 founding invites/.test(dn) && /#118 live/.test(dn), T("live board: Done today mixes the shared activity log with worker runs, in plain words"));
  check(await page.locator('#live [data-list=done] li[data-tone=bad]').count() >= 1, T("live board: a failure today is marked"));
  check(!/[\w.+-]+@[\w-]+\.[\w.]+/.test(await page.innerText("body")), T("live board: no email address on screen"));
  await page.click('#live .stage[data-stage=join]'); await wait(() => document.querySelector("#live .sjobs.open"));
  check(/founding invites/.test(await txt("#live .sjobs")) && await page.getAttribute('#live .stage[data-stage=join]', "aria-expanded") === "true", T("live board: tapping a stage shows today's work that helps it"));
  await page.click('#live .stage[data-stage=join]');
  await page.click('#live [data-list=team] li[data-agent=stark]'); await wait(() => document.querySelector("#lb-sheet.in"));
  const sh = await txt("#lb-sheet .lbs");
  check(/Stark/.test(sh) && /went wrong today/.test(sh) && /Instagram post failed/.test(sh), T("live board: tapping a teammate opens their day, failures first"));
  await page.keyboard.press("Escape"); await wait(() => document.querySelector("#lb-sheet").hidden);
  check(await page.isHidden("#lb-sheet"), T("live board: Escape closes the teammate sheet"));
  await page.click('#live [data-list=team] li[data-agent=growth-sprint]'); await wait(() => document.querySelector("#lb-sheet.in"));
  check(/Growth Sprint/.test(await txt("#lb-sheet .lbs")) && /Next run|Working|Idle/.test(await txt("#lb-sheet .lbs")), T("live board: a worker's sheet shows its status and next run"));
  await page.click("#lb-sheet .lbs-x"); await wait(() => document.querySelector("#lb-sheet").hidden);
  // steady: a new event slides in without redrawing the rows already there
  await page.evaluate(() => { for (const li of document.querySelectorAll("#live li")) li.__keep = 1; });
  evs = [[iso(0.2), "vesper", "content", "Queued tomorrow's carousel"], ...evs]; await page.evaluate(() => HQ.syncNow());
  await wait(() => /tomorrow's carousel/.test(document.querySelector("#live [data-lane=done]").textContent));
  const kept = await page.evaluate(() => { const L = [...document.querySelectorAll("#live [data-list=done] li")]; return {neu: L.filter(li => !li.__keep).length, old: L.filter(li => li.__keep).length}; });
  check(/tomorrow's carousel/.test(await lane("done")) && kept.neu === 1 && kept.old >= 5, T("live board: new activity slides in; rows already showing stay put (" + JSON.stringify(kept) + ")"));
  telAge = 1300; await page.evaluate(() => HQ.syncNow()); await wait(() => document.querySelector("#live.stale"));
  check(/Not live/.test(await txt("#live .lv-st")) && await page.locator("#live.stale").count() === 1, T("live board: old data is said out loud and dimmed"));
  telAge = 20; await page.evaluate(() => HQ.syncNow()); await wait(() => !document.querySelector("#live.stale"));
  await page.click('#live [data-lb-go]').catch(() => {}); await page.waitForTimeout(150);
  check(await page.getAttribute("#tabs [data-tab=approvals]", "aria-selected") === "true" || !(await page.isVisible("#live [data-lb-go]")), T("live board: Open Approvals goes to the Approvals tab"));
  await at("live"); await page.waitForSelector("#live");
  await shot("4c-live-board");

  // 6d. The live office (Matthew, Dec 1: "each little agent ... as a person, animated obviously, working like a whole office",
  //     "a very cool layout on my desktop while it's just chilling", "maximized, to its highest potential ... and live")
  await page.waitForSelector("#ao canvas"); await wait(() => typeof HQ !== "undefined" && HQ.office && HQ.office.agents().length >= 7 && HQ.office.layout());
  const ag = await page.evaluate(() => HQ.office.agents()), byId = Object.fromEntries(ag.map(a => [a.id, a]));
  check(["duet", "vesper", "worker", "growth-sprint", "instagram", "stark", "mac"].every(id => byId[id]) && !byId.clubs, T("live office: a person at a desk for every agent, Stark and the Mac included (" + ag.length + ")"));
  check(new Set(ag.map(a => a.team)).size >= 4 && (await page.evaluate(() => HQ.office.layout().rooms)).includes("boss"), T("live office: a room per team plus your corner office"));
  check(byId.duet.st === "work" && /Reel captions/.test(byId.duet.task) && !/Claude Code:/.test(byId.duet.task), T("live office: Claude Duet is typing, its bubble says what it's on in plain words"));
  check(byId.instagram.st === "paused" && byId.mac.st === "asleep" && byId.stark.task !== undefined, T("live office: paused and asleep agents sit still, not working"));
  check(await page.evaluate(() => HQ.office.waiting()) >= 1, T("live office: your desk counts what waits on your yes"));
  const sz = await page.evaluate(() => { const c = document.querySelector("#ao canvas"), r = c.getBoundingClientRect(); return {w: r.width, h: r.height, box: document.querySelector("#ao").clientWidth}; });
  check(sz.w >= sz.box - 2 && sz.h >= 480, T("live office: the scene fills the width and most of the screen (" + Math.round(sz.w) + "x" + Math.round(sz.h) + ")"));
  check(/working/.test(await page.getAttribute("#ao canvas", "aria-label")) && await page.locator("#ao .ao-sr [data-ao-who]").count() === ag.length, T("live office: screen readers get a summary and a button per person"));
  await page.locator("#ao").scrollIntoViewIfNeeded(); await page.waitForTimeout(400);
  // Matthew, Dec 1 evening: "more detailed, as much as possible and interactive, like seriously, cool"
  const tap = async id => { const p = await page.evaluate(async i => { let p = HQ.office.where(i); if (p.y < 90 || p.y > innerHeight - 60){ scrollBy(0, p.y - innerHeight / 2); await new Promise(r => setTimeout(r, 150)); p = HQ.office.where(i); } return p; }, id); await page.mouse.click(p.x, p.y); };
  await tap("duet"); await wait(() => !document.querySelector("#ao .ao-pop").hidden);
  const pop1 = await txt("#ao .ao-pop");
  check(/Claude Duet/.test(pop1) && /Reel captions/.test(pop1) && /Last result/.test(pop1) && /Model/.test(pop1) && !/@/.test(pop1), T("live office: tapping a person shows what they're doing now, their last result and model"));
  await page.click("#ao .ao-pop [data-ao-day]"); await wait(() => document.querySelector("#lb-sheet.in"));
  check(/Claude Duet/.test(await txt("#lb-sheet .lbs")) && await page.isHidden("#ao .ao-pop"), T("live office: 'Their full day' opens the teammate sheet"));
  await page.keyboard.press("Escape"); await wait(() => document.querySelector("#lb-sheet").hidden);
  await tap("obj:clock"); await wait(() => !document.querySelector("#ao .ao-pop").hidden);
  check(/wait/.test(await txt("#ao .ao-pop")) && await page.evaluate(() => HQ.office.objects().length) >= 12, T("live office: objects are tappable too, the clock says what waits on you (" + await page.evaluate(() => HQ.office.objects().length) + " objects)"));
  await page.keyboard.press("Escape"); await wait(() => document.querySelector("#ao .ao-pop").hidden);
  await tap("boss"); await wait(() => !document.querySelector("#ao .ao-pop").hidden);
  check(/Your desk/.test(await txt("#ao .ao-pop")) && await page.locator("#ao .ao-pop [data-ao-apv]").count() === 1, T("live office: your desk lists what waits, with Open Approvals"));
  if (SHOTS) await pic(page, "#ao", {path: `${SHOTS}/${name}-4c-office-pop.png`});
  await page.keyboard.press("Escape"); await wait(() => document.querySelector("#ao .ao-pop").hidden);
  await page.click('#ao [data-ao-z="in"]'); await page.waitForTimeout(500);
  check((await page.evaluate(() => HQ.office.cam().s)) > 1.4 && await page.isVisible('#ao [data-ao-z="fit"]'), T("live office: zoom in works, with a way back to the whole office"));
  await page.click('#ao [data-ao-z="fit"]'); await wait(() => HQ.office.cam().s === 1);
  check(await page.evaluate(() => HQ.office.cam().s) === 1, T("live office: 'Whole office' zooms back out"));
  await tap("room:eng"); await wait(() => HQ.office.focus() === "eng" && !document.querySelector("#ao .ao-room").hidden);
  check(/Engineering/.test(await txt("#ao .ao-room")) && /working/.test(await txt("#ao .ao-room")), T("live office: tapping a room steps inside and says who's there"));
  await page.waitForTimeout(700); if (SHOTS) await page.screenshot({path: `${SHOTS}/${name}-4f-office-room.png`});
  await page.keyboard.press("Escape"); await wait(() => HQ.office.focus() === null && document.querySelector("#ao .ao-room").hidden);
  check(await page.evaluate(() => HQ.office.focus()) === null, T("live office: Escape steps back out of the room"));
  check(await page.getAttribute("#ao [data-ao-snd]", "aria-pressed") === "false" && await page.evaluate(() => HQ.office.sound()) === false, T("live office: sound starts off"));
  await page.waitForTimeout(500);
  if (SHOTS) await pic(page, "#ao", {path: `${SHOTS}/${name}-4d-office.png`});
  await page.click("#ao [data-ao-full]"); await wait(() => !document.querySelector("#ao-amb").hidden && document.querySelector("#ao-amb .aa-stage canvas"));
  await wait(() => [...document.querySelectorAll("#ao-amb .aa-tick dd")].map(d => d.textContent).join() === "19,9,81,1");
  check([...await page.locator("#ao-amb .aa-tick dd").allInnerTexts()].join() === "19,9,81,1" && /Members[\s\S]*First workouts[\s\S]*Founding spots left[\s\S]*Sign-ups/.test(await txt("#ao-amb .aa-tick")), T("full screen: live ticker with members, first workouts, Founding spots left and sign-ups"));
  check(/waits? for your yes/.test(await txt("#ao-amb .aa-w")) && await page.locator("#ao-amb .aa-w li").count() >= 1, T("full screen: what waits on your yes is pinned at the top"));
  check(/Reel captions/.test(await page.textContent("#ao-amb .aa-run")) && !/@/.test(await page.textContent("#ao-amb .aa-run")), T("full screen: the latest activity runs along the bottom, no email addresses"));
  check(await page.evaluate(() => { const c = document.querySelector("#ao-amb canvas").getBoundingClientRect(); return c.width <= innerWidth && document.documentElement.scrollWidth <= innerWidth + 1; }), T("full screen: nothing spills sideways"));
  await page.waitForTimeout(1200); if (SHOTS) await page.screenshot({path: `${SHOTS}/${name}-4e-ambient.png`});
  await page.keyboard.press("Escape"); await wait(() => document.querySelector("#ao-amb").hidden);
  check(await page.isHidden("#ao-amb") && await page.locator("#ao .ao-home canvas").count() === 1, T("full screen: Escape puts the office back on the tab"));

  // 6e. The mail desk (Matthew, Dec 3: "an interactive email inbox in the office ... see if there are any actuall people
  //     responses to our outreach emails and ... the thread of messages you reply with")
  await wait(() => HQ.inbox && HQ.inbox.badge().ready, null, 12000);
  const mb = await page.evaluate(() => HQ.inbox.badge()), mailReads = cmds.filter(c => c.t === "read" && c.q === "mail");
  check(mb.ready && mb.n === 3 && mb.turn === 1 && mailReads.length >= 1 && mailReads.every(c => !c.pk && !c.pkw), T("mail desk: the office reads the inbox quietly (no Face ID) and counts 3 new replies, 1 waiting on us"));
  const deskId = await page.evaluate(() => (HQ.office.objects().find(o => o.k === "mail" && o.room === "front") || {}).id || "");
  check(deskId && await page.evaluate(() => HQ.office.mailDesk()), T("mail desk: a mail desk stands in the front office (" + (deskId || await page.evaluate(() => HQ.office.objects().map(o => o.k + "@" + o.room).join(" "))) + ")"));
  check(/^3$/.test((await txt('#ao [data-ao-mail] .ao-mn')).trim()) && /3 new replies/.test(await page.getAttribute('#ao [data-ao-mail]', "aria-label")), T("mail desk: the mail button carries the new-reply count"));
  if (SHOTS){ await page.locator("#ao").scrollIntoViewIfNeeded(); await page.waitForTimeout(300); await pic(page, "#ao", {path: `${SHOTS}/${name}-4g-office-mail-desk.png`}); await logShot(page, `${name}-4g-office-mail-desk`, "#ao"); }
  await tap("obj:" + deskId); await wait(() => HQ.inbox.isOpen() && document.querySelectorAll("#mi-sheet [data-mi-open]").length);
  const mi = await txt("#mi-sheet");
  check(await page.evaluate(() => HQ.inbox.isOpen()) && /Mail desk/.test(mi) && /2 people have replied to our emails, 1 waiting on us \(3 new\)/.test(mi), T("mail desk: tapping the desk opens the inbox with a plain summary"));
  check(await page.locator("#mi-sheet [data-mi-open]").count() === 3 && /Ana Ruiz[\s\S]*Your turn/.test(mi) && !/Dee|Eli|Fay/.test(await txt("#mi-sheet .mi-l")), T("mail desk: replies only by default, the one waiting on us first and marked Your turn"));
  check(!/[\w.+-]+@[\w-]+\.[\w.]+/.test(mi) && /example\.com/.test(mi), T("mail desk: names and domains, never an email address"));
  if (SHOTS){ await page.screenshot({path: `${SHOTS}/${name}-4h-mail-desk.png`}); await logShot(page, `${name}-4h-mail-desk`); }
  await page.click('#mi-sheet [data-mi-open="g101"]'); await wait(() => document.querySelectorAll("#mi-sheet .mi-g").length >= 4);
  const th = await txt("#mi-sheet .mi-v"), kinds = await page.evaluate(() => [...document.querySelectorAll("#mi-sheet .mi-msgs > *")].map(e => e.classList.contains("us") ? "us" : e.classList.contains("them") ? "them" : "sys").join(","));
  check(kinds === "us,them,us,sys,them" && /We wrote/.test(th) && /group code/.test(th) && /Automatic reply/.test(th), T("mail desk: a thread shows what we sent, their reply, what we sent after, and auto-replies as a small note (" + kinds + ")"));
  check((await page.locator('#mi-sheet .mi-foot a').count()) === 0 && (await page.locator('#mi-sheet [data-mi-reply-input]').count()) === 1 && (await page.locator('#mi-sheet [data-mi-send="g101"]').count()) === 1 && /hello@milesetapp\.com/.test(th) && /passcode/i.test(th), T("mail desk: Reply in Gmail is removed; replies stage on Approvals and send from hello@milesetapp.com after passcode"));
  check(await page.evaluate(() => HQ.inbox.badge().n) === 2 && await page.evaluate(() => localStorage.getItem("hq-mail-seen") || "").then(s => /g101/.test(s) && !/Ana|example|group code/.test(s)), T("mail desk: an opened thread stops counting as new; the device keeps only thread ids, no names or mail text"));
  if (SHOTS){ await page.screenshot({path: `${SHOTS}/${name}-4i-mail-thread.png`}); await logShot(page, `${name}-4i-mail-thread`); }
  if (phone){ await page.click("#mi-sheet [data-mi-back]"); await wait(() => document.querySelectorAll("#mi-sheet [data-mi-open]").length); }
  await page.click('#mi-sheet [data-mi-f="bounced"]'); await wait(() => document.querySelectorAll("#mi-sheet [data-mi-open]").length === 1);
  await page.click('#mi-sheet [data-mi-open="g106"]'); await wait(() => /never reached them/.test((document.querySelector("#mi-sheet .mi-v") || {}).innerText || ""));
  check(/never reached them/.test(await txt("#mi-sheet .mi-v")) && cmds.some(c => c.q === "mail" && c.tid === "g106"), T("mail desk: Bounced filter, and an older thread loads on tap (bounce as a plain notice)"));
  if (phone){ await page.click("#mi-sheet [data-mi-back]"); await wait(() => document.querySelectorAll("#mi-sheet [data-mi-open]").length); }
  await page.click('#mi-sheet [data-mi-f="all"]'); await page.selectOption("#mi-sheet [data-mi-tag]", "gyms-dec1"); await page.waitForTimeout(150);
  check(await page.evaluate(() => HQ.inbox.rows().length) === 4 && await page.evaluate(() => HQ.inbox.rows().every(r => r.tag === "gyms-dec1")), T("mail desk: All sent plus the batch filter shows one outreach batch"));
  check(await page.getAttribute("#mi-sheet [data-mi-tracker]", "href") === "https://docs.google.com/spreadsheets/d/TESTSHEET/edit", T("mail desk: a link to the outreach tracker"));
  check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1 && [...document.querySelectorAll("#mi-sheet .mi-p, #mi-sheet .mi-h > *, #mi-sheet .mi-sum, #mi-sheet .mi-f, #mi-sheet .mi-l li button")].every(e => e.getBoundingClientRect().right <= document.querySelector("#mi-sheet .mi-p").getBoundingClientRect().right + 1)), T("mail desk: nothing spills sideways, the close button and summary stay on screen"));
  await page.keyboard.press("Escape"); if (phone && await page.evaluate(() => HQ.inbox.isOpen())) await page.keyboard.press("Escape");
  await wait(() => !HQ.inbox.isOpen());
  check(!(await page.evaluate(() => HQ.inbox.isOpen())) && await page.evaluate(() => HQ.office.focus()) === null, T("mail desk: Escape closes it and leaves the office as it was"));
  await page.click('#ao [data-ao-mail]'); await wait(() => HQ.inbox.isOpen());
  check(await page.evaluate(() => HQ.inbox.isOpen()), T("mail desk: the mail button opens it too"));
  await page.click("#mi-sheet [data-mi-close]"); await wait(() => !HQ.inbox.isOpen());

  // 6f. The phone alert for a new email opens that email here (Dec 25, Matthew: "I hit it and nothing popped up")
  const view = () => txt("#mi-sheet .mi-v");
  await page.evaluate(k => { location.hash = "open=mail:" + k; }, KEYS.kay); await wait(() => /Which week should I start/.test((document.querySelector("#mi-sheet .mi-v") || {}).innerText || ""));
  check(/Kay Lin/.test(await view()) && /Which week should I start/.test(await view()) && await page.locator('#mi-sheet [data-mi-send="g201"]').count() === 1, T("mail alert, HQ open: the link opens that email, from somebody we never wrote to, ready to answer"));
  if (SHOTS){ await page.screenshot({path: `${SHOTS}/${name}-4j-mail-alert.png`}); await logShot(page, `${name}-4j-mail-alert`); }
  await page.click("#mi-sheet [data-mi-refresh]"); await page.waitForTimeout(1500);
  check(/Which week should I start/.test(await view()), T("mail alert: Refresh keeps the email on screen"));
  await page.click("#mi-sheet [data-mi-close]"); await wait(() => !HQ.inbox.isOpen());
  { const p2 = await ctx.newPage(); p2.on("pageerror", e => cErr.push(String(e)));   // HQ closed: the tap starts it on the link
    await p2.goto(BASE + "#open=mail:" + KEYS.desk); await p2.waitForFunction(() => /you may use the logo/.test((document.querySelector("#mi-sheet .mi-v") || {}).innerText || ""), null, {timeout: 15000}).catch(() => {});
    const v = await p2.innerText("#mi-sheet .mi-v").catch(() => "");
    check(/you may use the logo/.test(v) && /answer it from Gmail/.test(v) && await p2.locator("#mi-sheet [data-mi-reply-input]").count() === 0 && /^https:\/\/mail\.google\.com\//.test(await p2.getAttribute("#mi-sheet .mi-foot a", "href").catch(() => "")), T("mail alert, HQ closed: opens on the email; a help desk's answer goes to Gmail"));
    if (SHOTS) await p2.screenshot({path: `${SHOTS}/${name}-4k-mail-alert-partner.png`});
    await p2.click('#mi-sheet .mi-msgs [data-mi-open="g201"]'); await p2.waitForFunction(() => /Which week should I start/.test(document.querySelector("#mi-sheet .mi-v").innerText), null, {timeout: 15000}).catch(() => {});
    check(/Which week should I start/.test(await p2.innerText("#mi-sheet .mi-v")), T("mail alert: one alert for two emails leads to both"));
    await p2.evaluate(k => { location.hash = "open=mail:" + k; }, KEYS.late); await p2.waitForFunction(() => /isn't in HQ yet/.test(document.querySelector("#mi-sheet .mi-v").innerText), null, {timeout: 15000}).catch(() => {});
    const n0 = cmds.filter(c => c.tid === "k" + KEYS.late).length; await p2.click("#mi-sheet [data-mi-retry]"); await p2.waitForFunction(() => !/isn't in HQ yet/.test(document.querySelector("#mi-sheet .mi-v").innerText), null, {timeout: 5000}).catch(() => {});
    await p2.waitForFunction(() => /isn't in HQ yet/.test(document.querySelector("#mi-sheet .mi-v").innerText), null, {timeout: 15000}).catch(() => {});
    check(/isn't in HQ yet/.test(await p2.innerText("#mi-sheet .mi-v")) && await p2.locator("#mi-sheet .mi-v a").count() === 1 && cmds.filter(c => c.tid === "k" + KEYS.late).length === n0 + 1, T("mail alert: an email that isn't there yet says so, offers Gmail, and Try again asks again"));
    await p2.close();
    const c3 = await browser.newContext(ctxOpt), p3 = await c3.newPage(); await p3.goto(BASE + "#open=mail:" + KEYS.kay);
    await p3.waitForFunction(() => /locked in this browser/.test((document.querySelector("#mi-sheet") || {}).innerText || ""), null, {timeout: 15000}).catch(() => {});
    const l = await p3.innerText("#mi-sheet").catch(() => ""); if (SHOTS) await p3.screenshot({path: `${SHOTS}/${name}-4l-mail-alert-locked.png`});
    check(/locked in this browser/.test(l) && /home screen icon/.test(l) && await p3.isVisible("#mi-sheet .mi-l a"), T("mail alert, a browser without HQ's key: says how to get in and offers Gmail, never a blank page")); await c3.close(); }

  // 7. System & Logs
  await at("tools"); await page.waitForSelector("#tools");
  check(await page.locator("#tools .row").count() === 22 && /Count members with no first workout/.test(await txt("#tools")) && /Stage the \$5\.00\/day Meta ad/.test(await txt("#tools")) && /Ready/.test(await txt("#tools")) && !/_/.test(await txt("#tools")), T("System: every Vesper tool in plain words with a live status"));
  check(/Mac/.test(await txt("#devices")) && /Stark/.test(await txt("#devices")) && /Govee/.test(await txt("#devices")) && /Live/.test(await txt("#mailbox")), T("System: device controls and the encrypted mailbox"));
  // Dec 4 (Matthew: the passcode is ONLY for Approvals): the lights and device controls never ask for it
  const a00 = await page.evaluate(() => window.__pwAsks), n0 = cmds.length; await page.click('[data-govee=on]'); await page.waitForTimeout(1200);
  check(cmds.length === n0 + 1 && /control_govee/.test(cmds[cmds.length - 1].text), T("a device button only asks Vesper (which confirms before anything runs)"));
  check(await page.evaluate(() => window.__pwAsks) === a00 && !("pc" in cmds[cmds.length - 1]) && !("pw" in cmds[cmds.length - 1]) && !(await page.$("#pw-ov")),
        T("Govee lights on: sent at once with no passcode prompt and no passcode answer"));
  { const a1 = await page.evaluate(() => window.__pwAsks), n1 = cmds.length; await page.click('[data-govee=off]'); await page.waitForTimeout(1200);
    check(cmds.length === n1 + 1 && /control_govee/.test(cmds[n1].text) && await page.evaluate(() => window.__pwAsks) === a1, T("Govee lights off: no passcode prompt either")); }
  { const f = await faceCheck(page, cmds, PW);
    check(f.free >= 2 && f.bad === 0 && f.reads === 0, T(`only approvals carry an answer made from the owner passcode; lights, devices, reads and hold send none (${f.n} approvals, ${f.free} others, ${f.bad} wrong)`));
    check(f.ok, T("every passcode prompt from HQ is a password field with autocomplete off"));
    const a0 = await page.evaluate(() => window.__pwAsks), n1 = cmds.length;
    await page.evaluate(() => HQ.send({t: "ship", n: 4}, "SHIP IT 4")); await page.waitForTimeout(1200);
    check(cmds.length === n1 + 1 && !("pc" in cmds[n1]) && await page.evaluate(() => window.__pwAsks) === a0,
          T("Dec 6: a SHIP IT outside Approvals asks for no passcode (Vesper puts it on the Approvals list, where it's asked)"));
    await page.evaluate(() => { window.__pwNo = true; }); const n2 = cmds.length;
    await page.evaluate(() => HQ.sendSigned({t: "decline", ids: ["ship:4"]}, "Decline 4")); await page.waitForTimeout(400);
    check(cmds.length === n2 && await page.evaluate(() => window.__pwAsks) === a0 + 1, T("declining on Approvals asks for the passcode, and cancelling the prompt sends nothing"));
    const st = await page.evaluate(() => JSON.stringify(Object.assign({}, localStorage)) + JSON.stringify(HQ.S.out) + document.documentElement.outerHTML);
    check(!st.includes("test-only-passcode-Zq81"), T("the passcode is not left in the page or in storage")); }
  await at("rawfeed");
  { // Dec 9 HQ check: a redraw landing between the tap and its late "toggle" event closed the section again. Hold that one
    // toggle event back (as a slow phone does), redraw, and the section must stay open; then close it again for the next check.
    const stays = await page.evaluate(async () => { const d = document.querySelector("#rawfeed details"); if (!d || d.open) return "not closed at start";
      const hold = e => { e.stopImmediatePropagation(); }; window.addEventListener("toggle", hold, {capture: true, once: true});
      d.querySelector("summary").click(); HQ.v2.redraw();
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      const open = document.querySelector("#rawfeed details").open; window.removeEventListener("toggle", hold, {capture: true});
      return open; });
    check(stays === true, T("a section tapped open stays open when HQ redraws before the tap's toggle event (" + stays + ")"));
    if (stays === true){ await page.click("#rawfeed summary"); await page.waitForTimeout(80); } }
  await at("rawfeed"); await page.click("#rawfeed summary"); await page.fill("#q", "timeout"); await page.waitForTimeout(100);
  const feed = await txt("#feedlist"); check(/growth-sprint/.test(feed) && !/#118 live/.test(feed), T("raw activity feed is searchable"));
  check(/status\/growth\.json/.test(feed), T("raw technical text stays in System & Logs"));
  await shot("5-system");

  // 7b. Search on Google (hq/search.js, top of Growth & Money): every site's Google page in plain words
  await page.click("#tabs [data-tab=growth]"); await at("search"); await wait(() => /Page 6/.test((document.querySelector("#search") || {}).innerText || ""));
  const sr = await txt("#search");
  check(await page.locator("#search .srch-site").count() === 4 && /Page 6/.test(sr) && /Page 4/.test(sr) && /Not tracked/.test(sr) && /Station Splits/.test(sr), T("Search on Google: a card per site with its Google page, and the worker's title idea"));
  if (SHOTS) await page.locator("#search").screenshot({path: `${SHOTS}/${name}-4s-search.png`}).catch(() => {});

  // 8. plain words: no snake_case or raw codes outside the technical log and the exact key names he types into Vesper's server keys
  const PAGES = await page.evaluate(() => Object.entries(HQ.v2.SECTIONS).flatMap(([t, x]) => x.subs.map(([k]) => [t, k])));   // every page of every section
  for (const [t, u] of PAGES){ await page.evaluate(([a, b]) => HQ.v2.setTab(a, b), [t, u]); await page.waitForTimeout(100);
    const words = await page.evaluate(() => { const c = document.querySelector("main").cloneNode(true); for (const f of c.querySelectorAll("#rawfeed, #ads-setup code")) f.remove(); return c.innerText; });
    const bad = words.match(/\b\w+_\w+\b|\b\d{4}-\d\d-\d\d\b|awaiting_telegram/g);
    check(!bad, T(t + "/" + u + ": no underscores or raw dates on screen" + (bad ? " (" + bad.slice(0, 4).join(", ") + ")" : ""))); }

  // 9. layout
  for (const [t, u] of PAGES){ await page.evaluate(([a, b]) => HQ.v2.setTab(a, b), [t, u]); await page.waitForTimeout(100);
    check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), T(t + "/" + u + ": no sideways scroll")); }
  // 9b. Dec 25 (Matthew: "the hq won't let me see the top and is blurred"): on the Home Screen the page starts at the very top
  // of the glass, under the clock. With an iPhone's real top inset, every page starts below the clock, and what scrolls up
  // goes under a solid strip, never through the clock.
  if (phone) await page.addStyleTag({content: "body{min-height:3000px}"});
  { const cdp = await ctx.newCDPSession(page), TOP = phone ? 59 : 24;
    await cdp.send("Emulation.setSafeAreaInsetsOverride", {insets: {top: TOP, topMax: TOP, bottom: phone ? 34 : 20, bottomMax: phone ? 34 : 20}}); await page.waitForTimeout(150);
    check(await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector("#tabs").closest(".sidebar")).paddingBottom)) > 20, T("the test's iPhone insets reach the page"));
    const plainStrip = async () => { const b64 = (await page.screenshot({clip: {x: 0, y: 0, width: page.viewportSize().width, height: TOP - 1}})).toString("base64");
      return page.evaluate(async b => { const i = new Image(); i.src = "data:image/png;base64," + b; await i.decode(); const c = document.createElement("canvas"); c.width = i.width; c.height = i.height; const g = c.getContext("2d"); g.drawImage(i, 0, 0);
        const d = g.getImageData(0, 0, c.width, c.height).data; for (let k = 4; k < d.length; k += 4) if (Math.abs(d[k] - d[0]) + Math.abs(d[k + 1] - d[1]) + Math.abs(d[k + 2] - d[2]) > 6) return false; return true; }, b64); };
    for (const [t, u] of PAGES){ await page.evaluate(([a, b]) => HQ.v2.setTab(a, b), [t, u]); await page.waitForTimeout(80);
      const r = await page.evaluate(() => { scrollTo(0, 0); const y = s => { const e = document.querySelector(s); return e && e.getClientRects().length ? Math.round(e.getBoundingClientRect().top) : 999; };
        return {title: y("#pageTitle"), beats: y("#beats"), report: y("#bar .top button"), y: scrollY}; });
      check(r.y === 0 && Math.min(r.title, r.beats, r.report) >= TOP, T(t + "/" + u + ": the title, Updated and AI report start below the iPhone's clock (" + r.title + ", " + r.report + " of " + TOP + "px)"));
      if (phone){ await page.evaluate(() => scrollTo(0, 38)); check(await plainStrip(), T(t + "/" + u + ": scrolled, nothing shows through behind the clock")); } }
    await page.evaluate(() => { scrollTo(0, 0); HQ.v2.setTab("overview", "overview"); });
    await cdp.send("Emulation.setSafeAreaInsetsOverride", {insets: {}}); }
  const tw = await page.evaluate(() => { const n = document.querySelector("#tabs"), r = n.getBoundingClientRect(); return {ok: n.scrollWidth <= n.clientWidth + 1 && r.right <= innerWidth + 1 && [...n.children].every(b => b.getBoundingClientRect().right <= r.right + 1), say: innerWidth + "px wide, row " + n.clientWidth + "/" + n.scrollWidth + ": " + [...n.children].map(b => b.innerText.replace(/\s+/g, " ") + " " + Math.round(b.getBoundingClientRect().width)).join(", ")}; });
  check(tw.ok, T("the tab row fits, Approvals count included (" + tw.say + ")"));
  check(!cErr.length, T("no console errors" + (cErr.length ? ": " + cErr.slice(0, 3).join(" | ") : "")));
  await browser.close();
}
let srvUrl = null;
function serve(){ if (srvUrl) return srvUrl;
  const TYPES = {html: "text/html", js: "text/javascript", css: "text/css", woff2: "font/woff2", json: "application/json", png: "image/png", webmanifest: "application/manifest+json"};
  const srv = http.createServer((q, r) => { const f = here("../") + decodeURIComponent(new URL(q.url, "http://x").pathname).replace(/^\/+/, "").replace(/\/$/, "/index.html");
    if (f.includes("..") || !fs.existsSync(f) || fs.statSync(f).isDirectory()){ r.writeHead(404); return r.end(); }
    r.writeHead(200, {"Content-Type": TYPES[f.split(".").pop()] || "application/octet-stream"}); fs.createReadStream(f).pipe(r); });
  return srvUrl = new Promise(k => srv.listen(0, "127.0.0.1", () => k(`http://127.0.0.1:${srv.address().port}`))); }

await run("phone", {viewport: {width: 390, height: 844}, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"}, true);
await run("desktop", {viewport: {width: 1366, height: 900}}, false);
console.log(ok.length + " passed, " + errs.length + " failed");
if (errs.length){ console.log("FAILED:\n- " + errs.join("\n- ")); process.exit(1); }
console.log("HQ v2 OK: heartbeat bar, alerts, five tabs, bar graphs, the office, Ship Gate hand-off, live numbers, not-connected labels, phone + desktop");
process.exit(0);
