import {answerTracking} from "./run_walk.mjs";
// Lay out your own week (Nov 30, Matthew: "I am trying to make my own plan right now where I strength train while also
// maintaining 25 mile weeks but it won't let me pick the same day for either ... You should be able to set it up however you want").
// Setup's last step for running and everyday plans is now one grid with a Run (or Cardio) and a Lift tick per day.
// It takes over from the separate cardio-day and lifting-day pickers that tests/cardio_days.mjs covered.
// Mocks the API in the browser (no live data). Checks:
//   - running and everyday plans get the "Lay out your week" grid; step 2 no longer asks how many lifting days
//   - the grid starts ticked with what the plan would do, so nothing moves unless the member moves it
//   - a run and a lift can be ticked on the same day, and the plan follows the ticks exactly (25 mi kept)
//   - the longer-session day follows the week (Saturday here) and coaching shows as tips, never as a block
//   - keeping running miles with no run day ticked asks for one
//   - Your setup lists the week, and editing from Settings shows it ticked as saved
//   - the goal box ("run 10 miles a weak and lose weight") fills setup in and says what it understood
// Plan logic for own weeks is in tests/plan_features.mjs.
// Dec 22: a member with a plan edits it on the Goals and Training plan pages (tests/goals_edit.mjs), not the setup steps.
// Run: node tests/own_week.mjs  (serves this folder itself)
import {chromium} from "playwright";
import {runTo} from "./run_walk.mjs";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(8096);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const SHOTS = process.env.SHOTS || "";
let saved = null;
const b = await chromium.launch(), ctx = await b.newContext({viewport: {width: 390, height: 844}}), p = await ctx.newPage();
await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
await p.route(/hybrid-api\.hybridapp\.workers\.dev/, async r => {
  const u = new URL(r.request().url()), m = r.request().method();
  if (u.pathname === "/api/me") return r.fulfill({json: {user: {id: "w1", name: "Week Test", email: "w1@t.test", terms_at: "2026-11-18T10:00:00Z"}, profile: saved, activities: [], features: {liftdays: true}, strava: {available: false, connected: false}}});
  if (m === "PUT" && u.pathname === "/api/profile"){ saved = JSON.parse(r.request().postData()).profile; return r.fulfill({json: {ok: true}}); }
  return r.fulfill({json: {}});
});
await ctx.addInitScript(() => { try { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-nask", String(Date.now())); } catch(e){} });
const next = async () => { await p.click('[data-act="next"]'); await p.waitForTimeout(300); await answerTracking(p); };
const pick = async (name, v) => { await p.click('label.opt:has(input[name="' + name + '"][value="' + v + '"])'); await p.waitForTimeout(200); };
const ticked = n => p.evaluate(n => [...document.querySelectorAll('input[name="' + n + '"]:checked')].map(i => +i.value), n);
const untickAll = async names => { for (let i = 0; i < 20; i++){ const x = await p.evaluate(ns => { const e = document.querySelector(ns.map(n => 'input[name="' + n + '"]:checked').join(",")); return e ? [e.name, e.value] : null; }, names); if (!x) return; await pick(x[0], x[1]); } };
const err = () => p.innerText("#s-err");
const body = async () => { await p.fill("#s-ft", "6"); await p.fill("#s-in", "1"); await p.fill("#s-age", "24"); await p.fill("#s-w", "190"); };
try {
  await p.goto("http://localhost:8096/index.html");
  await p.waitForSelector("h2.sec-t >> text=What's your goal?", {timeout: 15000});
  // the goal box: plain words fill setup in, and say what they understood
  await p.click(".gbox summary");   // Dec 8: the goal box folds under "Or describe it in your own words"
  await p.fill("#s-gtext", "hello"); await p.click('[data-act="gread"]'); await p.waitForTimeout(200);
  t(/couldn.t tell/.test(await p.innerText(".gbox")), "goal box: says when it can't tell");
  await p.fill("#s-gtext", "I want to run 10 miles a weak and lose weight"); await p.click('[data-act="gread"]'); await p.waitForSelector(".gsaid");
  t(/Lose weight/.test(await p.innerText(".gsaid")) && /10 mi a week/.test(await p.innerText(".gsaid")) && await p.isChecked('input[name="goal"][value="fit-lose"]'), "goal box: shows what it understood and picks Lose weight");
  await next(); await p.waitForSelector('input[name="cardio"]');
  t(await p.isChecked('input[name="cardio"][value="run"]') && await p.isChecked('input[name="keepRun"][value="1"]') && await p.inputValue("#s-keepmi") === "10", "goal box: running kept at 10 mi on the next step");
  await p.click('[data-act="prev"]'); await p.waitForTimeout(200);
  // a running goal gets the grid too
  await p.click('label.opt:has(input[value="half"])');
  await p.fill("#s-date", new Date(Date.now() + 84 * 864e5).toISOString().slice(0, 10));
  // Dec 10: running goals ask one question per screen (tests/run_setup.mjs): run days, then lifting days
  await next(); await p.fill("#s-weekly", "22"); await p.fill("#s-longest", "8");
  t(!(await p.$('input[name="lifts"]')), "running questions no longer ask how many lifting days");
  await runTo(p, "days");
  t((await ticked("days")).length >= 3, "the run days start ticked as the plan had them");
  await runTo(p, "lift");
  t((await p.$$('input[name="liftDays"]')).length === 7, "half plan: a lifting tick for each day");
  // switch to an everyday strength plan keeping 25 running miles
  for (let i = 0; i < 10 && !(await p.$('input[name="goal"]')); i++){ await p.click('[data-act="prev"]'); await p.waitForTimeout(150); }
  await p.waitForSelector("h2.sec-t >> text=What's your goal?");
  await p.click('label.opt:has(input[value="fit-maintain"])'); await next();
  await pick("fitLevel", "regular"); await pick("cardio", "run"); await pick("keepRun", "1"); await p.fill("#s-keepmi", "25");
  await next(); await p.waitForSelector("#s-ft"); await body(); await next(); await p.waitForSelector("#s-week");
  t((await ticked("cardioDays")).length > 0 && (await ticked("liftDays")).length > 0, "everyday plan: the grid starts ticked with the plan's own days");
  if (SHOTS) await p.waitForTimeout(800), await p.screenshot({path: SHOTS + "/own-week-grid.png", fullPage: true});
  await untickAll(["cardioDays", "liftDays"]);
  for (const d of [0, 1, 2, 3, 4]) await pick("liftDays", d);
  await next();
  t(/run day/.test(await err()), "keeping running miles with no run day ticked asks for one");
  for (const d of [0, 1, 2, 3, 5]) await pick("cardioDays", d);
  t(JSON.stringify(await ticked("liftDays")) === "[0,1,2,3,4]" && JSON.stringify(await ticked("cardioDays")) === "[0,1,2,3,5]", "a run and a lift can both be ticked on Mon to Thu");
  t(await p.inputValue("#s-long") === "5", "the longer run follows the week to Saturday");
  t(/run first/i.test(await p.innerText("#s-tips")) && /day before your longer session/.test(await p.innerText("#s-tips")), "coaching shows as tips under the grid");
  if (SHOTS) await p.screenshot({path: SHOTS + "/own-week-ticked.png", fullPage: true});
  await next();
  for (let i = 0; i < 50 && !saved; i++) await p.waitForTimeout(200);
  t(saved && saved.ownWeek === 1 && saved.longDay === 5 && saved.keepMi === 25 && JSON.stringify(saved.liftDays) === "[0,1,2,3,4]" && JSON.stringify(saved.cardioDays) === "[0,1,2,3,5]", "the week is saved as ticked");
  const wk = await p.evaluate(s => { const w = HP.buildPlan(s).weeks[1]; return w.days.map(d => ({lift: d.sessions.some(x => x.type === "lift"), mi: d.sessions.reduce((a, x) => a + (x.mi || 0), 0)})); }, saved);
  t([0, 1, 2, 3].every(i => wk[i].lift && wk[i].mi > 0) && wk[4].lift && !wk[4].mi && !wk[5].lift && wk[5].mi === Math.max(...wk.map(x => x.mi)) && !wk[6].lift && !wk[6].mi,
    "the plan runs and lifts Mon to Thu, lifts Fri, long run Sat, rests Sun");
  const tot = wk.reduce((a, x) => a + x.mi, 0); t(Math.abs(tot - 25) <= 2, "the week still adds up to about 25 mi (" + tot + ")");
  // Your setup and editing from Settings
  await p.waitForSelector('[data-tab="training"]', {timeout: 15000}); await p.click('[data-tab="training"]');
  await p.click('[data-scr="t-setup"]'); await p.waitForSelector('[data-act="edit"]');
  t(/Your week\s*Mon run \+ lift · Tue run \+ lift · Wed run \+ lift · Thu run \+ lift · Fri lift · Sat run/.test(await p.innerText("dl.kv")), "Your setup lists the week");
  await p.click('[data-act="edit"]'); await p.waitForSelector('.ed[data-ed="goals"]'); await p.click('[data-act="gp-next"]'); await p.waitForSelector('.ed[data-ed="plan"]');
  const on = k => p.evaluate(k => JSON.stringify([...document.querySelectorAll(".ed-d." + k + '[aria-pressed="true"]')].map(e => +e.dataset.v)), k);
  t(await on("lift") === "[0,1,2,3,4]" && await on("run") === "[0,1,2,3,5]" && /Saturday/.test(await p.innerText('[data-act="gp-long"]')), "editing shows the week ticked as saved");
} catch(e){ t(false, "test crashed: " + (e && e.message || e)); }
await b.close(); srv.close();
console.log(bad ? bad + " own week check(s) failed" : "own week: all checks pass");
process.exit(bad ? 1 : 0);
