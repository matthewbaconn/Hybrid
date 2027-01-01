// Food numbers in sign-up and Plan (Build 13, held as "eatplan"; Boss picked look A on Dec 24). Off: nothing changes. On: each Plan day says what to
// eat, and "Your plan is ready" shows a rest day and the hardest day. Free sees exactly what Pro sees (Boss, Dec 24: "Free for everyone").
// Made-up members, mocked API.   node tests/eat_plan.mjs     SHOTS=<dir> saves 2x pictures
process.env.ENGINE = process.env.ENGINE || "chromium"; process.env.SWEEP = "0";
import fs from "node:fs"; import {chromium} from "playwright";
const {openApp, member, pageChecks} = await import("../tools/build11_audit_shots.mjs");
let bad = 0; const t = (c, m, x) => { console.log((c ? "ok   " : "FAIL ") + m + (c || x === undefined ? "" : " " + JSON.stringify(x))); if (!c) bad++; };
const SH = process.env.SHOTS; if (SH) fs.mkdirSync(SH, {recursive: true});
const b = await chromium.launch(), NOW = "2027-01-06T14:00:00Z", D = "2027-01-06", num = s => +String(s).replace(/,/g, "");
const RUN = {goal: "half", raceDate: "2027-04-25", goalSec: null, weekly: 15, longest: 5, days: [0, 2, 4, 6], longDay: 6, lifts: 2, liftDays: [1, 3], weight: 165, goalWeight: null, heightIn: null, age: 35, sex: "m", bodyGoal: "maintain", start: "2027-01-04", built: "2027-01-04", pv: 4};
const WHO = {
  runner: RUN, century: {...RUN, goal: "bike", bikeEvent: "100", raceDate: "2027-05-01", longRide: 40, hours: 7, weekly: 0, longest: 0}, hyrox: {...RUN, goal: "hyrox"},
  lifter: {...RUN, goal: "everyday", cardio: "walk", raceDate: null, lifts: 4, liftDays: [0, 1, 3, 4], bodyGoal: "gain", weekly: 0, longest: 0}, losing: {...RUN, bodyGoal: "lose", goalWeight: 150}, sitter: {...RUN, sex: "f", heightIn: 67, daily: "sit"}, swimmer: {...RUN, goal: "swim", swimEvent: "1500", swimLevel: "ok", weekly: 0, longest: 0}
};
const FREE = {entitlement: {tier: "free", active: false, paid: false, source: null, expires_at: null, trial: false, founding_no: null, paywall: true},
  limits: {limited: true, paywall_enabled: true, auto_adjust: true /* Pro moves Monday's missed run to Saturday; same plan here, so only the food rule differs */, dynamic_fuel: true, fuel_extras: false, watch_workouts: false, meal_prep: false, race_search: false, max_devices: 1, primary_device: null, paused_devices: []}};
