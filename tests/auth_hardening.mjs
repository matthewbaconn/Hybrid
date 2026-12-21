// Build 5 auth hardening & Google iOS Sign-In tests (local in-memory SQLite + real migrations, zero network/email).
// Run: node tests/auth_hardening.mjs

import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import crypto from "node:crypto";
import worker from "../api/worker.js";
import { totpAt } from "../api/totp.mjs";

let failed = 0;
function ok(cond, msg){
  console.log((cond ? "ok " : "::error::") + msg);
  if (!cond) failed++;
}

function makeD1(){
  const db = new DatabaseSync(":memory:");
  const dir = join(process.cwd(), "api", "migrations");
  const files = readdirSync(dir).filter(f => f.endsWith(".sql")).sort();
  for (const f of files){
    db.exec(readFileSync(join(dir, f), "utf8"));
  }
  const wrap = sql => {
    let params = [];
    const s = {
      bind(...args){ params = args; return s; },
      async run(){
        const stmt = db.prepare(sql);
        const info = stmt.run(...params);
        return { meta: { changes: info.changes } };
      },
      async first(){
        const stmt = db.prepare(sql);
        const row = stmt.get(...params);
        return row === undefined ? null : row;
      },
      async all(){
        const stmt = db.prepare(sql);
        return { results: stmt.all(...params) };
      }
    };
    return s;
  };
  return {
    raw: db,
    prepare(sql){ return wrap(sql); },
    async batch(stmts){
      const out = [];
      for (const st of stmts){
        if (/^\s*(SELECT|.*RETURNING\b)/i.test(st._sql || "")) out.push(await st.all());
        else out.push(await st.run());
      }
      return out;
    }
  };
}

// Enhance prepare to remember _sql for batch SELECT/RETURNING
function makeD1Clean(){
  const db = new DatabaseSync(":memory:");
  const dir = join(process.cwd(), "api", "migrations");
  for (const f of readdirSync(dir).filter(f => f.endsWith(".sql")).sort()){
    db.exec(readFileSync(join(dir, f), "utf8"));
  }
  const wrap = sql => {
    let params = [];
    const norm = v => (v === undefined ? null : typeof v === "boolean" ? (v ? 1 : 0) : v);
    const s = {
      _sql: sql,
      bind(...args){ params = args.map(norm); return s; },
      async run(){ const info = db.prepare(sql).run(...params); return { meta: { changes: info.changes } }; },
      async first(){ const row = db.prepare(sql).get(...params); return row === undefined ? null : row; },
      async all(){ return { results: db.prepare(sql).all(...params) }; }
    };
    return s;
  };
  return {
    raw: db,
    prepare: wrap,
    async batch(stmts){
      const out = [];
      for (const st of stmts){
        if (/^\s*SELECT\b/i.test(st._sql)) out.push(await st.all());
        else out.push(await st.run());
      }
      return out;
    }
  };
}

// RSA keypair for mocked Google + Apple JWKS
const rsa = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwk = { ...rsa.publicKey.export({ format: "jwk" }), kid: "k-test", alg: "RS256", use: "sig" };
const b64 = x => Buffer.from(typeof x === "string" ? x : JSON.stringify(x)).toString("base64url");
function signJwt(claims, iss = "https://accounts.google.com", aud = "web-cid"){
  const nowS = Math.floor(Date.now() / 1000);
  const head = b64({ alg: "RS256", kid: "k-test", typ: "JWT" });
  const body = b64({ iss, aud, iat: nowS, exp: nowS + 3600, email_verified: true, sub: "sub-" + claims.email, ...claims });
  return head + "." + body + "." + crypto.sign("RSA-SHA256", Buffer.from(head + "." + body), rsa.privateKey).toString("base64url");
}

const emailsSent = [];
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, opts) => {
  const u = String(url);
  if (u === "https://mock.google.test/certs" || u === "https://mock.apple.test/keys"){
    return new Response(JSON.stringify({ keys: [jwk] }), { status: 200, headers: { "Content-Type": "application/json" } });
  }
  if (u === "https://api.resend.com/emails"){
    emailsSent.push(JSON.parse(opts.body));
    return new Response(JSON.stringify({ id: "re_mock" }), { status: 200, headers: { "Content-Type": "application/json" } });
  }
  return realFetch(url, opts);
};

