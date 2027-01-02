// Event-log privacy (Matthew, Nov 17, 2026). This repo is public, and so are its workflow logs.
//  - safeDetail(): the ONLY thing that may go into events.detail. It keeps a detail only when every word is a
//    number, a fixed code word below, a tag our own code builds (morning-2026-11-17, run-<id>) or a bare /api/<route>.
//    Anything else (an AI reply, another service's error message, a name, an email, anything a member typed) is
//    replaced by "[removed]". Callers pass codes; this is the last line of defence.
//  - publicEventsSQL(): the ONLY query the public "Recent server events" workflow runs. It returns totals per event
//    type (successes and failures over 24 hours and 3 days), never a row, a time, a detail or a member. Strava, Garmin,
//    health and food events show failures only: their success counts would describe members' activity.
// Tested by tests/events_privacy.mjs (run in PR checks from tests/webhooks.mjs).

const WORDS = new Set(`
  api net HTTP error unreadable reply chars refresh confirmed ignored says still accepts the link by rate limited
  seen new already reviewed dropped from create schedule sent removed failed cron connect profile outbox expired subscription
  push mail test signed in not found token user id stopped after permissions fields types other ok
  Strava Garmin apple garmin activity athlete update delete
  dailies sleeps hrv activities activityDetails deregistrations userPermissionsChange epochs stressDetails bodyComps
  userMetrics pulseox respiration skinTemp healthSnapshot moveiq allDayRespiration manuallyUpdatedActivities activityFiles
  move open change photo text ms history shared skipped pull secret too short
  strava gear start first day1 flow seen skip next connected today tomorrow jan1 monday keep done cal close resume auto settings meta_day1
  RUNNING CYCLING LAP_SWIMMING STRENGTH_TRAINING CARDIO_TRAINING
  oura whoop coros polar suunto wahoo workouts days auth busy http register
  nightly browser health integrations
  ease back
  stale quiet reconnect devices down nothing planned
  draft ai template cancelled bad shape subject frame length instagram words name founding number
  end_turn max_tokens stop_sequence tool_use refusal pause_turn undefined null missing parts bad json
  GET POST PUT PATCH DELETE OPTIONS HEAD db
  Error TypeError RangeError SyntaxError ReferenceError AbortError TimeoutError
  invalid_request_error authentication_error permission_error not_found_error request_too_large rate_limit_error
  api_error overloaded_error billing_error timeout_error
  invalid paused large load takeoff bad_method
  web iphone plan food progress
  none sports add setup log_workout log_food log_weight log_checkin log_lifts log_lifts_planned
  unskip remove replace undone day_skip day_unskip day_remove day_move day_replace day_done day_undone
  off_timeoff off_back off_sore off_easy off_run off_lift off_busy off_free off_race off_race_off
  lift_swap lift_steps lift_order lift_workout lift_workout_off food_remove food_again food_mealplan food_grocery food_sweat
  set_units set_look set_run_by set_venue set_run_time set_place set_auto set_voice set_beep set_notif_off set_sleep_src set_hr set_paces
  set_profile set_weeks set_activity set_shoes
  bad_email pw_short pw_simple pw_common terms used wrong bad_code provider often unclear
`.split(/\s+/).filter(Boolean));
// Cloudflare's own words for a database that didn't answer (dbErr below), kept apart from the codes above
const DB_WORDS = new Set("no such table column answer network connection lost internal storage operation exceeded timeout caused object reset starting up its was updated cannot resolve due to transient issue on remote node client disconnected overloaded requests queued for too long many memory limit cpu time isolate maximum size export currently processing running perform i/o behalf of different request handler replica primary region unavailable unknown worked kept refused ago".split(" "));
const TAG = /^(morning|bed|weekly|run|mail|report|signup|first|nudge|creator)-[a-z0-9-]{1,40}$/;
const SRC = /^src-[a-z0-9_-]{1,48}$/;   // an ad/link tag our app checked to [a-z0-9_-] (beta_click, Dec 14): a campaign code, never a person
const ROUTE = /^\/api(\/[a-z_-]{1,24})?(\/:id)?$/;
const NUM = /^\d{1,9}(\.\d{1,3})?$/;

