// The race week email (api/race_mail.mjs, Dec 23, 2026). The rules first, then a local API with a throwaway database, a test key and a
// fake Resend: no live data, no real mail.   cd api && node ../tests/race_mail.mjs
import {spawn, execFileSync} from "node:child_process";
import {mkdtempSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import http from "node:http";
import {d1exec} from "./d1_local.mjs";
import {raceSendDay, raceOf, filledIn, raceContent} from "../api/race_mail.mjs";
let failed = 0;
const ok = (cond, msg) => { console.log((cond ? "ok " : "::error::") + msg); if (!cond) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
ok(["2027-01-31", "2027-01-30", "2027-01-29", "2027-01-28", "2027-01-27", "2027-01-26", "2027-02-01"].map(raceSendDay).join() === "2027-01-27,2027-01-26,2027-01-25,2027-01-25,2027-01-25,2027-01-21,2027-01-28", "four days before; a Friday moves to Thursday, a weekend to Monday");
ok(filledIn({raceDate: "2027-03-02"}, "2026-12-08T10:00:00Z") && !filledIn({raceDate: "2027-03-07"}, "2026-12-08T10:00:00Z") && !filledIn({raceDate: "2027-03-02", raceName: "City Half"}, "2026-12-08T10:00:00Z"), "the date setup fills in isn't taken for a race, unless a race was picked by name");
ok(raceOf({goal: "everyday", raceDate: "2027-02-28"}) === null && raceOf({goal: "half", raceDate: "2027-01-24"}) === null && raceOf({goal: "half", raceDate: "x"}) === null, "no race goal, a bad date or a race before it starts: nothing");
for (const g of ["half", "marathon", "hyrox", "tri_full", "swim", "bike"]){ const c = raceContent({name: "Sam Lee", race: raceOf({goal: g, raceDate: "2027-02-28"}), unsub: "https://x/u"});
  ok(c.subject === "It's race week, Sam" && /is on Sunday, February 28\./.test(c.text) && /rice, pasta and bread/.test(c.text) === ["marathon", "tri_full"].includes(g) && !/undefined|[—–]/.test(c.text + c.html), g + ": the words fit, with the extra food line only for long races"); }

const NOW = "2027-01-27T14:30:00.000Z", t = Date.parse(NOW), at = d => new Date(t + d * 864e5).toISOString(), PORT = 8871, API = "http://127.0.0.1:" + PORT, mails = [];   // Wednesday, 9:30 AM Eastern
const H = {"Content-Type": "application/json", Origin: "http://localhost:8000"};
const prof = o => JSON.stringify({name: "T", goal: "half", start: "2026-12-07", raceDate: "2027-01-31", goalSec: 6240, weekly: 20, longest: 8, prDist: "10k", prSec: 2910, weight: 178, goalWeight: 172, lifts: 3, liftExp: "Some", days: [0, 1, 2, 3, 4, 5, 6], longDay: 6, ...o});
const names = ["Owner", "Racer", "Later", "Filled", "Away", "Gone", "Optout", "Full", "Had", "West", "Waits", "Small"];
const mock = http.createServer((q, s) => { let b = ""; q.on("data", d => b += d); q.on("end", () => { try { const j = JSON.parse(b); for (const m of Array.isArray(j) ? j : [j]) if (!(m.headers && m.headers["X-Mileset-Copy"])) mails.push(m); } catch(e){}
  s.writeHead(q.url.startsWith("/outbox") ? 404 : 200, {"Content-Type": "application/json"}); s.end('{"id":"x"}'); }); }).listen(PORT + 1, "127.0.0.1");
const dir = mkdtempSync(join(tmpdir(), "rm-")), sql = q => JSON.parse(d1exec(dir, q))[0].results;
execFileSync("npx", ["wrangler", "d1", "migrations", "apply", "hybrid", "--local", "--persist-to", dir], {stdio: "ignore", env: {...process.env, CI: "1"}});
const dev = spawn("npx", ["wrangler", "dev", "--port", String(PORT), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir, "--test-scheduled", "--var", "MAIL_NOW:" + NOW, "--var", "WEEKLY_NOW:" + new Date(t - 36e5).toISOString(),
  "--var", "NEWS_URL:http://127.0.0.1:1/none", "--var", "OUTBOX_URL:http://127.0.0.1:" + (PORT + 1) + "/outbox", "--var", "RESEND_API_KEY:test", "--var", "RESEND_URL:http://127.0.0.1:" + (PORT + 1) + "/emails"], {stdio: process.env.RM_DEBUG ? "inherit" : "ignore", detached: true});
try {
  for (let i = 0; i < 40; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await sleep(1500); }
  for (const n of names) await fetch(API + "/api/signup", {method: "POST", headers: H, body: JSON.stringify({email: n.toLowerCase() + "@rm.test", password: "Race-mail-123!", name: n, agree: true})}).catch(() => {});
  await sleep(1500);
  const id = Object.fromEntries(sql("SELECT id, name FROM users").map(r => [r.name, r.id]));
  const own = {Later: {raceDate: "2027-02-14"}, Filled: {raceDate: at(-9 + 84).slice(0, 10)}, Away: {pauses: [{from: "2027-01-25", to: "2027-02-05"}]}, Waits: {raceDate: "2027-02-06"}, Small: {raceDate: "2027-03-14"}};
  sql(`INSERT OR IGNORE INTO not_members (user_id, why, created) VALUES ('${id.Owner}', 'owner', '${at(0)}'); DELETE FROM lifecycle_mail; DELETE FROM mail_sent; UPDATE users SET created = '${at(-40)}', last_seen = '${at(-1)}';` +
    names.map(n => `INSERT INTO profiles (user_id, data, updated) VALUES ('${id[n]}', '${prof(own[n] || {})}', '${at(-9)}'); INSERT INTO settings (user_id, data) VALUES ('${id[n]}', '{"tz":"${n === "West" ? "America/Los_Angeles" : "America/New_York"}"}') ON CONFLICT (user_id) DO UPDATE SET data = excluded.data;`).join("") +
    `UPDATE users SET last_seen = '${at(-20)}' WHERE id = '${id.Gone}'; UPDATE users SET no_mail = 1 WHERE id = '${id.Optout}'; UPDATE users SET created = '${at(-9)}' WHERE id = '${id.Filled}';` +
    `INSERT INTO lifecycle_mail (user_id, kind, sent_at, ok) VALUES ('${id.Full}', 'v:a', '${at(-6)}', 1), ('${id.Full}', 'v:b', '${at(-3)}', 1), ('${id.Had}', 'race_2027-01-31', '${at(-1)}', 1), ('${id.Waits}', 'first_workout', '${at(-8)}', 1), ('${id.Small}', 'first_workout', '${at(-8)}', 1);` +
    names.filter(n => !["Waits", "Small"].includes(n)).map(n => `INSERT INTO done (user_id, key) VALUES ('${id[n]}', '${at(-2).slice(0, 10)}-0');`).join(""));
  const box = "cd".repeat(32); sql(`INSERT INTO hq_box (box, d, iv, ct, created) VALUES ('${box}', 'tel', 'iv', 'ct', '${at(0)}')`);
  const tick = async () => { for (let k = 0; k < 4; k++){ try { if ((await fetch(API + "/__scheduled?cron=*+*+*+*+*")).ok) break; } catch(e){} await sleep(1000); } await sleep(4000); };
  const list = async () => ((await (await fetch(API + "/api/mail-today?box=" + box)).json()).emails || []), who = s => mails.filter(m => s.test(m.subject || "")).map(m => m.to[0].split("@")[0]).sort().join();
  const L = (await list()).find(e => e.email === "Race week") || {};
  ok(L.members === 2 && L.status === "due" && L.time === "8:30am to 12:00pm" || L.members === 2 && L.status === "due" && /to 12:00pm$/.test(L.time), "the list for the day has it, with the count and times " + JSON.stringify(L));
  mails.length = 0; await tick();
  ok(who(/race week/) === "racer", "only the member with a race on Sunday, 9 AM their time: not a later race, a filled-in date, time off, two quiet weeks, unsubscribed, two emails this week, already sent, or 6:30 AM out west (" + who(/race week/) + ")");
  ok(who(/smaller first workout/) === "small", "another reminder waits when a race email is due within a week (" + who(/smaller first workout/) + ")");
  const m = mails.find(x => /race week/.test(x.subject)) || {};
  ok(/Your half marathon is on Sunday, January 31/.test(m.text || "") && m.headers && m.headers["List-Unsubscribe"], "their own race and date, with an unsubscribe header");
  const n = mails.length; await tick(); ok(mails.length === n, "a second run sends nothing more");
} catch(e){ ok(false, "test crashed: " + (e && e.stack)); }
finally { try { process.kill(-dev.pid); } catch(e){} mock.close(); rmSync(dir, {recursive: true, force: true}); }
console.log(failed ? `race mail: ${failed} FAILED` : "race mail: all checks pass");
process.exit(failed ? 1 : 0);
