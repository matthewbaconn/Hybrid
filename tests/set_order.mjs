// Set order in strength workouts (Dec 30, 2026, member request; held for Build 13 as `setorder`): every set of one exercise, or one set of
// each in turn. plan.js: the rounds, what the watches get, and that nothing changes for anyone who doesn't choose it. The app: the choice, the
// guided timer in that order, both themes and small phones. Run: node tests/set_order.mjs   (SHOTS=<folder> saves pictures)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
import "../units.js"; import "../plan.js";
const HP = globalThis.HP; let bad = 0; const t = (ok, n, x) => { console.log((ok ? "ok   " : "FAIL ") + n + (ok || x === undefined ? "" : "\n     " + JSON.stringify(x))); if (!ok) bad++; };
const eq = (a, b, n) => t(JSON.stringify(a) === JSON.stringify(b), n, a);

// ---------- the rounds ----------
const T = ns => HP.liftTurns(ns).map(g => g.n + "x" + g.ex.join(""));
eq(T([3, 3, 3]), ["3x012"], "even sets: three rounds of all three"); eq(T([4, 3, 3]), ["3x012", "1x0"], "a fourth set comes round on its own");
eq(T([4, 3, 2]), ["2x012", "1x01", "1x0"], "an exercise drops out when its sets are done"); eq(T([0, 3, 0, 2, 0]), ["1x0", "1x123", "1x13", "1x1", "1x4"], "lines without sets keep their place: first, middle, last");
eq(T([0, 0]), ["1x0", "1x1"], "no sets at all: just the lines"); t(!HP.canTurn([4]) && !HP.canTurn([3, 0, 1]) && HP.canTurn([3, 2]), "no choice when both orders are the same");

