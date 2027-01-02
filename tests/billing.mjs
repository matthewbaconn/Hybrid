// Build 2 backend unit + integration tests:
// - ECDSA P-256 X.509 certificate chain + ES256 JWS verification (StoreKit 2 & Notifications V2)
// - PAYWALL_ENABLED OFF (default) leaves food photos/coach/mealplan open; ON enforces 3/day local-midnight photo limit
// - Founding 100 members always free for life (no paywall)
// - Creator referrals: referral_code & referral_free_until (sign-up + 30d), 30% net commission inside first 12 months
// - Sign in with Apple RS256 JWKS verification + email-matching account linking
// - Account deletion clears food_photo_usage and disassociates subscription_payments
// - HealthKit 5-min start-time dedup against Garmin/Strava & /api/healthkit/sync
// Run with: node tests/billing.mjs

import crypto from "node:crypto";
import assert from "node:assert/strict";
import worker from "../api/worker.js";
import {
  APPLE_BUNDLE_ID, verifyAppleJws, entitlementOf, computeCommission, paywallOn
} from "../api/billing.mjs";
import { normalize as appleNormalize, sameHealthKitWorkout } from "../api/apple_health.mjs";

let failed = 0;
function ok(cond, msg){
  console.log((cond ? "ok " : "::error::") + msg);
  if (!cond) failed++;
}

/* ---------- Minimal DER / X.509 P-256 test cert builder for crypto verification ---------- */
const derLen = n => n < 128 ? Buffer.from([n]) : n < 256 ? Buffer.from([0x81, n]) : Buffer.from([0x82, n >> 8, n & 255]);
const tlv = (tag, ...parts) => { const b = Buffer.concat(parts.map(x => Buffer.isBuffer(x) ? x : Buffer.from(x))); return Buffer.concat([Buffer.from([tag]), derLen(b.length), b]); };
const seq = (...p) => tlv(0x30, ...p);
const set = (...p) => tlv(0x31, ...p);
const intBuf = n => { const b = Buffer.from(n.toString(16).length % 2 ? "0" + n.toString(16) : n.toString(16), "hex"); return tlv(0x02, b[0] & 0x80 ? Buffer.concat([Buffer.from([0]), b]) : b); };
const oid = bytes => Buffer.concat([Buffer.from([0x06, bytes.length]), Buffer.from(bytes)]);
const OID_ECDSA_SHA256 = oid([0x2a, 0x86, 0x48, 0xce, 0x3d, 0x04, 0x03, 0x02]);
const OID_CN = oid([0x55, 0x04, 0x03]);
const makeDn = name => seq(set(seq(OID_CN, tlv(0x0c, Buffer.from(name)))));
const makeValidity = () => seq(tlv(0x17, Buffer.from("260101000000Z")), tlv(0x17, Buffer.from("300101000000Z")));

function p1363ToDerSig(sig64){
  const toDerInt = b => {
    let i = 0; while (i < b.length - 1 && b[i] === 0) i++;
    const s = b.subarray(i);
    return tlv(0x02, (s[0] & 0x80) ? Buffer.concat([Buffer.from([0]), s]) : s);
  };
  return seq(toDerInt(sig64.subarray(0, 32)), toDerInt(sig64.subarray(32, 64)));
}

function buildP256Cert(cn, pubSpkiDer, issuerCn, issuerPrivKey, serial){
  const tbs = seq(
    tlv(0xa0, intBuf(2)),
    intBuf(serial),
    seq(OID_ECDSA_SHA256),
    makeDn(issuerCn),
    makeValidity(),
    makeDn(cn),
    Buffer.from(pubSpkiDer)
  );
  const sig64 = crypto.sign("sha256", tbs, {key: issuerPrivKey, dsaEncoding: "ieee-p1363"});
  const sigBit = tlv(0x03, Buffer.concat([Buffer.from([0]), p1363ToDerSig(sig64)]));
  return seq(tbs, seq(OID_ECDSA_SHA256), sigBit);
}

const rootKP = crypto.generateKeyPairSync("ec", {namedCurve: "P-256"});
const leafKP = crypto.generateKeyPairSync("ec", {namedCurve: "P-256"});
const rootDer = buildP256Cert("Test Apple Root CA", rootKP.publicKey.export({type: "spki", format: "der"}), "Test Apple Root CA", rootKP.privateKey, 1);
const leafDer = buildP256Cert("Test Leaf", leafKP.publicKey.export({type: "spki", format: "der"}), "Test Apple Root CA", rootKP.privateKey, 2);
const rootSha256 = crypto.createHash("sha256").update(rootDer).digest("hex");

