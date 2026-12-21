// "We've improved your plan" (Dec 21 member audit): HP.planUpdate says when rebuilding an older plan today fixes a safety
// problem, and what changes. Plan logic only: shapes, no member data. Run: node tests/plan_update_card.mjs
import "../plan.js";
const HP = globalThis.HP; let bad = 0; const t = (ok, m) => { console.log((ok ? "ok   " : "FAIL ") + m); if (!ok) bad++; };
const today = "2026-12-21", mon = HP.mondayOf(today);
const old = {name: "T", goal: "half", raceDate: HP.addDays(mon, 48 * 7 - 1), goalSec: 7800, weekly: 2, longest: 1, prDist: "none", days: [0, 2, 4, 5, 6], longDay: 6,
  liftDays: [1], lifts: 1, ownWeek: 1, age: 62, sex: "m", weight: 165, start: "2026-12-14", built: "2026-12-19", pv: 3};
const u = HP.planUpdate(old, today);
t(!!u && u.fixes.length > 0, "an older far-off half plan from 2 mi a week gets the card (" + (u ? u.why.join("; ") : "none") + ")");
t(u && u.p.built === today && u.p.goal === "half" && u.p.raceDate === old.raceDate && u.p.goalSec === 7800 && JSON.stringify(u.p.days) === JSON.stringify(old.days), "the update keeps race, goal time and picked days, and saves built: today");
t(u && u.p.start === mon, "the updated plan starts this week");
t(u && u.from && u.to && u.to.weeks > 0 && typeof u.to.thisWeek === "number", "it says what changes: this week, next week, top week, longest run");
t(!u || u.to.top >= u.from.top - 1, "the updated plan still builds to at least the old top week");
t(HP.planUpdate({...old, built: today}, today) === null, "a plan built today never gets the card");
t(HP.planUpdate({...old, sample: true}, today) === null, "the sample plan never gets the card");
const fine = {...old, goal: "everyday", raceDate: null, goalSec: null, bodyGoal: "maintain", fitLevel: "some", cardio: "walk", days: [0, 2, 4], liftDays: [1, 3], lifts: 2};
t(HP.planUpdate(fine, today) === null, "a plan with nothing to fix doesn't get the card");
t(HP.planCheck(HP.buildPlan(u.p, today), today).length === 0, "the updated plan passes every check");
// a member who picked all 7 days keeps that week (their choice), and it is never a reason on its own
t(!HP.planCheck(HP.buildPlan({...old, liftDays: [1, 3], lifts: 2, built: today}, today), today).includes("rest"), "all 7 days picked by the member is not flagged");
console.log(bad ? bad + " FAILED" : "ALL PASS"); process.exit(bad ? 1 : 0);
