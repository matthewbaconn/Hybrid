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
import {heldBack, askedHeld, DAY, HOUR} from "../api/mail_rules.mjs";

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
// an email Matthew asked for (Dec 26): no waiting limits, but never two in one Eastern day, and the other rules stay
const et = t => new Date(t - 5 * HOUR).toISOString().slice(0, 10), seenNow = new Date(T).toISOString();   // T is 10:00 AM Eastern
ok(askedHeld({mails: [T - 11 * HOUR, ...ago(2, 3)], own: 1, seen: seenNow}, T, et) === null, "asked for by Matthew: three emails this week, the last one at 11 PM yesterday, doesn't hold it");
ok(askedHeld({mails: [T - 9 * HOUR], own: 1, trained: true, seen: seenNow}, T, et) === "same_day" && askedHeld({mails: [], own: 0, seen: seenNow, joined: new Date(T - HOUR).toISOString()}, T, et) === "same_day", "but never two in one Eastern day, the welcome included");
ok(askedHeld({mails: [], own: 0, trained: true, seen: new Date(T - 61 * DAY).toISOString()}, T, et) === "long_quiet" && askedHeld({mails: ago(20, 40), own: 2, seen: seenNow}, T, et) === "unanswered", "60 quiet days and two with no workout still hold it");

const PORT = 8841, MOCK = 8842, API = "http://127.0.0.1:" + PORT, NOW = "2026-12-11T13:00:00.000Z";   // a Friday, 8:00 AM Eastern
const now0 = Date.parse(NOW), at = (ms, d) => new Date(ms + d * DAY).toISOString(), real = d => at(Date.now(), d);
const kp = crypto.generateKeyPairSync("ed25519"), other = crypto.generateKeyPairSync("ed25519");
const pub = kp.publicKey.export({format: "der", type: "spki"}).subarray(-32).toString("base64");
const mails = []; let file = null;
const mock = http.createServer((q, s) => { let b = ""; q.on("data", d => b += d); q.on("end", () => {
  if (q.url.startsWith("/outbox")){ s.writeHead(file ? 200 : 404, {"Content-Type": "application/json"}); return s.end(JSON.stringify(file || {})); }
  if (q.url.startsWith("/lookup")){ s.writeHead(200, {"Content-Type": "application/json"}); return s.end('{"results":[]}'); }
  const j = JSON.parse(b); for (const m of Array.isArray(j) ? j : [j]) if (!(m.headers && m.headers["X-Mileset-Copy"])) mails.push(m);
  s.writeHead(200, {"Content-Type": "application/json"}); s.end('{"id":"x"}'); }); }).listen(MOCK, "127.0.0.1");
const dir = mkdtempSync(join(tmpdir(), "mr-"));
const sql = q => JSON.parse(d1exec(dir, q))[0].results;
execFileSync("npx", ["wrangler", "d1", "migrations", "apply", "hybrid", "--local", "--persist-to", dir], {stdio: "ignore", env: {...process.env, CI: "1"}});
const dev = spawn("npx", ["wrangler", "dev", "--port", String(PORT), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir, "--test-scheduled", "--var", "OUTBOX_URL:http://127.0.0.1:" + MOCK + "/outbox",
  "--var", "APP_LOOKUP_URL:http://127.0.0.1:" + MOCK + "/lookup", "--var", "MAIL_DAY:Wed", "--var", "WEEKLY_NOW:" + NOW, "--var", "NEWS_URL:http://127.0.0.1:1/none", "--var", "VESPER_ADMIN_PUB:" + pub, "--var", "RESEND_API_KEY:test", "--var", "RESEND_URL:http://127.0.0.1:" + MOCK + "/emails"],
  {stdio: process.env.MR_DEBUG ? "inherit" : "ignore", detached: true});
const stop = () => { try { process.kill(-dev.pid); } catch(e){} mock.close(); rmSync(dir, {recursive: true, force: true}); };
const H = {"Content-Type": "application/json", Origin: "http://localhost:8000"};
const call = async (path, opt) => { for (let k = 0; k < 4; k++){ try { const r = await fetch(API + path, opt); return {s: r.status, j: await r.json().catch(() => ({}))}; } catch(e){ await sleep(1000); } } return {s: 0, j: {}}; };
const signed = (uids, tag, until = "", key = kp.privateKey, ts = Math.floor(Date.now() / 1000)) => { const nonce = crypto.randomBytes(12).toString("hex"), h = crypto.createHash("sha256").update([...uids].sort().join(",")).digest("hex");
  return {uids, tag, until, ts: String(ts), nonce, sig: crypto.sign(null, Buffer.from(["mileset-admin-v1", "mail-claim", tag, until, h, ts, nonce].join("|")), key).toString("base64")}; };
