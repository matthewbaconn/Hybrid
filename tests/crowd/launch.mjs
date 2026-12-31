// Launch day: a crowd of new people, on top of the members Mileset already has. Everything is made up and stays on this machine.
//   node tests/crowd/launch.mjs <members> rush 1,3,10     that many NEW people every second for SECS seconds, each one doing the whole first visit
//   node tests/crowd/launch.mjs <members> midnight 200    that many sign up in the last seconds before January 1 and the first after it
//   node tests/crowd/launch.mjs <members> wifi 40         that many people on one network (a gym, a campus) in the same minute
//   node tests/crowd/launch.mjs <members> full            what a member reads when each limit is reached
// The rest is in run.mjs. In a sandbox, put `unshare -rn` in front.
import http from "node:http";
import {createSign, generateKeyPairSync, createHmac} from "node:crypto";
import {fork} from "node:child_process";
import {existsSync, mkdirSync, copyFileSync, rmSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {seed, token, uid} from "./seed.mjs";
const N = +process.argv[2] || 1000, mode = process.argv[3] || "rush", nums = (process.argv[4] || "").split(",").filter(Boolean).map(Number), COPIES = +process.env.COPIES || 2, SECS = +process.env.SECS || 20;
const END = "2027-01-01T05:00:00.000Z", here = new URL("./", import.meta.url).pathname, base = join(process.env.CROWD_DIR || tmpdir(), "crowd"); mkdirSync(base, {recursive: true});
const DAY = "2027-01-01T17:07:00Z", seeded = join(base, `launch-${N}.sqlite`); if (!existsSync(seeded)) seed(seeded, N, DAY, {});
const {publicKey, privateKey} = generateKeyPairSync("rsa", {modulusLength: 2048}), KEY = JSON.stringify({...publicKey.export({format: "jwk"}), kid: "crowd", alg: "RS256"});
const b64 = x => Buffer.from(JSON.stringify(x)).toString("base64url");
let kids = [], socks = [], dbSock = "", clock = 0;
const stop = () => { kids.forEach(k => { k.removeAllListeners("exit"); k.kill("SIGKILL"); }); kids = []; }; process.on("exit", stop);
const start = (file, args, env) => new Promise((ok, no) => { const k = fork(join(here, file), args, {env: {...process.env, ...env}, execArgv: ["--no-warnings"]}); kids.push(k); k.once("message", ok); k.once("exit", c => no(new Error(file + " stopped " + c))); });
const run = join(base, "launch-" + process.pid);
async function up(at, env = {}, vars = {}, copies = COPIES){
  stop(); rmSync(run, {recursive: true, force: true}); mkdirSync(run); copyFileSync(seeded, join(run, "db.sqlite")); dbSock = join(run, "db.sock"); await start("db.mjs", [join(run, "db.sqlite"), dbSock]);
  socks = Array.from({length: copies}, (_, i) => join(run, "app" + i + ".sock")); clock = Date.parse(at) - Date.now();
  await Promise.all(socks.map(s => start("app.mjs", [], {SOCK: s, DB_SOCK: dbSock, AT: new Date(Date.now() + clock).toISOString(), ID_KEY: KEY, MAIL_RATE: String(10 / copies), ...env, VARS: JSON.stringify({AI_ASK_ALL: "1", GOOGLE_CLIENT_ID: "crowd-google", STRIPE_WEBHOOK_SECRET: "crowd-hook", ...vars})})));
  await Promise.all(socks.map(s => ask(s, "/api/me", {headers: {authorization: "Bearer " + token(0)}}))); await ask(dbSock, "/reset");
}
const agent = new http.Agent({keepAlive: true, maxSockets: 4000}); let turn = 0;
const ask = (sock, path, {method = "GET", headers = {}, body} = {}) => new Promise(ok => { const t0 = performance.now(), q = http.request({socketPath: sock, path, method, agent, headers}, r => { const p = []; r.on("data", c => p.push(c)); r.on("end", () => { const t = Buffer.concat(p).toString(); let j = null; try { j = JSON.parse(t); } catch(e){} ok({s: r.statusCode, j, t, ms: performance.now() - t0}); }); }); q.on("error", e => ok({s: 0, t: e.message, ms: performance.now() - t0})); q.end(body); });
const call = (tok, ip, method, path, data, more = {}) => ask(socks[turn++ % socks.length], path, {method, headers: {...(tok ? {authorization: "Bearer " + tok} : {}), "cf-connecting-ip": ip, "content-type": "application/json", "user-agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1", "accept-language": "en-US", ...more}, body: data === undefined ? undefined : JSON.stringify(data)});
const sql = async (q, ...a) => JSON.parse((await ask(dbSock, "/", {method: "POST", body: JSON.stringify([{q, a}])})).t)[0].results;
const pause = ms => new Promise(r => setTimeout(r, ms)), pct = (a, p) => a.length ? a.slice().sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))] : 0;
const at = () => new Date(Date.now() + clock), day = () => new Date(at() - 5 * 3600e3).toISOString().slice(0, 10), ipOf = i => `10.${i >> 16 & 255}.${i >> 8 & 255}.${i & 255}`;
const idToken = (iss, aud, email, sub) => { const t = Math.floor(at() / 1e3), x = b64({alg: "RS256", kid: "crowd"}) + "." + b64({iss, aud, email, email_verified: true, sub, iat: t - 5, exp: t + 3000}); return x + "." + createSign("RSA-SHA256").update(x).sign(privateKey, "base64url"); };
const PW = "Crowd-test-123!x";
const join1 = {   // the three ways in
  email: (i, ip) => call(null, ip, "POST", "/api/signup", {email: `new${i}@crowd.invalid`, password: PW, name: "New " + i, agree: true}),
  google: (i, ip) => call(null, ip, "POST", "/api/auth/google", {credential: idToken("https://accounts.google.com", "crowd-google", `new${i}@crowd.invalid`, "g" + i), agree: true, name: "New " + i}),
  apple: (i, ip) => call(null, ip, "POST", "/api/auth/apple", {identityToken: idToken("https://appleid.apple.com", "com.milesetapp.app", `new${i}@crowd.invalid`, "a" + i), agree: true, name: "New " + i})};
