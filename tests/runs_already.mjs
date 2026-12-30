// Runs a member already does (Dec 30, 2026; Boss: "Yes, build it"): Add a race > "Run I'm already doing": day, distance, easy or hard, and
// every week or just once. The plan works around it. Checks:
//   1. plan.js, over many plans of every goal: no runs = exactly the plan it was; days before it was added never change; the run is on its
//      day with its own miles, or the day says why not; no new hard days back to back, no heavy legs before a hard or long run, a rest day
//      stays, the week's miles stay near the plan's; the steps add up; never on or right before race day
//   2. weeks a person would read: easy, hard, on the long run's day, a hard run next to the long run or after leg day, too long, race week
//   3. it stays put: no moves, no auto move, no week swap; easing keeps it; changing or removing it midweek leaves the days behind alone
//   4. the sheet, light and dark, from Goals and from the calendar; held for the build after 13 (features.myruns)
// Mocks the API in the browser (no live data). Run: node tests/runs_already.mjs  (N=2000 for more plans, SHOTS=<folder> saves pictures,
// PART=plan or PART=page runs one half)
import "../units.js"; import "../plan.js";
import {chromium} from "playwright"; import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const HP = globalThis.HP, J = JSON.stringify;
let bad = 0; const t = (ok, name, x) => { console.log((ok ? "ok   " : "FAIL ") + name + (ok || x == null ? "" : "\n     " + (typeof x === "string" ? x : J(x)))); if (!ok) bad++; };
const MON = "2027-01-11", at = n => HP.addDays(MON, n), wk = w => w.days.map(d => d.sessions.map(s => s.title).join(" + ") || "-").join(" | ");
const body = {name: "Alex", weight: 165, heightIn: 70, age: 29, sex: "m", pv: HP.PLAN_V, rwFit: 1, built: MON, start: MON, prDist: "10k", prSec: 3000, liftExp: "Some"};
const mine = d => d.sessions.find(s => s.mine), days = pl => pl.weeks.flatMap(w => w.days), dayAt = (pl, x) => days(pl).find(d => d.date === x);
const HARD = s => s.cls ? s.type === "hyrox" : HP.isHard(s), LEGS = s => s.type === "lift" && !s.cls && !/light/i.test(s.title) && !/full body [AB]\b/.test(s.title) && /lower|full body|legs/i.test(s.title);
const QUICK = s => s.type === "long" || s.type === "race" || (s.type === "workout" && !s.base);

