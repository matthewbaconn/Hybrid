// Every member notification looks the same way (Dec 21, 2026, Matthew: "I want to make sure all notifications look nice, smooth,
// and aesthetic. Maybe like Whoop and Oura and Runna combined" and "all of them actually have landing pages that match what they
// are saying"). He picked the WHOOP style: "Full body · 62 min" / "Logged. Easy 8.5 mi tomorrow."
// Pure, no server, no member data. Builds each push from made-up plans and workouts and checks:
//   - title at most 34 characters, body at most 90, one line each, nothing cut off mid-word, ends in . or ?
//   - no emoji, no "Tap to", no internal words ("check: ok", verdict codes, undefined, NaN)
//   - each link opens a real screen (a tab, #go=<screen>, #checkin or a workout's #recap=<id>), and the one it talks about
//   - the fixed-text pushes in api/worker.js follow the same rules
// Run: node tests/notif_copy.mjs
import { nightCopy, lateCopy, noneCopy, todayOf } from "../api/morning.mjs";
import fs from "node:fs"; import path from "node:path"; import {fileURLToPath} from "node:url";
import "../units.js";
import "../plan.js";
import { workoutPush, nextLine, loggedCopy, eveningCopy, day1Copy, recapCopy, foodCopy, foodAsk, bedCopy, pickupCopy, missedName, nextShort, dayPhrase, deviceOff, statsLine, shortName, workoutTitle, liftedOf, fit, tidy, TITLE_MAX, BODY_MAX } from "../api/member_push.mjs";
import { weekSoFar, runBest, liftBest } from "../api/push_week.mjs";
import { socialPush } from "../api/community.mjs";
import { commentPush } from "../api/community_comments.mjs";
import { morePush } from "../api/community_more.mjs";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const HP = globalThis.HP;
let bad = 0; const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) bad++; };

