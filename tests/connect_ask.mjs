// The one reminder to connect a watch or ring, a week into the plan (Dec 30, 2026; api/connect_ask.mjs). The owner: "via notification
// and pop up, and then never again." The real api/worker.js in this process, a throwaway database, a clock the test sets and a stand-in
// for Apple's push server: nothing live is touched. What must hold: once in the life of an account whatever happens (many phones at once,
// a new plan, a reinstall, months of the nightly tidy-up), never to someone who connected anything, never to members already past week one
// at release, nothing else from us that day, and off for everyone until it is opened.
//   node --no-warnings tests/connect_ask.mjs
import {createECDH, webcrypto} from "node:crypto";
import {DatabaseSync} from "node:sqlite";
import {readdirSync, readFileSync} from "node:fs";
const Real = Date; let clock = Real.parse("2027-01-12T11:00:00Z");
globalThis.Date = class extends Real { constructor(...a){ a.length ? super(...a) : super(clock); } static now(){ return clock; } };
let failed = 0, n = 0; const ok = (c, m) => { n++; if (!c){ failed++; console.log("::error::" + m); } else if (process.env.V) console.log("ok " + m); };
const pushes = [], asked = []; let ouraNight = null;
const json = (o, s = 200) => new Response(JSON.stringify(o), {status: s, headers: {"Content-Type": "application/json"}});
globalThis.fetch = async (u, o = {}) => { const url = new URL(typeof u === "string" ? u : u.url);
  if (url.hostname === "apple.test"){ const b = JSON.parse(o.body); pushes.push({to: url.pathname.split("/").pop(), title: b.aps.alert.title, body: b.aps.alert.body, url: b.url}); return new Response("", {status: 200}); }
  if (/oura/.test(url.hostname)){ asked.push(url.pathname); return json({data: /sleep$/.test(url.pathname) && ouraNight ? [ouraNight] : []}); }
  return json({error: "not in this test"}, 503); };
const quiet = console.log; const log = []; 
const db = new DatabaseSync(":memory:"); for (const f of readdirSync(new URL("../api/migrations/", import.meta.url)).sort()) db.exec(readFileSync(new URL("../api/migrations/" + f, import.meta.url), "utf8"));
let trips = 0;
const one = ({q, a}) => { trips++; const s = db.prepare(q); if (s.columns().length) return {results: s.all(...a).map(r => ({...r})), success: true, meta: {changes: 0}}; return {results: [], success: true, meta: {changes: Number(s.run(...a).changes)}}; };
const mk = (q, a) => ({q, a, bind: (...b) => mk(q, b.map(v => { if (v === undefined) throw new Error("undefined bound"); return typeof v === "boolean" ? +v : v; })), all: async () => one({q, a}), run: async () => one({q, a}), first: async k => { const r = one({q, a}).results[0]; return r === undefined ? null : k ? r[k] : r; }});
const DB = {prepare: q => mk(q, []), batch: async l => { db.exec("BEGIN"); try { const r = l.map(one); db.exec("COMMIT"); return r; } catch(e){ db.exec("ROLLBACK"); throw e; } }};
const kp = await webcrypto.subtle.generateKey({name: "ECDSA", namedCurve: "P-256"}, true, ["sign", "verify"]);
const env = {DB, APP_URL: "https://app.milesetapp.com/", MILESET_DOMAIN: "on", AI_ASK_ALL: "0", APNS_KEY: Buffer.from(await webcrypto.subtle.exportKey("pkcs8", kp.privateKey)).toString("base64"), APNS_KEY_ID: "TESTKEY123", APNS_HOST: "https://apple.test",
  OURA_CLIENT_ID: "x", OURA_CLIENT_SECRET: "x", GARMIN_CLIENT_ID: "x", GARMIN_CLIENT_SECRET: "x", GARMIN_PUSH_SECRET: "morning-test-morning-test", LIMITER: {limit: async () => ({success: true})}, APPLE_LIMITER: {limit: async () => ({success: true})}};
