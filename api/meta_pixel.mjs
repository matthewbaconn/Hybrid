// Meta Pixel (Dec 7, 2026, Matthew: "add the Meta Pixel to milesetapp.com so our ads can optimize for sign-ups").
// The Worker adds the standard base code (init + one PageView) to the public website's pages as they pass through, the
// same way Clarity is added (api/clarity.mjs), so the website files themselves don't change. The app adds its own copy
// for signed-out visitors only and fires CompleteRegistration once after the server confirms a new account (index.html,
// grep "Meta Pixel"). Tested by tests/meta_pixel.mjs.
// - No personal data: init gets the pixel ID only (no email, name, phone or member ID), and automatic configuration is
//   switched off before init (fbq('set','autoConfig',false,id)) so the pixel doesn't read buttons or form fields.
//   fbq.disableConfigLoading stops the script fetching the dataset's remote settings, which is what switches on automatic
//   advanced matching (hashing what a visitor types into forms, seen in testing as signals/pdl/query calls while an email
//   was typed into the sign-up form), automatic events and other plug-ins. Advanced matching is off in Events Manager too.
// - One PageView per page load: fbq.disablePushState stops the pixel firing extra PageViews on history changes.
// - Async and once: the script tag is async and the stub returns early if fbq already exists.
// - The ID comes from META_PIXEL_ID in api/wrangler.toml. Empty or anything that isn't all digits means OFF: no tag.
// - Our own browsers (the ms_own cookie from ?me=1 / ?count=off) and /embed/ pages never get it.
// - Privacy (Dec 7, Matthew: "do what you think is best"): no pixel for visitors in the EU/EEA, the UK or Switzerland, whose
//   laws need consent first (we have no consent banner), and none for browsers sending Global Privacy Control. The Worker
//   checks the visitor's country (Cloudflare), and the code itself checks GPC and a European time zone (the app has no
//   country, so it uses the same time-zone check: PX_SKIP_JS, kept in step with index.html px).
import {siteKind} from "./domains.mjs";

const ID_RE = /^[0-9]{10,20}$/;   // Meta pixel / dataset IDs are long all-digit numbers
/** EU/EEA, UK, Switzerland and the Crown dependencies: no pixel (consent would be needed first). */
export const PX_SKIP_COUNTRIES = new Set("AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE IS LI NO GB CH GG JE IM GI".split(" "));
/** Browser-side check, true = don't load: Global Privacy Control on, or a European time zone (Iceland, Canaries, Madeira,
 *  Azores, Faroes and Svalbard included). Over-blocks a little (e.g. Europe/Istanbul), never under-blocks the EU. */
export const PX_SKIP_JS = "navigator.globalPrivacyControl||/^(Europe\\/|Atlantic\\/(Reykjavik|Canary|Madeira|Azores|Faroe)|Arctic\\/)/.test((Intl.DateTimeFormat().resolvedOptions().timeZone)||'')";

/** The pixel ID from the Worker's settings, or "" when it's unset or doesn't look like a real ID. */
export function pixelId(env){
  const id = String((env && env.META_PIXEL_ID) || "").trim();
  return ID_RE.test(id) ? id : "";
}

/** The base code for this ID: stub + async fbevents.js, auto config off, init with no user data, and optionally one PageView. */
export function pixelBase(id, pageView){
  if (!ID_RE.test(String(id || ""))) return "";
  return "if(!(" + PX_SKIP_JS + ")){!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};" +
    "if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;" +
    "s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');" +
    "fbq.disablePushState=true;fbq.disableConfigLoading=true;fbq('set','autoConfig',false,'" + id + "');fbq('init','" + id + "');" + (pageView ? "fbq('track','PageView');" : "") + "}";
}

/** The <script> to add to this website page, or "" when it shouldn't get one. */
export function pixelTag({id, host, method, status, contentType, own, embed, country}){
  if (!id || !ID_RE.test(id)) return "";                 // off until the ID is set
  if (siteKind(host) !== "site") return "";              // the public website; the app loads its own copy (signed-out only)
  if (own || embed) return "";                           // never our own browsers, never pages framed on other sites
  if (PX_SKIP_COUNTRIES.has(String(country || "").toUpperCase())) return "";   // EU/EEA, UK, Switzerland: no consent banner, so no pixel
  if (method !== "GET" || status !== 200 || !/text\/html/i.test(contentType || "")) return "";
  return "<script>" + pixelBase(id, true) + "</script>";
}