export const REMOVED = "[removed]";
export function safeDetail(d){
  if (d === null || d === undefined) return null;
  const s = String(d);
  if (!s) return null;
  if (s.length > 120 || !/^[A-Za-z0-9_:,() \/.-]+$/.test(s)) return REMOVED;
  const words = s.split(/[\s,()]+|(?<!\/):/).filter(Boolean);   // "/api/:id" stays one word
  if (words.length > 16) return REMOVED;
  for (const w of words) if (!(NUM.test(w) || WORDS.has(w) || DB_WORDS.has(w) || TAG.test(w) || SRC.test(w) || ROUTE.test(w))) return REMOVED;
  return s;
}

// helpers so callers never hand over free text
const ERR_NAMES = new Set(["Error", "TypeError", "RangeError", "SyntaxError", "ReferenceError", "AbortError", "TimeoutError"]);
export const errName = e => (e && ERR_NAMES.has(e.name)) ? e.name : "error";
// Dec 24 (incidents fail-health_import, fail-garmin_workout): a failure logged only "HTTP 401" or "cron error", so nobody could
// tell which step broke or why. whyOf(e) = error name, then the HTTP status and the step if the error carries one. Codes only.
const STEPS = new Set(["load", "token", "permissions", "create", "schedule", "takeoff"]);
export const whyOf = e => [errName(e), e && Number.isInteger(e.status) ? "HTTP " + e.status : "", e && STEPS.has(e.step) ? e.step : ""].filter(Boolean).join(" ");
// a refused Apple Health post -> its status and a fixed reason word, never the message
const REFUSAL_WHY = {400: "unreadable", 401: "invalid link", 402: "paused", 405: "bad_method", 413: "too large", 429: "rate limited"};
export const refusalWhy = e => e && Number.isInteger(e.status) ? "HTTP " + e.status + (REFUSAL_WHY[e.status] ? " " + REFUSAL_WHY[e.status] : "") : "error " + errName(e);
// an AI/API error body -> its error type code only (e.g. "invalid_request_error"), never its message
export const apiErrType = text => { try { const t = JSON.parse(text).error.type; return WORDS.has(t) ? t : "error"; } catch(e){ return "error"; } };
// a database error -> only the words of it that Cloudflare itself uses, nine at most; everything else in it is left out
export const dbErr = e => { const w = (String(e && e.message || e).toLowerCase().match(/i\/o|[a-z]+/g) || []).filter(x => DB_WORDS.has(x)).slice(0, 9); return w.length ? w.join(" ") : "unknown"; };
// a request path -> its route only: /api/<first word>, then ":id" if there is more
export const routeOf = path => { const p = String(path || "").split("/").filter(Boolean); if (p[0] !== "api") return "other";
  return "/api" + (p[1] ? (/^[a-z_-]{1,24}$/.test(p[1]) ? "/" + p[1] : "/:id") : "") + (p.length > 2 ? "/:id" : ""); };
export const GARMIN_TYPES = new Set(["dailies", "sleeps", "hrv", "activities", "activityDetails", "deregistrations", "userPermissionsChange",
  "epochs", "stressDetails", "bodyComps", "userMetrics", "pulseox", "respiration", "skinTemp", "healthSnapshot", "moveiq", "allDayRespiration",
  "manuallyUpdatedActivities", "activityFiles"]);

// kinds whose success counts would describe what members did (Strava/Garmin/Apple activity, sleep, food)
export const SENSITIVE_SQL = "(kind LIKE 'strava%' OR kind LIKE 'garmin%' OR kind LIKE 'health%' OR kind LIKE 'wake%' OR kind LIKE 'device%' OR kind IN ('ai_food', 'ai_meal'))";
export const PUBLIC_COLUMNS = ["kind", "ok_24h", "failed_24h", "ok_3d", "failed_3d"];
export function publicEventsSQL(kinds){
  const pats = String(kinds || "").split(",").map(k => k.replace(/[^a-z_%]/g, "")).filter(Boolean).slice(0, 20);
  const where = (pats.length ? pats : ["%"]).map(p => "kind LIKE '" + p + "'").join(" OR ");
  const d1 = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 day')", d3 = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-3 days')";
  const okCol = since => "CASE WHEN " + SENSITIVE_SQL + " THEN NULL ELSE SUM(ok = 1 AND ts > " + since + ") END";
  return "SELECT kind, " + okCol(d1) + " AS ok_24h, SUM(ok = 0 AND ts > " + d1 + ") AS failed_24h, " + okCol(d3) + " AS ok_3d, SUM(ok = 0) AS failed_3d" +
    " FROM events WHERE (" + where + ") AND ts > " + d3 + " AND kind GLOB '[a-z]*' AND NOT kind GLOB '*[^a-z_]*' GROUP BY kind ORDER BY kind";
}

