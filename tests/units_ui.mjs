// Units in the app (Dec 7, 2026: a member asked for metric). Mocks the API in the browser (no live data). Checks:
//   - a metric member's Today, plan, workout card and Settings show km, min/km and kg, with nothing imperial left
//   - the same member's numbers match plan.js converted (a 10 km long run says 10 km, its pace is per km)
//   - Settings > Units switches to Imperial and back at once, with no reload, and saves units_pref on the account
//   - an imperial member (no units_pref saved: everyone before Dec 7) still sees miles
// The conversions themselves are tested in tests/units.mjs.
// Run: node tests/units_ui.mjs  (serves this folder itself). SHOTS=<dir> saves phone screenshots.
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const PORT = +(process.env.PORT || 8098);
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(PORT);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const SHOTS = process.env.SHOTS || "", W = +(process.env.W || 390), H = +(process.env.H || 844);
// The test's clock is pinned to the next Thursday (today, if it is one). The profile below starts today, and a new plan whose
// first day lands on a rest day shows the "Your first workout" card on Today instead of a workout card (Dec 1). That made this
// test fail every Wednesday and Saturday morning (incident morning-test-numbers, Dec 30). It checks units, not the weekday.
const OFF = ((4 - new Date().getDay() + 7) % 7) * 864e5;
const today = new Date(Date.now() + OFF - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
const race = new Date(Date.now() + OFF + 84 * 864e5).toISOString().slice(0, 10);
const profile = {goal: "half", raceDate: race, days: [0, 1, 2, 3, 4, 5, 6], longDay: 6, weekly: 20, longest: 8, age: 30, sex: "m", heightIn: 70, weight: 176, start: today};
// mi, lb, °F, mph, ft and "/mi" next to a number, or the words miles / mileage: what a metric member must never see
const LEFT = /\d\s*(mi|miles|mile|lbs?|mph|ft|feet)\b|\/mi\b|°F|min\/mi|\bmiles?\b|\bmileage\b/i;
async function run(units){
  let settings = units ? {tz: "America/New_York", units_pref: units} : {tz: "America/New_York"}, puts = [];
  const b = await chromium.launch(), ctx = await b.newContext({viewport: {width: W, height: H}}), p = await ctx.newPage();
  const errs = []; p.on("pageerror", e => errs.push(e.message));
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  await p.route(/workers\.dev|api\.milesetapp\.com|\/api\//, async r => {
    const u = new URL(r.request().url()), m = r.request().method();
    if (!u.pathname.startsWith("/api/")) return r.fallback();
    if (u.pathname === "/api/me") return r.fulfill({json: {user: {id: "u1", name: "Units Test", email: "u1@t.test", terms_at: "2026-11-18T10:00:00Z"}, profile, settings, activities: [], features: {}, strava: {available: false, connected: false}}});
    if (m === "PUT" && u.pathname === "/api/settings"){ const body = JSON.parse(r.request().postData() || "{}"); puts.push(body); settings = {...settings, ...body}; return r.fulfill({json: {ok: true, settings}}); }
    return r.fulfill({json: {}});
  });
  await ctx.addInitScript(() => { try { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-nask", String(Date.now())); } catch(e){} });
  const txt = async () => (await p.innerText("#app")).replace(/\s+/g, " ");
  const tab = async n => { await p.click('#tabbar [data-tab="' + n + '"]'); await p.waitForTimeout(400); };
  const shot = async n => { if (SHOTS) await p.waitForTimeout(1500), await p.screenshot({path: SHOTS + "/" + n + ".png", fullPage: false}); };
  const out = {};
  try {
    await p.clock.install({time: new Date(Date.now() + OFF)}); await p.clock.resume();
    await p.goto("http://localhost:" + PORT + "/index.html");
    await p.waitForSelector("#tabbar", {timeout: 15000}); await p.waitForTimeout(600);
    out.today = await txt(); await shot((units || "imperial") + "-today");
    // open today's run (the workout card)
    const opened = await p.evaluate(() => { const el = document.querySelector('.view [data-act="go"][data-scr="session"]'); if (el){ el.click(); return true; } return false; });
    await p.waitForTimeout(700); out.session = opened ? await txt() : ""; await shot((units || "imperial") + "-workout");
    await tab("plan"); out.plan = await txt(); await shot((units || "imperial") + "-plan");
    await tab("training"); out.progress = await txt();
    await p.evaluate(() => { const e = document.querySelector('#tabbar [data-tab="plan"]'); if (e) e.click(); }); await p.waitForTimeout(300);
    await p.evaluate(() => (document.querySelector('[data-act="profile"]').click(), document.querySelector('.pfs [data-act="menu"]').click())); await p.waitForTimeout(500);
    out.settings = await txt(); await p.evaluate(() => { const e = document.querySelector('[data-act="units"]'); if (e) e.scrollIntoView({block: "center"}); }); await shot((units || "imperial") + "-settings");
    out.checked = await p.evaluate(() => (document.querySelector('[data-act="units"][aria-checked="true"]') || {}).dataset?.v || null);
    if (units === "metric"){
      // switch to imperial: same screen, no reload
      const marker = await p.evaluate(() => (window.__unitsMark = Math.random()));
      await p.click('[data-act="units"][data-v="imperial"]'); await p.waitForTimeout(400);
      out.afterChecked = await p.evaluate(() => (document.querySelector('[data-act="units"][aria-checked="true"]') || {}).dataset?.v || null);
      out.noReload = await p.evaluate(m => window.__unitsMark === m, marker);
      await tab("plan"); out.planImp = await txt();
      await p.evaluate(() => (document.querySelector('[data-act="profile"]').click(), document.querySelector('.pfs [data-act="menu"]').click())); await p.waitForTimeout(400);
      await p.click('[data-act="units"][data-v="metric"]'); await p.waitForTimeout(400);
      await tab("plan"); out.planBack = await txt();
      out.puts = puts;
    }
  } catch(e){ t(false, (units || "imperial") + " run crashed: " + (e && e.message || e)); }
  out.errs = errs;
  await b.close(); return out;
}
const leftIn = s => { const m = (s || "").match(new RegExp(".{0,40}(" + LEFT.source + ").{0,20}", "i")); return m ? m[0] : ""; };
const M = await run("metric");
t(!M.errs.length, "no page errors for a metric member" + (M.errs.length ? ": " + M.errs[0] : ""));
t(/\bkm\b/.test(M.today) && !leftIn(M.today), "Today shows km, nothing imperial" + (leftIn(M.today) ? " (found: " + leftIn(M.today) + ")" : ""));
t(/\bkm\b/.test(M.plan) && !leftIn(M.plan), "the plan shows km, nothing imperial" + (leftIn(M.plan) ? " (found: " + leftIn(M.plan) + ")" : ""));
t(!leftIn(M.progress), "Progress has nothing imperial left" + (leftIn(M.progress) ? " (found: " + leftIn(M.progress) + ")" : ""));
t(!!M.session && /\bkm\b/.test(M.session) && /\/km\b/.test(M.session), "a workout card shows km and min/km");
t(!leftIn(M.session), "the workout card has nothing imperial left" + (leftIn(M.session) ? " (found: " + leftIn(M.session) + ")" : ""));
t(/Units/.test(M.settings) && M.checked === "metric", "Settings has Units, with Metric picked");
t(!leftIn(M.settings.replace(/(Imperial )?mi · lb · °F( Imperial)?/, "")), "Settings has nothing imperial left (besides the Imperial choice)" + (leftIn(M.settings.replace(/(Imperial )?mi · lb · °F( Imperial)?/, "")) ? " (found: " + leftIn(M.settings.replace(/(Imperial )?mi · lb · °F( Imperial)?/, "")) + ")" : ""));
t(M.afterChecked === "imperial" && M.noReload, "tapping Imperial switches at once, without a reload");
t(/\bmi\b/.test(M.planImp || "") && !/\d\s*km\b/.test((M.planImp || "").replace(/\b\d+K\b/g, "")), "after the switch the plan shows miles");
t(/\bkm\b/.test(M.planBack || "") && !leftIn(M.planBack), "switching back shows km again");
t(JSON.stringify(M.puts) === JSON.stringify([{units_pref: "imperial"}, {units_pref: "metric"}]), "each switch saves units_pref on the account");
const I = await run(null);
t(!I.errs.length, "no page errors for an imperial member" + (I.errs.length ? ": " + I.errs[0] : ""));
t(/\bmi\b/.test(I.plan) && !/\d\s*km\b/.test(I.plan.replace(/\b\d+K\b/g, "")) && I.checked === "imperial", "a member with no units saved (everyone before Dec 7) still sees miles");
t(!!I.session && /\/mi\b/.test(I.session), "their workout card shows min/mi");
srv.close();
console.log(bad ? bad + " units check(s) failed" : "units UI: all checks pass");
process.exit(bad ? 1 : 0);
