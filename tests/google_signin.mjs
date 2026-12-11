// Sign in with Google, server side (Dec 7, Matthew: "can we also add signing in Apple and google?"). Runs its own local
// API, a throwaway local database and a stand-in for Google's key list, and signs test ID tokens with a test key.
// Checks that
//   - it is off (404, config says null) until GOOGLE_CLIENT_ID is set
//   - a token is only accepted with a good signature from a published key, issuer accounts.google.com, audience = our
//     client ID, not expired, and a verified email; anything else is the same plain 401 and signs no one in
//   - a Google email that matches a member signs into that member (case ignored), with a fresh session
//   - a new email needs the 18+ / terms box (409 without it, nothing made); with it, an account is made with no usable
//     password (email-and-password login with any guess is refused), first name from Google, a source tag kept
//   - the email sign-up and login still work as before (the shared after-sign-up step)
//   cd api && node ../tests/google_signin.mjs
import {spawn, execFileSync} from "node:child_process";
import {mkdtempSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import http from "node:http";
import crypto from "node:crypto";

const PORT = 8797, KEYS = 8798, API = "http://127.0.0.1:" + PORT, CID = "test-client.apps.googleusercontent.com";
let failed = 0;
const ok = (cond, msg) => { console.log((cond ? "ok " : "::error::") + msg); if (!cond) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));

// the stand-in for https://www.googleapis.com/oauth2/v3/certs, with one published key; a second key is never published
const good = crypto.generateKeyPairSync("rsa", {modulusLength: 2048}), rogue = crypto.generateKeyPairSync("rsa", {modulusLength: 2048});
const jwk = {...good.publicKey.export({format: "jwk"}), kid: "k1", alg: "RS256", use: "sig"};
const keySrv = http.createServer((q, r) => { r.writeHead(200, {"Content-Type": "application/json"}); r.end(JSON.stringify({keys: [jwk]})); }).listen(KEYS, "127.0.0.1");
const b64 = x => Buffer.from(typeof x === "string" ? x : JSON.stringify(x)).toString("base64url");
const t = () => Math.floor(Date.now() / 1000);
function idToken(claims, {key = good.privateKey, kid = "k1", alg = "RS256"} = {}){
  const head = b64({alg, kid, typ: "JWT"}), body = b64({iss: "https://accounts.google.com", aud: CID, iat: t(), exp: t() + 3600, email_verified: true, sub: "1" + Math.random(), ...claims});
  return head + "." + body + "." + crypto.sign("RSA-SHA256", Buffer.from(head + "." + body), key).toString("base64url");
}

const dir = mkdtempSync(join(tmpdir(), "gs-"));
const sql = q => JSON.parse(execFileSync("npx", ["wrangler", "d1", "execute", "hybrid", "--local", "--persist-to", dir, "--json", "--command", q], {encoding: "utf8", stdio: ["ignore", "pipe", "ignore"]}))[0].results;
execFileSync("npx", ["wrangler", "d1", "migrations", "apply", "hybrid", "--local", "--persist-to", dir], {stdio: "ignore", env: {...process.env, CI: "1"}});
const devs = [];
const startDev = (port, vars) => { const d = spawn("npx", ["wrangler", "dev", "--port", String(port), "--inspector-port", String(port + 1000), "--local-upstream", "127.0.0.1:" + port, "--persist-to", dir, ...vars.flatMap(v => ["--var", v])], {stdio: "ignore", detached: true}); devs.push(d); return d; };
const stopDev = d => { try { process.kill(-d.pid); } catch(e){} };
const stop = () => { devs.forEach(stopDev); keySrv.close(); rmSync(dir, {recursive: true, force: true}); };
const up = async base => { for (let i = 0; i < 40; i++){ try { if ((await fetch(base + "/api/health")).ok) return true; } catch(e){} await sleep(1500); } return false; };
let ipN = 0;
const callAt = base => async (method, path, tok, data) => { const r = await fetch(base + path, {method, headers: {"Content-Type": "application/json", Origin: "http://localhost:8000", "CF-Connecting-IP": "10.0.1." + (++ipN % 250), ...(tok ? {Authorization: "Bearer " + tok} : {})}, body: data === undefined ? undefined : JSON.stringify(data)});
  return {status: r.status, j: await r.json().catch(() => ({}))}; };

