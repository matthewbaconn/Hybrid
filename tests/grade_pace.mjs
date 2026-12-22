// Grade-adjusted pace on hilly runs (Dec 5, Matthew: "let's do ... the app upgrade"). Mocks the API in the browser
// (made-up member, no live data). The math itself is tested in tests/plan_features.mjs. Checks:
//   - a hilly run's card shows its climb and the pace it's worth on flat ground
//   - the run's page shows a Grade-adj. pace stat and one plain line saying where it comes from
//   - a flat run shows neither
// Run: node tests/grade_pace.mjs [shots folder]  (serves this folder itself)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const {fastMember} = await import(path.join(root, "tests", "auto_paces.mjs")); const HP = globalThis.HP;
const shots = process.argv[2] || null;
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(8099);
const press = (p, sel) => p.evaluate(sel => { const e = document.querySelector(sel); if (!e) throw new Error("missing " + sel); e.click(); }, sel);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const today = HP.isoLocal(new Date());
const {prof} = fastMember();
const hilly = {id: "hill1", source: "garmin", date: HP.addDays(today, -1), start_local: HP.addDays(today, -1) + "T07:10", type: "run", name: "Hill loop", mi: 6, minutes: 54, avg_hr: 150, max_hr: 171, elev_ft: 800, cal: 640};
const flat = {id: "flat1", source: "garmin", date: HP.addDays(today, -2), start_local: HP.addDays(today, -2) + "T07:10", type: "run", name: "River path", mi: 5, minutes: 45, avg_hr: 140, elev_ft: 12, cal: 500};
const gp = HP.gradePace(hilly), flatTxt = HP.fmtPace(gp.pace) + "/mi";
t(gp && !HP.gradePace(flat), "the made-up hilly run has a grade-adjusted pace (" + flatTxt + ") and the flat one doesn't");
const b = await chromium.launch();
for (const [vw, vh, tag] of [[390, 844, "phone"], [1280, 900, "desktop"]]){
  const ctx = await b.newContext({viewport: {width: vw, height: vh}, deviceScaleFactor: shots ? 2 : 1}), p = await ctx.newPage();
  p.on("pageerror", e => { console.log("page error: " + e.message); bad++; });
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => { const u = new URL(r.request().url());
    if (u.pathname === "/api/me") return r.fulfill({json: {user: {id: "a1", name: "Casey Runner", email: "a1@t.test", terms_at: "2026-11-18T10:00:00Z"}, profile: prof, activities: [flat, hilly], done: [], features: {}, strava: {available: false, connected: false}}});
    return r.fulfill({json: {}}); });
  await ctx.addInitScript(() => { try { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-actpop", JSON.stringify(["hill1", "flat1"])); } catch(e){} });
  try {
    await p.goto("http://localhost:8099/"); await p.waitForTimeout(2000);
    await p.evaluate(() => { const x = document.createElement("button"); x.dataset.act = "tab"; x.dataset.tab2 = "activities"; x.hidden = true; document.body.appendChild(x); x.click(); x.remove(); }); await p.waitForTimeout(700);
    const hc = await p.$eval('[data-act=actopen][data-id=hill1]', e => e.innerText).catch(() => ""), fc = await p.$eval('[data-act=actopen][data-id=flat1]', e => e.innerText).catch(() => "");
    t(/9:00/.test(hc) && !/on flat/.test(hc), tag + ": the hilly run's card keeps to its three numbers");
    t(fc && !/on flat/.test(fc), tag + ": the flat run's card doesn't");
    if (shots){ const el = await p.$('[data-act=actopen][data-id=hill1]'); if (el) await el.screenshot({path: path.join(shots, tag + "-card.png")}); }
    await press(p, '[data-act=actopen][data-id=hill1]'); await p.waitForTimeout(800);
    const st = await p.$eval(".astats", e => e.innerText).catch(() => ""), ch = await p.$eval(".adet-chips", e => e.innerText).catch(() => ""), md = await p.$eval(".adx", e => e.textContent).catch(() => "");
    t(ch.includes("800 ft") && ch.includes(flatTxt + " on flat"), tag + ": the run's page shows its climb and " + flatTxt + " on flat");
    t(/Grade-adjusted pace/.test(md) && md.includes(flatTxt) && /9:00\s*\/mi/.test(st), tag + ": the run's page shows Pace 9:00, and More details has grade-adjusted pace " + flatTxt);
    t(/worth on flat ground/.test(md) && /800 ft of climb/.test(md), tag + ": with one plain line saying where it comes from");
    if (shots) await (await p.$(".astats")).screenshot({path: path.join(shots, tag + "-run.png")});
    await p.goBack().catch(() => {}); await p.waitForTimeout(300);
    await p.evaluate(() => { const x = document.createElement("button"); x.dataset.act = "tab"; x.dataset.tab2 = "activities"; x.hidden = true; document.body.appendChild(x); x.click(); x.remove(); }); await p.waitForTimeout(500);
    await press(p, '[data-act=actopen][data-id=flat1]'); await p.waitForTimeout(800);
    const fs2 = await p.$eval(".view", e => e.textContent).catch(() => "none");
    t(fs2 !== "none" && !/Grade-adj/.test(fs2) && !/flat ground/.test(fs2), tag + ": a flat run's page has no grade-adjusted pace");
  } catch(e){ console.log("FAIL stopped early: " + e.message.split("\n")[0]); bad++; }
  await ctx.close();
}
await b.close(); srv.close();
console.log(bad ? bad + " failed" : "ALL PASS"); process.exit(bad ? 1 : 0);
