// Community (Dec 21, 2026): nobody can see what wasn't shared with them. Matthew: "make like your own profile, like Strava and
// endorphins, and share your runs and create run clubs ... I don't want it to be chaotic", "people should get notifications".
// Its own local API, a stand-in AI (photo check) and a stand-in Apple push server, on a throwaway local database. Made-up members only:
//   ann shares · ben is ann's friend · cat is a stranger · dan is in ann's club but not a friend · eve gets blocked · own is the owner
// EVERY answer anyone but ann gets is searched for ann's private data (heart rate, calories, notes, times, ids, email, real name).
//   cd api && node ../tests/community.mjs
import http from "node:http";
import {spawn} from "node:child_process";
import {mkdtempSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {generateKeyPairSync} from "node:crypto";
import {d1exec} from "./d1_local.mjs";
import {freshDb} from "./d1_template.mjs";
import {medals, cutRoute, decodePolyline, cleanPhoto, originOf, sharable, socialPush} from "../api/community.mjs";

const PORT = 8894, MOCK = 9994, API = "http://127.0.0.1:" + PORT, PASS = "Community-test-123!";
let failed = 0, aiSays = "OK", aiCalls = 0; const pushes = [];
const ok = (cond, msg) => { console.log((cond ? "ok " : "::error::") + msg); if (!cond) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const day = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);

/* ---------- 1. the pure parts ---------- */
const enc = pts => { let la = 0, ln = 0, out = ""; const one = v => { v = v < 0 ? ~(v << 1) : v << 1; let s = ""; while (v >= 0x20){ s += String.fromCharCode((0x20 | (v & 0x1f)) + 63); v >>= 5; } return s + String.fromCharCode(v + 63); };
  for (const [a, b] of pts){ const x = Math.round(a * 1e5), y = Math.round(b * 1e5); out += one(x - la) + one(y - ln); la = x; ln = y; } return out; };
const dist = (a, b) => Math.hypot((a[0] - b[0]) * 111320, (a[1] - b[1]) * 111320 * Math.cos(a[0] * Math.PI / 180));
// closest a drawn line gets to a point, checked along each piece, not only at its ends
const closest = (lines, p) => Math.min(...lines.flatMap(l => l.slice(1).flatMap((b, i) => { const a = l[i], out = []; for (let t = 0; t <= 1; t += .1) out.push(dist(p, [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])); return out; })));
const HOME = [38.9012, -77.0412];
const loop = []; for (let i = 0; i <= 120; i++){ const t = i / 120 * 2 * Math.PI; loop.push([HOME[0] + .018 * (1 - Math.cos(t)), HOME[1] + .02 * Math.sin(t)]); }
{
  let worst = 1e9, shown = 0;
  for (let k = 0; k < 300; k++){ const h = [HOME[0] + k * .0007, HOME[1] - k * .0009], pts = loop.map(p => [p[0] - HOME[0] + h[0], p[1] - HOME[1] + h[1]]), l = await cutRoute(pts, "salt" + k); if (l){ shown++; worst = Math.min(worst, closest(l, h)); } }
  ok(shown === 300 && worst >= 399, "300 loops from 300 homes: no line ever comes within 400 m of the door (closest " + Math.round(worst) + " m)");
  const gap = [HOME, [HOME[0] + .02, HOME[1]], [HOME[0] - .02, HOME[1] + .0001], [HOME[0] - .02, HOME[1] + .03], [HOME[0], HOME[1] + .03]], g = await cutRoute(gap, "s");
  ok(!g || closest(g, HOME) >= 399, "two far points whose line passes the door: that line is cut too");
  ok(await cutRoute(loop.map(p => [HOME[0] + (p[0] - HOME[0]) * .1, HOME[1] + (p[1] - HOME[1]) * .1]), "s") === null, "a short run near home shows no map at all");
  ok(JSON.stringify(await cutRoute(loop, "s")) === JSON.stringify(await cutRoute(loop, "s")), "the same door hides the same circle every time, so many runs can't be averaged back to it");
  ok(JSON.stringify(decodePolyline(enc([[38.5, -120.2], [40.7, -120.95]]))) === "[[38.5,-120.2],[40.7,-120.95]]", "route decoding is right");
}
ok(originOf("com.strava.stravaride") === "strava" && originOf("Oura") === "oura" && originOf("com.garmin.connect.mobile") === "garmin" && originOf("com.apple.health.1") === "other" && originOf("") === null, "an Apple Health workout knows which app wrote it");
ok(["strava", "oura", "coros", "suunto", "wahoo", "health", "", undefined].every(s => !sharable({source: s})) && [null, "strava", "oura"].every(o => !sharable({source: "apple", origin: o})), "Strava, Oura, unknown apps and unknown origins can't be shared");
const A = (date, type, mi, x) => ({id: date + type, date, type, mi: mi || 0, source: "manual", ...x}), keys = (a, l, m) => medals(a, l || [], m).map(x => x.key).sort().join();
ok(keys([]) === "" && keys([A("2026-01-01", "bike", 60)]) === "", "no history, or a long ride: no run medals");
ok(keys([A("2026-01-01", "run", 13.1)]) === "run10,run16.1,run21.1,run5", "a half gives the half and the shorter ones, not the marathon");
ok(medals([A("2026-02-01", "run", 5), A("2026-01-01", "run", 4)], [], false).find(m => m.key === "run5").date === "2026-01-01", "a medal has the date of the FIRST time");
const L = (ex, weight, x) => ({date: "2026-01-02", ex, weight, reps: 5, hit: 1, ...x});
ok(keys([], [L("Bench Press", 135), L("Bench press", 95)]) === "liftB135", "one lift shows only its best");
ok(keys([], [L("Bench Press", 134), L("Back squat", 225, {hit: 0}), L("Incline bench press", 225), L("Romanian deadlift", 315)]) === "liftB95", "a missed lift or a different lift doesn't count");
ok(keys([], [L("Deadlift", 220.5)], true) === "liftD100", "kilograms: 100 kg deadlift");
const wk = (n, skip) => Array.from({length: n}, (_, i) => i === skip ? [] : [A(new Date(Date.UTC(2026, 0, 5 + i * 7)).toISOString().slice(0, 10), "run", 2), A(new Date(Date.UTC(2026, 0, 6 + i * 7)).toISOString().slice(0, 10), "lift")]).flat();
ok(keys(wk(4)) === "weeks4" && keys(wk(3)) === "" && keys(wk(6, 3)) === "" && keys(wk(12)) === "weeks12,weeks4", "4 and 12 weeks in a row with a run and a lift; a missed week starts over");
ok(keys([A("2026-01-01", "run", 1, {tag: "race"})]) === "race", "first race");

// a tiny real JPEG with a made-up location block and text glued on after the picture
const JPG = "/9j/4AAQSkZJRgABAQAAAAAAAAD/2wBDABALDA4MChAODQ4SERATGCgaGBYWGDEjJR0oOjM9PDkzODdASFxOQERXRTc4UG1RV19iZ2hnPk1xeXBkeFxlZ2P/wAALCABAAEABAREA/8QAFQABAQAAAAAAAAAAAAAAAAAAAAP/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oACAEBAAA/AKAAAAAAAAAAAAAAAAAAAAAP/9k=";
const raw = Buffer.from(JPG, "base64"), app1 = Buffer.concat([Buffer.from([0xff, 0xe1, 0, 20]), Buffer.from("GPS-38.9012-770412")]);
const DIRTY = Buffer.concat([raw.subarray(0, 2), app1, raw.subarray(2), Buffer.from("GLUED-ON")]).toString("base64");
const washed = Buffer.from(cleanPhoto(DIRTY) || "", "base64");
ok(washed.equals(raw), "a photo's location and anything glued on is cut out; the picture is untouched");
ok(!cleanPhoto("") && !cleanPhoto("aGVsbG8=") && !cleanPhoto(Buffer.from("<svg onload=alert(1)>".repeat(30)).toString("base64")) && !cleanPhoto(Buffer.concat([raw, Buffer.alloc(150001)]).toString("base64")), "not a JPEG, or too big: refused");

/* ---------- 2. the real server ---------- */
const mock = http.createServer((req, res) => { let b = ""; req.on("data", c => b += c); req.on("end", () => {
  res.setHeader("Content-Type", "application/json");
  if (req.url.startsWith("/v1/messages")){ aiCalls++; if (aiSays === "down"){ res.statusCode = 500; res.end("{}"); return; }
    res.end(JSON.stringify({stop_reason: "end_turn", usage: {input_tokens: 100, output_tokens: 2}, content: [{type: "text", text: aiSays}]})); return; }
  if (req.url.startsWith("/3/device/")){ try { pushes.push({to: req.url.slice(10, 12), ...JSON.parse(b).aps.alert}); } catch(e){ pushes.push({}); } res.end("{}"); return; }
  res.end("{}"); }); }).listen(MOCK, "127.0.0.1");
const KEY = generateKeyPairSync("ec", {namedCurve: "P-256"}).privateKey.export({type: "pkcs8", format: "pem"}).toString();
const dir = mkdtempSync(join(tmpdir(), "comm-"));
const sql = q => JSON.parse(d1exec(dir, q))[0].results;
freshDb(dir);
const email = n => n + "-comm@mileset-test.dev";
const dev = spawn("npx", ["wrangler", "dev", "--port", String(PORT), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir, "--test-scheduled",
  ...Object.entries({AI_ASK_ALL: "0", ANTHROPIC_URL: "http://127.0.0.1:" + MOCK + "/v1/messages", ANTHROPIC_API_KEY: "test-key", OWNER_EMAIL: email("own"), OUTBOX_URL: "http://127.0.0.1:1/none",
    APNS_HOST: "http://127.0.0.1:" + MOCK, APNS_KEY_ID: "TESTKEY123", APNS_KEY: KEY}).flatMap(([k, v]) => ["--var", k + ":" + v])], {stdio: "ignore", detached: true});
const stop = () => { try { process.kill(-dev.pid); } catch(e){} mock.close(); mock.closeAllConnections(); rmSync(dir, {recursive: true, force: true}); };

try {
  for (let i = 0; i < 60; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await sleep(1000); }
  const tok = {}, id = {}, seen = [];   // seen: every answer someone other than ann got
  const call = async (who, method, path, data) => {
    const r = await fetch(API + path, {method, headers: {"Content-Type": "application/json", Origin: "http://localhost:8000", ...(tok[who] ? {Authorization: "Bearer " + tok[who]} : {})}, body: data ? JSON.stringify(data) : undefined});
    const text = await r.text(); if (who !== "ann" && path.startsWith("/api/c")) seen.push([who, path, text]);
    let j = {}; try { j = JSON.parse(text); } catch(e){} return {s: r.status, ...j, text}; };
  const C = (who, at, data) => call(who, data ? "POST" : "GET", "/api/community" + at, data);
  const PEOPLE = ["ann", "ben", "cat", "dan", "eve", "own"];
  await Promise.all(PEOPLE.map(async n => { tok[n] = (await call(null, "POST", "/api/signup", {email: email(n), password: PASS, name: "Realname" + n, agree: true, adult: true})).token; }));
  ok(PEOPLE.every(n => tok[n]), "six made-up members");
  for (const u of sql("SELECT id, email FROM users")) id[u.email.split("-")[0]] = u.id;
  // noon where the members are, whatever the time here, so quiet hours don't decide the result
  const h = new Date().getUTCHours(), off = 12 - h, tz = h2 => h2 === 0 ? "UTC" : "Etc/GMT" + (h2 > 0 ? "-" : "+") + Math.abs(h2);
  await Promise.all(PEOPLE.map(n => call(n, "PUT", "/api/settings", {tz: tz(off)})));
  const act = (n, k, x) => { const o = {id: "act" + n + k, user_id: id[n], source: "manual", ext_id: "ext" + k, date: day(2), type: "run", name: "SECRETNAME Boston", mi: 6.2, minutes: 52, cal: 4321, avg_hr: 147, max_hr: 199, start_local: day(2) + "T05:43:21", created: day(2), note: "SECRETNOTE", descr: "SECRETDESCR", laps: "[\"SECRETLAPS\"]", venue: "SECRETVENUE", rpe: 9, ...x};
    return "INSERT INTO activities (" + Object.keys(o).join() + ") VALUES (" + Object.values(o).map(v => v === null ? "NULL" : typeof v === "number" ? v : "'" + String(v).replace(/'/g, "''") + "'").join() + ")"; };
  sql([act("ann", "gar", {source: "garmin", poly: enc(loop), title: "Bridge loop"}), act("ann", "man"), act("ann", "str", {source: "strava"}), act("ann", "our", {source: "oura"}), act("ann", "cor", {source: "coros"}),
    act("ann", "aps", {source: "apple", origin: "strava"}), act("ann", "apn", {source: "apple", origin: null}), act("ann", "apo", {source: "apple", origin: "other", mi: 3.3}), act("ann", "lif", {type: "lift", mi: 0, date: day(3)}),
    act("ann", "bad", {title: "fuck this"}), act("ann", "clb", {date: day(4)}), act("ann", "old", {date: day(70), mi: 14}), act("ben", "ben"), act("eve", "eve"),
    "INSERT INTO lift_logs (user_id, date, ex, weight, reps, sets, hit, updated) VALUES ('" + id.ann + "', '" + day(3) + "', 'Bench press', 135, 5, 3, 1, 'x')",
    ...["ann", "ben", "own"].map((n, i) => "INSERT INTO push_ios (token, user_id, env, created) VALUES ('" + (String.fromCharCode(97 + i) + String(i)).repeat(32) + "', '" + id[n] + "', 'prod', 'x')")].join("; "));
  const PHONE = {a0: "ann", b1: "ben", c2: "own"}, sentTo = (n, from = 0) => pushes.slice(from).filter(p => PHONE[p.to] === n);

  // off until turned on
  ok((await call("x", "GET", "/api/community")).s === 401, "signed out: nothing");
  ok((await C("ann", "")).on === false, "off by default");
  const gated = await Promise.all([C("cat", "/feed"), C("cat", "/friends"), C("cat", "/shared"), C("cat", "/find", {handle: "ann_runs"}), C("ann", "/share", {activity: "actannman"})]);
  ok(gated.every(r => r.s === 403), "without a profile you can't look at or share anything");
  ok((await C("ann", "/profile", {name: "sh1t", handle: "ann_runs"})).s === 400 && (await C("ann", "/profile", {name: "Ann", handle: "mileset_team"})).s === 400 && (await C("ann", "/profile", {name: "Ann", handle: "a"})).s === 400, "bad words, Mileset's own name and too-short usernames are refused");
  const mk = await Promise.all([C("ann", "/profile", {name: "Ann", handle: "ann_runs", focus: "both"}), C("ben", "/profile", {name: "Ben", handle: "ben_lifts"}), C("cat", "/profile", {name: "Cat", handle: "cat_rows"}), C("eve", "/profile", {name: "Eve", handle: "eve_rides"})]);
  ok(mk.every(r => r.on === true), "profiles made");
  ok((await C("dan", "/profile", {name: "Dan", handle: "ann_run5"})).s === 409, "a username that only looks different (5 for s) is taken");

  // photo
  ok((await C("ann", "/photo", {data: DIRTY})).photo && aiCalls === 1, "a photo is checked by the AI, then saved");
  aiSays = "NO"; ok((await C("ben", "/photo", {data: JPG})).s === 400, "the AI says no: not saved");
  aiSays = "down"; const dn = await C("ben", "/photo", {data: JPG}); ok(dn.s === 503 && !(await C("ben", "")).photo, "the AI can't answer: not saved either (" + dn.s + " " + dn.error + ")"); aiSays = "OK";
  const pic = (await C("ann", "")).photo;
  ok((await C("cat", "/photo-data", {id: pic})).s === 404 && (await C("cat", "/person", {handle: "ann_runs"})).photo === null, "a stranger gets no photo, even with its id");

  // sharing rules
  for (const k of ["str", "our", "cor", "aps", "apn"]) ok((await C("ann", "/share", {activity: "actann" + k})).s === 400, "can't be shared: " + {str: "a Strava workout", our: "an Oura workout", cor: "a COROS workout", aps: "Apple Health written by Strava", apn: "Apple Health from an unknown app"}[k]);
  ok((await C("ann", "/share", {activity: "actannbad"})).s === 400, "a workout with a bad name can't be shared");
  ok((await C("ben", "/share", {activity: "actannman"})).s === 404, "nobody can share someone else's workout");
  const g = await C("ann", "/share", {activity: "actanngar", detail: true}); ok(g.sid && g.map, "a Garmin run is shared with its map");
  ok((await C("ann", "/share", {activity: "actannapo"})).map === false, "shared without the map unless asked");
  await C("ann", "/share", {activity: "actannlif", detail: true}); await C("ann", "/share", {activity: "actannold"});
  await C("eve", "/share", {activity: "acteveeve"}); await C("ben", "/share", {activity: "actbenben"});
  // a stranger
  const cp = await C("cat", "/person", {handle: "ann_runs"});
  ok((await C("cat", "/feed")).posts.length === 0 && cp.posts.length === 0 && cp.medals === undefined && cp.rel === "none", "a stranger sees a name and nothing else: no workouts, no medals");
  ok((await C("cat", "/kudos", {sid: g.sid})).s === 404 && (await C("cat", "/report", {sid: g.sid, reason: "spam"})).s === 404, "a stranger can't reach a workout even with its code");

  // friends + notifications
  ok((await C("ben", "/friend", {handle: "ann_runs", do: "add"})).rel === "sent" && (await C("ben", "/feed")).posts.length === 0, "a request alone shows nothing");
  ok((await C("cat", "/friend", {handle: "ann_runs", do: "accept"})).s === 404, "you can't accept a request nobody sent");
  ok((await C("ben", "/friend", {handle: "ann_runs", do: "accept"})).s === 404 && (await C("ben", "/feed")).posts.length === 0, "you can't accept your own request");
  await sleep(1500); ok(sentTo("ann").length === 1 && sentTo("ann")[0].title === "Ben wants to be friends", "ann's phone: " + JSON.stringify(sentTo("ann")));
  await C("ann", "/friend", {handle: "ben_lifts", do: "accept"}); await sleep(1500);
  ok(sentTo("ben").length === 1 && sentTo("ben")[0].title === "Ann accepted your request", "ben's phone: " + JSON.stringify(sentTo("ben")));
  const feed = (await C("ben", "/feed")).posts, run = feed.find(p => p.title === "Bridge loop"), lift = feed.find(p => p.type === "lift");
  ok(feed.length === 3 && run && lift, "a friend sees the shared workouts of the last 8 weeks, not older ones and not the unshared ones (" + feed.map(p => p.title).join() + ")");
  ok(run.source === "Garmin" && run.route && closest(run.route.map(decodePolyline), HOME) >= 398, "the friend's map stays 400 m from the door, with Garmin named beside it");
  ok(lift.lifts.length === 1 && lift.lifts[0].weight === 135 && !lift.route, "a shared strength workout shows its lifts");
  ok(JSON.stringify(Object.keys(run).sort()) === JSON.stringify(["date", "kudos", "mi", "minutes", "route", "sid", "source", "title", "type", "who", "you"]), "a post has exactly the agreed fields: " + Object.keys(run).sort().join());
  ok((await C("ben", "/photo-data", {id: pic})).data === JPG, "a friend can load the photo, without its location");
  ok((await C("ben", "/person", {handle: "ann_runs"})).medals === undefined, "medals stay private until ann turns them on");
  await C("ann", "/medals", {friends: true});
  const med = (await C("ben", "/person", {handle: "ann_runs"})).medals || [], own = (await C("ann", "/medals")).medals;
  ok(med.some(m => m.key === "run21.1") && med.some(m => m.key === "liftB135") && med.every(m => !("act" in m)) && own.length >= med.length, "switched on: a friend sees the medals, without workout ids");
  await call("ann", "PUT", "/api/settings", {show_medals: false});
  ok((await C("ann", "/medals")).medals.length === 0 && (await C("ben", "/person", {handle: "ann_runs"})).medals.length === 0, "medals switched off: gone for everyone");
  await call("ann", "PUT", "/api/settings", {show_medals: true});
  // the source is checked on every read, not only when sharing
  sql("UPDATE activities SET source = 'strava' WHERE id = 'actannold'; UPDATE activities SET origin = 'strava' WHERE id = 'actannapo'");
  ok(!(await C("ben", "/feed")).posts.some(p => p.mi === 3.3) && !(await C("ben", "/person", {handle: "ann_runs"})).medals.some(m => m.key === "run21.1"), "a workout that turns out to be Strava's disappears, and so does its medal");

  // clubs
  const crew = (await call("ann", "POST", "/api/crews", {name: "Dawn club", nickname: "Zip"})).crews[0];
  ok((await call("cat", "POST", "/api/crews", {name: "Nazi club", nickname: "Q"})).s === 400, "the word filter covers club names");
  const j0 = pushes.length; await call("dan", "POST", "/api/crews/join", {code: crew.code, nickname: "Dash"}); await call("eve", "POST", "/api/crews/join", {code: crew.code, nickname: "Echo"}); await sleep(1500);
  ok(sentTo("ann", j0).length === 2 && sentTo("ann", j0)[0].body === "Dawn club has 2 members.", "the club's owner hears who joined: " + JSON.stringify(sentTo("ann", j0)));
  const cs = await C("ann", "/share", {activity: "actannclb", clubs: [crew.id], detail: true});
  ok((await C("ben", "/share", {activity: "actbenben", clubs: [crew.id]})).s === 404 && (await C("cat", "/club", {club: crew.id})).s === 404, "you can't share to or look at a club you're not in");
  ok((await C("dan", "/club", {club: crew.id})).s === 403, "a club member without a profile sees the old club totals only");
  await C("dan", "/profile", {name: "Dan", handle: "dan_swims"});
  const club = await C("dan", "/club", {club: crew.id}), cpst = club.posts[0] || {};
  ok(club.posts.length === 1 && cpst.sid === cs.sid && cpst.who.name === "Zip" && !cpst.route && !cpst.lifts && !cpst.who.handle && !cpst.who.photo, "the club sees only what was shared with it, under the club nickname, no map, no username, no photo");
  ok(!/ann_runs|"Ann"/.test(club.text), "a club nickname isn't linked to the profile");
  ok((await C("dan", "/feed")).posts.length === 0 && (await C("dan", "/kudos", {sid: g.sid})).s === 404, "being in a club together isn't being friends");
  ok((await C("dan", "/club-remove", {club: crew.id, ref: club.members.find(m => m.nickname === "Echo").ref})).s === 403, "only the club's owner removes people");
  const rem = await C("ann", "/club-remove", {club: crew.id, ref: club.members.find(m => m.nickname === "Dash").ref});
  ok(rem.ok && (await C("dan", "/club", {club: crew.id})).s === 404 && (await C("dan", "/kudos", {sid: cs.sid})).s === 404, "removed from the club: sees nothing of it");
  ok((await call("dan", "POST", "/api/crews/join", {code: crew.code, nickname: "Dash"})).s >= 400, "and the old invite code stopped working");

  // kudos: together, at most one push per three hours, never twice for the same one
  await C("eve", "/friend", {handle: "ann_runs", do: "add"}); await C("ann", "/friend", {handle: "eve_rides", do: "accept"}); await sleep(1000);
  const k0 = pushes.length;
  await C("ben", "/kudos", {sid: g.sid}); await C("ben", "/kudos", {sid: g.sid, on: false}); await C("ben", "/kudos", {sid: g.sid}); await C("eve", "/kudos", {sid: g.sid});
  ok((await C("ann", "/kudos", {sid: g.sid})).s === 400, "no kudos for yourself");
  const tick = async () => { await fetch(API + "/__scheduled?cron=*+*+*+*+*"); await sleep(3000); };
  await tick(); ok(sentTo("ann", k0).length === 0, "kudos don't ring straight away");
  const back = "UPDATE community_pings SET created = '" + new Date(Date.now() - 20 * 60e3).toISOString() + "' WHERE kind = 'kudos' AND sent IS NULL";
  sql(back); await Promise.all([tick(), tick()]);
  const kp = sentTo("ann", k0).filter(p => /kudos/.test(p.title)); ok(kp.length === 1 && kp[0].title === "2 kudos on your 6.2 mi run" && kp[0].body === "Ben and Eve.", "20 minutes later, one push for both, even with two runs at once: " + JSON.stringify(kp));
  await C("ben", "/kudos", {sid: cs.sid}); sql(back); const k1 = pushes.length; await tick();
  ok(sentTo("ann", k1).length === 0, "not a second one within three hours");
  sql("UPDATE community_pings SET sent = '2020-01-01' WHERE kind = 'kudos' AND sent IS NOT NULL"); await C("ben", "/kudos", {sid: cs.sid, on: false}); await tick();
  ok(sentTo("ann", k1).length === 0, "kudos taken back before it went out: no push");
  // quiet hours hold it, a switch stops it
  await call("ben", "PUT", "/api/settings", {tz: tz(off > 0 ? off - 9 : off + 13 > 14 ? off - 9 : off + 13)}); const q0 = pushes.length;
  await C("cat", "/friend", {handle: "ben_lifts", do: "add"}); await sleep(1200); ok(sentTo("ben", q0).length === 0, "nothing goes out at night");
  await call("ben", "PUT", "/api/settings", {tz: tz(off)}); await tick(); ok(sentTo("ben", q0).some(p => p.title === "Cat wants to be friends"), "it goes out in the morning");
  await call("ann", "PUT", "/api/settings", {n_freq: false}); const s0 = pushes.length;
  await C("cat", "/friend", {handle: "ann_runs", do: "add"}); await sleep(1200); ok(sentTo("ann", s0).length === 0 && (await C("ann", "/friends")).requests.length === 1, "friend request notifications off: no push, the request still waits in the app");
  // declined: they never learn, and can't keep asking
  await call("ann", "PUT", "/api/settings", {n_freq: true}); await C("ann", "/friend", {handle: "cat_rows", do: "decline"});
  ok((await C("cat", "/find", {handle: "ann_runs"})).rel === "sent", "a declined request still reads as sent");
  await C("cat", "/friend", {handle: "ann_runs", do: "cancel"}); await C("cat", "/friend", {handle: "ann_runs", do: "add"}); await sleep(1000);
  ok((await C("ann", "/friends")).requests.length === 0 && sentTo("ann", s0).length === 0, "taking it back and asking again doesn't reach ann a second time");

  // blocked: exactly the same answer as someone who doesn't exist
  await C("ann", "/block", {handle: "eve_rides"});
  const none = await C("eve", "/person", {handle: "nobody_here"}), blk = await C("eve", "/person", {handle: "ann_runs"});
  ok(blk.s === 404 && blk.text === none.text, "blocked and unknown get the very same answer");
  const ec = await C("eve", "/club", {club: crew.id});
  ok((await C("eve", "/feed")).posts.length === 0 && ec.posts.length === 0 && !ec.members.some(m => m.nickname === "Zip") && (await C("eve", "/kudos", {sid: cs.sid})).s === 404 && (await C("ann", "/feed")).posts.every(p => p.who.name !== "Eve"), "blocked: gone from the feed, the club and the member list, both ways");
  const eb = (await call("eve", "GET", "/api/crews")).crews[0]; ok(!JSON.stringify(eb.board).includes("Zip"), "and from the club's weekly board");
  ok((await C("eve", "/friend", {handle: "ann_runs", do: "add"})).s === 404, "and can't ask again");

  // profile off, then a removed friend
  await C("ann", "/off", {});
  const offP = await C("ben", "/person", {handle: "ann_runs"}); ok(offP.s === 404 && (await C("ben", "/feed")).posts.length === 0 && (await C("ben", "/photo-data", {id: pic})).s === 404, "profile switched off: gone for friends too");
  await C("ann", "/profile", {name: "Ann", handle: "ann_runs", focus: "both"}); ok((await C("ben", "/feed")).posts.length === 3 - 1 + 1, "switched back on: friends see it again");
  // reports: a photo is hidden at the first one; the owner decides
  const o0 = pushes.length; ok((await C("ben", "/report", {handle: "ann_runs", photo: true, reason: "nudity"})).ok, "a photo can be reported"); await sleep(1500);
  ok((await C("ben", "/photo-data", {id: pic})).s === 404 && (await C("ben", "/person", {handle: "ann_runs"})).photo === null, "hidden at the first report");
  ok(sentTo("own", o0).length === 1, "the owner's phone hears about it: " + JSON.stringify(sentTo("own", o0)));
  ok((await C("ann", "/photo", {data: JPG})).s === 403, "no new photo while it is being looked at");
  ok((await call("ben", "GET", "/api/admin/community")).s === 403 && (await call("ben", "POST", "/api/admin/community", {id: "x", do: "dismiss"})).s === 403, "only the owner sees reports");
  const rep = (await call("own", "GET", "/api/admin/community")).reports; ok(rep.length === 1 && rep[0].kind === "photo" && rep[0].photo === JPG && !/reporter|ben/i.test(JSON.stringify(rep)), "the owner sees what was reported, not who did it");
  await call("own", "POST", "/api/admin/community", {id: rep[0].id, do: "dismiss"}); ok((await C("ben", "/photo-data", {id: pic})).s === 200, "kept: back on show");
  sql("UPDATE community_photos SET removed = 1 WHERE user_id = '" + id.ann + "'"); await C("ben", "/report", {handle: "ann_runs", photo: true, reason: "nudity"});
  await call("own", "POST", "/api/admin/community", {id: (await call("own", "GET", "/api/admin/community")).reports[0].id, do: "remove"});
  ok(sql("SELECT data, removed FROM community_photos WHERE user_id = '" + id.ann + "'").every(r => r.data === null && r.removed === 2) && (await C("ann", "/photo", {data: JPG})).s === 403, "taken down: the picture is deleted, and after two no new one");
  await C("ben", "/report", {sid: g.sid, reason: "spam"}); ok(!(await C("ben", "/feed")).posts.some(p => p.sid === g.sid), "a workout you reported is gone for you at once");

  // the workout moves to the watch's copy, comes off when unshared, and a removed friend sees nothing
  await C("ann", "/unshare", {activity: "actannlif"}); ok(!(await C("ben", "/feed")).posts.some(p => p.type === "lift"), "unshared: gone");
  await C("ann", "/friend", {handle: "ben_lifts", do: "remove"}); ok((await C("ben", "/feed")).posts.length === 0 && (await C("ben", "/person", {handle: "ann_runs"})).posts.length === 0, "removed as a friend: sees nothing");
  // suspended: can't come back by deleting the profile
  await C("ann", "/report", {handle: "cat_rows", reason: "spam"}); const sr = (await call("own", "GET", "/api/admin/community")).reports.find(r => r.kind === "profile"); await call("own", "POST", "/api/admin/community", {id: sr.id, do: "suspend"});
  await C("cat", "/delete", {}); ok((await C("cat", "/profile", {name: "Cat", handle: "cat_again"})).s === 403 && (await C("ann", "/find", {handle: "cat_rows"})).s === 404, "a suspended member can't come back by deleting the profile");

  /* the big one: nothing of ann's ever left */
  const leak = [["real name", "Realnameann"], ["email", email("ann")], ["member id", id.ann], ["a workout's own id", "actann"], ["notes, laps, venue or the watch's own name for it", "SECRET"], ["calories", "4321"], ["average heart rate", "147"], ["max heart rate", "199"], ["time of day", "05:43"], ["location in a photo", Buffer.from("GPS-38").toString("base64").slice(0, 7)]];
  for (const [what, s] of leak){ const hit = seen.find(([, , t]) => t.includes(s)); ok(!hit, "in all " + seen.length + " answers others got, never ann's " + what + (hit ? " (" + hit[0] + " " + hit[1] + ")" : "")); }

  // deleting the account clears everything
  const before = sql("SELECT (SELECT COUNT(*) FROM community_shares WHERE user_id = '" + id.ann + "') AS s, (SELECT COUNT(*) FROM community_pings WHERE user_id = '" + id.ann + "' OR from_id = '" + id.ann + "') AS p")[0];
  const del = await call("ann", "DELETE", "/api/account", {password: PASS, confirm: "DELETE"});
  const T = ["profiles:user_id", "friends:from_id", "friends:to_id", "shares:user_id", "kudos:user_id", "photos:user_id", "pings:user_id", "pings:from_id", "blocks:user_id", "reports:target_id"];
  const got = sql("SELECT " + T.map((x, i) => { const [t, c] = x.split(":"); return "(SELECT COUNT(*) FROM community_" + t + " WHERE " + c + " = '" + id.ann + "') AS n" + i; }).join(", "))[0], left = T.map((t, i) => ({t, n: got["n" + i]}));
  ok(del.s === 200 && before.s > 0 && before.p > 0 && left.every(r => r.n === 0), "account deleted: every community row went with it (" + del.s + " " + left.filter(r => r.n).map(r => r.t).join() + ")");
} catch(e){ console.log("::error::test crashed: " + (e && e.stack || e)); failed++; }
finally { stop(); }
console.log(failed ? failed + " failed" : "all passed");
process.exit(failed ? 1 : 0);
