import {answerTracking} from "./run_walk.mjs";
// Keep my running mileage (Nov 30, Matthew: "build an option with a slider that you can adjust your mileage per week").
// Mocks the API in the browser (no live data). Checks:
//   - an everyday strength plan with Running as the cardio gets an optional Keep my running mileage switch; other cardio doesn't
//   - turning it on shows a miles-a-week slider (6 to 50) whose number follows the slider
//   - the miles are saved on the profile and the plan's runs add up to them
//   - an existing member can change or turn it off later from Settings > Race, training days and lifting
//   - Your setup lists the kept miles
// Plan logic for kept miles is in tests/plan_features.mjs.
// Dec 22: a member with a plan edits it on the Goals and Training plan pages (tests/goals_edit.mjs), not the setup steps.
// Run: node tests/keep_miles.mjs  (serves this folder itself)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(8097);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const SHOTS = process.env.SHOTS || "";
let saved = null;
const b = await chromium.launch(), ctx = await b.newContext({viewport: {width: 390, height: 844}}), p = await ctx.newPage();
await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
await p.route(/hybrid-api\.hybridapp\.workers\.dev/, async r => {
  const u = new URL(r.request().url()), m = r.request().method();
  if (u.pathname === "/api/me") return r.fulfill({json: {user: {id: "k1", name: "Keep Test", email: "k1@t.test", terms_at: "2026-11-18T10:00:00Z"}, profile: saved, activities: [], features: {liftdays: true}, strava: {available: false, connected: false}}});
  if (m === "PUT" && u.pathname === "/api/profile"){ saved = JSON.parse(r.request().postData()).profile; return r.fulfill({json: {ok: true}}); }
  return r.fulfill({json: {}});
});
await ctx.addInitScript(() => { try { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-nask", String(Date.now())); } catch(e){} });
const next = async () => { await p.click('[data-act="next"]'); await p.waitForTimeout(300); await answerTracking(p); };
const pick = async (name, v) => { await p.click('label.opt:has(input[name="' + name + '"][value="' + v + '"])'); await p.waitForTimeout(250); };
const wkMiles = () => p.evaluate(pr => HP.buildPlan(pr).weeks[1].days.reduce((a, d) => a + d.sessions.reduce((x, s) => x + (s.mi || 0), 0), 0), saved);
// The app's code runs inside one closure (no page globals), so these steps drive the screens like a member does and
// rebuild the plan from the saved profile with plan.js (HP.buildPlan, the same call the app makes). Nov 30: the old
// page.evaluate(() => plan / go() / renderTraining()) probes crashed on every run, so this test never really ran.
const until = async (f, ms = 15000) => { const t0 = Date.now(); while (Date.now() - t0 < ms){ if (f()) return true; await p.waitForTimeout(100); } return false; };
const built = async () => { await p.waitForSelector("#tabbar", {timeout: 15000}); await p.waitForTimeout(300); };
const editPlan = async () => { await p.evaluate(() => (document.querySelector('[data-act="profile"]').click(), document.querySelector('.pfs [data-act="menu"]').click())); await p.click('[data-scr="set-train"]'); await p.waitForSelector('[data-act="edit"]'); await p.click('[data-act="edit"]'); await p.waitForSelector('.ed[data-ed="goals"]'); await p.click('[data-act="gp-next"]'); await p.waitForSelector('.ed[data-ed="plan"]'); };
const setupHtml = async () => { await p.click('#tabbar [data-tab="training"]'); await p.click('[data-scr="t-setup"]'); await p.waitForTimeout(300); const h = await p.innerHTML("#app"); await p.click('#tabbar [data-tab="today"]').catch(() => {}); await p.waitForTimeout(200); return h; };
const finish = async () => { for (let i = 0; i < 2; i++) await next(); await p.waitForSelector("#s-long"); await p.click('[data-act="next"]'); };
try {
  await p.goto("http://localhost:8097/index.html");
  await p.waitForSelector("h2.sec-t >> text=What's your goal?", {timeout: 15000});
  await pick("goal", "fit-maintain"); await next();
  await p.waitForSelector('input[name="cardio"]');
  await pick("fitLevel", "regular"); await pick("cardio", "walk");
  t(!(await p.$("#s-keep")), "walking as cardio: no keep-mileage switch");
  await pick("cardio", "run");
  t(!!(await p.$("#s-keep")) && /Optional/.test(await p.innerText("#s-keep")), "running as cardio: an optional Keep my running mileage switch");
  t(await p.isChecked('input[name="keepRun"][value="0"]') && !(await p.$("#s-keepmi")), "it starts off, with no slider (the plan picks, as before)");
  await pick("keepRun", "1");
  t(!!(await p.$("#s-keepmi")), "turning it on shows the miles slider");
  t(await p.getAttribute("#s-keepmi", "min") === "6" && await p.getAttribute("#s-keepmi", "max") === "50", "the slider runs 6 to 50 mi");
  await p.fill("#s-keepmi", "30");
  t((await p.innerText("#s-keepv")).trim() === "30", "the number follows the slider");
  if (SHOTS) await p.waitForTimeout(800), await p.screenshot({path: SHOTS + "/keep-miles-slider.png", fullPage: true});
  await next(); await p.waitForSelector("#s-ft");
  await p.fill("#s-ft", "6"); await p.fill("#s-in", "1"); await p.fill("#s-age", "24"); await p.fill("#s-w", "190");
  await next(); await p.waitForSelector("#s-long"); await p.click('[data-act="next"]');
  await built(); await until(() => saved);
  t(saved && saved.goal === "everyday" && saved.keepMi === 30, "the kept miles are saved on the plan");
  const m1 = await wkMiles();
  t(Math.abs(m1 - 30) <= 2, "the plan's runs add up to about 30 mi a week (" + m1 + ")");
  t(/Running kept<\/dt><dd>30 mi a week</.test(await setupHtml()), "Your setup lists the kept miles");
  if (SHOTS) await p.click('#tabbar [data-tab="plan"]'), await p.waitForTimeout(1200), await p.screenshot({path: SHOTS + "/keep-miles-week.png", fullPage: true});
  // change it later from Settings
  const keep = async txt => { await p.click('[data-act="gp-num"][data-k="keepMi"]'); await p.click('.eds .wh-i:text-is("' + txt + '")'); await p.waitForTimeout(700); await p.click('[data-act="gp-done"]'); await p.waitForTimeout(400); await p.click('[data-act="gp-save"]'); };
  await editPlan();
  t(/30 mi a week/.test(await p.innerText('[data-act="gp-num"][data-k="keepMi"]')), "editing the plan shows the miles where they were");
  await keep("18 mi a week");
  await until(() => saved && saved.keepMi === 18); await built();
  const m2 = await wkMiles();
  t(saved && saved.keepMi === 18 && Math.abs(m2 - 18) <= 2, "changing the miles rebuilds the plan around the new miles (" + m2 + ")");
  // turning it off goes back to the plan picking
  await editPlan(); await keep("Off");
  await until(() => saved && !("keepMi" in saved)); await built();
  t(saved && !("keepMi" in saved), "turning it off removes the kept miles");
} catch(e){ t(false, "test crashed: " + (e && e.message || e)); }
await b.close(); srv.close();
console.log(bad ? bad + " keep mileage check(s) failed" : "keep mileage: all checks pass");
process.exit(bad ? 1 : 0);
