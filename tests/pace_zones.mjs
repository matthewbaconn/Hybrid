// Your own training paces (Dec 8, Settings > Training paces). Made-up members only, the API is mocked in the browser.
// Part 1, the plan logic (plan.js):
//   - VDOT zone math against Daniels' published table, race times that don't fit, clamping, the order check
//   - an override reaches every future run's targets, the Garmin export and the calendar feed; past sessions keep theirs
//   - "came in fast / too hard" nudges restart from zero on new paces; readiness and heat still work on top
// Part 2, the app: the Settings screen shows auto values, saves overrides, rejects out-of-order paces, previews a race
//   before using it, resets to auto; Today shows the new pace; a finished run keeps its old pace.
//   With --shots <dir> it also saves light and dark screenshots of the screen.
// Run: node tests/pace_zones.mjs [--shots dir]   (serves this folder itself)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
await import(path.join(root, "units.js")); await import(path.join(root, "plan.js")); const HP = globalThis.HP;
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const near = (a, b, tol) => Math.abs(a - b) <= tol, mmss = s => HP.fmtPace(s);

/* ---------- part 1: zone math ---------- */
// Daniels' Running Formula, VDOT 50: 5K 19:57, marathon 3:10:49 (7:17/mi), threshold 6:51/mi, interval 1:35/400 m (6:22/mi), rep 89 s/400 (5:58)
const v50 = HP.zonesFromRace("5k", 19 * 60 + 57);
t(v50 && near(v50.vdot, 50, .3), "a 19:57 5K is VDOT 50 (" + (v50 && v50.vdot) + ")");
t(v50 && near(v50.zones.M, 437, 4) && near(v50.zones.T, 411, 5) && near(v50.zones.I, 382, 6) && near(v50.zones.R, 358, 6),
  "VDOT 50 paces match the table: M " + mmss(v50.zones.M) + ", T " + mmss(v50.zones.T) + ", I " + mmss(v50.zones.I) + ", R " + mmss(v50.zones.R));
const fromM = HP.zonesFromRace("marathon", 3 * 3600 + 10 * 60 + 49);
t(fromM && near(fromM.vdot, 50, .5), "a 3:10:49 marathon gives the same VDOT (" + (fromM && fromM.vdot) + ")");
const h = HP.zonesFromRace("half", 1 * 3600 + 40 * 60), tk = HP.zonesFromRace("10k", 45 * 60);
t(h && tk && h.zones.I > tk.zones.I, "a 1:40 half is slower fitness than a 45:00 10K");
t(HP.zonesFromRace("5k", 60) === null && HP.zonesFromRace("5k", 0) === null && HP.zonesFromRace("swim", 1200) === null, "an impossible time or a non-running race gives nothing");
t((HP.zonesFromRace("5k", HP.parseTime("2130")) || {}).t === 1290, "21:30 typed as digits is read as 21:30");
t(HP.ZONE_KEYS.every((k, i) => i === 0 || v50.zones[k] < v50.zones[HP.ZONE_KEYS[i - 1]]), "zones from a race are in order, easy slowest");
// validation
t(HP.zoneOrder({E: 540, M: 470, T: 440, I: 405, R: 385}) === "", "paces in order pass");
t(/Threshold.*faster than steady/i.test(HP.zoneOrder({E: 540, M: 440, T: 450, I: 405, R: 385})), "threshold slower than steady is refused, in words");
t(/Interval.*faster than threshold/i.test(HP.zoneOrder({E: 540, M: 470, T: 440, I: 440, R: 385})), "interval equal to threshold is refused");
t(/Steady.*faster than easy/i.test(HP.zoneOrder({E: 460, M: 470, T: 440, I: 405, R: 385})), "easy faster than steady is refused");
const cz = HP.cleanZone({from: "2026-12-08", E: 30, I: 99999, T: "abc", M: 470});
t(cz.E === HP.ZONE_LIM.E[0] && cz.I === HP.ZONE_LIM.I[1] && !cz.T && cz.M === 470, "absurd values are clamped, junk dropped");
t(HP.cleanZone({E: 500}) === null, "an entry with no date is dropped");

/* ---------- part 1: overrides reach the plan ---------- */
const today = HP.isoLocal(new Date()), monday = HP.mondayOf(today);
const base = {name: "Casey", goal: "half", raceDate: HP.addDays(monday, 7 * 6 + 6), days: [1, 3, 5, 6], longDay: 6, weekly: 25, longest: 9, prDist: "none", easyPace: 600,
  lifts: 0, liftExp: "Some", weight: 160, start: HP.addDays(monday, -42), built: HP.addDays(monday, -42), pv: 2, age: 30};
