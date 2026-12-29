// Two small ideas for the build after 13 (Matthew, Dec 29, 2026: "Yes build those"), held as "earlyfuel" and "eachhand" (api/build13.mjs):
//  - someone who trains before 7 AM gets a "before" food tip that fits: carbs at dinner, then a few easy bites or a drink on waking
//  - "each hand" beside the weight box on lifts that use two dumbbells
// Off: nothing changes. Made-up member, mocked API.   node tests/early_and_hands.mjs     SHOTS=<dir> saves 2x pictures
process.env.SWEEP = "0"; process.env.ENGINE = process.env.ENGINE || "chromium";
import fs from "node:fs"; import {chromium} from "playwright";
await import("../plan.js"); const HP = globalThis.HP;
const {BUILD13, NEXT, build13} = await import("../api/build13.mjs");
const {openApp, member, pageChecks, TODAY} = await import("../tools/build11_audit_shots.mjs");
let bad = 0; const t = (c, m, x) => { console.log((c ? "ok   " : "FAIL ") + m + (c || x === undefined ? "" : " " + JSON.stringify(x))); if (!c) bad++; };
const SH = process.env.SHOTS; if (SH) fs.mkdirSync(SH, {recursive: true});

// ---- the rules
const pl = HP.buildPlan({goal: "half", raceDate: null, weekly: 25, longest: 9, prDist: "10k", prSec: 3000, days: [1, 3, 5, 6], longDay: 6, start: "2026-12-14", built: "2026-12-14"});
const S = {long: {type: "long", mi: 9, steps: []}, workout: {type: "workout", mi: 6, k: "T", steps: []}, bike: {type: "bike", min: 90, steps: []}, lift: {type: "lift", steps: []}, hyrox: {type: "hyrox", min: 60, steps: []}};
for (const [k, s] of Object.entries(S)){
  const a = HP.fuelTip(pl, s), e = HP.fuelTip(pl, s, true);
  t(/dinner the night before/.test(e.before) && /When you wake/.test(e.before) && !/min before|h before/.test(e.before), "early " + k + ": dinner, then a few bites on waking", e.before);
  t(e.during === a.during && e.after === a.after && e.gels === a.gels, "early " + k + ": during and after stay");
}
for (const [k, s] of Object.entries({race: {type: "race", mi: 13.1, steps: []}, swim: {type: "swim", min: 40, steps: []}, walk: {type: "walk", min: 30, steps: []}, "short easy run": {type: "easy", mi: 3, steps: []}}))
  t(HP.fuelTip(pl, s, true).before === HP.fuelTip(pl, s).before, "early " + k + ": its own tip stays");
for (const [v, on] of [["05:30", true], ["06:59", true], ["07:00", false], ["18:00", false], ["00:30", false], ["", false], [undefined, false]]) t(HP.earlyStart(v) === on, "usual time " + (v || "not set") + (on ? " is early" : " is not early"));   // 07:00 is also what everyone has who never picked a time
for (const x of ["Dumbbell bench press", "Incline dumbbell press", "Dumbbell shoulder press", "Dumbbell Romanian deadlift", "Dumbbell curl", "Hammer curl", "Lateral raise", "Rear-delt fly", "Farmer's carry", "DB lunge", "db step-ups"]) t(HP.eachHand(x), "each hand: " + x);
for (const x of ["Back squat", "Bench press", "Overhead press", "Goblet squat", "Dumbbell goblet squat", "Dumbbell row", "Single-arm row", "Single-arm dumbbell press", "Cable lateral raise", "Machine lateral raise", "Suitcase carry", "Walking lunge", "Curls + triceps", "Dumbbell pullover", "Dumbbell overhead triceps extension", "Plank", "Push-ups", ""]) t(!HP.eachHand(x), "no label: " + (x || "no name"));

// ---- held apart from Build 13: opening Build 13 to everyone doesn't open these
{ const B = build13({ownerId: async () => "boss"}), env = o => ({...o, DB: {prepare: () => ({all: async () => ({results: [{user_id: "apple"}]})})}});
  t(NEXT.join() === "earlyfuel,eachhand" && !NEXT.some(k => BUILD13.includes(k)), "both names are on the next list, not Build 13's");
  const a = await B.features(env({BUILD13_OPEN: "all"}), "m1"), o = await B.features(env({BUILD13_OPEN: "all"}), "boss"), n = await B.features(env({BUILD14_OPEN: "all"}), "m1");
  t(a.simple === true && NEXT.every(k => a[k] === false), "Build 13 open: members have it, and still not these two", a);
  t(NEXT.every(k => o[k] === true), "Matthew's own account has them early");
  t(NEXT.every(k => n[k] === true) && BUILD13.every(k => n[k] === false), "BUILD14_OPEN opens these two and nothing else", n); }

// ---- on the screens
const b = await chromium.launch(), LONG = {type: "long", label: null, title: "Long run", mi: 9, steps: [["9 mi easy", 9, "L"]], why: "Builds endurance."},
  LIFT = {type: "lift", title: "Strength · full body A", steps: ["Dumbbell bench press 3 × 10", "Lateral raise 3 × 15", "Goblet squat 3 × 10", "Back squat 4 × 5"].map(x => [x, null, null]), why: "Strong legs."};