/* 1. every goal */
if (process.env.PART !== "page"){ let seed = 23; const R = () => (seed = seed * 16807 % 2147483647) / 2147483647, pick = a => a[Math.floor(R() * a.length)], some = n => { const s = new Set(); while (s.size < n) s.add(Math.floor(R() * 7)); return [...s].sort(); };
  const wrong = {}, say = (n, q, i, w, a) => { (wrong[n] = wrong[n] || []).push(J(q.runs) + " " + J({...q, runs: 0}) + " week " + i + "\n       was " + (a ? wk(a) : "") + "\n       now " + wk(w)); };
  const total = +process.env.N || 700, seen = {placed: 0, hard: 0, eased: 0, long: 0, no: 0}, whys = {};
  for (let N = 0; N < total; N++){
    const goal = pick(["5k", "10k", "half", "marathon", "50k", "fitness", "5k", "half", "tri_sprint", "tri_olympic", "tri_half", "tri_full", "hyrox", "hyrox", "swim", "bike", "everyday"]), d = some(3 + Math.floor(R() * 4));
    const p = {...body, goal, days: d, longDay: pick(d), lifts: Math.floor(R() * 4), weekly: 5 + Math.floor(R() * 45), longest: 3 + Math.floor(R() * 10), hours: 2 + Math.floor(R() * 9), longRide: 20, swimLevel: pick(["new", "ok", "strong"]), fitLevel: pick(["new", "some", "regular"])};
    if (!["fitness", "everyday"].includes(goal)) p.raceDate = at(20 + Math.floor(R() * 150)); if (goal === "swim") p.swimEvent = "1500"; if (goal === "bike") p.bikeEvent = "62";
    if (goal === "everyday") Object.assign(p, {cardio: pick(["walk", "run", "bike", "mix", "own"]), otherSport: "Soccer", bodyGoal: pick(["lose", "maintain", "gain"])}); else if (R() < .4 && HP.isRun3(p)) Object.assign(p, {ownWeek: 1, liftDays: some(2)});
    if (R() < .2) p.events = [{date: at(10 + Math.floor(R() * 30)), name: "City 10K"}]; if (R() < .15) p.classes = [{sport: pick(["run", "lift", "hyrox", "swim"]), days: some(1), min: 45}];
    const a = HP.buildPlan(p, MON), today = at(Math.floor(R() * 12)), one = () => { const f = Math.floor(R() * 9); return {from: HP.addDays(today, f), mi: pick([2, 3, 3.1, 3.1, 4, 5, 6.2, 8, 10, 13.1]), on: today, ...(R() < .75 ? {every: 1} : {}), ...(R() < .5 ? {hard: 1} : {}), ...(R() < .6 ? {name: pick(["parkrun", "Sam", "Long run club"])} : {})}; };
    if (J(a.weeks) !== J(HP.buildPlan({...p, runs: []}, MON).weeks)) say("an empty list changed the plan", {...p, runs: []}, 0, a.weeks[0]);
    const r1 = one(), r2 = R() < .25 ? one() : null, q = {...p, runs: r2 && HP.dow(r2.from) !== HP.dow(r1.from) ? [r1, r2] : [r1]}, b = HP.buildPlan(q, MON), A = days(a), B = days(b), rs = HP.cleanRuns(q.runs);
    if (J(b.weeks) !== J(HP.buildPlan(q, MON).weeks)) say("two builds differ", q, 0, b.weeks[0]);
    B.forEach((x, i) => { if (x.date < today && J(x.sessions) !== J(A[i].sessions)) say("a day behind them changed", q, Math.floor(i / 7), b.weeks[Math.floor(i / 7)], a.weeks[Math.floor(i / 7)]); });
    b.weeks.forEach((w, i) => { const O = a.weeks[i], S = (n) => say(n, q, i, w, O), ev = x => (p.events || []).some(e => e.date === x);
      const any = w.days.some(x => mine(x)); if (!any && J(w.days.map(x => x.sessions)) !== J(O.days.map(x => x.sessions))) S("a week without the run changed");
      w.days.forEach((x, k) => { const r = rs.find(r => HP.runOn(r, x.date)), s = mine(x), left = p.raceDate ? HP.daysBetween(x.date, p.raceDate) : 99;
        if (s && !r) S("a run on a day nobody picked"); if (r && left > 0 && !s && !x.mineNo && !x.restFor && !ev(x.date)) S("not planned, and no reason given"); if (x.mineNo) { seen.no++; whys[x.mineNo.why.replace(/[\d.]+/g, "N")] = (whys[x.mineNo.why.replace(/[\d.]+/g, "N")] || 0) + 1; }
        if (!s) return; seen.placed++; if (s.mine.ez) seen.eased++; if (s.type === "workout") seen.hard++; if (s.type === "long") seen.long++;
        if (left <= 1) S("a run on race day or the day before"); if (x.sessions.filter(z => z.mi > 0).length > Math.max(1, O.days[k].sessions.filter(z => z.mi > 0).length)) S("two runs in one day");
        const st = s.steps.reduce((m, z) => m + (+z[1] || 0), 0); if (Math.abs(st - s.mi) > .06) S("the steps don't add up");
        if (s.mi < s.mine.mi - .01) S("shorter than the run they promised"); if (s.type === "workout" && !r.hard) S("an easy run turned hard");
        if (s.type !== "workout" && r.hard && !s.mine.ez) S("a hard run turned easy without a reason"); if (left <= 6 && s.type === "workout") S("hard in race week"); if (!s.why || /undefined|NaN/.test(J(s))) S("words missing"); });
      if (!any) return;
      const free = z => z.days.filter(x => !x.sessions.length).length; if (free(O) > 0 && !free(w)) S("the only rest day went");
      const ms = z => z.days.reduce((m, x) => m + x.sessions.reduce((n, s) => n + (s.type === "race" ? 0 : s.mi || 0), 0), 0), n = w.days.filter(x => mine(x)).length;
      if (!w.days.some(x => ev(x.date)) && ms(O) && ms(w) > Math.max(ms(O) * Math.pow(1.15, n), ms(O) + 3.5 * n, ms(O) * Math.pow(1.1, n) + n) + .05) S("too many miles for that week"); });
    const pairs = (D, f) => D.slice(1).map((x, i) => f(D[i], x) ? x.date : "").filter(Boolean), hh = (x, y) => x.sessions.some(HARD) && y.sessions.some(HARD), lq = (x, y) => x.sessions.some(LEGS) && y.sessions.some(QUICK);
    for (const [n, f] of [["hard days back to back", hh], ["heavy legs before a hard or long run", lq]]){ const was = pairs(A, f), e = pairs(B, f).filter(x => !was.includes(x)); if (e.length){ const i = B.findIndex(x => x.date === e[0]); say("new " + n, q, Math.floor(i / 7), b.weeks[Math.floor(i / 7)], a.weeks[Math.floor(i / 7)]); } }
  }
  const names = Object.keys(wrong); t(!names.length, total + " plans with runs they already do: " + J(seen), names.map(n => n + " (" + wrong[n].length + ")\n       " + wrong[n].slice(0, 2).join("\n       ")).join("\n     "));
  if (process.env.WHY) console.log(whys);
  t(seen.placed > total && seen.hard > total / 12 && seen.eased > total / 7 && seen.long > total / 14, "every kind was tried", seen);
}

