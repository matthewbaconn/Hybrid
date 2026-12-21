// Colored route maps (Dec 21, 2026): one small shape for a workout's point-by-point data, from Garmin's activity samples,
// Strava's streams, an Apple Health route or a run tracked in Mileset. {v: 1, p: encoded route, t: seconds moving, d: metres, h: bpm, e: metres up, w: watts}. h, e and w are
// there only when most points have them. HP.trackView (plan.js) turns it into colours in the app. It never goes to the AI.
export const TRACK_MAX = 500;
const num = v => typeof v === "number" && Number.isFinite(v) ? v : null;
const r1 = v => Math.round(v * 10) / 10;

// rows: [{la, ln, t, d, h, e, w}] in order. Points without a position, time or distance are dropped; null when too little is left.
export function packTrack(rows, encodePolyline){
  const ok = []; let t = -1, d = -1;
  for (const r of rows || []){
    if (num(r.la) === null || num(r.ln) === null || num(r.t) === null || num(r.d) === null || (r.la === 0 && r.ln === 0) || Math.abs(r.la) > 90 || Math.abs(r.ln) > 180) continue;
    if (r.t < t || r.d < d) continue;   // a watch that jumps back in time or distance: that point is skipped
    if (r.t === t) continue;            // paused: the clock doesn't move
    t = r.t; d = r.d; ok.push(r);
  }
  if (ok.length < 10 || ok[ok.length - 1].d - ok[0].d < 100) return null;
  // thin to at most TRACK_MAX points; what falls between two kept points is averaged into the later one
  const step = Math.max(1, (ok.length - 1) / (TRACK_MAX - 1)), keep = []; let from = 0;
  for (let k = 0; ; k++){
    const i = Math.min(ok.length - 1, Math.round(k * step)), part = ok.slice(from, i + 1);
    const avg = (key, lo, hi) => { const v = part.map(x => num(x[key])).filter(x => x !== null && x >= lo && x <= hi); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
    keep.push({la: ok[i].la, ln: ok[i].ln, t: ok[i].t - ok[0].t, d: ok[i].d - ok[0].d, h: avg("h", 30, 240), e: avg("e", -500, 9000), w: avg("w", 0, 2500)});
    from = i + 1; if (i === ok.length - 1) break;
  }
  const most = key => keep.filter(x => x[key] !== null).length >= keep.length * .7;
  const out = {v: 1, p: encodePolyline(keep.map(x => [x.la, x.ln])), t: keep.map(x => Math.round(x.t)), d: keep.map(x => Math.round(x.d))};
  if (most("h")) out.h = keep.map(x => x.h === null ? null : Math.round(x.h));
  if (most("e")) out.e = keep.map(x => x.e === null ? null : r1(x.e));
  if (most("w") && keep.some(x => x.w > 0)) out.w = keep.map(x => x.w === null ? null : Math.round(x.w));
  return out;
}
// Garmin activityDetails samples. timerDurationInSeconds leaves pauses out; without it, the clock time is used.
export function garminRows(samples){
  const s = Array.isArray(samples) ? samples : [], timer = s.length && s.every(x => num(x.timerDurationInSeconds) !== null);
  return s.map(x => ({la: x.latitudeInDegree, ln: x.longitudeInDegree, t: timer ? x.timerDurationInSeconds : x.startTimeInSeconds, d: x.totalDistanceInMeters, h: x.heartRate, e: x.elevationInMeters, w: x.powerInWatts}));
}
// Points our own app sends (Dec 21): Apple Health routes read by the iPhone app, and runs tracked in Mileset with GPS on.
// Each point is [lat, lon, seconds moving, metres, metres up, bpm]; the last two may be missing. GPS wobble makes the summed
// distance run a little long, so it's scaled to the workout's own distance when the two are close.
export const POINTS_MAX = 1200;
export function pointRows(list, metres){
  if (!Array.isArray(list) || list.length > POINTS_MAX) return [];
  const p = list.filter(Array.isArray), end = p.length ? num(p[p.length - 1][3]) : null, k = end > 0 && metres > 0 && Math.abs(metres / end - 1) <= .15 ? metres / end : 1;
  return p.map(x => ({la: x[0], ln: x[1], t: x[2], d: num(x[3]) === null ? null : x[3] * k, h: x[5], e: x[4]}));
}
// Strava streams (key_by_type=true). Time standing still (moving = false) is taken out, like Strava's own moving time.
export function stravaRows(j, power){
  const g = k => j && j[k] && Array.isArray(j[k].data) ? j[k].data : null, ll = g("latlng"), t = g("time"), d = g("distance"), mv = g("moving"), h = g("heartrate"), e = g("altitude"), w = power ? g("watts") : null;
  if (!ll || !t || !d) return [];
  let off = 0;
  return ll.map((p, i) => { if (i && mv && mv[i] === false) off += Math.max(0, t[i] - t[i - 1]); return {la: p && p[0], ln: p && p[1], t: t[i] - off, d: d[i], h: h && h[i], e: e && e[i], w: w && w[i]}; });
}
