// "Report answer" asks what was wrong (Dec 29, 2026, Boss: "Yes, add it"; held for Build 13 as `whyrep`). The real server on a throwaway
// database, the real app and the real HQ page, made-up people only. What must hold: a report goes in whichever way the sheet is closed;
// the note and the question go only with Send; an older app's report (answer only) still works; the reason is first in the alert and HQ.
//   cd api && node ../tests/coach_report.mjs        SHOTS=<folder> saves pictures
import {spawn} from "node:child_process"; import {mkdtempSync, rmSync, readFileSync, existsSync, statSync, mkdirSync} from "node:fs"; import {tmpdir} from "node:os"; import {join} from "node:path"; import {fileURLToPath} from "node:url";
import http from "node:http"; import crypto from "node:crypto"; import {createRequire} from "node:module";
import {d1exec} from "./d1_local.mjs"; import {freshDb} from "./d1_template.mjs"; import {coachInfo, reportAlert} from "../api/report.mjs";
let chromium; try { ({chromium} = createRequire(import.meta.url)("playwright")); } catch(e){ ({chromium} = createRequire(process.cwd() + "/package.json")("playwright")); }
let failed = 0; const ok = (c, m, x) => { console.log((c ? "ok " : "::error::") + m + (c || x == null ? "" : "\n   " + JSON.stringify(x).slice(0, 700))); if (!c) failed++; }, sleep = ms => new Promise(r => setTimeout(r, ms));
const SHOTS = process.env.SHOTS; if (SHOTS) mkdirSync(SHOTS, {recursive: true});

// ---------- the alert's words ----------
{ const cut = (t, n) => t.slice(0, n), F = "[AI Coach Flag] Run it at 6:27 a mile.", al = b => reportAlert(F, coachInfo(F, b), cut);
  ok(al({why: "numbers"}).title === "Coach answer reported" && al({why: "numbers"}).body === "Wrong numbers: Run it at 6:27 a mile.", "alert: the reason first, then the answer", al({why: "numbers"}));
  ok(al({why: "unsafe", note: "I have a sore knee"}).body === "Unsafe advice: I have a sore knee", "alert: their own words when they wrote some");
  ok(al({}).body.startsWith("No reason given: Run it") && !al({why: "fit", q: "my private question"}).body.includes("private"), "alert: says when no reason was given, and never holds the question");
  ok(reportAlert("The photo button is broken", {}, cut).title === "Problem reported", "alert: other reports read as before");
  ok(JSON.stringify(coachInfo("The photo button is broken", {why: "numbers", q: "x"})) === "{}", "a report that isn't about the coach takes none of it"); }

const PORT = 8817, API = "http://127.0.0.1:" + PORT, dir = mkdtempSync(join(tmpdir(), "crep-")), sql = q => JSON.parse(d1exec(dir, q))[0].results; freshDb(dir);
const dev = spawn("npx", ["wrangler", "dev", "--port", String(PORT), "--inspector-port", String(PORT + 1000), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir, "--var", "OUTBOX_URL:http://127.0.0.1:1/none", "--var", "OWNER_EMAIL:owner@mileset-test.dev"], {stdio: "ignore", detached: true});
const root = fileURLToPath(new URL("../", import.meta.url)), T = {html: "text/html; charset=utf-8", js: "text/javascript", mjs: "text/javascript", css: "text/css", json: "application/json", woff2: "font/woff2", svg: "image/svg+xml", png: "image/png"};
const srv = http.createServer((q, r) => { const f = join(root, decodeURIComponent(new URL(q.url, "http://x").pathname).replace(/\/$/, "/index.html")); if (!f.startsWith(root) || !existsSync(f) || statSync(f).isDirectory()){ r.writeHead(404); return r.end(); }
  r.writeHead(200, {"Content-Type": T[f.split(".").pop()] || "application/octet-stream"}); r.end(readFileSync(f)); });