const asking = (uids, tag, mode, {at: when = Math.floor(Date.now() / 1000) + 60, signMode = mode} = {}) => { const ts = String(Math.floor(Date.now() / 1000)), nonce = crypto.randomBytes(12).toString("hex"), h = crypto.createHash("sha256").update([...uids].sort().join(",")).digest("hex"), dry = mode.startsWith("check");
  return {uids, tag, until: "", mode, ...(dry ? {at: String(when)} : {}), ts, nonce, sig: crypto.sign(null, Buffer.from(["mileset-admin-v1", "mail-claim" + (signMode ? "-" + signMode : ""), tag, "", h, ts, nonce, ...(dry ? [String(when)] : [])].join("|")), kp.privateKey).toString("base64")}; };
const claim = async b => { for (let k = 0; ; k++){ const r = await call("/api/admin/mail-claim", {method: "POST", headers: H, body: JSON.stringify(b)}); if (r.s !== 429 || k > 6) return r; await sleep(12000); } };   // the endpoint takes 10 a minute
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
      ('${id.Pushed}', 'first_workout', '${real(-0.1)}', 1, 'push'), ('${id.Free}', 'trial_end', '${real(-1.1)}', 1, 'mail');`);

  // 2. Vesper asks first
  const all = names.map(n => id[n]);
  ok((await claim(signed(all, "comeback_1", "", other.privateKey))).s === 401, "only Vesper's own key can ask");
  const g = signed(all, "comeback_1"); ok((await claim({...g, tag: "other_1"})).s === 401 && (await claim({...g, uids: [id.Free]})).s === 401, "changing the email's name or the members breaks the signature");
  ok((await claim(signed(all, "comeback_1", "", kp.privateKey, Math.floor(Date.now() / 1000) - 900))).s === 401, "an old request is refused");
  ok(sql("SELECT COUNT(*) AS n FROM lifecycle_mail WHERE kind LIKE 'v:%'")[0].n === 0, "a refused request writes nothing");
  mails.length = 0;
  const r = await claim(signed(all, "comeback_1", "trained")), got = new Set(r.j.allow);
  ok(r.s === 200 && got.has(id.Free) && got.has(id.Pushed) && got.has(id.Newbie) && got.size === 3, "allowed: a clear week, a phone notification today (not an email), a trial notice yesterday (doesn't count; one the same day does, tests/one_email_day.mjs), and someone who joined after Friday's email " + JSON.stringify(r.j.skip));
  ok(r.j.skip.week_full === 1 && r.j.skip.unanswered === 1 && r.j.skip.trained === 1 && r.j.skip.unsubscribed === 1 && r.j.skip.not_a_member === 2, "left out: already two this week, two unanswered, trained since, emails off, the owner and a test account");
  ok(!mails.length, "asking sends nothing");
  ok((await claim(g)).j.allow.length === 1 && (await claim(g)).s === 409, "without 'until trained' the member who trained is allowed; the same request can't be used twice");
  const r2 = await claim(signed([id.Free], "another_1"));
  ok(!r2.j.allow.length && r2.j.skip.too_soon === 1, "a second email the same day is refused");
  sql(`UPDATE lifecycle_mail SET sent_at = '${real(-9)}' WHERE kind = 'v:comeback_1'`);
  ok((await claim(signed([id.Free], "comeback_1"))).j.skip.already_sent === 1, "the same email never reaches someone twice");
  ok(!JSON.stringify(r.j).includes("@") && !JSON.stringify(r.j).includes("Free"), "the answer holds no address and no name");

  // 2b. an email Matthew asked for (Dec 26)
  const keep = sql("SELECT * FROM lifecycle_mail"), rows = () => sql("SELECT COUNT(*) AS n FROM lifecycle_mail")[0].n;
  sql(`DELETE FROM lifecycle_mail; UPDATE mail_sent SET sent_at = '${real(-1)}';
    INSERT INTO lifecycle_mail (user_id, kind, sent_at, ok, via) VALUES ('${id.Monday}', 'first_workout', '${real(-1)}', 1, 'mail'), ('${id.Twice}', 'nudge7', '${real(-30)}', 1, 'mail'), ('${id.Twice}', 'first_workout', '${real(-20)}', 1, 'mail'),
      ('${id.Trained}', 'v:other', '${real(0)}', 0, 'mail'), ('${id.Pushed}', 'trial_end', '${real(0)}', 1, 'mail')`);
  const n0 = rows(), look = await claim(asking(all, "ask_1", "check")), look2 = await claim(asking(all, "ask_1", "check-asked"));
  ok(look.s === 200 && !look.j.allow.length && look.j.held[id.Free] === "too_soon", "a look ahead at a normal email the day after the Friday email: everyone would be held, and why " + JSON.stringify(look.j.skip));
  ok(look2.s === 200 && look2.j.allow.length === 3 && rows() === n0, "the same look for one Matthew asked for: three would get it, and looking writes nothing " + JSON.stringify(look2.j.skip));
  ok((await claim(asking(all, "ask_1", "asked", {signMode: ""}))).s === 401 && (await claim({...signed(all, "ask_1"), mode: "asked"})).s === 401 && (await claim(asking(all, "ask_1", "asked", {signMode: "check-asked"}))).s === 401 && rows() === n0, "an ordinary request can't be turned into an asked-for one: the signature covers it");
  ok((await claim(asking(all, "ask_1", "anything"))).s === 400 && (await claim(asking(all, "ask_1", "check", {at: 1}))).s === 400, "an unknown mode or a time in the past is refused");
  const a1 = await claim(asking(all, "ask_1", "asked")), g1 = new Set(a1.j.allow);
  ok(a1.s === 200 && g1.size === 3 && g1.has(id.Free) && g1.has(id.Monday) && g1.has(id.Newbie), "asked for: sent the day after the Friday email and other emails " + JSON.stringify(a1.j.skip));
  ok(a1.j.skip.same_day === 2 && a1.j.skip.unsubscribed === 1 && a1.j.skip.unanswered === 1 && a1.j.skip.not_a_member === 2, "still held: emailed today (a trial notice counts), emails off, two with no workout, not a member");
  ok((await claim(asking([id.Free], "ask_2", "asked"))).j.skip.same_day === 1, "a second asked-for email the same day is held");
  ok((await claim(signed([id.Free], "auto_1"))).j.skip.too_soon === 1, "it counts toward the limits on automatic emails");
  sql(`DELETE FROM lifecycle_mail; UPDATE users SET created = '${real(0)}' WHERE id = '${id.Newbie}'`);
  ok((await claim(asking([id.Newbie], "ask_3", "asked"))).j.skip.same_day === 1, "someone who joined today already got the welcome");
  sql(`UPDATE users SET created = '${real(-1)}' WHERE id = '${id.Newbie}'`);
  // the App Store email: its day is its own, and nothing asked for pushes it out
  file = {id: "store-test", subject: "In the App Store", requires: "app_store", send_after_live: "2026-12-11T12:00:00Z", message: "Hey {name},\n\nMileset is in the App Store.\n\nThe Mileset Team"};
  const s1 = await claim(asking([id.Free], "ask_4", "asked")), s2 = await claim(asking([id.Free], "ask_4", "check-asked", {at: Math.floor(Date.now() / 1000) + (new Date(Date.now() + 3 * DAY - 5 * HOUR).getUTCDay() === 5 ? 4 : 3) * 86400}));   // never a Friday, whose own email counts
  ok(s1.j.skip.update_today === 1 && !s1.j.allow.length && rows() === 0, "while the App Store email is due, an asked-for email is held that day " + JSON.stringify(s1.j));
  ok(s2.j.allow.length === 1 && s2.j.maybe === "update_today", "a look at a later day says the App Store email could still be waiting then " + JSON.stringify(s2.j));
  ok((await claim(signed([id.Free], "plain_4"))).j.skip.too_soon === 1, "an ordinary request answers exactly as before");
  file = null; sql(`UPDATE mail_sent SET sent = 0, sent_at = '${real(0)}'`);
  ok((await claim(asking([id.Free], "ask_5", "asked"))).j.skip.update_today === 1, "held while an email to everyone is being sent");
  // next Friday, 3 PM Eastern: the Friday email has gone by then
  const fri = (() => { for (let x = Date.now() + 5 * DAY; ; x += HOUR) if (new Intl.DateTimeFormat("en-US", {timeZone: "America/New_York", weekday: "short", hour: "numeric", hour12: false}).format(x).replace(/\W+/g, " ") === "Fri 15") return Math.floor(x / 1000); })();
  sql(`UPDATE mail_sent SET sent = 8, sent_at = '${real(-9)}'`);
  ok((await claim(asking([id.Free], "ask_6", "check-asked", {at: fri}))).j.skip.same_day === 1 && (await claim(asking([id.Free], "ask_6", "check-asked", {at: fri - 6 * 3600}))).j.allow.length === 1, "a look at Friday afternoon counts the Friday email; Friday morning is clear");
  sql("DELETE FROM lifecycle_mail"); for (const k of keep) sql(`INSERT INTO lifecycle_mail (user_id, kind, sent_at, ok, via) VALUES ('${k.user_id}', '${k.kind}', '${k.sent_at}', ${k.ok == null ? "NULL" : k.ok}, '${k.via}')`);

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
