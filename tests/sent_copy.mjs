// Sent copies (Matthew, Dec 7, 2026: "every email Mileset sends through Resend leaves a readable copy we can check later").
// After Resend accepts an email, one copy goes to milesetapp@gmail.com from hello@milesetapp.com: same subject and body,
// X-Mileset-Copy: 1, the original recipient in X-Mileset-To, In-Reply-To/References = the original's Message-ID. A failed
// copy is logged as copy_failed and never resends or blocks the real email. Real Worker code on a throwaway in-memory
// database (node:sqlite standing in for D1) with a fake Resend. No live data, no real mail.
//   node tests/sent_copy.mjs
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
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "copy-"));
fs.mkdirSync(path.join(tmp, "api"));
for (const f of fs.readdirSync(path.join(root, "api")).filter(f => /\.(m?js)$/.test(f)))
  fs.writeFileSync(path.join(tmp, "api", f), fs.readFileSync(path.join(root, "api", f), "utf8").replace(/from "@block65\/webcrypto-web-push"/, 'from "./_push_stub.mjs"'));
fs.writeFileSync(path.join(tmp, "api", "_push_stub.mjs"), "export async function buildPushPayload(){ throw new Error('push not in tests'); }\n");
fs.copyFileSync(path.join(root, "plan.js"), path.join(tmp, "plan.js"));
fs.copyFileSync(path.join(root, "units.js"), path.join(tmp, "units.js"));
if (fs.existsSync(path.join(root, "api", "next"))) fs.cpSync(path.join(root, "api", "next"), path.join(tmp, "api", "next"), {recursive: true});   // the server's own plan.js and units.js, when it has them (Dec 31)
fs.mkdirSync(path.join(tmp, "hq")); fs.copyFileSync(path.join(root, "hq", "srcname.js"), path.join(tmp, "hq", "srcname.js"));   // and ../hq/srcname.js (Dec 22)
const worker = (await import(path.join(tmp, "api", "worker.js"))).default;

// fake Resend: every POST is recorded; mode.copy decides how it answers a request carrying copies, mode.real a real send
let outboxFile = null; const posts = []; const mode = {copy: 200, real: 200};
const isCopy = m => !!(m && m.headers && m.headers["X-Mileset-Copy"]);
const srv = http.createServer((req, res) => {
  let body = ""; req.on("data", c => body += c); req.on("end", () => {
    if (req.url.startsWith("/outbox.json")){ res.writeHead(outboxFile ? 200 : 404, {"content-type": "application/json"}); return res.end(outboxFile ? JSON.stringify(outboxFile) : ""); }
    if (req.url.startsWith("/emails")){
      const j = JSON.parse(body || "null"), list = [].concat(j);
      posts.push({path: req.url, list});
      const code = list.some(isCopy) ? mode.copy : mode.real;
      if (code === "hang") return;   // never answers: the copy must time out on its own
      res.writeHead(code, {"content-type": "application/json"});
      return res.end(code === 200 ? JSON.stringify(Array.isArray(j) ? {data: list.map((_, i) => ({id: "r" + i}))} : {id: "r1"}) : '{"message":"no"}');
    }
    res.writeHead(404); res.end();
  });
});
await new Promise(r => srv.listen(0, "127.0.0.1", r));
const base = "http://127.0.0.1:" + srv.address().port;

