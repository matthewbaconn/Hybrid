// Treadmill card (Dec 8, 2026). Mocks the API in the browser (a made-up member, no live data). Checks, in dark and light:
//   - Today's workout on Treadmill shows each step (in the workout's step list, as main's treadmill view has it) with its belt
//     speed and incline, speeds matching the plan's paces
//   - hill sprints go to 6%, everything else 1%; metric members see km/h
//   - Outside switches the steps back to paces with no incline; Treadmill brings the speeds back
//   - no page errors
// SHOTS=<dir> also writes the card in dark and light for the PR.
// Run: node tests/treadmill_card.mjs  (serves this folder itself)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
await import(path.join(root, "units.js")); await import(path.join(root, "plan.js")); const HP = globalThis.HP;
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(8098);
const press = (p, sel) => p.evaluate(sel => { const e = document.querySelector(sel); if (!e) throw new Error("missing " + sel); e.click(); }, sel);
const goScr = (p, s) => p.evaluate(s => { const x = document.createElement("button"); x.dataset.act = "go"; x.dataset.scr = s; x.hidden = true; document.body.appendChild(x); x.click(); x.remove(); }, s);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const today = HP.isoLocal(new Date()), monday = HP.mondayOf(today), shots = process.env.SHOTS;
// a half-marathon plan in its Build weeks whose workout falls on today
function member(){
  const d = HP.dow(today);
  for (const days of [[d, (d + 2) % 7, (d + 4) % 7], [d, (d + 3) % 7, (d + 5) % 7], [(d + 5) % 7, d, (d + 2) % 7]]){
    const longDay = days.find(x => x !== d && HP.dow(HP.addDays(today, 1)) !== x) ?? days[1];
    const prof = {name: "Jordan", goal: "half", raceDate: HP.addDays(monday, 7 * 6 + 6), goalSec: 6300, weekly: 25, longest: 10, prDist: "10k", prSec: 2880, weight: 150,
      lifts: 0, liftExp: "Some", days: days.slice().sort((a, b) => a - b), longDay, age: 30, start: HP.addDays(monday, -7 * 6), built: HP.addDays(monday, -7 * 6), pv: 2, venue: "treadmill"};
    const pl = HP.buildPlan(prof, today), day = HP.dayOf(pl, today), s = day && day.sessions.find(x => x.type === "workout" && !x.base);
    if (s) return {prof, pl, s};
  }
  throw new Error("no member with a workout today");
}
const {prof, pl, s} = member();
// the watch: treadmill steps carry the belt speed and incline in their notes; outside runs are sent exactly as before
{ const notes = w => { const o = []; const walk = st => { if (st.description) o.push(st.description); (st.steps || []).forEach(walk); }; w.segments[0].steps.forEach(walk); return o; };
  const wt = HP.garminWorkout(pl, s, {}, false, today, "imperial"), wm = HP.garminWorkout(pl, s, {}, false, today, "metric"), wo = HP.garminWorkout(pl, {...s, venue: "outside"}, {}, false, today, "imperial");
  t(/^Treadmill · /.test(wt.workoutName) && notes(wt).filter(n => / · belt [\d.–]+ mph, \d%$/.test(n)).length >= s.steps.filter(st => st[2]).length, "watch: treadmill steps say the belt speed and incline (" + notes(wt)[0] + ")");
  t(notes(wm).some(n => /belt [\d.–]+ km\/h, 1%/.test(n)), "watch: metric members get km/h");
  t(!/^Treadmill/.test(wo.workoutName) && notes(wo).every(n => !/belt/.test(n)), "watch: an outside run has no belt notes");
  const tg = w => { const o = []; const walk = st => { if (st.type === "WorkoutStep") o.push(st.targetType); (st.steps || []).forEach(walk); }; w.segments[0].steps.forEach(walk); return o; };
  t(tg(wt).every(x => x === "OPEN") && tg(wo).some(x => x === "PACE"), "watch: no pace alerts on the treadmill, pace targets outside as before");
  const hrp = {...pl, profile: {...pl.profile, target: "hr", age: 30}}, wh = HP.garminWorkout(hrp, s, {}, false, today, "imperial");
  t(tg(wh).some(x => x === "HEART_RATE"), "watch: heart-rate targets still go to treadmill runs");
}
const want = s.steps.map(st => st[2] && !Array.isArray(pl.P[st[2]]) && pl.P[st[2]] != null ? String(HP.mph(pl.P[st[2]] + (st[3] || 0))) : null);

