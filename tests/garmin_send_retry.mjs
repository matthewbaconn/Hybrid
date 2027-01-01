// Garmin says "too many requests" (Dec 23, 2026, 4:01 AM ET: 12 members' daily send was refused partway, after their changed
// workouts had already been taken off, and nothing tried again that day). Runs its own local API against a fake Garmin that
// keeps a calendar and can start answering 429, on a throwaway local database (never live data). Checks that
//   - a workout already on the watch is never gone: the old copy comes off only once the new one is on the calendar
//   - the first 429 stops every member's send, and the cron tries again by itself once the wait is over
//   - after the retry each member has exactly one copy of each workout, and nothing is left to do
//   - one cron run stays inside its share of calls, and the rest go on the next run
//   - a copy Garmin refused to take off this morning (no record of it left) is found and taken off; another app's is not
//   cd api && node ../tests/garmin_send_retry.mjs
import http from "node:http";
import {spawn, execFileSync} from "node:child_process";
import {mkdtempSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {d1exec} from "./d1_local.mjs";

const PORT = 8871, MOCK = 9971, API = "http://127.0.0.1:" + PORT;
let failed = 0;
const ok = (c, m) => { console.log((c ? "ok " : "::error::") + m); if (!c) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));

// fake Garmin. cal: schedule id -> {tok, date, wid}; lib: workout id -> {tok, provider}
const cal = new Map(), lib = new Map();
let calls = 0, refused = 0, left = Infinity, id = 100, gaps = [], guard = false;
const on = (tok, date) => [...cal.values()].filter(x => x.tok === tok && x.date === date).length;
const mock = http.createServer((req, res) => {
  const [u, qs] = req.url.split("?"), tok = (req.headers.authorization || "").replace(/^Bearer /, "");
  let raw = ""; req.on("data", c => raw += c).on("end", () => {
    const send = (code, body) => { res.writeHead(code, {"Content-Type": "application/json"}); res.end(JSON.stringify(body)); };
    if (u.startsWith("/wellness-api/")) return send(200, ["WORKOUT_IMPORT"]);
    calls++;
    if (left <= 0){ refused++; return send(429, {}); }
    left--;
    const last = u.split("/").pop();
    if (u === "/workoutportal/workout/v2"){ lib.set(String(++id), {tok, provider: JSON.parse(raw).workoutProvider}); return send(200, {workoutId: id}); }
    if (u === "/training-api/schedule/" && req.method === "POST"){ const b = JSON.parse(raw); cal.set(String(++id), {tok, date: b.date, wid: String(b.workoutId)}); return send(200, id); }
    if (u === "/training-api/schedule" && req.method === "GET"){ const q = new URLSearchParams(qs);
      return send(200, [...cal].filter(([, x]) => x.tok === tok && x.date >= q.get("startDate") && x.date <= q.get("endDate")).map(([s, x]) => ({scheduleId: +s, workoutId: +x.wid, date: x.date}))); }
    if (u.startsWith("/training-api/schedule/") && req.method === "DELETE"){ const x = cal.get(last); if (!x) return send(404, {}); cal.delete(last);
      if (guard && !on(x.tok, x.date)) gaps.push(x.tok + " " + x.date); return send(200, {}); }
    if (u.startsWith("/training-api/workout/v2/")){ const w = lib.get(last); if (!w) return send(404, {});
      if (req.method === "DELETE"){ lib.delete(last); return send(200, {}); } return send(200, {workoutId: +last, workoutProvider: w.provider}); }
    send(404, {});
  });
}).listen(MOCK, "127.0.0.1");

const dir = mkdtempSync(join(tmpdir(), "gsr-"));
const sql = q => { let last; for (let i = 0; i < 5; i++){ try { return JSON.parse(d1exec(dir, q))[0].results; } catch(e){ last = e; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1000); } } throw last; };
execFileSync("npx", ["wrangler", "d1", "migrations", "apply", "hybrid", "--local", "--persist-to", dir], {stdio: "ignore", env: {...process.env, CI: "1"}});
const dev = spawn("npx", ["wrangler", "dev", "--var", "PAYWALL_ENABLED:off", "--var", "AI_ASK_ALL:0", "--port", String(PORT), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir, "--test-scheduled",
  "--var", "GARMIN_API:http://127.0.0.1:" + MOCK, "--var", "OUTBOX_URL:http://127.0.0.1:" + MOCK + "/none"], {stdio: process.env.GSR_DEBUG ? "inherit" : "ignore", detached: true});
const stopAll = () => { try { process.kill(-dev.pid); } catch(e){} mock.close(); rmSync(dir, {recursive: true, force: true}); };

let off = 12 - new Date().getUTCHours(); if (off > 12) off -= 24; if (off < -11) off += 24;   // a time zone where it's about noon
const tz = off === 0 ? "Etc/GMT" : "Etc/GMT" + (off > 0 ? "-" : "+") + Math.abs(off);
const day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const mon = (() => { const d = new Date(); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7) - 14); return d.toISOString().slice(0, 10); })();
const profile = sec => JSON.stringify({name: "T", goal: "half", start: mon, raceDate: day(70), goalSec: 6240, weekly: 20, longest: 8, prDist: "10k", prSec: sec, weight: 178, goalWeight: 172, lifts: 3, liftExp: "Some", days: [0, 1, 2, 3, 4, 5, 6], longDay: 6});