/* 2. weeks a person would read. A half marathon plan: runs Tue, Thu, Sat, long run Sunday, two lifts */
const park = {from: at(5), mi: 3.1, every: 1, name: "parkrun", on: MON}, half = {...body, goal: "half", days: [1, 3, 5, 6], longDay: 6, weekly: 22, longest: 8, lifts: 2, raceDate: at(97)};
const free = w => w.days.filter(d => !d.sessions.length).length, B = (p, r, today = MON) => HP.buildPlan({...p, runs: [].concat(r)}, today);
{ const a = HP.buildPlan(half, MON), b = B(half, park), w = b.weeks[1], s = mine(w.days[5]);
  t(!!s && /^Parkrun · /.test(s.title) && s.type === "easy" && s.steps[0][1] === 3.1, "easy parkrun on Saturday: 3.1 mi easy, then the miles left over", wk(w));
  t(b.weeks.slice(0, -2).every((x, i) => !mine(x.days[5]) || Math.abs(x.miles - a.weeks[i].miles) <= Math.max(3.5, a.weeks[i].miles * .15)), "the week's miles stay near the plan's");
  t(days(b).filter(d => mine(d)).every(d => /takes the place|extra run|first part|counts as|moved to|left out|long run/.test(mine(d).why)), "every one says what the plan did with it");
  t(b.weeks.at(-1).days.every(d => !mine(d) || d.date < half.raceDate && HP.daysBetween(d.date, half.raceDate) > 1), "never on race day or the day before"); }
{ const b = B(half, {...park, hard: 1}), l = days(b).filter(d => mine(d)); t(l.length > 5 && l.every(d => mine(d).type !== "workout" && /You picked hard, but keep this one easy: your long run is the next day/.test(mine(d).why) || HP.daysBetween(d.date, half.raceDate) < 7 || !b.weeks.find(w => w.days.includes(d)).days[6].sessions.some(s => s.type === "long")), "hard on Saturday with the long run on Sunday: kept easy, and it says why", l.map(d => mine(d).title + ": " + mine(d).why).slice(0, 3)); }
{ const b = B(half, {...park, from: at(2), hard: 1}), l = days(b).filter(d => mine(d) && mine(d).type === "workout"), n = w => w.days.flatMap(d => d.sessions).filter(s => s.type === "workout" && !s.base).length, a = HP.buildPlan(half, MON);
  t(l.length > 0 && b.weeks.every((w, i) => n(w) <= n(a.weeks[i])), "hard on Wednesday: it is the week's hard run, never one more", b.weeks.slice(0, 5).map(wk).join("\n     ")); }
{ const p = {...half, ownWeek: 1, liftDays: [1, 4], liftExp: "Lots"}, b = B(p, {...park, from: at(2), hard: 1}); const D = days(b);
  t(D.every((d, i) => !i || !mine(d) || mine(d).type !== "workout" || !D[i - 1].sessions.some(LEGS)), "hard on Wednesday after Tuesday's leg day: never hard on heavy legs", b.weeks.slice(0, 4).map(wk).join("\n     ")); }
{ const b = B(half, {...park, from: at(6)}), w = b.weeks[2], s = mine(w.days[6]); t(/^Parkrun \+ long run · /.test(s.title) && s.type === "long" && s.mi > 3.1, "on the long run's day it is the first part of the long run", wk(w)); }
{ const b = B(half, {from: at(5), mi: 20, on: MON}), d = dayAt(b, at(5)); t(!mine(d) && /big jump/.test(d.mineNo.why) && d.mineNo.max > 3, "20 miles next week: it says it's too big a jump, and how far is safe", d.mineNo); }
{ const d = dayAt(B(half, {from: at(96), mi: 3, on: MON}), at(96)); t(!mine(d) && /day before your race/.test(d.mineNo.why), "the day before the race: no, with the reason", d.mineNo); }
{ const p = {...half, events: [{date: at(20), name: "City 10K"}]}, d = dayAt(B(p, {from: at(19), mi: 8, on: MON}), at(19)); t(!mine(d) && /race you added/.test(d.mineNo.why), "8 miles the day before an added race: no, with the reason", d.mineNo); }

