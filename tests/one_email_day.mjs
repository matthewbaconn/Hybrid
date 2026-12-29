// Nobody gets two emails in one day, whichever comes first (Dec 29, 2026). Runs its own local API on a throwaway database with a test key
// and a fake Resend, Apple lookup and outbox: no live data, no real mail. Checks: the automatic one-person emails wait when an update to
// everyone or a trial notice is still due that day, but not while the App Store email only waits for Apple; an update leaves out members
// already emailed that day and reaches each of them once, the next day; a trial notice waits a day only when there's time.
//   cd api && node ../tests/one_email_day.mjs
import {spawn, execFileSync} from "node:child_process";
import {mkdtempSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import http from "node:http";
import {d1exec} from "./d1_local.mjs";

let failed = 0;
const ok = (cond, msg) => { console.log((cond ? "ok " : "::error::") + msg); if (!cond) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms)), DAY = 864e5, HOUR = 36e5, H = {"Content-Type": "application/json", Origin: "http://localhost:8000"};
const TUE = Date.parse("2027-01-05T14:30:00.000Z"), at = h => new Date(TUE + h * HOUR).toISOString(), date = d => at(d * 24).slice(0, 10);   // Tuesday, 9:30 AM Eastern
const names = ["Owner", "Small", "Gone", "Plain", "Joined", "Trial", "Quiet", "Pushed"], mails = [], id = {};
let file = null, live = false;
const mock = http.createServer((q, s) => { let b = ""; q.on("data", d => b += d); q.on("end", () => {
  s.writeHead(q.url.startsWith("/outbox") && !file ? 404 : 200, {"Content-Type": "application/json"});
  if (q.url.startsWith("/outbox")) return s.end(JSON.stringify(file || {}));
  if (q.url.startsWith("/lookup")) return s.end(JSON.stringify({results: live ? [{bundleId: "com.test.app", releaseDate: "2026-12-01T00:00:00Z", trackViewUrl: "https://apps.apple.com/us/app/x/id1"}] : []}));
  const j = JSON.parse(b); for (const m of Array.isArray(j) ? j : [j]) if (!(m.headers && m.headers["X-Mileset-Copy"])) mails.push(m); s.end('{"id":"x"}'); }); }).listen(8882, "127.0.0.1");
const dir = mkdtempSync(join(tmpdir(), "oe-")), sql = q => JSON.parse(d1exec(dir, q))[0].results;
const to = s => mails.filter(m => s.test(m.subject || "")).map(m => m.to[0].split("@")[0]).sort().join();
const profile = JSON.stringify({name: "T", goal: "half", start: "2026-12-07", raceDate: "2027-03-14", goalSec: 6240, weekly: 20, longest: 8, prDist: "10k", prSec: 2910, weight: 178, goalWeight: 172, lifts: 3, liftExp: "Some", days: [0, 1, 2, 3, 4, 5, 6], longDay: 6});
const m = (n, kind, h, via = "mail") => `INSERT INTO lifecycle_mail (user_id, kind, sent_at, ok, via) VALUES ('${id[n]}', '${kind}', '${at(h)}', 1, '${via}');`;
const trial = (n, h) => `UPDATE users SET source = 'apple', plan = 'paid', trial = 1, expires_at = '${at(h)}' WHERE id = '${id[n]}';`;
const SMALL = /smaller first workout/, GONE = /Ready when you are/, NEWS = /In the App Store/, TRIAL = /trial/i;