/* ---------- Conversions API: the server's copy of the sign-up (Dec 7, 2026, Matthew: "for the server-side, if you can
   do all of it, please do it") ----------
   After /api/signup has created the account, the Worker sends Meta one CompleteRegistration with the SAME event ID the
   browser pixel used, so Meta counts the sign-up once even when an ad blocker stopped the browser copy. It goes only when
   the app says the pixel was allowed for this visitor (not EU/UK/Swiss time zones, not Global Privacy Control, not an
   automated browser), never for a visitor in an EU/EEA/UK/Swiss country, and never for @example.com test accounts.
   Sent: the event name, time and ID, the page address trimmed to link tags, the browser's user agent (Meta requires it
   for website events), the pixel's random browser ID (fbp, the _fbp cookie; Dec 9) and, if the visitor came from a Meta ad,
   the ad click ID (fbc). With neither, nothing is sent (Meta refuses it) and meta_capi_skip is logged. Never: email, name, phone, member
   ID, internet address. Off until the META_CAPI_TOKEN secret is set (Events Manager > dataset > Settings > Conversions
   API > Generate access token), and META_CAPI = "off" turns it off. Each send is logged as event kind meta_capi
   (codes only) for HQ's Meta Pixel card. Tested with a fake Meta in tests/meta_pixel.mjs. */
export const GRAPH = "https://graph.facebook.com/v21.0";
const SAFE_Q = /^(src|go|goal|gt|start|fr|fbclid|utm_(source|medium|campaign|content|term|id)|campaign_id|adset_id|ad_id|placement|site_source_name|igsh|igshid|brid|mibextid)$/;   // same list as index.html px
const EID_RE = /^[a-f0-9-]{32,36}$/;

/** The META_CAPI_TOKEN Worker secret, trimmed. Dec 7 fix: a key pasted with a stray space or line break was refused
 *  without a word, so the server copy never went out. Never logged anywhere. */
export function capiToken(env){ return String((env && env.META_CAPI_TOKEN) || "").trim(); }
/** True when the server copy can be sent: a pixel ID, a token that looks like one, and not switched off. */
export function capiReady(env){
  return !!pixelId(env) && /^[A-Za-z0-9_-]{20,600}$/.test(capiToken(env)) && String(env.META_CAPI || "") !== "off";
}
/** Why the server copy is skipped ("" = it isn't): "off", "no pixel", "no key" or "bad key". Never the key itself. */
export function capiSkipReason(env){
  if (String((env && env.META_CAPI) || "") === "off") return "off";
  if (!pixelId(env)) return "no pixel";
  const t = capiToken(env); return !t ? "no key" : /^[A-Za-z0-9_-]{20,600}$/.test(t) ? "" : "bad key";
}
let warned = false;
/** One console warning per Worker copy when the key is missing or malformed (switched off on purpose: none). */
export function capiWarnOnce(env, log){
  const why = capiSkipReason(env); if (!why || why === "off" || warned) return false;
  warned = true; (log || console.warn)("meta capi: server copy of sign-ups skipped (" + why + "): set the META_CAPI_TOKEN secret"); return true;
}
export function _resetWarn(){ warned = false; }   // tests only

/** The page address Meta may see: the app's own address, link tags only, no #part. Anything else becomes the app's home. */
export function safeSourceUrl(url){
  try {
    const u = new URL(String(url || ""));
    if (u.protocol !== "https:" || u.hostname !== "app.milesetapp.com") return "https://app.milesetapp.com/";
    const o = new URLSearchParams(); for (const [k, v] of u.searchParams) if (SAFE_Q.test(k)) o.append(k, v.slice(0, 200));
    const q = o.toString(); return "https://app.milesetapp.com" + (u.pathname === "/" ? "/" : u.pathname.replace(/[^A-Za-z0-9/_.-]/g, "")) + (q ? "?" + q : "");
  } catch(e){ return "https://app.milesetapp.com/"; }
}

/** The one event for a confirmed sign-up, or null when the event ID isn't a random one. Pure. */
export function capiSignupEvent({eid, ua, fbc, fbp, url, nowSec, src}){
  if (!EID_RE.test(String(eid || ""))) return null;
  const user_data = {client_user_agent: String(ua || "").slice(0, 400) || "unknown"};
  if (/^fb\.1\.\d{10,14}\.[A-Za-z0-9_-]{8,500}$/.test(String(fbc || ""))) user_data.fbc = String(fbc);
  // Dec 9 fix: the pixel's own random browser ID (the _fbp cookie, which the browser pixel already sends Meta). Meta refuses
  // a website event whose only customer key is the user agent, so every sign-up without an ad click failed (6 of 6, Dec 7-9).
  if (/^fb\.[0-9]\.\d{10,14}\.\d{1,25}$/.test(String(fbp || ""))) user_data.fbp = String(fbp);
  const ev = {event_name: "CompleteRegistration", event_time: Math.floor(+nowSec || Date.now() / 1000), event_id: String(eid),
    action_source: "website", event_source_url: safeSourceUrl(url), user_data};
  // the sign-up's link tag (?src=, as saved on the account) as a custom parameter, so Events Manager can split by channel
  if (/^[a-z0-9_-]{1,48}$/.test(String(src || ""))) ev.custom_data = {src: String(src)};
  return ev;
}

