// Share workouts automatically (Dec 23, 2026). Matthew: "turn on all my activities get shared to the friends tab ... like Strava".
// The real server code on a throwaway local database, made-up members only. What must hold: off until switched on, new workouts only
// (never a watch's history), friends only (never a club), Strava and Oura never, no map or lifts unless asked, one kept private stays
// private, one workout that came in twice is shared once, no notification, and gone with the profile or the account.
//   cd api && node ../tests/auto_share.mjs
import {spawn} from "node:child_process"; import {mkdtempSync, rmSync} from "node:fs"; import {tmpdir} from "node:os"; import {join} from "node:path";
import {d1exec} from "./d1_local.mjs"; import {freshDb} from "./d1_template.mjs";

const PORT = 8893, API = "http://127.0.0.1:" + PORT, PASS = "Community-test-123!";
let failed = 0; const ok = (c, m, x) => { console.log((c ? "ok " : "::error::") + m + (c || x == null ? "" : "\n   " + JSON.stringify(x).slice(0, 600))); if (!c) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms)), day = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10), ago = m => new Date(Date.now() - m * 60e3).toISOString();
const enc = pts => { let la = 0, ln = 0, out = ""; const one = v => { v = v < 0 ? ~(v << 1) : v << 1; let s = ""; while (v >= 0x20){ s += String.fromCharCode((0x20 | (v & 0x1f)) + 63); v >>= 5; } return s + String.fromCharCode(v + 63); };
  for (const [a, b] of pts){ const x = Math.round(a * 1e5), y = Math.round(b * 1e5); out += one(x - la) + one(y - ln); la = x; ln = y; } return out; };
const HOME = [38.9012, -77.0412];
const loop = []; for (let i = 0; i <= 120; i++){ const t = i / 120 * 2 * Math.PI; loop.push([HOME[0] + .018 * (1 - Math.cos(t)), HOME[1] + .02 * Math.sin(t)]); }

