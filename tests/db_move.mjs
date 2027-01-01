// Moving the members' database (Dec 24, 2026): the app's switch (api/db_move.mjs) and the copy (tools/db_move.py).
// 1. the switch by itself, 2. the real server on its own local API with two databases: nothing changes until the switch is
// there, a pause answers "back in a minute" and writes nothing while the website stays up, then everything goes to the new
// one, 3. the copy, against a pretend Cloudflare (tests/db_move.py).
//   cd api && node ../tests/db_move.mjs   (run from tests/webhooks.mjs)
import {spawn, spawnSync, execFileSync} from "node:child_process";
import {mkdtempSync, rmSync, writeFileSync, readFileSync, readdirSync} from "node:fs";
import {tmpdir} from "node:os";
import {join, dirname} from "node:path";
import {fileURLToPath} from "node:url";
import {freshDb} from "./d1_template.mjs";
import * as MOVE from "../api/db_move.mjs";
const {withDb, withoutDb, forget, Moving, FRESH_MS} = MOVE, KEEP_MS = MOVE.KEEP_MS || 20000;
const {dbErr, safeDetail} = await import("../api/events_safe.mjs");
const HERE = dirname(fileURLToPath(import.meta.url)), APIDIR = join(HERE, "..", "api");
let failed = 0; const ok = (c, m) => { console.log((c ? "ok " : "::error::") + "db move: " + m); if (!c) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));

// 1. the switch
{ let row = null, err = null, reads = 0; const DB = {n: "old"}, DB_NEW = {n: "new", prepare: () => ({first: async () => { reads++; if (err) throw err; return row; }})}, env = {DB, DB_NEW, X: 1};
  const T = Date.parse("2026-12-24T10:00:00Z"), at = async t => { try { return (await withDb(env, T + t)).DB.n; } catch(e){ return e instanceof Moving ? "wait" : "?"; } };
  const only = {DB}; ok(await withDb(only) === only, "without a second database nothing happens at all");
  err = new Error("D1_ERROR: no such table: _db_move: SQLITE_ERROR"); ok(await at(0) === "old", "no switch yet: the first database");
  err = null; row = {state: "pause", until: new Date(T + 60000).toISOString()};
  // a second to spare on both sides: withDb adds the real time its own work takes, so 1 ms failed on a busy machine (Dec 30), and so did
  // exactly 10 seconds when the clock ticked during the first look (Jan 1)
  ok(await at(FRESH_MS - 1000) === "old" && reads === 1 && await at(FRESH_MS + 1000) === "wait", "it looks again after " + FRESH_MS / 1000 + " seconds, and waits during a pause");
  await at(59000); err = new Error("lost"); ok(await at(60001) === "old", "a pause ends by itself, back on the first database");
  ok(await at(90000) === "wait", "a switch that can't be read is never guessed"); err = null; row = {state: "new", until: ""}; const e = (forget(), await withDb(env, T));
  ok(e.DB === DB_NEW && e.X === 1 && env.DB === DB, "switched: the new database, everything else as it was");
  // Dec 24, 9:11 PM ET: members were told "moving" while nothing moved, because one look at the switch failed
  const lose = n => ({DB, DB_NEW: {prepare: () => ({first: async () => { reads++; if (n-- > 0) throw new Error("D1_ERROR: Network connection lost."); return row; }})}}), with_ = async (e, t) => { try { return (await withDb(e, T + t)).DB === DB ? "old" : "new"; } catch(x){ return x instanceof Moving ? "wait" : "?"; } };
  forget(); reads = 0; row = null; ok(await with_(lose(1), 0) === "old" && reads === 2, "one failed look at the switch is tried again, and nobody is turned away");
  forget(); reads = 0; ok(await with_(lose(99), 0) === "wait" && reads === 5, "never seen and not readable after five tries: still not guessed");
  forget(); await with_(env, 0); ok(await with_(lose(99), KEEP_MS - 3000) === "old", "not readable now, but the first database a moment ago: that one");
  ok(await with_(lose(99), KEEP_MS) === "wait", "that answer ends after " + KEEP_MS / 1000 + " seconds");
  const settle = +/MOVE_SETTLE", "(\d+)"/.exec(readFileSync(join(HERE, "..", "tools", "db_move.py"), "utf8"))[1] * 1000; ok(KEEP_MS + (MOVE.TRY_MS || 1e9) <= settle - 20000, "and leaves the move at least 20 of its " + settle / 1000 + " seconds for open work to finish");
  forget(); row = {state: "pause", until: new Date(T + 600000).toISOString()}; await with_(env, 0); ok(await with_(lose(99), KEEP_MS - 3000) === "wait", "a pause is never read as the first database");
  forget(); row = {state: "new", until: ""}; await with_(env, 0); ok(await with_(lose(99), KEEP_MS - 3000) === "wait", "nor is the new one guessed");
  // two at once: the first visitor hangs up, so its look never comes back
  forget(); row = null; let first = true; const gone = {DB, DB_NEW: {prepare: () => ({first: () => { if (!first) return Promise.resolve(null); first = false; return new Promise(() => {}); }})}};
  const one = with_(gone, 0), two = await Promise.race([with_(gone, 0), sleep(3000).then(() => "stuck")]); ok(two === "old", "two at once: one that never hears back doesn't hold up the other (" + two + ")");
  ok(await Promise.race([one, sleep(9000).then(() => "stuck")]) === "old", "and it asks again itself");
  // each failed look leaves one record, codes only
  const last = t => MOVE.takeMissed(T + (t || 0)).map(m => (m.ok ? "ok " : "no ") + safeDetail(m.detail)).join("; "), ask = (n, t) => withDb(lose(n), T + t, "GET /api/me").catch(() => {});
  forget(); await with_(env, 0); ok(last() === "", "a look that works leaves no record");
  forget(); await ask(2, 0); const r1 = last(3000); await ask(99, 15000); const r2 = last(15000); await ask(99, 50000); const r3 = last(85000); ok(r1 === "ok GET /api/me worked 2 network connection lost ago 3" && r2 === "ok GET /api/me kept 5 network connection lost ago 0" && r3 === "no GET /api/me refused 5 network connection lost ago 35" && last() === "", "failed looks are recorded: worked, kept, refused, and how long ago (" + [r1, r2, r3].join(" / ") + ")");
  ok(dbErr(new Error("D1_ERROR: sam@example.com 555-1234 Internal error in D1 DB storage caused object to be reset.")) === "internal storage caused object to reset" && dbErr(new Error("Zebra 12")) === "unknown", "a record can only hold Cloudflare's own words");
  await ask(99, 100000); await ask(99, 100001); ok(MOVE.takeMissed().length === 2, "refusals wait until one can be written down");
  // a slow look that started before the pause must not hide the pause a later look saw
  forget(); let late; const slow = {DB, DB_NEW: {prepare: () => ({first: () => new Promise(r => { late = r; })})}}, before = with_(slow, 0); row = {state: "pause", until: new Date(T + 600000).toISOString()};
  const saw = await with_(env, 1000); late(null); ok(saw === "wait" && await before === "wait" && await with_(env, 2000) === "wait", "an older answer never replaces a newer one"); row = {state: "new", until: ""};
  let no = 0; try { withoutDb(env).DB.prepare("x"); } catch(x){ no += x instanceof Moving; } try { await withoutDb(env).DB.batch([]); } catch(x){ no += x instanceof Moving; } ok(no === 2, "no database during the pause: every use of it fails at once"); }

