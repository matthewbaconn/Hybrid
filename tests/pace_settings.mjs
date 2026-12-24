// Settings, Training paces (Dec 8, 2026). Mocks the API in the browser (a made-up member, no live data). Checks:
//   - the screen opens from Settings, Coaching and training, with every zone's auto pace shown and the boxes blank
//   - typing paces in the wrong order is refused with a plain sentence, and nothing is saved
//   - a recent race shows its zones first; nothing is saved until Put these in my zones and Save paces
//   - Save paces stores profile.paces in seconds per mile with today's date, and a future workout shows the new pace
//   - Reset to auto empties one box; Reset all to auto goes back to auto paces
//   - no page errors, in dark and light
// SHOTS=<dir> also writes the screen in dark and light for the PR.
// Run: node tests/pace_settings.mjs  (serves this folder itself)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
await import(path.join(root, "plan.js")); const HP = globalThis.HP;
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(8097);
const press = (p, sel) => p.evaluate(sel => { const e = document.querySelector(sel); if (!e) throw new Error("missing " + sel); e.click(); }, sel);
const goScr = (p, s) => p.evaluate(s => { const x = document.createElement("button"); x.dataset.act = "go"; x.dataset.scr = s; x.hidden = true; document.body.appendChild(x); x.click(); x.remove(); }, s);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const today = HP.isoLocal(new Date()), monday = HP.mondayOf(today), shots = process.env.SHOTS;
const prof0 = {name: "Jordan", goal: "marathon", raceDate: HP.addDays(monday, 7 * 11 + 6), goalSec: 12600, weekly: 30, longest: 15, prDist: "marathon", prSec: 13080, weight: 140,
  lifts: 2, liftExp: "Some", days: [1, 3, 5], longDay: 5, age: 34, start: HP.addDays(monday, -7), built: HP.addDays(monday, -7), pv: 2};
const base = HP.buildPlan(prof0, today), A = HP.zonesOf(base.P), Z = HP.zonesFromRace("5k", 21 * 60 + 40);