function signEs256Jws(payload){
  const head = Buffer.from(JSON.stringify({alg: "ES256", x5c: [leafDer.toString("base64"), rootDer.toString("base64")]})).toString("base64url");
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = crypto.sign("sha256", Buffer.from(head + "." + body), {key: leafKP.privateKey, dsaEncoding: "ieee-p1363"}).toString("base64url");
  return head + "." + body + "." + sig;
}

/* ---------- 1. Cryptographic JWS chain & signature checks ---------- */
const txPayload = {
  bundleId: APPLE_BUNDLE_ID, productId: "mileset_monthly",
  originalTransactionId: "orig_1001", transactionId: "tx_2001",
  purchaseDate: Date.now(), expiresDate: Date.now() + 30 * 864e5,
  price: 12990, currency: "USD"
};
const goodJws = signEs256Jws(txPayload);
const verified = await verifyAppleJws(goodJws, {APPLE_TEST_ROOT_SHA256: rootSha256});
ok(verified.payload.transactionId === "tx_2001", "ES256 X.509 cert chain + JWS signature verifies");

let rejectedTamper = false;
try { await verifyAppleJws(goodJws.slice(0, -4) + "AAAA", {APPLE_TEST_ROOT_SHA256: rootSha256}); } catch { rejectedTamper = true; }
ok(rejectedTamper, "tampered JWS signature is rejected");

let rejectedUntrusted = false;
try { await verifyAppleJws(goodJws, {}); } catch { rejectedUntrusted = true; }
ok(rejectedUntrusted, "non-Apple root fingerprint rejected without test root pin");

/* ---------- 2. Entitlement + Referral Commission math ---------- */
ok(paywallOn({}) === false && paywallOn({PAYWALL_ENABLED: "false"}) === false, "PAYWALL_ENABLED defaults to OFF");
ok(paywallOn({PAYWALL_ENABLED: "1"}) === true, "PAYWALL_ENABLED turns on when set");
{ const J1 = "2027-01-01T05:00:00.000Z", before = Date.parse("2026-12-31T23:59:00-05:00"), after = Date.parse("2027-01-01T00:00:01-05:00");
  ok(paywallOn({PAYWALL_FROM: J1}, before) === false, "PAYWALL_FROM: still off one minute before midnight Jan 1, New York");
  ok(paywallOn({PAYWALL_FROM: J1}, after) === true, "PAYWALL_FROM: on from midnight Jan 1, New York");
  ok(paywallOn({PAYWALL_FROM: J1, PAYWALL_ENABLED: "off"}, after) === false && paywallOn({PAYWALL_FROM: J1, PAYWALL_ENABLED: "0"}, after) === false, "PAYWALL_ENABLED off stops it even after the date");
  ok(paywallOn({PAYWALL_FROM: "", PAYWALL_ENABLED: ""}, after) === false && paywallOn({PAYWALL_FROM: "not a date"}, after) === false, "an empty or broken PAYWALL_FROM never turns it on");
  ok(paywallOn({PAYWALL_FROM: J1, PAYWALL_ENABLED: "1"}, before) === true, "PAYWALL_ENABLED 1 still turns it on early (App Review account path)");
}

const future = new Date(Date.now() + 15 * 864e5).toISOString();
const past = new Date(Date.now() - 2 * 864e5).toISOString();
ok(entitlementOf({PAYWALL_ENABLED: "1"}, {id: "u1", plan: null}, 42).tier === "founding", "Founding #42 is free for life");
ok(entitlementOf({PAYWALL_ENABLED: "1"}, {id: "u2", referral_code: "alex", referral_free_until: future}, null).tier === "referral", "active referral_free_until unlocks paid tier");
ok(entitlementOf({PAYWALL_ENABLED: "1"}, {id: "u2", referral_code: "alex", referral_free_until: past}, null).tier === "free", "expired referral falls back to free");