const mine = {E: 520, M: 465, T: 437, I: 402, R: 380};
const plan0 = HP.applyAuto(HP.buildPlan(base, today), [], today), auto0 = HP.zoneAuto(plan0.P);
const prof1 = HP.setZones(base, mine, today, null);
const plan1 = HP.applyAuto(HP.buildPlan(prof1, today), [], today);
t(JSON.stringify(HP.zoneAuto(plan1.P)) === JSON.stringify(mine), "saved paces become the plan's paces (" + Object.values(mine).map(mmss).join(", ") + ")");
t(JSON.stringify(HP.zoneAuto(plan1.Pauto)) === JSON.stringify(auto0), "and the auto values are still there for the screen");
t(plan1.P.E[1] === 570 && plan1.P.L[0] === 505 && plan1.P.H > plan1.P.T && plan1.P.H < plan1.P.M, "easy range, long run and half pace follow");
t(near(plan1.pred.half / 13.109, plan1.P.H, 8), "race predictions match the new paces");
const one = HP.setZones(base, {I: 402}, today, null), planI = HP.applyAuto(HP.buildPlan(one, today), [], today);
t(planI.P.I === 402 && planI.P.T === plan0.P.T && planI.P.E[0] === plan0.P.E[0], "one pace set: only that one changes, the rest stay auto");
// every future run, Garmin, calendar; past keeps
const days = plan1.weeks.flatMap(w => w.days), fut = days.find(d => d.date >= today && d.sessions.some(s => s.type === "workout" && !s.base && HP.PACE_KEYS.includes(s.k)));
const past = days.filter(d => d.date < today && d.sessions.some(s => s.mi > 0)).pop();
if (fut){
  const s = fut.sessions.find(s => s.type === "workout"), g = HP.garminWorkout(plan1, s, {}, false, fut.date);
  const tg = JSON.stringify(g), want = Math.round(1609.344 / (plan1.P[s.k] - 5) * 1000) / 1000;
  t(tg.includes(String(want)), "the Garmin workout for " + fut.date + " targets " + mmss(plan1.P[s.k]) + "/mi");
} else t(false, "found a future workout");
t(past && HP.paceAt(plan1, past.date) === plan1.Pauto && HP.paceAt(plan1, today) === plan1.P, "a session before the change keeps the old paces, today on uses the new");
const ics = HP.calIcs(plan1, {from: past.date, days: HP.daysBetween(past.date, today) + 3}).text.replace(/\r\n /g, "");
t(ics.includes(HP.pace(plan1.Pauto, "L")) && !ics.includes(HP.pace(plan1.P, "L")) && ics.includes(HP.pace(plan1.P, "E")), "the calendar feed shows old paces on past days and new ones ahead");
// a second change keeps the first one's sessions as they were
const tmw = HP.addDays(today, 1), prof2 = HP.setZones(prof1, {...mine, I: 395}, tmw, null), plan2 = HP.applyAuto(HP.buildPlan(prof2, today), [], today);
t(HP.paceAt(plan2, today).I === 402 && HP.paceAt(plan2, tmw).I === 395 && HP.zoneList(prof2).length === 2, "a later change starts on its own day; the day before keeps the earlier paces");
t(HP.zoneList(HP.setZones(prof1, {...mine, I: 399}, today, null)).length === 1, "saving twice the same day replaces that day's entry");
const reset = HP.setZones(prof1, {}, tmw, null), planR = HP.applyAuto(HP.buildPlan(reset, today), [], today);
t(HP.paceAt(planR, tmw) === planR.Pauto && HP.paceAt(planR, today).I === 402, "Reset to auto from tomorrow: auto again ahead, today unchanged");
t(HP.setZones(base, {}, today, null) === base, "reset with nothing set changes nothing");
// nudges: a workout that came in fast earned -5 s/mi against the old paces; new paces start clean
const wk = days.find(d => d.date < today && d.sessions.some(s => s.type === "workout" && !s.base && HP.PACE_KEYS.includes(s.k)));
if (wk){
  const s = wk.sessions.find(s => s.type === "workout"), i = wk.sessions.indexOf(s), tg = Math.round(plan0.P[s.k] * .95);
  const acts = [{id: "x1", source: "garmin", date: wk.date, type: "run", name: s.title, mi: 4, minutes: 30, laps: JSON.stringify([[1609.34, 560], [1609.34, tg], [1609.34, tg], [1609.34, 560]]), rpe: 6}];
  const F0 = HP.feedback(HP.buildPlan(base, today), acts, today), F1 = HP.feedback(HP.buildPlan(prof1, today), acts, today);
  t(F0.offs[s.k] === -5 && !F1.offs[s.k], "a fast workout nudges auto paces 5 s/mi faster, but not paces the member just set");
  t(F1.assess[wk.date + "-" + i] && F1.assess[wk.date + "-" + i].target === plan0.P[s.k], "and that past workout is still graded against the paces it had");
} else t(false, "found a past workout");
// readiness still eases a session on low days, the same way as before
t(HP.ADJ[1].workout && /slow end of the range/.test(HP.ADJ[1].workout), "readiness still eases workouts on low days (text unchanged)");
// metric: the numbers stay in s/mi underneath
t(HP.withZones(plan0.P, {from: today, I: 402}, "half").I === 402, "withZones takes s/mi");