for (const theme of ["dark", "light"]) for (const units of theme === "dark" ? ["us", "metric"] : ["us"]){
  let saved = JSON.parse(JSON.stringify(prof));
  const b = await chromium.launch(), ctx = await b.newContext({viewport: {width: 390, height: shots ? 1300 : 844}, deviceScaleFactor: shots ? 2 : 1}), p = await ctx.newPage();
  p.on("pageerror", e => { console.log("page error: " + e.message); bad++; });
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev|api\.milesetapp\.com/, async r => {
    const u = new URL(r.request().url()), m = r.request().method();
    if (u.pathname === "/api/me") return r.fulfill({json: {user: {id: "a1", name: "Jordan Runner", email: "a1@t.test", terms_at: "2026-11-18T10:00:00Z"}, profile: saved, settings: units === "metric" ? {units_pref: "metric"} : {}, activities: [], done: [], features: {}, strava: {available: false, connected: false}, garmin: {available: true, connected: true}}});
    if (m === "PUT" && u.pathname === "/api/profile"){ saved = JSON.parse(r.request().postData()).profile; return r.fulfill({json: {ok: true}}); }
    return r.fulfill({json: {}});
  });
  await ctx.addInitScript(([th, un]) => { try { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-theme", th); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now())); } catch(e){} }, [theme, units]);
  const tag = theme + (units === "metric" ? ", metric" : "");
  try {
    await p.goto("http://localhost:8098/"); await p.waitForTimeout(2000);
    await goScr(p, "session"); await p.waitForTimeout(400);
    const rows = await p.$$eval(".sess .steps li", els => els.map(e => { const b = e.querySelector(".pc"), i = e.querySelector(".talk"), m = /(\d+)% incline/.exec(i ? i.textContent : "");
      return [e.textContent, b ? b.textContent.trim().split(" ")[0] : "", m ? m[1] + "%" : "", b ? b.textContent : ""]; }));
    t(rows.length === s.steps.length, tag + ": the step list has every step (" + rows.length + " of " + s.steps.length + ")");
    if (units === "us"){
      t(want.every((w, i) => !w || rows[i][1] === w), tag + ": speeds match the plan's paces (" + rows.map(r => r[1]).join(", ") + " mph)");
      t(rows.every((r, i) => !s.steps[i][2] && !/hill|stride/i.test(s.steps[i][0]) || r[2] === (!s.steps[i][2] && /hill/i.test(s.steps[i][0]) ? "6%" : "1%")), tag + ": incline 1%, hill sprints 6%");
      t(rows.some(r => /mph/.test(r[3])) && /labeled Treadmill/.test(await p.$eval(".vnote", e => e.textContent)), tag + ": speeds in mph, note mentions the watch workout");
    } else {
      const km = s.steps.findIndex(st => st[2] && !Array.isArray(pl.P[st[2]]));
      t(rows.some(r => /km\/h/.test(r[3])) && (km < 0 || Math.abs(+rows[km][1] - HP.mph(pl.P[s.steps[km][2]] + (s.steps[km][3] || 0)) * 1.609) < .2), tag + ": km/h, converted (" + (km >= 0 ? rows[km][1] : "-") + ")");
    }
    if (shots && units === "us"){ fs.mkdirSync(shots, {recursive: true}); await p.evaluate(() => { const c = document.querySelector(".venue"); if (c) window.scrollTo(0, c.getBoundingClientRect().top + window.scrollY - 360); }); await p.screenshot({path: path.join(shots, "treadmill-" + theme + ".png")}); }
    if (theme === "dark" && units === "us"){
      await press(p, '[data-act=venue][data-v="outside"]'); await p.waitForTimeout(400);
      const inc = () => p.$$eval(".sess .steps li", els => els.some(e => /% incline/.test(e.textContent)));
      t(!(await inc()) && saved.venues && Object.values(saved.venues).includes("outside"), tag + ": Outside drops the speeds and inclines and saves the choice");
      await press(p, '[data-act=venue][data-v="treadmill"]'); await p.waitForTimeout(400);
      t(await inc(), tag + ": Treadmill brings them back");
    }
  } catch(e){ console.log("FAIL " + tag + " stopped early: " + e.message.split("\n")[0]); bad++; }
  await b.close();
}
srv.close();
console.log(bad ? bad + " failed" : "ALL PASS"); process.exit(bad ? 1 : 0);
