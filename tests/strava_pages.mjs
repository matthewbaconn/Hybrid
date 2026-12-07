// Strava first sync reads every page (Dec 6, 2026). Strava gives at most 100 activities a page and the first sync looks
// back 60 days, so a member with more than 100 activities in that window used to get only the first 100. Runs its own
// local API against a fake Strava and a throwaway local database (never live data). Checks that
//   - 250 activities come in as 3 pages (100, 100, 50) and all 250 are stored
//   - a member with 600 stops after 5 pages: 500 stored, and the event says it stopped
//   - a member with 30 costs Strava one list call, as before
//   - a failed later page fails the sync and doesn't move last_sync, so the next sync tries the whole window again
//   cd api && node ../tests/strava_pages.mjs
import http from "node:http";
import {spawn, execFileSync} from "node:child_process";
import {mkdtempSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";

const PORT = 8799, MOCK = 9920, API = "http://127.0.0.1:" + PORT;
let failed = 0;
const ok = (cond, msg) => { console.log((cond ? "ok " : "::error::") + msg); if (!cond) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));

// fake Strava: each member's token has its own number of activities over the last 60 days, oldest first like Strava's after=
const COUNT = {"t-250": 250, "t-600": 600, "t-30": 30, "t-bad": 150}, calls = [];
const acts = (tok, n) => Array.from({length: n}, (_, i) => { const s = Date.now() - 59 * 864e5 + i * (58 * 864e5 / n);
  return {id: tok + "-" + i, name: "Run " + i, sport_type: "Run", start_date_local: new Date(s).toISOString().slice(0, 19) + "Z", distance: 5000 + i, moving_time: 1800}; });
const mock = http.createServer((req, res) => {
  const u = new URL(req.url, "http://x"), tok = (req.headers.authorization || "").replace(/^Bearer /, "");
  res.setHeader("Content-Type", "application/json");
  if (u.pathname === "/api/v3/athlete/activities"){
    const page = +(u.searchParams.get("page") || 1), per = +u.searchParams.get("per_page"); calls.push({tok, page});
    if (tok === "t-bad" && page === 2){ res.statusCode = 500; return res.end("{}"); }
    return res.end(JSON.stringify(acts(tok, COUNT[tok] || 0).slice((page - 1) * per, page * per)));
  }
  if (/^\/api\/v3\/activities\//.test(u.pathname)) return res.end(JSON.stringify({laps: []}));
  res.statusCode = 404; res.end("{}");
}).listen(MOCK, "127.0.0.1");

const dir = mkdtempSync(join(tmpdir(), "stp-"));
const sql = q => JSON.parse(execFileSync("npx", ["wrangler", "d1", "execute", "hybrid", "--local", "--persist-to", dir, "--json", "--command", q], {encoding: "utf8", stdio: ["ignore", "pipe", "ignore"]}))[0].results;
execFileSync("npx", ["wrangler", "d1", "migrations", "apply", "hybrid", "--local", "--persist-to", dir], {stdio: "ignore", env: {...process.env, CI: "1"}});
const dev = spawn("npx", ["wrangler", "dev", "--port", String(PORT), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir,
  "--var", "STRAVA_BASE:http://127.0.0.1:" + MOCK], {stdio: "ignore", detached: true});
const stop = () => { try { process.kill(-dev.pid); } catch(e){} mock.close(); rmSync(dir, {recursive: true, force: true}); };

try {
  for (let i = 0; i < 40; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await sleep(1500); }
  const call = (token, method, path) => fetch(API + path, {method, headers: {"Content-Type": "application/json", Origin: "http://localhost:8000", ...(token ? {Authorization: "Bearer " + token} : {})}});
  const far = Math.floor(Date.now() / 1000) + 86400, who = {};
  for (const k of Object.keys(COUNT)){
    const r = await fetch(API + "/api/signup", {method: "POST", headers: {"Content-Type": "application/json", Origin: "http://localhost:8000"}, body: JSON.stringify({email: "stp-" + k + "-" + Date.now() + "@example.com", password: "strava-pages-test-123", name: "S" + k, agree: true})});
    const token = (await r.json()).token; ok(!!token, "signed up a throwaway local member (" + k + ")");
    const uid = sql("SELECT id FROM users ORDER BY created DESC LIMIT 1")[0].id; who[k] = {token, uid};
    sql(`INSERT INTO strava_links (user_id, athlete_id, access_token, refresh_token, expires_at) VALUES ('${uid}', 'ath-${k}', '${k}', 'r', ${far})`);
  }
  const stored = k => sql(`SELECT COUNT(*) AS n FROM activities WHERE user_id = '${who[k].uid}' AND source = 'strava'`)[0].n;
  const pages = k => calls.filter(c => c.tok === k).map(c => c.page).join(",");

  let r = await call(who["t-250"].token, "POST", "/api/strava/sync"), j = await r.json();
  ok(r.ok && j.synced === 250 && stored("t-250") === 250, "250 activities: all stored (" + stored("t-250") + ")");
  ok(pages("t-250") === "1,2,3", "…read as pages 1, 2 and 3 (" + pages("t-250") + ")");

  r = await call(who["t-600"].token, "POST", "/api/strava/sync"); j = await r.json();
  ok(r.ok && stored("t-600") === 500 && pages("t-600") === "1,2,3,4,5", "600 activities: stops after 5 pages, 500 stored (" + stored("t-600") + ", pages " + pages("t-600") + ")");
  ok(sql("SELECT COUNT(*) AS n FROM events WHERE kind = 'strava_sync' AND ok = 1 AND detail = '500 seen, 500 new, stopped after 5'")[0].n === 1, "…and the event says it stopped after 5 pages");

  r = await call(who["t-30"].token, "POST", "/api/strava/sync");
  ok(r.ok && stored("t-30") === 30 && pages("t-30") === "1", "30 activities: one call, as before (" + pages("t-30") + ")");

  r = await call(who["t-bad"].token, "POST", "/api/strava/sync");
  const link = sql(`SELECT last_sync FROM strava_links WHERE user_id = '${who["t-bad"].uid}'`)[0];
  ok(r.status === 502 && stored("t-bad") === 0 && !link.last_sync, "a failed page 2: the sync fails, nothing half-stored, last_sync not moved (" + r.status + ")");
} catch(e){ ok(false, "test crashed: " + (e && e.message || e)); }
finally { stop(); }
console.log(failed ? failed + " strava pages check(s) failed" : "strava pages: all checks pass");
process.exit(failed ? 1 : 0);
