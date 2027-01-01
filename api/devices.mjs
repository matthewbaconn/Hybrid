/* ---------- More devices: Oura, WHOOP, COROS, Polar, Suunto, Wahoo (Dec 3, 2026) ----------
   Matthew (Dec 3): "Let's also work on adding some capabilities like where you can connect your oura ring, whoop, coros, etc"
   One list, one sign-in flow (OAuth2 authorization code), one sync (poll every couple of hours + right after connecting),
   built the same way as the Garmin and Strava links in worker.js.

   A device stays hidden in the app until BOTH its keys are set as Worker secrets (<ID>_CLIENT_ID / <ID>_CLIENT_SECRET;
   Suunto also needs SUUNTO_SUBSCRIPTION_KEY). The redirect URL to register with each device maker is
   <worker origin>/api/device/<id>/callback, for example https://app.milesetapp.com/api/device/oura/callback.

   AI (hard rule 3): none of these devices' data goes to the AI coach until someone has read that maker's API terms and
   set ai: true here. Until then they work like Strava: workouts check off, readiness and paces use the numbers (fixed
   rules, no AI), and the coach only sees what the member types. worker.js `forAI` strips them from every AI prompt.

   Every base URL can be pointed at a stand-in with a var (<ID>_BASE) so tests never call the real services. */

import { whoopStats, ouraStats } from "./act_stats.mjs";

const dateOf = s => String(s || "").slice(0, 10);
const isDay = s => /^\d{4}-\d{2}-\d{2}$/.test(s);
const r2 = x => Math.round(x * 100) / 100;
const mi = m => m > 0 && m < 1e6 ? r2(m / 1609.34) : 0;
const ft = m => m > 0 && m < 2e4 ? Math.round(m * 3.28084) : null;
const hr = x => x >= 25 && x <= 250 ? Math.round(x) : null;
const pct = x => x >= 0 && x <= 100 ? Math.round(x) : null;
const hrv = x => x >= 5 && x <= 300 ? Math.round(x) : null;
const hours = sec => { const h = sec / 3600; return h >= 1 && h <= 16 ? r2(h) : null; };
const kcal = x => x > 0 && x < 20000 ? Math.round(x) : 0;
/* Sleep stages (Dec 21, 2026): minutes of deep, REM, light and awake for one night, or null. All of deep, REM and light must be
   real numbers and add up to at least an hour, so a tracker that sends no stages (or only some) shows none: nothing is guessed. */
const stageMin = v => { const n = Math.round(+v); return v != null && v !== "" && isFinite(n) && n >= 0 && n <= 960 ? n : null; };
export function sleepStages(deep, rem, light, awake){
  const o = {deep_m: stageMin(deep), rem_m: stageMin(rem), light_m: stageMin(light), awake_m: stageMin(awake) ?? 0};
  if (o.deep_m == null || o.rem_m == null || o.light_m == null) return null;
  const asleep = o.deep_m + o.rem_m + o.light_m;
  return asleep >= 60 && asleep <= 960 ? o : null;
}
const sec = v => v == null || v === "" ? null : +v / 60;   // seconds -> minutes, keeping "not sent" apart from 0
export const SPORT = t => { t = String(t || "").toLowerCase();
  return /run|jog|trail|treadmill/.test(t) ? "run" : /cycl|bik|ride|spin|indoor_?cycling|mtb/.test(t) ? "bike" : /swim/.test(t) ? "swim"
    : /weight|strength|lift|functional|cross[ _]?(train|fit)|hiit|high[ _]?intensity|gym|core|bootcamp/.test(t) ? "lift" : "other"; };
