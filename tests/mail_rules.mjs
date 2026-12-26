// How often a member may be emailed (api/mail_rules.mjs, Dec 23, 2026). Runs its own local API on a throwaway database with a
// test key and a fake Resend: no live data, no real mail. Checks: never two emails in a day, two a week at most with Friday's,
// two ever before a member trains; phone notifications, welcomes and trial notices don't count; Vesper can only email who the
// record allows, once per email; two emails to everyone never go out on one day; and the daily list matches and names nobody.
//   cd api && node ../tests/mail_rules.mjs
import {spawn, execFileSync} from "node:child_process";
import {mkdtempSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import crypto from "node:crypto";
import http from "node:http";
import {d1exec} from "./d1_local.mjs";
import {heldBack, DAY, HOUR} from "../api/mail_rules.mjs";

let failed = 0;
const ok = (cond, msg) => { console.log((cond ? "ok " : "::error::") + msg); if (!cond) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
// 1. the rule itself
const T = Date.parse("2026-12-24T15:00:00Z"), ago = (...d) => d.map(x => T - x * DAY);
ok(heldBack({mails: [], own: 0}, T) === null, "nobody emailed them: fine");
ok(heldBack({mails: ago(1.9), own: 1}, T) === "too_soon" && heldBack({mails: ago(2.1), own: 1}, T) === null, "48 hours clear of any other email");
ok(heldBack({mails: ago(3, 6), own: 1}, T) === "week_full" && heldBack({mails: ago(3, 7.1), own: 1}, T) === null, "two in 7 days is the most");
ok(heldBack({mails: ago(20, 40), own: 2}, T) === "unanswered" && heldBack({mails: ago(20, 40), own: 2, trained: true}, T) === null, "two with no workout and it stops; a member who trains isn't held by that");
ok(heldBack({mails: [], own: 0, weekday: "Fri"}, T) === "friday" && heldBack({mails: [], own: 0, weekday: "Thu"}, T) === null, "no one-person email on a Friday");
ok(heldBack({mails: [], own: 0, trained: true, seen: new Date(T - 61 * DAY).toISOString()}, T) === "long_quiet" && heldBack({mails: [], own: 0, seen: new Date(T - 59 * DAY).toISOString()}, T) === null, "60 days without opening the app and it stops");

const PORT = 8841, MOCK = 8842, API = "http://127.0.0.1:" + PORT, NOW = "2026-12-11T13:00:00.000Z";   // a Friday, 8:00 AM Eastern
const now0 = Date.parse(NOW), at = (ms, d) => new Date(ms + d * DAY).toISOString(), real = d => at(Date.now(), d);
const kp = crypto.generateKeyPairSync("ed25519"), other = crypto.generateKeyPairSync("ed25519");
const pub = kp.publicKey.export({format: "der", type: "spki"}).subarray(-32).toString("base64");
const mails = []; let file = null;
const mock = http.createServer((q, s) => { let b = ""; q.on("data", d => b += d); q.on("end", () => {
  if (q.url.startsWith("/outbox")){ s.writeHead(file ? 200 : 404, {"Content-Type": "application/json"}); return s.end(JSON.stringify(file || {})); }
  const j = JSON.parse(b); for (const m of Array.isArray(j) ? j : [j]) if (!(m.headers && m.headers["X-Mileset-Copy"])) mails.push(m);
  s.writeHead(200, {"Content-Type": "application/json"}); s.end('{"id":"x"}'); }); }).listen(MOCK, "127.0.0.1");
const dir = mkdtempSync(join(tmpdir(), "mr-"));
const sql = q => JSON.parse(d1exec(dir, q))[0].results;
execFileSync("npx", ["wrangler", "d1", "migrations", "apply", "hybrid", "--local", "--persist-to", dir], {stdio: "ignore", env: {...process.env, CI: "1"}});
const dev = spawn("npx", ["wrangler", "dev", "--port", String(PORT), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir, "--test-scheduled", "--var", "OUTBOX_URL:http://127.0.0.1:" + MOCK + "/outbox",
  "--var", "MAIL_DAY:Wed", "--var", "WEEKLY_NOW:" + NOW, "--var", "NEWS_URL:http://127.0.0.1:1/none", "--var", "VESPER_ADMIN_PUB:" + pub, "--var", "RESEND_API_KEY:test", "--var", "RESEND_URL:http://127.0.0.1:" + MOCK + "/emails"],
  {stdio: process.env.MR_DEBUG ? "inherit" : "ignore", detached: true});
const stop = () => { try { process.kill(-dev.pid); } catch(e){} mock.close(); rmSync(dir, {recursive: true, force: true}); };
const H = {"Content-Type": "application/json", Origin: "http://localhost:8000"};
const call = async (path, opt) => { for (let k = 0; k < 4; k++){ try { const r = await fetch(API + path, opt); return {s: r.status, j: await r.json().catch(() => ({}))}; } catch(e){ await sleep(1000); } } return {s: 0, j: {}}; };
const signed = (uids, tag, until = "", key = kp.privateKey, ts = Math.floor(Date.now() / 1000)) => { const nonce = crypto.randomBytes(12).toString("hex"), h = crypto.createHash("sha256").update([...uids].sort().join(",")).digest("hex");
  return {uids, tag, until, ts: String(ts), nonce, sig: crypto.sign(null, Buffer.from(["mileset-admin-v1", "mail-claim", tag, until, h, ts, nonce].join("|")), key).toString("base64")}; };
const claim = b => call("/api/admin/mail-claim", {method: "POST", headers: H, body: JSON.stringify(b)});
const tick = async () => { for (let k = 0; k < 4; k++){ try { if ((await fetch(API + "/__scheduled?cron=*+*+*+*+*")).ok) break; } catch(e){} await sleep(1000); } await sleep(3500); };
try {
  for (let i = 0; i < 40; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await sleep(1500); }
  const names = ["Owner", "Free", "Monday", "Twice", "Trained", "Optout", "Pushed", "Outside", "Newbie"], t0 = Date.now(), id = {};
  for (const n of names) await call("/api/signup", {method: "POST", headers: H, body: JSON.stringify({email: n.toLowerCase() + "-" + t0 + "@mr.test", password: "Mail-rules-123!", name: n, agree: true})});
  await sleep(1500);
  for (const r of sql("SELECT id, name FROM users")) id[r.name] = r.id;
  sql(`INSERT OR IGNORE INTO not_members (user_id, why, created) VALUES ('${id.Owner}', 'owner', '${real(0)}'), ('${id.Outside}', 'test', '${real(0)}');
    UPDATE users SET created = '${real(-40)}'; UPDATE users SET created = '${real(-1)}' WHERE id = '${id.Newbie}'; UPDATE users SET no_mail = 1 WHERE id = '${id.Optout}';
    DELETE FROM lifecycle_mail;
    INSERT INTO done (user_id, key) VALUES ('${id.Trained}', '${real(-3).slice(0, 10)}-0');
    INSERT INTO mail_sent (id, sent_at, sent) VALUES ('2026-01-01-weekly', '${real(-3)}', 8);
    INSERT INTO lifecycle_mail (user_id, kind, sent_at, ok, via) VALUES ('${id.Monday}', 'first_workout', '${real(-4)}', 1, 'mail'), ('${id.Twice}', 'nudge7', '${real(-30)}', 1, 'mail'), ('${id.Twice}', 'first_workout', '${real(-20)}', 1, 'mail'),
      ('${id.Pushed}', 'first_workout', '${real(-0.1)}', 1, 'push'), ('${id.Free}', 'trial_end', '${real(-0.1)}', 1, 'mail');`);

  // 2. Vesper asks first
  const all = names.map(n => id[n]);
  ok((await claim(signed(all, "comeback_1", "", other.privateKey))).s === 401, "only Vesper's own key can ask");
  const g = signed(all, "comeback_1"); ok((await claim({...g, tag: "other_1"})).s === 401 && (await claim({...g, uids: [id.Free]})).s === 401, "changing the email's name or the members breaks the signature");
  ok((await claim(signed(all, "comeback_1", "", kp.privateKey, Math.floor(Date.now() / 1000) - 900))).s === 401, "an old request is refused");
  ok(sql("SELECT COUNT(*) AS n FROM lifecycle_mail WHERE kind LIKE 'v:%'")[0].n === 0, "a refused request writes nothing");
  mails.length = 0;
  const r = await claim(signed(all, "comeback_1", "trained")), got = new Set(r.j.allow);
  ok(r.s === 200 && got.has(id.Free) && got.has(id.Pushed) && got.has(id.Newbie) && got.size === 3, "allowed: a clear week, a phone notification today (not an email), a trial notice today (doesn't count), and someone who joined after Friday's email " + JSON.stringify(r.j.skip));
  ok(r.j.skip.week_full === 1 && r.j.skip.unanswered === 1 && r.j.skip.trained === 1 && r.j.skip.unsubscribed === 1 && r.j.skip.not_a_member === 2, "left out: already two this week, two unanswered, trained since, emails off, the owner and a test account");
  ok(!mails.length, "asking sends nothing");
  ok((await claim(g)).j.allow.length === 1 && (await claim(g)).s === 409, "without 'until trained' the member who trained is allowed; the same request can't be used twice");
  const r2 = await claim(signed([id.Free], "another_1"));
  ok(!r2.j.allow.length && r2.j.skip.too_soon === 1, "a second email the same day is refused");
  sql(`UPDATE lifecycle_mail SET sent_at = '${real(-9)}' WHERE kind = 'v:comeback_1'`);
  ok((await claim(signed([id.Free], "comeback_1"))).j.skip.already_sent === 1, "the same email never reaches someone twice");
  ok(!JSON.stringify(r.j).includes("@") && !JSON.stringify(r.j).includes("Free"), "the answer holds no address and no name");

  // 3. two emails to everyone never go out on one day
  file = {id: "one-off-test", subject: "One-off", send_after: real(-0.01), message: "Hey {name},\n\nA one-off update for everyone.\n\nThe Mileset Team"};
  sql(`UPDATE mail_sent SET sent_at = '${real(-0.3)}'`); mails.length = 0; await tick();
  ok(!mails.some(m => m.subject === "One-off") && !sql("SELECT 1 AS x FROM mail_sent WHERE id = 'one-off-test'").length, "an update to everyone waits when another went out today");
  sql(`UPDATE mail_sent SET sent_at = '${real(-1.1)}'; INSERT INTO weekly_drafts (id, subject, message, source, created, send_after, status, token) VALUES ('2026-12-11-x', 's', 'm', 'template', '${real(0)}', '${real(0.05)}', 'ready', 'tok')`);
  await tick(); ok(!mails.some(m => m.subject === "One-off"), "and while a Friday email is in its 2-hour hold");
  sql("UPDATE weekly_drafts SET status = 'cancelled'"); await tick(); await tick();
  ok(mails.filter(m => m.subject === "One-off").length === 8, "then goes out once to everyone who gets emails (" + mails.filter(m => m.subject === "One-off").length + ")");
  file = null;

  // 4. the list for the day: Friday, 8:00 AM Eastern
  const box = "ab".repeat(32);
  ok((await call("/api/mail-today?box=" + box)).s === 404 && (await call("/api/mail-today?box=x")).s === 400, "a stranger can't read the list");
  sql(`INSERT INTO hq_box (box, d, iv, ct, created) VALUES ('${box}', 'tel', 'iv', 'ct', '${real(0)}');
    DELETE FROM mail_sent; DELETE FROM lifecycle_mail; DELETE FROM weekly_drafts; UPDATE users SET created = '${at(now0, -40)}';
    UPDATE users SET created = '${at(now0, -8)}' WHERE id = '${id.Newbie}';
    INSERT INTO lifecycle_mail (user_id, kind, sent_at, ok, via) VALUES ('${id.Monday}', 'first_workout', '${at(now0, -0.6)}', 1, 'mail'), ('${id.Free}', 'v:hello_1', '${at(now0, -0.1)}', 0, 'mail');`);
  for (const n of ["Newbie"]) sql(`INSERT INTO settings (user_id, data) VALUES ('${id[n]}', '{"tz":"America/New_York"}') ON CONFLICT (user_id) DO UPDATE SET data = excluded.data`);
  const before = sql("SELECT COUNT(*) AS n FROM lifecycle_mail")[0].n, L = (await call("/api/mail-today?box=" + box)).j, by = n => (L.emails || []).find(e => e.email === n) || {};
  ok(L.day === "2026-12-11" && by("Friday email").status === "due" && by("Friday email").time === "12:00pm", "Friday's email is listed for noon Eastern " + JSON.stringify(L.emails));
  // 9 accounts - 1 with emails off - 2 emailed in the last day - 1 who gets the no-plan email this morning
  ok(by("Friday email").members === 5, "and leaves out the three who get or got another email today (" + by("Friday email").members + ")");
  ok(by("No plan yet, a week after joining").members === 1 && by("No plan yet, a week after joining").time === "9:00am", "the no-plan email is listed for 9 AM their time");
  ok(by("Vesper: hello_1").status === "sent" && by("Vesper: hello_1").members === 1, "what already went out today is marked sent");
  ok(!names.some(n => JSON.stringify(L.emails).includes(id[n]) || JSON.stringify(L.emails).includes(n + "-")) && !JSON.stringify(L).includes("@"), "no member's name, address or id is in the list");
  ok(sql("SELECT COUNT(*) AS n FROM lifecycle_mail")[0].n === before, "reading it changes nothing");
  sql(`INSERT INTO mail_sent (id, sent_at, sent) VALUES ('app-store-now', '${at(now0, -0.02)}', 8)`);
  const L2 = (await call("/api/mail-today?box=" + box)).j, f2 = L2.emails.find(e => e.email === "Friday email");
  ok(f2.status === "held" && f2.members === 0 && L2.emails.some(e => e.email === "Update: app-store-now" && e.status === "sent"), "with another update already out today, the Friday email shows as held");
} finally { stop(); }
console.log(failed ? `mail rules: ${failed} FAILED` : "mail rules: all checks pass");
process.exit(failed ? 1 : 0);
