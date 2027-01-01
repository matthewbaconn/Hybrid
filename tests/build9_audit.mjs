// Build 9 audit (Dec 15, 2026): one check per bug fixed on the build9-audit branch, so none of them comes back.
// Runs with the plan tests (tests/plan_features.mjs, PR checks) and on its own: node tests/build9_audit.mjs
// Most checks read the shipped code itself (index.html, plan.js, api/*) instead of a copy, like tests/km_labels.mjs.
import fs from "node:fs";
import "../units.js";
import "../plan.js";
const HU = globalThis.HU, HP = globalThis.HP;
const read = f => fs.readFileSync(new URL("../" + f, import.meta.url), "utf8");
const IDX = read("index.html");
let bad = 0;
const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
// the source of one function or block, from its first line to the next line that starts at column 0
const block = (src, start) => { const i = src.indexOf(start); if (i < 0) return ""; const j = src.indexOf("\n}", i); return src.slice(i, j < 0 ? undefined : j); };

// 1. Body weight follows the member's units (a metric member read "182.4 lb, 7-day average · Goal 172 lb")
{
  const body = IDX.slice(IDX.indexOf('pc("t-body"'), IDX.indexOf('pc("t-body"') + 900);
  t(body && !/'\s*lb\b|lb to go|<small>lb/.test(body) && /uWU\(\)/.test(body) && /uW\(gw\)/.test(body), "Progress > Body weight card has no hardcoded lb");
  t(!/weighed in at ' \+ wv\[i\]\.toFixed/.test(IDX), "weight chart note converts the weigh-in");
  t(HU.text("You lost 2.2 lb last week, faster than is safe for muscle", "metric") === "You lost 1 kg last week, faster than is safe for muscle", "fuel card's weight sentence reads kg for metric");
  t(!/esc\(f\.why\)/.test(IDX), "fuel card's reason goes through the units");
}

// 2. Wind speed and workout summaries follow the member's units
{
  t(!/\.mph \+ " mph"|\.mph \+ ' mph/.test(IDX), "weather wind speed goes through uS (no hardcoded mph)");
  t(!/\.lines\.map\(l => '<p>' \+ esc\(l\)/.test(IDX), "workout summary lines go through escU");
  t(HU.text("Tomorrow's long run · 8 mi stays, but start it 10 s/mi slower", "metric") !== "Tomorrow's long run · 8 mi stays, but start it 10 s/mi slower", "a summary line in miles converts for metric");
}

// 3. Phone calendar (download and live link) follows the member's units
{
  const today = "2026-12-14";
  const pl = HP.buildPlan({goal: "half", raceDate: HP.addDays(today, 84), days: [1, 2, 4, 6], longDay: 6, weekly: 20, longest: 8, age: 30}, today);
  const unf = s => s.text.replace(/\r\n[ \t]/g, "");
  const imp = unf(HP.calIcs(pl, {from: today, days: 14, time: "07:00"})), met = unf(HP.calIcs(pl, {from: today, days: 14, time: "07:00", units: "metric"}));
  t(/\d mi\b|\/mi\b/.test(imp), "imperial calendar still reads miles");
  const desc = met.split("\n").filter(l => /^(DESCRIPTION|SUMMARY):/.test(l)).join("\n");
  t(/km/.test(desc) && !/\d mi\b|\/mi\b/.test(desc), "metric calendar workouts read km, never mi");
  t((IDX.match(/HP\.calIcs\(plan, \{[^}]*units: units\(\)\}/g) || []).length === 2, "both app calendar exports pass the member's units");
  t(/HP\.calIcs\(U\.plan, \{[^}]*units: st\.units_pref\}/.test(read("api/worker.js")), "the live calendar link passes the member's units");
}

// 4. The weekly email tip, the coach's answers and the "My own" steps box follow the member's units
{
  t(/txt\(key\.s\.why\)/.test(read("api/weekly_mail.mjs")), "weekly email tip goes through the units");
  t(/const answer = clip\(HU\.text\(/.test(read("api/worker.js")), "coach answers get the units safety net");
  t(/steps: uX\(s0\.steps/.test(IDX) && /pre = s0 \? uX\(s0\.steps/.test(IDX), "Change workout > My own fills and compares its steps in the member's units");
}

// 5. A double tap on Save / Add / a recent food logs the food once (the same food twice in a row, after the first save, still logs twice)
{
  const src = IDX.slice(IDX.indexOf("const addFoodBusy"), IDX.indexOf("function fuelCard"));
  let posts = 0, release;
  const env = {food: {}, fdate: "2026-12-15", TODAY: "2026-12-15", faOn: () => false, faPass: false, faEnd(){}, mode: "account", isNativeIOS: false, hkState: {}, haptic(){}, save(){}, n0: x => +x || 0,
    api: () => { posts++; return new Promise(r => { release = () => r({items: [{id: "f" + posts}]}); }); }};
  const mk = new Function(...Object.keys(env), src + "; return addFood;");
  const addFood = mk(...Object.values(env));
  const item = [{name: "Banana", cal: 105, protein: 1, carbs: 27, fat: 0}];
  const a = addFood("Breakfast", item), b = addFood("Breakfast", item);
  t(posts === 1, "two quick taps on the same food send one save");
  release(); await Promise.all([a, b]);
  t(env.food["2026-12-15"].length === 1, "and the diary has it once");
  const c = addFood("Breakfast", item); release(); await c;
  t(posts === 2 && env.food["2026-12-15"].length === 2, "logging the same food again after it saved still works");
}

// 6. The sign-up day is read on the member's own calendar, not UTC
{
  t(!/String\(me\.created\)\.slice\(0, 10\)(?! < )/.test(IDX), "no sign-up day cut from the UTC timestamp");
  t(HP.localDay("2026-12-16T01:30:00.000Z") === new Date("2026-12-16T01:30:00.000Z").toLocaleDateString("en-CA"), "localDay gives the local calendar day of a UTC time");
}

// 7. The guided timer and phone coach clock show hours past 60 minutes
{
  const line = (IDX.match(/function plFmt\(sec\)\{[^\n]*\}/) || [""])[0];
  const plFmt = new Function("pad", line + "; return plFmt;")(n => String(n).padStart(2, "0"));
  t(plFmt(59) === "0:59" && plFmt(600) === "10:00" && plFmt(4523) === "1:15:23" && plFmt(4200) === "1:10:00" && plFmt(-3) === "0:00", "timer clock: 0:59, 10:00, 1:15:23 (not 75:23)");
}

// 8. Plain wording: no developer or system error text where a member can see it
{
  for (const w of ["did not return an identity token", "did not return an ID token", "require the iOS App Store build", "Native camera", "No photo was returned", "Session expired —"])
    t(!IDX.includes(w), "no \"" + w + "\" in the app");
  t(/plug\.authorize\(\)\.catch\(/.test(IDX) && /plug\.authorize\(\{clientId: GSI\.iosCid\}\)\.catch\(/.test(IDX), "Apple and Google sign-in errors from iOS are replaced with a plain line");
  t(!/fs\.err = msg \|\|/.test(IDX), "the camera's own error text is never shown");
}

// 9. Restore purchases and Connect Apple Health run once per tap; Apple's own error text never shows
{
  const fn = name => { const i = IDX.indexOf("async function " + name + "("); return IDX.slice(i, IDX.indexOf("\n}\n", i) + 2); };
  let calls = 0, release; const toasts = [];
  const env = {skBusy: false, ent: {active: false}, toast: m => toasts.push(m), closeMenu(){}, render(){}, refreshMe: async () => {}, api: async () => ({}),
    capPlugin: () => ({restorePurchases: () => { calls++; return new Promise(r => { release = () => r({transactions: []}); }); }})};
  const restore = new Function(...Object.keys(env), fn("restoreSubscriptions") + "; return restoreSubscriptions;")(...Object.values(env));
  const a = restore(), b = restore(); release(); await Promise.all([a, b]);
  t(calls === 1, "two taps on Restore purchases ask the App Store once");
  t(/Checking your Apple ID/.test(toasts[0] || "") && /No active Mileset subscription/.test(toasts[toasts.length - 1] || ""), "Restore says it started, then what it found");
  const env2 = {...env, skBusy: false, capPlugin: () => ({restorePurchases: () => Promise.reject(new Error("Restore failed: The operation couldn’t be completed. (StoreKit.StoreKitError error 2.)"))})};
  const t2 = []; env2.toast = m => t2.push(m);
  await new Function(...Object.keys(env2), fn("restoreSubscriptions") + "; return restoreSubscriptions;")(...Object.values(env2))();
  t(!t2.some(m => /StoreKit|operation couldn/.test(m)) && t2.some(m => /Couldn't reach the App Store/.test(m)), "a StoreKit error shows a plain line");
  t(/let hkConnecting = false;/.test(IDX) && /if \(hkConnecting\) return; hkConnecting = true;/.test(IDX), "Connect Apple Health ignores a second tap while it runs");
  t(/Your purchase went through\. Tap Restore purchases/.test(IDX), "a purchase whose check can't be reached says it went through and how to finish");
}

// 10. Moving a workout gives the same light tap on iPhone as checking one off
{
  const i = IDX.indexOf("function doMove("), body = IDX.slice(i, IDX.indexOf("\n}\n", i));
  t(/haptic\("light"\); toast\(/.test(body), "a moved workout gives a light haptic tap");
}

// 11. Devices and sign-up wording: no shorthand (RHR, HR, HealthKit, active energy), one style for "Optional"
{
  for (const w of ["RHR, HRV", "routes and HR.", "with HealthKit", "in the iPhone app · workouts", "<small>(optional)</small>"]) t(!IDX.includes(w), "no \"" + w + "\" on screen");
}

console.log(bad ? bad + " failed" : "ALL PASS");
if (process.argv[1] && process.argv[1].endsWith("build9_audit.mjs")) process.exit(bad ? 1 : 0);
export default bad;
