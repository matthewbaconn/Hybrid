/* ---------- Apple Watch workouts through the Apple Health Shortcut (Dec 7, 2026) ----------
   Matthew approved "Apple Watch workouts come in". The same iPhone Shortcut that sends sleep, heart rate, weight and steps
   to /api/import (with the member's own import key) can also send the workouts it finds in Apple Health, in a `workouts`
   field. Two shapes are accepted:
     - JSON (POST body): workouts: [{type, start, end?, duration_s, distance_m, kcal, avg_hr, source}, ...]
     - text, one workout per line, "name=value" pairs split by ";" or "|" (what a Shortcut "Repeat with Each" + "Text"
       builds most easily):  type=Running; start=2026-12-06T07:02:00-05:00; duration=31 min; distance=5.01 km; energy=420 kcal; hr=152; source=Apple Watch
   Units in text are read (min/hr/sec or 0:31:20, km/mi/m/yd, kcal/kJ); a plain number means seconds, meters and kcal.
   Strict on purpose: at most 50 workouts a post, only the last 14 days, sane ranges, anything else is skipped.
   This module is pure (no database), so tests/apple_workouts.mjs can check it directly; worker.js stores the result. */
import { localStamp, tzOff } from "./devices.mjs";

export const MAX_WORKOUTS = 50, MAX_DAYS = 14, MAX_TEXT = 20000;

// Apple's workout type name -> the app's type (run, bike, swim, lift, other) and a sport name for "other".
// Walking and hiking are "other" (the plan's walk sessions match "other" workouts). Strength training is "lift", like
// Garmin's and the linked devices' strength workouts, so it checks off a planned lift day.
export function mapType(raw){
  const s = String(raw || "").replace(/^HKWorkoutActivityType/i, "").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").trim().toLowerCase();
  if (!s) return null;
  if (/wheelchair/.test(s)) return {type: "other", sport: "Wheelchair"};
  if (/\brun|jog|track and field|treadmill/.test(s)) return {type: "run", sport: "Running"};
  if (/cycl|bik|\bride|spin/.test(s)) return {type: "bike", sport: "Cycling"};
  if (/swim/.test(s)) return {type: "swim", sport: "Swimming"};
  if (/strength|weight|lift|core training|powerlift/.test(s)) return {type: "lift", sport: "Strength"};
  if (/hik/.test(s)) return {type: "other", sport: "Hiking"};
  if (/walk/.test(s)) return {type: "other", sport: "Walking"};
  if (/high intensity|hiit|cross ?training|mixed cardio|bootcamp|circuit/.test(s)) return {type: "other", sport: "HIIT"};
  // anything else keeps Apple's own name (Soccer, Yoga, Pickleball, Rowing, Elliptical...), which plan.js sportOf reads
  return {type: "other", sport: title(s).slice(0, 30)};
}
const title = s => s.replace(/\b\w/g, c => c.toUpperCase());

