// Hand-logged workouts keep seconds and can have time and distance corrected (#972). Its own local API and throwaway database.
//   cd api && node ../tests/manual_time_api.mjs
import {spawn} from "node:child_process"; import {mkdtempSync, rmSync} from "node:fs"; import {tmpdir} from "node:os"; import {join} from "node:path";
import {freshDb} from "./d1_template.mjs"; import {d1exec} from "./d1_local.mjs";
const PORT = 8877, API = "http://127.0.0.1:" + PORT; let failed = 0;
const ok = (c, m, d) => { console.log((c ? "ok " : "::error::") + m + (c || d === undefined ? "" : " " + JSON.stringify(d))); if (!c) failed++; }, sleep = ms => new Promise(r => setTimeout(r, ms));
const dir = mkdtempSync(join(tmpdir(), "mt-")); freshDb(dir);
const sql = q => { for (let i = 1; ; i++){ try { return JSON.parse(d1exec(dir, q))[0].results; } catch(e){ if (i >= 5) throw e; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1000); } } };
const dev = spawn("npx", ["wrangler", "dev", "--port", String(PORT), "--inspector-port", String(PORT + 1000), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir], {stdio: "ignore", detached: true});
const call = async (tok, m, p, d) => { const r = await fetch(API + p, {method: m, headers: {"Content-Type": "application/json", Origin: "http://localhost:8000", ...(tok ? {Authorization: "Bearer " + tok} : {})}, body: d ? JSON.stringify(d) : undefined}); return {s: r.status, j: await r.json().catch(() => ({}))}; };
try {
  for (let i = 0; i < 40; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await sleep(1000); }
  const join1 = async n => (await call(null, "POST", "/api/signup", {email: n + "-" + Date.now() + "@example.com", password: "Manual-test-123!", name: n, agree: true, adult: true})).j.token, pause = () => sleep(61000), A = await join1("Owner"), B = await join1("Other"); ok(A && B, "two throwaway members");
  const uid = sql("SELECT id FROM users WHERE name = 'Owner'")[0].id, date = new Date().toISOString().slice(0, 10), log = (b, t = A) => call(t, "POST", "/api/activity", {date, type: "run", ...b}), me = async id => (await call(A, "GET", "/api/me")).j.activities.find(x => x.id === id), edit = (id, b, t = A) => call(t, "PUT", "/api/activity/" + id + "/details", b);
  let r = await log({mi: 7, minutes: 57, seconds: 3407, cid: "abcdef123456"}); const id = r.j.activity?.id; ok(r.s === 200 && r.j.activity.seconds === 3407 && r.j.activity.minutes === 57, "7 mi in 56:47 is kept to the second", r);
  r = await log({mi: 7, minutes: 57, seconds: 3407, cid: "abcdef123456"}); ok(r.j.activity?.id === id && r.j.activity.seconds === 3407, "sent twice from the offline list, saved once");
  let a = await me(id); ok(a && a.seconds === 3407 && !a.st, "the app gets the seconds back", a);
  r = await log({mi: 5, minutes: 45}); const old = r.j.activity.id; a = await me(old); ok(r.s === 200 && a.minutes === 45 && a.seconds == null, "a phone with the older app still logs whole minutes");
  r = await edit(id, {minutes: 58, seconds: 3480, mi: 7.25}); a = await me(id); ok(r.s === 200 && a.mi === 7.25 && a.seconds === 3480 && a.minutes === 58, "time and distance can be corrected", a);
  r = await edit(id, {minutes: 60}); a = await me(id); ok(r.s === 200 && a.minutes === 60 && a.seconds == null, "an edit in whole minutes drops the old seconds", a);
  for (const [b, w] of [[{seconds: -5}, "a negative time"], [{seconds: 12.5}, "a part second"], [{mi: 900}, "900 miles"], [{mi: "7"}, "text for a distance"], [{seconds: 0, mi: 0}, "nothing left"]]) ok((await edit(id, b)).s === 400, w + " is refused");
  // Dec 30: the date can be corrected too, and the coach's note about it goes along
  const D = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10); await pause();
  sql(`INSERT OR REPLACE INTO reviews (activity_id, user_id, date, data, created) VALUES ('${id}', '${uid}', '${date}', '{}', '${date}')`);
  r = await edit(id, {date: D(-7)}); a = await me(id); ok(r.s === 200 && r.j.activity.date === D(-7) && a.date === D(-7) && a.minutes === 60, "the date can be corrected, and nothing else changes", a);
  ok(sql("SELECT date FROM reviews WHERE activity_id = '" + id + "'")[0].date === D(-7), "its review moves with it");
  for (const [b, w] of [[{date: D(3)}, "a day still to come"], [{date: "2026-02-31"}, "a day that doesn't exist"], [{date: "last week"}, "words"], [{date: null}, "no date"]]) ok((await edit(id, b)).s === 400, w + " is refused");
  ok((await edit(id, {mi: 1}, B)).s === 404, "another member can't change it");
  await pause(); const sid = n => String(n).padStart(20, "0"); let i = 0;
  for (const s of ["garmin", "strava", "apple", "oura", "whoop"]){ i++; sql(`INSERT INTO activities (id, user_id, source, ext_id, date, type, name, mi, minutes, created, stats) VALUES ('${sid(i)}', '${uid}', '${s}', 'e${i}', '${date}', 'run', 'x${i}', ${3 + i}, ${30 + i}, '${date}', ${s === "strava" ? "NULL" : "'{\"cad\":80}'"});`);
    ok((await edit(sid(i), {date: "2026-12-01"})).s === 403 && sql("SELECT date FROM activities WHERE id = '" + sid(i) + "'")[0].date === date, "a synced " + s + " workout keeps its own day"); r = await edit(sid(i), {mi: 1, seconds: 60}); const w = sql("SELECT mi, minutes FROM activities WHERE id = '" + sid(i) + "'")[0]; ok(r.s === 403 && w.mi === 3 + i && w.minutes === 30 + i, "a synced " + s + " workout keeps its own numbers", r); }
  await pause(); ok((await edit(sid(1), {rpe: 6})).s === 200, "and can still have its effort set");
  r = await call(A, "GET", "/api/activities/export"); ok(r.s === 200 && r.j.activities.length >= 2, "the export still works");
} finally { try { process.kill(-dev.pid); } catch(e){} await sleep(500); rmSync(dir, {recursive: true, force: true}); }
console.log(failed ? failed + " failed" : "all passed"); process.exit(failed ? 1 : 0);