// local clock time "YYYY-MM-DDTHH:MM" (the format Strava and Garmin rows use), from a UTC instant and an offset in minutes
export const localStamp = (utcMs, offMin) => isFinite(utcMs) && utcMs > 0 ? new Date(utcMs + (offMin || 0) * 60e3).toISOString().slice(0, 16) : null;
// minutes a time zone is ahead of UTC at a moment ("America/New_York" in December -> -300); 0 when unknown
export function tzOff(tz, ms){
  try { const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", {timeZone: tz || "UTC", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit"}).formatToParts(new Date(ms)).map(x => [x.type, x.value]));
    return Math.round((Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - Math.floor(ms / 60e3) * 60e3) / 60e3); } catch(e){ return 0; }
}
// "+02:00" / "-0500" / "Z" -> minutes
export const offMin = s => { const m = String(s || "").match(/([+-])(\d{2}):?(\d{2})$/); return m ? (m[1] === "-" ? -1 : 1) * (+m[2] * 60 + +m[3]) : 0; };
// an ISO time that carries its own offset ("2026-12-03T07:12:00+01:00") -> local stamp, local date
const fromIso = iso => { const t = Date.parse(iso); const o = offMin(iso); const s = localStamp(t, o); return {start: s, date: dateOf(s)}; };
// ISO 8601 duration "PT1H2M3.5S" -> minutes
export const isoMin = d => { const m = String(d || "").match(/^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:([\d.]+)S)?$/); return m ? Math.round((+(m[1] || 0) * 1440) + (+(m[2] || 0) * 60) + +(m[3] || 0) + +(m[4] || 0) / 60) : 0; };
const act = o => (o.ext_id && isDay(o.date) && o.minutes > 0 && o.minutes < 1440) ? {name: "Workout", mi: 0, cal: 0, avg_hr: null, max_hr: null, elev_ft: null, sport: null, ...o} : null;

/* Each device: name, what it brings (shown in the app), sign-in endpoints, scopes, and how to read its data.
   group: "watch" (workouts first) or "recovery" (sleep and recovery first). keys: the secret names this device needs. */
