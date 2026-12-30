// Repeated Apple Health workouts show and count once (Dec 23, 2026; Matthew: "Yes, hide the repeats"). Copies saved before the Dec 22
// fix stay in the database; the app, the plan and the export read one of each. Two real workouts on one day both stay.
// Runs its own local API on a throwaway database, with made-up workouts.   cd api && node ../tests/apple_copies.mjs
import {spawn, execFileSync} from "node:child_process";
import {mkdtempSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {d1exec} from "./d1_local.mjs";
import {hideCopies} from "../api/apple_health.mjs";

let failed = 0; const ok = (c, m) => { console.log((c ? "ok " : "::error::") + m); if (!c) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const W = (id, start_local, minutes, x = {}) => ({id, source: "apple", date: start_local.slice(0, 10), start_local, minutes, type: "run", mi: 0, ...x});
const ids = rows => hideCopies(rows).map(a => a.id).join();
const S = "2026-12-18T19:52";

ok(ids([W("a", S, 44, {mi: 5}), W("b", S, 44, {mi: 5}), W("c", S, 45, {mi: 5})]) === "a", "the same start, kind and length is one workout; the first saved is shown");
ok(ids([W("a", S, 60, {type: "lift"}), W("b", "2026-12-18T19:53", 60, {type: "lift"})]) === "a", "a copy whose clock is a minute off is hidden too");
ok(ids([W("a", "2026-12-18T23:59", 60), W("b", "2026-12-19T00:00", 60)]) === "a", "also across midnight");
ok(ids([W("g", S, 45, {mi: 4.2}), W("o", S, 48), W("s", S, 48, {mi: 4.2})]) === "g", "a watch's moving time beside an app's full time, same miles: one run, with its miles");
ok(ids([W("o", S, 48), W("s", S, 48, {mi: 4.2})]) === "s", "the copy with the distance is shown, so no miles are lost");
ok(ids([W("a", S, 52, {type: "other"}), W("b", S, 52, {type: "lift"})]) === "b", "a named kind is shown over a plain workout");
ok(ids([W("a", S, 52), W("b", S, 52, {rpe: 7})]) === "b" && ids([W("a", S, 52, {said: "lift", said_auto: 1}), W("b", S, 52, {said: "lift"})]) === "b", "the copy the member wrote on is shown");
ok(ids([W("a", S, 52), W("b", S, 52, {noted: 1})]) === "b" && !("noted" in hideCopies([W("a", S, 52, {noted: 1})])[0]), "the copy with the coach's note is shown");
ok(ids([W("a", S, 52, {type: "bike", src_type: "run"}), W("b", S, 52)]) === "a", "changing the kind on the shown copy doesn't bring the others back");
// what must stay
ok(ids([W("a", "2026-12-18T07:00", 30, {mi: 3}), W("b", "2026-12-18T17:00", 30, {mi: 3})]) === "a,b", "two equal runs on one day at different times both stay");
ok(ids([W("a", S, 30), W("b", S, 30, {type: "lift"})]) === "a,b", "a run and a lift both stay");
ok(ids([W("a", S, 42, {mi: 9.75}), W("b", S, 54, {mi: 11.64})]) === "a,b", "another length and another distance both stay");
ok(ids([W("a", S, 3), W("b", "2026-12-18T19:53", 3)]) === "a,b", "two very short ones a minute apart both stay");
ok(ids([W("a", "2026-12-17T10:42", 79), W("b", "2026-12-18T10:42", 79)]) === "a,b", "the same time on another day stays");
ok(ids([W("a", S, 44, {source: "garmin"}), W("b", S, 44, {source: "manual"}), W("c", S, 44)]) === "a,b", "a workout typed in by hand is never hidden; the watch's copy is shown over Apple Health's (tests/device_copies.mjs)");
ok(ids([W("a", S, 44, {start_local: null, date: "2026-12-18"}), W("b", S, 44, {start_local: null, date: "2026-12-18"})]) === "a,b", "no start time, nothing hidden");
{ const many = Array.from({length: 4000}, (_, i) => W("m" + i, new Date(Date.UTC(2026, 0, 1) + (i >> 2) * 36e5).toISOString().slice(0, 16), 40)), t0 = Date.now();
  ok(hideCopies(many).length === 1000 && Date.now() - t0 < 500, "a long history is quick (" + (Date.now() - t0) + " ms)"); }

const PORT = 8871, API = "http://127.0.0.1:" + PORT, dir = mkdtempSync(join(tmpdir(), "ahc-"));
const sql = q => JSON.parse(d1exec(dir, q))[0].results;
execFileSync("npx", ["wrangler", "d1", "migrations", "apply", "hybrid", "--local", "--persist-to", dir], {stdio: "ignore", env: {...process.env, CI: "1"}});
const dev = spawn("npx", ["wrangler", "dev", "--var", "AI_ASK_ALL:0", "--port", String(PORT), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir], {stdio: "ignore", detached: true});
const stop = () => { try { process.kill(-dev.pid); } catch(e){} rmSync(dir, {recursive: true, force: true}); };
try {
  for (let i = 0; i < 60; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await sleep(1000); }
  const H = {"Content-Type": "application/json", Origin: "http://localhost:8000"};
  const {token} = await (await fetch(API + "/api/signup", {method: "POST", headers: H, body: JSON.stringify({email: "copies-" + Date.now() + "@example.com", password: "Copies-12345!", name: "C", agree: true})})).json();
  const get = p => fetch(API + p, {headers: {...H, Authorization: "Bearer " + token}}).then(r => r.json());
  const u = sql("SELECT id FROM users")[0].id, day = new Date(Date.now() - 2 * 864e5).toISOString().slice(0, 10);
  const row = (id, at, type, mi, min, made) => "('" + id + "', '" + u + "', 'apple', 'x" + id + "', '" + day + "', '" + type + "', 'W', " + mi + ", " + min + ", '" + day + "T" + at + "', '" + made + "')";
  sql("INSERT INTO activities (id, user_id, source, ext_id, date, type, name, mi, minutes, start_local, created) VALUES " +
    [row("r1", "07:00", "run", 6, 50, "1"), row("r2", "07:00", "run", 6, 50, "2"), row("r3", "07:00", "run", 6, 50, "3"), row("e1", "17:30", "run", 3, 25, "4"), row("l1", "18:10", "lift", 0, 40, "5")].join(", "));
  sql("INSERT INTO reviews (activity_id, user_id, date, data, created) VALUES ('r2', '" + u + "', '" + day + "', '{\"note\":\"n\"}', 'x')");
  const me = await get("/api/me"), ex = await get("/api/activities/export"), want = "e1,l1,r2", list = a => a.map(x => x.id).sort().join();
  ok(list(me.activities) === want, "the app gets the morning run once, and the evening run and the lift: " + list(me.activities));
  ok(me.activities.filter(a => a.type === "run").reduce((t, a) => t + a.mi, 0) === 9, "9 miles, not 21");
  ok(me.reviews.r2 && !("noted" in me.activities[0]), "the coach's note is on the copy shown");
  ok(list(ex.activities) === want, "the export has each workout once");
  sql("INSERT INTO activities (id, user_id, source, ext_id, date, type, name, mi, minutes, start_local, created) VALUES " + row("g1", "17:30", "run", 3.1, 24, "6").replace("'apple'", "'garmin'") + ", " + row("w1", "17:31", "run", 3.3, 36, "7").replace("'apple'", "'whoop'"));
  const m2 = await get("/api/me"); ok(list(m2.activities) === "g1,l1,r2", "a run from Garmin, WHOOP and Apple Health reaches the app once: " + list(m2.activities)); sql("DELETE FROM activities WHERE id IN ('g1', 'w1')");
  ok(sql("SELECT COUNT(*) AS n FROM activities")[0].n === 5, "all 5 rows are still stored");
} catch(e){ ok(false, "test crashed: " + (e && e.stack || e)); }
finally { stop(); }
console.log(failed ? failed + " failed" : "all passed");
process.exit(failed ? 1 : 0);
