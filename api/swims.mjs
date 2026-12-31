/* A swim's real distance, swimming time and pace (Dec 29, 2026). One answer for the app and the coach's review.
   What Garmin sends for a pool swim (checked on every pool swim saved in December): distanceInMeters, durationInSeconds
   (rest at the wall included), numberOfActiveLengths and averageSpeedInMetersPerSecond. It sends no pool length, no moving
   time and laps without a distance, so rest can't be taken off with those. The average speed is the only number that can
   leave rest out: distance / speed is the time spent swimming. When that says nothing new and the swim has several laps (a
   watch starts one at each rest), the swimming time isn't known, and no pace is shown rather than a wrong one. */
import "./next/units.js";
const MI = 1609.344, POOLS = [22.86, 25, 50, 30.48, 33.33];
// What the member's own pages and review need from a workout's stats and laps, never the samples or the route.
export const SWIM_X = "CASE WHEN COALESCE(type_set, type) = 'swim' THEN json_object('len', json_extract(stats, '$.len'), 'pool', json_extract(stats, '$.pool'), 'm', json_extract(stats, '$.swimM'), " +
  "'t', json_extract(stats, '$.swimT'), 'v', json_extract(stats, '$.swimV'), 'el', json_extract(stats, '$.el'), 'laps', CASE WHEN json_valid(laps) THEN json_array_length(laps) ELSE 0 END, " +
  "'gps', (poly IS NOT NULL OR track IS NOT NULL)) WHEN source = 'garmin' AND mi > 0 THEN json_object('m', json_extract(stats, '$.distM')) END AS swim_x";

// Garmin's summary numbers for a swim, kept beside the workout; its miles and minutes stay as they were (training load, calories)
export function garminSwim(a){
  const o = {}, n = (k, v, lo, hi) => { v = +v; if (v >= lo && v <= hi) o[k] = v; };
  n("swimM", a.distanceInMeters, 1, 100000); n("swimT", Math.round(a.durationInSeconds), 1, 200000); n("swimV", a.averageSpeedInMetersPerSecond, .1, 2.6);
  return o;
}
// Any other Garmin workout's metres. Miles are saved to 0.01, so a 5,000 m run came back as 5.01 km (Dec 29, 2026).
export const garminDist = a => { const m = +a.distanceInMeters; return m > 0 && m < 2e6 ? {distM: Math.round(m * 10) / 10} : {}; };
// The pool, when only one standard length times the lengths swum gives the distance the watch saved (kept to 0.01 mi)
export function poolOf(mi, len, m){
  if (!(len > 0)) return null;
  const hit = POOLS.filter(p => m > 0 ? Math.abs(p * len - m) < 1 : Math.round(p * len / 1609.34 * 100) === Math.round(mi * 100));
  return hit.length === 1 ? hit[0] : null;
}
// {m metres, exact, sec seconds swum (0 = not known), all seconds in total, pool}
export function swimOf(a, x){
  if (typeof x === "string") try { x = JSON.parse(x); } catch { x = null; }
  x = x || {};
  const mi = +a.mi || 0, near = v => v > 0 && Math.abs(v / (mi * MI) - 1) <= .03, pool = x.pool || poolOf(mi, x.len, x.m);
  const exact = [x.m, x.len * pool].find(near), m = exact || mi * MI, all = x.t || (a.minutes || 0) * 60;
  const open = /open.?water/i.test((a.sport || "") + " " + (a.name || "")) || !!x.gps;
  let sec = 0;
  if (a.source === "strava" || a.source === "manual" || open) sec = all;   // Strava's time is moving time; a typed time is the member's own; open water has no wall to rest at
  else if (a.source === "garmin"){
    const t = x.v > 0 && m > 0 ? m / x.v : 0, one = !(x.laps > 1) && x.el > 0;
    sec = t >= all * .2 && t < all * .98 ? Math.round(t) : one ? all : 0;
  }
  return {m, exact: !!exact, sec, all, pool};
}
export function swimWords(a, x, u){
  const f = swimOf(a, x), met = HU.isM(u), scale = met ? 1 : .9144, unit = met ? "m" : "yd";
  const n = f.exact ? Math.round(f.m / scale) : Math.round(f.m / scale / 10) * 10, hms = s => { const h = Math.floor(s / 3600), p = v => String(v).padStart(2, "0"); return (h ? h + ":" + p(Math.floor(s / 60) % 60) : Math.floor(s / 60)) + ":" + p(Math.round(s % 60)); };
  return {distance: f.m > 0 ? n.toLocaleString("en-US") + " " + unit : "", time: f.sec && f.sec !== a.minutes * 60 ? hms(f.sec) : a.minutes ? a.minutes + " min" : "",
    pace: f.m > 0 && f.sec > 0 ? HU.mss(f.sec * scale * 100 / f.m) + "/100 " + unit : ""};
}
export const swimNumbers = (a, x, u) => { const w = swimWords(a, x, u); return [w.distance, w.time, w.pace, a.avg_hr ? "avg HR " + a.avg_hr : ""].filter(Boolean).join(" · "); };
// what the AI gets instead of miles and a pace per mile
export function swimForCoach(a, x, u){
  const w = swimWords(a, x, u);
  return {distance: w.distance, ...(w.pace ? {time: w.time, avg_pace: w.pace} : {total_time_with_rests: w.time})};
}
export const swimAsk = u => " This is a swim: give its distance in " + (HU.isM(u) ? "metres" : "yards") + " and any pace per 100, never in miles, and give no pace if none is listed.";
// One saved swim on its way to the app: the exact distance (still in miles, which every version of the app reads), the seconds
// swum, and its review's numbers written again. Nothing saved changes.
export function showSwims(acts, reviews, u){
  for (const a of acts){
    const x = a.swim_x; delete a.swim_x;
    if (a.type !== "swim"){   // a member on km gets the exact distance; on miles the saved one is already right to 0.01
      let m = 0; try { m = x && HU.isM(u) ? +JSON.parse(x).m : 0; } catch {}
      if (m > 0 && Math.abs(m / MI - a.mi) <= .006) a.mi = +(m / MI).toFixed(5);
      continue;
    }
    const f = swimOf(a, x), rv = reviews && reviews[a.id];
    if (rv) reviews[a.id] = {...rv, numbers: swimNumbers(a, x, u), meaning: /\/mi\b|(per|a) mile\b|\d ?(mi|miles?)\b/i.test(rv.meaning || "") ? "" : rv.meaning};
    if (f.exact) a.mi = +(f.m / MI).toFixed(5);
    a.swim_sec = f.sec;
  }
  return acts;
}
