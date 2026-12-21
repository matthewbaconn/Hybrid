// App Store readiness, iOS safeguards, Meta suppression, Apple token revocation, and IOS_LAUNCH_BANNER tests.
// Run from api/: node ../tests/ios_readiness.mjs

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import worker from "../api/worker.js";
import { signAppleClientSecret } from "../api/billing.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
let failed = 0;
const ok = (cond, msg) => {
  console.log((cond ? "ok   " : "FAIL ") + msg);
  if (!cond) failed++;
};

/* ---------- 1. Xcode iPhone-only & Info.plist checks ---------- */
const pbx = fs.readFileSync(path.join(root, "ios/App/App.xcodeproj/project.pbxproj"), "utf8");
const families = [...pbx.matchAll(/TARGETED_DEVICE_FAMILY = ([^;]+);/g)].map(m => m[1].trim());
ok(families.length >= 2 && families.every(v => v === "1"), "TARGETED_DEVICE_FAMILY is iPhone-only (1) across Debug & Release");

const plist = fs.readFileSync(path.join(root, "ios/App/App/Info.plist"), "utf8");
ok(/<key>ITSAppUsesNonExemptEncryption<\/key>\s*<false\/>/.test(plist), "ITSAppUsesNonExemptEncryption = NO set in Info.plist");
for (const k of ["NSCameraUsageDescription", "NSPhotoLibraryUsageDescription", "NSHealthShareUsageDescription", "NSHealthUpdateUsageDescription"]){
  const m = plist.match(new RegExp("<key>" + k + "</key>\\s*<string>([^<]+)</string>"));
  ok(!!(m && m[1].trim().length >= 15), k + " has plain-language usage string");
}

/* ---------- 2. Permission prompts only on user action & client Meta isolation ---------- */
const appDelegate = fs.readFileSync(path.join(root, "ios/App/App/AppDelegate.swift"), "utf8");
ok(!/requestAuthorization|UNUserNotificationCenter/.test(appDelegate), "AppDelegate never asks Health or notification permissions on launch");
const indexHtml = fs.readFileSync(path.join(root, "index.html"), "utf8");
ok(/capIOS\(\)/.test(indexHtml) && /location\.protocol === "capacitor:"/.test(indexHtml) && /skip = \(\) => .*capIOS\(\)/.test(indexHtml), "Client Meta Pixel skips when running inside iOS app (capIOS + capacitor:)");

/* ---------- 3. Server-side Meta CAPI suppression for iOS + Apple Sign-In code exchange & revocation ---------- */
const { publicKey: applePub, privateKey: applePriv } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
const appleJwk = applePub.export({ format: "jwk" });
appleJwk.kid = "apple-test-kid";
const { publicKey: ecPub, privateKey: ecPriv } = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
const ecPem = ecPriv.export({ type: "pkcs8", format: "pem" });

const makeIdToken = claims => {
  const h = Buffer.from(JSON.stringify({ alg: "RS256", kid: appleJwk.kid })).toString("base64url");
  const p = Buffer.from(JSON.stringify(claims)).toString("base64url");
  const s = crypto.sign("RSA-SHA256", Buffer.from(h + "." + p), applePriv).toString("base64url");
  return h + "." + p + "." + s;
};

