// No guessed pace on the watch (Dec 23, 2026, Build 13, held as "simple"). A runner whose pace isn't known yet gets effort in words, no pace alert
// and no belt speed, on Garmin and Apple Watch. Everyone else's workouts, and every plan, stay the same.
//   cd api && node ../tests/watch_by_feel.mjs     (PLAN_ONLY=1: plan.js alone, no server)
import "../units.js"; import "../plan.js";
import http from "node:http"; import {spawn, execFileSync} from "node:child_process"; import {mkdtempSync, rmSync} from "node:fs"; import {tmpdir} from "node:os"; import {join} from "node:path";
const HP = globalThis.HP, today = "2026-12-21"; let bad = 0; const t = (c, m, x) => { console.log((c ? "ok   " : "FAIL ") + m + (c || x === undefined ? "" : " " + JSON.stringify(x).slice(0, 300))); if (!c) bad++; };
const prof = o => ({name: "C", goal: "5k", raceDate: "2027-04-04", weekly: 0, longest: null, prDist: "none", prSec: null, paceUnknown: true, days: [1, 3, 5], longDay: 5, lifts: 0, noLift: true, weight: 170, start: today, built: today, pv: 4, rwFit: 1, ...o});
const each = (p, f) => p.weeks.forEach(w => w.days.forEach(d => d.sessions.forEach(s => f(s, d.date)))), PACE = /"targetType":"PACE"|"mps"|\bbelt \d|\d:\d\d ?(–|\/mi|\/km)/;
const run = (mi, min, n) => ({type: "run", date: HP.addDays(today, -n), mi, minutes: min});
const NEW = HP.buildPlan(prof(), today), easy = NEW.P.E;
// who counts as known
t(!HP.paceKnown(NEW, [], today).known, "not running yet: the pace isn't known");
t(!HP.paceKnown(NEW, [run(2, 30, 2), run(2, 30, 4), run(2, 30, 6)], today).known && HP.paceKnown(NEW, [run(2, 30, 2), run(2, 30, 4), run(2, 30, 6)], today).own === 900, "three slower runs: their own pace, but the plan's is still a guess");
t(HP.paceKnown(NEW, [2, 4, 6].map(n => run(2, 2 * easy[1] / 60, n)), today).known, "three runs that agree with the plan: known");
t(!HP.paceKnown(NEW, [run(2, 20, 2), run(2, 20, 4)], today).known, "two runs aren't enough");
for (const [n, o] of [["a race time", {prDist: "5k", prSec: 1500}], ["a typed pace", {easyPace: 600}], ["20 miles a week", {weekly: 20, longest: 8}]]) t(HP.paceKnown(HP.buildPlan(prof(o), today), [], today).known, n + ": known");
t(HP.paceKnown(HP.buildPlan(prof({goal: "bike"}), today), [], today).known, "no runs in the plan: nothing to guess");
// new runners: every run, both watches, miles and km, road and treadmill
for (const goal of ["5k", "10k", "half", "fitness"]) for (const u of ["imperial", "metric"]) for (const venue of [undefined, "treadmill"]){
  const p = HP.buildPlan(prof({goal}), today), was = JSON.stringify(p), left = []; let n = 0, words = 0, same = 0; p.byFeel = true;
  each(p, (s0, d) => { if (!(s0.mi > 0)) return; const s = venue ? {...s0, venue} : s0; n++;
    const g = HP.garminWorkout(p, s, {}, null, d, u), a = HP.appleWorkout(p, s, {}, null, d, u), all = JSON.stringify(g) + JSON.stringify(a); if (PACE.test(all)) left.push([s.title, all.match(PACE)[0]]); if (/slow enough to talk|able to talk|conversational|walk breaks/.test(all)) words++;
    const q = {...p, byFeel: false}, g0 = HP.garminWorkout(q, s, {}, null, d, u), sh = w => JSON.stringify(w.segments[0].steps.map(x => [x.durationType, x.durationValue, (x.steps || []).length, x.repeatValue])); if (sh(g) === sh(g0)) same++; });
  delete p.byFeel; t(n > 5 && !left.length && words > n / 2 && same === n && JSON.stringify(p) === was, "new runner, " + goal + ", " + u + (venue ? ", treadmill" : "") + ": " + n + " runs by feel, same distances, plan untouched", left.slice(0, 3)); }
{ const p = HP.buildPlan(prof({target: "hr", age: 30}), today); p.byFeel = true; p.hrZones = HP.zonesFrom(null, 30); let hr = 0, pc = 0; each(p, (s, d) => { const g = JSON.stringify(HP.garminWorkout(p, s, {}, null, d) || ""); if (/HEART_RATE/.test(g)) hr++; if (/"PACE"/.test(g)) pc++; }); t(hr > 5 && !pc, "chose heart rate: keeps the heart rate targets"); }
{ const p = HP.buildPlan(prof({goalSec: 1800}), today), r = f => { p.byFeel = f; let o = ""; each(p, (s, d) => { if (s.type === "race") o = JSON.stringify(HP.garminWorkout(p, s, {}, null, d)); }); return o; }; t(/goal 30:00/.test(r(true)) && r(true) === r(false), "race day with their own goal time is sent as before"); }
if (!process.env.PLAN_ONLY){   // the real send, against a fake Garmin: Apple's review account has it, a member doesn't until it's open
  const PORT = 8872, MOCK = 9972, API = "http://127.0.0.1:" + PORT, sent = {A: [], B: []}, sleep = ms => new Promise(r => setTimeout(r, ms)); let id = 100;
  const mock = http.createServer((q, r) => { let raw = ""; const tok = (q.headers.authorization || "").slice(-1); q.on("data", c => raw += c).on("end", () => { const send = b => { r.writeHead(200, {"Content-Type": "application/json"}); r.end(JSON.stringify(b)); };
    if (q.url.startsWith("/wellness-api/")) return send(["WORKOUT_IMPORT"]); if (q.url === "/workoutportal/workout/v2"){ sent[tok].push(raw); return send({workoutId: ++id}); } if (q.method === "GET") return send([]); send(++id); }); }).listen(MOCK, "127.0.0.1");
  const {d1exec} = await import("./d1_local.mjs"), dir = mkdtempSync(join(tmpdir(), "wbf-")), sql = q => { let e0; for (let i = 0; i < 5; i++){ try { return JSON.parse(d1exec(dir, q))[0].results; } catch(e){ e0 = e; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1000); } } throw e0; };
  execFileSync("npx", ["wrangler", "d1", "migrations", "apply", "hybrid", "--local", "--persist-to", dir], {stdio: "ignore", env: {...process.env, CI: "1"}});
  const dev = spawn("npx", ["wrangler", "dev", "--port", String(PORT), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir, "--test-scheduled", "--var", "BUILD13_OPEN:none", "--var", "PAYWALL_ENABLED:off", "--var", "GARMIN_API:http://127.0.0.1:" + MOCK, "--var", "OUTBOX_URL:http://127.0.0.1:" + MOCK + "/none"], {stdio: "ignore", detached: true});
  try { for (let i = 0; i < 40; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await sleep(1500); }
    for (const n of ["A", "B"]) await fetch(API + "/api/signup", {method: "POST", headers: {"Content-Type": "application/json", Origin: "http://localhost:8000"}, body: JSON.stringify({email: "wbf-" + n + "-" + Date.now() + "@example.com", password: "Watch-by-feel-123!", name: n, agree: true})});
    const uid = Object.fromEntries(sql("SELECT id, name FROM users").map(r => [r.name, r.id])), day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10), P = JSON.stringify(prof({goal: "fitness", raceDate: null, days: [0, 1, 2, 3, 4, 5], start: HP.mondayOf(day(0)), built: day(0)}));
    for (const n of ["A", "B"]) sql(`INSERT INTO profiles (user_id, data, updated) VALUES ('${uid[n]}', '${P}', '${day(0)}T00:00:00.000Z'); INSERT INTO garmin_links (user_id, garmin_user_id, access_token, refresh_token, expires_at, connected, wk_due) VALUES ('${uid[n]}', 'g-${n}', 'tok-${n}', 'r', ${Math.floor(Date.now() / 1000) + 86400}, '${day(-1)}', '2026-01-01');`);
    sql(`INSERT INTO not_members (user_id, why, created) VALUES ('${uid.A}', 'review', '2026-12-10')`);
    for (let k = 0; k < 6 && !(sent.A.length && sent.B.length); k++){ await fetch(API + "/__scheduled?cron=*+*+*+*+*").catch(() => 0); await sleep(4000); }
    const a = sent.A.join(), m = sent.B.join(); t(sent.A.length && !PACE.test(a) && /talk|walk breaks/.test(a), "Garmin send, review account: no pace (" + sent.A.length + " workouts)", a.slice(0, 200));
    t(sent.B.length && /"targetType":"PACE"/.test(m), "Garmin send, a member while it's held: as before (" + sent.B.length + ")", m.slice(0, 200));
    t(sql("SELECT data FROM profiles").every(r => r.data === P), "nobody's saved plan is changed");
  } catch(e){ t(false, "crashed: " + (e && e.stack || e)); } finally { try { process.kill(-dev.pid); } catch(e){} mock.close(); rmSync(dir, {recursive: true, force: true}); } }
console.log(bad ? bad + " failed" : "watch by feel: all checks pass"); process.exit(bad ? 1 : 0);
