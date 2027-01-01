// Community (Dec 21, 2026): nobody can see what wasn't shared with them. Matthew: "make like your own profile, like Strava and
// endorphins, and share your runs and create run clubs ... I don't want it to be chaotic", "people should get notifications".
// Its own local API, a stand-in AI (photo check) and a stand-in Apple push server, on a throwaway local database. Made-up members only:
//   ann shares · ben is ann's friend · cat is a stranger · dan is in ann's club but not a friend · eve gets blocked · own is the owner
// EVERY answer anyone but ann gets is searched for ann's private data (heart rate, calories, notes, times, ids, email, real name).
//   cd api && node ../tests/community.mjs
import http from "node:http";
import {badComment, badWords} from "../api/community_words.mjs";
import {commentPush} from "../api/community_comments.mjs";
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

// comments: the word filter on sentences
{ const key = t => [...String(t).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase()].map(c => ({0: "o", 1: "l", i: "l", 5: "s"})[c] || c).join("").replace(/[^\p{L}\p{N}]/gu, "");
  const fine = ["Epic until the end", "Anyone who ran that is strong", "up or not", "my therapist says hi", "hell yeah", "nice class pass", "Soooo good!!!", "10k PR!!", "that hill hits", "a b c d", "assessment week"].filter(t => badComment(t, key));
  const bad = ["sh1t run", "f u c k", "f.u.c.k you", "fuuuuck", "f*ck that", "sh*t", "sh!t", "nice a55", "you bitches", "kill yourself", "kys lol", "ShIt"].filter(t => !badComment(t, key));
  ok(!fine.length && !bad.length, "comments: ordinary sentences pass, slurs and spaced, starred or look-alike ones don't" + (fine.length + bad.length ? ": " + JSON.stringify([fine, bad]) : "")); }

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
// three notifications a day about friends (Jan 1, 2027). This test fits weeks into minutes, so each part starts a new day
const newDay = () => { sql("DELETE FROM notif_log WHERE kind LIKE 'fr%'"); return pushes.length; };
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
    const text = await r.text(); if (who !== "ann" && /^\/api\/(c|join)/.test(path)) seen.push([who, path, text]);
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

  const aiBefore = aiCalls;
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
  sql("UPDATE activities SET mi = 6.2371 WHERE id = 'actanngar'");   // the exact total minus the line on the map would be the length of the hidden part
  { const far = (await C("ben", "/feed")).posts.find(p => p.sid === g.sid), prof = (await C("ben", "/person", {handle: "ann_runs"})).posts.find(p => p.sid === g.sid), self = (await C("ann", "/person", {handle: "ann_runs"})).posts.find(p => p.sid === g.sid);
    ok(far.mi === 6.2 && prof.mi === 6.2 && self.mi === 6.2371, "with a map a friend gets the distance to a tenth, and you still see your own exactly: " + [far.mi, prof.mi, self.mi].join()); }
  ok(lift.lifts.length === 1 && lift.lifts[0].weight === 135 && !lift.route, "a shared strength workout shows its lifts");
  ok(JSON.stringify(Object.keys(run).sort()) === JSON.stringify(["comments", "date", "kudos", "mi", "minutes", "route", "sid", "source", "title", "type", "who", "you"]), "a post has exactly the agreed fields: " + Object.keys(run).sort().join());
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
  const j0 = newDay(); await call("dan", "POST", "/api/crews/join", {code: crew.code, nickname: "Dash"}); await call("eve", "POST", "/api/crews/join", {code: crew.code, nickname: "Echo"}); await sleep(1500);
  ok(sentTo("ann", j0).length === 2 && sentTo("ann", j0)[0].body === "Dawn club has 2 members.", "the club's owner hears who joined: " + JSON.stringify(sentTo("ann", j0)));
  const cs = await C("ann", "/share", {activity: "actannclb", clubs: [crew.id], detail: true});
  ok((await C("ben", "/share", {activity: "actbenben", clubs: [crew.id]})).s === 404 && (await C("cat", "/club", {club: crew.id})).s === 404, "you can't share to or look at a club you're not in");
  const d0 = await C("dan", "/club", {club: crew.id}); ok(d0.needProfile && d0.posts.length === 0, "a club member without a profile doesn't see the shared workouts");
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
  const k0 = newDay();
  await C("ben", "/kudos", {sid: g.sid}); await C("ben", "/kudos", {sid: g.sid, on: false}); await C("ben", "/kudos", {sid: g.sid}); await C("eve", "/kudos", {sid: g.sid});
  ok((await C("ann", "/kudos", {sid: g.sid})).s === 400, "no kudos for yourself");
  const tick = async () => { await fetch(API + "/__scheduled?cron=*+*+*+*+*"); await sleep(3000); };
  await tick(); ok(sentTo("ann", k0).length === 0, "kudos don't ring straight away");
  const back = "UPDATE community_pings SET created = '" + new Date(Date.now() - 20 * 60e3).toISOString() + "' WHERE kind = 'kudos' AND sent IS NULL";
  sql(back); await Promise.all([tick(), tick()]);
  const kp = sentTo("ann", k0).filter(p => /kudos/.test(p.title)); ok(kp.length === 1 && kp[0].title === "2 kudos on your 6.2 mi run" && kp[0].body === "Ben and Eve.", "20 minutes later, one push for both, even with two runs at once: " + JSON.stringify(kp));
  await C("ben", "/kudos", {sid: cs.sid}); sql(back); const k1 = newDay(); await tick();
  ok(sentTo("ann", k1).length === 0, "not a second one within three hours");
  sql("UPDATE community_pings SET sent = '2020-01-01' WHERE kind = 'kudos' AND sent IS NOT NULL"); await C("ben", "/kudos", {sid: cs.sid, on: false}); await tick();
  ok(sentTo("ann", k1).length === 0, "kudos taken back before it went out: no push");
  // quiet hours hold it, a switch stops it
  await call("ben", "PUT", "/api/settings", {tz: tz(off > 0 ? off - 9 : off + 13 > 14 ? off - 9 : off + 13)}); const q0 = newDay();
  await C("cat", "/friend", {handle: "ben_lifts", do: "add"}); await sleep(1200); ok(sentTo("ben", q0).length === 0, "nothing goes out at night");
  await call("ben", "PUT", "/api/settings", {tz: tz(off)}); await tick(); ok(sentTo("ben", q0).some(p => p.title === "Cat wants to be friends"), "it goes out in the morning");
  await call("ann", "PUT", "/api/settings", {n_freq: false}); const s0 = newDay();
  await C("cat", "/friend", {handle: "ann_runs", do: "add"}); await sleep(1200); ok(sentTo("ann", s0).length === 0 && (await C("ann", "/friends")).requests.length === 1, "friend request notifications off: no push, the request still waits in the app");
  // declined: they never learn, and can't keep asking
  await call("ann", "PUT", "/api/settings", {n_freq: true}); await C("ann", "/friend", {handle: "cat_rows", do: "decline"});
  ok((await C("cat", "/find", {handle: "ann_runs"})).rel === "sent", "a declined request still reads as sent");
  await C("cat", "/friend", {handle: "ann_runs", do: "cancel"}); await C("cat", "/friend", {handle: "ann_runs", do: "add"}); await sleep(1000);
  ok((await C("ann", "/friends")).requests.length === 0 && sentTo("ann", s0).length === 0, "taking it back and asking again doesn't reach ann a second time");

  // friend link: two weeks, twenty people; signing in from it makes you friends
  await C("dan", "/profile", {name: "Dan", handle: "dan_swims"});
  const lk = await C("ann", "/link", {}), pk = await call(null, "GET", "/api/join/" + lk.code);
  ok(/^[A-Z2-9]{8}$/.test(lk.code) && (await C("ann", "/link", {})).code === lk.code && pk.kind === "friend" && pk.name === "Ann" && JSON.stringify(Object.keys(pk).filter(k => !["s", "text"].includes(k)).sort()) === '["code","kind","name"]', "a friend link shows a first name and nothing else: " + pk.text);
  ok((await C("own", "/use-link", {code: lk.code})).s === 403, "using it needs your own profile first");
  ok((await C("ann", "/use-link", {code: lk.code})).s === 400, "not your own link");
  const l0 = newDay(), ul = await C("dan", "/use-link", {code: lk.code}); await sleep(1500);
  ok(ul.rel === "friends" && (await C("dan", "/feed")).posts.length > 0 && sentTo("ann", l0).length === 1 && sentTo("ann", l0)[0].title === "Dan joined from your link", "friends straight away, and ann hears it: " + JSON.stringify(sentTo("ann", l0)));
  await C("dan", "/use-link", {code: lk.code}); ok(sql("SELECT uses FROM community_links WHERE code = '" + lk.code + "'")[0].uses === 19, "using it again takes nothing");
  sql("UPDATE community_links SET until = '2020-01-01'"); ok((await C("cat", "/use-link", {code: lk.code})).s === 404 && (await call(null, "GET", "/api/join/" + lk.code)).s === 404, "an old link stops working");
  const lk2 = await C("ann", "/link", {}); ok(lk2.code !== lk.code, "and a new one is made"); sql("UPDATE community_links SET uses = 0"); ok((await C("cat", "/use-link", {code: lk2.code})).s === 404, "a used-up link too");
  await C("dan", "/friend", {handle: "ann_runs", do: "remove"});

  // the Notifications bell: the same news as the pushes, checked again, with the answers
  { const N = (w, sub = "", b) => call(w, b ? "POST" : "GET", "/api/notifications" + sub, b);
    await C("ann", "/kudos", {sid: g.sid}); await C("eve", "/kudos", {sid: g.sid}); await C("dan", "/friend", {handle: "ann_runs", do: "add"}); await sleep(900);
    ok((await call("ann", "GET", "/api/me")).features.friends === true, "features.friends is on");
    const n1 = await N("ann"), rq = n1.items.find(x => x.kind === "friend_request"), lk1 = n1.items.find(x => x.kind === "likes" && /kudos/.test(x.title));
    ok(rq && /Dan/.test(rq.title) && rq.initials === "D" && rq.open === "#go=friends" && rq.answers.length === 2 && rq.seen === false && n1.unseen > 0, "the bell shows Dan's request with Accept and Decline: " + JSON.stringify(rq));
    ok(!!lk1 && !lk1.answers && /6\.2 mi run/.test(lk1.title), "and the kudos on one line: " + JSON.stringify(lk1));
    ok(n1.items.every(x => JSON.stringify(Object.keys(x).filter(k => k !== "answers").sort()) === '["at","id","initials","kind","line","open","photo","seen","title"]') && !Object.values(id).some(v => JSON.stringify(n1.items).includes(v)), "nothing else in it, and no account ids");
    ok((await N("eve", "/answer", {id: rq.id, yes: true})).s === 404 && (await N("ann", "/answer", {id: rq.id})).s === 404 && (await N("ann", "/answer", {id: lk1.id, yes: true})).s === 404, "only the person asked can answer, only yes or no, only what can be answered");
    await N("ann", "/seen", {}); const n2 = await N("ann"); ok(n2.unseen === 0 && n2.items.length === n1.items.length && n2.items.every(x => x.seen), "opening it marks everything seen");
    const n3 = await N("ann", "/answer", {id: rq.id, yes: true}); ok(!n3.items.some(x => x.id === rq.id) && (await C("ann", "/friends")).friends.some(f => f.handle === (rq.h || "dan_runs") || f.name === "Dan"), "Accept in the bell makes them friends");
    ok((await N("ann", "/answer", {id: rq.id, yes: true})).s === 404, "and it can't be answered twice");
    const dn1 = await N("dan"); ok(dn1.items.some(x => x.kind === "friend_accepted" && /Ann/.test(x.title)), "Dan's bell says Ann accepted");
    await C("ann", "/block", {handle: "eve_rides"}); ok(!(await N("ann")).items.some(x => /Eve/.test(x.title + x.line)), "after a block, nothing from them is left in the bell"); const bl = (await C("ann", "/blocked")).blocked.find(x => x.name === "Eve"); await C("ann", "/unblock", {id: bl.id}); await C("eve", "/friend", {handle: "ann_runs", do: "add"}); await C("ann", "/friend", {handle: "eve_rides", do: "accept"});
    await C("dan", "/friend", {handle: "ann_runs", do: "remove"}); const np = await N("own"); ok(np.unseen === 0 && !np.items.length && (await call(null, "GET", "/api/notifications")).s === 401, "no profile: an empty bell; signed out: nothing"); }

  // comments: friends of the workout's owner, nobody else
  { const N = async w => (await call(w, "GET", "/api/notifications")).items, com = (w, sid, text) => C(w, "/comment", {sid, text}), age = min => newDay() && 0 || sql("UPDATE community_pings SET sent = '" + new Date(Date.now() - min * 60e3).toISOString() + "' WHERE kind IN ('comment', 'reply') AND sent IS NOT NULL");
    const c0 = newDay(), c1 = await com("ben", g.sid, "  Strong finish <b>on</b> that hill!  "); await sleep(1500);
    ok(c1.items.length === 1 && c1.items[0].text === "Strong finish b on /b that hill!" && c1.items[0].you && c1.who === "Ann" && !c1.mine, "a friend comments: " + JSON.stringify(c1.items));
    ok(JSON.stringify(Object.keys(c1.items[0]).sort()) === '["at","handle","id","name","owner","photo","text","you"]' && !Object.values(id).some(v => c1.text.includes(v)), "a comment has a name, the words and when, and no account ids");
    ok(sentTo("ann", c0).length === 1 && sentTo("ann", c0)[0].title === "Ben commented on your run" && sentTo("ann", c0)[0].body === "\u201cStrong finish b on /b that hill!\u201d", "the first one rings right away: " + JSON.stringify(sentTo("ann", c0)));
    const fp = (await C("ben", "/feed")).posts.find(p => p.sid === g.sid), as = (await C("ann", "/shared")).shared.find(x => x.sid === g.sid); ok(fp.comments === 1 && fp.last.you && as.comments === 1 && !("cn" in as) && !("cl" in as), "the count and the newest one sit on the card");
    // who can't
    const outs = await Promise.all(["cat", "dan"].flatMap(w => [C(w, "/comments", {sid: g.sid}), com(w, g.sid, "Hi")])); ok(outs.every(r => r.s === 404), "a stranger can't read or write, even with the workout's code");
    sql("INSERT OR IGNORE INTO crew_members (crew_id, user_id, nickname, joined) VALUES ('" + crew.id + "', '" + id.dan + "', 'Dash', 'x')"); await com("ben", cs.sid, "CLUBWORDS words");
    const dc = await C("dan", "/club", {club: crew.id}); ok(dc.posts.some(p => p.sid === cs.sid) && !/CLUBWORDS|"comments"|"last"/.test(dc.text) && (await C("dan", "/comments", {sid: cs.sid})).s === 404 && (await com("dan", cs.sid, "Hi")).s === 404, "someone who only shares a club sees the workout, never its comments");
    sql("DELETE FROM crew_members WHERE user_id = '" + id.dan + "'"); await C("ann", "/comment-delete", {id: (await C("ann", "/comments", {sid: cs.sid})).items[0].id});
    // what can't be written
    const no = await Promise.all([com("ben", g.sid, "sh1t"), com("ben", g.sid, "see www.spam.example"), com("ben", g.sid, "buy at cheap-shoes.com"), com("ben", g.sid, " \u200b . "), com("ben", g.sid, "a".repeat(201))]); ok(no.every(r => r.s === 400), "bad words, links, nothing at all and 201 letters are refused: " + no.map(r => r.error).join(" "));
    await com("ben", g.sid, "Again!"); ok((await com("ben", g.sid, "Again!")).items.length === 2, "a double tap posts once");
    // grouped: at most one an hour, and only what is still there
    await com("eve", g.sid, "Nice one Ann"); await sleep(1200); await tick(); ok(sentTo("ann", c0).length === 1, "more in the same hour wait");
    age(61); await Promise.all([tick(), tick()]); const gp = sentTo("ann", c0).slice(1); ok(gp.length === 1 && gp[0].title === "2 comments on your run" && gp[0].body === "Ben and Eve.", "an hour later one push for all of them, even with two runs at once: " + JSON.stringify(gp));
    const bell = (await N("ann")).filter(x => /comment/.test(x.title)); ok(bell.length === 1 && bell[0].title === "3 comments on your run" && bell[0].open === "#post=" + g.sid && bell[0].kind === "likes", "one line in the bell for the workout, and it opens the comments: " + JSON.stringify(bell));
    // the owner answers: those who wrote hear it, nobody else
    const r0 = newDay(); age(61); await com("ann", g.sid, "Thanks both"); await sleep(1800); ok(sentTo("ben", r0).length === 1 && sentTo("ben", r0)[0].title === "Ann replied" && sentTo("ben", r0)[0].body === "\u201cThanks both\u201d" && !sentTo("ann", r0).length && (await N("eve")).some(x => x.title === "Ann replied") && !(await N("cat")).some(x => /repl/.test(x.title)), "an answer from ann reaches the friends who wrote: " + JSON.stringify(sentTo("ben", r0)));
    // quiet hours, the switch, taken back before it went out
    const nt = tz(off > 0 ? off - 9 : off + 13 > 14 ? off - 9 : off + 13); age(61); await call("ann", "PUT", "/api/settings", {tz: nt}); const n0 = newDay(); const nc1 = await com("ben", g.sid, "Night one"); await com("eve", g.sid, "Night two"); await sleep(1200); await tick(); ok(!sentTo("ann", n0).length, "nothing at night");
    await C("ben", "/comment-delete", {id: nc1.items.find(x => x.text === "Night one").id}); await call("ann", "PUT", "/api/settings", {tz: tz(off)}); await tick(); ok(sentTo("ann", n0).length === 1 && sentTo("ann", n0)[0].body === "\u201cNight two\u201d", "in the morning one push, without the one that was deleted: " + JSON.stringify(sentTo("ann", n0)));
    age(61); await call("ann", "PUT", "/api/settings", {n_comments: false}); const w0 = newDay(); await com("ben", g.sid, "Quiet one"); await sleep(1200); ok(!sentTo("ann", w0).length && (await N("ann")).some(x => /comments/.test(x.title)), "switched off: no push, still in the bell"); await call("ann", "PUT", "/api/settings", {n_comments: true});
    // deleting
    const L = async w => (await C(w, "/comments", {sid: g.sid})).items; const ev = (await L("eve")).find(x => x.text === "Nice one Ann"), bn = (await L("ben")).find(x => x.text === "Again!");
    await C("ben", "/comment-delete", {id: ev.id}); await C("cat", "/comment-delete", {id: ev.id}); ok((await L("ann")).some(x => x.id === ev.id), "nobody deletes someone else's comment"); await C("ben", "/comment-delete", {id: bn.id}); await C("ann", "/comment-delete", {id: ev.id}); const l2 = await L("ann"); ok(!l2.some(x => x.id === ev.id || x.id === bn.id), "you delete your own, and ann any on her workout");
    // ben and eve aren't friends: names yes, username and photo no
    const be = (await L("ben")).find(x => x.name === "Eve"); ok(be && be.handle === null && be.photo === null, "a friend's friend is a name, without username or photo");
    // off and on
    await C("ann", "/comments-on", {on: false}); const of1 = await C("ben", "/comments", {sid: g.sid}); ok(of1.on === false && !of1.items.length && (await com("ben", g.sid, "Hi?")).s === 403 && (await C("ben", "/feed")).posts.find(p => p.sid === g.sid).comments === null && (await C("ann", "")).comments === false, "ann turns comments off: none shown, none taken"); await C("ann", "/comments-on", {on: true}); ok((await L("ben")).length === l2.length, "on again: they are back");
    // report: gone for everyone at the first one, the owner decides
    const nn = (await L("ben")).find(x => x.name === "Eve"), sm = () => C("ben", "/report", {comment: nn.id, reason: "hate"}); ok((await C("cat", "/report", {comment: nn.id, reason: "hate"})).s === 404 && (await C("eve", "/report", {comment: nn.id, reason: "hate"})).s === 400, "you can only report what you can see, and not yourself");
    ok((await sm()).ok && !(await L("ann")).some(x => x.id === nn.id) && !(await L("eve")).some(x => x.id === nn.id) && (await C("ben", "/feed")).posts.some(p => p.sid === g.sid), "a reported comment is gone for everyone; the workout stays"); await C("eve", "/comment-delete", {id: "x"});
    let rp = (await call("own", "GET", "/api/admin/community")).reports; ok(rp.length === 1 && rp[0].kind === "comment" && rp[0].quote === "Night two" && rp[0].handle === "eve_rides", "the owner sees the words: " + JSON.stringify(rp)); await call("own", "POST", "/api/admin/community", {id: rp[0].id, do: "dismiss"});
    ok((await L("ann")).some(x => x.id === nn.id) && !(await L("ben")).some(x => x.id === nn.id) && sql("SELECT quote FROM community_reports WHERE comment_id = '" + nn.id + "'")[0].quote === null, "kept: back for everyone but the one who reported it, and the copy is emptied");
    await C("ann", "/report", {comment: nn.id, reason: "spam"}); await C("eve", "/comment-delete", {id: nn.id}); rp = (await call("own", "GET", "/api/admin/community")).reports; ok(rp.length === 1 && rp[0].quote === "Night two", "deleting it after a report doesn't hide it from the owner"); await call("own", "POST", "/api/admin/community", {id: rp[0].id, do: "remove"}); ok(sql("SELECT name FROM community_profiles WHERE handle = 'eve_rides'")[0].name === "Eve", "taking down a comment leaves the profile alone");
    // block and unfriend
    await com("eve", g.sid, "Eve is here"); const ei = (await L("ben")).find(x => x.name === "Eve"); await C("ben", "/block", {comment: ei.id}); ok(!(await L("ben")).some(x => x.name === "Eve") && !(await L("eve")).some(x => x.name === "Ben") && (await L("ann")).some(x => x.name === "Eve"), "ben blocks eve from her comment: they no longer see each other's, ann still sees both"); const bu = (await C("ben", "/blocked")).blocked[0]; await C("ben", "/unblock", {id: bu.id});
    await C("ann", "/friend", {handle: "eve_rides", do: "remove"}); ok(!(await L("ann")).some(x => x.name === "Eve") && (await C("eve", "/comments", {sid: g.sid})).s === 404, "no longer friends: her comments go, and so does her view"); await C("eve", "/friend", {handle: "ann_runs", do: "add"}); await C("ann", "/friend", {handle: "eve_rides", do: "accept"});
    await C("eve", "/off", {}); ok(!(await L("ann")).some(x => x.name === "Eve"), "a profile that is off takes its comments along"); await C("eve", "/profile", {name: "Eve", handle: "eve_rides"}); ok((await L("ann")).some(x => x.name === "Eve"), "and brings them back");
    await C("ann", "/block", {handle: "eve_rides"}); ok(sql("SELECT COUNT(*) AS n FROM community_comments WHERE user_id = '" + id.eve + "'")[0].n === 0, "a block between ann and eve deletes them"); const b9 = (await C("ann", "/blocked")).blocked.find(x => x.name === "Eve"); await C("ann", "/unblock", {id: b9.id}); await C("eve", "/friend", {handle: "ann_runs", do: "add"}); await C("ann", "/friend", {handle: "eve_rides", do: "accept"}); await sleep(900);
    // unshared: the comments go with it
    const us = await C("ben", "/feed"); void us; const x1 = await C("ann", "/share", {activity: "actannman"}); await com("ben", x1.sid, "Short one"); await C("ann", "/unshare", {activity: "actannman"}); ok(sql("SELECT COUNT(*) AS n FROM community_comments WHERE share_id = '" + x1.sid + "'")[0].n === 0, "unshared: its comments are deleted");
    ok(aiCalls === aiBefore, "no comment ever went to the AI"); }

  // train together
  const soon = day(-3), t0 = newDay();
  ok((await C("cat", "/train", {handle: "ann_runs", date: soon, kind: "long"})).s === 400, "only friends can be invited");
  ok((await C("ann", "/train", {handle: "ben_lifts", date: day(3), kind: "long"})).s === 400 && (await C("ann", "/train", {handle: "ben_lifts", date: "2027-02-31", kind: "long"})).s === 400 && (await C("ann", "/train", {handle: "ben_lifts", date: soon, kind: "long", place: "fuck park"})).s === 400, "no past days, made-up dates or bad words");
  const t1 = await C("ann", "/train", {handle: "ben_lifts", date: soon, time: "07:00", place: "River lot", kind: "long", mi: 12, title: "SECRETPLAN", pace: "8:10"}); await sleep(1500);
  const bt = (await C("ben", "/train")).trains[0], tp = sentTo("ben", t0);
  ok(t1.trains.length === 1 && t1.trains[0].mine && bt.who.name === "Ann" && bt.label === "Long run" && bt.mi === 12 && bt.place === "River lot" && !bt.mine && !/SECRETPLAN|8:10/.test(JSON.stringify(bt)), "ben gets the day, time, place and distance, no pace and no plan title");
  ok(tp.length === 1 && tp[0].title === "Ann invited you to run" && / at 7:00 AM, long run\.$/.test(tp[0].body), "ben's phone: " + JSON.stringify(tp));
  ok((await C("cat", "/train")).trains.length === 0 && (await C("cat", "/train-answer", {id: bt.id, yes: true})).s === 404 && (await C("ann", "/train-answer", {id: bt.id, yes: true})).s === 404, "nobody else can see or answer it, not even the one who asked");
  ok((await C("ann", "/train", {handle: "ben_lifts", date: soon, time: "07:30", place: "River lot", kind: "long", mi: 12})).trains.length === 1, "asking again changes the time, no second invite"); await sleep(800); ok(sentTo("ben", t0).length === 1, "and no second push");
  await C("ben", "/train-answer", {id: bt.id, yes: true, kind: "easy", mi: 5}); await sleep(1500);
  const at1 = (await C("ann", "/train")).trains[0]; ok(at1.status === "yes" && at1.their.label === "Easy run" && at1.their.mi === 5 && sentTo("ann", t0).some(p => p.title === "Ben is in"), "a yes sends back what ben's plan says that day: " + JSON.stringify(sentTo("ann", t0)));
  await C("ann", "/train-cancel", {id: bt.id}); await sleep(1500);
  ok((await C("ben", "/train")).trains.length === 0 && sentTo("ben", t0).some(p => p.title === "Ann can't make it"), "taken back after a yes: ben hears it");
  await C("ann", "/train", {handle: "ben_lifts", date: soon, kind: "lift"}); const b2 = (await C("ben", "/train")).trains[0]; await C("ben", "/train-answer", {id: b2.id, yes: false});
  ok((await C("ben", "/train")).trains.length === 0 && (await C("ann", "/train", {handle: "ben_lifts", date: soon, kind: "lift"})).s === 400, "a no is a no: gone for ben, and it can't be sent again");
  await call("ben", "PUT", "/api/settings", {n_train: false}); const t2 = newDay(); await C("ann", "/train", {handle: "ben_lifts", date: soon, kind: "bike"}); await sleep(1200);
  ok(sentTo("ben", t2).length === 0 && (await C("ben", "/train")).trains.length === 1, "switched off: no push, the invite still waits in the app"); await call("ben", "PUT", "/api/settings", {n_train: true});

  // same race
  const setRace = (n, name, d, goal) => sql("INSERT OR REPLACE INTO profiles (user_id, data, updated) VALUES ('" + id[n] + "', '" + JSON.stringify({raceName: name, raceDate: d, goal, goalTime: "SECRETGOAL"}) + "', 'x')");
  const RD = day(-40); setRace("ann", "River City Half Marathon 2027", RD, "half"); setRace("ben", "the River City Half", RD, "half"); setRace("eve", "Lakefront Half", RD, "half"); setRace("cat", "River City Half", RD, "half");
  ok((await C("ann", "/race")).on === false && (await C("ann", "/race", {on: true})).friends.length === 0 && (await C("ben", "/race")).friends.length === 0, "off until both turn it on");
  await C("eve", "/race", {on: true}); await C("cat", "/race", {on: true}); const br = await C("ben", "/race", {on: true}), ar = await C("ann", "/race");
  ok(br.friends.length === 1 && br.friends[0].name === "Ann" && br.race.name === "the River City Half" && br.race.days === 40 && ar.friends.length === 1 && ar.friends[0].name === "Ben" && !/SECRETGOAL/.test(br.text + ar.text), "both on: friends in the same race see each other, under their own race name; not a friend in another race, not a stranger in the same one");
  ok((await C("ben", "/person", {handle: "ann_runs"})).race.days === 40 && !(await C("eve", "/person", {handle: "ann_runs"})).race, "a friend's profile has the countdown only for the same race");
  // the day's limit: with three already sent, a fourth waits under the bell
  sql("INSERT OR IGNORE INTO notif_log (user_id, kind, day) SELECT '" + id.ann + "', k.column1, d.column1 FROM (VALUES ('fr1'), ('fr2'), ('fr3')) k, (VALUES ('" + day(-1) + "'), ('" + day(0) + "'), ('" + day(1) + "')) d");
  { const f0 = pushes.length, bell = async () => (await call("ann", "GET", "/api/notifications")).items.length, b0 = await bell(); await C("ben", "/train", {handle: "ann_runs", date: soon, kind: "swim"}); await sleep(1500);
    ok(!sentTo("ann", f0).length && await bell() === b0 + 1, "a fourth in one day: no push, still under the bell"); }
  const c0 = newDay(); await C("ben", "/cheer", {handle: "ann_runs"}); await C("ben", "/cheer", {handle: "ann_runs"}); await sleep(1500);
  ok(sentTo("ann", c0).length === 1 && sentTo("ann", c0)[0].title === "Ben is cheering you on" && sentTo("ann", c0)[0].body === "40 days to River City Half Marathon 2027." && (await C("ben", "/race")).friends[0].cheered, "one cheer a week: " + JSON.stringify(sentTo("ann", c0)));
  ok((await C("eve", "/cheer", {handle: "ann_runs"})).s === 404 && (await C("cat", "/cheer", {handle: "ann_runs"})).s === 404, "no cheering for a race you're not in");
  await C("ann", "/race", {on: false}); ok((await C("ben", "/race")).friends.length === 0 && !(await C("ben", "/person", {handle: "ann_runs"})).race, "switched off: gone for friends");

  // the club: description, a weekly meetup, a link anyone can open
  const code2 = (await call("ann", "GET", "/api/crews")).crews[0].code;
  ok((await C("eve", "/club-edit", {club: crew.id, name: "Mine now"})).s === 403 && (await C("eve", "/club-meet", {club: crew.id, day: 1, time: "07:00"})).s === 403 && (await C("cat", "/club-meet", {club: crew.id, day: 1, time: "07:00"})).s === 404 && (await C("eve", "/club-link", {club: crew.id})).s === 403, "only the person who made the club can change it");
  ok((await C("ann", "/club-edit", {club: crew.id, name: "Dawn club", about: "Easy miles and coffee."})).ok && (await C("ann", "/club-edit", {club: crew.id, name: "Dawn club", about: "fuck off"})).s === 400, "a description, with the word filter");
  const tmr = new Date(Date.now() + off * 3600e3 + 864e5), tday = (tmr.getUTCDay() + 6) % 7, td = tmr.toISOString().slice(0, 10);
  const mt = (await C("ann", "/club-meet", {club: crew.id, day: tday, time: "07:00", place: "SPOTPLACE fountain"})).meet; ok(mt.date === td && mt.going === 0, "a weekly meetup, next one tomorrow");
  const pc = await call(null, "GET", "/api/join/" + code2);
  ok(pc.kind === "club" && pc.name === "Dawn club" && pc.about === "Easy miles and coffee." && pc.members === 2 && pc.time === "07:00" && !/SPOTPLACE|Zip|Echo/.test(pc.text), "before joining: name, description, size and time; no names, no place: " + pc.text);
  ok((await call(null, "GET", "/api/join/ZZZZZZ")).s === 404 && (await call(null, "GET", "/api/join/x'--")).s === 404, "a made-up code opens nothing");
  await call("own", "POST", "/api/crews/join", {code: code2, nickname: "Boss"}); const oc = await C("own", "/club", {club: crew.id});
  ok(oc.needProfile && oc.meet.place === "SPOTPLACE fountain" && oc.posts.length === 0 && oc.members.length === 3, "a member without a profile sees the meetup and who's in it, not the shared workouts");
  ok((await C("own", "/going", {club: crew.id, date: td})).meet.you === true && (await C("eve", "/going", {club: crew.id, date: td})).meet.going === 2 && (await C("cat", "/going", {club: crew.id, date: td})).s === 404 && (await C("own", "/going", {club: crew.id, date: day(-9)})).s === 400, "members say they're going, only to the real date");
  // the reminder: 6 pm where the club is, only to people who said yes, once
  const eve6 = 18 - new Date().getUTCHours(), z6 = tz(eve6 > 14 ? eve6 - 24 : eve6 < -12 ? eve6 + 24 : eve6), loc6 = new Date(Date.now() + (eve6 > 14 ? eve6 - 24 : eve6 < -12 ? eve6 + 24 : eve6) * 3600e3 + 864e5), d6 = loc6.toISOString().slice(0, 10);
  const m0 = newDay(); await tick(); ok(sentTo("own", m0).length === 0, "no reminder at noon");
  sql("UPDATE crews SET meet_tz = '" + z6 + "', meet_day = " + (loc6.getUTCDay() + 6) % 7 + " WHERE id = '" + crew.id + "'; UPDATE community_going SET date = '" + d6 + "'"); await Promise.all([tick(), tick()]); await tick();
  ok(sentTo("own", m0).length === 1 && sentTo("own", m0)[0].title === "Club meetup tomorrow" && sentTo("own", m0)[0].body === "Dawn club, 7:00 AM." && !sentTo("ann", m0).some(p => /meetup/i.test(p.title)), "6 pm the evening before, once, only to those going: " + JSON.stringify(pushes.slice(m0)));   // ann may still get "Boss joined your club" on a slow machine
  const sk = await C("ann", "/club-skip", {club: crew.id, date: d6}); await tick();
  ok(sk.meet.off === true && sentTo("own", m0).some(p => p.title === "No club meetup this week"), "called off: those going hear it: " + JSON.stringify(sentTo("own", m0).slice(1)));
  ok((await C("ann", "/club-skip", {club: crew.id, date: d6, skip: false})).meet.off === false && (await C("ann", "/club-meet", {club: crew.id, off: true})).meet === null && (await C("own", "/club", {club: crew.id})).meet === null, "back on, then no meetup at all");
  const nc = (await C("ann", "/club-link", {club: crew.id})).code; ok(nc !== code2 && (await call(null, "GET", "/api/join/" + code2)).s === 404 && (await call(null, "GET", "/api/join/" + nc)).kind === "club", "a new link turns the old one off");
  // a big club: top 50 and you
  sql("INSERT INTO users (id, email, pass_hash, salt, created) SELECT 'bulk' || value, 'bulk' || value || '@x.test', 'x', 'x', 'x' FROM json_each('[" + Array.from({length: 60}, (_, i) => i).join() + "]')");
  sql("INSERT INTO crew_members (crew_id, user_id, nickname, joined) SELECT '" + crew.id + "', 'bulk' || value, 'Runner ' || value, 'x' FROM json_each('[" + Array.from({length: 60}, (_, i) => i).join() + "]'); INSERT INTO activities (id, user_id, source, ext_id, date, type, name, minutes, created) SELECT 'bk' || value, 'bulk' || value, 'manual', 'bk' || value, '" + day(0) + "', 'run', 'x', 30 + value, 'x' FROM json_each('[" + Array.from({length: 60}, (_, i) => i).join() + "]')");
  const big = (await call("own", "GET", "/api/crews")).crews[0]; ok(big.members === 63 && big.board.length === 51 && big.board[50].you && big.board[50].rank > 50 && big.board[0].value > 0, "63 people: the board has the top 50 and your own place (" + big.board[50].rank + ")");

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
  const o0 = newDay(); ok((await C("ben", "/report", {handle: "ann_runs", photo: true, reason: "nudity"})).ok, "a photo can be reported"); await sleep(1500);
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
  ok((await C("cat", "/comments", {sid: g.sid})).s === 403 && (await C("cat", "/comment", {sid: g.sid, text: "Hi"})).s === 403, "a suspended member can't read or write comments");
  await C("cat", "/delete", {}); ok((await C("cat", "/profile", {name: "Cat", handle: "cat_again"})).s === 403 && (await C("ann", "/find", {handle: "cat_rows"})).s === 404, "a suspended member can't come back by deleting the profile");
  ok((await call("cat", "POST", "/api/crews", {name: "Row club", nickname: "Cat"})).s === 403, "or start a club");

  // clubs (Dec 22, Apple 1.2): everything a member can type there can be reported, taken down, and its author suspended, profile or not
  tok.fay = (await call(null, "POST", "/api/signup", {email: email("fay"), password: PASS, name: "Fay", agree: true, adult: true})).token;
  const bad = (await call("dan", "POST", "/api/crews", {name: "Odd club", nickname: "Dash"})).crews.find(c => c.name === "Odd club"), reps = async () => (await call("own", "GET", "/api/admin/community")).reports, decide = (r, k) => call("own", "POST", "/api/admin/community", {id: r.id, do: k});
  await C("dan", "/club-edit", {club: bad.id, name: "Odd club", about: "Odd words"}); await C("dan", "/club-meet", {club: bad.id, day: 2, time: "06:00", place: "Odd spot"});
  for (const [p, nn] of [["eve", "Echo"], ["fay", "Oddname"]]) await call(p, "POST", "/api/crews/join", {code: bad.code, nickname: nn});
  const ref = async () => (await C("eve", "/club", {club: bad.id})).members.find(m => !m.you && m.nickname !== "Dash").ref;
  await C("eve", "/report", {club: bad.id, ref: await ref(), reason: "name"}); const mr = (await reps()).find(r => r.kind === "member");
  ok(mr && mr.nickname === "Oddname" && mr.club === "Odd club" && !mr.handle && !mr.about && !mr.place, "a reported nickname shows the owner that nickname, and nothing else about the club");
  await decide(mr, "remove"); const cl1 = await C("eve", "/club", {club: bad.id}); ok(cl1.members.some(m => m.nickname === "Member") && !JSON.stringify(cl1).includes("Oddname") && JSON.stringify(cl1).includes("Odd club"), "taken down: the nickname goes, the club stays as it was");
  await C("eve", "/report", {club: bad.id, ref: await ref(), reason: "hate"}); await decide((await reps()).find(r => r.kind === "member"), "suspend");
  ok(!(await C("eve", "/club", {club: bad.id})).members.some(m => m.nickname === "Member") && (await C("fay", "/club", {club: bad.id})).s === 404 && (await call("fay", "POST", "/api/crews/join", {code: bad.code, nickname: "Again"})).s === 403 && (await C("fay", "/profile", {name: "Fay", handle: "fay_runs"})).s === 403, "suspended without ever having a profile: out of the club, and can't join again or make a profile");
  await C("eve", "/report", {club: bad.id, reason: "hate"}); const kr = (await reps()).find(r => r.kind === "club"); ok(kr && kr.about === "Odd words" && kr.place === "Odd spot", "a reported club shows the owner its description and meeting spot");
  await decide(kr, "remove"); const cl2 = await C("eve", "/club", {club: bad.id}); ok(cl2.s === 200 && !/Odd/.test(cl2.text) && cl2.meet === null, "taken down: name, description and meetup all go");
  await C("eve", "/report", {club: bad.id, reason: "spam"}); await decide((await reps()).find(r => r.kind === "club"), "suspend");
  const heir = sql("SELECT u.email FROM crews c JOIN users u ON u.id = c.owner_id WHERE c.id = '" + bad.id + "'")[0]; ok((await C("dan", "/club", {club: bad.id})).s === 404 && (await call("dan", "POST", "/api/crews", {name: "New club", nickname: "Dash"})).s === 403 && heir.email === email("eve"), "whoever ran it can be suspended: out, no new club, and the next member runs it");

  /* the big one: nothing of ann's ever left */
  const leak = [["real name", "Realnameann"], ["email", email("ann")], ["member id", "MEMBERID"], ["a workout's own id", "actann"], ["notes, laps, venue or the watch's own name for it", "SECRET"], ["calories", "4321"], ["average heart rate", "147"], ["max heart rate", "199"], ["time of day", "05:43"], ["location in a photo", Buffer.from("GPS-38").toString("base64").slice(0, 7)]];
  const bare = t => String(t).replace(new RegExp(id.ann, "g"), "MEMBERID").replace(/"[0-9a-f]{8,64}"/g, '""').replace(/"\d{4}-\d\d-\d\dT[\d:.]+Z"/g, '""');   // random ids and our own time stamps can hold any digits
  for (const [what, s] of leak){ const hit = seen.find(([, , t]) => bare(t).includes(s)); ok(!hit, "in all " + seen.length + " answers others got, never ann's " + what + (hit ? " (" + hit[0] + " " + hit[1] + ")" : "")); }

  // deleting the account clears everything
  const before = sql("SELECT (SELECT COUNT(*) FROM community_shares WHERE user_id = '" + id.ann + "') AS s, (SELECT COUNT(*) FROM community_pings WHERE user_id = '" + id.ann + "' OR from_id = '" + id.ann + "') AS p")[0];
  const del = await call("ann", "DELETE", "/api/account", {password: PASS, confirm: "DELETE"});
  const T = ["profiles:user_id", "friends:from_id", "friends:to_id", "shares:user_id", "kudos:user_id", "photos:user_id", "pings:user_id", "pings:from_id", "blocks:user_id", "reports:target_id", "trains:from_id", "trains:to_id", "links:user_id", "going:user_id", "comments:user_id"];
  const got = sql("SELECT " + T.map((x, i) => { const [t, c] = x.split(":"); return "(SELECT COUNT(*) FROM community_" + t + " WHERE " + c + " = '" + id.ann + "') AS n" + i; }).join(", "))[0], left = T.map((t, i) => ({t, n: got["n" + i]}));
  ok(del.s === 200 && before.s > 0 && before.p > 0 && left.every(r => r.n === 0), "account deleted: every community row went with it (" + del.s + " " + left.filter(r => r.n).map(r => r.t).join() + ")");
} catch(e){ console.log("::error::test crashed: " + (e && e.stack || e)); failed++; }
finally { stop(); }
console.log(failed ? failed + " failed" : "all passed");
process.exit(failed ? 1 : 0);