// seconds from "31 min", "1 hr 2 min", "1:02:03", "31:20", "1862" (plain = seconds)
export function seconds(v){
  if (typeof v === "number") return v;
  const t = String(v == null ? "" : v).trim().toLowerCase().replace(",", ".");
  if (!t) return NaN;
  const c = t.match(/^(\d+):(\d{2})(?::(\d{2}))?$/);
  if (c) return c[3] != null ? +c[1] * 3600 + +c[2] * 60 + +c[3] : +c[1] * 60 + +c[2];
  const h = t.match(/(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hour|hours)\b/), m = t.match(/(\d+(?:\.\d+)?)\s*(?:m|min|mins|minute|minutes)\b/), s = t.match(/(\d+(?:\.\d+)?)\s*(?:s|sec|secs|second|seconds)\b/);
  if (h || m || s) return (h ? +h[1] * 3600 : 0) + (m ? +m[1] * 60 : 0) + (s ? +s[1] : 0);
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : NaN;
}
// meters from "5.01 km", "3.1 mi", "400 m", "800 yd", "5010" (plain = meters)
export function meters(v){
  if (typeof v === "number") return v;
  const t = String(v == null ? "" : v).trim().toLowerCase().replace(/(\d),(\d{3})(?!\d)/g, "$1$2").replace(",", ".");
  if (!t) return NaN;
  const m = t.match(/^(-?\d+(?:\.\d+)?)\s*([a-z]*)/); if (!m) return NaN;
  const n = +m[1], u = m[2];
  return !u || u === "m" || /^met/.test(u) ? n : /^(km|kilomet)/.test(u) ? n * 1000 : /^(mi|mile)/.test(u) ? n * 1609.34 : /^(yd|yard)/.test(u) ? n * 0.9144 : /^(ft|feet|foot)/.test(u) ? n * 0.3048 : NaN;
}
// kcal from "420 kcal", "420 cal", "1757 kJ", "420"
export function kcal(v){
  if (typeof v === "number") return v;
  const t = String(v == null ? "" : v).trim().toLowerCase().replace(/(\d),(\d{3})(?!\d)/g, "$1$2").replace(",", ".");
  const m = t.match(/^(\d+(?:\.\d+)?)\s*([a-z]*)/); if (!m) return NaN;
  return /^kj|kilojoule/.test(m[2]) ? +m[1] / 4.184 : +m[1];
}
const num = v => { const m = String(v == null ? "" : v).replace(",", ".").match(/\d+(\.\d+)?/); return m ? Number(m[0]) : NaN; };

// the instant (ms) and the local clock "YYYY-MM-DDTHH:MM" of an ISO time. With an offset ("-05:00") the clock in the
// string is the local time; with "Z" or none, the member's time zone gives it.
export function when(iso, tz){
  const s = String(iso || "").trim();
  const m = s.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?\s*(Z|[+-]\d{2}:?\d{2})?$/i);
  if (!m) return null;
  const clock = m[1] + "T" + m[2] + ":" + m[3], sec = m[4] || "00";
  if (m[5] && m[5].toUpperCase() !== "Z"){
    const off = m[5].replace(/^([+-]\d{2})(\d{2})$/, "$1:$2"), ms = Date.parse(clock + ":" + sec + off);
    return isFinite(ms) ? {ms, local: clock} : null;
  }
  if (m[5]){ const ms = Date.parse(clock + ":" + sec + "Z"); return isFinite(ms) ? {ms, local: localStamp(ms, tzOff(tz, ms))} : null; }
  // no offset: the member's own clock
  const guess = Date.parse(clock + ":" + sec + "Z"); if (!isFinite(guess)) return null;
  const ms = guess - tzOff(tz, guess) * 60e3;
  return {ms, local: clock};
}

const ALIAS = {type: "type", workout: "type", activity: "type", name: "type", start: "start", start_date: "start", startdate: "start", begin: "start",
  end: "end", end_date: "end", enddate: "end", duration: "duration", duration_s: "duration_s", time: "duration",
  distance: "distance", distance_m: "distance_m", energy: "kcal", active_energy: "kcal", kcal: "kcal", calories: "kcal", cal: "kcal",
  hr: "avg_hr", avg_hr: "avg_hr", heart_rate: "avg_hr", average_heart_rate: "avg_hr", source: "source", device: "source"};
const keyOf = k => ALIAS[String(k || "").trim().toLowerCase().replace(/[\s-]+/g, "_")];
// one text line -> fields
function lineFields(line){
  const o = {};
  for (const part of line.split(/[;|]/)){
    const i = part.indexOf("="); if (i < 1) continue;
    const k = keyOf(part.slice(0, i)); if (k && o[k] == null) o[k] = part.slice(i + 1).trim();
  }
  return o;
}
function objFields(x){
  const o = {}; if (!x || typeof x !== "object" || Array.isArray(x)) return o;
  for (const [k, v] of Object.entries(x)){ const kk = keyOf(k); if (kk && o[kk] == null && (typeof v === "string" || typeof v === "number")) o[kk] = v; }
  return o;
}

