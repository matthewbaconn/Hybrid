// The iPhone app's Apple Health upload with a workout that has no max heart rate (Dec 15, 2026).
// Broken: POST /api/healthkit/sync saved `max_hr || null` into activities.max_hr, a NOT NULL column (default 0). A workout
// without a max heart rate (common: many apps write only the average to Apple Health) made the whole upload fail with a 500,
// so none of that upload's workouts were saved. Runs its own local API on a throwaway local database. Checks that
//   - a workout with no max heart rate is accepted and saved, with max_hr 0 ("not known", as everywhere else)
//   - a workout with a max heart rate keeps it
//   - sending the same upload again adds nothing (still one copy each)
//   cd api && node ../tests/healthkit_max_hr.mjs
import {spawn, execFileSync} from "node:child_process";
import {mkdtempSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {d1exec} from "./d1_local.mjs";

const PORT = 8797, API = "http://127.0.0.1:" + PORT, EMAIL = "hk-maxhr@mileset-test.dev";
let failed = 0;
const ok = (cond, msg) => { console.log((cond ? "ok " : "::error::") + msg); if (!cond) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const dir = mkdtempSync(join(tmpdir(), "hkmax-"));
const sql = q => { for (let i = 1; ; i++){ try { return JSON.parse(d1exec(dir, q))[0].results; } catch(e){ if (i >= 4) throw e; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1500 * i); } } };
execFileSync("npx", ["wrangler", "d1", "migrations", "apply", "hybrid", "--local", "--persist-to", dir], {stdio: "ignore", env: {...process.env, CI: "1"}});
const dev = spawn("npx", ["wrangler", "dev", "--var", "AI_ASK_ALL:0", "--port", String(PORT), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir], {stdio: "ignore", detached: true});
const stop = () => { try { process.kill(-dev.pid); } catch(e){} rmSync(dir, {recursive: true, force: true}); };

try {
  for (let i = 0; i < 40; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await sleep(1500); }
  const call = (token, method, path, data) => fetch(API + path, {method, headers: {"Content-Type": "application/json", Origin: "http://localhost:8000", ...(token ? {Authorization: "Bearer " + token} : {})}, body: data ? JSON.stringify(data) : undefined});
  const token = (await (await call(null, "POST", "/api/signup", {email: EMAIL, password: "Hk-maxhr-test-123!", name: "HK Test", agree: true, adult: true})).json()).token;
  ok(!!token, "signed up a throwaway local member");
  const uid = sql("SELECT id FROM users WHERE email = '" + EMAIL + "'")[0].id;
  const at = h => new Date(Date.now() - h * 3600e3).toISOString().slice(0, 19);
  const upload = {tz: "UTC", workouts: [
    {start: at(30), end: at(29.4), duration: 36, type: "Running", distance: 4.0, hr: 148},                // no max heart rate
    {start: at(6), end: at(5.4), duration: 36, type: "Running", distance: 4.2, hr: 150, max_hr: 171}]};   // with one
  const r = await call(token, "POST", "/api/healthkit/sync", upload);
  const j = await r.json().catch(() => ({}));
  ok(r.status === 200, "an upload with a workout that has no max heart rate is accepted (" + r.status + " " + (j.error || "") + ")");
  const rows = sql("SELECT mi, max_hr FROM activities WHERE user_id = '" + uid + "' AND source = 'apple' ORDER BY date");
  ok(rows.length === 2, "both workouts are saved (" + rows.length + ")");
  ok(rows.some(x => x.mi === 4 && x.max_hr === 0), "the one with no max heart rate is saved with max_hr 0 (" + JSON.stringify(rows) + ")");
  ok(rows.some(x => x.mi === 4.2 && x.max_hr === 171), "the one with a max heart rate keeps it");
  const r2 = await call(token, "POST", "/api/healthkit/sync", upload);
  ok(r2.status === 200 && sql("SELECT COUNT(*) AS n FROM activities WHERE user_id = '" + uid + "' AND source = 'apple'")[0].n === 2, "sending the same upload again adds nothing");
} catch(e){ console.log("::error::test crashed: " + (e && e.stack || e)); failed++; }
finally { stop(); }
console.log(failed ? failed + " failed" : "all passed");
process.exit(failed ? 1 : 0);
