// Apple Health clocks and "What was this?" on the real Worker with a local database (Dec 22, 2026).
//   UTC times from the iPhone app land on the member's own day, one workout is saved once, rows already saved are never touched;
//   the member's answer sits beside what the watch or ring sent, and the next workout like it is filled in and marked so.
//   cd api && node ../tests/workout_said.mjs   (starts its own server; local member only)
import {spawn, execFileSync} from "node:child_process"; import {mkdtempSync, rmSync} from "node:fs"; import {tmpdir} from "node:os"; import {join} from "node:path";
import {d1exec} from "./d1_local.mjs";
const PORT = 8826, API = "http://127.0.0.1:" + PORT; let bad = 0;
const ok = (c, name) => { console.log((c ? "ok " : "FAIL ") + name); if (!c) bad++; }, sleep = ms => new Promise(r => setTimeout(r, ms));
const day = k => new Date(Date.now() - 5 * 36e5 - k * 864e5).toISOString().slice(0, 10);   // days in UTC-5, the test member's clock
const dir = mkdtempSync(join(tmpdir(), "said-")), sql = q => JSON.parse(d1exec(dir, q))[0].results;
execFileSync("npx", ["wrangler", "d1", "migrations", "apply", "hybrid", "--local", "--persist-to", dir], {stdio: "ignore", env: {...process.env, CI: "1"}});
const dev = spawn("npx", ["wrangler", "dev", "--var", "AI_ASK_ALL:0", "--port", String(PORT), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir], {stdio: "ignore", detached: true});
const stop = () => { try { process.kill(-dev.pid); } catch(e){} rmSync(dir, {recursive: true, force: true}); };
for (const s of ["SIGTERM", "SIGINT"]) process.on(s, () => { stop(); process.exit(1); });
const H = token => ({"Content-Type": "application/json", Origin: "http://localhost:8000", Authorization: "Bearer " + token});
try {
  for (let i = 0; i < 40; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await sleep(1500); }
  const {token} = await fetch(API + "/api/signup", {method: "POST", headers: {"Content-Type": "application/json", Origin: "http://localhost:8000"}, body: JSON.stringify({email: "said-" + Date.now() + "@example.com", password: "Devices-test-123!", name: "Dev", agree: true})}).then(r => r.json());
  ok(!!token, "signed up a throwaway local member"); const uid = sql("SELECT id FROM users ORDER BY created DESC LIMIT 1")[0].id;
  const wk = (b, tz) => fetch(API + "/api/healthkit/sync", {method: "POST", headers: H(token), body: JSON.stringify({tz, workouts: b})}).then(r => r.json());

  /* Dec 22: the iPhone app sends UTC times. The same ride from the ring (10:09 AM) came in as 3:09 PM and stayed a second workout; evening
     workouts landed on the next day. Then "What was this?": the answer is kept beside what the ring sent, and remembered. */
  const E = day(9), all = () => sql(`SELECT id, source, ext_id, date, start_local, type, name, sport, minutes, said, said_auto, type_set, rpe FROM activities WHERE user_id = '${uid}' AND date BETWEEN '${day(12)}' AND '${day(3)}' ORDER BY start_local`);
  const utc = (d, hm) => new Date(Date.parse(d + "T" + hm + ":00-05:00")).toISOString().replace(".000", ""), NYC = "America/Jamaica";   // UTC-5 all year, so the test doesn't depend on the season
  const put = (ext, d, hm, min, sport) => sql(`INSERT INTO activities (id, user_id, source, ext_id, date, type, name, mi, minutes, start_local, sport, created) VALUES (lower(hex(randomblob(10))), '${uid}', 'oura', '${ext}', '${d}', 'other', '${sport}', 0, ${min}, '${d}T${hm}', '${sport}', '${new Date().toISOString()}')`);
  put("row1", E, "10:09", 56, "Rowing");
  const U1 = {uuid: "aaaaaaaa-2222-3333-4444-555555555555", type: "Workout", start: utc(E, "10:09"), duration: "56 min"}, U2 = {uuid: "bbbbbbbb-2222-3333-4444-555555555555", type: "Workout", start: utc(E, "20:52"), duration: "30 min"};
  let z = await wk([U1, U2], NYC), rows9 = all();
  ok(z.workouts.already_here === 1 && z.workouts.new === 1 && rows9.length === 2 && rows9[0].source === "oura" && rows9[0].name === "Rowing" && rows9[1].date === E && rows9[1].start_local === E + "T20:52", "UTC times from the iPhone app: the ring's workout isn't doubled, the evening one stays on its day " + JSON.stringify([z.workouts, rows9]));
  z = await wk([U1, U2, {...U2, uuid: "cccccccc-2222-3333-4444-555555555555"}], NYC); ok(z.workouts.new === 0 && all().length === 2, "sent again, and once more under another id: still two " + JSON.stringify(z.workouts));
  // a row saved the old way (UTC clock, next day) stays as it is, and its workout is neither added again nor changed
  sql(`UPDATE activities SET date = '${day(8)}', start_local = '${day(8)}T01:52' WHERE user_id = '${uid}' AND ext_id LIKE '%bbbbbbbb%'`);
  z = await wk([U2, {...U2, uuid: "dddddddd-2222-3333-4444-555555555555"}], NYC); rows9 = all();
  ok(z.workouts.new === 0 && rows9.length === 2 && rows9[1].start_local === day(8) + "T01:52", "a workout saved with the old clock isn't added again and isn't touched " + JSON.stringify([z.workouts, rows9]));
  const det = (id, b) => fetch(API + "/api/activity/" + id + "/details", {method: "PUT", headers: H(token), body: JSON.stringify(b)}).then(async r => ({s: r.status, j: await r.json()})), A9 = rows9[0].id;
  let d9 = await det(A9, {said: "class", rpe: 7}); rows9 = all();
  ok(d9.s === 200 && d9.j.activity.said === "class" && rows9[0].said === "class" && rows9[0].rpe === 7 && rows9[0].type === "other" && rows9[0].name === "Rowing" && rows9[0].sport === "Rowing" && !rows9[0].type_set, "the answer sits beside what the ring sent " + JSON.stringify(rows9[0]));
  d9 = await det(A9, {said: "bike"}); ok(d9.j.activity.type === "bike" && d9.j.activity.src_type === "other" && all()[0].type === "other", "a ride also counts as a ride, the ring's own type is kept " + JSON.stringify(d9.j));
  d9 = await det(A9, {said: "class"}); ok(d9.j.activity.type === "other" && d9.j.activity.said === "class", "changing it back works " + JSON.stringify(d9.j));
  // the title follows the answer on every read; the ring's name stays in the row, and a name they type wins
  const nm9 = v => fetch(API + "/api/activity/" + A9 + "/name", {method: "PUT", headers: H(token), body: JSON.stringify({name: v})}).then(r => r.json()), get9 = async p => (await fetch(API + p, {headers: H(token)}).then(r => r.json())).activities.find(a => a.id === A9);
  let g9 = await get9("/api/me"), x9 = await get9("/api/activities/export"); ok(d9.j.activity.name === "Class" && g9.name === "Class" && g9.src_name === "Rowing" && x9.name === "Class" && all()[0].name === "Rowing", "Rowing answered Class is called Class everywhere, Rowing is kept underneath " + JSON.stringify([d9.j.activity.name, g9.name, g9.src_name, x9.name]));
  await nm9("5 AM crew"); d9 = await det(A9, {said: "class"}); g9 = await get9("/api/me"); ok(d9.j.activity.name === "5 AM crew" && g9.name === "5 AM crew" && !g9.name_auto, "a name they typed stays " + g9.name);
  await nm9(""); g9 = await get9("/api/me"); ok(g9.name === "Rowing", "the original name can be put back " + g9.name);
  sql(`UPDATE activities SET title = NULL WHERE id = '${A9}'`);
  ok((await det(A9, {said: "nap"})).s === 400 && (await det("0".repeat(20), {said: "class"})).s === 404, "an unknown answer or someone else's workout is refused");
  const me9 = await fetch(API + "/api/me", {headers: H(token)}).then(r => r.json()); ok(me9.activities.find(a => a.id === A9).said === "class", "the app gets the answer");

  // the next one like it: filled in from their answer, marked as filled in, and theirs once they confirm it
  const T = day(0), P = {name: "Dev", goal: "5k", raceDate: null, weekly: 12, longest: 4, days: [0, 1, 2, 3, 4, 5, 6], longDay: 6, lifts: 0, age: 30, start: day(20), built: day(20), pv: 4};
  await fetch(API + "/api/settings", {method: "PUT", headers: H(token), body: JSON.stringify({tz: NYC})});
  const pr = await fetch(API + "/api/profile", {method: "PUT", headers: H(token), body: JSON.stringify({profile: P})}); ok(pr.status === 200, "plan saved " + pr.status);
  sql(`UPDATE activities SET name = 'Workout', sport = 'Workout' WHERE id = '${A9}'`);
  const now2 = Date.now() - 100 * 60e3, st = new Date(now2 - 5 * 36e5).toISOString().slice(0, 16), D2 = st.slice(0, 10);   // earlier today, whatever time it is
  sql(`UPDATE activities SET start_local = date || '${st.slice(10)}' WHERE id = '${A9}'`);
  await wk([{uuid: "eeeeeeee-2222-3333-4444-555555555555", type: "Workout", start: new Date(now2).toISOString().replace(/\.\d+Z/, "Z"), duration: "54 min"}, {uuid: "ffffffff-2222-3333-4444-555555555555", type: "Workout", start: new Date(now2 - 60 * 60e3).toISOString().replace(/\.\d+Z/, "Z"), duration: "20 min"}], NYC);
  let nw = []; for (let i = 0; i < 6; i++){ nw = sql(`SELECT id, start_local, minutes, said, said_auto FROM activities WHERE user_id = '${uid}' AND source = 'apple' AND created >= '${D2}' AND (ext_id LIKE '%eeeeeeee%' OR ext_id LIKE '%ffffffff%') ORDER BY minutes DESC`); if (nw[0] && nw[0].said) break; await sleep(1000); }
  ok(nw.length === 2 && nw[0].start_local === st && nw[0].said === "class" && nw[0].said_auto === 1 && !nw[1].said, "remembered for the one like it, not for a shorter one " + JSON.stringify(nw));
  const cf = await det(nw[0].id, {said: "class"}); ok(cf.j.activity.said === "class" && !cf.j.activity.said_auto, "confirming it makes it theirs " + JSON.stringify(cf.j.activity));
} catch(e){ console.log("::error::test crashed: " + (e && e.stack || e)); bad++; }
finally { stop(); }
console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
