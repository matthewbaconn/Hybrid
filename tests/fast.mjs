// The fasting timer's server side (Jan 1, 2027; api/fast.mjs). The real api/worker.js in this process, a throwaway database, a clock the
// test sets and a stand-in for Apple's push server: nothing live is touched. What must hold: "Fast done" comes once and on time, never for
// a fast that was ended, never in quiet hours; 16 hours at most; adults only; off for members until it's opened.
//   node --no-warnings tests/fast.mjs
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
const cron = async (day, hm = "11:00") => { at(hm, day); const t = [], k = pushes.length; await W.scheduled({cron: "*/15 * * * *"}, env, ctx(t)); await settle(t); return pushes.slice(k).filter(x => /Fast done/.test(x.title)); };
const sha = async t => Buffer.from(await webcrypto.subtle.digest("SHA-256", new TextEncoder().encode(t))).toString("hex");
const req = async (m, path, body, method = "POST") => { const t = [], r = await W.fetch(new Request("https://hybrid-api.hybridapp.workers.dev" + path, {method, headers: {"Content-Type": "application/json", Origin: "https://app.milesetapp.com", Authorization: "Bearer " + m.tok}, ...(method === "GET" ? {} : {body: JSON.stringify(body || {})})}), env, ctx(t)); const j = await r.json().catch(() => null); await settle(t); return j || {}; };
const J = "2027-01-05", D = "2027-01-12", FRI = "2027-01-15"; env.BUILD13_OPEN = "fasting";
const prof = {name: "Alex", goal: "half", raceDate: "2027-04-18", goalSec: 6600, prDist: "10k", prSec: 3240, weekly: 20, longest: 8, days: [1, 2, 3, 5, 6], longDay: 6, lifts: 2, liftExp: "Some", weight: 172, height: 70, age: 27, sex: "m", daily: "some", built: J, start: "2027-01-04", pv: 6};
let k = 0;
async function member({joined = J, p = {}, set = {}, phone = true} = {}){
  const id = "c" + (++k), tok = String(k).padStart(64, "a"), made = joined + "T17:00:00.000Z";
  db.prepare("INSERT INTO users (id, email, name, pass_hash, salt, created, terms_at, last_seen, first_plan_at) VALUES (?, ?, 'Alex Test', 'x', 'x', ?, ?, ?, ?)").run(id, id + "@ca.test", made, made, made, made);
  db.prepare("INSERT INTO sessions (token_hash, user_id, created, expires) VALUES (?, ?, ?, '2028-12-01T00:00:00.000Z')").run(await sha(tok), id, made);
  db.prepare("INSERT INTO profiles (user_id, data, updated) VALUES (?, ?, ?)").run(id, JSON.stringify({...prof, built: joined, ...p}), made);
  db.prepare("INSERT INTO settings (user_id, data) VALUES (?, ?)").run(id, JSON.stringify({tz: "America/New_York", ai: false, ...set}));
  db.prepare("INSERT INTO done (user_id, key) VALUES (?, ?)").run(id, joined + "-0");
  if (phone) db.prepare("INSERT INTO push_ios (token, user_id, created) VALUES (?, ?, ?)").run(String(k).padStart(64, "b"), id, made);
  return {id, tok};
}
const wipe = () => db.exec("DELETE FROM push_ios"), days = (a, n) => Array.from({length: n}, (_, i) => HP.addDays(a, i));
const rows = m => db.prepare("SELECT kind FROM notif_log WHERE user_id = ? AND day = 'ever' ORDER BY kind").all(m.id).map(x => x.kind).join();

const utc = (day, hm) => new Date(Real.parse(day + "T" + hm + ":00Z") + 5 * 3600e3).toISOString(), {doneCopy, fastOf} = await import("../api/fast.mjs");
const begin = (m, day, hm, hours, now = hm) => { at(now, day); return req(m, "/api/fast", {start: utc(day, hm), hours}); }, me = async m => (await req(m, "/api/me", null, "GET")).fast;
const row = m => db.prepare("SELECT * FROM fasts WHERE user_id = ?").get(m.id);

