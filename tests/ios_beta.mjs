// iPhone beta invite (Dec 11, 2026, Matthew: "i also want the beta members to be able to use it as an actual app asap").
// The TestFlight public link lives in D1 (app_config ios_beta_url). An outbox file with "requires": "ios_beta_url" stays
// unsent and unclaimed until a valid link is saved, then goes once with the link filled in; skip_domains leaves test-only
// domains out; /api/me hands the link to the app only when it is a real testflight.apple.com/join link; the app's card
// never shows inside the iPhone app. Real Worker code on a throwaway in-memory database (node:sqlite standing in for D1)
// with a fake Resend and a local outbox file. No live data, no real mail.
//   node tests/ios_beta.mjs
import crypto from "node:crypto";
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
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "iosbeta-"));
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
let outboxFile = null, lookup = null, asked = ""; const sent = [];
const srv = http.createServer((req, res) => {
  let body = ""; req.on("data", c => body += c); req.on("end", () => {
    if (req.url.startsWith("/outbox.json")){ res.writeHead(outboxFile ? 200 : 404, {"content-type": "application/json"}); return res.end(outboxFile ? JSON.stringify(outboxFile) : ""); }
    if (req.url.startsWith("/lookup")){ asked = req.url; res.writeHead(lookup ? 200 : 500, {"content-type": "text/javascript"}); return res.end(lookup ? JSON.stringify(lookup) : ""); }
    if (req.url.startsWith("/emails")){ const j = JSON.parse(body || "null"); for (const m of [].concat(j)) if (!(m && m.headers && m.headers["X-Mileset-Copy"])) sent.push(m); res.writeHead(200, {"content-type": "application/json"}); return res.end(JSON.stringify({data: []})); }   // Dec 7: sent copies are tested in tests/sent_copy.mjs
    res.writeHead(404); res.end();
  });
});
await new Promise(r => srv.listen(0, "127.0.0.1", r));
const base = "http://127.0.0.1:" + srv.address().port;

function freshDb(){
  const db = new DatabaseSync(":memory:");
  for (const m of fs.readdirSync(path.join(root, "api", "migrations")).filter(f => f.endsWith(".sql")).sort()) db.exec(fs.readFileSync(path.join(root, "api", "migrations", m), "utf8"));
  // HQ's own App Store reading (api/hq_money.mjs) asks the same address every 3 hours: just done, so only the email can ask here
  db.prepare("INSERT INTO app_config (key, value, updated_at) VALUES ('hq_store', '{}', ?)").run(new Date().toISOString());
  const u = db.prepare("INSERT INTO users (id, email, name, pass_hash, salt, created) VALUES (?, ?, ?, '', '', ?)");
  u.run("owner0001", "owner@mileset.test", "Matthew B", "2026-10-01T00:00:00Z");   // first real account = owner
  u.run("garm00001", "gina@mileset.test", "Gina Runner", "2026-10-02T00:00:00Z");
  u.run("garm00002", "gus@mileset.test", "", "2026-10-03T00:00:00Z");
  u.run("garm00003", "gone@mileset.test", "Gone", "2026-10-04T00:00:00Z");
  u.run("plain0001", "pat@mileset.test", "Pat", "2026-10-05T00:00:00Z");
  u.run("test00001", "bot@example.com", "Bot", "2026-10-06T00:00:00Z");
  u.run("skip00001", "tester@skip.test", "Tester", "2026-10-07T00:00:00Z");
  db.prepare("UPDATE users SET no_mail = 1 WHERE id = 'garm00003'").run();
  const g = db.prepare("INSERT INTO garmin_links (user_id, garmin_user_id, access_token, refresh_token, expires_at, connected) VALUES (?, ?, 'a', 'r', 0, '2026-11-01T00:00:00Z')");
  for (const id of ["owner0001", "garm00001", "garm00002", "garm00003", "test00001"]) g.run(id, "g-" + id);
  return db;
}
async function runCron(db, more){
  const env = {DB: d1(db), RESEND_API_KEY: "test", RESEND_URL: base + "/emails", OUTBOX_URL: base + "/outbox.json", APP_LOOKUP_URL: base + "/lookup", NEWS_URL: base + "/none", WEEKLY_AUTO: "0", ...more};
  const wait = []; await worker.scheduled({cron: "*/15 * * * *", scheduledTime: Date.now()}, env, {waitUntil: p => wait.push(p)});
  await Promise.allSettled(wait);
}
const to = () => sent.flatMap(m => m.to).sort();
const past = new Date(Date.now() - 3600e3).toISOString();


