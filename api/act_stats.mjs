/* Full workout details (Dec 22, 2026; Matthew: "lets add everything other apps are showing for every kind of activity").
   What a watch or app really sent about one workout, beyond the columns activities already has, as one small object in SI units.
   Only numbers the source sent, or plain sums of its own samples; a missing or impossible one is left out, never guessed.
   Shown to the workout's owner only. It never goes to the AI and no count or statistic reads it (tests/act_stats_api.mjs).
     dev device · cad, cadx cadence (steps, turns or strokes a minute) · spdx fastest m/s · dn metres down · lo, hi height ·
     len pool lengths · pool length of the pool · steps · el, mv seconds elapsed, moving · w, wx, np, kj power · tmp °C ·
     strain WHOOP · z seconds in WHOOP's zones 0 to 5 · int Oura's word · re Strava's relative effort ·
     h heart rate, one average per hs seconds (null = no reading) */
const n = v => typeof v === "number" && Number.isFinite(v) ? v : null;
const in_ = (v, lo, hi, dp = 0) => { v = n(v); if (v === null || v < lo || v > hi) return undefined; const k = 10 ** dp; return Math.round(v * k) / k; };
const txt = v => String(v || "").replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, 40) || undefined;
export const tidy = o => { const out = {}; for (const [k, v] of Object.entries(o || {})) if (v !== undefined && v !== null) out[k] = v; return Object.keys(out).length ? out : null; };
export const HR_MAX_POINTS = 240;

// rows: [{t: seconds since the start, h: bpm}] in order -> {hs, h}: at most 240 averages. Null when there is too little to draw.
export function hrSeries(rows, secs){
  const ok = (rows || []).filter(r => n(r.t) !== null && r.t >= 0 && n(r.h) !== null && r.h >= 30 && r.h <= 240);
  if (ok.length < 8) return null;
  const end = Math.max(n(secs) || 0, ok[ok.length - 1].t); if (end < 120 || end > 86400) return null;
  const hs = Math.max(10, Math.ceil(end / HR_MAX_POINTS)), sum = [], cnt = [];
  for (const r of ok){ const i = Math.min(HR_MAX_POINTS - 1, Math.floor(r.t / hs)); sum[i] = (sum[i] || 0) + r.h; cnt[i] = (cnt[i] || 0) + 1; }
  const h = Array.from({length: sum.length}, (_, i) => cnt[i] ? Math.round(sum[i] / cnt[i]) : null);
  return h.filter(x => x !== null).length >= 6 ? {hs, h} : null;
}
const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
// weighted average power (30 s rolling average, 4th power mean): only from samples a few seconds apart, over at least 20 minutes
function weighted(t, w){
  if (w.length < 60 || t[t.length - 1] - t[0] < 1200 || (t[t.length - 1] - t[0]) / (t.length - 1) > 5) return null;
  let a = 0, s = 0, q = 0, c = 0;
  for (let i = 0; i < w.length; i++){ s += w[i]; while (t[i] - t[a] >= 30) s -= w[a++]; if (t[i] - t[0] >= 30){ q += (s / (i - a + 1)) ** 4; c++; } }
  return c ? (q / c) ** .25 : null;
}
const power = (t, w) => { const on = w.some(x => x > 0), a = mean(w), secs = t.length > 1 ? t[t.length - 1] - t[0] : 0;
  return on ? {w: in_(a, 1, 2000), wx: in_(Math.max(...w), 1, 3000), np: in_(weighted(t, w), 1, 2000), kj: in_(a * secs / 1000, 1, 50000)} : {}; };

