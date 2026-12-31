// Garmin-only member email (Dec 6, 2026, Matthew: "let's send an email out to members with Garmin connected").
// An outbox file with "audience": "garmin" goes only to members with a Garmin link: not to members without one, not to
// unsubscribed members, not to test accounts, and not to Matthew himself (no owner copy for this one). An outbox file
// without an audience still goes to every member plus Matthew's copy. Real Worker code on a throwaway in-memory database
// (node:sqlite standing in for D1) with a fake Resend and a local outbox file. No live data, no real mail.
//   node tests/garmin_mail.mjs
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
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "gmail-"));
fs.mkdirSync(path.join(tmp, "api"));
for (const f of fs.readdirSync(path.join(root, "api")).filter(f => /\.(m?js)$/.test(f)))
  fs.writeFileSync(path.join(tmp, "api", f), fs.readFileSync(path.join(root, "api", f), "utf8").replace(/from "@block65\/webcrypto-web-push"/, 'from "./_push_stub.mjs"'));
fs.writeFileSync(path.join(tmp, "api", "_push_stub.mjs"), "export async function buildPushPayload(){ throw new Error('push not in tests'); }\n");
fs.copyFileSync(path.join(root, "plan.js"), path.join(tmp, "plan.js"));
fs.copyFileSync(path.join(root, "units.js"), path.join(tmp, "units.js"));   // the Worker imports ../units.js too (Dec 7)
if (fs.existsSync(path.join(root, "api", "next"))) fs.cpSync(path.join(root, "api", "next"), path.join(tmp, "api", "next"), {recursive: true});   // the server's own plan.js and units.js, when it has them (Dec 31)
fs.mkdirSync(path.join(tmp, "hq")); fs.copyFileSync(path.join(root, "hq", "srcname.js"), path.join(tmp, "hq", "srcname.js"));   // and ../hq/srcname.js (Dec 22)
const worker = (await import(path.join(tmp, "api", "worker.js"))).default;

// fake Resend + the outbox file, on one local server
let outboxFile = null; const sent = [];
const srv = http.createServer((req, res) => {
  let body = ""; req.on("data", c => body += c); req.on("end", () => {
    if (req.url.startsWith("/outbox.json")){ res.writeHead(outboxFile ? 200 : 404, {"content-type": "application/json"}); return res.end(outboxFile ? JSON.stringify(outboxFile) : ""); }
    if (req.url.startsWith("/emails")){ const j = JSON.parse(body || "null"); for (const m of [].concat(j)) if (!(m && m.headers && m.headers["X-Mileset-Copy"])) sent.push(m); res.writeHead(200, {"content-type": "application/json"}); return res.end(JSON.stringify({data: []})); }   // Dec 7: sent copies are tested in tests/sent_copy.mjs
    res.writeHead(404); res.end();
  });
});
await new Promise(r => srv.listen(0, "127.0.0.1", r));
const base = "http://127.0.0.1:" + srv.address().port;