const TABS = ["today", "plan", "activities", "recovery", "training", "food"];
const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
const ASK = JSON.parse(html.match(/const ASK_SCREENS = (\[[^\]]+\])/)[1]);
const GO_EXTRA = [...html.matchAll(/g\[1\] === "([a-z-]+)"/g)].map(m => m[1]);   // screens a link may open that the coach may not (Friends)
const linkOk = u => { const h = String(u || "").replace(/^\.\/(\?[^#]*)?/, ""); const m = /^#(go=([a-z-]+)|recap=[A-Za-z0-9%_-]+|post=[a-f0-9]{24}|club=[a-f0-9]{16}|shared=[a-f0-9]{24}|checkin|([a-z]+))$/.exec(h);
  return !!m && (m[2] ? ASK.includes(m[2]) || GO_EXTRA.includes(m[2]) : m[3] ? TABS.includes(m[3]) : true); };
const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
function look(name, m){
  if (!m){ ok(false, name + ": nothing built"); return; }
  const t = String(m.title || ""), b = String(m.body || "");
  const fails = [];
  if (!t || t.length > TITLE_MAX) fails.push("title " + t.length + " chars");
  if (b.length > BODY_MAX) fails.push("body " + b.length + " chars");
  if (/\n/.test(t + b)) fails.push("line break");
  if (EMOJI.test(t + b)) fails.push("emoji");
  if (/\btap to\b/i.test(b)) fails.push("'Tap to'");
  if (/check:|verdict|undefined|null\b|NaN|\{|\}/i.test(t + b)) fails.push("internal words");
  if (b && !/[.?]$/.test(b) && !/^\u201c.+\u201d$/.test(b)) fails.push("body doesn't end a sentence");   // a friend's own words, in quotes, end however they ended them
  if (m.url !== undefined && !linkOk(m.url)) fails.push("link " + m.url);
  ok(!fails.length, name + ": " + t + "  |  " + b + (m.url ? "  -> " + m.url : "") + (fails.length ? "  [" + fails.join(", ") + "]" : ""));
}

// a half-marathon plan, a HYROX plan and a lifting plan, three weeks in
const day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const T = day(0), start = HP.addDays(HP.mondayOf(T), -14);
const base = {name: "Christopher", start, weight: 178, goalWeight: 172, days: [0, 1, 2, 3, 4, 5, 6], longDay: 6, age: 30, sex: "m", heightIn: 70};
const plans = {
  half: HP.applyAuto(HP.buildPlan({...base, goal: "half", raceDate: day(70), goalSec: 6240, weekly: 20, longest: 8, prDist: "10k", prSec: 2910, lifts: 3, liftExp: "Some"}, T), [], T),
  hyrox: HP.buildPlan({...base, goal: "hyrox", raceDate: day(80), weekly: 15, longest: 6, easyPace: 600, lifts: 2, liftExp: "Some"}, T),
  lift: HP.buildPlan({...base, goal: "everyday", bodyGoal: "lose", fitLevel: "some", cardio: "walk", lifts: 3, liftExp: "Some"}, T)
};

// 0. What other people did (Dec 21): requests, kudos and clubs, with a short name and the longest name allowed
for (const [w, nm] of [["short", "Maya"], ["longest", "Maximilianalexander Featherstonehaugh"]]){
  look("friend request, " + w, socialPush("request", {names: [nm], ref: "x"}));
  look("request accepted, " + w, socialPush("accepted", {names: [nm], ref: "x"}));
  look("one kudos, " + w, socialPush("kudos", {names: [nm], what: "100.2 km strength workout", ref: "x", sid: "a".repeat(24)}));
  look("five kudos, " + w, socialPush("kudos", {names: [nm, nm, nm, nm, nm], what: "10.2 mi run", ref: "x", sid: "a".repeat(24)}));
  for (const type of ["run", "bike", "swim", "lift", "other"]){ const c = {kind: "comment", name: nm, text: "Strong finish on that last hill, I could never hold that pace for so long. See you Sunday for the easy one?"}, X = xs => commentPush({sid: "0".repeat(24), type, xs});
    look("one comment, " + type + ", " + w, X([c])); look("comments, " + type + ", " + w, X([c, c])); look("a dozen comments, " + type + ", " + w, X(Array.from({length: 12}, (_, i) => ({...c, name: String.fromCharCode(65 + i) + nm})))); look("a reply, " + type + ", " + w, X([{...c, kind: "reply"}])); }
  look("joined your club, " + w, socialPush("club", {names: [nm], club: "Sunday Long Run Club of Dayton", members: 212, ref: "b".repeat(16)}));
  for (const kind of ["easy", "long", "workout", "run", "lift", "bike", "swim", "other"]) for (const k of ["train", "trainyes", "trainno"]) look(k + " " + kind + ", " + w, morePush(k, {name: nm, kind, date: "2026-12-23", time: "10:30", ref: "x", id: "b".repeat(16)}));   // a Wednesday: the longest day name
  look("cheer, " + w, morePush("cheer", {name: nm, race: "Rock and Roll Running Series San Francisco Half Marathon 2027", days: 187, ref: "x"}));
  look("joined from your link, " + w, morePush("joined", {name: nm, ref: "x"}));
  look("meetup tomorrow, " + w, morePush("meet", {club: "Sunday Long Run Club of Dayton Ohio USA", time: "10:30", ref: "x", id: "b".repeat(16)}));
  look("meetup off, " + w, morePush("skip", {club: "Sunday Long Run Club of Dayton Ohio USA", date: "2026-12-23", ref: "x", id: "b".repeat(16)}));
}

// 1. The workout push right after a sync (the one Matthew found too long)
const lift = {id: "a1b2c3d4e5", type: "lift", name: "Strength", mi: 0, minutes: 62};
const wp = workoutPush({act: lift, sessionTitle: "Strength · Full body", verdict: "unknown", next: "Easy 8.5 mi run tomorrow.", units: "imperial"});
ok(wp.title === "Full body · 62 min" && wp.body === "Logged. Easy 8.5 mi run tomorrow.", "his example: Full body · 62 min / Logged. Easy 8.5 mi run tomorrow.");
ok(wp.url === "./#recap=a1b2c3d4e5" && wp.tag === "run-a1b2c3d4e5", "the workout push opens that workout's recap");
look("workout, lift", wp);
const run = {id: "r9", type: "run", name: "Morning Run", mi: 6.24, minutes: 52};
for (const [v, sess] of [["ok", "Easy run · 6 mi"], ["easy", "Tempo run · 6 mi"], ["hard", "Long run 10 mi"], ["unknown", null], ["extra", "Intervals · 6 × 800 m"]])
  for (const [pn, p] of Object.entries(plans)){
    const tm = HP.dayOf(p, HP.addDays(T, 1));
    look("workout, " + v + ", " + pn, workoutPush({act: run, sessionTitle: sess, verdict: v, next: nextLine(tm && tm.sessions, "imperial"), units: "imperial"}));
  }
look("workout, Strava (asks how it felt)", workoutPush({act: run, sessionTitle: "Easy run · 6 mi", verdict: "ok", askFeel: true, units: "imperial"}));
look("workout, metric", workoutPush({act: run, sessionTitle: "Easy run · 6 mi", verdict: "ok", next: "Rest day tomorrow.", units: "metric"}));
ok(/ · 10 km @5:11\/km$/.test(workoutPush({act: run, sessionTitle: "Easy run · 6 mi", verdict: "ok", units: "metric"}).title), "workout, metric: the distance in km");
look("workout, long watch name", workoutPush({act: {...run, name: "Afternoon Trail Run With The Saturday Group"}, verdict: "ok", next: "Strength session with upper body focus and accessory work tomorrow.", units: "imperial"}));
ok(shortName("Strength · upper body · light") === "Upper body" && shortName("Long run 10 mi") === "Long run" && shortName("Easy run · 3 mi") === "Easy run", "short names: Upper body, Long run, Easy run");

// 1b. The one main thing of each sport (Dec 29, Matthew: "let's have the pace there like @10:35/mile")
{
  const T1 = (plan, a, u = "imperial") => workoutPush({act: {id: "x", name: "Workout", ...a}, sessionTitle: plan, verdict: "ok", next: "Rest day tomorrow.", units: u});
  const is = (plan, a, want, u) => { const m = T1(plan, a, u); look("main number", m); ok(m.title === want, "  = " + want + (m.title === want ? "" : ", got " + m.title)); };
  const r10 = {type: "run", mi: 10, minutes: 106, secs: 6350}, pool = {type: "swim", source: "garmin", mi: .85, minutes: 34}, sx = {m: 1371.6, t: 2040, v: 1371.6 / 1680};
  is("Easy run · 10 mi", r10, "Easy run · 10 mi @10:35/mi");
  is("Easy run · 10 mi", r10, "Easy run · 16.1 km @6:35/km", "metric");
  is("Easy run · 10 mi", {...r10, secs: 9999}, "Easy run · 10 mi @10:36/mi");                         // seconds that don't belong to this workout
  is("Easy run · 3 mi", {type: "run", mi: 3, minutes: 0}, "Easy run · 3 mi");
  is("Easy run · 3 mi", {type: "run", mi: 0, minutes: 31}, "Easy run · 31 min");                       // a treadmill with no distance
  is("Easy run · 3 mi", {type: "run", mi: .3, minutes: 40}, "Easy run · 0.3 mi");                      // GPS lost: no false pace
  is("Marathon-pace run · 13 mi", {type: "run", mi: 13.1, minutes: 131}, "Marathon pace · 13.1 mi @10:00/mi");
  is("6 × 800 m at race effort", {type: "run", mi: 6, minutes: 54}, "Race-effort reps · 6 mi @9:00/mi");
  is("Afternoon Trail Run With The Group", {type: "run", name: "Afternoon Trail Run With The Group", mi: 6.2, minutes: 62}, "Run · 6.2 mi @10:00/mi");
  is("Endurance ride with spin-ups · 1 h 20 min", {type: "bike", mi: 22, minutes: 76}, "Endurance ride · 22 mi @17.4 mph");
  is("Easy ride · 40 min", {type: "bike", mi: 22, minutes: 76}, "Easy ride · 35.4 km @28 km/h", "metric");
  is("Easy ride · 40 min", {type: "bike", mi: 0, minutes: 40}, "Easy ride · 40 min");
  is("Technique swim · 1500 yd", {...pool, swim_x: sx}, "Technique · 1,500 yd @1:52/100 yd");         // 34 min in the pool, 28 of them swimming
  is("Technique swim · 1500 yd", {...pool, swim_x: {m: 1371.6, t: 2040, laps: 6}}, "Technique swim · 1,500 yd");   // rest unknown: no pace
  is("Strength · Full body", {type: "lift", mi: 0, minutes: 62, lifted: liftedOf([{weight: 185, reps: 5, sets: 5}, {weight: 100, reps: 10, sets: 4}])}, "Full body · 8,625 lb");
  is("Strength · Full body", {type: "lift", mi: 0, minutes: 62, lifted: {lb: 8625, sets: 9}}, "Full body · 3,912 kg", "metric");
  is("Strength · Full body", {type: "lift", mi: 0, minutes: 62, lifted: liftedOf([{weight: null, reps: 10, sets: 9}, {weight: null, reps: 12, sets: 9}])}, "Full body · 18 sets");
  is("Strength · Full body", {type: "lift", mi: 0, minutes: 62, lifted: liftedOf([])}, "Full body · 62 min");
  is("Strength · Full body", {type: "lift", mi: 0, minutes: 62, lifted: liftedOf([{weight: 100, reps: null, sets: null}])}, "Full body · 62 min");   // half a log is no total
  is("HYROX", {type: "lift", name: "HYROX", mi: 0, minutes: 73, secs: 4360}, "HYROX · 1:12:40");
  is("HYROX intervals · 8 rounds", {type: "other", mi: 0, minutes: 48}, "HYROX intervals · 48 min");
  is("HYROX strength", {type: "lift", mi: 0, minutes: 45, lifted: {lb: 9000, sets: 12}}, "HYROX strength · 9,000 lb");
  is("Brisk walk · 25 min", {type: "other", name: "Walking", sport: "WALKING", mi: 2.1, minutes: 38}, "Brisk walk · 2.1 mi · 38 min");
  is("Triathlon", {type: "other", name: "Triathlon", sport: "MULTI_SPORT", mi: 32, minutes: 161}, "Triathlon · 2 h 41 min");
  is("Yoga", {type: "other", name: "Yoga", mi: 0, minutes: 45}, "Yoga · 45 min");
  // every workout any plan can hold, with the longest numbers it could carry: the pace is never cut off and no name is cut mid-word
  const names = new Set(); for (const goal of ["5k", "half", "marathon", "hyrox", "tri_olympic", "swim", "bike", "everyday"]) HP.buildPlan({...base, goal, raceDate: day(110), weekly: 25, longest: 9, easyPace: 600, lifts: 3, liftExp: "Some", fitLevel: "some", cardio: "mix"}, T).weeks.forEach(w => w.days.forEach(d => d.sessions.forEach(s => names.add(s.type + "|" + s.title))));
  const KIND = {bike: "bike", swim: "swim", lift: "lift", hyrox: "other", cardio: "other", walk: "other"}, cut = [];
  for (const x of names) for (const u of ["imperial", "metric"]){ const [ty, title] = x.split("|"), type = KIND[ty] || "run", far = {run: [18.6, 230], bike: [112.4, 400], swim: [2.4, 95]}[type] || [0, 89];
    const m = T1(title, {type, mi: far[0], minutes: far[1], source: "manual"}, u); if (m.title.length > TITLE_MAX || (far[0] && !/@[\d:.]+( ?(mph|km\/h)|\/(mi|km|100 yd|100 m))$/.test(m.title)) || /×$/.test(m.title.split(" · ")[0])) cut.push(m.title); }
  ok(names.size > 40 && !cut.length, names.size + " planned workouts, longest numbers, both units: nothing cut off" + (cut.length ? ": " + cut.join(" / ") : ""));
  ok(loggedCopy({id: "x", type: "lift", minutes: 50, lifted: {lb: 8625, sets: 9}}, {type: "lift", title: "Strength · Full body"}, T, T, "imperial").body === "Checked off from your watch.", "weights already in: not asked for again");
}

// 2. Checked off by the server
for (const [pn, p] of Object.entries(plans)){
  const s = (HP.dayOf(p, T) || {sessions: []}).sessions[0] || {type: "easy", title: "Easy run · 3 mi"};
  look("logged, " + pn, loggedCopy({...run, type: s.type === "lift" ? "lift" : "run"}, s, T, T, "imperial"));
  look("logged yesterday, " + pn, loggedCopy(run, s, HP.addDays(T, -1), T, "imperial"));
  const d1 = day1Copy({...p, profile: {...p.profile, built: T, startOn: null}}, [], T, new Set(), {run_time: "18:00", units_pref: "imperial"}, T);
  if (d1){ look("Day 1, " + pn, d1); ok(/^Day 1 at 6:00 PM$/.test(d1.title) && d1.url === "./#today", "Day 1, " + pn + ": the time they picked, opens Today", d1); }
  ok(loggedCopy(run, s, T, T).url === "./#recap=r9", "logged, " + pn + ": opens that workout's recap");
}

// 3. Evening reminder, Sunday recap, lunch, stats, weekly, next-day lines
for (const [pn, p] of Object.entries(plans)){
  look("evening, " + pn, eveningCopy(p, [], T, new Set(), "imperial") || {title: "Nothing open", body: "Nothing open.", url: "./#today"});
  const sun = HP.addDays(HP.mondayOf(T), 6);
  const rc = recapCopy(p, [], sun, new Set(), "imperial"); if (rc) { look("Sunday recap, " + pn, rc); ok(rc.url === "./#plan", "Sunday recap, " + pn + ": opens Plan, where next week is"); }
  for (const units of ["imperial", "metric"]) for (const w of p.weeks) for (const d of w.days){ const e = eveningCopy(p, [], d.date, new Set(), units), b = bedCopy({sessions: d.sessions, avg: 6.4, today: T, units}), m = missedName(p, [], d.date, HP.addDays(d.date, 1), new Set(), units), f = foodCopy({sessions: d.sessions, cal: 12900, rest: 2450, lastLog: HP.addDays(T, -1), today: T, units});
    for (const [n, x] of [["evening", e], ["bed", b], ["food", f]]) if (x && (x.title.length > 34 || x.body.length > 90 || !/\.$/.test(x.body) || !linkOk(x.url) || /undefined|NaN|null|  /.test(x.title + x.body))) look(n + ", " + pn + " " + d.date, x), ok(false, n + " reads badly");
    if (m && ("Yesterday's " + m + " is open: move it or skip it.").length > 90 || d.sessions.some(x => x.type === "race") && (e || m)) ok(false, "missed or race day reads badly: " + d.date + " " + m);
    if (units === "imperial" && w === p.weeks[1]){ if (b) look("bed, " + pn + " " + d.date, b); if (e) look("evening, " + pn + " " + d.date, e); look("food, " + pn + " " + d.date, f); }
    if (!d.sessions.some(x => HP.isHard(x) || x.type === "race") && b) ok(false, "bedtime before an easy day: " + d.date); }
  const gone = HP.addDays(T, -7), pk = pickupCopy(p, [{date: gone, type: "run", mi: 3, minutes: 30}], T, new Set(), "imperial"); if (pk) look("pick up from here, " + pn, pk);
  ok(!pickupCopy(p, [{date: HP.addDays(T, -3), type: "run"}], T, new Set(), "imperial") && !pickupCopy(p, [{date: HP.addDays(T, -10), type: "run"}], T, new Set(), "imperial") && !pickupCopy(p, [], T, new Set(), "imperial"), "pick up from here, " + pn + ": only after 7 to 9 quiet days, and only for someone who trained before");
}
look("lunch", foodAsk({today: T}));
const A = (date, minutes) => ({date, type: "run", minutes});
const wed = HP.addDays(HP.mondayOf(T), 9);
ok(statsLine([A(HP.addDays(wed, -9), 40), A(HP.addDays(wed, -7), 40), A(HP.addDays(wed, -2), 50), A(wed, 50)], wed).pct === 25, "training up 25%, said in the Sunday recap");

// 4. The morning check-in (Dec 28, api/morning.mjs): every kind of day over ten weeks, good to low readiness, changed or not, long name
const remake = q => q.goal === "half" ? HP.applyAuto(HP.buildPlan(q, T), [], T) : HP.buildPlan(q, T);
for (const [pn, p0] of Object.entries(plans)) for (const units of ["imperial", "metric"]) for (let k = 0; k < 70; k++){
  const date = HP.addDays(T, k), d = HP.dayOf(p0, date); if (!d) continue;
  const quietLook = (n, m) => { const l = [m.title.length <= 34, m.body.length <= 90, /\.$|\?$/.test(m.body), !/undefined|NaN|null|\.\.|  /.test(m.title + m.body), linkOk(m.url)]; if (l.includes(false)) look(n, m), ok(false, n + " reads badly: " + m.title + " | " + m.body); };
  for (const [score, level, hours] of [[88, 0, 7.8], [61, 1, 5.83], [38, 2, 4.6]]) for (const free of [false, true]) for (const name of ["Christopher", ""]){
    const r = {score, level}, x = free ? null : HP.autoEase(p0, {date, r, isOpen: () => true, build: remake}), plan = x ? remake(x.profile) : p0;
    const m = nightCopy({name, r, hours, t: todayOf(plan, date, () => false), eased: !!x, easier: free && HP.easeList(p0, date, level, () => true).length > 0, date, seed: "s" + k, units});
    quietLook("morning, " + pn + " " + date + " level " + level, m);
    if (!/ · \d+$/.test(m.title)) ok(false, "the score stays on the title: " + m.title);
    if (/eased|lighter now/i.test(m.body) !== (!!x && x.kind === "ease")) ok(false, "says eased only when it was: " + m.body);
    // "was ..." is the workout they'd have seen today, also when the plan had already been changed for another reason
    const was = (m.body.match(/\(was (.+)\)\.$/) || [])[1]; if (was && !HP.dayOf(p0, date).sessions.some(s => dayPhrase([s], units) === was)) ok(false, "was: names a workout today never had: " + m.body);
    if (k < 7 && units === "imperial" && name) look("morning, " + pn + " +" + k + " level " + level + (free ? " free" : ""), m);
  }
  const t = todayOf(p0, date, () => false); if (!t.still.length) continue;
  for (const src of ["garmin", "oura", "whoop", "apple"]) quietLook("morning late", lateCopy({t, src, date, units}));
  quietLook("morning, no tracker", noneCopy({t, date, units}));
}
for (const [lbl, t, lvl] of [["breathe", {high_s: 50 * 60, avg: 45, qualifier: "stressful"}, 0], ["hours", {high_s: 100 * 60, avg: 60, qualifier: "stressful"}, 1], ["very", {high_s: 150 * 60, avg: 70, qualifier: "very_stressful"}, 1], ["rest", {high_s: 150 * 60, avg: 70, qualifier: "very_stressful"}, 2]])
  look("stress, " + lbl, {...HP.stressNudge(t, 30, lvl), url: "./#recovery"});

// 5. The fixed-text pushes in api/worker.js
const w = fs.readFileSync(path.join(ROOT, "api/worker.js"), "utf8");
for (const m of w.matchAll(/\{title: "([^"]+)", body: "([^"]+)", tag: "([^"]+)", url: "([^"]+)"\}/g)) look("worker: " + m[3], {title: m[1], body: m[2], url: m[4]});
ok(!/url: "\.\/#set-watch"/.test(w), "no link to #set-watch (not a tab: it opened Today); Devices is #go=set-watch");
ok(/title: "Garmin stopped syncing", [^}]*url: "\.\/#go=set-watch"/.test(w) && /title: "Reconnect Strava", [^}]*url: "\.\/#go=set-watch"/.test(w), "Garmin and Strava sync problems open Devices");
for (const id of ["oura", "whoop"]){ const m = deviceOff(id); look("device link off, " + id, m); ok(m.url === "./#go=set-watch", id + ": opens Devices, where it's linked again"); }
ok(deviceOff("wahoo") === null, "no notice for a device that isn't Oura or WHOOP");
ok(/workoutPush\(\{act: a0/.test(w) && !/title: rv\.title \+ ": " \+ rv\.headline/.test(w), "the post-workout push is the short one, not the AI review");
// the iPhone's own reminders
for (const m of html.matchAll(/\{id: 10[12], title: "([^"]+)", body: "([^"]+)", extra: \{url: "([^"]+)"\}/g)) look("iPhone reminder", {title: m[1], body: m[2], url: m[3]});
ok(/localNotificationActionPerformed/.test(html), "tapping an iPhone reminder opens its screen");
// the safety net
ok(fit("One two three four five", 12) === "One two" && fit("a\nb", 10) === "a b", "fit trims at a word and keeps one line");
ok(workoutTitle("Strength · Full body", {type: "lift", minutes: 61.6}) === "Full body · 62 min", "lift title uses minutes");

console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
