// First-workout reminder test (B7). Runs its own local API with a fake email service and a throwaway local database,
// so it never touches live data or sends real mail. Checks: a member 12+ hours in whose plan is 2+ hours old and never checked off
// or synced a workout gets exactly ONE reminder, ever; members who trained, just built a plan, unsubscribed, or are
// test (@example.com) accounts get nothing. A push that reaches no phone falls back to the email (Dec 6).
//   cd api && node ../tests/first_workout.mjs
import http from "node:http";
import {spawn, execFileSync} from "node:child_process";
import {mkdtempSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";

const PORT = 8792, MOCK = 9912, API = "http://127.0.0.1:" + PORT;
let failed = 0;
const ok = (cond, msg) => { console.log((cond ? "ok " : "::error::") + msg); if (!cond) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));

const mails = [];   // fake Resend: record every email
const mock = http.createServer((req, res) => { let b = ""; req.on("data", c => b += c); req.on("end", () => { try { mails.push(JSON.parse(b)); } catch(e){} res.writeHead(200, {"Content-Type": "application/json"}); res.end('{"id":"m"}'); }); }).listen(MOCK, "127.0.0.1");

const dir = mkdtempSync(join(tmpdir(), "fw-"));
const sql = q => JSON.parse(execFileSync("npx", ["wrangler", "d1", "execute", "hybrid", "--local", "--persist-to", dir, "--json", "--command", q], {encoding: "utf8", stdio: ["ignore", "pipe", "ignore"]}))[0].results;
execFileSync("npx", ["wrangler", "d1", "migrations", "apply", "hybrid", "--local", "--persist-to", dir], {stdio: "ignore", env: {...process.env, CI: "1"}});
const dev = spawn("npx", ["wrangler", "dev", "--port", String(PORT), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir, "--test-scheduled",
  "--var", "RESEND_API_KEY:test", "--var", "RESEND_URL:http://127.0.0.1:" + MOCK + "/emails", "--var", "OUTBOX_URL:http://127.0.0.1:" + MOCK + "/none"], {stdio: process.env.FW_DEBUG ? "inherit" : "ignore", detached: true});
const stop = () => { try { process.kill(-dev.pid); } catch(e){} mock.close(); rmSync(dir, {recursive: true, force: true}); };

// a time zone where it's about noon right now, so the 9 am-7 pm window is open
let off = 12 - new Date().getUTCHours(); if (off > 12) off -= 24; if (off < -11) off += 24;
const tz = off === 0 ? "Etc/GMT" : "Etc/GMT" + (off > 0 ? "-" : "+") + Math.abs(off);
const day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const mon = (() => { const d = new Date(); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7) - 14); return d.toISOString().slice(0, 10); })();
const profile = JSON.stringify({name: "T", goal: "half", start: mon, raceDate: day(70), goalSec: 6240, weekly: 20, longest: 8, prDist: "10k", prSec: 2910, weight: 178, goalWeight: 172, lifts: 3, liftExp: "Some", days: [0, 1, 2, 3, 4, 5, 6], longDay: 6});

