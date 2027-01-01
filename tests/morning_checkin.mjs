// The morning check-in waits for the night (Dec 28, 2026; api/morning.mjs). Runs the real api/worker.js in this process against a
// throwaway SQLite database with a clock the test sets, and a stand-in for Apple's push server: nothing live is touched.
// Checks: when it goes (night in, short night before 7:00, late, not in by 10:00, no tracker, trains early, rest day, already done,
// app just opened, twice), what it says (as planned, eased, Free, race day), the switch, its own place in the day, Strava left out, Oura asked often.
//   node tests/morning_checkin.mjs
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
const {noneAt, nightEarly} = await import("../api/morning.mjs"), {budgetCheck} = await import("../api/member_push.mjs");
console.log = (...a) => (/^(::error|ok |all |\d+ )/.test(String(a[0])) ? quiet(...a) : log.push(a.map(String).join(" ")));
const settle = async t => { for (let i = 0; i < t.length; i++) await t[i]; }, ctx = t => ({waitUntil: p => t.push(Promise.resolve(p).catch(e => log.push("tail " + e.stack))), passThroughOnException(){}});
const at = (hm, day = D) => { clock = Real.parse(day + "T" + hm + ":20Z") + 5 * 3600e3; };   // New York, winter
const cron = async hm => { at(hm); const t = [], k = pushes.length; await W.scheduled({cron: "*/15 * * * *"}, env, ctx(t)); await settle(t); return pushes.slice(k); };
const req = async (path, body, h = {}, method = "POST") => { const t = [], k = pushes.length; const r = await W.fetch(new Request("https://hybrid-api.hybridapp.workers.dev" + path, {method, headers: {"Content-Type": "application/json", Origin: "https://app.milesetapp.com", ...h}, body: JSON.stringify(body)}), env, ctx(t)); const j = await r.json().catch(() => null); await settle(t); return {s: r.status, j, sent: pushes.slice(k)}; };
const D = "2027-01-12", back = k => HP.addDays(D, -k), sha = async t => Buffer.from(await webcrypto.subtle.digest("SHA-256", new TextEncoder().encode(t))).toString("hex");
// D is a Tuesday; the plan trains Tue, Wed, Thu, Sat, Sun and rests Mon and Fri
const prof = {name: "Alex", goal: "half", raceDate: "2027-04-18", goalSec: 6600, prDist: "10k", prSec: 3240, weekly: 20, longest: 8, days: [1, 2, 3, 5, 6], longDay: 6, lifts: 2, liftExp: "Some", weight: 172, height: 70, age: 27, sex: "m", daily: "some", built: "2026-12-14", start: "2026-12-14", pv: 4};
let k = 0; const all = [];
/** a made-up member. nights: how many of the last days have a night of 7.5 h from src */
async function member(name, {src = "garmin", nights = 8, set = {}, p = {}, acts = [], ago = 28, phone = true} = {}){
  const id = "m" + (++k), tok = String(k).padStart(64, "a"), phoneTok = String(k).padStart(64, "b"), made = back(ago) + "T12:00:00.000Z";
  db.prepare("INSERT INTO users (id, email, name, pass_hash, salt, created, terms_at, last_seen, first_plan_at) VALUES (?, ?, ?, 'x', 'x', ?, ?, ?, ?)").run(id, name.toLowerCase().replace(/\W/g, "") + "@mc.test", "Alex Test", made, made, back(1) + "T12:00:00.000Z", made);   // opened the app yesterday: someone away for a week hears nothing in the morning (tests/push_plan.mjs)
  db.prepare("INSERT INTO sessions (token_hash, user_id, created, expires) VALUES (?, ?, ?, '2028-01-01T00:00:00.000Z')").run(await sha(tok), id, made);
  db.prepare("INSERT INTO profiles (user_id, data, updated) VALUES (?, ?, ?)").run(id, JSON.stringify({...prof, ...p}), made);
  db.prepare("INSERT INTO settings (user_id, data) VALUES (?, ?)").run(id, JSON.stringify({tz: "America/New_York", ai: false, n_food: false, n_evening: false, n_recap: false, n_bed: false, n_stats: false, n_weekly: false, ...set}));
  db.prepare("INSERT INTO done (user_id, key) VALUES (?, ?)").run(id, back(ago > 5 ? 7 : 4) + "-0");   // has trained before: no "first workout" nudge in the way
  if (phone) db.prepare("INSERT INTO push_ios (token, user_id, created) VALUES (?, ?, ?)").run(phoneTok, id, made);
  if (src === "garmin") db.prepare("INSERT INTO garmin_links (user_id, garmin_user_id, access_token, refresh_token, expires_at, connected, last_push, permissions) VALUES (?, ?, 'x', 'x', '2028-01-01', ?, ?, '[]')").run(id, "g" + id, made, made);
  for (let d = 1; d <= nights; d++) night(id, back(d), 7.5, src);
  acts.forEach((a, i) => db.prepare("INSERT INTO activities (id, user_id, source, ext_id, date, type, name, mi, minutes, cal, created, start_local) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 300, ?, ?)").run(id + "a" + i, id, a.source || "garmin", id + "x" + i, a.date, a.type || "run", "Run", a.mi || 4, a.minutes || 38, made, a.date + "T" + (a.hm || "17:30")));
  const m = {id, name, tok, phoneTok, sent: () => pushes.filter(x => x.to === phoneTok)}; all.push(m); return m;
}
function night(id, date, h, src = "garmin", hrv = 60, upd = null){
  const u = upd || new Date(clock - 3600e3).toISOString();
  db.prepare("INSERT INTO health_daily (user_id, date, sleep_h, rhr, hrv, updated, source) VALUES (?, ?, ?, 52, ?, ?, ?) ON CONFLICT (user_id, date) DO UPDATE SET sleep_h = excluded.sleep_h, hrv = excluded.hrv, updated = excluded.updated").run(id, date, h, hrv, u, src);
  db.prepare("INSERT INTO health_nights (user_id, date, source, sleep_h, rhr, hrv, updated) VALUES (?, ?, ?, ?, 52, ?, ?) ON CONFLICT (user_id, date, source) DO UPDATE SET sleep_h = excluded.sleep_h, hrv = excluded.hrv, updated = excluded.updated").run(id, date, src, h, hrv, u);
}
const garmin = (m, hm, h, hrv = 60) => { at(hm); const s = {sleeps: [{userId: "g" + m.id, summaryId: "s" + m.id, calendarDate: D, durationInSeconds: Math.round(h * 3600)}]}; if (hrv) s.hrv = [{userId: "g" + m.id, summaryId: "h" + m.id, calendarDate: D, lastNightAvg: hrv}]; return req("/api/garmin/push?k=morning-test-morning-test", s); };
const wipe = () => { db.exec("DELETE FROM push_ios"); };   // earlier members leave: each part counts only its own
const plan = HP.buildPlan(prof, D), T = HP.dayOf(plan, D).sessions;
ok(T.length && !HP.dayOf(plan, "2027-01-15").sessions.length, "test plan: a workout Tuesday, rest Friday (" + T.map(s => s.title) + ")");