export const DEVICES = {
  oura: {
    name: "Oura", group: "recovery", sleep: true, ai: false, color: "#1A1B20",
    brings: "Sleep, readiness, resting heart rate, HRV and workouts from your ring",
    authorize: "https://cloud.ouraring.com/oauth/authorize", token: "https://api.ouraring.com/oauth/token", api: "https://api.ouraring.com",
    scope: "personal daily heartrate workout session", tokenAuth: "body",
    revoke: async (base, tok, f) => f(base + "/oauth/revoke?access_token=" + encodeURIComponent(tok), {method: "POST"}),
    async who(base, tok, get){ const j = await get(base + "/v2/usercollection/personal_info"); return j && j.id ? String(j.id) : null; },
    async pull(base, tok, from, to, get){
      const q = "?start_date=" + from + "&end_date=" + to, all = async path => { let out = [], next = null, n = 0;
        do { const j = await get(base + path + q + (next ? "&next_token=" + encodeURIComponent(next) : "")); out = out.concat((j && j.data) || []); next = j && j.next_token; } while (next && ++n < 5);
        return out; };
      const days = {}, day = d => days[d] || (days[d] = {date: d});
      for (const s of await all("/v2/usercollection/daily_sleep")) if (isDay(s.day)) day(s.day).sleep_score = pct(s.score);
      for (const s of await all("/v2/usercollection/daily_readiness")) if (isDay(s.day)) day(s.day).recovery = pct(s.score);
      // the main night only (type long_sleep); naps don't count as the night's sleep
      for (const s of await all("/v2/usercollection/sleep")) if (isDay(s.day) && (s.type === "long_sleep" || !s.type)){
        const d = day(s.day); d.sleep_h = hours(s.total_sleep_duration); d.rhr = hr(s.lowest_heart_rate); d.hrv = hrv(s.average_hrv);
        d.stages = {deep: sec(s.deep_sleep_duration), rem: sec(s.rem_sleep_duration), light: sec(s.light_sleep_duration), awake: sec(s.awake_time)}; }
      const acts = (await all("/v2/usercollection/workout")).map(w => { const a = fromIso(w.start_datetime), b = Date.parse(w.end_datetime);
        return act({ext_id: String(w.id || ""), date: a.date, start_local: a.start, type: SPORT(w.activity), sport: String(w.activity || "").slice(0, 40) || null,
          name: (w.label || String(w.activity || "Workout").replace(/_/g, " ").replace(/^./, c => c.toUpperCase())).slice(0, 80),
          minutes: Math.round((b - Date.parse(w.start_datetime)) / 60e3), mi: mi(w.distance), cal: kcal(w.calories), stats: ouraStats(w)}); }).filter(Boolean);
      return {acts, days: Object.values(days)};
    }
  },
  whoop: {
    name: "WHOOP", group: "recovery", sleep: true, ai: false, color: "#0E0E10",
    brings: "Recovery, sleep, resting heart rate, HRV and workouts from your strap",
    authorize: "https://api.prod.whoop.com/oauth/oauth2/auth", token: "https://api.prod.whoop.com/oauth/oauth2/token", api: "https://api.prod.whoop.com",
    scope: "offline read:recovery read:sleep read:workout read:profile read:cycles", tokenAuth: "body",
    revoke: async (base, tok, f) => f(base + "/developer/v2/user/access", {method: "DELETE", headers: {Authorization: "Bearer " + tok}}),
    async who(base, tok, get){ const j = await get(base + "/developer/v2/user/profile/basic"); return j && j.user_id != null ? String(j.user_id) : null; },
    async pull(base, tok, from, to, get){
      const q = "?limit=25&start=" + from + "T00:00:00.000Z&end=" + to + "T23:59:59.999Z", all = async path => { let out = [], next = null, n = 0;
        do { const j = await get(base + path + q + (next ? "&nextToken=" + encodeURIComponent(next) : "")); out = out.concat((j && j.records) || []); next = j && (j.next_token || j.nextToken); } while (next && ++n < 8);
        return out; };
      const days = {}, day = d => days[d] || (days[d] = {date: d});
      // a night belongs to the day you wake up: its end time in the member's own offset
      const sleeps = await all("/developer/v2/activity/sleep"), byId = {};
      for (const s of sleeps){ if (s.nap) continue; const end = localStamp(Date.parse(s.end), offMin(s.timezone_offset)), d = dateOf(end); if (!isDay(d)) continue; byId[s.id] = d;
        const st = (s.score && s.score.stage_summary) || {};
        const asleep = (st.total_in_bed_time_milli || 0) - (st.total_awake_time_milli || 0);
        const x = day(d); x.sleep_h = hours(asleep / 1000); x.sleep_score = pct(s.score && s.score.sleep_performance_percentage);
        const ms = v => v == null ? null : v / 60000; x.stages = {deep: ms(st.total_slow_wave_sleep_time_milli), rem: ms(st.total_rem_sleep_time_milli), light: ms(st.total_light_sleep_time_milli), awake: ms(st.total_awake_time_milli)}; }
      for (const r of await all("/developer/v2/recovery")){ const sc = r.score || {}; if (r.score_state && r.score_state !== "SCORED") continue;
        const d = byId[r.sleep_id] || dateOf(r.created_at); if (!isDay(d)) continue;
        const x = day(d); x.recovery = pct(sc.recovery_score); x.rhr = hr(sc.resting_heart_rate); x.hrv = hrv(sc.hrv_rmssd_milli); }
      const acts = (await all("/developer/v2/activity/workout")).map(w => { const o = offMin(w.timezone_offset), s = localStamp(Date.parse(w.start), o), sc = w.score || {};
        return act({ext_id: String(w.id || ""), date: dateOf(s), start_local: s, type: SPORT(w.sport_name), sport: String(w.sport_name || "").slice(0, 40) || null,
          name: String(w.sport_name || "Workout").replace(/[-_]/g, " ").replace(/^./, c => c.toUpperCase()).slice(0, 80),
          minutes: Math.round((Date.parse(w.end) - Date.parse(w.start)) / 60e3), mi: mi(sc.distance_meter), cal: kcal((sc.kilojoule || 0) / 4.184),
          avg_hr: hr(sc.average_heart_rate), max_hr: hr(sc.max_heart_rate), elev_ft: ft(sc.altitude_gain_meter), stats: whoopStats(sc)}); }).filter(Boolean);
      return {acts, days: Object.values(days)};
    }
  },
  coros: {
    name: "COROS", group: "watch", ai: false, color: "#24262D", docsPending: true,   // COROS shares its API docs only after it approves an application; check these addresses against them, then remove docsPending
    brings: "Runs, rides, swims and strength sessions from your COROS watch",
    authorize: "https://open.coros.com/oauth2/authorize", token: "https://open.coros.com/oauth2/accesstoken", api: "https://open.coros.com",
    scope: "", tokenAuth: "body", tokenUserField: "openId",
    async who(){ return null; },   // COROS returns the member's openId with the token
    async pull(base, tok, from, to, get, link){
      const ymd = d => d.replace(/-/g, "");
      const j = await get(base + "/v2/coros/sport/list?token=" + encodeURIComponent(tok) + "&openId=" + encodeURIComponent(link.ext_user_id || "") + "&startDate=" + ymd(from) + "&endDate=" + ymd(to), {noAuth: true});
      const list = (j && j.data) || [];
      const acts = list.map(w => { const o = (w.startTimezone || 0) * 15, s = localStamp((w.startTime || 0) * 1000, o);
        return act({ext_id: String(w.labelId || ""), date: dateOf(s), start_local: s, type: SPORT(COROS_MODE[w.mode] || ""), sport: COROS_MODE[w.mode] || null,
          name: (w.name || COROS_MODE[w.mode] || "Workout").slice(0, 80), minutes: Math.round(((w.endTime || 0) - (w.startTime || 0)) / 60),
          mi: mi(w.distance), cal: kcal((w.calorie || 0) / 1000), avg_hr: hr(w.avgHeartRate || w.avgHr)}); }).filter(Boolean);
      return {acts, days: []};
    }
  },
  polar: {
    name: "Polar", group: "watch", sleep: true, ai: false, color: "#C8102E",
    brings: "Workouts, sleep, Nightly Recharge and HRV from your Polar watch",
    authorize: "https://flow.polar.com/oauth2/authorization", token: "https://polarremote.com/v2/oauth2/token", api: "https://www.polaraccesslink.com",
    scope: "accesslink.read_all", tokenAuth: "basic", tokenUserField: "x_user_id", noRefresh: true,
    // Polar needs every member registered once after the sign-in (member-id is our own id for them, never their email)
    async register(base, tok, f, memberId){ const r = await f(base + "/v3/users", {method: "POST", headers: {Authorization: "Bearer " + tok, "Content-Type": "application/json", Accept: "application/json"}, body: JSON.stringify({"member-id": memberId})});
      return r.ok || r.status === 409; },
    revoke: async (base, tok, f, link) => f(base + "/v3/users/" + encodeURIComponent(link.ext_user_id || ""), {method: "DELETE", headers: {Authorization: "Bearer " + tok}}),
    async who(){ return null; },
    async pull(base, tok, from, to, get){
      const days = {}, day = d => days[d] || (days[d] = {date: d}), inRange = d => isDay(d) && d >= from && d <= to;
      const ex = await get(base + "/v3/exercises");
      const acts = (Array.isArray(ex) ? ex : []).map(w => { const o = w.start_time_utc_offset || 0, s = String(w.start_time || "").slice(0, 16);
        return act({ext_id: String(w.id || ""), date: dateOf(s), start_local: s, type: SPORT(w.detailed_sport_info || w.sport), sport: String(w.detailed_sport_info || w.sport || "").toLowerCase().slice(0, 40) || null,
          name: String(w.detailed_sport_info || w.sport || "Workout").replace(/_/g, " ").toLowerCase().replace(/^./, c => c.toUpperCase()).slice(0, 80),
          minutes: isoMin(w.duration), mi: mi(w.distance), cal: kcal(w.calories), avg_hr: hr(w.heart_rate && w.heart_rate.average), max_hr: hr(w.heart_rate && w.heart_rate.maximum), utc_off: o}); })
        .filter(a => a && inRange(a.date));
      const sl = await get(base + "/v3/users/sleep");
      for (const n of (sl && sl.nights) || []) if (inRange(n.date)){ const x = day(n.date); x.sleep_h = hours((n.light_sleep || 0) + (n.deep_sleep || 0) + (n.rem_sleep || 0)); x.sleep_score = pct(n.sleep_score);
        x.stages = {deep: sec(n.deep_sleep), rem: sec(n.rem_sleep), light: sec(n.light_sleep), awake: sec(n.total_interruption_duration)}; }
      const rc = await get(base + "/v3/users/nightly-recharge");
      for (const n of (rc && rc.recharges) || []) if (inRange(n.date)){ const x = day(n.date); x.hrv = hrv(n.heart_rate_variability_avg); x.rhr = x.rhr ?? hr(n.heart_rate_avg);
        // Nightly Recharge status 1 (very poor) to 6 (very good) -> 0 to 100
        if (n.nightly_recharge_status >= 1 && n.nightly_recharge_status <= 6) x.recovery = Math.round((n.nightly_recharge_status - 1) * 20); }
      return {acts: acts.map(({utc_off, ...a}) => a), days: Object.values(days)};
    }
  },
  suunto: {
    name: "Suunto", group: "watch", ai: false, color: "#1E1F24", extraKey: "SUUNTO_SUBSCRIPTION_KEY",
    brings: "Runs, rides, swims and other workouts from your Suunto watch",
    authorize: "https://cloudapi-oauth.suunto.com/oauth/authorize", token: "https://cloudapi-oauth.suunto.com/oauth/token", api: "https://cloudapi.suunto.com",
    scope: "workout", tokenAuth: "basic", tokenUserField: "user",
    async who(){ return null; },
    async pull(base, tok, from, to, get){
      const j = await get(base + "/v2/workouts?since=" + Date.parse(from + "T00:00:00Z") + "&until=" + (Date.parse(to + "T23:59:59Z")) + "&limit=100");
      const acts = ((j && j.payload) || []).map(w => { const o = w.timeOffsetInMinutes || 0, s = localStamp(w.startTime, o), h = w.hrdata || {};
        return act({ext_id: String(w.workoutKey || w.workoutId || ""), date: dateOf(s), start_local: s, type: SPORT(SUUNTO_ACT[w.activityId] || ""), sport: SUUNTO_ACT[w.activityId] || null,
          name: (SUUNTO_ACT[w.activityId] || "Workout").replace(/^./, c => c.toUpperCase()), minutes: Math.round((w.totalTime || 0) / 60), mi: mi(w.totalDistance),
          cal: kcal(w.energyConsumption), avg_hr: hr(h.workoutAvgHR || h.avg), max_hr: hr(h.workoutMaxHR || h.max), elev_ft: ft(w.totalAscent)}); }).filter(Boolean);
      return {acts, days: []};
    }
  },
  wahoo: {
    name: "Wahoo", group: "watch", ai: false, color: "#14161B",
    brings: "Rides and runs from your Wahoo bike computer, trainer or watch",
    authorize: "https://api.wahooligan.com/oauth/authorize", token: "https://api.wahooligan.com/oauth/token", api: "https://api.wahooligan.com",
    // Dec 7, 2026, from Wahoo's Cloud API docs (cloud-api.wahooligan.com): space-separated scopes; user_read is required (403
    // without it), offline_data is what turns on webhooks. plans_write (sending planned workouts to an ELEMNT or KICKR) is
    // asked for only when WAHOO_PLANS = "1", which is off: nothing sends plans yet.
    scope: env => "user_read workouts_read offline_data" + (env && String(env.WAHOO_PLANS || "") === "1" ? " plans_write" : ""),
    tokenAuth: "body",
    // Sandbox first: Wahoo's Sandbox and Production apps are separate apps with their own keys, on the same api.wahooligan.com.
    // While WAHOO_ENV isn't "production", only the owner's account can connect (the Sandbox app's limits are 250 calls a day).
    ownerOnly: env => String((env && env.WAHOO_ENV) || "").toLowerCase() !== "production",
    revoke: async (base, tok, f) => f(base + "/v1/permissions", {method: "DELETE", headers: {Authorization: "Bearer " + tok}}),
    async who(base, tok, get){ const j = await get(base + "/v1/user"); return j && j.id != null ? String(j.id) : null; },
    async pull(base, tok, from, to, get, link){
      const out = [], tz = link && link.tz;
      for (let page = 1; page <= 3; page++){ const j = await get(base + "/v1/workouts?per_page=30&page=" + page); const w = (j && j.workouts) || []; out.push(...w);
        if (w.length < 30 || w.some(x => dateOf(x.starts) < from)) break; }
      const acts = out.map(w => wahooAct(w, tz)).filter(a => a && a.date >= from && a.date <= to);
      return {acts, days: []};
    }
  }
};
// COROS sport modes (from COROS's open API docs; anything else is "other")
const COROS_MODE = {8: "running", 9: "running", 13: "indoor_cycling", 14: "cycling", 15: "running", 16: "trail_running", 18: "swimming", 19: "swimming", 20: "running", 21: "strength", 22: "cycling", 23: "hiking", 24: "walking", 29: "triathlon", 31: "running"};
// Suunto activity ids (the common ones)
const SUUNTO_ACT = {1: "walking", 2: "running", 3: "cycling", 5: "other", 6: "swimming", 11: "hiking", 21: "strength", 22: "trail running", 23: "gym", 52: "indoor cycling", 53: "treadmill", 79: "mountain biking", 83: "pool swimming", 84: "open water swimming"};
// Wahoo workout_type_id, from the Workout Types table in Wahoo's Cloud API docs (Dec 7, 2026). Motorcycling (17) isn't a
// workout; multisport, transition, skiing and the rest are "other".
const WAHOO_BIKE = [0, 11, 12, 13, 14, 15, 16, 21, 49, 61, 64, 68, 70], WAHOO_RUN = [1, 3, 4, 5, 19, 67, 71], WAHOO_SWIM = [25, 26];
export const WAHOO_TYPE = id => WAHOO_BIKE.includes(+id) ? "bike" : WAHOO_RUN.includes(+id) ? "run" : WAHOO_SWIM.includes(+id) ? "swim" : "other";
// one Wahoo workout (with its workout_summary, as GET /v1/workouts and GET /v1/workouts/:id give it) -> an activity row.
// Wahoo gives start times in UTC only: the member's own time zone makes them local. Summary numbers come back as strings.
export function wahooAct(w, tz){
  if (!w || w.id == null) return null;
  const t = Date.parse(w.starts), s = localStamp(t, tzOff(tz, t)), sum = w.workout_summary || {};
  return act({ext_id: String(w.id), date: dateOf(s), start_local: s, type: WAHOO_TYPE(w.workout_type_id), sport: null, name: String(w.name || "Workout").slice(0, 80),
    minutes: Math.round((+sum.duration_active_accum || (w.minutes || 0) * 60) / 60), mi: mi(+sum.distance_accum), cal: kcal(+sum.calories_accum), avg_hr: hr(+sum.heart_rate_avg), elev_ft: ft(+sum.ascent_accum)});
}