function freshDb(){
  const db = new DatabaseSync(":memory:");
  for (const m of fs.readdirSync(path.join(root, "api", "migrations")).filter(f => f.endsWith(".sql")).sort()) db.exec(fs.readFileSync(path.join(root, "api", "migrations", m), "utf8"));
  const u = db.prepare("INSERT INTO users (id, email, name, pass_hash, salt, created) VALUES (?, ?, ?, '', '', ?)");
  u.run("owner0001", "owner@mileset.test", "Matthew B", "2026-10-01T00:00:00Z");
  u.run("memb00001", "gina@mileset.test", "Gina Runner", "2026-10-02T00:00:00Z");
  u.run("memb00002", "pat@mileset.test", "Pat", "2026-10-05T00:00:00Z");
  return db;
}
const envOf = db => ({DB: d1(db), RESEND_API_KEY: "test", RESEND_URL: base + "/emails", OUTBOX_URL: base + "/outbox.json", NEWS_URL: base + "/none", WEEKLY_AUTO: "0"});
async function runCron(db){
  const wait = []; await worker.scheduled({cron: "*/15 * * * *", scheduledTime: Date.now()}, envOf(db), {waitUntil: p => wait.push(p)});
  await Promise.allSettled(wait);
}
async function signup(db, email, name){
  const wait = [];
  const r = await worker.fetch(new Request("https://api.test/api/signup", {method: "POST", headers: {"Content-Type": "application/json", Origin: "https://app.milesetapp.com", "CF-Connecting-IP": "10.0.0." + Math.floor(Math.random() * 200)},
    body: JSON.stringify({email, password: "Copy-test-123!", name, agree: true})}), envOf(db), {waitUntil: p => wait.push(p)});
  await Promise.allSettled(wait);
  return r.status;
}
const real = () => posts.flatMap(p => p.list).filter(m => !isCopy(m));
const copies = () => posts.flatMap(p => p.list).filter(isCopy);
const events = (db, kind) => db.prepare("SELECT ok, detail FROM events WHERE kind = ?").all(kind);
const past = new Date(Date.now() - 3600e3).toISOString();
const reset = () => { posts.length = 0; mode.copy = 200; mode.real = 200; };

// 1. one email: the welcome on sign-up gets exactly one copy; the owner's sign-up notice to milesetapp@gmail.com gets none
{ const db = freshDb(); reset();
  const st = await signup(db, "ana@mileset.test", "Ana");
  const welcome = real().filter(m => /^Welcome to Mileset/.test(m.subject || ""));
  const c = copies();
  t(st === 200 && welcome.length === 1, "single send: the welcome goes out once (status " + st + ")");
  t(c.length === 1, "single send: exactly one copy (got " + c.length + ")");
  const w = welcome[0] || {}, k = c[0] || {}, id = (w.headers || {})["Message-ID"];
  t(/^<[0-9a-f-]{36}@milesetapp\.com>$/.test(id || ""), "the real email carries its own Message-ID");
  t(k.from === "Mileset <hello@milesetapp.com>" && JSON.stringify(k.to) === '["milesetapp@gmail.com"]', "the copy is from hello@milesetapp.com to milesetapp@gmail.com");
  t(k.subject === w.subject && k.text === w.text && k.html === w.html, "the copy keeps the same subject, text and html");
  t(k.headers && k.headers["X-Mileset-Copy"] === "1" && k.headers["X-Mileset-To"] === "ana@mileset.test", "the copy has X-Mileset-Copy: 1 and the original recipient in X-Mileset-To");
  t(k.headers && k.headers["In-Reply-To"] === id && k.headers["References"] === id, "In-Reply-To and References point at the original's Message-ID, so Gmail threads it");
  t(k.headers && !Object.keys(k.headers).some(h => /unsubscribe/i.test(h)) && !k.reply_to, "the copy has no List-Unsubscribe header (our inbox can't unsubscribe the member)");
  t(JSON.stringify(k.tags) === '[{"name":"category","value":"sent_copy"}]', "the copy is tagged sent_copy in Resend");
  const notice = real().filter(m => /^New sign-up/.test(m.subject || ""));
  t(notice.length === 0 && !c.some(x => /^New sign-up/.test(x.subject || "")), "the sign-up alert is a push to Matthew's phone, not an email (Dec 11)");
  t(posts.findIndex(p => p.list.some(isCopy)) > posts.findIndex(p => p.list.some(m => /^Welcome/.test(m.subject || ""))), "the copy is sent after the real email");
  t(events(db, "copy_failed").length === 0, "no copy_failed event when the copy goes through");
}