/** True when Meta can match the event to a browser: an ad click ID or the pixel's browser ID. Without one Meta refuses it. */
export function capiMatchable(ev){ return !!(ev && ev.user_data && (ev.user_data.fbc || ev.user_data.fbp)); }

/** POST it to Meta. Returns {ok, code}; never throws. ok only when Meta says it received the event. */
export async function sendCapi(env, ev, fetchFn){
  if (!ev || !capiReady(env)) return {ok: false, code: "off"};
  const base = /^http:\/\/127\.0\.0\.1:\d+$/.test(String(env.META_GRAPH_BASE || "")) ? env.META_GRAPH_BASE : GRAPH;   // tests only
  const payload = {data: [ev]}; if (/^TEST[0-9]{3,10}$/.test(String(env.META_TEST_CODE || ""))) payload.test_event_code = env.META_TEST_CODE;
  try {
    const r = await (fetchFn || fetch)(base + "/" + pixelId(env) + "/events?access_token=" + encodeURIComponent(capiToken(env)),
      {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(payload), signal: AbortSignal.timeout(8000)});
    if (!r.ok) return {ok: false, code: "http " + r.status};
    const j = await r.json().catch(() => ({}));
    return +j.events_received >= 1 ? {ok: true, code: "sent"} : {ok: false, code: "not confirmed"};
  } catch(e){ return {ok: false, code: "net"}; }
}

/* ---------- HQ's Meta Pixel card (Dec 7, 2026, Matthew: "Should we add something to the hq so we can see the pixels?") ---
   /api/hq-state carries metaBlock(): whether the website pixel and the server copy are on, the server copies sent and
   failed (events kind meta_capi, counts and the last error code only), and Meta's own 7-day totals per event when the
   Conversions API key is allowed to read them (GET /<pixel>/stats; cached 10 minutes per Worker copy). Counts only. */
let statsCache = {at: 0, val: null};
/** Totals per event name from Meta's /stats answer ({data: [{data: [{value, count}]}]}). Pure. */
export function sumStats(j){
  const out = {};
  for (const bucket of (j && Array.isArray(j.data) ? j.data : [])) for (const r of (Array.isArray(bucket.data) ? bucket.data : [])){
    const k = String(r.value || ""); if (!/^[A-Za-z]{2,40}$/.test(k)) continue; out[k] = (out[k] || 0) + (+r.count || 0); }
  return out;
}
export async function metaStats(env, fetchFn, nowMs){
  if (!capiReady(env)) return {ok: false, why: "no key"};
  const t = nowMs || Date.now(); if (statsCache.val && t - statsCache.at < 600e3) return statsCache.val;
  const base = /^http:\/\/127\.0\.0\.1:\d+$/.test(String(env.META_GRAPH_BASE || "")) ? env.META_GRAPH_BASE : GRAPH;
  let val;
  try {
    const r = await (fetchFn || fetch)(base + "/" + pixelId(env) + "/stats?aggregation=event&start_time=" + Math.floor(t / 1000 - 7 * 86400) +
      "&access_token=" + encodeURIComponent(capiToken(env)), {signal: AbortSignal.timeout(6000)});
    val = r.ok ? {ok: true, d7: sumStats(await r.json())} : {ok: false, why: r.status === 400 || r.status === 403 ? "key can't read counts" : "meta " + r.status};
  } catch(e){ val = {ok: false, why: "net"}; }
  statsCache = {at: t, val}; return val;
}
/** The hq-state block. rows: [{ok, n, last_at}] for events kind meta_capi over 24h/7d, last: {ok:0, detail} or null. */
export function metaBlock(env, rows24, rows7, lastFail, lastOk, stats){
  const n = (rows, ok) => (rows || []).filter(r => +r.ok === ok).reduce((t, r) => t + (+r.n || 0), 0);
  return {pixel_id: pixelId(env) || null, website_on: !!pixelId(env), server_on: capiReady(env),
    server: {sent_24h: n(rows24, 1), failed_24h: n(rows24, 0), sent_7d: n(rows7, 1), failed_7d: n(rows7, 0),
             last_ok: lastOk || null, last_fail: lastFail ? {at: lastFail.ts, code: String(lastFail.detail || "").slice(0, 40)} : null},
    meta_d7: stats && stats.ok ? stats.d7 : null, meta_why: stats && !stats.ok ? stats.why : null,
    events_manager: pixelId(env) ? "https://business.facebook.com/events_manager2/list/dataset/" + pixelId(env) + "/overview" : null};
}
