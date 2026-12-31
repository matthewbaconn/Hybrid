// Who is active today (Dec 30): api/active_today.mjs against the real migrations in memory, under a chosen clock. No live
// data, made-up people. Checks: "today" is the Eastern day (evenings, clock-change days); opened, trained and food each
// count once; Strava, the owner, reviewers and robots never count; yesterday is read at the same time of day, not its
// final number; totals only are stored; finished days shrink to one row. tests/hq_state.mjs runs this file too.
//   node tests/hq_active.mjs
import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { etDay, activeCounts, activeState, activeMembers, saveActive } from "../api/active_today.mjs";

let failed = 0; const ok = (c, m) => { console.log((c ? "ok " : "::error::") + m); if (!c) failed++; };
const db = new DatabaseSync(":memory:"), M = new URL("../api/migrations/", import.meta.url);
db.exec("PRAGMA foreign_keys = OFF");
for (const f of readdirSync(M).filter(f => f.endsWith(".sql")).sort()) db.exec(readFileSync(new URL(f, M), "utf8"));
const wrap = q => { let v = []; const run = k => db.prepare(q)[k](...v);
  const o = {bind: (...a) => { v = a; return o; }, first: async () => run("get") || null, all: async () => ({results: run("all")}), run: async () => run("run")}; return o; };
const env = {DB: {prepare: wrap, batch: async L => { for (const s of L) await s.run(); }}};
const REAL = a => `${a}email NOT LIKE '%@example.com' AND ${a}id NOT IN (SELECT user_id FROM not_members)`;
const ex = s => db.exec(s), at = s => Date.parse(s);

// the Eastern day
const D = (s, day, start) => { const d = etDay(at(s)); ok(d.day === day && d.start === start, s + " is " + d.day + " Eastern, which began " + d.start); };
D("2027-01-14T02:30:00Z", "2027-01-13", "2027-01-13T05:00:00.000Z"); D("2027-01-14T05:00:20Z", "2027-01-14", "2027-01-14T05:00:00.000Z"); D("2027-07-02T03:59:00Z", "2027-07-01", "2027-07-01T04:00:00.000Z");
D("2027-03-14T18:00:00Z", "2027-03-14", "2027-03-14T05:00:00.000Z"); D("2027-11-07T20:00:00Z", "2027-11-07", "2027-11-07T04:00:00.000Z");   // the two clock-change days
ok(etDay(at("2027-12-31T20:00:00Z")).next === "2028-01-01", "the day after New Year's Eve is January 1");

// people: at 9:30 PM Eastern on Jan 13 it is already Jan 14 in UTC
const NOW = at("2027-01-14T02:30:00Z"), T = "2027-01-13", Y = "2027-01-12";
const U = (id, seen, o = {}) => ex(`INSERT INTO users (id, email, name, pass_hash, salt, created, last_seen) VALUES ('${id}', '${o.email || id + "@people.test"}', '${id}', 'x', 'x', '${o.created || "2027-01-02T12:00:00.000Z"}', ${seen ? `'${seen}'` : "NULL"})`);
U("opener", "2027-01-13T14:00:00.000Z"); U("lifter", "2027-01-14T01:00:00.000Z"); U("eater", "2027-01-13T17:00:00.000Z"); U("watch", "2027-01-10T14:00:00.000Z");
U("late", "2027-01-13T04:59:00.000Z"); U("strava", null); U("never", null); U("evening", "2027-01-14T02:10:00.000Z", {created: "2027-01-14T02:00:00.000Z"});
U("fresh", null, {created: "2027-01-13T20:00:00.000Z"}); U("owner", "2027-01-14T02:00:00.000Z"); U("robot", "2027-01-14T02:00:00.000Z", {email: "robot@example.com"}); ex("INSERT OR IGNORE INTO not_members (user_id, why, created) VALUES ('owner', 'owner', '2027-01-01')");
const act = (id, u, src, day, type) => ex(`INSERT INTO activities (id, user_id, source, ext_id, date, type, name, created) VALUES ('${id}', '${u}', '${src}', '${id}', '${day}', '${type}', 'x', '${day}T12:00:00.000Z')`);
act("a1", "watch", "garmin", T, "run"); act("a2", "strava", "strava", T, "run"); act("a3", "late", "garmin", Y, "run"); act("a4", "lifter", "whoop", T, "bike"); act("a5", "owner", "garmin", T, "run");
ex(`INSERT INTO done (user_id, key) VALUES ('strava', '${T}-0'), ('evening', '${T}-0'), ('late', '${Y}-1'), ('late', '2027-01-14-0');
  INSERT INTO done_auto (user_id, key, act_id, created, src) VALUES ('strava', '${T}-0', 'a2', '${T}', 'strava');
  INSERT INTO lift_logs (user_id, date, ex, weight, hit, updated) VALUES ('lifter', '${T}', 'squat', 100, 1, 'x'), ('lifter', '${T}', 'row', 80, 1, 'x');
  INSERT INTO checkins (user_id, date, sleep_h, sleep_q, soreness, energy, stress) VALUES ('opener', '${T}', 7, 3, 3, 3, 3);
  INSERT INTO ai_usage (user_id, day, count) VALUES ('eater', 'ask:${T}', 2), ('eater', '${T}', 5), ('opener', 'coach:${T}', 1), ('opener', 'ask:${Y}', 1);`);