// Oura answers 403 to requests without a User-Agent
const UA = "Mileset/1.0 (+https://app.milesetapp.com)";
export const DEVICE_IDS = Object.keys(DEVICES);
export const isDevice = id => Object.prototype.hasOwnProperty.call(DEVICES, id);
const up = id => id.toUpperCase();
export const baseOf = (env, id) => (env && env[up(id) + "_BASE"]) || DEVICES[id].api;
const authBase = (env, id, url) => env && env[up(id) + "_BASE"] ? env[up(id) + "_BASE"] + new URL(url).pathname : url;
// a device is offered only when all its keys are set
export function available(env, id){ const d = DEVICES[id]; return !!(d && !d.docsPending && env && env[up(id) + "_CLIENT_ID"] && env[up(id) + "_CLIENT_SECRET"] && (!d.extraKey || env[d.extraKey])); }
// sources whose data may never reach the AI (Strava, and every device here until its terms are checked)
export const NO_AI = new Set(["strava", "apple", ...DEVICE_IDS.filter(id => !DEVICES[id].ai)]);
// what the app shows in Settings > Devices and apps
// a device this account may connect: set up, and not held to the owner's account (Wahoo while it is on its Sandbox app)
export const openFor = (env, id, isOwner) => available(env, id) && (!DEVICES[id].ownerOnly || !DEVICES[id].ownerOnly(env) || !!isOwner);
export function listFor(env, links, isOwner){
  const by = Object.fromEntries((links || []).map(l => [l.provider, l]));
  return DEVICE_IDS.map(id => ({id, name: DEVICES[id].name, group: DEVICES[id].group, brings: DEVICES[id].brings, sleep: !!DEVICES[id].sleep, available: openFor(env, id, isOwner),
    connected: !!by[id], last_sync: by[id] ? by[id].last_sync || null : null, reconnect: !!(by[id] && by[id].status === "reconnect")}));
}