/* 3. it stays put, and days behind them never change */
{ const b = B(half, park), sat = at(5), swapped = HP.buildPlan({...half, runs: [park], swaps: [[sat, at(4)]]}, MON);
  t(mine(dayAt(swapped, sat)) && !mine(dayAt(swapped, at(4))), "a move can't take it off its day");
  const busy = HP.buildPlan({...half, runs: [park], busy: [sat]}, MON); t(!!mine(dayAt(busy, sat)), "a busy day doesn't move it"); }
{ const p = {...half, start: at(-14), built: at(-14), runs: [{...park, from: at(-2), on: at(-14)}]}, was = HP.cleanRuns(p.runs)[0], thu = at(3), sun = at(6), past = (pl, x) => J(days(pl).filter(d => d.date < x).map(d => d.sessions.map(s => s.title))), now = HP.buildPlan(p, MON);
  for (const [n, td] of [["on Thursday", thu], ["on Sunday, after it", sun]]){
    const gone = HP.saveRun(p, was, null, td), q = HP.buildPlan({...p, runs: gone}, td); t(past(q, td) === past(now, td), "removed " + n + ": the days before stay as they were", gone); t(!days(q).some(d => d.date >= at(7) && mine(d)), "removed " + n + ": gone from next week on"); t(!HP.cleanRuns(gone).some(r => HP.runLive(r, td)), "removed " + n + ": off the list", gone);
    const more = HP.saveRun(p, was, {...was, from: at(12), mi: 4}, td), m = HP.buildPlan({...p, runs: more}, td); t(past(m, td) === past(now, td) && mine(dayAt(m, at(12))).mine.mi === 4, "changed to 4 mi " + n + ": the days before stay, next week is 4 mi", more); t(HP.cleanRuns(more).filter(r => HP.runLive(r, td)).length === 1, "changed " + n + ": still one run on the list", more); }
  const add = HP.saveRun({...p, runs: []}, null, {from: sun, mi: 3, every: 1}, thu), bare = HP.buildPlan({...p, runs: []}, thu); t(past(HP.buildPlan({...p, runs: add}, thu), thu) === past(bare, thu), "added on Thursday: Monday to Wednesday stay as they were"); }
{ const p = {...half, swaps: [[at(1), at(2)], [at(8), at(9)]], custom: {}}, now = HP.buildPlan(p, at(4)), q = HP.withRuns(now, HP.saveRun(p, null, park, at(4)), at(4)); t(J(q.swaps[0]) === J([at(1), at(2)]) && q.runs.length === 1, "adding one keeps the days already moved", q.swaps); }
{ const b = B(half, park), e = HP.easeOf(b, mine(dayAt(b, at(5))), "easy"); t(!e || !e.mine || e.mi >= 3.1, "making a day easier keeps the 3.1 mi they promised", e && [e.title, e.mi]); }