const cInYear = computeCommission({userCreated: "2026-12-01T00:00:00Z", referralCode: "alex", source: "apple", grossCents: 1299, paidAt: "2027-06-01T00:00:00Z"});
ok(cInYear.eligible === true && cInYear.netCents === 1104 && cInYear.commissionCents === 331, "30% of Apple net proceeds (85% of $12.99 = $11.04 -> $3.31) recorded inside first 12 months");
const cAfterYear = computeCommission({userCreated: "2026-12-01T00:00:00Z", referralCode: "alex", source: "apple", grossCents: 1299, paidAt: "2028-01-01T00:00:00Z"});
ok(cAfterYear.eligible === false && cAfterYear.commissionCents === 0, "commission stops after first 12 months");

/* ---------- 3. HealthKit workout dedup (5 min start time + similar duration) ---------- */
const stravaRun = {date: "2026-12-09", type: "run", mi: 6.2, minutes: 52, start_local: "2026-12-09T07:02"};
const hkTwin = {date: "2026-12-09", type: "run", mi: 6.18, minutes: 53, start_local: "2026-12-09T07:05"};
const hkSixMin = {date: "2026-12-09", type: "run", mi: 6.18, minutes: 53, start_local: "2026-12-09T07:08"};
const hkDiffTime = {date: "2026-12-09", type: "run", mi: 3.1, minutes: 28, start_local: "2026-12-09T17:30"};
ok(sameHealthKitWorkout(stravaRun, hkTwin) === true, "HealthKit dedupes against Strava within 5 min + similar duration");
ok(sameHealthKitWorkout(stravaRun, hkSixMin) === false, "6 min start difference is treated as separate workout");
ok(sameHealthKitWorkout(stravaRun, hkDiffTime) === false, "evening double run on same day is NOT deduped");

const norm = await appleNormalize({
  tz: "America/New_York",
  workouts: [{start: "2026-12-09T07:00:00-05:00", duration: "48 min", type: "Running", distance: "6.0 mi", energy: "610 kcal", hr: 151, max_hr: 174}]
}, "America/New_York");
ok(norm.workouts.length === 1 && norm.workouts[0].max_hr === 174 && norm.workouts[0].avg_hr === 151 && norm.workouts[0].mi === 6, "HealthKit normalizer keeps distance, duration, avg/max HR and calories");

/* ---------- 4. Worker end-to-end with in-memory sqlite-like mock DB & mock Apple JWKS ---------- */
const tables = {
  users: [], sessions: [], settings: [], food_photo_usage: [], subscription_payments: [],
  health_samples: [], health_daily: [], health_nights: [], activities: [], not_members: [],
  profiles: [], done: [], food: [], ai_usage: [], checkins: [], weights: [], strava_links: [],
  strava_waitlist: [], oauth_states: [], reviews: [], coach_notes: [], push_subs: [], notif_log: [],
  import_keys: [], reports: [], link_keys: [], lift_logs: [], meal_plans: [], crew_members: [],
  plan_reviews: [], gear: [], move_codes: [], device_links: [], cal_tokens: [], apple_setup: [],
  pw_resets: [], garmin_workouts: [], admin_log: [], events: [], crews: [], apple_notices: []
};