// Garmin's activity summary
export function garminSummary(a){
  a = a || {};
  return tidy({dev: txt(a.deviceName),
    cad: in_(a.averageRunCadenceInStepsPerMinute, 20, 300) ?? in_(a.averageBikeCadenceInRoundsPerMinute, 10, 200) ?? in_(a.averageSwimCadenceInStrokesPerMinute, 5, 120),
    cadx: in_(a.maxRunCadenceInStepsPerMinute, 20, 400) ?? in_(a.maxBikeCadenceInRoundsPerMinute, 10, 250),
    spdx: in_(a.maxSpeedInMetersPerSecond, .2, 40, 2), dn: in_(a.totalElevationLossInMeters, 1, 9000), len: in_(a.numberOfActiveLengths, 1, 2000), steps: in_(a.steps, 1, 200000)});
}
// Garmin's activity samples: elapsed and moving time, height, power, the watch's thermometer, heart rate over time
export function garminDetail(samples){
  const s = (Array.isArray(samples) ? samples : []).filter(x => x && n(x.startTimeInSeconds) !== null); if (s.length < 2) return null;
  const last = s[s.length - 1], t0 = s[0].startTimeInSeconds, col = k => s.filter(x => n(x[k]) !== null), e = col("elevationInMeters").map(x => x.elevationInMeters), pw = col("powerInWatts"), tp = col("airTemperatureCelcius").map(x => x.airTemperatureCelcius);
  const clock = x => n(x.timerDurationInSeconds) ?? x.startTimeInSeconds - t0;
  return tidy({el: in_(last.clockDurationInSeconds, 1, 200000), mv: in_(last.movingDurationInSeconds, 1, 200000), ...(e.length > 9 ? {lo: in_(Math.min(...e), -450, 9000), hi: in_(Math.max(...e), -450, 9000)} : {}),
    ...(pw.length >= s.length * .7 ? power(pw.map(clock), pw.map(x => x.powerInWatts)) : {}), tmp: in_(mean(tp), -40, 55), ...(hrSeries(s.map(x => ({t: clock(x), h: x.heartRate})), clock(last)) || {})});
}
// WHOOP's workout score (v2)
export function whoopStats(sc){
  sc = sc || {}; const zd = sc.zone_durations || {}, z = ["zero", "one", "two", "three", "four", "five"].map(k => in_((n(zd["zone_" + k + "_milli"]) ?? NaN) / 1000, 0, 86400));
  const up = n(sc.altitude_gain_meter), ch = n(sc.altitude_change_meter);
  return tidy({strain: in_(sc.strain, .1, 21, 1), z: z.every(x => x !== undefined) && z.some(x => x > 0) ? z : undefined, dn: up !== null && ch !== null ? in_(up - ch, 1, 9000) : undefined});
}
export const ouraStats = w => tidy({int: ["easy", "moderate", "hard"].includes(w && w.intensity) ? w.intensity : undefined});
// what the iPhone app read from Apple Health for one workout
export function appleStats(r, minutes){
  r = r || {}; const hs = n(r.hs), h = Array.isArray(r.hrs) && hs >= 10 && hs <= 600 && r.hrs.length <= HR_MAX_POINTS && Math.abs(r.hrs.length * hs / 60 - minutes) <= Math.max(10, minutes) ? r.hrs.map(x => in_(x, 30, 240) ?? null) : null;
  return tidy({dev: txt(r.dev), pool: in_(r.pool, 10, 100, 2), ...(h && h.filter(x => x !== null).length >= 6 ? {hs: Math.round(hs), h} : {})});
}
// Strava's own numbers, read when the owner opens the workout and never stored. Its run cadence counts one leg; its power counts
// only from a real meter.
export function stravaStats(d, streams){
  d = d || {}; const foot = /run|walk|hike/i.test(d.sport_type || d.type || ""), pw = d.device_watts === true, g = k => streams && streams[k] && Array.isArray(streams[k].data) ? streams[k].data : null, t = g("time"), h = g("heartrate");
  return tidy({dev: txt(d.device_name), cad: in_((n(d.average_cadence) ?? NaN) * (foot ? 2 : 1), 5, 300), spdx: in_(d.max_speed, .2, 40, 2), hi: d.elev_high === 0 && d.elev_low === 0 ? undefined : in_(d.elev_high, -450, 9000), lo: d.elev_high === 0 && d.elev_low === 0 ? undefined : in_(d.elev_low, -450, 9000),
    el: in_(d.elapsed_time, 1, 400000), mv: in_(d.moving_time, 1, 400000), tmp: in_(d.average_temp, -40, 55), re: in_(d.suffer_score, 1, 2000),
    ...(pw ? {w: in_(d.average_watts, 1, 2000), np: in_(d.weighted_average_watts, 1, 2000), wx: in_(d.max_watts, 1, 3000), kj: in_(d.kilojoules, 1, 50000)} : {}),
    ...(t && h ? hrSeries(t.map((x, i) => ({t: x, h: h[i]})), t[t.length - 1]) || {} : {})});
}
export const stravaLaps = d => { const l = (Array.isArray(d && d.laps) ? d.laps : []).slice(0, 80).map(x => [Math.round(x.distance || 0), Math.round(x.moving_time || 0), Math.round(x.average_heartrate || 0)]).filter(x => x[1] > 0); return l.length > 1 ? l : null; };