/* Full (Dec 31, 2026): WHOOP lets 10 members link to a new app until it approves more (developer.whoop.com, App Approval). Oura did
   too, until it approved Mileset on Dec 31, 2026 and lifted the limit. At WHOOP_CAP or OURA_CAP (wrangler.toml: raise it there, no app update needed; empty or 0 =
   no limit) a new member is told before that sign-in opens. */
export const capOf = (env, id) => Math.max(0, parseInt(env[up(id) + "_CAP"], 10) || 0);
export const fullLine = id => DEVICES[id].name + " is full for now, so new members can't link it yet. Garmin and Apple Health connect right away.";

export function authorizeUrl(env, id, redirect, state){
  const d = DEVICES[id], p = new URLSearchParams({response_type: "code", client_id: env[up(id) + "_CLIENT_ID"], redirect_uri: redirect, state});
  const scope = typeof d.scope === "function" ? d.scope(env) : d.scope;
  if (scope) p.set("scope", scope);
  return authBase(env, id, d.authorize) + "?" + p.toString();
}
function tokenRequest(env, id, params){
  const d = DEVICES[id], cid = env[up(id) + "_CLIENT_ID"], sec = env[up(id) + "_CLIENT_SECRET"];
  const h = {"Content-Type": "application/x-www-form-urlencoded", Accept: "application/json", "User-Agent": UA}, b = new URLSearchParams(params);
  if (d.tokenAuth === "basic") h.Authorization = "Basic " + btoa(cid + ":" + sec); else { b.set("client_id", cid); b.set("client_secret", sec); }
  return {url: authBase(env, id, d.token), init: {method: "POST", headers: h, body: b.toString()}};
}
const tokenOut = (d, j) => ({access_token: j.access_token, refresh_token: j.refresh_token || null,
  expires_at: j.expires_in ? Math.floor(Date.now() / 1000) + Number(j.expires_in) : null, ext_user_id: d.tokenUserField && j[d.tokenUserField] != null ? String(j[d.tokenUserField]) : null});
