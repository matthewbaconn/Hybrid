// Every promise the words make (Dec 22, 2026, Matthew: "stuff like that should have already been caught").
// The app, the website and the store text say what Mileset does. This reads those words next to the code they describe and fails
// when they disagree: how many notifications a day, what a low score changes, which watches link directly, what Free and Pro
// include, the calorie rules, the plan rules. Pure: no server, no browser, no member data.
// When it fails, fix the words to match the code. If the code changed on purpose, change the words and the check together.
// The by-hand part of the list is in the full path test (section 18b). Run: node tests/promises.mjs  (also part of design_guard.mjs)
import fs from "node:fs"; import path from "node:path"; import {fileURLToPath, pathToFileURL} from "node:url";
import "../units.js";
import "../plan.js";
import { MAX_PER_DAY } from "../api/member_push.mjs";
import { FREE_FOOD_PHOTOS_PER_DAY, PAID_FOOD_PHOTOS_PER_DAY, FREE_COACH_PER_WEEK, FREE_HISTORY_DAYS, FREE_MAX_DEVICES } from "../api/billing.mjs";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = f => fs.readFileSync(path.join(ROOT, f), "utf8").replace(/\r\n/g, "\n");
const WORD = ["zero", "one", "two", "three", "four", "five", "six"];

export function checkPromises(){
  const HP = globalThis.HP, out = [], t = (ok, name, info) => out.push({name, bad: ok ? [] : [].concat(info == null ? "no match" : info)});
  const app = read("index.html"), plan = read("plan.js"), srv = read("api/worker.js"), terms = read("home/terms.html"), support = read("home/support.html"), listing = read("store-assets/listing.md");
  const home = fs.readdirSync(path.join(ROOT, "home"), {recursive: true}).map(f => "home/" + String(f).replace(/\\/g, "/")).filter(f => /\.(html|js|txt|json)$/.test(f));
  const FILES = ["index.html", "plan.js", "api/worker.js", ...home, "tools/seo-guides.mjs", "tools/partner-page.template.html", "tools/store-screenshots.mjs", "store-assets/listing.md"];
  const TEXT = Object.fromEntries(FILES.map(f => [f, read(f).replace(/&#39;|&#x27;|&rsquo;|\\'|’/g, "'")]));
  // [what was wrong, the words] : none of these may come back anywhere
  const none = (name, re) => { const hit = []; for (const f of FILES) for (const m of TEXT[f].matchAll(re)) hit.push(f + ":" + TEXT[f].slice(0, m.index).split("\n").length + "  " + m[0].slice(0, 140)); t(!hit.length, name, hit); };

  // 1. a low score: with automatic adjusting (Pro once charging is on) today's workout changes by itself and can be undone; Free, or
  // with the switch off, gets a suggestion (Dec 22). The words outside the app don't know who is reading, so they don't promise it.
  // (the page title "Marathon Plan That Adapts to Your Sleep" keeps its name)
  none("no line promises everyone that the workout changes on its own after a bad night",
    /(adapts? (every day )?to (your|how you) (sle|recover)(?!ep · Mileset)|adjusts? (it )?to (your|how (you|I)) (sleep|slept)|adjusts workouts to your sleep|adjusts today's session|today's session is adjusted|sessions are adjusted|workouts? moves? (to )?later in the week|hard work moves later|eases a session off|your plan eases off|on low (-recovery )?days the workout gets|low-recovery days, Mileset scales|moves hard days when you sleep|adjusts when you're tired)[^"<\n]{0,60}/gi);
t(/autoOn = \(\) => mode === "account" && !!plan && !!planLimits\.auto_adjust && !planLimits\.limited && HP\.autoAdjOn/.test(app) && /function easeNext\(\)\{[^\n]*\n\s*if \(!autoOn\(\)\) return null/.test(app), "the app changes today by itself only with automatic adjusting (Pro) on");
  t(/async function easeDay\([^)]*\)\{\n\s*if \(!U \|\| !U\.plan \|\| U\.free/.test(srv), "the server never changes a Free member's day by itself");
  t(/Pro makes today's workout shorter or easier by itself, and you can undo it\. Free suggests it/.test(app) && !/never changes a workout on its own because of your score/.test(app), "the help says which is Pro and which is Free");

  { const cap = +(plan.match(/EASE1_MAX = (\d+)/) || [])[1], said = [...app.matchAll(/at most (\d+) days in 7/g)].map(m => +m[1]);
    t(cap > 0 && said.length >= 2 && said.every(x => x === cap), "a slightly low score changes at most " + cap + " days in 7, and both Recovery explanations say so", said.join(", ")); }

  // 2. how many notifications a day
  const say = [...app.matchAll(/\b(one|two|three|four|five|\d) a day at most/gi)].map(m => m[1].toLowerCase());
  t(say.length >= 1 && say.every(x => x === WORD[MAX_PER_DAY] || x === String(MAX_PER_DAY)), "notifications: the app says " + MAX_PER_DAY + " a day at most, the server's own limit", say.join(", "));
  none("no older notification count", /never more than two a day|at most 2 a day, never/gi);

  // 3. watches: a brand that is still "coming soon" is never listed as a direct link
  const soonM = app.match(/const SOON = (\[[^\]]*\])/), soonL = app.match(/class="onb-soon">Coming soon: (.*?)<\/p>/);   // Build 11 (#777) lists them on sign-up's "Coming soon" line
  const soon = soonM ? JSON.parse(soonM[1]) : [...((soonL && soonL[1]) || "").matchAll(/<b>([^<]+)<\/b>/g)].map(m => m[1].toLowerCase()), direct = [];
  t(soon.length >= 3, "the coming-soon watches are listed in the app (" + soon.join(", ") + ")");
  for (const f of FILES) for (const m of TEXT[f].matchAll(/[^.!?\n<>]*\b(connects? directly|connects? right away|links? directly|right inside the app)\b[^.!?\n<>]*/gi)) for (const b of soon) if (new RegExp("\\b" + b + "\\b", "i").test(m[0])) direct.push(f + ": " + b + " in \"" + m[0].trim().slice(0, 120) + "\"");
  t(!direct.length, "watches coming soon (" + soon.join(", ") + ") are never said to connect directly", direct);

  // 4. Free and Pro, one set of numbers everywhere
  const PRO_COACH = +(app.match(/\["Coach questions", "\d+ a week", "(\d+) a day"\]/) || [])[1];
  t(app.includes('["Coach questions", "' + FREE_COACH_PER_WEEK + ' a week", "' + PRO_COACH + ' a day"]') && app.includes('["Food photos", "' + FREE_FOOD_PHOTOS_PER_DAY + ' a day", "' + PAID_FOOD_PHOTOS_PER_DAY + ' a day"]'), "Free and Pro table matches the server's limits");
  for (const [n, s] of [["terms", terms], ["support", support], ["App Store text", listing]])
    t(new RegExp(FREE_FOOD_PHOTOS_PER_DAY + " (AI )?meal photo estimate per day").test(s) && new RegExp("up to " + PAID_FOOD_PHOTOS_PER_DAY + " (AI )?meal photo estimates").test(s) || (n === "support" && s.includes("up to " + PAID_FOOD_PHOTOS_PER_DAY)), n + ": photo limits match");
  for (const [n, s] of [["terms", terms], ["support", support], ["App Store text", listing]]) t(s.includes("up to " + PRO_COACH + " ") && s.includes("$12.99") && s.includes("$79.99"), n + ": Pro coach questions and prices match the app");
  t(app.includes("Free shows your last " + FREE_HISTORY_DAYS + " days") && terms.includes("last " + FREE_HISTORY_DAYS + " days of history") && FREE_MAX_DEVICES === 1 && /Free includes 1 device/.test(app), "Free history and device count match the server");
  const proDays = /histDays = limited \? FREE_HISTORY_DAYS : PRO_HISTORY_DAYS;/.test(srv) ? +(read("api/billing.mjs").match(/PRO_HISTORY_DAYS = (\d+)/) || [])[1] : 0;
  t(proDays > 0 && app.includes("Pro shows the last " + proDays) && !/full history/.test(terms), "Pro history: " + proDays + " days, never \"full history\"");
  none("the race taper is free, so it is never sold as Pro", /taper included|search (and|&) taper|taper planning (is|are|require)/gi);
  none("coach questions are never called unlimited", /unlimited (AI )?coach/gi);

  { const pr = read("home/pricing.html"), vs = read("home/mileset-vs-bevel.html"), has = (label, free, pro) => new RegExp("<b>" + label + "</b></td><td[^>]*>" + free + "</td><td[^>]*>" + pro).test(pr);   // Jan 1: the pricing page's table
    t(has("Meal photo estimates", FREE_FOOD_PHOTOS_PER_DAY + " a day", "Up to " + PAID_FOOD_PHOTOS_PER_DAY + " a day") && has("Coach questions", FREE_COACH_PER_WEEK + " a week", "Up to " + PRO_COACH + " a day") && has("History", "Last " + FREE_HISTORY_DAYS + " days", "Up to the last 120 days") && has("Watches and apps", "One of [^<]*", "All of them"), "pricing page: Free and Pro limits match the server");
    t([pr, vs].every(x => x.includes("$12.99 a month") && x.includes("$79.99 a year")) && vs.includes("with " + FREE_FOOD_PHOTOS_PER_DAY + " photo estimate a day. Up to " + PAID_FOOD_PHOTOS_PER_DAY + " with Pro"), "pricing and Bevel pages: prices and photo limits match"); }

  // 5. calorie rules: the words against the numbers fuel() really gives
  { const st = "2026-12-28", p = {name: "T", age: 30, sex: "m", weight: 200, heightIn: 70, goalWeight: 180, goal: "half", weekly: 15, longest: 6, days: [1, 3, 5, 6], longDay: 6, lifts: 2, pv: 4, start: st, built: st, raceDate: HP.addDays(st, 7 * 14 - 1)}, pl = HP.buildPlan(p, st);
    const w = perWeek => Object.fromEntries(Array.from({length: 70}, (_, i) => [HP.addDays(st, i - 7), 200 - perWeek * i / 7]));
    const rest = pl.weeks[2].days.find(d => !d.sessions.length).date, def = x => HP.fuel(pl, w(x), [], rest).deficit;
    t(def(0) > 400 && def(3) < 400, "weight stalls: the deficit grows; losing too fast: it shrinks (" + def(0) + ", " + def(3) + ")");
    const w8 = pl.weeks[7].days.find(d => !d.sessions.length).date; t(HP.fuel(pl, w(1), [], w8).deficit === 0, "every 8th week is a maintenance week");
    t(/capped at 750 calories/.test(app) && /Math\.min\(750, d\)/.test(plan) && /never goes below 1,500/.test(app) && /Math\.min\(1500, maint\)/.test(plan), "safety limits: 750 and 1,500 are the plan's own numbers"); }
  none("a stalled weight is never said to trim the deficit", /trim the deficit if your weight stalls/gi);

  // 6. plan rules: lighter weeks every third or fourth, hard runs kept off the day after heavy legs
  { const st = "2026-12-28", gaps = new Set(), legs = s => s.type === "lift" && !/light/i.test(s.title) && !/full body [AB]\b/.test(s.title) && /lower|full body|legs/i.test(s.title), hard = s => s.type === "long" || (s.type === "workout" && !s.base), hits = [];
    for (const goal of ["5k", "10k", "half", "marathon"]) for (const weekly of [10, 25]) for (const days of [[1, 3, 6], [1, 3, 5, 6], [0, 1, 3, 5, 6]]) for (const lifts of [1, 2, 3]){
      const pl = HP.buildPlan({name: "T", age: 30, sex: "m", weight: 165, liftExp: "Regular", prDist: "10k", prSec: 3000, goal, weekly, longest: Math.max(3, weekly / 3), days, longDay: 6, lifts, pv: 4, start: st, built: st, raceDate: HP.addDays(st, 7 * 14 - 1)}, st);
      const lt = pl.weeks.map((x, i) => /lighter/i.test(x.phase) ? i : -1).filter(i => i >= 0); lt.slice(1).forEach((x, i) => gaps.add(x - lt[i]));
      const all = pl.weeks.flatMap(x => x.days); all.forEach((d, i) => { if (d.sessions.some(legs) && all[i + 1] && all[i + 1].sessions.some(hard)) hits.push(goal + " " + days.length + " days " + d.date); }); }
    t([...gaps].length > 0 && [...gaps].every(x => x === 3 || x === 4), "running plans: an easier week every third or fourth week", [...gaps].join(", "));
    t(!hits.length, "running plans: no hard run the day after heavy legs", hits.slice(0, 5)); }
  none("no older plan rule wording", /easier week every fourth week|never schedules one there|Hard runs are never planned/gi);

  // 7. free for life is for everyone who joins before Jan 1 (Boss, Dec 28); only the founding number stops at 100
  none("free for life is never only the first 100, and no count of spots", /for the first 100|first 100 (members|people|athletes)[^.]{0,60}free|only 100 ever|spots? left(?! on)|if you joined before Jan 1, you're a Founding/gi);

  // 8. What's new: nothing older than about two weeks, and nothing newer than its own release id
  { const ids = [...app.slice(app.indexOf("const NEWS = ["), app.indexOf("\n];", app.indexOf("const NEWS = ["))).matchAll(/"(\d{4}-\d\d-\d\d)[\d.]*"\],?\s*$/gm)].map(m => m[1]), top = app.match(/const NEW_(?:ID|BASE) = "(\d{4}-\d\d-\d\d)/)[1];
    const old = ids.filter(d => d < HP.addDays(top, -16)); t(ids.length > 0 && !old.length && ids.every(d => d <= top), "What's new holds " + ids.length + " entries, none older than about two weeks", old); }
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href){
  let bad = 0; for (const r of checkPromises()){ console.log((r.bad.length ? "FAIL " : "ok   ") + r.name + (r.bad.length ? "\n     " + r.bad.slice(0, 25).join("\n     ") : "")); if (r.bad.length) bad++; }
  console.log(bad ? bad + " promise check(s) failed" : "promises: every checked line matches the code");
  process.exit(bad ? 1 : 0);
}