const plan = i => ({name: "New " + i, goal: ["half", "marathon", "10k", "5k"][i % 4], raceDate: "2027-04-1" + i % 10, goalSec: [6240, 14400, 2700, 1400][i % 4], weekly: 15 + i % 20, longest: 6, prDist: "10k", prSec: 2910, easyPace: null, weight: 178, goalWeight: 172, lifts: 2, liftExp: "Some", days: [1, 2, 3, 5, 6], longDay: 6, start: day()});
// one new person: the website, the questions, an account, the plan, a look around, one meal read by the AI and saved, a workout, a watch, a question
async function visit(i, note, how = ["email", "google", "apple"][i % 3], ip = ipOf(i)){
  const go = async (k, p) => { const r = await p; note(k, r); return r; };
  await go("site", call(null, ip, "GET", "/", undefined, {"x-host": "milesetapp.com"})); await go("app", call(null, ip, "GET", "/", undefined, {"x-host": "app.milesetapp.com"}));
  for (const step of ["door", "q1", "q2", "q3", "q4", "form"]){ await go("step", call(null, ip, "POST", "/api/guest-step", {step})); await pause(300); }
  const j = await go("join " + how, join1[how](i, ip)); if (j.s !== 200) return null; const tok = j.j.token, me = (k, m, p, d) => go(k, call(tok, ip, m, p, d));
  await me("settings", "PUT", "/api/settings", {units_pref: "imperial", tz: "America/New_York", ai: true}); await me("open", "GET", "/api/me"); await me("save plan", "PUT", "/api/profile", {profile: plan(i), resetFrom: day()});
  await Promise.all([me("friends", "GET", "/api/community"), me("bell", "GET", "/api/notifications"), me("founding", "GET", "/api/founding")]); await pause(500);
  if (i % 2 === 0){ await me("read food", "POST", "/api/food/analyze", {text: "two eggs and toast"}); await me("save food", "POST", "/api/food", {date: day(), meal: "Lunch", items: [{name: "Eggs", cal: 300, protein: 18, carbs: 20, fat: 14}]}); }
  if (i % 3 === 0) await me("workout", "POST", "/api/activity", {date: day(), type: "run", mi: 3, minutes: 30, cid: "crowdrun" + i});
  if (i % 4 === 0) await me("apple health", "POST", "/api/healthkit/sync", {tz: "America/New_York", days: Array.from({length: 30}, (_, k) => ({date: new Date(at() - k * 864e5).toISOString().slice(0, 10), steps: 8000 + k, active_cal: 400})), samples: [], workouts: []});
  if (i % 5 === 0) await me("coach", "POST", "/api/ask", {q: "What should I eat before a long run?"});
  await me("check-in", "PUT", "/api/checkin", {date: day(), sleep_h: 7, sleep_q: 4, soreness: 2, energy: 4, stress: 2}); await me("done", "PUT", "/api/done", {key: day() + "-0", done: true});
  if (how === "email") await go("log in", call(null, ip, "POST", "/api/login", {email: `new${i}@crowd.invalid`, password: PW}));
  return tok;
}
const book = () => { const lat = {}, bad = {}; return {lat, bad, note: (k, r) => { (lat[k] = lat[k] || []).push(r.ms); if (r.s !== 200){ const e = `${k}: ${r.s} ${(r.j && r.j.error) || r.t.slice(0, 90)}`; bad[e] = (bad[e] || 0) + 1; } }}; };
const outside = async () => { const o = {}; for (const s of socks) for (const [k, n] of Object.entries(JSON.parse((await ask(s, "/__log")).t).out)) o[k] = (o[k] || 0) + n; return o; };
const events = async () => (await sql("SELECT kind, detail, COUNT(*) AS n FROM events WHERE ok = 0 GROUP BY 1, 2 ORDER BY n DESC LIMIT 8")).map(x => x.kind + " " + x.detail + " x" + x.n);