// Slow answers by route (Dec 26, 2026, incident fail-other). The totals above say "slow_answer: 16 in 24h" and nothing more, so three
// fixes were guesses. A slow_answer's detail is already a safe code line ("GET /api/me 20, db 15" = the route, seconds waited, seconds
// the database needed for the smallest question; ", down" = it never finished). This groups those lines: per route, how many waited,
// how many while the database itself was stuck (db 3 s or more) and how many while it was fine. Numbers and routes only.
const SLOW_LINE = /^(GET|POST|PUT) (\/api(?:\/[a-z_-]{1,24})?(?:\/:id)?) (\d{1,3}), db (\d{1,3})(, down)?$/;
export function slowAnswersSQL(){
  const d1 = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 day')", d3 = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-3 days')";
  return "SELECT detail, SUM(ts > " + d1 + ") AS n_24h, COUNT(*) AS n_3d FROM events WHERE kind = 'slow_answer' AND ts > " + d3 + " GROUP BY detail";
}
/** Fails closed: a row that is not exactly a route line and two counts stops the print. */
export function formatSlowAnswers(wranglerJson){
  const out = JSON.parse(wranglerJson), rows = (Array.isArray(out) ? out : [out]).flatMap(r => r.results || []);
  const by = new Map();
  for (const r of rows){
    const m = SLOW_LINE.exec(String(r.detail));
    if (!m || !Number.isInteger(r.n_24h) || !Number.isInteger(r.n_3d) || Object.keys(r).length !== 3) throw new Error("refusing to print: unexpected slow_answer row");
    const key = m[1] + " " + m[2], g = by.get(key) || {h24: 0, d3: 0, stuck: 0, fine: 0, down: 0, longest: 0};
    g.h24 += r.n_24h; g.d3 += r.n_3d;
    if (Number(m[4]) >= 3) g.stuck += r.n_3d; else g.fine += r.n_3d;
    if (m[5]) g.down += r.n_3d;
    g.longest = Math.max(g.longest, Number(m[3])); by.set(key, g);
  }
  const lines = [...by].sort((a, b) => b[1].d3 - a[1].d3).map(([k, g]) => k.padEnd(28) + String(g.h24).padStart(6) + String(g.d3).padStart(6) +
    String(g.stuck).padStart(8) + String(g.fine).padStart(6) + String(g.down).padStart(6) + String(g.longest).padStart(8));
  return ["Slow answers by route (numbers and routes only). stuck = the database needed 3 s or more for its smallest question; fine = it answered quickly; down = never finished.",
    "route".padEnd(28) + ["24h", "3d", "stuck", "fine", "down", "max s"].map((c, i) => c.padStart([6, 6, 8, 6, 6, 8][i])).join(""),
    ...lines, lines.length ? "" : "(no slow answers in the last 3 days)"].join("\n").trimEnd();
}

// What the workflow prints. Fails closed: if the database answer holds anything but the five columns (a kind name
// and whole numbers), nothing is printed and the run fails.
export function formatPublic(wranglerJson){
  const out = JSON.parse(wranglerJson), rows = (Array.isArray(out) ? out : [out]).flatMap(r => r.results || []);
  for (const r of rows){
    const keys = Object.keys(r);
    if (keys.length !== PUBLIC_COLUMNS.length || !PUBLIC_COLUMNS.every(k => keys.includes(k))) throw new Error("refusing to print: unexpected columns");
    if (!/^[a-z_]{1,40}$/.test(r.kind)) throw new Error("refusing to print: unexpected kind");
    for (const k of PUBLIC_COLUMNS.slice(1)) if (!(r[k] === null || (Number.isInteger(r[k]) && r[k] >= 0))) throw new Error("refusing to print: unexpected value");
  }
  const cell = v => (v === null ? "-" : String(v)).padStart(12);
  return ["Totals per event type (no rows, times, details or members). \"-\" = not shown: it would describe members' activity.",
    "kind".padEnd(18) + PUBLIC_COLUMNS.slice(1).map(c => c.padStart(12)).join(""),
    ...rows.map(r => r.kind.padEnd(18) + PUBLIC_COLUMNS.slice(1).map(c => cell(r[c])).join("")),
    rows.length ? "" : "(no events of these kinds in the last 3 days)"].join("\n").trimEnd();
}