// ---------- saved plans and the watches ----------
const prof = o => ({name: "C", goal: "marathon", raceDate: "2027-04-04", weekly: 20, longest: 8, prDist: "5k", prTime: 1500, days: [0, 1, 2, 3, 4, 5, 6], longDay: 6, lifts: 2, liftExp: "Some", weight: 170, start: "2026-12-14", built: "2026-12-14", pv: 4, ...o});
const strip = p => JSON.stringify(p.weeks, (k, v) => k === "turn" ? undefined : v), flat = p => p.weeks.flatMap(w => w.days.flatMap(d => d.sessions.map(s => ({p, s, date: d.date}))));
const work = b => b.steps ? b.steps.filter(x => !/REST|RECOVERY/.test(x.intensity)) : [], G = (x, how) => HP.garminWorkout(x.p, x.s, {}, null, x.date, "imperial", how), A = x => HP.appleWorkout(x.p, x.s, {}, null, x.date, "imperial");
const count = g => { const c = {}; const go = (l, n) => l.forEach(x => x.steps ? go(x.steps, n * x.repeatValue) : /REST/.test(x.intensity) || (c[x.exerciseName || x.description.split(" ·")[0].replace(/ \d+ ×.*/, "")] = (c[x.exerciseName || x.description.split(" ·")[0].replace(/ \d+ ×.*/, "")] || 0) + n)); go(g.segments[0].steps, 1); return c; };
let same = 0, sets = 0, orders = 0, other = 0, n = 0, plain = 0;
for (const goal of ["5k", "marathon", "hyrox", "tri_olympic", "everyday"]) for (const liftExp of ["New", "Some", "Lots"]) for (const liftGear of ["gym", "home"]){
  const o = {goal, liftExp, liftGear, lifts: 3, hours: 8, fitLevel: "some", swimLevel: "ok", longRide: 25, cardio: 3}, a = HP.buildPlan(prof(o), "2026-12-21"), b = HP.buildPlan(prof({...o, liftOrder: "turn"}), "2026-12-21");
  if (strip(a) !== strip(b) || /"turn"/.test(JSON.stringify(a.weeks))) same++;
  const B = flat(b); flat(a).forEach((x, i) => { const y = B[i];
    if (x.s.type !== "lift" || x.s.cls){ if (JSON.stringify(G(x)) !== JSON.stringify(G(y))) other++; return; }
    n++; const g = G(x), h = G(y), sort = c => JSON.stringify(Object.entries(c).sort());
    if (sort(count(g)) !== sort(count(h))) sets++;
    if (JSON.stringify(work(h.segments[0].steps[0])[1] || 0) === "0") orders++;
    const p = G(y, true).segments[0].steps, tot = Object.values(count(h)).reduce((q, w) => q + w, 0); if (p.some(q => q.steps) || p.length !== (tot > 50 ? x.s.steps.length : tot)) plain++; });
}
t(!same, "30 plans: the same workouts with either order, and no mark without the choice"); t(!sets, n + " strength workouts: every exercise keeps all its sets on the watch"); t(!orders, "each starts with a round of two or more exercises");
t(!other, "runs, rides, swims and HYROX days go to the watch unchanged"); t(!plain, "the plain version Garmin gets if it says no: one step a set, in turn");
{ const s = {type: "lift", title: "Strength · lower body", why: "x", steps: [["Back squat 4 × 5"], ["Walking lunge 3 × 10 / leg"], ["Plank 3 × 45 s"]]}, P = HP.buildPlan(prof({}), "2026-12-21"), d = "2026-12-22";
  const was = HP.appleWorkout(P, s, {}, null, d), x = {p: P, date: d, s: {...s, turn: 1}}, g = G(x).segments[0].steps, a = A(x);
  eq(was.blocks.map(b => b.n), [4, 3, 3], "one exercise at a time: a repeat for each, as before");
  eq(g.map(b => b.steps ? b.repeatValue + ": " + b.steps.map(y => y.description).join(" | ") : b.description), ["3: Back squat · 5 | Rest, then press lap | Walking lunge · 10 / leg | Rest, then press lap | Plank · 45 s | Rest, then press lap", "Back squat · 5"], "Garmin: three rounds, then the fourth squat set");
  eq([g[0].steps[0].exerciseName, g[0].steps[0].durationType, g[0].steps[0].durationValue, g[0].steps[4].durationValue], ["BARBELL_BACK_SQUAT", "REPS", 5, 45], "Garmin: names, reps and holds stay");
  eq(a.blocks.map(b => b.n + ": " + b.steps.map(y => y.name + (y.sec ? " " + y.sec : "")).join(" | ")), ["3: Back squat · 5 | Rest | Walking lunge · 10 / leg | Rest | Plank 45 | Rest", "1: Back squat · 5"], "Apple Watch: the same rounds");
  const ids = []; const go = l => l.forEach(y => { ids.push(y.stepOrder); if (y.steps) go(y.steps); }); go(g); eq(ids, ids.map((_, i) => i + 1), "Garmin: steps numbered in order");
  eq(G(x, true).segments[0].steps.map(y => y.description).slice(0, 4), ["Back squat · 5 (set 1 of 4)", "Walking lunge · 10 / leg (set 1 of 3)", "Plank · 45 s (set 1 of 3)", "Back squat · 5 (set 2 of 4)"], "plain version: each set says which it is");
  const u = HP.garminWorkout(P, {...s, turn: 1, steps: [["Back squat 4 × 5"], ["Farmer's carry 4 × 30 m"], ["Plank 2 × 45 s"], ["Dead bug 3 × 8"]]}, {}, null, d).segments[0].steps.map(y => y.steps ? y.repeatValue : /REST/.test(y.intensity) ? "r" : y.description.split(" ")[0]);
  eq(u, [2, "Back", "r", "Farmer's", "r", "Dead", "r", "Back", "r", "Farmer's"], "loose rounds have a rest between them too"); }