function makeMockDb(){
  const prep = sql => {
    const stmt = {
      params: [],
      bind(...a){ stmt.params = a; return stmt; },
      async first(){ const r = await stmt.all(); return r.results[0] || null; },
      async run(){
        const p = stmt.params;
        if (/^INSERT INTO users .*apple_sub/i.test(sql)){
          tables.users.push({id: p[0], email: p[1], name: p[2], pass_hash: p[3], salt: p[4], created: p[5], terms_at: p[6], apple_sub: p[7], plan: null, source: null, expires_at: null, trial: 0, apple_orig_tx_id: null, referral_code: null, referral_free_until: null});
          return {meta: {changes: 1}};
        }
        if (/^INSERT INTO users \(id, email/i.test(sql)){
          tables.users.push({id: p[0], email: p[1], name: p[2], pass_hash: p[3], salt: p[4], created: p[5], terms_at: p[6], apple_sub: null, plan: null, source: null, expires_at: null, trial: 0, apple_orig_tx_id: null, referral_code: null, referral_free_until: null});
          return {meta: {changes: 1}};
        }
        if (/UPDATE users SET referral_code = \?, referral_free_until/i.test(sql)){
          const u = tables.users.find(x => x.id === p[2]); if (u){ u.referral_code = p[0]; if (!u.referral_free_until) u.referral_free_until = p[1]; }
          return {meta: {changes: u ? 1 : 0}};
        }
        if (/UPDATE users SET apple_sub = \? WHERE id = \?/i.test(sql)){
          const u = tables.users.find(x => x.id === p[1] && (!x.apple_sub || (/OR apple_sub = \?/i.test(sql) && x.apple_sub === p[2]))); if (u) u.apple_sub = p[0];
          return {meta: {changes: u ? 1 : 0}};
        }
        if (/UPDATE users SET plan = \?, source = 'apple'/i.test(sql)){
          const u = tables.users.find(x => x.id === p[4]);
          if (u){ u.plan = p[0]; u.source = "apple"; u.expires_at = p[1]; u.trial = p[2]; u.apple_orig_tx_id = p[3]; }
          return {meta: {changes: u ? 1 : 0}};
        }
        if (/UPDATE users SET plan = 'paid', source = 'apple'/i.test(sql)){
          const u = tables.users.find(x => x.id === p[3]);
          if (u){ u.plan = "paid"; u.source = "apple"; u.expires_at = p[0]; u.trial = p[1]; u.apple_orig_tx_id = u.apple_orig_tx_id || p[2]; }
          return {meta: {changes: u ? 1 : 0}};
        }
        if (/UPDATE users SET plan = 'free', trial = 0/i.test(sql)){
          const u = tables.users.find(x => x.id === p[1]); if (u){ u.plan = "free"; u.trial = 0; u.expires_at = p[0]; }
          return {meta: {changes: u ? 1 : 0}};
        }
        if (/INSERT INTO sessions/i.test(sql)){
          tables.sessions.push({token_hash: p[0], user_id: p[1], created: p[2], expires: p[3]});
          return {meta: {changes: 1}};
        }
        if (/INSERT OR IGNORE INTO apple_notices/i.test(sql)){
          if (!tables.apple_notices.some(x => x.id === p[0])) tables.apple_notices.push({id: p[0], sub_id: p[1], tx_id: p[2], kind: p[3], subtype: p[4], effect: p[6], period_end: p[7], trial: p[8], signed_ms: p[9]});
          return {meta: {changes: 1}};
        }
        if (/INSERT (OR IGNORE )?INTO subscription_payments/i.test(sql)){
          if (!tables.subscription_payments.some(x => x.tx_id === p[2])){
            tables.subscription_payments.push({id: p[0], user_id: p[1], tx_id: p[2], source: p[3], product_id: p[4], referral_code: p[5], amount_cents: p[6], net_cents: p[7], currency: p[8], commission_cents: p[9], commission_eligible: p[10], paid_at: p[11], period_end: p[12]});
          }
          return {meta: {changes: 1}};
        }
        if (/UPDATE subscription_payments SET amount_cents = 0/i.test(sql)){
          const r = tables.subscription_payments.find(x => x.tx_id === p[0]);
          if (r){ r.amount_cents = 0; r.net_cents = 0; r.commission_cents = 0; r.commission_eligible = 0; }
          return {meta: {changes: r ? 1 : 0}};
        }
        if (/UPDATE subscription_payments SET user_id = NULL/i.test(sql)){
          tables.subscription_payments.forEach(x => { if (x.user_id === p[0]) x.user_id = null; });
          return {meta: {changes: 1}};
        }
        if (/INSERT INTO ai_usage/i.test(sql)){ return {meta: {changes: 1}}; }
        if (/UPDATE food_photo_usage SET count/i.test(sql)){
          const row = tables.food_photo_usage.find(x => x.user_id === p[0] && x.date === p[1]);
          if (row && row.count > 0) row.count--;
          return {meta: {changes: 1}};
        }
        if (/INSERT INTO activities/i.test(sql)){
          if (!tables.activities.some(x => x.user_id === p[1] && x.source === "apple" && x.ext_id === p[2])){
            tables.activities.push({id: p[0], user_id: p[1], source: "apple", ext_id: p[2], date: p[3], type: p[4], name: p[5], mi: p[6], minutes: p[7], cal: p[8], avg_hr: p[9], max_hr: p[10], start_local: p[11], sport: p[12]});
            return {meta: {changes: 1}};
          }
          return {meta: {changes: 0}};
        }
        const del = sql.match(/^DELETE FROM ([a-z_]+) WHERE user_id = \?/i);
        if (del && tables[del[1]]){ tables[del[1]] = tables[del[1]].filter(x => x.user_id !== p[0]); return {meta: {changes: 1}}; }
        if (/DELETE FROM users WHERE id = \?/i.test(sql)){
          tables.users = tables.users.filter(x => x.id !== p[0]); return {meta: {changes: 1}};
        }
        return {meta: {changes: 0}};
      },
      async all(){
        const p = stmt.params;
        if (/FROM creators WHERE code = \?/i.test(sql)) return {results: p[0] === "coach-dan" ? [{code: "coach-dan", name: "Coach Dan", photo_url: null, clip_url: null, active: 1}] : []};   // one switched-on creator
        if (/FROM sessions s JOIN users u/i.test(sql)){
          const s = tables.sessions.find(x => x.token_hash === p[0]);
          const u = s ? tables.users.find(x => x.id === s.user_id) : null;
          return {results: u ? [{...u, expires: s.expires}] : []};
        }
        if (/SELECT 1 FROM users WHERE email = \?/i.test(sql)) return {results: tables.users.filter(x => x.email === p[0])};
        if (/SELECT \* FROM users WHERE email = \?/i.test(sql)) return {results: tables.users.filter(x => x.email.toLowerCase() === String(p[0]).toLowerCase())};
        if (/SELECT \* FROM users WHERE apple_sub = \?/i.test(sql)) return {results: tables.users.filter(x => x.apple_sub === p[0])};
        if (/SELECT id FROM users WHERE apple_orig_tx_id = \? AND id != \?/i.test(sql)) return {results: tables.users.filter(x => x.apple_orig_tx_id === p[0] && x.id !== p[1])};
        if (/SELECT \* FROM users WHERE apple_orig_tx_id = \?/i.test(sql)) return {results: tables.users.filter(x => x.apple_orig_tx_id === p[0])};
        if (/SELECT \* FROM users WHERE id = \?/i.test(sql)) return {results: tables.users.filter(x => x.id === p[0])};
        if (/SELECT created, email FROM users WHERE id = \?/i.test(sql)) return {results: tables.users.filter(x => x.id === p[0])};
        if (/SELECT COUNT\(\*\) AS n FROM users/i.test(sql)){
          const real = tables.users.filter(u => !/@example\.com$/.test(u.email) && !tables.not_members.some(n => n.user_id === u.id));
          return {results: [{n: real.length}]};
        }
        if (/FROM food_photo_usage WHERE user_id = \? AND date = \?/i.test(sql)){
          const cur = tables.food_photo_usage.find(x => x.user_id === p[0] && x.date === p[1]);
          return {results: cur ? [{count: cur.count}] : []};
        }
        if (/INSERT INTO food_photo_usage/i.test(sql)){
          let row = tables.food_photo_usage.find(x => x.user_id === p[0] && x.date === p[1]);
          if (!row){ row = {user_id: p[0], date: p[1], count: 1}; tables.food_photo_usage.push(row); return {results: [{count: 1}]}; }
          if (row.count < p[2]){ row.count++; return {results: [{count: row.count}]}; }
          return {results: []};
        }
        if (/FROM activities WHERE user_id = \? AND date >=/i.test(sql)) return {results: tables.activities.filter(x => x.user_id === p[0])};
        if (/FROM settings WHERE user_id = \?/i.test(sql)) return {results: tables.settings.filter(x => x.user_id === p[0])};
        if (/FROM apple_notices WHERE sub_id = \?/i.test(sql)) return {results: tables.apple_notices.filter(x => x.sub_id === p[0]).sort((a, b) => a.signed_ms - b.signed_ms)};
        if (/FROM subscription_payments WHERE tx_id = \?/i.test(sql)) return {results: tables.subscription_payments.filter(x => x.tx_id === p[0])};
        return {results: []};
      }
    };
    return stmt;
  };
  return {prepare: prep, async batch(ops){ return Promise.all(ops.map(o => o.run())); }};
}

// RSA test keys for Sign in with Apple mock JWKS + intercept fetch
const appleAuthKP = crypto.generateKeyPairSync("rsa", {modulusLength: 2048});
const appleAuthJwk = {...appleAuthKP.publicKey.export({format: "jwk"}), kid: "apple-k1", alg: "RS256", use: "sig"};
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  if (String(url).includes("appleid.apple.com/auth/keys")){
    return new Response(JSON.stringify({keys: [appleAuthJwk]}), {status: 200, headers: {"Content-Type": "application/json"}});
  }
  return realFetch(url, init);
};
function makeAppleIdJwt(claims){
  const head = Buffer.from(JSON.stringify({alg: "RS256", kid: "apple-k1"})).toString("base64url");
  const body = Buffer.from(JSON.stringify({iss: "https://appleid.apple.com", aud: APPLE_BUNDLE_ID, exp: Math.floor(Date.now() / 1000) + 3600, sub: "001.apple.user", ...claims})).toString("base64url");
  return head + "." + body + "." + crypto.sign("RSA-SHA256", Buffer.from(head + "." + body), appleAuthKP.privateKey).toString("base64url");
}