await new Promise(k => srv.listen(0, "127.0.0.1", k)); const BASE = "http://127.0.0.1:" + srv.address().port + "/";
let browser;
try {
  for (let i = 0; i < 60; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await sleep(1000); }
  const J = {"Content-Type": "application/json", Origin: "http://localhost:8000"};
  const up = async (email, name) => (await (await fetch(API + "/api/signup", {method: "POST", headers: J, body: JSON.stringify({email, password: "Coach-report-123!", name, agree: true, adult: true})})).json()).token;
  const own = await up("owner@mileset-test.dev", "Owner"), mem = await up("jordan@mileset-test.dev", "Jordan Vale");
  const post = b => fetch(API + "/api/report", {method: "POST", headers: {...J, Authorization: "Bearer " + mem}, body: JSON.stringify(b)});
  const all = () => sql("SELECT text, info FROM reports ORDER BY rowid").map(r => ({text: r.text, ...JSON.parse(r.info)})), last = () => all().pop();
  const feats = async t => (await (await fetch(API + "/api/me", {headers: {Authorization: "Bearer " + t}})).json()).features;
  ok((await feats(own)).whyrep === true && (await feats(mem)).whyrep === false, "held: the owner has it, a member doesn't");

  // ---------- the server ----------
  ok((await post({text: "[AI Coach Flag] Eat 1,770 calories today.", info: {kind: "ai_coach"}})).ok && last().kind === "coach" && !("why" in last()) && !("q" in last()), "an older app's report, answer only, still goes in", last());
  ok((await post({text: "[AI Coach Flag] Odd one.", why: "constructor", note: {a: 1}, q: ["x"]})).ok && !("why" in last()) && !("note" in last()) && !("q" in last()), "junk in the new fields is left out and the report still goes in", last());
  ok((await post({text: "[AI Coach Flag] Long one.", why: "fit", note: "n".repeat(900), q: "q\n".repeat(900)})).ok && last().note.length === 300 && last().q.length <= 600 && !/\n/.test(last().q), "long text is cut");
  sql("DELETE FROM reports");

  // ---------- the app ----------
  browser = await chromium.launch(); const today = new Date().toISOString().slice(0, 10);
  const A = "For your marathon, run your long run at 6:27 a mile. That keeps you on track for race day.", Q = "What pace should my long run be?";
  const ME = why => ({user: {id: "u-rep", email: "jordan@mileset-test.dev", name: "Jordan", terms_at: "2026-12-01T00:00:00Z", created: "2026-12-01T00:00:00Z"},
    profile: {name: "Jordan", start: today, goal: "half", days: [1, 3, 5, 6], longDay: 6, lifts: 2, sex: "f", wt: 145, age: 29, ht: 66, act: "mod"}, done: [], food: [], checkins: [], weights: [], activities: [], gear: [],
    strava: {available: true, connected: false}, garmin: {available: true, connected: false}, devices: [], reviews: {}, notes: [], settings: {ai: true, units_pref: "mi", tz: "America/New_York", run_time: "07:00", notif_ask: 1}, ai: {on: true, asked: true, needs: false, available: true},
    push: {key: null, devices: 0}, coach: true, owner: false, features: {ask: true, rename: true, liftdays: true, rough: true, whyrep: why}, entitlement: {tier: "paid", active: true, paid: true, source: "apple", paywall: true}, food_photos: {used: 0, limit: 30, remaining: 30, limited: false, day: today},
    limits: {limited: false, paywall_enabled: true, auto_adjust: true, dynamic_fuel: true, coach_week: {used: 0, limit: 3, remaining: null, unlimited: true}}, two_factor: {enabled: false, backup_remaining: 0}, healthkit: {last_sync: null}, health: [], sleep: {pref: null, sources: []}, lifts: [], mealplan: null, crews: [], health_link: {on: false}});
  const app = async ({why = true, light = false, w = 393, h = 852} = {}) => {
    const ctx = await browser.newContext({viewport: {width: w, height: h}, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: "block", colorScheme: light ? "light" : "dark", reducedMotion: "reduce"}), page = await ctx.newPage(), bad = [], S = {net: "ok"}; page.setDefaultTimeout(9000);
    page.on("pageerror", e => bad.push(String(e)));
    await ctx.route(/^https:\/\//, async r => { const q = r.request(), u = new URL(q.url()); if (!/workers\.dev$/.test(u.hostname)) return r.abort();
      if (q.method() === "OPTIONS") return r.fulfill({status: 204, headers: {"access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*"}});
      const j = (o, s = 200) => r.fulfill({status: s, json: o, headers: {"access-control-allow-origin": "*"}});
      if (u.pathname === "/api/me") return j(ME(why)); if (u.pathname === "/api/ask") return j({answer: A, actions: []});
      if (u.pathname === "/api/report"){ if (S.net === "down") return r.abort(); const x = await post(q.postDataJSON()); return j(await x.json(), x.status); }
      return j({ok: true}); });
    await page.addInitScript(l => { localStorage.setItem("hp-token", "b".repeat(64)); localStorage.setItem("hp-onb-v1-u-rep", "1"); localStorage.setItem("hy-theme", l ? "light" : "dark"); }, light);
    await page.goto(BASE); await page.waitForSelector("#askbar:not([hidden])");
    const ask = async () => { if (!await page.$("#ask-q")) await page.click("#askbar"); await page.fill("#ask-q", Q); await page.press("#ask-q", "Enter"); await page.waitForSelector('[data-act="askrep"]:not([disabled])'); };
    const open = async () => { await ask(); await page.click('[data-act="askrep"]:not([disabled])'); await page.waitForSelector(".sheet.cms #cms-h"); };
    const back = () => page.waitForSelector(".sheet.asks .ask-m.a"), done = () => page.evaluate(() => [...document.querySelectorAll('[data-act="askrep"]')].pop().disabled);
    const shot = n => SHOTS && page.screenshot({path: join(SHOTS, n + ".png")});
    return {ctx, page, bad, S, ask, open, back, done, shot}; };
  const n = () => all().length, grew = async k => { for (let i = 0; i < 40 && n() < k; i++) await sleep(150); return n() === k; };

  { const a = await app({why: false}); await a.ask(); await a.page.click('[data-act="askrep"]'); ok(await a.done() && !await a.page.$(".sheet.cms") && await grew(1) && !last().why, "held: one tap reports it, no question, as today"); await a.ctx.close(); }
  for (const light of [false, true]){ const L = light ? "light" : "dark", a = await app({light}), p = a.page, k = n();
    await a.open(); await sleep(150); await a.shot("sheet-1-open-" + L); ok(await p.isDisabled('[data-act="cmaskrep"]') && n() === k, L + ": the sheet opens, nothing is sent yet, Send waits for a choice");
    await p.click('.sheet.cms [data-k="numbers"]'); ok(await p.getAttribute('.sheet.cms [data-k="numbers"]', "aria-checked") === "true" && !await p.isDisabled('[data-act="cmaskrep"]'), L + ": a choice switches Send on");
    await p.fill('.sheet.cms [data-f="note"]', "My goal pace is 8:10"); await p.click('.sheet.cms [data-k="fit"]'); ok(await p.inputValue('.sheet.cms [data-f="note"]') === "My goal pace is 8:10", L + ": changing the choice keeps what was typed");
    await p.click('.sheet.cms [data-k="numbers"]'); await p.evaluate(() => document.activeElement && document.activeElement.blur()); await sleep(150); await a.shot("sheet-2-picked-" + L);
    if (!light){ a.S.net = "down"; await p.click('[data-act="cmaskrep"]'); await p.waitForSelector(".sheet.cms .err"); ok(await p.inputValue('.sheet.cms [data-f="note"]') === "My goal pace is 8:10" && !await p.isDisabled('[data-act="cmaskrep"]'), "no signal: it says so and keeps the answer, ready to send again"); a.S.net = "ok"; }
    await p.click('[data-act="cmaskrep"]'); await a.back(); await sleep(150); await a.shot("sheet-3-after-" + L); const x = last();
    ok(await grew(k + 1) && x.why === "Wrong numbers" && x.note === "My goal pace is 8:10" && x.q === Q && x.text === "[AI Coach Flag] " + A && x.screen === "today" && /^\d+$/.test(x.version), L + ": Send stores the reason, the note, the question and the answer, once", x);
    ok(await a.done(), L + ": back on the coach, the answer says Reported"); ok(!a.bad.length, L + ": no page errors", a.bad); await a.ctx.close(); }
  { const a = await app(), p = a.page; let k = n();
    await a.open(); await p.fill('.sheet.cms [data-f="note"]', "typed, not sent"); await p.click('.sheet.cms [data-act="close"]'); await a.back(); ok(await grew(k + 1) && !last().why && !last().note && !last().q && await a.done(), "Report without a reason: the answer goes in alone", last());
    k++; await p.fill("#ask-q", ""); await a.open(); await p.click('.sheet.cms [data-k="confusing"]'); await p.mouse.click(196, 20); await a.back(); ok(await grew(k + 1) && last().why === "Confusing" && !last().q, "tapping outside after a choice: the answer and the choice go in", last());
    k++; await a.ask(); await p.fill("#ask-q", "half a question"); await p.click('[data-act="askrep"]:not([disabled])'); await p.waitForSelector(".sheet.cms"); await p.keyboard.press("Escape"); await a.back(); ok(await grew(k + 1) && await p.inputValue("#ask-q") === "half a question", "Escape: reported, and a half-typed question is still there");
    k++; await p.fill("#ask-q", ""); await a.open(); await p.evaluate(() => { Object.defineProperty(document, "visibilityState", {value: "hidden", configurable: true}); document.dispatchEvent(new Event("visibilitychange")); }); ok(await grew(k + 1), "leaving the app with the sheet open: the report still goes in"); await sleep(600); ok(n() === k + 1, "and only once");
    ok(!a.bad.length, "no page errors", a.bad); await a.ctx.close(); }
  for (const light of [false, true]){ const a = await app({w: 320, h: 568, light}), p = a.page; await a.open(); await sleep(150); await a.shot("small-" + (light ? "light" : "dark"));
    ok(await p.evaluate(() => { const s = document.querySelector(".sheet.cms"), r = s.getBoundingClientRect(); return document.documentElement.scrollWidth <= innerWidth && r.top >= 0 && s.scrollWidth <= s.clientWidth + 1; }), "smallest iPhone: the sheet fits " + (light ? "light" : "dark"));
    await p.locator('.sheet.cms [data-act="close"]').scrollIntoViewIfNeeded(); ok(await p.isVisible('.sheet.cms [data-act="close"]'), "smallest iPhone: the last button can be reached"); await a.ctx.close(); }

  // ---------- HQ ----------
  sql("DELETE FROM reports"); await post({text: "[AI Coach Flag] Aim for 1,770 calories today. That is 2,170 minus 400."}); await sleep(20);
  await post({text: "[AI Coach Flag] " + A, why: "numbers", note: SHOTS ? "My goal pace is 8:10" : "My goal pace is <b>8:10</b>", q: Q,   // plain in pictures, a tag otherwise: it must show as text
     screen: "today", version: "464"});
  for (const [name, vp] of [["phone", {viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true}], ["desktop", {viewport: {width: 1440, height: 900}}]]){
    const ctx = await browser.newContext({...vp, deviceScaleFactor: 2}), page = await ctx.newPage(), bad = []; page.setDefaultTimeout(9000); page.on("pageerror", e => bad.push(String(e)));
    await ctx.route(/^https:\/\//, async r => { const q = r.request(), u = new URL(q.url()), cors = {"access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*"};
      if (!/workers\.dev$/.test(u.hostname) || /\/api\/hq/.test(u.pathname)) return r.fulfill({status: 404, headers: cors, body: ""}); if (q.method() === "OPTIONS") return r.fulfill({status: 204, headers: cors});
      const a = await fetch(API + u.pathname + u.search, {method: q.method(), headers: {...J, ...(q.headers().authorization ? {Authorization: q.headers().authorization} : {})}, body: q.postData() || undefined}); return r.fulfill({status: a.status, contentType: "application/json", headers: cors, body: await a.text()}); });
    await ctx.addInitScript(t => localStorage.setItem("hp-token", t), own);
    await page.goto(BASE + "hq/#k=" + crypto.randomBytes(32).toString("base64url")); await page.click('#tabs [data-tab="members"]'); await page.click('#subtabBar [data-subtab="problems"]'); await page.waitForSelector(".pr-l li");
    const t = await page.locator(".pr-l li").allInnerTexts(); ok(/^Coach answer\s+Wrong numbers\s+My goal pace is (<b>)?8:10(<\/b>)?\s+They asked\s+What pace/.test(t[0]) && /Coach said\s+For your marathon/.test(t[0]), "HQ " + name + ": the reason first, then their words, the question and the answer", t[0]);
    ok(/^Coach answer\s+No reason given\s+Coach said/.test(t[1]) && !/AI Coach Flag/.test(t.join()), "HQ " + name + ": an older report says no reason was given", t[1]);
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1) && !bad.length, "HQ " + name + ": fits, no page errors", bad); await sleep(200); if (SHOTS) await page.screenshot({path: join(SHOTS, "hq-" + name + ".png")}); await ctx.close(); }
  sql("SELECT 1"); await fetch(API + "/api/account", {method: "DELETE", headers: {...J, Authorization: "Bearer " + mem}, body: JSON.stringify({password: "Coach-report-123!", confirm: "DELETE"})}); ok(n() === 0, "deleting the account deletes its reports");
} catch(e){ ok(false, "crashed: " + (e && e.stack || e)); }
finally { if (browser) await browser.close(); srv.close(); try { process.kill(-dev.pid); } catch(e){} try { rmSync(dir, {recursive: true, force: true}); } catch(e){} }
console.log(failed ? failed + " failed" : "all passed"); process.exit(failed ? 1 : 0);