// ---------- the app ----------
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), ".."), PORT = 8177, MIME = {".html": "text/html", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".woff2": "font/woff2"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html"; fs.readFile(path.join(root, p), (e, b) => { r.writeHead(e ? 404 : 200, {"content-type": MIME[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(PORT);
const day = n => { const d = new Date(Date.now() + n * 864e5); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }, TODAY = day(0), MON = -((new Date().getDay() + 6) % 7);
const LIFT = {type: "lift", title: "Strength · lower body", steps: [["Back squat 4 × 5"], ["Romanian deadlift 3 × 8"], ["Plank 3 × 45 s"]]}, ONE = {...LIFT, steps: [["Back squat 4 × 5"]]}, SHOTS = process.env.SHOTS;
const b = await chromium.launch();
async function open({sess = LIFT, on = true, order, light = false, w = 393, h = 852, fail = false} = {}){
  const ctx = await b.newContext({viewport: {width: w, height: h}, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: "block", reducedMotion: "reduce"}), p = await ctx.newPage(), errs = [], puts = []; p.setDefaultTimeout(8000); p.on("pageerror", e => errs.push(e.message));
  const mk = longDay => ({name: "T", goal: "half", start: day(MON - 7), raceDate: day(70), goalSec: 6240, weekly: 20, longest: 8, prDist: "10k", prSec: 2910, weight: 178, lifts: 2, liftExp: "Some", days: [0, 1, 2, 3, 4, 5, 6], longDay, custom: {[TODAY + "-0"]: sess}, ...(order ? {liftOrder: order} : {})});
  const pr = [6, 5, 4, 3, 2, 1, 0].map(mk).find(q => { const x = HP.dayOf(HP.buildPlan(q, TODAY), TODAY); return x && x.sessions.length && x.sessions[0].type === "lift" && x.sessions.filter(y => y.type === "lift").length === 1; });   // some days of the week are rest days on some plans
  if (!pr) throw new Error("no plan with a workout today");
  await ctx.route(/^https:\/\//, r => { const u = new URL(r.request().url()), m = r.request().method(); if (!/workers\.dev$/.test(u.hostname)) return r.abort();
    if (u.pathname === "/api/profile"){ puts.push(r.request().postDataJSON().profile); return fail ? r.fulfill({status: 500, json: {error: "No."}}) : r.fulfill({json: {ok: true}}); }
    if (u.pathname === "/api/me") return r.fulfill({json: {user: {id: "u1", name: "Tess", email: "t@t.test", terms_at: "2026-11-01T00:00:00Z", created: day(-60)}, profile: pr, activities: [], done: [], features: {liftdays: true, simple: true, setorder: on}, settings: {tz: "America/New_York", run_time: "07:00", notif_ask: 1, units_pref: "imperial", tips: ["today", "plan", "food", "training", "activities"]}, ai: {on: false, asked: true}, garmin: {available: false, connected: false}, strava: {available: false, connected: false}}});
    return r.fulfill({json: {}}); });
  await ctx.addInitScript(l => { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-ftour", "1"); localStorage.setItem("hy-theme", l ? "light" : "dark");
    window.__said = []; Object.defineProperty(window, "speechSynthesis", {configurable: true, value: {speak: u => window.__said.push(u.text), cancel(){}, getVoices: () => []}}); }, light);
  await p.clock.install({time: new Date()}); await p.goto("http://localhost:" + PORT + "/index.html"); await p.waitForTimeout(1500);
  await p.evaluate(() => { const x = document.createElement("button"); x.dataset.act = "go"; x.dataset.scr = "session"; document.querySelector(".view").appendChild(x); x.click(); }); await p.waitForTimeout(600);
  puts.length = 0;   // the plan may have saved a moved workout of its own on opening
  return {p, ctx, errs, puts};
}
const txt = (p, q) => p.evaluate(q => { const e = document.querySelector(q); return e ? e.textContent.trim() : null; }, q), tap = async (p, k) => { await p.click('#gtimer [data-gt="' + k + '"]'); await p.waitForTimeout(30); };
const SEG = '[data-act="setorder"]', picked = p => txt(p, SEG + '[aria-pressed="true"]'), wide = p => p.evaluate(() => document.documentElement.scrollWidth > innerWidth || [...document.querySelectorAll("#gtimer *, .sord *")].some(e => { const r = e.getBoundingClientRect(); return r.width && (r.right > innerWidth + 1 || r.left < -1); }));
const shot = async (p, name) => { if (SHOTS) await p.screenshot({path: path.join(SHOTS, name + ".png")}); };
{ const {p, ctx} = await open({on: false}); await shot(p, "held"); t(!(await p.$(SEG)) && await p.$('[data-act="gtstart"]'), "held: a member without it sees no choice"); await ctx.close(); }
{ const {p, ctx} = await open({sess: ONE}); t(!(await p.$(SEG)), "one exercise: no choice"); await ctx.close(); }
{ const {p, ctx, puts} = await open({fail: true}); await p.click(SEG + '[data-v="turn"]'); await p.waitForTimeout(400); t(puts.length === 1 && await picked(p) === "All sets of one", "not saved: the choice goes back", await picked(p)); await ctx.close(); }
await Promise.all([[false, 393, 852], [true, 393, 852], [false, 320, 568], [true, 320, 568]].map(async ([light, w, h]) => {
  const tag = (light ? "light" : "dark") + (w < 390 ? "-small" : ""), {p, ctx, errs, puts} = await open({light, w, h});
  t(await picked(p) === "All sets of one", tag + ": today's order is the default", await picked(p));
  await p.evaluate(s => document.querySelector(s).scrollIntoView({block: "center"}), SEG); await p.waitForTimeout(200); await shot(p, "choice-default-" + tag);
  await p.click(SEG + '[data-v="turn"]'); await p.waitForTimeout(400);
  t(await picked(p) === "One set of each" && puts.length === 1 && puts[0].liftOrder === "turn", tag + ": one tap saves it", puts.map(x => x.liftOrder));
  t(await p.evaluate(s => [...document.querySelectorAll(s)].every(e => e.getBoundingClientRect().height >= 44 && e.scrollWidth <= e.clientWidth), SEG), tag + ": both buttons are 44 px or more and their words fit"); t(!(await wide(p)), tag + ": the workout fits the screen");
  await p.waitForTimeout(3300); await shot(p, "choice-turn-" + tag);
  await p.click('[data-act="gtstart"]'); await p.waitForTimeout(100);
  const seen = []; let guard = 0;
  while (guard++ < 40){ const k = await txt(p, ".gt-now small"), nm = await txt(p, "#gtimer h2"); if (/done/i.test(k)) break;
    if (k === "Rest"){ if (guard === 2){ await shot(p, "timer-rest-" + tag); t(!(await wide(p)), tag + ": the rest fits"); t(nm === "Next: Romanian deadlift" && /After this: Plank/.test(await txt(p, ".gt-next")), tag + ": the rest names the next exercise", [nm, await txt(p, ".gt-next")]); } await tap(p, "skip"); continue; }
    seen.push(k + " " + nm); if (seen.length === 5){ await shot(p, "timer-set-" + tag); t(!(await wide(p)), tag + ": the set fits"); }
    if (await p.$('#gtimer [data-gt="done"]')) await tap(p, "done"); else { await tap(p, "hold"); await p.clock.runFor(46000); } }
  eq(seen, [1, 2, 3].flatMap(r => ["Back squat", "Romanian deadlift", "Plank"].map((x, i) => "Round " + r + " of 4 · exercise " + (i + 1) + " of 3 " + x)).concat("Round 4 of 4 · exercise 1 of 1 Back squat"), tag + ": the timer goes round by round");
  t(/10 of 10 sets/.test(await txt(p, ".gt-sum")), tag + ": every set counted", await txt(p, ".gt-sum"));
  const said = await p.evaluate(() => window.__said); t(said.some(x => /Round 2 of 4\. Back squat, 5 reps\./.test(x)) && said.some(x => /Next: Plank\./.test(x)), tag + ": the voice says the round and what's next", said.slice(0, 6));
  await tap(p, "nosave"); await p.click(SEG + '[data-v=""]'); await p.waitForTimeout(300); t(puts.length === 2 && !("liftOrder" in puts[1]), tag + ": back to one exercise at a time, nothing left behind");
  await p.click('[data-act="gtstart"]'); await p.waitForTimeout(100); t(/Set 1 of 4 · exercise 1 of 3/.test(await txt(p, ".gt-now small")), tag + ": and the timer is as before");
  t(!errs.length, tag + ": no errors", errs); await ctx.close();
}));
{ const {p, ctx} = await open({on: false, order: "turn"}); t(await picked(p) === "One set of each", "someone who has it chosen can always change it back"); await ctx.close(); }
await b.close(); srv.close(); console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
