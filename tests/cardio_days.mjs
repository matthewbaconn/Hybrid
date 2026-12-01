// Pick your cardio days (Nov 29: a member on an everyday strength plan couldn't change his cardio days).
// Mocks the API in the browser (no live data). Checks:
//   - the last setup step of an everyday plan has an optional Cardio days picker; running plans don't get it
//   - cardio days must be training days, and the longer session (cardio) must be one of them
//   - the picks are saved on the profile and the plan puts cardio only on those days
//   - an existing member can change them later from Settings > Race, training days and lifting
//   - Your setup lists the cardio days
// Plan logic for picked cardio days is in tests/plan_features.mjs.
// Run: node tests/cardio_days.mjs  (serves this folder itself)
import {chromium} from "playwright";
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
await ctx.addInitScript(() => { try { localStorage.setItem("hp-token", "test"); (localStorage.setItem("hy-nonew", "1"), localStorage.setItem("hy-nod1p", "1")); localStorage.setItem("hy-nask", String(Date.now())); } catch(e){} });
const err = () => p.innerText("#s-err");
const tick = async d => p.click('label.opt:has(input[name="cardioDays"][value="' + d + '"])');
const cardioOn = () => p.evaluate(pr => { const w = HP.buildPlan(pr).weeks[1]; return w.days.map((d, i) => d.sessions.some(s => s.type !== "lift") ? i : -1).filter(i => i >= 0).join(); }, saved);
const toLastStep = async () => { for (let i = 0; i < 3; i++){ await p.click('[data-act="next"]'); await p.waitForTimeout(250); } await p.waitForSelector("#s-cardiodays"); };
// The app's code runs inside one closure (no page globals), so these steps drive the screens like a member does and
// rebuild the plan from the saved profile with plan.js (HP.buildPlan, the same call the app makes). Nov 30: the old
// page.evaluate(() => plan / go() / renderTraining()) probes crashed on every run, so this test never really ran.
const until = async (f, ms = 15000) => { const t0 = Date.now(); while (Date.now() - t0 < ms){ if (f()) return true; await p.waitForTimeout(100); } return false; };
const built = async () => { await p.waitForSelector("#tabbar", {timeout: 15000}); await p.waitForTimeout(300); };
const editPlan = async () => { await p.evaluate(() => document.querySelector('[data-act="menu"]').click()); await p.click('[data-scr="set-train"]'); await p.waitForSelector('[data-act="edit"]'); await p.click('[data-act="edit"]'); await p.waitForSelector("h2.sec-t >> text=What's your goal?"); };
const setupHtml = async () => { await p.click('#tabbar [data-tab="training"]'); await p.click('[data-scr="t-setup"]'); await p.waitForTimeout(300); const h = await p.innerHTML("#app"); await p.click('#tabbar [data-tab="today"]').catch(() => {}); await p.waitForTimeout(200); return h; };
try {
  await p.goto("http://localhost:8098/index.html");
  await p.waitForSelector("h2.sec-t >> text=What's your goal?", {timeout: 15000});
  // a running goal: no cardio picker on the last step
  await p.click('label.opt:has(input[value="10k"])');
  await p.fill("#s-date", new Date(Date.now() + 70 * 864e5).toISOString().slice(0, 10));
  await p.click('[data-act="next"]'); await p.waitForSelector("#s-weekly");
  await p.fill("#s-weekly", "12"); await p.fill("#s-longest", "5");
  await p.click('[data-act="next"]'); await p.waitForSelector("#s-ft");
  await p.fill("#s-ft", "5"); await p.fill("#s-in", "10"); await p.fill("#s-age", "24"); await p.fill("#s-w", "170");
  await p.click('[data-act="next"]'); await p.waitForSelector("#s-long");
  t(!(await p.$("#s-cardiodays")), "running plans don't get a cardio day picker");
  // switch to an everyday strength plan
  for (let i = 0; i < 3; i++){ await p.click('[data-act="prev"]'); await p.waitForTimeout(150); }
  await p.waitForSelector("h2.sec-t >> text=What's your goal?");
  await p.click('label.opt:has(input[value="fit-maintain"])');
  await toLastStep();
  t(true, "everyday plan: the last step has a Cardio days picker");
  t(/Optional/.test(await p.innerText("#s-cardiodays")) && (await p.$$('#s-cardiodays input:checked')).length === 0, "it's optional and starts empty (the plan picks, as before)");
  if (SHOTS) await p.waitForTimeout(1500), await p.screenshot({path: SHOTS + "/cardio-days-picker.png", fullPage: true});
  // training days are Mon, Wed, Fri, Sun (the default); longer session Sunday
  await tick(1); await p.click('[data-act="next"]'); await p.waitForTimeout(300);
  t(/training days/.test(await err()), "a cardio day that isn't a training day is refused");
  t(await p.isChecked('input[name="cardioDays"][value="1"]'), "the picks survive the error");
  await tick(1); await tick(0); await tick(2); await p.click('[data-act="next"]'); await p.waitForTimeout(300);
  t(/longer session is cardio/.test(await err()), "the longer session day must be a cardio day");
  await tick(6); await p.click('[data-act="next"]');
  await built(); await until(() => saved);
  t(saved && saved.goal === "everyday" && JSON.stringify(saved.cardioDays) === "[0,2,6]", "the picked cardio days are saved on the plan");
  t(await cardioOn() === "0,2,6", "the plan puts cardio on Mon, Wed and Sun only");
  // change them later from Settings
  await editPlan(); await toLastStep();
  t(await p.isChecked('input[name="cardioDays"][value="0"]') && await p.isChecked('input[name="cardioDays"][value="6"]'), "editing the plan shows the cardio days already picked");
  await tick(0); await tick(4); await p.click('[data-act="next"]');
  await until(() => saved && JSON.stringify(saved.cardioDays) === "[2,4,6]"); await built();
  t(saved && JSON.stringify(saved.cardioDays) === "[2,4,6]" && await cardioOn() === "2,4,6", "changing them rebuilds the plan around the new days");
  t(/Cardio days<\/dt><dd>Wed, Fri, Sun</.test(await setupHtml()), "Your setup lists the cardio days");
  if (SHOTS) await p.waitForTimeout(1500), await p.screenshot({path: SHOTS + "/cardio-days-today.png"});
  // clearing them goes back to the plan picking
  await editPlan(); await toLastStep();
  for (const d of [2, 4, 6]) await tick(d);
  await p.click('[data-act="next"]');
  await until(() => saved && !("cardioDays" in saved)); await built();
  t(saved && !("cardioDays" in saved), "unticking all of them removes the pick");
} catch(e){ t(false, "test crashed: " + (e && e.message || e)); }
await b.close(); srv.close();
console.log(bad ? bad + " cardio day check(s) failed" : "cardio days: all checks pass");
process.exit(bad ? 1 : 0);
