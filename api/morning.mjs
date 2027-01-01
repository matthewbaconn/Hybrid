// The morning check-in (Dec 28, 2026; the owner: "let's just wait to send it until the people data comes in, and if they don't
// have data that comes in, then figure out a good time to send it"). One notification a morning, and it waits for the night:
//   - the night is in: sent right then, from 5:00 AM. Before 7:00 only when the night is 5 hours or longer (someone who synced at
//     4 AM and went back to sleep is read again at 7:00). Nothing after noon.
//   - a tracker that sent a night in the last 7 days, but nothing by 10:00: one plain message, on workout days only. A night that
//     lands after it is not announced again.
//   - no tracker: 8:00, or 45 minutes before the workouts they usually do early, on workout days only.
// Pure functions: api/worker.js does the reading and sending, tests/morning_checkin.mjs checks both. plan.js (HP) is loaded first.
import { dayPhrase, tidy, BODY_MAX } from "./member_push.mjs";
const HP = () => globalThis.HP;
export const MORNING_FROM = "05:00", MORNING_FULL = "07:00", MORNING_TO = "12:00", LATE_AT = "10:00", NONE_AT = "08:00", FULL_NIGHT = 5;
const mins = hm => +hm.slice(0, 2) * 60 + +hm.slice(3, 5), hmOf = m => String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
/** Before 7:00 a short night may not be over yet. */
export const nightEarly = (hm, hours) => hm < MORNING_FULL && !(hours >= FULL_NIGHT);
export const morningOpen = hm => hm >= MORNING_FROM && hm < MORNING_TO;
/** Half an hour from `at` on: a missed run of the 15-minute job is caught by the next, and nobody hears hours late. */
export const inHalfHour = (hm, at) => { const d = mins(hm) - mins(at); return d >= 0 && d < 30; };
/** When someone with no tracker hears: 8:00, or 45 minutes before their usual start when they train early (never before 5:00).
    starts: local start times ("2027-01-05T06:10") of their own workouts in the last 4 weeks, never Strava's. */
export function noneAt(starts){
  const day = {}; for (const s of starts || []) if (/^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(s || "")){ const d = s.slice(0, 10), m = mins(s.slice(11, 16)); if (!(day[d] <= m)) day[d] = m; }
  const l = Object.values(day).sort((a, b) => a - b); if (l.length < 4) return NONE_AT;
  const usual = l[Math.floor(l.length / 2)], cut = mins(NONE_AT) + 45;
  if (usual >= cut || l.filter(m => m < cut).length < l.length * .75) return NONE_AT;
  return hmOf(Math.max(mins(MORNING_FROM), usual - 45));
}
/** Today's sessions for the message: still = to do, done = any finished, planned = the day had something. isDone(i): checked off or
    matched by a synced workout. Skipped ones, and ones resting an injury or an easy week, are never named. */
export function todayOf(plan, date, isDone){
  const d = HP().dayOf(plan, date), all = ((d && d.sessions) || []).map((s, i) => ({s, i})).filter(({s}) => !s.skipped && !s.hurt && !s.ezOff);
  return {still: all.filter(x => !isDone(x.i)).map(x => x.s), done: all.some(x => isDone(x.i)), planned: !!(d && d.sessions.length), race: all.some(x => x.s.type === "race")};
}
const cap = t => t ? t[0].toUpperCase() + t.slice(1) : t;
const slept = h => { if (!(h > 0)) return ""; const m = Math.round(h * 60); return Math.floor(m / 60) + "h " + String(m % 60).padStart(2, "0") + "m of sleep. "; };
const pick = xs => xs.find(x => x.length <= BODY_MAX) || xs[xs.length - 1];
/* what an eased session replaced, as the member last saw it. Not s.was: that is the plan before any other change (missed days, catching
   up), so "was tempo" could name a workout they had never been shown today. */
const hadOf = s => (String(s.why || "").match(/The plan had: (.+)\.$/) || [])[1] || null;
/** missed: yesterday's workout nobody did, when the app can still move it (missedName in member_push.mjs).
    The night is in. t = todayOf(...), eased = Mileset changed today itself, easier = an easier version waits in the app (Free). */
export function nightCopy({name, r, hours, t, eased, easier, date, seed, units, missed = ""}){
  const say = ss => dayPhrase(ss, units), S = slept(hours), one = t.still.slice(0, 1), changed = eased && t.still.find(HP().isEased);
  let L, title = null;
  const n = name ? ", " + name : "", own = x => { const full = x + n + " · " + r.score; return full.length <= 34 ? full : x + " · " + r.score; };
  if (t.race && t.still.length){ title = own("Big day"); L = ["Race day. Stick to your plan."]; }
  else if (!t.still.length && t.done){ title = own("Workout done"); L = ["Today's workout is checked off."]; }
  else if (!t.still.length) L = [t.planned ? "Nothing left on the plan today." : "Rest day today."];
  else if (changed){ const a = say([changed]), had = hadOf(changed), b = had && say([{...changed, title: had}]); L = a === b ? ["Today's " + a + " is lighter now."] : [...(b ? ["We eased today: " + a + " (was " + b + ")."] : []), "We eased today: " + a + ".", "Eased to " + a + "."]; }
  else if (r.level) L = easier ? [cap(say(t.still)) + " today. Easier version in the app.", cap(say(one)) + ". Easier version in the app."] : [cap(say(t.still)) + " today. Keep it easy.", cap(say(one)) + " today."];
  else L = [cap(say(t.still)) + " today, as planned.", cap(say(t.still)) + " today."];
  const many = /^\d/.test(missed), rest = missed && !t.planned;
  if (rest){ title = own("Rest day"); L = ["Yesterday's " + missed + (many ? " are open: move or skip them." : " is open: move it or skip it.")]; }
  // the title: the app's own rotating lines (plan.js). "Sit this one out" only fits a day with nothing left to do
  if (!title) title = HP().morningPush({name, r: r.level === 2 && t.still.length && !changed ? {...r, level: 1} : r, sessions: t.still.length ? "x" : "Rest day", hard: !changed && t.still.some(HP().isHard), date, seed, eased: !!changed}).title;
  const late = missed && !rest && !t.race && !changed ? " Yesterday's " + missed + (many ? " are still open." : " is still open.") : "";
  return tidy({title, body: pick([...(late ? L.map(l => S + l + late) : []), ...L.map(l => S + l), ...L]), tag: "morning-" + date, url: changed || rest ? "./#today" : "./#recovery"});
}
export const TRACKER_APP = {garmin: "Garmin Connect", oura: "Oura", whoop: "WHOOP"};
/** 10:00 and last night never came. src: the tracker that sent the last one. */
export function lateCopy({t, src, date, units, broken}){
  const w = cap(dayPhrase(t.still, units)) + ". ", app = broken ? null : TRACKER_APP[src];   // broken: that tracker has its own message about it, so this one doesn't repeat it
  return tidy({title: "On for today", body: pick([...(app ? [w + "Last night isn't in yet: open " + app + " to sync."] : []), w + "Last night's sleep isn't in yet.", w.trim()]), tag: "morning-" + date, url: "./#checkin"});
}
/** No tracker: today's workout and the check-in. */
export function noneCopy({t, date, units}){
  const w = cap(dayPhrase(t.still, units)) + ". ";
  return tidy({title: "On for today", body: pick([w + "How did you sleep? Set your readiness.", w + "How did you sleep?", w.trim()]), tag: "morning-" + date, url: "./#checkin"});
}
