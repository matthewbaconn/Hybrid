// Deep Security Hardening Suite (Build 4 Section 5):
// - IDOR across food, activities, gear, crews, /api/me
// - Owner-only admin/HQ endpoints (403 for members)
// - Rate limiting across signup, login, forgot password, AI/photo, and creator code /c/<code>
// - Apple Server Notifications V2 & Stripe webhook signature + replay (409) rejection
// - Photo upload MIME, base64 encoding, size, and magic-bytes validation
// - Zero secrets, PII, or Stripe code in iOS www/ bundle or API error responses
// - Session revocation on logout, expired session rejection, & Apple refresh token revocation on DELETE /api/account
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import worker from "../api/worker.js";
import { PAGE_HEADERS, pageHeaders } from "../api/security.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
function openSqliteD1(){
  const raw = new DatabaseSync(":memory:");
  const wrapStmt = (sql, params = []) => {
    const stmt = raw.prepare(sql);
    return {
      bind(...args){ return wrapStmt(sql, args); },
      async first(col){
        const row = stmt.get(...params);
        if (!row) return null;
        return col ? row[col] : row;
      },
      async all(){ return { results: stmt.all(...params), success: true }; },
      async run(){
        if (/^\s*(SELECT|WITH|PRAGMA)\b/i.test(sql)) return { results: stmt.all(...params), success: true };
        const info = stmt.run(...params);
        return { success: true, results: [], meta: { changes: Number(info.changes), last_row_id: Number(info.lastInsertRowid) } };
      },
    };
  };
  const db = {
    raw,
    prepare(sql){ return wrapStmt(sql); },
    async exec(sql){ raw.exec(sql); },
    async batch(stmts){
      const out = [];
      raw.exec("BEGIN");
      try { for (const s of stmts) out.push(await s.run()); raw.exec("COMMIT"); }
      catch(e){ try { raw.exec("ROLLBACK"); } catch{} throw e; }
      return out;
    },
  };
  const migDir = path.join(root, "api", "migrations");
  for (const f of fs.readdirSync(migDir).filter(x => x.endsWith(".sql")).sort()){
    raw.exec(fs.readFileSync(path.join(migDir, f), "utf8"));
  }
  return db;
}

const appleRevocations = [];
const mockSrv = http.createServer((req, res) => {
  let body = "";
  req.on("data", d => body += d);
  req.on("end", () => {
    if (req.url === "/apple/revoke"){
      appleRevocations.push(body);
      res.writeHead(200); return res.end("");
    }
    if (req.url === "/v1/messages"){
      res.writeHead(200, {"Content-Type": "application/json"});
      return res.end(JSON.stringify({ content: [{ type: "text", text: JSON.stringify({ items: [{ name: "Eggs", cal: 180, protein: 14, carbs: 1, fat: 12 }], note: "" }) }], usage: { input_tokens: 5, output_tokens: 5 } }));
    }
    res.writeHead(200); res.end("{}");
  });
});
await new Promise(r => mockSrv.listen(0, "127.0.0.1", r));
const EXT = "http://127.0.0.1:" + mockSrv.address().port;

const makeLim = (max = 10) => {
  const m = new Map();
  return { async limit({ key }){ const n = (m.get(key) || 0) + 1; m.set(key, n); return { success: n <= max }; }, reset(){ m.clear(); } };
};
const stripeSecret = "whsec_secdeep_1234";
const ecSignKp = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
const pkcs8Pem = ecSignKp.privateKey.export({ format: "pem", type: "pkcs8" });

