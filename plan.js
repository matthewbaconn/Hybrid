/* Hybrid plan logic, shared by the app (index.html) and the server (api/worker.js).
   Plan builder, paces, run feedback and calorie rules. No DOM, no network. */
(function(root){
"use strict";
const pad = n => String(n).padStart(2, "0");
const isoLocal = d => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
const parseD = s => { const [y, m, d] = s.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d)); };
const addDays = (s, n) => { const d = parseD(s); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const daysBetween = (a, b) => Math.round((parseD(b) - parseD(a)) / 864e5);
const dow = s => (parseD(s).getUTCDay() + 6) % 7;            // 0 = Monday
const mondayOf = s => addDays(s, -dow(s));
const DAYS = ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"];
const DAYF = ["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"];
const MON = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
const fmtD = s => { const d = parseD(s); return MON[d.getUTCMonth()] + " " + d.getUTCDate(); };
// A server time (UTC, "2026-11-18T01:30:00.000Z") as the calendar day on this device; a plain "YYYY-MM-DD" stays as it is.
// Nov 17: the Members screen cut UTC times at the date, so an evening sign-up in Florida showed as the next day.
const localDay = s => !s ? null : /T/.test(s) ? isoLocal(new Date(s)) : String(s).slice(0, 10);
// The member's last active day: the newest of when the app last saw them and their last logged day (never a future day).
const lastActiveDay = (m, today) => [localDay(m.last_seen), m.last_day && m.last_day <= today ? m.last_day : null]
  .filter(Boolean).sort().pop() || null;
const r5 = x => Math.round(x / 5) * 5;
const half = x => Math.round(x * 2) / 2;
const fmtPace = s => { s = Math.round(Number(s)); if (!isFinite(s) || s <= 0 || s >= 3600) return "–:––"; return Math.floor(s / 60) + ":" + pad(s % 60); };   // no NaN:NaN, 0:00 or 999:59 on a bad or missing distance
const fmtTime = s => { s = Math.round(s); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return h ? h + ":" + pad(m) + ":" + pad(x) : m + ":" + pad(x); };
// "2410" -> "24:10", "14500" -> "1:45:00": colons fill in from the right (seconds, minutes, hours)
const fmtDigits = v => { const d = String(v).replace(/\D/g, "").replace(/^0+(?=\d{3})/, "").slice(0, 6); if (d.length <= 2) return d;
  const sec = d.slice(-2), rest = d.slice(0, -2); return rest.length <= 2 ? rest + ":" + sec : rest.slice(0, -2) + ":" + rest.slice(-2) + ":" + sec; };
const parseTime = t => { if (!t) return null; t = String(t).trim(); if (/^\d+$/.test(t)) t = fmtDigits(t); const p = t.split(/[:.]/).map(x => x.trim()); if (p.some(x => !/^\d+$/.test(x))) return null;
  const n = p.map(Number); if (n.length === 2) return n[0] * 60 + n[1]; if (n.length === 3) return n[0] * 3600 + n[1] * 60 + n[2]; return null; };
const comma = n => Math.round(n).toLocaleString("en-US");


/* ============ plan builder (rule-based) ============ */
const RACES = { "5k": {name:"5K", mi:3.107}, "10k": {name:"10K", mi:6.214}, "half": {name:"Half marathon", mi:13.109}, "marathon": {name:"Marathon", mi:26.219},
  "50k": {name:"50K trail / ultra", mi:31.07}, "fitness": {name:"General fitness", mi:null},
  // multisport and single-sport goals (built by buildMulti)
  "hyrox": {name:"HYROX", kind:"hyrox", mi:4.97, hours:[4, 8]},
  "tri_sprint": {name:"Sprint triathlon", kind:"tri", swimYd:820, bikeMi:12.4, mi:3.1, hours:[4, 7]},
  "tri_olympic": {name:"Olympic triathlon", kind:"tri", swimYd:1640, bikeMi:24.8, mi:6.2, hours:[5, 9]},
  "tri_half": {name:"Half-distance triathlon (70.3)", short:"70.3", kind:"tri", swimYd:2112, bikeMi:56, mi:13.1, hours:[6, 12]},
  "tri_full": {name:"Full-distance triathlon (140.6)", short:"140.6", kind:"tri", swimYd:4224, bikeMi:112, mi:26.2, hours:[7, 15]},
  "swim": {name:"Swim event", kind:"swim", mi:0, hours:[2.5, 6]},
  "bike": {name:"Cycling event", kind:"bike", mi:0, hours:[3, 10]},
  // everyday fitness: strength + cardio, no race (lose, maintain or gain weight)
  "everyday": {name:"Everyday fitness", kind:"fit", mi:0, hours:[1.5, 6]}
};
const BODY_GOAL = {lose: "lose weight", maintain: "maintain", gain: "gain weight"};
const SWIM_EVENTS = {"1500": ["1500 m / 1 mile swim", 1640], "5000": ["5K swim", 5468], "10000": ["10K swim", 10936]};
const BIKE_EVENTS = {"31": ["50K ride (31 mi)", 31], "62": ["Metric century (62 mi)", 62], "100": ["Century ride (100 mi)", 100]};
function raceName(p){
  const R = RACES[p.goal] || RACES.fitness;
  if (p.raceName) return p.raceName;
  if (p.goal === "swim") return (SWIM_EVENTS[p.swimEvent || "1500"] || SWIM_EVENTS["1500"])[0];
  if (p.goal === "bike") return (BIKE_EVENTS[p.bikeEvent || "62"] || BIKE_EVENTS["62"])[0];
  if (p.goal === "everyday") return "Get fitter" + (BODY_GOAL[p.bodyGoal] && p.bodyGoal !== "maintain" ? " · " + BODY_GOAL[p.bodyGoal] : "");
  return R.name;
}
const isMulti = goal => !!(RACES[goal] && RACES[goal].kind);
const LOWVOL_FROM = "2026-11-16";   // first week with the low-mileage run-day cap
// Plan version, stamped on a profile when its plan is built (p.pv). 2 (Nov 18): runners under 8 mi/week start at about
// what they run now (week 1 at most +20% or +2 mi), with shorter runs and walk breaks, instead of a flat 8-9 mi week.
// Plans built before keep their shape (members' check-offs are keyed to their sessions) until they rebuild.
const PLAN_V = 8;   // 3: run3. 4: NEW22 grid fixes. 5 (Build 13): shorter easy runs on 3- and 4-day plans. 6 (Build 13): NEW24, four plan fixes. 7: NEW25, HYROX leg days (hyroxLegs). 8: NEW26, a walk-run says how long its steps take.
// Shorter base for seasoned runners (Dec 8, 2026). A runner who gave a race time and already runs 20+ mi a week spends the
// first 15% of the build in base weeks (at least one) instead of 40%, so real workouts start in week 2 or 3, not week 4 or 5.
// Only weeks starting on or after SHORT_BASE_FROM follow it, so no week that has already started changes for anyone.
const SHORT_BASE_FROM = "2026-12-14";
const seasoned = p => !!(p && p.prDist && p.prSec && (p.weekly || 0) >= 20);
const baseShare = (p, ws) => seasoned(p) && ws >= SHORT_BASE_FROM ? .15 : .4;
const LONG_CAP = {"5k":9, "10k":11, "half":13, "marathon":20, "50k":22, "fitness":10};
const LONG_GOAL = {"5k":7, "10k":9, "half":12, "marathon":20, "50k":22, "fitness":7};   // longest run reached at peak
const PEAK = {"5k":[1.25,18,40], "10k":[1.3,22,45], "half":[1.35,28,50], "marathon":[1.4,35,55], "50k":[1.45,38,60], "fitness":[1.2,15,35]};
const TAPER = {"5k":[.65], "10k":[.65], "half":[.75,.55], "marathon":[.75,.6,.45], "50k":[.75,.6,.45], "fitness":[.7]};
const riegel = (t, d1, d2) => t * Math.pow(d2 / d1, 1.06);
// Dec 8: no 50K prediction is made, so a 50K plan with no goal time had goal pace NaN (its Sharpener showed "NaN"). Riegel from the marathon.
const predOf = (pred, goal) => pred[goal] != null ? pred[goal] : RACES[goal] && RACES[goal].mi && pred.marathon ? riegel(pred.marathon, 26.219, RACES[goal].mi) : NaN;
// Race times that would mean a pace faster than any human (Dec 2). The time box fills colons from the right, so a
// marathon typed "330" or "3:30" reads as 3 min 30 s (210 s), giving 1:08/mi easy runs. A time under 3:30/mi is read as
// hours:minutes when that gives a real pace, otherwise dropped; over 30:00/mi is dropped. Same for a typed easy pace.
const PACE_FAST = 210, PACE_SLOW = 1800;
const raceTime = (sec, mi) => { sec = Number(sec); if (!(sec > 0) || !(mi > 0)) return null; const ok = x => x / mi >= PACE_FAST && x / mi <= PACE_SLOW;
  return ok(sec) ? Math.round(sec) : sec / mi < PACE_FAST && ok(sec * 60) ? Math.round(sec * 60) : null; };
function cleanTimes(p){
  if (!p || typeof p !== "object") return p;
  const fix = {}, mi = k => RACES[k] && !RACES[k].kind ? RACES[k].mi : 0;
  if (p.goalSec && mi(p.goal)){ const t = raceTime(p.goalSec, mi(p.goal)); if (t !== p.goalSec) fix.goalSec = t; }
  if (p.prSec && mi(p.prDist)){ const t = raceTime(p.prSec, mi(p.prDist)); if (t !== p.prSec) fix.prSec = t; }
  if (p.easyPace != null && !(p.easyPace >= 240 && p.easyPace <= PACE_SLOW)) fix.easyPace = null;
  return Object.keys(fix).length ? {...p, ...fix} : p;
}

function fitnessFrom(p){
  // seconds per mile at each effort, from a recent race (Riegel) or a typical easy pace
  let base;
  if (p.prDist && p.prSec) base = {d: RACES[p.prDist].mi, t: p.prSec};
  // no race and no pace given (setup's "leave it blank", Nov 17): start from current miles, slower for lower mileage,
  // so a beginner's easy days really are easy; older profiles without a pace keep the 10:00 default unchanged
  else { const easy = p.easyPace || (p.paceUnknown ? (p.weekly == null || p.weekly < 10 ? 690 : p.weekly < 25 ? 630 : 570) : 600);
    base = {d: 26.219, t: (easy - 80) * 26.219}; }
  const T = d => riegel(base.t, base.d, d);
  const pred = {"5k": T(3.107), "10k": T(6.214), "half": T(13.109), "marathon": T(26.219)};
  const p5 = pred["5k"] / 3.107, p10 = pred["10k"] / 6.214, pH = pred.half / 13.109, pM = pred.marathon / 26.219;
  return {pred, pace: {E: [pM + 60, pM + 110], L: [pM + 45, pM + 100], M: pM, H: pH, T: (p10 + pH) / 2, I: p5 - 5, R: p5 - 25}};
}

const LIFTS = {
  lower: {title:"Strength · lower body", steps:["Back squat 4 × 5","Romanian deadlift 3 × 8","Walking lunge 3 × 10 / leg","Calf raise 3 × 15","Plank 3 × 45 s"]},
  upper: {title:"Strength · upper body", steps:["Bench press 4 × 6","Pull-ups 4 × max (leave 1–2 in the tank)","Overhead press 3 × 8","Dumbbell row 3 × 10","Curls + triceps 3 × 12"]},
  easyA: {title:"Strength · full body A", steps:["Goblet squat 3 × 10","Dumbbell bench press 3 × 10","Dumbbell row 3 × 10 / arm","Glute bridge 3 × 12","Plank 3 × 30 s"]},
  easyB: {title:"Strength · full body B", steps:["Dumbbell Romanian deadlift 3 × 10","Incline push-ups 3 × 10","Lat pulldown or band row 3 × 12","Reverse lunge 3 × 8 / leg","Dead bug 3 × 8 / side"]},
  full:  {title:"Strength · full body", steps:["Trap-bar deadlift 4 × 5","Push-ups 3 × 12","Goblet squat 3 × 10","Single-arm row 3 × 10","Side plank 3 × 30 s / side"]},
  dura:  {title:"Strength · running legs", steps:["Step-ups 3 × 8 / leg","Single-leg RDL 3 × 8 / leg","Bulgarian split squat 3 × 8 / leg","Hip thrust 3 × 10","Copenhagen plank 3 × 20 s / side"]},
  size:  {title:"Strength · upper size", steps:["Incline dumbbell press 4 × 10","Lat pulldown 4 × 10","Lateral raise 3 × 15","Cable row 3 × 12","Arms superset 3 × 12"]}
};
const LIFT_SETS = {1:["full"], 2:["lower","upper"], 3:["lower","upper","full"], 4:["lower","upper","dura","size"]};

function pace(P, k){ return k === "E" || k === "L" ? fmtPace(P[k][0]) + "–" + fmtPace(P[k][1]) : fmtPace(P[k] - 5) + "–" + fmtPace(P[k] + 5); }
const PNAME = {E:"easy", L:"easy", M:"marathon pace", H:"half pace", T:"threshold", I:"interval", R:"fast", G:"goal pace"};

function workoutFor(goal, phase, i, P){
  // work is in miles; reps measured in metres
  const lib = {
    base: [
      {name:"Hill sprints", k:"E", work:0, steps:[["Easy", null, "E"], ["8 × 15 s hill sprints, walk back down", null, null]]},
      {name:"Progression run", k:"T", work:1.5, steps:[["Easy", null, "E"], ["Last 1.5 mi steady", null, "T", 15]]},
      {name:"Fartlek", k:"I", work:1.5, steps:[["Easy", null, "E"], ["8 × 1 min quick / 1 min easy", null, "I"]]}
    ],
    "5k":    [{name:"800s", reps:6, m:800, k:"I", rest:"400 m jog"}, {name:"Mile repeats", reps:3, m:1609, k:"T", rest:"1 min jog"}, {name:"1K repeats", reps:5, m:1000, k:"I", rest:"2 min jog"}, {name:"400s", reps:10, m:400, k:"R", rest:"200 m jog"}],
    "10k":   [{name:"1K repeats", reps:5, m:1000, k:"I", rest:"2 min jog"}, {name:"Threshold miles", reps:4, m:1609, k:"T", rest:"1 min jog"}, {name:"2K repeats", reps:3, m:2000, k:"I", rest:"3 min jog"}, {name:"Tempo", cont:4, k:"T"}],
    "half":  [{name:"Threshold 2s", reps:3, m:3218, k:"T", rest:"2 min jog"}, {name:"Tempo", cont:5, k:"T"}, {name:"Mile repeats", reps:5, m:1609, k:"T", rest:"1 min jog"}, {name:"Half-pace run", cont:6, k:"H"}],
    "marathon": [{name:"Threshold 3s", reps:2, m:4828, k:"T", rest:"3 min jog"}, {name:"Marathon-pace run", cont:7, k:"M"}, {name:"Mile repeats", reps:5, m:1609, k:"T", rest:"1 min jog"}, {name:"Marathon-pace run", cont:9, k:"M"}],
    "50k": [{name:"Hill repeats", reps:6, m:400, k:"I", rest:"jog back down"}, {name:"Tempo", cont:5, k:"T"}, {name:"Marathon-pace run", cont:7, k:"M"}, {name:"Threshold 2s", reps:3, m:3218, k:"T", rest:"2 min jog"}],
    "fitness": [{name:"Tempo", cont:3, k:"T"}, {name:"Fartlek", reps:8, m:400, k:"I", rest:"1 min easy"}, {name:"Mile repeats", reps:3, m:1609, k:"T", rest:"2 min jog"}]
  };
  if (phase === "Base"){ const w = lib.base[i % lib.base.length]; return {kind:"base", ...w}; }
  const L = lib[goal]; let w = {...L[i % L.length]};
  if (phase === "Taper") w = w.cont ? {...w, cont: Math.max(2, Math.round(w.cont * .5))} : {...w, reps: Math.max(2, Math.round(w.reps * .6))};
  if (phase === "Peak" && w.reps) w.reps += 1;
  return w;
}

/* Dec 21 audit: 6 members' saved profiles had no run days (days: []), so their running plans had no runs at all, week after
   week. A plan never builds from an empty day list: it gets run days from what they told us (short days, long-run day, current
   miles), spread through the week. Not gated: those plans had nothing to keep. */
function daysFallback(p){
  if (!p || typeof p !== "object" || !RUN_GOALS.includes(p.goal)) return p;   // running plans only: other plans have their own day rules
  const ok = (Array.isArray(p.days) ? p.days : []).map(Number).filter(d => Number.isInteger(d) && d >= 0 && d <= 6);
  if (ok.length) return p;
  const w = +p.weekly || 0, n = w >= 40 ? 6 : w >= 25 ? 5 : w >= 10 ? 4 : 3, gap = (a, b) => Math.min(Math.abs(a - b), 7 - Math.abs(a - b));
  const out = [], lift = new Set((Array.isArray(p.liftDays) ? p.liftDays : []).map(Number));
  const long = Number.isInteger(+p.longDay) && +p.longDay >= 0 && +p.longDay <= 6 ? +p.longDay : 6; out.push(long);
  // keep one day free of everything: the day before the long run if nothing is on it, else another day without a lift
  const freeD = [(long + 6) % 7, 0, 1, 2, 3, 4, 5, 6].find(d => d !== long && !lift.has(d));
  (Array.isArray(p.shortDays) ? p.shortDays : []).forEach(x => { const d = +(x && x.d); if (Number.isInteger(d) && d >= 0 && d <= 6 && !out.includes(d) && out.length < Math.max(n, 3)) out.push(d); });
  while (out.length < n){ const c = [0, 1, 2, 3, 4, 5, 6].filter(d => !out.includes(d) && d !== freeD); if (!c.length) break; c.sort((a, b) => Math.min(...out.map(x => gap(x, b))) - Math.min(...out.map(x => gap(x, a))) || a - b); out.push(c[0]); }
  return {...p, days: out.sort((a, b) => a - b), longDay: long};
}
/* What's next (Jan 1, 2027): a member picks their next plan before this one ends. It waits in profile.next = {start, set, off} (what
   changes, what goes away, the added workouts that became weekly) and takes over by itself on its first day, here, so the app, the watch and the
   coach all turn on the same day; the server then saves it (api/next_plan.mjs). Added workouts, busy days, time off and races come from the
   plan as it is that day, so one added after the pick isn't lost. Needs the member's own date: without one nothing turns. */
const DATED_KEPT = {adds: x => x.date, busy: x => x.date || x, pauses: x => x.to, events: x => x.date};
const keepFrom = (list, k, from) => (Array.isArray(list) ? list : []).filter(x => x && DATED_KEPT[k](x) >= from);
function turnPlan(p, today){
  const n = p && p.next; if (!n || typeof n !== "object" || !/^\d{4}-\d{2}-\d{2}$/.test(n.start || "") || !today || today < n.start) return p;
  const drop = Array.isArray(n.drop) ? n.drop : [], set = n.set && typeof n.set === "object" ? n.set : {}, q = {...p, ...set}; (Array.isArray(n.off) ? n.off : []).forEach(k => delete q[k]); delete q.next;
  for (const k in DATED_KEPT){ if (k in set) continue; const l = keepFrom(p[k], k, n.start).filter(x => k !== "adds" || !drop.includes(addKey(x))); if (l.length) q[k] = l; else delete q[k]; }
  return q;
}
function buildPlan(p, today){
  p = turnPlan(p, today);
  const was = NEW21, was2 = NEW22, was4 = NEW24, was5 = NEW25, was6 = NEW26; NEW21 = !(p && /^\d{4}-\d{2}-\d{2}$/.test(p.built || "") && p.built < SAFE21); NEW22 = NEW21 && !!p && (+p.pv || 1) >= 4; NEW24 = NEW22 && +p.pv >= 6; NEW25 = NEW24 && +p.pv >= 7; NEW26 = NEW25 && +p.pv >= 8;
  try { return buildPlan0(p, today); } finally { NEW21 = was; NEW22 = was2; NEW24 = was4; NEW25 = was5; NEW26 = was6; }
}
function buildPlan0(p, today){
  p = daysFallback(p);
  today = today || isoLocal(new Date());
  p = cleanTimes(p);
  // no long day saved (running is optional, Dec 7): the usual weekend default. A saved long day is never changed.
  if (p && p.longDay == null && Array.isArray(p.days) && p.days.length) p = {...p, longDay: p.days.includes(6) ? 6 : p.days.includes(5) ? 5 : Math.max(...p.days)};
  if (isMulti(p.goal)) return finishPlan(applyClasses(varyPlan(fillGap(buildMulti(p, today), p, today), p), p));   // fillGap: Dec 11
  if (v3On(p)) return finishPlan(applyClasses(fillGap(buildRun3(p, today), p, today), p));   // plan engine v3 (Dec 10)
  const goal = p.goal, fit = fitnessFrom(p), P = {...fit.pace};
  const goalSec = p.goal !== "fitness" && p.goalSec ? p.goalSec : null;
  P.G = goalSec ? goalSec / RACES[goal].mi : (goal !== "fitness" ? predOf(fit.pred, goal) / RACES[goal].mi : P.T);
  let start = p.start || mondayOf(today), N, raceDate = null;
  if (goal !== "fitness" && p.raceDate){
    raceDate = p.raceDate;
    N = Math.floor(daysBetween(start, raceDate) / 7) + 1;
    if (N > 24){ start = addDays(mondayOf(raceDate), -23 * 7); N = 24; }
  } else N = 12;
  // race under ~2-3 weeks away: no time to build, so every week is taper from current fitness
  const tw = TAPER[goal].length, short = !!raceDate && N <= tw, B = short ? 0 : Math.max(1, N - tw);
  const tIdx = i => short ? tw - N + i : i - B;
  const m0 = Math.max(8, p.weekly || 0), [mul, floorM, cap] = PEAK[goal];
  const w0 = Math.max(2, p.weekly || 0), lowStart = (p.pv || 1) >= 2 && (p.weekly || 0) < 8;
  const s0 = lowStart ? Math.min(m0, Math.max(w0 * 1.2, w0 + 2)) : m0;   // week 1 for a low-mileage start
  let peak = Math.min(cap, Math.max(m0 * mul, Math.min(floorM, m0 * 1.6)));
  peak = Math.min(peak, m0 * Math.pow(1.1, Math.max(1, B - 1)));
  if (short) peak = s0;
  let prevM = null, topM = s0;
  const runDays = p.days.slice().sort((a, b) => a - b), longDay = p.longDay;
  // quality days: furthest from the long run, 2+ days away
  const gap = (a, b) => Math.min(Math.abs(a - b), 7 - Math.abs(a - b));
  const cands = runDays.filter(d => d !== longDay && gap(d, longDay) >= 2).sort((a, b) => (Math.abs(a - 2) - Math.abs(b - 2)) || (gap(b, longDay) - gap(a, longDay)));
  const q1 = cands.length ? cands[0] : runDays.find(d => d !== longDay);
  const q2c = cands.filter(d => d !== q1 && gap(d, q1) >= 2);
  // a second workout in Build and Peak weeks: 5+ run days, or 4 for a seasoned runner (Dec 8), so their week is not mostly easy miles
  const q2 = (runDays.length >= 5 || (runDays.length === 4 && seasoned(p))) && q2c.length ? q2c[0] : null;
  const weeks = []; let prevLong = Math.max(3, p.longest || 3), wIdx = {q:0, b:0};
  for (let i = 0; i < N; i++){
    const ws = addDays(start, i * 7);
    let phase, miles;
    if (i < B){
      phase = i < Math.max(1, B * baseShare(p, ws)) ? "Base" : i < B * .85 ? "Build" : "Peak";
      miles = s0 + (peak - s0) * (B === 1 ? (lowStart ? 0 : 1) : i / (B - 1));
      if (lowStart && prevM != null) miles = Math.min(miles, Math.max(prevM * 1.15, prevM + 1.5));   // gentle climb from what was planned
      if (lowStart) topM = Math.max(topM, miles);
      if (i % 4 === 3 && i < B - 1) { miles *= .8; phase = phase + " · lighter"; }
    } else { phase = i === N - 1 && goal !== "fitness" ? "Race week" : "Taper"; miles = (lowStart ? Math.min(peak, topM) : peak) * TAPER[goal][tIdx(i)]; }
    miles = half(miles);
    const isLight = /lighter/.test(phase), ph = phase.split(" ·")[0];
    // A week is built normally; if a plan built from Nov 18 on (p.pv 2) comes out well over the week's target because of
    // the 3 mi run floors and the workout, it is rebuilt short: shorter runs with walk breaks, strides instead of a workout.
    const keepState = {wIdx: {...wIdx}, prevLong};
    const makeWeek = lowWeek => {
      const days = Array.from({length: 7}, (_, d) => ({date: addDays(ws, d), sessions: []}));
      const raceIdx = raceDate && raceDate >= ws && raceDate <= addDays(ws, 6) ? dow(raceDate) : null;
      const lastFit = goal === "fitness" && i === N - 1;
      // too few miles for the 3 mi run floors (any plan built from Nov 18): shorter runs, strides instead of a workout
      const fl = x => Math.floor(x * 2) / 2;
      let used = 0;
      // long run (or the race)
      if (raceIdx != null){
        const r = RACES[goal];
        days[raceIdx].sessions.push({type:"race", title:"Race day · " + (p.raceName || r.name), mi: r.mi, k:"G",
          steps:[["Warm up 10–15 min easy + 4 strides", null, null], [r.name + (goalSec ? " · goal " + fmtTime(goalSec) : ""), null, "G"], ["Start 5 s/mi slower than goal for the first mile, then settle in", null, null]],
          why:"Everything in the plan builds to this. Trust the taper; you will feel fresh."});
        used += r.mi;
      } else if (lastFit){
        days[longDay].sessions.push({type:"race", title:"5K time trial", mi:5, k:"I", steps:[["Warm up 1.5 mi easy + 4 strides", 1.5, "E"], ["5K all-out, even effort", 3.1, null], ["Cool down easy", 0.5, "E"]], why:"See how far you have come. The result sets your next plan's paces."});
        used += 5;
      } else {
        const capL = LONG_CAP[goal];
        const l0 = Math.max(3, p.longest || 3), lg = Math.max(l0, LONG_GOAL[goal]);
        const ramp = l0 + (lg - l0) * Math.min(1, B === 1 ? 1 : i / Math.max(1, B - 1 - (goal === "marathon" ? 1 : 0)));
        let L = Math.min(capL, Math.max(Math.round(miles * .28), Math.round(ramp)), prevLong + 2, Math.max(4, Math.round(miles * (goal === "marathon" ? .5 : .45))));
        if (ph === "Taper") L = Math.max(3, Math.round(prevLong * [.65, .45, .35][Math.min(2, tIdx(i))]));
        if (isLight) L = Math.max(3, Math.round(L * .8));
        if (lowWeek) L = Math.max(1.5, fl(Math.min(L, miles * .45)));
        L = half(L); if (!isLight && ph !== "Taper") prevLong = Math.max(prevLong, L);
        // race-pace finish (4 mi marathon, 3 mi half). A long run too short to keep 1 mi easy before it (low weekly
        // mileage) gets a finish of half the run instead, and under 2 mi it is simply easy (Dec 5: "Easy -1 mi" bug).
        const finFor = f => L - f >= 1 ? f : fl(L / 2) >= 1 ? fl(L / 2) : 0;
        const mpFin = goal === "marathon" && (ph === "Build" || ph === "Peak") && i % 2 === 1 ? finFor(4) : 0;
        const halfFin = goal === "half" && ph === "Peak" ? finFor(3) : 0;
        const mpFinish = mpFin > 0, halfFinish = halfFin > 0;
        const steps = goal === "50k" && ph !== "Taper" && !isLight ? [["Easy on trails or hills if you can, walk the steep climbs", L, "L"], ["Practise eating every 30–40 min (what you'll use on race day)", null, null]]
          : mpFinish ? [["Easy " + half(L - mpFin) + " mi", L - mpFin, "L"], ["Last " + mpFin + " mi at marathon pace", mpFin, "M"]]
          : halfFinish ? [["Easy " + half(L - halfFin) + " mi", L - halfFin, "L"], ["Last " + halfFin + " mi at half pace", halfFin, "H"]]
          : [["Easy, conversational the whole way", L, "L"]];
        days[longDay].sessions.push({type:"long", title:"Long run · " + L + " mi", mi: L, k:"L", steps,
          why: mpFinish || halfFinish ? "Practising race pace on tired legs is the most race-specific thing you can do." : "Builds the aerobic engine and leg durability. Slow is correct here."});
        used += L;
      }
      // quality sessions
      const qDays = [];
      if (!lastFit && !lowWeek && runDays.length >= 3 && q1 != null && !(raceIdx != null && Math.abs(q1 - raceIdx) < 3) && q1 !== raceIdx) qDays.push(q1);
      if (q2 != null && !lowWeek && (ph === "Build" || ph === "Peak") && !isLight && raceIdx == null) qDays.push(q2);
      if (raceIdx != null && qDays.length === 0){ const sh = runDays.find(d => d <= raceIdx - 3) ?? null; if (sh != null) qDays.push(sh); }
      qDays.forEach((d, qi) => {
        let w;
        if (qi === 1) w = {name:"Tempo", cont: Math.min(5, Math.max(2, Math.round(miles * .1))), k:"T"};
        else if (raceIdx != null) w = {name:"Sharpener", reps:4, m:400, k:"G", rest:"2 min easy"};
        else w = workoutFor(goal, ph, wIdx[ph === "Base" ? "b" : "q"]++, P);
        if (isLight && w.reps) w = {...w, reps: Math.max(2, w.reps - 2)};
        let steps, mi;
        if (w.kind === "base"){
          const e = Math.max(3, half(miles * .15));
          steps = w.steps.map(s => s[0] === "Easy" ? ["Easy " + e + " mi", e, "E"] : s);
          mi = e + (w.work || 0);
          if (w.work) steps = [["Easy " + half(e) + " mi", e, "E"], [w.steps[1][0], w.work, w.steps[1][2], w.steps[1][3]]];
          if (w.name === "Fartlek") steps = [["Warm up 1 mi easy", 1, "E"], ["8 × 1 min quick / 1 min easy", 2, "I"], ["Easy to finish", Math.max(1, e - 2), "E"]], mi = Math.max(4, e + 1);
        } else {
          const capW = Math.max(2.5, Math.min(goal === "marathon" ? 9 : 6, miles * (w.k === "M" || w.k === "H" ? .3 : .18)));
          if (w.reps){ while (w.reps > 2 && w.reps * w.m / 1609.34 > capW) w = {...w, reps: w.reps - 1}; }
          else if (w.cont > capW) w = {...w, cont: Math.max(2, Math.floor(capW))};
          const work = w.cont ? w.cont : w.reps * w.m / 1609.34;
          mi = half(1.5 + work + 1);
          steps = [["Warm up 1.5 mi easy + 4 strides", 1.5, "E"],
                   [w.cont ? w.cont + " mi at " + PNAME[w.k] : w.reps + " × " + (w.m >= 1600 ? (w.m === 1609 ? "1 mi" : half(w.m / 1609.34) + " mi") : w.m + " m") + " at " + PNAME[w.k] + (w.rest ? ", " + w.rest + " between" : ""), work, w.k],
                   ["Cool down 1 mi easy", 1, "E"]];
        }
        mi = half(mi);
        days[d].sessions.push({type:"workout", title: w.name + " · " + mi + " mi", mi, k: w.k || "T", base: w.kind === "base", steps,
          why: w.kind === "base" ? "Base weeks build strength and form before the harder work starts." : w.k === "T" ? "Threshold work raises the pace you can hold for a long time." : w.k === "M" || w.k === "H" || w.k === "G" ? "Locks in the rhythm of race pace." : "Short, fast reps build speed and running economy."});
        used += mi;
      });
      // easy runs fill the rest
      let easyDays = runDays.filter(d => !days[d].sessions.some(s => s.type !== "lift"));
      // low mileage on many days: every easy run is at least 3 mi, so 8 mi/week on 5 days would plan 15.
      // Run fewer days that week (about one per 2.75 mi, never under 3) and leave the rest as rest days,
      // spread so runs don't land back to back. Weeks before LOWVOL_FROM keep their old shape (check-offs).
      const allowed = lowWeek ? Math.max(2, Math.floor(miles / 2)) : Math.max(3, Math.floor(miles / 2.75)), runs = runDays.length - easyDays.length;
      if (raceIdx == null && ws >= LOWVOL_FROM && runDays.length > allowed && easyDays.length > Math.max(0, allowed - runs)){
        const keep = [], busy = runDays.filter(d => !easyDays.includes(d));
        for (let n = Math.max(0, allowed - runs); n > 0; n--){
          const pick = easyDays.filter(d => !keep.includes(d)).map(d => [d, Math.min(7, ...busy.concat(keep).map(b => gap(d, b)))]).sort((a, b) => b[1] - a[1] || a[0] - b[0])[0];
          if (pick) keep.push(pick[0]);
        }
        easyDays = easyDays.filter(d => keep.includes(d));
      }
      const left = Math.max(0, miles - used);
      easyDays.forEach((d, k) => {
        let e = raceIdx != null ? (d === raceIdx - 1 ? 2 : (d > raceIdx ? 0 : 3)) : lowWeek ? Math.max(1, fl(left / Math.max(1, easyDays.length))) : Math.max(3, half(left / Math.max(1, easyDays.length)));
        if (!e) return;
        const strides = k === 0 && ph !== "Race week" && !lastFit;
        days[d].sessions.push({type:"easy", title:(raceIdx != null && d === raceIdx - 1 ? "Shakeout · " : "Easy run · ") + e + " mi", mi: e, k:"E",
          steps:[[lowWeek ? "Easy, walk breaks are fine" : "Easy, you should be able to talk", e, "E"]].concat(strides ? [["Finish with 6 × 20 s strides, full recovery", null, null]] : []),
          why: "Easy miles build your base without adding fatigue. Most runs should feel this easy."});
      });
      // lifts
      // pinned lifting days (p.liftDays, picked in setup) go first; the rest are placed as before. Never on race day or the day before.
      const pinL = liftPins(p).filter(d => d !== raceIdx && (raceIdx == null || d < raceIdx - 1));
      const nL = Math.min(4, p.lifts || 0);
      if (p.ownWeek){
        // the athlete laid out their own week (Nov 30, Matthew: lift and run the same day): lifts go on exactly the days
        // they ticked, run days included, as many as they ticked. Race day and the day before stay lift-free.
        const picks = pinL, n = picks.length, hardD = [longDay].concat(qDays), eveHard = d => hardD.includes((d + 1) % 7);
        const names = n <= 4 ? (LIFT_SETS[n] || []).slice() : Array.from({length: n}, (_, k) => ["lower", "upper", "dura", "size", "full"][k % 5]);
        const legK = k => k === "lower" || k === "dura" || k === "full";
        // a leg session the day before the long run or a workout trades with an upper-body one that isn't (soft rule: if none, it stays)
        const legNear = (d, skip) => picks.some((d2, j) => j !== skip && legK(names[j]) && Math.abs(d2 - d) === 1);   // avoid back-to-back leg days
        picks.forEach((d, k) => { if (!legK(names[k]) || !eveHard(d)) return;
          const sw = picks.map((d2, j) => j).filter(j => !legK(names[j]) && !eveHard(picks[j])).sort((a, b) => legNear(picks[a], k) - legNear(picks[b], k))[0];
          if (sw != null){ const t = names[k]; names[k] = names[sw]; names[sw] = t; } });
        picks.forEach((d, k) => {
          const L = LIFTS[names[k]], taper = ph === "Taper" || ph === "Race week" || isLight, run = days[d].sessions.some(s => s.type !== "lift");
          days[d].sessions.push({type:"lift", title: L.title + (taper ? " · light" : ""), mi: 0, steps: L.steps.map(s => [taper ? s.replace(/^(.*?)(\d) ×/, (m, a, n) => a + Math.max(2, n - 1) + " ×") : s, null, null]),
            why: run ? "Run first, then lift. Pairing them on one day keeps your other days free to recover." : "Strength keeps you durable and holds on to muscle while running volume climbs."});
        });
      } else if (nL){
        const names = LIFT_SETS[nL], order = pinL.slice(0, nL);
        qDays.forEach(d => { if (!order.includes(d)) order.push(d); });
        for (let d = 0; d < 7; d++) if (!order.includes(d) && d !== longDay && d !== raceIdx && (raceIdx == null || d < raceIdx - 1)) order.push(d);
        const picks = order.slice(0, nL).sort((a, b) => a - b);
        picks.forEach((d, k) => {
          let key = names[k];
          if ((key === "lower" || key === "dura") && (d + 1) % 7 === longDay){ const sw = names.findIndex(n => n === "upper" || n === "size"); if (sw > -1){ key = names[sw]; names[sw] = names[k]; } }
          const L = LIFTS[key], taper = ph === "Taper" || ph === "Race week" || isLight;
          days[d].sessions.push({type:"lift", title: L.title + (taper ? " · light" : ""), mi: 0, steps: L.steps.map(s => [taper ? s.replace(/^(.*?)(\d) ×/, (m, a, n) => a + Math.max(2, n - 1) + " ×") : s, null, null]),
            why: days[d].sessions.some(s => s.type === "workout") ? "Lift after the run, same day, so your easy days stay easy." : "Strength keeps you durable and holds on to muscle while running volume climbs."});
        });
      }
      return days;
    };
    let days = makeWeek(false);
    const total = d => d.reduce((a, x) => a + x.sessions.reduce((b, y) => b + (y.mi || 0), 0), 0);
    if ((p.pv || 1) >= 2 && total(days) > miles + 0.5 && (lowStart || miles < 12) && !days.some(d => d.sessions.some(x => x.type === "race"))){
      wIdx = {...keepState.wIdx}; prevLong = keepState.prevLong; days = makeWeek(true);
    }
    const wkMi = half(days.reduce((a, d) => a + d.sessions.reduce((b, s) => b + (s.mi || 0), 0), 0));
    if (lowStart && i < B && !isLight) prevM = wkMi;   // the next week grows from what this week really planned
    weeks.push({n: i + 1, start: ws, phase, miles: wkMi, days});
  }
  return finishPlan(applyClasses(fillGap(migrate3({profile: p, P, pred: fit.pred, weeks, start, raceDate, created: today}, p, today), p, today), p));   // older plans: weeks from V3_FROM on are v3
}


/* ============ plan engine v3 (Dec 10, 2026) ============
   A member: "Whatever mileage I put in it jumps straight to that mileage. Can't build from 60 to 90 miles until the race."
   Running plans (5K to 50K, and "run fitter" with no race) built from p.pv 3 on, plus the weeks of older running plans that start on
   or after V3_FROM (once built on or after it), are calculated like this:
   - phases: base -> build -> peak -> taper (3 weeks marathon/50K, 2 half, 1 10K/5K). No race: rolling base and build blocks.
   - weekly miles climb from what you run now (p.weekly) toward your peak (p.peak, or peakDefault) about 8-10% a week, every 3rd or
     4th week about 20% lighter, then hold the peak 2-3 weeks. Too little time to get there: it tops out lower and says so (v3.note).
   - about 80% easy. Quality by phase: hills and strides (base), threshold and intervals (build), race pace (peak).
   - the long run grows about 1 mi a week, at most about 30% of the week (35% under 30 mi a week), shorter in lighter weeks.
   - paces: VDOT-style zones from a recent race (or an estimate); autoPaces still moves them with logged and synced runs.
   - short days (p.shortDays: [{d, mi, min}], e.g. 12-hour shifts) keep their cap; the miles they can't take go to open days.
   - hard runs never the day after a heavy leg lift: leg sessions go on a hard-run day or with an easy day after them.
   Sessions keep the same shape as before ({type, title, mi, k, steps, why}), so check-offs, moves, skips, pauses, food, the
   calendar and the Garmin push read them unchanged. adapt3 (inside applyAuto) reshapes the next 1-2 weeks after missed or
   extra runs. tests/plan_v3.mjs */
const V3_FROM = "2026-12-21";   // older running plans: weeks starting on or after this Monday are rebuilt the v3 way (past weeks never change)
const RUN_GOALS = ["5k", "10k", "half", "marathon", "50k", "fitness"];
const TAPER3 = {"5k": [.7], "10k": [.7], "half": [.8, .6], "marathon": [.8, .65, .45], "50k": [.8, .65, .45], "fitness": [.8]};
const HOLD3 = {"5k": 2, "10k": 2, "half": 2, "marathon": 3, "50k": 3, "fitness": 2};
const PEAK3 = {"5k": [1.3, 20], "10k": [1.35, 25], "half": [1.4, 30], "marathon": [1.5, 40], "50k": [1.55, 45], "fitness": [1.25, 20]};   // [x current, at least]
const LONG3 = {"5k": 10, "10k": 12, "half": 14, "marathon": 20, "50k": 24, "fitness": 10};   // the longest long run
// "Build long runs to" (Boss, Dec 22): the longest and shortest a runner may choose, by goal. p.longPeak counts only for the goal it was picked for (p.longGoal)
const LONG_TOP = {"5k": 14, "10k": 16, half: 18, marathon: 22, "50k": 24, fitness: 16}, LONG_LOW = {"5k": 3, "10k": 4, half: 6, marathon: 10, "50k": 12, fitness: 3};
const PEAK_MAX = 150, RAMP = [.08, .10], CUT = .8;
// a v3 running plan builds over up to 40 weeks (Dec 21: at 24, a race 35 weeks out got 11 flat weeks of 2 x 1.5 mi first, from fillGap)
const RUN3_MAXW = 40;
/* Dec 21 build fixes (bigger climb from a small base, longer long-run share, a rest day kept, tri ramp and long swim caps, 40
   weeks): only for plans built on or after SAFE21. The app rebuilds a plan from its saved profile on every load, so an older
   plan keeps every week exactly as it was (logged days stay matched) until the member changes their plan, which saves built:
   today and picks these up. NEW21 is set for the length of one buildPlan call. */
const SAFE21 = "2026-12-21";
let NEW21 = true;
/* A run on every chosen day of a tiny week (#1028, live Dec 30): only for plans built from that day on. Released first for every plan
   built since Dec 21, which reshaped weeks members already had. tests/plan_saved_shape.mjs */
const DAYS30 = "2026-12-30";
/* The plan grid fixes (Dec 21, Build 11; launch/plan-grid-dec21.md): elite weekly mileage on 5K/10K/half/run fitter (medium-long runs
   and doubles), an easy day after an added race and the race's miles counted, one full rest day kept when runs and lifts would fill
   the week, no heavy leg lift the day before a hard run in multisport plans, and a note when a low weekly setting keeps a long race's
   long run short. Gated on the plan version stamped when a plan is built (p.pv >= 4 from Build 11 on), not on a date, so a plan
   built before this code reached the member never changes shape on its own: they get these on their next "Edit goals and rebuild". */
let NEW22 = false, NEW24 = false, NEW25 = false, NEW26 = false;
const LONG_OK = {half: [20, 10], marathon: [30, 16], "50k": [35, 18]};   // [weekly miles a safe finish wants, longest run it gives]
const ML3 = {"5k": 10, "10k": 11, half: 12, fitness: 10};               // easy runs in a big week on a short-race goal (NEW22): the rest comes as second runs
const isRun3 = p => !!p && RUN_GOALS.includes(p.goal);
const v3On = p => isRun3(p) && (p.pv || 1) >= 3;
const cycleOf = (p, C) => (p && +p.age >= 50) || C < 15 ? 3 : 4;   // newer runners and 50+: every 3rd week lighter; else every 4th
// the long run's share of the week (Dec 21: a flat 30-35% left a zero-base marathon plan at a 4.5 mi longest run, and a 45 mi
// marathon week at 13.5). Marathon/50K plans let it reach 40-45% at lower miles (as Higdon's and Pfitzinger's do: 20 mi in a
// 40-55 mi week); half plans a little less; 5K/10K/fitness as before
const longFrac = (mi, goal) => !NEW21 ? (mi < 30 ? .35 : .3) : goal === "marathon" || goal === "50k" ? (mi < 25 ? .45 : mi < 45 ? .42 : .36) : goal === "half" ? (mi < 25 ? .4 : .33) : mi < 30 ? .35 : .3;
const r1 = x => Math.round(x);
function cleanShort(p){
  const out = {};
  (Array.isArray(p && p.shortDays) ? p.shortDays : []).forEach(x => {
    if (!x || typeof x !== "object") return; const d = +x.d; if (!Number.isInteger(d) || d < 0 || d > 6) return;
    const mi = +x.mi > 0 ? Math.min(30, +x.mi) : null, min = +x.min > 0 ? Math.min(300, Math.round(+x.min)) : null;
    if (mi || min) out[d] = {d, mi, min};
  });
  return out;
}
// how the weeks split up: taper weeks, peak-hold weeks and climbing weeks
const taper3 = (goal, N) => NEW24 && (goal === "5k" || goal === "10k") && N >= 7 ? [.8, .7] : TAPER3[goal];
function layout3(goal, N, race, grow){
  if (!race){ const T = 1, H = Math.min(HOLD3.fitness, Math.max(0, N - T - 3)); return {T, H, R: Math.max(0, N - T - H)}; }
  const T0 = taper3(goal, N).length; if (N <= T0) return {T: N, H: 0, R: 0, short: true};
  const B = N - T0, H = grow ? 0 : NEW24 && goal === "5k" && B < 8 ? Math.min(1, B - 3) : B >= 6 ? HOLD3[goal] : B >= 4 ? 1 : 0;
  return {T: T0, H, R: B - H};
}
// weekly targets for the climb: from C toward peak (r a week), every `cyc`th week lighter; returns the weeks and the top reached
function volRun(C, peak, nR, cyc, r){
  const out = []; let hi = C;
  for (let i = 0; i < nR; i++){
    if (i > 0 && cyc && (i + 1) % cyc === 0){ out.push({mi: hi * CUT, cut: 1}); continue; }
    if (i > 0) hi = Math.min(peak, Math.max(hi * (1 + r), !NEW21 ? (hi < 15 ? hi + 1 : 0) : hi < 20 ? hi + 2 : 0));   // from a small base, +2 mi a week (Dec 21: +1 left a zero-base marathon plan at 11 mi a week)
    out.push({mi: hi, cut: 0});
  }
  return {out, top: hi};
}
function volCurve(C, peak, nR, cyc){
  if (nR <= 0) return {out: [], top: C, r: 0};
  let a = volRun(C, peak, nR, cyc, RAMP[0]);
  if (a.top >= peak - .25) return {...a, r: RAMP[0]};
  const b = volRun(C, peak, nR, cyc, RAMP[1]);
  if (b.top < peak - .25) return {...b, r: RAMP[1]};
  let lo = RAMP[0], hi = RAMP[1];
  for (let k = 0; k < 14; k++){ const m = (lo + hi) / 2; if (volRun(C, peak, nR, cyc, m).top >= peak - .25) hi = m; else lo = m; }
  return {...volRun(C, peak, nR, cyc, hi), r: hi};
}
// the suggested peak: about 1.3-1.55x what you run now (by goal), never under the goal's floor or what you run now; with a race
// date it's no more than the plan can safely climb to by then
// `fit` (plans made from Build 12 on; Boss, Dec 22): a marathoner already on 40+ mi a week climbs less, 55 to 70 and not 83 (Pfitzinger's 18/70 goes 54 to 70)
function peakDefault(goal, current, nWeeks, age, fit){
  goal = RUN_GOALS.includes(goal) ? goal : "10k";
  const C = Math.max(3, +current || 0), [m0, floor] = PEAK3[goal], mul = fit && goal === "marathon" ? clampN(m0 - (C - 40) * .0155, 1.27, m0) : m0;
  let pk = Math.max(C, Math.min(PEAK_MAX, Math.max(floor, C * mul)));
  if (nWeeks > 0){ const L = layout3(goal, nWeeks, goal !== "fitness"); if (L.R > 0 || L.H > 0) pk = Math.min(pk, volCurve(C, pk, L.R, cycleOf({age}, C)).top); }
  return Math.max(C, r1(pk));
}
// VDOT-style paces (Daniels and Gilbert's curves, as zonesFromRace) in the plan's P shape
function vdotPaces(v){
  v = Math.max(15, Math.min(85, v));
  const pred = {"5k": raceAt(v, 5000), "10k": raceAt(v, 10000), "half": raceAt(v, 21097.5), "marathon": raceAt(v, 42195)};
  const I = secMiAt(.98 * v);
  return {vdot: Math.round(v * 10) / 10, pred, pace: {E: [secMiAt(.74 * v), secMiAt(.62 * v)], L: [secMiAt(.72 * v), secMiAt(.62 * v)], M: pred.marathon / 26.219, H: pred.half / 13.109,
    T: secMiAt(.88 * v), I, R: I - 24}};
}
function vdotFrom(p){
  if (p.prDist && p.prSec && RACE_M[p.prDist]){ const t = raceTime(p.prSec, RACE_M[p.prDist] / 1609.344); if (t){ const v = vdotOf(RACE_M[p.prDist], t); if (v >= 15 && v <= 90) return {v, est: false}; } }
  const f = fitnessFrom(p);   // no race given: the same estimate as before (typed easy pace, else current miles)
  return {v: vdotOf(42195, f.pred.marathon), est: true};
}
const repLabel = m => m >= 1600 ? (m === 1609 ? "1 mi" : half(m / 1609.34) + " mi") : m + " m";
const clampN = (x, a, b) => Math.max(a, Math.min(b, x));
// one quality session, sized to the week: kind T (threshold), I (intervals), R (fast reps), RP (race pace), hills (base)
function q3(kind, goal, c, mi, light){
  const f = light ? .75 : 1;
  if (kind === "hills") return {name: "Hill sprints", base: 1, k: "E", hills: Math.min(12, 6 + c)};
  if (kind === "fartlek") return {name: "Fartlek", base: 1, k: "E", fartlek: Math.min(8, 4 + c)};
  if (kind === "RP"){
    if (goal === "marathon" || goal === "50k") return {name: "Marathon-pace run", k: "M", cont: clampN(r1(mi * .15 * f), 3, 10)};
    if (goal === "half") return {name: "Half-pace run", k: "H", cont: clampN(r1(mi * .13 * f), 3, 8)};
    if (goal === "10k") return {name: "10K-pace 1Ks", k: "G", reps: clampN(r1(mi * .1 * f / .621), 3, 8), m: 1000, rest: "90 s jog"};
    if (goal === "5k") return {name: "5K-pace 800s", k: "G", reps: clampN(r1(mi * .08 * f / .497), 3, 8), m: 800, rest: "400 m jog"};
    kind = "T";
  }
  if (kind === "T"){
    const work = clampN(mi * .1 * f, 1.5, 8), v = c % 3;
    if (v === 1 && work >= 2) return {name: "Threshold miles", k: "T", reps: clampN(r1(work), 2, 7), m: 1609, rest: "1 min jog"};
    if (v === 2 && work >= 4) return {name: "Threshold 2s", k: "T", reps: Math.max(2, r1(work / 2)), m: 3218, rest: "2 min jog"};
    return {name: "Tempo", k: "T", cont: clampN(half(work), 1.5, 6)};
  }
  if (kind === "R") return {name: "400s", k: "R", reps: clampN(r1(mi * .05 * f / .249), 6, 12), m: 400, rest: "400 m jog"};
  const work = clampN(mi * (goal === "5k" || goal === "10k" ? .08 : .07) * f, 1, 6), opts = [[800, "800s", "400 m jog"], [1000, "1K repeats", "2 min jog"], [1200, "1200s", "3 min jog"], [1609, "Mile repeats", "3 min jog"]];
  const o = opts[c % opts.length];
  return {name: o[1], k: "I", reps: Math.max(3, r1(work / (o[0] / 1609.34))), m: o[0], rest: o[2]};
}
// small weeks get a shorter warm-up and cool-down, so the session isn't half the week
function q3Session(w, mi, cap){
  const wu = mi < 15 ? 1 : 1.5, cd = mi < 15 ? .5 : 1;
  if (w.hills){
    let e = clampN(half(mi * .15), 3, 8); if (cap) e = Math.min(e, cap);
    return {type: "workout", title: "Hill sprints · " + e + " mi", mi: e, k: "E", base: true,
      steps: [["Easy " + e + " mi", e, "E"], [w.hills + " × 15–20 s hill sprints, walk back down", null, null]],
      why: "Short hill sprints build power and form without much fatigue. Base weeks get you ready for the harder work."};
  }
  if (w.fartlek){
    let e = Math.max(1.5, half(mi * .3)); if (cap) e = Math.min(e, cap);
    return {type: "workout", title: "Fartlek · " + e + " mi", mi: e, k: "E", base: true,
      steps: [["Easy " + e + " mi", e, "E"], ["In the middle: " + w.fartlek + " × 1 min a little quicker, 2 min easy", null, null]],
      why: "A few quicker minutes inside an easy run wake your legs up without making the week hard."};
  }
  const fit = () => wu + cd + (w.cont ? w.cont : w.reps * w.m / 1609.34);
  if (cap){ while (fit() > cap && (w.cont ? w.cont > 2 : w.reps > 2)) w = w.cont ? {...w, cont: w.cont - 1} : {...w, reps: w.reps - 1}; if (fit() > cap) return null; }
  const work = w.cont ? w.cont : w.reps * w.m / 1609.34, total = half(wu + work + cd);
  const main = w.cont ? w.cont + " mi at " + PNAME[w.k] : w.reps + " × " + repLabel(w.m) + " at " + PNAME[w.k] + (w.rest ? ", " + w.rest + " between" : "");
  return {type: "workout", title: w.name + " · " + total + " mi", mi: total, k: w.k,
    steps: [["Warm up " + wu + " mi easy + 4 strides", wu, "E"], [main, Math.round(work * 100) / 100, w.k], ["Cool down " + cd + " mi easy", cd, "E"]],
    why: w.k === "T" ? "Threshold work raises the pace you can hold for a long time." : w.k === "M" || w.k === "H" || w.k === "G" ? "Locks in the rhythm of race pace." : "Short, fast reps build speed and running economy."};
}
const LIFT_NEW = {1: ["easyA"], 2: ["easyA", "easyB"], 3: ["easyA", "easyB", "easyA"], 4: ["easyA", "easyB", "easyA", "easyB"]};
const HEAVY_LEGS = k => k === "lower" || k === "dura" || k === "full";
// the weeks of a v3 running plan, from `start` for N weeks. o: {p, start, N, raceDate, C, L0, P, n0, noBase, legacyLifts}
function run3(o){
  const p = o.p, goal = p.goal, race = goal !== "fitness" && !!o.raceDate, N = o.N, C = Math.max(2, o.C);
  const asked = +p.peak > 0 ? clampN(+p.peak, 3, PEAK_MAX) : null, want = Math.max(C, asked || peakDefault(goal, C, 0, p.age, p.rwFit));
  const L0 = layout3(goal, N, race), cyc = cycleOf(p, C), grow = NEW24 && goal === "marathon" && race && !L0.short && N >= 10 && C < 25 && volCurve(C, want, L0.R, cyc).top < want - .5, L = grow ? layout3(goal, N, race, true) : L0, curve = volCurve(C, want, L.R, cyc), top = L.short ? C : curve.top;
  const short = cleanShort(p), runDays = (p.days || []).map(Number).filter(d => d >= 0 && d <= 6).sort((a, b) => a - b), longDay = p.longDay;
  const P = o.P, eMid = (P.E[0] + P.E[1]) / 2, capOf = d => { const s = short[d]; if (!s) return null; const a = s.mi || 99, b = s.min ? s.min * 60 / eMid : 99; return Math.max(1, Math.floor(Math.min(a, b) * 2) / 2); };
  const gap = (a, b) => Math.min(Math.abs(a - b), 7 - Math.abs(a - b));
  const pins = liftPins(p), pinSet = new Set(pins);
  // quality days: away from the long run, off short days when possible, not the day after a pinned lift (that lift stays upper body)
  const score = d => (short[d] ? 10 : 0) + (pinSet.has((d + 6) % 7) ? 2 : 0) + Math.min(Math.abs(d - 1), Math.abs(d - 3)) * .3;
  const qOrder = runDays.filter(d => d !== longDay).sort((a, b) => (score(a) + (gap(a, longDay) < 2 ? 5 : 0)) - (score(b) + (gap(b, longDay) < 2 ? 5 : 0)) || a - b);
  const q1 = qOrder.length ? qOrder[0] : null, q2c = qOrder.filter(d => d !== q1 && gap(d, q1) >= 2 && gap(d, longDay) >= 2);
  const q2 = runDays.length >= 4 && q2c.length ? q2c[0] : null;
  // phases
  const nb = o.noBase || L.R < 2 ? 0 : Math.min(6, Math.max(1, Math.round(L.R * (seasoned(p) ? .15 : .3))));
  const plan = [];
  for (let i = 0; i < N; i++){
    let ph, mi, cut = 0;
    if (i < L.R){ const c = curve.out[i]; mi = c.mi; cut = c.cut; ph = race ? (i < nb ? "Base" : "Build") : (i < 4 ? "Base" : "Build"); if (race && L.H === 0 && i >= L.R - (grow ? 3 : 1) && L.R >= 3 && !cut) ph = "Peak"; }
    else if (i < L.R + L.H){ mi = top; ph = race ? "Peak" : "Build"; }
    else { const t = i - L.R - L.H; mi = top * (L.short ? TAPER3[goal][TAPER3[goal].length - N + t] : taper3(goal, N)[t]); ph = race && i === N - 1 ? "Race week" : "Taper"; }
    plan.push({ph, mi, cut});
  }
  const weeks = []; let prevL = Math.max(2, o.L0 || 3), peakL = prevL, cnt = {T: 0, I: 0, R: 0, RP: 0, hills: 0, fartlek: 0}, longN = 0, below = 0;
  const lMax = LONG3[goal];
  // Boss, Dec 22: a marathoner already on 35+ mi a week, 4+ days, with a recent 14+ mi long run builds to 20-22 mi, plans made from Build 12 on (rwFit).
  // About a mile more a week, 20s only in the last weeks of the build and every other week at most (never more than 5), the longest 3 weeks out; never over 45% of the week or 3 h 15 min at their easy pace. tests/plan_long_marathon.mjs
  const XL = !!p.rwFit && race && goal === "marathon" && N >= 8 && +p.weekly >= 35 && +p.longest >= 14 && runDays.length >= 4, xK = L.R + L.H - 1;
  // a newer marathoner (under 35 mi a week) builds past 14.5: up to 18 mi, half the week or 3.5 hours, every other week once past 15 (Higdon's Novice 1: 20 mi in a 40 mi week)
  const NB = !!p.rwFit && race && goal === "marathon" && N >= 10 && +p.weekly < 35 && runDays.length >= 4, shMax = NB ? .5 : .45;
  // the runner's own longest run (tests/plan_own_longest.mjs): shorter than the plan's own holds it there; longer builds up by the same safe steps
  const ask = p.rwFit && +p.longPeak > 0 && p.longGoal === goal ? clampN(+p.longPeak, 3, LONG_TOP[goal]) : 0, own = ask ? run3({...o, p: {...p, longPeak: null}}).info : null, auto = own ? own.far : 0;
  const farMin = Math.min(auto || 99, Math.max(LONG_LOW[goal], own ? own.workMax : 0)), W = ask ? Math.max(farMin, Math.floor(ask * 2 + .2) / 2) : 0, up2 = XL || NB || (W > auto && N >= 8);
  const tCap = Math.floor((NB ? 210 : 195) * 60 / ((P.L[0] + P.L[1]) / 2) * 2) / 2, xCap = Math.min(W || (NB ? 18 : 22), tCap); let xBest = prevL, xGap = 0;
  // NEW24: on 3 and 4 run days a 5K or 10K plan starts at the miles run now and grows from what the last weeks really held, at most 2 mi (or 10%) a week
  const small5 = NEW24 && (goal === "5k" || goal === "10k") && runDays.length <= 4;
  let best3 = 0, far4 = 0;
  for (let i = 0; i < N; i++){
    if (i) best3 = Math.max(best3, weeks[i - 1].miles);
    const ws = addDays(o.start, i * 7), {ph, cut} = plan[i], light = !!cut, mi = Math.min(plan[i].mi, small5 && best3 && ph === "Taper" ? best3 * .82 : 999, (small5 || grow) && best3 && plan[i].ph !== "Race week" ? best3 + Math.max(small5 && i > 1 && plan[i - 1].cut ? 1.5 : 2, best3 * .1) : 999);
    // Dec 30 (task 126): a runner who picks 5 run days on a tiny weekly number got 2 runs and 3 rest days. On plans built from DAYS30 on
    // the week is lifted just enough that every chosen run day has a run (a 2 mi long run and 1 mi on each other day). Race and taper weeks keep their own shape.
    const dayFloor = NEW22 && isoOk(p.built) && p.built >= DAYS30 && !/Taper|Race/.test(ph) && runDays.length >= 3 ? 2 + (runDays.length - 1) : 0,
      tiny = dayFloor > 0 && mi < dayFloor + 3, target = half(tiny ? Math.max(dayFloor, mi) : mi);
    const days = Array.from({length: 7}, (_, d) => ({date: addDays(ws, d), sessions: []}));
    const raceIdx = race && o.raceDate >= ws && o.raceDate <= addDays(ws, 6) ? dow(o.raceDate) : null;
    const lastFit = !race && i === N - 1;
    let used = 0;
    const hard = new Set();
    // the long run, the race, or the no-race plan's closing 5K time trial
    if (raceIdx != null){
      const r = RACES[goal];
      days[raceIdx].sessions.push({type: "race", title: "Race day · " + (p.raceName || r.name), mi: r.mi, k: "G",
        steps: [["Warm up 10–15 min easy + 4 strides", null, null], [r.name + (p.goalSec ? " · goal " + fmtTime(p.goalSec) : ""), null, "G"], ["Start 5 s/mi slower than goal for the first mile, then settle in", null, null]],
        why: "Everything in the plan builds to this. Trust the taper; you will feel fresh."});
      used += r.mi; hard.add(raceIdx);
    } else if (lastFit && runDays.includes(longDay)){
      days[longDay].sessions.push({type: "race", title: "5K time trial", mi: 5, k: "I", steps: [["Warm up 1.5 mi easy + 4 strides", 1.5, "E"], ["5K all-out, even effort", 3.1, null], ["Cool down easy", .5, "E"]], why: "See how far you have come. The result sets your next plan's paces."});
      used += 5; hard.add(longDay);
    } else if (runDays.includes(longDay)){
      let Lm;
      if (ph === "Taper") Lm = Math.max(3, grow ? Math.min(4.5, half(peakL * .7)) : 0, half(peakL * [.75, .6, .5][Math.min(2, i - L.R - L.H)]));
      else if (light) Lm = Math.max(1.5, half(Math.min(prevL - 1, prevL * .85)));
      else Lm = Math.min(i === 0 ? prevL + (small5 ? .5 : 0) : prevL + 1, NEW22 && ML3[goal] && target >= 45 ? Math.max(lMax, Math.min(ML3[goal] + 2, half(target * .2))) : lMax, Math.max(target < 6 ? 1.5 : 3, half(target * (grow ? (runDays.length <= 3 ? .5 : .45) : small5 && target < 20 ? .4 : longFrac(target, goal)))));   // NEW22: a big short-race week lets the long run pass LONG3, staying the longest run
      if (tiny) Lm = Math.max(NEW24 && runDays.length >= 5 && ph !== "Base" ? 2 : 1.5, Math.min(Lm, target - (runDays.length - 1)));   // Dec 30: a tiny week keeps the long run short enough that every other chosen day gets a 1 mi run; from 5 days a week the 2 mi workout never passes it
      const cap = capOf(longDay); if (cap) Lm = Math.min(Lm, cap); if (W && W < auto) Lm = Math.min(Lm, W);
      if (NEW24 && ph === "Taper" && far4) Lm = Math.min(Lm, half(far4 * .8)); far4 = Math.max(far4, NEW24 && small5 ? Lm : 0);   // small 5K and 10K plans: the lighter week is measured from the long runs the plan really had
      Lm = half(Lm); if (!light && ph !== "Taper"){ prevL = Lm; peakL = Math.max(peakL, Lm); }
      if (up2){
        const sh = Math.floor(target * shMax * 2) / 2, up = x => { Lm = Math.max(Lm, Math.min(x, xCap, sh, cap || 99)); };
        if (ph === "Taper") Lm = Math.max(small5 ? Math.max(1.5, Math.min(3, sh)) : 3, half(Math.min(xBest * [.75, .6][Math.min(1, i - xK - 1)], sh, cap || 99)));
        else if (light){ xGap++; up(half(xBest * .8)); }
        else { xGap++; const top = xBest + (i ? Math.min(2, xGap) : 0); if (!NB || top <= 15 || !((xK - i) % 2)) up(top); Lm = Math.min(Lm, i ? Math.max(top, NB ? Lm : 0) : Lm, goal === "50k" || NB ? 99 : (xK - i) % 2 || xK - i > 8 ? 18 : 22, W && W < auto ? W : 99); if (Lm > xBest || !i){ xBest = Lm; xGap = 0; } }
      }
      if (NEW24 && W) Lm = Math.min(Lm, W);   // never past the longest run they picked
      const fl = x => Math.floor(x * 2) / 2, finFor = f => Lm - f >= 2 ? f : fl(Lm / 2) >= 1 ? fl(Lm / 2) : 0;
      const mpFin = goal === "marathon" && !light && (ph === "Build" || ph === "Peak") && (longN++ % 2 === 1) ? finFor(Math.min(6, Math.max(3, half(Lm * .25)))) : 0;
      const hFin = goal === "half" && !light && ph === "Peak" ? finFor(3) : 0;
      const steps = goal === "50k" && ph !== "Taper" && !light ? [["Easy on trails or hills if you can, walk the steep climbs", Lm, "L"], ["Practise eating every 30–40 min (what you'll use on race day)", null, null]]
        : mpFin ? [["Easy " + half(Lm - mpFin) + " mi", Lm - mpFin, "L"], ["Last " + mpFin + " mi at marathon pace", mpFin, "M"]]
        : hFin ? [["Easy " + half(Lm - hFin) + " mi", Lm - hFin, "L"], ["Last " + hFin + " mi at half pace", hFin, "H"]]
        : [["Easy, conversational the whole way", Lm, "L"]];
      days[longDay].sessions.push({type: "long", title: "Long run · " + Lm + " mi", mi: Lm, k: "L", steps,
        why: mpFin || hFin ? "Practising race pace on tired legs is the most race-specific thing you can do." : light ? "A shorter long run this week so your body absorbs the last few weeks." : "Builds the aerobic engine and leg durability. Slow is correct here."});
      used += Lm; hard.add(longDay);
    }
    // quality sessions for the phase
    const qs = [];
    if (raceIdx != null){ const d = runDays.filter(x => x !== longDay && x <= raceIdx - 3).sort((a, b) => score(a) - score(b))[0]; if (d != null) qs.push([d, {name: "Sharpener", k: "G", reps: 4, m: 400, rest: "2 min easy"}]); }
    else if (!lastFit && q1 != null){
      // a very small week (under 12 mi): strides only, no hills yet
      const kinds = ph === "Base" ? (target < 12 ? [] : ["hills"]) : ph === "Build" ? (q2 != null ? ["T", goal === "5k" && cnt.I % 2 ? "R" : "I"] : [cnt.T <= cnt.I ? "T" : "I"])
        : ph === "Peak" ? (q2 != null ? ["RP", goal === "5k" || goal === "10k" ? "I" : "T"] : [cnt.RP <= cnt.T ? "RP" : "T"]) : ["RP"];
      const k1 = (light || grow && target < 20 ? kinds.slice(0, 1) : kinds).map(k => target < 10 && k !== "hills" ? "fartlek" : k);   // under 10 mi a week: one gentle fartlek instead
      k1.forEach((k, j) => { const d = j === 0 ? q1 : q2; if (d == null) return; const w = q3(k, goal, cnt[k]++, target, light || ph === "Taper"); qs.push([d, w]); });
    }
    const qUsed = [];
    qs.forEach(([d0, w]) => {
      // a short day too short for the session: the next best run day that is free and not next to another hard day
      const tries = [d0].concat(qOrder.filter(d => d !== d0 && !qUsed.includes(d) && !days[d].sessions.length && qUsed.every(u => gap(u, d) >= 2) && (raceIdx == null || d <= raceIdx - 3)));
      for (const d of tries){ if (days[d].sessions.length) continue; const lq = (small5 || grow) && raceIdx == null && days[longDay].sessions[0] ? Math.max(2, half(days[longDay].sessions[0].mi * .85)) : 0, s = (lq && q3Session({...w}, target, Math.min(grow ? (ph === "Taper" ? days[longDay].sessions[0].mi : Math.max(3.5, target - used)) : lq, capOf(d) || 99))) || q3Session({...w}, target, capOf(d)); if (!s) continue; days[d].sessions.push(s); used += s.mi; hard.add(d); qUsed.push(d); break; }
    });
    // easy runs fill the rest: short days up to their cap, the other days share what's left
    let easy = runDays.filter(d => !days[d].sessions.length && (raceIdx == null || d < raceIdx));
    if (raceIdx != null){
      const rw = {}; easy.forEach(d => { rw[d] = d === raceIdx - 1 ? 2 : Math.min(capOf(d) || 99, d >= raceIdx - 3 ? 3 : 4); });
      if (p.rwFit){   // stamped on plans made from Build 12 on, so a saved plan keeps its race week. A small week: shorter runs, then fewer, the day before the race kept
        const fl = x => Math.floor(x * 2) / 2, sum = () => easy.reduce((a, d) => a + rw[d], 0);
        const room = Math.max(3, +p.weekly || 0, i ? weeks[i - 1].days.reduce((a, d) => a + d.sessions.reduce((b, x) => b + (x.mi || 0), 0), 0) : 0) - (used - RACES[goal].mi);
        while (easy.length && sum() > room){
          const eve = easy.includes(raceIdx - 1) ? Math.min(2, fl(room)) : 0, rest = easy.filter(d => d !== raceIdx - 1), e = rest.length ? fl((room - eve) / rest.length) : 0;
          if (rest.length && e < 1.5){ easy = easy.filter(d => d !== rest[rest.length - 1]); continue; }
          if (eve >= 1) rw[raceIdx - 1] = eve; else easy = easy.filter(d => d !== raceIdx - 1);
          rest.forEach(d => { rw[d] = Math.min(rw[d], e); }); break;
        }
      }
      easy.forEach(d => { const e = rw[d];
        days[d].sessions.push({type: "easy", title: (d === raceIdx - 1 ? "Shakeout · " : "Easy run · ") + e + " mi", mi: e, k: "E", steps: [["Easy, you should be able to talk", e, "E"]], why: "Easy miles keep you loose without adding fatigue before race day."}); used += e; });
    } else {
      const minE = target < 12 ? (tiny ? 1 : 1.5) : target < 25 ? 2.5 : 3;   // Dec 30: on a tiny week, 1 mi runs so each chosen day keeps a run
      let left = Math.max(0, target - used);
      // too many days for the miles: rest the easy days next to hard days first, short days next
      while (easy.length && left / easy.length < minE){
        const drop = easy.slice().sort((a, b) => ((hard.has((b + 1) % 7) || hard.has((b + 6) % 7) ? 2 : 0) + (short[b] ? 1 : 0)) - ((hard.has((a + 1) % 7) || hard.has((a + 6) % 7) ? 2 : 0) + (short[a] ? 1 : 0)) || b - a)[0];
        easy = easy.filter(d => d !== drop);
      }
      const alloc = {}, capped = easy.filter(d => capOf(d) != null), open = easy.filter(d => capOf(d) == null);
      const fair = easy.length ? left / easy.length : 0;
      capped.forEach(d => { alloc[d] = Math.min(capOf(d), Math.max(minE, half(fair))); left -= alloc[d]; });
      const longMi = days[longDay] && days[longDay].sessions[0] ? days[longDay].sessions[0].mi || 0 : 0, small = !!p.rwFit && longMi > 0 && (target < 20 || !!W),   // plans made from Build 12 on: in a small week nothing is longer than the long run
        eMax0 = small ? Math.max(minE, longMi) : Math.max(minE, longMi || target * .3, 4);
      // NEW22: a big week on a short-race goal keeps easy runs at ML3 (10-12 mi), never over the long run; the rest comes as second runs
      const eMax = NEW22 && ML3[goal] && target >= 45 ? Math.min(longMi || 99, Math.max(ML3[goal], minE)) : eMax0;
      open.forEach((d, k) => { const e = Math.min(eMax, Math.max(minE, half(left / (open.length - k)))); alloc[d] = e; left -= e; });
      if (left > 1.5 && capped.length) capped.forEach(d => { if (left <= 0) return; const room = capOf(d) - alloc[d]; if (room > 0){ const x = Math.min(room, half(left)); alloc[d] += x; left -= x; } });
      let strides = ph === "Base" ? 2 : ph === "Build" || ph === "Peak" ? 1 : 0;
      // Apply after busy-day redistribution so those runs respect the same limit.
      // Leave any surplus for the workout top-up below.
      const easyLimit = +p.pv >= 5 && (runDays.length === 3 || runDays.length === 4) && longMi > 0
        ? (small5 || grow) && longMi < 5 ? Math.max(1.5, half(longMi * .85)) : Math.max(minE, half(longMi * .7)) : Infinity;
      let trimmed = 0;
      easy.forEach(d => { const planned = half(alloc[d]), e = Math.min(easyLimit, planned); if (!(e > 0)) return;
        trimmed += planned - e;
        const st = strides > 0 && !short[d] && e >= 3 ? (strides--, true) : false;
        const LmW = ((days[longDay] || {}).sessions || []).reduce((a, x) => x.type === "long" ? x.mi : a, 0), ml = !short[d] && e >= 11 && LmW && e >= .7 * LmW;   // a second long-ish day, like high-mileage plans have
        days[d].sessions.push({type: "easy", title: (ml ? "Medium-long run · " : "Easy run · ") + e + " mi", mi: e, k: "E",
          steps: [[target < 12 ? "Easy, walk breaks are fine" : "Easy, you should be able to talk", e, "E"]].concat(st ? [["Finish with 6 × 20 s strides, full recovery", null, null]] : []),
          why: short[d] ? "A shorter run on a busy day keeps the habit going. The rest of the week carries the miles." : ml ? "Your second-longest run of the week, all easy. It builds endurance without the strain of a second long run." : "Easy miles build your base without adding fatigue. Most runs should feel this easy."});
        used += e; });
      // still miles left (few open days): up to 2 mi more easy running after each workout's cool-down
      let rest = target - used;
      days.forEach(dd => dd.sessions.forEach(s => { if (rest < 1 || s.type !== "workout" || !Array.isArray(s.steps)) return;
        const x = Math.min(2, half(rest), small5 && longMi ? Math.floor((longMi * .85 - s.mi) * 2) / 2 : small || W || NEW24 ? Math.floor(((longMi || 99) - s.mi) * 2) / 2 : 2); if (x < .5) return;
        if (s.base){ const e = (s.steps[0][1] || 0) + x; s.steps = [["Easy " + e + " mi", e, "E"]].concat(s.steps.slice(1)); }
        else { const last = s.steps[s.steps.length - 1], cd = (last[1] || 0) + x; s.steps = s.steps.slice(0, -1).concat([["Cool down " + cd + " mi easy", cd, "E"]]); }
        s.mi = half(s.mi + x); s.title = s.title.replace(/ · [\d.]+ mi$/, " · " + s.mi + " mi"); used += x; rest -= x; }));
      // NEW24 (Dec 27): a race-pace run in a small taper week is no longer than that week's long run: less of it at race pace
      if (NEW24 && longMi) days.forEach(dd => dd.sessions.forEach(s => { const over = (s.mi || 0) - longMi, st = s.steps; if (!(over > 0) || s.type !== "workout" || s.base || !Array.isArray(st) || st.length !== 3 || !/^[\d.]+ mi at /.test(st[1][0]) || st[1][1] - over < 1) return;
        const c = st[1][1] - over; s.steps = [st[0], [st[1][0].replace(/^[\d.]+/, c), c, st[1][2]], st[2]]; s.mi = longMi; s.title = s.title.replace(/ · [\d.]+ mi$/, " · " + longMi + " mi"); used -= over; }));
      // NEW22: still short in a big week: a second short easy run on the easy days, 3-7 mi each, at most 5
      if (NEW22 && target >= 45 && target - used > 1.5){
        const dbl = easy.filter(d => !short[d] && !hard.has((d + 1) % 7)).concat(easy.filter(d => !short[d] && hard.has((d + 1) % 7))).slice(0, 5);
        // Only schedule doubles for mileage that was already missing before the cap.
        let need = target - used - trimmed;
        if (p.rwFit) need = Math.min(need, 1.15 * weeks.reduce((m, w) => Math.max(m, w.days.reduce((a, d) => a + d.sessions.reduce((b, x) => b + (x.mi || 0), 0), 0)), +p.weekly || 0) - used);   // second runs come in gradually, never a big jump over the biggest week so far
        dbl.forEach((d, k) => { if (need < 1.5 || easyLimit < 3) return; const e = half(Math.max(3, Math.min(7, easyLimit, need / (dbl.length - k)))); if (e > need + .5) return;
          days[d].sessions.push({type: "easy", title: "Second run · " + e + " mi", mi: e, k: "E", dbl: 1, steps: [["Easy, later in the day: at least 4 hours after the first run", e, "E"]],
            why: "A short second run adds easy miles without making any one run long. This is how high-mileage runners fit their weeks."}); used += e; need -= e; });
      }
      if (target - used > 1.5) below = Math.max(below, target - used);
    }
    // strength: pinned days first; legs never the day before a hard run
    const nL = p.noLift ? 0 : p.ownWeek ? pins.length : Math.min(4, p.lifts || 0);
    if (nL){
      const ok = d => d !== raceIdx && (raceIdx == null || d < raceIdx - 1);
      const picks = (p.ownWeek ? pins.slice() : pins.slice(0, nL)).filter(ok);
      if (!p.ownWeek){
        // Dec 21: with only one day off running, lifts stack on run days first so that day stays a full rest day
        const off = [0, 1, 2, 3, 4, 5, 6].filter(d => !runDays.includes(d)), offLast = NEW21 && off.length <= 1;
        // NEW22: one off day always stays a full rest day (the day before the long run when it is off): lifts stack on run days first
        const keep = NEW22 && off.length ? (off.includes((longDay + 6) % 7) ? (longDay + 6) % 7 : off[off.length - 1]) : null;
        const dblLast = a => a.filter(d => !days[d].sessions.some(s => s.dbl)).concat(a.filter(d => days[d].sessions.some(s => s.dbl)));   // never a lift on a day with two runs if another day works
        const order = keep != null ? dblLast([...hard].filter(d => d !== longDay).concat(off.filter(d => d !== keep), runDays)).concat([keep]).filter(d => d !== longDay && ok(d))
          : [...hard].filter(d => d !== longDay).concat(offLast ? runDays : off, offLast ? off : runDays).filter(d => d !== longDay && ok(d));
        for (const d of order){ if (picks.length >= nL) break; if (!picks.includes(d)) picks.push(d); }
        picks.sort((a, b) => a - b);
      }
      const n = picks.length, names = n <= 4 ? ((p.liftExp === "New" && !o.legacyLifts ? LIFT_NEW[n] : LIFT_SETS[n]) || []).slice() : Array.from({length: n}, (_, k) => ["lower", "upper", "dura", "size", "full"][k % 5]);
      const eve = d => hard.has((d + 1) % 7) || (d === 6 && (q1 === 0 || longDay === 0));
      picks.forEach((d, k) => { if (!HEAVY_LEGS(names[k]) || !eve(d)) return;
        const sw = picks.map((x, j) => j).find(j => !HEAVY_LEGS(names[j]) && !eve(picks[j]));
        if (sw != null){ const t = names[k]; names[k] = names[sw]; names[sw] = t; } else names[k] = names.includes("upper") ? "size" : "upper"; });
      picks.forEach((d, k) => {
        const Lf = LIFTS[names[k]], easyWk = ph === "Taper" || ph === "Race week" || light, run = days[d].sessions.some(s => s.type !== "lift");
        days[d].sessions.push({type: "lift", title: Lf.title + (easyWk ? " · light" : ""), mi: 0, steps: Lf.steps.map(s => [easyWk ? s.replace(/^(.*?)(\d) ×/, (m, a, x) => a + Math.max(2, x - 1) + " ×") : s, null, null]),
          why: hard.has(d) ? "Lift after the run, same day, so your easy days stay easy." : run ? "Run first, then lift. Easy days pair best with strength." : "Strength keeps you durable and holds on to muscle while running volume climbs."});
      });
    }
    const miles = half(days.reduce((a, d) => a + d.sessions.reduce((b, s) => b + (s.mi || 0), 0), 0));
    weeks.push({n: (o.n0 || 0) + i + 1, start: ws, phase: ph + (light ? " · lighter" : ""), miles, days, target, v3: 1});
  }
  // the phase timeline for the preview
  const phases = []; weeks.forEach(w => { const nm = w.phase.split(" ·")[0]; const last = phases[phases.length - 1]; if (last && last.name === nm) last.n++; else phases.push({name: nm, from: w.start, n: 1}); });
  let capped = !L.short && want - top >= Math.max(2, want * .05), extra = "", topOut = top;   // topOut (NEW22): the top the weeks really reach, so the app never claims more
  if (NEW22){
    const runW = weeks.filter(w => !/Race week/.test(w.phase)), maxW = runW.length ? Math.max(...runW.map(w => w.miles)) : 0;
    const maxL = Math.max(0, ...weeks.flatMap(w => w.days.flatMap(d => d.sessions.filter(s => s.type === "long").map(s => s.mi || 0))));
    const timeCap = capped;
    if (!L.short && top - maxW >= Math.max(2, top * .05)) topOut = maxW, capped = true, extra = "Your biggest week comes out at " + r1(maxW) + " mi" + (timeCap ? "" : ", not " + r1(top)) + ": that's as much as fits in " + runDays.length + " run day" + (runDays.length === 1 ? "" : "s") + (runDays.length < 7 ? ". Add a run day to reach " + r1(top) + "." : " with a few second runs.");
    const lo = race && LONG_OK[goal];
    if (lo && !timeCap && top < lo[0] && maxL > 0 && maxL < lo[1]) extra = (extra ? extra + " " : "") + "At " + r1(top) + " mi a week your longest run tops out at " + maxL + " mi. For a " + ({half: "half marathon", marathon: "marathon", "50k": "50K"})[goal] + ", about " + lo[0] + " mi a week gets your long run to " + lo[1] + " mi or more. Raise your weekly miles if you can.";
  }
  const far = Math.max(0, ...weeks.flatMap(w => w.days.flatMap(d => d.sessions.filter(s => s.type === "long").map(s => s.mi || 0))));
  let farNote = "";
  if (W && far > ask + .75) farNote = "On " + r1(topOut) + " mi a week your longest run stays at " + far + " mi instead of " + r1(ask) + ", so no other run is longer.";
  else if (W && far < ask - .75){ const c = capOf(longDay);
    farNote = "Your longest run tops out at " + far + " mi instead of " + r1(ask) + ": " + (c && far >= c - .5 ? "that's your limit for " + ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"][longDay] + "." : N < 8 ? "your race is too close to build further safely."
      : far >= tCap - .5 ? "that's already over 3 hours at your easy pace." : far >= topOut * shMax - 1.5 ? "that's as far as is safe on " + r1(topOut) + " mi a week." : "that's the safe climb in " + N + " weeks."); }
  const workMax = Math.max(0, ...weeks.flatMap(w => w.days.flatMap(d => d.sessions.filter(s => s.type === "workout").map(s => s.mi || 0))));
  // NEW24 (Dec 26): a marathon plan whose longest run stays under 16 mi says so before they build it, with what would help
  const dayCap = capOf(longDay), farStop = dayCap && far >= dayCap - .5 ? "day" : far >= tCap - .5 ? "time" : W && W <= far + .5 ? "own" : !L.short && !capped && top >= want - .5 ? "miles" : "safe";
  const longNote = NEW24 && race && goal === "marathon" && far > 0 && far < 16 && !farNote && !/longest run/.test(extra) ? "Your longest run before race day is " + far + " mi. Most marathon plans reach 18 mi or more" +
    (farStop === "day" ? ", but yours is at the limit you set for that day." : farStop === "time" ? ", but yours already takes over 3 hours at your easy pace." : farStop === "own" ? ", but you picked a shorter one." : farStop === "miles" ? ", but yours is as far as is safe on " + r1(topOut) + " mi a week. With more weekly miles it can build further."
    : ", but that's too big a jump from where you are now in " + N + " week" + (N === 1 ? "" : "s") + ". With a later race it can build further.") + " Plan on walk breaks on race day." : "";
  const info = {...(longNote ? {longNote} : {}), far, workMax, farAuto: auto || far, farMin: ask ? farMin : Math.min(far, Math.max(LONG_LOW[goal], workMax)), farAsk: ask, farNote, current: C, peak: want, asked, top: r1(topOut), capped, cycle: cyc, ramp: curve.r, weeks: N, phases, lowDays: below > 0 ? half(below) : 0, extra,
    note: extra ? extra : capped ? (race ? "Your race is " + N + " week" + (N === 1 ? "" : "s") + " away, so your plan tops out at " + r1(top) + " mi a week instead of " + r1(want) + ": the safe climb from " + r1(C) + "."
      : "In " + N + " weeks your plan tops out at " + r1(top) + " mi a week instead of " + r1(want) + ": the safe climb from " + r1(C) + ".") : ""};
  if (p.walkRun) walkRuns(weeks);
  return {weeks, info};
}
/* Jan 1, 2027: someone who told sign-up they run little or nothing (p.walkRun, under 8 miles a week, new plans only) gets run and walk
   minutes they can follow, not "conversational the whole way". The miles, days and workouts stay exactly the same; only the words on the
   easy and long runs change: 1 min of running while weeks are under 6 miles, 3 min up to 9, then running with walk breaks if needed. */
function walkRuns(weeks){
  let top = 0;
  weeks.forEach(w => { top = Math.max(top, w.miles || 0);   // never back to shorter runs in a lighter or taper week
    const txt = top < 6 ? "Run 1 min, walk 1 to 2 min, easy the whole way" : top < 9 ? "Run 3 min, walk 1 min, easy the whole way" : "Easy, conversational the whole way. Walk breaks are fine";
    w.days.forEach(d => d.sessions.forEach(s => { const st = s.steps && s.steps[0]; if (!Array.isArray(st)) return;
      if ((s.type === "easy" && top < 9 && /^Easy, /.test(st[0])) || (s.type === "long" && top < 20 && /^Easy, conversational/.test(st[0]))) s.steps = [[txt].concat(st.slice(1))].concat(s.steps.slice(1));
    })); });
}
const finishPlan = plan => applyPaces(applyOrder(applyVenues(applyStart(applySkips(applyHurt(applyPause(applyAdds(applyEvents(applyBusy(applySwaps(applyCustom(liftProg(frTidy(plan))))))))))))));   // skips (#514), busy days and races (#519)
function buildRun3(p, today){
  const vd = vdotFrom(p), f = vdotPaces(vd.v), P = {...f.pace}, goal = p.goal;
  const goalSec = goal !== "fitness" && p.goalSec ? p.goalSec : null;
  P.G = goalSec ? goalSec / RACES[goal].mi : goal !== "fitness" ? predOf(f.pred, goal) / RACES[goal].mi : P.T;
  let start = p.start || mondayOf(today), N, raceDate = null;
  if (goal !== "fitness" && p.raceDate){ raceDate = p.raceDate; N = Math.floor(daysBetween(start, raceDate) / 7) + 1; const mw = NEW21 ? RUN3_MAXW : 24; if (N > mw){ start = addDays(mondayOf(raceDate), -(mw - 1) * 7); N = mw; } }
  else N = 12;
  N = Math.max(1, N);
  const r = run3({p, start, N, raceDate, C: Math.max(3, +p.weekly || 0), L0: +p.longest > 0 ? +p.longest : Math.max(3, (+p.weekly || 0) * .3), P});
  return {profile: p, P, pred: f.pred, weeks: r.weeks, start, raceDate, created: today, v3: {...r.info, vdot: f.vdot, estPace: vd.est}};
}
// an older running plan built on or after V3_FROM: the weeks from V3_FROM on are rebuilt the v3 way, carrying on from what the
// weeks before had (miles, long run, phase), with the member's own days, lifting and paces. Past weeks never change.
function migrate3(plan, p, today){
  if (!plan || !isRun3(p) || v3On(p) || today < V3_FROM) return plan;
  const k0 = plan.weeks.findIndex(w => w.start >= V3_FROM); if (k0 < 0) return plan;
  const prev = plan.weeks.slice(0, k0), rest = plan.weeks.slice(k0);
  if (rest.every(w => /Taper|Race/.test(w.phase))) return plan;   // only the taper left: keep it
  const pre = prev.filter(w => !/Taper|Race/.test(w.phase)).slice(-2);
  const C = pre.length ? Math.max(...pre.map(w => w.miles)) : Math.max(3, +p.weekly || 0);
  const longs = prev.flatMap(w => w.days.flatMap(d => d.sessions.filter(s => s.type === "long").map(s => s.mi || 0)));
  const L0 = Math.max(+p.longest || 3, ...longs);
  const noBase = prev.length > 0 && /Build|Peak/.test(prev[prev.length - 1].phase);
  const r = run3({p, start: rest[0].start, N: rest.length, raceDate: plan.raceDate, C, L0, P: plan.P, n0: k0, noBase, legacyLifts: true});
  plan.weeks = prev.concat(r.weeks); plan.v3 = {...r.info, from: rest[0].start, migrated: true};
  return plan;
}

/* ============ multisport + single-sport plans (HYROX, triathlon, swim, bike) ============
   Same weekly shape as running plans. Each session has `min` (planned minutes); run sessions keep
   `mi` and a pace key so paces, feedback and heat work as usual. Weekly hours ramp like running miles
   (every 4th week lighter), then taper. Effort is described in plain words. */
const SWIM_PACE = {new: 165, ok: 130, strong: 105};   // seconds per 100 yd including short rests
const TAPER_W = {everyday: [], hyrox: [.6], tri_sprint: [.6], tri_olympic: [.65], tri_half: [.75, .55], tri_full: [.75, .6, .45], swim: [.6], bike: [.65]};
const LONG_RIDE = {tri_sprint: 100, tri_olympic: 150, tri_half: 225, tri_full: 330};   // peak long ride, minutes
const TRI_NEED = {tri_half: [180, 11, 2100], tri_full: [300, 16, 3500]};   // what a finisher's plan typically reaches before the taper: [long ride min, long run mi, long swim yd]
const LONG_RUN_CAP = {hyrox: 9, tri_sprint: 6, tri_olympic: 9, tri_half: 13, tri_full: 18};
const hm = m => { m = Math.round(m / 5) * 5; return m >= 60 ? Math.floor(m / 60) + " h" + (m % 60 ? " " + (m % 60) + " min" : "") : m + " min"; };
/* A ride's or swim's lines add up to its title (Dec 21, Build 11; pv 4 plans only). The set used to be the same whatever the session's
   length: a "1 h" interval ride listed 85 min and a "650 yd" technique swim 1,200. s.mk says which set it is; fitSteps writes the lines
   for s.min or s.yd, which never change here, so the week's load stays as planned. Rests count between reps, not after the last one.
   step (adaptMulti): 1 = one rep more when it fits, -1 = at least one fewer. tests/plan_steps_add_up.mjs */
const RIDE_SETS = {   // [minutes on, minutes easy between], the usual one first; the most hard minutes that fit win, up to cap
  triBuild: {cap: 32, sets: [[8, 4], [8, 3], [6, 3]], say: "hard (effort 7–8 of 10)"}, triPeak: {cap: 36, sets: [[12, 4], [10, 4], [8, 3], [6, 3]], say: "at race effort"},
  bikeBuild: {cap: 30, sets: [[6, 6], [6, 4], [6, 3]], say: "hard (effort 7–8 of 10)"}, bikePeak: {cap: 36, sets: [[12, 12], [12, 6], [10, 5], [8, 4], [6, 3]], say: "hard (effort 7–8 of 10)"}};
function fitRide(T, mk, step){
  if (mk.k === "tempo"){ const e = T < 30 ? 5 : 10; return ["Warm up " + e + " min", (T - 2 * e) + " min at a steady, focused effort (6 of 10)", "Cool down " + e + " min"]; }
  if (mk.k === "spin" || mk.k === "cadence"){
    const on = mk.k === "spin" ? .5 : 1, len = n => n * on + (n - 1) * 2, full = mk.k === "spin" ? 6 : 8;
    let n = step && mk.n ? Math.max(2, mk.n + step) : full; while (n > 2 && T - len(n) < 10) n--;
    if (on === .5 && n % 2) n += T - len(n + 1) >= 10 && step >= 0 ? 1 : -1;   // 30 s reps go in pairs, so the lines stay whole minutes
    mk.n = n; return [(T - len(n)) + " min easy riding", n + (on === .5 ? " × 30 s fast cadence" : " × 1 min high cadence (100+ rpm)") + ", 2 min easy between"];
  }
  const R = RIDE_SETS[mk.k], was = mk.n ? mk.n * mk.on : 0; let best = null;
  const tryIn = (wu, cd) => { const M = T - wu - cd; R.sets.forEach(([on, off]) => { let n = Math.min(Math.floor((M + off) / (on + off)), Math.floor((step > 0 ? Math.max(R.cap, was + on) : R.cap) / on));
    if (step && was && on === mk.on) n = Math.min(n, mk.n + step);
    if (n < 2 || (step < 0 && was && n * on >= was) || (best && n * on <= best.n * best.on)) return;
    best = {n, on, off, wu, cd, left: M - n * on - (n - 1) * off}; }); };
  tryIn(T >= 60 ? 15 : 10, T >= 60 ? 10 : 5); if (!best || (step > 0 && best.n * best.on <= was)) tryIn(10, 5);
  if (!best) return ["Warm up 10 min", (T - 15) + " min at a steady, focused effort (6 of 10)", "Cool down 5 min"];
  mk.n = best.n; mk.on = best.on; const easy = best.left > 5 ? best.left : 0;   // what's left over: a longer cool-down, or its own easy block
  return ["Warm up " + best.wu + " min", best.n + " × " + best.on + " min " + R.say + ", " + best.off + " min easy between", ...(easy ? [easy + " min easy (zone 2)"] : []), "Cool down " + (best.cd + (easy ? 0 : best.left)) + " min"];
}
function fitSwim(y, mk){
  const reps = (Y, wu, cd) => { const left = Y - wu - cd; return [Math.floor(left / 100), left % 100]; };   // [100s, the odd 50 for the cool-down]
  if (mk.k === "long"){   // mk.cap: how far to swim without stopping; anything past it is easy 100s
    const [wu, cd] = y >= 1000 ? [300, 200] : y >= 600 ? [200, 100] : [100, 100], main = Math.min(y - wu - cd, Math.max(500, mk.cap)), left = y - wu - cd - main, n = left >= 200 ? Math.floor(left / 100) : 0;
    return ["Warm up " + wu + " easy", "Continuous " + main + " yd " + mk.say, ...(n ? [n + " × 100 easy, 20 s rest"] : []), "Cool down " + (cd + left - n * 100)];
  }
  if (mk.k === "threshold"){ const [wu, cd] = y >= 1500 ? [500, 300] : y >= 1200 ? [400, 300] : y >= 700 ? [200, 200] : [100, 100], [n, odd] = reps(y, wu, cd);
    return ["Warm up " + wu, n + " × 100 at threshold (fast but repeatable), 10–15 s rest", "Cool down " + (cd + odd)]; }
  if (mk.k === "strong"){ const [wu, pull, cd] = y >= 1100 ? [300, 200, 200] : y >= 600 ? [200, 100, 100] : [100, 0, 100], [n, odd] = reps(y, wu + pull, cd);
    return ["Warm up " + wu + " easy", n + " × 100 strong (effort 7 of 10), 15 s rest", ...(pull ? [pull + " easy pull"] : []), "Cool down " + (cd + odd)]; }
  if (mk.k === "drill200" && y >= 1500){ const left = y - 900, n = Math.floor(left / 200), odd = left % 200;
    return ["Warm up " + (300 + (odd >= 100 ? 100 : 0)), "8 × 50 drill/swim by 25, 15 s rest", n + " × 200 steady, 20 s rest", "Cool down " + (200 + odd % 100)]; }
  const [wu, d, cd] = y >= 1200 ? [200, 8, 200] : y >= 900 ? [200, 6, 100] : [100, 4, 100], left = y - wu - d * 50 - cd, n = left >= 200 ? Math.floor(left / 100) : 0;
  return ["Warm up " + wu + " easy", d + " × 50 drill/swim by 25, 15 s rest", ...(n ? [n + " × 100 steady, 20 s rest"] : []), "Cool down " + (cd + left - n * 100)];
}
function fitSteps(s, step){
  if (!s.mk) return s;
  if (s.mk.k === "v"){ const m = s.mk, v = s.type === "swim" ? s.yd >= V_YD && VS[m.id](s.yd, m.L, m.nw, m.kk) : s.min >= V_MIN && VR[m.id](s.min, m.L);
    if (v && !/-\d/.test(v[1].join("|"))){ s.steps = v[1].map(x => [x, null, null]); s.title = (/^(Lighter|Easier)/.test(s.title) ? s.title.split(" · ")[0] : v[0]) + " · " + (s.type === "swim" ? s.yd + " yd" : hm(s.min)); return s; }
    s.mk = {...m.was}; s.title = m.ot.replace(/ · [^·]*$/, " · " + (s.type === "swim" ? s.yd + " yd" : hm(s.min))); }
  s.mk = {...s.mk}; s.steps = (s.type === "swim" ? fitSwim(s.yd, s.mk) : fitRide(s.min, s.mk, step || 0)).map(x => [x, null, null]);
  if (s.type === "bike") s.title = s.title.replace(/ · [^·]*$/, " · " + hm(s.min));   // a 40 min interval ride was called "45 min"
  return s;
}
/* Lifting days the athlete pinned in setup (0 = Mon … 6 = Sun), cleaned: whole days, no repeats, at most 4. Empty = the plan picks. */
/* p.ownWeek (Nov 30): the athlete laid out their week day by day, so every ticked lifting day counts (up to 7) and the plan
   follows the ticks exactly, a run and a lift on the same day included. Profiles without it build exactly as before. */
const liftPins = p => { const l = Array.isArray(p.liftDays) ? [...new Set(p.liftDays.map(Number).filter(d => Number.isInteger(d) && d >= 0 && d <= 6))] : [];
  return p.ownWeek ? l.sort((a, b) => a - b) : l.slice(0, 4); };
/* Cardio days the athlete picked for an everyday strength plan (p.cardioDays, Nov 29: a member couldn't move his cardio).
   Same cleaning as lifting days, sorted. Empty = the plan picks, exactly as before. Only everyday (strength + cardio) plans use it. */
/* Running miles a week to keep on an everyday strength plan (p.keepMi, Nov 30: a member who lifts first but still runs
   distance asked to keep their mileage). Only with Running as the cardio. 0 = off, so every plan without it builds exactly as before. */
const KEEP_MI = [6, 50];
const keepMiOf = p => p && p.goal === "everyday" && p.cardio === "run" && +p.keepMi > 0 ? Math.max(KEEP_MI[0], Math.min(KEEP_MI[1], Math.round(+p.keepMi))) : 0;
/* Your own sport (Dec 6, 2026; Matthew: "add a 'other' box and then you can type in what you do whether its crossfit, orange theory,
   pilates, etc"): an everyday plan whose cardio is p.cardio "own" schedules the member's own sport, by the name they typed
   (p.otherSport, plain text, 30 characters), on the cardio days, with lifting and rest planned around it. */
const ownSport = p => p && p.goal === "everyday" && p.cardio === "own" ? String(p.otherSport || "").replace(/[<>"`\u0000-\u001f]/g, "").replace(/\s+/g, " ").trim().slice(0, 30) : "";
const cardioPins = p => Array.isArray(p.cardioDays) ? [...new Set(p.cardioDays.map(Number).filter(d => Number.isInteger(d) && d >= 0 && d <= 6))].sort((a, b) => a - b) : [];
/* Drills for your sport (Dec 7, 2026; Matthew: "the soccer players and anything else should get like drills or stuff in their plan, im
   not the biggest soccer fan so dont base everything off of that but just in general"). The sport an own-sport member typed
   (ownSport) maps to a family by keyword (sportFamily). Each family gives three things, all inside the week the plan already has:
   1. practice days: a short warm-up, "Your <sport> practice or game", and an optional 10-15 min block of simple solo drills that
      changes with the phase (Foundation, Build, Push); lighter weeks drop the extra block
   2. one sport-support session a week (speed & agility, rounds, climber's strength...), in place of the last of their sport sessions:
      same day, same minutes. Only when the week has 2 or more sport sessions, so nobody loses their only one
   3. lift days tilted toward the sport: one or two exercises swapped for ones in EX_GROUPS (so the swap sheet still offers
      alternatives), with a line in the why
   Conservative by design: full recovery between sprints, no max sprints or deep jumps for beginners (p.fitLevel "new" or
   liftExp "New"), no fingerboard for climbers. Unknown sports get a general athletic version. Members' check-offs are keyed by day
   and slot, and every session stays on the day and slot it had, so existing plans keep their shape (PLAN_V unchanged). */
const SPORT_FAM = [
  ["field", /\b(soccer|futsal|football|footy|rugby|lacrosse|field hockey|hurling|camogie|gaelic|gaa|ultimate|frisbee|aussie rules|afl|australian rules)\b/],
  ["court", /\b(basketball|bball|hoops|tennis|pickleball|padel|volleyball|badminton|squash|racquetball|racketball|table tennis|ping pong|netball|handball|dodgeball)\b/],
  ["ice", /\b(ice hockey|hockey|ringette|bandy)\b/],
  ["combat", /\b(boxing|boxer|mma|bjj|jiu ?-?jitsu|ju ?-?jitsu|jujitsu|wrestling|wrestler|judo|karate|muay thai|kick ?boxing|taekwondo|tae kwon do|krav maga|grappling|sambo|martial arts?|kung fu|capoeira|sparring)\b/],
  ["climb", /\b(climb|climbing|climber|bouldering|boulder)\b/],
  ["func", /\b(crossfit|cross fit|f45|orangetheory|orange theory|otf|boot ?camp|hiit|barry'?s|functional fitness|kettlebells?|group fitness|body ?pump|les mills)\b/],
  ["mind", /\b(yoga|pilates|reformer|barre|tai chi|stretching|mobility)\b/],
  ["dance", /\b(dance|dancing|dancer|zumba|ballet|hip ?hop|salsa|ballroom|cheer|cheerleading|tango|bachata)\b/],
  ["snow", /\b(ski|skis|skiing|snowboard|snowboarding|skate|skating|skater|rollerblading|inline skating)\b/],
  ["paddle", /\b(rowing|row|rower|crew|kayak|kayaking|canoe|canoeing|paddle|paddling|paddleboard|paddleboarding|sup|dragon ?boat|surf|surfing)\b/],
  ["golf", /\b(golf|golfing|disc golf)\b/],
  ["hike", /\b(hike|hikes|hiking|ruck|rucking|backpacking|trek|trekking|mountaineering|walking)\b/]
];
const SPORT_FAMS = ["field", "court", "ice", "combat", "climb", "func", "mind", "dance", "snow", "paddle", "golf", "hike", "general"];
const sportFamily = name => { const t = String(name || "").toLowerCase().replace(/[^a-z0-9' ]+/g, " "); const f = SPORT_FAM.find(([, re]) => re.test(t)); return f ? f[0] : "general"; };
const FOOT_RE = /\b(soccer|futsal)\b/, GRAPPLE_RE = /\b(bjj|jiu ?-?jitsu|ju ?-?jitsu|jujitsu|wrestling|wrestler|judo|grappling|sambo)\b/;
/* practice-day text per family: [warm-up, practice label, [Base A, Base B], [Build A, Build B], [Push A, Push B], why] */
const PRACTICE = {
  field: ["Warm-up 10 min: easy jog, leg swings, skips, side shuffles and 3 build-ups", "practice or game",
    [["Ball mastery: toe taps, sole rolls, inside-outside touches, 30 s each, both feet", "Ball skills: 5 min of the basic catch, pass or stick work for your sport, both sides"], "Wall passing: pass against a wall and control it, 50 with each foot or hand"],
    [["First touch: pass against a wall, take it across your body with one touch, 3 × 3 min", "Catch on the move: pass to a wall, move, receive, 3 × 3 min"], "Change of direction: 4 cones 5 m apart, weave and cut at each, 6 goes, walk back"],
    [["One-touch wall passes with both feet, 3 × 2 min, then 5 finishes at a target", "Game-speed skill work: 3 × 2 min of your main skill at full focus, 1 min rest"], "Reactive cuts: 6 × 10 m, change direction on a cue (a clap or a phone timer), walk back"],
    "Your practice or game is the main event. A proper warm-up gets your legs ready to sprint and change direction, and the solo drills sharpen your touch on days you train alone."],
  court: ["Warm-up 8–10 min: easy movement, leg swings, side shuffles, a few split steps and quick starts", "practice or game",
    ["Footwork: a ladder or a line on the floor, quick in-and-outs and side steps, 4 × 30 s", "Skill reps: your basic touch on your own (form shooting close in, or hitting against a wall), 8 min, slow and clean"],
    ["Split step and first step: 8 × split step, then 2 quick steps left or right, walk back", "Lateral shuffles: 6 × 5 m out and back, stay low, chest up"],
    ["Reactive footwork: 8 × split step, go on a cue (a clap or a timer), recover to the middle", "Skill on tired legs: 30 s shuffles, then 1 min of skill reps, 4 rounds"],
    "Your games and practices are the main event. Quick feet, a sharp split step and clean landings are what the drills build."],
  ice: ["Warm-up off the ice 8–10 min: easy cardio, leg swings, hip openers, lateral lunges", "practice or game",
    ["Stickhandling: a ball and your stick on a smooth floor, 4 × 1 min, eyes up", "Single-leg balance: 3 × 30 s each leg, knee bent like your skating stance"],
    ["Skater hops: 3 × 6 each side, stick each landing", "Stickhandling through cones or shoes, 4 × 1 min"],
    ["Quick hands: 6 × 20 s stickhandling as fast as you stay clean, 40 s rest", "Lateral bounds: 3 × 5 each side, push off strong, land soft"],
    "Your ice time is the main event. Off the ice, balance and side-to-side power carry straight into your stride."],
  combat: ["Warm-up 8–10 min: skipping rope or bouncing on your toes, arm circles, hip openers, light shadowboxing", "class or session",
    ["Shadowboxing: 3 × 2 min, slow and sharp, jab and cross, back to guard every time", "Footwork: 3 × 2 min stepping in, out and to the sides, always in stance"],
    ["Technique rounds: 3 × 3 min of jab-cross combinations, add a slip after each", "Footwork angles: 3 × 2 min, step off the line after every combination"],
    ["Shadow rounds at pace: 4 × 3 min, 1 min rest, crisp, not wild", "Defense rounds: 3 × 2 min, slip, roll and counter"],
    "Your classes are the main event. Solo technique rounds build clean habits that hold up when you're tired."],
  grapple: ["Warm-up 8–10 min: easy cardio, neck and shoulder circles, hip escapes (shrimps), bridges", "class or rolling",
    ["Solo movement: shrimps, bridges and technical stand-ups, 3 × 1 min each", "Sprawls and level changes: 3 × 8, controlled"],
    ["Solo drill rounds: 4 × 2 min of shrimps, sit-outs and sprawls", "Grip: dead hang from a bar, 3 × 20–30 s"],
    ["Flow rounds: 4 × 2 min of your solo movements at match pace, 1 min rest", "Hip escapes and stand-ups: 3 × 1 min, smooth and quick"],
    "Your classes are the main event. Solo movement drills build clean habits that hold up when you're tired."],
  climb: ["Warm-up 10 min: easy cardio, arm circles, band pull-aparts, then a few climbs well below your limit", "session",
    ["Quiet feet: climb 4 easy routes or problems placing each foot without a sound", "Down-climbing: climb down 3 easy ones, slow and controlled"],
    ["Route reading: look through each climb before you start, then climb it without stopping", "Easy laps: 3 × 3 min on easy terrain, stay relaxed"],
    ["Work your project in pieces, rest 3 min between goes", "4 easy problems back to back, 4 rounds, rest 4 min"],
    "Climbing is the main event. Quiet feet and easy volume build skill without overloading your fingers."],
  func: ["Warm-up 5–10 min before class: easy row or bike, then hips, ankles and shoulders", "class or workout",
    ["Movement quality: 3 × 5 slow air squats with a pause, 3 × 5 slow push-ups", "Mobility: ankles, hips and upper back, 2 min each"],
    ["Skill practice at a light weight: 10 min on a lift or gymnastics move you want to clean up", "Mobility: ankles, hips and upper back, 2 min each"],
    ["Pacing practice: 3 × 3 min at a pace you could hold for 20 min, 1 min rest", "Mobility: ankles, hips and upper back, 2 min each"],
    "Your class is the main event. A real warm-up and a little skill work keep you moving well as the intensity climbs."],
  mind: ["Arrive a few minutes early: 5 min of easy movement (cat-cow, hip circles, slow squats)", "class or session",
    ["Breathing: 3 min of slow nasal breathing with a slow exhale", "Balance: single-leg stand, 3 × 30 s each side"],
    ["Hold practice: 3 × 30 s of the pose or position you find toughest", "Balance with your eyes closed, 3 × 20 s each side"],
    ["Flow: a 10 min sequence you know, smooth and continuous", "Core control: 3 × 8 slow dead bugs each side"],
    "Your class is the main event. A short focus block builds the balance and control you use in it."],
  dance: ["Warm-up 8–10 min: easy movement, ankle circles, calf raises, leg swings, a few small jumps", "class, rehearsal or session",
    ["Ankles: 2 × 15 slow single-leg calf raises each side", "Balance: relevé or single-leg hold, 3 × 30 s each side"],
    ["Turns and spotting: 5 min practising your turns slowly", "Landings: 3 × 5 small jumps, land soft and quiet"],
    ["Stamina: dance your routine twice through at full energy, rest 2 min", "Jump and stick: 3 × 5, then 2 × 30 s quick feet"],
    "Dancing is the main event. Strong ankles and soft landings keep your feet and knees happy as the hours add up."],
  snow: ["Warm-up 8–10 min: easy movement, leg swings, hip circles, 10 bodyweight squats", "session",
    ["Single-leg balance: 3 × 30 s each leg, knee soft", "Wall sit: 3 × 30 s"],
    ["Skater hops: 3 × 6 each side, stick each landing", "Balance on a pillow or folded towel, 3 × 30 s each leg"],
    ["Side-to-side hops over a line, 4 × 20 s, 40 s rest", "Wall sit: 3 × 45 s"],
    "Your time out there is the main event. Leg stamina and balance let you stay sharp to the end of the day."],
  paddle: ["Warm-up 8–10 min: easy paddling or rowing machine, arm circles, band pull-aparts, trunk rotations", "session",
    ["Technique: 5 min of slow, full strokes, power from your legs and trunk", "Mobility: hips, upper back and hamstrings, 2 min each"],
    ["Rate steps: 3 × 3 min, a little quicker each one, stay smooth", "Mobility: hips, upper back and hamstrings, 2 min each"],
    ["Starts: 6 × 10 quick strokes from still, full rest", "Steady 10 min at the pace you would race"],
    "Time on the water is the main event. Smooth technique and a strong trunk carry you further for the same effort."],
  golf: ["Warm-up 8–10 min: arm circles, trunk turns, hip openers, then easy half swings", "round or range session",
    ["Putting: 10 putts from 3 ft, then 10 from 6 ft", "Rotation: 2 × 8 open books each side"],
    ["Short game: 10 chips to a target, then 10 pitches", "Balance: 3 × 30 s single-leg stand each side, in your golf posture"],
    ["Pressure putts: make 5 in a row from 4 ft before you leave", "Rhythm: 10 slow-motion swings, hold the finish 3 s"],
    "Golf is the main event. Turning freely and staying balanced through the swing is what the extra work builds."],
  hike: ["Warm-up 5–10 min: easy walking, ankle circles, leg swings", "outing",
    ["Step-ups on a stair: 2 × 10 each leg", "Ankles: 2 × 15 calf raises, slow on the way down"],
    ["Stairs: 10 min up and down steadily, a light pack if you like", "Slow step-downs: 3 × 8 each leg"],
    ["Stairs with your pack: 15 min steady", "Slow step-downs: 3 × 10 each leg"],
    "Time on your feet is the main event. Strong calves and slow step-downs make the downhills easier on your knees."],
  general: ["Warm-up 5–10 min: easy movement, then a few stretches for what you'll use most", "session, whatever the class or workout is",
    ["Balance: single-leg stand, 3 × 30 s each side", "Mobility: hips, ankles and upper back, 2 min each"],
    ["Quick feet: 4 × 20 s side to side, 40 s rest", "Core: 3 × 30 s side plank each side"],
    ["Skill practice: 10 min on the part of your sport you want to get better at", "Quick feet: 4 × 20 s side to side, 40 s rest"],
    "Doing what you enjoy keeps you consistent. Your lifting and rest days are planned around it."]
};
const famKey = (fam, sport) => fam === "combat" && GRAPPLE_RE.test(String(sport).toLowerCase()) ? "grapple" : fam;
function practiceSteps(fam, sport, ph, light, newbie, k){
  const P = PRACTICE[famKey(fam, sport)] || PRACTICE.general, sp = sport ? sport : "own";
  const set = P[ph === "Peak" ? 4 : ph === "Build" ? 3 : 2], pick = d => Array.isArray(d) ? d[fam === "field" && FOOT_RE.test(String(sport).toLowerCase()) ? 0 : 1] : d;
  const JUMPY = /Skater hops|Lateral bounds|Side-to-side hops|Jump and stick/;   // beginners get the other drill (or a Foundation one)
  let drill = pick(set[k % 2]); if (newbie && JUMPY.test(drill)){ drill = pick(set[(k + 1) % 2]); if (JUMPY.test(drill)) drill = pick(P[2][k % 2]); }
  const steps = [P[0], "Your " + sp + " " + P[1]];
  if (light) steps.push("Lighter week: an easier session or a shorter one, and skip the extra drills");
  else steps.push("Optional, " + (newbie ? "10 min" : "10–15 min") + " on your own: " + drill, "Go by feel. Keep at least one session a week a little easier");
  return {steps, why: P[5]};
}
/* the weekly sport-support session: [title, steps, why] for the family at this phase. n(b, bu, pk) picks a number by phase
   (lighter weeks use the Foundation number); beginners get fewer reps and no all-out efforts. */
/* the short name the Plan day label and the session chip show for a support session (in place of the cardio type's "Circuit") */
const SUPPORT_LABEL = {"Speed & agility": "Speed & agility", "Rounds conditioning": "Rounds", "Climber's strength": "Climber's strength", "Easy cardio + mobility": "Easy cardio + mobility",
  "Strength & cardio balance": "Strength & cardio", "Jumps, ankles & stamina": "Jumps & ankles", "Legs & balance": "Legs & balance", "Paddler's engine & trunk": "Paddler's engine",
  "Rotation & mobility": "Rotation & mobility", "Hill legs": "Hill legs", "Athletic base": "Athletic base"};
function supportSession(fam, sport, ph, light, newbie){
  const n = (b, bu, pk) => light || ph === "Base" ? b : ph === "Build" ? bu : pk, nb = (x, y) => newbie ? y : x;
  const cool = "Cool down: easy walk, then stretch hips, hamstrings and calves", lt = light ? ["Lighter week: keep every rep smooth"] : [];
  const f = famKey(fam, sport);
  if (f === "field" || f === "court" || f === "ice"){
    const sprint = newbie ? n(4, 5, 6) + " × 15 m build-ups to about 80%, walk back" : ph === "Base" || light ? n(6, 6, 6) + " × 20 m build-ups to about 90%, walk back" : n(6, 6, 8) + " × 20 m sprints, fast and relaxed (effort 7–8 of 10), walk back for full recovery";
    const cod = f === "field" ? (newbie ? "Change of direction: 4 × 5-10-5 shuttle at a steady speed, walk 60 s between" : "Change of direction: " + n(4, 6, 6) + " × 5-10-5 shuttle, walk 60 s between")
      : f === "court" ? "Lateral: " + nb(n(4, 6, 8), 4) + " × shuffle 5 m and back, then 5 m forward, walk back"
      : "Crossover steps: " + nb(n(4, 6, 6), 4) + " × 5 m each way, then 10 m forward, walk back";
    const plyo = newbie || light || ph === "Base" ? "Landings: 3 × 5 low pogo hops, then 3 × 5 squat jumps, stick each landing"
      : f === "ice" ? "Skater bounds: 3 × " + n(5, 5, 6) + " each side, stick each landing"
      : ph === "Build" ? (f === "court" ? "Plyo: 3 × 5 split step into a lateral jump each side, stick the landing" : "Plyo: 3 × 5 lateral bounds each side, stick the landing")
      : "Plyo: 3 × 4 tuck jumps or box jumps, full rest";
    return ["Speed & agility", ["Warm-up 10 min: easy jog, leg swings, skips, side shuffles", "Footwork 5 min: quick feet on a ladder or a line, in-and-outs and side steps", sprint, cod, plyo, ...lt, cool],
      "Short sprints with full rest, quick changes of direction and clean landings build the speed your games need. Full rest keeps every rep sharp."];
  }
  if (f === "combat" || f === "grapple"){
    const move = f === "grapple" ? "shrimps, sprawls, bear crawls and technical stand-ups" : "shadowboxing, or skipping rope";
    const rounds = newbie ? n(3, 4, 4) + " × 2 min rounds, 1 min rest: steady " + move
      : ph === "Base" || light ? n(4, 5, 6) + " × 3 min rounds, 1 min rest: steady " + move
      : ph === "Build" ? n(4, 5, 6) + " × 3 min rounds, 1 min rest: 2 min steady, then 1 min fast (effort 7–8 of 10). " + move.replace(/^./, c => c.toUpperCase())
      : n(4, 5, 6) + " × 3 min rounds, 1 min rest: a 10 s burst at the top of every minute (effort 7–8 of 10), steady between. " + move.replace(/^./, c => c.toUpperCase());
    return ["Rounds conditioning", ["Warm-up 8 min: skipping rope or bouncing on your toes, arm circles, hip openers", rounds,
      "Core: 3 × 20 s hollow hold, then 3 × 8 dead bugs each side", "Neck: 2 × 10 s gentle holds, pushing your head into your hand front, back and each side", ...lt, "Cool down: easy walk, stretch shoulders and hips"],
      "Your sport comes in rounds. Training in rounds with short rests builds the kind of stamina it uses, and a strong trunk and neck help you take contact."];
  }
  if (f === "climb") return ["Climber's strength", ["Warm-up 5 min: easy cardio, arm circles, band pull-aparts",
      "Push to balance your pulling: push-ups 3 × " + nb(n(8, 10, 12), 8) + (newbie ? " (on your knees is fine)" : ""), "Shoulders: band external rotations 3 × 12 each side, then face pulls or band pull-aparts 3 × 15",
      "Wrists: reverse wrist curls with a light weight, 2 × 15", newbie ? "Core: dead bugs 3 × 8 each side" : "Core: hanging knee raises 3 × " + n(6, 8, 8) + " (or dead bugs 3 × 8 each side)",
      ...(newbie ? ["No fingerboard for now: climbing itself is plenty of finger training at first"] : []), ...lt, "Easy cardio " + n(15, 20, 20) + " min to finish: bike, rower or a brisk walk"],
    "Climbing is almost all pulling. Pushing and shoulder work keep things balanced, which is kinder to your shoulders and elbows."];
  if (f === "func") return ["Easy cardio + mobility", ["Easy cardio " + n(20, 25, 30) + " min: bike, rower or a brisk walk, you can talk in sentences", "Mobility 10 min: ankles, hips, upper back and shoulders",
      "Core: 3 × 30 s side plank each side, 3 × 8 dead bugs each side", ...lt, "Cool down: easy stretch"],
    "Your classes already bring the intensity. One easy session builds the aerobic base that helps you recover between rounds and between classes."];
  if (f === "mind") return ["Strength & cardio balance", ["Warm-up 5 min: easy movement", "Easy cardio " + n(20, 20, 25) + " min: brisk walk, bike or rower, you can talk in sentences",
      "Pull and carry: band or dumbbell row 3 × 12, then farmer's carry 3 × 30 m", "Balance: single-leg stand 3 × 30 s each side, eyes on a fixed point", ...lt, "Cool down: easy stretch"],
    "Yoga and Pilates build mobility and control. This adds steady cardio, pulling and carrying to round you out."];
  if (f === "dance") return ["Jumps, ankles & stamina", ["Warm-up 5 min: easy movement, ankle circles", "Ankles: 3 × " + nb(15, 10) + " single-leg calf raises each side, slow on the way down",
      newbie ? "Landings: 3 × 5 small pogo hops, quiet landings" : "Landings: 3 × 5 pogo hops, then 3 × 5 jump and stick, quiet landings", "Balance: 3 × 30 s single-leg stand each side (eyes closed to make it harder)",
      "Stamina: " + n(15, 20, 20) + " min of steady cardio or nonstop dancing at a pace you can talk at", ...lt, "Cool down: easy stretch, calves and hips"],
    "Strong ankles, soft landings and steady stamina help you dance for hours with less wear on your feet and knees."];
  if (f === "snow") return ["Legs & balance", ["Warm-up 5 min: easy cardio", "Wall sit: 3 × " + nb(n(30, 45, 60), 30) + " s", "Lateral lunges: 3 × 8 each side",
      "Single-leg balance: 3 × 30 s each leg, then again on a folded towel", ...(newbie ? [] : ["Skater hops: 3 × " + n(5, 6, 8) + " each side, stick each landing"]),
      "Easy cardio " + n(15, 20, 20) + " min: a bike is ideal", ...lt, "Cool down: easy stretch, thighs and hips"],
    "Skiing, boarding and skating ask your thighs to hold a bent-knee position for minutes at a time. Wall sits, side lunges and balance work train exactly that."];
  if (f === "paddle") return ["Paddler's engine & trunk", ["Easy cardio " + n(20, 25, 30) + " min: rowing machine, bike or paddling, you can talk in sentences",
      "Trunk: Pallof press 3 × 10 each side, side plank 3 × 30 s each side", "Shoulders: band external rotations 3 × 12, face pulls 3 × 15", ...lt, "Mobility 5 min: hips, hamstrings and upper back"],
    "A strong trunk and healthy shoulders turn more of each stroke into speed, and steady cardio builds the engine behind it."];
  if (f === "golf") return ["Rotation & mobility", ["Warm-up 5 min: easy movement", "Upper back: 2 × 8 open books each side", "Hips: 2 × 8 90/90 switches",
      "Rotation: Pallof press 3 × 10 each side, then band woodchops 3 × 10 each side", "Balance: 3 × 30 s single-leg stand each side", ...lt, "Brisk walk " + n(15, 20, 20) + " min"],
    "A free-turning upper back, mobile hips and a steady base are what a repeatable swing is built on."];
  if (f === "hike") return ["Hill legs", ["Warm-up 5 min: easy walking", "Step-ups: 3 × " + nb(n(8, 10, 12), 8) + " each leg, add a pack as it gets easy", "Slow step-downs: 3 × 8 each leg",
      "Calf raises: 3 × 15, slow on the way down", ...lt, "Stairs or an incline walk: " + n(15, 20, 25) + " min, steady"],
    "Uphills need strong legs and lungs, downhills need control. Step-ups, step-downs and incline walking train both."];
  return ["Athletic base", ["Warm-up 5 min: easy movement", "Quick feet: 4 × 20 s side to side, 40 s rest", "Easy cardio " + n(20, 25, 25) + " min: bike, rower or a brisk walk",
      "Core: 3 × 30 s side plank each side, 3 × 8 dead bugs each side", ...lt, "Mobility 5 min: hips, ankles and upper back"],
    "Quick feet, steady cardio and a strong trunk carry over to almost any sport."];
}
/* lift days tilted toward the sport: [exercise at the start of a step, replacement, beginner replacement (null = leave it)], at most 2 a
   session, and only where the replacement isn't already in it. Replacements are names in EX_GROUPS, so the swap sheet still works. */
const LIFT_BIAS = {
  field: [[/^Romanian deadlift/, ph => "Nordic hamstring curl 3 × " + (ph === "Peak" ? 5 : ph === "Build" ? 4 : 3) + ", lower slowly", null], [/^Goblet squat/, "Bulgarian split squat 3 × 8 / leg", "Split squat 3 × 8 / leg"],
    [/^(Plank|Side plank)\b/, "Copenhagen plank 3 × 15 s / side", "Short-lever Copenhagen plank 3 × 15 s / side"], [/^Glute bridge/, "Single-leg glute bridge 3 × 8 / leg", "Single-leg glute bridge 3 × 8 / leg"]],
  court: [[/^Calf raise/, "Single-leg calf raise 3 × 12 / leg", "Single-leg calf raise 3 × 10 / leg"], [/^(Walking|Reverse) lunge/, "Lateral lunge 3 × 8 / side", "Lateral lunge 3 × 8 / side"],
    [/^(Curls \+ triceps|Arms superset)/, "Face pull 3 × 15", "Face pull 3 × 15"], [/^Glute bridge/, "Single-leg glute bridge 3 × 8 / leg", "Single-leg glute bridge 3 × 8 / leg"]],
  ice: [[/^(Walking|Reverse) lunge/, "Lateral lunge 3 × 8 / side", "Lateral lunge 3 × 8 / side"], [/^(Plank|Side plank)\b/, "Copenhagen plank 3 × 15 s / side", "Short-lever Copenhagen plank 3 × 15 s / side"]],
  combat: [[/^(Curls \+ triceps|Arms superset)/, "Farmer's carry 3 × 30 m", "Farmer's carry 3 × 30 m"], [/^Plank\b/, "Pallof press 3 × 10 / side", "Pallof press 3 × 10 / side"]],
  climb: [[/^Pull-ups/, "Dips 3 × 8", null], [/^(Curls \+ triceps|Arms superset)/, "Face pull 3 × 15", "Face pull 3 × 15"], [/^Lat pulldown or band row/, "Face pull 3 × 15", "Face pull 3 × 15"]],
  dance: [[/^Calf raise/, "Single-leg calf raise 3 × 12 / leg", "Single-leg calf raise 3 × 10 / leg"], [/^Glute bridge/, "Single-leg glute bridge 3 × 8 / leg", "Single-leg glute bridge 3 × 8 / leg"]],
  snow: [[/^(Walking|Reverse) lunge/, "Lateral lunge 3 × 8 / side", "Lateral lunge 3 × 8 / side"], [/^Glute bridge/, "Single-leg glute bridge 3 × 8 / leg", "Single-leg glute bridge 3 × 8 / leg"]],
  paddle: [[/^(Curls \+ triceps|Arms superset)/, "Face pull 3 × 15", "Face pull 3 × 15"], [/^Plank\b/, "Pallof press 3 × 10 / side", "Pallof press 3 × 10 / side"]],
  golf: [[/^Plank\b/, "Pallof press 3 × 10 / side", "Pallof press 3 × 10 / side"], [/^(Walking|Reverse) lunge/, "Lateral lunge 3 × 8 / side", "Lateral lunge 3 × 8 / side"]],
  hike: [[/^(Walking|Reverse) lunge/, "Step-ups 3 × 8 / leg", "Step-ups 3 × 8 / leg"], [/^(Curls \+ triceps|Arms superset)/, "Farmer's carry 3 × 30 m", "Farmer's carry 3 × 30 m"]]
};
const LIFT_FOCUS = {field: "single-leg work, hamstrings and the inner thigh", court: "calves, side-to-side legs and shoulder health", ice: "side-to-side legs and the inner thigh",
  combat: "grip and a trunk that resists twisting", climb: "more pushing and shoulder work to balance all the pulling", dance: "single-leg strength and calves",
  snow: "side-to-side and single-leg strength", paddle: "shoulder health and a trunk that resists twisting", golf: "side-to-side legs and a trunk that resists twisting", hike: "step-ups and carries"};
function liftBias(steps, fam, newbie, ph){
  const rules = LIFT_BIAS[fam]; if (!rules) return {steps, n: 0};
  const out = steps.slice(); let n = 0;
  rules.forEach(([re, rep, nrep]) => {
    if (n >= 2) return;
    const r = newbie ? nrep : rep; if (!r) return;
    const txt = typeof r === "function" ? r(ph) : r, name = txt.split(/ \d/)[0];
    if (out.some(x => x.indexOf(name) === 0)) return;
    const i = out.findIndex(x => re.test(x)); if (i < 0) return;
    out[i] = txt; n++;
  });
  return {steps: out, n};
}
/* NEW22 (plan grid, Dec 21): a heavy leg lift never the day before a hard run (tempo, race-effort, long run, race) in multisport and
   everyday plans, as run3 already does. The lift moves to a day in the same week with no lift, room for it and no hard run the next
   day (not a pinned lifting day's neighbour rule: pinned days stay put); if no day fits it becomes the upper-body session. */
const legHeavy = s => s.type === "lift" && !/light/i.test(s.title || "") && !/full body [AB]\b/.test(s.title || "") && /lower|full body|legs/i.test(s.title || "");
const hardRunS = s => !s.skipped && (s.type === "long" || s.type === "race" || (s.type === "workout" && !s.base));
function multiLegs(weeks, pins){
  const all = weeks.flatMap(w => w.days), at = new Map(all.map((d, i) => [d.date, i])), nextHard = d => { const n = all[at.get(d.date) + 1]; return !!n && n.sessions.some(hardRunS); };
  weeks.forEach(w => w.days.forEach((d, k) => {
    const j = d.sessions.findIndex(legHeavy); if (j < 0 || !nextHard(d) || pins.includes(k)) return;
    const to = w.days.find((x, m) => m !== k && !x.event && x.sessions.length < 2 && x.sessions.length > 0 && !x.sessions.some(s => s.type === "lift" || s.type === "race" || isLong(s)) && !nextHard(x) && !w.days[m - 1]?.sessions.some(legHeavy) && !w.days[m + 1]?.sessions.some(legHeavy))
      || w.days.find((x, m) => m !== k && !x.event && !x.sessions.length && !nextHard(x) && !w.days[m - 1]?.sessions.some(legHeavy) && !w.days[m + 1]?.sessions.some(legHeavy) && w.days.filter(y => !y.sessions.length).length > 1);
    const s = d.sessions.splice(j, 1)[0];
    if (to) to.sessions.push(s);
    else d.sessions.splice(j, 0, {...s, title: LIFTS.upper.title + (/ · light$/.test(s.title) ? " · light" : ""), steps: LIFTS.upper.steps.map(x => [x, null, null]), focus: undefined});
  }));
}
/* Long ride and long run on their own days (Dec 24, 2026; Boss picked version B, one "Long days" row). p.longDay is the long ride's day, as
   always. p.longRunDay is the member's own day for the long run, kept only by a triathlon plan. Without it, or when it isn't a training
   day or is the ride's day, the run goes where it always went: the first training day next to the ride, so a plan that never picked one
   is exactly the plan it was. tests/long_days.mjs */
const LONG2_GOALS = ["tri_sprint", "tri_olympic", "tri_half", "tri_full"], hasLongRun2 = p => !!p && LONG2_GOALS.includes(p.goal);
const pickedLongRun = (p, days, ride) => hasLongRun2(p) && Number.isInteger(p.longRunDay) && p.longRunDay !== ride && days.includes(p.longRunDay) ? p.longRunDay : null;
function longRunDayOf(p, days, ride){
  days = days || (p.days || []).slice().sort((a, b) => a - b); if (ride == null) ride = p.longDay;
  const own = pickedLongRun(p, days, ride), gap = (a, b) => Math.min(Math.abs(a - b), 7 - Math.abs(a - b)); if (own != null) return own;
  const d = days.find(d => d !== ride && gap(d, ride) === 1) ?? days.filter(d => d !== ride).sort((a, b) => gap(b, ride) - gap(a, ride))[0];
  return d != null ? d : ride;
}
/* Weekly swims, rides and runs on a triathlon plan (Dec 24, 2026; Boss picked version A, its own "Each week" row). p.weekMix =
   {swim, bike, run}, saved only once the member picks there; without it the plan is exactly the plan it was. The long ride and the long
   run always stay and count as one each. The short run right after a long ride doesn't count: it shares the ride's day.
   What fits: two workouts a day and never the same sport twice in one day, with the long ride's day kept free for that short run. So a
   week of D days holds 2 x D - 1 workouts, strength and other classes included, with at most D - 1 swims, D - 1 runs and D rides.
   A class counts as one of its own sport, so the number can't go under it. tests/week_mix.mjs tries every mix. */
const MIX_SPORTS = ["swim", "bike", "run"];
function mixRoom(p, days){
  const D = (days || p.days || []).length, cl = cleanClasses(p.classes), n = f => cl.filter(f).reduce((a, c) => a + c.days.length, 0), onDays = f => cl.filter(f).reduce((a, c) => a + c.days.filter(d => (days || p.days || []).includes(d)).length, 0);
  const lifts = p.noLift && !p.lifts ? 0 : Math.min(2, p.lifts || 0), other = Math.max(lifts, onDays(c => c.sport === "lift")) + onDays(c => c.sport === "other" || c.sport === "hyrox");
  const min = {swim: Math.max(1, n(c => c.sport === "swim")), bike: 1 + n(c => c.sport === "bike"), run: 1 + n(c => c.sport === "run")};
  return {days: D, min, max: {swim: Math.max(min.swim, D - 1), bike: Math.max(min.bike, D), run: Math.max(min.run, D - 1)}, other, all: 2 * D - 1, total: 2 * D - 1 - other};
}
const mixSum = m => m.swim + m.bike + m.run;
// the numbers the plan uses: the member's own, brought down (the biggest first) if they've dropped a day or added a class since
function weekMixOf(p, days){
  const w = p && p.weekMix; if (!hasLongRun2(p) || !w || typeof w !== "object" || !MIX_SPORTS.every(k => Number.isInteger(w[k]))) return null;
  const r = mixRoom(p, days), m = {}; MIX_SPORTS.forEach(k => { m[k] = Math.max(r.min[k], Math.min(r.max[k], w[k])); });
  while (mixSum(m) > r.total){ const k = MIX_SPORTS.filter(x => m[x] > r.min[x]).sort((a, b) => m[b] - m[a])[0]; if (!k) break; m[k]--; }
  return m;
}
/* Three rides a week from the start (Dec 25, 2026; Boss: "Yes, build it"): a NEW 70.3 or full-distance plan, for a member who trains 12
   or more hours a week on six days. Every other plan starts at two rides. The third is an easy 45 min on top of the week while the hours
   they gave leave room; with no room the second ride gives up the minutes it takes, never going under 45 min. A taper week never gets longer.
   p.ride3 = 1 is stamped once, when a plan starts (startRide3), so a plan someone already follows is exactly the plan it was, even when
   they edit it. Someone running under 8 mi a week keeps the gentle start without it. Their own numbers (p.weekMix) win. tests/tri_third_ride.mjs */
const RIDE3_GOALS = ["tri_half", "tri_full"], RIDE3_HOURS = 12, RIDE3_DAYS = 6, RIDE3_MIN = 45, RIDE3_RUN = 8;
function ride3On(p, days){
  days = days || (p && p.days) || [];
  if (!p || p.ride3 !== 1 || !RIDE3_GOALS.includes(p.goal) || !(+p.hours >= RIDE3_HOURS) || days.length < RIDE3_DAYS) return false;
  if ((+p.weekly || 0) < RIDE3_RUN) return false;   // someone who barely runs keeps the gentle start (NEW24, same 8 mi a week) just as it is: no extra ride on top
  if (mixRoom(p, days).total < 9) return false;   // three of each has to fit beside their strength and other classes
  const run = longRunDayOf(p, days);   // a ride class on the long ride's day or a run club on the long run's: no quiet place left for a third ride
  if (cleanClasses(p.classes).some(c => c.sport === "bike" && c.days.includes(p.longDay) || c.sport === "run" && c.days.includes(run))) return false;
  const m = weekMixOf(p, days) || ride3Mix(p, days); return !m || m.bike === 3;
}
// with classes, a three-ride plan is laid out like picked numbers, so every class counts as one of the week's own
const ride3Mix = (p, days) => cleanClasses(p.classes).length ? weekMixOf({...p, weekMix: {swim: 3, bike: 3, run: 3}}, days) : null;
// on: the feature is open for this member. old: the plan they had. Same race still ahead: that's the plan they have, not a new one
function startRide3(p, old, on, today){
  const had = old && !old.sample ? old : null, fresh = !had || had.goal !== p.goal || (/^\d{4}-\d{2}-\d{2}$/.test(had.raceDate || "") && had.raceDate < today);
  if (RIDE3_GOALS.includes(p.goal) && (fresh ? on : had.ride3 === 1)) p.ride3 = 1; else delete p.ride3;
  return p;
}
// what a week of this plan usually holds, for a member who hasn't picked: the most common week outside race week
function usualMix(plan){
  const seen = {}; let best = null;
  (plan && plan.weeks || []).forEach(w => { if (/Race/.test(w.phase)) return; const s = w.days.flatMap(d => d.sessions), m = {swim: s.filter(x => x.type === "swim").length, bike: s.filter(x => x.type === "bike").length, run: s.filter(x => isRunSess(x) && !/^Brick/.test(x.title)).length};
    const k = m.swim + "." + m.bike + "." + m.run; seen[k] = (seen[k] || 0) + 1; if (!best || seen[k] > seen[best.k]) best = {k, m}; });
  return best ? best.m : null;
}
// places a week whose numbers the member picked. The long ride, its short run and the long run are down already. Hard work goes first,
// away from other hard days; the rest go to the emptiest days, a sport with a class on its class day. With no day open, a workout that
// can move makes room, so every number they picked is really in the week.
// Classes come first: a workout of the class's sport waits on its day for the class to take its place, and another class keeps a spot.
function placeMix({wk, list, free, lDay, classes, pins, gap}){
  const sport = s => s.type === "swim" || s.type === "bike" || s.type === "lift" ? s.type : "run", at = d => wk[d].sessions, set = new Set(free.flatMap(d => at(d)));
  const hardDays = free.filter(d => at(d).some(s => s.type === "long" || s.long)), kept = {}, clsDays = new Set(classes.flatMap(c => c.days)); let rest = list.filter(x => !set.has(x.s));
  classes.forEach(c => c.days.filter(d => free.includes(d)).forEach(d => {
    const x = rest.filter(x => sport(x.s) === c.sport).sort((a, b) => ((a.s.type === "workout" ? 1 : 0) - (b.s.type === "workout" ? 1 : 0)) || (/^Long/.test(a.s.title) - /^Long/.test(b.s.title)) || ((a.hard ? 1 : 0) - (b.hard ? 1 : 0)))[0];
    if (!x || at(d).some(s => sport(s) === c.sport) || at(d).length + (kept[d] || 0) > 1){ if (!x) kept[d] = (kept[d] || 0) + 1; return; }
    at(d).push(x.s); set.add(x.s); rest = rest.filter(y => y !== x); }));
  const open = (d, s) => at(d).length + (kept[d] || 0) < 2 && !at(d).some(x => sport(x) === sport(s)), near = d => Math.min(9, ...hardDays.map(h => gap(d, h)));
  const cost = (x, d) => (x.s.type === "lift" && pins.length && !pins.includes(d) ? 1000 : 0) + (x.hard && clsDays.has(d) ? 150 : 0) + (x.hard ? 100 * Math.max(0, 2 - near(d)) - near(d) : 0) + 20 * at(d).length - (x.hard ? 0 : gap(d, lDay));
  const pick = x => free.slice().sort((a, b) => cost(x, a) - cost(x, b)), item = new Map(list.map(x => [x.s, x]));
  const place = (x, seen) => {
    const d = pick(x).find(k => open(k, x.s)); if (d != null){ at(d).push(x.s); return true; }
    for (const k of pick(x)){ if (seen.has(k)) continue;
      for (const y of at(k).slice()){ if (set.has(y)) continue;
        const i = at(k).indexOf(y); at(k).splice(i, 1);
        if (open(k, x.s)){ at(k).push(x.s); if (place(item.get(y), new Set([...seen, k]))) return true; at(k).splice(at(k).indexOf(x.s), 1); }
        at(k).splice(i, 0, y); } }
    return false; };
  const rank = x => x.hard ? 0 : x.s.type === "lift" ? 1 : 2;
  rest.sort((a, b) => rank(a) - rank(b)).forEach(x => { if (place(x, new Set()) && x.hard) hardDays.push(free.find(d => at(d).includes(x.s))); });
}
/* NEW25 (Dec 30): HYROX plans. multiLegs reads titles, so it never saw "HYROX strength" (squats, deadlifts, sandbag lunges) as a leg
   day, nor HYROX intervals as a hard one: most weeks put it the day before the race-effort 800s. Here the week's sessions trade
   days: no leg day the day before a hard session, no more back-to-back hard days than before, nothing dropped or changed.
   The long run, rest days, race week and every plan with picked lifting days stay as they were. */
const hyLeg = s => s.type === "lift" && /^HYROX strength|lower|full body|legs/i.test(s.title || "");
const hyHard = s => hardRunS(s) || (!s.skipped && s.type === "hyrox" && !/^Station skills/.test(s.title || ""));
function hyroxLegs(weeks){
  const all = weeks.flatMap(w => w.days);
  weeks.forEach((w, wi) => {
    if (w.days.some(d => d.event || d.sessions.some(s => s.type === "race"))) return;
    const lo = Math.max(0, wi * 7 - 1), hi = Math.min(all.length - 1, wi * 7 + 7);
    const count = () => { let leg = 0, hard = 0, legs = 0;
      for (let i = lo; i < hi; i++){ const a = all[i].sessions, b = all[i + 1].sessions, A = a.some(hyLeg), H = b.some(hyHard); if (A && H) leg++; if (H && a.some(hyHard)) hard++; if (A && b.some(hyLeg)) legs++; }
      return [leg, hard, legs]; };
    const at0 = count(); if (!at0[0]) return;
    const open = w.days.filter(d => d.sessions.length && !d.sessions.some(isLong)), was = open.map(d => d.sessions);
    // every order of the open days (6 at most, 720), keeping the one that fixes most and moves least
    let best = null;
    const go = (sets, extra, left, got) => {
      if (left.length){ left.forEach((x, k) => go(sets, extra, left.filter((_, j) => j !== k), got.concat(x))); return; }
      open.forEach((d, k) => { d.sessions = sets[got[k]]; });
      const c = count(); if (c[0] >= at0[0] || c[1] > at0[1]) return;
      const v = c[0] * 1000 + c[1] * 100 + c[2] * 10 + extra + got.filter((x, k) => x !== k).length;
      if (!best || v < best.v) best = {v, leg: c[0], to: got.map(x => sets[x])};
    }, idx = open.map((_, k) => k);
    go(was, 0, idx, []);
    // still one left: the leg lift and an upper-body lift trade places first, so the legs can share a hard day (as in running plans)
    if (!best || best.leg) was.forEach((A, i) => was.forEach((B, j) => {
      const x = A.findIndex(hyLeg), y = B.findIndex(s => s.type === "lift" && !hyLeg(s)); if (i === j || x < 0 || y < 0) return;
      const sets = was.slice(); sets[i] = A.map((s, k) => k === x ? B[y] : s); sets[j] = B.map((s, k) => k === y ? A[x] : s); go(sets, 5, idx, []);
    }));
    open.forEach((d, k) => { d.sessions = best ? best.to[k] : was[k]; });
  });
}
function buildMulti(p, today){
  const goal = p.goal, R = RACES[goal], kind = R.kind, fit = fitnessFrom(p), P = {...fit.pace};
  P.G = P.T;
  const easyPace = (P.E[0] + P.E[1]) / 2, runMin = mi => Math.round(mi * easyPace / 60);
  let start = p.start || mondayOf(today), N, raceDate = null;
  if (p.raceDate && kind !== "fit"){ raceDate = p.raceDate; N = Math.floor(daysBetween(start, raceDate) / 7) + 1; if (N > 24){ start = addDays(mondayOf(raceDate), -23 * 7); N = 24; } }
  else N = kind === "fit" ? 52 : 12;   // everyday plans run a year in 12-week blocks
  const N0w = p.raceDate ? N : 0, TW = NEW24 && N0w >= 7 && {hyrox: 1, tri_sprint: 1, tri_olympic: 1, swim: 1}[goal] ? [.75].concat(TAPER_W[goal]) : TAPER_W[goal] || [.65], short = !!raceDate && N <= Math.max(2, TW.length), tw = short ? N : Math.min(TW.length, Math.max(0, N - 2)), B = short ? 0 : Math.max(1, N - tw);
  const swimEv = goal === "swim" ? (p.swimEvent || "1500") : null;
  const fitH = kind === "fit" ? ({new: 1.5, some: 2.5, regular: 4})[p.fitLevel] || 2.5 : null;
  let [hLo, hHi] = swimEv ? ({"1500": [2, 4], "5000": [3, 6], "10000": [4, 8]}[swimEv] || R.hours) : R.hours, h0 = Math.max(hLo * .7, Math.min(hHi, fitH || p.hours || (p.weekly ? p.weekly * easyPace / 3600 + 1 : hLo)));
  let hPeak = Math.min(hHi, Math.max(hLo, h0 * 1.5)); hPeak = Math.max(h0, Math.min(hPeak, h0 * Math.pow(1.1, Math.max(1, B - 1)))); if (short) hPeak = h0;
  // NEW22 (Dec 21): a member whose hours are already at the top of the event's range got the same week from week 1 to race week
  // (a 1500 m swim plan: 3.8 h every week for 24 weeks). Their plan now starts at three quarters of the peak and builds to it.
  if (NEW22 && kind !== "fit" && !short && B >= 6 && hPeak <= h0 * 1.15) h0 = Math.max(hLo * .7, hPeak * .75);
  const days = p.days.slice().sort((a, b) => a - b), longDay = p.longDay, ride3 = kind === "tri" && ride3On(p, days), mix = kind !== "tri" ? null : weekMixOf(p, days) || (ride3 ? ride3Mix(p, days) : null), clsOf = k => mix ? cleanClasses(p.classes).filter(c => c.sport === k).flatMap(c => c.days) : [];
  const gap = (a, b) => Math.min(Math.abs(a - b), 7 - Math.abs(a - b));
  const swimPace = SWIM_PACE[p.swimLevel || "ok"], yd = min => Math.max(400, Math.round(min * 60 / swimPace * 100 / 50) * 50);
  const swimEventYd = goal === "swim" ? (SWIM_EVENTS[p.swimEvent || "1500"] || SWIM_EVENTS["1500"])[1] : R.swimYd || 0;
  const bikeEventMi = goal === "bike" ? (BIKE_EVENTS[p.bikeEvent || "62"] || BIKE_EVENTS["62"])[1] : R.bikeMi || 0;
  let prevH = 0, prevSwim = 0, rideX = 0, prevPh = "", prevLt = false;   // rideX (NEW22): how far the long ride runs over its share of the week's bike time
  const weeks = []; let prevLong = Math.max(3, p.longest || 3), prevRide = Math.max(45, (p.longRide || 15) * 4);
  // NEW22 (Dec 21, plan check): the long ride starts from the member's own longest ride (about 15 mph; week 1 at most a quarter or
  // 20 min over it, never under 30 min) and grows about 15% a week (15 min, up to 30 min once it is past 3 h), not 30 min a week
  const haveRide = (p.longRide || 15) * 4, rideStep = r => NEW22 ? Math.max(15, Math.min(30, Math.round(r * .15 / 5) * 5)) : 30;
  const rideW1 = NEW22 ? Math.max(30, Math.min(haveRide * 1.25, haveRide + 20)) : Infinity;
  if (NEW22) prevRide = Math.max(30, haveRide);
  const gentle = NEW24 && (kind === "hyrox" || kind === "tri") && (+p.weekly || 0) < 8 && !short, gRun = gentle ? (() => { let hi = Math.max(3, +p.weekly || 0), a = []; for (let i = 0; i < B; i++){ if (i % 4 === 3 && i < B - 1){ a.push(hi * (kind === "tri" ? .9 : .8)); continue; } if (i && !(kind === "tri" && i === 4)) hi = hi < 20 ? hi + 2 : hi * 1.1; a.push(hi); } return a; })() : null; const longTri = goal === "tri_half" || goal === "tri_full";   // their run is a half or full marathon: from 9 mi a week the long run may be up to 60% of the running, the bike and swim carry the rest
  let runTop = 0, runLong = 0;   // NEW24: the biggest running week so far, and its longest run
  let gBest = 0, gLong = Math.max(.5, (+p.longest || 0) - 1);
  let lastRide = 0;   // NEW22: the plan's own last full-week long ride, which the next week grows from (a member who already rides longer still builds gently)
  const S = (type, title, min, steps, why, extra) => ({type, title, min: Math.max(15, Math.round(min / 5) * 5), mi: 0, steps: steps.map(x => Array.isArray(x) ? x : [x, null, null]), why, ...(extra || {})});
  const hySim = {};
  if (NEW22 && kind === "hyrox" && raceDate && N >= 6){   // which weeks rehearse the race (see the hyrox branch below)
    const evs = (Array.isArray(p.events) ? p.events : []).map(e => e && e.date).filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d || ""));
    const evWk = i => { const a = addDays(start, i * 7 - 3), b = addDays(start, i * 7 + 9); return evs.some(d => d >= a && d <= b); };   // an added race that week or right next to it
    const lightW = i => i % 4 === 3, at = (k, tag) => { let i = N - 1 - k; while (i > 0 && (lightW(i) || hySim[i] || evWk(i))) i--; if (i > 0) hySim[i] = tag; };
    if (gRun) [3, 5].forEach(k => { const g = gRun[N - 1 - k] || 0, tag = k === 3 && g >= 13 && N >= 8 ? "full" : g >= 9 ? "half" : null; if (tag) at(k, tag); });   // NEW24: no rehearsal bigger than their running is ready for
    else if (p.fitLevel === "new" || N < 8){ at(3, "half"); } else { at(3, "full"); at(5, "half"); }
    Object.keys(hySim).forEach(i => { if (!isProFeature(p, "hyroxSims", addDays(start, i * 7))) delete hySim[i]; });   // Free: that week is a normal HYROX week
  }
  for (let i = 0; i < N; i++){
    const ws = addDays(start, i * 7);
    let phase, H;
    if (kind === "fit"){
      const ci = i % 12, cyc = Math.floor(i / 12);
      phase = ci < 4 ? "Base" : ci < 9 ? "Build" : "Peak";
      H = Math.min(hHi, (h0 + (hPeak - h0) * ci / 11) * Math.min(1.3, 1 + .1 * cyc));
      if (ci % 4 === 3){ H *= .8; phase += " · lighter"; }
    } else if (i < B){
      phase = i < B * .4 ? "Base" : i < B * .85 ? "Build" : "Peak";
      H = h0 + (hPeak - h0) * (B === 1 ? 1 : i / (B - 1));
      if (i % 4 === 3 && i < B - 1){ H *= .8; phase += " · lighter"; }
      else if (prevH && NEW21) H = Math.min(H, prevH * 1.2);   // Dec 21: short plans and the week after a lighter one climbed 35-50% in a week
    } else { phase = i === N - 1 && raceDate ? "Race week" : "Taper"; H = hPeak * TW[Math.max(0, Math.min(TW.length - 1, short ? TW.length - N + i : i - B))]; }
    prevH = H;
    const ph = phase.split(" ·")[0], light = /lighter/.test(phase) || ph === "Taper" || ph === "Race week", frac = B === 1 ? 1 : Math.min(1, i / Math.max(1, B - 1));
    const wk = Array.from({length: 7}, (_, d) => ({date: addDays(ws, d), sessions: []}));
    const raceIdx = raceDate && raceDate >= ws && raceDate <= addDays(ws, 6) ? dow(raceDate) : null;
    const mins = H * 60, list = [];
    let drills = null;   // own-sport plans (Dec 7): which practice sessions could become the week's sport-support session
    const runEasy = (mi, title, why) => ({type:"easy", title:(title || "Easy run") + " · " + mi + " mi", mi, k:"E", min: runMin(mi), steps:[["Easy, you should be able to talk", mi, "E"]], why: why || "Easy running builds your engine without adding much fatigue."});
    const runQual = () => {
      const t = ph === "Base" ? null : Math.max(2, Math.min(5, Math.round(mins / 60 * .4)));
      if (!t) return {type:"workout", title:"Strides run · 4 mi", mi:4, k:"E", base:true, min: runMin(4), steps:[["Easy 3.5 mi", 3.5, "E"], ["6 × 20 s strides, walk back", null, null]], why:"Short strides keep your legs quick before the harder weeks."};
      const mi = half(2.5 + t);
      return {type:"workout", title:(ph === "Peak" ? "Race-effort run" : "Tempo run") + " · " + mi + " mi", mi, k:"T", min: Math.round((2.5 * easyPace + t * P.T) / 60),
        steps:[["Warm up 1.5 mi easy", 1.5, "E"], [t + " mi at threshold (comfortably hard)", t, "T"], ["Cool down 1 mi easy", 1, "E"]], why:"Threshold running raises the pace you can hold for a long time."};
    };
    // NEW24: someone who barely runs (under 8 mi a week) joins the plan's normal running step by step: about 3 mi in week 1, then +2 mi
    // a week (every 4th week lighter), the long run +1 mi a week and at most half of it. HYROX kilometres count too. Easy walk-runs
    // come first, HYROX intervals from 9 mi a week, the second hard run only once it fits.
    const gentleRuns = cap0 => {
      const cap = Math.min(cap0, gBest ? gBest + Math.max(2, gBest * .1) : 99);
      const fl = x => Math.floor(x * 2) / 2, walk = cap < 9, L = list.find(x => x.s.type === "long"), hy = list.find(x => x.s.type === "hyrox" && /^HYROX intervals/.test(x.s.title)), sim = list.find(x => /race simulation/.test(x.s.title));
      if (!L) return;
      const easyS = mi => { const s = runEasy(mi); if (walk) s.steps = [["Run 1 min, walk 1 to 2 min, easy the whole way", mi, "E"]]; return s; };
      const lm = Math.max(1.5, Math.min(L.s.mi, gLong + (light ? 0 : 1), fl(cap * (longTri && !walk && !light ? .6 : .5)))); const gLong0 = gLong; if (!light) gLong = Math.max(gLong, lm);
      if (lm < L.s.mi){ L.s.mi = lm; L.s.title = "Long run · " + lm + " mi"; L.s.min = runMin(lm); L.s.steps = [[walk ? "Run 1 min, walk 1 to 2 min, easy the whole way" : "Easy, conversational the whole way. Walk breaks are fine", lm, "L"]]; }
      let left = cap - lm - (sim ? (/full/.test(sim.s.title) ? 5 : 2.5) : 0);
      if (hy){
        const was = +(/(\d+) rounds/.exec(hy.s.title) || [])[1] || 4, n = Math.min(was, Math.floor(left * .6 / .62));
        if (walk || n < 2){ hy.s = S("hyrox", "Station skills · 40 min", 40, ["3 rounds, easy: SkiErg 250 m · 10 burpee broad jumps · row 250 m · 20 wall balls · farmers carry 50 m", "Focus on smooth technique, not speed"], "Learn the stations first. The running builds up on its own days."); hy.hard = false; }
        else { if (n < was){ hy.s.title = "HYROX intervals · " + n + " rounds"; hy.s.min = Math.max(30, Math.round(hy.s.min * n / was / 5) * 5); hy.s.steps[0] = [n + " rounds: 1 km run at a steady effort, then one station", null, null]; } left -= n * .62; }
      }
      const q = list.find(x => x.s.type === "workout");
      if (q){ if (!walk && !q.s.base && kind === "hyrox" && left < q.s.mi && left >= 5) q.s = {...q.s, title: "6 × 800 m at race effort", mi: 5, min: 45, steps: [["Warm up 1.5 mi easy", 1.5, "E"], ["6 × 800 m at threshold, 90 s rest", 3, "T"], ["Cool down 1 mi easy", 1, "E"]]};
        if (walk || q.s.base || left < q.s.mi){ const m = fl(Math.max(mix ? 1 : 1.5, Math.min(left, lm, 4))); q.s = easyS(m); q.hard = false; q.early = kind === "tri"; left -= m; } else left -= q.s.mi; }
      for (const x of list.filter(x => x !== q && x.s.type === "easy")){
        const m = fl(Math.min(left, x.s.mi, lm)); if (m >= x.s.mi){ left -= m; continue; }
        if (m < 1.5 && !mix){ list.splice(list.indexOf(x), 1); continue; }
        const brick = x.with === "long", e = easyS(Math.max(1, m)); if (brick) e.title = "Brick run · " + e.mi + " mi"; x.s = e; left -= e.mi; }
      const rest = cap - Math.max(0, left) - lm;
      if (kind === "hyrox" && L.s.mi > rest + .5 && rest >= 1){ const m = Math.max(1.5, fl(rest + .5)); if (m < L.s.mi){ left += L.s.mi - m; L.s.mi = m; L.s.title = "Long run · " + m + " mi"; L.s.min = runMin(m); L.s.steps[0][1] = m; if (!light) gLong = Math.max(gLong0, m); } }
      gBest = Math.max(gBest, cap - Math.max(0, left));
    };
    const longRunMi = cap => { let L = Math.min(cap, prevLong + 1.5, Math.max(3, Math.round(prevLong + (cap - prevLong) * frac * .25 + 1))); if (light) L = Math.max(3, Math.round(L * (ph === "Taper" || ph === "Race week" ? .6 : .8))); L = half(L); if (!light) prevLong = Math.max(prevLong, L); return L; };
    if (raceIdx != null){
      const legs = kind === "tri" ? ["Swim " + (R.swimYd >= 1760 ? half(R.swimYd / 1760) + " mi" : Math.round(R.swimYd / 1.0936) + " m") + ": start easy, find feet to follow, breathe every 2–3 strokes", "Bike " + R.bikeMi + " mi: steady, never hard on the hills. Eat and drink on the bike.", "Run " + R.mi + " mi: first mile easy, then settle into your rhythm"]
        : kind === "hyrox" ? ["8 × 1 km runs, each followed by a station: SkiErg, sled push, sled pull, burpee broad jumps, row, farmers carry, sandbag lunges, wall balls", "Run the first 1 km slower than you want to. Steady beats fast-then-fading."]
        : kind === "swim" ? ["Warm up 10 min easy in the water if you can", raceName(p) + ": start easy, sight every 6–8 strokes in open water"]
        : ["Ride " + bikeEventMi + " mi: easy first hour, steady after", "Eat 60–90 g of carbs an hour and drink to thirst"];
      const estMin = kind === "tri" ? (R.swimYd / 100 * swimPace + R.bikeMi / 16 * 3600 + R.mi * (P.M + 30)) / 60 : kind === "hyrox" ? 90 : kind === "swim" ? swimEventYd / 100 * swimPace / 60 : bikeEventMi / 15 * 60;
      list.push({s: {type:"race", title:"Race day · " + raceName(p), mi: kind === "tri" || kind === "hyrox" ? R.mi : 0, min: Math.round(estMin), multi: true, steps: legs.map(x => [x, null, null]), why:"Everything in the plan builds to this. Trust the taper."}, fixed: raceIdx});
      [[2, kind === "swim" ? S("swim", "Pre-race swim · 20 min", 20, ["Easy 20 min with a few 25 yd pickups"], "Stay loose.") : kind === "bike" ? S("bike", "Pre-race spin · 30 min", 30, ["Easy spin with 3 × 1 min at race effort"], "Stay loose.") : runEasy(3, "Shakeout")],
       [4, kind === "tri" ? S("swim", "Easy swim · 25 min", 25, ["Easy 25 min, a few race-pace 50s"], "Keeps the feel for the water.") : kind === "hyrox" ? S("hyrox", "Light station practice · 30 min", 30, ["2 rounds: 500 m run + 10 wall balls + 20 m sandbag lunges, all easy"], "Rehearse transitions without fatigue.") : null]]
        .forEach(([back, ss]) => { if (ss && raceIdx - back >= 0) list.push({s: ss, fixed: raceIdx - back}); });
    } else if (kind === "tri"){
      const swimB = mins * (goal === "tri_full" ? .15 : .2), bikeB = mins * (goal === "tri_full" ? .5 : .45), runB = mins - swimB - bikeB;
      // NEW22 (Dec 21): 70.3 and full-distance long rides grow to the race's needs (3 h 45 / 5 h 30) for anyone past beginner, not only
      // to 58% of the week's bike time (a full-distance plan stopped at 3-4 h); beginners keep the cap and get the honest note (info.extra)
      const rideCap = NEW22 && (goal === "tri_full" || goal === "tri_half") && p.fitLevel !== "new" ? Math.max(45, bikeB * .58, LONG_RIDE[goal] * Math.min(1, .5 + frac * .7)) : Math.max(45, bikeB * .58);
      let longRide = Math.min(LONG_RIDE[goal] * (light ? .7 : 1), rideCap, prevRide + rideStep(prevRide), i === 0 ? rideW1 : Infinity, NEW22 && lastRide ? lastRide + (ph === "Build" && prevPh === "Base" ? 0 : rideStep(lastRide)) : Infinity);   // the first Build week holds the ride: its harder sessions are the growth
      // the part over the week's bike share grows only in a week whose own time grows gently (not after a lighter week or into Build),
      // so the week never jumps more than about a quarter
      if (NEW22 && !light){ const base = Math.max(45, bikeB * .58), room = ph === "Build" && prevPh === "Base" ? rideX : prevLt && ph !== "Peak" ? rideX + 15 : rideX + 30; longRide = Math.min(longRide, base + room); rideX = Math.max(0, longRide - base); }
      prevPh = ph; prevLt = light;
      if (NEW22 && light) longRide = Math.min(longRide, Math.max(45, (lastRide || prevRide) * (ph === "Taper" || ph === "Race week" ? .7 : .85)));   // a lighter or taper week never rides longer than the build did
      if (!light){ prevRide = Math.max(prevRide, longRide); lastRide = Math.max(lastRide, longRide); }
      const peakish = ph === "Peak" || ph === "Build";
      list.push({s: S("bike", "Long ride · " + hm(longRide), longRide, ["Steady, conversational effort (zone 2)", peakish && longRide >= 90 ? "Middle " + Math.round(longRide * .3) + " min at race effort" : "Keep the cadence smooth, around 85–90 rpm", longRide >= 75 ? "Eat 40–60 g of carbs an hour and drink every 15 min" : "Bring a bottle"], "The long ride builds the endurance the whole race sits on.", {long: true, bmi: Math.round(longRide / 60 * 15)}), long: true});
      if (peakish && i % 2 === 0) list.push({s: runEasy(half(Math.max(1.5, Math.min(4, runB * .15 * 60 / easyPace))), "Brick run", "Running straight off the bike teaches your legs the switch. Start right after the ride."), with: "long"});
      list.push({s: S("bike", ph === "Base" ? "Endurance ride with spin-ups · " + hm(Math.max(40, bikeB * .3)) : "Bike intervals · " + hm(Math.max(45, bikeB * .3)), Math.max(40, bikeB * .3),
        ph === "Base" ? ["Easy riding", "6 × 30 s fast cadence, 2 min easy between"] : ph === "Peak" ? ["Warm up 15 min", "3 × 12 min at race effort, 4 min easy between", "Cool down 10 min"] : ["Warm up 15 min", "4 × 8 min hard (effort 7–8 of 10), 4 min easy between", "Cool down 10 min"],
        "Harder efforts on the bike raise the power you can hold for hours.", NEW22 ? {mk: {k: ph === "Base" ? "spin" : ph === "Peak" ? "triPeak" : "triBuild"}} : null), hard: ph !== "Base"});
      if (mix && !ride3){   // their own number of rides: one is the long ride alone; from three, the time beside the long ride is shared with easy ones
        const iv = list[list.length - 1], more = mix.bike - 2, pool = Math.max(iv.s.min, bikeB - longRide);
        if (more < 0) list.pop();
        else if (more > 0){
          const easy = Math.min(longRide, 90, Math.max(30, Math.round((pool - Math.max(40, pool / (more + 1))) / more / 5) * 5)), im = Math.max(40, Math.round(Math.min(iv.s.min, pool - easy * more) / 5) * 5);
          iv.s.min = im; iv.s.title = iv.s.title.replace(/ · .*$/, " · " + hm(im));
          for (let k = 0; k < more; k++) list.push({s: S("bike", "Easy ride · " + hm(easy), easy, ["Easy the whole way: you can talk in full sentences", "Smooth cadence, around 85–90 rpm"], "Easy time on the bike builds endurance without tiring you for the harder days.")});
        }
      }
      const nSwim0 = days.length >= 6 || goal === "tri_full" || goal === "tri_half" ? 3 : 2, nSwim = mix ? mix.swim : nSwim0;   // fewer swims than usual: each may be a quarter longer, no more
      for (let k = 0; k < nSwim; k++){
        const f = k === 0 && swimEventYd >= 1600 ? 1.25 : k === 0 ? 1.1 : .9, m = mix ? Math.max(20, Math.min(swimB / nSwim, swimB / nSwim0 * 1.25) * f) : swimB / nSwim * f, y0 = k === 0 && peakish ? Math.max(yd(m), Math.round(swimEventYd * (ph === "Peak" ? 1 : .75) / 50) * 50 + 500) : yd(m);
        // Dec 21: the long swim climbs about 25% a week from the last one (it jumped from 20 to 80 min in a short Ironman plan)
        const y = k === 0 && prevSwim && NEW21 ? Math.min(y0, Math.max(yd(m), Math.round(prevSwim * 1.25 / 50) * 50)) : y0; if (k === 0 && !light) prevSwim = Math.max(prevSwim, y);
        const set = k === 0 && peakish ? ["Warm up 300 easy", "Continuous " + Math.max(500, Math.round(Math.min(swimEventYd * (ph === "Peak" ? 1 : .8), y - 500) / 50) * 50) + " yd at steady race effort, sight every 8 strokes", "Cool down 200"]
          : ph === "Base" ? ["Warm up 200 easy", "8 × 50 drill/swim by 25, 15 s rest", Math.max(4, Math.round((y - 600) / 100)) + " × 100 steady, 20 s rest", "Cool down 200"]
          : ["Warm up 300 easy", Math.max(4, Math.round((y - 700) / 100)) + " × 100 strong (effort 7 of 10), 15 s rest", "200 easy pull", "Cool down 200"];
        list.push({s: S("swim", (k === 0 && peakish ? "Long swim" : ph === "Base" ? "Technique swim" : "Swim set") + " · " + y + " yd", y / 100 * swimPace / 60, set, k === 0 && peakish ? "Practising race distance takes the fear out of race morning." : "Frequent short swims build feel for the water faster than rare long ones.", {yd: y, ...(NEW22 ? {mk: k === 0 && peakish ? {k: "long", cap: Math.round(swimEventYd * (ph === "Peak" ? 1 : .8) / 50) * 50, say: "at steady race effort, sight every 8 strokes"} : {k: ph === "Base" ? "drill" : "strong"}} : {})})});
      }
      const lr = longRunMi(LONG_RUN_CAP[goal]);
      list.push({s: {type:"long", title:"Long run · " + lr + " mi", mi: lr, k:"L", min: runMin(lr), steps:[["Easy, conversational the whole way", lr, "L"]], why:"Run durability for the last leg, when everything is tired."}, long2: true});
      // their own number of runs: the harder run comes second, unless a run club already takes that place
      const easyRuns = mix ? Math.max(0, mix.run - 1 - (mix.run - 1 > clsOf("run").length ? 1 : 0)) : 0;
      if (!mix || mix.run - 1 > easyRuns) list.push({s: runQual(), hard: ph !== "Base"});
      const usedRun = list.filter(x => x.s.mi).reduce((t, x) => t + x.s.min, 0);
      if (mix) for (let k = 0; k < easyRuns; k++) list.push({s: runEasy(Math.min(lr, half(Math.max(2, Math.min(6, (runB - usedRun) / easyRuns * 60 / easyPace)))))});
      else if (runB - usedRun > 25 && days.length >= 5) list.push({s: runEasy(half(Math.max(3, Math.min(6, (runB - usedRun) * 60 / easyPace))))});
    } else if (kind === "hyrox" && hySim[i]){
      // NEW22 (Dec 21): a race rehearsal before race day, as published HYROX plans do: a half simulation about 5 weeks out and a full
      // one about 3 weeks out (beginners: the half one, 3 weeks out). That week the threshold run becomes easy, so the rehearsal is the hard day.
      const full = hySim[i] === "full";
      list.push({s: S("hyrox", full ? "HYROX race simulation · full" : "HYROX race simulation · half", full ? 95 : 60, full
        ? ["Warm up 10 min easy jog, then 1 light round of the first two stations", "8 × (1 km run + station) in race order: SkiErg 1,000 m · sled push 50 m · sled pull 50 m · 80 m burpee broad jumps · row 1,000 m · farmers carry 200 m · sandbag lunges 100 m · 100 wall balls", "Race effort but hold back a little: this is a rehearsal, not race day", "Eat and drink what you plan to on race day, and note your splits", "No sled? Push a weighted prowler, or do 20 hard kettlebell swings instead", "Cool down 10 min walk"]
        : ["Warm up 10 min easy jog", "8 × (500 m run + half a station) in race order: SkiErg 500 m · sled push 25 m · sled pull 25 m · 40 m burpee broad jumps · row 500 m · farmers carry 100 m · sandbag lunges 50 m · 50 wall balls", "Steady race effort, smooth changeovers", "No sled? Push a weighted prowler, or do 20 hard kettlebell swings instead", "Cool down 10 min walk"],
        full ? "A full rehearsal 3 weeks out shows your pacing, fuelling and weakest station, with time left to fix them." : "Every station in race order at half the work: learn the changeovers and pacing before the full rehearsal."), hard: true});
      list.push({s: runEasy(4)});
      const lr = longRunMi(LONG_RUN_CAP.hyrox);
      list.push({s: {type:"long", title:"Long run · " + lr + " mi", mi: lr, k:"L", min: runMin(lr), steps:[["Easy, conversational the whole way", lr, "L"]], why:"Aerobic base lets you recover between stations."}, long: true});
      list.push({s: S("lift", "HYROX strength · light", 45, ["Front squat 3 × 6", "Deadlift 3 × 5", "Push press 3 × 8"], "A lighter lift in a rehearsal week, so your legs are fresh for it.")});
      if (days.length >= 5) list.push({s: runEasy(half(Math.max(3, Math.min(5, mins / 60 * .6))))});
    } else if (kind === "hyrox"){
      const ease = NEW24 && ph === "Taper", base = ph === "Base" || ease, rounds = base ? 4 : ph === "Peak" ? 8 : 6;   // NEW24: the lighter week before race week is lighter work too
      list.push({s: S("hyrox", "HYROX intervals · " + rounds + " rounds", base ? 45 : ph === "Peak" ? 75 : 60,
        [rounds + " rounds: 1 km run at race effort, then one station", "Rotate stations: SkiErg 500 m · sled push 2 × 25 m · sled pull 2 × 25 m · 15 burpee broad jumps · row 500 m · farmers carry 100 m · sandbag lunges 50 m · 30 wall balls", "No sled? Push a weighted prowler, or do 20 hard kettlebell swings instead"],
        "Running on tired legs after a station is the skill HYROX tests. This is the most race-specific session."), hard: true});
      list.push({s: {type:"workout", title:(base ? "6 × 800 m" : "8 × 1 km") + " at race effort", mi: half(base ? 5 : 7.5), k:"T", min: base ? 45 : 60,
        steps:[["Warm up 1.5 mi easy", 1.5, "E"], [base ? "6 × 800 m at threshold, 90 s rest" : "8 × 1 km at threshold, 60 s rest", base ? 3 : 5, "T"], ["Cool down 1 mi easy", 1, "E"]], why:"Eight 1 km runs make up half the race. Rehearse the rhythm."}, hard: true});
      const lr = longRunMi(LONG_RUN_CAP.hyrox);
      list.push({s: {type:"long", title:"Long run · " + lr + " mi", mi: lr, k:"L", min: runMin(lr), steps:[["Easy, conversational the whole way", lr, "L"]], why:"Aerobic base lets you recover between stations."}, long: true});
      list.push({s: S("lift", "HYROX strength" + (light ? " · light" : ""), 55, ["Front squat " + (light ? "3" : "4") + " × 6", "Deadlift " + (light ? "3" : "4") + " × 5", "Walking lunges with a sandbag 3 × 20 m", "Push press 3 × 8", "Wall balls 3 × 20"], "Strong legs and grip make the sleds and lunges feel smaller.")});
      if (days.length >= 5) list.push({s: runEasy(half(Math.max(3, Math.min(5, mins / 60 * .6))))});
      if (days.length >= 6 && !light) list.push({s: S("hyrox", "Station skills · 40 min", 40, ["3 rounds, moderate: SkiErg 250 m · 10 burpee broad jumps · row 250 m · 20 wall balls · farmers carry 50 m", "Focus on smooth technique, not speed"], "Practice makes each station cheaper on race day.")});
    } else if (kind === "swim"){
      const n = Math.min(4, Math.max(3, days.length - 1)), each = mins * .85 / n;
      for (let k = 0; k < n; k++){
        const cap = Math.max(1500, swimEventYd * (k === 0 ? 1.3 : .9)), m = each * (k === 0 ? (NEW22 && swimEventYd > 6000 && ph !== "Base" ? 1.6 : 1.3) : 1), y = Math.min(yd(m), Math.round(cap * (NEW22 && !short ? .7 + .3 * frac : 1) * (NEW24 && ph === "Taper" ? .75 : 1) / 50) * 50), longSet = k === 0 && ph !== "Base", thr = k === 1 && ph !== "Base";
        const set = longSet ? ["Warm up 300 easy", "Continuous " + Math.max(800, Math.round(Math.min(swimEventYd * (ph === "Peak" ? .9 : .6), y - 500) / 50) * 50) + " yd steady, practice sighting", "Cool down 200"]
          : thr ? ["Warm up 400", Math.max(5, Math.round((y - 800) / 100)) + " × 100 at threshold (fast but repeatable), 10–15 s rest", "Cool down 300"]
          : ["Warm up 300", "8 × 50 drill/swim by 25", Math.max(3, Math.round((y - 900) / 200)) + " × 200 steady, 20 s rest", "Cool down 200"];
        list.push({s: S("swim", (longSet ? "Long swim" : thr ? "Threshold swim" : "Technique swim") + " · " + y + " yd", y / 100 * swimPace / 60, set, longSet ? "Builds the endurance to swim the whole distance steady." : "Short repeats with rest build speed and good form.", {yd: y, ...(NEW22 ? {mk: longSet ? {k: "long", cap: Math.max(800, Math.round(swimEventYd * (ph === "Peak" ? .9 : .6) / 50) * 50), say: "steady, practice sighting"} : {k: thr ? "threshold" : "drill200"}} : {})}), long: k === 0, hard: thr});
      }
      list.push({s: S("lift", "Dryland strength · 35 min", 35, ["Pull-ups or lat pulldown 3 × 8", "Push-ups 3 × 12", "Band pull-aparts 3 × 15", "Goblet squat 3 × 10", "Dead bug 3 × 10 / side"], "Strong lats and core hold your stroke together when tired.")});
    } else if (kind === "fit"){
      const lvl = p.fitLevel || "some", cardio = p.cardio || "walk", bg = p.bodyGoal || "maintain", newbie = lvl === "new" || p.liftExp === "New";
      // own week (p.ownWeek): exactly one lift on each ticked lifting day and one cardio session on each ticked cardio day, no more, no fewer
      const own = !!p.ownWeek, ownL = own ? liftPins(p).filter(d => days.includes(d)).length : 0;
      const nL = own ? ownL : Math.max(1, Math.min(days.length - 1, 4, Math.max(p.lifts === 0 ? 1 : 2, p.lifts || 0) + (bg === "gain" && days.length >= 5 ? 1 : 0)));
      const LK = newbie ? Array.from({length: Math.max(4, nL)}, (_, k) => k % 2 ? "easyB" : "easyA") : nL >= 4 ? Array.from({length: nL}, (_, k) => k % 2 ? "lower" : "upper") : nL === 3 ? ["full", "upper", "lower"] : ["full", "lower"];
      const liftMin = newbie ? 40 : 50;
      // own sport (Dec 7): the lift days lean toward what the sport needs (liftBias), with a line saying so
      const mine0 = ownSport(p), fam = cardio === "own" ? sportFamily(mine0) : null;
      if (fam) drills = {fam, sport: mine0, newbie, light, ph, first: null, cands: []};
      for (let k = 0; k < nL; k++){ const L = LIFTS[LK[k]], B = fam ? liftBias(L.steps, fam, newbie, ph) : {steps: L.steps, n: 0};
        const why0 = bg === "gain" ? "Lifting is what turns extra food into muscle instead of fat. Add a little weight or a rep each week." : bg === "lose" ? "Lifting keeps your muscle while you lose fat, so the weight that comes off is the right kind." : "Strength keeps you capable, protects your joints and raises the calories you burn at rest.";
        list.push({s: S("lift", L.title + (light ? " · light" : ""), liftMin, light ? B.steps.map(x => x.replace(/^(.*?)(\d) ×/, (m, a, n) => a + Math.max(2, n - 1) + " ×")) : B.steps,
        B.n ? why0 + " Tilted for " + (mine0 || "your sport") + ": " + LIFT_FOCUS[fam] + "." : why0, B.n ? {focus: fam} : null), hard: !newbie && k === 0}); }
      // picked cardio days: one cardio session on each of them, no more, no fewer (the weekly cardio minutes stay the same)
      const cPick = cardioPins(p).filter(d => days.includes(d)).length;
      const nC = own ? cPick : cPick || Math.max(1, days.length - nL) + (bg === "lose" && (days.length >= 5 || days.length - nL < 2) && !light ? 1 : 0), cMins = Math.max(nC * 20, mins - nL * liftMin);
      const mine = ownSport(p) || (cardio === "own" ? "Your sport" : "");
      const mods = mine ? ["own"] : cardio === "mix" ? ["walk", "bike", "run"] : [cardio];
      const circuit = !mine && bg !== "gain" && nC >= 2 && ph !== "Base" && !light;
      // keep my running mileage: the cardio is runs that add up to the miles picked (80% in a lighter week), one longer run
      // on the long day and the rest easy, with strides on one. More runs than cardio days share a lifting day, so none gets too long.
      const keepMi = own && !cPick ? 0 : keepMiOf(p);
      if (keepMi){
        const wkMi = keepMi * (light ? .8 : 1), nR = cPick || Math.min(days.length, Math.max(nC, Math.ceil(keepMi / 7)));
        const L = half(Math.max(3, Math.min(14, nR === 1 ? wkMi : Math.max(wkMi * .3, wkMi / nR)))), e = nR > 1 ? Math.min(L, half(Math.max(3, Math.min(10, (wkMi - L) / (nR - 1))))) : 0;
        list.push({s: {...runEasy(L, "Long easy run", "Your one longer run keeps your distance up while lifting stays the main focus."), long: true}, long: true});
        for (let k = 1; k < nR; k++){ const r = runEasy(e, "Easy run", "Easy miles hold your running fitness without taking away from your lifting.");
          list.push({s: k === 1 ? {...r, steps: r.steps.concat([["Finish with 6 × 20 s strides, full recovery", null, null]])} : r}); }
      }
      for (let k = 0; k < nC && !keepMi; k++){
        const isLong = k === 0, mode = mods[k % mods.length];
        if (circuit && k === nC - 1){
          list.push({s: S("cardio", "Circuit · 25 min", 25, ["Warm up: 5 min brisk walk or easy cardio", (ph === "Peak" ? "5" : "4") + " rounds, 40 s on and 20 s off: bodyweight squats · push-ups (on your knees is fine) · mountain climbers · reverse lunges · plank", "Cool down: 5 min easy walk"], "Short circuits build fitness fast and need no equipment."), hard: true});
          continue;
        }
        let m = Math.round(cMins / nC * (isLong && nC > 1 ? 1.35 : nC > 1 ? .85 : 1));
        m = Math.max(20, Math.min(isLong ? 120 : 60, m));
        // "Long" only when the session really is long (Dec 7: a lone 20 min walk, or 25 min next to a 20 min one, was a "Long walk"):
        // 30 min or more as the longer of several cardio sessions, an hour or more when it's the week's only one
        const lng = isLong && m >= (nC > 1 ? 30 : 60);
        let ss;
        if (mode === "own"){ const om = Math.max(45, Math.min(75, m));
          const pr = practiceSteps(fam, mine0, ph, light, newbie, k); ss = S("cardio", mine + " · " + hm(om), om, pr.steps, pr.why, {drill: "practice", fam, label: "Your sport"});
          if (drills){ if (k === 0) drills.first = ss; else drills.cands.push(ss); } }
        else if (mode === "walk") ss = S("walk", (lng ? "Long walk" : "Brisk walk") + " · " + hm(m), m, [lng ? "Comfortable pace. Bring a friend, a podcast or a hilly route." : "Walk briskly: talking takes a little effort", m >= 40 && !isLong ? "Add hills or stairs for a few minutes if you have them" : "Easy last 5 minutes"], "Walking burns calories and builds your heart without beating up your joints.", isLong ? {long: true} : {});
        else if (mode === "bike") ss = S("bike", (lng ? "Long ride" : "Easy ride") + " · " + hm(m), m, ["Easy to steady: you can talk in sentences", lng ? "Outdoors or an indoor bike both count" : "Last 10 minutes a little stronger if you feel good"], "Cycling builds fitness with very little stress on your knees.", isLong ? {long: true} : {});
        else if (lvl === "regular"){ const mi = half(Math.max(2, Math.min(isLong ? 8 : 5, m * 60 / easyPace))); ss = {...runEasy(mi, isLong ? "Long easy run" : "Easy run", "Easy running builds your engine. Keep it conversational."), ...(isLong ? {long: true} : {})}; }
        else { const wk_ = Math.min(8, 1 + Math.floor(i / 2)), run = Math.min(5, Math.max(1, Math.round(wk_ * .6))), walk = Math.max(1, 3 - Math.floor(wk_ / 3)), rounds = Math.max(4, Math.round((m - 10) / (run + walk)));
          // NEW26 (Jan 1, 2027): the time is what the steps add up to. At least 4 rounds made a "21 min" walk-run 26 min long
          const wr = NEW26 ? 10 + rounds * (run + walk) : m, wrT = !NEW26 ? hm(m) : wr < 60 ? wr + " min" : Math.floor(wr / 60) + " h" + (wr % 60 ? " " + wr % 60 + " min" : "");
          ss = {type: "easy", title: "Walk-run · " + wrT, mi: 0, k: "E", min: wr, steps: [["Warm up: 5 min brisk walk", null, null], [rounds + " × (run " + run + " min easy, walk " + walk + " min)", null, null], ["Cool down: 5 min walk", null, null]], why: "Short runs with walking breaks build up your running safely. The runs get longer every couple of weeks.", ...(isLong ? {long: true} : {})}; }
        list.push({s: ss, ...(isLong && nC > 1 ? {long: true} : {})});
      }
    } else {
      // NEW22 (Dec 21): the long ride reaches about 85% of event time at 15 mph (century 5 h 30, metric century 3 h 30) for anyone past
      // beginner, instead of stopping at 40% of the week's hours (a century topped out at 4 h)
      const evMin = bikeEventMi / 15 * 60, grow = NEW22 && p.fitLevel !== "new";
      const peakRide = grow ? Math.min(330, Math.max(evMin * .85, Math.min(evMin, 120))) : Math.min(330, bikeEventMi * .8 / 15 * 60);
      let longRide = Math.max(NEW22 ? 30 : 45, Math.min(peakRide * (light ? .7 : grow && raceDate && i === N - 2 ? .6 : 1), prevRide + rideStep(prevRide), grow ? peakRide : Math.max(60, mins * .4), i === 0 ? rideW1 : Infinity, NEW22 && lastRide ? lastRide + rideStep(lastRide) : Infinity));
      if (NEW22 && light) longRide = Math.max(30, Math.min(longRide, (lastRide || prevRide) * .85));   // a lighter week never rides longer than the build did
      if (!light){ prevRide = Math.max(prevRide, longRide); lastRide = Math.max(lastRide, longRide); }   // the week before the event: a shorter long ride
      list.push({s: S("bike", "Long ride · " + hm(longRide), longRide, ["Steady, conversational (zone 2)", longRide >= 120 && ph !== "Base" ? "Last hour a little stronger, still controlled" : "Smooth cadence, 85–90 rpm", longRide >= 75 ? "Eat 40–60 g of carbs an hour, drink every 15 min" : "Bring a bottle"], "Time in the saddle is what gets you through a long event.", {long: true, bmi: Math.round(longRide / 60 * 15)}), long: true});
      list.push({s: S("bike", ph === "Base" ? "Cadence ride · 50 min" : "Bike intervals · 1 h", ph === "Base" ? 50 : 60, ph === "Base" ? ["Easy riding", "8 × 1 min high cadence (100+ rpm), 2 min easy"] : ["Warm up 15 min", (ph === "Peak" ? "3 × 12" : "5 × 6") + " min hard (effort 7–8 of 10), equal easy between", "Cool down 10 min"], "Harder efforts raise the power you can hold.", NEW22 ? {mk: {k: ph === "Base" ? "cadence" : ph === "Peak" ? "bikePeak" : "bikeBuild"}} : null), hard: ph !== "Base"});
      const tempo = Math.max(45, mins * .2);
      list.push({s: S("bike", "Tempo ride · " + hm(tempo), tempo, ["Warm up 10 min", Math.round(Math.max(20, tempo - 20)) + " min at a steady, focused effort (6 of 10)", "Cool down 10 min"], "Tempo is what most of a long ride feels like late on.", NEW22 ? {mk: {k: "tempo"}} : null)});
      if (days.length >= 5) list.push({s: S("bike", "Recovery spin · 40 min", 40, ["Very easy, light gears"], "Easy spinning helps you recover.")});
      list.push({s: S("lift", "Strength for cyclists · 40 min", 40, ["Back squat 3 × 6", "Single-leg RDL 3 × 8 / leg", "Step-ups 3 × 8 / leg", "Plank 3 × 45 s", "Side plank 3 × 30 s / side"], "Strength keeps knees and back happy on long rides.")});
    }
    // NEW22 (Dec 21, plan check): an easy ride is never longer than the week's long ride, so a beginner who starts with a 30 min
    // long ride doesn't get a 50 min cadence ride in week 1 (the long ride sets the week's longest time in the saddle)
    if (NEW22 && (kind === "bike" || kind === "tri")){
      const lr = list.find(x => x.long && x.s.type === "bike"), L = lr ? lr.s.min : 0;
      if (L) list.forEach(x => { const s = x.s; if (x === lr || s.type !== "bike" || x.hard || s.min <= L || !/^(Cadence ride|Endurance ride with spin-ups|Tempo ride|Recovery spin) · /.test(s.title)) return;
        s.min = L; s.title = s.title.replace(/ · .*$/, " · " + hm(L)); });
      // week 1 stays near the hours the member said they have: the long ride gives back what the week runs over (never under 30
      // min or the member's own longest ride), and later weeks grow from there
      const tot = list.reduce((a, x) => a + (x.s.min || 0), 0), want = (p.hours || 0) * 60 * 1.1;
      if (i === 0 && lr && want && tot > want){ const m = Math.max(30, Math.min(L, haveRide), Math.round((L - (tot - want)) / 5) * 5);
        if (m < L){ lr.s.min = m; lr.s.title = lr.s.title.replace(/ · .*$/, " · " + hm(m)); if (lr.s.bmi) lr.s.bmi = Math.round(m / 60 * 15); lastRide = m; } }
    }
    if (gRun && raceIdx == null) gentleRuns(i < B ? gRun[i] : Math.max(...gRun) * TW[Math.min(TW.length - 1, i - B)]);
    // NEW24 (Dec 27): no other run is longer than that week's long run. An easy run is cut to it; a hard run keeps its warm-up and does
    // less hard running. A week that would run over 2 mi or 15% more than the biggest one so far gets a shorter hard run too.
    if (NEW24 && raceIdx == null && (kind === "hyrox" || kind === "tri")){
      const L = Math.max(0, ...list.filter(x => x.s.type === "long").map(x => x.s.mi || 0)), all = () => list.reduce((z, x) => z + (x.s.mi || 0), 0);
      const cut = (s, to) => { if (to >= s.mi) return s; const name = s.title.replace(/ · [^·]*$/, ""), rep = /^(\d+) × (1 km|800 m)( .*)$/.exec(s.title);
        if (s.type === "easy") return {...s, title: name + " · " + to + " mi", mi: to, min: runMin(to), steps: [[s.steps[0][0], to, "E"]]};
        if (rep){ const one = rep[2] === "1 km" ? .621 : .5, n = Math.min(+rep[1], Math.max(2, Math.floor((to - 2.5) / one + .01))), work = Math.round(n * one * 10) / 10;
          return n === +rep[1] ? s : {...s, title: n + " × " + rep[2] + rep[3], mi: half(2.5 + work), min: Math.round((s.min - (+rep[1] - n) * one * P.T / 60) / 5) * 5, steps: [s.steps[0], [s.steps[1][0].replace(/^\d+/, n), work, "T"], s.steps[2]]}; }
        const less = s.mi - to, t = s.steps.length === 3 ? s.steps[1][1] - less : 0;
        return t >= 1 ? {...s, title: name + " · " + to + " mi", mi: to, min: Math.round(s.min - less * P.T / 60), steps: [s.steps[0], [s.steps[1][0].replace(String(s.steps[1][1]), String(t)), t, s.steps[1][2]], s.steps[2]]} : s; };
      if (L) list.forEach(x => { if (x.s.type !== "long" && x.s.mi > L) x.s = cut(x.s, L); });
      const over = runTop ? all() - runTop - Math.max(2, runTop * .15) : 0, q = list.find(x => x.s.type === "workout" && !x.s.base && x.s.mi);
      if (over > 0 && !q && !mix && !gRun && kind === "tri"){ const k = list.findIndex(x => /^Easy run/.test(x.s.title)), to = k < 0 ? 0 : Math.floor((list[k].s.mi - over) * 2) / 2; if (k >= 0){ if (to >= 2) list[k].s = cut(list[k].s, to); else list.splice(k, 1); } }   // the extra easy run comes in gradually
      if (over > 0 && q) q.s = cut(q.s, Math.max(3.5, Math.floor((q.s.mi - over) * 2) / 2));
      /* NEW25 (Dec 30, iPhone Simulator: a new runner's Ironman went from 10 to 17 running miles in week 7): on 3 days the tempo run and
         the run off the bike both began the same week. Still well over, the brick waits, the tempo run starts as a short easy one and,
         last, the long run holds. tests/simulator_round2.mjs */
      const ran = NEW25 && kind === "tri" ? weeks.map(w => w.days.flatMap(d => d.sessions).filter(x => x.type !== "race").reduce((z, x) => z + (x.mi || 0), 0)) : [];   // what really fit on their days
      if (ran.length && !mix && !gRun && (ph === "Build" || ph === "Peak")){
        const top = Math.max(...ran), lim = top + Math.max(2.5, top * .25), far = () => all() - lim, lg = list.find(x => x.s.type === "long");
        if (far() > 0){ const k = list.findIndex(x => x.with === "long" && x.s.mi); if (k >= 0) list.splice(k, 1); }
        if (far() > 0 && q){ q.s = runEasy(Math.max(2, Math.floor((q.s.mi - far()) * 2) / 2)); q.hard = false; }
        if (far() > 0 && lg){ const m = Math.max(3, Math.min(lg.s.mi, runLong), Math.floor((lg.s.mi - far()) * 2) / 2); if (m < lg.s.mi){ lg.s = {...lg.s, title: "Long run · " + m + " mi", mi: m, min: runMin(m), steps: [[lg.s.steps[0][0], m, "L"]]}; prevLong = Math.min(prevLong, m); } }
      }
      runLong = Math.max(runLong, ...list.filter(x => x.s.type === "long").map(x => x.s.mi || 0));
      runTop = Math.max(runTop, all());
    }
    list.forEach(x => fitSteps(x.s));   // last, once every length is settled
    // extra lifting days the person asked for (multisport: at most 2, HYROX 3)
    const wantL = Math.min(kind === "hyrox" ? 3 : 2, p.lifts || 0), haveL = list.filter(x => x.s.type === "lift").length, LK = ["full", "upper", "lower"];
    for (let k = haveL; k < wantL && raceIdx == null && kind !== "fit"; k++){ const L = LIFTS[LK[k % 3]]; list.push({s: S("lift", L.title + (light ? " · light" : ""), 45, L.steps, "Strength keeps you durable while endurance volume climbs.")}); }
    // no lifting asked for (Dec 8; Matthew: "No strength day unless they pick Strength"): a sign-up that didn't tap Strength
    // carries noLift, and its week has no lift sessions until they set lifting days themselves (then p.lifts > 0 wins)
    if (p.noLift && !p.lifts) for (let k = list.length - 1; k >= 0; k--) if (list[k].s.type === "lift") list.splice(k, 1);
    if (ride3 && raceIdx == null){   // the third ride, once every other length is settled
      const lr = list.find(x => x.long && x.s.type === "bike"), iv = list.find(x => x !== lr && x.s.type === "bike");
      const easy = Math.min(lr.s.min, ph === "Taper" ? 30 : light ? 35 : RIDE3_MIN), room = ph === "Taper" ? 0 : Math.max(0, p.hours * 60 - list.reduce((a, x) => a + (x.s.min || 0), 0));
      const im = Math.min(iv.s.min, Math.max(RIDE3_MIN, Math.floor((iv.s.min - Math.max(0, easy - room)) / 5) * 5));
      if (im < iv.s.min){ iv.s.min = im; iv.s.title = iv.s.title.replace(/ · .*$/, " · " + hm(im)); fitSteps(iv.s); }
      const e = {s: S("bike", "Easy ride · " + hm(easy), easy, ["Easy the whole way: you can talk in full sentences", "Smooth cadence, around 85–90 rpm"], "Easy time on the bike builds endurance without tiring you for the harder days.")}; fitSteps(e.s); list.push(e);
    }
    // place: race week fixed → long on long day (+ brick) → second long next to it → hard days spread out → the rest on the emptiest days (max 2 a day)
    const put = (d, s) => wk[d].sessions.push(s), free = days.filter(d => d !== raceIdx);
    list.filter(x => x.fixed != null).forEach(x => put(x.fixed, x.s));
    if (raceIdx == null && kind === "fit" && p.ownWeek){
      // own week: cardio first on each ticked cardio day (the longer one on the long day), then a lift on each ticked lifting day.
      // A day ticked for both gets both, cardio listed first. Soft rule: a leg lift the day before the longer session trades
      // places with an upper-body lift when there is one; otherwise it stays where they put it.
      const cD = cardioPins(p).filter(d => days.includes(d)), lD = liftPins(p).filter(d => days.includes(d));
      const lDay = cD.includes(longDay) ? longDay : cD[cD.length - 1];
      const cards = list.filter(x => x.s.type !== "lift"), lifts = list.filter(x => x.s.type === "lift");
      const longC = cards.find(x => x.long) || cards[0];
      if (longC && lDay != null) put(lDay, longC.s);
      const restC = cD.filter(d => d !== lDay); cards.filter(x => x !== longC).forEach((x, k) => { if (restC[k] != null) put(restC[k], x.s); });
      lifts.forEach((x, k) => { if (lD[k] != null) put(lD[k], x.s); });
      if (lDay != null){
        const legs = s => s.type === "lift" && /lower|legs|full body/i.test(s.title), eve = (lDay + 6) % 7, li = wk[eve].sessions.findIndex(legs);
        const legNear = d => [-1, 1].some(k => d + k !== eve && d + k >= 0 && d + k <= 6 && wk[d + k].sessions.some(legs));   // avoid back-to-back leg days
        const o = li < 0 ? -1 : lD.filter(d => d !== eve && wk[d].sessions.some(s => s.type === "lift" && !legs(s))).sort((a, b) => legNear(a) - legNear(b))[0];
        if (li > -1 && o != null){ const oi = wk[o].sessions.findIndex(s => s.type === "lift" && !legs(s)), t = wk[eve].sessions[li]; wk[eve].sessions[li] = wk[o].sessions[oi]; wk[o].sessions[oi] = t; }
      }
    } else if (raceIdx == null){
      // everyday plans: cardio only on the picked cardio days; the longer session moves to the last of them if its day isn't one
      const cPins = kind === "fit" ? cardioPins(p).filter(d => free.includes(d)) : [], isCardio = x => cPins.length > 0 && x.s.type !== "lift";
      const lDay = cPins.length && !cPins.includes(longDay) ? cPins[cPins.length - 1] : longDay;
      const L1 = list.find(x => x.long), L2 = list.find(x => x.long2), brick = list.find(x => x.with === "long");
      if (L1){ put(lDay, L1.s); if (brick) put(lDay, brick.s); }
      if (L2) put(longRunDayOf(p, free, lDay), L2.s);
      // a long run day they picked counts as a hard day; other runs, hard work and lifts go there only when nothing else is open
      const rPick = L2 ? pickedLongRun(p, free, lDay) : null, onRun = d => d === rPick ? 1 : 0, hardDays = rPick != null ? [lDay, rPick] : [lDay];
      if (mix || ride3) placeMix({wk, list, free, lDay, classes: cleanClasses(p.classes), pins: liftPins(p), gap});
      const pins = liftPins(p).filter(d => free.includes(d)), pinOf = (x, d) => x.s.type === "lift" && pins.length ? (pins.includes(d) && !wk[d].sessions.some(s => s.type === "lift") ? 0 : 1)
        : x.s.type === "lift" && cPins.length ? (cPins.includes(d) ? 1 : 0) : 0;   // no lifting days picked: lifts go to the days without cardio first
      // keep-mileage plans: a leg lift stays off the day before the long run when another day works
      const legPen = (x, d) => kind === "fit" && keepMiOf(p) && x.s.type === "lift" && /lower|legs|full body/i.test(x.s.title) && (d + 1) % 7 === lDay ? 1 : 0;
      // a cardio session may only use a picked cardio day that has no cardio yet (falls back to any day only if none is left)
      const cOnly = (x, ds) => { if (!isCardio(x)) return ds; const c = ds.filter(d => cPins.includes(d) && !wk[d].sessions.some(s => s.type !== "lift")); return c.length ? c : ds; };
      list.filter(x => !mix && !ride3 && x.hard && !x.long && !x.long2).forEach(x => {
        const d = cOnly(x, free.filter(d => d !== lDay && wk[d].sessions.length < 2)).sort((a, b) => (onRun(a) - onRun(b)) || (pinOf(x, a) - pinOf(x, b)) || (legPen(x, a) - legPen(x, b)) || (Math.min(...hardDays.map(h => gap(b, h))) - Math.min(...hardDays.map(h => gap(a, h)))) || (wk[a].sessions.length - wk[b].sessions.length))[0];
        if (d != null){ put(d, x.s); hardDays.push(d); }
      });
      list.filter(x => !mix && !ride3 && !x.hard && !x.long && !x.long2 && x.with !== "long").sort((a, b) => (b.early ? 1 : 0) - (a.early ? 1 : 0)).forEach(x => {   // early (NEW24): the gentle start's second run finds its own day first, never the long run's
        const d = cOnly(x, free.filter(d => !(x.early && wk[d].sessions.some(s => s.mi > 0)) && wk[d].sessions.length < 2 && !(x.s.type === "lift" && d === lDay && !pins.includes(d)) && !wk[d].sessions.some(s => s.type === x.s.type)))
          .sort((a, b) => (x.s.mi > 0 || x.s.type === "lift" ? onRun(a) - onRun(b) : 0) || (pinOf(x, a) - pinOf(x, b)) || (legPen(x, a) - legPen(x, b)) || (wk[a].sessions.length - wk[b].sessions.length) || (gap(b, lDay) - gap(a, lDay)))[0];
        if (d != null) put(d, x.s);
        else if (rPick != null && x.s.type === "lift" && wk[lDay].sessions.length < 2 && !wk[lDay].sessions.some(s => s.type === "swim")){   // a tight week: a swim moves to the ride's day, so the lift isn't lost
          const from = free.find(d => d !== lDay && d !== rPick && wk[d].sessions.some(s => s.type === "swim") && !wk[d].sessions.some(s => s.type === "lift")) ?? free.find(d => d === rPick && wk[d].sessions.some(s => s.type === "swim"));
          if (from != null){ const k = wk[from].sessions.findIndex(s => s.type === "swim"); put(lDay, wk[from].sessions[k]); wk[from].sessions[k] = x.s; } }
      });
      // keep-mileage plans: a leg lift that still landed the day before the long run trades places with an upper-body lift
      if (kind === "fit" && keepMiOf(p)){
        const legs = s => s.type === "lift" && /lower|legs|full body/i.test(s.title), eve = (lDay + 6) % 7, li = wk[eve].sessions.findIndex(legs);
        const legNear = d => [-1, 1].some(k => d + k !== eve && d + k >= 0 && d + k <= 6 && wk[d + k].sessions.some(legs));   // no back-to-back leg days
        const o = li < 0 ? -1 : days.filter(d => d !== eve && d !== lDay && wk[d].sessions.some(s => s.type === "lift" && !legs(s))).sort((a, b) => (legNear(a) - legNear(b)) || (gap(b, lDay) - gap(a, lDay)))[0];
        if (li > -1 && o != null && o > -1){ const oi = wk[o].sessions.findIndex(s => s.type === "lift" && !legs(s)), t = wk[eve].sessions[li]; wk[eve].sessions[li] = wk[o].sessions[oi]; wk[o].sessions[oi] = t; }
      }
    }
    // own sport with 2+ sessions a week: one practice session (not the first, longer one) becomes the sport-support session, in the same
    // slot with the same minutes. It takes the one furthest from the main session, so sprints or rounds don't sit next to the game.
    if (drills && drills.cands.length){
      const at = s => wk.findIndex(d => d.sessions.includes(s)), d0 = drills.first ? at(drills.first) : -1;
      const c = drills.cands.filter(s => at(s) > -1).sort((a, b) => (d0 < 0 ? 0 : gap(at(b), d0) - gap(at(a), d0)) || at(a) - at(b))[0];
      if (c){ const [t, st, why] = supportSession(drills.fam, drills.sport, drills.ph, drills.light, drills.newbie), d = wk[at(c)], j = d.sessions.indexOf(c);
        d.sessions[j] = S("cardio", t + " · " + hm(c.min), c.min, st, why, {drill: "support", fam: drills.fam, label: SUPPORT_LABEL[t] || t}); }
    }
    const totMin = wk.reduce((a, d) => a + d.sessions.reduce((b, s) => b + (s.min || 0), 0), 0);
    weeks.push({n: i + 1, start: ws, phase: kind === "fit" ? phase.replace("Base", "Foundation").replace("Peak", "Push") : phase, miles: half(wk.reduce((a, d) => a + d.sessions.reduce((b, s) => b + (s.mi || 0), 0), 0)), hours: Math.round(totMin / 6) / 10, days: wk});
  }
  if (NEW22 && !p.ownWeek && !(mix && cleanClasses(p.classes).length)) multiLegs(weeks, liftPins(p));   // with their own numbers and classes, each class day keeps its open spot
  if (NEW25 && kind === "hyrox" && !liftPins(p).length && !(mix && cleanClasses(p.classes).length)) hyroxLegs(weeks);
  const out = {profile: p, P, pred: fit.pred, weeks, start, raceDate, created: today, multi: kind};
  // NEW22 (Dec 21): a 70.3 or full-distance plan that tops out far below what the race asks says so, in plain words, like a running
  // plan's "tops out at" note (a beginner full-distance plan peaked at a 2 h ride and 2,450 yd swim with no message)
  const need = TRI_NEED[goal];
  if (NEW22 && need && raceDate){
    const pre = weeks.filter(w => !/Taper|Race week/.test(w.phase)).flatMap(w => w.days.flatMap(d => d.sessions));
    const ride = Math.max(0, ...pre.filter(s => s.type === "bike").map(s => s.min || 0)), run = Math.max(0, ...pre.filter(s => s.mi > 0 && s.type !== "race").map(s => s.mi));
    const swim = Math.max(0, ...pre.filter(s => s.type === "swim").map(s => s.yd || 0));
    const gaps = [ride < need[0] * .75 ? ["ride", hm(ride), "a " + hm(need[0]) + " ride"] : null, run < need[1] * .75 ? ["run", run + " mi", "a " + need[1] + " mi run"] : null,
      swim < need[2] * .75 ? ["swim", swim.toLocaleString("en-US") + " yd", "a " + need[2].toLocaleString("en-US") + " yd swim"] : null].filter(Boolean);
    const list = a => a.length < 2 ? a[0] : a.slice(0, -1).join(", ") + " and " + a[a.length - 1];
    if (gaps.length && !pre.length) out.note = "Your race is less than " + (weeks.length + 1) + " weeks away, so this plan only keeps you fresh for it. There isn't time left to build. If you haven't trained for it, pick a race further out.";
    else if (gaps.length) out.note = "At the hours you have now, " + list(gaps.map(x => "your longest " + x[0] + " is " + x[1])) + ". Most people finishing a " +
      (goal === "tri_full" ? "full-distance triathlon" : "70.3") + " build to about " + list(gaps.map(x => x[2])) + ". If you can, add training hours, or pick a race further out" + (weeks.length < 24 ? " (plans go up to 24 weeks)" : "") + ".";
  }
  return out;
}

/* ============ fixed classes (Dec 23, 2026; Boss picked version A: one Classes row in Adjust plan) ============
   A class or practice a member goes to on set days every week: p.classes = [{sport, days, min, name?, from?}], up to 4. The plan is
   built as always, then each week makes room: a class takes the place of one planned session of its own sport (the easiest first,
   never the long run or long ride), so nothing is doubled. With none of that sport in the week it's an extra session. Then a hard
   workout on a class day moves to a better day when there is one: never onto the long day, never next to another hard day. The lifting
   days a member picked stay put. No class in the 3 days before the race or after it, and no HYROX class in race week. A class is led by someone else, so the app never
   makes it easier, moves it on its own or sends it step by step to a watch (s.cls).
   from: the day it was added, so a class added on Thursday doesn't read as missed on Tuesday.
   own: 1 (Jan 1, 2027): a sport they do by themselves every week, not a class. Same place in the plan, but its words say "Ride", never "class" or "coach" (s.solo).
   A profile without classes gets exactly the plan it had. tests/classes.mjs */
const CLASS_SPORTS = {swim: ["swim", "Swim class"], bike: ["bike", "Ride class"], run: ["easy", "Run class"], lift: ["lift", "Strength class"], hyrox: ["hyrox", "HYROX class"], other: ["cardio", "Class"]};
const SOLO_SPORTS = {swim: ["Swim", "swim"], bike: ["Ride", "ride"], run: ["Run", "run"], lift: ["Strength", "strength workout"], hyrox: ["HYROX", "HYROX session"], other: ["Workout", "workout"]};   // own: the title, and the word after "your"
const CLASSES_MAX = 4;
const classLabel = c => "Your " + (c.own ? SOLO_SPORTS[c.sport][1] : "class");
const classTitle = c => { if (c.own) return c.sport === "other" && c.name ? c.name.charAt(0).toUpperCase() + c.name.slice(1) : SOLO_SPORTS[c.sport][0];
  if (c.sport !== "other") return CLASS_SPORTS[c.sport][1]; if (!c.name) return "Class";
  const n = c.name.charAt(0).toUpperCase() + c.name.slice(1);
  return /\b(class|club|practice|training|session|game|lesson)s?$/i.test(n) ? n : n + (["field", "court", "ice"].includes(sportFamily(n)) ? " practice" : " class"); };
function cleanClasses(v){
  return (Array.isArray(v) ? v : []).filter(c => c && typeof c === "object" && Object.prototype.hasOwnProperty.call(CLASS_SPORTS, c.sport)).map(c => {
    const days = [...new Set((Array.isArray(c.days) ? c.days : []).map(Number).filter(d => Number.isInteger(d) && d >= 0 && d <= 6))].sort((a, b) => a - b);
    const min = Math.max(15, Math.min(240, Math.round((+c.min || 60) / 5) * 5)), name = c.sport === "other" ? String(c.name || "").replace(/[<>"`\u0000-\u001f]/g, "").replace(/\s+/g, " ").trim().slice(0, 30) : "";
    return {sport: c.sport, days, min, ...(name ? {name} : {}), ...(/^\d{4}-\d{2}-\d{2}$/.test(c.from || "") ? {from: c.from} : {}), ...(c.own === 1 ? {own: 1} : {})};
  }).filter(c => c.days.length).slice(0, CLASSES_MAX);
}
/* Added workouts that repeat every week (a ride each Monday, say) as weekly sports, so the next plan keeps them. Counts a sport on one weekday
   at least 3 weeks running and still going in the last 2 weeks; its length is the middle of its last 4. {classes, drop: [dates and ids they
   stand for]}. Saves nothing: only the next plan asks (tests/change_plan.mjs). */
const ADD_SPORT = {bike: "bike", swim: "swim", lift: "lift", hyrox: "hyrox", easy: "run", long: "run", workout: "run"}, addKey = x => (x.id || "") + "|" + x.date + "|" + (x.kind || x.type || "");
function weeklyFromAdds(p, today){
  const has = cleanClasses(p && p.classes), by = {}, dw = d => (new Date(d + "T12:00:00Z").getUTCDay() + 6) % 7;
  (Array.isArray(p && p.adds) ? p.adds : []).forEach(x => { const sp = x && okDate(x.date) && ADD_SPORT[x.kind || x.type], min = x && (+x.min || (sp === "run" && +x.mi > 0 ? x.mi * (p.easyPace > 300 ? p.easyPace : 600) / 60 : 0)); if (sp && min > 0) (by[sp + dw(x.date)] = by[sp + dw(x.date)] || []).push({x, sp, min, d: dw(x.date)}); });
  const out = [];
  Object.values(by).forEach(l => {
    l.sort((a, b) => a.x.date < b.x.date ? -1 : 1); let run = 1, best = 1; for (let i = 1; i < l.length; i++){ run = daysBetween(l[i - 1].x.date, l[i].x.date) === 7 ? run + 1 : 1; best = Math.max(best, run); }
    const {sp, d} = l[0]; if (best < 3 || l[l.length - 1].x.date < addDays(today, -14)) return;
    if (has.some(c => c.sport === sp && c.days.includes(d))) return;   // that day already has one of these every week
    const m = l.slice(-4).map(y => y.min).sort((a, b) => a - b), min = Math.max(15, Math.min(240, Math.round(m[Math.floor(m.length / 2)] / 5) * 5)), e = out.find(c => c.sport === sp && c.min === min);
    (e || (out.push({sport: sp, days: [], min, own: 1, of: []}), out[out.length - 1])).days.push(d); out.find(c => c.sport === sp && c.min === min).of.push(...l.map(y => addKey(y.x))); });
  while (out.length > 1 && out.length + has.length > CLASSES_MAX){   // more lengths than rows: the two closest of one sport share a row
    let b = null; out.forEach((a, i) => out.forEach((c, j) => { if (j > i && a.sport === c.sport && (!b || Math.abs(a.min - c.min) < b.g)) b = {i, j, g: Math.abs(a.min - c.min)}; })); if (!b) break;
    const a = out[b.i], c = out[b.j]; a.min = Math.round((a.min * a.days.length + c.min * c.days.length) / (a.days.length + c.days.length) / 5) * 5; a.days = a.days.concat(c.days); a.of = a.of.concat(c.of); out.splice(b.j, 1); }
  const fit = out.slice(0, Math.max(0, CLASSES_MAX - has.length));   // no row left: those stay as added workouts, on their dates
  return {classes: has.concat(fit.map(({of, ...c}) => ({...c, days: c.days.sort((a, b) => a - b)}))), drop: fit.flatMap(c => c.of)};
}
// which planned sessions a class can stand in for
function classFits(p, c, s){
  if (s.cls || s.type === "race" || s.skipped) return false;
  if (c.sport === "swim") return s.type === "swim";
  if (c.sport === "bike") return s.type === "bike" && !s.long;
  if (c.sport === "run") return s.type === "easy" && !s.long && !((p.weekMix && hasLongRun2(p) || ride3On(p)) && /^Brick/.test(s.title));   // with numbers they picked, the short run off the bike isn't one of them
  if (c.sport === "lift") return s.type === "lift";
  if (c.sport === "hyrox") return (s.type === "hyrox" && !/simulation/i.test(s.title)) || (p.goal === "hyrox" && s.type === "workout");   // a HYROX plan's race-effort run goes only once its HYROX sessions have
  return p.goal === "everyday" && s.type !== "lift" && !s.long;   // CrossFit, yoga, soccer: an everyday plan's cardio
}
function applyClasses(plan, p){
  const cl = cleanClasses(p && p.classes); if (!cl.length || !plan || !Array.isArray(plan.weeks)) return plan;
  const race = plan.raceDate, avgE = plan.P && Array.isArray(plan.P.E) ? (plan.P.E[0] + plan.P.E[1]) / 2 : 600;
  const gap = (a, b) => Math.min(Math.abs(a - b), 7 - Math.abs(a - b)), pins = liftPins(p), trainDays = [...new Set([...(p.days || []), ...cardioPins(p)].map(Number))];
  const picked = hasLongRun2(p) && (!!weekMixOf(p) || ride3On(p));   // weekly numbers they picked: the week was already laid out around the classes (placeMix)
  const short = cleanShort(p), fits = (s, d) => !short[d] || !(s.mi > Math.min(short[d].mi || 99, short[d].min ? short[d].min * 60 / avgE : 99));
  // what a session is worth keeping: the easiest go first
  const worth = (s, c) => (c.sport === "hyrox" && s.type === "workout" ? 5 : 0) + (isLong(s) ? 4 : isHard(s) ? 2 : 0) + (/^(Strength · (full|lower)|Medium-long)/i.test(s.title) ? 1 : 0);
  plan.weeks.forEach(w => {
    const D = w.days, on = [];
    cl.forEach(c => c.days.forEach(d => { const x = D[d]; if (!x || x.pre || (c.from && x.date < c.from)) return;
      if (race && x.date >= addDays(race, c.sport === "hyrox" ? -6 : -3)) return;
      on.push({c, d}); }));
    if (!on.length) return;
    const live = d => D[d] && !D[d].pre && on.some(o => !o.c.from || D[d].date >= o.c.from) && !(race && D[d].date >= addDays(race, -3)), freed = [];
    on.sort((a, b) => a.d - b.d).forEach(o => {
      const {c, d} = o, cand = [], race1 = race && race <= addDays(w.start, 6);
      D.forEach((x, k) => { if (live(k)) x.sessions.forEach((s, i) => { if (classFits(p, c, s)) cand.push({k, i, s}); }); });
      cand.sort((a, b) => (picked ? (a.k === d ? 0 : 1) - (b.k === d ? 0 : 1) : 0) || (worth(a.s, c) - worth(b.s, c)) || (gap(a.k, d) - gap(b.k, d)) || a.k - b.k);
      const out = cand[0], [type, ] = CLASS_SPORTS[c.sport]; let tip = "";
      if (out){ D[out.k].sessions.splice(out.i, 1); if (out.k !== d) freed.push(out.k);
        if (type === "swim" && isLong(out.s)){ const m = /Continuous (\d+) yd/.exec(stepText(out.s)); if (m) tip = "If there's time, swim " + m[1] + " yd without stopping: that's this week's race practice"; }
        if (type === "easy" && out.s.mi - c.min * 60 / avgE >= 1.5 && !race1) tip = "The plan had " + out.s.mi + " mi today. Feeling good? Add easy miles before or after"; }
      const longMi = Math.max(0, ...D.flatMap(x => x.sessions.filter(s => s.type === "long").map(s => s.mi || 0))), mi = type === "easy" ? half(Math.min(c.min * 60 / avgE, longMi || 99)) : 0;
      const nm = {swim: "swims", bike: "rides", run: "easy runs", lift: "lifts", hyrox: "HYROX sessions", other: "cardio sessions"}[c.sport];
      o.s = {type, title: classTitle(c) + " · " + hm(c.min), mi, min: c.min, ...(mi ? {k: "E"} : {}), cls: 1, ...(c.own ? {solo: 1} : {}), label: classLabel(c),
        steps: [[race1 ? "Race week: keep it easy, and stop early if you feel tired" : c.own ? "Go by feel" : "Follow your coach and go by feel", null, null], ...(tip ? [[tip, null, null]] : [])],
        why: out ? classLabel(c) + " counts as one of this week's " + nm + ", so nothing is doubled. The rest of the week is planned around it." : classLabel(c) + " is on top of your plan's own sessions. The rest of the week is planned around it."};
    });
    on.forEach(o => { D[o.d].sessions.push(o.s); });
    if (picked){ weekTotals(w); return; }
    const has = k => on.some(o => o.d === k), hardAt = k => D[k].sessions.some(s => !s.cls && isHard(s)), raceAt = k => D[k].sessions.some(s => s.type === "race");
    const heavy = k => k >= 0 && k <= 6 && D[k].sessions.some(s => !s.cls && legHeavy(s)), move = (a, i, b) => { const s = D[a].sessions.splice(i, 1)[0], l = s.type === "lift" ? -1 : D[b].sessions.findIndex(x => x.type === "lift"); D[b].sessions.splice(l < 0 ? D[b].sessions.length : l, 0, s); };   // before that day's lift
    const classDays = [...new Set(on.map(o => o.d))];
    // two sessions of one sport on a class day: the planned one takes the day the class freed
    classDays.forEach(d => { const c = on.find(o => o.d === d).c, i = D[d].sessions.findIndex(s => classFits(p, c, s) && !isLong(s)); if (i < 0) return;
      if (c.sport === "lift" && pins.includes(d) && p.ownWeek) return;
      const t = freed.find(k => !has(k) && !raceAt(k) && D[k].sessions.length < 2 && fits(D[d].sessions[i], k)); if (t == null) return;
      freed.splice(freed.indexOf(t), 1); move(d, i, t); });
    // a hard workout on a class day looks for a better day: a day off, or a trade with an easy session of that day
    classDays.forEach(d => {
      const club = on.some(o => o.d === d && o.c.sport === "run");   // a run club on a workout's day would be two runs in one day: the workout goes to a day without a run, even the day after legs
      const i = D[d].sessions.findIndex(s => !s.cls && (isHard(s) || club && isRunSess(s)) && !isLong(s) && s.type !== "race"); if (i < 0) return;
      const s = D[d].sessions[i], run = isRunSess(s), others = [0, 1, 2, 3, 4, 5, 6].filter(k => k !== d && (hardAt(k) || raceAt(k))), near = k => others.length ? Math.min(...others.map(o => gap(o, k))) : 9;
      const hardCls = k => on.some(o => gap(o.d, k) === 1 && o.c.sport === "hyrox") ? 1 : 0;
      const twice = run && club, hard = isHard(s);
      const best = [0, 1, 2, 3, 4, 5, 6].filter(k => k !== d && live(k) && !has(k) && !hardAt(k) && !raceAt(k) && trainDays.includes(k) && (!hard || near(k) >= 2) && (twice || !heavy(k - 1)) && fits(s, k)).map(k => {
        const e = D[k].sessions.findIndex(x => !x.cls && x.type !== "lift" && !isHard(x)), busy = D[k].sessions.length;
        if (twice && D[k].sessions.some(isRunSess)) return null;
        return e >= 0 && (run ? isRunSess(D[k].sessions[e]) || busy > 1 : true) ? {k, e} : busy < 2 && !(run && D[k].sessions.some(isRunSess)) ? {k, e: -1} : null;
      }).filter(x => x && (x.e < 0 || fits(D[x.k].sessions[x.e], d))).sort((a, b) => ((heavy(a.k - 1) ? 1 : 0) - (heavy(b.k - 1) ? 1 : 0)) || (hardCls(a.k) - hardCls(b.k)) || (D[a.k].sessions.length - D[b.k].sessions.length) || (gap(a.k, d) - gap(b.k, d)))[0];
      if (!best) return;
      if (best.e >= 0){ const x = D[best.k].sessions[best.e]; D[best.k].sessions[best.e] = s; D[d].sessions[i] = x; } else move(d, i, best.k); });
    // three on a class day: a lift the plan placed itself (or an easy extra) goes to a quieter day
    classDays.forEach(d => { if (D[d].sessions.length < 3) return;
      const i = D[d].sessions.findIndex(s => !s.cls && (s.type === "lift" ? !(p.ownWeek && pins.includes(d)) : !isHard(s) && !isRunSess(s))); if (i < 0) return;
      const s = D[d].sessions[i], legs = legHeavy(s);
      const t = [0, 1, 2, 3, 4, 5, 6].filter(k => k !== d && live(k) && !has(k) && !raceAt(k) && D[k].sessions.length === 1 && !D[k].sessions.some(x => x.type === s.type || isLong(x)) && !(legs && k < 6 && hardAt(k + 1)) && !(legs && (heavy(k - 1) || heavy(k + 1)))).sort((a, b) => gap(a, d) - gap(b, d))[0];
      if (t != null) move(d, i, t); });
    weekTotals(w);
  });
  return plan;
}

/* ============ shared tracking logic (app + server) ============ */
const avgW = (weights, end) => { const v = []; for (let i = 0; i < 7; i++){ const x = weights[addDays(end, -i)]; if (x) v.push(x); } return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
const weekIdx = (plan, date) => Math.floor(daysBetween(plan.start, date) / 7);
function dayOf(plan, date){ const wi = weekIdx(plan, date); const w = plan.weeks[wi]; return w ? w.days[dow(date)] : null; }

/* watch data (sleep, resting HR, HRV) vs the last 14 days: a clearly low HRV or high resting HR
   lowers readiness a little, the way a Garmin or Whoop recovery score would */
function devSignals(dev, date){
  const d = dev && dev[date]; if (!d) return null;
  const prev = Object.keys(dev).filter(k => k < date && k >= addDays(date, -14)).map(k => dev[k]);
  const avg = k => { const v = prev.map(x => x[k]).filter(x => x > 0); return v.length >= 3 ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  const hrvA = avg("hrv"), rhrA = avg("rhr"), notes = []; let pen = 0;
  if (d.hrv && hrvA){ const pc = (d.hrv - hrvA) / hrvA; if (pc <= -.12){ pen += 8; notes.push("HRV " + Math.round(-pc * 100) + "% below your normal"); } else if (pc >= .08) notes.push("HRV above your normal"); }
  if (d.rhr && rhrA){ const df = d.rhr - rhrA; if (df >= 5){ pen += 6; notes.push("resting HR " + Math.round(df) + " bpm above normal"); } else if (df <= -3) notes.push("resting HR below normal"); }
  if (d.sleep_score != null && d.sleep_score < 60){ pen += 5; notes.push("sleep score " + d.sleep_score); }
  return {sleep_h: d.sleep_h || null, sleep_score: d.sleep_score != null ? d.sleep_score : null, rhr: d.rhr || null, hrv: d.hrv || null, steps: d.steps || null, active_cal: d.active_cal || null, hrvA, rhrA, pen, notes};
}
/* Sleep outlier (Matthew, Nov 18): last night far outside the member's own normal (median of up to 28 earlier nights,
   at least 7) gets a plain morning note: how far off, and what it usually means for training. Not medical advice.
   dev: {date: {sleep_h, ...}}. Returns null when last night was normal or there isn't enough history. */
function sleepOutlier(dev, date){
  const d = dev && dev[date]; if (!d || !(d.sleep_h > 0)) return null;
  const hist = Object.keys(dev).filter(k => k < date && k >= addDays(date, -28)).map(k => dev[k].sleep_h).filter(x => x > 0).sort((a, b) => a - b);
  if (hist.length < 7) return null;
  const med = hist[Math.floor(hist.length / 2)], spread = hist[Math.floor(hist.length * .75)] - hist[Math.floor(hist.length * .25)];
  const diff = d.sleep_h - med, lim = Math.max(1.25, 1.5 * spread);
  if (Math.abs(diff) < lim) return null;
  const h = x => (Math.round(x * 10) / 10) + " h", lowest = d.sleep_h <= hist[0], most = d.sleep_h >= hist[hist.length - 1];
  const short = diff < 0;
  const text = short
    ? `You slept ${h(d.sleep_h)}, about ${h(-diff)} less than your usual ${h(med)}${lowest ? " (your shortest night in 4 weeks)" : ""}. After a short night your heart rate tends to run higher and runs feel harder than they should, so keep today's effort easy and aim for an earlier night.`
    : `You slept ${h(d.sleep_h)}, about ${h(diff)} more than your usual ${h(med)}${most ? " (your longest night in 4 weeks)" : ""}. A long night often means your body is catching up after hard training or a rough stretch. If you feel flat, keep today easy.`;
  return {hours: d.sleep_h, usual: med, diff: Math.round(diff * 10) / 10, dir: short ? "short" : "long", text};
}
/* Stress nudge (Matthew, Nov 18: "let them know to breathe or to relax or to take the day off, kind of like how Garmin
   does"). Input: today's Garmin daily summary so far (high-stress seconds, average, Garmin's own qualifier), the member's
   usual average stress (median of earlier days, or null) and today's readiness level (0 good .. 2 low). At most one
   nudge a day is sent by the worker; this only says whether and what. */
/* Has last night really come in? (Dec 6, Matthew: a morning push said "your readiness and sleep are in" while nothing had
   synced.) True only when the member's own day row for that date holds last night's sleep (hours or a sleep score), from any
   tracker (Garmin, Apple Health, Oura, WHOOP...): the same condition readiness() needs, so the app has a score to show.
   HRV, steps or stress alone don't count. */
function sleepLanded(dev, date){
  const d = dev && dev[date]; return !!d && (d.sleep_h > 0 || d.sleep_score != null);
}
function stressNudge(t, usualAvg, readinessLevel){
  if (!t) return null;
  const high = (t.high_s || 0) / 60, avg = t.avg, q = String(t.qualifier || "").toLowerCase();
  const stressful = high >= 45 || (/stressful/.test(q) && avg >= 40 && (usualAvg == null || avg >= usualAvg + 10));
  if (!stressful) return null;
  const veryHard = /very_stressful/.test(q) || high >= 120;
  // Dec 21 (Matthew: notifications should look "nice, smooth, and aesthetic"): two short lines, under 90 characters
  if (veryHard && readinessLevel === 2)
    return {kind: "rest", title: "Big stress day", body: "Stress is high and readiness is low. Take it easy today, or rest."};
  const mins = high >= 45 ? `About ${high >= 90 ? Math.round(high / 60 * 10) / 10 + " hours" : Math.round(high / 5) * 5 + " minutes"} of high stress today` : "A stressful stretch today";
  return veryHard ? {kind: "breathe", title: "Stressful day", body: mins + ". Breathe slow and keep the rest of today easy."}
    : {kind: "breathe", title: "Take a breath", body: mins + ". Breathe in for 4, out for 6, ten times."};
}
/* Morning readiness push (Matthew, Dec 3: "more personality and personal ... something different for the client even if
   the readiness isn't the same"). Tiers: primed, ready (hard days only), calm (good readiness but an easy or lift day: no push-hard words), go easier, recovery, off; three lines each. The pick moves one
   step every day, offset per member, so nobody gets the same line two days running and members don't all get the same one.
   The why is real data only: an unusual night (sleepOutlier) or the first watch note (devSignals). Never invent numbers. */
// Dec 21: each line is short so the whole push reads at a glance on the lock screen (two lines, WHOOP style)
const MORNING = {
  primed: [["You're primed{,n}", "{s} today. Load the bar."], ["Big day energy", "{s} today. Go have a day."], ["{n:You're} cooking", "{s} is on deck, so go after it."]],
  ready: [["Green light{,n}", "{s} today. Make it count."], ["Good to go{,n}", "Bounced back overnight. {s} today."], ["We're on{,n}", "{s} is the move today."]],
  easy: [["Easy does it{,n}", "{s}: go shorter, cap the effort."], ["Dial it back{,n}", "{s}: smooth, not hard."], ["Not a PR day", "Do {s} lighter today."]],
  calm: [["Good to go{,n}", "{s} today. Keep it smooth."], ["Feeling good{,n}", "{s} today, easy does it."], ["All set{,n}", "{s} is on the plan. Enjoy it."]],
  eased: [["Easier day set{,n}", "{s} today. Undo is in the app."], ["Your plan eased off", "{s} instead today."], ["Lighter today{,n}", "{s} today. Save it for the next one."]],   // the plan already changed the day (o.eased)
  rest: [["Sit this one out{,n}", "Easy or rest today. Walk, stretch, eat."], ["Recovery day{,n}", "Your body wants a break. Give it one."], ["Couch is the workout", "Keep today easy or off."]],
  off: [["Rest day{,n}", "Nothing planned. Enjoy it."], ["Day off{,n}", "Walk, eat well, sleep early."], ["Recharge day{,n}", "No training today. Let it soak in."]]
};
function morningPush(o){
  const n = String(o.name || "").trim(), r = o.r, rest = !o.sessions || o.sessions === "Rest day";
  const tier = o.eased && r.level && !rest ? "eased" : r.level === 2 ? "rest" : rest ? "off" : r.level === 1 ? "easy" : !o.hard ? "calm" : r.score >= 85 ? "primed" : "ready";
  let h = 0; for (const ch of String(o.seed || "")) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const v = (Math.floor(Date.parse(o.date + "T12:00:00Z") / 864e5) + h) % 3;
  const fill = x => x.replace("{,n}", n ? ", " + n : "").replace(/\{n:([^}]*)\}/, (m, d) => n ? n + ", you're" : d).replace("{s}", o.sessions || "");
  const [t, b] = MORNING[tier][v], odd = o.odd, bad = x => /% below|bpm above|sleep score|^training/.test(x), note = (r.watch || []).find(x => r.level ? bad(x) : !bad(x));
  const why = odd ? `You slept ${odd.hours} h, ${Math.abs(odd.diff)} h ${odd.dir === "short" ? "under" : "over"} your usual.` : note ? note[0].toUpperCase() + note.slice(1) + "." : "";
  // the score always shows: a long first name drops out of the title rather than push the score off the lock screen
  let title = fill(t) + " · " + r.score; if (title.length > 34) title = fill(t.replace("{,n}", "").replace(/\{n:([^}]*)\}/, "$1")) + " · " + r.score;
  // o.lead: "Yesterday got away." when yesterday's workout was missed; the reason drops out first if all three don't fit
  const lead = o.lead ? o.lead + " " : "", line = fill(b);
  const body = (lead + (why ? why + " " : "") + line).length <= 90 ? lead + (why ? why + " " : "") + line : (lead + line).length <= 90 ? lead + line : (why ? why + " " : "") + line;
  return {title, body, tier, v};
}
/* ---------- recent training in the readiness score (Dec 21, 2026) ----------
   The 7 days before this morning against the member's own 4 weeks. Only workouts that came straight from a watch, ring or Apple
   Health, or were logged in Mileset: never Strava's data, because the score is told to the AI coach (Strava's terms). A workout
   that is here from Strava counts only through `wear`, the wearable's own copy of its numbers (api/worker.js). It only takes
   points off, for a real jump, and says nothing until there are 4 weeks to compare with. Scores before LOAD_FROM don't change. */
const LOAD_FROM = "2026-12-22", LOAD_MIN7 = 500, LOAD_MIN28 = 6;
function ownActs(acts){
  const own = [];
  (acts || []).forEach(a => {
    if (a.source === "sample" || !(a.minutes > 0) && a.source !== "strava" || a.source === "apple" && a.wear === "x") return;
    if (a.source !== "strava"){ own.push(a); return; }
    let w = null; try { w = typeof a.wear === "string" && a.wear[0] === "{" ? JSON.parse(a.wear) : null; } catch(e){}
    if (w && w.src && w.src !== "strava" && w.minutes > 0) own.push({date: a.date, source: w.src, type: w.type, minutes: w.minutes, avg_hr: w.avg_hr || 0, sport: w.sport || null, rpe: a.rpe || null});
  });
  // typed in by hand and also sent by the watch: once, the watch's copy
  const watch = own.filter(a => a.source !== "manual");
  return own.filter(a => a.source !== "manual" || !watch.some(b => b.date === a.date && b.type === a.type && Math.abs(b.minutes - a.minutes) <= Math.max(10, .25 * Math.max(a.minutes, b.minutes))));
}
function trainLoad(acts, date, maxHr){
  if (!date || date < LOAD_FROM) return null;
  const own = ownActs(acts), from = addDays(date, -28), d7 = addDays(date, -7), win = own.filter(a => a.date >= from && a.date < date);
  if (win.length < LOAD_MIN28 || !own.some(a => a.date <= from)) return null;
  let load7 = 0, load28 = 0; win.forEach(a => { const l = loadOf(a, maxHr); load28 += l; if (a.date >= d7) load7 += l; });
  if (load7 < LOAD_MIN7) return null;
  const ratio = load7 / (load28 / 4), pen = ratio > 1.5 ? 8 : ratio > 1.3 ? 4 : 0;   // the same lines as the Recent load row
  return {ratio, pen, note: pen ? "training " + Math.round((ratio - 1) * 100) + "% above your normal" : null};
}
function readiness(c, sig, load){
  const lp = load && load.pen || 0, notes = (sig && sig.notes || []).concat(lp ? [load.note] : []);
  // no check-in yet: a first read from the watch alone (sleep, sleep score, HRV, resting HR); the check-in refines it
  if (!c){
    if (!sig || !(sig.sleep_h > 0 || sig.sleep_score != null)) return null;
    const sh = sig.sleep_h || null, sc = sig.sleep_score;
    const q = sc != null ? Math.max(0, Math.min(1, (sc - 40) / 50)) : sh ? Math.max(0, Math.min(1, (sh - 5) / 3)) : .5;
    const score = Math.max(0, Math.round((sh ? Math.min(1, sh / 8) : q) * 30 + q * 20 + 20 + 10 + 7) - (sig.pen || 0) - lp);
    const level = (sh && sh < 5) || score < 50 ? 2 : score < 70 ? 1 : 0;
    return {score, level, word: ["Ready to train", "Go easier today", "Recovery day"][level], tone: ["long", "work", "race"][level], watch: notes.length ? notes : null, watchOnly: true};
  }
  const score = Math.max(0, (sig && sig.pen ? -sig.pen : 0) - lp + Math.round(Math.min(1, c.sleep_h / 8) * 30 + (c.sleep_q - 1) / 4 * 20 + (5 - c.soreness) / 4 * 20 + (c.energy - 1) / 4 * 20 + (5 - c.stress) / 4 * 10));
  const level = c.sleep_h < 5 || score < 50 ? 2 : score < 70 ? 1 : 0;
  return {score, level, word: ["Ready to train", "Go easier today", "Recovery day"][level], tone: ["long", "work", "race"][level], watch: notes.length ? notes : null};
}
const ADJ = {
  1: {walk: "Easier today: a shorter, relaxed walk is plenty.", cardio: "Easier today: 2–3 rounds at a steady effort, or swap it for a walk.", swim: "Easier today: swim the main set at a steady effort and skip the last third.", bike: "Easier today: keep the whole ride easy and cut 20–30 min.", hyrox: "Easier today: half the rounds, at a steady effort.", workout: "Easier today: do one rep fewer and run the reps at the slow end of the range.", long: "Easier today: cut 2 mi and keep every mile easy.", race: "", easy: "Keep it strictly conversational. Slow is fine.", lift: "Drop one set from each exercise."},
  2: {walk: "Recovery day: a gentle 15–20 min walk, or rest.", cardio: "Recovery day: skip the circuit. An easy walk instead.", swim: "Recovery day: an easy 20 min swim, or rest.", bike: "Recovery day: 30–40 min very easy spin, or rest.", hyrox: "Recovery day: skip the stations. An easy 20–30 min walk or spin instead.", workout: "Recovery day: swap this for 30–40 min very easy, or rest. Move the workout to a later day this week.", long: "Recovery day: make it half the distance, all easy, or move it.", race: "", easy: "Make it 20–30 min very easy, or rest.", lift: "Skip it, or keep it light and short."}
};
/* ---------- every activity counts ----------
   Pickleball, soccer, yoga, a hike: anything you do is classified from the sport your watch/Strava sent
   (or the name you typed), given an effort score and counted as training load (session RPE × minutes,
   Foster 2001: works with no heart-rate data at all). Easy-ish sports can stand in for a missed easy run. */
const SPORTS = [
  [/pickle|tennis|padel|badminton|squash|racquet|table.?tennis|ping.?pong|racket/i, "Racquet sport", 5],
  [/soccer|futbol|basketball|volleyball|football|hockey|rugby|lacrosse|ultimate|handball|netball|softball|baseball|cricket/i, "Team sport", 6],
  [/yoga|pilates|stretch|mobility|barre|tai.?chi|breath|meditat/i, "Yoga & mobility", 2],
  [/hike|trek/i, "Hike", 4], [/walk/i, "Walk", 2],
  [/row|erg|kayak|canoe|paddl|stand.?up|\bsup\b/i, "Rowing & paddling", 5],
  [/ellip|stair|stepper|step|elliptical/i, "Cardio machine", 4],
  [/ski|snowboard|skate|inline|rollerski/i, "Snow & skate", 5],
  [/climb|boulder/i, "Climbing", 5],
  [/box|kickbox|martial|mma|jiu|bjj|karate|judo|wrestl|muay/i, "Combat sport", 7],
  [/dance|zumba/i, "Dance", 4], [/golf/i, "Golf", 2], [/surf|kite|wind/i, "Water sport", 4],
  [/hiit|crossfit|bootcamp|circuit|hyrox|f45|orangetheory/i, "HIIT", 7],
  [/spin|peloton|cycl|ride|bike/i, "Ride", 4], [/swim/i, "Swim", 4],
  [/run|jog|treadmill|track/i, "Run", 4], [/weight|strength|lift|gym|workout/i, "Strength", 5]
];
const TYPE_SPORT = {run: ["Run", 4], bike: ["Ride", 4], swim: ["Swim", 4], lift: ["Strength", 5], other: ["Activity", 4]};
/* What the member said a workout was (Dec 22, 2026; Matthew: "we should ask them what it was, and then we can correlate the stats and
   metrics to what they told us it was"). Kept in activities.said, beside what the watch or ring sent. [key, label, usual effort] */
const SAID = [["class", "Class", 6], ["lift", "Strength", 5], ["run", "Run", 4], ["bike", "Ride", 4], ["swim", "Swim", 4], ["cardio", "Cardio machine", 4],
  ["yoga", "Yoga", 2], ["sport", "Sport", 5], ["walk", "Walk", 2], ["other", "Something else", 4]];
const SAID_MAP = Object.fromEntries(SAID.map(x => [x[0], x]));
// the kind a workout counts as: what they said first, then what the watch sent
const kindOf = a => !a.said || !SAID_MAP[a.said] || a.said === "other" ? a.type : TYPE_SPORT[a.said] ? a.said : "other";
const rawTxt = a => (String(a.sport || "") + " " + String(a.src_name || a.name || "")).replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_-]/g, " ").toLowerCase().trim();
/* The title follows the answer (Matthew, Dec 22: "fix title": "Rowing" becomes "Class"). Nothing is written over: the watch's or ring's
   name stays in activities.name (src_name here) and comes back if the answer does. Only a name made of plain sport words and a time of
   day ("Rowing", "Morning Ride") changes; anything else may be the member's own words, so it stays. A name that already says the
   answer stays too: "Pilates" answered Class is still Pilates. name_auto = 1 marks a title that came from the answer. */
const PLAIN_NAME = /^(early|morning|lunch|lunchtime|midday|afternoon|evening|night|late|other|workout|activity|exercise|training|session|sport|sports|general|indoor|outdoor|open|water|pool|lap|cardio|mixed|metabolic|functional|traditional|core|strength|weight|weights|weightlifting|lifting|lift|high|intensity|interval|hiit|circuit|cross|crossfit|fitness|gym|class|run|running|jog|jogging|trail|track|treadmill|ride|riding|bike|biking|cycle|cycling|spin|spinning|virtual|mountain|road|gravel|stationary|swim|swimming|row|rowing|rower|erg|machine|elliptical|stair|stairs|stepper|climber|climbing|step|walk|walking|hike|hiking|yoga|pilates|barre|stretch|stretching|flexibility|mobility|mind|body|cooldown|and|dance|dancing|kickboxing|boxing|martial|arts|tennis|pickleball|soccer|basketball|volleyball|golf|skiing|snowboarding)$/;
const words = s => String(s || "").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const nameSent = a => a.name_auto ? {...a, name: a.src_name, src_name: null, name_auto: null} : a;
const isAutoName = a => !a.src_name && (words(a.name).every(w => PLAIN_NAME.test(w)) || (!!a.sport && words(a.name).join(" ") === words(a.sport).join(" ")));
function showName(a){
  const o = nameSent(a), sd = o.said && o.said !== "other" && SAID_MAP[o.said];
  if (!sd || !isAutoName(o) || guessSaid({...o, said: null, type: o.src_type || o.type}) === o.said) return o;
  return {...o, name: sd[1], src_name: o.name, name_auto: 1};
}
// housework that a ring files as a workout: never checks off, stands in for or asks about a planned session (unless they named it)
const isChore = a => !a.said && a.type === "other" && /house ?work|yard ?work|garden|chore|cleaning|shovel|mow(ing)?\b|vacuum|laundry|cooking/.test(rawTxt(a));
const isDance = a => !a.said && a.type === "other" && /danc|zumba/.test(rawTxt(a));
function sportOf(a){
  const sd = a.said && SAID_MAP[a.said], t = (a.sport || "") + " " + (a.name || "");
  if (sd && a.said !== "sport" && a.said !== "other") return {label: sd[1], rpe: sd[2]};
  if (sd && a.said === "sport"){ const x = SPORTS.slice(0, 2).concat(SPORTS.slice(7)).find(([re, l]) => re.test(t) && !/^(HIIT|Ride|Swim|Run|Strength)$/.test(l)); return x ? {label: x[1], rpe: x[2]} : {label: sd[1], rpe: sd[2]}; }
  if (a.type !== "run" && a.type !== "lift") for (const [re, label, rpe] of SPORTS) if (re.test(t)) return {label, rpe};
  const [label, rpe] = TYPE_SPORT[a.type] || TYPE_SPORT.other; return {label, rpe};
}
const FEEL_RPE = {"easy": 3, "just right": 5, "hard": 7, "very hard": 9};
// effort 1-10: what the athlete said > heart rate vs max > what the sport usually is
function effortOf(a, maxHr){
  if (a.rpe > 0) return Math.min(10, Math.max(1, Math.round(a.rpe)));
  if (a.feel && FEEL_RPE[a.feel]) return FEEL_RPE[a.feel];
  if (a.avg_hr > 0 && maxHr > 0){ const f = a.avg_hr / maxHr; return f < .6 ? 2 : f < .68 ? 3 : f < .75 ? 4 : f < .8 ? 5 : f < .85 ? 6 : f < .89 ? 7 : f < .93 ? 8 : 9; }
  return sportOf(a).rpe;
}
const PLAN_RPE = {easy: 3, long: 4, workout: 7, race: 8, lift: 5, hyrox: 7, walk: 2, cardio: 4, bike: 4, swim: 4, brick: 6};
const loadOf = (a, maxHr) => Math.round((a.minutes || 0) * effortOf(a, maxHr));
const SUB_TYPES = new Set(["easy", "walk", "cardio"]);
const maxHrFor = p => p ? (p.maxHr || (p.age ? Math.round(208 - .7 * p.age) : 0)) : 0;   // Tanaka 2001 when no max is set
const niceSport = a => { if (a.said && a.said !== "other") return isAutoName(nameSent(a)) ? showName(a).name : sportOf(a).label; const t = String(a.sport || "").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/_/g, " ").toLowerCase().trim(); return t && !/^(workout|other|activity|run|ride|swim|weight ?training)$/.test(t) ? t.replace(/^\w/, c => c.toUpperCase()) : ""; };
// Dec 22: a hard session (effort 7 or more: a HYROX race, a hard class) never stands in for an easy day. Only for plans built with
// the pv 4 rules, so a day an older plan already ticked off stays ticked. A hard walk or hike is still a walk.
const HARD_SUB = 7, tooHard = (plan, a) => !!plan && n22Of(plan.profile) && !!a && a.type !== "run" && !/^(Walk|Hike)$/.test(sportOf(a).label) && effortOf(a, maxHrFor(plan.profile)) >= HARD_SUB;
function dayMatches(plan, acts, date){
  const day = dayOf(plan, date); if (!day) return {};
  const as = acts.filter(a => a.date === date && !isChore(a)), kind = k => as.filter(a => kindOf(a) === k), used = new Set(), m = {};
  // a class they named goes through its own pass below, and dancing doesn't check off a session by itself
  const pools = {run: kind("run"), lift: kind("lift"), bike: kind("bike"), swim: kind("swim"), other: as.filter(a => ["other", "lift"].includes(kindOf(a)) && a.said !== "class" && !isDance(a))};
  const take = (k, no) => { const a = (pools[k] || []).find(x => !used.has(x) && !(no && no(x))); if (a) used.add(a); return a; };
  day.sessions.forEach((s, i) => {
    const k = s.type === "lift" ? "lift" : s.type === "bike" ? "bike" : s.type === "swim" ? "swim" : s.type === "hyrox" || s.type === "walk" || s.type === "cardio" ? "other" : "run";
    // Dec 28 (a member's report): strength on a walk or cardio day covers the day, but it's shown as strength (sub), never as "Brisk walk,
    // done". A real walk that day comes first. A circuit or their own drills can be a strength workout, so those keep the plain match.
    const soft = s.type === "walk" || (s.type === "cardio" && !s.drill && !/^circuit/i.test(s.title || "")), hard = x => s.type === "walk" && tooHard(plan, x), isLift = x => kindOf(x) === "lift";
    const a = (soft ? take(k, x => isLift(x) || hard(x)) || take(k, hard) : take(k)) || (s.type === "race" && s.multi ? as.find(x => !used.has(x)) : null);
    if (a){ used.add(a); m[i] = soft && isLift(a) ? {...a, sub: sportOf({...a, type: "lift"}).label} : a; }
  });
  // Dec 22: a class or cardio machine they told us about takes the place of that day's cardio from 60% of its planned effort. Never a
  // long run, long ride, race or two-sport session, and in a race plan never a key session either (keyIn).
  for (const x of as.filter(a => a.said === "class" || a.said === "cardio")){
    if (used.has(x)) continue;
    const i = day.sessions.findIndex((s, k) => !m[k] && !s.skipped && standIn(plan, s, x.said) && loadOf(x, maxHrFor(plan.profile)) >= sessionMinutes(plan, s) * (PLAN_RPE[s.type] || 4) * .6);
    if (i >= 0){ used.add(x); m[i] = {...x, sub: sportOf(x).label}; }
  }
  // second pass: a different sport done instead of an easy session (pickleball on an easy-run day) counts for it
  // when it was at least ~60% of the planned effort. Runs, workouts, long runs and races still need the real thing.
  day.sessions.forEach((s, i) => {
    if (m[i] || !SUB_TYPES.has(s.type)) return;
    const want = sessionMinutes(plan, s) * (PLAN_RPE[s.type] || 3) * .6;
    const a = as.find(x => !used.has(x) && kindOf(x) !== "run" && !isDance(x) && x.minutes > 0 && !tooHard(plan, x) && loadOf(x, maxHrFor(plan.profile)) >= want);
    if (a){ used.add(a); m[i] = {...a, sub: sportOf(a).label}; }
  });
  // third pass (Dec 22): the planned lift done as another strength workout. A ring or watch files Pilates, barre or a plain "Other"
  // as not a lift, so the lift day stayed "not done". It counts from 60% of the planned time.
  day.sessions.forEach((s, i) => {
    if (m[i] || s.type !== "lift") return;
    const a = as.find(x => !used.has(x) && !x.said && x.type === "other" && x.minutes >= sessionMinutes(plan, s) * .6 && liftLike(x));
    if (a){ used.add(a); m[i] = {...a, sub: niceSport(a) || sportOf(a).label}; }
  });
  return m;
}
// a session another kind of workout can't replace: long and two-sport days and races always, and the hard days of a race plan
const keyIn = (plan, s) => ["long", "race", "brick"].includes(s.type) || s.multi || /^long\b/i.test(s.title || "") ||
  (!!plan.raceDate && (s.type === "workout" || s.type === "hyrox" || !!s.mk || /tempo|interval|threshold|race|rehears|simulat|\bset\b/i.test(s.title || "")));
const standIn = (plan, s, said) => ["easy", "walk", "cardio", "bike", "swim"].concat(said === "class" ? ["workout", "hyrox"] : []).includes(s.type) && !keyIn(plan, s);
// strength work by its name; a bare "Other" or "Workout" from a ring or watch gets the benefit of the doubt
const liftLike = a => { const t = rawTxt(a);
  return /strength|weight|lift|\bgym\b|\bcore\b|functional|cross ?(train|fit)|hiit|high intensity|pilates|barre|calisthen|kettlebell/.test(t) || /^(other|workout|activity|\s)*$/.test(t); };
/* What they did instead (Dec 22, 2026): {session index: activity + {label, enough}} for the day's planned sessions that nothing
   matched while another workout was done. A ride on a long run day isn't the long run, so it's never "done", but the day isn't
   "missed" either. It takes at least 15 min and 40% of the planned time, so a short walk doesn't stand in for a long run. enough:
   60% or more of the planned effort (the same bar as the easy-day rule), so the app doesn't move the session to another day. */
function insteadOf(plan, acts, date, m){
  const day = plan && dayOf(plan, date), out = {}; if (!day || day.paused || day.pre || day.preJoin) return out;
  m = m || dayMatches(plan, acts, date); const used = new Set(Object.values(m).map(a => a && a.id)), mh = maxHrFor(plan.profile);
  const left = acts.filter(a => a.date === date && a.minutes > 0 && !used.has(a.id) && !isChore(a)).sort((a, b) => loadOf(b, mh) - loadOf(a, mh));
  day.sessions.forEach((s, i) => {
    if (m[i] || s.skipped || s.type === "race") return;
    const min = sessionMinutes(plan, s), k = left.findIndex(a => a.minutes >= Math.max(15, min * .4)); if (k < 0) return;
    const a = left.splice(k, 1)[0];
    out[i] = {...a, label: niceSport(a) || sportOf(a).label, enough: loadOf(a, mh) >= min * (PLAN_RPE[s.type] || 4) * .6};
  });
  return out;
}
/* Sessions nobody has to chase, move or make easier: another workout covered them, or a class made the lift optional. {index: true} */
function coveredBy(plan, acts, date, m){
  m = m || dayMatches(plan, acts, date); const out = optionalOn(plan, acts, date, m), od = insteadOf(plan, acts, date, m);
  for (const i in od) if (od[i].enough) out[i] = true; return out;
}
/* The day's lift is optional once a class is done: a class already has some strength work in it. {session index: true} */
function optionalOn(plan, acts, date, m){
  const day = plan && dayOf(plan, date), out = {}; if (!day || !acts.some(a => a.date === date && a.said === "class" && a.minutes >= 30)) return out;
  m = m || dayMatches(plan, acts, date); day.sessions.forEach((s, i) => { if (s.type === "lift" && !m[i] && !s.skipped) out[i] = true; });
  return out;
}
/* Should the save sheet ask "What was this?" (Dec 22). Only for a synced workout that isn't the day's planned one: never for the real
   thing, housework, anything under 15 minutes or a walk under 30. Once the day's plan is done, or on a rest day, only when the watch or
   ring couldn't name it as a run, lift, ride or swim. */
function askWhat(plan, acts, a){
  if (!plan || !a || a.source === "manual" || a.source === "sample" || !(a.minutes >= 15)) return false;
  if (a.said) return true;                       // answered: the sheet shows it, so it can be changed
  if (isChore(a) || (guessSaid(a) === "walk" && a.minutes < 30)) return false;
  const day = dayOf(plan, a.date); if (!day || day.paused || day.pre || day.preJoin) return false;
  const m = dayMatches(plan, acts, a.date), hit = Object.values(m).find(x => x.id === a.id);
  if (hit && !hit.sub) return false;
  return !!hit || !guessSaid(a) || day.sessions.some((s, i) => !m[i] && !s.skipped);
}
// the likely answer from what the watch or ring sent, or null when it only says "Workout"
function guessSaid(a){
  if (TYPE_SPORT[a.type] && a.type !== "other") return a.type;
  const t = rawTxt(a), l = /^(other|workout|activity|\s)*$/.test(t) ? "" : sportOf({...a, said: null, type: "other"}).label;
  return /pilates|barre/.test(t) || l === "HIIT" || l === "Dance" ? "class" : l === "Yoga & mobility" ? "yoga" : l === "Walk" || l === "Hike" ? "walk" : l === "Rowing & paddling" || l === "Cardio machine" ? "cardio"
    : /sport|Climbing|skate|Golf/i.test(l) ? "sport" : l === "Strength" ? "lift" : l === "Ride" ? "bike" : l === "Swim" ? "swim" : l === "Run" ? "run" : null;
}
/* The answer they gave last time for a workout like this one: same name from the watch or ring, about the same length, and about the
   same time of day (a 20-minute row at noon isn't the 5 AM class). Only answers they gave themselves count, newest first. */
function rememberSaid(acts, a){
  const clock = x => { const h = String(x.start_local || "").match(/T(\d{2}):(\d{2})/); return h ? +h[1] * 60 + +h[2] : null; }, t = rawTxt(a), c = clock(a);
  if (isChore({...a, said: null}) || !(a.minutes >= 15) || c == null) return null;
  const like = acts.filter(x => x.id !== a.id && x.said && !x.said_auto && x.date <= a.date && rawTxt(x) === t && Math.abs(x.minutes - a.minutes) <= .35 * Math.max(x.minutes, a.minutes) &&
    clock(x) != null && Math.min(Math.abs(clock(x) - c), 1440 - Math.abs(clock(x) - c)) <= 120).sort((x, y) => (y.start_local || y.date).localeCompare(x.start_local || x.date));
  return like.length ? like[0].said : null;
}
/* what one activity did, in plain words, without AI (works for any sport and with no watch) */
function actSummary(plan, acts, a, today, maxHr){
  maxHr = maxHr || maxHrFor(plan && plan.profile); const sp = sportOf(a), rpe = effortOf(a, maxHr), load = loadOf(a, maxHr);
  const word = rpe <= 2 ? "very easy" : rpe <= 4 ? "easy" : rpe <= 6 ? "moderate" : rpe <= 8 ? "hard" : "all-out";
  const how = a.rpe > 0 || a.feel ? "from how you said it felt" : a.avg_hr > 0 && maxHr ? "from your heart rate" : "typical for " + sp.label.toLowerCase();
  const out = {label: sp.label, rpe, load, word, lines: []};
  out.name = niceSport(a) || sp.label;
  out.headline = out.name + (a.minutes ? " · " + (a.seconds ? fmtTime(runSecs(a)) : a.minutes + " min") : "") + " · " + word;
  out.lines.push("Effort " + rpe + "/10 (" + how + "). Training load " + load + ".");
  if (!plan) return out;
  const m = dayMatches(plan, acts, a.date), idx = Object.keys(m).find(i => m[i].id === a.id), day = dayOf(plan, a.date);
  const s = idx != null && day ? day.sessions[idx] : null;
  const inst = s ? null : insteadOf(plan, acts, a.date, m), ii = inst && Object.keys(inst).find(i => inst[i].id === a.id);
  const nm = x => x.type === "easy" ? "easy run" : x.title.toLowerCase(), left = !s && day && tooHard(plan, a) ? day.sessions.find((x, i) => SUB_TYPES.has(x.type) && !x.skipped && !m[i]) : null;
  if (s && m[idx].sub && s.type !== "lift" && kindOf(a) === "lift" && rpe < HARD_SUB) out.lines.push("Done in place of today's " + nm(s) + ", so the day still counts.");
  else if (s && m[idx].sub && s.type === "lift") out.lines.push("Counted as today's strength session.");
  else if (s && m[idx].sub) out.lines.push(rpe >= HARD_SUB ? "Ticked off today's " + nm(s) + ", but it was harder than that. Keep your next easy day easy." : "Counted as today's " + nm(s) + ": same aerobic work, different sport.");
  else if (left) out.lines.push("Too hard to count as today's " + nm(left) + ". It still counts toward this week's load" + (a.date === today ? ", so skip the " + nm(left) + " if your legs are tired." : "."));
  else if (s) out.lines.push("Checked off: " + s.title + ".");
  else if (ii != null) out.lines.push("Done instead of " + day.sessions[ii].title + ". It counts toward this week's load.");
  else if (day && !day.sessions.length) out.lines.push("Bonus on a rest day. It counts toward this week; keep tomorrow's first few minutes relaxed.");
  else out.lines.push("Extra on top of the plan. It counts toward this week's load.");
  // this week vs plan
  const ws = addDays(plan.start, Math.max(0, weekIdx(plan, a.date)) * 7), we = addDays(ws, 6), w = plan.weeks[weekIdx(plan, a.date)];
  if (w){
    const planned = w.days.reduce((t, d) => t + d.sessions.reduce((u, x) => u + sessionMinutes(plan, x) * (PLAN_RPE[x.type] || 4), 0), 0);
    const got = acts.filter(x => x.date >= ws && x.date <= we).reduce((t, x) => t + loadOf(x, maxHr), 0);
    if (planned > 0) out.lines.push("This week: " + Math.round(got / planned * 100) + "% of planned load done (" + got + " of " + Math.round(planned) + ").");
  }
  // a hard day changes tomorrow
  const nd = dayOf(plan, addDays(a.date, 1)), hardNext = nd && nd.sessions.find(x => x.type === "workout" || x.type === "long");
  if (rpe >= 7 && (a.minutes || 0) >= 40 && hardNext && a.date >= addDays(today || a.date, -1)) out.lines.push("That was hard. Tomorrow's " + hardNext.title.toLowerCase() + " stays, but start it 10 s/mi slower and only push if your legs come around.");
  return out;
}


/* ---------- runs adjust from how the last ones went ----------
   Workouts: reps (laps, or the work pace typed in) vs target. More than 6 s/mi faster = too easy:
   next workouts of that pace 5 s/mi faster and the next workout gets an extra rep. More than 6 s/mi
   slower = too hard: 5 s/mi slower. Max ±15 s/mi per pace. Easy and long runs: averaging over 20 s/mi
   faster than the easy range = too hard; two in a row adds a note to the next easy runs. An on-target
   long run makes the next long run's last mile steady. */
const PACE_KEYS = ["I", "T", "R", "M", "H", "G"];
function workPace(a, P){
  if (a.work_pace > 0) return {pace: a.work_pace, n: 1};
  let laps = a.laps; if (typeof laps === "string"){ try { laps = JSON.parse(laps); } catch(e){ laps = null; } }
  if (!Array.isArray(laps) || !laps.length) return null;
  const ls = laps.map(l => ({d: l[0] / 1609.34, t: l[1], hr: l[2]})).filter(l => l.d > .05 && l.t > 20);
  const w = ls.filter(l => l.t / l.d < P.E[0] - 25);
  if (!w.length) return null;
  const d = w.reduce((s, l) => s + l.d, 0), t = w.reduce((s, l) => s + l.t, 0), hr = w.filter(l => l.hr).reduce((s, l, _, arr) => s + l.hr / arr.length, 0);
  return {pace: t / d, n: w.length, hr: Math.round(hr) || null};
}
function paceRange(P, k){ return k === "E" || k === "L" ? fmtPace(P[k][0]) + "–" + fmtPace(P[k][1]) : fmtPace(P[k] - 5) + "–" + fmtPace(P[k] + 5); }
function assess(plan, s, a, offs, P0){
  const P = P0 || plan.P, pace = a.mi > 0 && a.minutes > 0 ? runSecs(a) / a.mi : null;
  if (s.type === "easy" || s.type === "long"){
    if (!pace) return {verdict: "unknown", why: "No distance and time to check against."};
    if (pace < P.E[0] - 20) return {verdict: "hard", pace, why: "Averaged " + fmtPace(pace) + "/mi, faster than your easy range (" + paceRange(P, "E") + "/mi)."};
    return {verdict: "ok", pace, why: "Averaged " + fmtPace(pace) + "/mi, right where " + (s.type === "long" ? "a long run" : "an easy run") + " should be."};
  }
  if (s.type === "workout"){
    if (s.base || !PACE_KEYS.includes(s.k)) return {verdict: "ok", pace, why: "Done. Base-phase sessions are about form, not exact paces."};
    const target = P[s.k] + ((offs || {})[s.k] || 0), w = workPace(a, P);
    if (!w) return {verdict: "unknown", pace, target, why: "Couldn't find the reps. Laps from your watch, or a work pace when you log it, let the plan check them."};
    const diff = w.pace - target;
    if (diff > 6) return {verdict: "hard", pace, work: w.pace, target, why: "Reps averaged " + fmtPace(w.pace) + "/mi, " + Math.round(diff) + " s/mi slower than the " + fmtPace(target) + " target."};
    if (diff < -6) return {verdict: "easy", pace, work: w.pace, target, why: "Reps averaged " + fmtPace(w.pace) + "/mi, " + Math.round(-diff) + " s/mi faster than the " + fmtPace(target) + " target."};
    return {verdict: "ok", pace, work: w.pace, target, why: "Reps averaged " + fmtPace(w.pace) + "/mi, right on the " + fmtPace(target) + " target."};
  }
  // Dec 21 (pv 4 plans): a ride or swim is graded too, by time done and effort (adaptMulti steps the next one)
  if ((s.type === "bike" || s.type === "swim") && n22Of(plan.profile)){ const v = msVerdict(plan, s, a); if (v.v !== "ok" && !(s.back && v.v === "up")) return {verdict: v.v === "down" ? "hard" : "easy", why: v.said}; }
  if (s.type === "race") return {verdict: "ok", pace, why: pace ? "Race done at " + fmtPace(pace) + "/mi average." : "Race done."};
  return {verdict: "ok", why: "Done."};
}
function feedback(plan, acts, today){
  const offs = {}, out = {assess: {}, offs, notes: {}, extra: {}};
  let pendingExtra = false, easyHot = 0, longOk = false;
  const all = [];
  plan.weeks.forEach(w => w.days.forEach(d => d.sessions.forEach((s, i) => all.push({date: d.date, i, s}))));
  const matchCache = {};
  const matchOf = date => matchCache[date] || (matchCache[date] = dayMatches(plan, acts, date));
  const ov = plan.paces; let ovOn = false;
  for (const x of all){
    if (x.date > today) break;
    // the member set their own zones: from that day on, earlier nudges to a zone they set no longer apply
    if (hasZones(ov) && !ovOn && (!ov.at || x.date >= ov.at)){ ovOn = true; ZONES.forEach(k => { if (ov[k] != null) delete offs[k]; }); pendingExtra = false; }
    const a = matchOf(x.date)[x.i]; if (!a) continue;
    if (x.s.own || x.s.cls || a.sub) continue;                       // a workout the athlete wrote has no plan paces to grade against
    const as = assess(plan, x.s, a, offs, paceOn(plan, x.date, true)), key = x.date + "-" + x.i; as.offsBefore = {...offs}; out.assess[key] = as;
    // no watch, no pace data: how hard it felt (1-10) adapts the plan instead
    if (as.verdict === "unknown" && a.rpe > 0){
      const r = a.rpe, t = x.s.type;
      as.verdict = t === "workout" ? (r <= 5 ? "easy" : r >= 9 ? "hard" : "ok") : t === "easy" || t === "long" ? (r >= 6 ? "hard" : "ok") : "unknown";
      as.byFeel = true; as.why = "Felt " + r + "/10. With no pace data, how it felt steers the next sessions.";
    }
    if (x.s.type === "workout" && !x.s.base && PACE_KEYS.includes(x.s.k) && x.s.k !== "G"){
      if (as.verdict === "easy"){ offs[x.s.k] = Math.max(-15, (offs[x.s.k] || 0) - 5); pendingExtra = true; }
      else if (as.verdict === "hard"){ offs[x.s.k] = Math.min(15, (offs[x.s.k] || 0) + 5); pendingExtra = false; }
      else if (as.verdict === "ok") pendingExtra = false;
    }
    if (x.s.type === "easy" || x.s.type === "long"){ easyHot = as.verdict === "hard" ? easyHot + 1 : as.verdict === "ok" ? 0 : easyHot; }
    if (x.s.type === "long") longOk = as.verdict === "ok";
  }
  if (hasZones(ov) && !ovOn) ZONES.forEach(k => { if (ov[k] != null) delete offs[k]; });
  const upcoming = all.filter(x => x.date >= today && !matchOf(x.date)[x.i]);
  if (pendingExtra){ const nx = upcoming.find(x => x.s.type === "workout" && !x.s.base); if (nx){ out.extra[nx.date + "-" + nx.i] = true; out.notes[nx.date + "-" + nx.i] = "Extra rep today: your last workout came in faster than target."; } }
  if (easyHot >= 2) upcoming.filter(x => x.s.type === "easy" && daysBetween(today, x.date) <= 7).forEach(x => { out.notes[x.date + "-" + x.i] = "Your last two easy runs were too fast. Hold it to " + paceRange(plan.P, "E") + "/mi."; });
  if (longOk && plan.profile.goal !== "5k"){ const nl = upcoming.find(x => x.s.type === "long"); if (nl && !/at (marathon|half) pace/.test(JSON.stringify(nl.s.steps))) out.notes[nl.date + "-" + nl.i] = "Last long run was on target: make the final mile steady, around " + fmtPace(plan.P.M) + "/mi."; }
  return out;
}
function withExtraRep(steps){
  let done = false;
  return steps.map(st => { if (done) return st; const m = /^(\d+) × /.exec(st[0]); if (!m) return st; done = true; return [st[0].replace(/^\d+/, String(+m[1] + 1))].concat(st.slice(1)); });
}

/* ---------- paces that keep up with fitness (Dec 2, Matthew: "Build it") ----------
   Paces start from the profile (fitnessFrom: a recent race, a typed easy pace or a mileage guess). autoPaces replays
   the last 8 weeks of runs, never before the day those answers were set (profile.fitAt, else built, else start), and
   moves one number, the marathon-pace equivalent every pace is built from:
   - a race or time trial (tagged race, the plan's race day or 5K time trial, or named race / time trial / parkrun) at
     5K, 10K, half or marathon distance resets it right away: a faster result is taken whole, a slower one moves it half
     way (at most 5%); more than 20% off the current estimate is treated as bad data
   - plan workouts: rep pace against the pace the model gives that effort, weighted by how hard it felt
   - easy and long runs: pace x heart rate against the member's own first runs in the window (so a wrong max HR cancels
     out), or with no watch a typed effort (easy at a quick pace = fitter, hard at an easy pace = tired), or with neither,
     runs of 4+ mi that keep coming in quicker than the easy range (Dec 8; three in a week to count)
   - base-week sessions by how hard they felt (Dec 8)
   Training evidence lands once a week (Monday) and needs a workout or two qualifying easy runs. It moves paces at most
   1.5% faster or 2% slower a week, and 8% from the last race or the profile (15% faster when the profile paces were a guess); under 0.4% is left alone. Ignored:
   treadmill, trail and hilly runs (over 50 ft/mi), walks and stop-start runs, impossible paces, the second copy of a run
   synced from both Garmin and Strava. profile.autoPace === false keeps the profile's paces. Rule-based, no AI. */
const AUTO_LOOK = 56, AUTO_UP = .015, AUTO_DOWN = .02, AUTO_MAX = .08, AUTO_GUESS = .15, AUTO_MIN = .004, MAR_MI = 26.219;
const AUTO_RACES = ["5k", "10k", "half", "marathon"];
const paceSet = pM => fitnessFrom({prDist: "marathon", prSec: pM * MAR_MI});
// a "run" they said was a class or a walk never steers run paces or run miles; one they said was a run does (Dec 22)
const isRunAct = a => !!a && kindOf(a) === "run" && a.mi > 0 && a.minutes > 0;
const flatOk = a => !(a.elev_ft > 0 && a.elev_ft / a.mi > 50) && a.venue !== "treadmill" && a.tag !== "treadmill" && !/treadmill|indoor|virtual|trail/i.test((a.name || "") + " " + (a.sport || ""));
const actRpe = a => a.rpe > 0 ? Math.round(a.rpe) : a.feel && FEEL_RPE[a.feel] ? FEEL_RPE[a.feel] : 0;
const median = xs => { const s = xs.slice().sort((a, b) => a - b), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : null; };
function dedupeRuns(acts){                        // one copy of a run synced from both Garmin and Strava (the Garmin one, as the server keeps)
  const out = [];
  for (const a of acts.filter(isRunAct).slice().sort((x, y) => x.date < y.date ? -1 : x.date > y.date ? 1 : (x.source === "garmin" ? -1 : 1))){
    if (out.some(b => b.date === a.date && Math.abs(b.mi - a.mi) <= .15 && Math.abs(b.minutes - a.minutes) <= 3)) continue;
    out.push(a);
  }
  return out;
}
function lapsOf(a){ let l = a.laps; if (typeof l === "string"){ try { l = JSON.parse(l); } catch(e){ l = null; } } return Array.isArray(l) ? l.filter(x => Array.isArray(x) && x[0] > 0 && x[1] > 0) : []; }
// a race or time trial: {key, d, t} at its official distance, or null
function raceOf(a, s){
  const named = a.tag === "race" || (s && s.type === "race" && !s.multi) || /\brace\b|time ?trial|parkrun|\bTT\b/i.test(a.name || "");
  if (!named || !flatOk(a)) return null;
  let key = AUTO_RACES.find(k => Math.abs(a.mi - RACES[k].mi) <= RACES[k].mi * .05), t = key ? runSecs(a) : 0;
  if (!key && s && /time trial/i.test(s.title || "")){       // the plan's 5K time trial is recorded with its warm-up: find the 5K in the laps
    key = "5k"; const L = lapsOf(a); let best = 0;
    for (let i = 0; i < L.length; i++){ let d = 0, x = 0; for (let j = i; j < L.length; j++){ d += L[j][0] / 1609.34; x += L[j][1]; if (d >= 3.05 && d <= 3.3){ const tt = x * 3.107 / d; if (!best || tt < best) best = tt; } if (d > 3.3) break; } }
    t = best || (a.work_pace > 0 ? a.work_pace * 3.107 : 0);
  }
  if (!key || !t) return null;
  t = raceTime(t, RACES[key].mi);
  return t ? {key, d: RACES[key].mi, t: Math.round(t)} : null;
}
function autoPaces(plan, acts, today){
  const p = plan.profile || {}, P0 = plan.P0 || plan.P, pM0 = P0.M;
  const anchor = [p.fitAt, p.built, p.start].find(x => /^\d{4}-\d{2}-\d{2}$/.test(x || "")) || addDays(today, -AUTO_LOOK);
  const from = anchor > addDays(today, -AUTO_LOOK) ? anchor : addDays(today, -AUTO_LOOK);
  const out = {on: true, pM0, pM: pM0, from, changes: [], used: {race: 0, workout: 0, easy: 0}, skipped: 0};
  const runs = dedupeRuns((acts || []).filter(a => a.date >= from && a.date <= today));
  if (!runs.length || !(pM0 > 0)) return out;
  const Pplan = plan.P; plan.P = P0;               // match runs to sessions against the plan as built (dayMatches reads plan.P)
  const matchCache = {}, matched = new Map();
  for (const a of runs){
    const m = matchCache[a.date] || (matchCache[a.date] = dayMatches(plan, acts, a.date)), day = dayOf(plan, a.date);
    const i = Object.keys(m).find(k => m[k] && m[k].id === a.id && !m[k].sub);
    if (i != null && day) matched.set(a, day.sessions[i]);
  }
  plan.P = Pplan;
  const maxHr = maxHrFor(p);
  let pM = pM0, pA = pM0, hrBase = null, hrSeed = [];
  // paces from a guess (no race time, no easy pace typed) can be well off, so they may come down further: 15%, not 8% (Dec 8)
  let cap = (p.prDist && p.prDist !== "none" && p.prSec) || p.easyPace ? AUTO_MAX : AUTO_GUESS;
  const say = (date, to, why) => { if (Math.abs(to / pM - 1) < AUTO_MIN) return; out.changes.push({date, from: pM, to, why}); pM = to; };
  let ws = mondayOf(from);
  while (ws <= today){
    const we = addDays(ws, 6), wk = runs.filter(a => a.date >= ws && a.date <= we), ev = [];
    for (const a of wk){
      const s = matched.get(a), P = paceSet(pM).pace, secs = runSecs(a), pc = secs / a.mi;
      if (pc < PACE_FAST || pc > PACE_SLOW){ out.skipped++; continue; }
      const r = raceOf(a, s);
      if (r){                                       // races land the day they happen, workouts and easy runs at week's end
        const imp = riegel(r.t, r.d, MAR_MI) / MAR_MI, ch = imp / pM - 1;
        if (Math.abs(ch) > .2){ out.skipped++; continue; }
        const to = ch < 0 ? imp : pM * (1 + Math.min(ch / 2, .05));
        out.used.race++; say(addDays(a.date, 1), to, "From your " + RACES[r.key].name + " in " + fmtTime(r.t) + " on " + fmtD(a.date) + "."); pA = pM; cap = AUTO_MAX;
        continue;
      }
      if (!flatOk(a)){ out.skipped++; continue; }
      const rpe = actRpe(a);
      if (s && s.type === "workout" && !s.base && !s.own && PACE_KEYS.includes(s.k) && s.k !== "G"){
        const w = workPace(a, P), tgt = P[s.k];
        if (w){
          const ratio = w.pace / tgt;
          if (w.pace < P.R - 40 || Math.abs(ratio - 1) > .1){ out.skipped++; continue; }   // a GPS glitch or a different workout
          const wt = ratio < 1 ? (rpe >= 9 ? .1 : rpe === 8 ? .25 : rpe ? .35 : .25) : (rpe && rpe <= 5 ? .1 : rpe && rpe <= 7 ? .25 : .35);
          ev.push({kind: "workout", w: wt, x: pM * Math.min(1.06, Math.max(.94, ratio))});
        } else if (rpe){                            // no watch: how hard the session felt
          const ch = rpe <= 4 ? -.025 : rpe >= 9 ? .03 : 0;
          if (ch) ev.push({kind: "feelW", w: .25, x: pM * (1 + ch)});
        }
        continue;
      }
      if (s && s.type === "workout" && s.base && !s.own && rpe && !raceOf(a, s)){   // base weeks (Dec 8): no paces to grade, but how hard it felt counts
        const ch = rpe <= 4 ? -.02 : rpe >= 9 ? .03 : 0;
        if (ch) ev.push({kind: "feelW", w: .15, x: pM * (1 + ch)});
        continue;
      }
      if (s && (s.type === "race" || (s.type === "workout" && !(s.base && s.k === "E")))) continue;   // a base easy run with strides counts as an easy run
      // easy, long and extra runs at a steady effort
      if (a.mi < 2 || secs < 900 || pc < P.T + 10 || pc > P.E[1] + 90){ out.skipped++; continue; }
      const hr = +a.avg_hr || 0;
      if (hr >= 90 && hr <= 205 && (!maxHr || (hr / maxHr >= .6 && hr / maxHr <= .84))){
        if (!hrBase){ hrSeed.push({e: pc * hr, hr, pM}); if (hrSeed.length >= 3) hrBase = {e: median(hrSeed.map(x => x.e)), hr: median(hrSeed.map(x => x.hr)), pM: hrSeed.reduce((t, x) => t + x.pM, 0) / hrSeed.length}; continue; }
        if (Math.abs(hr / hrBase.hr - 1) > .1) continue;   // a different effort than the baseline runs
        const imp = hrBase.pM * pc * hr / hrBase.e;
        if (Math.abs(imp / pM - 1) > .06){ out.skipped++; continue; }
        if (ev.filter(e => e.kind === "hr").length < 4) ev.push({kind: "hr", w: .1, x: imp});
      } else if (!hr && (!rpe || (rpe >= 5 && rpe <= 6)) && a.mi >= 4 && pc < P.E[0] - 20 && ev.filter(e => e.kind === "paceE").length < 4){
        // no watch heart rate (Dec 8): steady runs of 4+ mi, again and again quicker than the easy range, with no effort typed
        // or a moderate one (5-6 of 10), mean the paces are behind. Each counts a little; one quick run alone never moves
        // anything (a week needs 2).
        ev.push({kind: "paceE", w: .1, x: Math.max(pM * .95, pc - 45)});
      } else if (rpe && !hr){
        if (rpe <= 4 && pc < pM + 75) ev.push({kind: "feelE", w: .08, x: Math.max(pM * .95, pc - 75)});
        else if (rpe >= 7 && pc > pM + 70) ev.push({kind: "feelE", w: .08, x: Math.min(pM * 1.05, pc - 60)});
      }
    }
    const W = ev.reduce((t, e) => t + e.w, 0);
    if (we < today && W >= .2){
      const target = (pM + ev.reduce((t, e) => t + e.w * e.x, 0)) / (1 + W);
      let to = Math.min(pM * (1 + AUTO_DOWN), Math.max(pM * (1 - AUTO_UP), target));
      to = Math.min(pA * (1 + AUTO_MAX), Math.max(pA * (1 - cap), to));
      const faster = to < pM, pull = {};
      ev.forEach(e => { const d = (e.x - pM) * e.w; if (faster ? d < 0 : d > 0) pull[e.kind] = (pull[e.kind] || 0) + Math.abs(d); });
      const top = Object.keys(pull).sort((a, b) => pull[b] - pull[a])[0];
      const WHY = {workout: faster ? "Your workouts came in faster than target." : "Your workouts came in slower than target.",
        feelW: faster ? "Your workouts felt easier than planned." : "Your workouts felt very hard.",
        hr: faster ? "Your easy runs got quicker at the same heart rate." : "Your easy runs took a higher heart rate at the same pace.",
        feelE: faster ? "Your easy runs felt easy at a quicker pace." : "Your easy runs felt hard.",
        paceE: "Your runs keep coming in quicker than your easy range."};
      ev.forEach(e => out.used[e.kind === "workout" || e.kind === "feelW" ? "workout" : "easy"]++);
      if (top) say(addDays(we, 1), to, WHY[top]);
    }
    ws = addDays(ws, 7);
  }
  out.pM = pM; out.last = out.changes.length ? out.changes[out.changes.length - 1] : null;
  return out;
}
/* ---------- swims and rides adjust from how the last ones went (Dec 21, Build 11; pv 4 plans only) ----------
   Matthew: "doing a swim bad and your plan adjusts, doing a bike ride that was too easy for you". Runs already adjust
   (feedback, adapt3); a ride or swim was always "ok". Now the latest planned ride, and separately the latest planned swim, from
   the last 10 days is graded by how much was done and how hard it was (typed effort, how it felt, or heart rate; with none of
   those only the time counts):
   - cut short (under 75% of the planned time), or much harder than meant (an easy or long one at 7/10 or more, a hard one at
     9/10 or more): the next ride (or swim) in the coming week is about 15% shorter, with one rep fewer (25% after two in a row)
   - all done and easy (an easy or long one at 2/10 or less, a hard one at 5/10 or less): the next one is about 10% longer
     with one rep more (15% after two in a row), at most 20 min or 300 yd more, never in a taper or race week
   One step, on the next session only; the plan's own build carries on from there. Undone when the plan is built again.
   Gated on the profile (built and pv 4) so saved pv 3 plans never change. Rule-based, no AI. */
const n22Of = p => !!p && !(/^\d{4}-\d{2}-\d{2}$/.test(p.built || "") && p.built < SAFE21) && (+p.pv || 1) >= 4;
const MS_LOOK = 10, MS_DOWN = .85, MS_DOWN2 = .75, MS_UP = 1.1, MS_UP2 = 1.15;
const msQuality = s => /hard|threshold|interval|race effort|tempo|7–8/i.test((s.title || "") + " " + stepText(s));
function msVerdict(plan, s, a){
  const want = s.min || sessionMinutes(plan, s) || 0, secs = +(plan.profile || {}).pv >= 7 ? runSecs(a) / 60 : a.minutes, done = want > 0 && a.minutes > 0 ? secs / want : null;   // exact seconds for plans made from Build 13 on; a plan saved before keeps whole minutes, so nothing in it moves
  const p = plan.profile || {}, mx = maxHrFor(p), measured = a.rpe > 0 || (a.feel && FEEL_RPE[a.feel]) || (a.avg_hr > 0 && mx > 0), eff = measured ? effortOf(a, mx) : null, q = msQuality(s);
  const word = {swim: "swim", bike: "ride", lift: "lift", hyrox: "HYROX session", cardio: "circuit"}[s.type] || "session";
  if (s.type === "lift" || s.type === "hyrox" || s.type === "cardio"){   // Dec 22: only on effort they typed (heart rate says little about lifting), and only down: suggested weights already go up by themselves
    const said = a.rpe > 0 ? Math.min(10, Math.max(1, Math.round(a.rpe))) : FEEL_RPE[a.feel] || null, less = s.type === "lift" ? "drops a set" : "has fewer rounds";
    return said >= (s.type === "hyrox" ? 10 : 9) ? {v: "down", why: "Your last " + word + " felt " + said + "/10, so this one " + less + ".", said: "Felt " + said + "/10. Your next " + word + " " + less + "."} : {v: "ok"};
  }
  const seen = done != null && done < .75 && plan._seen ? plan._seen(a.date, s.type, want) : want, part = done == null ? 1 : secs / Math.min(want, seen);
  if (part < .75) return {v: "down", why: "Your last " + word + " was cut short (" + Math.round(part * 100) + "% of the plan), so this one is a little shorter.", said: Math.round(part * 100) + "% of the planned time. Your next " + word + " is a little shorter."};
  if (eff != null && eff >= (q ? 9 : 7)) return {v: "down", why: "Your last " + word + " felt " + eff + "/10, harder than it was meant to be, so this one is a little easier.", said: "Felt " + eff + "/10, harder than planned. Your next " + word + " is a little shorter."};
  if (eff != null && (done == null || done >= .95) && eff <= (q ? 5 : 2)) return {v: "up", why: "Your last " + word + " felt easy (" + eff + "/10), so this one is a little longer.", said: "Felt " + eff + "/10, easier than planned. Your next " + word + " is a little longer."};
  return {v: "ok"};
}
function msScale(s, f){
  const n = {...s, steps: (s.steps || []).map(x => x.slice())}, up = f > 1;
  const mid = m => { n.steps = n.steps.map(st => [String(st[0]).replace(/^Middle \d+ min/, "Middle " + Math.round(m * .3) + " min")].concat(st.slice(1))); };   // a long ride's race-effort part follows its length
  let reps = false;
  if (s.type === "swim") reps = true;   // a swim's main set follows its distance below, not the first drill line
  n.steps = n.steps.map(st => { if (reps) return st; const m = /^(\d+) × /.exec(st[0] || ""); if (!m) return st; reps = true;
    const k = +m[1], k2 = up ? k + 1 : Math.max(1, Math.min(k - 1, Math.round(k * f))); return [st[0].replace(/^\d+/, String(k2))].concat(st.slice(1)); });
  if (s.type === "swim" && s.yd > 0){
    const y = Math.max(400, Math.min(s.yd + (up ? 300 : 0), Math.round(s.yd * f / 50) * 50)); n.yd = y;
    n.title = n.title.replace(/ · [\d,]+ yd$/, " · " + y + " yd");
    n.steps = n.steps.map(st => [String(st[0]).replace(/^Continuous (\d+) yd/, (_, x) => "Continuous " + Math.max(200, Math.round(+x * f / 50) * 50) + " yd")
      .replace(/^(\d+) × 100 /, (_, x) => Math.max(2, +x + Math.round((y - s.yd) / 100)) + " × 100 ")].concat(st.slice(1)));
    if (s.min) n.min = Math.max(10, Math.round(s.min * y / s.yd));
  } else if (s.min > 0){
    const m = Math.max(20, Math.min(s.min + (up ? 20 : 0), Math.round(s.min * f / 5) * 5)); n.min = m;
    if (/ · \d+( h)?( \d+)?( min)?$/.test(n.title) || / · \d+ h( \d+)?$/.test(n.title)) n.title = n.title.replace(/ · [^·]+$/, " · " + hm(m));
    if (n.bmi) n.bmi = Math.round(m / 60 * 15);
    if (n.long) mid(m);
  }
  return fitSteps(n, up ? 1 : -1);   // the lines add up to the new length
}
/* Dec 22: a ride or swim the app had already shortened counts as done when the shorter one was done. seenBefore gives a way to look
   up how long a session was on the morning of its day: the same steps, run again with only what was logged before then (4 weeks
   back at most). Call it on the plan as built, before this load's changes. */
function seenBefore(plan, acts, did, today, back, downOnly){
  if (!n22Of(plan.profile)) return null;
  const weeks = plan.weeks.map(w => ({...w, days: w.days.map(d => ({...d, sessions: d.sessions.slice()}))})), memo = {}, from = addDays(today, -28);
  const seen = (date, type, want) => {
    if (date < from) return want;
    if (!memo[date]){
      const c = {...plan, weeks: weeks.map(w => ({...w, days: w.days.map(d => ({...d, sessions: d.sessions.slice()}))})), _amOrig: {}, _alOrig: {}, adapt: null, _seen: seen}, old = A => A.filter(a => a.date < date);
      adaptLoad(c, old(did), date, back); adaptMulti(c, old(acts || []), date, downOnly); memo[date] = c;
    }
    const day = i => (dayOf({...plan, weeks: i}, date) || {sessions: []}).sessions, j = day(weeks).findIndex(s => s.type === type && (s.min || sessionMinutes(plan, s)) === want), s1 = j >= 0 ? day(memo[date].weeks)[j] : null;
    return s1 && s1.min > 0 ? s1.min : want;
  };
  return seen;
}
function adaptMulti(plan, acts, today, downOnly){
  if (!plan || !Array.isArray(plan.weeks)) return plan;
  if (plan._amOrig){ Object.keys(plan._amOrig).forEach(i => { const w = plan.weeks[+i]; if (w){ w.days = JSON.parse(plan._amOrig[i]); weekTotals(w); } }); }
  plan._amOrig = {}; plan.adaptMs = null;
  const p = plan.profile || {}; if (!n22Of(p) || p.sample || p.adapt === false || !today) return plan;
  const out = [];
  for (const type of ["bike", "swim", "lift", "hyrox", "cardio"]){
    const past = [];
    for (let k = MS_LOOK; k >= 0; k--){
      const date = addDays(today, -k), day = dayOf(plan, date); if (!day || day.paused) continue;
      const m = dayMatches(plan, acts || [], date);
      day.sessions.forEach((s, i) => { if (s.type === type && !s.skipped && !isEased(s) && !ownPractice(p, s) && m[i] && !m[i].sub){ const r = msVerdict(plan, s, m[i]); if (!(s.back && r.v === "up")) past.push(r); } });   // an easier day after a pause or for soreness feels easy on purpose: never a reason to add
    }
    const last = past.slice(-2), v = last.length ? last[last.length - 1] : null;
    if (!v || v.v === "ok" || (downOnly && v.v === "up")) continue;
    const twice = last.length === 2 && last[0].v === v.v, f = v.v === "down" ? (twice ? MS_DOWN2 : MS_DOWN) : (twice ? MS_UP2 : MS_UP);
    // the next open session of that sport in the coming 7 days
    let hit = null;
    for (let k = 0; k <= 7 && !hit; k++){
      const date = addDays(today, k), wi = weekIdx(plan, date), w = plan.weeks[wi], day = dayOf(plan, date); if (!w || !day || day.paused || day.pre) continue;
      if (v.v === "up" && /Taper|Race week/.test(w.phase)) break;
      const m = k === 0 ? dayMatches(plan, acts || [], date) : {};
      const i = day.sessions.findIndex((s, j) => s.type === type && !s.skipped && !m[j] && !s.event && !s.custom && !s.back && !ownPractice(p, s));
      if (i >= 0 && v.v === "up" && day.sessions[i].back) break;   // sore or easing back in: that session stays easier
      if (i >= 0 && !day.sessions.some(s => s.type === "race")) hit = {wi, w, day, i};
    }
    if (!hit) continue;
    if (plan._amOrig[hit.wi] == null) plan._amOrig[hit.wi] = JSON.stringify(hit.w.days);
    const s0 = hit.day.sessions[hit.i], s1 = type === "lift" ? fewerSets(s0, twice) : type === "hyrox" || type === "cardio" ? fewerRounds(s0, f) : msScale(s0, f);
    if (!s1 || (s1.min === s0.min && s1.title === s0.title)) { continue; }
    if (s1.min === s0.min && s1.yd === s0.yd && s1.title === s0.title){ continue; }
    s1.adj = {f, v: v.v, why: v.why}; s1.was = s0.title; s1.why = v.why + " " + (s0.why || "");
    hit.day.sessions[hit.i] = s1; weekTotals(hit.w);
    out.push({type, date: hit.day.date, v: v.v, f, why: v.why, from: s0.title, to: s1.title});
  }
  Object.keys(plan._amOrig).forEach(i => { if (!out.length) delete plan._amOrig[i]; });
  plan.adaptMs = out.length ? out : null;
  return plan;
}
/* ---------- every plan type eases back after missed weeks (Dec 22, 2026, Build 11; pv 4 plans only) ----------
   Matthew: "make sure that all the other plans are also being automatically adjusted ... it's adaptive to everything". adapt3
   does this for running plans by miles. adaptLoad does it for the rest (triathlon, HYROX, cycling, swimming, strength and
   everyday plans) by training minutes, with the same steps: a week under 70% done starts the next one from what was really done
   (at least 60% of the plan after 1 week off, 50% after 2, 40% after 3), then about a quarter more each week. A week heading
   well over plan gets its easy sessions trimmed. It only ever makes a session smaller, and leaves alone races, sessions the
   member changed or added, their own sport's practice, and days already done.
   Checked-off workouts count as done (tappedActs). A member who has never logged or checked off anything isn't "missing"
   weeks as far as we can tell, so nothing changes for them. Rule-based, no AI. tests/plan_load_adapt.mjs */
function tappedActs(plan, acts, done){   // a workout checked off by hand with nothing synced that day counts as done, at its planned size
  if (!plan || !done) return acts || [];
  const keys = done instanceof Set ? [...done] : Object.keys(done).filter(k => done[k]), out = (acts || []).slice(), by = {};
  keys.forEach(k => { const m = /^(\d{4}-\d{2}-\d{2})-(\d{1,2})$/.exec(k); if (m) (by[m[1]] = by[m[1]] || []).push(+m[2]); });
  Object.keys(by).forEach(date => { const day = dayOf(plan, date); if (!day) return;
    const m = dayMatches(plan, acts || [], date);
    by[date].forEach(i => { const s = day.sessions[i]; if (!s || m[i] || s.skipped || s.type === "race") return;
      const type = ["lift", "bike", "swim"].includes(s.type) ? s.type : ["hyrox", "walk", "cardio"].includes(s.type) ? "other" : "run";
      out.push({id: "done-" + date + "-" + i, tapped: 1, source: "manual", date, type, name: s.title, mi: type === "run" ? s.mi || 0 : 0, minutes: sessionMinutes(plan, s) || 0}); }); });
  return out;
}
const ownPractice = (p, s) => !!s && !!s.cls || !!s && s.type === "cardio" && !!p && p.goal === "everyday" && p.cardio === "own" && !/^Circuit/.test(s.title || "");
const lcTitle = t => /^[A-Z][A-Z]/.test(t) ? t : t.charAt(0).toLowerCase() + t.slice(1);   // "HYROX strength" keeps its capitals
function fewerSets(s, big){   // one set fewer on each exercise, or about half of them
  let cut = 0; const steps = (s.steps || []).map(z => [String(z[0]).replace(/(\d+)(\s*[×x]\s*(?:\d|max))/, (m, a, b) => { const n = big ? Math.max(1, Math.ceil(a / 2)) : Math.max(1, a - 1); cut += a - n; return n + b; })].concat(z.slice(1)));
  const min = Math.max(15, Math.round((s.min || 50) * (big ? .6 : .8) / 5) * 5), title = (/^Lighter /.test(s.title) ? s.title : "Lighter " + lcTitle(s.title)).replace(/ · \d+ min$/, " · " + min + " min");
  return cut ? {...s, steps, title, min} : null;
}
function fewerRounds(s, f){   // HYROX intervals and circuits: rounds and minutes together
  let cut = false; const re = /\b(\d+) rounds\b/, sc = t => String(t).replace(re, (m, a) => { const n = Math.max(1, Math.min(a - 1, Math.round(a * f))); if (n < +a) cut = true; return n + (n === 1 ? " round" : " rounds"); });
  const steps = (s.steps || []).map(z => [sc(z[0])].concat(z.slice(1))); if (!cut || !(s.min > 0)) return null;
  const min = Math.max(15, Math.round(s.min * f / 5) * 5), title = sc(s.title).replace(/ · \d+ min$/, " · " + min + " min");
  return {...s, steps, min, title};
}
function loadScale(s, g, why){
  let x = null;
  if (s.type === "lift") x = g < .9 ? fewerSets(s, g < .55) : null;
  else if (s.type === "bike" || s.type === "swim" || s.type === "walk") x = s.min > 20 ? msScale(s, g) : null;
  else if (s.type === "hyrox" || s.type === "cardio") x = fewerRounds(s, g);
  else if (s.mi > 0){
    if (s.type === "workout" && g >= .75) return s;
    const hard = s.type === "workout", mi = Math.max(1.5, half(s.mi * (hard ? Math.min(g, .7) : g))); if (!(mi < s.mi)) return s;
    const long = s.type === "long", k = long ? "L" : "E", name = hard ? "Easy run" : String(s.title).replace(/ · [\d.]+ mi$/, "");
    x = {type: long ? "long" : "easy", title: name + " · " + mi + " mi", mi, k, steps: [["Easy, you should be able to talk", mi, k]], o: s.o};
    if (s.min) x.min = Math.max(10, Math.round(s.min * mi / s.mi));
    if (s.venue) x.venue = s.venue;
  }
  if (!x || (x.title === s.title && x.min === s.min && JSON.stringify(x.steps) === JSON.stringify(s.steps)) || (s.min > 0 && x.min > s.min)) return s;
  return {...x, why, adapt: 1, was: s.title};
}
function adaptLoad(plan, acts, today, back){
  if (!plan || !Array.isArray(plan.weeks)) return plan;
  const p = plan.profile || {}; if (!plan.multi || !n22Of(p) || p.sample || p.adapt === false || !today) return plan;
  const wi = weekIdx(plan, today), cur = plan.weeks[wi]; if (!cur || cur.v3 || /Race week/.test(cur.phase)) return plan;
  const A = acts || [], from = isoOk(p.built) ? p.built : plan.start; if (!A.some(a => a.date >= from)) return plan;
  const live = d => !d.paused && !d.pre && !preStart(plan, d.date) && d.date >= from, counts = s => s.type !== "race" && !s.skipped;
  const mins = s => sessionMinutes(plan, s) || 0, planned = w => w.days.filter(live).reduce((t, d) => t + d.sessions.reduce((b, s) => b + (counts(s) ? mins(s) : 0), 0), 0);
  // what was done: planned sessions at up to their planned minutes, plus anything else but walks. over: the full minutes,
  // extras only in the plan's own sports and the longest one of a kind a day (two trackers can both send the same ride)
  const kinds = new Set(cur.days.flatMap(d => d.sessions.map(s => ["bike", "swim", "lift"].includes(s.type) ? s.type : s.mi > 0 ? "run" : "")));
  const did = (w, over) => w.days.filter(d => live(d) && d.date <= today).reduce((t, d) => {
    const m = dayMatches(plan, A, d.date), used = new Set(); let n = 0;
    d.sessions.forEach((s, i) => { const a = m[i]; if (!a || !counts(s)) return; used.add(a.id); const want = mins(s), got = a.minutes > 0 ? a.minutes : want; n += a.sub ? want : over ? got : Math.min(want, got); });
    // a workout they named counts by how hard it was: an hour of yoga is half an hour of training, a very hard class is up to 1.5 times its minutes
    const ex = {}; A.forEach(a => { if (a.date !== d.date || used.has(a.id) || !(a.minutes > 0) || isChore(a)) return; const k = kindOf(a), own = kinds.has(k), told = !!a.said && !own;
      if (sportOf(a).label === "Walk" ? !(over && own) : over && !own && !told) return;
      ex[k] = Math.max(ex[k] || 0, told ? a.minutes * Math.max(.5, Math.min(1.5, effortOf(a, maxHrFor(p)) / 4)) : a.minutes); });
    return t + n + Object.values(ex).reduce((b, x) => b + x, 0); }, 0);
  const mToday = dayMatches(plan, A, today), open = (d, i) => live(d) && (d.date > today || (d.date === today && !mToday[i]));
  const fixed = (d, s, i) => !open(d, i) || s.back || s.custom || s.event || ownPractice(p, s);
  const scaleWeek = (i, target, why, easyOnly) => {
    const w = plan.weeks[i], part = all => { let hold = !all && w === cur ? did(cur, easyOnly) : 0, flex = 0;   // days behind us count what was really done
      w.days.forEach(d => { if (live(d)) d.sessions.forEach((s, j) => { if (!counts(s) || (!all && !open(d, j))) return; if (s.back || s.custom || s.event || ownPractice(p, s) || (easyOnly && isHard(s))) hold += mins(s); else flex += mins(s); }); });
      return flex > 0 ? Math.max(.4, Math.min(1, (target - hold) / flex)) : 1; };
    // building back: the week as it looked on Monday, so a miss never makes the days after it bigger; less again when they did more
    let g = part(easyOnly !== true); const g0 = g;   // g0: days already behind them keep the size they asked for
    if (!easyOnly && w === cur && g < .95){ const so = w.days.reduce((t, d) => t + (live(d) ? d.sessions.reduce((b, s, j) => b + (!counts(s) || open(d, j) ? 0 : mins(s.back || s.custom || s.event || ownPractice(p, s) ? s : loadScale(s, g, ""))), 0) : 0), 0);
      if (did(cur) > Math.max(so * 1.1, so + 15)) g = Math.min(g, part(false)); }
    if (g >= .95) return 0;
    const was = JSON.stringify(w.days); let n = 0;
    w.days.forEach(d => { d.sessions = d.sessions.map((s, j) => { const past = !easyOnly && w === cur && live(d) && !open(d, j); if (!counts(s) || (past ? s.back || s.custom || s.event || ownPractice(p, s) : fixed(d, s, j)) || (easyOnly && isHard(s))) return s; const x = loadScale(s, past ? g0 : g, why); if (x !== s) n++; return x; }); });
    if (n){ plan._alOrig[i] = was; weekTotals(w); } return n; };
  let ask = null, off = 0; const curP = planned(cur);
  for (let j = Math.max(1, wi - (back || 4)); j <= wi; j++){
    const w = plan.weeks[j], pw = plan.weeks[j - 1], P = planned(w), PP = planned(pw);
    if (/Taper|Race week/.test(w.phase) || PP < 45){ ask = null; off = 0; continue; }
    const pa = ask != null ? ask : PP, R = did(pw);
    if (R < pa * AD_LOW){ off++; ask = Math.min(P, Math.max(R * 1.1, P * (off >= 3 ? .4 : off === 2 ? .5 : .6))); }
    else { off = 0; ask = ask != null && ask < PP * .95 ? Math.min(P, R * 1.25) : null; }
  }
  if (ask != null && ask < curP * .95){
    const why = off > 1 ? "You've trained little for " + off + " weeks, so this week builds back up instead of jumping to the full plan."
      : off === 1 ? "You missed a good part of last week, so this week builds back up instead of jumping to the full plan."
      : "Building back after time off: about a quarter more each week until you're back on plan.";
    let n = scaleWeek(wi, ask, why), T = Math.max(ask, did(cur));
    for (let k = 1; k <= 4; k++){ const w = plan.weeks[wi + k]; if (!w || /Taper|Race week/.test(w.phase)) break; const P = planned(w); if (!(P > 0)) break;
      T = Math.min(P, T * 1.25); if (T / P >= .95) break; n += scaleWeek(wi + k, T, "Still building back: about a quarter more each week until you're back on plan."); }
    if (n) plan.adapt = {kind: "missed", off, load: 1, why};
  } else if (curP > 0){
    const rem = cur.days.reduce((t, d) => t + d.sessions.reduce((b, s, i) => b + (counts(s) && open(d, i) ? mins(s) : 0), 0), 0), over = did(cur, true) + rem - curP * 1.05;
    if (over > 60 && over > curP * .2 && rem > 0){
      const why = "You've trained more than planned, so the rest of this week's easy sessions are a bit shorter.";
      if (scaleWeek(wi, curP * 1.05, why, true)) plan.adapt = {kind: "extra", load: 1, why};
    }
  }
  return plan;
}
// back to the plan as built, newest change first, so the steps below can run again on the same plan
function undoAdapt(plan){
  for (const k of ["_amOrig", "_alOrig"]){ const o = plan && plan[k]; if (o) Object.keys(o).forEach(i => { const w = plan.weeks[+i]; if (w){ w.days = JSON.parse(o[i]); weekTotals(w); } }); if (plan) plan[k] = {}; }
  if (plan && plan.adapt && plan.adapt.load) plan.adapt = null;
}
// plan.P and plan.pred follow autoPaces; plan.P0 / plan.pred0 keep the profile's. Safe to call again with new runs.
// The member's own zones (profile.paces) go on last (applyPaces), so plan.Pauto is what autoPaces alone would give.
// done (optional, Dec 22): the member's check-offs ({"date-i": 1} or a Set), so a workout checked off by hand isn't taken for a missed one
function applyAuto(plan, acts, today, done){ return applyPaces(applyAuto0(plan, acts, today, done)); }
/* Free, once charging starts (Dec 22, Boss: "keep any rules like that free"): the easing-down half of applyAuto. Missed weeks build
   back, too many miles trim the rest of the week, and a ride or swim that was cut short or far too hard makes the next one shorter.
   Pro keeps paces that follow the runs and the steps up. Runs are read 3 weeks back, inside a Free account's 30 days. */
function applySafe(plan, acts, today, done){
  if (!plan || !plan.P) return plan;
  today = today || isoLocal(new Date());
  if (!plan.P0){ plan.P0 = plan.P; plan.pred0 = plan.pred; }
  plan.P = {...plan.P0}; plan.pred = plan.pred0; plan.auto = {on: false, changes: [], last: null};
  undoAdapt(plan); const did = tappedActs(plan, acts, done);
  plan._seen = seenBefore(plan, acts, did, today, 2, true);
  if (plan.weeks && plan.weeks.some(w => w.v3)) adapt3(plan, did, today, 2);
  adaptLoad(plan, did, today, 2);
  adaptMulti(plan, acts, today, true);
  return applyPaces(plan);
}
function applyAuto0(plan, acts, today, done){
  if (!plan || !plan.P) return plan;
  if (!plan.P0){ plan.P0 = plan.P; plan.pred0 = plan.pred; }
  const p = plan.profile || {};
  plan.P = plan.P0; plan.pred = plan.pred0;
  today = today || isoLocal(new Date()); undoAdapt(plan); const did = tappedActs(plan, acts, done);
  plan._seen = seenBefore(plan, acts, did, today);
  if (plan.weeks && plan.weeks.some(w => w.v3)) adapt3(plan, did, today);   // v3 weeks reshape after missed or extra runs
  adaptLoad(plan, did, today);   // Dec 22 (pv 4): every other plan type, by training minutes
  adaptMulti(plan, acts, today || isoLocal(new Date()));   // Dec 21 (pv 4): the next ride or swim steps up or down from the last one
  if (p.autoPace === false || p.sample){ plan.auto = {on: false, changes: [], last: null}; return plan; }
  const A = autoPaces(plan, acts, today || isoLocal(new Date()));
  plan.auto = A;
  if (A.pM !== A.pM0){
    const f = plan.v3 && !plan.v3.migrated ? vdotPaces(vdotOf(42195, A.pM * MAR_MI)) : paceSet(A.pM), goal = p.goal, R = RACES[goal];   // v3 plans keep VDOT-shaped zones as paces move
    const G = plan.multi ? f.pace.T : goal !== "fitness" && p.goalSec ? plan.P0.G : R && R.mi && goal !== "fitness" ? predOf(f.pred, goal) / R.mi : f.pace.T;
    plan.P = {...plan.P0, ...f.pace, G}; plan.pred = f.pred;
  }
  return plan;
}

/* ---------- re-planning after missed, moved or extra runs (plan engine v3, Dec 10) ----------
   Runs from any source count (typed, Garmin, Strava; dedupeRuns keeps one copy). Compared with what last week planned (skipped
   sessions included, so a skip still counts as miles not run):
   - under 70% of last week: the rest of this week starts from what you really ran (+10%, never under 60% of the plan), and next
     week climbs back halfway, so nothing jumps back to the full plan at once.
   - over 115% (extra runs), or this week already heading well over: the rest of this week's easy runs are trimmed so the week lands
     near plan. Nothing is added for extra miles.
   Moves (swaps) don't change a week's total, a pause's days count as neither planned nor run, and easing back after a pause
   (s.back) is left alone. Only today (if nothing is logged yet) and later days change; done days never do. Workouts keep their
   shape unless the week drops below 75%, when the second one becomes an easy run. Safe to run again: it starts from the plan as built. */
const AD_LOW = .7, AD_HIGH = 1.15;
function adSess(s, g, why){
  if (!s || !(s.mi > 0) || s.type === "race" || s.type === "lift" || s.back || s.custom || s.skipped || s.cls) return s;
  if (s.type === "workout" && g >= .75) return s;
  const easy = s.type === "workout", mi = Math.max(1.5, half(s.mi * (easy ? Math.min(g, .7) : g))); if (Math.abs(mi - s.mi) < .5 && !easy) return s;
  const long = s.type === "long", k = long ? "L" : "E";
  return {type: long ? "long" : "easy", title: (long ? "Long run · " : "Easy run · ") + mi + " mi", mi, k, steps: [["Easy, you should be able to talk", mi, k]], why, adapt: 1, was: s.title, o: s.o, ...(s.venue ? {venue: s.venue} : {})};   // a shorter run stays where the member runs it (treadmill or outside)
}
function adapt3(plan, acts, today, back){
  if (!plan || !Array.isArray(plan.weeks)) return plan;
  if (plan._adOrig){ Object.keys(plan._adOrig).forEach(i => { const w = plan.weeks[+i]; if (w){ w.days = JSON.parse(plan._adOrig[i]); weekTotals(w); } }); }
  plan._adOrig = {}; plan.adapt = null;
  const p = plan.profile || {}; if (p.sample || p.adapt === false) return plan;
  const wi = weekIdx(plan, today), cur = plan.weeks[wi], prev = plan.weeks[wi - 1];
  if (!cur || !cur.v3 || /Race week/.test(cur.phase)) return plan;
  const runs = dedupeRuns((acts || []).filter(isRunAct));
  const ran = (a, b) => runs.filter(x => x.date >= a && x.date <= b).reduce((t, x) => t + x.mi, 0);
  const planned = (w, f) => w.days.filter(d => !d.paused && !d.pre && (!f || f(d.date))).reduce((t, d) => t + d.sessions.reduce((b, s) => b + (s.type === "race" || s.ezOff ? 0 : s.mi || 0), 0), 0);   // ezOff: left out of an easy week, so never "missed"
  const loggedToday = runs.some(x => x.date === today);
  const open = d => d.date > today || (d.date === today && !loggedToday);
  const keep = i => { if (plan.weeks[i] && plan._adOrig[i] == null) plan._adOrig[i] = JSON.stringify(plan.weeks[i].days); };
  // was: the scale of the days already behind them this week, so they keep the size they asked for
  const scaleWeek = (i, g, why, onlyEasy, was) => { const w = plan.weeks[i]; if (!w || !w.v3 || /Race week/.test(w.phase)) return; keep(i); let n = 0;
    w.days.forEach(d => { if ((!open(d) && !was) || d.paused || d.pre) return; d.sessions = d.sessions.map(s => { if (onlyEasy && s.type !== "easy") return s; const x = adSess(s, open(d) ? g : was, why); if (x !== s) n++; return x; }); });
    if (n) weekTotals(w); else delete plan._adOrig[i]; return n; };
  const lastP = prev ? planned(prev) : 0, lastR = prev ? ran(prev.start, addDays(prev.start, 6)) : 0;
  const curP = planned(cur), doneCur = ran(cur.start, addDays(today, loggedToday ? 0 : -1)), remP = planned(cur, dt => dt > today || (dt === today && !loggedToday));
  // Dec 21: what each recent week asked for, walking forward from 4 weeks back. A week run at under 70% of what it asked
  // starts the next one from what was really run (at least 60% of the plan after 1 week off, 50% after 2, 40% after 3 or more);
  // a member who then runs the lighter week climbs back about 25% a week until the plan is met (before, the week after a
  // missed one jumped from 60% to ~85% of the plan, and 3 weeks off restarted as high as 1 week off).
  // the scale for the open days' runs that lands week i on `target` miles (workouts keep their shape at 75% and up, so the
  // easy and long runs take the rest of the cut)
  // It is worked out for the whole week, as it looked on Monday: a day done as asked, or missed, never changes the days after it
  // (Dec 22: done days used to count at their full size, so each easier run made the next ones smaller and the build back stalled).
  // ran: miles already run, when they are clearly more than the week asked for so far.
  const gFor = (i, target, ran) => { const w = plan.weeks[i]; let g = 1;
    for (let it = 0; it < 3; it++){ let fixed = ran || 0, flex = 0;
      w.days.forEach(d => { if (d.paused || d.pre || (ran != null && !open(d))) return; d.sessions.forEach(x => { const m = x.type === "race" || x.skipped ? 0 : x.mi || 0; if (!m) return;
        if (x.type === "lift" || x.back || x.custom || x.cls || (x.type === "workout" && g >= .75)) fixed += m; else flex += m; }); });
      g = flex > 0 ? Math.max(.4, Math.min(1, (target - fixed) / flex)) : 1; }
    return g; };
  const askedSoFar = (w, g) => w.days.filter(d => !open(d) && !d.paused && !d.pre).reduce((t, d) => t + d.sessions.reduce((b, s) => b + (s.type === "race" || s.skipped ? 0 : adSess(s, g, "").mi || 0), 0), 0);
  let ask = null, off = 0, lastAsk = lastP;
  for (let j = Math.max(1, wi - (back || 4)); j <= wi; j++){
    const w = plan.weeks[j], pw = plan.weeks[j - 1], P = planned(w);
    if (!pw || !pw.v3 || preStart(plan, pw.start) || /Taper|Race week/.test(w.phase)){ ask = null; off = 0; continue; }
    const pa = ask != null ? ask : planned(pw), R = ran(pw.start, addDays(pw.start, 6)); if (j === wi) lastAsk = pa;
    if (pa >= 3 && R < pa * AD_LOW){ off++; ask = Math.min(P, Math.max(R * 1.1, P * (off >= 3 ? .4 : off === 2 ? .5 : .6))); }
    else { off = 0; ask = ask != null && ask < planned(pw) * .95 ? Math.min(P, R * 1.25) : null; }
  }
  if (ask != null && ask < curP * .95){
    const f1 = ask / curP, g0 = gFor(wi, ask), so = askedSoFar(cur, g0), g = !(remP > 0) ? 1 : doneCur > Math.max(so * 1.1, so + 1) ? Math.min(g0, gFor(wi, ask, doneCur)) : g0;
    const why = off > 1 ? "You've run little for " + off + " weeks, so this week builds back from there instead of jumping to the full plan."
      : off === 1 ? "You ran " + half(lastR) + " of " + half(lastAsk) + " mi last week, so this week builds back from there instead of jumping to the full plan."
      : "Building back after time off: about a quarter more each week until you're back on plan.";
    if (Math.min(g, g0) < .95) scaleWeek(wi, g, why, false, g0);
    let T = Math.max(doneCur, ask), f2 = 1;
    for (let k = 1; k <= 4; k++){ const w = plan.weeks[wi + k]; if (!w || !w.v3 || /Taper|Race week/.test(w.phase)) break; const P = planned(w); if (!(P > 0)) break;
      T = Math.min(P, T * 1.25); const fk = T / P; if (k === 1) f2 = fk; if (fk >= .95) break;
      scaleWeek(wi + k, gFor(wi + k, T), "Still building back: about a quarter more each week until you're back on plan."); }
    plan.adapt = {kind: "missed", lastRan: half(lastR), lastPlanned: half(lastAsk), off, f1: Math.round(f1 * 100) / 100, f2: Math.round(f2 * 100) / 100, why};
  } else if ((prev && prev.v3 && lastP >= 3 && lastR > lastP * AD_HIGH) || (doneCur + remP > curP * 1.1 && doneCur > 0)){
    const over = doneCur + remP - curP * 1.05;
    if (over > .5 && remP > 0){
      const easyRem = cur.days.filter(open).reduce((t, d) => t + d.sessions.reduce((b, s) => b + (s.type === "easy" && !s.skipped ? s.mi || 0 : 0), 0), 0);
      const g = easyRem > 0 ? Math.max(.5, (easyRem - over) / easyRem) : 1;
      const why = "You've run more than planned, so the rest of this week's easy runs are a bit shorter to keep your build steady.";
      if (g < .95) scaleWeek(wi, g, why, true);
      plan.adapt = {kind: "extra", ran: half(doneCur), planned: half(curP), why};
    }
  }
  return plan;
}

/* ---------- the member's own training paces (Dec 8, 2026) ----------
   Settings, Training paces: profile.paces = {E, M, T, I, R: seconds per mile, at: "YYYY-MM-DD"}. E is the middle of the
   easy range. A zone the member set replaces the auto pace (setup + autoPaces) from `at` on; a zone left blank keeps
   following the runs. Before `at`, and on a workout already done, the paces stay as they were (paceOn), so past and
   completed workouts never change. Heat, readiness ("slow end of the range") and workout feedback still adjust on top
   of the zone exactly as they do on auto paces, so a low day eases a set zone no more than it eases an auto one.
   zonesFromRace: a VDOT-style table (Daniels and Gilbert's oxygen-cost and time-to-exhaustion curves) from one race. */
const ZONES = ["E", "M", "T", "I", "R"], ZONE_MIN = 180, ZONE_MAX = 1200, ZONE_GAP = 3;   // 3:00 to 20:00 per mile
const ZONE_NAME = {E: "Easy", M: "Steady / marathon", T: "Threshold / tempo", I: "Interval / 5K", R: "Repetition / mile"};
const isoOk = x => /^\d{4}-\d{2}-\d{2}$/.test(x || "");
// prev: the zones in use before the last change (one level), so workouts done under them keep them after a later edit
// or a reset. A reset keeps {at, prev} with no zones for the same reason.
function cleanPaces(x, top){
  if (!x || typeof x !== "object" || Array.isArray(x)) return null;
  const out = {}; let n = 0;
  for (const k of ZONES){ const v = Number(x[k]); if (x[k] == null || x[k] === "" || !isFinite(v) || v <= 0) continue; out[k] = Math.round(Math.min(ZONE_MAX, Math.max(ZONE_MIN, v))); n++; }
  const prev = top !== false ? cleanPaces(x.prev, false) : null;
  if (!n && !prev) return null;
  out.at = isoOk(x.at) ? x.at : null;
  if (prev) out.prev = prev;
  return out;
}
const hasZones = ov => !!ov && ZONES.some(k => ov[k] != null);
// what Settings saves: the new zones from today, with the ones they replace kept as prev
function nextPaces(old, zones, today){
  const o = cleanPaces(old), cur = o ? {...o} : null; if (cur) delete cur.prev;
  const nz = {}; ZONES.forEach(k => { if (zones && zones[k] != null) nz[k] = zones[k]; });
  return cleanPaces({...nz, at: today, prev: hasZones(cur) ? cur : o && o.prev && o.at === today ? o.prev : undefined});
}
// one number per zone from a plan's pace table
const zonesOf = P => ({E: Math.round((P.E[0] + P.E[1]) / 2), M: Math.round(P.M), T: Math.round(P.T), I: Math.round(P.I), R: Math.round(P.R)});
// the zones the plan will use: the member's where set, auto elsewhere; a blank zone that would land on the wrong side of a
// set one is nudged just past it, so the order always holds
function effZones(auto, ov){
  const z = {...auto}, set = k => ov && ov[k] != null;
  ZONES.forEach(k => { if (set(k)) z[k] = ov[k]; });
  for (let i = ZONES.length - 2; i >= 0; i--){ const k = ZONES[i], f = ZONES[i + 1]; if (!set(k) && z[k] < z[f] + ZONE_GAP) z[k] = z[f] + ZONE_GAP; }
  for (let i = 1; i < ZONES.length; i++){ const k = ZONES[i], s = ZONES[i - 1]; if (!set(k) && z[k] > z[s] - ZONE_GAP) z[k] = z[s] - ZONE_GAP; }
  return z;
}
// what the member typed, before saving: null when fine, else a sentence. ov holds seconds per mile (or null for auto).
function paceCheck(auto, ov){
  for (const k of ZONES) if (ov && ov[k] != null && !(ov[k] >= ZONE_MIN && ov[k] <= ZONE_MAX)) return ZONE_NAME[k] + " pace has to be between 3:00 and 20:00 per mile.";
  const z = {...auto}; ZONES.forEach(k => { if (ov && ov[k] != null) z[k] = ov[k]; });   // against the auto paces as they are: no nudging here
  for (let i = 0; i < ZONES.length - 1; i++){ const a = ZONES[i], b = ZONES[i + 1];
    if (!(z[a] >= z[b] + ZONE_GAP)){ const au = !(ov && ov[a] != null) ? a : !(ov && ov[b] != null) ? b : null;
      return ZONE_NAME[a] + " has to be slower than " + ZONE_NAME[b].toLowerCase() + "." + (au ? " " + ZONE_NAME[au] + " is on auto at " + fmtPace(z[au]) + ": set it too, or fill every zone from a race." : ""); } }
  return null;
}
function withPaces(Pa, ov){
  const z = effZones(zonesOf(Pa), ov), P = {...Pa};
  if (z.E !== zonesOf(Pa).E){ P.E = [z.E - 25, z.E + 25]; P.L = [z.E - 35, z.E + 20]; }
  ["M", "T", "I", "R"].forEach(k => { if (z[k] !== Math.round(Pa[k])) P[k] = z[k]; });
  if (P.M !== Pa.M || P.T !== Pa.T) P.H = Math.round(P.T + (P.M - P.T) * .45);   // half pace sits a little under halfway from threshold to marathon
  if (Pa.G === Pa.T && P.T !== Pa.T) P.G = P.T;                                     // no goal time: goal pace was threshold
  return P;
}
// plan.Pauto = the paces without the member's zones; plan.P = with them; plan.paces = the cleaned zones (or null)
function applyPaces(plan){
  if (!plan || !plan.P || !plan.P.E) return plan;
  if (!plan.P0){ plan.P0 = plan.P; plan.pred0 = plan.pred; }
  const ov = cleanPaces(plan.profile && plan.profile.paces);
  plan.Pauto = plan.P; plan.paces = ov;
  plan.Pprev = ov && hasZones(ov.prev) ? withPaces(plan.P, ov.prev) : null;
  if (hasZones(ov)) plan.P = withPaces(plan.P, ov);
  return plan;
}
// the paces a session on `date` is shown and graded against: before the zones were set, or already done, it keeps the old ones
function paceOn(plan, date, done){
  const ov = plan && plan.paces;
  if (!ov || !plan.Pauto || !ov.at || (done ? date > ov.at : date >= ov.at)) return plan.P;
  const pv = ov.prev;
  return pv && plan.Pprev && (!pv.at || (done ? date > pv.at : date >= pv.at)) ? plan.Pprev : plan.Pauto;
}
// VDOT (Daniels & Gilbert 1979): oxygen cost of running at v m/min, and the share of VO2max held for t minutes
const vo2At = v => -4.6 + .182258 * v + .000104 * v * v;
const pctMax = t => .8 + .1894393 * Math.exp(-.012778 * t) + .2989558 * Math.exp(-.1932605 * t);
const vdotOf = (m, sec) => { const t = sec / 60; return vo2At(m / t) / pctMax(t); };
const secMiAt = vo2 => 1609.344 / ((-.182258 + Math.sqrt(.182258 * .182258 + 4 * .000104 * (vo2 + 4.6))) / (2 * .000104)) * 60;
function raceAt(vdot, m){ let lo = m / 1609.344 * 150, hi = m / 1609.344 * 2400;
  for (let i = 0; i < 60; i++){ const mid = (lo + hi) / 2; if (vdotOf(m, mid) > vdot) lo = mid; else hi = mid; } return (lo + hi) / 2; }
const RACE_M = {"5k": 5000, "10k": 10000, "half": 21097.5, "marathon": 42195};
// zones from a recent race: {vdot, E, M, T, I, R} in seconds per mile, or null for a time no human runs
function zonesFromRace(dist, sec){
  const m = RACE_M[dist]; if (!m) return null;
  const t = raceTime(sec, m / 1609.344); if (!t) return null;
  const v = vdotOf(m, t); if (!(v >= 15 && v <= 90)) return null;
  const I = Math.round(secMiAt(.98 * v));
  return {vdot: Math.round(v * 10) / 10, E: Math.round(secMiAt(.67 * v)), M: Math.round(raceAt(v, 42195) / 26.219), T: Math.round(secMiAt(.88 * v)), I, R: I - 24};
}

/* ---------- calories ----------
   Base from the 7-day average weight (about 13 cal/lb covers an active day before training).
   Cutting (7-day average above the goal weight): deficit starts at 400. After each full week:
   lost more than 1.75 lb -> deficit −150; lost under 0.4 lb -> +150; kept 250–750. Every 8th week is
   a diet break at maintenance. Workout, long-run and race days are at most 250 under.
   Logged training adds its calories (75% of them while cutting). */
function deficitFor(plan, weights, date){
  const p = plan.profile, goal = p.goalWeight, W = avgW(weights, date) || p.weight;
  if (!goal || !W || p.bodyGoal === "gain" || p.bodyGoal === "maintain") return {d: 0, why: ""};
  if (W <= goal + .3) return {d: 0, why: "You've reached your goal weight, so targets are at maintenance."};
  const wi = Math.max(0, weekIdx(plan, date));
  if (wi > 0 && (wi + 1) % 8 === 0) return {d: 0, brk: true, why: "Diet break week: maintenance calories to recharge. The deficit returns next week."};
  let d = 400, last = "";
  for (let k = 1; k <= wi; k++){
    if (k % 8 === 0) continue;     // the week after a diet break isn't judged (water comes back)
    const a = avgW(weights, addDays(plan.start, 7 * k - 1)), b = avgW(weights, addDays(plan.start, 7 * (k - 1) - 1));
    if (!a || !b) continue;
    const loss = b - a;
    if (loss > Math.min(1.75, W * .01)){ d -= 150; last = "You lost " + loss.toFixed(1) + " lb last week, faster than is safe for muscle, so the deficit is smaller."; }
    else if (loss < .4){ d += 150; last = "Weight held steady last week, so the deficit is a little bigger."; }
    else last = "Losing at a muscle-safe pace, so the deficit stays the same.";
    d = Math.max(250, Math.min(750, d));
  }
  return {d, why: last};
}
/* gaining: start +300 a day. After each full week: gained more than ~0.75 lb (or 0.5% of body weight) -> −100;
   under 0.15 lb -> +100; kept 150–500. Stops at the goal weight if one is set. */
function surplusFor(plan, weights, date){
  const p = plan.profile, W = avgW(weights, date) || p.weight;
  if (p.bodyGoal !== "gain" || !W) return {s: 0, why: ""};
  if (p.goalWeight && W >= p.goalWeight - .3) return {s: 0, why: "You've reached your goal weight, so targets are at maintenance."};
  const wi = Math.max(0, weekIdx(plan, date)); let s = 300, last = "";
  for (let k = 1; k <= wi; k++){
    const a = avgW(weights, addDays(plan.start, 7 * k - 1)), b = avgW(weights, addDays(plan.start, 7 * (k - 1) - 1));
    if (!a || !b) continue;
    const gain = a - b;
    if (gain > Math.max(.75, W * .005)){ s -= 100; last = "You gained " + gain.toFixed(1) + " lb last week, faster than muscle can grow, so the surplus is smaller."; }
    else if (gain < .15){ s += 100; last = "Weight held steady last week, so the surplus is a little bigger."; }
    else last = "Gaining at a lean pace. Same surplus.";
    s = Math.max(150, Math.min(500, s));
  }
  return {s, why: last};
}
/* resting burn (Mifflin-St Jeor) from height, weight, age and sex; null without height and age */
function bmrOf(p, W){
  if (!(p.heightIn > 0 && p.age > 0 && W > 0)) return null;
  return 10 * W / 2.2046 + 6.25 * p.heightIn * 2.54 - 5 * p.age + (p.sex === "m" ? 5 : p.sex === "f" ? -161 : -78);
}
const DAILY = {sit: [1.2, "mostly sitting"], some: [1.35, "on your feet some of the day"], feet: [1.5, "on your feet most of the day"]};
function burnOf(a, W){
  const restPerMin = W * 11 / 1440, minutes = a.source === "manual" ? runSecs(a) / 60 : (a.minutes || 0);
  if (a.cal > 0) return Math.max(0, a.cal - minutes * restPerMin);
  if (a.type === "run") return (a.mi || 0) * W * .72 || minutes * 10;
  return minutes * ({bike: 8, swim: 9, lift: 5, other: 5})[a.type];
}
function plannedBurn(day, W){ return day ? day.sessions.reduce((t, s) => t + (s.skipped ? 0 : s.type === "lift" ? (s.min || 50) * 5 : s.type === "bike" ? s.min * 8 : s.type === "swim" ? s.min * 9 : s.type === "hyrox" ? s.min * 10 : s.type === "walk" ? s.min * 4.5 : s.type === "cardio" ? s.min * 9 : s.type === "easy" && !s.mi && s.min ? s.min * 8 : s.type === "race" && s.multi ? s.min * 9 : (s.mi || 0) * W * .72), 0) : 0; }
/* protein (Dec 7, 2026): 0.9 g per lb of body weight, 1.0 when gaining. A member losing weight whose goal weight is more
   than 15% below their current weight gets 1.0 g per lb of GOAL weight instead: per lb of current weight overshoots for
   someone with a lot to lose (300 lb aiming for 250 got 270 g). Never higher than the old number. tests/protein_goal.mjs */
const PRO_BIG_LOSS = .85, PRO_GOAL_WHY = "Protein is based on your goal weight, since you're losing a lot.";
function proteinBase(p, W, gaining){
  const g = +(p && p.goalWeight) || 0, losing = !gaining && g > 0 && p.bodyGoal !== "gain" && p.bodyGoal !== "maintain" && W > g + .3;
  if (losing && g < W * PRO_BIG_LOSS) return {lb: g, per: 1, goal: true};
  return {lb: W, per: gaining ? 1 : .9, goal: false};
}
// carbs by the day's load, grams per lb of body weight (about 3, 4, 5, 6 and 8 g per kg): sports-nutrition ranges for endurance training
const CARB_LOAD = {rest: 1.4, easy: 1.8, hard: 2.3, long: 2.7, huge: 3.6};
const LOAD_WHY = {rest: "Rest day: your normal carbs, nothing extra to fuel.", easy: "Easy day: normal carbs.", hard: "Hard workout today: more carbs to fuel it and recover.", long: "Long session or race today: more carbs to fuel it.", huge: "Four hours or more today: the most carbs of your week. Eat before, during and after."};
/* the planned day's load. Runs keep their rules (Dec 10). Dec 21: rides, swims, triathlon, HYROX and your own sport count by
   their minutes, so a 6 h ride isn't fuelled like a rest day (a walk counts half). tests/fuel_days.mjs */
function dayLoad(day){
  const ss = day ? day.sessions.filter(s => !s.skipped) : [];
  const other = ss.filter(s => s.min > 0 && (s.type === "bike" || s.type === "swim" || s.type === "cardio" || s.type === "hyrox" || (s.type === "race" && s.multi)));
  const cross = other.reduce((t, s) => t + s.min, 0), all = cross + ss.reduce((t, s) => t + (other.includes(s) || s.type === "lift" ? 0 : (s.min || (s.mi || 0) * 10) * (s.type === "walk" ? .5 : 1)), 0);
  if (cross >= 150 && all >= 240) return "huge";
  if (ss.some(s => s.type === "race" || s.type === "long" || (s.mi || 0) >= 10) || (cross && all >= 150) || other.some(s => s.long && s.min >= 90)) return "long";
  if (ss.some(s => s.type === "workout" && !s.base) || (cross && all >= 90) || other.some(s => s.min >= 45 && !s.long && isHard(s))) return "hard";
  return ss.some(s => s.mi || s.min || s.type === "lift") ? "easy" : "rest";
}
/* the one source for carbs during a session and for carb-load days (Dec 21): the workout card, long training days and the Race fueling
   screen all read it. By length and training: 45 g an hour from 75 min, then 60 to 90 g past 2.5 h. New athletes stay at 60, about what
   the gut takes from one kind of sugar; 90 only for people training a lot, 4 h and up. load: g per lb for 1, 2 and 3 days before
   (8, 9 or 10 g per kg for the last two days, 7 the day before those), and cap: the most grams a day at any body weight. */
function raceFuel(p, min){
  const wk = +(p && p.weekly) || 0, hrs = +(p && p.hours) || 0, lv = (p && p.fitLevel === "new") || (wk < 15 && hrs < 6) ? 0 : wk >= 35 || hrs >= 10 ? 2 : 1;
  const perHour = !(min >= 75) ? 0 : min < 150 ? 45 : min < 240 ? [60, 65, 75][lv] : [60, 80, 90][lv], g = perHour * Math.max(0, min / 60 - .25), d = [3.6, 4.1, 4.5][lv];
  return {perHour, grams: r5(g), gels: Math.ceil(g / 25), every: perHour ? Math.round(1500 / perHour) : 0, load: [d, d, 3.2], cap: [600, 680, 760][lv]};
}
/* Free, once charging starts (Dec 22, Boss: "keep any rules like that free"): the target starts from the weight in the
   profile, and every rule that protects a member still runs on the weights they log:
   - at the goal weight the cut (or the surplus) stops, and the target is maintenance at that goal weight
   - every 8th week is a maintenance week
   - a week that lost faster than is safe for muscle makes the cut 150 smaller (never under 250); gained too fast, 100 less surplus
   - never under resting burn at today's weight, never under 1,500 while cutting (fuel() itself)
   The target rises on long and hard days and with logged training for everyone (Boss, Dec 24: "Free for everyone"; from Dec 22 only
   while losing weight).
   What stays Pro: a bigger cut when weight stalls, race-week carb loads. Only the last two full weeks are judged, because a
   Free account's app holds 30 days of weights and the server must reach the same number. tests/free_safety.mjs */
function fuelFree(plan, weights, date, acts){
  const p = plan.profile, W = p.weight || 170, now = avgW(weights, date) || W, g = +p.goalWeight || 0, gain = p.bodyGoal === "gain", none = {d: 0, why: ""}, wi = Math.max(0, weekIdx(plan, date));
  const cut = !gain && p.bodyGoal !== "maintain" && g > 0 && W > g + .3, up = gain && !(g && W >= g - .3), o = {W, now, df: cut ? {d: 400, why: ""} : deficitFor(plan, {}, "1970-01-01"), sf: up ? {s: 300, why: ""} : surplusFor(plan, {}, "1970-01-01")};
  const wk = k => avgW(weights, addDays(plan.start, 7 * k - 1));
  if (cut && now <= g + .3 || up && g && now >= g - .3){ const why = "You've reached your goal weight, so targets are at maintenance."; o.W = o.now = g; o.df = {d: 0, why}; o.sf = {s: 0, why}; }
  else if (cut && wi > 0 && (wi + 1) % 8 === 0) o.df = {d: 0, brk: true, why: "Diet break week: maintenance calories to recharge. The deficit returns next week."};
  else if (cut || up) for (let k = Math.max(1, wi - 1); k <= wi; k++){
    const a = wk(k), b = wk(k - 1); if (!a || !b) continue;
    if (cut){ if (k % 8 === 0) continue; const loss = b - a; o.df.why = "";
      if (loss > Math.min(1.75, W * .01)) o.df = {d: Math.max(250, o.df.d - 150), why: "You lost " + loss.toFixed(1) + " lb last week, faster than is safe for muscle, so the deficit is smaller."}; }
    else { const got = a - b; o.sf.why = "";
      if (got > Math.max(.75, W * .005)) o.sf = {s: Math.max(150, o.sf.s - 100), why: "You gained " + got.toFixed(1) + " lb last week, faster than muscle can grow, so the surplus is smaller."}; }
  }
  return fuel(plan, {}, acts || [], date, {...o, noLoad: true});
}
const FUEL_FROM = "2026-12-22";   // days before this keep the targets members already saw
/* Dec 24: the extra food follows the size of the session. A beginner's 1.5 mile "long run" got the whole long-day target, 1,100 cal for a
   run that burns 180. Under 45 min the day's extra carbs (and the smaller cut on hard days) stop at what the training burns; from 75 min,
   where raceFuel starts too, nothing changes; in between it grows evenly. Never under the rest-day target. tests/fuel_size.mjs.
   Days before SIZE_FROM keep the targets members already saw: set it to the day Build 13 reaches members. */
const SIZE_FROM = "2027-01-04";
function daySize(plan, day){
  const min = day.sessions.reduce((t, s) => t + (s.skipped || s.type === "lift" ? 0 : Math.max(sessionMinutes(plan, s) || 0, s.min || (s.mi || 0) * 10) * (s.type === "walk" ? .5 : 1)), 0);
  return Math.max(0, Math.min(1, (min - 45) / 30));
}
function fuel(plan, weights, acts, date, o){   // o: fuelFree's own weight, cut and surplus, without the race-week carb load
  const p = plan.profile, W = o ? o.W : avgW(weights, date) || p.weight || 170, day = dayOf(plan, date);
  const df = o ? o.df : deficitFor(plan, weights, date), sf = o ? o.sf : surplusFor(plan, weights, date),
    // eased after a hard workout (Dec 30): food comes down by what the easier session no longer burns, never more. The day keeps the carbs and
    // the smaller calorie cut of the session it had: the body is still repairing yesterday.
    eat = day && day.sessions.some(s => s.had && !s.skipped) ? {...day, sessions: day.sessions.map(s => s.had && !s.skipped ? s.had : s)} : day, hard = eat && eat.sessions.some(s => !s.skipped && (s.type === "long" || s.type === "workout" || s.type === "race" || s.type === "hyrox" || s.long));
  const wk = plan.weeks && plan.weeks[weekIdx(plan, date)], now21 = !!day && date >= FUEL_FROM;
  let load = (wk && wk.v3) || now21 ? dayLoad(eat) : null, loadLb = CARB_LOAD[load], loadWhy = load ? LOAD_WHY[load] : "", loadCap = Infinity;
  // carb loading: the 3 days before a marathon or longer run, or any race of about 3.5 h or more (70.3, full tri, century)
  if (now21 && !(o && o.noLoad) && !day.sessions.some(s => s.type === "race" && !s.skipped)) for (let k = 1; k <= 3; k++){
    const rd = dayOf(plan, addDays(date, k));
    if (!rd || !rd.sessions.some(s => s.type === "race" && !s.skipped && ((s.mi || 0) >= 26 || (s.multi && s.min >= 210)))) continue;
    const rf = raceFuel(p, 0); loadLb = Math.max(loadLb, rf.load[k - 1]); loadCap = Math.max(rf.cap, W * CARB_LOAD.long); load = "load";
    loadWhy = "Carb load: race " + (k === 1 ? "tomorrow" : "in " + k + " days") + ". Eat more rice, pasta, bread and fruit, and less fat and fiber." + (df.d > 0 ? " Your calorie cut is paused until race day." : ""); break;
  }
  const paused = load === "load" && df.d > 0;   // the one exception to "keep the cut every day": a load can't fit inside a cut (Dec 21)
  const big = load === "hard" || load === "long" || load === "huge" || load === "load";
  const cutting = df.d > 0 && !paused, sur = sf.s, gaining = sur > 0;
  const sized = !!day && date >= SIZE_FROM && load !== "load", size = sized ? daySize(plan, eat) : 1, burn = plannedBurn(day, W) * (cutting ? .75 : 1);
  const upTo = x => x <= burn ? x : burn + (x - burn) * size;   // extra calories the day may add
  const def = paused ? 0 : hard || (now21 && big) ? df.d - upTo(df.d - Math.min(df.d, 250)) : df.d;
  // maintenance: resting burn x daily activity when height and age are known, otherwise ~13 cal per lb
  const bmr = bmrOf(p, W), maint = bmr ? bmr * (DAILY[p.daily] || DAILY.some)[0] : W * 13;
  // safety floor: never under resting burn (or ~10.5 cal/lb), and a cutting target never under 1,500 (or maintenance, if that's lower)
  const base = Math.max(bmr ? bmr : W * 10.5, o ? bmrOf(p, o.now) || o.now * 10.5 : 0, maint - def + sur, def > 0 ? Math.min(1500, maint) : 0);
  const dayActs = acts.filter(a => a.date === date);
  const train = dayActs.reduce((t, a) => t + burnOf(a, W), 0) * (cutting ? .75 : 1);
  let cal = Math.round((base + train) / 10) * 10;
  const pb = proteinBase(p, W, gaining), pro = r5(pb.lb * pb.per); let fat = r5(Math.max(55, W * .3));
  let carb = r5(Math.max(100, (cal - pro * 4 - fat * 9) / 4));
  // plan engine v3 weeks (Dec 10), every plan since Dec 21: carbs follow the day's planned load, so a long or hard day is fuelled before the run is logged
  // Build 11 (Dec 18, Matthew: "keep the cut every day"): a cutting target stays a cut on easy and long days too. The day's carb
  // minimum then comes out of fat (down to 0.25 g per lb, at least 45 g) and stops where the calories run out, instead of
  // adding the deficit back. Not cutting, carbs still rise to the minimum and the calories with them.
  if (load){ let fl = r5(Math.min(W * loadLb, loadCap));
    if (sized){ const rest = Math.max(r5(W * CARB_LOAD.rest), r5(Math.max(100, (Math.round(base / 10) * 10 - pro * 4 - fat * 9) / 4))); if (fl > rest) fl = r5(rest + upTo((fl - rest) * 4) / 4); }
    if (carb < fl){
    if (cutting){ fat = r5(Math.max(45, W * .25, Math.min(fat, (cal - pro * 4 - fl * 4) / 9))); carb = r5(Math.max(100, Math.min(fl, (cal - pro * 4 - fat * 9) / 4))); }
    else { carb = fl; cal = Math.round((pro * 4 + fat * 9 + carb * 4) / 10) * 10; } } }
  return {load, loadWhy, cal, pro, proGoal: pb.goal, proWhy: pb.goal ? PRO_GOAL_WHY : "", carb, fat, cut: cutting, deficit: def, gain: gaining, surplus: sur, brk: !!df.brk, why: paused ? "" : gaining || p.bodyGoal === "gain" ? sf.why : df.why, base: Math.round(base / 10) * 10, train: Math.round(train / 10) * 10,
    bmr: bmr ? Math.round(bmr / 10) * 10 : null, maint: Math.round(maint / 10) * 10, daily: bmr ? (DAILY[p.daily] || DAILY.some)[1] : null,
    planned: Math.round(burn / 10) * 10, logged: dayActs.length > 0};
}

/* ---------- heat (same table as Strong at 180): temp + dew point -> slowdown ---------- */
const HEAT = [[100, 0], [110, .005], [120, .01], [130, .02], [140, .03], [150, .045], [160, .06], [170, .08], [180, .10]];
function heatPct(tf, df){
  if (tf == null || df == null) return 0; const x = tf + df;
  if (x <= HEAT[0][0]) return 0;
  for (let i = 1; i < HEAT.length; i++){ const [a, pa] = HEAT[i - 1], [b, pb] = HEAT[i]; if (x <= b) return pa + (pb - pa) * (x - a) / (b - a); }
  return HEAT[HEAT.length - 1][1];
}
/* wind and cold (Dec 8, Matthew: "add wind and cold too"). Wind on a loop costs more going out than it gives back: nothing under 6 mph, then
   0.4% per mph over, up to 5%. Cold: nothing at 32°F and above, then 0.2% per degree below, up to 3%. Both are added to the heat slowdown. */
function windPct(mph){ return mph == null || !(mph > 6) ? 0 : Math.min(.05, (mph - 6) * .004); }
function coldPct(tf){ return tf == null || !(tf < 32) ? 0 : Math.min(.03, (32 - tf) * .002); }
/* best 3-hour window to run, 5 am–8 pm, today or tomorrow (cooler, drier, less rain wins) */
function bestWindow(hours, fromKey, lastDay){
  const H = hours.filter(x => x && x.t >= fromKey && x.t.slice(0, 10) <= lastDay && x.temp_f != null).sort((a, b) => a.t.localeCompare(b.t));
  let best = null;
  for (let i = 0; i + 2 < H.length; i++){
    const w = H.slice(i, i + 3), h0 = +w[0].t.slice(11, 13);
    if (h0 < 5 || h0 > 17 || w[2].t.slice(0, 10) !== w[0].t.slice(0, 10) || +w[2].t.slice(11, 13) !== h0 + 2) continue;
    const t = w.map(x => x.feels_f != null ? x.feels_f : x.temp_f), dw = w.map(x => x.dew_f || 0), pr = w.map(x => x.precip_pct || 0);
    const score = t.reduce((a, b) => a + b, 0) / 3 + Math.max(0, Math.max(...dw) - 60) * .6 + Math.max(...pr) * .12 + (w[0].t.slice(0, 10) === fromKey.slice(0, 10) ? 0 : 2);
    if (!best || score < best.score) best = {score, day: w[0].t.slice(0, 10), h0, lo: Math.round(Math.min(...w.map(x => x.temp_f))), hi: Math.round(Math.max(...w.map(x => x.temp_f)))};
  }
  return best;
}

/* ---------- fuel tips around sessions (guidance only) ---------- */
/* Dec 8 (Victoria's progression run): the workout card's header said "Target pace 7:48, about 51 min" over steps of
   9:19–10:09 for 4.5 mi and 8:03 for the last 1.5 mi. The header used the plan's threshold pace without the step's own +15 s,
   and the time guessed half easy, half threshold. Now both come from the steps themselves:
   keyPace = the fastest paced step, exactly as that step shows it (plan offsets and the step's own seconds included);
   workoutSecs = every step's miles at its own pace (easy steps at the middle of their range), and any miles the steps
   don't cover (jogs between reps) at easy pace. Sessions without step miles keep the old estimate. */
function keyPace(P, s, offs){
  let best = null;
  for (const st of (s && s.steps) || []){
    const k = Array.isArray(st) ? st[2] : null;
    if (!k || k === "E" || k === "L" || P[k] == null || Array.isArray(P[k])) continue;
    const c = P[k] + ((offs || {})[k] || 0) + (st[3] || 0);
    if (best == null || c < best) best = c;
  }
  if (best != null) return best;
  const k = s && s.k;
  return k && P[k] != null && !Array.isArray(P[k]) ? P[k] + ((offs || {})[k] || 0) : null;
}
function workoutSecs(P, s, offs){
  if (!s || s.type !== "workout" || !(s.mi > 0)) return null;
  const mid = k => (P[k][0] + P[k][1]) / 2, ez = mid("E") + ((offs || {}).E || 0);
  let t = 0, known = 0;
  for (const st of s.steps || []){
    if (!Array.isArray(st) || !(+st[1] > 0)) continue;
    const k = st[2], mi = +st[1];
    const c = !k || P[k] == null ? ez : Array.isArray(P[k]) ? mid(k) + ((offs || {})[k] || 0) : P[k] + ((offs || {})[k] || 0) + (st[3] || 0);
    t += mi * c; known += mi;
  }
  if (!known) return null;
  return t + Math.max(0, s.mi - known) * ez;
}
function sessionMinutes(plan, s){ if (s.min) return s.min; if (s.event) return 0; if (s.type === "lift") return 50; const P = plan.P; const ws = workoutSecs(P, s); if (ws) return Math.round(ws / 60); const avg = s.type === "workout" ? (P.E[0] + (P[s.k] && !Array.isArray(P[s.k]) ? P[s.k] : P.E[0])) / 2 : s.type === "race" ? P.G : (P.E[0] + P.E[1]) / 2; return Math.round((s.mi || 0) * avg / 60); }
function fuelTip(plan, s){
  const m = sessionMinutes(plan, s);
  if (s.type === "walk") return {before: "No special food needed. Water if it's hot.", during: "", after: "", gels: 0, grams: 0, minutes: m};
  const before = s.type === "swim" ? "Early swim: a banana or toast is plenty. Later in the day: a normal meal 2 h before." : s.type === "lift" || s.type === "hyrox" ? "1–2 h before: a normal meal with protein, or a shake and a banana 45 min before."
    : s.type === "easy" && m < 60 ? "Light snack or nothing if it's early. Water is enough during."
    : s.type === "race" ? "Race morning: 2–3 h before, an easy carb breakfast (bagel, banana, honey) with water. Nothing new."
    : "60–90 min before: an easy carb snack, like toast with honey or a banana.";
  let during = "", gels = 0, grams = 0;
  if (s.type !== "lift" && s.type !== "swim" && m >= 75){
    const rf = raceFuel(plan.profile, m), long = m >= 240; grams = rf.grams; gels = long ? 0 : rf.gels;   // 4 h and up: a gel count (20 to 45) isn't a plan, so grams only
    during = "During: about " + rf.perHour + " g of carbs an hour, " + (long ? grams + " g in all, from drink mix, gels, chews and food. Start around minute 20 and take some every 15 to 20 min, with water."
      : "or " + gels + " gels in all. First one around minute 20, then every " + rf.every + " min, with water.");
  }
  const after = s.type === "swim" && m >= 45 ? "After: carbs and 30 g of protein within an hour." : s.type === "lift" ? "After: 30–40 g of protein within 2 hours." : m >= 60 || s.type === "workout" || s.type === "race" ? "After: carbs and 30 g of protein within an hour." : "";
  return {before, during, after, gels, grams, minutes: m};
}
/* goal splits for race day: even pace */
// units (Dec 7): metric members get km marks; rows keep miles in mi (for the time) and the mark as shown in label
function raceSplits(plan, units){
  const p = plan.profile, r = RACES[p.goal]; if (!r || !r.mi || r.kind) return null;
  const goal = p.goalSec || predOf(plan.pred || {}, p.goal), pace = goal / r.mi; if (!(goal > 0)) return null;
  if (units === "metric"){
    const km = r.mi * 1.609344, end = Math.round(km * 10) / 10;
    const kmarks = {"5k": [1, 2, 3, 4], "10k": [2, 4, 5, 6, 8], "half": [5, 10, 15, 20], "marathon": [5, 10, 15, 20, 21.1, 25, 30, 35, 40], "50k": [10, 20, 30, 40]}[p.goal];
    return {goal, pace, unit: "km", rows: kmarks.map(k => ({mi: k / 1.609344, label: String(k), time: k / 1.609344 * pace})).concat([{mi: r.mi, label: String(end), time: goal}])};
  }
  const marks = {"5k": [1, 2, 3, r.mi], "10k": [1, 2, 3, 4, 5, 6, r.mi], "half": [1, 3, 5, 8, 10, r.mi], "marathon": [5, 10, 13.1, 15, 20, r.mi], "50k": [5, 10, 15, 20, 25, r.mi]}[p.goal];
  return {goal, pace, unit: "mi", rows: marks.map(mi => ({mi: Math.round(mi * 100) / 100, label: String(Math.round(mi * 100) / 100), time: mi * pace}))};
}

/* the race day plan (Dec 23, 2026): a pace for every mile (or km), three parts to remember, and where the fuel goes. Display only: it
   reads the plan and never changes one, so saved plans stay as they are. A slightly slower start, then one steady pace that still lands
   on the goal time to the second; a quicker finish only at 5K to half, and only for someone who runs 15+ miles a week. Marathon and 50K
   hold the pace to the line. Fuel comes from raceFuel, the same numbers as the Race fueling screen, spread so the last one is 15 min or
   more before the finish. Running races only: a triathlon, HYROX, ride or swim gets null. tests/race_plan.mjs */
const RP_SHAPE = {   // first: [miles, km] held back at `slow`; last: the finish starts after this many [miles, km], `quick` is its share of the steady pace
  "5k": {first: [1, 1], slow: 1.01, last: [2, 4], quick: .985}, "10k": {first: [1, 2], slow: 1.015, last: [5, 8], quick: .985},
  half: {first: [2, 3], slow: 1.02, last: [10, 16], quick: .99}, marathon: {first: [3, 5], slow: 1.02, last: [20, 32], quick: 1}, "50k": {first: [5, 8], slow: 1.03, last: [25, 40], quick: 1}};
/* With no goal time, race time or easy pace typed, the plan's finish time is a guess from weekly miles (a 65 year old's first 5K read
   28:07 however slowly they ran). Matthew, Dec 23: don't show it. So: three or more of their own steady runs in the last 8 weeks set the
   time (`own`), through the same sum as an easy pace typed at sign-up, and until then `rough` is true and the page goes by feel. */
function rpOwnTime(plan, acts, today){
  const p = plan.profile, from = addDays(today, -56);
  const xs = dedupeRuns((acts || []).filter(a => a.date >= from && a.date <= today)).filter(a => a.mi >= 1 && a.minutes >= 12 && flatOk(a) && !(a.work_pace > 0) && a.tag !== "race").sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8).map(a => runSecs(a) / a.mi).filter(x => x >= 300 && x <= 1200);
  return xs.length >= 3 ? Math.round(predOf(fitnessFrom({easyPace: median(xs)}).pred, p.goal)) : null;
}
function racePlan(plan, units, acts, today){
  const p = plan && plan.profile, S = p && RP_SHAPE[p.goal]; let sp = S ? raceSplits(plan, units) : null; if (!sp) return null;
  const r = RACES[p.goal], guess = !p.goalSec && !p.prSec && !p.easyPace && !(plan.auto && plan.auto.used && plan.auto.used.race > 0), own = guess ? rpOwnTime(plan, acts, today || isoLocal(new Date())) : null, rough = guess && !own;
  if (own) sp = {...sp, goal: own, pace: own / r.mi};
  const m = units === "metric" ? 1 : 0, per = m ? 1.609344 : 1, D = r.mi * per, a = S.first[m], z = S.last[m], easy = (p.fitLevel === "new") || (+p.weekly || 0) < 15, quick = easy ? 1 : S.quick;
  const steady = sp.goal / (a * S.slow + (z - a) + (D - z) * quick), u = d => d <= a ? steady * S.slow : d <= z ? steady : steady * quick;   // seconds per mile or km; `pace` below is always seconds per mile, as everywhere else
  const rows = []; let t = 0;
  for (let k = 1; k <= Math.floor(D + .02); k++){ t += u(k); rows.push({n: k, pace: u(k) * per, time: t}); }
  const left = D - Math.floor(D + .02);
  if (left > .05) rows.push({n: Math.round(D * 10) / 10, part: true, pace: u(D) * per, time: sp.goal}); else rows[rows.length - 1].time = sp.goal;
  const end = Math.round(D * 10) / 10, segs = [{k: "start", from: 1, to: a, pace: steady * S.slow * per}, {k: "steady", from: a + 1, to: z, pace: steady * per}, {k: "finish", from: z + 1, to: end, pace: steady * quick * per}];
  const min = sp.goal / 60, rf = raceFuel(p, min), n = rf.gels, stops = [];
  if (n){ const every = n > 1 ? Math.min(rf.every, (min - 35) / (n - 1)) : 0;
    for (let i = 0; i < n; i++){ const at = (20 + i * every) * 60, j = rows.findIndex(x => x.time >= at), row = rows[j < 0 ? rows.length - 1 : j], prev = j > 0 ? rows[j - 1] : {n: 0, time: 0};
      const near = at - prev.time < (row.time - prev.time) / 2 && prev.n ? prev : row; near.fuel = (near.fuel || 0) + 1; stops.push({n: near.n, min: Math.round(at / 60)}); }
    rf.gap = every ? Math.round(every) : 0; }
  const pred = predOf(plan.pred || {}, p.goal), gap = p.goalSec && pred > 0 ? p.goalSec / pred : 1;
  return {goal: sp.goal, pace: sp.pace, set: !!p.goalSec, rough, own: !!own, easy, segs, rows, min: Math.round(min), fuel: n ? {perHour: rf.perHour, n, every: rf.gap, stops, gels: min < 240} : null,
    reach: gap < .95 ? {time: pred, pace: pred / r.mi} : null};
}

/* ---------- VO2 max estimate (Dec 23, 2026, Build 13) ----------
   One number from the member's own running, display only: no plan, pace or readiness reads it. In order:
   1. a race or time trial recorded in the last 120 days (raceOf), the fittest one;
   2. a race time typed at sign-up, while it is under 120 days old;
   3. at least 3 steady flat runs in the last 6 weeks with a heart rate: the oxygen that pace costs (vo2At) over the share of VO2 max
      that heart rate means (Swain 1994: % of max HR = .64 x % of VO2 max + 37), the middle one of up to 10;
   4. an older typed race time. None of those: null, never a guess.
   Strava runs are left out (no statistic is made from Strava data). The comparison is FRIEND, measured treadmill tests of 7,783 US
   adults aged 20 to 79 (Kaminsky 2015, Mayo Clin Proc 90:1515, table 3): 10th, 25th, 50th, 75th and 90th percentiles. An estimate is easily 3 points off, so the middle third all reads "About average". */
const VO2_FRIEND = {
  m: [[32.1, 40.1, 48, 55.2, 61.8], [30.2, 35.9, 42.4, 49.2, 56.5], [26.8, 31.9, 37.8, 45, 52.1], [22.8, 27.1, 32.6, 39.7, 45.6], [19.8, 23.7, 28.2, 34.5, 40.3], [17.1, 20.4, 24.4, 30.4, 36.6]],
  f: [[23.9, 30.5, 37.6, 44.7, 51.3], [20.9, 25.3, 30.2, 36.1, 41.4], [18.8, 22.1, 26.7, 32.4, 38.4], [17.3, 19.9, 23.4, 27.6, 32], [14.6, 17.2, 20, 23.8, 27], [13.6, 15.6, 18.3, 20.8, 23.1]]};
function vo2Est(plan, acts, today, maxHr){
  const p = plan && plan.profile; if (!p || p.sample) return null;
  today = today || isoLocal(new Date()); maxHr = maxHr || maxHrFor(p);
  const ok = v => v >= 15 && v <= 85, since = addDays(today, -120);
  const own = (acts || []).filter(a => a && a.source !== "strava" && a.origin !== "strava" && a.source !== "sample" && a.date <= today && a.date >= since && isRunAct(a));
  const out = (v, x) => {
    v = Math.round(v); const band = VO2_FRIEND[p.sex], age = Math.round(p.age || 0), row = band && age >= 20 && age <= 79 ? band[Math.floor(age / 10) - 2] : null;
    let cmp = null;
    if (row){ const n = row.findIndex(x => v < x), i = n < 0 ? 5 : n, at = i === 0 ? Math.max(.04, .1 * v / row[0]) : i === 5 ? Math.min(.96, .9 + (v - row[4]) / 100) : (() => { const P = [.1, .25, .5, .75, .9]; return P[i - 1] + (P[i] - P[i - 1]) * (v - row[i - 1]) / (row[i] - row[i - 1]); })();
      cmp = {at, word: at >= .75 ? "Well above average" : at >= .65 ? "Above average" : at >= .35 ? "About average" : at >= .25 ? "A little below average" : "Below average", sex: p.sex, from: Math.floor(age / 10) * 10}; }
    return {v, ...x, cmp};
  };
  let best = null;
  for (const a of own){
    const day = dayOf(plan, a.date), s = day && day.sessions.find(x => (x.type === "race" && !x.multi) || /time trial/i.test(x.title || "")) || null;
    const r = raceOf(a, s && !own.some(b => b !== a && b.date === a.date && b.mi > a.mi) ? s : null); if (!r) continue;
    const v = vdotOf(RACE_M[r.key], r.t); if (ok(v) && (!best || v > best.v)) best = {v, key: r.key, t: r.t, date: a.date};
  }
  if (best) return out(best.v, {by: "race", key: best.key, t: best.t, date: best.date});
  const m = RACE_M[p.prDist], t = m && p.prSec ? raceTime(p.prSec, m / 1609.344) : null, tv = t ? vdotOf(m, t) : 0, typed = ok(tv) ? {by: "typed", key: p.prDist, t} : null, at = String(p.fitAt || p.built || p.start || "").slice(0, 10);
  if (typed && at >= since) return out(tv, typed);
  const xs = maxHr > 0 ? dedupeRuns(own).filter(a => a.date > addDays(today, -42) && a.minutes >= 20 && a.minutes <= 120 && a.mi >= 1.5 && a.avg_hr > 0 && flatOk(a) && !(a.work_pace > 0)).map(a => {
    const pc = runSecs(a) / a.mi, f = a.avg_hr / maxHr; if (pc < 240 || pc > 900 || f < .65 || f > .92) return null;   // a glitch, a walk, or a heart rate too low or high to read
    const v = vo2At(1609.344 / pc * 60) / ((f * 100 - 37) / 64); return ok(v) ? {d: a.date, v} : null; }).filter(Boolean).sort((a, b) => b.d.localeCompare(a.d)).slice(0, 10) : [];
  if (xs.length >= 3) return out(median(xs.map(x => x.v)), {by: "hr", n: xs.length});
  return typed ? out(tv, {...typed, old: true}) : null;
}

/* ---------- Garmin watch workouts (Training API V2) ----------
   Turns one planned session into a Garmin workout: warm-up/cool-down, rep blocks with recoveries,
   and pace targets (as speed in m/s). Runs, rides, swims and cardio; lifts stay in the app. */
const MI_M = 1609.34;
/* ---------- cycle-aware training (opt-in; the data stays on the athlete's phone) ----------
   Research (McNulty 2020 meta-analysis; Elliott-Sale 2021) finds small, very individual effects of the cycle on
   performance, so this follows how SHE feels first and the textbook second: phase for context, symptoms decide. */
function cyclePhase(cfg, date){
  if (!cfg || !cfg.on) return null;
  const starts = (cfg.starts || []).concat(cfg.last ? [cfg.last] : []).filter(x => x <= date).sort();
  if (!starts.length) return null; cfg = {...cfg, last: starts[starts.length - 1]};
  const len = Math.min(45, Math.max(20, +cfg.len || 28)), plen = Math.min(10, Math.max(2, +cfg.plen || 5));
  const day = daysBetween(cfg.last, date) % len + 1, ov = len - 14, late = daysBetween(cfg.last, date) >= len + 7;
  const key = day <= plen ? "period" : day < ov - 1 ? "follicular" : day <= ov + 1 ? "ovulation" : day > len - 5 ? "premenstrual" : "luteal";
  return {day, len, key, next: addDays(cfg.last, Math.ceil((daysBetween(cfg.last, date) + 1) / len) * len), late, hormonal: !!cfg.hormonal};
}
const CYCLE = {
  period: {name: "Period", tip: "Train as planned if you feel fine: research shows little effect for most athletes. If cramps or fatigue hit, swap hard work for easy miles. Eat iron-rich food (red meat, lentils, spinach with vitamin C).",
    hard: "If you have cramps or feel flat, run this as an easy run today and move the workout. If you feel good, go for it."},
  follicular: {name: "Follicular", tip: "Many athletes feel their best here. A good window for your hardest sessions, heavy lifts and time trials.",
    hard: "Good timing for a hard session. Go for the top of the target range if you feel it."},
  ovulation: {name: "Around ovulation", tip: "Energy is often high. Ligaments may be a little looser around now, so warm up properly before fast running, jumps or heavy lifts.",
    hard: "Do the full warm-up and strides before the fast work."},
  luteal: {name: "Luteal", tip: "Body temperature and heart rate run a little higher, so effort can feel harder and heat hits more. Pace hot runs by effort, drink more, add salt, and eat about 100 to 200 more calories.",
    hard: "Heart rate may read a few beats higher for the same pace. Hit the paces, ignore a slightly higher HR."},
  premenstrual: {name: "Premenstrual", tip: "Sleep and mood can dip. Protect sleep, keep carbs up, and let check-ins steer the hard days.",
    hard: "If your check-in is low, cut a rep or two. Consistency beats one big session."}
};
const CYCLE_SYM = [["cramps", "Cramps"], ["fatigue", "Low energy"], ["bloat", "Bloating"], ["head", "Headache"], ["sleep", "Poor sleep"], ["strong", "Feeling strong"]];
function cycleAdvice(cfg, date, sessions, symptoms){
  const ph = cyclePhase(cfg, date); if (!ph) return null;
  const C = CYCLE[ph.key], sym = symptoms || [], hard = (sessions || []).find(x => x.type === "workout" || x.type === "long" || x.type === "hyrox");
  const rough = sym.some(x => x !== "strong") && sym.length >= 2 || sym.includes("cramps");
  let today = hard ? C.hard : "";
  if (hard && rough) today = "With " + sym.filter(x => x !== "strong").map(x => (CYCLE_SYM.find(y => y[0] === x) || [x, x])[1].toLowerCase()).join(" and ") + ", make today easy: same time, easy effort. Move " + hard.title.toLowerCase() + " to a better day.";
  else if (hard && sym.includes("strong")) today = "Feeling strong: this is a good day to push " + hard.title.toLowerCase() + ".";
  return {...ph, name: C.name, tip: ph.hormonal ? "On hormonal birth control the phases are flattened, so Mileset goes by your symptoms and check-ins." : C.tip, today, rough};
}
// her own pattern: average check-in readiness per phase once there's enough data
function cyclePattern(cfg, checkins){
  if (!cfg || !cfg.on) return null;
  const by = {}; Object.values(checkins || {}).forEach(c => { if (!c.date) return; const ph = cyclePhase(cfg, c.date); const r = readiness(c); if (!ph || !r || !r.score) return; (by[ph.key] = by[ph.key] || []).push(r.score); });
  const rows = Object.entries(by).filter(([, v]) => v.length >= 3).map(([k, v]) => [k, Math.round(v.reduce((a, b) => a + b, 0) / v.length), v.length]);
  return rows.length >= 2 ? rows.sort((a, b) => b[1] - a[1]) : null;
}
/* ---------- run by pace, heart rate or feel (profile.target) ----------
   Zones: % of max HR (default 60/70/80/90) or of lactate-threshold HR (85/90/95/100), from Settings > Heart rate
   zones; with nothing set, max HR is estimated from age (Tanaka 2001). Each pace maps to the zone it trains. */
const HR_PCT = {max: [60, 70, 80, 90], lthr: [85, 90, 95, 100]};
function zonesFrom(u, age){
  u = u || {}; const m = u.hr_method === "lthr" && u.hr_lthr ? "lthr" : "max";
  const base = m === "lthr" ? u.hr_lthr : (u.hr_max || (age > 0 ? Math.round(208 - .7 * age) : 0)); if (!base) return null;
  const pct = Array.isArray(u["hr_pct_" + m]) && u["hr_pct_" + m].length === 4 ? u["hr_pct_" + m] : HR_PCT[m], b = pct.map(x => Math.round(base * x / 100));
  return {estimated: m === "max" && !u.hr_max, method: m, base,
    z: [[m === "max" ? Math.round(base * .5) : Math.round(base * .7), b[0] - 1], [b[0], b[1] - 1], [b[1], b[2] - 1], [b[2], b[3] - 1], [b[3], m === "max" ? base : Math.round(base * 1.06)]]};
}
const KEY_ZONE = {E: 1, L: 1, M: 2, H: 2.5, T: 3, I: 4, G: null, R: null};
function hrFor(k, zones, goal){
  if (!zones || !k) return null;
  let zi = KEY_ZONE[k];
  if (k === "G") zi = ({"5k": 4, "10k": 3.5, half: 2.5, marathon: 2, "50k": 1.5})[goal] ?? 3;
  if (zi == null) return null;
  const Z = zones.z, f = Math.floor(zi);
  if (zi === f) return {zone: f + 1, lo: Z[f][0], hi: Z[f][1]};
  return {zone: f + 1 + "–" + (f + 2), lo: Math.round((Z[f][0] + Z[f][1]) / 2), hi: Math.round((Z[f + 1][0] + Z[f + 1][1]) / 2)};   // spans two zones
}
const targetOf = p => p && (p.target === "hr" || p.target === "feel") ? p.target : "pace";
/* treadmill or outside: one choice per run (profile.venues["YYYY-MM-DD-i"]), or a default (profile.venue).
   Only one workout ever goes to the watch: the choice changes its name and notes, never adds a second one. */
const RUN_TYPES = new Set(["easy", "long", "workout"]);
/* Set order in a strength workout (Dec 30, 2026, member request; held for Build 13 as `setorder`): every set of one exercise, then the
   next (as always), or one set of each in turn, round after round (profile.liftOrder = "turn"). It only marks the session (s.turn): the
   exercises, sets, reps and rests stay the plan's own. The guided timer and the watch steps read the mark. */
function applyOrder(plan){
  if ((plan.profile || {}).liftOrder === "turn") plan.weeks.forEach(w => w.days.forEach(d => d.sessions.forEach(s => { if (s.type === "lift" && !s.cls) s.turn = 1; })));
  return plan;
}
/* ns = each line's sets, 0 for a line without any ("Warm up 5 min"). Returns [{n, ex: [line numbers]}]: go through ex once, n times.
   An exercise with fewer sets drops out once they're done. Lines without sets keep their place: first, last, or in the first round. */
function liftTurns(ns){
  const a = ns.findIndex(n => n > 0); if (a < 0) return ns.map((_, i) => ({n: 1, ex: [i]}));
  let z = ns.length - 1; while (!(ns[z] > 0)) z--;
  const out = [], side = i => out.push({n: 1, ex: [i], side: 1});
  for (let i = 0; i < a; i++) side(i);
  for (let r = 1, max = Math.max(...ns); r <= max; r++){
    const ex = []; for (let i = a; i <= z; i++) if ((ns[i] || 1) >= r) ex.push(i);
    const l = out[out.length - 1]; if (l && !l.side && l.ex.join() === ex.join()) l.n++; else out.push({n: 1, ex});
  }
  for (let i = z + 1; i < ns.length; i++) side(i);
  return out;
}
const canTurn = ns => ns.filter(n => n > 1).length > 1;   // with one exercise, or one set of each, both orders are the same
function applyVenues(plan){
  const p = plan.profile || {}, v = p.venues || {}, def = p.venue === "treadmill" ? "treadmill" : null;
  plan.weeks.forEach(w => w.days.forEach(d => d.sessions.forEach((s, i) => {
    if (!RUN_TYPES.has(s.type)) return;
    const c = v[d.date + "-" + i] || def; if (c === "treadmill" || c === "outside") s.venue = c;
  })));
  return plan;
}
/* Watch steps (Dec 21, Boss: Garmin "is already working but i think mostly only for runs"): a lift, ride, swim, HYROX day,
   circuit or walk-run read into real steps from the same lines the app shows, so the watch and the app always say the same thing.
   A step is {int, txt, sec | m | reps | nothing = until the athlete presses on, ex, zone, k}; a set is {n, steps}. A line it can't read
   becomes a step of its own in a lift and a note on the first step anywhere else: never dropped.
   Returns null when there's nothing to split up (a steady ride), and the caller sends one step as before. */
const YD_M = .9144;
// Garmin FIT Profile, exercise_category and corresponding *_exercise_name tables:
// https://github.com/garmin/fit-python-sdk/blob/main/garmin_fit_sdk/profile.py
// Only match whole names. Alternatives and combinations keep the full prescription as text.
const WATCH_EX = {
  "back squat": ["SQUAT", "BARBELL_BACK_SQUAT"],
  "front squat": ["SQUAT", "BARBELL_FRONT_SQUAT"],
  "goblet squat": ["SQUAT", "GOBLET_SQUAT"],
  "leg press": ["SQUAT", "LEG_PRESS"],
  "bodyweight squat": ["SQUAT", "SQUAT"],
  "step-ups": ["SQUAT", "STEP_UP"],
  "wall balls": ["SQUAT", "WALL_BALL"],
  "trap-bar deadlift": ["DEADLIFT", "TRAP_BAR_DEADLIFT"],
  "deadlift": ["DEADLIFT", "BARBELL_DEADLIFT"],
  "romanian deadlift": ["DEADLIFT", "ROMANIAN_DEADLIFT"],
  "dumbbell romanian deadlift": ["DEADLIFT", "ROMANIAN_DEADLIFT"],
  "glute bridge": ["HIP_RAISE", "HIP_RAISE"],
  "single-leg glute bridge": ["HIP_RAISE", "SINGLE_LEG_HIP_RAISE"],
  "kettlebell swing": ["HIP_RAISE", "KETTLEBELL_SWING"],
  "walking lunge": ["LUNGE", "WALKING_LUNGE"],
  "walking lunges with a sandbag": ["LUNGE", "WEIGHTED_WALKING_LUNGE"],
  "lateral lunge": ["LUNGE", "SIDE_LUNGE"],
  "bench press": ["BENCH_PRESS", "BARBELL_BENCH_PRESS"],
  "dumbbell bench press": ["BENCH_PRESS", "DUMBBELL_BENCH_PRESS"],
  "incline dumbbell press": ["BENCH_PRESS", "INCLINE_DUMBBELL_BENCH_PRESS"],
  "overhead press": ["SHOULDER_PRESS", "OVERHEAD_BARBELL_PRESS"],
  "push press": ["SHOULDER_PRESS", "BARBELL_PUSH_PRESS"],
  "dumbbell shoulder press": ["SHOULDER_PRESS", "DUMBBELL_SHOULDER_PRESS"],
  "pull-ups": ["PULL_UP", "PULL_UP"],
  "chin-ups": ["PULL_UP", "CHIN_UP"],
  "lat pulldown": ["PULL_UP", "LAT_PULLDOWN"],
  "push-ups": ["PUSH_UP", "PUSH_UP"],
  "incline push-ups": ["PUSH_UP", "INCLINE_PUSH_UP"],
  "pike push-ups": ["PUSH_UP", "PIKE_PUSH_UP"],
  "dumbbell row": ["ROW", "DUMBBELL_ROW"],
  "single-arm row": ["ROW", "ONE_ARM_BENT_OVER_ROW"],
  "barbell row": ["ROW", "BARBELL_ROW"],
  "inverted row": ["ROW", "INVERTED_ROW"],
  "face pull": ["ROW", "FACE_PULL"],
  "band row": ["BANDED_EXERCISES", "ROW"],
  "band pull-aparts": ["BANDED_EXERCISES", "PULL_APART"],
  "calf raise": ["CALF_RAISE", "STANDING_CALF_RAISE"],
  "single-leg calf raise": ["CALF_RAISE", "SINGLE_LEG_STANDING_CALF_RAISE"],
  "seated calf raise": ["CALF_RAISE", "SEATED_CALF_RAISE"],
  "side plank": ["PLANK", "SIDE_PLANK"],
  "plank": ["PLANK", "PLANK"],
  "dead bug": ["HIP_STABILITY", "DEAD_BUG"],
  "bird dog": ["WARM_UP", "OPPOSITE_ARM_AND_LEG_BALANCE"],
  "farmer's carry": ["CARRY", "FARMERS_CARRY"],
  "dumbbell curl": ["CURL", "DUMBBELL_BICEPS_CURL"],
  "hammer curl": ["CURL", "DUMBBELL_HAMMER_CURL"],
  "dips": ["TRICEPS_EXTENSION", "BODY_WEIGHT_DIP"],
  "triceps pushdown": ["TRICEPS_EXTENSION", "TRICEPS_PRESSDOWN"],
};
const liftLines = s => (s.steps || []).map(x => String((Array.isArray(x) ? x[0] : x) ?? "").trim()).filter(Boolean).slice(0, 30);
function watchSteps(s, mins){
  const lines = s.type === "lift" ? liftLines(s) : (s.steps || []).map(x => String(Array.isArray(x) ? x[0] : x).trim()).filter(Boolean).slice(0, 30), out = [], notes = [];
  if (!lines.length) return null;
  const sec = (v, u) => Math.round(+v * (/^min/i.test(u) ? 60 : 1)), swim = s.type === "swim";
  if (s.drill || s.cls) return null;                                 // a skills practice stays one timer with its notes
  const len = (v, u) => Math.floor(+String(v).replace(/,/g, "") * (u === "m" ? 1 : YD_M));   // rounded down: a meter too many would ask for one more length
  const cap = x => x.trim().replace(/^./, c => c.toUpperCase());
  if (s.type === "lift"){
    lines.forEach(L => {
      const m = /^(.+?)\s+(\d+)\s*×\s*(?:(\d+)(?:[–-]\d+)?\s*(s|sec|min|m|yd)?(?![a-z\d])|max\b)(.*)$/i.exec(L), n = m ? +m[2] : 0;
      const w = {int: "ACTIVE", txt: L}, ex = WATCH_EX[(m ? m[1] : L).trim().toLowerCase()];
      if (Array.isArray(ex)) w.ex = [...ex];
      if (!m || n < 1 || n > 12) return out.push(w);
      const side = /\/\s*(side|leg|arm)/i.exec(m[5] || "");
      w.name = m[1] + (m[3] ? " · " + m[3] + (m[4] ? " " + m[4] : "") : " · max") + (side ? " " + side[0] : "");
      if (m[3] && /^(s|sec|min)$/i.test(m[4] || "")) w.sec = sec(m[3], m[4]) * (side ? 2 : 1);   // both sides in one timer
      else if (m[3] && !m[4] && !side) w.reps = +m[3];                                             // per side, meters and "max": the athlete ends the set
      out.push(n > 1 ? {n, steps: [w, {int: "REST", txt: "Rest, then press lap", name: "Rest"}]} : w);
    });
    return s.turn ? watchTurns(out) : out;
  }
  const rot = lines.find(L => /^Rotate stations:/i.test(L)), stations = rot ? rot.replace(/^[^:]+:\s*/, "").split(" · ") : [];
  let blocks = 0;
  lines.forEach(L => {
    let m; const add = x => { out.push(x); blocks++; }, zone = /7–8 of 10|hard|threshold|race effort|strong/i.test(L) ? 4 : /6 of 10|tempo|focused/i.test(L) ? 3 : /zone 2/i.test(L) ? 2 : 0, z = zone ? {zone} : {};
    const wc = /^warm/i.test(L) ? "WARMUP" : /^cool/i.test(L) ? "COOLDOWN" : null;
    if (wc && !swim && (m = /^(?:warm|cool)[ -]?(?:up|down)\D{0,3}(\d+)(?:–\d+)?\s*min/i.exec(L))) return add({int: wc, txt: L, sec: +m[1] * 60});
    if (swim){
      if ((m = /^(\d+) × (\d+)\s*(yd|m)?\b(?!\s*(?:min|s\b))([^,]*?)(?:\([^)]*\))?\s*(?:,\s*(\d+)(?:–(\d+))?\s*s rest)?$/i.exec(L)) && +m[1] > 1) return add({n: +m[1], steps: [{int: "INTERVAL", txt: L, name: cap(m[2] + " " + (m[4] || "")), m: len(m[2], m[3])}, ...(m[5] ? [{int: "REST", txt: m[5] + (m[6] ? "–" + m[6] : "") + " s rest", name: "Rest", sec: +(m[6] || m[5]), fixed: 1}] : [])]});
      if ((m = /^(?:(?:warm[ -]?up|cool[ -]?down)\s+|continuous\s+)?(\d[\d,]*)\s*(yd|m)?\b(?!\s*min)/i.exec(L))) return add({int: wc || "ACTIVE", txt: L, m: len(m[1], m[2])});
      return notes.push(L);
    }
    if ((m = /^(\d+) × \(run (\d+) min[^,]*, walk (\d+) min\)/i.exec(L))) return add({n: +m[1], steps: [{int: "INTERVAL", txt: "Run " + m[2] + " min easy", sec: +m[2] * 60, k: "E"}, {int: "RECOVERY", txt: "Walk " + m[3] + " min", sec: +m[3] * 60}]});
    if ((m = /^(\d+) rounds?, (\d+) s on and (\d+) s off: (.+)$/i.exec(L))) return add({n: +m[1], steps: m[4].split(" · ").flatMap(x => [{int: "INTERVAL", txt: cap(x), sec: +m[2]}, {int: "REST", txt: "Rest", sec: +m[3]}])});
    if (stations.length && (m = /^(\d+) rounds?: (.+?), then one station/i.exec(L))){ for (let i = 0; i < Math.min(12, +m[1]); i++) add({int: "INTERVAL", txt: cap(m[2])}), add({int: "INTERVAL", txt: cap(stations[i % stations.length])}); return; }
    if ((m = /^(\d+) × \((.+? run) \+ [^)]*\)[^:]*: (.+)$/i.exec(L))){ m[3].split(" · ").slice(0, 12).forEach(x => { add({int: "INTERVAL", txt: cap(m[2])}); add({int: "INTERVAL", txt: cap(x)}); }); return; }
    if (s.type === "hyrox" && (m = /^(\d+) rounds?[^:]*: (.+)$/i.exec(L))) return add({n: +m[1], steps: m[2].replace(/, all easy$/i, "").split(/ · | \+ /).map(x => ({int: "INTERVAL", txt: cap(x)}))});
    if ((m = /^(\d+) × (\d+(?:\.\d+)?)\s*(min|s)\b([^,:]*)(?:,\s*(?:(\d+)(?:–\d+)?\s*(min|s)\b|(equal))([^:]*))?/i.exec(L)) && +m[1] > 1){
      const on = sec(m[2], m[3]), off = m[7] ? on : m[5] ? sec(m[5], m[6]) : 0;
      return add({n: +m[1], steps: [{int: "INTERVAL", txt: L, name: cap(m[2] + " " + m[3] + (m[4] || "").replace(/\s*\([^)]*\)?.*$/, "")), sec: on, ...z}, ...(off ? [{int: "RECOVERY", txt: off % 60 ? off + " s easy" : off / 60 + " min easy", sec: off}] : [])]});
    }
    if ((m = /^(\d+) min\b/i.exec(L))) return add({int: "ACTIVE", txt: L, sec: +m[1] * 60, ...z});
    if ((m = /last (\d+) min/i.exec(L)) && +m[1] < mins - 5) return add({int: /easy/i.test(L) ? "COOLDOWN" : "ACTIVE", txt: L, sec: +m[1] * 60});
    if (L !== rot) notes.push(L);
  });
  if (s.custom && notes.some(L => /\d/.test(L))) return null;     // typed by the member, with a part this can't read: don't guess the order
  // the lines should add up to about the session the title promises. Well past it, one step with the title's own time or distance is the honest one
  const sum = f => out.reduce((a, x) => a + (x.n ? x.n * x.steps.reduce((b, y) => b + (y[f] || 0), 0) : x[f] || 0), 0);
  if (swim && s.yd && Math.abs(sum("m") / (s.yd * YD_M) - 1) > .25) return null;
  if (s.min && !swim && sum("sec") > s.min * 60 * 1.35) return null;
  if (!blocks || blocks < 2 && !(out[0].n && out[0].steps.length > 2) && !(notes.length && !swim)) return null;
  // the easy riding or brisk walking that has no time of its own fills what the timed parts leave
  if (notes.length && !swim && ["bike", "walk", "cardio"].includes(s.type) && !out.some(x => x.int === "WARMUP") && /^(easy|brisk|walk|comfortable|steady|outdoors)/i.test(notes[0])){
    const left = mins * 60 - sum("sec");
    if (left >= 300) out.unshift({int: "ACTIVE", txt: notes.shift(), sec: Math.round(left / 60) * 60});
    else if (!out.some(x => !x.n)) out.unshift({int: "WARMUP", txt: notes.shift(), sec: 300});
  }
  if (out.length < 2 && !out[0].n) return null;
  if (notes.length) (out[0].n ? out[0].steps[0] : out[0]).txt += " · " + notes.join(" · ");
  return out;
}
// one set of each in turn (s.turn): the same sets and rests as rounds, instead of a repeat for each exercise
const setsOf = x => x.n || (x.name ? 1 : 0), oneSet = L => L.replace(/\s+\d+\s*×\s*/, " · ");   // "Back squat 4 × 5" is "Back squat · 5" when it's one set
function watchTurns(list){
  if (!canTurn(list.map(setsOf))) return list;
  const one = i => { const w = list[i].steps ? list[i].steps[0] : list[i]; return {...w, txt: oneSet(w.txt)}; }, rest = () => ({int: "REST", txt: "Rest, then press lap", name: "Rest"}), out = [];
  let flat = false;   // the last round added is loose steps, so nothing rests before the next one
  liftTurns(list.map(setsOf)).forEach(({n, ex, side}) => {
    if (side){ out.push(one(ex[0])); return; }
    if (n > 1) out.push({n, steps: ex.flatMap(i => [one(i), rest()])});
    else { if (flat) out.push(rest()); ex.forEach((i, k) => { if (k) out.push(rest()); out.push(one(i)); }); }
    flat = n === 1;
  });
  return out;
}
// the plain version in that order: one text step for each set. Too many to send (over 50) goes as one step for each exercise, as always
function turnLines(s){
  const lines = liftLines(s), ns = watchSteps({...s, turn: 0}, 0).map(setsOf), out = [], at = ns.map(() => 0); if (!canTurn(ns)) return lines;
  liftTurns(ns).forEach(({n, ex}) => { for (let r = 0; r < n; r++) ex.forEach(i => out.push(ns[i] > 1 ? oneSet(lines[i]) + " (set " + ++at[i] + " of " + ns[i] + ")" : lines[i])); });
  return out.length > 50 ? lines : out;
}
/* a run's moving time in seconds: minutes are stored whole, so a 24:29 5K would read 24:00 and the pace would be off by up to 10 s/mi; the laps carry the exact seconds */
function runSecs(a){
  if (a.source === "manual" && Number.isSafeInteger(a.seconds) && a.seconds > 0) return a.seconds;
  const m = (+a.minutes || 0) * 60; let laps = null;
  try { laps = a.laps ? (typeof a.laps === "string" ? JSON.parse(a.laps) : a.laps) : null; } catch(e){}
  if (!Array.isArray(laps) || !laps.length) return m;
  let mt = 0, sec = 0; for (const l of laps){ if (!Array.isArray(l)) return m; mt += +l[0] || 0; sec += +l[1] || 0; }
  return sec > 0 && Math.abs(sec - m) <= 60 && Math.abs(mt / 1609.34 - a.mi) <= Math.max(.05, a.mi * .03) ? sec : m;
}
/* Grade-adjusted pace (Dec 5, Matthew: "let's do the app upgrade"): what a run's pace would have been on flat ground.
   Synced runs carry only the total climb (elev_ft), not the grade mile by mile, so this assumes the run finishes about
   where it started (a loop or out-and-back, most runs): half the distance climbs that much at an even grade, half comes
   back down. Each half is weighed with Minetti's energy cost of running at a grade (J/kg/m, J Appl Physiol 2002), so the
   uphill costs more than the downhill gives back. Null when there's no climb to speak of, on a treadmill or indoors, or
   when the numbers don't hold up; then the app shows plain pace only. */
const minettiCost = i => 155.4 * i ** 5 - 30.4 * i ** 4 - 43.3 * i ** 3 + 46.3 * i ** 2 + 19.5 * i + 3.6;
function gradePace(a){
  if (!a || a.type !== "run" || !(+a.mi >= .5) || !(+a.minutes > 0) || !(+a.elev_ft >= 30)) return null;
  if (a.venue === "treadmill" || a.tag === "treadmill" || /treadmill|indoor|virtual/i.test((a.name || "") + " " + (a.sport || ""))) return null;
  const ftPerMi = a.elev_ft / a.mi; if (ftPerMi > 800) return null;                  // a glitchy altimeter, not a run
  const pace = runSecs(a) / a.mi; if (!(pace >= 180 && pace <= 1800)) return null;
  const g = Math.min(.3, ftPerMi / 2640);                                             // the climb spread over half the run
  const f = (minettiCost(g) + minettiCost(-g)) / (2 * minettiCost(0));
  const gap = pace / f;
  return pace - gap >= 3 ? {pace: Math.round(gap), actual: Math.round(pace), ftPerMi: Math.round(ftPerMi)} : null;
}
const mph = secPerMi => Math.round(3600 / secPerMi * 10) / 10;
/* Do we know how fast this runner runs, or is the plan's pace only a guess? (Dec 23, Build 13 "simple") Known: a race time, a pace they
   typed, 20 or more miles a week, or 3 of their own runs that agree with the plan. own = their usual pace, seconds a mile. The app's
   wording (paceSay) and the watch workouts both ask here. It reads the plan, it never changes it. */
function paceKnown(plan, acts, today){
  if (!plan || !plan.weeks.some(w => w.days.some(d => d.sessions.some(s => s.mi > 0 && s.type !== "bike")))) return {known: true, own: 0};
  const p = plan.profile, set = !!((p.prSec && p.prDist && p.prDist !== "none") || p.easyPace || hasZones(plan.paces) || p.weekly >= 20), from = addDays(today, -42);
  const r = set ? [] : (acts || []).filter(a => a.type === "run" && a.date >= from && a.date <= today && a.mi >= 1 && a.minutes > 0).map(a => a.minutes * 60 / a.mi).filter(v => v >= 240 && v <= 1800).sort((x, y) => x - y);
  const own = r.length >= 3 ? Math.round(r[r.length >> 1]) : 0;
  return {known: set || (own > 0 && own <= plan.P.E[1] * 1.05), own};
}
// units (Dec 7): "metric" turns the step names, title and notes into km and min/km wording (HU.text). Distances and pace
// targets are already meters and m/s, so the watch gets the same workout either way and shows it in its own units.
// simple (Dec 21): the plain version (one step per exercise, one step per ride or swim), sent when Garmin refuses the detailed one.
function garminWorkout(plan, s, offs, extra, date, units, simple){
  const w = garminWorkout0(plan, s, offs, extra, date, simple), HU = root.HU;
  if (!w || units !== "metric" || !HU) return w;
  const tx = v => typeof v === "string" ? HU.text(v, "metric") : v, fix = st => { st.description = tx(st.description); if (st.steps) st.steps.forEach(fix); };
  w.workoutName = tx(w.workoutName).slice(0, 80); w.description = tx(w.description).slice(0, 1024);
  w.segments.forEach(g => g.steps.forEach(fix)); return w;
}
function garminWorkout0(plan, s, offs, extra, date, simple){
  if (!s) return null;
  if (s.type === "race" && s.multi){   // Dec 21: HYROX, swim and bike race days go too. A triathlon doesn't: the watch's own triathlon mode does the transitions
    const g = plan.profile && plan.profile.goal; if (simple || !["hyrox", "swim", "bike"].includes(g) || s.event) return null;
    const run = g === "hyrox" ? "8 × (1 km run + station) in race order: SkiErg · sled push · sled pull · burpee broad jumps · row · farmers carry · sandbag lunges · wall balls" : null;
    s = {type: g, title: s.title, why: s.why, min: s.min, mi: 0, race: 1, steps: run ? [[run, null, null]] : s.steps};
  }   // every other session type goes to the watch (Dec 10: strength, walks and HYROX days used to be left off)
  const P = plan.P, off = offs || {};
  const steps0 = extra ? withExtraRep(s.steps || []) : (s.steps || []);
  let order = 0;
  const speed = sec => Math.round(MI_M / sec * 1000) / 1000;
  // plan.byFeel (Dec 23): this runner's pace isn't known yet, so no pace alerts and no belt speed; heart rate stays if they chose it. A race with their own goal time keeps it
  const guess = !!plan.byFeel && !(s.type === "race" && plan.profile.goalSec), mode0 = targetOf(plan.profile), mode = guess && mode0 === "pace" ? "feel" : mode0;
  const hz = mode === "hr" ? plan.hrZones || zonesFrom(null, plan.profile && plan.profile.age) : null;
  const paceTarget = (k, plus) => {
    if (mode === "feel" || (s.venue === "treadmill" && mode === "pace")) return {targetType: "OPEN"};   // treadmill (Dec 8): wrist pace indoors is a guess, so no pace alerts; the belt speed is in the step's note. Heart rate still works indoors
    if (mode === "hr"){ const r = hrFor(k, hz, plan.profile.goal); return r ? {targetType: "HEART_RATE", targetValueLow: r.lo, targetValueHigh: r.hi} : {targetType: "OPEN"}; }
    if (!k || P[k] == null) return {targetType: "OPEN"};
    if (Array.isArray(P[k])) return {targetType: "PACE", targetValueLow: speed(Math.max(P[k][0], P[k][1]) + 15), targetValueHigh: speed(Math.min(P[k][0], P[k][1]))};
    const c = P[k] + (off[k] || 0) + (plus || 0);
    return {targetType: "PACE", targetValueLow: speed(c + 5), targetValueHigh: speed(c - 5)};
  };
  const step = (o) => ({type: "WorkoutStep", stepOrder: ++order, intensity: o.intensity || "ACTIVE", description: String(o.description || "").slice(0, 512), ...(o.ex ? {exerciseCategory: o.ex[0], exerciseName: o.ex[1]} : {}),
    durationType: o.durationType || "OPEN", durationValue: o.durationValue == null ? null : o.durationValue, durationValueType: o.durationValueType || null,
    targetType: o.targetType || "OPEN", targetValue: null, targetValueLow: o.targetValueLow == null ? null : o.targetValueLow, targetValueHigh: o.targetValueHigh == null ? null : o.targetValueHigh, targetValueType: null});
  const repeat = (n, inner) => { const r = {type: "WorkoutRepeatStep", stepOrder: ++order, repeatType: "REPEAT_UNTIL_STEPS_CMPLT", repeatValue: n, skipLastRestStep: true, steps: []}; r.steps = inner(); return r; };
  const dur = (txt) => { const m = /(\d+(?:\.\d+)?)\s*(min|s|sec)\b/.exec(txt); return m ? {durationType: "TIME", durationValue: Math.round(+m[1] * (m[2] === "min" ? 60 : 1))} : null; };
  const out = [];
  // Dec 21: watchSteps' plain steps as Garmin's. Effort zones become heart-rate targets only for members who train by heart rate.
  const toG = list => list.map(x => {
    if (x.n) return repeat(x.n, () => toG(x.steps));
    const swim = s.type === "swim", zt = x.k ? paceTarget(x.k) : x.zone && hz && !swim ? {targetType: "HEART_RATE", targetValueLow: hz.z[x.zone - 1][0], targetValueHigh: hz.z[x.zone - 1][1]} : {};
    return step({intensity: x.int, description: x.txt, ex: x.ex, ...(x.reps ? {durationType: "REPS", durationValue: x.reps} : x.m ? {durationType: "DISTANCE", durationValue: x.m, durationValueType: "METER"}
      : x.sec ? {durationType: x.fixed ? "FIXED_REST" : "TIME", durationValue: x.sec} : {durationType: "OPEN"}), ...zt});
  });
  const forSwim = list => { list.forEach(x => { if (x.steps) forSwim(x.steps); else x.targetType = null; }); return list; };   // Garmin's swim steps carry no target
  // treadmill (Dec 8): each step's note carries the belt speed and incline, the numbers the app's treadmill card shows
  const tm = s.venue === "treadmill", belt = (k, plus, L) => {
    if (guess && (k === "E" || k === "L")) return /talk|conversational|walk/i.test(L) ? L : L + " · slow enough to talk, walk breaks are fine";
    if (!tm || guess) return L;
    const hill = !k && /hill/i.test(L), sp = k === "E" || k === "L" ? mph(P[k][1]) + "–" + mph(P[k][0]) : k && P[k] != null ? mph(P[k] + (off[k] || 0) + (plus || 0))
      : hill ? mph(P.T) : !k && /stride/i.test(L) ? mph(P.R) : null;
    return sp ? L + " · belt " + sp + " mph, " + (hill ? 6 : 1) + "%" : L;
  };
  if (s.type === "lift" && !s.cls){   // strength: one open step per exercise. The plain retry stays text only in case Garmin rejected an exercise identifier.
    const ex = simple === true && s.turn ? turnLines(s) : liftLines(s);
    if (!ex.length) return null;
    return {workoutName: String(s.title).slice(0, 80), description: ("Mileset · " + (s.why || "")).slice(0, 1024), sport: "STRENGTH_TRAINING", workoutProvider: "Mileset", workoutSourceId: "HYBRD",
      isSessionTransitionEnabled: false, poolLength: null, poolLengthUnit: null, segments: [{segmentOrder: 1, sport: "STRENGTH_TRAINING", poolLength: null, poolLengthUnit: null, steps: simple ? ex.map(t => step({intensity: "ACTIVE", description: t, durationType: "OPEN"})) : toG(watchSteps(s, 0))}]};
  }
  if (s.mi > 0 && !s.cls){   // a class (run club, strength class) is one timer, below
    const eSec = Array.isArray(P.E) ? (P.E[0] + P.E[1]) / 2 : 600;
    const list = simple ? steps0 : [];
    if (!simple) steps0.forEach((st, i) => {
      const L = String(st[0]), last = list[list.length - 1], mid = /^In the middle: ((\d+) × (\d+) min[^,]*, (\d+) min.*)$/i.exec(L);
      if (mid && last && last[1] > 0){   // a fartlek: the pick-ups sit in the middle of the run, not after it
        const side = (last[1] - mid[2] * (+mid[3] + +mid[4]) * 60 / eSec) / 2;
        if (side >= .4){ list.pop(); list.push([last[0], side, last[2]], [mid[1], null, null], ["Easy to finish", side, last[2]]); return; }
      }
      if (s.type === "race" && last && last[2] && !st[1] && !st[2]) list[list.length - 1] = [last[0] + " · " + L, last[1], last[2]];   // the race tip rides on the race step
      else list.push(st);
    });
    list.forEach((st, idx) => {
      const [label, mi, k, plus] = st, L = String(label), low = L.toLowerCase();
      const rw = !simple && mi > 0 && /^Repeat: run (\d+) min easy, walk (\d+) min/i.exec(L);
      if (rw){ const on = rw[1] * 60, off = rw[2] * 60; out.push(repeat(Math.max(2, Math.round(mi * eSec / (on + off))), () => [step({intensity: "INTERVAL", description: "Run " + rw[1] + " min easy", durationType: "TIME", durationValue: on, ...paceTarget(k || "E")}), step({intensity: "RECOVERY", description: "Walk " + rw[2] + " min", durationType: "TIME", durationValue: off})])); return; }
      const intensity = /^warm/.test(low) ? "WARMUP" : /^cool/.test(low) ? "COOLDOWN" : (k === "E" || k === "L") ? "ACTIVE" : "INTERVAL";
      // "6 × 800 m at interval pace, 400 m jog between" / "3 × 1 mi …" / "8 × 1 min quick / 1 min easy" / "8 × 15 s hill sprints"
      const rm = (simple ? /^(?:finish with )?(\d+) × (\d+(?:\.\d+)?)\s*(m|mi|min|s)\b/i : /^(?:finish with )?(\d+) × (\d+(?:\.\d+)?)\s*(km|m|mi|min|s)\b/i).exec(L);
      if (rm){
        const km = /km/i.test(rm[3]), n = +rm[1], v = +rm[2] * (km ? 1000 : 1), u = km ? "m" : rm[3].toLowerCase();   // Dec 21: "8 × 1 km" went over as one 8 km step
        const work = u === "m" ? {durationType: "DISTANCE", durationValue: v, durationValueType: "METER"} : u === "mi" ? {durationType: "DISTANCE", durationValue: Math.round(v * MI_M), durationValueType: "METER"} : {durationType: "TIME", durationValue: Math.round(v * (u === "min" ? 60 : 1))};
        const restTxt = (/,\s*(.+?) between/.exec(L) || !simple && /,\s*(\d+ (?:s|min) (?:rest|easy))\b/.exec(L) || /\/\s*(.+)$/.exec(L) || [])[1] || "";
        const restM = /(\d+)\s*m\b/.exec(restTxt), restT = dur(restTxt);
        const rest = restM ? {durationType: "DISTANCE", durationValue: +restM[1], durationValueType: "METER"} : restT || {durationType: "OPEN"};
        const tgt = /stride|sprint/.test(low) || !k ? {targetType: "OPEN"} : paceTarget(k, plus);
        out.push(repeat(n, () => [step({intensity: "INTERVAL", description: belt(k, plus, L), ...work, ...tgt}), step({intensity: "RECOVERY", description: restTxt ? restTxt : (/walk/.test(low) ? "Walk back" : "Recover, then press lap"), ...rest})]));
        return;
      }
      if (mi > 0) out.push(step({intensity, description: belt(k, plus, L), durationType: "DISTANCE", durationValue: Math.round(mi * MI_M), durationValueType: "METER", ...paceTarget(k, plus)}));
      else out.push(step({intensity, description: belt(k, plus, L), durationType: "OPEN"}));
    });
    return {workoutName: ((tm ? "Treadmill · " : "") + s.title).slice(0, 80), description: ((tm ? guess ? "Treadmill: set a belt speed that feels easy, 1% incline. " : "Treadmill: set the belt speed and incline in each step; no pace alerts indoors. " : "") + "Mileset · " + (s.why || "")).slice(0, 1024), sport: "RUNNING", workoutProvider: "Mileset", workoutSourceId: "HYBRD",
      isSessionTransitionEnabled: false, poolLength: null, poolLengthUnit: null, segments: [{segmentOrder: 1, sport: "RUNNING", poolLength: null, poolLengthUnit: null, steps: out}]};
  }
  // time-based sessions (rides, swims, cardio, walk-runs): one step with the plan's instructions
  const sport = s.type === "bike" ? "CYCLING" : s.type === "swim" ? "LAP_SWIMMING" : s.type === "easy" ? "RUNNING" : s.type === "lift" ? "STRENGTH_TRAINING" : "CARDIO_TRAINING";
  const text = (s.steps || []).map(x => Array.isArray(x) ? x[0] : x).join(" · ");
  const mins = s.min || (s.type === "race" ? 0 : sessionMinutes(plan, s));
  if (!mins) return null;
  const det = simple ? null : watchSteps(s, mins);
  const main = s.race ? step({intensity: "ACTIVE", description: text, durationType: "OPEN", ...(sport === "LAP_SWIMMING" ? {targetType: null} : {})}) : sport === "LAP_SWIMMING"
    ? (s.yd ? step({intensity: "ACTIVE", description: text, durationType: "DISTANCE", durationValue: Math.round(s.yd * 0.9144), durationValueType: "METER", targetType: null})
            : step({intensity: "ACTIVE", description: text, durationType: "TIME", durationValue: Math.min(59, mins) * 60, targetType: null}))
    : step({intensity: "ACTIVE", description: text, durationType: "TIME", durationValue: mins * 60});
  return {workoutName: String(s.title).slice(0, 80), description: ("Mileset · " + (s.why || "")).slice(0, 1024), sport, workoutProvider: "Mileset", workoutSourceId: "HYBRD",
    isSessionTransitionEnabled: false, poolLength: null, poolLengthUnit: null, segments: [{segmentOrder: 1, sport, poolLength: null, poolLengthUnit: null, steps: det ? (order = 0, sport === "LAP_SWIMMING" ? forSwim(toG(det)) : toG(det)) : [main]}]};
}

/* ---------- Apple Watch (Dec 21, Build 11): the same steps for Apple's Workout app ----------
   Built from the Garmin workout above so both watches say the same thing. The iPhone app hands it to WorkoutKit
   (ios/App/App/MilesetWatchPlugin.swift), which puts it at the top of the Workout app on the member's Apple Watch.
   {act, loc, name, warm, cool, blocks: [{n, steps: [step]}]}, step {work, name, sec | m (with mi or yd: say it in those) | nothing = open, hr | mps: [low, high]}.
   Apple has no rep counting, so a set of 5 is an open step called "Back squat · 5"; a lift's rests are open steps too. */
function appleWorkout(plan, s, offs, extra, date, units){
  const g = garminWorkout(plan, s, offs, extra, date, units); if (!g) return null;
  const act = {RUNNING: "running", CYCLING: "cycling", LAP_SWIMMING: "swimming", STRENGTH_TRAINING: "strength", CARDIO_TRAINING: s.type === "walk" ? "walking" : s.type === "hyrox" || s.type === "race" ? "mixed" : "hiit"}[g.sport];
  const det = s.type === "lift" ? watchSteps(s, 0) : null, names = {};   // a lift's short names: "Back squat · 5", not the whole line
  (det || []).forEach(x => (x.steps || [x]).forEach(y => { if (y.name) names[y.txt] = y.name; }));
  const nice = (x, inRep) => { const d = String(x.description || ""), HU = root.HU, tx = v => units === "metric" && HU ? HU.text(v, "metric") : v;
    if (names[d]) return tx(names[d]);
    let v = d.split(" · ")[0].replace(/\s*\([^)]*\)/g, ""); if (inRep) v = v.replace(/^(?:Finish with )?\d+ × /i, "").replace(/[,/].*$/, "").trim();
    return v.replace(/^./, c => c.toUpperCase()).slice(0, 60); };
  const one = (x, inRep) => { const d = String(x.description || ""), o = {work: !/REST|RECOVERY/.test(x.intensity) ? 1 : 0, name: nice(x, inRep)};
    if (x.durationType === "TIME" || x.durationType === "FIXED_REST") o.sec = x.durationValue; else if (x.durationType === "DISTANCE") o.m = x.durationValue;
    // the watch shows the step's own time or distance under its name, so the name doesn't say it again (or a different one)
    const cut = re => { const v = o.name.replace(re, " ").replace(/\s+/g, " ").replace(/ ,/g, ",").replace(/^[\s,:·]+|[\s,:·]+$/g, ""); if (v) o.name = v.replace(/^./, c => c.toUpperCase()); };
    if (o.sec) cut(new RegExp("(?:\\bfor )?\\b(?:\\d+–)?(?:" + o.sec + " s|" + o.sec / 60 + " min)\\b"));
    if (o.m && act === "swimming") cut(/\b\d+( (yd|m))?\b/);
    else if (o.m) cut(/\b\d+(\.\d+)? (mi|km)\b/);
    if (o.m && units !== "metric"){ if (act === "swimming") o.yd = Math.round(o.m / 0.9144 / 5) * 5; else if (!/\d ?(m|km)\b/.test(d.split(" · ")[0])) o.mi = Math.max(0.05, Math.round(o.m / 1609.344 * 20) / 20); }
    if (x.targetType === "HEART_RATE") o.hr = [x.targetValueLow, x.targetValueHigh]; else if (x.targetType === "PACE") o.mps = [Math.min(x.targetValueLow, x.targetValueHigh), Math.max(x.targetValueLow, x.targetValueHigh)];
    return o; };
  const st = g.segments[0].steps.slice(), out = {act, loc: act === "swimming" || s.venue === "treadmill" || act === "strength" || act === "mixed" || act === "hiit" ? "indoor" : "outdoor", name: g.workoutName, blocks: []};
  if (st.length > 1 && st[0].intensity === "WARMUP" && !st[0].steps) out.warm = one(st.shift());
  if (st.length > 1 && st[st.length - 1].intensity === "COOLDOWN" && !st[st.length - 1].steps) out.cool = one(st.pop());
  st.forEach(x => out.blocks.push(x.steps ? {n: x.repeatValue, steps: x.steps.map(y => one(y, true))} : {n: 1, steps: [one(x)]}));
  // Apple repeats the rest after the last set too. In a lift that's the walk to the next exercise, so it stays.
  return out;
}
/* The next 7 days for the Apple Watch, soonest first. What's done or skipped is left out, so finishing or moving a session takes it
   off the watch at the next sync. Apple allows 50 per app. */
function appleWeek(plan, acts, today, units, doneOf){
  const F = feedback(plan, acts, today), out = [];
  for (let d = 0; d < 7; d++){
    const date = addDays(today, d), day = dayOf(plan, date); if (!day) continue;
    const done = dayMatches(plan, acts, date);
    day.sessions.forEach((s, i) => { if (done[i] || s.skipped || (doneOf && doneOf(date, i))) return;
      const w = appleWorkout(plan, s, F.offs, F.extra[date + "-" + i], date, units); if (w) out.push({key: date + "-" + i, date, order: i, w}); });
  }
  return out.slice(0, 40);
}

/* ============ your own workout: swap a session for another one ============
   profile.custom = {"YYYY-MM-DD-i": session}: keyed by where the plan first put the session (its origin),
   applied before any day moves, so a changed workout travels with its day. Every session gets s.o (origin
   key). Anything that isn't a well-formed session is ignored, so a bad entry can never break a plan. */
const CUSTOM_TYPES = ["easy", "long", "workout", "lift", "bike", "swim", "cardio", "walk", "hyrox"];
const RUN_KEYS = ["E", "L", "I", "T", "R", "M", "H", "G"];
function cleanSession(c){
  if (!c || typeof c !== "object" || !CUSTOM_TYPES.includes(c.type)) return null;
  const title = String(c.title || "").trim().slice(0, 80); if (!title) return null;
  const steps = (Array.isArray(c.steps) ? c.steps : []).slice(0, 12).map(x => {
    const a = Array.isArray(x) ? x : [x], t = String(a[0] == null ? "" : a[0]).trim().slice(0, 140); if (!t) return null;
    const st = [t, a[1] > 0 && a[1] <= 60 ? +a[1] : null, RUN_KEYS.includes(a[2]) ? a[2] : null];
    if (a[3] && Math.abs(a[3]) <= 60) st.push(+a[3]);
    return st;
  }).filter(Boolean);
  if (!steps.length) return null;
  const run = c.type === "easy" || c.type === "long" || c.type === "workout";
  const mi = run && c.mi > 0 && c.mi <= 60 ? half(+c.mi) : 0, min = c.min > 0 && c.min <= 600 ? Math.round(+c.min) : 0;
  if (c.type !== "lift" && !mi && !min) return null;            // every session but strength needs a distance or a time
  const s = {type: c.type, title, mi, steps, why: String(c.why || "").trim().slice(0, 240) || "Your pick for this day.", custom: 1};
  if (min) s.min = min;
  if (run) s.k = RUN_KEYS.includes(c.k) ? c.k : c.type === "long" ? "L" : "E";
  if (c.type === "workout" && c.base) s.base = true;
  if (c.own) s.own = 1;                                          // written by the athlete: never graded against plan paces
  return s;
}
function weekTotals(w){
  w.miles = half(w.days.reduce((a, d) => a + d.sessions.reduce((b, s) => b + (s.skipped ? 0 : s.mi || 0), 0), 0));   // a skipped run stays on the card but is not in the week's miles
  if (w.hours != null) w.hours = Math.round(w.days.reduce((a, d) => a + d.sessions.reduce((b, s) => b + (s.skipped ? 0 : s.min || 0), 0), 0) / 6) / 10;
}
/* Pro plan features (Boss, Dec 21: "whatever you think should be apart of pro make it part of pro"). Each one asks
   isProFeature(p, name, week) and nothing else. Names: strengthProgression (liftProg), hyroxSims (race rehearsals in HYROX plans).
   FREE_FROM is the member's own status, set by the app and the Worker with setFree(freeSince(entitlement, today)) right before
   buildPlan, never read from the saved profile. null = everything on: charging is off (PAYWALL_ENABLED), or the member has Pro.
   Two things never change: a plan built before charging starts (PRO_FROM), and the weeks a lapsed member already had Pro for. */
const PRO_PLAN = ["strengthProgression", "hyroxSims"], PRO_FROM = "2027-01-01";
let FREE_FROM = null;
function setFree(d){ FREE_FROM = d || null; }
function freeSince(ent, today){   // the day Pro ended, "0000-01-01" for a member who never had it, null for no limits
  if (!ent || !ent.paywall || ent.active) return null;
  const d = [ent.expires_at, ent.referral_free_until].map(x => String(x || "").slice(0, 10)).filter(x => /^\d{4}-\d{2}-\d{2}$/.test(x)).sort().pop();
  return !d ? "0000-01-01" : d > today ? today : d;
}
function isProFeature(p, name, week){
  if (!FREE_FROM || !PRO_PLAN.includes(name) || !p || !/^\d{4}-\d{2}-\d{2}$/.test(p.built || "") || p.built < PRO_FROM) return true;
  return !!week && week <= FREE_FROM;   // the week Pro ended in stays as it was
}
/* NEW22 (Dec 21, Build 11): strength that progresses. Every planned lift (not the member's own) follows the plan's phases:
   Base/Foundation learns the moves (more reps, lighter), Build adds sets then load, Peak/Push lifts heaviest, lighter weeks
   and the taper drop a set at the same weight. Level (liftExp New/Some/Lots), equipment (liftGear gym/db/home) and session
   length (liftMin 30/45/60) shape it. Only the sets × reps and the exercise change; titles stay, so every rule that reads
   a lift's title (heavy legs, light) works as before. */
const LIFT_GEAR = {
  db: {"Back squat": "Goblet squat", "Front squat": "Goblet squat", "Romanian deadlift": "Dumbbell Romanian deadlift", "Trap-bar deadlift": "Dumbbell Romanian deadlift",
    "Bench press": "Dumbbell bench press", "Overhead press": "Dumbbell shoulder press", "Lat pulldown": "Single-arm row", "Lat pulldown or band row": "Band row",
    "Cable row": "Dumbbell row", "Leg press": "Goblet squat", "Pull-ups or lat pulldown": "Pull-ups or band pulldown"},
  home: {"Back squat": "Bulgarian split squat", "Front squat": "Bulgarian split squat", "Goblet squat": "Bodyweight squat", "Leg press": "Bodyweight squat",
    "Romanian deadlift": "Single-leg RDL", "Dumbbell Romanian deadlift": "Single-leg RDL", "Trap-bar deadlift": "Single-leg RDL", "Hip thrust": "Single-leg glute bridge",
    "Bench press": "Push-ups", "Dumbbell bench press": "Push-ups", "Incline dumbbell press": "Push-ups", "Overhead press": "Pike push-ups", "Dumbbell shoulder press": "Pike push-ups",
    "Pull-ups": "Inverted row", "Pull-ups or lat pulldown": "Inverted row", "Lat pulldown": "Inverted row", "Lat pulldown or band row": "Inverted row", "Dumbbell row": "Inverted row", "Single-arm row": "Inverted row",
    "Cable row": "Inverted row", "Calf raise": "Single-leg calf raise", "Lateral raise": "Pike push-ups", "Curls + triceps": "Dips", "Arms superset": "Dips"}};
const GEAR_DUP = {"Inverted row": "Band row", "Push-ups": "Incline push-ups", "Single-leg RDL": "Glute bridge", "Bodyweight squat": "Split squat", "Goblet squat": "Split squat",
  "Dumbbell Romanian deadlift": "Single-leg RDL", "Dumbbell row": "Band row", "Single-arm row": "Band row", "Pike push-ups": "Push-ups", "Single-leg glute bridge": "Glute bridge"};
const PER_SIDE = /^(Split squat|Bulgarian split squat|Single-leg RDL|Single-leg glute bridge|Single-leg calf raise|Single-arm row)$/;
const LIFT_MAIN = {New: [[2, 10], [3, 10], [3, 8], [3, 8]], Some: [[3, 10], [4, 8], [4, 6], [4, 5]], Lots: [[3, 10], [4, 8], [5, 5], [5, 3]]};
const LIFT_BODY = [[3, 10], [3, 12], [4, 12], [4, 15]];
const LIFT_CUE = ["Foundation block: learn the moves at a weight you could lift 3 more times.", "Build block: one more set than the foundation weeks, at a weight you could lift 2 more times.",
  "Strength block: heavier, fewer reps. Leave 1 to 2 reps in the tank.", "Peak block: your heaviest sets of the plan. Leave 1 to 2 reps in the tank and stop if form slips."];
const LIFT_CUE_BODY = ["Foundation block: slow and controlled, 3 seconds down.", "Build block: more reps, 3 seconds down.", "Strength block: more sets, pause 1 second at the bottom.", "Peak block: the most reps of the plan, still with clean form."];
const LIFT_EXTRA = {lower: "Suitcase carry 3 × 30 s / side", upper: "Face pull 3 × 15", full: "Farmer's carry 3 × 40 s", size: "Face pull 3 × 15", dura: "Single-leg calf raise 3 × 12 / leg"};
const NO_PROG = /jump|bound|hop|throw|slam|sprint|carry|hang|nordic|wall ball|sled|burpee|erg|farmer|sandbag/i;
function liftStage(weeks){   // 0-3 per week from its phase; a Build run splits in two
  const base = w => String(w.phase || "").split(" · ")[0], out = [];
  for (let i = 0; i < weeks.length; ){
    const b = base(weeks[i]); let j = i; while (j < weeks.length && base(weeks[j]) === b) j++;
    for (let k = i; k < j; k++) out[k] = /^(Base|Foundation)$/.test(b) ? 0 : b === "Build" ? (k - i < (j - i) / 2 ? 1 : 2) : /^(Peak|Push|Taper|Race week)$/.test(b) ? 3 : 1;
    i = j;
  }
  return out;
}
function liftProg(plan){
  if (!NEW22 || !plan || !plan.profile || !Array.isArray(plan.weeks)) return plan;
  const p = plan.profile, lvl = p.liftExp === "New" ? "New" : p.liftExp === "Lots" || p.liftExp === "Regular" ? "Lots" : "Some";
  const gear = LIFT_GEAR[p.liftGear] ? p.liftGear : "gym", len = [30, 45, 60].includes(+p.liftMin) ? +p.liftMin : 0, stage = liftStage(plan.weeks);
  plan.weeks.forEach((w, wi) => w.days.forEach(d => { d.sessions = d.sessions.map(s => {
    const flat = !isProFeature(p, "strengthProgression", w.start);   // Free: the same sets and reps all block, still for their equipment and time
    if (s.type !== "lift" || s.custom || s.cls || !/^(Strength|HYROX strength|Dryland strength)\b/.test(s.title || "") || !Array.isArray(s.steps)) return s;
    const st = flat ? 0 : stage[wi], light = /light/i.test(s.title) || /lighter|Taper|Race week/.test(w.phase || ""), kind = (Object.keys(LIFTS).find(k => LIFTS[k].title === s.title.replace(/ · light$/, "")) || "");
    let steps = s.steps.map(x => x[0]);
    if (len === 30) steps = steps.slice(0, 3); else if (len === 60 && LIFT_EXTRA[kind] && !steps.some(x => x.indexOf(LIFT_EXTRA[kind].split(" 3 ×")[0]) === 0)) steps = steps.concat(LIFT_EXTRA[kind]);
    let body = 0; const used = new Set();
    const gsw = n => { let g = (LIFT_GEAR[gear] || {})[n]; if (g && used.has(g)) g = GEAR_DUP[g] || g; if (g) used.add(g); return g; };
    steps.forEach(x => used.add(String(x).split(/ \d/)[0]));
    steps = steps.map(x => {
      let mx = /^(.+?) (\d+) × max\b(.*)$/.exec(x);
      if (mx && (LIFT_GEAR[gear] || {})[mx[1]]){ x = gsw(mx[1]) + " 3 × 10"; mx = null; }
      const m = /^(.+?) (\d+) × (\d+)( s)?( \/ (?:leg|arm|side))?$/.exec(x);
      if (mx) return mx[1] + " " + Math.max(2, (lvl === "New" ? 2 : 3) + (st >= 1 ? 1 : 0) - (light ? 1 : 0)) + " × max" + mx[3];
      if (!m || NO_PROG.test(m[1])) return x;
      let name = m[1], reps = +m[3], side = m[5] || "";
      const sw = (LIFT_GEAR[gear] || {})[name] ? gsw(name) : null; if (sw){ name = sw; side = PER_SIDE.test(sw) ? (sw === "Single-arm row" ? " / arm" : " / leg") : ""; }
      const own = gear === "home" && /^(Push-ups|Pike push-ups|Inverted row|Bodyweight squat|Dips|Bulgarian split squat|Single-leg RDL|Single-leg glute bridge|Single-leg calf raise)$/.test(name);
      let sets, r;
      if (flat && !own) return name + " " + Math.min(lvl === "New" ? 3 : 9, +m[2]) + " × " + reps + (m[4] || "") + side;
      if (m[4]){ sets = lvl === "New" ? 2 + (st >= 1 ? 1 : 0) : 3; r = Math.min(60, reps + (lvl === "New" ? 5 : 10) * st); return name + " " + Math.max(2, sets - (light ? 1 : 0)) + " × " + r + " s" + side; }
      if (own){ body++; [sets, r] = LIFT_BODY[st]; if (/calf/i.test(name)) r = [15, 15, 20, 20][st]; else if (side) r = Math.max(8, r - 2); if (lvl === "New"){ sets = [2, 3, 3, 3][st]; r = Math.min(r, 12); } }
      else if (reps <= 8 && !side) [sets, r] = LIFT_MAIN[lvl][st];
      else { sets = lvl === "New" ? [2, 3, 3, 3][st] : [3, 3, 4, 3][st]; r = (reps >= 15 ? [15, 15, 12, 12] : reps >= 12 ? [15, 12, 12, 10] : reps >= 10 ? [12, 10, 10, 8] : [10, 8, 8, 6])[st]; }
      return name + " " + Math.max(2, sets - (light ? 1 : 0)) + " × " + r + side;
    });
    const cue = light ? "Lighter week: one set less at the same weight, so you recover." : (body * 2 > steps.length ? LIFT_CUE_BODY : LIFT_CUE)[st];
    const out = {...s, steps: steps.map(x => [x, null, null]), why: flat ? s.why : cue + " " + String(s.why || "").replace(/^(Foundation|Build|Strength|Peak) block:[^.]*\.( [^.]*\.)? |^Lighter week:[^.]*\. /, "")};
    if (len){ out.min = len; out.title = out.title.replace(/· \d+ min\b/, "· " + len + " min"); }
    return out;
  }); }));
  return plan;
}
function applyCustom(plan){
  const cu = plan.profile.custom && typeof plan.profile.custom === "object" && !Array.isArray(plan.profile.custom) ? plan.profile.custom : null;
  plan.weeks.forEach(w => {
    let changed = false;
    w.days.forEach(d => { d.sessions = d.sessions.map((s, i) => {
      const o = d.date + "-" + i, c = cu && s.type !== "race" ? cleanSession(cu[o]) : null;
      if (c){ changed = true; return {...c, o, was: s.title, wasType: s.type, wasSteps: s.steps.map(x => x[0]), ...(isHardEased(c) ? {had: s} : {})}; }   // had: the food keeps the planned day's level (fuel)
      return {...s, o};
    }); });
    if (changed) weekTotals(w);
  });
  return plan;
}

/* ============ moving a day (life happens) ============
   profile.swaps = [[dateA, dateB], ...]: the two days trade their sessions, in order. Days in the same
   plan week, or in the week next to it (a missed Sunday long run can move to Monday); each week's
   miles/hours are re-added afterwards. Applied inside buildPlan, so the app, the server's reminders and
   the Garmin calendar all see the same week. */
/* Skip a workout (Dec 10, member feedback: a member could skip strength but not a run). profile.skips is a list of "date-i" keys,
   the same keys as done[], read AFTER moves so "Tuesday's run" stays the one on that day. A skipped session stays on the day
   (flagged skipped, so the week's history is honest) but is not overdue, not in the week's miles, not on the watch and not in the
   day's food target. Nothing is added in its place. */
function skipKeys(profile){ const a = profile && Array.isArray(profile.skips) ? profile.skips : []; return new Set(a.filter(k => typeof k === "string" && /^\d{4}-\d{2}-\d{2}-\d{1,2}$/.test(k))); }
function applySkips(plan){
  const ks = skipKeys(plan.profile); if (!ks.size) return plan;
  plan.weeks.forEach(w => { let ch = false; w.days.forEach(d => d.sessions.forEach((s, i) => { if (ks.has(d.date + "-" + i) && s.type !== "race"){ s.skipped = 1; ch = true; } })); if (ch) weekTotals(w); });
  return plan;
}
/* ============ swapping two whole weeks (Dec 23, 2026, Build 13) ============
   A busy week trades places with an easier one. Stored in the same list as moved days, in order, as [mondayA, mondayB, "w"]: every
   weekday trades with the same weekday of the other week, and "lighter" goes with the workouts. A profile without such an entry
   builds exactly the plan it had, and an app too old to know it leaves the entry alone.
   weekSwapCheck says whether two weeks can trade: {no: why not} or {warn: a caution, or ""}. Race and taper weeks, weeks with a race
   or time off, and weeks that have started stay put; so does any trade that makes a jump the plan didn't have. */
const WEEK_SWAP_MAX = 2, isWeekSwap = x => Array.isArray(x) && x.length === 3 && x[2] === "w" && typeof x[0] === "string" && typeof x[1] === "string";
const weekFixed = w => /^(Taper|Race)/.test(w.phase || "") || w.days.some(d => d.sessions.some(s => s.type === "race"));
const LIGHTER = " · lighter";
function tradeWeeks(plan, a, b){
  const i = weekIdx(plan, a), j = weekIdx(plan, b), u = plan.weeks[i], v = plan.weeks[j];
  if (!u || !v || i === j || Math.abs(i - j) > WEEK_SWAP_MAX || u.days[0].date !== a || v.days[0].date !== b || weekFixed(u) || weekFixed(v)) return false;
  u.days.forEach((d, k) => { const t = d.sessions; d.sessions = v.days[k].sessions; v.days[k].sessions = t; });
  const lu = (u.phase || "").endsWith(LIGHTER), lv = (v.phase || "").endsWith(LIGHTER), ph = (w, on) => { w.phase = (w.phase || "").replace(LIGHTER, "") + (on ? LIGHTER : ""); };
  if (lu !== lv){ ph(u, lv); ph(v, lu); }
  weekTotals(u); weekTotals(v); return true;
}
function weekOpen(w, today){ return !!w && w.days[0].date >= today && !weekFixed(w) && !w.days.some(d => d.pre || d.preJoin || d.paused || d.sessions.some(s => s.hurt || s.ezOff)); }
function weekSwapCheck(plan, a, b, today){
  const i = weekIdx(plan, a), j = weekIdx(plan, b), u = plan.weeks[i], v = plan.weeks[j];
  if (!u || !v || i === j) return {no: "Pick two different weeks."};
  if (Math.abs(i - j) > WEEK_SWAP_MAX) return {no: "Pick weeks next to each other, or with one week between."};
  if (!weekOpen(u, today) || !weekOpen(v, today)) return {no: "One of these weeks has to stay where it is."};
  const next = {...plan, weeks: plan.weeks.map(w => ({...w, days: w.days.map(d => ({...d}))}))};
  if (!tradeWeeks(next, u.days[0].date, v.days[0].date)) return {no: "One of these weeks has to stay where it is."};
  const look = pl => {
    const m = pl.weeks.map(w => w.days.reduce((t, d) => t + d.sessions.reduce((n, s) => n + (s.type === "race" ? 0 : sessionMinutes(pl, s) || 0), 0), 0));
    const l = pl.weeks.map(w => Math.max(0, ...w.days.flatMap(d => d.sessions.filter(s => s.type === "long").map(s => s.mi || 0)))), light = pl.weeks.map(w => /lighter/.test(w.phase || ""));
    let jumps = 0, row = 0, top = 0;
    pl.weeks.forEach((w, k) => { row = light[k] || weekFixed(w) ? 0 : row + 1; if (k >= Math.min(i, j) - 6 && k <= Math.max(i, j) + 6) top = Math.max(top, row);
      if (!k || weekFixed(w)) return; const was = light[k - 1] && k > 1 ? Math.max(m[k - 1], m[k - 2]) : m[k - 1], lw = Math.max(...l.slice(Math.max(0, k - 4), k));
      if (m[k] > Math.max(was * 1.3, was + 60) + 1) jumps++;                  // the same rule as planCheck
      if (lw > 0 && l[k] > Math.max(lw * 1.25, lw + 2) + .01) jumps++; });
    return {jumps, top}; };
  const x = look(plan), y = look(next);
  if (y.jumps > x.jumps) return {no: "That would jump your training up too fast. Try the week next to it."};
  return {warn: y.top > x.top + 1 ? "That makes " + y.top + " weeks in a row without an easier one. Keep the easy days easy." : "", weeks: [next.weeks[i], next.weeks[j]]};
}
/* the new profile with the trade in it: added and skipped workouts go with their week. The same trade twice in a row takes it back. */
function swapWeeks(p, a, b){
  const sw = Array.isArray(p.swaps) ? p.swaps.slice() : [], l = sw[sw.length - 1], q = {...p}, off = daysBetween(a, b);
  if (isWeekSwap(l) && ((l[0] === a && l[1] === b) || (l[0] === b && l[1] === a))) sw.pop(); else sw.push([a, b, "w"]);
  const to = d => d >= a && d <= addDays(a, 6) ? addDays(d, off) : d >= b && d <= addDays(b, 6) ? addDays(d, -off) : d;
  if (sw.length) q.swaps = sw; else delete q.swaps;
  if (Array.isArray(p.adds)) q.adds = p.adds.map(x => x && typeof x.date === "string" ? {...x, date: to(x.date)} : x);
  if (Array.isArray(p.skips)) q.skips = p.skips.map(k => typeof k === "string" ? to(k.slice(0, 10)) + k.slice(10) : k).sort();
  return q;
}
/* ============ moving one workout of a day (Dec 30, 2026, members' requests, Build 13) ============
   A day with a run and strength can give up just one of them. Stored in the same list, in order, as [from, to, "s", o, type]: o is the
   workout's own key (applyCustom puts it on every planned session) and type its planned kind, so it finds the workout wherever it is and
   does nothing if the plan there is another one by now. It goes last on its new day, so what that day already had keeps its place.
   A profile without such an entry builds exactly the plan it had, and an app too old to know it leaves the entry alone. */
const isOneMove = x => Array.isArray(x) && x.length === 5 && x[2] === "s" && [0, 1, 3, 4].every(k => typeof x[k] === "string");
function moveOne(plan, x){
  const wa = weekIdx(plan, x[0]), wb = weekIdx(plan, x[1]), w = plan.weeks[wa], w2 = plan.weeks[wb]; if (!w || !w2 || Math.abs(wa - wb) > 1 || x[0] === x[1]) return false;
  const f = w.days[dow(x[0])], t = w2.days[dow(x[1])]; if (!f || !t || f.date !== x[0] || t.date !== x[1]) return false;
  const i = f.sessions.findIndex(s => s.o === x[3] && (s.wasType || s.type) === x[4]); if (i < 0 || f.sessions[i].type === "race" || t.sessions.some(s => s.type === "race") || t.sessions.length >= 4) return false;
  const s = f.sessions[i]; f.sessions = f.sessions.filter((q, k) => k !== i); t.sessions = t.sessions.concat([{...s, mvd: x[0]}]);
  weekTotals(w); if (wa !== wb) weekTotals(w2); return true;
}
/* a copy of the plan with one move made on it, to look at before anything is saved. null: that move can't be made */
function planWith(plan, x){
  const next = {...plan, weeks: plan.weeks.map(w => ({...w, days: w.days.map(d => ({...d}))}))};
  if (isOneMove(x)) return moveOne(next, x) ? next : null;
  const a = dayOf(next, x[0]), b = dayOf(next, x[1]); if (!a || !b) return null; const t = a.sessions; a.sessions = b.sessions; b.sessions = t; return next;
}
/* "I did it on another day" (same requests: done early, or a day late). For a workout that was done, the planned workouts of its kind
   on other days within a week that it could be: open, not skipped, and at least 60% of the planned time was done. Each comes with the
   move that puts the plan on the day it was really done: the whole day when the two just trade, else only that workout. The done
   workout itself is never changed. open(date, i): nothing done or skipped there; free(date): that day's own workouts are all open. */
function countFor(plan, acts, x, today, open, free){
  const D = x.date, day = dayOf(plan, D); if (!day || day.paused || day.pre || day.preJoin || D > today || daysBetween(D, today) > 7 || day.sessions.some(s => s.type === "race")) return [];
  const m = dayMatches(plan, acts, D), at = Object.keys(m).find(i => m[i] && m[i].id === x.id), own = at == null || m[at].sub ? null : day.sessions[at], out = [];   // sub: it only stood in for that day's own workout
  if (own && day.sessions.length > 1) return [];
  const off = s => Math.abs((x.minutes || 0) - sessionMinutes(plan, s));
  for (let k = -6; k <= 6; k++){
    const P = addDays(D, k), d = k && dayOf(plan, P); if (!d || d.paused || d.pre || d.preJoin || Math.abs(weekIdx(plan, P) - weekIdx(plan, D)) > 1 || P < (plan.profile.built || "")) continue;
    d.sessions.forEach((s, i) => {
      if (s.type === "race" || s.skipped || s.cls || s.added || !s.o || !open(P, i) || !(x.minutes >= sessionMinutes(plan, s) * .6)) return;
      if (own && !(d.sessions.length === 1 && off(s) < off(own) * .5)) return;   // it already counts for its own day: only a clearly better fit is offered
      const trade = d.sessions.length === 1 && day.sessions.length > 0 && P > D && P >= today && (own || free(D)) && !day.sessions.some(q => q.cls || q.added);
      const mv = trade ? [P, D] : [P, D, "s", s.o, s.wasType || s.type], next = planWith(plan, mv); if (!next) return;
      const nm = dayMatches(next, acts, D), j = dayOf(next, D).sessions.findIndex(q => q.o === s.o);
      if (!nm[j] || nm[j].id !== x.id || nm[j].sub) return;
      if (!trade && Object.keys(m).some(q => q !== at && !nm[q])) return;
      out.push({date: P, i, s, mv, trade, next});
    });
  }
  return out.sort((a, b) => Math.abs(daysBetween(D, a.date)) - Math.abs(daysBetween(D, b.date)) || off(a.s) - off(b.s)).slice(0, 3);
}
function applySwaps(plan){
  const sw = Array.isArray(plan.profile.swaps) ? plan.profile.swaps : [], touched = new Set();
  sw.forEach(x => {
    if (isWeekSwap(x)){ tradeWeeks(plan, x[0], x[1]); return; }
    if (isOneMove(x)){ moveOne(plan, x); return; }
    if (!Array.isArray(x) || x.length !== 2) return;
    const [a, b] = x; if (typeof a !== "string" || typeof b !== "string" || a === b) return;
    const wa = weekIdx(plan, a), wb = weekIdx(plan, b), w = plan.weeks[wa], w2 = plan.weeks[wb];
    if (!w || !w2 || Math.abs(wa - wb) > 1) return;
    const da = w.days[dow(a)], db = w2.days[dow(b)];
    if (!da || !db || da.date !== a || db.date !== b) return;
    const t = da.sessions; da.sessions = db.sessions; db.sessions = t;
    if (wa !== wb){ touched.add(wa); touched.add(wb); }
  });
  touched.forEach(i => weekTotals(plan.weeks[i]));
  return plan;
}
/* ============ added workouts (coach "add" action) ============
   profile.adds = [{id?, date: "YYYY-MM-DD", kind (or type), title, mi, min?}, ...]: extra workouts added on a day (the app
   saves this short form and makeAddSession rebuilds the steps; an id lets Undo take out exactly that one later)
   without removing what is already planned there. Applied after swaps/busy/events so the workout lands on the exact
   date the member asked for, and appended to d.sessions so existing "date-i" check-offs and keys stay put. */
const ADDS_MAX = 60;
function makeAddSession(c){
  if (!c || typeof c !== "object") return null;
  const kind = CUSTOM_TYPES.includes(c.kind) ? c.kind : CUSTOM_TYPES.includes(c.type) ? c.type : null;
  if (!kind) return null;
  if (Array.isArray(c.steps) && c.steps.length){
    const s = cleanSession({...c, type: kind});
    return s ? {...s, added: 1} : null;
  }
  const rawT = String(c.title || "").trim().slice(0, 80);
  const run = kind === "easy" || kind === "long" || kind === "workout";
  const mi = run && c.mi > 0 && c.mi <= 60 ? half(+c.mi) : 0;
  const min = c.min > 0 && c.min <= 600 ? Math.round(+c.min) : 0;
  let spec = null;
  if (kind === "lift"){
    const low = (rawT + " " + String(c.group || "")).toLowerCase();
    const lk = /upper|chest|back|arm|shoulder/.test(low) ? (/size/.test(low) ? "size" : "upper")
      : /lower|leg|squat|glute/.test(low) ? (/dura|run/.test(low) ? "dura" : "lower")
      : /easy|light|dumbbell/.test(low) ? "easyA" : "full";
    const L = LIFTS[lk], keep = rawT && !/^(extra )?(strength|lift|lifting|weight)( session| workout)?$/i.test(rawT);
    spec = {type: "lift", title: keep ? rawT : L.title, mi: 0, min: min || 45, steps: L.steps.map(x => [x, null, null]),
      why: "Added by you. Strength keeps you durable and holds on to muscle while training volume climbs."};
  } else if (kind === "easy"){
    const m = mi || (min ? 0 : 3);
    spec = {type: "easy", title: m ? "Easy run · " + m + " mi" : "Easy run · " + min + " min", mi: m, ...(min ? {min} : {}), k: "E",
      steps: [["Easy, you should be able to talk", m || null, "E"]],
      why: "Added by you. Easy miles build your base without adding fatigue."};
  } else if (kind === "long"){
    const m = mi || (min ? 0 : 8);
    spec = {type: "long", title: m ? "Long run · " + m + " mi" : "Long run · " + min + " min", mi: m, ...(min ? {min} : {}), k: "L",
      steps: [["Easy, conversational the whole way", m || null, "L"]],
      why: "Added by you. Builds the aerobic engine and leg durability."};
  } else if (kind === "workout"){
    const low = rawT.toLowerCase(), m = mi || (min ? 0 : 4);
    if (/hill/.test(low)){
      spec = {type: "workout", base: true, title: m ? "Hill sprints · " + m + " mi" : "Hill sprints · " + min + " min", mi: m, ...(min ? {min} : {}), k: "E",
        steps: [[m ? "Easy " + m + " mi" : "Easy " + Math.max(15, min - 10) + " min", m || null, "E"], ["8 × 15 s hill sprints, walk back down", null, null]],
        why: "Added by you. Short hills build strength and running form."};
    } else if (/fartlek/.test(low)){
      const wu = m >= 3 ? 1 : 0, cd = m >= 4 ? 1 : 0, work = m ? Math.max(1, half(m - wu - cd)) : null;
      spec = {type: "workout", base: true, title: m ? "Fartlek · " + m + " mi" : "Fartlek · " + min + " min", mi: m, ...(min ? {min} : {}), k: "I",
        steps: (wu ? [["Warm up 1 mi easy", 1, "E"]] : []).concat([["8 × 1 min quick / 1 min easy", work, "I"]], cd ? [["Easy to finish", Math.max(1, half(m - wu - work)), "E"]] : []),
        why: "Added by you. Short, fast efforts build speed and running economy."};
    } else {
      const k = /interval|400|800|1k|track|speed|repeat/.test(low) ? "I" : /marathon/.test(low) ? "M" : /half/.test(low) ? "H" : "T";
      const nm = k === "I" ? "Intervals" : k === "M" ? "Marathon-pace run" : k === "H" ? "Half-pace run" : "Tempo";
      if (m){
        const wu = m >= 3.5 ? 1 : 0, cd = m >= 4 ? 1 : 0, wk = Math.max(1, half(m - wu - cd));
        spec = {type: "workout", title: nm + " · " + m + " mi", mi: m, ...(min ? {min} : {}), k,
          steps: (wu ? [["Warm up 1 mi easy", 1, "E"]] : []).concat([[wk + " mi at " + PNAME[k], wk, k]], cd ? [["Cool down " + half(m - wu - wk) + " mi easy", half(m - wu - wk), "E"]] : []),
          why: WHY_K(k)};
      } else {
        spec = {type: "workout", title: nm + " · " + min + " min", mi: 0, min, k,
          steps: [["Warm up 10 min easy", null, "E"], [Math.max(10, min - 15) + " min at " + PNAME[k], null, k], ["Cool down 5 min easy", null, "E"]],
          why: WHY_K(k)};
      }
    }
  } else if (kind === "bike"){
    const m = min || 45;
    spec = {type: "bike", title: "Easy ride · " + m + " min", min: m,
      steps: [["Easy spin for " + m + " min, you should be able to talk", null, null]],
      why: "Added by you. Easy aerobic work without the impact of running."};
  } else if (kind === "swim"){
    const m = min || 30;
    spec = {type: "swim", title: "Easy swim · " + m + " min", min: m,
      steps: [["Easy continuous swimming for " + m + " min, rest at the wall when you need it", null, null]],
      why: "Added by you. Easy aerobic work with no impact."};
  } else if (kind === "walk"){
    const m = min || 30;
    spec = {type: "walk", title: "Brisk walk · " + m + " min", min: m,
      steps: [["Brisk walk for " + m + " min", null, null]],
      why: "Added by you. Keeps you moving without adding strain."};
  } else if (kind === "cardio"){
    const m = min || 25;
    spec = {type: "cardio", title: "Circuit · " + m + " min", min: m,
      steps: [["Warm up: 5 min easy", null, null], ["Main circuit: steady effort for " + Math.max(10, m - 10) + " min", null, null], ["Cool down: 5 min easy", null, null]],
      why: "Added by you. Short circuits build fitness fast."};
  } else if (kind === "hyrox"){
    const m = min || 45;
    spec = {type: "hyrox", title: "HYROX session · " + m + " min", min: m,
      steps: [["Warm up: 10 min easy", null, null], ["4 rounds: 1 km run + station work (sled, wall balls, row or ski)", null, null], ["Cool down: 5 min easy", null, null]],
      why: "Added by you. Builds race-specific work capacity."};
  }
  const s = spec ? cleanSession(spec) : null;
  return s ? {...s, added: 1} : null;
}
function cleanAdds(list){
  return (Array.isArray(list) ? list : []).filter(x => x && typeof x === "object" && okDate(x.date)).slice(-ADDS_MAX)
    .map(x => { const s = makeAddSession(x); return s ? {date: x.date, s: typeof x.id === "string" && x.id.length <= 24 ? {...s, aid: x.id} : s} : null; }).filter(Boolean);
}
function applyAdds(plan){
  const adds = cleanAdds(plan.profile && plan.profile.adds); if (!adds.length) return plan;
  const by = {}; adds.forEach(x => { (by[x.date] = by[x.date] || []).push(x.s); });
  plan.weeks.forEach(w => {
    let changed = false;
    w.days.forEach(d => {
      const list = by[d.date];
      if (!list || !list.length || d.sessions.some(s => s.type === "race")) return;
      list.forEach(s => { if (d.sessions.length < 4){ d.sessions.push({...s, steps: s.steps.map(st => st.slice()), added: 1}); changed = true; } });
    });
    if (changed) weekTotals(w);
  });
  return plan;
}
/* ============ pausing the plan (sick, hurt, traveling, life) ============
   profile.pauses = [{from: "YYYY-MM-DD", to: "YYYY-MM-DD", why?, open?}, ...] (to = the last paused day).
   Paused days become rest days (d.paused); a race day is never touched. Nothing missed is put back afterwards: the days
   after a pause ease back in instead (HP.rampOf), and the full plan picks up where it would have been.
   Time off (Dec 10, 2026): a reason (why: sick, injured, surgery, travel, other), up to 13 weeks with an end date, or
   open ("until I'm back": open: 1, no `to` stored; it runs OPEN_MAX days at most until the member ends it). The ramp back
   is 2 days after 1 day away, 3 days after 2 days, 7 days after 3-6 days, and 14 days after a week or more; the first day
   back starts lower the longer the time off (85% after 1 day, 80% after 2-3 days, down to 40% after a month or more),
   injury and surgery a step lower, travel a step higher, and every day climbs toward the full plan. Every run is easy during
   the ramp; other sessions keep their shape with an "easier" note. The member's own changed workouts (custom) are left as
   they picked them. Applied after the day moves inside buildPlan, so the app, the server's reminders and the Garmin
   calendar all see the same days.
   Older entries ({from, to}, up to 14 days) still read: a few days off gives the same 7-day ramp, starting at 70%.
   Gap radar Nov 27, 2026: Runna reviewers ask for a pause / report-injury option. No medical advice here. */
const PAUSE_MAX = 91, OPEN_MAX = 120, BACK_DAYS = 7, PAUSE_WHY = ["sick", "injured", "surgery", "travel", "other"];
const ISO_D = /^\d{4}-\d{2}-\d{2}$/;
function cleanPauses(list){
  return (Array.isArray(list) ? list : []).filter(x => x && typeof x.from === "string" && ISO_D.test(x.from)
    && (x.open ? true : typeof x.to === "string" && ISO_D.test(x.to) && x.to >= x.from && daysBetween(x.from, x.to) < PAUSE_MAX)).slice(-12)
    .map(x => { const o = {from: x.from, to: x.open ? addDays(x.from, OPEN_MAX - 1) : x.to}; if (x.open) o.open = 1; if (PAUSE_WHY.includes(x.why)) o.why = x.why; return o; });
}
/* how the days after a pause ease back in: {days, f0, out}. f0 = the first day's share of the planned miles. */
function rampOf(p){
  const out = daysBetween(p.from, p.to) + 1;
  let f0 = out < 2 ? .85 : out < 4 ? .8 : out < 7 ? .7 : out < 14 ? .6 : out < 28 ? .5 : .4;
  if (p.why === "injured" || p.why === "surgery") f0 -= .1; else if (p.why === "travel") f0 += .1;
  const days = out === 1 ? 2 : out === 2 ? 3 : out < 7 ? BACK_DAYS : 14;
  return {days, f0: Math.round(Math.max(.3, Math.min(.85, f0)) * 100) / 100, out};
}
const rampShare = (p, date) => { const r = rampOf(p), k = daysBetween(addDays(p.to, 1), date); return k < 0 || k >= r.days ? 1 : Math.round((r.f0 + (1 - r.f0) * k / r.days) * 100) / 100; };
const pauseOn = (plan, date) => cleanPauses(plan.profile && plan.profile.pauses).find(x => date >= x.from && date <= x.to) || null;
const backFrom = (plan, date) => cleanPauses(plan.profile && plan.profile.pauses).filter(x => date > x.to && date <= addDays(x.to, rampOf(x).days)).sort((a, b) => b.to.localeCompare(a.to))[0] || null;
/* the pause on `date`, or the next one after it (an upcoming trip), for the time-off sheet */
const pauseNext = (plan, date) => cleanPauses(plan.profile && plan.profile.pauses).filter(x => x.to >= date).sort((a, b) => a.from.localeCompare(b.from))[0] || null;
/* ============ week view: one colour per kind of session, one state per session (Dec 10, 2026) ============
   sessCat: easy | tempo (any hard run: tempo, intervals, hills) | long | strength | cross (ride, swim, circuit, walk,
   HYROX) | race. dayBlocks(plan, date, doneArr, today) gives the blocks under that date in the 7-day row:
     done     checked off or matched by a synced workout (doneArr[i] truthy)
     planned  today or later, not done yet
     missed   a past day's session that wasn't done, skipped or paused, from the plan's build day on
     instead  a past day's session that wasn't done while another workout was (inst, from insteadOf)
     skipped  the member skipped it (profile.skips): a choice, not a miss
     away     one block for a time-off day (d.paused), with the reason when there is one
   Days before Day 1 and rest days have no blocks. Past days from before the plan was built read as "none" (no claim). */
const WK_CATS = ["easy", "tempo", "long", "strength", "cross", "race"];
function sessCat(s){
  if (!s) return null;
  if (s.type === "race") return "race";
  if (s.type === "long" || s.long) return "long";
  if (s.type === "workout") return "tempo";
  if (s.type === "easy") return "easy";
  if (s.type === "lift") return "strength";
  return "cross";
}
function dayBlocks(plan, date, doneArr, today, inst){
  const d = plan && dayOf(plan, date); if (!d || d.pre) return [];
  if (d.paused){ const pz = pauseOn(plan, date); return [{cat: "away", state: "away", why: pz && pz.why || null}]; }
  if (d.busy && !d.sessions.length) return [{cat: "busy", state: "busy"}];   // a busy day whose sessions all moved: one block (not a rest day)
  const built = (plan.profile && plan.profile.built) || "", dn = doneArr || [];
  return d.sessions.map((s, i) => ({cat: sessCat(s), state: dn[i] ? "done" : s.skipped ? "skipped" : date >= today ? "planned" : date < built ? "none" : inst && inst[i] ? "instead" : "missed", back: s.back ? 1 : 0}));
}
function easeBack(s, back, f, note){
  if (s.type === "race" || s.custom) return s;
  const why = note || "Easing back in after your time off: easier and shorter than planned. The full plan picks up again " + fmtD(addDays(back.to, rampOf(back).days + 1)) + ".";
  if ((s.type === "easy" || s.type === "long" || s.type === "workout") && s.mi > 0){
    const long = s.type === "long", mi = Math.min(s.mi, Math.max(1, half(s.mi * f * (s.type === "workout" ? .85 : 1)))), k = long ? "L" : "E";
    const n = {type: long ? "long" : "easy", title: (long ? "Easy long run · " : "Easy run · ") + mi + " mi", mi, k, steps: [["Easy, you should be able to talk", mi, k]], why, back: 1, was: s.title, o: s.o};
    if (s.min) n.min = Math.max(10, Math.round(s.min * mi / s.mi));
    if (s.long) n.long = true;
    return n;
  }
  const tip = String((ADJ[1] && ADJ[1][s.type]) || "Keep it all easy and cut it by about a third.").replace(/^Easier today: /, "");
  return {...s, back: 1, why: why + " " + tip.charAt(0).toUpperCase() + tip.slice(1)};
}
/* Pick your start day (Dec 3, Matthew: "Build it"): a visitor can claim a Founding spot now and choose when Day 1 is
   (tomorrow, next Monday, Jan 1). p.startOn holds that date. Week 1 is the week it falls in (the app sets p.start to its
   Monday), and every day before it is empty and marked pre, so nothing before it reads as missed or gets a reminder.
   No startOn: the plan is exactly as before. */
const startOnOf = p => p && /^\d{4}-\d{2}-\d{2}$/.test(p.startOn || "") ? p.startOn : null;
const preStart = (plan, date) => { const so = startOnOf(plan && plan.profile); return !!so && date < so; };
function applyStart(plan){
  const so = startOnOf(plan.profile); if (!so) return plan;
  plan.weeks.forEach(w => { if (w.start > so) return; let changed = false;
    w.days.forEach(d => { if (d.date >= so) return; d.pre = 1; if (d.sessions.length){ d.sessions = []; changed = true; } });
    if (changed) weekTotals(w); });
  return plan;
}

/* Base weeks before a far-off race (Dec 11, 2026). A race more than 24 weeks after the member's start day used to move the
   plan's start to 24 weeks before the race, so everything before it was empty: a member who signed up Dec 7 for a Sep 1
   marathon saw "Your plan starts Monday, Mar 22" and nothing to do for 15 weeks. Now those weeks are filled from the start
   day with base weeks: a copy of the race plan's first (base) week, easy and long runs climbing gently (up to +10% by the
   handoff) with every 4th week lighter, lifts and the rest as in that week. The race plan itself is unchanged.
   Only plans whose race block had not started by GAP_FROM get them, and days before GAP_FROM stay empty (marked pre), so no
   past day reads as missed and nobody already on their race block sees their history change. */
const GAP_FROM = "2026-12-11";
const GAP_MI_RE = /· (\d+(?:\.\d+)?) mi$/;
function gapSession(s, date, k, f){
  const c = JSON.parse(JSON.stringify(s)); if (c.o) c.o = date + "-" + k;
  if (f !== 1 && (c.type === "easy" || c.type === "long") && c.mi > 0 && GAP_MI_RE.test(c.title || "") && Array.isArray(c.steps) && c.steps[0] && c.steps[0][1] === c.mi){
    const mi = Math.max(1.5, half(c.mi * f));
    if (c.min) c.min = Math.max(10, Math.round(c.min * mi / c.mi));
    c.title = c.title.replace(GAP_MI_RE, "· " + mi + " mi"); c.steps[0][1] = mi; c.mi = mi;
  }
  return c;
}
/* ============ Varied race plans (prototype, Jan 2, 2027; p.vary only) ============
   Each session keeps its day, length, distance and job. Only what is inside it changes: three different sets in a block, a simpler one in the
   lighter week, and the next block brings the same three back a step bigger. Members past beginner only get the harder ones. */
const vFill = (T, on, off, max, edge) => { let n = Math.max(2, Math.min(max, Math.floor((T - edge + off) / (on + off)))); const left = T - n * on - (n - 1) * off; return [n, left]; };
const vRide = (T, on, off, max, say, easy) => { const big = T >= 60, e = big ? 25 : 15; let [n, left] = vFill(T, on, off, max, e); if (left < 10) return ["Warm up 10 min", (T - 15) + " min at a steady, focused effort (6 of 10)", "Cool down 5 min"];
  const wu = Math.min(15, Math.ceil(left * .55)), x = left - wu > 15 ? left - wu - 10 : 0; return ["Warm up " + wu + " min", n + " × " + on + " min " + say + ", " + off + " min " + (easy || "easy between"), ...(x ? [x + " min easy (zone 2)"] : []), "Cool down " + (left - wu - x) + " min"]; };
const lv = (a, L) => { const i = Math.min(3, Math.floor(L)); return Math.round(a[i] + ((a[Math.min(3, i + 1)] - a[i]) * (L - i))); };
const V_YD = 1000, V_MIN = 45;   // shorter than this there isn't room for more than the plain set
const VR = {   // rides: (minutes, step 0-3) => [title, lines, why]
  spin: (T, L) => { const n = Math.round(lv([6, 8, 8, 10], L) / 2) * 2; return ["Spin-ups ride", [(T - n * 2.5 + 2) + " min easy riding", n + " × 30 s fast cadence, 2 min easy between"], "Fast, light pedalling teaches smooth legs without tiring you."]; },
  low: (T, L) => ["Low-gear ride", vRide(T, lv([4, 5, 6, 8], L), 3, lv([4, 4, 5, 5], L), "in a big gear at 55–65 rpm (effort 5 of 10)", "easy spinning between"), "Pushing a big gear slowly builds leg strength on the bike. Ease off if your knees complain."],
  cad: (T, L) => { const n = lv([4, 5, 6, 6], L); return ["Cadence ladder ride", vRide(T, 3, 2, n, "at 90, 100, then 110 rpm, a minute each", "easy between"), "Holding form as the pedals speed up makes your normal cadence feel easy."]; },
  sweet: (T, L) => ["Tempo ride", vRide(T, lv([8, 10, 12, 15], L), 4, lv([2, 2, 2, 2], L), "at a steady, focused effort (6 of 10)"), "The effort just under race pace: comfortable enough to repeat, hard enough to move your fitness."],
  ez: T => ["Easy ride", ["Easy the whole way: you can talk in full sentences", "Smooth cadence, around 85–90 rpm"], "A lighter week. Let the last three weeks sink in."],
  long8: (T, L) => ["Threshold ride", vRide(T, lv([8, 8, 10, 12], L), 4, 4, "hard (effort 7–8 of 10)"), "Longer hard blocks raise the power you can hold for hours."],
  hills: (T, L) => ["Hill repeats", vRide(T, lv([4, 5, 5, 6], L), 4, lv([5, 5, 6, 6], L), "uphill or in a big gear, hard (effort 8 of 10)", "easy back down"), "Climbing hard builds strength and power you will feel on every rise."],
  overs: (T, L) => ["Over-under ride", vRide(T, lv([6, 9, 9, 12], L), 5, lv([4, 3, 3, 3], L), "hard, switching every minute and a half between effort 7 and 8 of 10"), "Going a little over, then settling without stopping, is what passing and hills ask of you."],
  race: (T, L) => ["Race-effort ride", vRide(T, lv([12, 15, 20, 20], L), 5, lv([3, 3, 2, 3], L), "at race effort, in your race position"), "Race effort should start to feel like home. Practice eating and drinking in the blocks."],
};
const vSwimEnd = (left, cd0) => left + cd0;
const VS = {   // swims: (yards, step, new swimmer) => [title, lines, why]
  reps: (y, L, nw) => { const r = (nw ? [50, 100, 100, 200] : [100, 200, 300, 400])[Math.floor(L)], m = y - 400, n = Math.max(2, Math.floor(m / r)); return ["Endurance swim: " + r + "s", ["Warm up 200 easy", n + " × " + r + " steady, " + (r > 200 ? 30 : 20) + " s rest", "Cool down " + (y - 200 - n * r)], "The repeats get longer as the plan goes on, so race distance stops feeling far."]; },
  ladder: y => { const ls = [[100, 200, 300, 400, 300, 200, 100], [100, 200, 300, 300, 200, 100], [100, 200, 300, 200, 100], [100, 200, 200, 100], [50, 100, 150, 100, 50]], g = ls.find(a => a.reduce((x, z) => x + z, 0) <= y - 400) || ls[4], s = g.reduce((x, z) => x + z, 0); return ["Ladder swim", ["Warm up 200 easy", ...g.map(x => x + " steady, then 20 s rest"), "Cool down " + (y - 200 - s)], "Up and back down: hold the same pace on every rung."]; },
  pull: (y, L) => { const m = y - 600, r = L > 1 ? 200 : 100, n = Math.max(2, Math.floor(m / r)); return ["Pull swim", ["Warm up 200 easy", "4 × 50 kick, 20 s rest", n + " × " + r + " pull buoy steady, 20 s rest", "Cool down " + (y - 400 - n * r)], "A pull buoy between your legs puts the work on your arms. No buoy? Swim it with a light kick."]; },
  drill: (y, L, nw, k) => { const d = [["catch-up", "one hand waits for the other, for a longer stroke"], ["fingertip drag", "fingertips skim the water, for high elbows"], ["six kicks and switch", "on your side, for balance and breathing"], ["closed fist", "feel the water on your forearm"]][k % 4], n = Math.max(2, Math.floor((y - 800) / 100)); return ["Technique swim: " + d[0], ["Warm up 200 easy", "8 × 50 " + d[0] + " drill/swim by 25, 15 s rest", n + " × 100 steady, 20 s rest", "Cool down " + (y - 600 - n * 100)], d[0].charAt(0).toUpperCase() + d[0].slice(1) + ": " + d[1] + ". One thing to fix at a time. The 100s are for keeping the new feel."]; },
  quick: (y, L) => { const q = lv([8, 10, 12, 12], L), n = Math.max(2, Math.floor((y - 400 - q * 50) / 100)); return ["Speed swim: 50s", ["Warm up 200 easy", q + " × 50 quick and smooth, 20 s rest", n + " × 100 easy, 15 s rest", "Cool down " + (y - 200 - q * 50 - n * 100)], "Short and quick with plenty of rest, so your form holds while you go faster."]; },
  css: (y, L) => { const r = L > 1 ? 200 : 100, n = Math.max(3, Math.floor((y - 600) / r)); return ["Threshold swim: " + r + "s", ["Warm up 400 easy", n + " × " + r + " at threshold (fast but repeatable), 15 s rest", "Cool down " + (y - 400 - n * r)], "The pace you could just hold for about 30 minutes. It lifts every other pace."]; },
  broken: (y, L) => { const r = y >= 2200 ? 400 : y >= 1600 ? 300 : 200, n = Math.max(2, Math.floor((y - 600) / r)); return ["Race-effort swim: " + r + "s", ["Warm up 400 easy", n + " × " + r + " race effort, 20 s rest", "Cool down " + (y - 400 - n * r)], "Look up to sight twice each length. Race effort in pieces, with just enough rest to keep your form."]; },
  easy: y => { const n = Math.max(2, Math.floor((y - 400) / 100)); return ["Easy swim", ["Warm up 200 easy", n + " × 100 easy, 20 s rest", "Cool down " + (y - 200 - n * 100)], "A lighter week. Relaxed, long strokes."]; },
};
const vMi = (mi, parts) => parts.map(x => x.slice());
const VQ = {   // base runs, always easy miles
  strides: (m, L) => ["Strides run", [["Easy " + m + " mi", m, "E"], [lv([4, 6, 8, 8], L) + " × 20 s strides, walk back", null, null]], "Short strides keep your legs quick before the harder weeks."],
  hills: (m, L) => ["Hill sprints", [["Easy " + m + " mi", m, "E"], [lv([5, 6, 8, 10], L) + " × 12 s hill sprints, walk back down", null, null]], "A few seconds uphill builds strength and form with little impact."],
  fart: (m, L) => ["Fartlek run", [["Easy " + m + " mi", m, "E"], ["In the middle: " + lv([5, 6, 7, 8], L) + " × 1 min a little quicker, 2 min easy", null, null]], "A few quicker minutes inside an easy run wake your legs up."],
  easy: m => ["Easy run", [["Easy, you should be able to talk", m, "E"]], "A lighter week. Keep it short of any effort."],
};
const VT = {   // threshold runs: t = the miles at threshold the plan already had
  cont: t => ["Tempo run", t + " mi at threshold (comfortably hard)"],
  mile: t => t % 1 ? ["Cruise 800s", t * 2 + " × 800 m at threshold, 45 s jog between"] : ["Threshold miles", t + " × 1 mi at threshold, 1 min jog between"],
  two: t => t >= 4 && t % 2 === 0 ? ["Threshold blocks", "2 × " + t / 2 + " mi at threshold, 2 min jog between"] : t === 3 ? ["Threshold blocks", "2 × 1.5 mi at threshold, 2 min jog between"] : ["Cruise Ks", Math.round(t / .621) + " × 1 km at threshold, 1 min jog between"],
};
const VH = {   // HYROX: which stations the rounds use
  first: ["HYROX intervals: stations 1–4", "SkiErg 500 m · sled push 2 × 25 m · sled pull 2 × 25 m · 15 burpee broad jumps", "The first half of the race, in order."],
  last: ["HYROX intervals: stations 5–8", "row 500 m · farmers carry 100 m · sandbag lunges 50 m · 30 wall balls", "The second half of the race, in order: the part where people slow down."],
  legs: ["HYROX intervals: heavy legs", "sled push 2 × 25 m · sandbag lunges 50 m · sled pull 2 × 25 m · 30 wall balls", "The four stations that hurt the run after them most."],
};
const VSK = [["ergs", "SkiErg 250 m · row 250 m · SkiErg 250 m · row 250 m", "Long strokes, steady breathing"], ["wall balls and burpees", "20 wall balls · 10 burpee broad jumps · 15 wall balls · 10 burpee broad jumps", "Find a pace you never have to stop"],
  ["sleds and lunges", "sled push 25 m · sandbag lunges 20 m · sled pull 25 m · sandbag lunges 20 m", "Short steps, low hips"], ["carries and grip", "farmers carry 100 m · row 250 m · farmers carry 100 m · 20 wall balls", "Tall chest, quick feet"]];
function varyPlan(plan, p){
  if (!(p.vary || globalThis.VARY) || !NEW22 || !plan || !Array.isArray(plan.weeks)) return plan;
  const kind = plan.multi; if (!["tri", "hyrox", "swim", "bike"].includes(kind)) return plan;
  const nw = p.fitLevel === "new", nwS = p.swimLevel === "new" || nw, base = w => w.phase.split(" ·")[0], nB = plan.weeks.filter(w => base(w) === "Base").length;
  let bi = 0, bu = 0, k = -1;
  plan.weeks.forEach(w => {
    const ph = base(w), light = /lighter/.test(w.phase) || ph === "Taper"; if (ph === "Race week") return;
    k++; const inB = ph === "Base", i = inB ? (light ? bi : bi++) : light ? bu : bu++, r = i % 3, L = Math.min(3, inB ? Math.floor(i / 3) * 3 / Math.max(3, Math.ceil(nB / 4) - 1) : Math.floor(i / 3) + (ph === "Peak" ? 1 : 0)), late = inB && nB > 6 && k >= nB / 2;
    const all = w.days.flatMap(d => d.sessions).filter(s => !s.skipped), set = (s, v, unit, mk) => { s.title = v[0] + unit; s.steps = v[1].map(x => Array.isArray(x) ? x : [x, null, null]); s.why = v[2]; if (mk) s.mk = mk; };
    const swims = all.filter(s => s.type === "swim"), top = swims.slice().sort((a, b) => b.yd - a.yd)[0];
    const had = new Set(); if (top && !inB && r !== 1) had.add("broken"); swims.filter(s => s !== top).concat(top || []).forEach((s, j, a) => {
      const long = s === top, job = long ? "end" : j === 0 ? "tech" : "speed"; let id;
      if (light) id = long && !inB ? null : j === 0 && !long ? "drill" : long ? "reps" : "easy";
      else if (inB) id = job === "end" ? ["reps", "ladder", "pull"][r % 3] : job === "tech" ? "drill" : nwS ? ["drill", "pull", "quick"][r % 3] : late ? ["css", "quick", "pull"][r % 3] : ["quick", "pull", "quick"][r % 3];
      else id = job === "end" ? [null, "broken", null][r] : job === "tech" ? ["css", "drill", "css"][r] : ["quick", "css", "pull"][r];
      if (id && had.has(id)) id = ["quick", "pull", "ladder", "reps", "drill"].find(x => !had.has(x)) || id; if (id) had.add(id); if (!id || s.yd < V_YD || !s.mk) return; s.mk = {k: "v", id, L: light ? Math.max(0, L - 1) : L, nw: nwS, kk: k + j, was: s.mk, ot: s.title}; fitSteps(s); s.why = VS[id](s.yd, s.mk.L, nwS, k + j)[2];
    });
    const rides = all.filter(s => s.type === "bike" && !s.long && !/^(Easy ride|Recovery spin)/.test(s.title));
    rides.forEach((s, j) => { let id;
      if (/^Tempo ride/.test(s.title)) id = light ? "ez" : inB && r !== 1 ? "sweet" : null;
      else id = inB ? (light ? "ez" : nw ? ["spin", "cad", "spin"][r % 3] : late && kind === "tri" ? ["low", "sweet", "cad"][r % 3] : ["spin", "low", "cad"][r % 3]) : ph === "Peak" ? ["race", "overs", "race"][i % 3] : light ? "long8" : nw ? ["long8", "race", "long8"][i % 3] : ["long8", "hills", "overs"][i % 3];
      if (!id || s.min < V_MIN || !s.mk) return; s.mk = {k: "v", id, L: light ? Math.max(0, L - 1) : L, was: s.mk, ot: s.title}; fitSteps(s); s.why = VR[id](s.min, s.mk.L)[2]; });
    const lr = all.find(s => s.type === "bike" && s.long && /^Long ride/.test(s.title));
    if (lr && !light && lr.min >= 75 && !nw){ const t = lr.min, st = (x, nm) => { lr.steps[1] = [x, null, null]; lr.title = lr.title.replace("Long ride", "Long ride: " + nm); };
      if (inB) [null, () => st("Pick a hilly route: stay seated and steady on the climbs", "hills"), () => st("Last " + r5(lv([10, 15, 20, 30], L)) + " min a little stronger (effort 6 of 10)", "strong finish")][r % 3]?.();
      else if (kind === "tri"){ const q = Math.round(t * .3 / 3 / 5) * 5; [null, () => st("In the middle: 3 × " + q + " min at race effort, 10 min easy between", "race blocks"), () => st("Last " + q * 2 + " min at race effort, then straight into your running shoes if you have a brick", "race finish")][i % 3]?.(); } }
    const q = all.find(s => s.type === "workout");
    if (q && kind === "tri"){ if (q.base){ const v = light ? VQ.easy(q.mi) : VQ[["strides", "hills", "fart"][r % 3]](q.mi, L); set(q, v, " · " + q.mi + " mi"); }
      else { const t = q.steps[1][1], v = VT[light ? "cont" : ["cont", "mile", "two"][i % 3]](t); q.steps[1] = [v[1], t, "T"]; q.title = (ph === "Peak" && v[0] === "Tempo run" ? "Race-effort run" : v[0]) + " · " + q.mi + " mi"; } }
    const long = all.find(s => s.type === "long");
    if (long && !light && !nw && long.mi >= 6 && (+p.weekly || 0) >= 10){ const f = Math.min(3, 1 + Math.floor(L / 2));
      const nm = x => { long.title = long.title.replace("Long run", "Long run: " + x); }; if (r) nm(r === 1 ? "hills" : "quicker finish");
      if (r % 3 === 1) long.steps = [["Easy on a hilly or trail route, conversational the whole way", long.mi, "L"]];
      if (r % 3 === 2) long.steps = [["Easy, conversational", long.mi - f, "L"], ["Last " + f + " mi a little quicker, still comfortable", f, "E"]]; }
    if (kind === "hyrox"){
      const hy = all.find(s => /^HYROX intervals/.test(s.title)), sk = all.find(s => /^Station skills/.test(s.title)), li = all.find(s => /^HYROX strength/.test(s.title));
      if (hy && !light && !(r === 0 && !inB)){ const v = VH[["first", "last", "legs"][r % 3]]; hy.title = v[0] + " · " + hy.title.split(" · ")[1]; hy.steps[1] = ["Rotate stations: " + v[1], null, null]; hy.why = v[2] + " Running on tired legs is the skill HYROX tests."; }
      if (q && !q.base && q.k === "T"){ const t = q.steps[1][1], v = (t <= 3 ? ["6 × 800 m at threshold, " + r5(lv([90, 75, 60, 60], L)) + " s rest", "5 × 1 km at threshold, " + r5(lv([90, 75, 60, 60], L)) + " s rest", "3 × 1 mi at threshold, 2 min rest"] : ["8 × 1 km at threshold, " + r5(lv([60, 60, 45, 45], L)) + " s rest", "5 × 1 mi at threshold, 90 s rest", "10 × 800 m at threshold, 45 s rest"])[light ? 0 : r % 3]; q.steps[1] = [v, t, "T"]; q.title = v.split(" at ")[0] + (t <= 3 || v[0] !== "8" ? " at threshold" : " at race effort"); q.why = "About the same running at the same effort each week, cut a different way. The rests shrink as you get fitter."; }
      if (sk){ const v = VSK[k % 4]; sk.title = "Station skills: " + v[0] + " · 40 min"; sk.steps = [[[3, 3, 4, 4][Math.floor(L)] + " rounds, moderate: " + v[1], null, null], [v[2], null, null]]; }
      if (li && !light && !/light/.test(li.title)) li.title = "HYROX strength: " + (k % 2 ? "pull and grip" : "squat and press");
      if (li && !light && k % 2){ li.steps = ["Back squat 4 × 6", "Romanian deadlift 4 × 6", "Step-ups 3 × 10 / leg", "Barbell row 3 × 8", "Farmer's carry 3 × 40 m"].map(x => [x, null, null]); li.why = "The other half of HYROX strength: pulling, grip and one leg at a time. It alternates with the squat and press week."; } }
  });
  return plan;
}
function fillGap(plan, p, today){
  if (!plan || !Array.isArray(plan.weeks) || !plan.weeks.length || !plan.raceDate) return plan;
  // gap weeks line up with the race block's weeks, counted back from its start; days before the chosen start stay empty.
  // A gap shorter than a week is only the builder lining weeks up, not a far-off race: left alone (Dec 12).
  const s1 = (p && p.start) || today, gd = daysBetween(s1, plan.start);
  if (gd < 7 || plan.start <= GAP_FROM) return plan;
  const G = Math.ceil(gd / 7), s0 = addDays(plan.start, -G * 7);
  const t = plan.weeks[0], gap = [];
  for (let i = 0; i < G; i++){
    const ws = addDays(s0, i * 7), light = i % 4 === 3, f = (light ? .8 : 1) * (1 + .1 * (G > 1 ? i / (G - 1) : 0));
    const days = t.days.map((d, j) => { const date = addDays(ws, j), out = {date, sessions: []};
      if (date < GAP_FROM || date < s1){ out.pre = 1; return out; }
      out.sessions = d.sessions.map((s, k) => gapSession(s, date, k, f)); return out; });
    const w = {n: 0, start: ws, phase: "Base" + (light ? " · lighter" : ""), miles: 0, days, gap: 1};
    if (t.hours != null) w.hours = 0;
    weekTotals(w); if (t.target != null) w.target = w.miles;
    gap.push(w);
  }
  plan.weeks = gap.concat(plan.weeks); plan.weeks.forEach((w, i) => { w.n = i + 1; });
  plan.raceStart = plan.start; plan.start = s0;
  return plan;
}

/* ============ First run: your week (Dec 4, 2026) ============
   The new first run asks which days you can train and whether the goal is a race or a lift, then shows the week. Profiles it
   builds carry fr: "week", and only those get the two rules below, so nobody's existing plan moves:
   1. hard days are spaced out: where the picked days allow it, no two hard sessions (the long run, a workout) sit back to
      back; a quality session trades places with an easy one on a day that is not next to a hard one.
   2. no heavy leg or full-body lift the day before the long run; it trades with an upper-body lift, or becomes one.
   Both run on the finished plan, shared by the app and the API, so the week a visitor saw is the plan they get.
   frReasons writes the one plain line under each hard day. frProfile turns the picked days and goal into a profile. */
const FR_LEGS = s => s.type === "lift" && /lower|legs|full body/i.test(s.title || "") && !/light/i.test(s.title || "");
const FR_Q = s => isHard(s) || s.type === "workout";   // a hard day: the long run, a hard workout (base-week quality work counts here)
function frTidy(plan){
  if (!plan || !plan.profile || plan.profile.fr !== "week") return plan;
  const days = plan.weeks.flatMap(w => w.days), at = i => days[i], hard = i => !!at(i) && at(i).sessions.some(FR_Q);
  const raceWk = plan.weeks.map(w => w.days.some(d => d.sessions.some(s => s.type === "race"))), wkOf = i => Math.floor(i / 7);
  const movable = s => !s.cls && !FR_Q(s) && s.type !== "lift" && s.type !== "race" && !isLong(s);
  for (let i = 0; i < days.length; i++){
    if (raceWk[wkOf(i)] || !hard(i) || !(hard(i - 1) || hard(i + 1))) continue;
    const si = at(i).sessions.findIndex(s => FR_Q(s) && !isLong(s) && s.type !== "race" && s.type !== "hyrox");
    if (si < 0) continue;
    const wk = wkOf(i), cands = [];
    for (let e = wk * 7; e < wk * 7 + 7; e++){
      if (e === i || hard(e)) continue;
      const ei = at(e).sessions.findIndex(movable); if (ei < 0) continue;
      if ((hard(e - 1) && e - 1 !== i) || (hard(e + 1) && e + 1 !== i)) continue;   // the new home must not touch a hard day either
      cands.push({e, ei});
    }
    if (!cands.length) continue;
    const far = e => Math.min(9, ...days.map((d, j) => j !== i && j !== e && hard(j) ? Math.abs(j - e) : 9));
    cands.sort((a, b) => far(b.e) - far(a.e) || a.e - b.e);
    const c = cands[0], t = at(i).sessions[si]; at(i).sessions[si] = at(c.e).sessions[c.ei]; at(c.e).sessions[c.ei] = t;
  }
  // lifts: leg days not back to back, and never the day before the long run. Trade a leg lift with an upper-body lift in the same
  // week while it lowers the count of clashes; a leg lift still the day before the long run becomes an upper-body lift.
  const legs = i => !!at(i) && at(i).sessions.some(FR_LEGS), eveOf = i => !!at(i + 1) && at(i + 1).sessions.some(isLong);
  const cost = w => { let c = 0; for (let i = w * 7; i < w * 7 + 7; i++) if (legs(i)){ if (eveOf(i)) c += 10; if (legs(i + 1)) c += 1; } return c; };
  plan.weeks.forEach((wk, w) => {
    for (let guard = 0; guard < 12 && cost(w) > 0; guard++){
      let best = null, bc = cost(w);
      for (let a = w * 7; a < w * 7 + 7; a++){
        const ai = at(a).sessions.findIndex(FR_LEGS); if (ai < 0) continue;
        for (let b = w * 7; b < w * 7 + 7; b++){
          if (b === a) continue; const bi = at(b).sessions.findIndex(s => s.type === "lift" && !FR_LEGS(s) && !/light/i.test(s.title || "")); if (bi < 0) continue;
          const t = at(a).sessions[ai]; at(a).sessions[ai] = at(b).sessions[bi]; at(b).sessions[bi] = t;
          const c = cost(w); if (c < bc){ bc = c; best = [a, ai, b, bi]; }
          const u = at(a).sessions[ai]; at(a).sessions[ai] = at(b).sessions[bi]; at(b).sessions[bi] = u;
        }
      }
      if (!best) break;
      const [a, ai, b, bi] = best, t = at(a).sessions[ai]; at(a).sessions[ai] = at(b).sessions[bi]; at(b).sessions[bi] = t;
    }
  });
  for (let i = 0; i < days.length - 1; i++){
    if (!eveOf(i)) continue; const li = at(i).sessions.findIndex(FR_LEGS); if (li < 0) continue;
    const s = at(i).sessions[li], L = LIFTS.upper; at(i).sessions[li] = {...s, title: L.title, steps: L.steps.map(x => [x, null, null])};
  }
  return plan;
}
const FR_NUM = ["no", "one", "two", "three", "four", "five", "six", "seven"];
const frName = s => String(s.title || "").split(" ·")[0];
/* One short, plain line for each hard day of week wi (a day with the long run, a hard workout or a lift), written from where
   the neighbouring days really are. Pure: reads the plan, changes nothing. [{date, dow, kind: "long"|"hard"|"lift", text}] */
function frReasons(plan, wi){
  const w = plan && plan.weeks[wi]; if (!w) return [];
  const all = plan.weeks.flatMap(x => x.days), base = wi * 7, out = [];
  const day = i => all[i], has = (i, f) => !!day(i) && day(i).sessions.some(f);
  const dn = i => DAYF[dow(day(i).date)];
  const near = (i, dir, f, max) => { for (let k = 1; k <= max; k++) if (has(i + dir * k, f)) return k; return 0; };
  for (let d = 0; d < 7; d++){
    const i = base + d, x = day(i); if (!x || !x.sessions.length) continue;
    const lg = x.sessions.find(isLong), hd = x.sessions.find(s => FR_Q(s) && !isLong(s)), lf = x.sessions.find(s => s.type === "lift");
    let text = "", kind = "";
    if (lg){
      kind = "long"; const pv = day(i - 1), pl = pv ? pv.sessions : [];
      const how = pv && !pl.length ? "a rest day" : pl.length && pl.every(s => s.type === "lift") && !pl.some(FR_LEGS) ? "upper body only" : pl.length && !pl.some(FR_Q) && !pl.some(FR_LEGS) ? "an easy day" : "";
      text = frName(lg) + " " + dn(i) + ": " + (how ? dn(i - 1) + " is " + how + ", so you start with fresh legs." : "your longest session of the week, kept easy-paced.");
    } else if (hd){
      kind = "hard"; const since = near(i, -1, FR_Q, 7), until = near(i, 1, FR_Q, 7), pj = since ? i - since : -1;
      const prev = pj >= 0 ? (has(pj, isLong) ? "your long run" : "your " + frName(day(pj).sessions.find(FR_Q)).toLowerCase()) : "";
      const t = since >= 2 ? FR_NUM[Math.min(since, 7)] + " days after " + prev + ", so your legs are fresh." : since === 1 ? "straight after " + prev + ": your picked days leave no gap, so keep it controlled." : until >= 2 ? FR_NUM[Math.min(until, 7)] + " days before " + (has(i + until, isLong) ? "your long run" : "your next hard day") + ", with easy days around it." : !until ? "your hard day of the week, with easy days around it." : "next to another hard day: keep it controlled.";
      text = frName(hd) + " " + dn(i) + ": " + t;
    } else if (lf){
      kind = "lift"; const legs = x.sessions.some(FR_LEGS), nm = legs ? (/full body/i.test(lf.title) ? "Full-body" : "Lower-body") : "Upper-body";
      const nx = day(i + 1), nl = nx && nx.sessions.find(isLong), nh = nx && !nl && nx.sessions.find(isHard), toLong = near(i, 1, isLong, 3);
      let t;
      if (!legs && nl) t = "no heavy legs before " + DAYF[dow(nx.date)] + "'s " + frName(nl).toLowerCase() + ".";
      else if (!legs && nh) t = "no heavy legs before " + DAYF[dow(nx.date)] + "'s " + frName(nh).toLowerCase() + ".";
      else if (!legs) t = "upper body only, so your legs stay fresh for " + (all.some(z => z.sessions.some(s => s.mi > 0 && !["bike", "walk"].includes(s.type))) ? "running." : "your next workout.");
      else if (toLong >= 2) t = FR_NUM[toLong] + " days before " + DAYF[dow(day(i + toLong).date)] + "'s " + frName(day(i + toLong).sessions.find(isLong)).toLowerCase() + ", so your legs recover in time.";
      else if (has(i - 1, isLong)) t = "the day after your " + frName(day(i - 1).sessions.find(isLong)).toLowerCase() + ", so your legs get the most time before the next one.";
      else t = has(i - 1, FR_LEGS) || has(i + 1, FR_LEGS) ? "your leg days sit close together this week." : "kept away from your longest session, so your legs recover in time.";
      text = nm + " lift " + dn(i) + ": " + t;
    }
    if (text) out.push({date: x.date, dow: d, kind, text});
  }
  return out;
}
/* The picked days and goal as a plan profile (fr: "week"). a: {days, kind: "race"|"lift", goal (5k|10k|half|marathon), date,
   body (gain|maintain|lose, for a lift focus), longDay (optional), startOn (optional)}. Long day: the last weekend day picked,
   else the last day picked. Lifting days: picked days away from the long run (never the day before it), spread out. */
function frProfile(a, today){
  today = today || isoLocal(new Date());
  const days = [...new Set((a.days || []).map(Number).filter(d => d >= 0 && d <= 6))].sort((x, y) => x - y).slice(0, 6);
  const longDay = a.longDay != null && days.includes(+a.longDay) ? +a.longDay : days.includes(6) ? 6 : days.includes(5) ? 5 : days[days.length - 1];
  const lift = a.kind === "lift", n = days.length, body = ["gain", "maintain", "lose"].includes(a.body) ? a.body : "gain", eve = (longDay + 6) % 7;
  const wantL = n <= 3 ? 2 : n === 4 ? 3 : 3, nL = lift ? Math.max(1, Math.min(n - 1, 4, wantL + (body === "gain" && n >= 5 ? 1 : 0))) : n >= 4 ? 2 : 1;   // a lift focus: as many lifts as the plan builder will place
  const gap = (x, y) => Math.min(Math.abs(x - y), 7 - Math.abs(x - y));
  let pool = days.filter(d => d !== longDay && d !== eve); if (pool.length < nL) pool = days.filter(d => d !== longDay);
  const picks = [];
  while (picks.length < nL && pool.length){
    const best = pool.slice().sort((x, y) => (Math.min(9, ...picks.map(q => gap(y, q))) - Math.min(9, ...picks.map(q => gap(x, q)))) || (gap(y, longDay) - gap(x, longDay)) || x - y)[0];
    picks.push(best); pool = pool.filter(d => d !== best);
  }
  const p = {name: "", goal: lift ? "everyday" : a.goal, raceDate: lift ? null : a.date || addDays(today, 84), goalSec: null, weekly: 15, longest: 6, prDist: "none", prSec: null,
    easyPace: null, weight: null, goalWeight: null, lifts: lift ? wantL : Math.min(2, nL), liftExp: "Some", days, longDay, liftDays: picks.sort((x, y) => x - y), fr: "week"};
  if (lift){ p.bodyGoal = body; p.fitLevel = "some"; p.cardio = "walk"; }
  if (/^\d{4}-\d{2}-\d{2}$/.test(a.startOn || "") && a.startOn > today) p.startOn = a.startOn;
  return Object.assign(p, {start: mondayOf(p.startOn || today), built: today, pv: PLAN_V, rwFit: 1});
}
function applyPause(plan){
  const ps = cleanPauses(plan.profile && plan.profile.pauses); if (!ps.length) return plan;
  plan.weeks.forEach(w => {
    let changed = false;
    w.days.forEach(d => {
      const on = ps.find(x => d.date >= x.from && d.date <= x.to);
      if (on){ const race = d.sessions.filter(s => s.type === "race"); if (race.length !== d.sessions.length){ d.sessions = race; changed = true; } if (!race.length) d.paused = 1; return; }
      const back = ps.filter(x => d.date > x.to && d.date <= addDays(x.to, rampOf(x).days)).sort((a, b) => b.to.localeCompare(a.to))[0];
      if (back && d.sessions.length){ const f = rampShare(back, d.date); d.sessions = d.sessions.map(s => easeBack(s, back, f)); d.back = 1; changed = true; }
    });
    if (changed) weekTotals(w);
  });
  return plan;
}
/* ============ something hurts (Dec 21, 2026) ============
   profile.hurt = [{from, to, kind}, ...] (to = the last day of it). It changes part of the plan where time off stops all of it:
     run   runs, HYROX and leg days pause; upper-body lifts, rides and swims stay. Then runs ease back in like after an injury
     lift  lifting and HYROX pause; runs stay as planned
     sore  nothing pauses; runs are easy and shorter, everything else carries its "easier" note
   Paused sessions stay on their day, marked skipped (s.hurt = the kind), so "date-i" keys don't shift and every place that
   leaves out a skipped session (miles, food, watch, reminders) leaves these out too. A race and time-off days are never
   touched.
     easy  (Dec 23, 2026) the next 7 days go easy: up to 3 short easy runs stay, the other runs rest (s.ezOff), everything else is a
           lighter version of itself (easeOf). keep = the runs that stay (s.o, so a moved run stays one of them) and mis = how
           long each is (mi: the longest), both picked once by easyWeek when it's tapped. The 7 days after stay at or under what they were running before. No `hurt` in the profile: the plan is exactly as before (tests/hurt.mjs). No body part or diagnosis is stored. */
const HURT_DAYS = {run: 7, lift: 7, sore: 3, easy: 7}, HURT_MAX = 28;
function cleanHurt(list){
  return (Array.isArray(list) ? list : []).filter(x => x && okDate(x.from) && okDate(x.to) && x.to >= x.from && daysBetween(x.from, x.to) < HURT_MAX && HURT_DAYS[x.kind] > 0)
    .slice(-12).map(x => ({from: x.from, to: x.to, kind: x.kind,
      ...(x.kind === "easy" ? {keep: (Array.isArray(x.keep) ? x.keep : []).filter(k => typeof k === "string" && /^\d{4}-\d{2}-\d{2}-\d+$/.test(k)).slice(0, 3), mis: (Array.isArray(x.mis) ? x.mis : []).slice(0, 3).map(m => m >= 1 && m <= 8 ? half(+m) : 2), mi: x.mi >= 1 && x.mi <= 8 ? half(+x.mi) : 3} : {})}));
}
const isRunning = s => (["easy", "long", "workout"].includes(s.type) && s.mi > 0) || (s.type !== "lift" && /\b(run|running|jog|brick)\b/i.test(String(s.title || "")));
const hurtHits = (kind, s) => s.type === "race" ? false : s.type === "hyrox" ? true
  : kind === "lift" ? s.type === "lift" : isRunning(s) || (s.type === "lift" && /lower|legs?\b|full body/i.test(s.title || ""));
const hurtOn = (plan, date) => cleanHurt(plan && plan.profile && plan.profile.hurt).find(x => date >= x.from && date <= x.to) || null;
/* ---------- the next 7 days easy, in one tap (Dec 23, 2026) ----------
   easyWeek(plan, from) -> {ok, entry: what to add to profile.hurt, runs, mi, back: the day the full plan returns}, or {ok: false, why}:
     race / taper  a race in those days, or the taper before one: the plan is already getting easier and is left alone
     off           time off in those days     end  past the end of the plan     none  nothing planned to make easier
   Each run is about a tenth of a normal week (40 miles a week: 4.5 mi, 45: 5), never over 4/5 of the run it replaces. */
const EASY_RUNS = 3, easyRun = s => ["easy", "long", "workout"].includes(s.type) && s.mi > 0 && !s.skipped && !s.custom && !s.own && !s.event;
const inTaper = w => /Taper|Race week/.test(w.phase || ""), runMi = d => d.paused ? 0 : d.sessions.reduce((t, s) => t + (s.type === "race" || s.skipped ? 0 : s.mi || 0), 0);
const easyMi = (was, cap) => Math.min(cap, Math.max(1, half(was * .8 - .01)));
// one run a day at most; the three that sit furthest apart, off lifting days when it's a tie
function easyPick(in7){
  const c = in7.map((d, i) => ({i, s: d.sessions.find(easyRun), lift: d.sessions.some(s => s.type === "lift" && !s.skipped) ? 1 : 0})).filter(x => x.s && x.s.o); if (c.length <= EASY_RUNS) return c.map(x => x.s.o);
  let best = null;
  for (let a = 0; a < c.length; a++) for (let b = a + 1; b < c.length; b++) for (let e = b + 1; e < c.length; e++){
    const l = [c[a], c[b], c[e]], sc = [Math.min(l[1].i - l[0].i, l[2].i - l[1].i), -l.reduce((t, x) => t + x.lift, 0), l[2].i - l[0].i], k = best ? sc.findIndex((v, j) => v !== best.sc[j]) : 0;
    if (k >= 0 && (!best || sc[k] > best.sc[k])) best = {l, sc}; }
  return best.l.map(x => x.s.o);
}
function easyWeek(plan, from){
  const p = plan.profile || {}, to = addDays(from, HURT_DAYS.easy - 1), in7 = [], no = why => ({ok: false, why});
  let taper = false; plan.weeks.forEach(w => w.days.forEach(d => { if (d.date < from || d.date > to) return; in7.push(d); if (inTaper(w)) taper = true; }));
  if (in7.some(d => d.sessions.some(s => s.type === "race" || s.event)) || (plan.raceDate && plan.raceDate >= from && plan.raceDate <= to)) return no("race");
  if (taper || (plan.raceDate && plan.raceDate >= from && daysBetween(from, plan.raceDate) <= 14)) return no("taper");
  if (in7.some(d => d.paused || d.pre || preStart(plan, d.date))) return no("off");
  if (in7.length < HURT_DAYS.easy) return no("end");
  if (!in7.some(d => d.sessions.some(s => !s.skipped && !s.custom && s.type !== "walk"))) return no("none");
  const keep = easyPick(in7), wk = Math.max(+p.weekly || 0, in7.reduce((t, d) => t + runMi(d), 0));
  const cap = clampN(half(wk * .107), 2, 8), mis = keep.map(o => easyMi(in7.flatMap(d => d.sessions).find(s => s.o === o).mi, cap)), mi = Math.max(0, ...mis) || cap;   // mis: from the plan as they see it now, which may already be cut back
  return {ok: true, entry: {from, to, kind: "easy", keep, mis, mi}, runs: keep.length, mi, back: addDays(to, 1)};
}
const EASY_WHY = "Your easy week: ";
function easyDay(s, x, p, back){
  if (s.type === "race" || s.skipped || s.custom || s.own || s.event) return s;
  if (easyRun(s)){
    if (!x.keep.includes(s.o) && !(s.o && (s.o.slice(0, 10) < x.from || s.o.slice(0, 10) > x.to))) return {...s, skipped: 1, ezOff: 1};   // a run moved in from another week stays, short and easy
    const mi = easyMi(s.mi, x.mis[x.keep.indexOf(s.o)] || x.mi), n = {type: "easy", title: "Easy run · " + mi + " mi", mi, k: "E", steps: [["Easy, you should be able to talk", mi, "E"]], why: EASY_WHY + "short and relaxed, nothing hard. " + back, back: 1, ease: "easy", was: s.title, o: s.o};
    if (s.min) n.min = Math.max(10, Math.round(s.min * mi / s.mi));
    return n;
  }
  const e = easeOf({...s, back: 0}, 1, p); if (!e) return {...s, back: 1, ease: "easy", why: EASY_WHY + "keep this light. " + back};
  const n = {...e, why: EASY_WHY + "lighter than planned. " + back, back: 1, ease: "easy", was: s.title, o: s.o}; delete n.custom; return n;
}
/* the 7 days after: easy and long runs come down until those days hold no more than 90% of the biggest of the 3 weeks before, and no run
   is longer than they'd already run. Hard sessions stay as planned. */
function easyAfter(plan, x, was){
  const a = addDays(x.to, 1), z = addDays(x.to, 7), sum = (f, t) => Object.keys(was).reduce((m, d) => d >= f && d <= t ? m + was[d].mi : m, 0), start = plan.weeks[0].start;
  const before = [1, 2, 3].map(j => addDays(x.from, -7 * j)).filter(f => f >= start).map(f => sum(f, addDays(f, 6)));
  const ref = Math.max(before.length ? 0 : +plan.profile.weekly || 0, ...before) * .9, all = sum(a, z), far = before.length === 3 ? Math.max(0, ...Object.keys(was).filter(d => d < x.from && d >= addDays(x.from, -21)).map(d => was[d].top)) : 0;
  let fixed = 0; plan.weeks.forEach(w => w.days.forEach(d => { if (d.date >= a && d.date <= z) d.sessions.forEach(s => { if (!s.skipped && s.type !== "race" && !["easy", "long"].includes(s.type)) fixed += s.mi || 0; }); }));
  const g = ref > 0 && all > ref ? Math.max(.5, (ref - fixed) / Math.max(.1, all - fixed)) : 1;
  plan.weeks.forEach(w => { if (inTaper(w)) return; let ch = false; w.days.forEach(d => { if (d.date < a || d.date > z || d.paused) return; d.sessions = d.sessions.map(s => {
    if (!["easy", "long"].includes(s.type) || !easyRun(s) || s.back) return s;
    const mi = Math.max(1.5, Math.min(half(s.mi * g), far > 0 ? far : 99)); if (s.mi - mi < .5) return s;
    ch = true; const e = adSess(s, mi / s.mi, "A little shorter: the first days back after your easy week."); return e; }); }); if (ch) weekTotals(w); });
}
function applyHurt(plan){
  const hs = cleanHurt(plan.profile && plan.profile.hurt); if (!hs.length) return plan;
  const asPause = x => ({from: x.from, to: x.to, why: "injured"}), ez = hs.filter(x => x.kind === "easy"), was = {};
  ez.forEach(x => {   // a plan rebuilt with other days has none of the runs picked back then: pick again, so they keep running
    const in7 = plan.weeks.flatMap(w => inTaper(w) ? [] : w.days.filter(d => d.date >= x.from && d.date <= x.to && !d.paused));
    if (!in7.some(d => d.sessions.some(s => x.keep.includes(s.o)))) { x.keep = easyPick(in7); x.mis = []; } });
  if (ez.length) plan.weeks.forEach(w => w.days.forEach(d => { was[d.date] = {mi: runMi(d), top: d.paused ? 0 : Math.max(0, ...d.sessions.map(s => s.type === "race" || s.skipped ? 0 : s.mi || 0))}; }));
  plan.weeks.forEach(w => {
    let changed = false;
    w.days.forEach(d => {
      if (d.paused || !d.sessions.length) return;
      const on = hs.find(x => d.date >= x.from && d.date <= x.to);
      const back = on ? null : hs.filter(x => x.kind === "run" && d.date > x.to && d.date <= addDays(x.to, rampOf(asPause(x)).days)).sort((a, b) => b.to.localeCompare(a.to))[0];
      if (!on && !back) return;
      if (on && on.kind === "easy"){ if (inTaper(w)) return; changed = true; d.sessions = d.sessions.map(s => easyDay(s, on, plan.profile, "The full plan is back " + fmtD(addDays(on.to, 1)) + ".")); return; }
      d.sessions = d.sessions.map(s => {
        if (s.type === "race" || s.skipped) return s;
        if (on && on.kind !== "sore"){ if (!hurtHits(on.kind, s)) return s; changed = true; return {...s, skipped: 1, hurt: on.kind}; }
        if (s.back || (back && !isRunning(s))) return s;
        changed = true;
        const e = easeBack(s, on ? {from: on.from, to: on.to} : asPause(back), on ? .8 : rampShare(asPause(back), d.date),
          on ? "You said you're a little sore, so this day is easier. The full plan picks up again " + fmtD(addDays(on.to, 1)) + "."
            : "Easing back into running: shorter and easy. The full plan picks up again " + fmtD(addDays(back.to, rampOf(asPause(back)).days + 1)) + ". If it still hurts, stop.");
        return e === s ? s : {...e, back: 1, ease: on ? "sore" : "run"};
      });
    });
    if (changed) weekTotals(w);
  });
  ez.forEach(x => easyAfter(plan, x, was));
  return plan;
}
/* When the Day 1 reminder goes: 30 minutes before the member's training time, on the same day. */
function remindAt(t){
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(t || ""); if (!m) return null;
  const x = Math.max(0, +m[1] * 60 + +m[2] - 30); return String(Math.floor(x / 60)).padStart(2, "0") + ":" + String(x % 60).padStart(2, "0");
}
/* ============ busy days and extra races (Dec 10, 2026) ============
   profile.busy = ["YYYY-MM-DD", ...]: days the member can't train. applyBusy moves that day's sessions to the best open day of
   the SAME plan week, so the week still adds up; it never looks at today, so the result never shifts as days pass. Time off wins:
   a busy day inside a pause is left to the pause, and a moved session never lands in one. Picking a target day, in order:
     1. never a busy, paused, before-Day-1, race or extra-race day, and never a day that already has the same kind of
        session (a run goes to a day with no run, a lift to a day with no lift; a hard session only to a day with no hard one)
     2. a day where it wouldn't cause a swapCheck-style warning (hard next to hard or the long run, legs before the long run)
     3. a rest day over a day with a session
     4. a day after the busy one over a day before it, then the nearest
   A session with no acceptable day stays on the busy day (s.skipped + s.busy: not missed, not on the watch, not in the miles).
   A race is never moved. Moved sessions are appended to the target day (so its existing "date-i" keys don't shift) and carry
   s.busyFrom = the day they came from.
   profile.events = [{date, name}]: extra races. applyEvents makes that day ONE race session (d.event = {name}) and the day
   before eases any hard session. The goal race day is never touched by an event. */
const BUSY_MAX = 120, EVENTS_MAX = 20;
const okDate = x => typeof x === "string" && ISO_D.test(x) && parseD(x).toISOString().slice(0, 10) === x;
function cleanBusy(list){
  return [...new Set((Array.isArray(list) ? list : []).filter(okDate))].sort().slice(-BUSY_MAX);
}
function cleanEvents(list){
  const seen = new Set(), out = [];
  (Array.isArray(list) ? list : []).forEach(x => {
    if (!x || !okDate(x.date) || seen.has(x.date)) return;
    seen.add(x.date); out.push({date: x.date, name: String(x.name == null ? "" : x.name).trim().slice(0, 40).trim() || "Race"});
  });
  return out.sort((a, b) => a.date.localeCompare(b.date)).slice(-EVENTS_MAX);
}
const isRunSess = s => (s.type === "easy" || s.type === "long" || s.type === "workout") && s.mi > 0;
function applyBusy(plan){
  const busy = cleanBusy(plan.profile && plan.profile.busy); if (!busy.length) return plan;
  const bs = new Set(busy), ps = cleanPauses(plan.profile && plan.profile.pauses), evs = new Set(cleanEvents(plan.profile && plan.profile.events).map(e => e.date).filter(x => x !== plan.raceDate));
  const paused = date => ps.some(x => date >= x.from && date <= x.to), touched = new Set();
  const ss = date => { const d = dayOf(plan, date); return d ? d.sessions : []; };
  const hard = date => ss(date).some(s => !s.skipped && isHard(s)) || evs.has(date);
  const warn = date => { const p = addDays(date, -1), n = addDays(date, 1), S = ss(date); let c = 0;
    if (S.some(s => !s.skipped && isHard(s)) && (hard(p) || hard(n))) c++;
    if (S.some(isLong) && ss(p).some(isLegs)) c++;
    if (S.some(isLegs) && ss(n).some(isLong)) c++;
    return c; };
  plan.weeks.forEach((w, wi) => w.days.forEach(d => {
    if (!bs.has(d.date) || paused(d.date) || preStart(plan, d.date)) return;
    const mv = d.sessions.map((s, i) => ({s, i})).filter(x => x.s.type !== "race" && !x.s.skipped);
    if (!mv.length) return;
    d.busy = 1; touched.add(wi);
    mv.sort((a, b) => (isHard(b.s) ? 1 : 0) - (isHard(a.s) ? 1 : 0) || a.i - b.i);   // hard sessions pick first
    const gone = new Set();
    mv.forEach(({s, i}) => {
      const cands = s.cls ? [] : w.days.filter(t => t.date !== d.date && !bs.has(t.date) && !paused(t.date) && !preStart(plan, t.date) && !evs.has(t.date) && !t.sessions.some(x => x.type === "race")
        && !(isHard(s) && t.sessions.some(x => !x.skipped && isHard(x)))
        && !t.sessions.some(x => !x.skipped && (isRunSess(s) ? isRunSess(x) : s.type === "lift" ? x.type === "lift" : false)));
      const rank = cands.map(t => { const b = warn(t.date); t.sessions.push(s); const a = warn(t.date); t.sessions.pop();
        return {t, k: [a > b ? 1 : 0, t.sessions.some(x => !x.skipped) ? 1 : 0, t.date > d.date ? 0 : 1, Math.abs(daysBetween(d.date, t.date))]}; });
      rank.sort((x, y) => { for (let j = 0; j < 4; j++) if (x.k[j] !== y.k[j]) return x.k[j] - y.k[j]; return 0; });
      if (rank.length){ rank[0].t.sessions.push({...s, busyFrom: d.date}); gone.add(i); }
      else { s.skipped = 1; s.busy = 1; }
    });
    d.sessions = d.sessions.filter((s, i) => !gone.has(i));
  }));
  touched.forEach(i => weekTotals(plan.weeks[i]));
  return plan;
}
function easeEvent(s, ev){
  const why = "Easier the day before " + ev + ": keep your legs fresh.";
  if ((s.type === "easy" || s.type === "long" || s.type === "workout") && s.mi > 0){
    const mi = Math.max(1, half(Math.min(s.mi, 5))), n = {type: "easy", title: "Easy run · " + mi + " mi", mi, k: "E", steps: [["Easy, you should be able to talk", mi, "E"]], why, was: s.title, o: s.o};
    if (s.min) n.min = Math.max(10, Math.round(s.min * mi / s.mi));
    if (s.busyFrom) n.busyFrom = s.busyFrom;
    return n;
  }
  const min = Math.min(s.min || 30, 30), nm = {bike: "ride", swim: "swim"}[s.type] || "circuit";
  return {type: s.type === "hyrox" ? "cardio" : s.type, title: "Easy " + nm + " · " + min + " min", min, mi: 0, steps: [["Easy and relaxed, keep it light", null, null]], why, was: s.title, o: s.o};
}
// an added race's distance from its name (NEW22), so the week's miles count it: "10K", "Half marathon", "Turkey Trot 5k"...
const eventMi = nm => { const t = String(nm || "").toLowerCase(); return /\b50\s*k\b|ultra/.test(t) ? 31 : /half/.test(t) ? 13.1 : /marathon|26\.2/.test(t) ? 26.2 : /\b10\s*k\b|10,?000/.test(t) ? 6.2 : /\b5\s*k\b|5,?000/.test(t) ? 3.1 : /\b15\s*k\b/.test(t) ? 9.3 : /\b10\s*mi(le)?s?\b/.test(t) ? 10 : /\bmile\b/.test(t) ? 1 : 0; };
function afterEvent(s, ev){
  const why = "The day after " + ev + ": short and easy so your legs recover.";
  if ((s.type === "easy" || s.type === "long" || s.type === "workout") && s.mi > 0){
    const mi = Math.max(2, half(Math.min(s.mi * .5, 5))), n = {type: "easy", title: "Recovery run · " + mi + " mi", mi, k: "E", steps: [["Very easy, slower than usual", mi, "E"]], why, was: s.title, o: s.o};
    if (s.min) n.min = Math.max(10, Math.round(s.min * mi / s.mi));
    return n;
  }
  return easeEvent(s, ev);
}
function applyEvents(plan){
  const evs = cleanEvents(plan.profile && plan.profile.events).filter(e => e.date !== plan.raceDate); if (!evs.length) return plan;
  const by = {}; evs.forEach(e => { by[e.date] = e; });
  plan.weeks.forEach(w => {
    let changed = false;
    const tookRest = [];   // NEW22: added races that landed on a rest day
    w.days.forEach(d => {
      if (preStart(plan, d.date)) return;
      const e = by[d.date], nx = by[addDays(d.date, 1)], pv = NEW22 && by[addDays(d.date, -1)], nx2 = NEW22 && by[addDays(d.date, 2)];
      if (e && NEW22 && !d.sessions.some(s => !s.skipped)) tookRest.push(d.date);
      if (e){
        d.event = {name: e.name};
        d.sessions = [{type: "race", title: e.name, event: 1, mi: NEW22 ? eventMi(e.name) : 0, steps: [["Race day: warm up easy, then race your race", null, null]], why: "A race you added. The day before " + (NEW22 ? "and the day after are" : "is") + " kept easy.", o: d.date + "-0"}];
        changed = true;
      } else if (nx && d.sessions.some(s => !s.skipped && s.type !== "race" && isHard(s))){
        d.sessions = d.sessions.map(s => !s.skipped && s.type !== "race" && isHard(s) ? easeEvent(s, nx.name) : s); changed = true;
      } else if (pv && d.sessions.some(s => !s.skipped && s.type !== "race" && (isHard(s) || (s.mi || 0) > 6))){
        // NEW22: the day after an added race is easy (a 10K Saturday was followed by a 20 mi long run Sunday)
        d.sessions = d.sessions.map(s => !s.skipped && s.type !== "race" && (isHard(s) || (s.mi || 0) > 6) ? afterEvent(s, pv.name) : s); changed = true;
      } else if (nx2 && d.sessions.some(s => !s.skipped && s.type === "workout" && !s.base)){
        // NEW22: no hard workout two days before an added race either
        d.sessions = d.sessions.map(s => !s.skipped && s.type === "workout" && !s.base ? easeEvent(s, nx2.name) : s); changed = true;
      }
    });
    // NEW22 (Dec 21, plan check): a race added on the week's only rest day used to leave the week with none (a marathon plan with
    // a 5K and a 10K added). The day before that race, or else the day after, becomes the rest day: it was already kept easy.
    const free = x => !x.sessions.some(s => !s.skipped);
    tookRest.forEach(date => {
      if (w.days.some(x => free(x) && !x.event)) return;
      const c = [addDays(date, -1), addDays(date, 1)].map(t => w.days.find(x => x.date === t)).find(x => x && !x.event && !preStart(plan, x.date) && !x.sessions.some(s => s.type === "race"));
      if (c){ c.sessions = []; c.restFor = by[date].name; changed = true; }
    });
    if (changed) weekTotals(w);
  });
  return plan;
}
/* a proposed time-off entry, checked in plain words: "" when it is fine. entry.was = the `from` of the entry being edited (left out of the overlap check) */
function pauseCheck(list, entry, today){
  const e = entry || {};
  if (!okDate(e.from)) return "Pick the day your time off starts.";
  if (!(e.was && e.from === e.was) && daysBetween(e.from, today) > 7) return "Time off can start up to 7 days back. Pick a more recent day.";
  let to = e.to;
  if (e.open) to = addDays(e.from, OPEN_MAX - 1);
  else {
    if (!okDate(to)) return "Pick the day your time off ends, or choose until I'm back.";
    if (to < e.from) return "The end day is before the start day.";
    if (to < today) return "The end day has already passed. Pick today or a later day.";
    if (daysBetween(e.from, to) >= PAUSE_MAX) return "Time off can be up to " + Math.floor(PAUSE_MAX / 7) + " weeks. Pick an earlier end day.";
  }
  const hit = cleanPauses(list).find(x => x.from !== e.was && e.from <= x.to && to >= x.from);
  return hit ? "That overlaps your time off from " + fmtD(hit.from) + " to " + fmtD(hit.to) + ". Change that one instead." : "";
}
/* ============ options when the planned workout doesn't fit ============
   alternatives(plan, s): sessions that do the same job a different way, each with a plain-words note.
   Built from the plan's own workout library and paces, so nothing here is a new training idea. */
const GOAL_LIB = g => ["5k", "10k", "half", "marathon", "50k", "fitness"].includes(g) ? g : "10k";
const WHY_K = k => k === "T" ? "Threshold work raises the pace you can hold for a long time." : k === "M" || k === "H" || k === "G" ? "Locks in the rhythm of race pace." : "Short, fast reps build speed and running economy.";
function workoutShape(w, work){                 // a library workout sized to about `work` miles of hard running
  w = {...w};
  if (w.reps) w.reps = Math.max(2, Math.min(w.reps + 2, Math.round(work * 1609.34 / w.m)));
  else w.cont = Math.max(2, Math.min(w.cont + 2, Math.round(work)));
  const wk = w.cont ? w.cont : w.reps * w.m / 1609.34, mi = half(1.5 + wk + 1);
  return {type: "workout", title: w.name + " · " + mi + " mi", mi, k: w.k, why: WHY_K(w.k),
    steps: [["Warm up 1.5 mi easy + 4 strides", 1.5, "E"],
      [w.cont ? w.cont + " mi at " + PNAME[w.k] : w.reps + " × " + (w.m >= 1600 ? (w.m === 1609 ? "1 mi" : half(w.m / 1609.34) + " mi") : w.m + " m") + " at " + PNAME[w.k] + (w.rest ? ", " + w.rest + " between" : ""), wk, w.k],
      ["Cool down 1 mi easy", 1, "E"]]};
}
function libWorkouts(goal, P){ const out = [], seen = {}; for (let i = 0; i < 4; i++){ const w = workoutFor(GOAL_LIB(goal), "Build", i, P); if (w && !seen[w.name + (w.cont || w.reps)]){ seen[w.name + (w.cont || w.reps)] = 1; out.push(w); } } return out; }
const LIFT_NOTE = {lower: "Barbell lower body.", upper: "Barbell and pull-ups, upper body.", easyA: "Dumbbells only, full body.", easyB: "Dumbbells or bands, full body.", full: "Full body in one session.", dura: "Single-leg strength for running legs.", size: "Upper-body muscle, higher reps."};
const liftSession = key => ({type: "lift", title: LIFTS[key].title, mi: 0, steps: LIFTS[key].steps.map(x => [x, null, null]), why: "Strength keeps you durable and holds on to muscle while training volume climbs."});
const SPORT_WORD = {bike: "ride", swim: "swim", cardio: "circuit", walk: "walk", hyrox: "HYROX session"};
function alternatives(plan, s){
  const out = [], P = plan.P, add = (x, note) => { if (s.min && s.mi && x.mi && !x.min) x = {...x, min: Math.max(10, Math.round(s.min * x.mi / s.mi))};   // plans that count hours keep the time
    const c = cleanSession(x); if (c && c.title !== s.title && !out.some(o => o.title === c.title)) out.push({...c, note}); };
  if (!s || s.type === "race") return out;
  const mins = Math.max(15, Math.round(sessionMinutes(plan, s) / 5) * 5);
  if (s.type === "workout" && s.mi){
    const work = Math.max(1.5, s.mi - 2.5), name = String(s.title).split(" · ")[0];
    if (s.base){
      const e = Math.max(1.5, half(s.mi - 1.5));
      add({type: "workout", base: true, title: "Progression run · " + (e + 1.5) + " mi", mi: e + 1.5, k: "T", why: "Base weeks build strength and form before the harder work starts.", steps: [["Easy " + e + " mi", e, "E"], ["Last 1.5 mi steady", 1.5, "T", 15]]}, "From your plan's base weeks: easy, then a steady finish.");
      add({type: "workout", base: true, title: "Hill sprints · " + s.mi + " mi", mi: s.mi, k: "E", why: "Base weeks build strength and form before the harder work starts.", steps: [["Easy " + s.mi + " mi", s.mi, "E"], ["8 × 15 s hill sprints, walk back down", null, null]]}, "From your plan's base weeks: an easy run with short hill sprints.");
    } else libWorkouts(plan.profile.goal, P).filter(w => w.name !== name).map(w => workoutShape(w, work)).filter(x => x.mi <= s.mi + 1.5).slice(0, 3).forEach(x => add(x, "From your plan's own workouts: about the same amount of hard running, in a different shape."));
    const fm = Math.max(4, s.mi);
    add({type: "workout", base: true, title: "Fartlek · " + fm + " mi", mi: fm, k: "I", why: "Short, fast reps build speed and running economy.",
      steps: [["Warm up 1 mi easy", 1, "E"], ["8 × 1 min quick / 1 min easy", 2, "I"], ["Easy to finish", Math.max(1, fm - 3), "E"]]}, "No track or measured loop needed. Run the quick minutes by feel.");
    add({type: "easy", title: "Easy run · " + s.mi + " mi", mi: s.mi, k: "E", why: "Easy miles build your base without adding fatigue.", steps: [["Easy, you should be able to talk", s.mi, "E"]]}, "Same miles without the hard running, for a day your body says no.");
  } else if ((s.type === "easy" || s.type === "long") && s.mi){
    const long = s.type === "long", k = long ? "L" : "E";
    add({type: s.type, title: (long ? "Long run-walk · " : "Run-walk · ") + s.mi + " mi", mi: s.mi, k, why: "Walk breaks keep the effort easy and the miles the same.", steps: [["Repeat: run 4 min easy, walk 1 min", s.mi, k]]}, "Same distance with walk breaks. Good on tired legs or coming back from time off.");
    if (long && s.mi >= 6){ const a = half(s.mi * .6), b = half(s.mi - a);
      add({type: "long", title: "Long run, split · " + s.mi + " mi", mi: s.mi, k: "L", why: "Same miles in two easy runs.", steps: [["Morning: " + a + " mi easy", a, "L"], ["Later: " + b + " mi easy", b, "L"]]}, "For a day without one long block of time. One continuous run trains more, so use this when you have to."); }
    const sh = Math.max(2, half(s.mi * (long ? .75 : .5)));
    if (sh < s.mi) add({type: s.type, title: (long ? "Shorter long run · " : "Short easy run · ") + sh + " mi", mi: sh, k, why: "Less distance for a tired or busy day.", steps: [[long ? "Easy, conversational the whole way" : "Easy, you should be able to talk", sh, k]]}, (long ? "Three-quarters" : "Half") + " of the distance, for a tired or busy day.");
    if (!long) add({type: "bike", title: "Easy ride · " + mins + " min", min: mins, why: "Easy aerobic work without the impact of running.", steps: [["Easy spin for " + mins + " min, you should be able to talk", null, null]]}, "About the same time on a bike, with no pounding. For sore legs or bad weather.");
    if (!long) add({type: "walk", title: "Brisk walk · " + mins + " min", min: mins, why: "Keeps you moving on a day running isn't possible.", steps: [["Brisk walk for " + mins + " min", null, null]]}, "When running isn't possible today. Lighter than the run it replaces.");
  } else if (s.type === "lift"){
    const t = String(s.title).toLowerCase(), order = /lower|legs/.test(t) ? ["dura", "easyA", "easyB", "full"] : /upper/.test(t) ? ["size", "easyA", "easyB", "full"] : ["easyA", "easyB", "lower", "upper"];
    order.forEach(key => add(liftSession(key), LIFT_NOTE[key]));
  } else if (s.min){
    const w = SPORT_WORD[s.type] || "session", sh = Math.max(15, Math.round(s.min * .6 / 5) * 5);
    add({type: s.type, title: "Easy " + w + " · " + s.min + " min", min: s.min, why: "Same time at an easy effort.", steps: [["Easy effort the whole way for " + s.min + " min, you should be able to talk", null, null]]}, "Same time, easy effort, for a day the planned intensity isn't there.");
    if (sh < s.min) add({type: s.type, title: "Short " + w + " · " + sh + " min", min: sh, why: "Less time for a busy day.", steps: [["Easy to steady for " + sh + " min", null, null]]}, "About 60% of the time, for a busy day.");
  }
  return out;
}
/* library(plan): everything a person can search: the plan's run workouts at their paces, the strength
   sessions, and simple easy sessions by time. */
/* Plyometric sessions (Dec 30, a member's request): only when the member picks one under Change workout; a plan never adds them. Jumps are
   kept to about 75 for the first one and 110 to 120 for the others (counted per foot contact), with sets short enough to land well. */
const PLYO_WHY = " Do them fresh, never the day before a hard run, and rest a full minute between sets. Skip them if your shins, knees or Achilles hurt.";
const PLYO = [
  {title: "Plyometrics for legs · first time", min: 20, note: "Low jumps you land and hold. Start here if jumping is new to you. Skip it if your shins, knees or Achilles hurt.", why: "Learn to land softly before you jump higher." + PLYO_WHY,
    steps: ["Low pogo hops 3 × 10", "Squat jumps, hold the landing 3 × 5", "Side-to-side line hops 2 × 10", "Standing broad jump, hold the landing 3 × 3"]},
  {title: "Plyometrics for legs · running", min: 25, note: "Hops and bounds for springier running. For people who already jump or lift. Skip it if your shins, knees or Achilles hurt.", why: "Quick, springy ground contacts, the way your legs work when you run." + PLYO_WHY,
    steps: ["Pogo hops 3 × 15", "Skips for height 3 × 10", "Single-leg hops 2 × 5 / leg", "Bounding 2 × 10"]},
  {title: "Plyometrics for legs · power", min: 25, note: "Box jumps and broad jumps for HYROX and field sports.", why: "Fewer, bigger jumps with full rest build power." + PLYO_WHY,
    steps: ["Pogo hops 3 × 15", "Box jumps, step down 4 × 5", "Lateral bounds 3 × 5 / side", "Broad jumps 4 × 4"]}
];
const plyoSessions = () => PLYO.map(x => ({type: "lift", title: x.title, mi: 0, min: x.min, steps: x.steps.map(t => [t, null, null]), why: x.why, note: x.note}));
function library(plan, o){
  const out = [], P = plan.P, seen = {}, add = (x, tags) => { const c = cleanSession(x); if (c && !seen[c.title]){ seen[c.title] = 1; out.push({...c, tags: (tags + " " + c.title + " " + c.steps.map(z => z[0]).join(" ")).toLowerCase()}); } };
  ["5k", "10k", "half", "marathon", "50k", "fitness"].forEach(g => libWorkouts(g, P).forEach(w => add(workoutShape(w, w.cont ? w.cont : w.reps * w.m / 1609.34), "run workout intervals speed track tempo threshold repeats " + g)));
  add({type: "workout", base: true, title: "Fartlek · 4 mi", mi: 4, k: "I", why: "Short, fast reps build speed and running economy.", steps: [["Warm up 1 mi easy", 1, "E"], ["8 × 1 min quick / 1 min easy", 2, "I"], ["Easy to finish", 1, "E"]]}, "run speed play no track");
  add({type: "workout", base: true, title: "Hill sprints · 4 mi", mi: 4, k: "E", why: "Base weeks build strength and form before the harder work starts.", steps: [["Easy 4 mi", 4, "E"], ["8 × 15 s hill sprints, walk back down", null, null]]}, "run hills strength");
  add({type: "workout", base: true, title: "Progression run · 5 mi", mi: 5, k: "T", why: "Base weeks build strength and form before the harder work starts.", steps: [["Easy 3.5 mi", 3.5, "E"], ["Last 1.5 mi steady", 1.5, "T", 15]]}, "run steady finish fast");
  [3, 4, 5, 6, 8].forEach(m => add({type: "easy", title: "Easy run · " + m + " mi", mi: m, k: "E", why: "Easy miles build your base without adding fatigue.", steps: [["Easy, you should be able to talk", m, "E"]]}, "run recovery jog"));
  [2, 3, 4].forEach(m => add({type: "easy", title: "Run-walk · " + m + " mi", mi: m, k: "E", why: "Walk breaks keep the effort easy.", steps: [["Repeat: run 4 min easy, walk 1 min", m, "E"]]}, "run beginner return walk breaks"));
  [10, 12, 14, 16].forEach(m => add({type: "long", title: "Long run · " + m + " mi", mi: m, k: "L", why: "Builds the aerobic engine and leg durability. Slow is correct here.", steps: [["Easy, conversational the whole way", m, "L"]]}, "run endurance"));
  if (o && o.plyo) plyoSessions().forEach(x => add(x, "plyometrics plyo jumps jumping hops bounds box power explosive"));
  Object.keys(LIFTS).forEach(k => add(liftSession(k), "strength lift gym weights " + LIFT_NOTE[k] + " " + k));
  [30, 45, 60, 90].forEach(m => add({type: "bike", title: "Easy ride · " + m + " min", min: m, why: "Easy aerobic work without the impact of running.", steps: [["Easy spin for " + m + " min, you should be able to talk", null, null]]}, "bike cycling spin cross-training trainer peloton"));
  [20, 30, 45].forEach(m => add({type: "swim", title: "Easy swim · " + m + " min", min: m, why: "Easy aerobic work with no impact.", steps: [["Easy continuous swimming for " + m + " min, rest at the wall when you need it", null, null]]}, "swim pool cross-training"));
  [30, 45, 60].forEach(m => add({type: "walk", title: "Brisk walk · " + m + " min", min: m, why: "Keeps you moving on a recovery day.", steps: [["Brisk walk for " + m + " min", null, null]]}, "walk hike recovery"));
  return out;
}
/* exercise swaps: same movement, different equipment. exAlts("Back squat") lists the others in its group. */
const EX_GROUPS = [
  ["Squat", ["Back squat", "Front squat", "Goblet squat", "Leg press", "Box squat", "Bodyweight squat"]],
  ["Hinge", ["Romanian deadlift", "Dumbbell Romanian deadlift", "Trap-bar deadlift", "Deadlift", "Single-leg RDL", "Hip thrust", "Glute bridge", "Single-leg glute bridge", "Kettlebell swing", "Nordic hamstring curl"]],
  ["Single leg", ["Walking lunge", "Reverse lunge", "Bulgarian split squat", "Split squat", "Step-ups", "Lateral lunge"]],
  ["Push", ["Bench press", "Dumbbell bench press", "Incline dumbbell press", "Push-ups", "Incline push-ups", "Machine chest press", "Dips"]],
  ["Overhead push", ["Overhead press", "Dumbbell shoulder press", "Landmine press", "Pike push-ups"]],
  ["Pull down", ["Pull-ups", "Chin-ups", "Assisted pull-ups", "Negative pull-ups", "Lat pulldown", "Band pulldown", "Inverted row"]],
  ["Row", ["Dumbbell row", "Single-arm row", "Cable row", "Barbell row", "Band row", "Inverted row", "Lat pulldown or band row"]],
  ["Calves", ["Calf raise", "Single-leg calf raise", "Seated calf raise"]],
  ["Core", ["Plank", "Side plank", "Copenhagen plank", "Short-lever Copenhagen plank", "Dead bug", "Bird dog", "Pallof press", "Hollow hold"]],
  ["Shoulders", ["Lateral raise", "Cable lateral raise", "Face pull", "Rear-delt fly"]],
  ["Carry", ["Farmer's carry", "Suitcase carry", "Dead hang"]],
  ["Arms", ["Curls + triceps", "Arms superset", "Dumbbell curl", "Hammer curl", "Triceps pushdown", "Overhead triceps extension"]]
];
const exNorm = x => String(x).toLowerCase().replace(/[^a-z]+/g, " ").replace(/\b(dumbbell|db|barbell|weighted)\b/g, " ").replace(/s\b/g, "").replace(/\s+/g, " ").trim();
function exGroup(name){
  const n = exNorm(name); let g = EX_GROUPS.find(([, xs]) => xs.some(x => exNorm(x) === n || x.toLowerCase() === String(name).toLowerCase()));
  if (!g) g = EX_GROUPS.find(([, xs]) => xs.some(x => { const y = exNorm(x); return y && n && (n.includes(y) || y.includes(n)); }));
  return g || null;
}
function exAlts(name){ const g = exGroup(name); return g ? {group: g[0], list: g[1].filter(x => x.toLowerCase() !== String(name).toLowerCase())} : {group: "", list: []}; }
const exAll = () => EX_GROUPS.reduce((a, [g, xs]) => a.concat(xs.map(x => ({name: x, group: g}))), []);

const stepText = s => (s.steps || []).map(x => Array.isArray(x) ? x[0] : x).join(" ");
const isHard = s => s.cls ? s.type === "hyrox" : s.type === "long" || (!!s.long && s.type !== "lift") || s.type === "race" || s.type === "hyrox" || (s.type === "workout" && !s.base) ||
  ((s.type === "bike" || s.type === "swim" || s.type === "cardio") && /long|hard|threshold|interval|race effort|tempo|7–8/i.test(s.title + " " + stepText(s)));
const isLong = s => s.type === "long" || (s.type !== "lift" && (!!s.long || /^long/i.test(s.title || "")));
const isLegs = s => s.type === "lift" && !s.cls && /lower|legs|full body/i.test(s.title || "") && !/light/.test(s.title || "");
/* which muscles a strength day works: "l" legs, "u" upper body, both when the name says neither or full body; none in a light week */
const liftOf = s => { const t = s.title || ""; return s.type !== "lift" || s.skipped || /· light/.test(t) ? "" : /upper/i.test(t) ? "u" : /lower|legs/i.test(t) ? "l" : "ul"; };
/* The warnings for the days in `on`, in plain words. S = {date: sessions}. soft: also the two strength rules of Dec 30 (a member moved
   lower body to Wednesday with full body on Thursday, and the sheet said "Fits your week"). */
function clashes(S, on, soft){
  const out = [], say = m => { if (!out.includes(m)) out.push(m); }, nm = d => DAYF[dow(d)].slice(0, 3) + " " + fmtD(d), any = (d, f) => (S[d] || []).some(f), hard = d => any(d, isHard), long = d => any(d, isLong), legs = d => any(d, isLegs);
  const lifts = d => (S[d] || []).map(liftOf).join(""), both = (a, b) => [...new Set(lifts(a))].filter(k => lifts(b).includes(k));
  for (const d of on){
    const prev = addDays(d, -1), next = addDays(d, 1);
    if (hard(d) && (hard(prev) || hard(next))){ const o = hard(prev) ? prev : next; say("Two hard days in a row (" + nm(d < o ? d : o) + " and " + nm(d < o ? o : d) + "). Keep the second one easy, or pick another day."); }
    if (long(d) && legs(prev)) say("Leg day the day before your long run (" + nm(prev) + "). Tired legs make the long run harder: swap the lift to after it if you can.");
    if (legs(d) && long(next)) say("Leg day the day before your long run (" + nm(d) + "). Tired legs make the long run harder: swap the lift to after it if you can.");
    if (soft) for (const [a, b] of [[prev, d], [d, next]]){
      const k = both(a, b); if (k.length) say("Strength two days in a row (" + nm(a) + " and " + nm(b) + "), and both work your " + (k.length > 1 ? "whole body" : k[0] === "l" ? "legs" : "upper body") + ". Leave a day between them if you can.");
      if (any(a, legHeavy) && any(b, s => hardRunS(s) && !isLong(s))) say("Leg day the day before a hard run (" + nm(a) + "). Heavy legs make it harder: put the lift after the run if you can."); }
  }
  return out;
}
const around = (plan, ds) => { const S = {}; ds.forEach(d => [-1, 0, 1].forEach(k => { const x = addDays(d, k), day = dayOf(plan, x); S[x] = day ? day.sessions : []; })); return S; };
/* what would go wrong if days a and b traded places: plain-words warnings, [] when the week still flows. hardOnly: without the strength rules */
function swapCheck(plan, a, b, dropA, hardOnly){        // dropA: a is a missed day, so what lands there is skipped, not trained
  const wi = weekIdx(plan, a), w = plan.weeks[wi];
  if (!w || Math.abs(weekIdx(plan, b) - wi) > 1) return ["Pick a day within a week of it."];
  const S = around(plan, [a, b]), on = dropA ? [b] : [a, b], before = clashes(S, on, !hardOnly), t = S[a]; S[a] = dropA ? [] : S[b]; S[b] = t;
  return clashes(S, on, !hardOnly).filter(m => !before.includes(m));   // only what this move adds, not what the week already had
}
/* the same for one workout of day a joining day b (moveOne) */
function oneCheck(plan, a, i, b){
  const wi = weekIdx(plan, a), d = dayOf(plan, a), s = d && d.sessions[i]; if (!s || !dayOf(plan, b) || Math.abs(weekIdx(plan, b) - wi) > 1) return ["Pick a day within a week of it."];
  const S = around(plan, [a, b]), before = clashes(S, [a, b], true), had = S[b].filter(x => !x.skipped), nm = DAYF[dow(b)].slice(0, 3) + " " + fmtD(b), run = x => ["easy", "long", "workout"].includes(x.type);
  S[a] = S[a].filter((x, k) => k !== i); S[b] = S[b].concat([s]); const out = clashes(S, [a, b], true).filter(m => !before.includes(m));
  if (s.type === "lift" ? had.some(x => x.type === "lift") : run(s) && had.some(run)) out.push("That makes two " + (s.type === "lift" ? "strength workouts" : "runs") + " on " + nm + ".");
  else if (isHard(s) && had.some(isHard)) out.push("That makes two hard workouts on " + nm + ".");
  return out;
}

/* ---------- a low recovery day changes itself (Dec 22, 2026, Build 11) ----------
   Matthew: "plans should change by themselves, thats the whole point of it being adaptive". When the readiness score is low
   (HP.readiness: level 1 = 50 to 69, level 2 = under 50 or under 5 h of sleep) today's open sessions become easier ones, for every
   plan type. easeOf is the one rule for what "easier" is; the app, the morning notification and the watch all use it:
   - level 1: a workout loses a rep (or a third of its steady part), a long or easy run, ride, swim or HYROX day is about a
     quarter shorter and easy, a lift drops a set. Level 2: easy and about half.
   - never a race, a walk under 30 min, the member's own sport practice, or a session they changed themselves.
   Saved like Change workout (profile.custom), so the food target, the watch and the coach follow, plus profile.autoEz
   [[date, level, 1 if the member put it back], ...]: put back once, a day stays put. A better score later in the morning (the
   check-in) puts the plan back. A level 1 day changes by itself at most 3 times in 7 days, so someone who always sleeps
   a bit short still trains for their race; a level 2 day always does. profile.autoAdj false = only suggest. Rule-based, no AI. */
const EASED = "Eased for a low recovery day.", EASE1_MAX = 3;
const HARD_EASED = "Eased after a hard workout.", saysWhy = (s, t) => !!(s && s.custom && String(s.why || "").startsWith(t));
const isLowEased = s => saysWhy(s, EASED), isHardEased = s => saysWhy(s, HARD_EASED);   // for a low score, or after a hard workout (below)
const isEased = s => isLowEased(s) || isHardEased(s);
function easeOf(s, level, p){
  if (!s || !(level > 0) || s.skipped || s.type === "race" || s.event || s.own || s.custom || ownPractice(p, s)) return null;
  if (s.back && level < 2) return null;   // already an easier one (back from time off, or something hurts): only a very low day takes more off
  const big = level > 1, f = big ? .5 : .75, hf = x => Math.max(1.5, half(x)), easy = (mi, name) => ({type: "easy", title: (name || "Easy run") + " · " + mi + " mi", mi, k: "E", steps: [["Easy, you should be able to talk", mi, "E"]]});
  let x = null;
  if (s.type === "workout" && s.mi > 0){
    if (big) x = easy(hf(s.mi * .5));
    else {
      let hit = false; const steps = (s.steps || []).map(z => { const st = z.slice(); if (hit) return st;
        const m = /^(\d+) × /.exec(st[0] || ""), n = m ? +m[1] : 0;
        if (n > 1){ hit = true; st[0] = String(st[0]).replace(/^\d+/, String(n - 1)); if (st[1] > 0) st[1] = Math.round(st[1] * (n - 1) / n * 100) / 100; }
        else if (!m && st[1] >= 1.5 && st[2] && st[2] !== "E" && st[2] !== "L"){ hit = true; const mi = Math.max(1, half(st[1] * .67)); st[0] = String(st[0]).replace(/^[\d.]+ mi\b/, mi + " mi"); st[1] = mi; }
        return st; });
      const mi = hit ? half(steps.reduce((t, z) => t + (+z[1] || 0), 0)) : 0;
      if (hit && mi > 0 && mi <= s.mi){ const reps = /^(\d+) × /.exec(s.title), r2 = steps.map(z => /^(\d+) × /.exec(z[0])).find(Boolean);
        x = {type: "workout", title: reps && r2 ? s.title.replace(/^\d+/, r2[1]) : s.title.replace(/ · [\d.]+ mi$/, " · " + mi + " mi"), mi, k: s.k, steps, ...(s.base ? {base: 1} : {})}; }
      else x = easy(s.mi);
    }
  }
  else if (s.type === "long" && s.mi > 0){ const mi = hf(s.mi * f); x = big ? easy(mi) : {type: "long", title: "Shorter long run · " + mi + " mi", mi, k: "L", steps: [["Easy, conversational the whole way", mi, "L"]]}; }
  else if (s.type === "easy" && s.mi >= 3) x = easy(hf(s.mi * f), "Short easy run");
  else if (s.type === "lift") x = fewerSets(s, big);
  else if (s.type === "walk"){ if (big && s.min >= 30){ const min = Math.max(15, Math.round(s.min * .5 / 5) * 5); x = {type: "walk", title: "Easy walk · " + min + " min", min, steps: [["Gentle pace. Turn back early if you feel worse", null, null]]}; } }
  else if (s.min >= 20 && !(s.mi > 0)){ const min = Math.max(15, Math.round(s.min * f / 5) * 5), w = {bike: "ride", swim: "swim", easy: "run"}[s.type] || "session";
    x = {type: s.type === "hyrox" ? "cardio" : s.type, title: "Easy " + w + " · " + hm(min), min, steps: [["Easy effort the whole way, you should be able to talk", null, null]]}; }
  if (!x) return null;
  if (s.min && x.mi && s.mi) x.min = Math.max(10, Math.round(s.min * x.mi / s.mi));
  if (x.title === s.title && JSON.stringify(x.steps) === JSON.stringify(s.steps)) return null;
  return cleanSession({type: x.type, title: x.title, mi: x.mi, min: x.min, k: x.k, base: x.base, steps: x.steps, why: EASED + " The plan had: " + s.title + "."});
}
// what easing today would change: [[session key, easier session, index]]. isOpen(i): not done and nothing logged for it
function easeList(plan, date, level, isOpen){
  const d = dayOf(plan, date); if (!d || d.paused || d.pre || preStart(plan, date) || !(level > 0) || d.sessions.some(s => s.type === "race" && !s.skipped)) return [];
  return d.sessions.map((s, i) => !s.o || (isOpen && !isOpen(i)) ? null : [s.o, easeOf(s, level, plan.profile), i]).filter(x => x && x[1]);
}
const autoAdjOn = p => !!p && p.autoAdj !== false && p.adapt !== false && !p.sample;
const cleanEz = l => (Array.isArray(l) ? l : []).filter(x => Array.isArray(x) && isoOk(x[0]) && (x[1] === 0 || x[1] === 1 || x[1] === 2)).slice(-30);
function easeSet(custom, list, date){   // the new profile.custom, or null when there's no room for more
  const cu = {...(custom && typeof custom === "object" && !Array.isArray(custom) ? custom : {})}; Object.keys(cu).forEach(k => { if (k.slice(0, 10) < addDays(date, -45)) delete cu[k]; });
  list.forEach(x => { const c = {...x[1]}; delete c.custom; cu[x[0]] = c; });
  return Object.keys(cu).length > 80 ? null : cu;
}
/* o: {date, r: readiness or null, isOpen(i), acts, build(profile): the plan as the caller builds it}. Returns null when nothing changes, else
   {kind: "ease" | "back", profile, list: [[key, session, index]], level} for the caller to save. */
function autoEase(plan, o){
  const p = plan && plan.profile, date = o && o.date, r = o && o.r; if (!p || !r || !autoAdjOn(p)) return null;
  const d = dayOf(plan, date); if (!d || d.paused || d.pre || preStart(plan, date)) return null;
  const ez = cleanEz(p.autoEz), rec = ez.find(x => x[0] === date), now = rec ? rec[1] : 0; if (rec && rec[2]) return null;
  const level = r.level, isOpen = o.isOpen || (() => true), eased = d.sessions.map((s, i) => isLowEased(s) ? i : -1).filter(i => i >= 0);
  if (level === now || (!rec && eased.length)) return null;                       // nothing new, or eased by hand already
  if (rec && now > 0 && (!eased.length || eased.some(i => !isOpen(i)))) return null;   // changed by the member since, or already trained
  if (level === 1 && !now && ez.filter(x => x[0] < date && x[0] >= addDays(date, -6) && x[1] === 1 && !x[2]).length >= EASE1_MAX) return null;
  // a very low day goes deeper than the small cut after a hard workout, and starts from the plan's own session
  const deep = level > 1 && d.sessions.some((s, i) => isHardEased(s) && isOpen(i));
  let base = plan, cu = {...(p.custom || {})};
  if (eased.length || deep){ d.sessions.forEach((s, i) => { if ((isLowEased(s) || (deep && isHardEased(s) && isOpen(i))) && s.o) delete cu[s.o]; }); const q = {...p, custom: cu}; if (!Object.keys(cu).length) delete q.custom; base = o.build ? o.build(q) : buildPlan(q, date); }
  const list = level > 0 ? easeList(base, date, level, isOpen) : []; if (!list.length && !eased.length) return null;
  cu = easeSet(cu, list, date); if (!cu) return null;
  const profile = {...p, custom: cu, autoEz: ez.filter(x => x[0] !== date).concat([[date, level]]).slice(-30)}; if (!Object.keys(cu).length) delete profile.custom;
  if (deep) profile.autoHd = cleanHd(p.autoHd).filter(x => x[0] !== date);   // a better score later looks at the hard workout again
  return {kind: list.length ? "ease" : "back", profile, list, level};
}
// the member puts today back: the sessions return and the day is left alone from then on
function easeUndo(plan, date){
  const p = plan.profile, cu = {...(p.custom || {})}, d = dayOf(plan, date), ez = cleanEz(p.autoEz), rec = ez.find(x => x[0] === date);
  if (d) d.sessions.forEach(s => { if (isEased(s) && s.o) delete cu[s.o]; });
  const profile = {...p, custom: cu, autoEz: ez.filter(x => x[0] !== date).concat([[date, rec ? rec[1] : 0, 1]]).slice(-30)}; if (!Object.keys(cu).length) delete profile.custom;
  const hd = cleanHd(p.autoHd), h = hd.find(x => x[0] === date); if (h) profile.autoHd = hd.map(x => x === h ? [x[0], x[1], 1] : x);
  return profile;
}

/* ---------- after a hard workout, the next day's session follows (Dec 30, 2026, Build 13, held as `hardnext`) ----------
   Boss: "It should be for every hard workout too like we should be aware of the next training session". Yesterday's workout is
   compared with what is normal for this person. When it was harder than that, and today's planned session is hard on the same part
   of the body, today loses a rep, a set or about a fifth. Anything else stays as planned, and nothing is said.
   - hard = they rated it 8 or more and above their own usual rating; their heart rate says the same (never for lifting); it was half
     as much again as their usual and longer than planned; it was a big extra on top of the plan; or a race. A planned hard
     session done as planned, without a rating, is not a surprise: the plan already allows for it.
   - never the long session, a race, race week or a taper, a day off, a class, their own practice, a session they changed, or one the
     plan has already made lighter (s.adj, s.adapt, s.back, a low recovery day).
   - at most HARD_MAX days in 7. Undo leaves the day alone, for a low score too.
   Saved like a low recovery day: profile.custom, plus profile.autoHd [[date, reason, 1 if put back], ...], so the food target and the
   watch follow. Strava's rows never count (ownActs). o.garmin === false leaves out Garmin's until Garmin has had its notice.
   Rule-based, no AI. tests/plan_hard_next.mjs */
const HARD_MAX = 2, HARD_CODES = ["legs", "upper", "bigrun", "run", "ride", "swim", "hyrox", "race", "other"];
const cleanHd = l => (Array.isArray(l) ? l : []).filter(x => Array.isArray(x) && isoOk(x[0]) && HARD_CODES.includes(x[1])).slice(-30);
const HARD_LEAD = {legs: "Heavy legs yesterday", upper: "Hard upper body day yesterday", bigrun: "Big run yesterday", run: "Hard run yesterday", ride: "Hard ride yesterday", swim: "Hard swim yesterday", hyrox: "Hard HYROX session yesterday", race: "You raced yesterday", other: "Hard workout yesterday"};
const HARD_LEGS = /^(Team sport|Racquet sport|Hike|HIIT|Combat sport|Snow & skate|Cardio machine|Rowing & paddling|Ride|Run)$/;
const fromGarmin = a => a.source === "garmin" || (a.source === "strava" && /"src":\s*"garmin"/.test(String(a.wear || "")));
const medianOf = l => { const x = l.slice().sort((a, b) => a - b), m = x.length >> 1; return x.length ? (x.length % 2 ? x[m] : (x[m - 1] + x[m]) / 2) : 0; };
function hardArea(a, s){   // [part of the body, reason], or null when we can't tell
  const k = kindOf(a), t = String((s && s.type === "lift" && k === "lift" ? s.title : a.name) || "").toLowerCase(), l = sportOf(a).label;
  if (/hyrox/.test(t) || (s && s.type === "hyrox")) return ["legs", "hyrox"];
  if (k === "run") return ["legs", "run"];
  if (k === "bike") return ["legs", "ride"];
  if (k === "swim") return ["upper", "swim"];
  if (k === "lift") return /lower|\blegs?\b|squat|glute|deadlift|full body/.test(t) ? ["legs", "legs"] : /upper|\bpush\b|\bpull\b|chest|\bback\b|\barms?\b|shoulder|bench/.test(t) ? ["upper", "upper"] : null;
  return HARD_LEGS.test(l) ? ["legs", "other"] : l === "Climbing" ? ["upper", "other"] : null;
}
// was the day before `date` harder than usual for this person? {area, code, lead, why, act} or null
function hardBefore(plan, acts, date, o){
  const y = plan && addDays(date, -1), day = y && dayOf(plan, y); if (!day) return null;
  const p = plan.profile || {}, mh = maxHrFor(p), own = ownActs((o && o.garmin === false) ? (acts || []).filter(a => !fromGarmin(a)) : acts).filter(a => a.minutes > 0 && !isChore(a)).map((a, i) => ({...a, _h: i}));
  const m = dayMatches(plan, own, y), group = a => kindOf(a) === "other" ? "other " + sportOf(a).label : kindOf(a), saidOf = a => actRpe(a), from = addDays(y, -42);
  const hrOf = a => !saidOf(a) && kindOf(a) !== "lift" && a.avg_hr > 0 && mh > 0 ? effortOf(a, mh) : 0;
  let best = null;
  for (const a of own.filter(x => x.date === y && x.minutes >= 20)){
    const j = Object.keys(m).find(i => m[i]._h === a._h), s = j == null ? null : day.sessions[j], at = hardArea(a, s), raced = (s && s.type === "race" && !s.skipped) || a.tag === "race";
    if (!at && !raced) continue;
    const past = own.filter(x => x.date < y && x.date >= from && group(x) === group(a)), said = saidOf(a), hr = hrOf(a), l = loadOf(a, mh), min = Math.round(a.minutes);
    const word = {run: "runs", bike: "rides", swim: "swims", lift: "lifts"}[kindOf(a)] || "workouts like it";
    const rated = past.map(saidOf).filter(x => x > 0), usualSaid = rated.length >= 5 ? medianOf(rated) : 0, beats = past.map(hrOf).filter(x => x > 0), usualHr = beats.length >= 5 ? medianOf(beats) : 0;
    const usual = past.length >= 4 ? medianOf(past.map(x => loadOf(x, mh))) : 0, usualMin = past.length >= 4 ? Math.round(medianOf(past.map(x => x.minutes))) : 0, want = s ? sessionMinutes(plan, s) || 0 : 0;
    let why = "", w = 0;
    if (raced){ why = "You raced for " + hm(min) + "."; w = 5; }
    else if (said >= 10 || (said >= 8 && (!usualSaid || said >= usualSaid + 1))){ why = "You rated it " + said + " out of 10." + (usualSaid ? " You usually rate " + word + " about " + Math.round(usualSaid) + "." : ""); w = 4; }
    else if (hr >= 8 && (!usualHr || hr >= usualHr + 1)){ why = "Your heart rate averaged " + Math.round(a.avg_hr) + ", which is high for you."; w = 3; }
    else if (usual && l >= usual * 1.5 && l >= 240 && min >= 45 && min >= usualMin * 1.25 && (!want || min >= want * 1.2)){ why = "It took " + hm(min) + ". Your " + word + " are usually about " + hm(usualMin) + "."; w = 2; }
    else if (!s && ((Math.max(said, hr) >= 7 && min >= 40) || (!said && !hr && min >= 75 && sportOf(a).rpe >= 6))){ why = "It was " + hm(min) + " on top of your plan."; w = 1; }
    if (!w || (best && best.w >= w)) continue;
    const code = raced ? "race" : at[1] === "run" && (w === 2 || (s && s.type === "long")) ? "bigrun" : at[1];
    best = {area: raced ? "all" : at[0], code, lead: HARD_LEAD[code], why, act: a, w};
  }
  return best;
}
const raceSoon = (plan, date) => { for (let k = 0; k <= 7; k++){ const d = dayOf(plan, addDays(date, k)); if (d && d.sessions.some(s => s.type === "race" && !s.skipped)) return true; } return false; };
// which part of the body a session is hard on, or null when it's easy, protected or already lighter
function askArea(p, s){
  if (!s || !s.o || s.skipped || s.type === "race" || s.event || s.multi || s.hurt || s.ezOff || s.rest || s.back || s.adapt || s.adj || s.custom || s.cls || s.own || isLong(s) || ownPractice(p, s)) return null;
  if (s.type === "workout") return s.base ? null : "legs";
  if (s.type === "hyrox") return "legs";
  if (s.type === "lift") return isLegs(s) ? "legs" : /upper/i.test(s.title || "") && !/light/i.test(s.title || "") ? "upper" : null;
  return s.type === "bike" && isHard(s) ? "legs" : s.type === "swim" && isHard(s) ? "upper" : null;
}
function hardOf(s, p, plan){
  const x = s.type === "workout" ? easeOf(s, 1, p) : s.type === "lift" ? fewerSets(s, false) : s.type === "hyrox" ? fewerRounds(s, .75) || easeOf(s, 1, p) : msScale(s, .8);
  if (!x || (x.title === s.title && JSON.stringify(x.steps) === JSON.stringify(s.steps))) return null;
  const c = cleanSession({type: x.type, title: x.title, mi: x.mi, min: x.min, k: x.k, base: x.base, steps: x.steps, why: HARD_EASED + " The plan had: " + s.title + "."});
  return c && sessionMinutes(plan, c) <= sessionMinutes(plan, s) ? c : null;
}
// what would change today: {why: hardBefore, list: [[session key, easier session, index]]} or null
function hardList(plan, o){
  const date = o && o.date, p = plan && plan.profile, d = p && dayOf(plan, date), w = d && plan.weeks[weekIdx(plan, date)]; if (!d || p.sample || p.adapt === false || d.paused || d.pre || preStart(plan, date) || !w || inTaper(w) || raceSoon(plan, date)) return null;
  if (!d.sessions.some(s => askArea(p, s))) return null;
  const h = hardBefore(plan, o.acts, date, o); if (!h) return null;
  const list = d.sessions.map((s, i) => { const a = askArea(p, s); return !a || (h.area !== "all" && h.area !== a) || (o.isOpen && !o.isOpen(i)) ? null : [s.o, hardOf(s, p, plan), i]; }).filter(x => x && x[1]);
  return list.length ? {why: h, list} : null;
}
const hardSave = (p, date, x) => { const cu = easeSet(p.custom, x.list, date); return cu && {...p, custom: cu, autoHd: cleanHd(p.autoHd).filter(y => y[0] !== date).concat([[date, x.why.code]]).slice(-30)}; };
// changed by itself: {kind: "hard", profile, list, why} for the caller to save, or null
function hardEase(plan, o){
  const p = plan && plan.profile; if (!p || !autoAdjOn(p)) return null;
  const hd = cleanHd(p.autoHd), date = o.date; if (hd.some(x => x[0] === date) || cleanEz(p.autoEz).some(x => x[0] === date && x[2])) return null;
  if (hd.filter(x => x[0] < date && x[0] >= addDays(date, -6) && !x[2]).length >= HARD_MAX) return null;
  const x = hardList(plan, o), profile = x && hardSave(p, date, x); return profile ? {kind: "hard", profile, list: x.list, why: x.why} : null;
}
// a new plan starts without the days this one changed by itself
function dropEased(prof){
  if (prof.custom){ const cu = Object.fromEntries(Object.entries(prof.custom).filter(([, c]) => ![EASED, HARD_EASED].some(t => String((c || {}).why || "").startsWith(t)))); if (Object.keys(cu).length) prof.custom = cu; else delete prof.custom; }
  delete prof.autoEz; delete prof.autoHd; return prof;
}

/* Self-adjusting week (Dec 21, 2026, Build 11; Matthew: "the plan reshuffles itself when you miss a day").
   A planned day from the last two days that wasn't done, skipped or moved goes on its own to the nearest open day from today on:
   a rest day in the same plan week. Never into the next week (Dec 22): that week has its own long run and its own miles, so a missed
   Sunday long run landing on Tuesday made two long runs and 15 to 35% more than planned; the member can still move it. Only a day that
   adds no new warning (swapCheck), never a busy, paused or race-side day, and never one already part of a move.
   Stored as an ordinary swap (profile.swaps, so reminders and the watch follow) plus profile.autoMv [[from, to], ...]: a day is
   only ever moved for the member once, so after Undo it stays put and the usual "Not checked off" card asks instead.
   Nothing here changes how a plan is built: an existing member's weeks only move when the app calls this and saves the swap.
   ok(date): the app's own "missed" test (nothing done or logged, after the plan's start). can(date): it can take a move. */
const AUTOMV_MAX = 30;
function autoShift(plan, today, ok, can){
  if (!plan || !plan.weeks || !today) return null;
  const p = plan.profile || {}, seen = new Set((Array.isArray(p.autoMv) ? p.autoMv : []).map(x => Array.isArray(x) ? x[0] : null));
  const swapped = new Set(), busy = new Set(Array.isArray(p.busy) ? p.busy : []);
  (Array.isArray(p.swaps) ? p.swaps : []).forEach(x => { if (Array.isArray(x)) x.forEach(d => swapped.add(d)); });
  const race = d => { const x = dayOf(plan, d); return !!x && x.sessions.some(s => s.type === "race"); };
  for (let k = 2; k >= 1; k--){                       // the older day first, so it takes the earlier open day
    const from = addDays(today, -k), d = dayOf(plan, from);
    if (!d || seen.has(from) || swapped.has(from) || busy.has(from) || d.paused || d.pre || d.preJoin) continue;
    if (!d.sessions.length || d.sessions.some(s => s.skipped || s.type === "race" || s.cls)) continue;   // a class can't move; a day partly skipped stays as the member left it
    if (ok && !ok(from)) continue;
    const wf = weekIdx(plan, from);
    // a day without strength beside strength first (Dec 30); when the week has none, the day it always went to
    for (const old of [false, true]) for (let j = 0; j <= 7; j++){
      const to = addDays(today, j), t = dayOf(plan, to);
      if (!t || weekIdx(plan, to) !== wf) break;
      if (t.sessions.length || t.paused || t.pre || t.preJoin || swapped.has(to) || busy.has(to) || race(addDays(to, -1)) || race(addDays(to, 1))) continue;
      if (can && !can(to)) continue;
      if (swapCheck(plan, from, to, true, old).length) continue;
      return {from, to};
    }
  }
  return null;
}

/* Strength two days in a row (Dec 30, a member's report): they moved Tuesday's strength to Wednesday and did it, and Thursday still had
   the next strength workout. That one is its own workout, so it's never changed for them; this finds a better day to offer.
   Only when a move put the two side by side (plans with 4 or more strength days pair some on purpose), only when both train the same
   muscles (lower then upper is fine), and only with a rest day in the same plan week that adds no warning and no new pair.
   done(date, i): the app's own "done" test. can(date): it can take a move. Returns {did, from, to} or null. */
const liftArea = s => /upper/i.test(s.title || "") ? "u" : /lower|legs/i.test(s.title || "") ? "l" : "ul";
const liftClash = (x, y) => !/· light/.test(x.title + y.title) && [...liftArea(x)].some(k => liftArea(y).includes(k));
function liftGap(plan, today, done, can){
  if (!plan || !plan.weeks || !today) return null;
  const lifts = d => { const x = dayOf(plan, d); return x && !x.paused ? x.sessions.map((s, i) => ({s, i})).filter(x => x.s.type === "lift" && !x.s.skipped) : []; };
  for (const did of [addDays(today, -1), today]){
    const from = addDays(did, 1), a = lifts(did).filter(x => done(did, x.i)), b = lifts(from).filter(x => !done(from, x.i)); if (!a.length || !b.length || !can(from)) continue;
    const eased = s => s.custom && /^Eased/.test(String(s.why || ""));   // already made lighter: nothing to offer
    const pair = b.some(y => !eased(y.s) && a.some(x => x.s.o && y.s.o && Math.abs(daysBetween(String(x.s.o).slice(0, 10), String(y.s.o).slice(0, 10))) !== 1 && liftClash(x.s, y.s)));
    if (!pair) continue;
    const wf = weekIdx(plan, from), mine = b.map(x => x.s);
    for (let j = 1; j <= 6; j++){
      const to = addDays(from, j), t = dayOf(plan, to); if (!t || weekIdx(plan, to) !== wf) break;
      if (t.sessions.length || t.paused || t.pre || !can(to) || (plan.profile.busy || []).includes(to)) continue;
      if ([-1, 1].some(k => { const n = addDays(to, k); return n !== from && lifts(n).some(x => mine.some(y => liftClash(x.s, y))); })) continue;
      if (swapCheck(plan, from, to).length) continue;
      return {did, from, to};
    }
  }
  return null;
}

/* Goal box (Nov 30, Matthew: "a typing spot where you can just put 'I want to get strong and get faster' or 'I want to run
   10 miles a weak and lose weight'"). Reads plain words on the phone, with simple rules: nothing is sent anywhere.
   Returns the setup answers it could tell, plus plain lines saying what it understood, or null when it couldn't tell. */
const goalFromText = raw => {
  let t = " " + String(raw || "").toLowerCase().replace(/[’']/g, "").replace(/\bweak\b|\bwk\b|\bwks\b/g, m => m === "wks" ? "weeks" : "week").replace(/[^a-z0-9.\s]/g, " ").replace(/\s+/g, " ") + " ";
  const W = {one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, once: 1, twice: 2};
  t = t.replace(/\b(one|two|three|four|five|six|seven|once|twice)\b/g, m => " " + W[m] + (m === "once" || m === "twice" ? " times" : "") + " ");
  const has = re => re.test(t), out = {}, said = [];
  // miles a week ("25 mile weeks", "10 miles a week", "40k a week")
  let wk = null; const mw = t.match(/(\d+(?:\.\d+)?)\s*(miles?|mi|kms?|kilometers?|k)\s*(?:a|per|each|every|\/)?\s*weeks?\b/) || t.match(/(\d+(?:\.\d+)?)\s*(miles?|mi|kms?|kilometers?|k)\s*weekly/);
  if (mw){ wk = +mw[1] * (/^k/.test(mw[2]) ? 0.621 : 1); t = t.replace(mw[0], " "); wk = Math.round(wk); if (!(wk > 0 && wk <= 150)) wk = null; }
  const race = has(/half\s*marathon|\b13\.1\b|\bhalf\b/) ? "half" : has(/\bmarathon\b|\b26\.2\b/) ? "marathon" : has(/\b50\s*k\b|\bultra\b/) ? "50k" : has(/\b10\s*k\b/) ? "10k" : has(/\b5\s*k\b/) ? "5k" : has(/\bhyrox\b/) ? "hyrox" : null;
  const strong = has(/strong|strength|\blift|weights|\bgym\b|muscle|\btone|toned|bulk|\bbuild\b|squat|bench|deadlift/);
  const running = !!race || wk != null || has(/\brun|running|\bjog|faster|speed|\bpace|\bmiles?\b|endurance|cardio/);
  const lose = has(/\blose|losing|weight loss|\bfat\b|\blean|\bcut\b|cutting|\bslim|\bshed|\bdrop\b/), gain = !lose && has(/\bgain|bulk|bigger|\bmass\b|put on (weight|size)|build muscle/);
  const take = res => { for (const re of res){ const m = t.match(re); if (m){ t = t.replace(m[0], " "); return Math.max(1, Math.min(7, +m[1])); } } return null; };
  const liftN = take([/(?:lift|lifting|gym|strength|weights)\D{0,14}?(\d)\s*(?:days?|x|times)(?:\s*(?:a|per|each)\s*week)?/, /(\d)\s*(?:days?|x|times)\s*(?:a |per )?(?:week )?(?:of )?(?:lifting|lift|gym|strength|weights)/]);
  const runN = take([/(?:run|running|cardio|jog)\D{0,14}?(\d)\s*(?:days?|x|times)(?:\s*(?:a|per|each)\s*week)?/, /(\d)\s*(?:days?|x|times)\s*(?:a |per )?(?:week )?(?:of )?(?:running|runs?|cardio)/]);
  const allN = take([/(\d)\s*(?:days?|x|times)\s*(?:a|per|each)\s*week/]) || (runN && liftN ? Math.min(7, runN + liftN) : runN);
  if (!race && !strong && !running && !lose && !gain) return null;
  const spread = {1: [5], 2: [2, 5], 3: [0, 2, 5], 4: [0, 2, 4, 6], 5: [0, 1, 3, 5, 6], 6: [0, 1, 2, 3, 5, 6], 7: [0, 1, 2, 3, 4, 5, 6]};
  if (race){
    out.goal = race; said.push("Train for a " + ({half: "half marathon", marathon: "marathon", "50k": "50K or ultra"}[race] || RACES[race].name) + ". Add your race date next.");
    if (wk != null){ out.weekly = wk; said.push("You run about " + wk + " mi a week now."); }
    out.lifts = liftN || (strong ? 3 : 2); said.push("Lift " + out.lifts + " days a week" + (strong ? ", to get stronger." : "."));
    if (lose || gain) said.push(lose ? "Lose weight: add a goal weight on the body step." : "Gain weight: add a goal weight on the body step.");
  } else if (strong || lose || gain){
    out.goal = "everyday"; out.bodyGoal = lose ? "lose" : gain ? "gain" : "maintain";
    said.push(lose ? "Lose weight, with food targets to match." : gain ? "Gain weight and muscle, with food targets to match." : "Get stronger and fitter.");
    out.lifts = liftN || (strong ? 3 : 2); said.push("Lift " + out.lifts + " days a week.");
    if (running){ out.cardio = "run";
      const keep = wk != null ? wk : has(/faster|speed|\bpace/) ? 15 : null;
      if (keep != null){ out.keepMi = Math.max(KEEP_MI[0], Math.min(KEEP_MI[1], keep)); said.push("Run about " + out.keepMi + " mi a week" + (wk == null ? " to get faster (change it on the next step)." : ".")); }
      else said.push("Running is your cardio.");
      if (out.keepMi >= 10 || has(/faster|speed/)) out.fitLevel = "regular"; }
  } else {
    out.goal = "fitness"; said.push("Run fitter, no race.");
    if (wk != null){ out.weekly = wk; said.push("About " + wk + " mi a week."); }
    out.lifts = liftN || 2; said.push("Lift " + out.lifts + " days a week to stay durable.");
  }
  const n = allN && (out.goal !== "everyday" || allN >= out.lifts) && (out.goal === "everyday" || allN >= 3) ? allN : null;
  if (n){ out.days = spread[n]; out.longDay = out.days.includes(6) ? 6 : out.days[out.days.length - 1]; said.push("Train " + n + " days a week."); }
  out.said = said; return out;
};

/* CSV export of a member's own workouts (Dec 3): one row per workout (runs, lifts, rides, swims, anything logged or synced),
   then one row per logged strength exercise. Distances in miles. Spreadsheet-safe: a field that starts with = + - @ gets a
   leading ' so Excel or Sheets never runs it as a formula, and the file starts with a BOM so Excel reads it as UTF-8. */
const CSV_COLS = ["Date", "Start time", "Type", "Sport", "Name", "Original name", "Distance (mi)", "Duration (h:mm:ss)", "Pace (min/mi)",
  "Avg HR (bpm)", "Max HR (bpm)", "Elevation (ft)", "Calories", "Effort (1-10)", "Treadmill or outside", "Tag", "Description", "Private note", "Shoes", "Source",
  "Exercise", "Weight (lb)", "Sets", "Reps", "Hit target"];
const CSV_TYPE = {run: "Run", lift: "Strength", bike: "Ride", swim: "Swim", other: "Other"};
const CSV_SRC = {manual: "Logged", strava: "Strava", garmin: "Garmin"};
const csvCell = v => { if (v == null) return ""; let s = String(v); if (s === "") return ""; if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
function activityCsv(acts, lifts, gear){
  const nz = x => +x > 0 ? x : "", shoes = {}; (gear || []).forEach(g => { if (g && g.id) shoes[g.id] = g.name; });
  const rows = (acts || []).filter(a => a && a.date && a.source !== "sample").slice()
    .sort((x, y) => (x.start_local || x.date + "T99").localeCompare(y.start_local || y.date + "T99")).map(a => {
      const secs = runSecs(a), mi = +a.mi > 0 ? Math.round(a.mi * 100) / 100 : "";
      return [a.date, (a.start_local || "").slice(11, 16), CSV_TYPE[a.type] || "Other", a.sport || "", a.name || "", a.src_name || "", mi,
        secs > 0 ? fmtTime(secs) : "", a.type === "run" && mi && secs > 0 ? fmtPace(secs / a.mi) : "", nz(a.avg_hr), nz(a.max_hr), nz(a.elev_ft), nz(a.cal),
        nz(a.rpe), a.venue || "", a.tag || "", a.descr || "", a.note || "", (a.gear_id && shoes[a.gear_id]) || "", CSV_SRC[a.source] || "Logged", "", "", "", "", ""];
    });
  const lrows = (lifts || []).filter(x => x && x.date && x.ex).slice().sort((x, y) => x.date.localeCompare(y.date) || String(x.ex).localeCompare(String(y.ex))).flatMap(x =>   // sets that differed: a line for each
    x.each ? x.each.map(([weight, reps]) => ({...x, weight, reps, sets: 1})) : [x]).map(x =>
    [x.date, "", "Strength exercise", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "Logged",
      x.ex, x.weight == null ? "" : x.weight, x.sets == null ? "" : x.sets, x.reps == null ? "" : x.reps, x.hit === 0 || x.hit === false ? "No" : "Yes"]);
  return "﻿" + [CSV_COLS].concat(rows, lrows).map(r => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

/* Calendar file of a member's planned workouts (RFC 5545), shared by the app's one-time download (Dec 1) and the
   Worker's live calendar link /api/cal/<token>.ics (Dec 6, Matthew: "every member's planned workouts show in Apple
   Calendar, Google Calendar and Outlook and keep updating when the plan changes"). Only the member's own plan goes in:
   titles, steps, paces and the why. Never a synced workout, a Strava field or anything about another member.
   o: {from, days, stamp (ms), time "HH:MM" or null (all-day events), tz (IANA: times in UTC for that zone; none: floating
   local time, for the phone's own file), skip(key) -> true to leave a session out, uid (prefix for the event ids),
   name (calendar name), refresh (true: ask calendar apps to check every 6 hours), alarm (minutes before, or 0), url} */
const icsEsc = t => String(t == null ? "" : t).replace(/\\/g, "\\\\").replace(/([,;])/g, "\\$1").replace(/\r?\n/g, "\\n").replace(/[\x00-\x08\x0b-\x1f\x7f]/g, "");
// fold a content line at 75 octets (UTF-8), never inside a character; each continuation starts with one space
function icsFold(line){
  const enc = s => unescape(encodeURIComponent(s)).length;   // UTF-8 byte length without TextEncoder (old Safari)
  if (enc(line) <= 75) return line;
  const out = []; let cur = "", n = 0, lim = 75;
  for (const ch of line){ const b = enc(ch); if (n + b > lim){ out.push(cur); cur = " "; n = 1; lim = 75; } cur += ch; n += b; }
  out.push(cur); return out.join("\r\n");
}
// UTC "YYYYMMDDTHHMMSSZ" for a wall-clock time in an IANA zone (two passes, so a DST change day lands right)
function zonedUtc(date, minutes, tz){
  const y = +date.slice(0, 4), mo = +date.slice(5, 7) - 1, d = +date.slice(8, 10), want = Date.UTC(y, mo, d, 0, minutes);
  const off = t => { const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", {timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit"}).formatToParts(new Date(t)).map(x => [x.type, x.value]));
    return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second) - t; };
  let t = want - off(want); t = want - off(t);
  return new Date(t).toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
}
function calIcs(plan, o){
  o = o || {};
  const from = o.from, days = o.days || 14, url = o.url || "https://app.milesetapp.com/#today";
  const tm = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(o.time || ""), base = tm ? +tm[1] * 60 + +tm[2] : null;
  const stamp = new Date(o.stamp || Date.now()).toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
  const local = (date, m) => { const x = new Date(Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10), 0, m)); return x.toISOString().slice(0, 16).replace(/[-:]/g, "") + "00"; };
  const at = (date, m) => o.tz ? zonedUtc(date, m, o.tz) : local(date, m);
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Mileset//Workouts//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", "X-WR-CALNAME:" + icsEsc(o.name || "Mileset workouts")];
  if (o.refresh) lines.push("X-WR-CALDESC:" + icsEsc("Your Mileset training plan. Updates on its own when your plan changes."), "REFRESH-INTERVAL;VALUE=DURATION:PT6H", "X-PUBLISHED-TTL:PT6H");
  if (o.tz && base != null) lines.push("X-WR-TIMEZONE:" + icsEsc(o.tz));
  let n = 0;
  for (let k = 0; k < days; k++){
    const d = addDays(from, k), day = dayOf(plan, d); if (!day || day.paused) continue;
    (day.sessions || []).forEach((s, i) => {
      if (s.skipped || (o.skip && o.skip(d + "-" + i))) return;   // a skipped or paused workout is not on the calendar
      const min = Math.max(20, Math.round(sessionMinutes(plan, s) / 5) * 5 || 45), short = String(s.title || "Workout").split(" ·")[0];
      const steps = (s.steps || []).filter(st => Array.isArray(st) && st[0]).map(st => {
        const k2 = st[2], P = plan.P || {}, pc = k2 && P[k2] != null ? (k2 === "E" || k2 === "L" ? pace(P, k2) : fmtPace(P[k2] + (st[3] || 0))) + "/mi" : "";
        return "- " + st[0] + (pc ? " (" + pc + ")" : ""); });
      // o.units (Dec 15, build 9 audit): a metric member's calendar read "Warm up 1.5 mi easy (9:46–10:36/mi)"; the plan's miles are
      // turned into their units here, the same way the app shows them (units.js). Imperial text is untouched.
      const tx = x => o.units && root.HU ? root.HU.text(x, o.units) : x;
      const desc = tx((steps.length ? steps.join("\n") + "\n\n" : "") + (s.why ? s.why + "\n\n" : "")) + "Open Mileset for the full workout: " + url;
      lines.push("BEGIN:VEVENT", "UID:" + (o.uid || "") + d + "-" + i + "@milesetapp.com", "DTSTAMP:" + stamp);
      if (base == null){ const nx = addDays(d, 1); lines.push("DTSTART;VALUE=DATE:" + d.replace(/-/g, ""), "DTEND;VALUE=DATE:" + nx.replace(/-/g, ""), "TRANSP:TRANSPARENT"); }
      else { const st0 = base + i * (min + 15); lines.push("DTSTART:" + at(d, st0), "DTEND:" + at(d, st0 + min)); }
      lines.push("SUMMARY:" + icsEsc(tx(short) + " (Mileset)"), "DESCRIPTION:" + icsEsc(desc), "URL:" + url);
      if (o.alarm && base != null) lines.push("BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:" + icsEsc(short), "TRIGGER:-PT" + o.alarm + "M", "END:VALARM");
      lines.push("END:VEVENT"); n++;
    });
  }
  lines.push("END:VCALENDAR");
  return {text: lines.map(icsFold).join("\r\n") + "\r\n", n};
}

/* ============ "Your improved plan is ready" (Dec 22, 2026, Build 11) ============
   Saved plans never change on their own, so a member who built theirs before the newest builder is offered it: a row on Today,
   what they have now next to what they'd get, and nothing saved until they tap. Everything here only reads and builds plans.
   planCheck: what's wrong with a plan's weeks from this week on, with the same rules as tests/plan_safe_build.mjs. A member's own
   choices (all 7 days picked) and the minimum-run rule (fewer runs than days on a small week) are not faults. */
function planCheck(plan, today){
  if (!plan || !Array.isArray(plan.weeks)) return [];
  const p = plan.profile || {}, goal = p.goal, out = new Set(), RUN = RUN_GOALS.includes(goal);
  const weeks = plan.weeks.filter(w => w.days.every(d => !d.pre)), mon = mondayOf(today || isoLocal(new Date()));
  const cur = weeks.findIndex(w => addDays(w.start || w.days[0].date, 6) >= mon), raceDate = p.raceDate && p.raceDate > mon ? p.raceDate : null;
  if (cur < 0) return [];
  const isRace = w => w.days.some(d => d.sessions.some(s => s.type === "race"));
  const miW = w => w.days.reduce((a, d) => a + d.sessions.reduce((b, s) => b + (s.type === "race" ? 0 : s.mi || 0), 0), 0);
  const minW = w => w.days.reduce((a, d) => a + d.sessions.reduce((b, s) => b + (s.type === "race" ? 0 : sessionMinutes(plan, s) || 0), 0), 0);
  const longW = w => Math.max(0, ...w.days.flatMap(d => d.sessions.filter(s => s.type === "long").map(s => s.mi || 0)));
  const all7 = new Set([...(p.days || []), ...(p.ownWeek ? p.liftDays || [] : [])].map(Number)).size >= 7;
  weeks.slice(cur).forEach(w => { if (!w.days.every(d => d.sessions.length)) return; if (isRace(w)) out.add("raceRest"); else if (!all7) out.add("rest"); });
  if (RUN && weeks.slice(cur).some(w => !isRace(w) && w.days.filter(d => d.sessions.some(s => ["easy", "long", "workout"].includes(s.type) && s.mi > 0)).length < 1)) out.add("none");
  for (let i = Math.max(1, cur); i < weeks.length; i++){ if (isRace(weeks[i])) continue; const a = /lighter/.test(weeks[i - 1].phase) && i >= 2 ? Math.max(minW(weeks[i - 1]), minW(weeks[i - 2])) : minW(weeks[i - 1]), b = minW(weeks[i]); if (b > Math.max(a * 1.3, a + 60) + 1){ out.add("jump"); break; } }
  if (RUN && raceDate){
    const mi = weeks.map(miW), n = weeks.length, longs = weeks.map(longW), Lmax = Math.max(0, ...longs);
    if ((+p.weekly || 0) < 20 && n >= 9 && cur < 4 && !(Math.max(...mi.slice(4, 8)) > mi[0] + 1)) out.add("flat");
    for (let i = 1, run = 0; i < n - 2; i++){ run = mi[i] >= mi[i - 1] - .01 ? run + 1 : 0; if (i >= cur && run >= 4 && mi[i] > mi[0] + 3){ out.add("lighter"); break; } }
    weeks.forEach((w, i) => { if (i < cur || /Taper|Race/.test(w.phase) || mi[i] <= 10) return;
      const q = w.days.reduce((a, d) => a + d.sessions.filter(x => x.type === "workout" && !x.base).reduce((b, x) => b + (x.steps || []).filter(st => Array.isArray(st) && ["T", "I", "R", "M", "H", "G"].includes(st[2])).reduce((c, st) => c + (st[1] || 0), 0), 0), 0);
      if (q > mi[i] * .25 + .01) out.add("hard");
      if (mi[i] >= 20 && longs[i] > mi[i] * .55 + .01) out.add("long");
      const h = w.days.map(d => d.sessions.some(x => x.type === "long" || (x.type === "workout" && !x.base))); if (h.some((x, k) => k && x && h[k - 1])) out.add("b2b"); });
    const want = {marathon: 16, half: 9}[goal]; if (want && Lmax < want && !(plan.v3 && plan.v3.note)) out.add("short");
  }
  return [...out];
}
/* the numbers the offer compares, from this week to the plan's end */
function planSum(plan, today){
  const ws = plan.weeks.filter(w => !w.days.every(d => d.pre) && w.days[6].date >= today), ss = ws.flatMap(w => w.days.flatMap(d => d.sessions));
  const lifts = ss.filter(s => s.type === "lift" && !s.own), max = a => Math.max(0, ...a);
  return {n: ws.length, mi: ws.map(w => w.miles || 0), top: max(ws.map(w => w.miles || 0)), long: max(ss.filter(s => s.type === "long").map(s => s.mi || 0)),
    ride: max(ss.filter(s => s.type === "bike").map(s => s.min || 0)), rest: ws.filter(w => w.days.some(d => !d.sessions.length)).length,
    sim: ss.filter(s => /simulation/i.test(s.title || "")).length, light: ws.filter(w => /lighter/.test(w.phase || "")).length,
    lifts: lifts.length, liftKinds: new Set(lifts.map(s => JSON.stringify(s.steps))).size};
}
/* one lift's sets and reps over the next 12 weeks, now next to new: {name, rows: [{a, b, now, next}]}; a lighter week counts with
   the weeks before it. The lift with the most steps up is picked, and null when no single lift tells the story. */
const SETS_RE = /^([A-Z][A-Za-z' -]*?) (\d+ × \d+)\b/;
function liftSteps(now, next, today){
  const at = pl => { const m = new Map(); pl.weeks.forEach(w => { if (w.days[6].date < today) return; const o = {}; w.days.forEach(d => d.sessions.forEach(s => { if (s.type !== "lift" || s.own || s.custom) return;
    (s.steps || []).forEach(x => { const r = SETS_RE.exec(Array.isArray(x) ? x[0] : x); if (r && !o[r[1]]) o[r[1]] = r[2]; }); })); m.set(w.start || w.days[0].date, {o, light: /lighter/.test(w.phase || "")}); }); return m; };
  const A = at(now), B = [...at(next)].slice(0, 12), names = new Set(B.flatMap(([, v]) => Object.keys(v.o)));
  let best = null;
  names.forEach(name => {
    const rows = [];
    let was = null; const base = {}; A.forEach(v => { if (v.o[name] && !v.light) base[v.o[name]] = (base[v.o[name]] || 0) + 1; });
    const usual = Object.keys(base).sort((x, y) => base[y] - base[x])[0]; if (!usual) return;
    B.forEach(([d, v], i) => { const last = rows[rows.length - 1];
      if (v.light || !v.o[name]){ if (last) last.b = i + 1; return; }
      const a = A.get(d); was = a && !a.light && a.o[name] || usual;
      if (last && last.next === v.o[name] && last.now === was) last.b = i + 1; else rows.push({a: i + 1, b: i + 1, now: was, next: v.o[name]}); });
    const steps = new Set(rows.map(r => r.next)).size;
    if (rows.length < 2 || rows.length > 4 || steps < 2 || !rows.some(r => r.now !== r.next)) return;
    const flat = new Set(rows.map(r => r.now)).size === 1, score = steps * 10 + (flat ? 5 : 0) - rows.length;
    if (!best || score > best.score) best = {name, rows, flat, score};
  });
  return best && {name: best.name, rows: best.rows, flat: best.flat};
}
/* Moves that survive a rebuild (Dec 22, 2026). A new plan used to forget every day a member had moved. Now a move that still
   matters (one of its days is today or later) is kept when it means the same thing in the new plan: the days hold the kind of
   training they did (or one of them is open now), neither is a race, a busy day or time off, and it adds no clash the old week didn't have. A workout moved in
   from before the new plan starts (last Sunday's long run, now on Monday) is carried as an added workout, when that day has room.
   now: the plan as it stands. q: the new profile. Returns {swaps, adds, kept, lost}; the caller saves them on q. */
const kindsOf = d => new Set((d ? d.sessions : []).filter(s => !s.added).map(s => s.type === "race" ? "race" : s.type === "long" || isLong(s) ? "long" : ["easy", "workout"].includes(s.type) ? "run" : s.type));
function keepMoves(now, q, today){
  const out = {swaps: [], adds: [], kept: 0, lost: 0}, p = now && now.profile, sw = p && Array.isArray(p.swaps) ? p.swaps.filter(x => Array.isArray(x) && (x.length === 2 || isWeekSwap(x) || isOneMove(x))) : [];
  if (!sw.length || !q) return out;
  const strip = x => { const y = {...x}; ["swaps", "adds", "skips", "autoMv"].forEach(k => delete y[k]); return y; };
  let old, neu; try { old = buildPlan(strip(p), today); neu = buildPlan(strip(q), today); } catch(e){ return out; }
  const busy = new Set((Array.isArray(q.busy) ? q.busy : []).map(x => x && x.date ? x.date : x)), first = neu.weeks[0].start || neu.weeks[0].days[0].date, start = startOnOf(q) || first;
  const trade = (pl, a, b) => { const x = dayOf(pl, a), y = dayOf(pl, b); if (x && y){ const t = x.sessions; x.sessions = y.sessions; y.sessions = t; } };
  const open = d => d && !d.pre && !d.paused && !busy.has(d.date) && !d.sessions.some(s => s.type === "race");
  const has = (m, l) => [...l].every(k => m.has(k)), free = pl => pl.weeks.filter(w => w.days.every(d => d.sessions.length)).length;
  sw.forEach(x => { const [a, b, wk] = x;
    if (isOneMove(x)){                                            // one workout of a day: kept while both days are still ahead and the new plan has one of its kind there
      const s = (dayOf(old, a) || {sessions: []}).sessions.find(q => q.o === x[3]), was = s ? planWith(old, x) : null; if (!was) return;
      const warned = oneCheck(old, a, dayOf(old, a).sessions.indexOf(s), b); moveOne(old, x); if (a < today && b < today) return;
      const na = dayOf(neu, a), nb = dayOf(neu, b), kind = q => [...kindsOf({sessions: [q]})][0], j = na ? na.sessions.findIndex(q => !q.cls && kind(q) === kind(s)) : -1;
      const full = free(neu), y = j < 0 ? null : [a, b, "s", na.sessions[j].o, na.sessions[j].wasType || na.sessions[j].type];
      const ok = y && a >= start && b >= start && open(na) && open(nb) && !oneCheck(neu, a, j, b).some(m => !warned.includes(m)) && planWith(neu, y);
      if (!ok || free(ok) > full){ out.lost++; return; }
      moveOne(neu, y); out.swaps.push(y); out.kept++; return; }
    if (wk){                                                      // two whole weeks: kept while one of them is still ahead and the new plan has both, neither fixed
      const u = weekIdx(neu, a), v = weekIdx(neu, b), last = addDays(a > b ? a : b, 6); tradeWeeks(old, a, b);
      if (last < today) return;
      const nu = neu.weeks[u], nv = neu.weeks[v], ok = nu && nv && ![nu, nv].some(w => w.days.some(d => d.pre || d.paused)) && !weekSwapCheck(neu, a, b, "").no && tradeWeeks(neu, a, b);
      if (ok){ out.swaps.push([a, b, "w"]); out.kept++; } else out.lost++; return; }
    if (typeof a !== "string" || typeof b !== "string" || a === b || Math.abs(daysBetween(a, b)) > 13) return;
    const oa = dayOf(old, a), ob = dayOf(old, b); if (!oa || !ob) return;
    const live = a >= today || b >= today, ka = kindsOf(oa), kb = kindsOf(ob), warned = live ? swapCheck(old, a, b, false, true) : [], from = a < b ? a : b, to = a < b ? b : a;
    const mv = dayOf(old, from).sessions; trade(old, a, b);
    if (!live) return;                                            // both days are over: nothing left to keep
    if (from < start){                                            // moved in from before the new plan starts
      const t = dayOf(neu, to), s = mv.filter(x => x.type !== "race"), near = [-1, 1].some(k => (dayOf(neu, addDays(to, k)) || {sessions: []}).sessions.some(isHard));
      if (!s.length) return;
      const fits = open(t) && t.date >= start && t.sessions.length < 2 && t.sessions.every(x => x.type === "lift" && !s.some(y => y.type === "lift")) && !out.adds.some(x => x.date === to);
      const lastRest = t && !t.sessions.length && neu.weeks[weekIdx(neu, to)].days.filter(d => !d.sessions.length).length < 2;
      if (fits && !lastRest && !(near && s.some(isHard))){
        s.forEach((x, i) => out.adds.push({id: "mv" + from.replace(/-/g, "") + i, date: to, kind: x.type, title: x.title, ...(x.mi ? {mi: x.mi} : {}), ...(x.min ? {min: x.min} : {}), steps: x.steps, ...(x.why ? {why: x.why} : {})}));
        out.kept++; } else out.lost++;
      return; }
    const na = dayOf(neu, a), nb = dayOf(neu, b), full = free(neu);
    const xa = kindsOf(na), xb = kindsOf(nb), same = (has(xa, ka) && (has(xb, kb) || !xb.size) && xa.size) || (has(xb, kb) && !xa.size && xb.size);
    if (!open(na) || !open(nb) || !same || swapCheck(neu, a, b, false, true).some(m => !warned.includes(m))){ out.lost++; return; }
    trade(neu, a, b);
    if (free(neu) > full){ trade(neu, a, b); out.lost++; return; }   // never at the price of a week's only rest day
    out.swaps.push([a, b]); out.kept++;
  });
  return out;
}
/* Workouts a member added stay on their dates when the plan is rebuilt (Jan 1, 2027, Boss; before, a rebuild deleted them). The one
   exception: a sport that becomes weekly in this same change replaces the ones added one by one on those weekdays, or the day would
   have it twice. was = the profile until now, q = the new one. tests/coach_weekly_sports.mjs */
function keepAdds(was, q, today){
  const wk = p => new Set(cleanClasses(p && p.classes).flatMap(c => c.days.map(d => c.sport + d))), had = wk(was), now = wk(q);
  return (Array.isArray(was && was.adds) ? was.adds : []).filter(x => { if (!x || !okDate(x.date)) return false; const k = ADD_SPORT[x.kind || x.type] + dow(x.date); return x.date < today || !now.has(k) || had.has(k); });
}
/* put the kept moves on a new profile, in place */
function withMoves(q, k){
  if (k.swaps.length) q.swaps = k.swaps; else delete q.swaps;
  if (k.adds.length) q.adds = (Array.isArray(q.adds) ? q.adds : []).concat(k.adds).slice(-ADDS_MAX);
  return q;
}
/* changed and skipped workouts are kept by date and place: on a new plan, drop the ones ahead that would land on another kind of session */
function keepChanges(now, q, today){
  const type = (pl, k) => { const d = dayOf(pl, k.slice(0, 10)), s = d && d.sessions[+k.slice(11)]; return s ? s.type : null; };
  if (q.custom && typeof q.custom === "object"){
    const bare = x => { const y = {...x}; ["custom", "swaps", "adds", "skips"].forEach(k => delete y[k]); return buildPlan(y, today); }, a = bare(now.profile), b = bare(q), cu = {...q.custom};
    Object.keys(cu).forEach(k => { if (k.slice(0, 10) >= today && type(a, k) !== type(b, k)) delete cu[k]; });
    if (Object.keys(cu).length) q.custom = cu; else delete q.custom; }
  if (Array.isArray(q.skips) && q.skips.length){ const b = buildPlan({...q, skips: []}, today);
    q.skips = q.skips.filter(k => typeof k !== "string" || k.slice(0, 10) < today || type(now, k) === type(b, k)); if (!q.skips.length) delete q.skips; }
  return q;
}
/* The offer itself: null, or {p: the new profile, now, next: planSum of each, plan: the new plan, gain: what a member would notice,
   lift, kept, lost}. Left alone: a plan already on the newest builder, a race past or under 8 weeks away, a paused plan, and any new
   plan that adds a fault or steps back from where the member is. longest: the longest run they've logged lately, in miles. */
const OFFER_DAYS = 56;
function planOffer(p, today, longest){
  today = today || isoLocal(new Date());
  const built = /^\d{4}-\d{2}-\d{2}$/.test((p && p.built) || "") ? p.built : "";
  // The easy-run cap is for new plans only. Don't reopen the Build 11 upgrade offer.
  if (!p || p.sample || (built >= SAFE21 && (+p.pv || 1) >= 4) || +p.keepPv >= 4) return null;
  if (p.raceDate && daysBetween(today, p.raceDate) < OFFER_DAYS) return null;
  const so = p.startOn && p.startOn > today ? p.startOn : null, q = {...p, built: today, pv: PLAN_V, rwFit: 1, upAt: today, start: mondayOf(so || today), fitAt: p.fitAt || p.built || p.start || today};
  if (!so) delete q.startOn; delete q.keepPv;
  if (longest > 0) q.longest = Math.max(+p.longest || 0, Math.round(longest * 10) / 10);
  let a, b, k; try { a = buildPlan(p, today); if (pauseOn(a, today)) return null; k = keepMoves(a, q, today); withMoves(q, k); keepChanges(a, q, today); b = buildPlan(q, today); } catch(e){ return null; }
  const A = planSum(a, today), B = planSum(b, today); if (!A.n || !B.n) return null;
  const was = planCheck(a, today), is = planCheck(b, today), fixed = x => was.includes(x) && !is.includes(x);
  if (is.some(x => !was.includes(x))) return null;
  if (B.top < A.top * .9 || B.long < A.long * .9 || B.ride < A.ride * .9 || (A.mi[1] > 3 && (B.mi[1] || 0) < A.mi[1] * .8)) return null;
  const gain = [];
  if (B.long >= A.long + 1) gain.push("long");
  if (B.ride >= A.ride + 15) gain.push("ride");
  if (fixed("rest") || fixed("raceRest") || B.n - B.rest < A.n - A.rest) gain.push("rest");
  if (fixed("lighter")) gain.push("lighter");
  if (fixed("hard")) gain.push("hard");
  if (fixed("flat")) gain.push("flat");
  if (B.sim > A.sim) gain.push("sim");
  if (B.lifts > 3 && B.liftKinds >= A.liftKinds + 3) gain.push("lift");
  return gain.length ? {p: q, plan: b, now: A, next: B, gain, lift: gain.includes("lift") ? liftSteps(a, b, today) : null, kept: k.kept, lost: k.lost} : null;
}
/* ---------- colored route maps (Dec 21, 2026, option A: easy and long runs are judged against the plan) ----------
   A track (api/track.mjs) -> a colour for each stretch: 0 green, 1 yellow, 2 red. Reads nothing else and changes no plan.
   trackKinds: what this workout has data for. trackView: {cls, v, d, lim, avg, vs}: cls[i] is the stretch from point i to i+1,
   v[i] the value at point i (pace in s/mi, speed in mph, bpm, % grade, watts), d the metres so far, lim the two cut-offs. */
const EASY_HOT = 20;   // s/mi faster than the easy range before it's "too fast": the same cut-off as assess()
const TRK_OFF = {pace: .04, speed: .08, power: .1}, TRK_WIN = {run: 40, swim: 60, bike: 20};
const trkOk = t => !!(t && t.v === 1 && Array.isArray(t.t) && Array.isArray(t.d) && t.t.length === t.d.length && t.t.length >= 10 && t.d[t.d.length - 1] > 0 && t.t[t.t.length - 1] > 0);
function trackKinds(t, type, zones){
  if (!trkOk(t)) return [];
  const out = [type === "bike" ? "speed" : "pace"], e = t.e ? t.e.filter(x => x != null) : [];
  if (t.h && zones) out.push("hr");
  if (e.length && type !== "swim" && Math.max(...e) - Math.min(...e) >= 10) out.push("hills");
  if (t.w && type === "bike") out.push("power");
  return out;
}
function trackView(t, kind, o){
  o = o || {}; if (!trkOk(t)) return null;
  const n = t.t.length, D = t.d, T = t.t, avgOf = a => { const x = a.filter(q => q != null); return x.length ? x.reduce((p, q) => p + q, 0) / x.length : null; };
  // the points around i that are within `half` of it (seconds or metres), and always at least one on each side
  const near = (S, i, half) => { let a = i, b = i; while (a > 0 && (a === i || S[i] - S[a - 1] <= half)) a--; while (b < n - 1 && (b === i || S[b + 1] - S[i] <= half)) b++; return [a, b]; };
  let v, lim, avg = null, vs = "own", cls;
  if (kind === "pace" || kind === "speed"){
    const half = (TRK_WIN[o.type] || 40) / 2, ms = T.map((_, i) => { const [a, b] = near(T, i, half); return T[b] > T[a] ? (D[b] - D[a]) / (T[b] - T[a]) : 0; });
    const am = D[n - 1] / T[n - 1], pc = m => Math.min(3600, 1609.344 / Math.max(m, .01));
    if (kind === "speed"){ v = ms.map(m => m * 2.236936); avg = am * 2.236936; lim = [avg * (1 + TRK_OFF.speed), avg * (1 - TRK_OFF.speed)]; cls = x => x > lim[0] ? 0 : x < lim[1] ? 2 : 1; }
    else { v = ms.map(pc); avg = pc(am);
      if (o.easy > 0){ vs = "plan"; lim = [o.easy, o.easy - EASY_HOT]; cls = x => x < lim[1] ? 2 : x < lim[0] ? 1 : 0; }
      else { lim = [avg * (1 - TRK_OFF.pace), avg * (1 + TRK_OFF.pace)]; cls = x => x < lim[0] ? 0 : x > lim[1] ? 2 : 1; } }
  } else if (kind === "hr"){
    if (!t.h || !o.zones) return null; let last = t.h.find(x => x != null);
    v = t.h.map(x => (last = x == null ? last : x)); avg = avgOf(t.h); vs = "zones"; lim = [o.zones.z[2][0], o.zones.z[3][0]]; cls = x => x >= lim[1] ? 2 : x >= lim[0] ? 1 : 0;
  } else if (kind === "hills"){
    if (!t.e) return null; let last = t.e.find(x => x != null); const e = t.e.map(x => (last = x == null ? last : x));
    v = e.map((_, i) => { const [a, b] = near(D, i, 100); return D[b] - D[a] >= 40 ? (e[b] - e[a]) / (D[b] - D[a]) * 100 : 0; }); vs = "grade"; lim = [2, 5]; cls = x => x > lim[1] ? 2 : x >= lim[0] ? 1 : 0;
  } else if (kind === "power"){
    if (!t.w) return null; v = t.w.map((_, i) => { const [a, b] = near(T, i, 15); return avgOf(t.w.slice(a, b + 1)) || 0; });
    avg = avgOf(t.w); lim = [avg * (1 + TRK_OFF.power), avg * (1 - TRK_OFF.power)]; cls = x => x > lim[0] ? 0 : x < lim[1] ? 2 : 1;
  } else return null;
  const c = []; for (let i = 0; i < n - 1; i++) c.push(cls((v[i] + v[i + 1]) / 2));
  // no confetti: a stretch shorter than 1.5% of the workout takes the colour of its longer neighbour, shortest first
  const min = D[n - 1] * .015;
  let R = []; c.forEach((k, i) => { const r = R[R.length - 1]; if (r && r.k === k) r.b = i + 1; else R.push({k, a: i, b: i + 1}); });
  const len = r => D[r.b] - D[r.a];
  while (R.length > 1){
    let s = 0; R.forEach((r, i) => { if (len(r) < len(R[s])) s = i; }); if (len(R[s]) >= min) break;
    const l = R[s - 1], r = R[s + 1]; R[s].k = !l ? r.k : !r ? l.k : len(l) >= len(r) ? l.k : r.k;
    R = R.reduce((q, x) => { const y = q[q.length - 1]; if (y && y.k === x.k) y.b = x.b; else q.push({...x}); return q; }, []);
  }
  R.forEach(r => { for (let i = r.a; i < r.b; i++) c[i] = r.k; });
  return {kind, cls: c, runs: R, v, d: D, avg, lim, vs};
}
/* Full workout details (Dec 22, 2026): plain sums over the same track. Nothing is guessed: a value the track doesn't have is null.
   trackSplits: one row per `step` metres, [{m, s, hr, up, dn, w}], times read between points; a last short piece counts from 5% of a step.
   trackBest: the fastest seconds over `metres` anywhere in the workout. trackClimb: {up, dn, lo, hi} in metres, ignoring wobbles under 3 m.
   zoneSecs: seconds in each of the five zones from heart rates and how long each one lasted. */
const trkFill = a => { let last = a.find(x => x != null); return a.map(x => (last = x == null ? last : x)); };
function trackAt(S, V, x){ let a = 0, b = S.length - 1; if (x <= S[0]) return V[0]; if (x >= S[b]) return V[b]; while (b - a > 1){ const m = a + b >> 1; if (S[m] <= x) a = m; else b = m; } return S[b] > S[a] ? V[a] + (V[b] - V[a]) * (x - S[a]) / (S[b] - S[a]) : V[b]; }
function climbOf(e){   // each rise and fall from its lowest to its highest point, once it's 3 m or more
  let up = 0, dn = 0, lo = e[0], hi = e[0], dir = 0;
  for (const x of e){
    if (dir >= 0 && x > hi) hi = x; if (dir <= 0 && x < lo) lo = x;
    if (dir === 0){ if (hi - lo >= 3){ dir = x === hi ? 1 : -1; } }
    else if (dir > 0 && hi - x >= 3){ up += hi - lo; dir = -1; lo = x; } else if (dir < 0 && x - lo >= 3){ dn += hi - lo; dir = 1; hi = x; }
  }
  if (dir > 0) up += hi - lo; if (dir < 0) dn += hi - lo;
  return {up: Math.round(up), dn: Math.round(dn)};
}
function trackSplits(t, step){
  if (!trkOk(t) || !(step > 0)) return []; const n = t.d.length, end = t.d[n - 1], out = [], e = t.e ? trkFill(t.e) : null;
  for (let a = 0; a < end; a += step){
    const b = Math.min(end, a + step); if (b - a < step * .05) break;
    const s0 = trackAt(t.d, t.t, a), s1 = trackAt(t.d, t.t, b); let hs = 0, hw = 0, ws = 0, ww = 0; const es = e ? [trackAt(t.d, e, a)] : null;
    for (let i = 1; i < n; i++){ const o = Math.min(b, t.d[i]) - Math.max(a, t.d[i - 1]); if (o <= 0) continue; const dt = (t.t[i] - t.t[i - 1]) * o / (t.d[i] - t.d[i - 1]);
      if (t.h && t.h[i] != null){ hs += t.h[i] * dt; hw += dt; } if (t.w && t.w[i] != null){ ws += t.w[i] * dt; ww += dt; } if (es && t.d[i] <= b) es.push(e[i]); }
    if (es) es.push(trackAt(t.d, e, b)); const c = es ? climbOf(es) : null;
    out.push({m: b - a, s: s1 - s0, hr: hw ? Math.round(hs / hw) : null, up: c && c.up, dn: c && c.dn, w: ww ? Math.round(ws / ww) : null});
  }
  return out;
}
function trackBest(t, metres){
  if (!trkOk(t) || !(metres > 0) || t.d[t.d.length - 1] < metres) return null; let best = Infinity; const end = t.d[t.d.length - 1];
  for (let i = 0; i < t.d.length; i++){
    if (t.d[i] + metres <= end) best = Math.min(best, trackAt(t.d, t.t, t.d[i] + metres) - t.t[i]);
    if (t.d[i] - metres >= 0) best = Math.min(best, t.t[i] - trackAt(t.d, t.t, t.d[i] - metres));
  }
  return best > 0 && best < Infinity ? best : null;
}
function trackClimb(t){ if (!trkOk(t) || !t.e) return null; const e = trkFill(t.e); if (e[0] == null) return null; return {...climbOf(e), lo: Math.min(...e), hi: Math.max(...e)}; }
// Keep elapsed seconds by bpm so changes to the member's boundaries apply immediately.
function heartSummary(track, stats){
  const bins = new Map();
  function add(hr, seconds){
    if (Number.isFinite(hr) && hr > 0 && Number.isFinite(seconds) && seconds > 0)
      bins.set(hr, (bins.get(hr) || 0) + seconds);
  }
  if (Array.isArray(track?.h) && Array.isArray(track.t))
    track.h.forEach((hr, i) => { if (i) add(hr, track.t[i] - track.t[i - 1]); });
  if (!bins.size && Array.isArray(stats?.h)) stats.h.forEach(hr => add(hr, stats.hs));
  if (bins.size) return {bpm: [...bins]};
  if (Array.isArray(stats?.z) && stats.z.length === 6)
    return {whoop: stats.z.slice(1).map(v => Number.isFinite(v) && v > 0 ? v : 0)};
  return null;
}
function zoneSecs(hr, secs, z){ const out = [0, 0, 0, 0, 0]; hr.forEach((x, i) => { if (x == null || !(secs[i] > 0)) return; let k = 4; while (k > 0 && x < z[k][0]) k--; out[k] += secs[i]; }); return out; }
// workouts with no route (pool, treadmill, trainer): the same three colours for each lap. laps: [[metres, seconds, bpm], ...]
function lapView(laps, kind, o){
  o = o || {}; const L = (laps || []).filter(l => l[0] > 0 && l[1] > 0); if (L.length < 2) return null;
  const am = L.reduce((x, l) => x + l[0], 0) / L.reduce((x, l) => x + l[1], 0);
  if (kind === "hr"){
    if (!o.zones || L.filter(l => l[2] > 0).length < L.length * .7) return null;
    const lim = [o.zones.z[2][0], o.zones.z[3][0]]; return {kind, vs: "zones", lim, v: L.map(l => l[2] || null), cls: L.map(l => !l[2] ? null : l[2] >= lim[1] ? 2 : l[2] >= lim[0] ? 1 : 0)};
  }
  if (kind === "speed"){ const avg = am * 2.236936, lim = [avg * (1 + TRK_OFF.speed), avg * (1 - TRK_OFF.speed)], v = L.map(l => l[0] / l[1] * 2.236936); return {kind, vs: "own", avg, lim, v, cls: v.map(x => x > lim[0] ? 0 : x < lim[1] ? 2 : 1)}; }
  const avg = 1609.344 / am, v = L.map(l => l[1] / l[0] * 1609.344);
  if (o.easy > 0){ const lim = [o.easy, o.easy - EASY_HOT]; return {kind: "pace", vs: "plan", avg, lim, v, cls: v.map(x => x < lim[1] ? 2 : x < lim[0] ? 1 : 0)}; }
  const lim = [avg * (1 - TRK_OFF.pace), avg * (1 + TRK_OFF.pace)]; return {kind: "pace", vs: "own", avg, lim, v, cls: v.map(x => x < lim[0] ? 0 : x > lim[1] ? 2 : 1)};
}

/* The next meal (Dec 23, 2026, Build 13): what the next meal should hold so the day still lands on its target, from what was already
   eaten. The day's own target is never changed. Each meal has a usual share; what's left is split over the meals still to come.
   - a meal whose time has passed with nothing logged counts as eaten at its usual size: people forget to log, and "eat 2,000 at
     dinner" helps nobody. Someone who never logs that meal (3+ real logging days in the last 14) has no share for it.
   - never less than 60% of a usual meal, even past the target: a big lunch is no reason to skip dinner. Never more than 150%, half the day or 1,800.
   t: {cal, pro, carb} for the day. food: {date: [{meal, cal, protein, carbs}]}. hour: 0-23 on the member's phone. null = nothing to say */
const MEAL_SHARE = {Breakfast: .25, Lunch: .3, Dinner: .35, Snack: .1}, MEAL_BY = {Breakfast: 11, Lunch: 15, Dinner: 22}, MAIN = ["Breakfast", "Lunch", "Dinner"];
function nextMeal(t, food, date, hour){
  if (!t || !(t.cal > 0) || !(hour >= 4)) return null;
  const num = v => +v > 0 ? +v : 0, on = d => (food && food[d]) || [], got = d => { const o = {}; on(d).forEach(x => o[x.meal] = (o[x.meal] || 0) + num(x.cal)); return m => (o[m] || 0) >= 50; };   // a black coffee isn't breakfast
  const has = got(date), past = []; for (let i = 1; i <= 14; i++){ const g = got(addDays(date, -i)); if (MAIN.filter(g).length >= 2) past.push(g); }
  const usual = m => has(m) || past.length < 3 || past.some(g => g(m)), sh = m => usual(m) ? MEAL_SHARE[m] : 0, all = MAIN.concat("Snack").reduce((a, m) => a + sh(m), 0);
  const last = MAIN.reduce((k, m, i) => has(m) ? i : k, -1), meal = MAIN.find((m, i) => i > last && usual(m) && hour < MEAL_BY[m]) || "Snack", k = MAIN.indexOf(meal);
  const missed = MAIN.filter((m, i) => usual(m) && !has(m) && (k < 0 || i < k)), later = k < 0 ? [] : MAIN.slice(k + 1).filter(usual);
  if (meal === "Snack" && !on(date).length) return null;
  const e = on(date).reduce((a, x) => ({cal: a.cal + num(x.cal), pro: a.pro + num(x.protein), carb: a.carb + num(x.carbs)}), {cal: 0, pro: 0, carb: 0});
  const gone = missed.reduce((a, m) => a + sh(m), 0) / all, mine = MEAL_SHARE[meal], part = mine / (mine + later.reduce((a, m) => a + sh(m), 0) + (meal === "Snack" || has("Snack") ? 0 : sh("Snack")));
  const raw = key => ((t[key] || 0) * (1 - gone) - e[key]) * part, use = key => (t[key] || 0) * mine / all;
  if (meal === "Snack"){ const c = Math.min(raw("cal"), 400); if (c < 150) return null; const p = Math.max(0, Math.min(raw("pro"), 30, c * .5 / 4)); return {meal, cal: Math.round(c / 50) * 50, pro: Math.round(p / 5) * 5, carb: Math.round(Math.max(0, Math.min(raw("carb"), (c * .85 - p * 4) / 4)) / 5) * 5, missed, why: "snack"}; }
  const fit = (key, lo) => Math.min(use(key) * 1.5, (t[key] || 0) / 2, key === "cal" ? 1800 : 1e9, Math.max(use(key) * lo, raw(key))), c = fit("cal", .6), p = Math.min(fit("pro", .5), c * .5 / 4), cb = Math.min(fit("carb", .5), (c * .85 - p * 4) / 4);   // room for some fat, so the grams always fit the calories
  const r = raw("cal") / use("cal"), why = r < .6 ? "full" : missed.length ? "missed" : !on(date).length ? "first" : r < .85 ? "smaller" : r > 1.15 ? "bigger" : "even";
  return {meal, cal: Math.round(c / 50) * 50, pro: Math.round(p / 5) * 5, carb: Math.round(cb / 5) * 5, missed, why};
}
/* The week in review (Dec 23, 2026, Build 13): what the coach says about the week that just ended. Worked out on the phone from the
   plan and what was done, no AI. One headline, up to two things that went well, ONE thing to work on, and the week ahead.
   - only what really happened: a line with no data behind it is left out, and a low week is never told off
   - Strava workouts count as done (the member's own plan), but never set a record or a pace remark here
   done(date, i): that session is checked off or matched. o: {today, paceKnown, assess, sleep: [hours a night], food: [{p, t}] logged days}
   null = nothing fair to say (time off, a first part-week, fewer than 2 planned workouts) */
function weekReview(plan, acts, mon, done, o){
  o = o || {}; const today = o.today || addDays(mon, 7), end = addDays(mon, 6); if (!plan || pauseOn(plan, today)) return null;
  const S = []; let off = 0;
  for (let k = 0; k < 7; k++){ const d = addDays(mon, k), day = dayOf(plan, d); if (!day || day.pre || day.preJoin || day.paused){ off++; continue; }
    const m = dayMatches(plan, acts, d), inst = insteadOf(plan, acts, d, m), opt = optionalOn(plan, acts, d, m);
    day.sessions.forEach((s, i) => { if (s.skipped || s.ezOff || s.type === "rest") return; const ok = !!m[i] || done(d, i); if (!ok && opt[i]) return; S.push({s, d, i, ok: ok || !!(inst[i] && inst[i].enough), same: ok, a: m[i]}); }); }
  if (off > 3 || S.length < 2) return null;
  const n = S.length, did = S.filter(x => x.ok).length, lifts = S.filter(x => x.s.type === "lift"), rest = S.filter(x => x.s.type !== "lift"), race = S.find(x => x.s.type === "race");
  const name = s => isLong(s) ? (s.type === "long" ? "long run" : "long session") : s.type === "workout" ? "harder run" : s.type === "hyrox" ? "HYROX session" : "", key = rest.filter(x => name(x.s) && x.s.type !== "race").sort((a, b) => isLong(b.s) - isLong(a.s))[0];
  const good = [], add = t => { if (good.length < 2) good.push(t); }, hurt = (h => !!h && h.kind !== "easy" && h.kind !== "sore")(hurtOn(plan, today));
  if (race && race.same) add("You did your race. That's the one you trained for.");
  const mine = acts.filter(a => a.type === "run" && a.mi > 0 && a.source !== "strava" && a.source !== "sample"), wk = mine.filter(a => a.date >= mon && a.date <= end).sort((a, b) => b.mi - a.mi)[0];
  if (wk && !race){ const before = mine.filter(a => a.date < mon && a.date >= addDays(mon, -84)).sort((a, b) => b.date.localeCompare(a.date)), top = before.find(a => a.mi >= wk.mi - .05), wks = top ? Math.floor(daysBetween(top.date, wk.date) / 7) : Math.floor(daysBetween((before[before.length - 1] || wk).date, wk.date) / 7);
    if (before.length >= 4 && wks >= 3) add("Your longest run in " + wks + " weeks: " + Math.round(wk.mi * 10) / 10 + " mi."); }
  if (key && key.same && !good.some(g => /longest/.test(g))) add("You got the " + name(key.s) + " done, the one that matters most.");
  if (lifts.length > 1 && lifts.every(x => x.ok)) add((lifts.length === 2 ? "Both" : "All " + lifts.length) + " strength workouts done.");
  const sl = (o.sleep || []).filter(h => h > 0), avg = sl.length >= 4 ? sl.reduce((a, b) => a + b, 0) / sl.length : 0, hm = h => { const t = Math.round(h * 60 / 5) * 5; return Math.floor(t / 60) + " h" + (t % 60 ? " " + t % 60 + " min" : ""); };
  if (avg >= 7) add("You slept " + hm(avg) + " a night.");
  const fd = (o.food || []).filter(x => x.t > 0), hit = fd.filter(x => x.p >= x.t * .9).length;
  if (fd.length >= 4 && hit >= fd.length * .7) add("You hit your protein on " + hit + " of the " + fd.length + " days you logged.");
  if (!good.length && did) add("You showed up " + (did === 1 ? "once" : did === 2 ? "twice" : did + " times") + ". That's what builds fitness.");
  const A = o.assess || {}, fast = o.paceKnown ? S.filter(x => x.same && !x.s.cls && (x.s.type === "easy" || x.s.type === "long") && !(x.a && x.a.source === "strava") && (A[x.d + "-" + x.i] || {}).verdict === "hard").length : 0;
  const missL = lifts.filter(x => !x.ok).length;
  const work = hurt ? "Let it heal first. Missed workouts don't matter right now."
    : race && race.same ? "Recover. Keep this week easy, even if you feel good."
    : !did ? "Pick one easy workout this week and start there. No need to make anything up."
    : key && !key.ok ? "The " + name(key.s) + " didn't happen. When a week gets busy, do that one first."
    : fast >= 2 ? "Slow your easy runs down. " + fast + " of them were faster than easy, and that makes the hard days harder."
    : avg && avg < 6.5 ? "Sleep. You averaged " + hm(avg) + " a night, and 30 minutes more helps every workout."
    : missL && missL >= lifts.length / 2 ? (missL === 1 ? "One strength workout" : missL + " strength workouts") + " slipped. Even 20 minutes counts."
    : fd.length >= 4 && fd.reduce((a, x) => a + x.p / x.t, 0) / fd.length < .75 ? "Protein. You averaged " + Math.round(fd.reduce((a, x) => a + x.p, 0) / fd.length / 5) * 5 + " g of your " + Math.round(fd.reduce((a, x) => a + x.t, 0) / fd.length / 5) * 5 + " g. Adding some at breakfast is the easy win."
    : did < n * .6 ? "Aim for one more workout than last week. That's plenty."
    : "Nothing to fix. Keep easy days easy.";
  const N = []; for (let k = 7; k < 14; k++){ const d = addDays(mon, k), day = dayOf(plan, d); if (day && !day.paused) day.sessions.forEach(s => { if (!s.skipped && !s.ezOff && s.type !== "rest") N.push({s, d}); }); }
  const sc = x => (x.s.type === "race" ? 5000 : 0) + (isLong(x.s) ? 1000 : 0) + (isHard(x.s) ? 100 : 0) + (x.s.type !== "lift" ? x.s.mi || 0 : 0), big = N.filter(x => sc(x) > 0).sort((a, b) => sc(b) - sc(a))[0];
  return {mon, end, planned: n, done: did, head: race && race.same ? "Race week, done" : did >= n ? "Every workout done" : !did ? "A quiet week" : did + " of " + n + " workouts done", good, work, next: N.length ? {n: N.length, title: big ? big.s.title : "", date: big ? big.d : "", race: !!(big && big.s.type === "race")} : null};
}
/* Dec 22: words that mean "get help now" (the same list as the Health and safety notice) are answered on the phone at once: never
   behind the free question limit, never waiting on the AI or a signal. Swimmers asking about breathing aren't an emergency. */
const URGENT_SAY = "Stop exercising and get medical help right away. If you have it now, call 911 or your local emergency number. I can't tell you what's causing it, so please see a doctor before your next workout. Your plan can wait.";
function urgentHelp(q){
  const x = " " + String(q || "").toLowerCase().replace(/[’']/g, "").replace(/[^a-z\s]/g, " ").replace(/\s+/g, " ") + " ";
  const chest = /\bchest (is |feels |felt |was |has been |keeps |really |so |very )*(pains?|pressure|hurts?|hurting|tight|tightness|aches?|aching)\b|\b(pain|pains|pressure|tightness|tight feeling) (in|on|across) (my |the )?chest\b|\btight chest\b/.test(x);
  const heart = /\bheart attack\b|\birregular (heart ?beat|heart rhythm)\b|\bi (just |almost |nearly )?(fainted|blacked out|collapsed)\b/.test(x);
  const air = !/swim|freestyle|stroke|bilateral|pool|breaststroke/.test(x) && /\b(cant|cannot|can not) (breathe|catch my breath)\b|\b(trouble|difficulty) breathing\b/.test(x);
  return chest || heart || air ? URGENT_SAY : null;
}
/* Dec 30: the day the one reminder to connect a watch or ring may go out: a week after the latest of joining, the chosen start day and
   the day this plan was first made. Read by the app and by api/connect_ask.mjs. */
function connectDay(p, joined){
  if (!p || p.sample) return null;
  const d = [joined, p.startOn, p.fitAt || p.built].filter(x => /^\d{4}-\d{2}-\d{2}$/.test(x || "")).sort().pop();
  return d ? addDays(d, 7) : null;
}
root.HP = {keepAdds, turnPlan, keepFrom, weeklyFromAdds, addKey, ride3On, startRide3, plyoSessions, isOneMove, moveOne, planWith, oneCheck, countFor, fromGarmin, hardBefore, hardList, hardEase, hardSave, isHardEased, isLowEased, dropEased, HARD_LEAD, HARD_EASED, heartSummary, hasLongRun2, longRunDayOf, mixRoom, mixSum, weekMixOf, usualMix, cleanClasses, classTitle, classLabel, classFits, CLASS_SPORTS, CLASSES_MAX, weekReview, nextMeal, vo2Est, racePlan, easyWeek, LONG_TOP, showName, urgentHelp, coveredBy, insteadOf, optionalOn, askWhat, guessSaid, rememberSaid, kindOf, SAID, adaptLoad, tappedActs, isEased, easeOf, easeList, easeSet, easeUndo, autoEase, autoAdjOn, EASED, fuelFree, applySafe, planCheck, planOffer, keepMoves, withMoves, OFFER_DAYS, ownActs, trainLoad, LOAD_FROM, maxHrFor, cleanHurt, hurtOn, hurtHits, applyHurt, HURT_DAYS, remindAt, trackKinds, trackView, lapView, weekTotals, fillGap, GAP_FROM, adapt3, dayLoad, raceFuel, CARB_LOAD, V3_FROM, RUN_GOALS, TAPER3, HOLD3, PEAK3, LONG3, PEAK_MAX, isRun3, v3On, cleanShort, layout3, volCurve, peakDefault, vdotPaces, vdotFrom, run3, buildRun3, migrate3, SUPPORT_LABEL, sportFamily, SPORT_FAMS, supportSession, practiceSteps, liftBias, calIcs, icsFold, icsEsc, zonedUtc, ownSport, frTidy, frReasons, frProfile, startOnOf, preStart, applyStart, activityCsv, CSV_COLS, raceTime, cleanTimes, goalFromText, keepMiOf, KEEP_MI, cardioPins, applyPause, cleanPauses, pauseOn, backFrom, PAUSE_MAX, BACK_DAYS, zonesFrom, hrFor, targetOf, HR_PCT, cyclePhase, cycleAdvice, cyclePattern, CYCLE, CYCLE_SYM, applyVenues, mph, sportOf, niceSport, effortOf, loadOf, actSummary, SPORTS, PLAN_RPE, cleanSession, makeAddSession, cleanAdds, applyAdds, ADDS_MAX, alternatives, library, exAlts, exAll, exGroup, applySwaps, isWeekSwap, weekOpen, weekSwapCheck, swapWeeks, WEEK_SWAP_MAX, swapCheck, autoShift, AUTOMV_MAX, isHard, garminWorkout, bmrOf, BODY_GOAL, heatPct, bestWindow, sessionMinutes, keyPace, workoutSecs, fuelTip, raceSplits, PLAN_V, sleepOutlier, stressNudge, sleepLanded, morningPush, MORNING, pad, isoLocal, localDay, lastActiveDay, parseD, addDays, daysBetween, dow, mondayOf, DAYS, DAYF, MON, fmtD, r5, half, fmtPace, runSecs, gradePace, fmtTime, fmtDigits, parseTime, comma, RACES, SWIM_EVENTS, BIKE_EVENTS, raceName, isMulti, hm, LONG_CAP, LONG_GOAL, PEAK, TAPER, riegel, fitnessFrom, autoPaces, applyAuto, paceSet, LIFTS, LIFT_SETS, pace, PNAME, workoutFor, buildPlan, avgW, weekIdx, dayOf, readiness, devSignals, ADJ, dayMatches, PACE_KEYS, workPace, paceRange, assess, feedback, withExtraRep, deficitFor, burnOf, plannedBurn, fuel, proteinBase, PRO_BIG_LOSS, PRO_GOAL_WHY, ZONES, ZONE_NAME, ZONE_MIN, ZONE_MAX, cleanPaces, nextPaces, hasZones, zonesOf, effZones, paceCheck, withPaces, applyPaces, paceOn, vdotOf, zonesFromRace, windPct, coldPct, applySkips, skipKeys, cleanBusy, cleanEvents, BUSY_MAX, EVENTS_MAX, applyBusy, applyEvents, pauseCheck, pauseNext, rampOf, rampShare, OPEN_MAX, PAUSE_WHY, WK_CATS, sessCat, dayBlocks, daysFallback, SAFE21, RUN3_MAXW, eventMi, adaptMulti, msVerdict, msScale, n22Of, isProFeature, PRO_PLAN, PRO_FROM, setFree, freeSince, tooHard, trackSplits, trackBest, trackClimb, zoneSecs, paceKnown, liftGap, connectDay};
Object.assign(root.HP, {watchSteps, appleWorkout, appleWeek, liftTurns, canTurn});
})(typeof globalThis !== "undefined" ? globalThis : self);
