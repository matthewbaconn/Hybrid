// PostHog and Sentry (Dec 1, 2026, Matthew: free, open-source growth tools "to build the business... to market it").
// Both are OFF until their keys are Worker secrets, so this is safe to deploy before the keys exist:
//   POSTHOG_KEY  the PostHog project key (Settings > General in PostHog). Unset or not shaped like a project key = off.
//   SENTRY_DSN   the Sentry project's DSN (Settings > Client Keys). Unset or not a Sentry ingest address = off.
// Keys are set through the Worker's secrets (never in this public repo, never in wrangler.toml [vars]).
//
// PostHog: server-side events only, so the app and website get no new script and no cookie.
//   - Two events: signed_up (with the ?src= tag) and workout_logged (only workouts the member logged by hand in Mileset).
//   - Strava and Garmin workouts are NEVER sent: Strava's API Policy (2026) §5.4 bans analytics on Strava data, even
//     aggregated or anonymized, and our privacy page says Garmin data goes only to the providers needed to run Mileset.
//   - The person is a one-way hash of the member id: no email, no name, no IP (geoip off), no health or workout numbers.
// Sentry: one error report per server error or failed cron, scrubbed: the route, the error type and a clipped message
//   with emails, addresses, codes and ids removed, and only the stack's code locations. Never a request body, header, query string or member id. At most 20 a minute
//   per Worker instance, to stay inside the free plan.
// Tested by tests/growth_tools.mjs (pure Node, no network).

const PH_KEY_RE = /^phc_[A-Za-z0-9]{20,80}$/;
const PH_HOST = "https://us.i.posthog.com";
const EVENTS = new Set(["signed_up", "workout_logged"]);
const TYPES = new Set(["run", "lift", "bike", "swim", "other"]);
const SRC_RE = /^[a-z0-9_-]{1,48}$/;

/** The PostHog project key, or "" when it's unset or doesn't look like one (off). */
export function posthogKey(env){
  const k = String((env && env.POSTHOG_KEY) || "").trim();
  return PH_KEY_RE.test(k) ? k : "";
}

/** One-way id for PostHog: the same member always maps to the same id, and it can't be turned back into one. */
export async function memberKey(id){
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("mileset-posthog:" + String(id)));
  return [...new Uint8Array(d)].slice(0, 16).map(b => b.toString(16).padStart(2, "0")).join("");
}

/** Only the properties each event may carry; anything else is dropped. null = this event must not be sent. */
export function phProps(event, props){
  props = props || {};
  if (!EVENTS.has(event)) return null;
  if (event === "signed_up"){
    const src = String(props.src || "");
    return {src: SRC_RE.test(src) ? src : "unknown"};
  }
  // workout_logged: hand-logged only. Anything synced (Strava, Garmin, Apple Health) is refused here, not just by callers.
  if (props.source !== "manual") return null;
  return {type: TYPES.has(props.type) ? props.type : "other", source: "manual"};
}

/** The request to send to PostHog, or null when off / not allowed. Pure. */
export function phRequest(env, event, distinctId, props, ts){
  const key = posthogKey(env), p = phProps(event, props);
  if (!key || !p || !/^[a-f0-9]{32}$/.test(String(distinctId || ""))) return null;
  return {url: PH_HOST + "/i/v0/e/", init: {method: "POST", headers: {"Content-Type": "application/json"},
    body: JSON.stringify({api_key: key, event, distinct_id: distinctId, timestamp: ts || new Date().toISOString(),
      properties: {...p, $lib: "mileset-worker", $geoip_disable: true}})}};
}

/** Send one event. Never throws, never blocks the member's request (call it inside ctx.waitUntil). */
export async function track(env, event, memberId, props, fetchImpl){
  try {
    if (!posthogKey(env) || !memberId) return false;
    const r = phRequest(env, event, await memberKey(memberId), props);
    if (!r) return false;
    const res = await (fetchImpl || fetch)(r.url, r.init);
    return !!(res && res.ok);
  } catch(e){ return false; }
}

