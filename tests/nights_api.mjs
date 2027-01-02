// The nights before the 60 days the app already has (Build 13, held as `depth`): GET /api/nights feeds "3 months" on the Sleep, HRV and
// resting heart rate pages. The real server code on a throwaway local database, made-up members only. What must hold: nothing while the
// name is held, only the member's own nights, only the days /api/me doesn't send, and nothing is written.
//   cd api && node ../tests/nights_api.mjs
import {spawn} from "node:child_process"; import {mkdtempSync, rmSync} from "node:fs"; import {tmpdir} from "node:os"; import {join} from "node:path";
import {d1exec} from "./d1_local.mjs"; import {freshDb} from "./d1_template.mjs";

let failed = 0; const ok = (c, m, x) => { console.log((c ? "ok " : "::error::") + m + (c || x == null ? "" : "\n   " + JSON.stringify(x).slice(0, 500))); if (!c) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms)), day = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
async function run(port, vars, f){
  const dir = mkdtempSync(join(tmpdir(), "nights-")), API = "http://127.0.0.1:" + port, sql = q => JSON.parse(d1exec(dir, q))[0].results; freshDb(dir);
  const dev = spawn("npx", ["wrangler", "dev", "--port", String(port), "--local-upstream", "127.0.0.1:" + port, "--persist-to", dir, "--var", "OUTBOX_URL:http://127.0.0.1:1/none", "--var", "OWNER_EMAIL:nobody@mileset-test.dev", ...vars], {stdio: "ignore", detached: true});
  try {
    for (let i = 0; i < 60; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await sleep(1000); }
    const call = async (tok, method, path, data) => { const r = await fetch(API + path, {method, headers: {"Content-Type": "application/json", Origin: "http://localhost:8000", ...(tok ? {Authorization: "Bearer " + tok} : {})}, body: data && JSON.stringify(data)}); return {s: r.status, ...(await r.json().catch(() => ({})))}; };
    const tok = {}, id = {};
    for (const n of ["ann", "ben"]) tok[n] = (await call(null, "POST", "/api/signup", {email: n + "-nights@mileset-test.dev", password: "Nights-test-123!", name: n, agree: true, adult: true})).token;
    for (const u of sql("SELECT id, email FROM users")) id[u.email.split("-")[0]] = u.id;
    const put = (who, n, h, src) => "INSERT INTO health_daily (user_id, date, sleep_h, rhr, hrv, sleep_score, updated, source) VALUES ('" + id[who] + "','" + day(n) + "'," + h + ",52,55,80,'2026-12-01','" + (src || "garmin") + "')";
    sql([put("ann", 10, 7), put("ann", 59, 7.1), put("ann", 62, 7.2), put("ann", 90, 7.3), put("ann", 120, 7.4), put("ben", 70, 5)].join("; "));
    await f({call, tok, sql});
  } finally { try { process.kill(-dev.pid, "SIGTERM"); } catch(e){} await sleep(800); rmSync(dir, {recursive: true, force: true}); }
}
await run(8894, ["--var", "BUILD13_OPEN:depth"], async ({call, tok, sql}) => {
  const n0 = sql("SELECT count(*) n FROM health_daily")[0].n, a = await call(tok.ann, "GET", "/api/nights"), got = (a.nights || []).map(x => x.date).sort().join();
  ok(a.s === 200 && got === [day(90), day(62)].join(), "her own nights, only the ones the app doesn't have yet", a);
  ok(((a.nights || []).find(x => x.date === day(62)) || {}).sleep_h === 7.2 && a.nights.every(x => x.hrv === 55 && x.rhr === 52 && x.sleep_score === 80), "with the hours, score, HRV and resting heart rate that were stored", a);
  const me = (await call(tok.ann, "GET", "/api/me")).health.map(x => x.date); ok(!a.nights.some(x => me.includes(x.date)) && me.includes(day(59)), "no day twice, no day missing between the two", me);
  const b = await call(tok.ben, "GET", "/api/nights"); ok(b.nights.length === 1 && b.nights[0].sleep_h === 5, "another member gets only their own", b);
  ok((await call(null, "GET", "/api/nights")).s === 401, "signed out: nothing");
  ok(sql("SELECT count(*) n FROM health_daily")[0].n === n0, "nothing was written");
});
await run(8895, ["--var", "BUILD13_OPEN:none"], async ({call, tok}) => {
  const a = await call(tok.ann, "GET", "/api/nights"); ok(a.s === 404 && !a.nights, "held: a member gets nothing", a);
  const f = (await call(tok.ann, "GET", "/api/me")).features || {}; ok(!f.depth && !f.clean, "held: the app isn't told to draw the new screens", f);
});
console.log(failed ? failed + " failed" : "all good"); process.exit(failed ? 1 : 0);
