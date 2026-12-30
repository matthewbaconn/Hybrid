// The two gentle follow-up emails (api/worker.js softMails, Dec 23, 2026): a smaller first workout, and comeback. Runs its own
// local API on a throwaway database with a test key and a fake Resend: no live data, no real mail. Checks who gets each one, who
// doesn't, that each goes once, and that the daily list says the same thing before they go.
//   cd api && node ../tests/soft_mail.mjs
import {spawn, execFileSync} from "node:child_process";
import {mkdtempSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import http from "node:http";
import {d1exec} from "./d1_local.mjs";
let failed = 0;
const ok = (cond, msg) => { console.log((cond ? "ok " : "::error::") + msg); if (!cond) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const DAY = 864e5, H = {"Content-Type": "application/json", Origin: "http://localhost:8000"};
const profile = JSON.stringify({name: "T", goal: "half", start: "2026-12-07", raceDate: "2027-03-14", goalSec: 6240, weekly: 20, longest: 8, prDist: "10k", prSec: 2910, weight: 178, goalWeight: 172, lifts: 3, liftExp: "Some", days: [0, 1, 2, 3, 4, 5, 6], longDay: 6});
const names = ["Owner", "Small", "Trained", "Soon", "Old", "Strava", "Optout", "Failed", "Busy", "Away", "Gone", "Opened", "Ate", "Longgone", "Before", "Never", "Lull", "Lullopen", "Lullfood"];

async function run(port, NOW, body){
  const t = Date.parse(NOW), at = d => new Date(t + d * DAY).toISOString(), day = d => at(d).slice(0, 10), API = "http://127.0.0.1:" + port, mails = [];
  const mock = http.createServer((q, s) => { let b = ""; q.on("data", d => b += d); q.on("end", () => { try { const j = JSON.parse(b); for (const m of Array.isArray(j) ? j : [j]) if (!(m.headers && m.headers["X-Mileset-Copy"])) mails.push(m); } catch(e){}
    s.writeHead(q.url.startsWith("/outbox") ? 404 : 200, {"Content-Type": "application/json"}); s.end('{"id":"x"}'); }); }).listen(port + 1, "127.0.0.1");
  const dir = mkdtempSync(join(tmpdir(), "sm-")), sql = q => JSON.parse(d1exec(dir, q))[0].results;
  execFileSync("npx", ["wrangler", "d1", "migrations", "apply", "hybrid", "--local", "--persist-to", dir], {stdio: "ignore", env: {...process.env, CI: "1"}});
  const dev = spawn("npx", ["wrangler", "dev", "--port", String(port), "--local-upstream", "127.0.0.1:" + port, "--persist-to", dir, "--test-scheduled", "--var", "MAIL_NOW:" + NOW, "--var", "WEEKLY_NOW:" + new Date(t - 36e5).toISOString(),
    "--var", "NEWS_URL:http://127.0.0.1:1/none", "--var", "OUTBOX_URL:http://127.0.0.1:" + (port + 1) + "/outbox", "--var", "RESEND_API_KEY:test", "--var", "RESEND_URL:http://127.0.0.1:" + (port + 1) + "/emails"], {stdio: process.env.SM_DEBUG ? "inherit" : "ignore", detached: true});
  try {
    for (let i = 0; i < 40; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await sleep(1500); }
    const id = {};
    for (const n of names) await fetch(API + "/api/signup", {method: "POST", headers: H, body: JSON.stringify({email: n.toLowerCase() + "@sm.test", password: "Soft-mail-123!", name: n, agree: true})}).catch(() => {});
    await sleep(1500);
    for (const r of sql("SELECT id, name FROM users")) id[r.name] = r.id;
    const first = (n, d, good = 1, via = "mail") => `INSERT INTO lifecycle_mail (user_id, kind, sent_at, ok, via) VALUES ('${id[n]}', 'first_workout', '${at(d)}', ${good}, '${via}');`;
    const done = (n, d) => `INSERT INTO done (user_id, key) VALUES ('${id[n]}', '${day(d)}-0');`;
    sql(`INSERT OR IGNORE INTO not_members (user_id, why, created) VALUES ('${id.Owner}', 'owner', '${at(0)}'); DELETE FROM lifecycle_mail; DELETE FROM mail_sent; UPDATE users SET created = '${at(-9)}', last_seen = NULL;` +
      names.map(n => `INSERT INTO profiles (user_id, data, updated) VALUES ('${id[n]}', '${n === "Away" ? JSON.stringify({...JSON.parse(profile), pauses: [{from: day(-12), to: day(9)}]}) : profile}', '${at(-9)}'); INSERT INTO settings (user_id, data) VALUES ('${id[n]}', '{"tz":"America/New_York"}') ON CONFLICT (user_id) DO UPDATE SET data = excluded.data;`).join("") +
      // never trained, first reminder a while ago
      first("Small", -8) + first("Trained", -8) + done("Trained", -1) + first("Soon", -5) + first("Old", -15) + first("Strava", -8) + first("Optout", -8) + first("Failed", -8, 0) + first("Busy", -8, 1, "push") +
      `INSERT INTO strava_links (user_id, athlete_id, access_token, refresh_token, expires_at) VALUES ('${id.Strava}', '1', 'x', 'x', 1); UPDATE users SET no_mail = 1 WHERE id = '${id.Optout}';` +
      `INSERT INTO lifecycle_mail (user_id, kind, sent_at, ok) VALUES ('${id.Busy}', 'v:hello', '${at(-1)}', 1);` +
      // trained before, then quiet
      `UPDATE users SET created = '${at(-40)}' WHERE id IN (${["Away", "Gone", "Opened", "Ate", "Before", "Never"].map(n => "'" + id[n] + "'").join(",")}); UPDATE users SET created = '${at(-90)}' WHERE id = '${id.Longgone}';` +
      done("Lull", -5) + done("Lullopen", -5) + done("Lullfood", -5) + `UPDATE users SET last_seen = '${at(-1)}' WHERE id = '${id.Lullopen}';` + `INSERT INTO food (id, user_id, date, meal, name, created) VALUES ('f2', '${id.Lullfood}', '${day(-1)}', 'breakfast', 'Eggs', '${at(-1)}');` +
      done("Away", -14) + done("Gone", -14) + done("Opened", -14) + done("Ate", -14) + done("Longgone", -70) + done("Before", -14) +
      `UPDATE users SET last_seen = '${at(-14)}' WHERE id IN ('${id.Gone}', '${id.Away}', '${id.Ate}'); UPDATE users SET last_seen = '${at(-2)}' WHERE id = '${id.Opened}'; UPDATE users SET last_seen = '${at(-70)}' WHERE id = '${id.Longgone}';` +
      `INSERT INTO food (id, user_id, date, meal, name, created) VALUES ('f1', '${id.Ate}', '${day(-3)}', 'breakfast', 'Eggs', '${at(-3)}'); INSERT INTO lifecycle_mail (user_id, kind, sent_at, ok) VALUES ('${id.Before}', 'comeback_x', '${at(-30)}', 1);`);
    const box = "cd".repeat(32); sql(`INSERT INTO hq_box (box, d, iv, ct, created) VALUES ('${box}', 'tel', 'iv', 'ct', '${at(0)}')`);
    const tick = async () => { for (let k = 0; k < 4; k++){ try { if ((await fetch(API + "/__scheduled?cron=*+*+*+*+*")).ok) break; } catch(e){} await sleep(1000); } await sleep(4000); };
    const list = async () => ((await (await fetch(API + "/api/mail-today?box=" + box)).json()).emails || []);
    await body({mails, sql, tick, list, id, to: s => mails.filter(m => s.test(m.subject || "")).map(m => m.to[0].split("@")[0]).sort().join()});
  } finally { try { process.kill(-dev.pid); } catch(e){} mock.close(); rmSync(dir, {recursive: true, force: true}); }
}
try {
  await run(8851, "2027-01-05T14:30:00.000Z", async ({mails, sql, tick, list, to}) => {   // Tuesday, 9:30 AM Eastern
    const L = await list(), by = n => L.find(e => e.email === n) || {};
    ok(by("A smaller first workout").members === 1 && by("Comeback").members === 1 && by("Comeback").status === "due" && by("Comeback").time === "9:00am", "the list for the day names both, with counts and time " + JSON.stringify(L));
    mails.length = 0; await tick();
    ok(to(/smaller first workout/) === "small", "smaller first workout: only the member a week past the first reminder with no workout (" + to(/smaller first workout/) + ")");
    ok(to(/next workout is small/) === "lull", "lull: only the member who trained 5 days ago and has been quiet since; not the one who opened the app or logged a meal (" + to(/next workout is small/) + ")");
    ok(to(/Ready when you are/) === "gone", "comeback: only the member who trained, then went quiet; not on time off, still opening the app, logging food, gone over 60 days, or emailed one 30 days ago (" + to(/Ready when you are/) + ")");
    const m = mails.find(x => /smaller/.test(x.subject)) || {};
    ok(/The Mileset Team/.test(m.text || "") && /unsubscribe/i.test(m.text || "") && m.headers && m.headers["List-Unsubscribe"], "signed The Mileset Team, with an unsubscribe link and header");
    ok(sql("SELECT COUNT(*) AS n FROM lifecycle_mail WHERE ok = 1 AND via = 'mail' AND kind IN ('first_workout2', 'comeback_2027-01-05', 'lull')")[0].n === 3, "both are in the record");
    const n = mails.length; await tick(); ok(mails.length === n, "a second run sends nothing more");
    const s = (await list()).filter(e => /smaller|Comeback|small next/.test(e.email)); ok(s.length === 3 && s.every(e => e.status === "sent" && e.members === 1), "and the list now says sent " + JSON.stringify(s));
  });
  await run(8855, "2027-01-08T14:30:00.000Z", async ({mails, tick, to}) => {   // Friday
    mails.length = 0; await tick(); ok(!to(/smaller first|Ready when|first workout is ready|next workout is small/), "none of them go out on a Friday"); });
} catch(e){ ok(false, "test crashed: " + (e && e.stack)); }
console.log(failed ? `soft mail: ${failed} FAILED` : "soft mail: all checks pass");
process.exit(failed ? 1 : 0);