globalThis.caches = {default: {match: async () => undefined, put: async () => {}}};
console.log = (...a) => { log.push(a.map(String).join(" ")); };
const W = (await import("../api/worker.js")).default, HP = globalThis.HP;
const {noneAt, nightEarly} = await import("../api/morning.mjs"), {budgetCheck, pendingKinds} = await import("../api/member_push.mjs");
console.log = (...a) => (/^(::error|ok |all |\d+ )/.test(String(a[0])) ? quiet(...a) : log.push(a.map(String).join(" ")));
const settle = async t => { for (let i = 0; i < t.length; i++) await t[i]; }, ctx = t => ({waitUntil: p => t.push(Promise.resolve(p).catch(e => log.push("tail " + e.stack))), passThroughOnException(){}});
const at = (hm, day) => { clock = Real.parse(day + "T" + hm + ":20Z") + 5 * 3600e3; };   // New York, winter
const cron = async (day, hm = "11:00") => { at(hm, day); const t = [], k = pushes.length; await W.scheduled({cron: "*/15 * * * *"}, env, ctx(t)); await settle(t); return pushes.slice(k).filter(isAsk); };
const isAsk = x => /watch or ring/.test(x.title);
const sha = async t => Buffer.from(await webcrypto.subtle.digest("SHA-256", new TextEncoder().encode(t))).toString("hex");
const req = async (m, path, body, method = "POST") => { const t = [], r = await W.fetch(new Request("https://hybrid-api.hybridapp.workers.dev" + path, {method, headers: {"Content-Type": "application/json", Origin: "https://app.milesetapp.com", Authorization: "Bearer " + m.tok}, ...(method === "GET" ? {} : {body: JSON.stringify(body || {})})}), env, ctx(t)); const j = await r.json().catch(() => null); await settle(t); return j || {}; };
const pop = m => req(m, "/api/connect-ask");
// joined Tuesday Jan 5; the week is over on Tuesday Jan 12. The plan trains Tue, Wed, Thu, Sat, Sun and rests Mon and Fri
const J = "2027-01-05", D = "2027-01-12", FRI = "2027-01-15"; env.BUILD13_OPEN = "nowatch,connectask"; env.CONNECT_FROM = "2027-01-08";
const prof = {name: "Alex", goal: "half", raceDate: "2027-04-18", goalSec: 6600, prDist: "10k", prSec: 3240, weekly: 20, longest: 8, days: [1, 2, 3, 5, 6], longDay: 6, lifts: 2, liftExp: "Some", weight: 172, height: 70, age: 27, sex: "m", daily: "some", built: J, start: "2027-01-04", pv: 6};
let k = 0;
async function member({joined = J, p = {}, set = {}, phone = true} = {}){
  const id = "c" + (++k), tok = String(k).padStart(64, "a"), made = joined + "T17:00:00.000Z";
  db.prepare("INSERT INTO users (id, email, name, pass_hash, salt, created, terms_at, last_seen, first_plan_at) VALUES (?, ?, 'Alex Test', 'x', 'x', ?, ?, ?, ?)").run(id, id + "@ca.test", made, made, new Date(clock).toISOString(), made);   // they still open the app
  db.prepare("INSERT INTO sessions (token_hash, user_id, created, expires) VALUES (?, ?, ?, '2028-12-01T00:00:00.000Z')").run(await sha(tok), id, made);
  db.prepare("INSERT INTO profiles (user_id, data, updated) VALUES (?, ?, ?)").run(id, JSON.stringify({...prof, built: joined, ...p}), made);
  db.prepare("INSERT INTO settings (user_id, data) VALUES (?, ?)").run(id, JSON.stringify({tz: "America/New_York", ai: false, ...set}));
  db.prepare("INSERT INTO done (user_id, key) VALUES (?, ?)").run(id, joined + "-0");
  if (phone) db.prepare("INSERT INTO push_ios (token, user_id, created) VALUES (?, ?, ?)").run(String(k).padStart(64, "b"), id, made);
  return {id, tok};
}
const wipe = () => db.exec("DELETE FROM push_ios"), days = (a, n) => Array.from({length: n}, (_, i) => HP.addDays(a, i));
const rows = m => db.prepare("SELECT kind FROM notif_log WHERE user_id = ? AND day = 'ever' ORDER BY kind").all(m.id).map(x => x.kind).join();