/* The workouts a post carries, checked and turned into activity rows (without id/user). Returns {acts, skipped, error}.
   error (a 400 for the whole field) only when the field is not a list or text at all, or is too big. */
export async function parseWorkouts(raw, {tz, nowMs} = {}){
  nowMs = nowMs || Date.now(); tz = tz || "America/New_York";
  if (raw == null || raw === "") return {acts: [], skipped: 0};
  let items;
  if (Array.isArray(raw)) items = raw.map(objFields);
  else if (typeof raw === "string"){
    if (raw.length > MAX_TEXT) return {acts: [], skipped: 0, error: "Too many workouts in one sync."};
    const t = raw.trim();
    if (t.startsWith("[")){ try { const j = JSON.parse(t); if (!Array.isArray(j)) throw 0; items = j.map(objFields); } catch(e){ return {acts: [], skipped: 0, error: "Couldn't read the workouts."}; } }
    else items = t.split(/\r?\n+/).map(x => x.trim()).filter(Boolean).map(lineFields);
  } else return {acts: [], skipped: 0, error: "Couldn't read the workouts."};
  let skipped = Math.max(0, items.length - MAX_WORKOUTS);
  const out = [], seen = new Set(), oldest = nowMs - MAX_DAYS * 864e5;
  for (const f of items.slice(0, MAX_WORKOUTS)){
    const bad = () => { skipped++; };
    const kind = typeof f.type === "string" && f.type.length <= 60 ? mapType(f.type) : null;
    const st = when(f.start, tz);
    if (!kind || !st || st.ms < oldest || st.ms > nowMs + 3600e3){ bad(); continue; }
    // Strava can write its workouts into Apple Health. Those are Strava's data (hard rule 3: never to the AI), and a Strava
    // link brings them in already, so the Shortcut's copy is left out.
    const source = f.source == null ? "" : String(f.source).replace(/\s+/g, " ").trim().slice(0, 60);
    if (/strava/i.test(source)){ bad(); continue; }
    let dur = f.duration_s != null ? Number(f.duration_s) : f.duration != null ? seconds(f.duration) : NaN;
    if (!isFinite(dur) && f.end != null){ const en = when(f.end, tz); if (en) dur = (en.ms - st.ms) / 1000; }
    if (!(dur >= 60 && dur <= 24 * 3600)){ bad(); continue; }
    const dm = f.distance_m != null ? Number(f.distance_m) : f.distance != null && String(f.distance).trim() !== "" ? meters(f.distance) : 0;
    if (!(dm >= 0 && dm <= 400000)){ bad(); continue; }
    const kc = f.kcal != null && String(f.kcal).trim() !== "" ? kcal(f.kcal) : 0;
    if (!(kc >= 0 && kc <= 10000)){ bad(); continue; }
    const hr = f.avg_hr != null && String(f.avg_hr).trim() !== "" ? num(f.avg_hr) : 0;
    if (!(hr === 0 || hr >= 30 && hr <= 250)){ bad(); continue; }
    const minutes = Math.round(dur / 60);
    // stable id: the same workout gives the same id on every sync, however its numbers are formatted
    const ext_id = "ah" + (await sha(new Date(Math.floor(st.ms / 60e3) * 60e3).toISOString() + "|" + kind.type + "|" + String(f.type).trim().toLowerCase() + "|" + minutes)).slice(0, 22);
    if (seen.has(ext_id)) continue; seen.add(ext_id);
    out.push({ext_id, date: st.local.slice(0, 10), start_local: st.local, type: kind.type, sport: kind.sport,
      name: String(f.type).replace(/^HKWorkoutActivityType/i, "").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_]+/g, " ").trim().replace(/^./, c => c.toUpperCase()).slice(0, 80),
      mi: dm > 0 ? Math.round(dm / 1609.34 * 100) / 100 : 0, minutes, cal: Math.round(kc), avg_hr: Math.round(hr), source_name: source});
  }
  return {acts: out, skipped};
}
async function sha(s){ return [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, "0")).join(""); }