// 1b. (Dec 22) a password email: the member gets the working link, the copy in our inbox doesn't
{ const db = freshDb(); reset(); const wait = [];
  await worker.fetch(new Request("https://api.test/api/password/forgot", {method: "POST", headers: {"Content-Type": "application/json", Origin: "https://app.milesetapp.com", "CF-Connecting-IP": "10.0.1.9"},
    body: JSON.stringify({email: "gina@mileset.test"})}), envOf(db), {waitUntil: p => wait.push(p)}); await Promise.allSettled(wait);
  const m = real()[0] || {}, c = copies()[0] || {}, key = /#reset=[a-f0-9]{64}/;
  t(key.test(m.html || "") && key.test(m.text || ""), "password email: the member's own email has the working link");
  t(!!c.html && c.subject === m.subject && !key.test(c.html + c.text), "password email: the copy has the words but not the working link"); }

// 2. a batch (the member outbox): one copy per email, in one batch call
{ const db = freshDb(); reset();
  outboxFile = {id: "2026-12-07-copytest", subject: "A quick update", send_after: past, message: "Hey {name},\n\nA short member update for the copy test.\n\nMatthew"};
  await runCron(db);
  const sent = real().filter(m => m.subject === "A quick update"), c = copies().filter(m => m.subject === "A quick update");
  t(sent.length === 3, "batch: the update goes to all three members (got " + sent.length + ")");
  t(c.length === sent.length, "batch: one copy per email sent (" + c.length + " copies for " + sent.length + " emails)");
  t(JSON.stringify(c.map(x => x.headers["X-Mileset-To"]).sort()) === JSON.stringify(sent.map(x => x.to[0]).sort()), "batch: each copy names its own recipient");
  t(c.every(x => sent.some(s => s.headers["Message-ID"] === x.headers["In-Reply-To"])) && new Set(sent.map(s => s.headers["Message-ID"])).size === sent.length,
    "batch: each email has its own Message-ID and its copy threads on it");
  t(c.every(x => x.text === sent.find(s => s.headers["Message-ID"] === x.headers["In-Reply-To"]).text), "batch: each copy has its own member's body");
  t(posts.filter(p => p.list.some(isCopy)).length === 1 && posts.find(p => p.list.some(isCopy)).path.startsWith("/emails/batch"), "batch: the copies go in one batch request");
  t(db.prepare("SELECT sent FROM mail_sent WHERE id = '2026-12-07-copytest'").get().sent === 3, "batch: copies don't change the sent count");
}

// 3. the copy fails: the real email is sent once, not again, the send still counts as sent, copy_failed is logged
for (const how of [500, "hang"]){
  const db = freshDb(); reset(); mode.copy = how;
  const t0 = Date.now(), st = await signup(db, "ben" + how + "@mileset.test", "Ben");
  const welcome = real().filter(m => /^Welcome to Mileset/.test(m.subject || ""));
  t(st === 200 && welcome.length === 1, "copy " + how + ": the welcome still goes out exactly once (no retry of the real email)");
  t(copies().length === 1, "copy " + how + ": the copy is tried once, not retried");
  const ev = events(db, "copy_failed");
  t(ev.length === 1 && ev[0].ok === 0 && ev[0].detail === (how === 500 ? "HTTP 500" : "net"), "copy " + how + ": one copy_failed event, with a code and no address (" + JSON.stringify(ev) + ")");
  const wm = events(db, "welcome_mail");
  t(wm.length === 1 && wm[0].ok === 1, "copy " + how + ": the welcome is still recorded as sent");
  t(!JSON.stringify(db.prepare("SELECT * FROM events").all()).includes("@mileset.test"), "copy " + how + ": no address in the event log");
  if (how === "hang") t(Date.now() - t0 < 15000, "copy hang: a copy that never answers gives up after its timeout");
}

// 4. the real email fails: no copy at all
{ const db = freshDb(); reset(); mode.real = 500;
  await signup(db, "cal@mileset.test", "Cal");
  t(copies().length === 0 && real().filter(m => /^Welcome/.test(m.subject || "")).length === 1, "a refused real email gets no copy and isn't retried");
}

srv.close();
fs.rmSync(tmp, {recursive: true, force: true});
console.log(bad ? bad + " failed" : "all passed");
process.exit(bad ? 1 : 0);