try {
  for (let i = 0; i < 40; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await sleep(1500); }
  const signup = async (email, name) => { const r = await fetch(API + "/api/signup", {method: "POST", headers: {"Content-Type": "application/json", Origin: "http://localhost:8000"}, body: JSON.stringify({email, password: "first-workout-123", name, agree: true})}); return (await r.json()).token; };
  const t0 = Date.now();
  await signup("owner-" + t0 + "@fw.test", "Owner");   // oldest real account = the owner, never counted
  for (const k of ["due", "trained", "fresh", "tweaked", "unsub", "robot", "imported", "synced", "recent"]) ok(!!(await signup((k === "robot" ? "robot-" + t0 + "@example.com" : k + "-" + t0 + "@fw.test"), k[0].toUpperCase() + k.slice(1))), "signed up " + k);
  const id = {}; for (const r of sql("SELECT id, name FROM users")) id[r.name] = r.id;
  sql(`INSERT OR IGNORE INTO not_members (user_id, why, created) VALUES ('${id.Owner}', 'owner', '${day(0)}');
       UPDATE lifecycle_mail SET sent_at = '${day(-10)}';`);
  const p = profile.replace(/'/g, "''");
  for (const n of ["Owner", "Due", "Trained", "Fresh", "Tweaked", "Unsub", "Robot", "Imported", "Synced", "Recent"]){
    sql(`INSERT INTO profiles (user_id, data, updated) VALUES ('${id[n]}', '${p}', '${n === "Fresh" ? new Date().toISOString() : n === "Tweaked" ? day(-2) + "T12:00:00.000Z" : n === "Recent" ? new Date(Date.now() - 3 * 36e5).toISOString() : day(-5) + "T12:00:00.000Z"}');
         INSERT INTO settings (user_id, data) VALUES ('${id[n]}', '{"tz":"${tz}"}') ON CONFLICT (user_id) DO UPDATE SET data = excluded.data;`);
  }
  sql(`INSERT INTO done (user_id, key) VALUES ('${id.Trained}', '${day(-2)}-0'); UPDATE users SET no_mail = 1 WHERE id = '${id.Unsub}'; UPDATE users SET created = '${day(-6)}T00:00:00.000Z'; UPDATE users SET created = '${new Date(Date.now() - 13 * 36e5).toISOString()}' WHERE id = '${id.Recent}';
       INSERT INTO activities (id, user_id, source, ext_id, date, type, name, created) VALUES ('fw-imp', '${id.Imported}', 'garmin', 'g1', '${day(-10)}', 'run', 'Old run', '${day(-6)}');
       INSERT INTO push_subs (endpoint, user_id, p256dh, auth, created) VALUES ('https://push.invalid/fw-r', '${id.Recent}', 'k', 'a', '${day(-3)}'), ('https://push.invalid/fw-u', '${id.Unsub}', 'k', 'a', '${day(-3)}');
       INSERT INTO activities (id, user_id, source, ext_id, date, type, name, created) VALUES ('fw-syn', '${id.Synced}', 'garmin', 'g2', '${day(-1)}', 'run', 'New run', '${day(-1)}');`);
  mails.length = 0;

  // the first request after the database is edited from outside can hit a closed keep-alive socket: retry it
  const tick = async () => { for (let k = 0; k < 4; k++){ try { if ((await fetch(API + "/__scheduled?cron=*+*+*+*+*")).ok) break; } catch(e){} await sleep(1000); } await sleep(4000); };
  await tick();
  const to = e => mails.filter(m => (m.to || []).some(x => x.startsWith(e + "-")) && /first workout/i.test(m.subject || ""));
  ok(to("due").length === 1, "member with a 5-day-old plan and no workout got one reminder (" + to("due").length + ")");
  const m = to("due")[0] || {};
  ok(/Your first workout, Due/.test(m.subject || ""), "subject: " + m.subject);
  ok(/I did it/.test(m.text || "") && /Matthew/.test(m.text || "") && /Unsubscribe/.test(m.text || ""), "body names the one tap, is signed Matthew, has unsubscribe");
  // Nov 28: from about 12 h after sign-up and 2 h after the last plan edit; link on the new domain, tagged
  ok(/Your Mileset plan is ready/.test(m.text || "") && !/few days/.test(m.text || ""), "copy says the plan is ready, not ready for a few days");
  ok((m.text || "").includes("https://app.milesetapp.com/?src=x-nudge-auto&m=1#today") && (m.html || "").includes("https://app.milesetapp.com/?src=x-nudge-auto&amp;m=1#today"), "button and text link go to app.milesetapp.com with ?src=x-nudge-auto");
  ok(to("recent").length === 1, "member who signed up 13 h ago and last edited the plan 3 h ago got one reminder (" + to("recent").length + ")");
  ok(to("trained").length === 0, "member who checked off a workout got nothing");
  ok(to("fresh").length === 0, "member who just built a plan got nothing");
  ok(to("tweaked").length === 1, "member who changed their plan 2 days ago (a member for 6 days) still gets the reminder");
  ok(to("unsub").length === 0, "unsubscribed member got nothing");
  // Nov 26 (incident activation-none-trained): a watch history import from before sign-up is not a first workout
  ok(to("imported").length === 1, "member whose only workouts were imported from before sign-up still gets the reminder (" + to("imported").length + ")");
  ok(to("synced").length === 0, "member with a synced workout after sign-up got nothing");
  ok(to("owner").length === 0 && to("robot").length === 0, "owner and test accounts got nothing");
  ok(sql(`SELECT COUNT(*) AS n FROM lifecycle_mail WHERE kind = 'first_workout' AND ok = 1 AND user_id = '${id.Due}'`)[0].n === 1, "recorded once in lifecycle_mail");
  // Dec 6: Recent and Unsub also have a push subscription. This test API has no push keys, so their push reaches no
  // phone: Recent gets the email instead (counted above), Unsub (unsubscribed) gets nothing, and both are recorded truthfully
  const fw = n => sql(`SELECT ok FROM lifecycle_mail WHERE kind = 'first_workout' AND user_id = '${id[n]}'`)[0];
  ok(fw("Recent") && fw("Recent").ok === 1, "member whose push reached no phone got the email instead, recorded as sent");
  ok(fw("Unsub") && fw("Unsub").ok === 0, "unsubscribed member whose push reached no phone got no email, recorded as not sent");
  const fe = sql("SELECT ok, detail FROM events WHERE kind = 'first_workout' AND detail LIKE 'push failed%' ORDER BY detail");
  ok(JSON.stringify(fe) === JSON.stringify([{ok: 1, detail: "push failed, mail"}, {ok: 0, detail: "push failed, mail skipped"}]), "events say what happened (" + JSON.stringify(fe) + ")");
  await tick();
  ok(to("due").length === 1, "second cron run: still only one reminder, ever");
  ok(sql(`SELECT COUNT(*) AS n FROM done`)[0].n === 1 && sql(`SELECT COUNT(*) AS n FROM profiles`)[0].n === 10 && sql(`SELECT COUNT(*) AS n FROM activities`)[0].n === 2, "member data unchanged");
} catch(e){ ok(false, "test crashed: " + (e && e.message)); }
stop();
console.log(failed ? failed + " check(s) failed" : "ALL PASS");
process.exit(failed ? 1 : 0);