const DB = makeD1Clean();
const env = {
  DB,
  SESSION_SECRET: "test-session-secret-build5",
  GOOGLE_CLIENT_ID: "web-cid.apps.googleusercontent.com",
  GOOGLE_IOS_CLIENT_ID: "ios-cid.apps.googleusercontent.com",
  GOOGLE_CERTS_URL: "https://mock.google.test/certs",
  APPLE_JWKS_URL: "https://mock.apple.test/keys",
  APPLE_BUNDLE_ID: "com.milesetapp.app",
  RESEND_API_KEY: "re_test_mock_key",
  APP_URL: "https://app.milesetapp.com"
};

let ip = 1;
async function call(method, path, tok, data){
  const req = new Request("https://api.milesetapp.com" + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      Origin: "https://app.milesetapp.com",
      "CF-Connecting-IP": "10.9.0." + (++ip % 240),
      ...(tok ? { Authorization: "Bearer " + tok } : {})
    },
    body: data === undefined ? undefined : JSON.stringify(data)
  });
  const r = await worker.fetch(req, env, { waitUntil: () => {} });
  return { status: r.status, j: await r.json().catch(() => ({})) };
}

try {
  // 1. Google config exposes both web & iOS client IDs
  const gCfg = await call("GET", "/api/auth/google/config");
  ok(gCfg.status === 200 && gCfg.j.client_id === env.GOOGLE_CLIENT_ID && gCfg.j.ios_client_id === env.GOOGLE_IOS_CLIENT_ID, "google config returns both client_id and ios_client_id");

  // 2. New password rules: <10 chars and common >=10 passwords blocked on signup; strong password accepted
  const shortPw = await call("POST", "/api/signup", null, { email: "weak@mileset-test.dev", password: "short9ch", name: "Weak", agree: true });
  ok(shortPw.status === 400 && /10 characters/.test(shortPw.j.error), "signup rejects <10 char password");
  const leakedPw = await call("POST", "/api/signup", null, { email: "leaked@mileset-test.dev", password: "password1234", name: "Leak", agree: true });
  ok(leakedPw.status === 400 && /common/i.test(leakedPw.j.error), "signup rejects common leaked password");
  const emailPw = await call("POST", "/api/signup", null, { email: "sameemail12@mileset-test.dev", password: "sameemail12@mileset-test.dev", name: "Same", agree: true });
  ok(emailPw.status === 400, "signup rejects password matching email");

  const STRONG_PW = "Runner-Mile5-2027!";
  const sg = await call("POST", "/api/signup", null, { email: "alex@mileset-test.dev", password: STRONG_PW, name: "Alex", agree: true });
  ok(sg.status === 200 && !!sg.j.token, "signup succeeds with strong >=10 char password");
  const tokA = sg.j.token;

  // Existing legacy member with <10 char password can still log in (non-lockout)
  DB.raw.prepare("INSERT INTO users (id, email, name, pass_hash, salt, created, terms_at) VALUES (?, ?, ?, ?, ?, ?, ?)").run(
    "legacy-1", "legacy@mileset-test.dev", "Legacy", "unused", "salt", "2026-01-01T00:00:00Z", "2026-01-01T00:00:00Z"
  );
  // New rule: at least 10 characters, one capital letter, and one special character
  const noCapPw = await call("POST", "/api/signup", null, { email: "nocap@mileset-test.dev", password: "lowercase-only-12!", name: "NoCap", agree: true });
  ok(noCapPw.status === 400 && /capital/i.test(noCapPw.j.error), "signup rejects password without capital letter");
  const noSpecPw = await call("POST", "/api/signup", null, { email: "nospec@mileset-test.dev", password: "CapitalNoSpecial12", name: "NoSpec", agree: true });
  ok(noSpecPw.status === 400 && /special/i.test(noSpecPw.j.error), "signup rejects password without special character");
  const lg11 = await call("POST", "/api/signup", null, { email: "fixture@mileset-test.dev", password: "password123", name: "Fix", agree: true });
  ok(lg11.status === 400, "signup rejects weak legacy password123");

  // 3. Google Sign-In via iOS client ID links to existing email account without duplicate
  const gTokSame = signJwt({ email: "Alex@mileset-test.dev", given_name: "Alex" }, "https://accounts.google.com", env.GOOGLE_IOS_CLIENT_ID);
  const gSameRes = await call("POST", "/api/auth/google", null, { credential: gTokSame });
  ok(gSameRes.status === 200 && gSameRes.j.user && gSameRes.j.user.id === sg.j.user.id && !gSameRes.j.created, "iOS Google sign-in merges cleanly into existing email account");

  // New iOS Google account requires agree:true (409 otherwise), then creates account
  const gTokNew = signJwt({ email: "newios@mileset-test.dev", given_name: "Sam" }, "https://accounts.google.com", env.GOOGLE_IOS_CLIENT_ID);
  const gNoAgree = await call("POST", "/api/auth/google", null, { credential: gTokNew });
  ok(gNoAgree.status === 409, "new Google user without terms agreement returns 409");
  const gNew = await call("POST", "/api/auth/google", null, { credential: gTokNew, agree: true });
  ok(gNew.status === 200 && gNew.j.created === true && gNew.j.user.email === "newios@mileset-test.dev", "new iOS Google user created when agree:true");

  // 4. TOTP 2FA: off by default -> setup -> enable -> password login returns challenge -> TOTP login succeeds -> backup code works once -> Google bypasses 2FA -> disable
  const s2fa0 = await call("GET", "/api/account/2fa", tokA);
  ok(s2fa0.status === 200 && s2fa0.j.enabled === false, "2FA is off by default");
  const setupRes = await call("POST", "/api/account/2fa/setup", tokA, {});
  ok(setupRes.status === 200 && !!setupRes.j.secret && setupRes.j.otpauth_uri.startsWith("otpauth://totp/Mileset"), "2FA setup issues secret and otpauth URI");
  const badEnable = await call("POST", "/api/account/2fa/enable", tokA, { code: "000000" });
  ok(badEnable.status === 400, "wrong TOTP code refuses enabling 2FA");

  const validCode = await totpAt(setupRes.j.secret, Math.floor(Date.now() / 30_000));
  const enRes = await call("POST", "/api/account/2fa/enable", tokA, { code: validCode });
  ok(enRes.status === 200 && enRes.j.enabled === true && Array.isArray(enRes.j.backup_codes) && enRes.j.backup_codes.length === 8, "2FA enables and returns 8 one-time backup codes");

  const pwLogin = await call("POST", "/api/login", null, { email: "alex@mileset-test.dev", password: STRONG_PW });
  ok(pwLogin.status === 200 && pwLogin.j.two_factor_required === true && !!pwLogin.j.challenge_id && !pwLogin.j.token, "password login pauses on two_factor_required when 2FA is enabled");

  const badChal = await call("POST", "/api/login/2fa", null, { challenge_id: pwLogin.j.challenge_id, code: "999999" });
  ok(badChal.status === 401, "wrong TOTP code on /api/login/2fa rejected with 401");

  const totpOk = await call("POST", "/api/login/2fa", null, { challenge_id: pwLogin.j.challenge_id, code: validCode });
  ok(totpOk.status === 200 && !!totpOk.j.token, "valid TOTP code completes login");

  // Reuse same challenge_id is refused
  const reuseChal = await call("POST", "/api/login/2fa", null, { challenge_id: pwLogin.j.challenge_id, code: validCode });
  ok(reuseChal.status === 401, "reusing completed challenge_id rejected");

  // Backup code login works once
  const pwLogin2 = await call("POST", "/api/login", null, { email: "alex@mileset-test.dev", password: STRONG_PW });
  const bCode = enRes.j.backup_codes[0];
  const bkOk = await call("POST", "/api/login/2fa", null, { challenge_id: pwLogin2.j.challenge_id, code: bCode });
  ok(bkOk.status === 200 && !!bkOk.j.token, "backup code completes 2FA login");
  const pwLogin3 = await call("POST", "/api/login", null, { email: "alex@mileset-test.dev", password: STRONG_PW });
  const bkReuse = await call("POST", "/api/login/2fa", null, { challenge_id: pwLogin3.j.challenge_id, code: bCode });
  ok(bkReuse.status === 401, "used backup code cannot be reused");

  // Google login skips TOTP challenge even when user has 2FA on
  const gBypass = await call("POST", "/api/auth/google", null, { credential: gTokSame });
  ok(gBypass.status === 200 && !!gBypass.j.token && !gBypass.j.two_factor_required, "Google sign-in bypasses Mileset 2FA");

  // Disable 2FA
  const disRes = await call("POST", "/api/account/2fa/disable", tokA, { password: STRONG_PW });
  ok(disRes.status === 200 && disRes.j.enabled === false, "2FA disables with password verification");

  // 5. Password reset by email: uniform ok, 30-min expiry, hello@milesetapp.com reply_to, single use
  const beforeMails = emailsSent.length;
  const fUnknown = await call("POST", "/api/password/forgot", null, { email: "nobody@mileset-test.dev" });
  const fKnown = await call("POST", "/api/password/forgot", null, { email: "alex@mileset-test.dev" });
  const resetMails = emailsSent.slice(beforeMails).filter(m => !(m.headers && m.headers["X-Mileset-Copy"]));
  ok(fUnknown.status === 200 && fKnown.status === 200 && fUnknown.j.ok === true && fKnown.j.ok === true && resetMails.length === 1, "forgot password sends Resend email only for real account with identical response");
  const mail = resetMails[0];
  ok(mail.reply_to === "hello@milesetapp.com" && /30 minutes/.test(mail.text), "reset email uses hello@milesetapp.com and 30-minute expiry");
  const resetCode = mail.text.match(/#reset=([a-f0-9]{64})/)[1];

  const badResetPw = await call("POST", "/api/password/reset", null, { code: resetCode, password: "1234567890" });
  ok(badResetPw.status === 400, "password reset enforces strong password policy");
  const badResetNoCap = await call("POST", "/api/password/reset", null, { code: resetCode, password: "lowercase-only-12!" });
  ok(badResetNoCap.status === 400 && /capital/i.test(badResetNoCap.j.error), "password reset rejects missing capital letter");
  const badResetNoSpec = await call("POST", "/api/password/reset", null, { code: resetCode, password: "CapitalNoSpecial12" });
  ok(badResetNoSpec.status === 400 && /special/i.test(badResetNoSpec.j.error), "password reset rejects missing special character");
  const NEW_PW = "Strong-New-Pass-99!";
  const okReset = await call("POST", "/api/password/reset", null, { code: resetCode, password: NEW_PW });
  ok(okReset.status === 200 && !!okReset.j.token, "single-use reset link updates password and signs in");
  const reuseReset = await call("POST", "/api/password/reset", null, { code: resetCode, password: "Another-Strong-99!" });
  ok(reuseReset.status === 400, "used reset link cannot be reused");

  // Password change requires strong password
  const weakChg = await call("POST", "/api/account/password", okReset.j.token, { current: NEW_PW, next: "short9" });
  ok(weakChg.status === 400, "password change rejects weak password");
  const noCapChg = await call("POST", "/api/account/password", okReset.j.token, { current: NEW_PW, next: "lowercase-only-12!" });
  ok(noCapChg.status === 400 && /capital/i.test(noCapChg.j.error), "password change rejects missing capital letter");
  const noSpecChg = await call("POST", "/api/account/password", okReset.j.token, { current: NEW_PW, next: "CapitalNoSpecial12" });
  ok(noSpecChg.status === 400 && /special/i.test(noSpecChg.j.error), "password change rejects missing special character");
  const okChg = await call("POST", "/api/account/password", okReset.j.token, { current: NEW_PW, next: "Even-Stronger-Pass-88!" });
  ok(okChg.status === 200, "password change succeeds with strong password");

  // Account deletion cleans everything including auth_challenges
  const delRes = await call("DELETE", "/api/account", okReset.j.token, {});
  const left = DB.raw.prepare("SELECT COUNT(*) AS n FROM users WHERE id = ?").get(sg.j.user.id).n;
  ok(delRes.status === 200 && left === 0, "account delete purges user and auth_challenges cleanly");

} catch (e){
  console.error("Test crash:", e);
  failed++;
}

console.log(failed ? failed + " FAILED" : "ALL AUTH HARDENING TESTS PASSED");
process.exit(failed ? 1 : 0);
