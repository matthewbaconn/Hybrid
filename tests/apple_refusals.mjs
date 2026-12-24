// Apple Health refusals leave a trace (Dec 11, 2026, incident quiet-apple). A Shortcut post refused before its own log line
// (a body Mileset can't read, too many tries, too large, paused, a dead /api/import link) used to leave nothing in the event
// log, so a quiet week of Apple Health couldn't be told apart from Shortcuts that never ran. Each refusal is now one failed
// health event with only its status. Runs its own local API on a throwaway database.
//   cd api && node ../tests/apple_refusals.mjs
import {spawn, execFileSync} from "node:child_process";
import {mkdtempSync, readFileSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {d1exec} from "./d1_local.mjs";

const PORT = 8856, API = "http://127.0.0.1:" + PORT;
let failed = 0; const ok = (c, m) => { console.log((c ? "ok " : "::error::") + m); if (!c) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const dir = mkdtempSync(join(tmpdir(), "ahr-"));
const sql = q => JSON.parse(d1exec(dir, q))[0].results;
execFileSync("npx", ["wrangler", "d1", "migrations", "apply", "hybrid", "--local", "--persist-to", dir], {stdio: "ignore", env: {...process.env, CI: "1"}});
const dev = spawn("npx", ["wrangler", "dev", "--var", "AI_ASK_ALL:0", "--port", String(PORT), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir], {stdio: "ignore", detached: true});
const stop = () => { try { process.kill(-dev.pid); } catch(e){} rmSync(dir, {recursive: true, force: true}); };
const post = (path, raw) => fetch(API + path, {method: "POST", headers: {"Content-Type": "application/json"}, body: raw}).then(r => r.status);
const events = kind => sql("SELECT ok, detail FROM events WHERE kind = '" + kind + "' ORDER BY ts");
try {
  for (let i = 0; i < 60; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await sleep(1000); }
  // the Shortcut's post arrives as something that isn't JSON (a broken or half-sent body)
  ok(await post("/api/apple/sync", "{not json") === 400, "/api/apple/sync: an unreadable body is refused (400)");
  await sleep(500);
  let ev = events("health_apple_sync");
  ok(ev.some(e => e.ok === 0 && e.detail === "HTTP 400 unreadable"), "the refusal is logged as a failed health_apple_sync, HTTP 400 with its reason");
  // a bad key still logs once, by its own line ("bad token"), not twice
  ok(await post("/api/apple/sync", JSON.stringify({key: "x".repeat(30)})) === 401, "/api/apple/sync: an unknown key is refused (401)");
  await sleep(500);
  ev = events("health_apple_sync");
  ok(ev.filter(e => e.ok === 0).length === 2 && ev.some(e => e.detail === "bad token") && !ev.some(e => e.detail === "HTTP 401"), "a bad key logs once (bad token), not a second time");
  // the older Shortcut's link: a link that no longer works leaves a trace too
  ok(await post("/api/import", JSON.stringify({key: "y".repeat(30), sleep: "7 hr"})) === 401, "/api/import: a dead link is refused (401)");
  await sleep(500);
  ok(events("health_import").some(e => e.ok === 0 && e.detail === "HTTP 401 invalid link"), "the refusal is logged as a failed health_import, HTTP 401 with its reason");
  // Dec 23: the smoke test's own made-up link is refused the same way, but isn't counted as a failed import
  const smoke = readFileSync(new URL("../.github/workflows/smoke-test.yml", import.meta.url), "utf8").match(/api\/import\?key=(hl_wrong\w*)/);
  ok(smoke && (await fetch(API + "/api/import?key=" + smoke[1] + "&weight=180")).status === 401, "the smoke test's made-up link is refused (401)");
  await sleep(500);
  ok(events("health_import").filter(e => e.ok === 0).length === 1 && events("health_import_test").length === 1 && events("health_import_test")[0].ok === 1, "it logs as health_import_test, not as a failed import");
  // other routes are untouched: a refused login is not a health event
  await post("/api/login", JSON.stringify({email: "nobody@example.com", password: "x"}));
  await sleep(500);
  ok(sql("SELECT COUNT(*) AS n FROM events WHERE kind LIKE 'health%'")[0].n === 4, "only the two Apple Health routes log refusals");
} catch(e){ ok(false, "test crashed: " + (e && e.message || e)); }
finally { stop(); }
console.log(failed ? failed + " failed" : "all passed");
process.exit(failed ? 1 : 0);