// 2. the real server
const KEY = "made-up-push-key-1234", PORT = 8822, API = "http://127.0.0.1:" + PORT, dir = mkdtempSync(join(tmpdir(), "dbm-")), cfg = join(APIDIR, ".db-move-test-" + process.pid + ".toml"); let dev;
const T0 = Date.now(), lap = m => { if (process.env.LAP) console.log("  " + ((Date.now() - T0) / 1000).toFixed(0) + " s " + m); };
const wr = (...a) => execFileSync("npx", ["wrangler", "d1", "execute", ...a, "--local", "--persist-to", dir, "--config", cfg, "--json"], {cwd: APIDIR, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], env: {...process.env, CI: "1"}});
try {
  freshDb(dir, {cwd: APIDIR});
  const toml = readFileSync(join(APIDIR, "wrangler.toml"), "utf8").replace(/\[\[d1_databases\]\]\s*\nbinding = "DB_NEW"[^[]*/, "");
  writeFileSync(cfg, toml + '\n[[d1_databases]]\nbinding = "DB_NEW"\ndatabase_name = "second"\ndatabase_id = "second-for-the-test"\n');
  const all = join(dir, "all.sql"); writeFileSync(all, readdirSync(join(APIDIR, "migrations")).filter(f => f.endsWith(".sql")).sort().map(f => readFileSync(join(APIDIR, "migrations", f), "utf8")).join("\n;\n")); wr("second", "--file", all);
  lap("tables made"); const env = {...process.env}; delete env.HYBRID_D1_TEMPLATE;
  dev = spawn("npx", ["wrangler", "dev", "--config", cfg, "--var", "AI_ASK_ALL:0", "--var", "GARMIN_PUSH_SECRET:" + KEY, "--test-scheduled", "--port", String(PORT), "--inspector-port", String(PORT + 1000), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir], {cwd: APIDIR, stdio: "ignore", detached: true, env});
  const H = {"Content-Type": "application/json", Origin: "http://localhost:8000"}, up = async n => { const r = await fetch(API + "/api/signup", {method: "POST", headers: H, body: JSON.stringify({email: n + "@example.com", password: "Db-move-test-1!", name: "Move", agree: true, src: "t"})}); return {s: r.status, wait: r.headers.get("retry-after"), j: await r.json()}; };
  for (let i = 0; i < 60; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await sleep(1000); }
  lap("server up"); const who = db => JSON.parse(wr(db, "--command", "SELECT email FROM users WHERE email LIKE '%-dbm@example.com' ORDER BY email"))[0].results.map(x => x.email.split("-")[0]).join();
  const set = (state, s) => wr("second", "--command", "CREATE TABLE IF NOT EXISTS _db_move (id INTEGER PRIMARY KEY CHECK (id = 1), state TEXT NOT NULL, until TEXT NOT NULL); INSERT INTO _db_move VALUES (1, '" + state + "', '" + new Date(Date.now() + s * 1000).toISOString() + "') ON CONFLICT (id) DO UPDATE SET state = excluded.state, until = excluded.until");
  const a = await up("a-dbm"); ok(a.s < 300 && a.j.token, "before: a sign-up works as always (" + a.s + ")");
  wr("second", "--command", "CREATE TABLE _db_move (wrong INTEGER)"); await sleep(FRESH_MS + 1000);   // a switch that can't be read
  const h = (await fetch(API + "/api/health")).status; await sleep(1500); const seenLook = JSON.parse(wr("hybrid", "--command", "SELECT ok, detail FROM events WHERE kind = 'db_look'"))[0].results.map(x => x.ok + " " + x.detail).join("; ");
  wr("second", "--command", "DROP TABLE _db_move"); ok(h === 200 && /^1 GET \/api\/health kept 5 no such column/.test(seenLook), "a failed look: the app answers as always and it's in the event log (" + h + ", " + seenLook + ")");
  set("pause", 600); await sleep(FRESH_MS + 1000);
  const b = await up("b-dbm"), me = await fetch(API + "/api/me", {headers: {...H, Authorization: "Bearer " + a.j.token}});
  ok(b.s === 503 && b.wait === "20" && b.j.busy === true && /minute/.test(b.j.error) && me.status === 503, "paused: asked to try again in a minute, and nobody is logged out (" + b.s + ", " + me.status + ")");
  const start = Math.floor(Date.now() / 1000) - 7200, run = JSON.stringify({activities: [{userId: "g-dbm", summaryId: "sum-dbm", activityId: 77, activityName: "Morning run – " + "é".repeat(450000), activityType: "RUNNING", startTimeInSeconds: start, startTimeOffsetInSeconds: 0, durationInSeconds: 1800, distanceInMeters: 5000}]});
  const push = async (k, body) => (await fetch(API + "/api/garmin/push?k=" + k, {method: "POST", headers: {"Content-Type": "application/json"}, body})).status, held = () => +JSON.parse(wr("second", "--command", "SELECT COUNT(DISTINCT post) AS n, COUNT(*) AS parts FROM _db_move_held"))[0].results[0].n;
  const kept = await push(KEY, run), other = await push("wrong-key-wrong-key", run), junk = await push(KEY, "{not json"), waiting = held();
  ok(kept === 200 && other === 200 && junk === 503 && waiting === 1, "paused: a watch's delivery is kept, one without our key isn't (" + [kept, other, junk, waiting] + ")");
  set("new", 0); await sleep(FRESH_MS + 1000);
  const c = await up("c-dbm"); ok(c.s < 300 && c.j.token, "after: a sign-up works again (" + c.s + ")");
  wr("second", "--command", "INSERT INTO garmin_links (user_id, garmin_user_id, access_token, refresh_token, expires_at, connected) SELECT id, 'g-dbm', 'x', 'x', 9999999999, '2026-01-01' FROM users WHERE email = 'c-dbm@example.com'");
  await fetch(API + "/__scheduled?cron=*%2F15+*+*+*+*"); let got = 0; for (let i = 0; i < 20 && !got; i++){ await sleep(1000); got = +JSON.parse(wr("second", "--command", "SELECT COUNT(*) AS n FROM activities WHERE source = 'garmin'"))[0].results[0].n; }
  await sleep(1000); ok(got === 1 && held() === 0, "after: the kept delivery became the member's run, and the holding spot is empty (" + got + ", " + held() + ")");
  process.kill(-dev.pid); dev = null; await sleep(500);
  ok(who("hybrid") === "a" && who("second") === "c", "each landed in the right database, and the one during the pause in neither (" + who("hybrid") + " / " + who("second") + ")");
} catch(e){ ok(false, "test crashed: " + (e && e.message || e)); }
finally { try { if (dev) process.kill(-dev.pid); } catch(e){} rmSync(cfg, {force: true}); rmSync(dir, {recursive: true, force: true}); }

// 3. the copy
const py = spawnSync("python3", [join(HERE, "db_move.py")], {encoding: "utf8"}); process.stdout.write(py.stdout || ""); if (py.status !== 0){ ok(false, "the copy's own test failed " + (py.stderr || "").slice(-300)); }
process.exit(failed ? 1 : 0);
