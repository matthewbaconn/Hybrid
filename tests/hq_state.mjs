// HQ v2 live state endpoint (Nov 29, 2026): GET /api/hq-state?box=<mailbox>. Runs its own local API on a throwaway
// local database, so it never touches live data. Checks: a made-up or malformed mailbox gets nothing; a mailbox Vesper
// writes to gets the whole state; Founding 100, activation, week-1/week-2 retention and the 72-hour stalled count use
// real members only (the owner and @example.com robots never count); Vesper's rows come back sealed and untouched;
// nothing in the answer is a member's name, email or id; the not-connected list is there; and it changes no data.
//   cd api && node ../tests/hq_state.mjs
import {spawn, execFileSync} from "node:child_process";
import {mkdtempSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {d1exec} from "./d1_local.mjs";
import {aiCostsBlock} from "../api/ai_costs.mjs";
import {monthOf} from "../api/revenue.mjs";

const PORT = 8796, API = "http://127.0.0.1:" + PORT;
let failed = 0;
const ok = (cond, msg) => { console.log((cond ? "ok " : "::error::") + msg); if (!cond) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const dir = mkdtempSync(join(tmpdir(), "hqs-"));
// The local dev server holds the same SQLite file, so a write it is making at that moment (a sign-up's background
// event rows) can make one `d1 execute` fail with "database is locked" (HQ check, Dec 10, run 48627167560). Retry a
// few times with a short wait, and keep wrangler's own error text so a real failure says what broke.
const sql = q => {
  for (let i = 0; ; i++){
    try {
      return JSON.parse(d1exec(dir, q))[0].results;
    } catch(e){
      const why = String(e.stderr || e.stdout || e.message || "").slice(-600);
      if (i >= 4) throw new Error("wrangler d1 execute failed after 5 tries: " + why);
      execFileSync("sleep", [String(1 + i)]);
    }
  }
};
execFileSync("npx", ["wrangler", "d1", "migrations", "apply", "hybrid", "--local", "--persist-to", dir], {stdio: "ignore", env: {...process.env, CI: "1"}});
const dev = spawn("npx", ["wrangler", "dev", "--var", "AI_ASK_ALL:0", "--port", String(PORT), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir,
  "--var", "OUTBOX_URL:http://127.0.0.1:1/none", "--var", "HQ_GITHUB:off"], {stdio: process.env.HQS_DEBUG ? "inherit" : "ignore", detached: true});
const stop = () => { try { process.kill(-dev.pid); } catch(e){} rmSync(dir, {recursive: true, force: true}); };
const day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const BOX = "a".repeat(64), OTHER = "b".repeat(64), IV = "AAAAAAAAAAAAAAAA", CT = "Q2lwaGVydGV4dC1zdGFuZC1pbi0xMjM0NTY3OA";

try {
  for (let i = 0; i < 40; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await sleep(1500); }
  const get = async q => { for (let i = 0; ; i++){ try { const r = await fetch(API + "/api/hq-state" + q); return {status: r.status, j: await r.json().catch(() => null)}; } catch(e){ if (i >= 3) throw e; await sleep(1000); } } };
  ok((await get("")).status === 400, "no mailbox: 400");
  ok((await get("?box=xyz")).status === 400, "malformed mailbox: 400");
  ok((await get("?box=" + BOX)).status === 404, "a mailbox Vesper never wrote to: 404, nothing else");

  const signup = async (email, name) => { const r = await fetch(API + "/api/signup", {method: "POST", headers: {"Content-Type": "application/json", Origin: "http://localhost:8000"}, body: JSON.stringify({email, password: "Hq-state-123!", name, agree: true})}); return (await r.json()).token; };
  const t0 = Date.now();
  await signup("owner-" + t0 + "@hqs.test", "Owner");
  for (const k of ["Early", "Twoweeks", "Stalled", "Fresh", "Noplan", "Robot"]) await signup(k === "Robot" ? "robot-" + t0 + "@example.com" : k.toLowerCase() + "-" + t0 + "@hqs.test", k);
  const id = {}; for (const r of sql("SELECT id, name FROM users")) id[r.name] = r.id;
  sql(`INSERT OR IGNORE INTO not_members (user_id, why, created) VALUES ('${id.Owner}', 'owner', '${day(0)}');`);
  for (const k of ["Owner", "Early", "Twoweeks", "Stalled", "Fresh", "Robot"]) sql(`INSERT INTO profiles (user_id, data, updated) VALUES ('${id[k]}', '{"name":"T"}', '${day(-1)}T12:00:00.000Z');`);
  // Early: joined 20 days ago, trained in week 1 only. Twoweeks: joined 20 days ago, trained in week 1 and week 2.
  // Stalled: joined 5 days ago, plan, never trained. Noplan: joined 5 days ago, no plan, never trained. Fresh: joined today.
  sql(`UPDATE users SET created = '${day(-20)}T09:00:00.000Z' WHERE id IN ('${id.Early}', '${id.Twoweeks}', '${id.Owner}', '${id.Robot}');
       UPDATE users SET created = '${day(-5)}T09:00:00.000Z' WHERE id IN ('${id.Stalled}', '${id.Noplan}');
       INSERT INTO done (user_id, key) VALUES ('${id.Early}', '${day(-19)}-0');
       INSERT INTO done (user_id, key) VALUES ('${id.Twoweeks}', '${day(-18)}-0');
       INSERT INTO activities (id, user_id, source, date, type, name, created) VALUES ('a-tw-2', '${id.Twoweeks}', 'garmin', '${day(-10)}', 'run', 'Run', '${day(-10)}T12:00:00.000Z');
       INSERT INTO done (user_id, key) VALUES ('${id.Robot}', '${day(-19)}-0');
       INSERT INTO lift_logs (user_id, date, ex, weight, hit, updated) VALUES ('${id.Fresh}', '${day(0)}', 'squat', 100, 1, '${day(0)}T12:00:00.000Z');
       INSERT INTO activities (id, user_id, source, date, type, name, created) VALUES ('a-fr-1', '${id.Fresh}', 'wahoo', '${day(0)}', 'bike', 'Ride', '${day(0)}T12:00:00.000Z');
       INSERT INTO page_view_kinds (day, path, kind, n) VALUES ('${day(-1)}', '/', 'mobile', 5), ('${day(-1)}', '/terms', 'desktop', 2), ('${day(-1)}', 'app:/', 'in-app', 3),
         ('${day(-1)}', '/', 'bot', 40), ('${day(-1)}', '/', 'cloud', 6), ('${day(-1)}', '/', 'own', 4), ('${day(-1)}', '(scan)', 'scan', 3), ('${day(-1)}', '/wp-json', 'desktop', 5),
         ('${day(-1)}', '/', 'other', 2), ('${day(-30)}', '/', 'mobile', 99);
       INSERT INTO ai_spend (k, micros, calls) VALUES ('g:${day(0)}', 250000, 12), ('f:${day(0)}:food', 200000, 10), ('f:${day(0)}:ask', 50000, 2), ('g:${day(-2)}', 1000000, 40), ('f:${day(-2)}:food', 1000000, 40),
         ('g:${day(-40)}', 3000000, 100), ('f:${day(-40)}:meal', 3000000, 100), ('a:${day(0)}', 0, 0), ('u:${day(0)}:${id.Fresh}', 7770000, 777);
       INSERT INTO hq_box (box, d, iv, ct, created) VALUES ('${BOX}', 'tel', '${IV}', '${CT}', '${new Date().toISOString()}');`);
  // Dec 23: one job failed and then worked, one failed last; What's broken lists only the second
  sql(`INSERT INTO events (ts, kind, ok, detail) VALUES ('${new Date(Date.now() - 72e5).toISOString()}', 'hqs_back', 0, 'x'), ('${new Date(Date.now() - 36e5).toISOString()}', 'hqs_back', 1, 'x'),
         ('${new Date(Date.now() - 72e5).toISOString()}', 'hqs_down', 1, 'x'), ('${new Date(Date.now() - 36e5).toISOString()}', 'hqs_down', 0, 'x');`);
  const before = JSON.stringify(sql("SELECT id, email, name, created FROM users ORDER BY id"));

  const {status, j} = await get("?box=" + BOX);
  ok(status === 200 && j && j.v === 2, "Vesper's mailbox: 200 with the v2 state");
  // joined before the offer ended (January 1) and still a member; once it has ended nothing is left, but the count stays what was really taken
  const ends = j.founding.ends, took = sql("SELECT name, created FROM users").filter(r => r.created < ends && !["Owner", "Robot"].includes(r.name)).length, open = Date.now() < Date.parse(ends) ? 100 - took : 0;
  ok(j.founding.max === 100 && j.founding.claimed === took && j.founding.left === open, "Founding 100: " + took + " real members claimed, " + open + " left (owner and robot not counted): " + JSON.stringify(j.founding));
  ok(j.members.total === 5, "members: 5 real members");
  ok(j.activation.signed_up === 5 && j.activation.first_workout === 3 && j.activation.rate === 60, "activation: 3 of 5 trained (check-off, lift log or synced workout) (60%): " + JSON.stringify(j.activation));
  // Dec 7 (one true workout count): HQ's tiles and the live counts come from the one definition in api/trained.mjs
  ok(j.training && j.training.trained_ever === j.activation.first_workout && j.training.trained_ever === 3 && j.training.trained_7d === 1 && j.training.workouts_7d === 1
    && JSON.stringify(j.training.synced_7d) === '{"wahoo":{"members":1,"workouts":1}}', "training: trained ever 3 = HQ's first-workout number, 1 trained in the last 7 days, 1 training day (a lift and a synced ride on one day count once), 1 synced Wahoo ride: " + JSON.stringify(j.training));
  ok(j.retention && j.retention.eligible === 2 && j.retention.week1 === 2 && j.retention.week2 === 1, "retention: of 2 plan holders 14+ days in, 2 trained in week 1 and 1 in week 2: " + JSON.stringify(j.retention));
  ok(j.stalled_72h && j.stalled_72h.total === 2 && j.stalled_72h.with_plan === 1, "stalled: 2 members past 72 hours with zero workouts, 1 with a plan (Fresh is too new): " + JSON.stringify(j.stalled_72h));
  ok(j.signups && j.signups.d1 === 1 && j.signups.d7 === 3, "sign-ups: 1 in 24 hours, 3 in 7 days: " + JSON.stringify(j.signups));
  ok(j.visits.site_7d === 7 && j.visits.app_7d === 3, "visits: real people only (phone, computer, in-app on real pages), last 7 days, site and app apart: " + JSON.stringify(j.visits));
  ok(j.visits.raw_7d === 70 && j.visits.real_only === true, "raw total kept apart: every page load of any kind in the last 7 days (70)");
  ok(j.vesper.tel && j.vesper.tel.iv === IV && j.vesper.tel.ct === CT && j.vesper.state === null && !!j.vesper.relay_last_seen, "Vesper's heartbeat comes back sealed and untouched, with when it was stored");
  ok(j.github && j.github.ok === false, "GitHub off in this test: reported as not ok, nothing invented");
  ok(Array.isArray(j.not_connected) && ["claude_usage", "actions_minutes", "meta_ads", "tiktok"].every(k => j.not_connected.some(x => x.key === k)), "the not-connected list names every missing feed");
  ok(j.revenue && j.revenue.any === false && j.revenue.mrr_cents === 0 && j.revenue.paying === 0, "revenue: nobody has paid, so any is false and MRR is 0 (tests/revenue.mjs checks real test payments)");
  // Dec 22: the app's own AI spend (api/ai_costs.mjs): day totals and features only, never the per-account rows
  const A = j.app_ai || {}, now = monthOf(Date.now()), mon = (day(0).slice(0, 7) === now ? 0.25 : 0) + (day(-2).slice(0, 7) === now ? 1 : 0);   // the month is Eastern, the days are UTC
  ok(A.today_usd === 0.25 && A.cap_usd === 10 && A.total_usd === 4.25 && A.calls === 152 && A.since === day(-40) && A.month === now && A.month_usd === mon, "app AI spend: today, limit, month and total from the ledger's day rows: " + JSON.stringify({...A, days: undefined}));
  ok(A.days && A.days.length === 30 && A.days[29][1] === 0.25 && A.days[28][1] === 0 && A.days[27][1] === 1 && A.days[29][0] === day(0), "app AI spend: 30 days, a day with no calls is a zero");
  ok(JSON.stringify(A.features) === '[["food",1.2,50],["ask",0.05,2]]', "app AI spend: per feature for the last 30 days only, biggest first: " + JSON.stringify(A.features));
  const ny = [{k: "g:2026-12-31", micros: 400000, calls: 4}, {k: "g:2027-01-01", micros: 70000, calls: 1}], at = t => aiCostsBlock(ny, Date.parse(t), 10e6);
  ok(at("2027-01-01T02:00:00Z").month === "2026-12" && at("2027-01-01T02:00:00Z").month_usd === 0.4 && at("2027-01-01T06:00:00Z").month === "2027-01" && at("2027-01-01T06:00:00Z").month_usd === 0.07, "app AI spend: 9 PM Eastern on Dec 31 is still December, like revenue; 1 AM is January");
  ok(!JSON.stringify(A).includes("777"), "app AI spend: no per-account row is read");
  const ek = k => (j.server.events_24h.find(e => e.kind === k) || {});
  ok(ek("hqs_back").failed === 1 && ek("hqs_back").working === true && ek("hqs_down").failed === 1 && ek("hqs_down").working === false, "server jobs: a job that worked after its last failure says so: " + JSON.stringify([ek("hqs_back"), ek("hqs_down")]));
  // Dec 30: who is active today (api/active_today.mjs): sign-ups through the API alone; at most the one who joined today (Fresh) is active on the Eastern day
  const act = j.active_today || {};
  ok(act.active === act.joined && act.opened === act.joined && act.members === 5 && act.joined <= 1 && act.yesterday === null && Array.isArray(act.days), "active today: 5 real members, counts only, no yesterday until one is kept: " + JSON.stringify(act));
  try { execFileSync(process.execPath, ["--no-warnings", new URL("./hq_active.mjs", import.meta.url).pathname], {encoding: "utf8"}); ok(true, "active today: every rule holds (tests/hq_active.mjs)"); }
  catch(e){ ok(false, "tests/hq_active.mjs: " + String(e.stdout || e).split("\n").filter(l => /error|failed/i.test(l)).join(" | ")); }
  const text = JSON.stringify(j);
  ok(!Object.values(id).some(x => text.includes(x)) && !/@hqs\.test|@example\.com|"Early"|"Stalled"/.test(text), "no member id, email or name anywhere in the answer");
  ok((await get("?box=" + OTHER)).status === 404, "another made-up mailbox still gets nothing");
  ok(JSON.stringify(sql("SELECT id, email, name, created FROM users ORDER BY id")) === before, "member data unchanged");
} catch(e){ ok(false, "crashed: " + (e && e.stack || e)); }
finally { stop(); }
console.log(failed ? failed + " failed" : "all passed");
process.exit(failed ? 1 : 0);
