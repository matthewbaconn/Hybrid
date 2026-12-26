// milesetapp.com move (Nov 21, 2026): the Worker side. Runs its own local API twice on throwaway databases with a fake
// Resend (no live data, no real mail):
//   1. switch off, Resend refuses the sender: mail is sent ONCE, from hello@milesetapp.com, and never again from another
//      domain (Dec 6: everything Mileset sends comes from milesetapp.com so nothing lands in spam).
//   2. switch on, domain verified: mail goes from hello@milesetapp.com with app.milesetapp.com links; /api/home says live.
// Also: CORS for both domains, a password reset link on the right address, pushes open in the app they came from.
//   cd api && node ../tests/domain_mail.mjs
import {spawn, execFileSync} from "node:child_process";
import {freshDb} from "./d1_template.mjs";
import {mkdtempSync, rmSync, readFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import http from "node:http";
import {webPushData} from "../api/push_payload.mjs";

let failed = 0;
const ok = (cond, msg) => { console.log((cond ? "ok " : "::error::") + msg); if (!cond) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function withApi({port, mailPort, live, verified}, fn){
  const mails = [];
  const fake = http.createServer((q, s) => { let b = ""; q.on("data", d => b += d); q.on("end", () => {
    const m = JSON.parse(b), list = Array.isArray(m) ? m : [m], from = list[0] && list[0].from || "";
    if (!list.some(x => x && x.headers && x.headers["X-Mileset-Copy"])) mails.push({path: q.url, from, list});   // Dec 7: sent copies: tests/sent_copy.mjs
    if (!verified && /milesetapp\.com/.test(from)){ s.writeHead(403, {"Content-Type": "application/json"}); s.end('{"statusCode":403,"message":"The milesetapp.com domain is not verified."}'); return; }
    s.writeHead(200, {"Content-Type": "application/json"}); s.end('{"id":"x"}'); }); }).listen(mailPort);
  const dir = mkdtempSync(join(tmpdir(), "dm-"));
  freshDb(dir);
  const dev = spawn("npx", ["wrangler", "dev", "--var", "AI_ASK_ALL:0", "--port", String(port), "--inspector-port", String(port + 1000), "--local-upstream", "127.0.0.1:" + port, "--persist-to", dir, "--var", "OUTBOX_URL:http://127.0.0.1:1/none",
    "--var", "MILESET_DOMAIN:" + (live ? "on" : "off"), "--var", "APP_URL:https://app." + (live ? "milesetapp" : "hybrdrunning") + ".com/", "--var", "RESEND_API_KEY:test", "--var", "RESEND_URL:http://127.0.0.1:" + mailPort + "/emails"],
    {stdio: process.env.DM_DEBUG ? "inherit" : "ignore", detached: true});
  const API = "http://127.0.0.1:" + port;
  try {
    for (let i = 0; i < 40; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await sleep(1500); }
    await fn(API, mails);
  } finally { try { process.kill(-dev.pid); } catch(e){} fake.close(); rmSync(dir, {recursive: true, force: true}); }
}
const signup = (API, origin, email, name) => fetch(API + "/api/signup", {method: "POST", headers: {"Content-Type": "application/json", Origin: origin},
  body: JSON.stringify({email, password: "Domain-move-1!", name, agree: true})});
const html = m => m.list.map(x => (x.html || "") + (x.text || "")).join("");

// 1. switch off, new domain not verified yet
await withApi({port: 8801, mailPort: 8802, live: false, verified: false}, async (API, mails) => {
  const home = await (await fetch(API + "/api/home")).json();
  ok(home.live === false && home.app === "https://app.hybrdrunning.com/" && home.site === "https://hybrdrunning.com/", "off: /api/home says not live, old addresses");
  for (const o of ["https://app.milesetapp.com", "https://app.hybrdrunning.com", "https://milesetapp.com"]){
    const r = await fetch(API + "/api/founding", {headers: {Origin: o}});
    ok(r.headers.get("access-control-allow-origin") === o, "CORS: " + o + " can call the API (no one signed out or blocked)");
  }
  const pre = await fetch(API + "/api/me", {method: "OPTIONS", headers: {Origin: "https://app.milesetapp.com", "Access-Control-Request-Method": "GET"}});
  ok(pre.status === 204 && pre.headers.get("access-control-allow-origin") === "https://app.milesetapp.com", "CORS preflight works from app.milesetapp.com");
  ok((await fetch(API + "/api/founding", {headers: {Origin: "https://evil.example"}})).headers.get("access-control-allow-origin") === "https://app.hybrdrunning.com", "CORS: other sites don't get their own origin back");
  const t = Date.now();
  await signup(API, "https://app.milesetapp.com", "ana-" + t + "@dm.test", "Ana");
  await sleep(2500);
  const welcome = mails.filter(m => m.list.some(x => /Welcome to Mileset/.test(x.subject || "")));
  ok(welcome.length === 1 && /^Mileset <hello@milesetapp\.com>$/.test(welcome[0].from),
     "refused: welcome sent once, from hello@milesetapp.com, no second send (" + welcome.map(m => m.from).join(" → ") + ")");
  ok(!mails.some(m => /hybrdrunning/.test(m.from)), "refused: nothing is ever sent from a hybrdrunning.com address");
  ok(welcome[0] && /https:\/\/app\.milesetapp\.com\//.test(html(welcome[0])) && !/app\.hybrdrunning\.com/.test(html(welcome[0])), "off: email links and images are on app.milesetapp.com");
  const n = mails.length;
  await fetch(API + "/api/password/forgot", {method: "POST", headers: {"Content-Type": "application/json", Origin: "https://app.hybrdrunning.com"}, body: JSON.stringify({email: "ana-" + t + "@dm.test"})});
  await sleep(1500);
  const after = mails.slice(n);
  ok(after.length >= 1 && after.every(m => /^Mileset <hello@milesetapp\.com>$/.test(m.from)), "still only hello@milesetapp.com after a refusal (no fallback domain)");
  const reset = after.find(m => m.list.some(x => /Reset your Mileset password/.test(x.subject || "")));
  ok(!reset || /https:\/\/app\.hybrdrunning\.com\/#reset=[a-f0-9]{64}/.test(html(reset)), "off: password reset link on the current app address");
});

// 2. switch on, domain verified
await withApi({port: 8803, mailPort: 8804, live: true, verified: true}, async (API, mails) => {
  const home = await (await fetch(API + "/api/home")).json();
  ok(home.live === true && home.app === "https://app.milesetapp.com/" && home.site === "https://milesetapp.com/", "on: /api/home says live, milesetapp.com addresses");
  ok((await fetch(API + "/api/founding", {headers: {Origin: "https://app.hybrdrunning.com"}})).headers.get("access-control-allow-origin") === "https://app.hybrdrunning.com",
     "on: the old app address can still call the API (Home Screen icons keep working)");
  const t = Date.now();
  await signup(API, "https://app.milesetapp.com", "ben-" + t + "@dm.test", "Ben");
  await sleep(2500);
  const welcome = mails.filter(m => m.list.some(x => /Welcome to Mileset/.test(x.subject || "")));
  ok(welcome.length === 1 && /^Mileset <hello@milesetapp\.com>$/.test(welcome[0].from), "verified: welcome goes out once, from hello@milesetapp.com");
  ok(welcome[0] && /https:\/\/app\.milesetapp\.com\//.test(html(welcome[0])) && !/https:\/\/app\.hybrdrunning\.com\//.test(html(welcome[0])), "on: every app link in the email points at app.milesetapp.com");
  ok(welcome[0] && welcome[0].list[0].reply_to === "hello@milesetapp.com", "replies go to hello@milesetapp.com, never a Gmail address");
  const n = mails.length;
  await fetch(API + "/api/password/forgot", {method: "POST", headers: {"Content-Type": "application/json", Origin: "https://app.milesetapp.com"}, body: JSON.stringify({email: "ben-" + t + "@dm.test"})});
  await sleep(1500);
  const reset = mails.slice(n).find(m => m.list.some(x => /Reset your Mileset password/.test(x.subject || "")));
  ok(reset && /https:\/\/app\.milesetapp\.com\/#reset=[a-f0-9]{64}/.test(html(reset)), "on: password reset link opens on app.milesetapp.com");
});

// pushes open inside whichever app (old or new address) the member installed, never bounce them to another address
const w = readFileSync(new URL("../api/worker.js", import.meta.url), "utf8");
ok(JSON.parse(webPushData({})).url === "./#today" &&
  JSON.parse(webPushData({url: "./#members"})).url === "./#members" &&
  /url: "\.\/#members"/.test(w) && !/url: \(env\.APP_URL/.test(w), "push links are relative to the app that received them");
ok(!/no-reply@hybrdrunning|MAIL_OLD|mailNewSkipUntil|env\.MAIL_FROM\b(?!_)/.test(w) && (w.match(/sendMail\(env, /g) || []).length >= 6, "every email goes through the one sender, no fallback domain");
ok(!/https:\/\/app\.hybrdrunning\.com/.test(w), "no email body or image points at app.hybrdrunning.com");
// Dec 6 (Matthew: "ALL emails should go out from the resend, make sure EVERYBODY knows this"): every sendMail call
// in the Worker goes from hello@milesetapp.com, and the instructions every session reads never let the Gmail connector send.
ok(/const MAIL_NEW = "Mileset <hello@milesetapp\.com>"/.test(w) && !/sendMail\(env, \{[^\n]*\bfrom:/.test(w) && (w.match(/api\.resend\.com/g) || []).length === 1
  && !/gmail\.googleapis|smtp|nodemailer/i.test(w), "the Worker sends only through Resend, from hello@milesetapp.com (no caller sets another sender)");
const rules = readFileSync(new URL("../CLAUDE.md", import.meta.url), "utf8");
ok(/Every email goes out from hello@milesetapp\.com through Resend/.test(rules) && /Never send, reply, forward or draft from milesetapp@gmail\.com or the Gmail connector/.test(rules)
  && !/Gmail connector is only for one-to-one\s+replies/.test(rules), "CLAUDE.md: every email goes through Resend, Gmail is read-only");

console.log(failed ? failed + " failed" : "all domain mail checks pass");
process.exit(failed ? 1 : 0);
