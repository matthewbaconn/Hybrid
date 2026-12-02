// Paces that update from logged runs (Dec 2, Matthew: "Build it"). Mocks the API in the browser (made-up member, no live
// data). The plan logic itself is tested in tests/plan_features.mjs. Checks:
//   - a member whose plan workouts came in faster than target sees "Your paces got faster" on Today, with the new easy range
//   - Got it hides that card, and it stays hidden after a reload
//   - Training paces shows the faster paces and says when and why they moved
//   - Turn off goes back to the setup paces and saves autoPace false; Turn on brings the update back
// Run: node tests/auto_paces.mjs  (serves this folder itself)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
await import(path.join(root, "plan.js")); const HP = globalThis.HP;
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(8098);
const press = (p, sel) => p.evaluate(sel => { const e = document.querySelector(sel); if (!e) throw new Error("missing " + sel); e.click(); }, sel);   // no scrolling or overlap checks
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const today = HP.isoLocal(new Date()), monday = HP.mondayOf(today);
// a half-marathon plan set up a few weeks ago, workouts about 5% faster than target at 6/10. Weekly updates skip a week when
// the change would be tiny, so it tries a few start weeks and picks one whose latest update is recent enough to show on Today.
export function fastMember(){
  let best = null;
  for (const bw of [4, 3, 5, 6]) for (const f of [.95, .96, .94]){
    const prof = {name: "Casey", goal: "half", raceDate: HP.addDays(monday, 7 * 6 + 6), days: [1, 3, 5, 6], longDay: 6, weekly: 25, longest: 9, prDist: "10k", prSec: 3000,
      lifts: 0, liftExp: "Some", weight: 160, start: HP.addDays(monday, -7 * (bw + 4)), built: HP.addDays(monday, -7 * bw), pv: 2, age: 30};
    const pl = HP.buildPlan(prof, today), acts = []; let n = 0;
    for (const w of pl.weeks) for (const d of w.days){ if (d.date >= today || d.date < prof.built) continue; d.sessions.forEach(s => {
      if (s.type === "workout" && !s.base && HP.PACE_KEYS.includes(s.k)){ const tg = Math.round(pl.P[s.k] * f), e = Math.round(pl.P.E[0]);
        acts.push({id: "w" + n++, source: "garmin", date: d.date, type: "run", name: s.title, mi: 4, minutes: Math.round((2 * e + 2 * tg) / 60), laps: JSON.stringify([[1609.34, e], [1609.34, tg], [1609.34, tg], [1609.34, e]]), rpe: 6, avg_hr: 158}); }
      else if (s.type === "easy" || s.type === "long"){ const mi = s.mi || 4; acts.push({id: "e" + n++, source: "garmin", date: d.date, type: "run", name: "Easy run", mi, minutes: Math.round(mi * (pl.P.E[0] + pl.P.E[1]) / 120), avg_hr: 142}); }
    }); }
    const last = HP.applyAuto(HP.buildPlan(prof, today), acts, today).auto.last;
    best = best || {prof, acts};
    if (last && last.to < last.from && HP.daysBetween(last.date, today) <= 6) return {prof, acts};
  }
  return best;
}
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)){
  const {prof, acts} = fastMember(); let saved = prof, puts = 0;
  const expect = HP.applyAuto(HP.buildPlan(prof, today), acts, today);
  t(expect.auto.last && expect.P.M < expect.P0.M, "the made-up member's runs move their paces (" + HP.pace(expect.P0, "E") + " -> " + HP.pace(expect.P, "E") + ")");
  const b = await chromium.launch(), ctx = await b.newContext({viewport: {width: 390, height: 844}}), p = await ctx.newPage();
  p.on("pageerror", e => { console.log("page error: " + e.message); bad++; });
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, async r => {
    const u = new URL(r.request().url()), m = r.request().method();
    if (u.pathname === "/api/me") return r.fulfill({json: {user: {id: "a1", name: "Casey Runner", email: "a1@t.test", terms_at: "2026-11-18T10:00:00Z"}, profile: saved, activities: acts, done: [], features: {}, strava: {available: false, connected: false}, garmin: {available: true, connected: true}}});
    if (m === "PUT" && u.pathname === "/api/profile"){ saved = JSON.parse(r.request().postData()).profile; puts++; return r.fulfill({json: {ok: true}}); }
    return r.fulfill({json: {}});
  });
  // the synced runs are already seen, so the "Nice run" sheet for yesterday's run doesn't cover the screen
  await ctx.addInitScript(ids => { try { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-actpop", ids); } catch(e){} }, JSON.stringify(acts.map(a => a.id)));
  try {
  await p.goto("http://localhost:8098/"); await p.waitForTimeout(2200);
  const card = await p.$(".autoc"), txt = card ? await card.innerText() : "";
  t(/got faster/i.test(txt) && txt.includes(HP.pace(expect.P, "E")), "Today shows the paces got faster, with the new easy range");
  if (card){ await press(p, ".autoc [data-act=autoseen]"); await p.waitForTimeout(300); }
  t(!(await p.$(".autoc")), "Got it hides the card");
  await p.reload(); await p.waitForTimeout(2200);
  t(!(await p.$(".autoc")), "and it stays hidden after a reload");
  await p.evaluate(() => { const x = document.createElement("button"); x.dataset.act = "go"; x.dataset.scr = "t-paces"; x.hidden = true; document.body.appendChild(x); x.click(); x.remove(); }); await p.waitForTimeout(500);
  let body = await p.innerText("main, #app, body");
  t(body.includes(HP.pace(expect.P, "E")) && !body.includes(HP.pace(expect.P0, "E")), "Training paces shows the updated easy range");
  t(/Paces update from your runs/.test(body) && /Last updated/.test(body) && /workouts came in faster/.test(body), "and says when and why they moved");
  await press(p, "[data-act=autopace]"); await p.waitForTimeout(600);
  body = await p.innerText("main, #app, body");
  t(saved.autoPace === false && puts === 1, "Turn off saves autoPace false");
  t(body.includes(HP.pace(expect.P0, "E")) && /Off: your paces stay/.test(body), "and the setup paces come back");
  await press(p, "[data-act=autopace]"); await p.waitForTimeout(600);
  body = await p.innerText("main, #app, body");
  t(!("autoPace" in saved) && body.includes(HP.pace(expect.P, "E")), "Turn on brings the updated paces back");
  } catch(e){ console.log("FAIL stopped early: " + e.message.split("\n")[0]); bad++; }
  await b.close(); srv.close();
  console.log(bad ? bad + " failed" : "ALL PASS"); process.exit(bad ? 1 : 0);
}