for (const [i, u, day] of [[1, "eater", T], [2, "eater", T], [3, "lifter", T], [4, "late", Y], [5, "owner", T]]) ex(`INSERT INTO food (id, user_id, date, meal, name, created) VALUES ('f${i}', '${u}', '${day}', 'Lunch', 'Rice', 'x')`);

const c = await activeCounts(env, REAL, NOW), want = {day: T, hm: "21:30", members: 9, active: 6, opened: 5, trained: 3, food: 2, foods: 3, checkin: 1, coach: 1, joined: 2, synced_only: 1, opened_7d: 7, opened_30d: 9};
for (const [k, v] of Object.entries(want)) ok(c[k] === v, k + ": " + c[k] + (c[k] === v ? "" : ", expected " + v));
const L = await activeMembers(env, REAL, NOW), by = Object.fromEntries(L.members.map(m => [m.id, m]));
ok(L.members.length === c.active && L.members.map(m => m.id).join() === "evening,lifter,fresh,eater,opener,watch", "the list has exactly the people counted, newest visit first: " + L.members.map(m => m.id));
ok(by.watch.at === null && by.watch.kinds.join() === "run" && by.lifter.kinds.join() === "bike,lift" && by.eater.foods === 2 && by.eater.asked === 2 && by.evening.joined && by.evening.trained && !by.evening.kinds.length, "each person shows what they did, and a watch-only workout has no visit time");
ok(!/a4|whoop|squat|Rice|garmin/.test(JSON.stringify(L)), "no workout, lift or food details in the list");

// yesterday, up to the same time
let s = await activeState(env, REAL, NOW);
ok(s.yesterday === null && !s.days.length && s.active === 6, "before anything is kept there is no yesterday, and no made-up 0");
ex(`INSERT INTO active_slots (day, hm, active, opened, trained, food) VALUES ('${Y}', '09:00', 1, 1, 0, 0), ('${Y}', '21:15', 6, 5, 2, 1), ('${Y}', '21:45', 7, 6, 3, 1), ('${Y}', '23:45', 9, 8, 4, 2), ('2027-01-11', '23:45', 4, 4, 1, 1), ('2027-01-10', '13:00', 2, 2, 1, 0);`);
s = await activeState(env, REAL, NOW);
ok(s.yesterday.hm === "21:15" && s.yesterday.active === 6, "at 9:30 PM yesterday is its 9:15 PM count, not its final 9");
ok(JSON.stringify(s.days) === `[["2027-01-11",4,1,1],["${Y}",9,4,2]]`, "past days use their last count, and a day the job missed the end of is left out: " + JSON.stringify(s.days));
ok((await activeState(env, REAL, at("2027-01-13T17:00:00Z"))).yesterday === null, "a gap of over an hour yesterday shows no comparison instead of an old number");
ok((await activeState(env, REAL, at("2027-01-13T05:10:00Z"))).yesterday === null, "just after midnight, with no count yet that early yesterday: no comparison");
await saveActive(env, REAL, NOW); await saveActive(env, REAL, NOW + 9e5);
ok(db.prepare("SELECT COUNT(*) AS n FROM active_slots WHERE day = ?").get(T).n === 2 && db.prepare("SELECT active FROM active_slots WHERE day = ? AND hm = '21:30'").get(T).active === 6, "the 15-minute job keeps a row each time");
ok(db.prepare("SELECT COUNT(*) AS n FROM active_slots WHERE day = ?").get(Y).n === 4, "yesterday's rows all stay while they are being compared with");
await saveActive(env, REAL, NOW + 864e5);
ok(db.prepare("SELECT group_concat(hm) AS h FROM active_slots WHERE day = ?").get(Y).h === "23:45", "two days on, only the day's last count is left");
await saveActive(env, REAL, NOW + 70 * 864e5); ok(!db.prepare("SELECT COUNT(*) AS n FROM active_slots WHERE day < '2027-01-20'").get().n, "nothing is kept past 60 days");
ok(db.prepare("SELECT group_concat(name) AS c FROM pragma_table_info('active_slots')").get().c === "day,hm,active,opened,trained,food", "the table holds totals only, nobody's id");
ex("DROP TABLE active_slots"); s = await activeState(env, REAL, NOW); ok(s.active === 6 && s.yesterday === null, "before the migration runs, today still shows");
console.log(failed ? failed + " failed" : "all passed"); process.exit(failed ? 1 : 0);