let dir = mkdtempSync(join(tmpdir(), "auto-")), sql = q => JSON.parse(d1exec(dir, q))[0].results; freshDb(dir);
let dev = spawn("npx", ["wrangler", "dev", "--port", String(PORT), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir, "--var", "OUTBOX_URL:http://127.0.0.1:1/none", "--var", "BUILD13_OPEN:autoshare"], {stdio: "ignore", detached: true});
try {
  for (let i = 0; i < 60; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await sleep(1000); }
  const tok = {}, id = {};
  const call = async (who, method, path, data) => { const go = () => fetch(API + path, {method, headers: {"Content-Type": "application/json", Origin: "http://localhost:8000", ...(tok[who] ? {Authorization: "Bearer " + tok[who]} : {})}, body: data ? JSON.stringify(data) : undefined}), r = await go().catch(() => sleep(1500).then(go)), j = await r.json().catch(() => ({})); return {s: r.status, ...j}; };
  const C = (who, at, data) => (put(), call(who, data ? "POST" : "GET", "/api/community" + at, data));
  for (const n of ["ann", "ben", "cat", "dan"]){ tok[n] = (await call(null, "POST", "/api/signup", {email: n + "-auto@mileset-test.dev", password: PASS, name: "Real" + n, agree: true, adult: true})).token; await call(n, "PUT", "/api/settings", {tz: "UTC"}); }
  for (const u of sql("SELECT id, email FROM users")) id[u.email.split("-")[0]] = u.id;
  let n = 0; const todo = [];   // new workouts wait here and go in together, right before anyone looks
  const put = () => { if (todo.length) sql(todo.splice(0).join("; ")); };
  const add = (who, k, x) => { const o = {id: who + k, user_id: id[who], source: "garmin", ext_id: "e" + k, date: day(0), type: "run", name: "SECRET", mi: 5, minutes: 40 + 7 * n++, avg_hr: 147, start_local: day(0) + "T" + String(n % 24).padStart(2, "0") + ":10", created: new Date().toISOString(), ...x};
    todo.push("INSERT INTO activities (" + Object.keys(o).join() + ") VALUES (" + Object.values(o).map(v => v === null ? "NULL" : typeof v === "number" ? v : "'" + v + "'").join() + ")"); };
  const feed = async w => (await C(w, "/feed")).posts || [], mine = async w => ((await C(w, "/shared")).shared || []).map(x => x.activity).sort().join();

  ok((await C("ann", "/auto", {on: true})).s === 403, "no profile: it can't be switched on");
  for (const w of ["ann", "ben", "cat"]) await C(w, "/profile", {name: w[0].toUpperCase() + w.slice(1), handle: w + "_runs"});
  await C("ben", "/friend", {handle: "ann_runs", do: "add"}); await C("ann", "/friend", {handle: "ben_runs", do: "accept"});
  const club = (await call("ann", "POST", "/api/crews", {name: "Dawn Patrol", nickname: "Annie", metric: "workouts"})).crews[0]; await call("dan", "POST", "/api/crews/join", {code: club.code, nickname: "Danny"}); await call("ben", "POST", "/api/crews/join", {code: club.code, nickname: "Benny"});
  ok(JSON.stringify((await C("ann", "")).auto) === '{"on":false,"map":false,"lifts":false}', "off to start, map and lifts too");
  add("ann", "before", {created: ago(5)}); ok(!(await feed("ben")).length, "off: nothing is shared by itself");
  ok((await C("ann", "/auto", {on: "yes"})).s === 400, "only a real yes or no");
  const on = await C("ann", "/auto", {on: true}); ok(on.auto.on && !on.auto.map && !on.auto.lifts, "switched on, without map or lifts");
  ok(!(await feed("ben")).length, "a workout from before the switch stays private");
  await sleep(20);
  add("ann", "hist", {date: day(9), start_local: day(9) + "T07:00"}); add("ann", "yday", {date: day(1), start_local: day(1) + "T07:00"}); ok(!(await feed("ben")).length, "a watch that sends its history afterwards: still private");

  const pings = () => sql("SELECT COUNT(*) AS n FROM community_pings WHERE from_id = '" + id.ann + "' AND user_id = '" + id.ben + "'")[0].n, p0 = pings();
  add("ann", "gar", {poly: enc(loop)}); add("ann", "lif", {source: "manual", type: "lift", mi: 0}); add("ann", "app", {source: "apple", origin: "other"}); add("ann", "who", {source: "whoop"});
  for (const [k, x] of [["str", {source: "strava"}], ["our", {source: "oura"}], ["cor", {source: "coros"}], ["aps", {source: "apple", origin: "strava"}], ["apo", {source: "apple", origin: "oura"}], ["apn", {source: "apple", origin: null}], ["bad", {title: "fuck this"}]]) add("ann", k, x);
  todo.push("INSERT INTO lift_logs (user_id, date, ex, weight, reps, sets, hit, updated) VALUES ('" + id.ann + "', '" + day(0) + "', 'Bench press', 135, 5, 3, 1, 'x')");
  let f = await feed("ben"); ok(f.length === 4 && await mine("ann") === "annapp,anngar,annlif,annwho", "new ones from Garmin, WHOOP, Apple Health and by hand are shared. Strava, Oura, COROS, unknown apps and a bad name aren't", f.map(x => x.source + " " + x.title));
  // a share's id is random letters and numbers, so it can hold "147" by chance (Dec 25): it's left out of the search
  const leak = JSON.stringify(f.map(({sid, ...x}) => x)).match(/.{0,40}(SECRET|147|:10)/); ok(f.every(x => !x.route && !x.lifts), "no map and no lifts", f.map(x => [x.source, x.route, x.lifts])); ok(!leak, "no heart rate, time or watch name", leak && leak[0]);
  ok(pings() === p0, "friends get no notification for it");
  ok(!(await feed("cat")).length && !(await C("cat", "/person", {handle: "ann_runs"})).posts.length, "someone who isn't a friend sees nothing");
  ok(!(await C("ben", "/club", {club: club.id})).posts.length, "it never goes to a club");
  await feed("ben"); ok((await feed("ben")).length === 4 && sql("SELECT COUNT(*) AS n FROM community_shares")[0].n === 4, "looking twice shares nothing twice");
  await Promise.all([1, 2, 3, 4].map(() => feed("ben"))); add("ann", "race"); await Promise.all([1, 2, 3, 4].map(() => feed("ben"))); ok(sql("SELECT COUNT(*) AS n FROM community_shares WHERE activity_id = 'annrace'")[0].n === 1, "several people looking at once: still one share");
  await C("ann", "/unshare", {activity: "annrace"});

  // keep one private
  await C("ann", "/unshare", {activity: "annwho"}); ok(!(await mine("ann")).includes("who") && (await feed("ben")).length === 3, "kept private: gone, and it stays gone");
  const two = {date: day(0), start_local: day(0) + "T23:01", minutes: 311};
  add("ann", "tw1", {source: "apple", origin: "other", ...two}); await C("ann", "/unshare", {activity: "anntw1"}); add("ann", "tw2", {...two, minutes: 312, start_local: day(0) + "T23:03"}); ok(!/tw/.test(await mine("ann")), "kept private before anyone looked, and a second copy of it stays private too", await mine("ann"));
  add("ann", "dp1", {...two, start_local: day(0) + "T22:20", minutes: 200}); add("ann", "dp2", {source: "apple", origin: "garmin", ...two, start_local: day(0) + "T22:20", minutes: 201}); ok(((await mine("ann")).match(/dp/g) || []).length === 1, "one workout that came in twice is shared once", await mine("ann"));
  ok((await C("ann", "/share", {activity: "annwho"})).sid && (await mine("ann")).includes("who"), "sharing it by hand brings it back");
  sql("UPDATE activities SET title = 'Hill day' WHERE id = 'annbad'"); ok((await mine("ann")).includes("bad"), "renamed to something fine: shared then");

  // map and lifts
  ok((await C("ann", "/auto", {on: true, map: true, lifts: true})).auto.map === true, "map and lifts switched on"); await sleep(20);
  f = await feed("ben"); ok(f.every(x => !x.route && !x.lifts), "what was already shared doesn't change");
  add("ann", "map", {poly: enc(loop), title: "Mapped"}); add("ann", "late", {title: "Late map"}); add("ann", "lf2", {source: "manual", type: "lift", mi: 0, title: "Leg day"}); f = await feed("ben"); const by = t => f.find(x => x.title === t) || {};
  ok((by("Mapped").route || []).length && !JSON.stringify(by("Mapped").route).includes(enc(loop).slice(0, 30)), "a new run has its map, start and finish cut out"); ok((by("Leg day").lifts || []).length === 1, "a new lift shows its lifts");
  ok(!by("Late map").route, "a run whose route hasn't come in yet has no map"); sql("UPDATE activities SET poly = '" + enc(loop).replace(/'/g, "''") + "' WHERE id = 'annlate'"); f = await feed("ben"); ok((by("Late map").route || []).length > 0, "and gets it when the route arrives");
  await C("ann", "/share", {activity: "annmap"}); f = await feed("ben"); ok(!by("Mapped").route, "map taken off one by hand: it stays off");

  // reported, off, on again
  sql("UPDATE community_shares SET hidden = 1 WHERE activity_id = 'annlf2'"); f = await feed("ben"); ok(!by("Leg day").title, "one taken down after reports isn't shared again");
  const c0 = (await feed("ben")).length; ok((await C("ann", "/auto", {on: false})).auto.on === false, "switched off"); add("ann", "off"); ok((await feed("ben")).length === c0, "off: the next one stays private, the earlier ones stay shared");
  await C("ann", "/auto", {on: true}); ok(!(await mine("ann")).includes("annoff"), "on again: what came in while it was off stays private");
  await C("ann", "/off", {}); add("ann", "gone"); await C("ann", "/profile", {name: "Ann", handle: "ann_runs"}); ok((await C("ann", "")).auto.on === false && !(await mine("ann")).includes("gone"), "turning the profile off switches it off too");
  const kept = sql("SELECT COUNT(*) AS n FROM community_private")[0].n; await call("ann", "DELETE", "/api/account", {password: PASS, confirm: "DELETE"});
  ok(kept > 0 && sql("SELECT (SELECT COUNT(*) FROM community_private) + (SELECT COUNT(*) FROM community_shares) AS n")[0].n === 0, "deleting the account removes all of it");

  // as it ships: held for Build 13 (api/build13.mjs), so only Apple's review account and the owner's have it
  process.kill(-dev.pid); await sleep(1500);
  dev = spawn("npx", ["wrangler", "dev", "--port", String(PORT), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir, "--var", "OUTBOX_URL:http://127.0.0.1:1/none", "--var", "BUILD13_OPEN:none", "--var", "OWNER_EMAIL:cat-auto@mileset-test.dev"], {stdio: "ignore", detached: true});
  for (let i = 0; i < 60; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await sleep(1000); }
  await C("dan", "/profile", {name: "Dan", handle: "dan_runs"}); await C("ben", "/friend", {handle: "dan_runs", do: "add"}); await C("dan", "/friend", {handle: "ben_runs", do: "accept"});
  ok((await C("dan", "")).on && !("auto" in await C("dan", "")) && (await C("dan", "/auto", {on: true})).s === 404, "switched off for members: no switch, and it can't be turned on");
  sql("UPDATE community_profiles SET auto_from = '" + ago(1) + "', auto_day = '" + day(0) + "' WHERE user_id = '" + id.dan + "'"); add("dan", "x1"); ok(!(await feed("ben")).some(p => p.who.handle === "dan_runs") && !(await mine("dan")), "and nothing goes out by itself, even if it was on before");
  sql("UPDATE community_profiles SET auto_from = NULL WHERE user_id = '" + id.dan + "'; INSERT OR REPLACE INTO not_members (user_id, why, created) VALUES ('" + id.dan + "', 'review', 'x')");
  const nm = () => sql("SELECT COUNT(*) AS n FROM not_members")[0].n, fe = async w => ((await call(w, "GET", "/api/me")).features || {}).autoshare; ok(await fe("ben") === false && await fe("dan") === true && await fe("cat") === true, "/api/me says who has it: the review account and the owner, not a member");
  const n0 = nm(); ok((await C("cat", "/auto", {on: true})).auto.on === true && !("auto" in await C("ben", "")) && nm() === n0, "the owner has it too, and who counts as a member didn't change");
  ok((await C("dan", "")).auto.on === false && (await C("dan", "/auto", {on: true})).auto.on === true, "Apple's review account has the switch"); await sleep(20); add("dan", "x2"); ok((await feed("ben")).filter(p => p.who.handle === "dan_runs").length === 1, "and it works there");
} catch(e){ ok(false, "the test ran to the end: " + (e && e.stack || e)); }
finally { try { process.kill(-dev.pid); } catch(e){} rmSync(dir, {recursive: true, force: true}); }
console.log(failed ? failed + " failed" : "auto share: all checks passed"); process.exit(failed ? 1 : 0);