// 1. the notification: once, on a day with nothing else from us
{ const m = await member(); let got = [];
  for (const d of days(J, 7)) got.push(...await cron(d)); ok(!got.length, "first week: nothing");
  for (const d of days(D, 3)){ await cron(d, "08:00"); got.push(...await cron(d)); } ok(!got.length, "workout mornings already had their check-in: it waits");
  got = await cron(FRI); ok(got.length === 1 && got[0].url.endsWith("#connect"), "the rest day: one notification, and its tap opens Devices and apps " + JSON.stringify(got));
  const n = pushes.length; for (const hm of ["12:30", "18:00", "21:30"]) await cron(FRI, hm); ok(pushes.length === n, "nothing else automatic from us that day");
  const again = await Promise.all([cron(FRI), cron(FRI)]); got = again.flat(); for (const d of days("2027-01-16", 60)) got.push(...await cron(d)); ok(!got.length, "and never again in the next two months, tidy-ups included");
  at("09:00", "2027-03-20"); ok((await pop(m)).show === true, "it was never tapped: the pop-up is still there on their next visit, once");
  ok((await pop(m)).show === false && rows(m) === "connect-pop,connect-push", "then it's done"); wipe(); }

// 2. the pop-up can never show twice
{ const m = await member(); at("09:00", "2027-01-11"); ok(!(await pop(m)).show, "the day before: not yet");
  at("09:00", D); const l = await Promise.all(Array.from({length: 20}, () => pop(m))); ok(l.filter(x => x.show).length === 1, "20 phones and tabs at the same moment: exactly one shows it");
  ok((await req(m, "/api/me", null, "GET")).settings.connect_asked === true, "the app knows, so the small Link a watch card stops too");
  db.prepare("UPDATE settings SET data = '{}' WHERE user_id = ?").run(m.id); ok(!(await pop(m)).show, "settings lost or a new phone: no");
  db.prepare("UPDATE profiles SET data = ? WHERE user_id = ?").run(JSON.stringify({...prof, built: "2027-02-01", fitAt: "2027-02-01", start: "2027-02-01"}), m.id);
  let got = [], shown = 0; for (const d of days(D, 400)){ if (d > "2027-01-25" && HP.addDays(d, 0).slice(8) !== "15" && d !== FRI) continue; got.push(...await cron(d)); at("10:00", d); if ((await pop(m)).show) shown++; }
  ok(!got.length && !shown, "a new plan and a year of visits: never again, and no notification after the pop-up"); wipe(); }