async function server(port, now, body){
  const API = "http://127.0.0.1:" + port, v = {MAIL_NOW: now, WEEKLY_NOW: now, NEWS_URL: "http://127.0.0.1:1/none", OUTBOX_URL: "http://127.0.0.1:8882/outbox", APP_LOOKUP_URL: "http://127.0.0.1:8882/lookup",
    APPLE_BUNDLE_ID: "com.test.app", PAYWALL_ENABLED: "on", PAYWALL_FROM: "2020-01-01T00:00:00Z", RESEND_API_KEY: "test", RESEND_URL: "http://127.0.0.1:8882/emails"};
  const dev = spawn("npx", ["wrangler", "dev", "--port", String(port), "--local-upstream", "127.0.0.1:" + port, "--persist-to", dir, "--test-scheduled", ...Object.entries(v).flatMap(([k, x]) => ["--var", k + ":" + x])], {stdio: process.env.OE_DEBUG ? "inherit" : "ignore", detached: true});
  const tick = async () => { mails.length = 0; for (let k = 0; k < 4; k++){ try { if ((await fetch(API + "/__scheduled?cron=*+*+*+*+*")).ok) break; } catch(e){} await sleep(1000); } await sleep(3500); };
  try { for (let i = 0; i < 40; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await sleep(1000); } await body(tick, API); }
  finally { try { process.kill(-dev.pid); } catch(e){} await sleep(1500); }
}
try {
  execFileSync("npx", ["wrangler", "d1", "migrations", "apply", "hybrid", "--local", "--persist-to", dir], {stdio: "ignore", maxBuffer: 64 << 20, env: {...process.env, CI: "1"}});
  await server(8881, at(0), async (tick, API) => {
    for (const n of names) await fetch(API + "/api/signup", {method: "POST", headers: H, body: JSON.stringify({email: n.toLowerCase() + "@oe.test", password: "One-email-123!", name: n, agree: true})}).catch(() => {});
    await sleep(1500);
    for (const r of sql("SELECT id, name FROM users")) id[r.name] = r.id;
    const base = `DELETE FROM lifecycle_mail; DELETE FROM mail_sent; DELETE FROM app_config;` + m("Small", "first_workout", -8 * 24);
    sql(`INSERT OR IGNORE INTO not_members (user_id, why, created) VALUES ('${id.Owner}', 'owner', '${at(0)}'); UPDATE users SET created = '${at(-9 * 24)}', last_seen = '${at(-9 * 24)}'; UPDATE users SET created = '${at(-50 * 24)}' WHERE id = '${id.Owner}'; UPDATE users SET created = '${at(-3)}' WHERE id = '${id.Joined}';` +
      `UPDATE users SET created = '${at(-40 * 24)}', last_seen = '${at(-14 * 24)}' WHERE id = '${id.Gone}'; INSERT INTO done (user_id, key) VALUES ('${id.Gone}', '${date(-14)}-0');` +
      names.map(n => `INSERT INTO settings (user_id, data) VALUES ('${id[n]}', '{"tz":"America/New_York"}') ON CONFLICT (user_id) DO UPDATE SET data = excluded.data;`).join("") +
      ["Small", "Gone"].map(n => `INSERT INTO profiles (user_id, data, updated) VALUES ('${id[n]}', '${profile}', '${at(-9 * 24)}');`).join("") + base);

    file = {id: "later-today", subject: "Later today", send_after: at(5.5), message: "Hey {name},\n\nAn update for everyone.\n\nThe Mileset Team"};
    await tick(); ok(!to(SMALL) && !to(GONE) && !to(/Later today/), "an update to everyone is due at 3 PM: the one-person emails wait (" + to(/./) + ")");

    file = null; sql(trial("Small", 40)); await tick();
    ok(!to(SMALL) && to(GONE) === "gone" && to(TRIAL) === "small", "a trial notice is due today: that member gets only the notice, others get theirs (" + to(/./) + ")");
    await tick(); ok(!mails.length, "and nothing more to them later that day (" + to(/./) + ")");

    file = {id: "store-news", subject: "In the App Store", requires: "app_store", send_after_live: "2027-01-01T14:00:00Z", message: "Hey {name},\n\nMileset is in the App Store.\n\nThe Mileset Team"};
    sql(base + `UPDATE users SET source = NULL, plan = 'free', trial = 0, expires_at = NULL WHERE id = '${id.Small}';` + trial("Trial", 45) + m("Pushed", "first_workout", -1, "push")); await tick();
    ok(to(SMALL) === "small" && to(GONE) === "gone" && to(TRIAL) === "trial" && !to(NEWS), "the App Store email only waits for Apple: nobody is held (" + to(/./) + ")");
    live = true; await tick();
    ok(to(NEWS) === "owner,plain,pushed,quiet", "Apple says yes later that day: it leaves out those already emailed or who joined today; a phone notification doesn't count (" + to(NEWS) + ")");
    ok(mails.length === 4, "and nobody gets anything else"); await tick(); ok(!mails.length, "a second run the same day sends nothing");
  });
  sql(m("Gone", "v:hello", 22) + trial("Plain", 24 + 52) + trial("Quiet", 24 + 45) + m("Plain", "v:a", 23.5) + m("Quiet", "v:b", 23.5));
  await server(8883, at(24), async tick => {   // Wednesday, 9:30 AM
    await tick();
    ok(to(NEWS) === "joined,small,trial", "the next day the members left out get it; one emailed this morning waits another day (" + to(NEWS) + ")");
    ok(to(TRIAL) === "quiet", "a trial notice waits a day when they were emailed today and there's time, and goes anyway when there isn't (" + to(TRIAL) + ")");
    await tick(); ok(!mails.length, "once each (" + to(/./) + ")");
  });
  await server(8884, at(48), async tick => {   // Thursday, 9:30 AM
    await tick(); ok(to(NEWS) === "gone" && to(TRIAL) === "plain", "Thursday: the last one gets it, and the trial notice that waited goes out (" + to(/./) + ")");
    ok(!sql("SELECT 1 AS x FROM app_config WHERE key LIKE 'mail_late:%'").length && sql("SELECT COUNT(*) AS n FROM lifecycle_mail WHERE kind = 'u:store-news' AND ok = 1")[0].n === 4, "the waiting list is empty and all four are in the record");
  });
} catch(e){ ok(false, "test crashed: " + (e && e.stack)); } finally { mock.close(); rmSync(dir, {recursive: true, force: true}); }
console.log(failed ? `one email a day: ${failed} FAILED` : "one email a day: all checks pass");
process.exit(failed ? 1 : 0);