try {
  for (let i = 0; i < 40; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await sleep(1500); }
  const names = ["A", "B", "C", "D"], t0 = Date.now();
  for (const n of names) await fetch(API + "/api/signup", {method: "POST", headers: {"Content-Type": "application/json", Origin: "http://localhost:8000"}, body: JSON.stringify({email: "gsr-" + n + "-" + t0 + "@example.com", password: "Garmin-retry-test-123!", name: n, agree: true})});
  const uid = {}; for (const r of sql("SELECT id, name FROM users")) uid[r.name] = r.id;
  ok(names.every(n => uid[n]), "four throwaway local members");
  for (const n of names) sql(`INSERT INTO profiles (user_id, data, updated) VALUES ('${uid[n]}', '${profile(2910)}', '${day(-5)}T12:00:00.000Z');
    INSERT INTO settings (user_id, data) VALUES ('${uid[n]}', '{"tz":"${tz}"}') ON CONFLICT (user_id) DO UPDATE SET data = excluded.data;
    INSERT INTO garmin_links (user_id, garmin_user_id, access_token, refresh_token, expires_at, connected) VALUES ('${uid[n]}', 'g-${n}', 'tok-${n}', 'r', ${Math.floor(Date.now() / 1000) + 86400}, '${day(-3)}');`);
  const tick = async () => { calls = refused = 0; for (let k = 0; k < 4; k++){ try { if ((await fetch(API + "/__scheduled?cron=*+*+*+*+*")).ok) break; } catch(e){} await sleep(1000); }
    let was = -1; while (was !== calls){ was = calls; await sleep(2500); } };
  const state = () => sql("SELECT user_id, wk_due, wk_tries, wk_tidy FROM garmin_links"), idle = () => state().every(l => l.wk_due === null);
  const now = () => sql("UPDATE garmin_links SET wk_due = '2026-01-01' WHERE wk_due IS NOT NULL");
  // every row we keep is on the calendar, and nothing else of ours is
  const exact = () => { const rows = sql("SELECT user_id, date, schedule_id, old FROM garmin_workouts"), ours = [...cal].filter(([, x]) => (lib.get(x.wid) || {}).provider !== "Other");
    return rows.length > 0 && rows.length === ours.length && rows.every(r => !r.old && cal.has(r.schedule_id)); };
  const settle = async max => { let n = 0; while (n < max && !idle()){ now(); await tick(); n++; } return n; };

  await tick(); await settle(6);
  ok(idle() && exact(), "first send: every workout on the calendar once (" + cal.size + ")");
  const total = cal.size;

  // every plan changes at once, and Garmin starts refusing at different points of a replacement
  let sec = 2910; guard = true;
  for (const n of [9, 10, 11, 12]){
    sec -= 60;
    sql(`UPDATE profiles SET data = '${profile(sec)}'; UPDATE garmin_links SET wk_due = '2026-01-01', wk_tries = 0`);
    left = n; await tick();
    ok(refused === 1, n + " calls allowed: the first 429 stops the whole run (" + refused + " refused)");
    ok(names.every(m => [...new Set(sql(`SELECT date FROM garmin_workouts WHERE user_id = '${uid[m]}'`).map(r => r.date))].every(d => on("tok-" + m, d))), n + " calls allowed: nobody has a day without its workout");
    const w = state().find(l => l.wk_due && Date.parse(l.wk_due) > Date.now());
    ok(w && w.wk_tries === 1, n + " calls allowed: the retry is set for later today");
    const before = calls; left = Infinity; await tick();
    ok(state().some(l => l.wk_due && Date.parse(l.wk_due) > Date.now()), n + " calls allowed: the member who was refused waits their turn");
    const runs = await settle(8);
    ok(idle() && exact() && cal.size === total, n + " calls allowed: the retry finishes the job, one copy each (" + cal.size + ", " + runs + " runs)");
  }
  ok(gaps.length === 0, "no workout was ever off the calendar before its new copy was on it" + (gaps.length ? ": " + gaps.join(", ") : ""));

  // spacing: all four replaced again, one run at a time
  sql(`UPDATE profiles SET data = '${profile(sec - 60)}'; UPDATE garmin_links SET wk_due = '2026-01-01'`);
  await tick();
  ok(calls <= 80 && !idle(), "one run keeps to its share of calls (" + calls + ") and leaves the rest");
  await settle(8); ok(idle() && exact(), "the rest go on the next runs");
  guard = false;

  // this morning: two copies still on Garmin with no record here, beside a workout another app made
  const lost = sql(`SELECT date, idx FROM garmin_workouts WHERE user_id = '${uid.B}' ORDER BY date LIMIT 2`);
  for (const r of lost) sql(`DELETE FROM garmin_workouts WHERE user_id = '${uid.B}' AND date = '${r.date}' AND idx = ${r.idx}`);
  lib.set("7", {tok: "tok-B", provider: "Other"}); cal.set("8", {tok: "tok-B", date: lost[0].date, wid: "7"});
  sql(`UPDATE garmin_links SET wk_due = '2026-01-01', wk_tidy = NULL WHERE user_id = '${uid.B}'`);
  await tick(); await settle(4);
  ok(cal.has("8") && lib.has("7"), "another app's workout is left alone");
  ok(exact() && cal.size === total + 1, "missing workouts are back and the forgotten copies are gone (" + cal.size + ")");
  await tick(); ok(calls === 0, "nothing changed: no calls to Garmin");
  const ev = sql("SELECT kind, ok, detail, COUNT(*) AS n FROM events WHERE kind LIKE 'garmin%' GROUP BY 1, 2, 3");
  ok(!ev.some(e => e.detail === "[removed]") && !ev.some(e => e.kind === "garmin_workout" && e.ok === 0), "a wait isn't logged as a failure (" + ev.filter(e => e.kind !== "garmin_workout").map(e => e.kind + ": " + e.detail + " x" + e.n).join("; ") + ")");
} catch(e){ ok(false, "test crashed: " + (e && e.stack || e)); }
finally { stopAll(); }
console.log(failed ? failed + " garmin send retry check(s) failed" : "garmin send retry: all checks pass");
process.exit(failed ? 1 : 0);
