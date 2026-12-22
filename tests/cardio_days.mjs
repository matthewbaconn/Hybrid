import {answerTracking} from "./run_walk.mjs";
// Pick your cardio days (Nov 29: a member on an everyday strength plan couldn't change his cardio days).
// Since Dec 1 (#198, Lay out your own week) the separate Cardio days picker is gone: the last setup step of an everyday
// plan is one week grid with a Cardio (or Run) tick and a Lift tick per day. tests/own_week.mjs covers the grid itself;
// this test keeps the Nov 29 cardio-day promises true on the grid (it crashed on main from Dec 1, waiting for the old
// #s-cardiodays picker). Mocks the API in the browser (no live data). Checks:
//   - running plans tick Run days and get no Cardio ticks; everyday plans get a Cardio tick per day
//   - the picked cardio days are saved on the profile and the plan puts cardio only on those days
//   - an existing member can change them later from Settings > Race, training days and lifting
//   - Your setup lists the week with the cardio days
//   - unticking every cardio day removes the pick
// Plan logic for picked cardio days is in tests/plan_features.mjs.
// Dec 22: a member with a plan edits it on the Goals and Training plan pages (tests/goals_edit.mjs), not the setup steps.
// Run: node tests/cardio_days.mjs  (serves this folder itself)
import {chromium} from "playwright";
import {runTo} from "./run_walk.mjs";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(8098);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const SHOTS = process.env.SHOTS || "";
let saved = null;
const b = await chromium.launch(), ctx = await b.newContext({viewport: {width: 390, height: 844}}), p = await ctx.newPage();
await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
await p.route(/hybrid-api\.hybridapp\.workers\.dev/, async r => {
  const u = new URL(r.request().url()), m = r.request().method();
  if (u.pathname === "/api/me") return r.fulfill({json: {user: {id: "c1", name: "Cardio Test", email: "c1@t.test", terms_at: "2026-11-18T10:00:00Z"}, profile: saved, activities: [], features: {liftdays: true}, strava: {available: false, connected: false}}});
  if (m === "PUT" && u.pathname === "/api/profile"){ saved = JSON.parse(r.request().postData()).profile; return r.fulfill({json: {ok: true}}); }
  return r.fulfill({json: {}});
});
await ctx.addInitScript(() => { try { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-nask", String(Date.now())); } catch(e){} });
const err = () => p.innerText("#s-err");
const tick = async (n, d) => { await p.click('label.opt:has(input[name="' + n + '"][value="' + d + '"])'); await p.waitForTimeout(150); };
const ticked = n => p.evaluate(n => [...document.querySelectorAll('input[name="' + n + '"]:checked')].map(i => +i.value), n);
const untickAll = async () => { for (let i = 0; i < 20; i++){ const x = await p.evaluate(() => { const e = document.querySelector('input[name="cardioDays"]:checked, input[name="liftDays"]:checked'); return e ? [e.name, e.value] : null; }); if (!x) return; await tick(x[0], x[1]); } };
const cardioOn = () => p.evaluate(pr => { const w = HP.buildPlan(pr).weeks[1]; return w.days.map((d, i) => d.sessions.some(s => s.type !== "lift") ? i : -1).filter(i => i >= 0).join(); }, saved);
const toLastStep = async () => { for (let i = 0; i < 3; i++){
  await answerTracking(p);
  if (await p.$("#s-w") && !(await p.inputValue("#s-w"))){ await p.fill("#s-ft", "5"); await p.fill("#s-in", "10"); await p.fill("#s-age", "24"); await p.fill("#s-w", "170"); }
  await p.click('[data-act="next"]'); await p.waitForTimeout(250); } await p.waitForSelector("#s-week"); };
// The app's code runs inside one closure (no page globals), so these steps drive the screens like a member does and
// rebuild the plan from the saved profile with plan.js (HP.buildPlan, the same call the app makes). Nov 30: the old
// page.evaluate(() => plan / go() / renderTraining()) probes crashed on every run, so this test never really ran.
const until = async (f, ms = 15000) => { const t0 = Date.now(); while (Date.now() - t0 < ms){ if (f()) return true; await p.waitForTimeout(100); } return false; };
const built = async () => { await p.waitForSelector("#tabbar", {timeout: 15000}); await p.waitForTimeout(300); };
const editPlan = async () => { await p.evaluate(() => (document.querySelector('[data-act="profile"]').click(), document.querySelector('.pfs [data-act="menu"]').click())); await p.click('[data-scr="set-train"]'); await p.waitForSelector('[data-act="edit"]'); await p.click('[data-act="edit"]'); await p.waitForSelector('.ed[data-ed="goals"]'); await p.click('[data-act="gp-next"]'); await p.waitForSelector('.ed[data-ed="plan"]'); };
const setupHtml = async () => { await p.click('#tabbar [data-tab="training"]'); await p.click('[data-scr="t-setup"]'); await p.waitForTimeout(300); const h = await p.innerHTML("#app"); await p.click('#tabbar [data-tab="today"]').catch(() => {}); await p.waitForTimeout(200); return h; };
try {
  await p.goto("http://localhost:8098/index.html");
  await p.waitForSelector("h2.sec-t >> text=What's your goal?", {timeout: 15000});
  // a running goal: no cardio picker on the last step
  await p.click('label.opt:has(input[value="10k"])');
  await p.fill("#s-date", new Date(Date.now() + 70 * 864e5).toISOString().slice(0, 10));
  await p.click('[data-act="next"]'); await p.waitForSelector("#s-weekly");
  await p.fill("#s-weekly", "12"); await p.fill("#s-longest", "5");
  await runTo(p, "days");   // Dec 10: running goals ask one question per screen
  t(!(await p.$('input[name="cardioDays"]')) && (await p.$$('input[name="days"]')).length === 7, "running plans tick Run days, no Cardio ticks");
  // switch to an everyday strength plan
  for (let i = 0; i < 10 && !(await p.$('input[name="goal"]')); i++){ await p.click('[data-act="prev"]'); await p.waitForTimeout(150); }
  await p.waitForSelector("h2.sec-t >> text=What's your goal?");
  await p.click('label.opt:has(input[value="fit-maintain"])');
  await toLastStep();
  t((await p.$$('input[name="cardioDays"]')).length === 7, "everyday plan: the week grid has a cardio tick for each day");
  if (SHOTS) await p.waitForTimeout(1500), await p.screenshot({path: SHOTS + "/cardio-days-grid.png", fullPage: true});
  // cardio Mon, Wed, Sun; lifting Tue and Fri
  await untickAll();
  for (const d of [0, 2, 6]) await tick("cardioDays", d);
  for (const d of [1, 4]) await tick("liftDays", d);
  await p.click('[data-act="next"]');
  await built(); await until(() => saved);
  t(saved && saved.goal === "everyday" && JSON.stringify(saved.cardioDays) === "[0,2,6]" && JSON.stringify(saved.liftDays) === "[1,4]", "the picked cardio days are saved on the plan (" + JSON.stringify(saved && [saved.cardioDays, saved.liftDays]) + ")");
  const on1 = saved ? await cardioOn() : "";
  t(on1 === "0,2,6", "the plan puts cardio on Mon, Wed and Sun only (" + on1 + ")");
  // change them later from Settings
  await editPlan(); const day = async d => { await p.click('.ed-d.run[data-v="' + d + '"]'); await p.waitForTimeout(150); };
  t(await p.evaluate(() => JSON.stringify([...document.querySelectorAll('.ed-d.run[aria-pressed="true"]')].map(e => +e.dataset.v))) === "[0,2,6]", "editing the plan shows the cardio days already picked");
  await day(0); await day(3); await p.click('[data-act="gp-save"]');
  await until(() => saved && JSON.stringify(saved.cardioDays) === "[2,3,6]"); await built();
  const on2 = saved ? await cardioOn() : "";
  t(saved && JSON.stringify(saved.cardioDays) === "[2,3,6]" && on2 === "2,3,6", "changing them rebuilds the plan around the new days (" + on2 + ")");
  const kv = (await setupHtml()).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  t(/Your week/.test(kv) && /Wed (cardio|run)/i.test(kv) && /Thu (cardio|run)/i.test(kv) && /Sun (cardio|run)/i.test(kv) && !/Mon (cardio|run)/i.test(kv), "Your setup lists the week with the cardio days (" + (kv.match(/Your week[^.]{0,120}/) || [""])[0] + ")");
  if (SHOTS) await p.waitForTimeout(1500), await p.screenshot({path: SHOTS + "/cardio-days-today.png"});
  // clearing them leaves a lifting-only week
  await editPlan();
  for (const d of [2, 3, 6]) await day(d);
  await p.click('[data-act="gp-save"]');
  await until(() => saved && !("cardioDays" in saved)); await built();
  t(saved && !("cardioDays" in saved), "unticking all of them removes the pick");
} catch(e){ t(false, "test crashed: " + (e && e.message || e)); }
await b.close(); srv.close();
console.log(bad ? bad + " cardio day check(s) failed" : "cardio days: all checks pass");
process.exit(bad ? 1 : 0);