/* ---------- part 2: the app ---------- */
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)){
  const shots = process.argv.includes("--shots") ? process.argv[process.argv.indexOf("--shots") + 1] : null;
  const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
  const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
    fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(8097);
  const press = (p, sel) => p.evaluate(sel => { const e = document.querySelector(sel); if (!e) throw new Error("missing " + sel); e.click(); }, sel);
  const go = (p, scr) => p.evaluate(scr => { const x = document.createElement("button"); x.dataset.act = "go"; x.dataset.scr = scr; x.hidden = true; document.body.appendChild(x); x.click(); x.remove(); }, scr);
  // yesterday's easy run is done (synced), so it must keep its old pace on its card
  const pl = HP.buildPlan(base, today), y = pl.weeks.flatMap(w => w.days).filter(d => d.date < today && d.sessions.some(s => s.type === "easy")).pop();
  const acts = y ? [{id: "e1", source: "garmin", date: y.date, type: "run", name: "Easy run", mi: 4, minutes: 40, avg_hr: 140}] : [];
  let saved = base, puts = 0;
  const b = await chromium.launch();
  const page = async (theme, scale, tall) => {
    const ctx = await b.newContext({viewport: {width: 390, height: tall || 844}, deviceScaleFactor: scale || 1}), p = await ctx.newPage();
    p.on("pageerror", e => { console.log("page error: " + e.message); bad++; });
    await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
    await p.route(/hybrid-api\.hybridapp\.workers\.dev|api\.milesetapp\.com/, async r => {
      const u = new URL(r.request().url()), m = r.request().method();
      if (u.pathname === "/api/me") return r.fulfill({json: {user: {id: "a1", name: "Casey Runner", email: "a1@t.test", terms_at: "2026-11-18T10:00:00Z"}, profile: saved, activities: acts, done: [], features: {}, strava: {available: false, connected: false}, garmin: {available: true, connected: true}}});
      if (m === "PUT" && u.pathname === "/api/profile"){ saved = JSON.parse(r.request().postData()).profile; puts++; return r.fulfill({json: {ok: true}}); }
      return r.fulfill({json: {}});
    });
    await ctx.addInitScript(([ids, th]) => { try { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-actpop", ids); localStorage.setItem("hy-theme", th); } catch(e){} }, [JSON.stringify(acts.map(a => a.id)), theme]);
    await p.goto("http://localhost:8097/"); await p.waitForTimeout(2000);
    return {p, ctx};
  };
  try {
    const {p, ctx} = await page("dark");
    await go(p, "set-train"); await p.waitForTimeout(300);
    t(/Training paces/.test(await p.innerText("body")) && /Auto · from your setup/.test(await p.innerText("body")), "Coaching and training lists Training paces, on auto");
    await go(p, "set-paces"); await p.waitForTimeout(300);
    const A = HP.zoneAuto(HP.applyAuto(HP.buildPlan(base, today), acts, today).P);
    let body = await p.innerText("body");
    t(HP.ZONE_KEYS.every(k => body.includes("Auto " + mmss(A[k]))), "every field shows its auto value");
    t(await p.$eval("#pz-I", e => e.placeholder) === mmss(A.I), "and as the empty field's placeholder");
    // out of order
    await p.fill("#pz-T", "6:30"); await press(p, "[data-act=pzsave]"); await p.waitForTimeout(300);
    t(/has to be faster than/.test(await p.innerText("body")) && puts === 0, "threshold faster than interval is refused, nothing saved");
    await p.fill("#pz-T", ""); await p.fill("#pz-I", "1:00"); await press(p, "[data-act=pzsave]"); await p.waitForTimeout(300);
    t(/doesn't look right/.test(await p.innerText("body")) && puts === 0, "a 1:00/mi interval is refused");
    // race helper: preview first, nothing saved
    await p.fill("#pz-I", ""); await press(p, "[data-act=pzrd][data-v='10k']"); await p.fill("#pz-rt", "4400"); await press(p, "[data-act=pzcalc]"); await p.waitForTimeout(300);
    const R = HP.zonesFromRace("10k", 44 * 60);
    body = await p.innerText("body");
    t(/VDOT/.test(body) && body.includes(mmss(R.zones.I)) && puts === 0, "a 44:00 10K shows its paces (interval " + mmss(R.zones.I) + ") before saving");
    await press(p, "[data-act=pzuse]"); await p.waitForTimeout(300);
    t(await p.$eval("#pz-I", e => e.value) === mmss(R.zones.I) && puts === 0, "Use these paces fills the fields, still not saved");
    if (shots) fs.mkdirSync(shots, {recursive: true});
    await press(p, "[data-act=pzsave]"); await p.waitForTimeout(600);
    const z = (HP.zoneList(saved)[0] || {});
    t(puts === 1 && z.I === R.zones.I && z.race && z.race.d === "10k" && z.from <= HP.addDays(today, 1), "Save stores the paces, the race they came from and the start day");
    await go(p, "today"); await p.waitForTimeout(400);
    await go(p, "t-paces"); await p.waitForTimeout(400);
    body = await p.innerText("body");
    t(/Yours/i.test(body) && body.includes(mmss(R.zones.I - 5) + "–" + mmss(R.zones.I + 5)), "Training paces marks them as yours, interval " + mmss(R.zones.I - 5) + "–" + mmss(R.zones.I + 5));
    // a finished session keeps the paces it had (rendered with the date's paces)
    if (y){
      await press(p, ".tabbar [data-tab=plan]"); await p.waitForTimeout(600);
      if (!(await p.$("#d-" + y.date))){ await p.evaluate(() => { const b = document.querySelector("[data-act=wk][data-dir='-1']"); if (b) b.click(); }); await p.waitForTimeout(300); }
      const html = await p.$eval("#d-" + y.date, e => e.innerHTML).catch(() => "");
      if (!html.includes(HP.fmtPace(A.E))) console.log(y.date, html.replace(/<[^>]+>/g, " ").slice(0, 600));
      t(html.includes(HP.fmtPace(A.E)) && !html.includes(HP.fmtPace(R.zones.E) + "–"), "yesterday's finished easy run still shows " + HP.fmtPace(A.E) + ", not the new " + HP.fmtPace(R.zones.E));
    }
    // reset one, then all
    await go(p, "set-paces"); await p.waitForTimeout(300);
    await press(p, "[data-act=pzauto][data-k='R']"); await p.waitForTimeout(200);
    t(await p.$eval("#pz-R", e => e.value) === "", "Reset to auto clears one field");
    await press(p, "[data-act=pzreset]"); await p.waitForTimeout(500);
    t(puts === 2 && !HP.zoneOn(saved, HP.addDays(today, 1)), "Reset all to auto saves a reset");
    await ctx.close();
    if (shots){
      saved = HP.setZones(base, {E: 520, M: 465, T: 437, I: 402}, today, null);
      for (const th of ["dark", "light"]){
        const {p, ctx} = await page(th, 2, 1960);   // tall enough for the whole screen, so the sticky header stays put
        await go(p, "set-paces"); await p.waitForTimeout(300);
        await press(p, "[data-act=pzrd][data-v='5k']"); await p.fill("#pz-rt", "2113"); await press(p, "[data-act=pzcalc]"); await p.waitForTimeout(300);
        await p.addStyleTag({content: ".tabbar{display:none!important}"});   // the floating tab bar would cover the bottom of the picture
        await p.screenshot({path: path.join(shots, "settings-paces-" + th + ".png")});
        await ctx.close();
      }
      console.log("screenshots in " + shots);
    }
  } catch(e){ console.log("FAIL stopped early: " + e.message.split("\n")[0]); bad++; }
  await b.close(); srv.close();
}
console.log(bad ? bad + " failed" : "ALL PASS"); process.exit(bad ? 1 : 0);
