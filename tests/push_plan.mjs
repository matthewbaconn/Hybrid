// The notification plan (Jan 1, 2027; Boss: "no overlapping", "nothing ever annoying", and yes to the plan): plays out whole days with the
// real api/worker.js in this process, a throwaway SQLite database, a clock the test sets and a stand-in for Apple's push server.
// Checks: one morning message and one more a day, what wins the second place, the week so far and new bests under a workout, two notes a
// day, food only for people who log it, bedtime only before a big day, Sunday's recap in numbers, an away member, "Pick up from here"
// (and its switch), a broken watch, and that no number ever comes from Strava.
//   node tests/push_plan.mjs        V=1 prints every check, D=1 prints each day's notifications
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
const {runBest, liftBest, weekSoFar} = await import("../api/push_week.mjs");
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
async function member(name, {src = "garmin", nights = 8, set = {}, p = {}, acts = [], ago = 28, phone = true, seen = ""} = {}){
  const id = "m" + (++k), tok = String(k).padStart(64, "a"), phoneTok = String(k).padStart(64, "b"), made = back(ago) + "T12:00:00.000Z";
  db.prepare("INSERT INTO users (id, email, name, pass_hash, salt, created, terms_at, last_seen, first_plan_at) VALUES (?, ?, ?, 'x', 'x', ?, ?, ?, ?)").run(id, name.toLowerCase().replace(/\W/g, "") + "@mc.test", "Alex Test", made, made, seen || back(1) + "T12:00:00.000Z", made);
  db.prepare("INSERT INTO sessions (token_hash, user_id, created, expires) VALUES (?, ?, ?, '2028-01-01T00:00:00.000Z')").run(await sha(tok), id, made);
  db.prepare("INSERT INTO profiles (user_id, data, updated) VALUES (?, ?, ?)").run(id, JSON.stringify({...prof, ...p}), made);
  db.prepare("INSERT INTO settings (user_id, data) VALUES (?, ?)").run(id, JSON.stringify({tz: "America/New_York", ai: false, ...set}));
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


const day = async (d, from = 5, to = 22) => { const out = []; for (let h = from; h < to; h++) for (const q of ["00", "15", "30", "45"]){ at(String(h).padStart(2, "0") + ":" + q, d); const t = [], k = pushes.length; await W.scheduled({cron: "*/15 * * * *"}, env, ctx(t)); await settle(t); pushes.slice(k).forEach(x => out.push({...x, hm: h + ":" + q})); } return out; };
const isMorning = x => /^morning|recovery$|checkin$/.test(x.url) && +x.hm.split(":")[0] < 12 || / · \d+$/.test(x.title);
const show = (w, d, l) => { if (process.env.D) quiet(w + " " + d + "  " + (l.map(x => x.hm + "  " + x.title + " | " + x.body).join("\n" + " ".repeat(w.length + 12)) || "-")); };
const titles = d => HP.dayOf(plan, d).sessions.map(s => s.title), tick1 = (m, d) => HP.dayOf(plan, d).sessions.forEach((s, i) => db.prepare("INSERT OR IGNORE INTO done (user_id, key) VALUES (?, ?)").run(m.id, d + "-" + i));
const eat = (m, d) => db.prepare("INSERT INTO food (id, user_id, date, meal, name, cal, created) VALUES (?, ?, ?, 'Lunch', 'x', 500, ?)").run("f" + m.id + d + Math.random(), m.id, d, d + "T18:00:00.000Z");
const days = Array.from({length: 7}, (_, i) => HP.addDays(D, i));   // Tuesday to Monday

// 1. a week of someone who sleeps with a watch, trains every other workout and logs food now and then
{ at("04:00"); const m = await member("Casey Week", {nights: 8}); eat(m, back(2)); let n = 0, all = []; const seen = new Set();
  for (const d of days){ at("06:30", d); night(m.id, d, 7.1); db.prepare("UPDATE garmin_links SET last_push = ? WHERE user_id = ?").run(d + "T11:00:00.000Z", m.id); db.prepare("UPDATE users SET last_seen = ? WHERE id = ?").run(d + "T11:00:00.000Z", m.id); const ss = titles(d), did = ss.length && n++ % 2 === 0; if (did) tick1(m, d);
    const l = (await day(d)).filter(x => x.to === m.phoneTok); show("week", d, l); all.push({d, l, did, ss}); }
  ok(all.every(x => x.l.length <= 2 && x.l.filter(isMorning).length <= 1), "never more than the morning message and one more: " + all.map(x => x.l.length));
  ok(all.every(x => x.l.filter(isMorning).length === 1), "a morning message every day the night came in");
  const sun = all.find(x => HP.dow(x.d) === 6), ev = all.filter(x => HP.dow(x.d) !== 6 && x.ss.length && !x.did);
  ok(/^(Week · |Every workout done)/.test(sun.l[sun.l.length - 1].title) && sun.l[sun.l.length - 1].hm === "18:00" && /Next up: /.test(sun.l[sun.l.length - 1].body), "Sunday: the recap, always: " + JSON.stringify(sun.l));
  ok(ev.length && ev.every(x => x.l.some(y => y.hm === "18:00" && /open/.test(y.title) && /move (it|them) to another day/.test(y.body))), "an open workout: 6 PM names it and offers another day");
  ok(!all.filter(x => x.did || !x.ss.length).some(x => x.l.some(y => /still open|open today/.test(y.title))), "nothing to chase on a rest day or once it's done");
  ok(!all.some(x => HP.dow(x.d) === 0 && x.l.some(y => /Last week/.test(y.title))) && !all.some(x => x.l.some(y => /^Training up/.test(y.title))), "no Monday recap and no message of its own for a statistic");
  const food = all.flatMap(x => x.l.filter(y => /cal$/.test(y.title)).map(y => ({...y, ...x}))); ok(food.length && food.every(x => x.hm === "12:30" && (x.did || !x.ss.length) && /Nothing logged yet\.$/.test(x.body)), "food: today's target, on a rest day or after the workout: " + JSON.stringify(food.map(x => [x.title, x.body])));
  const bed = all.flatMap(x => x.l.filter(y => /tomorrow/.test(y.title)).map(y => x.d)); ok(bed.every(d => HP.dayOf(plan, HP.addDays(d, 1)).sessions.some(s => HP.isHard(s))) && bed.length <= 2, "bedtime: only before a long run or a hard workout, twice a week at most: " + bed);
}
wipe();

// 2. someone who never trains, still opens the app, never logged food
{ at("04:00", D); const m = await member("Idle", {nights: 0, src: "none"}), all = []; for (let i = 0; i < 21; i++){ const d = HP.addDays(D, i); db.prepare("UPDATE users SET last_seen = ? WHERE id = ?").run(d + "T11:00:00.000Z", m.id); const l = (await day(d, 7)).filter(x => x.to === m.phoneTok); show("idle", d, l); all.push(...l.map(x => ({...x, d}))); }
  const ev = all.filter(x => /open/.test(x.title)), snap = all.filter(x => x.title === "Snap your lunch");
  ok(ev.length === 2, "two evening reminders that changed nothing, then it rests: " + ev.map(x => x.d));
  ok(snap.length === 2 && HP.daysBetween(snap[0].d, snap[1].d) >= 7, "never logged food: asked twice, a week apart, never again: " + snap.map(x => x.d));
  tick1(m, HP.addDays(D, 21)); const d22 = HP.addDays(D, 22), l = await day(d22, 17, 19); ok(!titles(d22).length || l.some(x => /open/.test(x.title)), "trained again: the reminder is back");
}
wipe();

// 3. a logger who stops: three messages, then quiet until they log again
{ at("04:00", D); const m = await member("Food", {nights: 0, src: "none", set: {n_morning: false, n_evening: false, n_recap: false, n_bed: false}}); eat(m, back(1)); let l = [];
  for (let i = 0; i < 9; i++){ const d = HP.addDays(D, i); tick1(m, d); l.push(...(await day(d, 12, 13)).map(x => ({...x, d}))); } show("food", "", l);
  ok(l.length === 3, "three that changed nothing, then none: " + l.map(x => x.d)); const d9 = HP.addDays(D, 9); eat(m, d9); tick1(m, HP.addDays(D, 10)); ok(!(await day(d9, 12, 13)).length && (await day(HP.addDays(D, 10), 12, 13)).length === 1, "logged again: nothing that day, back the next");
}
wipe();

// 4. a workout comes in: the week so far, a new best, two notes a day, nothing from Strava
const garminRun = (m, d, hm, mi, min, k, type = "RUNNING") => { at(hm, d); return req("/api/garmin/push?k=morning-test-morning-test", {activities: [{userId: "g" + m.id, summaryId: "run" + m.id + k, activityId: k, activityType: type, activityName: "Run", startTimeInSeconds: Math.floor((clock - min * 60e3 - 9 * 60e3) / 1000), startTimeOffsetInSeconds: -5 * 3600, durationInSeconds: min * 60, distanceInMeters: mi * 1609.344}]}); };
const notes = m => m.sent().filter(x => /recap=/.test(x.url));
{ at("04:00", D); const old = [40, 33, 26, 19].map((n, i) => ({date: back(n), mi: 3.12, minutes: 29 - (i === 3 ? 1 : 0)}));
  const m = await member("Runs", {nights: 0, ago: 60, acts: [...old, {date: back(1), mi: 4, minutes: 38}]});
  await garminRun(m, D, "08:00", 3.12, 25, 1); let p = notes(m); show("note", D, p.map(x => ({...x, hm: ""})));
  ok(p.length === 1 && /^Your fastest 5K on Mileset\. 7\.1 of [\d.]+ mi this week\./.test(p[0].body) && /@8:01\/mi$/.test(p[0].title), "a faster 5K and the week so far: " + JSON.stringify(p[0]));
  await garminRun(m, D, "12:00", 2, 20, 2); await garminRun(m, D, "15:00", 2, 20, 3); p = notes(m); ok(p.length === 2 && !/fastest|longest/.test(p[1].body), "the third workout of a day waits in the app: " + p.length);
  await garminRun(m, HP.addDays(D, 1), "08:00", 9, 88, 4); p = notes(m); ok(p.length === 3 && /^Your longest run on Mileset\./.test(p[2].body), "the longest run: " + JSON.stringify(p[2]));
  const s = await member("Strava too", {nights: 0, ago: 60, acts: [...old, {date: back(1), mi: 4, minutes: 38, source: "strava"}]}); await garminRun(s, D, "08:00", 3.12, 25, 9); p = notes(s);
  ok(p.length === 1 && !/this week/.test(p[0].body), "a Strava workout in the week: no week numbers at all: " + JSON.stringify(p[0]));
  const q = await member("Strava linked", {nights: 0, ago: 60, acts: old}); db.prepare("INSERT INTO strava_links (user_id, athlete_id, access_token, refresh_token, expires_at) VALUES (?, 7, 'x', 'x', 9999999999)").run(q.id); await garminRun(q, D, "08:00", 3.12, 25, 11); p = notes(q);
  ok(p.length === 1 && !/fastest|longest/.test(p[0].body), "Strava linked: part of their history isn't ours, so no best is claimed: " + JSON.stringify(p[0]));
}
const R = (date, mi, minutes, x) => ({id: date + mi, date, type: "run", mi, minutes, source: "garmin", ...x});
ok(!runBest({act: R(D, 3.11, 28), runs: [R(back(9), 3.11, 28)]}) && !runBest({act: R(D, 3.11, 27), runs: [R(back(9), 3.11, 28)]}) && runBest({act: R(D, 3.11, 26), runs: [R(back(9), 3.11, 28)]}), "whole minutes only: a best has to be clear of the rounding");
ok(!runBest({act: R(D, 3.11, 20), runs: []}) && !runBest({act: R(D, 3.11, 20, {sport: "TREADMILL_RUNNING"}), runs: [R(back(9), 3.11, 28)]}) && !runBest({act: R(D, 3.11, 20), runs: [R(back(9), 6, 60)]}), "a first 5K, a treadmill or another distance is no record");
ok(!runBest({act: R(D, 9, 90), runs: [R(back(9), 5, 50), R(back(8), 5, 50)]}) && runBest({act: R(D, 26.3, 240), runs: [R(back(30), 26.25, 260)]}) === "Your fastest marathon on Mileset.", "longest needs three earlier runs; a marathon is a marathon");
ok(liftBest({rows: [{ex: "Bench Press", weight: 185}, {ex: "Row", weight: 95}], before: [{ex: "bench press", top: 180}]}) === "Your heaviest bench Press on Mileset." || liftBest({rows: [{ex: "Bench press", weight: 185}], before: [{ex: "bench press", top: 180}]}) === "Your heaviest bench press on Mileset.", "heaviest lift, said like a person would");
ok(!liftBest({rows: [{ex: "Row", weight: 95}], before: []}) && !liftBest({rows: [{ex: "Row", weight: 95}], before: [{ex: "row", top: 95}]}), "a first log or the same weight is no record");
ok(weekSoFar({plan, acts: [R(HP.addDays(HP.mondayOf(D), -1), 6, 60)], doneKeys: new Set(), act: R(HP.addDays(HP.mondayOf(D), -1), 6, 60), today: D}) === "", "last week's run read this week: no week numbers");
wipe();

// 5. away for a week: only Sunday's, until they're back. "Pick up from here" once, and only with its switch on
{ const gone = {date: back(7), mi: 4, minutes: 38}; at("04:00", D); const m = await member("Away", {nights: 0, ago: 40, seen: back(7) + "T20:00:00.000Z", acts: [gone]}); let l = [];
  db.prepare("DELETE FROM done WHERE user_id = ?").run(m.id);
  for (let i = 1; i < 8; i++) l.push(...(await day(HP.addDays(D, i), 7)).map(x => ({...x, d: HP.addDays(D, i)}))); show("away", "", l);
  ok(l.length === 1 && HP.dow(l[0].d) === 6, "a week away: Sunday's recap and nothing else: " + JSON.stringify(l.map(x => [x.d, x.title])));
  env.PICKUP_PUSH = "1"; at("04:00", D); wipe(); const p = await member("Pick up", {nights: 0, ago: 40, seen: back(8) + "T20:00:00.000Z", acts: [gone]}); db.prepare("DELETE FROM done WHERE user_id = ?").run(p.id); l = [];
  for (let i = 0; i < 5; i++) l.push(...(await day(HP.addDays(D, i), 7)).map(x => ({...x, d: HP.addDays(D, i)}))); show("pickup", "", l);
  const k = l.filter(x => x.title === "Pick up from here"); ok(k.length === 1 && k[0].hm === "12:30" && /First up: .+\.$/.test(k[0].body) && k[0].url === "./#today" && l.length === 1, "switched on: once: " + JSON.stringify(l)); delete env.PICKUP_PUSH;
}
wipe();

// 6. a watch that broke: its own message goes before the evening reminder, and the morning one doesn't ask for the same thing
{ at("04:00", D); const m = await member("Quiet watch", {nights: 0}); for (let d = 3; d <= 6; d++) night(m.id, back(d), 7.5); db.prepare("UPDATE garmin_links SET last_push = ? WHERE user_id = ?").run(back(4) + "T12:00:00.000Z", m.id);
  db.exec("DELETE FROM notif_log WHERE kind = 'syncwatch'");   // that check runs once a day, and it already ran on this date above
  const l = await day(D); show("watch", D, l); ok(l.length === 2 && !/Garmin Connect/.test(l[0].body) && l[1].title === "Garmin stopped syncing", "the morning message, then the watch: " + JSON.stringify(l.map(x => [x.hm, x.title, x.body])));
}
wipe();

// 7. an email from us that day: food and bedtime skip it, the workout reminder doesn't
{ at("04:00", D); const m = await member("Mailed", {nights: 0, src: "none", set: {n_morning: false}}), rest = days.find(d => !titles(d).length); eat(m, HP.addDays(rest, -1)); db.prepare("INSERT INTO lifecycle_mail (user_id, kind, sent_at, via) VALUES (?, 'x', ?, 'mail')").run(m.id, rest + "T14:00:00.000Z");
  const l = await day(rest, 12, 13); ok(!l.length, "food skips an email day: " + JSON.stringify(l)); }
wipe();

console.log(failed ? failed + " failed" : "all passed (" + n + ")"); process.exit(failed ? 1 : 0);