// code -> tokens. Throws with the device's HTTP status only (never its body: it can hold tokens).
export async function exchange(env, id, code, redirect, f = fetch){
  const {url, init} = tokenRequest(env, id, {grant_type: "authorization_code", code, redirect_uri: redirect});
  const r = await f(url, {...init, signal: AbortSignal.timeout(10000)}), j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error("token " + r.status);
  return tokenOut(DEVICES[id], j);
}
export async function refresh(env, id, link, f = fetch){
  const d = DEVICES[id];
  if (d.noRefresh || !link.refresh_token) return null;
  const {url, init} = tokenRequest(env, id, {grant_type: "refresh_token", refresh_token: link.refresh_token, ...(id === "whoop" ? {scope: "offline"} : {})});
  const r = await f(url, {...init, signal: AbortSignal.timeout(10000)}), j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error("refresh " + r.status);
  const t = tokenOut(d, j); return {...t, refresh_token: t.refresh_token || link.refresh_token, ext_user_id: t.ext_user_id || link.ext_user_id};
}
// a GET that answers JSON or null; an expired or revoked token throws "auth <status>" so the caller can ask to reconnect
export function getter(env, id, tok, f = fetch){
  const d = DEVICES[id];
  return async (url, o) => {
    const h = {Accept: "application/json", "User-Agent": UA};
    if (!(o && o.noAuth)) h.Authorization = "Bearer " + tok;
    if (d.extraKey) h["Ocp-Apim-Subscription-Key"] = env[d.extraKey];
    const r = await f(url, {headers: h, signal: AbortSignal.timeout(15000)});
    if (r.status === 401 || r.status === 403) throw new Error("auth " + r.status);
    if (r.status === 429) throw new Error("busy 429");
    if (r.status === 204 || r.status === 404) return null;
    if (!r.ok) throw new Error("http " + r.status);
    return r.json().catch(() => null);
  };
}
// same workout from two places: same day and kind; distance within 5% (or 0.2 mi) when both have one (WHOOP and Oura often
// have none); with both start times, starts within 10 minutes and durations within 25% (devices count stops differently),
// otherwise durations within 3 minutes
// Dec 22: a ring often calls a workout just "Other" while the watch says Strength. When both start times agree, "other" next to
// a named kind is the same workout. Never for a Strava copy: its name may not be copied onto another source's row.
export function sameWorkout(a, b){
  if (a.date !== b.date) return false;
  if (a.type !== b.type && !((a.type === "other" || b.type === "other") && a.start_local && b.start_local && a.source !== "strava" && b.source !== "strava")) return false;
  if (a.mi > 0 && b.mi > 0 && Math.abs(a.mi - b.mi) > Math.max(0.2, 0.05 * Math.max(a.mi, b.mi))) return false;
  const ma = a.minutes || 0, mb = b.minutes || 0;
  if (a.start_local && b.start_local){
    const d = Math.abs(Date.parse(String(a.start_local).slice(0, 16) + "Z") - Date.parse(String(b.start_local).slice(0, 16) + "Z"));
    if (isFinite(d)) return d <= 10 * 60e3 && Math.abs(ma - mb) <= Math.max(5, 0.25 * Math.max(ma, mb));
  }
  return Math.abs(ma - mb) <= 3;
}
// two copies of one workout: a, but with b's kind and name when a has no name of its own ("Rowing" from a ring stays Rowing)
export const noName = a => a.type === "other" && /^(other|workout|activity|\s)*$/i.test(String(a.sport || "") + " " + String(a.name || ""));
export const keepKind = (a, b) => noName(a) && b.type && b.type !== "other" ? {...a, type: b.type, sport: b.sport || a.sport, name: b.name || a.name} : a;
// fetch with our User-Agent and a time limit, for the calls outside getter (register, revoke)
export const uaFetch = (f = fetch) => (u, o = {}) => f(u, {...o, headers: {"User-Agent": UA, ...(o.headers || {})}, signal: AbortSignal.timeout(10000)});
// which copy of one workout to keep: Garmin first (the coach may read it), then a direct device, then Strava
export const RANK = s => s === "garmin" ? 3 : isDevice(s) ? 2 : s === "strava" ? 1 : 0;