/* ---------- Sentry ---------- */
const DSN_RE = /^https:\/\/([a-f0-9]{32})@(o\d+\.ingest(?:\.[a-z]{2})?\.sentry\.io)\/(\d+)$/;

/** {key, host, project} from SENTRY_DSN, or null when unset or not a Sentry ingest address (off). */
export function sentryDsn(env){
  const m = String((env && env.SENTRY_DSN) || "").trim().match(DSN_RE);
  return m ? {key: m[1], host: m[2], project: m[3]} : null;
}

/** Error text with anything that could identify a person or unlock something taken out. Pure. */
export function scrub(s, n){
  return String(s || "")
    .replace(/[^\s@<>"']+@[^\s@<>"']+/g, "[email]")
    .replace(/https?:\/\/[^\s"'<>]+/gi, "[url]")
    .replace(/eyJ[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]*){1,2}/g, "[token]")
    .replace(/\b(bearer|basic|token|key|secret|password|passwd|pass|auth|authorization|cookie|code)\b(\s*[:=]\s*|\s+)[^\s,;]+/gi, "$1 [x]")
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, "[ip]")
    .replace(/\b[0-9a-f]{0,4}(?::[0-9a-f]{0,4}){2,7}\b/gi, m => /[0-9a-f]/i.test(m) && m.includes("::") || m.split(":").length > 3 ? "[ip]" : m)
    .replace(/[A-Za-z0-9_\-]{16,}/g, "[token]")
    .replace(/\b(?=[0-9a-f]*\d)[0-9a-f]{8,}\b/gi, "[id]")
    .replace(/\b\d{6,}\b/g, "[number]")
    .slice(0, n || 300);
}

/** Only the "at function (file:line)" frames of a stack, scrubbed: no message text, so no SQL or member text. Pure. */
export function stackFrames(st){
  return String(st || "").split("\n").filter(l => /^\s*at\s/.test(l)).slice(0, 15).map(l => scrub(l.trim(), 160)).join("\n");
}

const WHERE_RE = /^[A-Z]{0,7} ?[a-z/:_-]{1,48}$/;

/** The envelope to send to Sentry, or null when off. Pure (id and time can be passed in for tests). */
export function sentryRequest(env, err, where, eventId, ts){
  const d = sentryDsn(env);
  if (!d) return null;
  const id = /^[a-f0-9]{32}$/.test(String(eventId || "")) ? eventId : [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, "0")).join("");
  const t = ts || new Date().toISOString();
  const type = String((err && err.name) || "Error").replace(/[^A-Za-z]/g, "").slice(0, 40) || "Error";
  const w = WHERE_RE.test(String(where || "")) ? String(where) : "other";
  const event = {event_id: id, timestamp: t, platform: "javascript", level: "error", environment: "production",
    logger: "mileset-worker", tags: {where: w},
    exception: {values: [{type, value: scrub(err && err.message, 300)}]},
    extra: {stack: stackFrames(err && err.stack)}};
  const body = JSON.stringify({event_id: id, sent_at: t}) + "\n" + JSON.stringify({type: "event"}) + "\n" + JSON.stringify(event) + "\n";
  return {url: "https://" + d.host + "/api/" + d.project + "/envelope/", init: {method: "POST",
    headers: {"Content-Type": "application/x-sentry-envelope",
      "X-Sentry-Auth": "Sentry sentry_version=7, sentry_key=" + d.key + ", sentry_client=mileset-worker/1.0"}, body}};
}

let windowStart = 0, sentInWindow = 0;
/** Report one error. Never throws. At most 20 a minute per Worker instance. */
export async function reportError(env, err, where, fetchImpl){
  try {
    const r = sentryRequest(env, err, where);
    if (!r) return false;
    const t = Date.now();
    if (t - windowStart > 60000){ windowStart = t; sentInWindow = 0; }
    if (++sentInWindow > 20) return false;
    const res = await (fetchImpl || fetch)(r.url, r.init);
    return !!(res && res.ok);
  } catch(e){ return false; }
}
