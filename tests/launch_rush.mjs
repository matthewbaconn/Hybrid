// Launch day rush (Dec 31, 2026): 40 people joining from one gym's Wi-Fi in the same minute all get in, however they sign up, while
// guessing passwords stays at 10 tries a minute; and an email Resend refuses for being too quick (429) is asked again, never lost and
// never sent twice. Real Worker code, an in-memory database, stand-ins for Google, Apple and Resend. No live data, no real mail.
//   node tests/launch_rush.mjs
import {createSign, generateKeyPairSync} from "node:crypto";
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import os from "node:os";
import {DatabaseSync} from "node:sqlite";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
function d1(db){
  const stmt = (q, args = []) => ({_q: q,
    bind: (...a) => stmt(q, a),
    first: async col => { const r = db.prepare(q).get(...args); return r === undefined ? null : col ? r[col] : {...r}; },
    all: async () => ({results: db.prepare(q).all(...args).map(r => ({...r}))}),
    run: async () => { const r = db.prepare(q).run(...args); return {success: true, meta: {changes: r.changes}}; },
    raw: async () => db.prepare(q).all(...args).map(r => Object.values(r))
  });
  return {prepare: q => stmt(q), batch: async list => Promise.all(list.map(s => /^\s*(SELECT|WITH)/i.test(s._q) ? s.all() : s.run().then(m => ({results: [], ...m})))),
    exec: async q => db.exec(q)};
}
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rush-"));
fs.mkdirSync(path.join(tmp, "api"));
for (const f of fs.readdirSync(path.join(root, "api")).filter(f => /\.(m?js)$/.test(f)))
  fs.writeFileSync(path.join(tmp, "api", f), fs.readFileSync(path.join(root, "api", f), "utf8").replace(/from "@block65\/webcrypto-web-push"/, 'from "./_push_stub.mjs"'));
fs.writeFileSync(path.join(tmp, "api", "_push_stub.mjs"), "export async function buildPushPayload(){ throw new Error('push not in tests'); }\n");
fs.copyFileSync(path.join(root, "plan.js"), path.join(tmp, "plan.js"));
fs.copyFileSync(path.join(root, "units.js"), path.join(tmp, "units.js"));
if (fs.existsSync(path.join(root, "api", "next"))) fs.cpSync(path.join(root, "api", "next"), path.join(tmp, "api", "next"), {recursive: true});
fs.mkdirSync(path.join(tmp, "hq")); fs.copyFileSync(path.join(root, "hq", "srcname.js"), path.join(tmp, "hq", "srcname.js"));   // and ../hq/srcname.js (Dec 22)
const worker = (await import(path.join(tmp, "api", "worker.js"))).default;


const {publicKey, privateKey} = generateKeyPairSync("rsa", {modulusLength: 2048}), KEYS = {keys: [{...publicKey.export({format: "jwk"}), kid: "k", alg: "RS256"}]};
const b64 = x => Buffer.from(JSON.stringify(x)).toString("base64url");
const idToken = (iss, aud, i) => { const s = Math.floor(Date.now() / 1e3), x = b64({alg: "RS256", kid: "k"}) + "." + b64({iss, aud, email: "wifi" + i + "@rush.test", email_verified: true, sub: "s" + i, iat: s, exp: s + 600}); return x + "." + createSign("RSA-SHA256").update(x).sign(privateKey, "base64url"); };
let refuse = 0, name = "rate_limit_exceeded", tries = 0, took = [];
const realFetch = globalThis.fetch, realTimer = globalThis.setTimeout, slept = [];
globalThis.fetch = async (u, o = {}) => { const url = String(u.url || u);
  if (/oauth2\/v3\/certs|auth\/keys/.test(url)) return Response.json(KEYS);
  if (/mail\.test/.test(url)){ tries++; if (refuse-- > 0) return Response.json({name}, {status: 429}); took.push(JSON.parse(o.body)); return Response.json({id: "r"}); }
  return Response.json({}, {status: 503}); };