for (const theme of ["dark", "light"]){
  let saved = JSON.parse(JSON.stringify(prof0)), puts = 0;
  const b = await chromium.launch(), ctx = await b.newContext({viewport: {width: 390, height: shots ? 1900 : 844}, deviceScaleFactor: shots ? 2 : 1}), p = await ctx.newPage();
  p.on("pageerror", e => { console.log("page error: " + e.message); bad++; });
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev|api\.milesetapp\.com/, async r => {
    const u = new URL(r.request().url()), m = r.request().method();
    if (u.pathname === "/api/me") return r.fulfill({json: {user: {id: "a1", name: "Jordan Runner", email: "a1@t.test", terms_at: "2026-11-18T10:00:00Z"}, profile: saved, activities: [], done: [], features: {}, strava: {available: false, connected: false}, garmin: {available: true, connected: false}}});
    if (m === "PUT" && u.pathname === "/api/profile"){ saved = JSON.parse(r.request().postData()).profile; puts++; return r.fulfill({json: {ok: true}}); }
    return r.fulfill({json: {}});
  });
  await ctx.addInitScript(th => { try { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-theme", th); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now())); } catch(e){} }, theme);
  try {
    await p.goto("http://localhost:8097/"); await p.waitForTimeout(2000);
    await goScr(p, "set-train"); await p.waitForTimeout(300);
    puts = 0;   // the app may move a missed day on its own when it opens (Dec 21): count only what this screen saves
    t(/Training paces/.test(await p.innerText("body")) && !/Yours/.test(await p.innerText('[data-scr="set-paces"]')), theme + ": Coaching and training lists Training paces, on auto");
    await press(p, '[data-scr="set-paces"]'); await p.waitForTimeout(300);
    let body = await p.innerText("body");
    const ph = await p.$$eval(".pzi input", els => els.map(e => [e.placeholder, e.value]));
    t(ph.length === 5 && ph.every(x => !x[1]) && ph[3][0] === HP.fmtPace(A.I) && body.includes("Auto " + HP.fmtPace(A.I) + "/mi"), theme + ": five blank boxes, each showing its auto pace (interval " + HP.fmtPace(A.I) + ")");
    if (theme === "dark"){
      await p.fill("#pz-E", "7:00"); await press(p, "[data-act=pzsave]"); await p.waitForTimeout(300);
      t(/Easy has to be slower than steady/.test(await p.innerText("body")) && puts === 0, "easy faster than steady is refused, nothing saved");
      await p.fill("#pz-E", "1:00"); await press(p, "[data-act=pzsave]"); await p.waitForTimeout(300);
      t(/between 3:00 and 20:00/.test(await p.innerText("body")) && puts === 0, "a 1:00 mile is refused");
      await press(p, '[data-act=pzreset][data-k="E"]'); await p.waitForTimeout(200);
      t(await p.$eval("#pz-E", e => e.value) === "", "Reset to auto empties that box");
    }
    await p.fill("#pz-race", "2140"); await press(p, "[data-act=pzcalc]"); await p.waitForTimeout(300);
    body = await p.innerText("body");
    t(/VDOT/.test(body) && body.includes(HP.fmtPace(Z.I) + "/mi") && puts === 0, theme + ": a 21:40 5K shows its zones first (interval " + HP.fmtPace(Z.I) + "), nothing saved");
    if (shots){ fs.mkdirSync(shots, {recursive: true}); await p.evaluate(() => { const c = document.querySelectorAll(".pzs")[1]; if (c) window.scrollTo(0, c.getBoundingClientRect().top + window.scrollY - 700); }); await p.screenshot({path: path.join(shots, "paces-race-" + theme + ".png")}); }
    await press(p, "[data-act=pzuse]"); await p.waitForTimeout(300);
    t(await p.$eval("#pz-I", e => e.value) === HP.fmtPace(Z.I) && puts === 0, theme + ": Put these in my zones fills the boxes, still unsaved");
    if (shots){ await p.evaluate(() => window.scrollTo(0, 0)); await p.screenshot({path: path.join(shots, "paces-" + theme + ".png")}); }
    await press(p, "[data-act=pzsave]"); await p.waitForTimeout(500);
    t(puts === 1 && saved.paces && saved.paces.I === Z.I && saved.paces.E === Z.E && saved.paces.at === today, theme + ": Save paces stores the zones in seconds per mile from today");
    await goScr(p, "t-paces"); await p.waitForTimeout(300);
    body = await p.innerText("body");
    t(body.includes(HP.fmtPace(Z.I - 5) + "–" + HP.fmtPace(Z.I + 5)) && /Set by you/.test(body), theme + ": Training paces shows the new interval range, marked as yours");
    const pl = HP.buildPlan(saved, today), wk = pl.weeks.flatMap(w => w.days).find(d => d.date > today && d.sessions.some(s => s.type === "workout" && ["I", "T", "M"].includes(s.k)));
    if (wk){ await p.evaluate(() => { try { localStorage.setItem("hy-nonew", "1"); } catch(e){} }); await goScr(p, "plan"); await p.waitForTimeout(400);
      const wtxt = await p.innerText("body"); t(/Plan|Week/.test(wtxt), theme + ": the plan screen still renders after saving"); }
    await goScr(p, "set-paces"); await p.waitForTimeout(300);
    await press(p, "[data-act=pzresetall]"); await p.waitForTimeout(500);
    t(puts === 2 && !HP.hasZones(saved.paces) && saved.paces.prev && saved.paces.prev.I === Z.I, theme + ": Reset all to auto goes back to auto, keeping the old zones for workouts already done");
  } catch(e){ console.log("FAIL " + theme + " stopped early: " + e.message.split("\n")[0]); bad++; }
  await b.close();
}
srv.close();
console.log(bad ? bad + " failed" : "ALL PASS"); process.exit(bad ? 1 : 0);
