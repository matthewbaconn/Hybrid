// The Start part of a workout names the workout it starts: a walk, ride, swim or easy cardio is never called a run (path test, Dec 22).
// Mocks the API in the browser (no live data). Run: node tests/start_words.mjs
import {chromium} from "playwright"; import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import "../plan.js";
const HP = globalThis.HP, root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); return r.end(); } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); });
await new Promise(r => srv.listen(0, "127.0.0.1", r)); const URL0 = "http://localhost:" + srv.address().port + "/";
let bad = 0; const t = (ok, name, x) => { console.log((ok ? "ok   " : "FAIL ") + name + (ok || !x ? "" : "\n     " + x)); if (!ok) bad++; };
const iso = x => x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0");
const today = iso(new Date()), add = (d, n) => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + n); return iso(x); }, start = HP.mondayOf(today);
const base = {weight: 160, heightIn: 68, age: 32, sex: "f", liftExp: "Some", start, built: today, pv: 4, days: [0, 1, 2, 3, 4, 5, 6], longDay: 6, weekly: 15, longest: 6, prDist: "none", lifts: 0};
const WHO = {walk: {goal: "everyday", bodyGoal: "lose", goalWeight: 145, cardio: "walk"}, ride: {goal: "bike", bikeEvent: "100", raceDate: add(today, 80)}, swim: {goal: "swim", swimEvent: "5000", raceDate: add(today, 80)}, run: {goal: "fitness", weekly: 20}};
const TYPE = {walk: ["walk"], ride: ["bike"], swim: ["swim"], run: ["easy", "long", "workout"]}, b = await chromium.launch();
for (const [what, extra] of Object.entries(WHO)){
  // a start week whose session today is the kind being checked (searched, so the test runs on any weekday)
  let prof = null; for (let l = 0; l < 7 && !prof; l++) for (const st of [0, -7, -14]){ const p = {...base, ...extra, name: "T", longDay: l, start: add(start, st), built: add(today, st)}, d = HP.dayOf(HP.buildPlan(p, today), today); if (d && d.sessions.length === 1 && TYPE[what].includes(d.sessions[0].type)){ prof = p; break; } }
  if (!prof){ t(false, what + ": found a day"); continue; }
  for (const watch of [true, false]){
    const ctx = await b.newContext({viewport: {width: 390, height: 844}, serviceWorkers: "block"}), p = await ctx.newPage(); const errs = []; p.on("pageerror", e => errs.push(e.message));
    await ctx.addInitScript(() => { try { localStorage.setItem("hp-token", "t"); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now())); } catch(e){} });
    await p.route(/^https?:\/\/(?!localhost)/, r => { const u = new URL(r.request().url()); if (!/workers\.dev$/.test(u.host)) return r.abort();
      return r.fulfill({json: u.pathname === "/api/me" ? {user: {id: "u1", name: "T", email: "t@t.test", terms_at: "2026-11-01T10:00:00Z"}, profile: prof, activities: [], done: [], features: {}, strava: {available: true, connected: watch}, garmin: {available: true, connected: false}, push: {key: "x", devices: 0}} : {}}); });
    await p.goto(URL0); await p.waitForSelector("#app [data-scr=\"session\"]", {state: "attached", timeout: 15000}); await p.waitForTimeout(900); await p.evaluate(() => document.querySelector("#app [data-scr=\"session\"]").click()); await p.waitForSelector("#app .sess", {timeout: 8000}); await p.waitForTimeout(400);
    const s = await p.$$eval("#app .sess .rec, #app .sess .fine", n => n.map(x => x.innerText.replace(/\s+/g, " ")).join(" | "));
    t(what === "run" ? !watch || /Start a run on your watch/.test(s) : !/\brun\b/i.test(s), what + (watch ? ", watch linked" : ", no watch") + ": the start words don't call it anything else", s);
    if (watch && what !== "run") t(!/on your watch/.test(s) || s.includes("Start a " + what + " on your watch"), what + ": says start a " + what, s);
    if (what === "swim") t(!/GPS/.test(s), "swim: no GPS promise in the pool", s);
    t(!errs.length, what + ": no page errors", errs.join(" | ")); console.log("     " + s.slice(0, 260)); await ctx.close();
  }
}
await b.close(); srv.close(); console.log(bad ? bad + " failed" : "all start words checks passed"); process.exit(bad ? 1 : 0);
