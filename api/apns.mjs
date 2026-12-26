import { pushJSON } from "./push_payload.mjs";

// iPhone notifications through Apple Push Notification service (APNs), Dec 11, 2026.
// The iPhone app (Capacitor) registers for remote notifications and posts its hex device token to POST /api/push/ios
// (table push_ios, migration 0065). pushTo() in api/worker.js sends web push first, then calls sendApns() for the
// member's iPhone tokens. Without the secrets below it does nothing (0 sent), so nothing changes until they are set.
//
// Worker secrets (names only; values live in Cloudflare, never in the repo):
//   APNS_KEY      the .p8 key text from Apple Developer > Keys (Apple Push Notifications service). PEM with or without
//                 the BEGIN/END lines; "\n" escapes are accepted.
//   APNS_KEY_ID   that key's 10-character Key ID
//   APNS_TEAM_ID  optional, the Apple Developer team id (default 64M99NJFKH)
// Optional vars: APNS_TOPIC (default com.milesetapp.app, the app's bundle id), APNS_HOST (tests only: a stand-in server).
//
// Provider token: an ES256 JWT {alg, kid} / {iss: team, iat}, signed with WebCrypto (ECDSA P-256 already returns the
// raw r||s signature JWT wants), cached in module memory for 50 minutes (Apple accepts 20-60 minutes, refuses faster
// refreshes). Tokens Apple says are dead (410, or 400 BadDeviceToken / Unregistered / DeviceTokenNotForTopic) are removed.
const enc = new TextEncoder();
export const b64url = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export const b64urlStr = s => b64url(enc.encode(s));
export const APNS_TEAM = "64M99NJFKH", APNS_TOPIC = "com.milesetapp.app", JWT_TTL_MS = 50 * 60e3;
export const TOKEN_RE = /^[0-9a-fA-F]{64,200}$/;
export const DEAD_REASONS = new Set(["BadDeviceToken", "Unregistered", "DeviceTokenNotForTopic"]);

export const apnsReady = env => !!(env && env.APNS_KEY && env.APNS_KEY_ID);
export const apnsCfg = env => ({team: String(env.APNS_TEAM_ID || APNS_TEAM).trim(), kid: String(env.APNS_KEY_ID || "").trim(), topic: String(env.APNS_TOPIC || APNS_TOPIC).trim()});

export function pemToDer(pem){
  const b = String(pem || "").replace(/\\n/g, "\n").replace(/-----[A-Z ]+-----/g, "").replace(/\s+/g, "");
  const bin = atob(b), out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

let cache = null;   // {jwt, at, kid, team, keyHash}
export function resetApnsCache(){ cache = null; }
/** The provider token, reused for 50 minutes per key. nowMs is for tests. */
export async function providerToken(env, nowMs = Date.now()){
  const {team, kid} = apnsCfg(env), keyTag = kid + ":" + String(env.APNS_KEY).length;
  if (cache && cache.keyTag === keyTag && cache.team === team && nowMs - cache.at < JWT_TTL_MS) return cache.jwt;
  const key = await crypto.subtle.importKey("pkcs8", pemToDer(env.APNS_KEY), {name: "ECDSA", namedCurve: "P-256"}, false, ["sign"]);
  const input = b64urlStr(JSON.stringify({alg: "ES256", kid})) + "." + b64urlStr(JSON.stringify({iss: team, iat: Math.floor(nowMs / 1000)}));
  const sig = await crypto.subtle.sign({name: "ECDSA", hash: "SHA-256"}, key, enc.encode(input));
  cache = {jwt: input + "." + b64url(sig), at: nowMs, keyTag, team};
  return cache.jwt;
}

/** One APNs request, as data: {url, init}. A tag also goes as apns-collapse-id (Dec 15): a second push with the same tag
    replaces the first on the iPhone, as the tag already does for web push. msg.collapse, when set, is used instead (a run's
    start minute, so every copy of one run shares it). row = {token, env}; msg = {title, body, tag, collapse, url}.
    Pure apart from the JWT. */
export function apnsRequest(env, row, msg, jwt){
  const {topic} = apnsCfg(env);
  const host = env.APNS_HOST || (row.env === "dev" ? "https://api.sandbox.push.apple.com" : "https://api.push.apple.com");
  const payload = {aps: {alert: {title: String(msg.title || ""), body: String(msg.body || "")}, sound: "default", "thread-id": String(msg.tag || "mileset")}, url: msg.url || "./#today"};
  return {url: host + "/3/device/" + row.token, init: {method: "POST", headers: {authorization: "bearer " + jwt, "apns-topic": topic, "apns-push-type": "alert", "apns-priority": "10", "content-type": "application/json", ...(msg.collapse || msg.tag ? {"apns-collapse-id": String(msg.collapse || msg.tag).slice(0, 64)} : {})}, body: pushJSON(payload, payload.aps.alert, 4096)}};
}

/** true when Apple says this token will never work again, so the row should go. */
export function deadToken(status, reason){ return status === 410 || (status === 400 && DEAD_REASONS.has(reason)); }

/** Sends msg to every row; returns {sent, removed: [tokens], failed}. f = fetch (tests pass a stub). */
export async function sendApns(env, rows, msg, f = fetch){
  const out = {sent: 0, removed: [], failed: 0};
  if (!apnsReady(env) || !rows || !rows.length) return out;
  let jwt;
  try { jwt = await providerToken(env); } catch(e){ out.failed = rows.length; out.keyError = true; return out; }
  for (const row of rows){
    try {
      const {url, init} = apnsRequest(env, row, msg, jwt), r = await f(url, init);
      if (r.status === 200){ out.sent++; continue; }
      let reason = ""; try { reason = (await r.json()).reason || ""; } catch(e){}
      if (deadToken(r.status, reason)) out.removed.push(row.token);
      else { out.failed++; if (r.status === 403 && /ProviderToken|InvalidProviderToken|ExpiredProviderToken/.test(reason)) cache = null; }
      out.last = {status: r.status, reason};
    } catch(e){ out.failed++; out.last = {status: 0, reason: "error"}; }
  }
  return out;
}