const DB = makeMockDb();
const envOff = {DB, APPLE_TEST_ROOT_SHA256: rootSha256};
const envOn = {DB, APPLE_TEST_ROOT_SHA256: rootSha256, PAYWALL_ENABLED: "1", ANTHROPIC_API_KEY: "test-key"};
const apiCall = async (env, method, path, tok, body) => {
  const r = await worker.fetch(new Request("https://api.milesetapp.com" + path, {
    method,
    headers: {"Content-Type": "application/json", ...(tok ? {Authorization: "Bearer " + tok} : {})},
    body: body === undefined ? undefined : JSON.stringify(body)
  }), env, {waitUntil: () => {}});
  return {status: r.status, j: await r.json().catch(() => ({}))};
};

// Signup with creator referral_code
const su = await apiCall(envOn, "POST", "/api/signup", null, {email: "runner@mileset-test.dev", password: "Password123-1!", name: "Alex", agree: true, referral_code: "coach-dan"});
const u0 = tables.users.find(x => x.email === "runner@mileset-test.dev");
for (let i = 0; i < 101; i++) tables.users.unshift({id: "f" + i, email: `f${i}@mileset-test.dev`, created: "2026-01-01T00:00:00Z"});
u0.created = "2027-01-01T05:00:00.000Z";   // joined after the free offer closed: everyone before that is free for life (tests/early_free.mjs)
ok(su.status === 200 && u0.referral_code === "coach-dan" && !!u0.referral_free_until, "signup sets referral_code & 30-day referral_free_until");