async function open(kind, on, time, o = {}){
  const me = member(); me.settings = {...me.settings, run_time: time}; me.features = {...me.features, earlyfuel: on, eachhand: on, simple: !!o.simple}; me.activities = me.activities.filter(a => a.date !== TODAY); me.done = [];
  const {ctx, p, errs} = await openApp(b, {theme: o.theme || "light", me, dsf: SH ? 2 : 1, ...(o.w ? {w: o.w, h: o.h} : {})}), E = x => p.evaluate(x => __t.ev(x), x);
  await E("(() => { const d = dayOf(TODAY); d.sessions = " + JSON.stringify(kind === "lift" ? [LIFT] : kind === "second" ? [LIFT, LONG] : [LONG]) + "; d.paused = false; render(); })()");
  return {p, E, errs, close: () => ctx.close(), cut: async () => (await p.evaluate(pageChecks, undefined).catch(() => [])).filter(x => ["sideways", "offscreen", "clipped", "sheetcut"].includes(x.k) && !/label\.fz-way/.test(x.m)),   // Photo and Scan hold a hidden file box: reported with the names off too
   
    shot: async n => { if (SH) await p.screenshot({path: SH + "/" + n + ".png"}); }};
}
const txt = (p, sel) => p.evaluate(s => [...document.querySelectorAll(s)].filter(e => !e.closest(".pane.off") && e.getClientRects().length).map(e => e.innerText).join("\n"), sel);
const near = (p, sel) => p.evaluate(s => { const e = [...document.querySelectorAll(s)].find(e => !e.closest(".pane.off") && e.getClientRects().length); if (e){ e.scrollIntoView({block: "center"}); } }, sel).then(() => p.waitForTimeout(350));
for (const theme of ["light", "dark"]) for (const [name, on, time] of [["before", false, "05:45"], ["after", true, "05:45"], ["evening", true, "18:00"]]){
  const R = await open("long", on, time, {theme}), {p, E} = R, want = name === "after", tag = theme + ", " + name;
  await E('setTab("today")'); await p.waitForTimeout(450); await near(p, ".t6fuel"); const a = await txt(p, ".t6fuel"); await R.shot("today-" + name + "-" + theme);
  t(a && /dinner the night before/.test(a) === want, tag + ": Today's fuel card", a); const c1 = await R.cut();
  await E('go("session")'); await p.waitForTimeout(450); await near(p, ".fueltip"); const s = await txt(p, ".fueltip"); await R.shot("workout-" + name + "-" + theme);
  t(s && /dinner the night before/.test(s) === want, tag + ": the workout's own page", s); const c2 = await R.cut();
  await E('setTab("food")'); await p.waitForTimeout(450); await near(p, ".fz-ar"); const f = await txt(p, ".fz-ar"); await R.shot("food-" + name + "-" + theme);
  t(/Before/.test(f) && /dinner the night before/.test(f) === want && /1 to 2 hours out/.test(f) === !want, tag + ": Food, around your run", f); const c3 = await R.cut();
  t(!R.errs.length && !c1.concat(c2, c3).length, tag + ": no errors, nothing cut off", [R.errs, c1, c2, c3]); await R.close();
}
{ const R = await open("second", true, "05:45"); await R.E('setTab("food")'); await R.p.waitForTimeout(450); t(/1 to 2 hours out/.test(await txt(R.p, ".fz-ar")), "a run that comes second that day isn't the early one"); await R.close(); }
for (const theme of ["light", "dark"]) for (const on of [false, true]) for (const [w, h] of [[393, 852], [320, 568]]){
  const R = await open("lift", on, "07:00", {theme, w, h}), {p, E} = R, tag = theme + " " + w + (on ? ", after" : ", before");
  await E('liftOpen[TODAY + "-0"] = 1; go("session")'); await p.waitForTimeout(450); await near(p, ".liftlog");
  const rows = await p.evaluate(() => [...document.querySelectorAll(".pane:not(.off) .lrow, #app > .lrow, .liftlog .lrow")].filter((e, i, a) => a.indexOf(e) === i && e.getClientRects().length).map(e => ({n: e.querySelector("b").textContent, lab: /each hand/i.test(e.innerText), aria: e.querySelector("input").getAttribute("aria-label"), w: Math.round(e.querySelector("input").getBoundingClientRect().width), level: Math.abs(e.querySelectorAll("input")[0].getBoundingClientRect().top - e.querySelectorAll("input")[1].getBoundingClientRect().top) < 1})));
  t(rows.every(r => r.level), tag + ": weight and reps boxes stay level", rows);
  t(rows.length === 4 && rows.every(r => r.lab === (on && /Dumbbell bench|Lateral/.test(r.n)) && /each hand/.test(r.aria) === r.lab), tag + ": the label is on the two-dumbbell lifts only", rows);
  t(rows.every(r => r.w >= 42), tag + ": the weight box keeps its size", rows.map(r => r.w)); await R.shot("lift-" + (on ? "after" : "before") + "-" + theme + "-" + w);
  const c = await R.cut(); t(!R.errs.length && !c.length, tag + ": no errors, nothing cut off", [R.errs, c]); await R.close();
}
{ // My workouts uses the same box
  const R = await open("lift", true, "07:00"), {p, E} = R; await E('plan.profile.myWorkouts = [{id: "w1", name: "Push day", ex: [{n: "Hammer curl", s: 3, r: 10}, {n: "Bench press", s: 3, r: 8}]}]; mywSel = "w1"; go("mywdo")'); await p.waitForTimeout(450);
  const r = await txt(p, ".mywdo .lrow"); t(/Hammer curl[\s\S]*each hand[\s\S]*Bench press/i.test(r) && (r.match(/each hand/gi) || []).length === 1, "My workouts: the same label", r); await R.shot("my-workout-after-light"); await R.close(); }
await b.close(); console.log(bad ? bad + " failed" : "all ok"); process.exit(bad ? 1 : 0);