// 3. anything connected, now or before: never
for (const [name, q] of [["Garmin", "INSERT INTO garmin_links (user_id, garmin_user_id, access_token, refresh_token, expires_at, connected, permissions) VALUES (?, 'g' || hex(randomblob(4)), 'x', 'x', '2028-01-01', '2027-01-15', '[]')"], ["Oura", "OURA"], ["Apple Health", "INSERT INTO health_daily (user_id, date, steps, updated, source) VALUES (?, '2027-01-14', 4000, 'x', 'apple')"], ["a synced workout", "INSERT INTO activities (id, user_id, source, ext_id, date, type, name, mi, minutes, created) VALUES (hex(randomblob(6)), ?, 'apple', 'e1', '2027-01-14', 'run', 'Run', 3, 30, 'x')"]]){
  const m = await member();
  if (q === "OURA"){ const c = db.prepare("PRAGMA table_info(device_links)").all(), need = c.filter(x => x.notnull && x.dflt_value === null || x.name === "user_id" || x.name === "provider").map(x => x.name); db.prepare("INSERT INTO device_links (" + need.join() + ") VALUES (" + need.map(() => "?").join() + ")").run(...need.map(x => x === "user_id" ? m.id : x === "provider" ? "oura" : "x")); }
  else db.prepare(q).run(m.id);
  const g = await cron(FRI); at("11:20", FRI); ok(!g.length && !(await pop(m)).show && rows(m) === "", name + " connected: no notification, no pop-up"); wipe(); }
{ const m = await member(); db.prepare("INSERT INTO activities (id, user_id, source, ext_id, date, type, name, mi, minutes, created) VALUES ('hand1', ?, 'manual', 'h1', '2027-01-07', 'run', 'Run', 3, 30, 'x')").run(m.id); ok((await cron(FRI)).length === 1, "a workout logged by hand is not a device: still reminded"); wipe(); }

// 4. who and when
{ const old = await member({joined: "2026-12-20"}), edge = await member({joined: "2027-01-01", p: {built: "2027-01-02"}}); const g = await cron(FRI); at("11:20", FRI);
  ok(!(await pop(old)).show && rows(old) === "", "past week one before the release: left out"); ok(g.length === 1 && rows(edge) === "connect-push", "first week ending on release day: in"); wipe(); }
{ const m = await member({p: {startOn: "2027-01-11"}}); ok(!(await cron(FRI)).length, "chose to start later: the week counts from their own Day 1"); at("09:00", "2027-01-18"); ok((await pop(m)).show, "and it comes a week after that"); wipe(); }
{ await member(); db.prepare("INSERT INTO mail_sent (id, sent_at, sent) VALUES ('w1', ?, 50)").run(FRI + "T14:00:00.000Z"); ok(!(await cron(FRI)).length, "a member email went out that day: not today"); db.exec("DELETE FROM mail_sent"); ok(!(await cron("2027-01-17")).length && !(await cron("2027-01-18")).length, "never on a Sunday or Monday (the recap and the week ahead)"); wipe(); }
{ const m = await member({phone: false}); ok(!(await cron(FRI)).length, "notifications off: none"); at("11:20", FRI); ok((await pop(m)).show, "the pop-up still comes"); }

// 5. held until it's opened
{ const m = await member(); for (const [o, f] of [["", "2027-01-08"], ["connectask", ""], ["all", ""], ["nowatch", "2027-01-08"]]){ env.BUILD13_OPEN = o; env.CONNECT_FROM = f; const g = await cron(FRI); at("11:20", FRI); ok(!g.length && !(await pop(m)).show, "BUILD13_OPEN '" + o + "', from '" + f + "': nobody"); }
  env.BUILD13_OPEN = ""; env.CONNECT_FROM = ""; db.prepare("INSERT INTO not_members (user_id, why, created) VALUES (?, 'review', 'x')").run(m.id); at("11:20", FRI); ok(!(await pop(m)).show, "off means off: not even Apple's review account sees it");
  ok((await req(m, "/api/me", null, "GET")).features.connectask === false && (await req(m, "/api/me", null, "GET")).features.nowatch === true, "that account has the first day without a watch, and no reminder"); 
  env.BUILD13_OPEN = "all"; env.CONNECT_FROM = "2027-01-08"; ok(!(await pop(m)).show && !(await cron(FRI)).length, "opening all of Build 13, with the date set, opens no card and sends no notification"); }
{ const {askCopy} = await import("../api/connect_ask.mjs"), c = askCopy(D); ok(c.title.length <= 34 && c.body.length <= 90 && !/Tap to|!/.test(c.title + c.body), "two short lines: " + c.title + " / " + c.body); }
console.log(failed ? "::error::" + failed + " of " + n + " failed" : "all " + n + " good: one reminder to connect, once"); process.exit(failed ? 1 : 0);
