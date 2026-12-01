// Members-trained counts (audit P1-2, Nov 17, 2026). Runs its own local API on a throwaway local database, so it
// never touches live data. Checks: the cron writes ONE funnel_daily row per day with totals only; "trained" counts
// a check-off OR a synced workout; "checked_off" counts check-offs alone; trained_7d only counts the last 7 days;
// the owner and @example.com test accounts are never counted; member data is unchanged; the owner-only
// /api/admin/funnel keeps its shape (workout = trained); the stuck split (plan, never trained: came back,
// notifications on, Strava/Garmin linked, nudged) counts the right members.
//   cd api && node ../tests/funnel_daily.mjs
import {spawn, execFileSync} from "node:child_process";
import {mkdtempSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";

const PORT = 8794, API = "http://127.0.0.1:" + PORT;
let failed = 0;
const ok = (cond, msg) => { console.log((cond ? "ok " : "::error::") + msg); if (!cond) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));

const dir = mkdtempSync(join(tmpdir(), "fd-"));
const sql = q => JSON.parse(execFileSync("npx", ["wrangler", "d1", "execute", "hybrid", "--local", "--persist-to", dir, "--json", "--command", q], {encoding: "utf8", stdio: ["ignore", "pipe", "ignore"]}))[0].results;
execFileSync("npx", ["wrangler", "d1", "migrations", "apply", "hybrid", "--local", "--persist-to", dir], {stdio: "ignore", env: {...process.env, CI: "1"}});
const dev = spawn("npx", ["wrangler", "dev", "--port", String(PORT), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir, "--test-scheduled",
  "--var", "OUTBOX_URL:http://127.0.0.1:1/none"], {stdio: process.env.FD_DEBUG ? "inherit" : "ignore", detached: true});
const stop = () => { try { process.kill(-dev.pid); } catch(e){} rmSync(dir, {recursive: true, force: true}); };
const day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);