{ const {build13} = await import("../api/build13.mjs"), DB = {prepare: () => ({all: async () => ({results: [{user_id: "review"}]})})}, B13 = build13({ownerId: async () => "owner"}), on = async (id, o) => (await B13.features({DB, ...o}, id)).myruns;
  t(!await on("m", {}) && !await on("m", {BUILD13_OPEN: "all"}) && await on("m", {BUILD14_OPEN: "myruns"}) && await on("owner", {}) && await on("review", {}), "held: off for members, also when Build 13 opens; on for the two early accounts and once BUILD14_OPEN says so");
  t((await B13.features({DB, BUILD14_OPEN: "all"}, "m")).autoshare === false, "and opening it doesn't open Build 13"); }

/* 4. the page */
if (process.env.PART === "plan"){ console.log(bad ? bad + " failed" : "All good"); process.exit(bad ? 1 : 0); }
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), ".."), SHOTS = process.env.SHOTS, types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html"; fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(8437);
if (SHOTS) fs.mkdirSync(SHOTS, {recursive: true}); const br = await chromium.launch(), NEW = {myruns: true, classes: true, simple: true, eatplan: true};
async function open(prof, o = {}){
  const ctx = await br.newContext({viewport: {width: o.w || 393, height: o.h || 852}, deviceScaleFactor: SHOTS ? 2 : 1, isMobile: true, hasTouch: true, timezoneId: "America/New_York", reducedMotion: "reduce", serviceWorkers: "block"}), p = await ctx.newPage(), s = {p, ctx, saved: null}; s.prof = JSON.parse(J(prof));
  await p.clock.setFixedTime(new Date(MON + "T09:41:00-05:00")); p.on("pageerror", e => t(false, "page error", e.stack.slice(0, 300)));
  await p.route(/fonts\.g|tile\.|open-meteo|posthog|facebook|googletag/, r => r.abort());
  await p.route(/workers\.dev|api\.milesetapp/, r => { const u = new URL(r.request().url());
    if (u.pathname === "/api/me") return r.fulfill({json: {user: {id: "g1", name: "Alex", email: "g@t.test", terms_at: "2026-11-18T10:00:00Z", created: at(-30)}, profile: s.prof, activities: o.acts || [], done: [], features: o.off ? {} : NEW, strava: {}, garmin: {}, push: {}, settings: o.km ? {units_pref: "metric"} : {}}});
    if (r.request().method() === "PUT" && u.pathname === "/api/profile") s.prof = s.saved = JSON.parse(r.request().postData()).profile; return r.fulfill({json: {ok: true}}); });
  await ctx.addInitScript(([th, km]) => { localStorage.setItem("hp-token", "x"); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-theme", th); if (km) localStorage.setItem("hy-units", "metric"); }, [o.theme || "dark", !!o.km]);
  s.tap = async (q, ms = 420) => { await p.click(q); await p.waitForTimeout(ms); }; s.tx = q => p.$eval(q, e => e.innerText.replace(/\s+/g, " ").trim()); s.top = '.back:not(.out) ';
  s.wheel = async (n, d) => { await p.evaluate(([n, d]) => { const w = document.querySelectorAll(".back:not(.out) .eds .wh")[n], i = [...w.children].findIndex(e => e.textContent === d); if (i < 0) throw Error("no " + d + " on the wheel: " + w.textContent.slice(0, 200)); w.scrollTop = i * 36; }, [n, d]); await p.waitForTimeout(350); };
  s.done = () => s.tap(s.top + '[data-act="gp-done"]', 500); s.note = () => s.tx("#eds-n"); s.err = () => s.tx("#eds-e"); s.name = async n => { await p.fill("#eds-t", n); await p.waitForTimeout(400); };
  s.shot = async n => { if (SHOTS){ await p.evaluate(() => document.activeElement && document.activeElement.blur()); await p.waitForTimeout(300); await p.screenshot({path: SHOTS + "/" + n + ".png"}); } };
  s.wide = () => p.evaluate(() => [...document.querySelectorAll(".ed *, .back:not(.out) .sheet *")].filter(e => { const q = e.getBoundingClientRect(); return q.width && !e.closest(".wh") && (q.right > innerWidth + .6 || q.left < -.6); }).length);
  s.go = async act => { await p.evaluate(a => { const b = document.createElement("button"); b.dataset.act = a; b.hidden = true; document.body.append(b); b.click(); b.remove(); }, act); await p.waitForTimeout(350); };
  s.goals = async () => { await s.go("edit"); await p.waitForTimeout(400); };
  await p.goto("http://localhost:8437/#plan"); await p.waitForSelector("#tabbar:not([hidden])", {timeout: 20000}); await p.waitForSelector('[data-act="adjust"]'); return s; }
const guard = (n, f) => f().catch(e => t(false, n + " crashed", String(e.stack || e).slice(0, 600)));
const me = {...half};   // a plan made this Monday, so nothing is missed yet
await Promise.all([
  guard("held", async () => { const s = await open(me, {off: true}); await s.goals(); t(/Other races/.test(await s.tx(".ed")) && await s.tx('[data-act="gp-ev"].ed-plus') === "Add a race", "held: a member sees Add a race, as today"); await s.tap('[data-act="gp-ev"].ed-plus'); t(!await s.p.$(".rn-k"), "held: no switch on the sheet"); await s.ctx.close();
    const h = await open({...me, runs: [park]}, {off: true}); await h.goals(); t(!!await h.p.$('[data-act="gp-rn"]'), "held again after someone saved one: it can still be changed or removed"); await h.ctx.close(); }),
  ...[["dark", 393, 852], ["light", 393, 852], ["light", 320, 568]].map(([theme, w, h]) => guard("goals " + theme + w, async () => {
    const s = await open(me, {theme, w, h}), n = theme + " " + w, sh = x => w === 393 ? s.shot(x + "-" + theme) : s.shot("small-" + x); await s.goals(); t(/Races and runs/.test(await s.tx(".ed")), n + ": the section is Races and runs");
    await s.p.evaluate(() => { const e = document.querySelector('[data-act="gp-ev"].ed-plus'); e.scrollIntoView({block: "center"}); }); await sh("1-goals-before");
    await s.tap('[data-act="gp-ev"].ed-plus'); t(!!await s.p.$('.rn-k [aria-pressed="true"]') && !!await s.p.$(".eds-chips"), n + ": Add a race opens on Race"); await sh("2-race");
    await s.tap('[data-act="gp-rk"]'); await s.name("parkrun"); t(/^Saturday, Jan 16: Parkrun easy, then add 2 mi .*(place|extra)/.test(await s.note()) && !await s.wide(), n + ": the sheet says what Saturday becomes", await s.note()); await sh("3-easy");
    t(await s.p.evaluate(() => { const e = document.querySelector(".back:not(.out) .sheet"), b = document.querySelector(".back:not(.out) .fa-hd").getBoundingClientRect(); return b.top >= 0 && (e.scrollHeight <= e.clientHeight + 1 || getComputedStyle(e).overflowY !== "visible" ); }), n + ": Done stays on the screen");
    await s.tap('[data-act="gp-rh"][data-v="hard"]'); t(/You picked hard, but keep this one easy: your long run is the next day/.test(await s.note()), n + ": hard before the long run says it stays easy", await s.note()); await sh("4-hard-kept-easy");
    await s.wheel(0, "Wednesday"); t(/Wednesday, Jan 13: Parkrun, hard|keep this one easy/.test(await s.note()), n + ": hard on Wednesday", await s.note()); await sh("5-hard");
    await s.tap('[data-act="gp-re"][data-v="once"]'); await s.wheel(0, "Sat, Jan 16"); await s.wheel(1, "20 mi"); t(/big jump/.test(await s.note()), n + ": 20 miles says why not", await s.note()); await s.done(); t(/shorter run/.test(await s.err()) && !!await s.p.$(".eds"), n + ": and Done doesn't add it", await s.err()); await sh("6-too-far");
    await s.tap('[data-act="gp-re"][data-v="week"]'); await s.tap('[data-act="gp-rh"][data-v="easy"]'); await s.wheel(0, "Saturday"); await s.wheel(1, "5K"); await s.done();
    t(await s.tx('[data-act="gp-rn"]') === "Parkrun 3.1 mi, easy Saturdays", n + ": it's on the list", await s.tx('[data-act="gp-rn"]')); await sh("7-goals-after");
    await s.tap('[data-act="gp-ev"].ed-plus'); await s.tap('[data-act="gp-rk"]'); await s.wheel(0, "Saturday"); t(/already have Parkrun/.test(await s.note()), n + ": two on one day is refused", await s.note()); await s.tap('[data-act="gp-rr"]'); t(!!await s.p.$(".eds-chips"), n + ": Race goes back to the race"); await s.tap(s.top + '[data-act="close"]');
    await s.tap('[data-act="gp-rn"]'); t(await s.p.$eval(s.top + "#eds-t", e => e.value) === "parkrun" && !!await s.p.$('[data-act="gp-rm"]') && !await s.p.$(s.top + ".rn-k"), n + ": tapping it opens the same sheet to change or remove", await s.p.evaluate(() => [...document.querySelectorAll(".back")].map(b => b.className + " " + !!b.querySelector(".rn-k") + " " + (b.querySelector("#eds-t") || {}).value + " " + !!b.querySelector("[data-act=gp-rm]")))); await s.tap(s.top + '[data-act="close"]');
    await s.tap('[data-act="gp-next"]'); await s.tap('[data-act="gp-save"]', 2200); t(s.saved && s.saved.runs.length === 1 && s.saved.runs[0].mi === 3.1 && s.saved.runs[0].every === 1, n + ": saved with the plan", s.saved && s.saved.runs); await s.ctx.close(); })),
  ...["dark", "light"].map(theme => guard("calendar " + theme, async () => {
    const s = await open({...me, swaps: [[at(1), at(2)]]}, {theme}); await s.go("calmenu"); t(/Add a race or run/.test(await s.tx(".cals")), "calendar " + theme + ": the menu says Add a race or run"); await s.tap('[data-act="calev"]'); await s.shot("8-calendar-race-" + theme); await s.tap('[data-act="gp-rk"]'); await s.name("parkrun"); await s.shot("9-calendar-run-" + theme);
    await s.wheel(1, "30 mi"); await s.done(); t(/shorter run/.test(await s.err()), "calendar " + theme + ": a run that can't fit is refused, with the reason", await s.note()); await s.wheel(1, "5K"); await s.done(); t(s.saved && s.saved.runs.length === 1 && J(s.saved.swaps) === J([[at(1), at(2)]]), "calendar " + theme + ": Done saves the plan and keeps the moved day", s.saved && {r: s.saved.runs, s: s.saved.swaps});
    await s.p.waitForTimeout(400); t(/Parkrun/.test(await s.tx("#d-" + at(5))), "calendar " + theme + ": Saturday on Plan says Parkrun", await s.tx("#d-" + at(5))); await s.p.evaluate(d => { document.querySelectorAll(".toast").forEach(e => e.remove()); document.getElementById("d-" + d).scrollIntoView({block: "center"}); }, at(5)); await s.shot("10-plan-" + theme);
    await s.tap("#d-" + at(5)); t(/Then add|3\.1 mi/.test(await s.tx(".pds")) && !await s.p.$('.pds [data-act="mvopen"]'), "calendar " + theme + ": the day shows the steps and no Move", await s.tx(".pds")); await s.shot("11-day-" + theme); await s.tap(s.top + '[data-act="close"]');
    await s.go("calev"); await s.tap('[data-act="rnedit"]'); await s.tap(s.top + '[data-act="gp-rm"]', 600); t(s.saved && !s.saved.runs, "calendar " + theme + ": Remove takes it out", s.saved && s.saved.runs); await s.ctx.close(); })),
  guard("km", async () => { const s = await open(me, {km: true}); await s.goals(); await s.tap('[data-act="gp-ev"].ed-plus'); await s.tap('[data-act="gp-rk"]'); await s.wheel(1, "8 km"); t(/ km/.test(await s.note()) && !/ mi\b/.test(await s.note()), "kilometers: the sheet speaks km", await s.note()); await s.ctx.close(); }),
  guard("no room", async () => { const s = await open({...me, runs: [{from: at(5), mi: 20, on: at(-14), name: "Long one"}]}); const c = await s.tx("#d-" + at(5)); t(/Long one isn't in this week/.test(c), "a run that stopped fitting: the day says so", c); await s.tap("#d-" + at(5)); t(/isn't in your plan this day\. It's a big jump/.test(await s.tx(".pds")), "and why", await s.tx(".pds")); await s.ctx.close(); }),
]);
await br.close(); srv.close();
console.log(bad ? bad + " failed" : "All good"); process.exit(bad ? 1 : 0);