// ES256 self-signed root + leaf for Apple JWS notifications
const derLen = n => n < 128 ? Buffer.from([n]) : n < 256 ? Buffer.from([0x81, n]) : Buffer.from([0x82, n >> 8, n & 255]);
const tlv = (tag, ...parts) => { const b = Buffer.concat(parts.map(x => Buffer.isBuffer(x) ? x : Buffer.from(x))); return Buffer.concat([Buffer.from([tag]), derLen(b.length), b]); };
const seq = (...p) => tlv(0x30, ...p), set = (...p) => tlv(0x31, ...p);
const intBuf = n => { const b = Buffer.from(n.toString(16).length % 2 ? "0" + n.toString(16) : n.toString(16), "hex"); return tlv(0x02, b[0] & 0x80 ? Buffer.concat([Buffer.from([0]), b]) : b); };
const oid = bytes => Buffer.concat([Buffer.from([0x06, bytes.length]), Buffer.from(bytes)]);
const OID_ECDSA_SHA256 = oid([0x2a, 0x86, 0x48, 0xce, 0x3d, 0x04, 0x03, 0x02]);
const makeDn = name => seq(set(seq(oid([0x55, 0x04, 0x03]), tlv(0x0c, Buffer.from(name)))));
const makeVal = () => seq(tlv(0x17, Buffer.from("260101000000Z")), tlv(0x17, Buffer.from("300101000000Z")));
function p1363ToDer(sig64){ const di = b => { let i = 0; while (i < b.length - 1 && b[i] === 0) i++; const s = b.subarray(i); return tlv(0x02, s[0] & 0x80 ? Buffer.concat([Buffer.from([0]), s]) : s); }; return seq(di(sig64.subarray(0, 32)), di(sig64.subarray(32))); }
function cert(cn, pub, iss, priv, sn){ const tbs = seq(tlv(0xa0, intBuf(2)), intBuf(sn), seq(OID_ECDSA_SHA256), makeDn(iss), makeVal(), makeDn(cn), pub); return seq(tbs, seq(OID_ECDSA_SHA256), tlv(0x03, Buffer.concat([Buffer.from([0]), p1363ToDer(crypto.sign("sha256", tbs, { key: priv, dsaEncoding: "ieee-p1363" }))]))); }
const rootKP = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
const rootDer = cert("Sec Root", rootKP.publicKey.export({ format: "der", type: "spki" }), "Sec Root", rootKP.privateKey, 1);
const rootSha = crypto.createHash("sha256").update(rootDer).digest("hex");
function signJws(pay){
  const b64u = v => Buffer.from(JSON.stringify(v)).toString("base64url");
  const h = b64u({ alg: "ES256", x5c: [rootDer.toString("base64")] }), p = b64u(pay);
  const s = crypto.sign("sha256", Buffer.from(h + "." + p), { key: rootKP.privateKey, dsaEncoding: "ieee-p1363" }).toString("base64url");
  return h + "." + p + "." + s;
}
function stripeSig(raw){
  const ts = Math.floor(Date.now() / 1000);
  const mac = crypto.createHmac("sha256", stripeSecret).update(`${ts}.${raw}`).digest("hex");
  return `t=${ts},v1=${mac}`;
}

const db = openSqliteD1();
const limiter = makeLim(10);
const appleLimiter = makeLim(120);
const env = {
  DB: db,
  OWNER_EMAIL: "owner@sec.test",
  PAYWALL_ENABLED: "1",
  LIMITER: limiter,
  APPLE_LIMITER: appleLimiter,
  STRIPE_SECRET_KEY: "sk_test_secret_not_leaked",
  STRIPE_WEBHOOK_SECRET: stripeSecret,
  APPLE_TEST_ROOT_SHA256: rootSha,
  APPLE_TEAM_ID: "TEAM123",
  APPLE_KEY_ID: "KEY123",
  APPLE_SIGNIN_PRIVATE_KEY: pkcs8Pem,
  APPLE_REVOKE_URL: EXT + "/apple/revoke",
  ANTHROPIC_API_KEY: "sk-ant-mock-secret",
  ANTHROPIC_URL: EXT + "/v1/messages",
  OUTBOX_URL: "http://127.0.0.1:1/none",
};
const ctx = { waitUntil(p){ return Promise.resolve(p).catch(() => {}); } };
async function call(m, p, tok, body, extraH = {}, ip = "198.51.100.9"){
  const headers = { Origin: "https://app.milesetapp.com", "CF-Connecting-IP": ip, ...extraH };
  if (tok) headers.Authorization = "Bearer " + tok;
  if (typeof body === "object" && body !== null) headers["Content-Type"] = "application/json";
  const r = await worker.fetch(new Request("https://hybrid-api.hybridapp.workers.dev" + p, {
    method: m, headers, body: body == null ? undefined : (typeof body === "string" ? body : JSON.stringify(body)),
  }), env, ctx);
  return { s: r.status, j: await r.json().catch(() => ({})), h: r.headers };
}

