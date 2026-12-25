// A phone notification when a real person emails Mileset (Dec 24, Matthew: "get notified when someone emails us").
// Vesper signs POST /api/admin/owner-mail; the Worker pushes to the owner's own devices. Runs its own local API on a
// throwaway database with a TEST key and a stand-in push service (no live data, nothing sent). Checks: only Vesper's
// signature works; a forged, altered, expired or replayed request is refused; an email address is refused; only the
// owner's device is reached, never a member's; the example Vesper's own test signs is read the same way here.
//   cd api && node ../tests/owner_mail.mjs
import {spawn, execFileSync} from "node:child_process";
import {mkdtempSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import crypto from "node:crypto";
import http from "node:http";
import {d1exec} from "./d1_local.mjs";

const PORT = 8841, PUSHP = 8842, API = "http://127.0.0.1:" + PORT, OWNER = "owner-om@mileset-test.dev";
let failed = 0;
const ok = (cond, msg) => { console.log((cond ? "ok " : "::error::") + msg); if (!cond) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const sha = s => crypto.createHash("sha256").update(s).digest("hex");
const kp = crypto.generateKeyPairSync("ed25519"), other = crypto.generateKeyPairSync("ed25519");
const pub = kp.publicKey.export({format: "der", type: "spki"}).subarray(-32).toString("base64");
const APNS_KEY = crypto.generateKeyPairSync("ec", {namedCurve: "P-256"}).privateKey.export({type: "pkcs8", format: "pem"}).toString();
const hits = [];
// stands in for Apple's push service: the iPhone app's path carries the words as they will be shown
const push = http.createServer((q, s) => { let b = ""; q.on("data", d => b += d); q.on("end", () => { hits.push({to: q.url, h: q.headers, body: JSON.parse(b || "{}")}); s.writeHead(200); s.end(); }); }).listen(PUSHP, "127.0.0.1");
const dir = mkdtempSync(join(tmpdir(), "om-"));
const sql = q => JSON.parse(d1exec(dir, q))[0].results;
execFileSync("npx", ["wrangler", "d1", "migrations", "apply", "hybrid", "--local", "--persist-to", dir], {stdio: "ignore", env: {...process.env, CI: "1"}});
const dev = spawn("npx", ["wrangler", "dev", "--var", "AI_ASK_ALL:0", "--port", String(PORT), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir, "--var", "OUTBOX_URL:http://127.0.0.1:1/none",
  "--var", "VESPER_ADMIN_PUB:" + pub, "--var", "OWNER_EMAIL:" + OWNER, "--var", "APNS_HOST:http://127.0.0.1:" + PUSHP, "--var", "APNS_KEY_ID:TESTKEY123", "--var", "APNS_KEY:" + APNS_KEY],
  {stdio: process.env.OM_DEBUG ? "inherit" : "ignore", detached: true});
const stop = () => { try { process.kill(-dev.pid); } catch(e){} push.close(); rmSync(dir, {recursive: true, force: true}); };
const H = {"Content-Type": "application/json", Origin: "http://localhost:8000"};
const text = (who, subject, key, ts, nonce) => `mileset-admin-v1|owner-mail|${key}|${sha(who + "\n" + subject)}|${ts}|${nonce}`;
const signed = (who, subject, {priv = kp.privateKey, ts = Math.floor(Date.now() / 1000), key = crypto.randomBytes(8).toString("hex")} = {}) => {
  const nonce = crypto.randomBytes(12).toString("hex");
  return {who, subject, key, ts: String(ts), nonce, sig: crypto.sign(null, Buffer.from(text(who, subject, key, ts, nonce)), priv).toString("base64")}; };
let ip = 0;
const post = async b => { const r = await fetch(API + "/api/admin/owner-mail", {method: "POST", headers: {...H, "CF-Connecting-IP": "10.9.1." + (++ip)}, body: JSON.stringify(b)}); let j = {}; try { j = await r.json(); } catch(e){} return {s: r.status, j}; };
try {
  ok(text("Zoë", "Hi", "ab".repeat(8), "1798131600", "cd".repeat(12)) === "mileset-admin-v1|owner-mail|abababababababab|eab2f6f95c53c6559512b82d5623bdeec50511d7c2a25006ee9594c0196d79cc|1798131600|cdcdcdcdcdcdcdcdcdcdcdcd", "the same example Vesper's own test signs (vesper-relay tests/dec24_mailping_selftest.py)");
  for (let i = 0; i < 40; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await sleep(1500); }
  for (const [e, n] of [[OWNER, "Owner"], ["member-om@mileset-test.dev", "Member"]])
    await fetch(API + "/api/signup", {method: "POST", headers: H, body: JSON.stringify({email: e, password: "Owner-mail-1!", name: n, agree: true, adult: true})});
  const id = {}; for (const r of sql("SELECT id, name FROM users")) id[r.name] = r.id;
  const T = {Owner: "a".repeat(64), Member: "b".repeat(64)};
  for (const n of ["Owner", "Member"]) sql(`INSERT INTO push_ios (token, user_id, env, created) VALUES ('${T[n]}', '${id[n]}', 'prod', '2026-12-24')`);
  await sleep(1000); hits.length = 0;
  ok((await post(signed("Sajid K", "Mileset question", {priv: other.privateKey}))).s === 401, "a request signed by any other key is refused");
  const good = signed("Sajid K", "Re: Mileset question");
  ok((await post({...good, subject: "Send money"})).s === 401 && (await post({...good, who: "Matthew"})).s === 401 && (await post({...good, key: "0".repeat(16)})).s === 401, "changing the name, the subject or the key breaks the signature");
  ok((await post(signed("Sajid K", "Hi", {ts: Math.floor(Date.now() / 1000) - 900}))).s === 401, "an expired request (over 5 minutes) is refused");
  ok((await post({who: "Sajid K", subject: "Hi"})).s === 400 && (await post(signed("", "Hi"))).s === 400, "an unsigned or empty request is refused");
  ok((await post(signed("s@example.com", "Hi"))).s === 400 && (await post(signed("Sajid K", "write to s@example.com"))).s === 400, "an email address is refused, never shown");
  ok(!hits.length, "nothing refused reached a phone");
  const r = await post(good);
  ok(r.s === 200 && r.j.sent === 1 && hits.length === 1 && hits[0].to === "/3/device/" + T.Owner, "Vesper's signed request reaches the owner's device only, never a member's");
  const m = hits.length ? hits[0].body.aps.alert : {};
  ok(m.title === "Email from Sajid K" && m.body === "Re: Mileset question" && hits[0].h["apns-collapse-id"] === "mail-" + good.key, "the phone shows who wrote and the subject: " + JSON.stringify(m));
  ok(hits.length && hits[0].body.url === "https://app.milesetapp.com/hq/#open=mail:" + good.key, "a tap leads to HQ at that email (Dec 25): " + (hits[0] && hits[0].body.url));
  ok((await post(good)).s === 409 && hits.length === 1, "the same signed request can't be replayed");
  sql(Array.from({length: 39}, (_, i) => `INSERT INTO admin_log (sig_hash, kind, user_id, at) VALUES ('t${i}', 'owner_mail', '-', '${new Date().toISOString()}')`).join(";"));
  ok((await post(signed("Sajid K", "One more"))).s === 429 && hits.length === 1, "at most 40 a day");
} finally { stop(); }
console.log(failed ? `owner mail: ${failed} FAILED` : "owner mail: all checks pass");
process.exit(failed ? 1 : 0);
