import {answerTracking} from "./run_walk.mjs";
// Running sign-up, one question per screen (plan engine v3, Dec 10, 2026). Mocks the API in the browser. Walks a marathon
// runner at 60 mi/week through goal, now, peak, race, days, short days, lifting, long-run day, about you and the plan
// preview, and checks: each screen shows its one question, the peak is suggested from goal + current, the preview shows
// phases, a weekly-miles chart, paces and a sample week, editing the peak there changes the plan, and the saved profile
// carries peak and shortDays with the short day capped in the built plan.
// Run: node tests/run_setup.mjs  (serves this folder itself). SHOTS=<dir> also saves a phone picture of each screen.
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const PORT = +(process.env.PORT || 8097), SHOTS = process.env.SITE_ROOT ? null : process.env.SHOTS;
const SITE = process.env.SITE_ROOT ? path.resolve(process.env.SITE_ROOT) : root;
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(SITE, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(PORT);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const b = await chromium.launch();
const ctx = await b.newContext({viewport: {width: 390, height: 844}, deviceScaleFactor: SHOTS ? 2 : 1});
await ctx.addInitScript(() => { try { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-new", "9999"); } catch(e){} });
const p = await ctx.newPage(), state = {saved: null};
p.on("pageerror", e => { console.log("FAIL page error: " + e.message); bad++; });
await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
await p.route(/hybrid-api\.hybridapp\.workers\.dev|api\.milesetapp\.com/, async r => {
  const u = new URL(r.request().url());
  if (u.pathname === "/api/me") return r.fulfill({json: {user: {id: "u1", name: "Casey Runner", email: "u1@t.test", terms_at: "2026-11-01T10:00:00Z"}, profile: null, activities: [], done: [], features: {}, strava: {available: false, connected: false}}});
  if (u.pathname === "/api/profile" && r.request().method() === "PUT"){ state.saved = JSON.parse(r.request().postData() || "{}").profile; return r.fulfill({json: {ok: true}}); }
  return r.fulfill({json: {}});
});
let shot = 0; const snap = async name => { if (SHOTS){ fs.mkdirSync(SHOTS, {recursive: true}); await p.screenshot({path: path.join(SHOTS, String(++shot).padStart(2, "0") + "-" + name + ".png"), fullPage: true}); } };
const h2 = () => p.evaluate(() => (document.querySelector("section.setup h2.sec-t") || {}).textContent || "");
const next = async () => { await p.click('[data-act="next"]'); await p.waitForTimeout(250); };
const err = () => p.evaluate(() => { const e = document.querySelector("#s-err"); return e ? e.textContent.trim() : ""; });
try {
  await p.goto("http://localhost:" + PORT + "/");
  await p.waitForSelector("h2.sec-t >> text=What's your goal?", {timeout: 15000});
  if (process.env.SITE_ROOT){ await p.click('label.opt:has(input[value="marathon"])'); }
  else {
    await p.click('label.opt:has(input[value="marathon"])');
    const race = new Date(Date.now() + 26 * 7 * 864e5).toISOString().slice(0, 10);
    await p.fill("#s-date", race); await snap("goal"); await next();
    t(/run now/i.test(await h2()) && !!(await p.$("#s-weekly")), "screen 2 asks how much they run now (" + await h2() + ")");
    await p.fill("#s-weekly", "60"); await p.fill("#s-longest", "14"); await snap("now"); await next();
    t(/build/i.test(await h2()), "screen 3 asks how high to build (" + await h2() + ")");
    const def = +(await p.inputValue("#s-peak"));
    t(def >= 85 && def <= 92, "the peak is suggested from goal + current: marathon at 60 → " + def);
    await snap("peak"); await next();
    t(/recent race/i.test(await h2()), "screen 4 asks for a recent race (" + await h2() + ")");
    await p.click('label.opt:has(input[name="prDist"][value="half"])'); await p.waitForSelector("#s-pr");
    await p.fill("#s-pr", "1:35:00"); await snap("race"); await next();
    t(/which days/i.test(await h2()), "screen 5 asks for run days (" + await h2() + ")");
    for (const d of [0, 1, 2, 3, 5, 6]) { const on = await p.isChecked('input[name="days"][value="' + d + '"]'); if (!on) await p.click('label.opt:has(input[name="days"][value="' + d + '"])'); }
    for (const d of [4]) { const on = await p.isChecked('input[name="days"][value="' + d + '"]'); if (on) await p.click('label.opt:has(input[name="days"][value="' + d + '"])'); }
    await snap("days"); await next();
    t(/short days/i.test(await h2()), "screen 6 asks about short days (" + await h2() + ")");
    await p.click('label.opt:has(input[name="shortDays"][value="2"])'); await p.fill("#s-cap", "4"); await snap("short"); await next();
    t(/lift/i.test(await h2()), "screen 7 asks about lifting (" + await h2() + ")");
    const seeded = await p.evaluate(() => [...document.querySelectorAll('input[name="liftDays"]:checked')].map(x => +x.value));
    t(seeded.length === 2, "lifting starts with the plan's 2 days ticked, ready to keep or clear (" + seeded + ")");
    for (const d of [0, 1, 2, 3, 4, 5, 6]) if ((await p.isChecked('input[name="liftDays"][value="' + d + '"]')) !== [1, 4].includes(d)) await p.click('label.opt:has(input[name="liftDays"][value="' + d + '"])');
    await snap("lift"); await next();
    t(/long run/i.test(await h2()), "screen 8 asks for the long-run day (" + await h2() + ")");
    await snap("long"); await next(); await answerTracking(p);
    t(/about you/i.test(await h2()), "screen 9 asks about you (" + await h2() + ")");
    await p.fill("#s-w", "165"); await snap("body"); await next();
    const pv = await p.evaluate(() => ({ph: document.querySelectorAll(".rpv-ph [role=listitem]").length, bars: document.querySelectorAll(".rpv-chart rect").length,
      pace: document.querySelectorAll(".rpv-pace li").length, txt: document.querySelector("section.setup").innerText}));
    t(pv.ph >= 3 && pv.bars >= 20 && pv.pace >= 3, "preview: phases " + pv.ph + ", chart bars " + pv.bars + ", pace rows " + pv.pace + (await err() ? " err " + await err() : ""));
    t(/From 60 mi to (8\d|9\d) mi a week/.test(pv.txt), "preview says it climbs from 60 to the peak (" + (pv.txt.match(/From[^\n]*/) || [""])[0] + ")");
    await snap("preview");
    await p.click(".rpv-edit summary"); await p.fill("#r-peak", "75"); await p.click('[data-act="rsupd"]'); await p.waitForTimeout(300);
    const pv2 = await p.evaluate(() => document.querySelector("section.setup").innerText);
    t(/to 75 mi a week/.test(pv2), "editing the peak in the preview updates it (" + (pv2.match(/From[^\n]*/) || [""])[0] + ")");
    await next(); await p.waitForSelector("#tabbar", {timeout: 15000}); await p.waitForTimeout(1200);
    const s = state.saved || {};
    t(s.weekly === 60 && s.peak === 75 && s.pv >= 3, "saved profile: weekly 60, peak 75, plan engine v3 (" + JSON.stringify({w: s.weekly, pk: s.peak, pv: s.pv}) + ")");
    t(Array.isArray(s.shortDays) && s.shortDays.length === 1 && +s.shortDays[0].d === 2 && s.shortDays[0].mi === 4, "saved profile: Wednesday short day at 4 mi (" + JSON.stringify(s.shortDays) + ")");
    t(JSON.stringify(s.liftDays) === "[1,4]", "saved profile: lifting days kept (" + JSON.stringify(s.liftDays) + ")");
    const capOk = await p.evaluate(prof => { const pl = HP.buildPlan(prof, new Date().toISOString().slice(0, 10)); return pl.weeks.every(w => w.days.every(d => new Date(d.date + "T12:00").getDay() !== 3 || d.sessions.filter(x => x.mi).reduce((a, x) => a + x.mi, 0) <= 4.01)); }, s);
    t(capOk, "the built plan keeps every Wednesday at 4 mi or less");
  }
} catch(e){ console.log("FAIL error: " + e.message); bad++; }
await b.close(); srv.close();
console.log(bad ? bad + " FAILED" : "ALL PASS"); process.exit(bad ? 1 : 0);