globalThis.setTimeout = (fn, ms, ...a) => { if (ms >= 200 && ms <= 6000){ slept.push(ms); ms = 0; } return realTimer(fn, ms, ...a); };   // the pauses are counted, not waited
const freshDb = () => { const db = new DatabaseSync(":memory:"); for (const m of fs.readdirSync(path.join(root, "api", "migrations")).filter(f => f.endsWith(".sql")).sort()) db.exec(fs.readFileSync(path.join(root, "api", "migrations", m), "utf8")); return db; };
const limiter = max => { const n = new Map(); return {limit: async ({key}) => { n.set(key, (n.get(key) || 0) + 1); return {success: n.get(key) <= max}; }}; };
const envOf = db => ({DB: d1(db), LIMITER: limiter(10), APPLE_LIMITER: limiter(120), GOOGLE_CLIENT_ID: "g", RESEND_API_KEY: "test", RESEND_URL: "https://mail.test/emails", WEEKLY_AUTO: "0"});
const post = async (env, p, body) => { const wait = [], r = await worker.fetch(new Request("https://api.test" + p, {method: "POST", headers: {"Content-Type": "application/json", Origin: "https://app.milesetapp.com", "CF-Connecting-IP": "10.9.9.9"}, body: JSON.stringify(body)}), env, {waitUntil: q => wait.push(q)}); for (let i = 0; i < wait.length; i++) await Promise.resolve(wait[i]).catch(() => {}); return r.status; };
const PW = "Rush-test-123!", tally = async (n, f) => { let ok = 0; for (let i = 0; i < n; i++) if (await f(i) === 200) ok++; return ok; };

// one Wi-Fi, one minute
{ const env = envOf(freshDb());
  t(await tally(40, i => post(env, "/api/signup", {email: "mail" + i + "@rush.test", password: PW, name: "A", agree: true})) === 40, "one Wi-Fi: 40 of 40 join with email");
  t(await tally(40, i => post(env, "/api/auth/google", {credential: idToken("https://accounts.google.com", "g", i), agree: true, name: "B"})) === 40, "one Wi-Fi: 40 of 40 join with Google");
  t(await tally(40, i => post(env, "/api/auth/apple", {identityToken: idToken("https://appleid.apple.com", "com.milesetapp.app", 100 + i), agree: true, name: "C"})) === 40, "one Wi-Fi: 40 of 40 join with Apple");
  t(await tally(70, i => post(env, "/api/guest-step", {step: "door"})) === 70, "one Wi-Fi: the sign-up step counts of ten people are all kept"); }
{ const env = envOf(freshDb()), st = []; await post(env, "/api/signup", {email: "me@rush.test", password: PW, name: "A", agree: true});
  for (let i = 0; i < 30; i++) st.push(await post(env, "/api/login", {email: "guess" + i + "@rush.test", password: "Wrong-" + i}));
  t(st.filter(s => s === 401).length === 10 && st.filter(s => s === 429).length === 20, "guessing passwords from one place still stops at 10 a minute");
  const bad = []; for (let i = 0; i < 130; i++) bad.push(await post(env, "/api/auth/google", {credential: "a.b.c", agree: true}));
  t(bad.slice(0, 120).every(s => s === 401) && bad.slice(120).every(s => s === 429), "made-up Google sign-ins are all refused, and stop at 120 a minute"); }

// Resend is busy
const reset = (n, why = "rate_limit_exceeded") => { refuse = n; name = why; tries = 0; took = []; slept.length = 0; };
{ const db = freshDb(), env = envOf(db); reset(3); await post(env, "/api/signup", {email: "wel@rush.test", password: PW, name: "A", agree: true});
  const mine = took.filter(m => m.to.includes("wel@rush.test")); t(mine.length === 1 && /^Welcome/.test(mine[0].subject), "Resend too busy three times: the welcome email still goes out, once");
  reset(4); await post(env, "/api/password/forgot", {email: "wel@rush.test"}); const link = took.filter(m => m.to.includes("wel@rush.test")); t(link.length === 1 && /#reset=/.test(link[0].html), "Resend too busy four times: the password link still goes out, once");
  t(slept.length >= 4 && slept[3] > slept[0], "the pauses grow (" + slept.slice(0, 4).map(Math.round).join(", ") + " ms)");
  reset(99); await post(env, "/api/password/forgot", {email: "wel@rush.test"}); t(tries === 7 && !took.length && slept.reduce((a, b) => a + b, 0) < 22000, "Resend busy for good: seven tries in under 22 seconds, then it is written down as failed");
  reset(99, "daily_quota_exceeded"); await post(env, "/api/password/forgot", {email: "wel@rush.test"}); t(tries === 1, "a used-up quota isn't asked again"); }
globalThis.fetch = realFetch; fs.rmSync(tmp, {recursive: true, force: true});
console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