const LINK = "https://testflight.apple.com/join/AbC123xY";
const msg = "Hi {name},\n\nOpen this link and tap Install: {ios_beta_url}\n\nMatthew\nMileset";
const file = (extra) => ({id: "2026-12-11-iphone-beta", subject: "Mileset is on iPhone (beta)", send_after: past, requires: "ios_beta_url", message: msg, ...extra});
const setLink = (db, v) => db.prepare("INSERT INTO app_config (key, value, updated_at) VALUES ('ios_beta_url', ?, '2026-12-11T00:00:00Z') ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(v);

// 1. No link yet: nothing goes, nothing is claimed
{ const db = freshDb(); sent.length = 0; outboxFile = file();
  await runCron(db);
  t(sent.length === 0, "no link saved: the invite waits");
  t(!db.prepare("SELECT id FROM mail_sent WHERE id = '2026-12-11-iphone-beta'").get(), "no link saved: the send is not claimed, so it can still go later");
  // 2. A bad link counts as no link
  setLink(db, "https://evil.example.com/join/AbC123xY"); sent.length = 0; await runCron(db);
  t(sent.length === 0, "a link that isn't testflight.apple.com/join is ignored");
  setLink(db, "https://testflight.apple.com/join/AbC123xY?x=https://evil.example.com"); sent.length = 0; await runCron(db);
  t(sent.length === 0, "a TestFlight link with anything added on is ignored");
  // 3. Valid link: goes once to every member + Matthew, with the link filled in, skipping test-only domains
  setLink(db, LINK); sent.length = 0; outboxFile = file({skip_domains: ["skip.test"]}); await runCron(db);
  t(JSON.stringify(to()) === JSON.stringify(["gina@mileset.test", "gus@mileset.test", "owner@mileset.test", "pat@mileset.test"]), "link saved: every subscribed member plus Matthew get it (got " + to().join(", ") + ")");
  t(!to().includes("tester@skip.test"), "skip_domains leaves the test-only domain out");
  t(!to().includes("gone@mileset.test") && !to().includes("bot@example.com"), "unsubscribed and example.com accounts don't get it");
  t(sent.every(m => m.text.includes(LINK) && !m.text.includes("{ios_beta_url}")), "every email carries the real link, no placeholder left");
  t(sent.every(m => m.html.includes('href="' + LINK + '"')), "the link is clickable in the HTML version");
  sent.length = 0; await runCron(db);
  t(sent.length === 0, "the invite never sends twice");
}
// 4. A placeholder without "requires" never goes out with the raw placeholder
{ const db = freshDb(); sent.length = 0; outboxFile = {id: "2026-12-11-oops", subject: "x", send_after: past, message: msg};
  await runCron(db);
  t(sent.length === 0, "a message with {ios_beta_url} but no requires is held, never sent raw");
}
// 4b. "requires": "app_store" (Dec 21): an email that waits until Apple lists the app, then goes once. The clock is set to Jan 1, 9:00am
// Eastern and after. On Jan 1 Apple never gave the server a usable answer, so the real file now has a plain send time: same words, no question to Apple.
{ const db = freshDb(), {send_after, ...file} = JSON.parse(fs.readFileSync(path.join(root, "mail", "outbox.json"), "utf8")), real = {...file, requires: "app_store", send_after_live: "2027-01-01T14:00:00Z"}, ID = "com.milesetapp.app", SAID = "Mileset is now on the App Store";
  const app = o => ({resultCount: 1, results: [{bundleId: ID, releaseDate: past, trackViewUrl: "https://apps.apple.com/us/app/mileset/id1234567890", ...o}]});
  t(!file.requires && !file.send_after_live && send_after === "2027-01-01T14:00:00Z", "the App Store email goes by its time alone: the app is in the store (checked by hand, Jan 1)");
  t(!/Wahoo|COROS|Polar|Suunto/.test(real.message) && /If you joined before January 1, Mileset stays free for you for life\./.test(real.message) && !/first 100|founding/i.test(real.message) && /The Mileset Team$/.test(real.message) && !/\u2014|\bI\b/.test(real.message), "its words: no Wahoo, everyone who joined before January 1 is free for life, written as we and signed by the team");
  const go = async (l, at = "2027-01-01T14:00:00Z", extra) => { lookup = l; sent.length = 0; asked = ""; outboxFile = {...real, ...extra}; await runCron(db, {WEEKLY_NOW: at}); return sent.filter(m => (m.text || "").includes(SAID)).length; };
  t(await go({resultCount: 0, results: []}) === 0 && /bundleId=com\.milesetapp\.app/.test(asked), "Jan 1, 9:00am, not in the App Store: nothing sends, and it asked about our app");
  t(await go({resultCount: 0, results: []}, "2027-01-09T16:00:00Z") === 0, "eight days later, still not there: nothing sends");
  t(await go(null) === 0, "Apple doesn't answer: nothing sends");
  t(await go(app({releaseDate: "2099-01-01T08:00:00Z"})) === 0, "a pre-order: nothing sends");
  t(await go(app({bundleId: "com.other.app"})) === 0, "someone else's app: nothing sends");
  t(!db.prepare("SELECT id FROM mail_sent WHERE id = ?").get(real.id), "waiting doesn't use it up: it can still go later");
  t(await go(app(), "2026-12-31T20:00:00Z") === 0 && !asked, "in the store before Jan 1: still waits for its time, without asking Apple");
  t(await go(app(), undefined, {requires: "something_new"}) === 0 && await go(app(), undefined, {requires: "something_new", send_after: past}) === 0, "a condition the server doesn't know: nothing sends");
  t(await go(app(), "2027-01-09T08:00:00Z") === 0 && await go(app(), "2027-01-10T01:00:00Z") === 0, "in the store at 3:00am or 8:00pm Eastern: waits for the morning");
  t(await go(app(), "2027-01-10T14:00:00Z") === 5 && new Set(to()).size === 5, "in the store, 9:00am: everyone gets it once (got " + to().join(", ") + ")");
  t(!to().includes("gone@mileset.test") && sent.every(m => !/\{name\}/.test(m.text + m.html) && /unsubscribe/i.test(m.html)), "not people who unsubscribed; name filled in, unsubscribe link there");
  t(await go(app(), "2027-01-10T14:15:00Z") === 0 && await go(app(), "2027-01-12T15:00:00Z") === 0 && !asked, "and never twice");
  // the real file, as it is, its time set to an hour ago so the 7-day limit never makes this test go stale
  const db2 = freshDb(), plain = async () => { lookup = null; sent.length = 0; asked = ""; outboxFile = {...file, send_after: past}; await runCron(db2); return sent.filter(m => (m.text || "").includes(SAID)).length; };
  t(await plain() === 5 && !asked, "the real file: everyone gets it even when Apple doesn't answer, and Apple isn't asked");
  t(await plain() === 0, "the real file: never twice");
}
// 5. /api/me carries the link only when valid
{ const db = freshDb();
  const tok = "a".repeat(64), hash = crypto.createHash("sha256").update(tok).digest("hex");
  db.prepare("INSERT INTO sessions (token_hash, user_id, created, expires) VALUES (?, 'plain0001', '2026-11-01T00:00:00Z', '2099-01-01T00:00:00Z')").run(hash);
  const env = {DB: d1(db)};
  const me = async () => { const r = await worker.fetch(new Request("https://api.test/api/me", {headers: {Authorization: "Bearer " + tok}}), env, {waitUntil(){}}); return r.json(); };
  let j = await me().catch(e => ({err: String(e)}));
  if (j && j.err) t(false, "/api/me answered (" + j.err + ")");
  else {
    t(j.ios_beta_url === null, "/api/me: no link saved -> ios_beta_url is null");
    setLink(db, "javascript:alert(1)"); j = await me();
    t(j.ios_beta_url === null, "/api/me: a bad link reads as null");
    setLink(db, LINK); j = await me();
    t(j.ios_beta_url === null, "/api/me: the link alone doesn't show the card (it has its own switch)");
    db.prepare("INSERT INTO app_config (key, value) VALUES ('ios_beta_card', 'on')").run(); j = await me();
    t(j.ios_beta_url === LINK, "/api/me: link saved and card switched on -> the app gets the link");
    db.prepare("UPDATE app_config SET value = 'off' WHERE key = 'ios_beta_card'").run(); j = await me();
    t(j.ios_beta_url === null, "/api/me: card switched off again -> hidden");
  }
}
// 6. The app: the card only on the web app on an iPhone/iPad, never in the iPhone app, and Not now hides it
{ const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const fn = (html.match(/function iosBetaCard\(\)\{[\s\S]*?\n\}/) || [""])[0];
  t(/isNativeIOS/.test(fn) && /!isIOS/.test(fn) && /!iosBeta/.test(fn) && /hy-iosbeta/.test(fn), "the card checks: not the iPhone app, an iPhone/iPad browser, a saved link, not dismissed");
  t(/act === "iosbetano"\)\{ try \{ localStorage\.setItem\("hy-iosbeta"/.test(html), "Not now remembers the choice on this device");
  t(/IOS_BETA_RE\.test\(j\.ios_beta_url\)/.test(html), "the app re-checks the link before using it");
}
srv.close();
console.log(bad ? bad + " FAILED" : "all passed"); process.exit(bad ? 1 : 0);