// 1. the pure rules
ok(noneAt([]) === "08:00" && noneAt(["2027-01-05T06:10"]) === "08:00", "no tracker, too few workouts: 8:00");
const early = [1, 3, 5, 7, 9].map(d => back(d) + "T06:10:00");
ok(noneAt(early) === "05:25", "trains at 6:10: 5:25"); ok(noneAt(early.map(x => x.replace("06:10", "05:15"))) === "05:00", "never before 5:00");
ok(noneAt(early.map(x => x.replace("06:10", "17:30"))) === "08:00", "evening workouts: 8:00");
ok(noneAt([...early.slice(0, 3), back(2) + "T18:00", back(4) + "T18:00"]) === "08:00", "mornings and evenings mixed: 8:00");
ok(nightEarly("06:00", 4.9) && !nightEarly("06:00", 5) && !nightEarly("07:00", 3) && nightEarly("06:00", null), "before 7:00 only a night of 5 h or more");
ok(budgetCheck({kind: "morning", hm: "05:00", st: {}}).ok && budgetCheck({kind: "morning", hm: "04:45", st: {}}).why === "quiet" && budgetCheck({kind: "stress", hm: "05:30", st: {}}).why === "quiet", "only the morning check-in may go between 5:00 and 7:00");
ok(budgetCheck({kind: "morning", hm: "11:45", st: {}, sent: ["day1"]}).ok && budgetCheck({kind: "evening", hm: "18:00", st: {}, sent: ["morning"]}).ok, "the morning message has its own place: it never costs the later one, or the other way round");

