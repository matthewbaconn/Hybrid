// "Your improved plan is ready" (Dec 22, 2026, Build 11). Two parts, no live data:
//  1. plan.js: who is offered the new plan (HP.planOffer) and who is left alone, that the offer only builds and never edits the saved
//     profile, and that a workout a member moved stays where they put it on a rebuild (HP.keepMoves), with no clash and no lost rest day.
//  2. the app, with a mocked API: the row, the sheet, the week list, Use the new plan + Undo, Keep my plan, in dark and light, at
//     normal and largest text; nothing is saved before a tap; the coach's and Edit goals' rebuilds keep moved workouts too (rebuild_keeps.mjs).
// Run: node tests/improved_plan.mjs   (SHOTS=<dir> saves pictures)
import {wxShape} from "./wx_mock.mjs";
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), ".."), SHOTS = process.env.SHOTS || "";
await import(path.join(root, "plan.js")); const HP = globalThis.HP;
let bad = 0, n = 0; const t = (ok, name) => { n++; if (!ok || process.env.VERBOSE) console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const T = "2026-12-22", NOW = T + "T14:00:00Z", add = HP.addDays, J = x => JSON.stringify(x);
const RUN = {name: "Alex", goal: "marathon", raceDate: "2027-04-25", weekly: 20, longest: 6, prDist: "none", days: [0, 2, 3, 4, 6], longDay: 6, lifts: 3, liftExp: "Some", weight: 165, age: 30, start: "2026-12-07", built: "2026-12-07", pv: 3};
const LIFT = {name: "Alex", goal: "everyday", bodyGoal: "gain", fitLevel: "some", cardio: "walk", weekly: 15, longest: 6, prDist: "none", days: [0, 1, 3, 5], longDay: 5, lifts: 3, liftDays: [0, 1, 3], liftExp: "Some", weight: 165, age: 30, start: "2026-12-07", built: "2026-12-07", pv: 3};
const TRI = {...RUN, goal: "tri_half"}, HYX = {...RUN, goal: "hyrox"};
const offer = (p, l) => HP.planOffer(p, T, l || 0);

/* ---------- 1. the rule ---------- */
for (const [k, p] of Object.entries({RUN, LIFT, TRI, HYX})){
  const was = J(p), plan0 = J(HP.buildPlan(p, T).weeks), o = offer(p);
  t(!!o, k + ": an older plan is offered the new one");
  t(J(p) === was && J(HP.buildPlan(p, T).weeks) === plan0, k + ": looking at the offer leaves the saved plan exactly as it was");
  if (!o) continue;
  t(J(o.p.days) === J(p.days) && o.p.goal === p.goal && o.p.raceDate === p.raceDate && o.p.weekly === p.weekly && o.p.longDay === p.longDay, k + ": same goal, race, days and weekly miles");
  t(o.p.built === T && o.p.pv === HP.PLAN_V && o.p.start === HP.mondayOf(T), k + ": the new plan starts this week on the newest builder");
  t(!HP.planCheck(o.plan, T).some(x => !HP.planCheck(HP.buildPlan(p, T), T).includes(x)), k + ": the new plan adds no fault");
  t(offer(o.p) === null, k + ": once used, it isn't offered again");
}
t(offer(RUN).gain.includes("long") && offer(RUN).next.long > offer(RUN).now.long && offer(RUN).next.rest === offer(RUN).next.n, "runner: a longer long run and a rest day every week");
t(J(offer(LIFT).gain) === '["lift"]' && offer(LIFT).lift && offer(LIFT).lift.rows.length > 1 && offer(LIFT).lift.rows.length < 5, "lifter: only strength changes, and one lift's sets and reps show it");
{ const l = offer(LIFT).lift, pl = offer(LIFT).plan, ws = pl.weeks.filter(w => w.days[6].date >= T);   // the table says what the plan says
  t(l.rows.every(r => ws[r.a - 1].days.some(d => d.sessions.some(s => (s.steps || []).some(x => x[0].startsWith(l.name + " " + r.next))))), "lifter: every New value is in the new plan that week"); }
const no = {"race under 8 weeks away": {...RUN, raceDate: add(T, 55)}, "race already past": {...RUN, raceDate: "2026-12-13"}, "newest builder already": {...RUN, built: T, pv: HP.PLAN_V}, "sample plan": {...RUN, sample: true},
  "kept their plan": {...RUN, keepPv: HP.PLAN_V}, "training paused": {...RUN, pauses: [{from: add(T, -2), to: add(T, 10), why: "sick"}]}, "no profile": null};
Object.entries(no).forEach(([k, p]) => t(offer(p) === null, "left alone: " + k));
t(!!offer({...RUN, raceDate: add(T, 56)}) || HP.buildPlan({...RUN, raceDate: add(T, 56)}, T).weeks.length > 0, "exactly 8 weeks away doesn't throw");
{ let shown = 0, stepBack = 0, fault = 0;   // whoever is offered it: no step back and no new fault, across goals, levels and days
  for (const goal of ["5k", "10k", "half", "marathon", "50k", "fitness", "hyrox", "tri_sprint", "tri_half", "bike", "swim", "everyday"]) for (const weekly of [0, 8, 20, 45]) for (const days of [[1, 3, 5], [0, 2, 4, 6], [0, 1, 2, 4, 5, 6]]) for (const lifts of [0, 3]) for (const wk of [9, 17, 30]){
    const race = !["fitness", "everyday"].includes(goal), p = {...RUN, goal, weekly, longest: Math.round(weekly * .3), days, longDay: days[days.length - 1], lifts, raceDate: race ? add(HP.mondayOf(T), wk * 7 + 6) : null, ...(goal === "everyday" ? {cardio: "walk", fitLevel: "some", bodyGoal: "maintain"} : {})};
    const o = offer(p); if (!o) continue; shown++;
    if (o.next.top < o.now.top * .9 || o.next.long < o.now.long * .9 || o.next.ride < o.now.ride * .9) stepBack++;
    const w = HP.planCheck(HP.buildPlan(p, T), T); if (HP.planCheck(o.plan, T).some(x => !w.includes(x))) fault++; }
  t(shown > 200 && !stepBack && !fault, "864 kinds of member: " + shown + " offered, " + stepBack + " stepped back, " + fault + " with a new fault"); }

/* ---------- 1b. moved workouts ---------- */
const day = (pl, d) => HP.dayOf(pl, d).sessions.map(s => s.title), q0 = p => ({...p, built: T, pv: HP.PLAN_V, start: HP.mondayOf(T)}), kept = p => { const q = q0(p); delete q.swaps; const k = HP.keepMoves(HP.buildPlan(p, T), q, T); return [HP.withMoves(q, k), k]; };
{ const P = {...RUN, lifts: 0, liftDays: [], days: [0, 2, 4, 6]}, thu = "2026-12-24", fri = "2026-12-25", base = HP.buildPlan(q0(P), T), [q, k] = kept({...P, swaps: [[fri, thu]]}), pl = HP.buildPlan(q, T);
  t(k.kept === 1 && J(day(pl, thu)) === J(day(base, fri)) && !day(pl, fri).length && day(pl, thu).length, "a run moved to a rest day stays on the day the member picked");
  t(J(kept({...P, swaps: [["2026-12-14", "2026-12-15"]]})[0].swaps || null) === "null", "a move that's over isn't carried");
  t(kept({...P, swaps: [[fri, thu]], days: [0, 2, 4, 6]})[1].lost === 0, "nothing lost when it fits");
  const gone = (() => { const q = {...q0(P), days: [0, 2, 6]}; const k = HP.keepMoves(HP.buildPlan({...P, swaps: [[fri, thu]]}, T), q, T); return k; })();
  t(!gone.swaps.length && gone.lost === 1, "a move from a day the new plan doesn't train is let go, not applied to something else");
  const race = HP.keepMoves(HP.buildPlan({...P, swaps: [[fri, thu]]}, T), {...q0(P), goal: "5k", raceDate: thu}, T); t(!race.swaps.length, "race day is never moved");
  const sun = "2026-12-20", [q2, k2] = kept({...P, swaps: [[sun, T]]}), l = HP.dayOf(HP.buildPlan(q2, T), T).sessions;
  t(k2.kept === 1 && l.length === 1 && l[0].added && l[0].type === "long", "last Sunday's long run, moved to today, is still on today");
  t(J(HP.keepMoves(null, q0(P), T)) === J({swaps: [], adds: [], kept: 0, lost: 0}), "no old plan: nothing to keep"); }
{ let clash = 0, rest = 0, tried = 0, k = 0;   // every possible move this week and next, for four kinds of plan
  for (const p of [RUN, LIFT, TRI, {...RUN, lifts: 2, days: [1, 3, 5, 6]}]) for (let i = 0; i < 12; i++) for (let j = i + 1; j < 12 && j - i < 8; j++){
    const a = add(T, i), b = add(T, j), old = HP.buildPlan(p, T), warn = HP.swapCheck(old, a, b, false, true), [q, m] = kept({...p, swaps: [[a, b]]}); tried++; if (!m.swaps.length) continue; k++;
    const base = HP.buildPlan(q0(p), T), now = HP.buildPlan(q, T), full = pl => pl.weeks.filter(w => w.days.every(d => d.sessions.length)).length;
    if (HP.swapCheck(base, a, b, false, true).some(x => !warn.includes(x))) clash++;
    if (full(now) > full(base)) rest++; }
  t(k > 50 && !clash && !rest, tried + " possible moves: " + k + " kept, " + clash + " with a new clash, " + rest + " that cost a rest day"); }
{ const o = offer({...RUN, custom: {"2026-12-25-0": {type: "bike", title: "Easy ride · 40 min", min: 40, steps: [["Easy", null, null]]}}, skips: ["2026-12-23-0", "2026-12-10-0"], adds: [{id: "x", date: "2026-12-26", kind: "easy", mi: 2}]});
  const s = HP.dayOf(o.plan, "2026-12-25").sessions, b = HP.dayOf(HP.buildPlan(q0(RUN), T), "2026-12-25").sessions;
  t(s.length === b.length && (s[0].title === "Easy ride · 40 min") && o.p.adds.length === 1 && o.p.skips.includes("2026-12-23-0"), "changed, skipped and added workouts come along"); }

/* ---------- 2. the app ---------- */
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json", ".woff2": "font/woff2"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); });
await new Promise(r => srv.listen(0, "127.0.0.1", r)); const O = "http://127.0.0.1:" + srv.address().port;
const FONT = fs.readFileSync(path.join(root, "ios/fonts/fonts.css"), "utf8").replace(/url\(fonts\//g, "url(" + O + "/ios/fonts/");
const fresh = p => { const done = [], acts = [], pl = HP.buildPlan(p, T); for (let k = 1; k <= 15; k++){ const d = add(T, -k), x = HP.dayOf(pl, d); if (x) x.sessions.forEach((s, i) => { done.push(d + "-" + i); if (s.mi) acts.push({id: "a" + d + i, date: d, type: "run", name: "Morning run", mi: s.mi, minutes: Math.round(s.mi * 10.2), avg_hr: 140, source: "garmin"}); }); } return {done, acts}; };
const health = () => { const out = []; for (let k = 14; k >= 0; k--) out.push({date: add(T, -k), sleep_h: 7 + (k % 3) * .4, rhr: 52 + (k % 2), hrv: 60 + (k % 4) * 2 + (k ? 0 : 8), steps: 7000 + k * 90, source: "garmin"}); return out; };
const wx = () => { const time = [], v = []; for (let d = 0; d < 3; d++) for (let h = 0; h < 24; h++){ time.push(add(T, d) + "T" + String(h).padStart(2, "0") + ":00"); v.push(40 + (h > 12 && h < 18 ? 6 : 0)); } const z = x => v.map(() => x);
  return {current: {temperature_2m: 42, apparent_temperature: 42, dew_point_2m: 30, weather_code: 0}, daily: {temperature_2m_min: [34], temperature_2m_max: [48]}, hourly: {time, temperature_2m: v, apparent_temperature: v, dew_point_2m: z(30), precipitation_probability: z(0), weather_code: z(0), wind_speed_10m: z(4)}}; };
const br = await chromium.launch();
async function open(prof, o = {}){
  const ctx = await br.newContext({viewport: {width: o.w || 393, height: 852}, deviceScaleFactor: SHOTS ? 2 : 1, isMobile: true, hasTouch: true, colorScheme: o.th || "dark", timezoneId: "America/New_York", locale: "en-US"});
  await ctx.clock.setFixedTime(new Date(NOW));
  await ctx.addInitScript(([th, css, big]) => { localStorage.setItem("hp-token", "t"); localStorage.setItem("hy-nask", String(Date.now())); for (const k of ["hy-ftour", "hy-nonew"]) localStorage.setItem(k, "1"); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-theme", th);
    document.addEventListener("DOMContentLoaded", () => { const s = document.createElement("style"); s.textContent = css + (big ? "html{zoom:1.35}" : ""); document.head.appendChild(s); }); }, [o.th || "dark", FONT, o.big]);
  const g = await ctx.newPage(), st = {puts: [], prof, fail: false}, f = o.fresh ? {done: [], acts: []} : fresh(prof);
  g.on("pageerror", e => t(false, "page error: " + e.message));
  await g.route("**/*", r => { const u = new URL(r.request().url()); if (u.origin === O) return r.continue();
    if (u.pathname === "/api/weather") return r.fulfill({json: wxShape(wx())});
    if (/workers\.dev/.test(u.host)){
      if (u.pathname === "/api/profile" && r.request().method() === "PUT"){ const b = JSON.parse(r.request().postData()); st.puts.push(b); if (st.fail) return r.fulfill({status: 500, json: {error: "Couldn't save."}}); st.prof = b.profile; return r.fulfill({json: {ok: true}}); }
      return r.fulfill({json: u.pathname === "/api/me" ? {user: {id: "u1", name: "Alex Test", email: "u1@t.test", created: prof.start + "T06:00:00Z", terms_at: "2026-11-01T10:00:00Z"}, profile: st.prof, activities: f.acts, done: f.done, lifts: [], features: {ask: true}, coach: true, ai: {on: true, asked: true, needs: false, available: true},
        strava: {available: true, connected: false}, garmin: {available: true, connected: !o.fresh}, health: o.fresh ? [] : health(), food: [], devices: [], push: {key: "", devices: 0}, settings: {tz: "America/New_York", morning: "07:00", bedtime: "22:30", run_time: "17:00", lat: 40.7, lon: -74, place: "Test City", ...(o.settings || {})}} : u.pathname === "/api/founding" ? {left: 48, max: 100, members: 52} : {}}); }
    return r.abort(); });
  await g.goto(O + "/"); await g.waitForSelector(".tdy.t6", {timeout: 15000}); await g.waitForTimeout(1800);
  for (let i = 0; i < 3 && await g.evaluate(() => { const b = document.querySelector(".back:not(.out)"); if (!b) return false; (b.querySelector('[data-act="close"]') || b).click(); return true; }); i++) await g.waitForTimeout(500);
  return {ctx, g, st};
}
const tap = async (g, a) => { await g.evaluate(a => { const e = [...document.querySelectorAll('[data-act="' + a + '"]')].filter(x => x.offsetParent || x.getClientRects().length).pop(); if (!e) throw new Error("no " + a); e.click(); }, a); await g.waitForTimeout(700); };
const has = (g, s) => g.evaluate(s => [...document.querySelectorAll(s)].some(e => e.getClientRects().length && !e.closest(".back.out")), s), txt = (g, s) => g.evaluate(s => { const e = document.querySelector(s); return e ? e.innerText : ""; }, s);
const fits = g => g.evaluate(() => { const bad = []; if (document.documentElement.scrollWidth > innerWidth + 1) bad.push("page scrolls sideways");
  document.querySelectorAll('[class^="up-"],[class^="up-"] *,.up-sh *').forEach(e => { if (!e.getClientRects().length || e.classList.contains("sr")) return; const r = e.getBoundingClientRect(); if (e.clientWidth && e.scrollWidth > e.clientWidth + 1) bad.push("cut off: " + e.className + " " + e.innerText.slice(0, 30)); if (r.right > innerWidth + 1) bad.push("runs off: " + e.className); });
  document.querySelectorAll('button.up-row,.up-sh button,.up-ft button,.up-w summary').forEach(e => { const r = e.getBoundingClientRect(); if (r.height && r.height < 43.5) bad.push("small tap: " + e.innerText); }); return bad.join("; "); });
const shot = async (g, name) => { if (SHOTS){ fs.mkdirSync(SHOTS, {recursive: true}); await g.screenshot({path: path.join(SHOTS, name + ".png")}); } };
const jobs = [];
for (const th of ["dark", "light"]) jobs.push(async () => {
  const {ctx, g, st} = await open(RUN, {th}), sw = {...RUN};
  t(await has(g, ".up-row"), th + ": the row is on Today"); t(await g.evaluate(() => document.querySelector(".t6head").nextElementSibling.classList.contains("up-row")), th + ": right under the title");
  t(!st.puts.length, th + ": nothing saved by showing it"); let f = await fits(g); t(!f, th + " Today: " + f); await shot(g, "1-today-" + th);
  await tap(g, "upopen"); let s = await txt(g, ".up-sh");
  t(/Same race, same run days\. It starts this week and builds to race day, Apr 25\./.test(s) && /Longest run/.test(s) && /Rest day/.test(s) && /Use the new plan/.test(s) && /Keep my plan/.test(s) && /See every week first/.test(s), th + ": the sheet has now, new and the three choices");
  t(await g.evaluate(() => { const d = document.querySelector(".up-sh"); return d.getAttribute("role") === "dialog" && d.getAttribute("aria-modal") === "true" && !!document.getElementById(d.getAttribute("aria-labelledby")); }), th + ": it's a named dialog");
  t(!/undefined|NaN|null|HP\.|pv/.test(s), th + ": clean words"); f = await fits(g); t(!f, th + " sheet: " + f); await shot(g, "2-sheet-" + th);
  await g.evaluate(() => document.querySelector(".back").click()); await g.waitForTimeout(600); t(!(await has(g, ".up-sh")) && await has(g, ".up-row") && !st.puts.length, th + ": closing the sheet keeps the row and saves nothing");
  await tap(g, "upopen"); await tap(g, "upsee"); s = await txt(g, ".up-ws");
  t((await g.evaluate(() => document.querySelectorAll(".up-w").length)) === offer(RUN).next.n && /This week/.test(s) && !st.puts.length, th + ": every week of the new plan is listed, still nothing saved"); f = await fits(g); t(!f, th + " weeks: " + f); await shot(g, "3-weeks-" + th);
  await tap(g, "back"); t(await has(g, ".up-row"), th + ": back goes to Today");
  await tap(g, "upopen"); await tap(g, "upuse"); await shot(g, "4-after-" + th);
  t(st.puts.length === 1 && st.puts[0].profile.pv === HP.PLAN_V && st.puts[0].profile.built === T && !st.puts[0].resetFrom, th + ": Use saves the new plan once and clears no check-offs");
  t(/Your new plan is on/.test(await txt(g, ".toast")) && !(await has(g, ".up-row")) && !/Day 1/.test(await txt(g, ".tdy.t6")), th + ": it says so, the row is gone, and there's no Day 1 talk");
  await g.evaluate(() => document.querySelector(".toast-undo").click()); await g.waitForTimeout(600);
  t(st.puts.length === 2 && J(st.puts[1].profile) === J(sw) && await has(g, ".up-row"), th + ": Undo puts the exact old plan back");
  await tap(g, "upopen"); await tap(g, "upkeep"); const k = st.puts[2] && {...st.puts[2].profile}; if (k) delete k.keepPv;
  t(/Keeping your plan/.test(await txt(g, ".toast")) && !(await has(g, ".up-row")) && J(k) === J(sw), th + ": Keep my plan changes nothing but the answer"); await shot(g, "5-keep-" + th);
  await g.reload(); await g.waitForSelector(".tdy.t6"); await g.waitForTimeout(1500); t(!(await has(g, ".up-row")), th + ": and it stays away after a reload"); await ctx.close(); });
for (const th of ["dark", "light"]) jobs.push(async () => { const {ctx, g} = await open(LIFT, {th}); await tap(g, "upopen"); const s = await txt(g, ".up-sh");
  t(/Same goal, same training days\. Right now your lifts repeat/.test(s) && /Bench press/.test(s) && /Weeks 1–4/.test(s) && !/race date/.test(s), th + ": a lifter sees sets and reps, and no race words"); const f = await fits(g); t(!f, th + " lifter: " + f); await shot(g, "6-lifter-" + th); await ctx.close(); });
jobs.push(async () => { for (const [p, w] of [[RUN, 320], [LIFT, 320], [TRI, 393], [HYX, 430]]){ const {ctx, g} = await open(p, {w, big: true}); let f = await fits(g); t(!f, p.goal + " " + w + " large text Today: " + f); await tap(g, "upopen"); f = await fits(g); t(!f, p.goal + " " + w + " large text sheet: " + f); await tap(g, "upsee"); f = await fits(g); t(!f, p.goal + " " + w + " large text weeks: " + f); await ctx.close(); } });
jobs.push(async () => { for (const [k, p] of [["race in 5 weeks", {...RUN, raceDate: add(T, 35)}], ["newest plan", {...RUN, built: "2026-12-21", pv: HP.PLAN_V}]]){ const {ctx, g, st} = await open(p); t(!(await has(g, ".up-row")) && !st.puts.some(x => x.profile.built === T), k + ": no row"); await ctx.close(); }
  const {ctx, g, st} = await open(RUN); st.fail = true; await tap(g, "upopen"); await tap(g, "upuse"); await g.waitForTimeout(400); t(await has(g, ".up-row"), "a failed save puts the old plan back"); await ctx.close();
  const m = await open(RUN, {settings: {units_pref: "metric"}}); await tap(m.g, "upopen"); const s = await txt(m.g, ".up-sh"); t(/ km/.test(s) && !/\bmi\b/.test(s), "kilometers for a member who uses them"); await m.ctx.close();
  const d = await open(RUN, {fresh: true}); t(await has(d.g, ".up-row"), "a member who hasn't trained yet sees the row too"); await tap(d.g, "upopen"); await tap(d.g, "upuse"); t(!/Your plan is ready\. Day 1|Start Day 1 now/.test(await txt(d.g, ".tdy.t6")), "and no Day 1 message after switching"); await d.ctx.close(); });
await Promise.all(jobs.map(j => j().catch(e => t(false, e.message.split("\n")[0]))));
await br.close(); srv.close();
console.log(bad ? bad + " of " + n + " failed" : "improved plan: all " + n + " checks pass"); process.exit(bad ? 1 : 0);
