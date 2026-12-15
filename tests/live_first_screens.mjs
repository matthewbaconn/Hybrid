// Pictures of the LIVE web app's first screens as a new, signed-out visitor sees them on a phone (Dec 15, 2026; Matthew asked
// to see where "Start a new plan" and "Save my plan" show today). Read-only: no account is made, every POST is blocked (so no
// first-run counts are sent), and nothing is saved anywhere but this browser. Both first-run versions are shown.
//   SHOTS=e2e-shots/live node tests/live_first_screens.mjs
import {chromium} from "playwright";
import fs from "node:fs"; import path from "node:path";
const URL0 = process.env.LIVE || "https://app.milesetapp.com/", SHOTS = process.env.SHOTS || "e2e-shots/live";
fs.mkdirSync(SHOTS, {recursive: true});
const b = await chromium.launch();
const ctx = await b.newContext({viewport: {width: 393, height: 852}, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
  userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"});
await ctx.addInitScript(() => { try { Object.defineProperty(Navigator.prototype, "webdriver", {get: () => false, configurable: true}); localStorage.setItem("hp-intro-seen", "1"); } catch(e){} });
await ctx.route("**/*", r => { const q = r.request(); if (q.method() !== "GET" || /connect\.facebook|googletagmanager|google-analytics/.test(q.url())) return r.abort(); return r.continue(); });
const p = await ctx.newPage();
const shot = async name => { await p.waitForFunction(() => !document.getElementById("splash"), null, {timeout: 30000}).catch(() => {}); await p.waitForTimeout(900); await p.evaluate(() => window.scrollTo(0, 0)); await p.screenshot({path: path.join(SHOTS, name + ".png"), fullPage: true}); console.log("saved " + name); };
const tap = async sel => { await p.evaluate(s => { const e = document.querySelector(s); if (!e) throw new Error("missing " + s); e.click(); }, sel); await p.waitForTimeout(400); };
const step = async (name, fn) => { try { await fn(); } catch(e){ console.log("could not do " + name + ": " + e.message); console.log((await p.evaluate(() => document.body.innerText)).slice(0, 600)); } };
const answerD1 = async () => { for (const k of ["sport", "goal", "lifts", "longDay"]){ const on = await p.locator('[data-act="d1pick"][data-k="' + k + '"][aria-pressed="true"]').count(), n = await p.locator('[data-act="d1pick"][data-k="' + k + '"]').count();
  if (n && !on) await tap('[data-act="d1pick"][data-k="' + k + '"]' + (k === "lifts" ? '[data-v="2"]' : k === "longDay" ? '[data-v="6"]' : '')); } };
// version 1: the welcome page ("current")
await step("current", async () => {
  await p.goto(URL0 + "?fr=current"); await p.waitForSelector(".welcome h1", {timeout: 30000}); await shot("A1-first-screen");
  await tap('.welcome [data-act="intent"][data-v="run"]'); await tap('.welcome [data-act="intent"][data-v="strength"]'); await shot("A2-after-picks");
  await tap('.welcome [data-act="d1"]'); await p.waitForSelector(".d1"); await answerD1(); await shot("A3-quick-answers");
  await tap('[data-act="d1show"]'); await p.waitForSelector('[data-act="d1save"]'); await shot("A4-week-with-save-my-plan");
  await tap('[data-act="d1save"]'); await p.waitForSelector("#authform"); await shot("A5-create-account");
  await p.goto(URL0 + "?fr=current"); await p.waitForSelector(".welcome h1"); await shot("A6-first-screen-after-leaving-save-my-plan-and-start-a-new-plan");
});
// version 2: days first ("week")
await step("week", async () => {
  await p.evaluate(() => { localStorage.removeItem("hp-pending"); localStorage.removeItem("hp-fr"); });
  await p.goto(URL0 + "?fr=week"); await p.waitForSelector(".fr", {timeout: 30000}); await shot("B1-first-screen-days-version");
  for (const d of [0, 2, 4]) await tap('[data-act="frday"][data-v="' + d + '"]');
  await tap('[data-act="frpick"][data-k="sport"][data-v="run"]');
  const more = async k => { const n = await p.locator('[data-act="frpick"][data-k="' + k + '"]').count(), on = await p.locator('[data-act="frpick"][data-k="' + k + '"][aria-pressed="true"]').count(); if (n && !on) await tap('[data-act="frpick"][data-k="' + k + '"]'); };
  await more("dist"); await more("start"); await shot("B2-after-picks-days-version");
  await tap('[data-act="frshow"]'); await p.waitForSelector('[data-act="frsave"]'); await shot("B3-week-with-save-my-plan-days-version");
});
await b.close();