function freshDb(){
  const db = new DatabaseSync(":memory:");
  for (const m of fs.readdirSync(path.join(root, "api", "migrations")).filter(f => f.endsWith(".sql")).sort()) db.exec(fs.readFileSync(path.join(root, "api", "migrations", m), "utf8"));
  const u = db.prepare("INSERT INTO users (id, email, name, pass_hash, salt, created) VALUES (?, ?, ?, '', '', ?)");
  u.run("owner0001", "owner@mileset.test", "Matthew B", "2026-10-01T00:00:00Z");   // first real account = owner
  u.run("garm00001", "gina@mileset.test", "Gina Runner", "2026-10-02T00:00:00Z");
  u.run("garm00002", "gus@mileset.test", "", "2026-10-03T00:00:00Z");
  u.run("garm00003", "gone@mileset.test", "Gone", "2026-10-04T00:00:00Z");
  u.run("plain0001", "pat@mileset.test", "Pat", "2026-10-05T00:00:00Z");
  u.run("test00001", "bot@example.com", "Bot", "2026-10-06T00:00:00Z");
  db.prepare("UPDATE users SET no_mail = 1 WHERE id = 'garm00003'").run();
  const g = db.prepare("INSERT INTO garmin_links (user_id, garmin_user_id, access_token, refresh_token, expires_at, connected) VALUES (?, ?, 'a', 'r', 0, '2026-11-01T00:00:00Z')");
  for (const id of ["owner0001", "garm00001", "garm00002", "garm00003", "test00001"]) g.run(id, "g-" + id);
  return db;
}
async function runCron(db){
  const env = {DB: d1(db), RESEND_API_KEY: "test", RESEND_URL: base + "/emails", OUTBOX_URL: base + "/outbox.json", NEWS_URL: base + "/none", WEEKLY_AUTO: "0"};
  const wait = []; await worker.scheduled({cron: "*/15 * * * *", scheduledTime: Date.now()}, env, {waitUntil: p => wait.push(p)});
  await Promise.allSettled(wait);
}
const to = () => sent.flatMap(m => m.to).sort();
const past = new Date(Date.now() - 3600e3).toISOString();
const msg = "Hey {name},\n\nYour Garmin data is syncing again. Nothing to do on your end.\n\nMatthew\nMileset";

// 1. Garmin-only
{ const db = freshDb(); sent.length = 0;
  outboxFile = {id: "2026-12-06-garmin-sync", subject: "Your Garmin data is syncing again", send_after: past, audience: "garmin", message: msg};
  await runCron(db);
  t(JSON.stringify(to()) === JSON.stringify(["gina@mileset.test", "gus@mileset.test"]), "Garmin-only: goes to the two subscribed Garmin members and nobody else (got " + to().join(", ") + ")");
  t(!to().includes("owner@mileset.test"), "Garmin-only: Matthew is left off, though he has Garmin");
  t(!to().includes("pat@mileset.test"), "Garmin-only: a member without Garmin doesn't get it");
  t(!to().includes("gone@mileset.test") && !to().includes("bot@example.com"), "Garmin-only: unsubscribed and test accounts don't get it");
  const gina = sent.find(m => m.to[0] === "gina@mileset.test"), gus = sent.find(m => m.to[0] === "gus@mileset.test");
  t(!!gina && /^Hey Gina,/.test(gina.text) && !!gus && /^Hey there,/.test(gus.text), "each email uses the member's first name, or \"there\"");
  t(!!gina && /\/api\/unsubscribe\?u=garm00001&s=/.test(gina.text), "each email carries its own unsubscribe link");
  t((db.prepare("SELECT sent FROM mail_sent WHERE id = '2026-12-06-garmin-sync'").get() || {}).sent === 2, "the send is recorded with its count");
  sent.length = 0; await runCron(db);
  t(sent.length === 0, "the same outbox file never sends twice");
}
// 2. No audience: every member as before, plus Matthew's copy
{ const db = freshDb(); sent.length = 0;
  outboxFile = {id: "2026-12-06-everyone", subject: "News", send_after: past, message: msg};
  await runCron(db);
  t(JSON.stringify(to()) === JSON.stringify(["gina@mileset.test", "gus@mileset.test", "owner@mileset.test", "pat@mileset.test"]), "no audience: every subscribed member plus Matthew, as before (got " + to().join(", ") + ")");
}
// 3. An unknown audience is treated as everyone (never a silent narrower list)
{ const db = freshDb(); sent.length = 0;
  outboxFile = {id: "2026-12-06-oddaud", subject: "News", send_after: past, audience: "strava", message: msg};
  await runCron(db);
  t(to().length === 4, "an unknown audience goes to every member, as before");
}
srv.close();
console.log(bad ? bad + " FAILED" : "all passed"); process.exit(bad ? 1 : 0);