function makeDb(){
  const tables = {
    users: [], sessions: [], events: [], food_photo_usage: [], subscription_payments: [],
    strava_links: [], garmin_links: [], device_links: [], profiles: [], not_members: [],
    settings: [], checkins: [], weights: [], activities: [], food: [], done: [], ai_usage: [],
    pw_resets: [], garmin_workouts: [], strava_waitlist: [], oauth_states: [], reviews: [],
    coach_notes: [], push_subs: [], notif_log: [], import_keys: [], health_daily: [], health_nights: [],
    reports: [], link_keys: [], lift_logs: [], meal_plans: [], crew_members: [], plan_reviews: [],
    gear: [], move_codes: [], cal_tokens: [], health_samples: [], apple_setup: []
  };
  const prep = sql => {
    const stmt = {
      params: [],
      bind(...args){ stmt.params = args; return stmt; },
      async first(col){
        const r = (await stmt.all()).results[0] || null;
        return r && col ? r[col] : r;
      },
      async run(){
        const p = stmt.params;
        if (/INSERT INTO users/i.test(sql)){
          const hasSub = /apple_sub/i.test(sql);
          tables.users.push({
            id: p[0], email: p[1], name: p[2], pass_hash: p[3], salt: p[4], created: p[5], terms_at: p[6],
            apple_sub: hasSub ? p[7] : null, apple_refresh_token: null, plan: "free", src: null, ref: null
          });
          return { meta: { changes: 1 } };
        }
        if (/UPDATE users SET apple_refresh_token = \? WHERE id = \?/i.test(sql)){
          const u = tables.users.find(x => x.id === p[1]); if (u) u.apple_refresh_token = p[0];
          return { meta: { changes: u ? 1 : 0 } };
        }
        if (/UPDATE users SET src/i.test(sql)){ return { meta: { changes: 1 } }; }
        if (/INSERT INTO sessions/i.test(sql)){ tables.sessions.push({ token_hash: p[0], user_id: p[1], created: p[2], expires: p[3] }); return { meta: { changes: 1 } }; }
        if (/INSERT INTO events/i.test(sql)){ tables.events.push({ ts: p[0], kind: p[1], ok: p[2], detail: p[3] }); return { meta: { changes: 1 } }; }
        if (/UPDATE subscription_payments SET user_id = NULL/i.test(sql)){ return { meta: { changes: 0 } }; }
        const del = sql.match(/^DELETE FROM ([a-z_]+) WHERE user_id = \?/i);
        if (del && tables[del[1]]){ tables[del[1]] = tables[del[1]].filter(x => x.user_id !== p[0]); return { meta: { changes: 1 } }; }
        if (/DELETE FROM users WHERE id = \?/i.test(sql)){ tables.users = tables.users.filter(x => x.id !== p[0]); return { meta: { changes: 1 } }; }
        return { meta: { changes: 0 } };
      },
      async all(){
        const p = stmt.params;
        if (/FROM sessions s JOIN users u/i.test(sql)){
          const s = tables.sessions.find(x => x.token_hash === p[0]);
          const u = s ? tables.users.find(x => x.id === s.user_id) : null;
          return { results: u ? [{ ...u, expires: s.expires }] : [] };
        }
        if (/SELECT 1 FROM users WHERE email = \?/i.test(sql)) return { results: tables.users.filter(x => x.email === p[0]) };
        if (/SELECT \* FROM users WHERE email = \?/i.test(sql)) return { results: tables.users.filter(x => x.email === p[0]) };
        if (/SELECT \* FROM users WHERE apple_sub = \?/i.test(sql)) return { results: tables.users.filter(x => x.apple_sub === p[0]) };
        if (/SELECT \* FROM users WHERE id = \?/i.test(sql)) return { results: tables.users.filter(x => x.id === p[0]) };
        if (/SELECT apple_refresh_token FROM users WHERE id = \?/i.test(sql)) return { results: tables.users.filter(x => x.id === p[0]) };
        if (/SELECT COUNT\(\*\) AS n/i.test(sql)) return { results: [{ n: tables.users.length }] };
        return { results: [] };
      }
    };
    return stmt;
  };
  return { tables, db: { prepare: prep, async batch(ops){ return Promise.all(ops.map(o => o.run())); } } };
}

const origFetch = globalThis.fetch;
const metaCalls = [], appleTokenCalls = [], appleRevokeCalls = [];
globalThis.fetch = async (url, init = {}) => {
  const s = String(url);
  if (s === "https://appleid.apple.com/auth/keys"){
    return new Response(JSON.stringify({ keys: [appleJwk] }), { status: 200 });
  }
  if (s.startsWith("https://graph.facebook.com")){
    metaCalls.push({ url: s, body: init.body });
    return new Response(JSON.stringify({ events_received: 1 }), { status: 200 });
  }
  if (s === "https://appleid.apple.com/auth/token"){
    appleTokenCalls.push(Object.fromEntries(new URLSearchParams(String(init.body || ""))));
    return new Response(JSON.stringify({ refresh_token: "rt_apple_secret_xyz", access_token: "at_1" }), { status: 200 });
  }
  if (s === "https://appleid.apple.com/auth/revoke"){
    appleRevokeCalls.push(Object.fromEntries(new URLSearchParams(String(init.body || ""))));
    return new Response("", { status: 200 });
  }
  if (s.startsWith("https://pages.mock/")){
    return new Response("<!doctype html><html><head></head><body><main id=\"top\">Hi</main></body></html>", { status: 200, headers: { "Content-Type": "text/html" } });
  }
  return new Response("{}", { status: 200 });
};

const { tables, db } = makeDb();
const env = {
  DB: db,
  META_PIXEL_ID: "1234567890123456",
  META_CAPI_TOKEN: "EAA_test_meta_capi_token_1234567890",
  APPLE_TEAM_ID: "TEAM123456",
  APPLE_KEY_ID: "KEY1234567",
  APPLE_SIGNIN_PRIVATE_KEY: ecPem,
  APPLE_CLIENT_ID: "com.milesetapp.app",
  TOKEN_KEY: Buffer.from("0123456789abcdef0123456789abcdef").toString("base64")
};
const ctx = { waitUntil: p => p.catch(() => {}) };

