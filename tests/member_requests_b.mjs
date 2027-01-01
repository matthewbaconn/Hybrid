// Member requests, second batch (Dec 30, 2026, held for Build 13): move only one workout of a day, warn when strength lands beside strength on
// the same muscles (or heavy legs before a hard run), count a workout done on another day toward the day it was planned, and plyometric
// sessions to pick. Plan rules first, then the app with a stand-in API. Run: node tests/member_requests_b.mjs   SHOTS=<folder> saves pictures.
import {chromium} from "playwright"; import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import {fileURLToPath} from "node:url";
import "../plan.js"; const HP = globalThis.HP, add = HP.addDays, J = JSON.stringify;
let bad = 0; const ok = (c, m, d) => { console.log((c ? "ok   " : "FAIL ") + m + (c || d === undefined ? "" : "  " + J(d).slice(0, 500))); if (!c) bad++; };
const day = (pl, d) => HP.dayOf(pl, d).sessions.map(s => s.title.split(" · ").slice(0, 2).join(" ")).join(" + ") || "Rest", yes = () => true;
{ // the member who wrote in: strength moved from Tuesday to Wednesday, with full body on Thursday
  const T = "2026-12-30", p = {goal: "everyday", days: [1, 3, 6], longDay: 6, lifts: 3, cardio: "walk", start: "2026-12-14", built: "2026-12-14", pv: 3}, pl = HP.buildPlan(p, T);
  ok(day(pl, "2026-12-29") === "Strength lower body" && day(pl, "2026-12-31") === "Strength full body", "that week: lower body Tuesday, full body Thursday", [day(pl, "2026-12-29"), day(pl, "2026-12-31")]);
  const w = HP.swapCheck(pl, "2026-12-29", T); ok(w.length === 1 && /^Strength two days in a row \(Wed Dec 30 and Thu Dec 31\), and both work your legs/.test(w[0]), "moving it to Wednesday now warns", w);
  ok(J(HP.swapCheck(pl, "2026-12-29", T, true)) === J(w), "the same for a missed day");
  const a = {id: "x", date: T, type: "lift", minutes: 55, source: "apple"}, c = HP.countFor(pl, [a], a, T, yes, yes); ok(c.length >= 2 && c.some(o => o.date === "2026-12-29") && c.some(o => o.date === "2026-12-31"), "a strength workout on Wednesday can count as Tuesday's or Thursday's", c.map(o => o.date));
  const n = HP.buildPlan({...p, swaps: [c.find(o => o.date === "2026-12-31").mv]}, T); ok(HP.dayMatches(n, [a], T)[0]?.id === "x" && day(n, "2026-12-31") === "Rest", "counted as Thursday's: done on Wednesday, Thursday is a rest day", [day(n, T), day(n, "2026-12-31")]);
  ok(!HP.countFor(pl, [{...a, minutes: 12}], {...a, minutes: 12}, T, yes, yes).length, "12 minutes don't count for a full session"); ok(!HP.countFor(pl, [{...a, type: "run"}], {...a, type: "run"}, T, yes, yes).length, "a run doesn't count as strength");
  ok(!HP.countFor(pl, [a], a, T, () => false, yes).length, "nothing is offered for workouts already done or skipped");
}
{ // every goal: one workout moved away and back leaves the same plan; nothing is lost or doubled; an eased or changed workout stays changed; rebuilds keep it
  const T = "2026-12-09", M = "2026-12-07"; let n = 0, lost = 0, same = 0, eased = 0, kept = 0, tried = 0, clash = 0, old = 0;
  const all = pl => pl.weeks.flatMap(w => w.days.flatMap(d => d.sessions.map(s => s.o + s.title))).sort().join();
  for (const goal of ["5k", "half", "marathon", "hyrox", "everyday", "tri_half", "bike", "swim"]) for (const lifts of [2, 4]){
    const p = {goal, raceDate: goal === "everyday" ? undefined : "2027-03-07", days: [0, 1, 2, 4, 5, 6], longDay: 6, weekly: 25, longest: 9, lifts, start: M, built: M, pv: HP.PLAN_V}, pl = HP.buildPlan(p, T), base = all(pl);
    for (const d of pl.weeks[1].days) d.sessions.forEach((s, i) => { if (s.type === "race") return; for (const k of [-2, 1, 3]){ const to = add(d.date, k), x = [d.date, to, "s", s.o, s.wasType || s.type], q = HP.buildPlan({...p, swaps: [x]}, T); n++;
      if (all(q) !== base || !HP.dayOf(q, to).sessions.some(z => z.o === s.o) || HP.dayOf(q, d.date).sessions.some(z => z.o === s.o)) lost++;
      const b = HP.buildPlan({...p, swaps: [x, [to, d.date, "s", s.o, s.type]]}, T); if (all(b) !== base || Math.abs(b.weeks[1].miles - pl.weeks[1].miles) > .01) same++;
      const cu = {[s.o]: {type: "walk", title: "Easier walk · 20 min", min: 20, steps: [["Walk", null, null]], why: "Eased"}}, e = HP.buildPlan({...p, custom: cu, swaps: [x]}, T); if (!HP.dayOf(e, to).sessions.some(z => z.o === s.o && z.title === "Easier walk · 20 min")) eased++;
      const bad4 = HP.buildPlan({...p, swaps: [[...x.slice(0, 4), "race"]]}, T); if (HP.dayOf(bad4, to).sessions.some(z => z.o === s.o)) old++;
      const r = HP.keepMoves(q, p, T); tried++; if (r.swaps.length){ kept++; const rq = HP.buildPlan({...p, swaps: r.swaps}, T); if (day(rq, to) !== day(q, to)) clash++; } } }); }
  ok(n > 300 && !lost, n + " single moves: the workout is on its new day, nothing else is lost or doubled", lost); ok(!same, "moved there and back is the plan it was", same); ok(!eased, "an easier or changed workout stays that way when it moves", eased);
  ok(!old, "a move saved for another kind of workout does nothing"); ok(kept > tried * .5 && !clash, "a rebuild with the same choices keeps the moves (" + kept + " of " + tried + ")", clash);
}
{ const ps = HP.plyoSessions(), T = "2026-12-09", pl = HP.buildPlan({goal: "half", raceDate: "2027-03-07", days: [0, 2, 4, 6], longDay: 6, weekly: 25, longest: 9, lifts: 2, start: "2026-12-07", built: "2026-12-07", pv: HP.PLAN_V}, T);
  ok(ps.length === 3 && ps.every(x => HP.cleanSession(x)), "three plyometric sessions, all valid"); ok(HP.library(pl).every(x => !/Plyo/.test(x.title)) && HP.library(pl, {plyo: true}).filter(x => /Plyo/.test(x.title)).length === 3, "they're found only with the feature on");
  ok(pl.weeks.every(w => w.days.every(d => d.sessions.every(s => !/Plyo/.test(s.title)))), "the plan never adds one by itself"); }

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), SHOTS = process.env.SHOTS, types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".woff2": "font/woff2"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html"; fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); return r.end(); } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); });
await new Promise(r => srv.listen(0, "127.0.0.1", r)); const O = "http://127.0.0.1:" + srv.address().port;
const T = "2026-12-09", D = k => add("2026-12-07", k), PROF = {name: "Alex", goal: "half", raceDate: add(T, 88), goalSec: 6300, weekly: 24, longest: 8, prDist: "10k", prSec: 2880, days: [0, 2, 4, 6], longDay: 6, lifts: 3, liftDays: [1, 2, 4], liftExp: "Some", ownWeek: 1, weight: 168, heightIn: 69, age: 31, sex: "f", start: "2026-12-07", built: "2026-12-07", pv: HP.PLAN_V, autoAdj: false};
const PL = HP.buildPlan(PROF, T); console.log("this week: " + PL.weeks[HP.weekIdx(PL, T)].days.map(d => d.date.slice(8) + " " + day(PL, d.date)).join(" | "));
const two = PL.weeks[HP.weekIdx(PL, T)].days.find(d => d.date > T && d.sessions.length === 2), LI = two.sessions.findIndex(s => s.type === "lift"), RI = 1 - LI;
const b = await chromium.launch(), errs = [], ON = {simple: true, effort: true, offplan: true, moveone: true, countday: true, plyo: true, dragday: true};
async function open(o = {}){
  const c = await b.newContext({viewport: {width: o.w || 393, height: 852}, deviceScaleFactor: SHOTS ? 2 : 1, isMobile: true, hasTouch: true, timezoneId: "America/New_York"}); await c.clock.setFixedTime(new Date(T + "T17:00:00Z"));
  await c.addInitScript(([th, sc]) => { for (const [k, v] of Object.entries({"hp-token": "t", "hy-new": "9999", "hy-nask": String(Date.now()), "hy-nonew": "1", "hy-theme": th, "hy-wkkey": "1"})) localStorage.setItem(k, v); if (sc) addEventListener("DOMContentLoaded", () => { document.documentElement.style.fontSize = 16 * sc + "px"; }); }, [o.theme || "light", o.scale]);
  const p = await c.newPage(), puts = []; p.setDefaultTimeout(8000); p.on("pageerror", e => errs.push(e.message)); let prof = {...PROF, ...o.profile};
  await p.route(/^https?:\/\/(?!127\.0\.0\.1)/, r => { const u = new URL(r.request().url()); if (!/workers\.dev|milesetapp|hybrdrunning/.test(u.host)) return r.abort();
    if (u.pathname === "/api/me") return r.fulfill({json: {user: {id: "u1", name: "Alex", email: "a@t.test", terms_at: "2026-11-01T10:00:00Z", created: "2026-09-20"}, profile: prof, activities: o.acts || [], done: o.done || [], features: o.off ? {simple: true} : ON, strava: {available: true}, garmin: {available: true}, push: {key: "x", devices: 0},
      settings: {tz: "America/New_York", units_pref: "imperial", tips: ["today", "plan", "food", "activities", "training"]}}});
    if (r.request().method() === "PUT" && u.pathname === "/api/profile"){ prof = JSON.parse(r.request().postData()).profile; puts.push(prof); } return r.fulfill({json: {ok: true}}); });
  await p.goto(O + "/#plan"); await p.waitForSelector(".pane:not(.off) .pv6-day"); await p.waitForTimeout(1100); await p.evaluate(() => document.querySelectorAll(".back").forEach(x => x.remove()));
  const act = async (a, d = {}) => { await p.evaluate(([a, d]) => { const x = document.createElement("button"); x.dataset.act = a; Object.assign(x.dataset, d); document.querySelector(".pane:not(.off), .view").append(x); x.click(); x.remove(); }, [a, d]); await p.waitForTimeout(450); };
  const sheet = () => p.evaluate(() => (document.querySelector(".back:not(.out) .sheet") || {innerText: ""}).innerText), tap = async s => { await p.locator(".back:not(.out) " + s).first().click(); await p.waitForTimeout(400); };
  const row = d => p.evaluate(d => document.querySelector('.pane:not(.off) .pv6-day[data-date="' + d + '"]').innerText, d), shot = async n => { if (SHOTS) await p.screenshot({path: SHOTS + "/" + n + "-" + (o.theme || "light") + ".png"}); };
  const fits = () => p.evaluate(() => { const s = document.querySelector(".back:not(.out) .sheet"); return document.documentElement.scrollWidth <= innerWidth + 1 && (!s || s.scrollWidth <= s.clientWidth + 1); });
  return {c, p, puts, act, sheet, tap, row, shot, fits};
}
const A = (id, date, type, minutes, x) => ({id: id.padEnd(20, "a"), source: "apple", date, type, minutes, mi: 0, name: type, avg_hr: 0, ...x});
await Promise.all([
  ...["light", "dark"].map(async theme => { // move only the strength
    const s = await open({theme}), at = theme + ": "; await s.act("mvopen", {date: two.date}); let t = await s.sheet();
    ok(/Whole day/.test(t) && /Run/.test(t) && /Strength/.test(t), at + "Move asks: whole day, run or strength", t.slice(0, 200)); await s.tap('.mvone [data-i="' + LI + '"]'); t = await s.sheet(); ok(/stays where it is/.test(t), at + "it says the run stays", t.slice(0, 200));
    const to = add(two.date, 1), warnDay = two.sessions[LI] && [1, 2, 3].map(k => add(T, k)).find(d => d !== two.date && HP.oneCheck(PL, two.date, LI, d).length);
    if (warnDay){ await s.tap('.mvd[data-d="' + warnDay + '"]'); ok(/in a row|two strength|the day before/i.test(await s.sheet()), at + "a day that clashes says so before saving", warnDay); await s.shot("move-warn"); await s.tap('.mvd[data-d="' + warnDay + '"]'); }
    await s.tap('.mvd[data-d="' + to + '"]'); await s.shot("move-one"); await s.tap('[data-act="mvpick"]'); const sw = s.puts.at(-1)?.swaps;
    ok(s.puts.length === 1 && J(sw) === J([[two.date, to, "s", two.sessions[LI].o, "lift"]]), at + "one save, with just that workout", sw); await s.p.waitForTimeout(400); ok(/Strength/.test(await s.row(to)) && /Strength moved from/.test(await s.row(to)) && !/Strength/.test(await s.row(two.date)), at + "Plan shows it on its new day", [await s.row(to), await s.row(two.date)]); await s.shot("move-after");
    await s.p.locator(".toast button, #toast button").first().click(); await s.p.waitForTimeout(400); ok(!s.puts.at(-1).swaps && /Strength/.test(await s.row(two.date)), at + "Undo puts it back"); await s.c.close(); }),
  (async () => { // run done, strength left
    const s = await open({done: [two.date + "-" + RI], profile: {}}); await s.act("mvopen", {date: two.date}); const t = await s.sheet();
    if (RI < LI) ok(/Move/.test(t) && !/Whole day/.test(t), "with the run done, the strength can still move", t.slice(0, 160)); await s.c.close(); })(),
  (async () => { // counted from another day: today's run was Friday's, strength is still to do
    const w = PL.weeks[HP.weekIdx(PL, T)].days, runDay = w.find(d => d.date > T && d.sessions.length === 1 && ["easy", "workout"].includes(d.sessions[0].type)) || two, ri = runDay.sessions.findIndex(x => x.type !== "lift"), late = w[1];
    const x = A("lft", T, "lift", 60, {name: "Traditional Strength Training"}), y = A("lat", D(0), "lift", 55, {name: "Strength"}), s = await open({acts: [y]}), opts = HP.countFor(PL, [y], y, T, yes, yes);
    await s.act("pdsopen", {date: D(0)}); let t = await s.sheet(); ok(/Was this from another day\?/.test(t), "Monday's strength workout, not planned that day, asks if it was another day's", t.slice(0, 400)); await s.shot("count-day"); await s.tap('[data-act="cntopen"]'); t = await s.sheet(); ok(/Which workout was this\?/.test(t) && /stays as it is/.test(t), "the sheet lists the workouts it can be", t); await s.shot("count-pick");
    ok(await s.fits(), "the sheet fits"); await s.tap('[data-act="cntpick"][data-i="0"]'); ok(s.puts.length === 1 && J(s.puts[0].swaps) === J([opts[0].mv]), "one tap moves the plan to the day it was done", [s.puts[0]?.swaps, opts[0].mv]); await s.p.waitForTimeout(300);
    const got = HP.buildPlan(s.puts[0], T); ok(Object.values(HP.dayMatches(got, [y], D(0))).some(m => m.id === y.id), "it counts as done", await s.row(D(0))); await s.shot("count-after"); await s.c.close(); })(),
  (async () => { // plyometrics
    const s = await open(); await s.act("chgopen", {key: two.date + "-" + LI}); let t = await s.sheet(); ok(/Plyometrics for legs · first time/.test(t), "Change workout on a strength day lists plyometrics", t.slice(0, 600)); await s.p.evaluate(() => [...document.querySelectorAll(".sheet.chg .mvo")].find(e => /Plyo/.test(e.innerText)).scrollIntoView({block: "center"})); await s.p.waitForTimeout(200); await s.shot("plyo-pick");
    await s.p.locator(".sheet.chg .mvo", {hasText: "Plyometrics for legs · first time"}).click(); await s.p.waitForTimeout(500); const cu = Object.values(s.puts.at(-1)?.custom || {})[0]; ok(cu && /Plyometrics/.test(cu.title) && cu.steps.length === 4, "it's saved as the member's pick", cu); await s.act("pdsopen", {date: two.date}); await s.p.evaluate(() => [...document.querySelectorAll(".sheet.pds .sess-t")].find(e => /Plyo/.test(e.innerText))?.scrollIntoView()); await s.p.waitForTimeout(300); await s.shot("plyo-day"); await s.c.close(); })(),
  (async () => { const s = await open({off: true, acts: [A("lat", D(0), "lift", 55)]}); await s.act("mvopen", {date: two.date}); ok(!/Whole day/.test(await s.sheet()), "held: no choice on Move"); await s.act("pdsopen", {date: D(0)}); ok(!/another day/.test(await s.sheet()), "held: no question on the day"); await s.act("chgopen", {key: two.date + "-" + LI}); ok(!/Plyo/.test(await s.sheet()), "held: no plyometrics"); await s.c.close(); })(),
  (async () => { const s = await open({w: 320, scale: 1.75, acts: [A("lat", D(0), "lift", 55)]}); await s.act("mvopen", {date: two.date}); await s.tap('.mvone [data-i="' + LI + '"]'); ok(await s.fits(), "Move fits at 320 wide with text at 1.75"); await s.shot("small-move"); await s.act("cntopen", {id: "lat".padEnd(20, "a")}); ok(await s.fits(), "so does the other sheet"); await s.shot("small-count"); await s.c.close(); })()
]);
ok(!errs.length, "no page errors", errs); await b.close(); srv.close(); console.log(bad ? bad + " FAILED" : "ALL PASS"); process.exit(bad ? 1 : 0);