try {
  for (let i = 0; i < 40; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await sleep(1500); }
  const signup = async (email, name) => { const r = await fetch(API + "/api/signup", {method: "POST", headers: {"Content-Type": "application/json", Origin: "http://localhost:8000"}, body: JSON.stringify({email, password: "funnel-daily-123", name, agree: true})}); return (await r.json()).token; };
  const t0 = Date.now(), tok = {};
  tok.Owner = await signup("owner-" + t0 + "@fd.test", "Owner");   // oldest real account = the owner, never counted
  for (const k of ["Checked", "Synced", "Old", "Planonly", "Noplan", "Robot", "Quick"]) { tok[k] = await signup((k === "Robot" ? "robot-" + t0 + "@example.com" : k.toLowerCase() + "-" + t0 + "@fd.test"), k); ok(!!tok[k], "signed up " + k); }
  // Partner ask (#146, migration 0037): each member's answer lives in their own settings; shown -> sent|skip, first answer stands (before the
  // fixtures below, since any signed-in request moves last_seen)
  const pm = async (k, v) => { for (let i = 0; ; i++){ try {   // retry: the first request after `d1 execute` can hit a closed socket
    return (await (await fetch(API + "/api/settings", {method: "PUT", headers: {"Content-Type": "application/json", Authorization: "Bearer " + tok[k]}, body: JSON.stringify({pm: v})})).json()).settings || {};
  } catch(e){ if (i >= 3) throw e; await sleep(1000); } } };
  await pm("Checked", "shown"); ok((await pm("Checked", "sent")).pm === "sent", "shown then Send: settings.pm = sent");
  ok((await pm("Checked", "skip")).pm === "sent" && (await pm("Checked", "shown")).pm === "sent", "the first answer stands (a later skip or shown doesn't overwrite sent)");
  ok((await pm("Synced", "skip")).pm === "skip", "Not now without a shown first still counts as an answer");
  await pm("Old", "shown"); ok((await pm("Old", "bogus")).pm === "shown", "unknown values are ignored");
  // Day-7 question (backlog #4, migration 0040): one fixed answer per member, which question, first answer stands; totals only
  const q7 = async (k, body) => (await (await fetch(API + "/api/settings", {method: "PUT", headers: {"Content-Type": "application/json", Authorization: "Bearer " + tok[k]}, body: JSON.stringify(body)})).json()).settings || {};
  let qs = await q7("Checked", {q7: "hard", q7k: "quit"}); ok(qs.q7 === "hard" && qs.q7k === "quit" && /^\d{4}-\d\d-\d\d$/.test(qs.q7_at || ""), "day-7 answer saved with its question and day");
  ok((await q7("Checked", {q7: "good", q7k: "quit"})).q7 === "hard", "day-7: the first answer stands");
  ok(!(await q7("Synced", {q7: "<b>free text</b>", q7k: "quit"})).q7, "day-7: only the fixed answers are kept (free text ignored)");
  qs = await q7("Synced", {q7: "time", q7k: "nonsense"}); ok(qs.q7 === "time" && qs.q7k === "quit", "day-7: an unknown question kind falls back to quit");
  await q7("Old", {q7: "time", q7k: "start"}); await q7("Robot", {q7: "sync", q7k: "start"});
  // Day 1 prompt (experiment app-d1-prompt, migration 0041): shown (first day kept, days counted), then tap or skip; a tap stands
  let dp = await q7("Old", {d1p: "shown"}); ok(dp.d1p === "shown" && dp.d1p_at === day(0) && dp.d1p_n === 1, "Day 1 prompt shown: saved with the day it first showed (" + JSON.stringify([dp.d1p, dp.d1p_at, dp.d1p_n]) + ")");
  ok((await q7("Old", {d1p: "shown"})).d1p_n === 1, "Day 1 prompt: shown twice the same day counts one day");
  ok((await q7("Old", {d1p: "skip"})).d1p === "skip", "Day 1 prompt: Not today = skip");
  await q7("Planonly", {d1p: "shown"}); ok((await q7("Planonly", {d1p: "tap"})).d1p === "tap", "Day 1 prompt: Start = tap");
  dp = await q7("Planonly", {d1p: "skip"}); ok(dp.d1p === "tap" && (await q7("Planonly", {d1p: "shown"})).d1p === "tap", "Day 1 prompt: a tap stands (a later skip or shown doesn't overwrite it)");
  ok((await q7("Checked", {d1p: "<script>"})).d1p === undefined, "Day 1 prompt: unknown values are ignored");
  dp = await q7("Checked", {d1p: "tap"}); ok(dp.d1p === "tap" && dp.d1p_at === day(0), "Day 1 prompt: a tap without a shown first still gets its day");
  await q7("Robot", {d1p: "tap"}); await q7("Noplan", {d1p: "shown"});   // test account and a member with no plan: never counted
  await pm("Robot", "sent");   // test account: never counted
  const id = {}; for (const r of sql("SELECT id, name FROM users")) id[r.name] = r.id;
  sql(`INSERT OR IGNORE INTO not_members (user_id, why, created) VALUES ('${id.Owner}', 'owner', '${day(0)}');`);
  for (const n of ["Owner", "Checked", "Synced", "Old", "Planonly", "Robot", "Quick"]) sql(`INSERT INTO profiles (user_id, data, updated) VALUES ('${id[n]}', '{"name":"T"}', '${day(-3)}T12:00:00.000Z');`);
  const act = (n, d) => `INSERT INTO activities (id, user_id, source, date, type, name, created) VALUES ('a-${n}-${d}', '${id[n]}', 'strava', '${d}', 'run', 'Run', '${d}T12:00:00.000Z');`;
  sql(`INSERT INTO done (user_id, key) VALUES ('${id.Checked}', '${day(-1)}-0'); INSERT INTO done (user_id, key) VALUES ('${id.Owner}', '${day(-1)}-0');
       ${act("Synced", day(-2))} ${act("Old", day(-20))} ${act("Quick", day(-9))} ${act("Robot", day(-1))} ${act("Owner", day(-1))}`);
  // everyone joined 10 days ago (logins that day too); Synced joined through Checked's invite link
  sql(`UPDATE users SET created = '${day(-10)}T09:00:00.000Z'; UPDATE sessions SET created = '${day(-10)}T09:00:00.000Z'; UPDATE users SET ref = '${id.Checked}' WHERE id = '${id.Synced}';`);
  // Stuck between plan and first workout (Nov 25): Old and Planonly built a plan and never trained since joining.
  // Old: notifications on, got the first-workout nudge. Planonly: opened the app 5 days after joining (stays logged in,
  // no new session), Garmin linked. Checked (trained) and Noplan (no plan) also have push/last_seen and must not count.
  const ps = n => `INSERT INTO push_subs (endpoint, user_id, p256dh, auth, created) VALUES ('https://push.test/${n}', '${id[n]}', 'k', 'a', '${day(-9)}');`;
  sql(`${ps("Old")} ${ps("Checked")}
       INSERT INTO lifecycle_mail (user_id, kind, sent_at, ok) VALUES ('${id.Old}', 'first_workout', '${day(-6)}T15:00:00.000Z', 1);
       INSERT INTO lifecycle_mail (user_id, kind, sent_at, ok) VALUES ('${id.Planonly}', 'day7', '${day(-3)}T15:00:00.000Z', 1);
       INSERT INTO garmin_links (user_id, garmin_user_id, access_token, refresh_token, expires_at, permissions, connected) VALUES ('${id.Planonly}', 'g-fd-${t0}', 'x', 'y', 0, 'ACTIVITY_EXPORT', '${day(-9)}');
       UPDATE users SET last_seen = '${day(-5)}T18:00:00.000Z' WHERE id IN ('${id.Planonly}', '${id.Noplan}');
       UPDATE users SET last_seen = '${day(-10)}T09:30:00.000Z' WHERE id = '${id.Old}';`);
  const before = {done: sql("SELECT COUNT(*) AS n FROM done")[0].n, acts: sql("SELECT COUNT(*) AS n FROM activities")[0].n, profiles: sql("SELECT COUNT(*) AS n FROM profiles")[0].n};

  const tick = async () => { for (let k = 0; k < 4; k++){ try { if ((await fetch(API + "/__scheduled?cron=*+*+*+*+*")).ok) break; } catch(e){} await sleep(1000); } await sleep(4000); };
  await tick();
  const rows = sql("SELECT day, signed_up, plan, checked_off, trained, trained_7d, d7_eligible, active_d7, returned, via_invite, referrers, act72_eligible, act72 FROM funnel_daily");
  ok(rows.length === 1 && rows[0].day === new Date().toISOString().slice(0, 10), "cron wrote one row for today (" + rows.length + ")");
  const r = rows[0] || {};
  ok(r.signed_up === 6, "real members counted, owner and test account left out (" + r.signed_up + ")");
  ok(r.plan === 5, "built a plan (" + r.plan + ")");
  ok(r.checked_off === 1, "checked off in the app (" + r.checked_off + ")");
  ok(r.trained === 3, "trained = check-off OR synced workout since joining; a run from BEFORE joining (Strava history) does not count (" + r.trained + ")");
  ok(r.trained_7d === 2, "trained in the last 7 days leaves out the 20-day-old run (" + r.trained_7d + ")");
  ok(r.returned === 3, "returned = activity on a later day than sign-up: the check-off and the synced run, not the run from before joining (" + r.returned + ")");
  ok(r.via_invite === 1 && r.referrers === 1, "joined through an invite and members who brought someone (" + r.via_invite + ", " + r.referrers + ")");
  const a72 = sql("SELECT act72_eligible, act72 FROM funnel_daily")[0] || {};
  ok(a72.act72_eligible === 5 && a72.act72 === 1, "activation: of 5 plan holders who joined 3+ days ago, 1 trained within 3 days (a synced run counts; later check-offs and pre-joining runs don't) (" + JSON.stringify(a72) + ")");
  const st = sql("SELECT stuck, stuck_back, stuck_push, stuck_linked, stuck_nudged FROM funnel_daily")[0] || {};
  ok(st.stuck === 2, "stuck = plan holders who never trained since joining (Old, Planonly) (" + st.stuck + ")");
  ok(st.stuck_back === 1, "stuck_back: opened the app on a later day (last_seen counts, same-day open doesn't, no-plan member left out) (" + st.stuck_back + ")");
  ok(st.stuck_push === 1, "stuck_push: notifications on, trained member left out (" + st.stuck_push + ")");
  ok(st.stuck_linked === 1, "stuck_linked: Strava or Garmin linked (" + st.stuck_linked + ")");
  ok(st.stuck_nudged === 1, "stuck_nudged: only a delivered first_workout nudge counts, not other lifecycle mail (" + st.stuck_nudged + ")");
  ok(r.returned === 3, "returned unchanged by the stuck split (" + r.returned + ")");
  const pmr = sql("SELECT pm_shown, pm_sent, pm_skip FROM funnel_daily")[0] || {};
  ok(pmr.pm_shown === 3 && pmr.pm_sent === 1 && pmr.pm_skip === 1, "partner ask: 3 real members shown it, 1 sent, 1 Not now; test account left out (" + JSON.stringify(pmr) + ")");
  const cols = sql("SELECT name FROM pragma_table_info('funnel_daily')").map(c => c.name);
  ok(!cols.some(c => /user|name|email|mi|pace|hr|src/i.test(c)), "funnel_daily holds totals only: " + cols.join(","));
  await tick();
  ok(sql("SELECT COUNT(*) AS n FROM funnel_daily")[0].n === 1, "second cron run the same day refreshes the row, no duplicate");
  ok(sql("SELECT COUNT(*) AS n FROM done")[0].n === before.done && sql("SELECT COUNT(*) AS n FROM activities")[0].n === before.acts && sql("SELECT COUNT(*) AS n FROM profiles")[0].n === before.profiles, "member data unchanged");
  const owner = await (await fetch(API + "/api/admin/funnel", {headers: {Authorization: "Bearer " + tok.Owner}})).json();
  ok(owner.funnel && owner.funnel.workout === 3 && owner.funnel.trained === 3 && owner.funnel.checked_off === 1 && owner.funnel.returned === 3 && owner.funnel.stuck === 2 && owner.funnel.stuck_back === 1 && owner.funnel.pm_shown === 3 && owner.funnel.pm_sent === 1, "owner's Members funnel: workout = trained (" + JSON.stringify(owner.funnel) + ")");
  const other = await fetch(API + "/api/admin/funnel", {headers: {Authorization: "Bearer " + tok.Checked}});
  ok(other.status === 403, "a member can't read the funnel (" + other.status + ")");
  // Workout #1 and #2 within 7 days per source (Nov 28): distinct training days in days 0-6 after sign-up, plan holders only.
  // Planonly: check-offs on day 0 and day 2 -> 2 days. Checked: two check-offs on the same day 0 -> 1 day (its day-9 one
  // is outside). Quick: synced run on day 1 -> 1 day. Noplan trains twice but has no plan; Robot is a test account;
  // Old's only run is from before joining.
  sql(`INSERT INTO done (user_id, key) VALUES ('${id.Planonly}', '${day(-10)}-0'); INSERT INTO done (user_id, key) VALUES ('${id.Planonly}', '${day(-8)}-1');
       INSERT INTO done (user_id, key) VALUES ('${id.Checked}', '${day(-10)}-0'); INSERT INTO done (user_id, key) VALUES ('${id.Checked}', '${day(-10)}-1');
       INSERT INTO done (user_id, key) VALUES ('${id.Noplan}', '${day(-10)}-0'); INSERT INTO done (user_id, key) VALUES ('${id.Noplan}', '${day(-9)}-0');
       INSERT INTO done (user_id, key) VALUES ('${id.Robot}', '${day(-10)}-0'); INSERT INTO done (user_id, key) VALUES ('${id.Robot}', '${day(-9)}-0');
       UPDATE settings SET data = json_set(data, '$.d1p_at', '${day(-9)}') WHERE user_id IN ('${id.Old}', '${id.Planonly}', '${id.Checked}', '${id.Robot}', '${id.Noplan}');`);
  await tick();
  let bsw = {}; try { bsw = JSON.parse((sql("SELECT by_source FROM funnel_daily ORDER BY day DESC LIMIT 1")[0] || {}).by_source || "{}"); } catch(e){}
  const sw = k => Object.values(bsw).reduce((a, v) => a + (v[k] || 0), 0);
  ok(sw("w1_7d") === 3, "by_source w1_7d: plan holders with a workout in their first 7 days (Planonly, Checked, Quick) (" + JSON.stringify(bsw) + ")");
  ok(sw("w2_7d") === 1, "by_source w2_7d: only Planonly trained on 2 different days; two check-offs on one day count once (" + sw("w2_7d") + ")");
  ok(Object.values(bsw).every(v => v.w2_7d <= v.w1_7d && v.w1_7d <= v.trained), "per source: w2_7d <= w1_7d <= trained");
  ok(sw("trained") === (sql("SELECT trained FROM funnel_daily ORDER BY day DESC LIMIT 1")[0] || {}).trained, "per-source trained still adds up to funnel_daily.trained");
  let q7d = {}; try { q7d = JSON.parse((sql("SELECT q7 FROM funnel_daily ORDER BY day DESC LIMIT 1")[0] || {}).q7 || "{}"); } catch(e){}
  ok(q7d["quit:hard"] === 1 && q7d["quit:time"] === 1 && q7d["start:time"] === 1 && !q7d["start:sync"] && Object.keys(q7d).length === 3, "funnel_daily.q7: totals per question:answer, test accounts left out (" + JSON.stringify(q7d) + ")");
  // Day 1 prompt totals, all first shown 9 days ago: Planonly (tap) trained the next day (inside 7 days); Checked (tap) trained
  // 8 days later (counts as trained, not trained_7d; its day-10 check-off came before the prompt); Old (skip) never trained.
  // Robot (test account) and Noplan (no plan) are left out.
  let ex = {}; try { ex = JSON.parse((sql("SELECT exp FROM funnel_daily ORDER BY day DESC LIMIT 1")[0] || {}).exp || "{}")["app-d1-prompt"] || {}; } catch(e){}
  ok(ex.shown === 3 && ex.tapped === 2 && ex.skipped === 1 && ex.trained === 2 && ex.trained_7d === 1 && ex.since === day(-9), "funnel_daily.exp app-d1-prompt: shown 3, tapped 2, skipped 1, trained 2, trained within 7 days 1 (" + JSON.stringify(ex) + ")");
  const ow2 = await (await fetch(API + "/api/admin/funnel", {headers: {Authorization: "Bearer " + tok.Owner}})).json();
  ok(ow2.exp && ow2.exp["app-d1-prompt"] && ow2.exp["app-d1-prompt"].shown === 3, "owner's /api/admin/funnel also returns the experiment totals");
} catch(e){ ok(false, "test crashed: " + (e && e.message) + " " + (e && e.cause && e.cause.message) + " " + (e && e.stack || "").split("\n").slice(1,3).join(" ")); }
stop();
console.log(failed ? failed + " check(s) failed" : "ALL PASS");
process.exit(failed ? 1 : 0);
