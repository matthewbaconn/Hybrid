/* Units (Dec 7, 2026: a member asked for metric). Mileset keeps every stored and planned number in the units it has
   always used: miles, seconds per mile, feet, pounds, inches, Fahrenheit. This file is the ONE place that turns those
   into what the member reads (imperial or metric) and turns what they type back into stored units. Shared by the app
   (index.html), the plan logic (plan.js, the Garmin push) and the server (api/worker.js: emails, pushes, the coach).
   Rounding, the same everywhere: distance 1 decimal (2 under 1 km for laps), pace and pace offsets whole seconds,
   speed 1 decimal, elevation, height and temperature whole numbers, weight 1 decimal. Race names (5K, Half marathon,
   Marathon) are names, never converted. No DOM, no network. */
(function(root){
"use strict";
const MI_KM = 1.609344, FT_M = 0.3048, LB_KG = 0.45359237, IN_CM = 2.54, OZ_ML = 29.5735;
const norm = u => u === "metric" ? "metric" : "imperial";   // anything unknown or missing is imperial (every member before Dec 7)
const isM = u => norm(u) === "metric";
const rnd = (x, dp) => { const f = Math.pow(10, dp || 0); return Math.round((+x) * f) / f; };
const ok = x => x != null && x !== "" && isFinite(+x);
const pad = n => String(n).padStart(2, "0");
const mss = s => { s = Math.round(+s); if (!isFinite(s) || s <= 0 || s >= 3600) return "–:––"; return Math.floor(s / 60) + ":" + pad(s % 60); };

/* raw conversions */
const miToKm = mi => mi * MI_KM, kmToMi = km => km / MI_KM;
const ftToM = ft => ft * FT_M, mToFt = m => m / FT_M;
const lbToKg = lb => lb * LB_KG, kgToLb = kg => kg / LB_KG;
const inToCm = i => i * IN_CM, cmToIn = cm => cm / IN_CM;
const fToC = f => (f - 32) * 5 / 9, cToF = c => c * 9 / 5 + 32;
const secMiToKm = s => s / MI_KM, secKmToMi = s => s * MI_KM;   // a pace: seconds per mile <-> seconds per km
const mphToKmh = v => v * MI_KM;
const ozToMl = oz => oz * OZ_ML, mlToOz = ml => ml / OZ_ML;   // fluid ounces (race fueling, sweat rate)

/* labels */
const du = u => isM(u) ? "km" : "mi";                         // short distance unit
const dWord = u => isM(u) ? "kilometers" : "miles";             // "Weekly kilometers"
const dCap = u => isM(u) ? "Kilometers" : "Miles";
const pu = u => isM(u) ? "/km" : "/mi";                        // after a pace: 5:17/km
const su = u => isM(u) ? "km/h" : "mph";
const eu = u => isM(u) ? "m" : "ft";
const wu = u => isM(u) ? "kg" : "lb";
const hu = u => isM(u) ? "cm" : "in";
const tu = u => isM(u) ? "°C" : "°F";
const fu = u => isM(u) ? "ml" : "oz";

/* stored value -> number in the member's unit */
const dist = (mi, u, dp) => !ok(mi) ? null : rnd(isM(u) ? miToKm(+mi) : +mi, dp == null ? 1 : dp);
const pace = (sPerMi, u) => !ok(sPerMi) ? null : Math.round(isM(u) ? secMiToKm(+sPerMi) : +sPerMi);
const paceOff = (sPerMi, u) => !ok(sPerMi) ? null : Math.round(isM(u) ? secMiToKm(+sPerMi) : +sPerMi);   // "5 s/mi faster" -> "3 s/km faster"
const speed = (mph, u) => !ok(mph) ? null : rnd(isM(u) ? mphToKmh(+mph) : +mph, 1);
const elev = (ft, u) => !ok(ft) ? null : Math.round(isM(u) ? ftToM(+ft) : +ft);
const weight = (lb, u, dp) => !ok(lb) ? null : rnd(isM(u) ? lbToKg(+lb) : +lb, dp == null ? 1 : dp);
const height = (inch, u) => !ok(inch) ? null : Math.round(isM(u) ? inToCm(+inch) : +inch);
const temp = (f, u) => !ok(f) ? null : Math.round(isM(u) ? fToC(+f) : +f);
const fluid = (oz, u) => !ok(oz) ? null : isM(u) ? Math.round(ozToMl(+oz) / 10) * 10 : Math.round(+oz);   // ml to the nearest 10

/* stored value -> text with its unit */
const distStr = (mi, u, dp) => ok(mi) ? dist(mi, u, dp) + " " + du(u) : "";
const paceStr = (sPerMi, u) => ok(sPerMi) ? mss(pace(sPerMi, u)) + pu(u) : "";
const paceRange = (a, b, u) => mss(pace(Math.min(a, b), u)) + "–" + mss(pace(Math.max(a, b), u)) + pu(u);   // fast–slow
const speedStr = (mph, u) => ok(mph) ? speed(mph, u) + " " + su(u) : "";
const elevStr = (ft, u) => ok(ft) ? elev(ft, u).toLocaleString("en-US") + " " + eu(u) : "";
const weightStr = (lb, u, dp) => ok(lb) ? weight(lb, u, dp) + " " + wu(u) : "";
const heightStr = (inch, u) => !ok(inch) ? "" : isM(u) ? height(inch, u) + " cm" : Math.floor(Math.round(+inch) / 12) + "′" + (Math.round(+inch) % 12) + "″";
const tempStr = (f, u) => ok(f) ? temp(f, u) + tu(u) : "";
const fluidStr = (oz, u) => ok(oz) ? fluid(oz, u) + " " + fu(u) : "";
// Recorded swims use actual metres, unlike the rounded pool targets in plans.
function swimFacts(a, u, stats = {}, laps = [], track){
  const s = stats || {}, stored = a.mi * 1609.344, all = s.swimTotal || a.minutes * 60;
  const scale = isM(u) ? 1 : .9144, unit = isM(u) ? "m" : "yd";
  const open = !s.len && !s.pool && (/open[ _-]*water/i.test(a.sport + " " + a.name) || (a.trk || track?.d?.length) && !/pool|lap.swim/i.test(a.sport + " " + a.name));
  // Older Garmin summaries kept only hundredths of a mile. Recover a standard
  // pool only when exactly one length count product rounds to that value.
  const matches = s.len && !s.pool && !s.swimM ? [22.86, 25, 50].filter(m => Math.round(m * s.len / 1609.34 * 100) === Math.round(a.mi * 100)) : [];
  const pool = s.pool || (matches.length === 1 ? matches[0] : 0);
  const total = laps.reduce((sum, l) => sum + (l?.[0] > 0 ? +l[0] : 0), 0);
  const exact = pool * s.len || s.swimM || [track?.d?.at(-1), total].find(x => x > 0 && Math.abs(x / stored - 1) <= .03);
  const m = exact || stored, n = exact ? Math.round(m / scale) : Math.round(m / scale / 10) * 10;
  // Timer-based lap splits can include wall rest, even with complete distance.
  const moving = s.mv > 0 && (!all || s.mv <= all + (s.swimTotal ? 0 : 30));
  const sec = moving ? s.mv : all, h = Math.floor(sec / 3600);
  const time = sec > 0 ? (h ? h + ":" + pad(Math.floor(sec / 60) % 60) : Math.floor(sec / 60)) + ":" + pad(sec % 60) : "";
  return {m, sec, time, rest: Math.max(0, all - sec),
    distance: m > 0 ? n.toLocaleString("en-US") + " " + unit : "",
    avg_pace: m > 0 && sec > 0 && (moving || open) ? mss(sec * scale * 100 / m) + "/100 " + unit : ""};
}
const sportNumbers = (a, facts) => [facts.distance, facts.time, facts.avg_pace, a.avg_hr ? a.avg_hr + " bpm" : ""].filter(Boolean).join(" · ");

// A saved review may predate the detail upload or contain an old mile pace.
function swimReview(rv, a, facts){
  const out = {...rv, numbers: sportNumbers(a, facts)};
  for (const key of ["headline", "meaning", "next"]){
    if (/\b(?:mi|miles?)\b|\/mi\b/i.test(out[key])) out[key] = key === "headline" ? "Swim complete" : "";
  }
  return out;
}

// swim distances (Dec 15: "EVERYTHING in the app" follows the setting): plans count yards; metric reads meters, rounded to
// 5 m under 100 and 25 m from there (a pool set reads 1375 m, not 1371.6 m). Thousands get a comma.
const swimM = yd => { const m = yd * 0.9144; return m < 100 ? Math.round(m / 5) * 5 : Math.round(m / 25) * 25; };
const swim = (yd, u) => !ok(yd) ? null : isM(u) ? swimM(+yd) : Math.round(+yd);
const swimStr = (yd, u) => ok(yd) ? String(swim(yd, u)).replace(/\B(?=(\d{3})+(?!\d))/g, ",") + " " + (isM(u) ? "m" : "yd") : "";

/* what the member typed (in their unit) -> stored unit. Empty or not a number gives null. */
const num = v => { const n = parseFloat(String(v == null ? "" : v).replace(",", ".")); return isFinite(n) ? n : null; };
const distIn = (v, u) => { const n = num(v); return n == null ? null : isM(u) ? rnd(kmToMi(n), 3) : n; };
const weightIn = (v, u) => { const n = num(v); return n == null ? null : isM(u) ? rnd(kgToLb(n), 2) : n; };
const heightIn = (v, u) => { const n = num(v); return n == null ? null : isM(u) ? rnd(cmToIn(n), 1) : n; };
const elevIn = (v, u) => { const n = num(v); return n == null ? null : isM(u) ? Math.round(mToFt(n)) : n; };
const paceIn = (secPerUnit, u) => !ok(secPerUnit) ? null : Math.round(isM(u) ? secKmToMi(+secPerUnit) : +secPerUnit);
const tempIn = (v, u) => { const n = num(v); return n == null ? null : isM(u) ? Math.round(cToF(n)) : n; };
const fluidIn = (v, u) => { const n = num(v); return n == null ? null : isM(u) ? rnd(mlToOz(n), 1) : n; };

/* the default for a new sign-up: imperial only where the country uses it (US, Liberia, Myanmar) */
function fromLocale(loc){
  const s = String(loc || ""), m = /[-_]([A-Za-z]{2})(?:$|[-_@.])/.exec(s);
  if (!m) return /^en$/i.test(s) || !s ? "imperial" : "metric";   // a bare "en" (no country) stays imperial, the old default
  return ["US", "LR", "MM"].includes(m[1].toUpperCase()) ? "imperial" : "metric";
}

/* Plan prose, step labels, coach-written text from older plans: "Warm up 1.5 mi easy", "8:30–9:10 /mi", "Reps 5 s/mi
   faster", "45 lb", "6.5 mph", "310 ft of climb", "82°F". Imperial returns the text untouched. HTML tags are skipped, so
   a class or id such as "a-mi" is never touched. Metric distances already in the text ("6 × 800 m", "1 km") stay. */
const NUM = "(\\d+(?:\\.\\d+)?)", RANGE = NUM + "(?:\\s*([–-])\\s*" + NUM + ")?";
function convertText(t, u){
  const P = (a) => mss(pace(a, u));
  return t
    // paces: 8:30/mi, 8:30 /mi, 8:30–9:10 /mi, 8:30 min/mi, 8:30 per mile
    .replace(/(\d{1,2}:\d{2})(?:\s*([–-])\s*(\d{1,2}:\d{2}))?(\s*)(?:min\s*)?(?:\/\s*mi(?:le)?|per mile)\b/g, (m0, a, dash, b, sp) => {
      const sec = x => { const [mm, ss] = x.split(":").map(Number); return mm * 60 + ss; };
      return P(sec(a)) + (b ? dash + P(sec(b)) : "") + sp + "/km"; })
    // pace offsets: 5 s/mi, 10 sec/mi, 15 seconds per mile
    .replace(/(\d+)\s*(s|sec|seconds?)\s*(?:\/\s*mi(?:le)?|per mile)\b/g, (m0, n, w) => paceOff(+n, u) + " " + w + "/km")
    // a pace unit on its own: "min/mi", "(/mi)"
    .replace(/min\/mi\b/g, "min/km").replace(/(^|[\s(])\/mi\b/g, "$1/km")
    // speeds and distances (a range keeps its dash)
    .replace(new RegExp(RANGE + "\\s*mph\\b", "g"), (m0, a, d, b) => speed(+a, u) + (b ? d + speed(+b, u) : "") + " km/h")
    .replace(new RegExp(RANGE + "(\\s*|-)(miles|mile|mi)\\b", "g"), (m0, a, d, b, sp, w) => dist(+a, u) + (b ? d + dist(+b, u) : "") + (sp === "-" ? "-km" : " km"))
    .replace(/\bhalf a mile\b/g, "800 m").replace(/\ba mile\b/g, "a kilometer").replace(/\bper mile\b/g, "per km").replace(/\b(each|every|first|last|final) mile\b/g, "$1 kilometer")
    .replace(/\bmileage\b/g, "distance").replace(/\bMileage\b/g, "Distance").replace(/\bmiles\b/g, "kilometers").replace(/\bMiles\b/g, "Kilometers")
    .replace(/\bmile\b/g, "kilometer").replace(/\bMile\b/g, "Km")
    // weights, elevation, temperature
    .replace(new RegExp(RANGE + "\\s*(lbs|lb|pounds)\\b", "g"), (m0, a, d, b) => weight(+a, u) + (b ? d + weight(+b, u) : "") + " kg")
    .replace(new RegExp(NUM + "(\\s*|-)(ft|feet|foot)\\b", "g"), (m0, a, sp) => elev(+a, u) + (sp === "-" ? "-m" : " m"))
    .replace(new RegExp(NUM + "\\s*°\\s*F\\b", "g"), (m0, a) => temp(+a, u) + "°C")
    // swims: "1500 yd", "25 yd pickups", "100 yd" (Dec 15)
    .replace(new RegExp(RANGE + "\\s*(yd|yards?)\\b", "g"), (m0, a, d, b) => swimM(+a) + (b ? d + swimM(+b) : "") + " m");
}
function text(str, u){
  if (str == null || !isM(u)) return str;
  return String(str).split(/(<[^>]*>)/).map(p => p.charAt(0) === "<" ? p : convertText(p, u)).join("");
}

/* What a UI must never show a metric member: an imperial unit after a number, or a /mi pace (tests use this). */
const IMPERIAL_LEFT = /\d\s*(mi|miles|mile|lbs?|mph|ft|feet)\b|\/mi\b|°F|min\/mi/;

/* The one line every AI prompt gets, so the coach writes in the member's units. Plan data handed to the AI stays in
   miles; this tells it to convert. Imperial gets nothing: their prompts are unchanged. */
const aiLine = u => isM(u)
  ? "The athlete uses METRIC units. Write every distance in km, every pace in min/km, speeds in km/h, elevation in m, body and lifting weights in kg, temperatures in °C. Data below may be in miles, sec/mile, ft and lb: convert it (1 mi = 1.609 km, 1 lb = 0.4536 kg) before you write it. Race names stay as they are (5K, half marathon, marathon)."
  : "";   // imperial members' prompts stay exactly as they were before Dec 7

root.HU = {norm, isM, miToKm, kmToMi, ftToM, mToFt, lbToKg, kgToLb, inToCm, cmToIn, fToC, cToF, secMiToKm, secKmToMi, mphToKmh, ozToMl, mlToOz,
  du, dWord, dCap, pu, su, eu, wu, hu, tu, fu, dist, pace, paceOff, speed, elev, weight, height, temp, fluid,
  distStr, paceStr, paceRange, speedStr, elevStr, weightStr, heightStr, tempStr, fluidStr, mss, swim, swimStr, swimFacts, sportNumbers, swimReview,
  distIn, weightIn, heightIn, elevIn, paceIn, tempIn, fluidIn, fromLocale, text, IMPERIAL_LEFT, aiLine, MI_KM};
})(typeof globalThis !== "undefined" ? globalThis : self);