async function see(who, o = {}){
  const me = member({profile: WHO[who]}); me.profile = {...me.profile, prSec: null}; me.features = {simple: o.simple !== false, eatplan: o.on !== false}; me.weights = []; me.done = o.done || []; me.activities = []; if (o.free) Object.assign(me, structuredClone(FREE)); if (o.me) o.me(me);
  const {ctx, p, errs} = await openApp(b, {theme: o.theme || "dark", me, now: NOW, dsf: SH ? 2 : 1, w: o.w || 393, h: o.h || 852}), E = x => p.evaluate(x => __t.ev(x), x), id = who + (o.free ? "-free" : "") + (o.simple === false ? "-old" : "") + "-" + (o.theme || "dark") + (o.w ? "-" + o.w : "") + (o.me ? "-noweight" : "") + (o.done ? "-done" : "");
  const shot = async k => { if (SH && o.on !== false) await p.screenshot({path: SH + "/" + id + "-" + k + ".png", fullPage: true}); return (await p.evaluate(pageChecks, undefined).catch(() => [])).filter(x => ["sideways", "offscreen", "clipped"].includes(x.k)); };
  await E('setTab("plan")'); await p.waitForTimeout(450);
  const R = {errs, days: await p.evaluate(() => [...document.querySelectorAll(".pv6-day")].map(e => ({date: e.id.slice(2), txt: e.innerText.replace(/\s+/g, " "), n: ((e.querySelector(".eat b") || {}).innerText || "")}))),
    food: await p.evaluate(() => { const e = document.querySelector(".pv6-food"); return e ? e.innerText.replace(/\s+/g, " ") + "|" + (e.dataset.f || "") : ""; }), aria: await p.evaluate(() => [...document.querySelectorAll(".pv6-day")].map(e => e.getAttribute("aria-label")).join("|"))};
  R.want = await E('plan.weeks[0].days.map(d => { const f = fuelFor(plan.profile, null, d.date); return {date: d.date, cal: f.cal, full: f.base + f.planned, load: f.load}; })');
  if (SH) await p.setViewportSize({width: o.w || 393, height: 1500});   // the whole week in one picture
  await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(250); R.cut = await shot("plan"); if (SH) await p.setViewportSize({width: o.w || 393, height: o.h || 852});
  // "Your plan is ready", drawn by the app's own function from this member's plan
  await p.evaluate(() => { __t.ev('document.querySelector("#app").innerHTML = renderObReady({post: false}, plan.profile); document.querySelector("#tabbar").hidden = true; const a = document.querySelector(".askbar, #askbar"); if (a) a.style.display = "none"; window.scrollTo(0, 0); 1'); });
  await p.waitForTimeout(200);
  R.ready = await p.evaluate(() => { const e = document.querySelector(".ob-eat"); return {eat: e ? e.innerText.replace(/\s+/g, " ") : "", nums: e ? [...e.querySelectorAll("b")].map(x => x.innerText) : [], tag: !!(e && e.querySelector(".ptag")), week: [...document.querySelectorAll(".ob-week li span")].map(x => ({t: x.innerText, fits: x.scrollWidth <= x.parentElement.clientWidth + 1 && x.offsetHeight < 1.6 * parseFloat(getComputedStyle(x).fontSize)})), all: document.querySelector(".obg-ready").innerText.replace(/\s+/g, " ")}; });
  R.cut = R.cut.concat(await shot("ready")); await ctx.close(); return R;
}
const DONE = ["2027-01-04-0", "2027-01-05-0"], all = await Promise.all([see("runner"), see("runner", {theme: "light"}), see("runner", {on: false}), see("runner", {free: true}), see("runner", {free: true, theme: "light"}), see("losing", {free: true}), see("century"), see("hyrox", {theme: "light"}), see("lifter"), see("runner", {simple: false}), see("runner", {w: 320, h: 568}), see("runner", {done: DONE}), see("runner", {done: DONE, theme: "light"}), see("runner", {done: DONE, free: true}), see("runner", {done: DONE, free: true, theme: "light"}), see("century", {done: DONE}), see("hyrox", {done: DONE, theme: "light"}), see("sitter", {free: true}), see("sitter", {free: true, theme: "light"}), see("sitter"), see("century", {w: 320, h: 568}), see("hyrox", {w: 320, h: 568}), see("swimmer", {theme: "light"}), see("century", {theme: "light", done: DONE}), see("runner", {me: m => { m.profile.weight = null; }})]);
const [run, light, off, free, freeL, losing, century, hyrox, lifter, old, small, ticked, , , , , , sitF, sitFL, sit, cenS, hyS, swimmer, cenL, noW] = all;
if (process.env.LOG) console.log(JSON.stringify(all.map(r => [r.days.map(d => d.txt), r.food, r.ready.eat]), null, 1));
t(all.every(r => !r.errs.length), "no page errors", all.flatMap(r => r.errs).slice(0, 3)); t(all.every(r => !r.cut.length), "nothing cut off, down to 320 wide", all.flatMap(r => r.cut).slice(0, 3));
t(!off.days.some(d => d.n) && !off.ready.eat && /calories a day/.test(off.ready.all) && !off.food, "off: Plan and sign-up stay as they were");
t([run, light, old, small, century, hyrox, lifter, losing].every(r => r.days.length === 7 && r.days.every((d, i) => num(d.n.replace(" cal", "")) === (d.date < D ? r.want[i].cal : Math.max(r.want[i].cal, r.want[i].full)))), "every day shows the app's own full-day target");
t(ticked.days.slice(0, 2).every((d, i) => num(d.n.replace(" cal", "")) === ticked.want[i].full), "a past day that was ticked off keeps its whole planned number", ticked.days.slice(0, 2));
t(run.aria.split("|").every(a => /, eat [\d,]+ calories/.test(a)), "a screen reader hears the number too");
t(lifter.want.some(w => w.date >= D && w.full > w.cal), "a lift day counts its lift before it's logged");
const lab = r => r.ready.eat;
t(/rest day .*long run day/.test(lab(run)) && /long ride day/.test(lab(century)) && /rest day .*(HYROX|long run) day/.test(lab(hyrox)) && /lift day/.test(lab(lifter)), "the label fits the sport", [run, century, hyrox, lifter].map(lab));
t([run, century, hyrox, lifter, losing].every(r => num(r.ready.nums[1]) > num(r.ready.nums[0])) && !run.ready.tag && !/calories a day/.test(run.ready.all), "two numbers, the hard day higher, in place of the single one");
const same = (a, b) => JSON.stringify([a.days.map(d => d.n), a.ready.eat]) === JSON.stringify([b.days.map(d => d.n), b.ready.eat]);
t([free, freeL].every(r => r.days.every(d => d.n) && !r.food && !r.ready.tag && same(r, run)), "Free: the same numbers as Pro in Plan and at sign-up, no Pro label", [free.days.map(d => d.n), run.days.map(d => d.n), free.ready.eat]);
t(losing.days.every(d => d.n) && !losing.food && !losing.ready.tag, "Free and losing weight: day numbers, no Pro label", [losing.food, losing.ready]);
t([sitF, sitFL].every(r => same(r, sit)) && /rest day/.test(sit.ready.eat) && !all.some(r => /on Free|every day/.test(r.ready.eat + r.food)), "Free and sitting most of the day: the same numbers as Pro too", [sitF.ready.eat, sit.ready.eat]);
const WORDS = ["Rest", "Easy", "Lift", "Upper", "Lower", "Long", "Hills", "Tempo", "Speed", "Race", "Ride", "Swim", "HYROX", "Walk", "Cardio", "Light", "Bike"];
t(all.every(r => r.ready.week.length === 7 && r.ready.week.every(x => WORDS.includes(x.t) && x.fits)), "the sign-up week never cuts a word off", all.flatMap(r => r.ready.week).filter(x => !WORDS.includes(x.t) || !x.fits).slice(0, 4));
t(!noW.days.some(d => d.n) && !noW.ready.eat, "no weight given: no made-up number");
console.log(bad ? "eat_plan: " + bad + " FAILED" : "eat_plan: all good"); await b.close(); process.exit(bad ? 1 : 0);