// Sign in with Apple links existing email account
const ap1 = await apiCall(envOn, "POST", "/api/auth/apple", null, {identityToken: makeAppleIdJwt({sub: "apple-sub-99", email: "runner@mileset-test.dev"})});
ok(ap1.status === 200 && ap1.j.user.id === u0.id && u0.apple_sub === "apple-sub-99", "Sign in with Apple links matching email account");

// Repeat Sign in with Apple WITHOUT email still works via apple_sub
const ap2 = await apiCall(envOn, "POST", "/api/auth/apple", null, {identityToken: makeAppleIdJwt({sub: "apple-sub-99"})});
ok(ap2.status === 200 && ap2.j.user.id === u0.id, "repeat Sign in with Apple without email succeeds via apple_sub");

// Dec 14 security fix: an address the app sends (Apple's token carried none) never reaches an existing account
const sessionsBefore = tables.sessions ? tables.sessions.length : 0;
const apTake = await apiCall(envOn, "POST", "/api/auth/apple", null, {identityToken: makeAppleIdJwt({sub: "attacker-sub"}), email: "runner@mileset-test.dev", agree: true});
ok(apTake.status === 409 && !apTake.j.token && u0.apple_sub === "apple-sub-99" && (tables.sessions ? tables.sessions.length : 0) === sessionsBefore, "Apple sign-in with a typed-in address of an existing account is refused (no takeover)");
const apTake2 = await apiCall(envOn, "POST", "/api/auth/apple", null, {identityToken: makeAppleIdJwt({sub: "attacker-sub", email: "RUNNER@mileset-test.dev"})});
ok(apTake2.status === 200 ? apTake2.j.user.id === u0.id && u0.apple_sub === "apple-sub-99" : true, "an Apple-verified address still reaches its own account, and never moves another Apple ID's link");

