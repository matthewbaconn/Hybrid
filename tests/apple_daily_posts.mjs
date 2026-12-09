// Apple Health Shortcut, one day per post (Dec 9, 2026). iOS refuses one request that carries a month of Health samples
// ("This action is trying to share 610 Health items, which is not allowed" unless the member finds a hidden setting), so the
// Shortcut sends one day per post: a first Connect is 30 posts back to back, then 7 a morning. Runs its own local API on a
// throwaway database. Checks: the setup code's post, then 29 more with the key, all answered 200 (no "Too many tries"), and
// all 30 nights show in /api/me; posting a day twice stores it once.
//   cd api && node ../tests/apple_daily_posts.mjs
import {spawn, execFileSync} from "node:child_process";
import {mkdtempSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createHash, randomBytes} from "node:crypto";

const PORT = 8853, API = "http://127.0.0.1:" + PORT, TZ = "America/New_York";
let failed = 0; const ok = (c, m) => { console.log((c ? "ok " : "::error::") + m); if (!c) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms)), sha = s => createHash("sha256").update(s).digest("hex"), hex = n => randomBytes(n).toString("hex");
const dir = mkdtempSync(join(tmpdir(), "ahd-"));
const sql = q => execFileSync("npx", ["wrangler", "d1", "execute", "hybrid", "--local", "--persist-to", dir, "--json", "--command", q], {encoding: "utf8", stdio: ["ignore", "pipe", "ignore"]});
execFileSync("npx", ["wrangler", "d1", "migrations", "apply", "hybrid", "--local", "--persist-to", dir], {stdio: "ignore", env: {...process.env, CI: "1"}});
const dev = spawn("npx", ["wrangler", "dev", "--port", String(PORT), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir], {stdio: "ignore", detached: true});
const stop = () => { try { process.kill(-dev.pid); } catch(e){} rmSync(dir, {recursive: true, force: true}); };
const call = (path, o = {}) => fetch(API + path, {method: o.method || "POST", headers: {"Content-Type": "application/json", ...(o.token ? {Authorization: "Bearer " + o.token} : {})}, ...(o.body ? {body: JSON.stringify(o.body)} : {})})
  .then(async r => ({status: r.status, j: await r.json().catch(() => ({}))}));
const day = back => { const t = new Intl.DateTimeFormat("en-CA", {timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit"}).format(new Date()); return new Date(Date.parse(t + "T12:00:00Z") - back * 864e5).toISOString().slice(0, 10); };
const at = (d, hm) => d + "T" + hm + ":00-05:00";
// one night as the Shortcut sends it: columns, one item per line (about 30 sleep stages, a few HRV readings, one resting HR)
function oneDay(back){
  const d = day(back), prev = day(back + 1), S = [], E = [], V = [];
  for (let i = 0; i < 30; i++){ const m0 = 23 * 60 + i * 15, m1 = m0 + 15, hm = m => String(Math.floor(m / 60) % 24).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
    S.push(at(m0 >= 1440 ? d : prev, hm(m0))); E.push(at(m1 >= 1440 ? d : prev, hm(m1))); V.push(["Core", "Deep", "REM"][i % 3]); }
  return {tz: TZ, sleep: {start: S.join("\n"), end: E.join("\n"), value: V.join("\n"), source: Array(30).fill("Apple Watch").join("\n")},
    hrv: {date: [at(d, "01:30"), at(d, "04:30")].join("\n"), value: "55 ms\n60 ms"}, rhr: {date: at(d, "08:00"), value: "50 count/min"}};
}
try {
  for (let i = 0; i < 60; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await sleep(1500); }
  const id = "ahd-" + hex(4), token = hex(32);
  sql(`INSERT INTO users (id, email, name, pass_hash, salt, created, terms_at) VALUES ('${id}', '${id}@example.com', 'T', 'x', 'x', '2026-11-01T00:00:00Z', '2026-11-01T00:00:00Z'); INSERT INTO sessions (token_hash, user_id, created, expires) VALUES ('${sha(token)}', '${id}', '2026-11-01T00:00:00Z', '2099-01-01T00:00:00Z')`);
  const code = (await call("/api/apple/setup", {token})).j.code;
  ok(/^msc_/.test(code || ""), "setup code made");
  // the Shortcut's first run: day 0 with the code, then days 1-29 with the key it got back, as fast as a phone sends them
  let key = null; const st = [];
  for (let b = 0; b < 30; b++){ const r = await call("/api/apple/sync", {body: {...oneDay(b), ...(key ? {key} : {code})}}); st.push(r.status); if (r.j.key) key = r.j.key; }
  ok(!!key, "the first post traded the code for a key");
  ok(st.every(s => s === 200), "30 one-day posts back to back all answered 200, none 'Too many tries' (" + st.join(",") + ")");
  const me = (await call("/api/me", {method: "GET", token})).j, got = new Set((me.health || []).filter(h => h.sleep_h > 0).map(h => h.date));
  ok([...Array(30).keys()].every(b => got.has(day(b))), "all 30 nights show in /api/me (" + got.size + ")");
  const again = await call("/api/apple/sync", {body: {...oneDay(3), key}}), n = JSON.parse(sql(`SELECT COUNT(*) n FROM health_samples WHERE user_id = '${id}'`))[0].results[0].n;
  ok(again.status === 200 && n === 30 * (30 + 3), "a day sent twice is stored once (" + n + " samples)");
} finally { stop(); }
console.log(failed ? failed + " FAILED" : "ALL PASS"); process.exit(failed ? 1 : 0);