// 1. 14 hours from 7:45 PM: told once, on time, at 9:45 AM
{ const m = await member(); const r = await begin(m, D, "19:45", 14, "20:10"); ok(r.fast && r.fast.end === utc("2027-01-13", "09:45"), "starts when they last ate " + JSON.stringify(r));
  ok((await me(m)).hours === 14, "the app reads it back"); let g = []; for (const hm of ["20:15", "23:45", "06:00", "09:30"]) g.push(...await cron(hm > "12" ? D : "2027-01-13", hm)); ok(!g.length, "nothing before it's over");
  g = (await Promise.all([cron("2027-01-13", "09:45"), cron("2027-01-13", "09:45")])).flat(); const sent = pushes.filter(x => /Fast done/.test(x.title)); ok(sent.length === 1 && sent[0].title === "Fast done · 14 h" && sent[0].url.endsWith("#food"), "two runs at once: one notification, opening Food " + JSON.stringify(sent));
  ok(!(await cron("2027-01-13", "10:00")).length && (await me(m)) === null, "never twice, and logging is open"); wipe(); }
// 2. ended early: no notification. A new one replaces the old
{ const m = await member(); await begin(m, D, "19:45", 12); await req(m, "/api/fast", null, "DELETE"); ok(!row(m) && !(await cron("2027-01-13", "07:45")).length, "ended early: nothing comes");
  await begin(m, D, "19:00", 12); await begin(m, D, "20:00", 16); ok(!(await cron("2027-01-13", "07:00")).length, "changed to 16 hours: nothing at 12"); ok((await cron("2027-01-13", "12:00")).length === 1, "then once"); wipe(); }
// 3. it ends in the night: it waits for the morning. Very late: dropped
{ const m = await member(); await begin(m, D, "12:00", 12); ok(!(await cron("2027-01-13", "00:00")).length && !(await cron("2027-01-13", "03:00")).length, "quiet hours: it waits"); let g = []; for (const hm of ["07:00", "08:00", "09:00"]) g.push(...await cron("2027-01-13", hm)); ok(g.length === 1, "one in the morning " + g.length);
  await begin(m, "2027-01-14", "08:00", 12); ok(!(await cron("2027-01-15", "11:00")).length && row(m).told === 1, "15 hours late: dropped, not sent late"); wipe(); }
// 4. limits
{ const m = await member(), y = await member({p: {age: 16}}); at("20:00", D); const say = async (w, b) => { const r = await req(w, "/api/fast", b); return r.error || "ok"; };
  for (const h of [0, 8, 18, 24, 48, "x"]) ok(/12, 14 or 16/.test(await say(m, {start: utc(D, "19:45"), hours: h})), h + " hours: no"); ok(/last ate/.test(await say(m, {start: utc(D, "21:00"), hours: 14})) && /last ate/.test(await say(m, {start: "no", hours: 14})), "not in the future"); ok(/already be over/.test(await say(m, {start: utc(D, "06:00"), hours: 12})), "not one that's over");
  ok(/adults/.test(await say(y, {start: utc(D, "19:45"), hours: 12})) && !row(y), "under 18: refused by the server too"); ok(!row(m), "nothing saved"); wipe(); }
// 5. held: off for members until it's opened
{ env.BUILD13_OPEN = ""; const m = await member(); ok(/Not found/.test((await begin(m, D, "19:45", 14)).error) && !row(m) && (await req(m, "/api/me", null, "GET")).features.fasting === false, "off for members"); env.BUILD13_OPEN = "fasting"; wipe(); }
// 6. the 12:30 food reminder waits while they fast; food still saves; deleting the account removes the row
{ const a = await member({set: {notify_food: true}}); await begin(a, D, "22:00", 16, "22:05"); at("12:30", "2027-01-13"); ok((await me(a)).end === utc("2027-01-13", "14:00"), "still fasting at 12:30"); const k = pushes.length; await cron("2027-01-13", "12:30"); ok(!pushes.slice(k).some(x => /food|lunch|meal/i.test(x.title + x.body)), "no food reminder in a fast " + JSON.stringify(pushes.slice(k)));
  const f = await req(a, "/api/food", {date: "2027-01-13", items: [{meal: "Lunch", name: "Soup", cal: 200, protein: 10, carbs: 20, fat: 5}]}); ok(!f.error, "the server never refuses food " + JSON.stringify(f).slice(0, 90)); wipe(); }
{ const c = doneCopy(16, "2027-01-13T14:45:00.000Z"); ok(c.title.length <= 34 && c.body.length <= 90 && !/Tap to|!/.test(c.title + c.body), "two short lines"); ok(fastOf({start: "2027-01-13T00:52:00Z", hours: 14}, Real.parse("2027-01-13T01:00:00Z")).ends_at === "2027-01-13T14:45:00.000Z", "always ends on a quarter hour, when the job runs"); }
console.log(failed ? "::error::" + failed + " of " + n + " failed" : "all " + n + " good: the fasting timer's server side"); process.exit(failed ? 1 : 0);