// 2. the night comes in
at("04:00"); const A = await member("In early");
let r = await garmin(A, "06:12", 7.8);
ok(r.s === 200 && r.sent.length === 1 && /^7h 48m of sleep\. .+ today, as planned\.$/.test(r.sent[0].body) && /, Alex · \d+$|^[^·]+ · \d+$/.test(r.sent[0].title) && r.sent[0].url === "./#recovery", "in at 6:12: sent right then: " + JSON.stringify(r.sent));
r = await garmin(A, "06:40", 8.1); ok(!r.sent.length, "the night changes later: no second message");
for (const hm of ["07:00", "08:00", "10:00", "10:15", "11:45"]) await cron(hm); ok(A.sent().length === 1, "nothing more all morning");
wipe(); at("04:00"); const B = await member("Asleep again");
r = await garmin(B, "04:05", 7); ok(!r.sent.length, "in at 4:05: held until 5:00"); ok((await cron("04:45")).length === 0 && (await cron("05:00")).length === 1, "and sent at 5:00");
wipe(); at("04:00"); const C = await member("Short early");
r = await garmin(C, "05:30", 3.5); ok(!r.sent.length && !(await cron("06:45")).length, "a 3.5 h night before 7:00 waits");
r = await garmin(C, "06:50", 4.6); ok(!r.sent.length, "still under 5 h at 6:50");
let l = await cron("07:00"); ok(l.length === 1 && /^4h 36m of sleep\. /.test(l[0].body), "read again at 7:00 with the newest night: " + JSON.stringify(l));
wipe(); at("04:00"); const E = await member("Two halves");
r = await garmin(E, "07:20", 7.2, null); ok(!r.sent.length, "sleep without its HRV yet: a moment's wait");
r = await garmin(E, "07:21", 7.2, 61); ok(r.sent.length === 1, "HRV in: sent");
at("04:00"); const E2 = await member("HRV never comes"); r = await garmin(E2, "07:50", 7.2, null); ok(!r.sent.length && (await cron("08:00")).length === 1, "HRV never comes: the next 15-minute run sends it");
wipe(); at("04:00"); const F = await member("Late");
ok(!(await cron("09:45")).length, "nothing in at 9:45: silence"); l = await cron("10:00");
ok(l.length === 1 && l[0].title === "On for today" && l[0].url === "./#checkin" && /open Garmin Connect to sync\.$|isn't in yet\.$/.test(l[0].body), "10:00, a watch but no night: one plain message: " + JSON.stringify(l));
r = await garmin(F, "10:40", 7.4); ok(!r.sent.length && !(await cron("10:45")).length, "the night lands after it: not announced again");
wipe(); at("04:00"); const G = await member("Late but fine"); r = await garmin(G, "09:40", 6.9); ok(r.sent.length === 1 && !(await cron("10:00")).length, "in at 9:40: sent then, no 10:00 message");
wipe(); at("04:00"); const H = await member("Afternoon", {set: {n_morning: true}}); db.prepare("INSERT INTO notif_log VALUES (?, 'morning', ?)").run("x", D); await cron("12:00"); r = await garmin(H, "13:00", 7); ok(!H.sent().length, "nothing after noon");
ok(db.prepare("SELECT 1 FROM notif_log WHERE user_id = ? AND kind = 'wake'").get(H.id), "but the day is still read");

// 3. no tracker
wipe(); at("04:00"); const N = await member("No tracker", {src: null, nights: 0});
ok(!(await cron("07:45")).length, "no tracker: nothing at 7:45"); l = await cron("08:00");
ok(l.length === 1 && l[0].title === "On for today" && /How did you sleep\?/.test(l[0].body) && l[0].url === "./#checkin", "8:00: " + JSON.stringify(l)); ok(!(await cron("08:15")).length && !(await cron("10:00")).length, "once");
wipe(); at("04:00"); const run = [1, 3, 5, 7, 9]; const N2 = await member("Early no tracker", {src: null, nights: 0, acts: run.map(d => ({date: back(d), hm: "06:10", source: "apple"}))});
const N3 = await member("Early on Strava only", {src: null, nights: 0, acts: run.map(d => ({date: back(d), hm: "06:10", source: "strava"}))});
l = await cron("05:30"); ok(l.length === 1 && l[0].to === N2.phoneTok, "trains at 6:10: hears at 5:30"); l = await cron("08:00"); ok(l.length === 1 && l[0].to === N3.phoneTok, "Strava's times are never used: 8:00");
wipe(); at("04:00"); const N4 = await member("Checked in", {src: null, nights: 0}); db.prepare("INSERT INTO checkins (user_id, date, sleep_h, sleep_q, soreness, energy, stress) VALUES (?, ?, 7, 4, 2, 4, 2)").run(N4.id, D); ok(!(await cron("08:00")).length, "already checked in: nothing to ask");

// 4. rest days, done, race, switch, budget
const rest = {days: [2, 3, 4, 5, 6]};   // Tuesday off
ok(!HP.dayOf(HP.buildPlan({...prof, ...rest}, D), D).sessions.length, "the rest-day plan rests on Tuesday");
wipe(); at("04:00"); await member("Rest none", {src: null, nights: 0, p: rest}); await member("Rest late", {p: rest}); const R = await member("Rest in", {p: rest});
r = await garmin(R, "07:10", 7.3); ok(r.sent.length === 1 && r.sent[0].body === "7h 18m of sleep. Yesterday's strength is open: move it or skip it." && /^Rest day/.test(r.sent[0].title) && r.sent[0].url === "./#today", "rest day after a missed workout: " + JSON.stringify(r.sent));
ok(!(await cron("08:00")).length && !(await cron("10:00")).length, "rest day with no night: silence");
wipe(); at("04:00"); const K = await member("Trained early", {acts: [{date: D, hm: "05:40", mi: T[0].mi || 5, minutes: 48}]}); T.forEach((s, i) => db.prepare("INSERT INTO done (user_id, key) VALUES (?, ?)").run(K.id, D + "-" + i));
r = await garmin(K, "07:10", 7.3); ok(r.sent.length === 1 && r.sent[0].body === "7h 18m of sleep. Today's workout is checked off." && /^Workout done, Alex/.test(r.sent[0].title), "already trained: never told to do it again: " + JSON.stringify(r.sent));
at("04:00"); const K2 = await member("Trained, no night"); T.forEach((s, i) => db.prepare("INSERT INTO done (user_id, key) VALUES (?, ?)").run(K2.id, D + "-" + i)); ok(!(await cron("10:00")).length, "already trained, no night: silence");
wipe(); at("04:00"); const Q = await member("Race", {p: {raceDate: D, start: "2026-10-05", built: "2026-10-05"}}); r = await garmin(Q, "05:10", 5.5);
ok(r.sent.length === 1 && r.sent[0].body === "5h 30m of sleep. Race day. Stick to your plan." && /^Big day/.test(r.sent[0].title), "race day: " + JSON.stringify(r.sent));
wipe(); at("04:00"); const O = await member("Off", {set: {n_morning: false}}); r = await garmin(O, "07:10", 7.3); ok(!r.sent.length && !(await cron("08:00")).length && !(await cron("10:00")).length, "switched off: nothing");
wipe(); at("04:00"); const P = await member("Full day"); for (const x of ["logged", "stress", "gquiet"]) db.prepare("INSERT INTO notif_log VALUES (?, ?, ?)").run(P.id, "p:" + x, D); r = await garmin(P, "09:10", 7.3); ok(r.sent.length === 1, "the morning message has its own place, whatever else went out");
wipe(); at("04:00"); const S = await member("Pre start", {p: {startOn: "2027-01-18"}}); r = await garmin(S, "07:10", 7.3); ok(!r.sent.length && !(await cron("10:00")).length, "before Day 1: nothing " + JSON.stringify([r.sent, S.sent()]));

// 5. a low morning: changed for everyone while the app is free, for Pro after January 1; Free is told about the easier version
const low = async (name, hm, h, hrv, pay) => { wipe(); at("04:00"); if (pay !== undefined) env.PAYWALL_FROM = "2027-01-01T05:00:00.000Z"; else delete env.PAYWALL_FROM; const m = await member(name, {ago: 5, p: {start: back(5), built: back(5)}}); if (pay) db.prepare("UPDATE users SET plan = 'founding' WHERE id = ?").run(m.id); const x = await garmin(m, hm, h, hrv); return {m, x: x.sent[0], saved: JSON.parse(db.prepare("SELECT data FROM profiles WHERE user_id = ?").get(m.id).data)}; };
let z = await low("Eased", "07:10", 4.6, 38); ok(z.x && /We eased today: .+ \(was .+\)\.|Eased to .+\.|is lighter now\./.test(z.x.body) && z.x.url === "./#today" && (z.saved.autoEz || []).some(e => e[0] === D && e[1] > 0), "low: the plan changed and it says so: " + JSON.stringify(z.x));
z = await low("Pro", "07:10", 4.6, 38, true); ok(z.x && /eased|lighter now/i.test(z.x.body) && z.x.url === "./#today", "Pro after January 1: the same: " + JSON.stringify(z.x));
z = await low("Free", "07:10", 4.6, 38, false); ok(z.x && !/eased|lighter/i.test(z.x.body) && /Easier version in the app\.$/.test(z.x.body) && z.x.url === "./#recovery" && !z.saved.autoEz, "Free after January 1: nothing changed, nothing claimed: " + JSON.stringify(z.x));
delete env.PAYWALL_FROM;
wipe(); at("04:00"); const Y = await member("Switch off adapt", {p: {autoAdj: false}}); r = await garmin(Y, "07:10", 4.6, 38); ok(r.sent.length === 1 && !/eased|as planned/i.test(r.sent[0].body), "own switch off: not changed, not claimed: " + JSON.stringify(r.sent));
// a night that grew: eased at 7:00 on a short read is never claimed after the plan went back
wipe(); at("04:00"); const V = await member("Grew"); await garmin(V, "03:30", 5.1, 38); r = await garmin(V, "05:20", 7.9, 62); ok(r.sent.length === 1 && /as planned/.test(r.sent[0].body), "the night grew before the message: the newest read counts: " + JSON.stringify(r.sent));

// 6. Apple Health
const hk = (m, hm, h, bg) => { at(hm); const end = clock - 10 * 60e3; return req("/api/healthkit/sync", {tz: "America/New_York", sleep: [{uuid: "s" + m.id + hm, start: new Date(end - h * 3600e3).toISOString(), end: new Date(end).toISOString(), value: "asleepCore"}]}, {Authorization: "Bearer " + m.tok, ...(bg ? {"X-Mileset-Background": "1"} : {})}); };
wipe(); at("04:00"); const X = await member("Apple closed app", {src: "apple"}); r = await hk(X, "07:15", 7.5, true); ok(r.s === 200 && r.sent.length === 1 && /of sleep\./.test(r.sent[0].body), "the iPhone sent the night by itself: message (" + r.s + " " + JSON.stringify(r.j && r.j.samples) + ") " + JSON.stringify(r.sent));
ok(!db.prepare("SELECT 1 FROM events WHERE kind = 'ai'").get(), "no coach note is bought for it");
wipe(); at("04:00"); const X2 = await member("Apple opened app", {src: "apple"}); r = await hk(X2, "07:15", 7.5, false); ok(r.s === 200 && !r.sent.length && !(await cron("07:30")).length && !(await cron("10:00")).length, "the member opened the app and that brought it: no message");
wipe(); at("04:00"); const X3 = await member("Shortcut", {src: "apple"}); at("07:29"); night(X3.id, D, 3, "apple", null, new Date(clock).toISOString()); ok(!(await cron("07:30")).length, "Shortcut still sending pieces: wait"); night(X3.id, D, 7.4, "apple", 60, new Date(clock).toISOString()); l = await cron("07:45"); ok(l.length === 1 && /^7h 24m/.test(l[0].body), "the whole night, one run later: " + JSON.stringify(l));
wipe(); at("04:00"); const X4 = await member("Apple late", {src: "apple"}); l = await cron("10:00"); ok(l.length === 1 && /Last night's sleep isn't in yet\.$/.test(l[0].body), "Apple Health, not in: no other app is named: " + JSON.stringify(l));

// 7. Oura asked every run in the morning until the night is in
wipe(); at("04:00"); const Z = await member("Oura", {src: "oura"}); db.prepare("INSERT INTO device_links (user_id, provider, access_token, refresh_token, expires_at, connected, last_sync, last_try, status) VALUES (?, 'oura', 'x', 'x', 9999999999, ?, ?, ?, 'ok')").run(Z.id, back(30), back(1), new Date(clock).toISOString());
const seen = async hm => { asked.length = 0; await cron(hm); return asked.length > 0; };
ok(!(await seen("04:15")) && await seen("06:15") && await seen("06:30") && await seen("06:45"), "Oura: every run from 5:00 while the night is missing"); night(Z.id, D, 7.2, "oura"); await seen("07:00"); ok(!(await seen("07:15")), "night in: back to every 2 hours"); ok(Z.sent().length === 1, "and its message went once");
db.prepare("DELETE FROM health_nights WHERE user_id = ? AND date = ?").run(Z.id, D); await seen("12:30"); ok(!(await seen("12:45")), "after noon: every 2 hours");

// 7b. a Garmin by day and a WHOOP or Oura at night (Dec 30): the Garmin day has no sleep of its own, and the other tracker's night counts
wipe(); at("04:00"); const TW = await member("Two trackers", {src: "whoop"});
const split = (d, h) => { db.prepare("INSERT INTO health_nights (user_id, date, source, sleep_h, rhr, hrv, updated) VALUES (?, ?, 'whoop', ?, 57, 60, ?) ON CONFLICT DO UPDATE SET sleep_h = excluded.sleep_h").run(TW.id, d, h, new Date(clock - 3600e3).toISOString());
  db.prepare("INSERT INTO health_daily (user_id, date, sleep_h, rhr, hrv, steps, updated, source) VALUES (?, ?, NULL, 50, NULL, 4000, ?, 'garmin') ON CONFLICT (user_id, date) DO UPDATE SET sleep_h = NULL, hrv = NULL, rhr = 50, steps = 4000, source = 'garmin'").run(TW.id, d, new Date(clock).toISOString()); };
for (let d = 1; d <= 8; d++) split(back(d), 7.5); at("07:20"); split(D, 7.8);
r = await cron("07:30"); ok(r.length === 1 && /7h 48m of sleep/.test(r[0].body), "Garmin by day, WHOOP at night: the WHOOP night is the message: " + JSON.stringify(r)); ok(!(await cron("10:00")).length, "and only that one");
const two = await (await W.fetch(new Request("https://hybrid-api.hybridapp.workers.dev/api/me", {headers: {Authorization: "Bearer " + TW.tok}}), env, ctx([]))).json(), day = (two.health || []).find(x => x.date === D) || {};
ok(day.sleep_h === 7.8 && day.sleep_src === "whoop" && day.rhr === 57 && day.steps === 4000, "the app shows it too, marked WHOOP, with the Garmin steps: " + JSON.stringify(day));

// 8. many members cost one read each run, not one each
wipe(); at("04:00"); for (let i = 0; i < 60; i++) await member("Crowd" + i, {src: "apple"}); await cron("08:15"); trips = 0; await cron("08:30"); const t60 = trips; for (let i = 0; i < 60; i++) await member("More" + i, {src: "apple"}); await cron("08:45"); trips = 0; await cron("09:00"); ok(trips - t60 <= 60, "60 more members waiting: at most one more question each (" + t60 + " -> " + trips + ")");
for (const p of pushes) ok(p.title.length <= 34 && p.body.length <= 90 && !/undefined|NaN|\.\./.test(p.title + p.body), "fits and reads well: " + JSON.stringify(p));
const bad = log.filter(x => /cron user|tail |Error/.test(x)); ok(!bad.length, "no errors: " + bad.slice(0, 3).join(" | "));
ok(!db.prepare("SELECT 1 FROM events WHERE kind = 'cron_user' AND ok = 0").get(), "the job logged no member failures");
if (process.env.SHOW) [...new Set(pushes.map(p => p.title + " / " + p.body + "  " + p.url))].forEach(x => quiet(x));
console.log(failed ? failed + " failed" : "all passed (" + n + ")"); process.exit(failed ? 1 : 0);