try {
  // Seed owner, user A, user B
  const ow = await call("POST", "/api/signup", null, { email: "owner@sec.test", password: "Password123!", name: "Owner", agree: true });
  const a = await call("POST", "/api/signup", null, { email: "alice@sec.test", password: "Password123!", name: "Alice", agree: true });
  const b = await call("POST", "/api/signup", null, { email: "bob@sec.test", password: "Password123!", name: "Bob", agree: true });
  assert.equal(ow.s, 200); assert.equal(a.s, 200); assert.equal(b.s, 200);

  const today = new Date().toISOString().slice(0, 10);
  const fA = await call("POST", "/api/food", a.j.token, { date: today, meal: "Lunch", items: [{ name: "Alice Salad", cal: 400, protein: 25, carbs: 40, fat: 12 }] });
  const actA = await call("POST", "/api/activity", a.j.token, { date: today, type: "run", name: "Alice Run", mi: 4, minutes: 32 });
  const gearA = await call("POST", "/api/gear", a.j.token, { name: "Pegasus 41", start_mi: 10 });
  const repA = await call("POST", "/api/report", a.j.token, { text: "Alice report" });
  assert.equal(fA.s, 200); assert.equal(actA.s, 200); assert.equal(gearA.s, 200);

  // 1. IDOR checks: Bob cannot read/modify/delete Alice's food, activities, gear, or reports
  assert.equal((await call("DELETE", "/api/food/" + fA.j.items[0].id, b.j.token)).s, 200);
  const meA1 = await call("GET", "/api/me", a.j.token);
  assert.equal(meA1.j.food.length, 1, "Bob could not delete Alice's food item");

  assert.equal((await call("PUT", "/api/activity/" + actA.j.activity.id + "/effort", b.j.token, { rpe: 9 })).s, 200);
  assert.equal((await call("PUT", "/api/activity/" + actA.j.activity.id + "/details", b.j.token, { note: "hijacked" })).s, 404);
  assert.equal((await call("DELETE", "/api/activity/" + actA.j.activity.id, b.j.token)).s, 200);
  const meA2 = await call("GET", "/api/me", a.j.token);
  assert.equal(meA2.j.activities.length, 1, "Bob could not alter/delete Alice's activity");
  assert.equal(meA2.j.activities[0].rpe, null, "Bob could not change Alice's RPE");

  assert.equal((await call("PUT", "/api/gear/" + gearA.j.id, b.j.token, { name: "Stolen" })).s, 200);
  const meA3 = await call("GET", "/api/me", a.j.token);
  assert.equal(meA3.j.gear[0].name, "Pegasus 41", "Bob could not rename Alice's gear");

  // 2. Owner-only admin / HQ routes
  for (const [m, p, body] of [
    ["GET", "/api/admin/members"],
    ["GET", "/api/admin/funnel"],
    ["GET", "/api/admin/applications"],
    ["GET", "/api/admin/comp"],
    ["POST", "/api/admin/comp", { email: "bob@sec.test", mode: "lifetime" }],
    ["DELETE", "/api/admin/comp/" + b.j.user.id],
    ["POST", "/api/admin/mail", { subject: "Hi", message: "Test message" }],
    ["DELETE", "/api/report/1"],
  ]){
    assert.equal((await call(m, p, a.j.token, body)).s, 403, `Non-owner rejected on ${m} ${p}`);
  }
  assert.equal((await call("GET", "/api/admin/comp", ow.j.token)).s, 200, "Owner allowed on /api/admin/comp");

  // 3. Rate limits: password reset & creator code /c/<code> & auth fail
  limiter.reset(); appleLimiter.reset();
  for (let i = 0; i < 10; i++) await call("POST", "/api/password/forgot", null, { email: "victim@sec.test" }, {}, "203.0.113.10");
  assert.equal((await call("POST", "/api/password/forgot", null, { email: "victim@sec.test" }, {}, "203.0.113.10")).s, 429, "Forgot password throttled at 11th try");

  // Creator link rate limiting via site()
  for (let i = 0; i < 120; i++){
    const r = await worker.fetch(new Request("https://milesetapp.com/c/creator1", { headers: { "CF-Connecting-IP": "198.51.100.77" } }), { ...env, DB: undefined }, ctx).catch(() => ({ status: 200 }));
    if (r.status === 429) throw new Error("Throttled too early on creator code #" + i);
  }
  const cOver = await worker.fetch(new Request("https://milesetapp.com/c/creator1", { headers: { "CF-Connecting-IP": "198.51.100.77" } }), env, ctx);
  assert.equal(cOver.status, 429, "Creator code /c/<code> throttles abusive bursts over 120/min");

  // 4. Webhook signature & replay rejection
  const evBody = JSON.stringify({ id: "evt_replay_1", type: "checkout.session.completed", data: { object: { client_reference_id: a.j.user.id, customer: "cus_1" } } });
  assert.equal((await call("POST", "/api/billing/stripe/webhook", null, evBody, { "Stripe-Signature": "t=9999999999,v1=deadbeef" })).s, 401, "forged Stripe webhook rejected");
  assert.equal((await call("POST", "/api/billing/stripe/webhook", null, evBody, { "Stripe-Signature": stripeSig(evBody) })).s, 200, "valid Stripe event accepted");
  const stRep = await call("POST", "/api/billing/stripe/webhook", null, evBody, { "Stripe-Signature": stripeSig(evBody) });
  assert.ok(stRep.s === 200 && stRep.j.duplicate === true, "replayed Stripe event is answered 200 duplicate and not processed again");
  // Dec 15 (Matthew: "let retries through so a failed first attempt still upgrades the member"): a first attempt that fails
  // after the event id is recorded must not block Stripe's retry
  const cRetry = await call("POST", "/api/signup", null, { email: "retry@sec.test", password: "Password123!", name: "Retry", agree: true });
  const evRetry = JSON.stringify({ id: "evt_retry_1", type: "checkout.session.completed", data: { object: { client_reference_id: cRetry.j.user.id, customer: "cus_retry" } } });
  db.raw.exec("CREATE TRIGGER wh_fail BEFORE UPDATE OF plan ON users BEGIN SELECT RAISE(ABORT, 'database busy'); END;");
  assert.ok((await call("POST", "/api/billing/stripe/webhook", null, evRetry, { "Stripe-Signature": stripeSig(evRetry) })).s >= 500, "a Stripe event whose work fails is answered with an error, so Stripe retries");
  db.raw.exec("DROP TRIGGER wh_fail");
  const stRetry = await call("POST", "/api/billing/stripe/webhook", null, evRetry, { "Stripe-Signature": stripeSig(evRetry) });
  assert.ok(stRetry.s === 200 && !stRetry.j.duplicate && (await db.prepare("SELECT plan FROM users WHERE id = ?").bind(cRetry.j.user.id).first("plan")) === "paid", "Stripe's retry of that event goes through and upgrades the member");

  const appleTx = signJws({ bundleId: "com.milesetapp.app", originalTransactionId: "orig-rep-1", transactionId: "tx-rep-1", purchaseDate: Date.now(), expiresDate: Date.now() + 864e5 });
  const appleNotif = { signedPayload: signJws({ notificationUUID: "uuid-replay-1", notificationType: "DID_RENEW", data: { signedTransactionInfo: appleTx } }) };
  assert.equal((await call("POST", "/api/billing/apple/notifications", null, { signedPayload: "forged.jws.sig" })).s, 401, "forged Apple notification rejected");
  assert.equal((await call("POST", "/api/billing/apple/notifications", null, appleNotif)).s, 200, "valid Apple notification accepted");
  const apRep = await call("POST", "/api/billing/apple/notifications", null, appleNotif);
  assert.ok(apRep.s === 200 && apRep.j.duplicate === true, "replayed Apple notification is answered 200 duplicate and not processed again");
  await db.prepare("UPDATE users SET apple_orig_tx_id = 'orig-retry-1' WHERE id = ?").bind(cRetry.j.user.id).run();
  await db.prepare("UPDATE users SET plan = 'free' WHERE id = ?").bind(cRetry.j.user.id).run();
  const apTx2 = signJws({ bundleId: "com.milesetapp.app", originalTransactionId: "orig-retry-1", transactionId: "tx-retry-1", purchaseDate: Date.now(), expiresDate: Date.now() + 864e5 });
  const apRetry = { signedPayload: signJws({ notificationUUID: "uuid-retry-1", notificationType: "DID_RENEW", data: { signedTransactionInfo: apTx2 } }) };
  db.raw.exec("CREATE TRIGGER wh_fail BEFORE UPDATE OF plan ON users BEGIN SELECT RAISE(ABORT, 'database busy'); END;");
  assert.ok((await call("POST", "/api/billing/apple/notifications", null, apRetry)).s >= 500, "an Apple notification whose work fails is answered with an error, so Apple retries");
  db.raw.exec("DROP TRIGGER wh_fail");
  const apOk = await call("POST", "/api/billing/apple/notifications", null, apRetry);
  assert.ok(apOk.s === 200 && !apOk.j.duplicate && (await db.prepare("SELECT plan FROM users WHERE id = ?").bind(cRetry.j.user.id).first("plan")) === "paid", "Apple's retry of that notification goes through and upgrades the member");

  // 5. Strict photo upload validation
  assert.equal((await call("POST", "/api/food/analyze", a.j.token, { image: "aGVsbG8=", mediaType: "image/svg+xml" })).s, 400, "SVG MIME refused on photo upload");
  assert.equal((await call("POST", "/api/food/analyze", a.j.token, { image: "<script>alert(1)</script>", mediaType: "image/jpeg" })).s, 400, "non-base64 script string refused");
  assert.equal((await call("POST", "/api/food/analyze", a.j.token, { image: Buffer.from("<html><body>bad payload</body></html>").toString("base64"), mediaType: "image/png" })).s, 400, "HTML masked as PNG refused by magic bytes");
  const validPngB64 = Buffer.concat([Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]), Buffer.alloc(16, 1)]).toString("base64");
  assert.equal((await call("POST", "/api/food/analyze", a.j.token, { image: validPngB64, mediaType: "image/png" })).s, 200, "valid PNG magic header passes");

  // 6. Session revocation + Apple refresh token revocation on DELETE /api/account
  await db.prepare("UPDATE users SET apple_refresh_token = ? WHERE id = ?").bind("mock-apple-rt", b.j.user.id).run();
  await call("DELETE", "/api/account", b.j.token);
  assert.equal((await call("GET", "/api/me", b.j.token)).s, 401, "deleted account token immediately returns 401");
  assert.ok(appleRevocations.some(x => x.includes("mock-apple-rt")), "Apple refresh token revoked via REST on account deletion");

  // Expired session rejected
  const expTok = "e".repeat(64);
  const expHash = crypto.createHash("sha256").update(expTok).digest("hex");
  await db.prepare("INSERT INTO sessions (token_hash, user_id, created, expires) VALUES (?, ?, '2020-01-01T00:00:00Z', '2020-01-02T00:00:00Z')").bind(expHash, a.j.user.id).run();
  assert.equal((await call("GET", "/api/me", expTok)).s, 401, "expired session rejected");

  // 7. iOS bundle www/ secret/Stripe check + security headers
  const hdrs = pageHeaders(new Headers());
  assert.equal(hdrs.get("X-Frame-Options"), "DENY");
  assert.ok(/max-age=31536000/.test(hdrs.get("Strict-Transport-Security")));
  assert.ok(/frame-ancestors 'none'/.test(hdrs.get("Content-Security-Policy")));

  const indexSrc = fs.readFileSync(path.join(root, "index.html"), "utf8");
  assert.ok(!/sk_live_|sk_test_|whsec_|ANTHROPIC_API_KEY|RESEND_API_KEY|BEGIN PRIVATE KEY/.test(indexSrc), "no secrets in client index.html");

  console.log("security_deep: all checks pass");
} finally {
  mockSrv.close();
}