if (mode === "rush") for (const rate of nums.length ? nums : [1, 3, 10]){
  await up(DAY); const b = book(), all = [], t0 = performance.now(); let n = 0;
  while (performance.now() - t0 < SECS * 1000){ all.push(visit(n, b.note)); for (let k = 0; k < 4; k++) b.note("member opens", await Promise.race([call(token((n * 4 + k) * 7919 % N), ipOf(1e6 + n * 4 + k), "GET", "/api/me").then(r => (b.note("member opens", r), {s: 200, ms: 0})), pause(0).then(() => ({s: 200, ms: 0}))])); n++; const w = t0 + n * 1000 / rate - performance.now(); if (w > 0) await pause(w); }
  const s = JSON.parse((await ask(dbSock, "/stats")).t), took = (performance.now() - t0) / 1000; const done = (await Promise.all(all)).filter(Boolean).length; await pause(500);
  b.lat["member opens"] = b.lat["member opens"].filter(x => x > 0);
  console.log(`\n${rate} new people a second: ${n} came, ${done} got an account; database busy ${(s.busy / took / 10).toFixed(0)}%, ${(s.trips / took).toFixed(0)} questions a second; the last one finished ${((performance.now() - t0) / 1000 - took).toFixed(0)} s after the rush`);
  console.log("  " + Object.entries(b.lat).map(([k, a]) => `${k} ${pct(a, .5).toFixed(0)}/${pct(a, .95).toFixed(0)}`).join(", ") + " ms (middle/slowest 5%)");
  console.log("  refused:", JSON.stringify(b.bad), "\n  outside:", JSON.stringify(await outside()), "\n  failed events:", JSON.stringify(await events()));
  if (process.env.TOP) for (const t of s.by.slice(0, +process.env.TOP)) console.log(`  ${t.ms.toFixed(0)} ms in ${t.n}, worst ${t.max.toFixed(1)}: ${t.q.slice(0, 200)}`);
}
if (mode === "midnight"){
  const many = nums[0] || 200, lead = 12; await up(new Date(Date.parse(END) - lead * 1000).toISOString()); const b = book(), t0 = Date.now(), list = [];
  // half in the last 6 seconds of the offer, half in the first 6 after it; members open the app all the while
  const one = async i => { await pause(6000 + 12000 * i / many); const asked = at().toISOString(), how = ["email", "google", "apple"][i % 3], r = await join1[how](i, ipOf(i)); b.note("join " + how, r); if (r.s !== 200) return; list.push({asked, id: r.j.user.id, tok: r.j.token}); };
  await Promise.all([...Array.from({length: many}, (_, i) => one(i)), ...Array.from({length: many * 2}, async (_, i) => { await pause(18000 * i / many / 2); b.note("member opens", await call(token(i * 7919 % N), ipOf(1e6 + i), "GET", "/api/me")); })]);
  const made = new Map((await sql("SELECT id, created FROM users WHERE email LIKE 'new%'")).map(x => [x.id, x.created])); let free = 0, plain = 0, late = 0; const wrong = [];
  for (const x of list){ const m = await call(x.tok, ipOf(9e5 + free + plain), "GET", "/api/me"), pro = !!(m.j && m.j.entitlement && m.j.entitlement.active) , before = made.get(x.id) < END; if (pro) free++; else plain++; if (pro !== before) wrong.push(x.asked + " made " + made.get(x.id) + " pro " + pro); if (x.asked < END && !before) late++; }
  console.log(`${list.length} of ${many} got an account across midnight: ${free} free for life, ${plain} on Free. Wrong side: ${wrong.length} ${wrong.slice(0, 3)}. Tapped before midnight but made after it: ${late}`);
  console.log("  " + Object.entries(b.lat).map(([k, a]) => `${k} ${pct(a, .5).toFixed(0)}/${pct(a, .95).toFixed(0)}`).join(", ") + " ms", JSON.stringify(b.bad), JSON.stringify(await events()));
}
if (mode === "wifi"){
  const many = nums[0] || 40;
  for (const how of ["email", "google", "apple"]){ await up(DAY, {}, {}, 1); await pause(60500 - Date.now() % 60000); const b = book(); let ok = 0; await Promise.all(Array.from({length: many}, async (_, i) => { await pause(i * 500); const r = await join1[how](i, "10.9.9.9"); b.note("join", r); if (r.s === 200) ok++; })); console.log(`${many} people on one network, ${how}: ${ok} got in`, JSON.stringify(b.bad)); }
  await up(DAY, {}, {}, 1); const b = book(); await Promise.all(Array.from({length: many}, async (_, i) => { await pause(i * 500); b.note("steps", await call(null, "10.9.9.9", "POST", "/api/guest-step", {step: "door"})); })); console.log("guest steps", JSON.stringify(b.bad));
}
if (mode === "full"){
  const only = process.env.ONLY, say = async (name, env, vars, fn, before) => { if (only && !name.includes(only)) return; await up(DAY, env, vars); if (before) await before(); const b = book(); await fn(b); console.log(`\n${name}\n  answered ${Object.entries(b.lat).map(([k, a]) => `${k} ${a.length}, slowest ${(Math.max(...a) / 1000).toFixed(1)} s`).join("; ")}\n  refused: ${JSON.stringify(b.bad)}\n  events: ${JSON.stringify(await events())} ${JSON.stringify(await outside())}`); };
  const food = (b, n) => Promise.all(Array.from({length: n}, async (_, i) => b.note("read food", await call(token(i), ipOf(i), "POST", "/api/food/analyze", {text: "eggs"}))));
  await say("150 people log a meal in the same second (20 answers at once)", {AI_MS: "4000"}, {}, b => food(b, 150));
  await say("The day's $10 of AI is used up", {}, {AI_DAY_USD: "0.05"}, b => food(b, 20));
  await say("The AI company is overloaded half the time", {AI_BUSY: "0.5"}, {}, b => food(b, 20));
  await say("100 sign up in the same second (10 emails a second)", {}, {}, async b => { await Promise.all(Array.from({length: 100}, async (_, i) => b.note("join", await join1.email(i, ipOf(i))))); await pause(3000); });
  await say("60 ask for a password link in the same second", {}, {}, async b => { await Promise.all(Array.from({length: 60}, async (_, i) => b.note("forgot", await call(null, ipOf(i), "POST", "/api/password/forgot", {email: `crowd${i}@crowd.invalid`})))); await pause(3000); });
  for (const share of [.02, .2]) await say(`The database turns away ${share * 100}% of questions (its line is full)`, {}, {}, async b => { await Promise.all(Array.from({length: 60}, (_, i) => visit(i, b.note))); await ask(dbSock, "/full/0"); }, () => ask(dbSock, "/full/" + share));
  await say("300 Stripe payment notices at once", {}, {}, async b => { await Promise.all(Array.from({length: 300}, async (_, i) => { const raw = JSON.stringify({id: "evt" + i, type: "checkout.session.completed", created: Math.floor(at() / 1e3), livemode: true, data: {object: {client_reference_id: uid(i + 1), customer: "cus" + i, amount_total: 599, currency: "usd"}}}), t = Math.floor(at() / 1e3);
    const r = await ask(socks[i % socks.length], "/api/billing/stripe/webhook", {method: "POST", body: raw, headers: {"stripe-signature": `t=${t},v1=${createHmac("sha256", "crowd-hook").update(t + "." + raw).digest("hex")}`, "content-type": "application/json"}}); b.note("paid", r); })); console.log("  now on Pro:", (await sql("SELECT COUNT(*) AS n FROM users WHERE plan = 'paid' AND source = 'stripe'"))[0].n); });
}
stop(); rmSync(run, {recursive: true, force: true}); process.exit(0);