try {
  // 1. off without a client ID
  const off = startDev(PORT + 10, ["GOOGLE_CLIENT_ID:", "GOOGLE_IOS_CLIENT_ID:"]); /* wrangler.toml has the real ID since Dec 7: empty turns it off */ ok(await up("http://127.0.0.1:" + (PORT + 10)), "local API (Google off) is up");
  const offCall = callAt("http://127.0.0.1:" + (PORT + 10));
  const c0 = await offCall("GET", "/api/auth/google/config");
  const g0 = await offCall("POST", "/api/auth/google", null, {credential: idToken({email: "x@mileset-test.dev"})});
  ok(c0.status === 200 && c0.j.client_id === null && g0.status === 404, "off until GOOGLE_CLIENT_ID is set: config says null, sign-in is a 404");
  stopDev(off); await sleep(1500);

  // 2. on
  startDev(PORT, ["GOOGLE_CLIENT_ID:" + CID, "GOOGLE_CERTS_URL:http://127.0.0.1:" + KEYS + "/certs"]); ok(await up(API), "local API (Google on) is up");
  const call = callAt(API), stamp = Date.now();
  const c1 = await call("GET", "/api/auth/google/config");
  ok(c1.status === 200 && c1.j.client_id === CID, "config gives the app the client ID (public)");

  // an existing member, made the normal way
  const emailA = "member" + stamp + "@mileset-test.dev";
  const s = await call("POST", "/api/signup", null, {email: emailA, password: "google-test-pass-1", name: "Mia", agree: true, src: "test-src"});
  ok(s.status === 200 && !!s.j.token, "email sign-up still works (shared after-sign-up step)");
  ok(sql("SELECT src FROM users WHERE email = '" + emailA + "'")[0].src === "test-src", "email sign-up still keeps its source tag");
  ok((await call("POST", "/api/login", null, {email: emailA, password: "google-test-pass-1"})).status === 200, "email login still works");

  // bad tokens: none signs anyone in
  const bad = [
    ["a key Google never published", idToken({email: emailA}, {key: rogue.privateKey})],
    ["a published key id but the wrong key", idToken({email: emailA}, {key: rogue.privateKey, kid: "k1"})],
    ["another app's token (audience)", idToken({email: emailA, aud: "someone-else.apps.googleusercontent.com"})],
    ["the wrong issuer", idToken({email: emailA, iss: "https://evil.example.com"})],
    ["an expired token", idToken({email: emailA, exp: t() - 60})],
    ["an unverified email", idToken({email: emailA, email_verified: false})],
    ["alg none", (() => { const x = idToken({email: emailA}, {alg: "none"}).split("."); return x[0] + "." + x[1] + "."; })()],
    ["a changed email under the old signature", (() => { const x = idToken({email: "someone@mileset-test.dev"}).split("."); return x[0] + "." + b64({iss: "https://accounts.google.com", aud: CID, iat: t(), exp: t() + 3600, email_verified: true, email: emailA}) + "." + x[2]; })()],
    ["garbage", "not-a-token"]];
  for (const [what, cred] of bad){ const r = await call("POST", "/api/auth/google", null, {credential: cred, agree: true});
    ok(r.status === 401 && !r.j.token, "refused: " + what + " (" + r.status + ")"); }

  // existing member signs in with Google (any letter case)
  const before = sql("SELECT COUNT(*) AS n FROM sessions s JOIN users u ON u.id = s.user_id WHERE u.email = '" + emailA + "'")[0].n;
  const g1 = await call("POST", "/api/auth/google", null, {credential: idToken({email: emailA.toUpperCase(), given_name: "Other"})});
  ok(g1.status === 200 && /^[a-f0-9]{64}$/.test(g1.j.token || "") && g1.j.user.email === emailA && !g1.j.created, "a Google email that matches a member signs into that member");
  ok(sql("SELECT COUNT(*) AS n FROM sessions s JOIN users u ON u.id = s.user_id WHERE u.email = '" + emailA + "'")[0].n === before + 1, "with a fresh session");
  ok(((await call("GET", "/api/me", g1.j.token)).j.user || {}).email === emailA, "the Google session works for that member");
  ok(sql("SELECT name FROM users WHERE email = '" + emailA + "'")[0].name === "Mia", "the member's own name is kept");

  // new email: needs the box
  const emailB = "new" + stamp + "@mileset-test.dev";
  const g2 = await call("POST", "/api/auth/google", null, {credential: idToken({email: emailB, given_name: "Noah"})});
  ok(g2.status === 409 && !g2.j.token && sql("SELECT COUNT(*) AS n FROM users WHERE email = '" + emailB + "'")[0].n === 0, "a new Google email without the 18+ / terms box makes nothing (409)");
  const g3 = await call("POST", "/api/auth/google", null, {credential: idToken({email: emailB, given_name: "Noah"}), agree: true, src: "g-test"});
  const rowB = sql("SELECT name, src, terms_at FROM users WHERE email = '" + emailB + "'")[0];
  ok(g3.status === 200 && g3.j.created === true && !!g3.j.token && rowB && rowB.name === "Noah" && rowB.src === "g-test" && !!rowB.terms_at, "with the box: an account is made, first name from Google, terms time and source kept");
  for (const guess of ["", "password", "google-test-pass-1", "undefined", "null"]){
    const r = await call("POST", "/api/login", null, {email: emailB, password: guess});
    ok(r.status === 401 || r.status === 400, "a Google-made account has no usable password: '" + guess + "' is refused");
  }
  const g4 = await call("POST", "/api/auth/google", null, {credential: idToken({email: emailB})});
  ok(g4.status === 200 && !g4.j.created && g4.j.user.email === emailB, "the next Google sign-in goes into the same account (no duplicate)");
  ok(sql("SELECT COUNT(*) AS n FROM users WHERE email = '" + emailB + "'")[0].n === 1, "one account for that email");
} catch(e){ ok(false, "test crashed: " + (e && e.stack || e)); }
finally { stop(); }
console.log(failed ? failed + " failed" : "Google sign-in OK");
process.exit(failed ? 1 : 0);