// Test Meta CAPI suppression from capacitor://localhost and ios:true
const call = async (method, pathStr, body, headers = {}) => {
  const req = new Request("https://hybrid-api.hybridapp.workers.dev" + pathStr, {
    method,
    headers: { "Content-Type": "application/json", ...headers },
    body: body ? JSON.stringify(body) : undefined
  });
  const res = await worker.fetch(req, env, ctx);
  return { status: res.status, json: await res.json().catch(() => ({})) };
};

await call("POST", "/api/signup", {
  email: "iosuser@mileset-test.com", password: "Password123!", name: "iOS Runner", agree: true, ios: true,
  px: { eid: "11111111-1111-4111-8111-111111111111", url: "https://app.milesetapp.com/", fbp: "fb.1.1700000000000.1234567890" }
}, { Origin: "capacitor://localhost" });
await new Promise(r => setTimeout(r, 20));
ok(metaCalls.length === 0, "Meta CAPI never fires for iOS app signups (Origin capacitor:// / ios:true)");

await call("POST", "/api/signup", {
  email: "webuser@mileset-test.com", password: "Password123!", name: "Web Runner", agree: true,
  px: { eid: "22222222-2222-4222-8222-222222222222", url: "https://app.milesetapp.com/?src=ig", fbp: "fb.1.1700000000000.1234567890" }
}, { Origin: "https://app.milesetapp.com", "User-Agent": "Mozilla/5.0" });
await new Promise(r => setTimeout(r, 20));
ok(metaCalls.length === 1, "Meta CAPI fires normally for web signups");

// Test Sign in with Apple client_secret JWT signing + token exchange + DELETE /api/account revocation
const secretJwt = await signAppleClientSecret(env, 1700000000);
ok(typeof secretJwt === "string" && secretJwt.split(".").length === 3, "signAppleClientSecret builds valid 3-part JWT");
const [jh, jp, js] = secretJwt.split(".");
const sigValid = crypto.verify("SHA-256", Buffer.from(jh + "." + jp), { key: ecPub, dsaEncoding: "ieee-p1363" }, Buffer.from(js, "base64url"));
const decodedClaims = JSON.parse(Buffer.from(jp, "base64url").toString("utf8"));
ok(sigValid && decodedClaims.iss === "TEAM123456" && decodedClaims.sub === "com.milesetapp.app" && decodedClaims.aud === "https://appleid.apple.com", "Apple client_secret ES256 signature & claims verify");

const appleId = makeIdToken({ iss: "https://appleid.apple.com", aud: "com.milesetapp.app", exp: Math.floor(Date.now() / 1000) + 3600, sub: "apple_sub_rev_1", email: "appledel@mileset-test.com" });
const apRes = await call("POST", "/api/auth/apple", { identityToken: appleId, authorizationCode: "auth_code_123", agree: true, ios: true }, { Origin: "capacitor://localhost" });
ok(apRes.status === 200 && appleTokenCalls.length === 1 && appleTokenCalls[0].code === "auth_code_123", "POST /api/auth/apple exchanges authorizationCode with Apple");
const apUser = tables.users.find(u => u.apple_sub === "apple_sub_rev_1");
ok(apUser && typeof apUser.apple_refresh_token === "string" && apUser.apple_refresh_token.startsWith("enc1:"), "Apple refresh token stored encrypted (enc1:) on users row");

const delRes = await call("DELETE", "/api/account", null, { Authorization: "Bearer " + apRes.json.token });
ok(delRes.status === 200 && delRes.json.ok === true, "DELETE /api/account succeeds for Apple user");
ok(appleRevokeCalls.length === 1 && appleRevokeCalls[0].token === "rt_apple_secret_xyz" && appleRevokeCalls[0].token_type_hint === "refresh_token", "DELETE /api/account revokes stored Apple refresh token via Apple REST API");

// Test IOS_LAUNCH_BANNER behind flag (cannot easily test live PAGES fetch without mocking PAGES const, verify code presence cleanly)
const workerSrc = fs.readFileSync(path.join(root, "api/worker.js"), "utf8");
ok(/IOS_LAUNCH_BANNER === "1"/.test(workerSrc) && /Coming to the App Store in January/.test(workerSrc), "IOS_LAUNCH_BANNER behind default-off flag in worker.js");

globalThis.fetch = origFetch;
console.log(failed ? failed + " failed" : "all passed");
process.exit(failed ? 1 : 0);