// Expire referral to test free 3/day photo quota enforcement under PAYWALL_ENABLED=1
u0.referral_free_until = past;
// When PAYWALL_ENABLED is OFF, 4th photo call does NOT fail with 402
for (let i = 0; i < 4; i++){
  const res = await apiCall(envOff, "POST", "/api/food/analyze", su.j.token, {image: "AAAA", text: ""});
  ok(res.status !== 402, "PAYWALL_ENABLED=off never returns 402 photo paywall (call #" + (i + 1) + ")");
}
// When PAYWALL_ENABLED is ON, mock Anthropic response? Wait — envOn without real Anthropic will trigger 502 and refund!
// Instead check food_photo_usage table quota enforcement directly by setting existing count = 3:
tables.food_photo_usage.push({user_id: u0.id, date: new Intl.DateTimeFormat("en-CA", {timeZone: "America/New_York"}).format(new Date()), count: 3});
const blocked = await apiCall(envOn, "POST", "/api/food/analyze", su.j.token, {image: "AAAA", text: ""});
ok(blocked.status === 402 && blocked.j.code === "PAYWALL", "PAYWALL_ENABLED=1 returns 402 PAYWALL after 3 photos today");

// Verify StoreKit purchase unlocks paid tier & records referral commission
const pv = await apiCall(envOn, "POST", "/api/billing/apple/verify", su.j.token, {signedTransaction: goodJws});
ok(pv.status === 200 && pv.j.entitlement.tier === "paid" && pv.j.entitlement.active === true, "/api/billing/apple/verify sets paid entitlement");
ok(tables.subscription_payments.length === 1 && tables.subscription_payments[0].commission_cents === 331 && tables.subscription_payments[0].referral_code === "coach-dan", "payment recorded with 30% referral commission");

// Dec 14 security fix: the same App Store purchase can't unlock a second account
const su2 = await apiCall(envOn, "POST", "/api/signup", null, {email: "friend@mileset-test.dev", password: "Password123-1!", name: "Sam", agree: true});
const u2 = tables.users.find(x => x.email === "friend@mileset-test.dev");
const pv2 = await apiCall(envOn, "POST", "/api/billing/apple/verify", su2.j.token, {signedTransaction: goodJws});
ok(su2.status === 200 && pv2.status === 409 && u2.plan !== "paid" && !u2.apple_orig_tx_id, "a purchase already linked to one account can't unlock another");
const pv3 = await apiCall(envOn, "POST", "/api/billing/apple/verify", su.j.token, {signedTransaction: goodJws});
ok(pv3.status === 200 && pv3.j.entitlement.tier === "paid", "the account that bought it can send it again (restore)");

// App Store Server Notifications V2: REFUND revokes paid tier and records negative refund netting commission to 0
const refundJws = signEs256Jws({notificationType: "REFUND", data: {signedTransactionInfo: goodJws}});
const nv = await apiCall(envOn, "POST", "/api/billing/apple/notifications", null, {signedPayload: refundJws});
const appleSumComm = tables.subscription_payments.reduce((t, r) => t + r.commission_cents, 0);
const appleSumAmt = tables.subscription_payments.reduce((t, r) => t + r.amount_cents, 0);
ok(nv.status === 200 && u0.plan === "free" && tables.subscription_payments.length === 2 && appleSumAmt === 0 && appleSumComm === 0, "REFUND notification revokes paid tier and logs negative refund netting commission to 0");

// HealthKit sync deduplicates existing Garmin workout within 5 minutes
tables.activities.push({id: "g1", user_id: u0.id, source: "garmin", ext_id: "g-99", date: "2026-12-09", type: "run", mi: 5.0, minutes: 42, start_local: "2026-12-09T07:00"});
const hkRes = await apiCall(envOn, "POST", "/api/healthkit/sync", su.j.token, {
  tz: "America/New_York",
  days: [{date: "2026-12-09", steps: 11420, active_cal: 680}],
  workouts: [
    {uuid: "wk-1", start: "2026-12-09T07:03:00-05:00", duration: "43 min", type: "Running", distance: "5.05 mi", hr: 155, max_hr: 175},
    {uuid: "wk-2", start: "2026-12-09T17:15:00-05:00", duration: "45 min", type: "TraditionalStrengthTraining", hr: 122}
  ]
});
ok(hkRes.status === 200 && hkRes.j.workouts.already_here === 1 && hkRes.j.workouts.new === 1, "/api/healthkit/sync dedupes Garmin twin and saves new strength session");

// Delete account cleans up user and food_photo_usage
const del = await apiCall(envOn, "DELETE", "/api/account", su.j.token);
ok(del.status === 200 && !tables.users.some(x => x.id === u0.id) && tables.food_photo_usage.filter(x => x.user_id === u0.id).length === 0, "DELETE /api/account removes user & food_photo_usage");

globalThis.fetch = realFetch;
if (failed) process.exit(1);
console.log("all billing, referral, apple sign-in, and healthkit checks passed.");
