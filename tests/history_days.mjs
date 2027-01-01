// Pro promises the last 120 days (Dec 31, 2026). Workouts, weight and lifts kept that; food, check-ins and nights stopped at 60, and so did
// a workout's notes, laps and route. Free is 30 days for all of it. The real server code on an in-memory database, made-up people, no network.
//   node tests/history_days.mjs          BIG=1 also prints how much a heavy year of logging weighs
import assert from "node:assert/strict"; import fs from "node:fs"; import { DatabaseSync } from "node:sqlite"; import worker from "../api/worker.js";
const raw = new DatabaseSync(":memory:"), dir = new URL("../api/migrations/", import.meta.url);
const stmt = (sql, p = []) => ({bind: (...a) => stmt(sql, a), first: async col => { const r = raw.prepare(sql).get(...p); return !r ? null : col ? r[col] : r; }, all: async () => ({results: raw.prepare(sql).all(...p), success: true}),
  run: async () => { if (/^\s*(SELECT|WITH|PRAGMA)\b/i.test(sql) || /\bRETURNING\b/i.test(sql)) return {results: raw.prepare(sql).all(...p), success: true, meta: {changes: 0}}; const i = raw.prepare(sql).run(...p); return {success: true, results: [], meta: {changes: Number(i.changes)}}; }});
const DB = {prepare: s => stmt(s), exec: async s => raw.exec(s), batch: async l => { const o = []; for (const s of l) o.push(await s.run()); return o; }};
for (const f of fs.readdirSync(dir).filter(x => x.endsWith(".sql")).sort()) raw.exec(fs.readFileSync(new URL(f, dir), "utf8"));
const env = {DB, OWNER_EMAIL: "owner@days.test", PAYWALL_ENABLED: "1", BUILD13_OPEN: "depth", APP_URL: "https://app.milesetapp.com", OUTBOX_URL: "http://127.0.0.1:1/none"};
const call = async (method, path, tok, body) => { const r = await worker.fetch(new Request("https://hybrid-api.hybridapp.workers.dev" + path, {method, headers: {Origin: "https://app.milesetapp.com", ...(tok ? {Authorization: "Bearer " + tok} : {}), ...(body ? {"Content-Type": "application/json"} : {})}, body: body && JSON.stringify(body)}), env, {waitUntil(p){ Promise.resolve(p).catch(() => {}); }});
  const t = await r.text(); return {s: r.status, n: t.length, j: JSON.parse(t)}; };
const day = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10), DAYS = [0, 10, 29, 45, 61, 90, 119, 122, 200];
const put = (id, d, i) => {
  raw.prepare("INSERT INTO food (id, user_id, date, meal, name, cal, protein, carbs, fat, created) VALUES (?, ?, ?, 'Lunch', 'Chicken burrito bowl', 700, 40, 80, 20, ?)").run(id + "f" + d + "_" + i, id, day(d), day(d));
  if (i) return;
  raw.prepare("INSERT INTO checkins (user_id, date, sleep_h, sleep_q, soreness, energy, stress) VALUES (?, ?, 7, 4, 2, 4, 2)").run(id, day(d));
  raw.prepare("INSERT INTO health_daily (user_id, date, sleep_h, rhr, hrv, sleep_score, updated, source) VALUES (?, ?, 7.2, 52, 55, 80, ?, 'garmin')").run(id, day(d), day(d));
  raw.prepare("INSERT INTO weights (user_id, date, lb) VALUES (?, ?, 170)").run(id, day(d));
  raw.prepare("INSERT INTO activities (id, user_id, source, ext_id, date, type, name, mi, minutes, laps, created) VALUES (?, ?, 'garmin', ?, ?, 'run', 'Run', 5, 45, '[[1,500,140]]', ?)").run(id + "a" + d, id, id + "a" + d, day(d), day(d));
  raw.prepare("INSERT INTO reviews (activity_id, user_id, date, data, created) VALUES (?, ?, ?, '{\"rpe\":6}', ?)").run(id + "a" + d, id, day(d), day(d)); };
const join = async (who, created, sql) => { const r = await call("POST", "/api/signup", null, {email: who + "@days.test", password: "Password123!", name: who, agree: true}); assert.equal(r.s, 200, JSON.stringify(r.j));
  raw.prepare("UPDATE users SET created = ? WHERE id = ?").run(created, r.j.user.id); if (sql) raw.prepare("UPDATE users SET " + sql + " WHERE id = ?").run(r.j.user.id); return {id: r.j.user.id, tok: r.j.token}; };
await join("owner", "2026-11-01T00:00:00.000Z");
const JAN = "2027-01-02T00:00:00.000Z", who = {free: [await join("free", JAN), 30], paid: [await join("paid", JAN, "plan = 'paid', source = 'apple', expires_at = '2099-01-01T00:00:00.000Z'"), 120], founding: [await join("founding", "2026-11-20T00:00:00.000Z"), 120]};
const other = await join("other", JAN); put(other.id, 5, 0);
for (const [m] of Object.values(who)) for (const d of DAYS) put(m.id, d, 0);
const dates = l => [...new Set(l.map(x => x.date))].sort(), total = () => ["food", "checkins", "health_daily", "weights", "activities"].map(t => raw.prepare("SELECT COUNT(*) n FROM " + t).get().n).join(), before = total();
for (const [name, [m, max]] of Object.entries(who)){
  const {s, j} = await call("GET", "/api/me", m.tok); assert.equal(s, 200); const want = DAYS.filter(d => d <= max).map(day).sort();
  for (const k of ["food", "checkins", "health", "weights", "activities"]) assert.deepEqual(dates(j[k]), want, name + " " + k + ": exactly the last " + max + " days");
  assert.equal(Object.keys(j.reviews).length, want.length, name + ": every workout shown has its notes"); assert.ok(j.activities.every(a => a.laps), name + ": and its laps");
  assert.ok(!JSON.stringify(j).includes(other.id), name + ": nobody else's rows"); console.log("ok " + name + ": " + max + " days of everything");
  assert.deepEqual((await call("GET", "/api/nights", m.tok)).j, {nights: []}, name + ": no older nights left to ask for");
}
// Free, then Pro: what was logged while on Free is all still there
raw.prepare("UPDATE users SET plan = 'paid', source = 'apple', expires_at = '2099-01-01T00:00:00.000Z' WHERE id = ?").run(who.free[0].id);
assert.equal(dates((await call("GET", "/api/me", who.free[0].tok)).j.food).length, DAYS.filter(d => d <= 120).length, "a Free member who upgrades sees all 120 days at once"); console.log("ok upgrading opens the older days that were kept");
assert.equal(total(), before, "reading writes and deletes nothing");
if (process.env.BIG){ const h = await join("heavy", JAN, "plan = 'paid', source = 'apple', expires_at = '2099-01-01T00:00:00.000Z'"); for (let d = 0; d < 130; d++) for (let i = 0; i < 6; i++) put(h.id, d, i);
  const t = []; let n; for (let i = 0; i < 9; i++){ const a = performance.now(); n = (await call("GET", "/api/me", h.tok)).n; t.push(performance.now() - a); } console.log("heavy member, 6 foods a day and everything daily: " + Math.round(n / 1024) + " KB, " + t.sort((a, b) => a - b)[4].toFixed(1) + " ms on this machine"); }
console.log("ALL PASS history_days"); process.exit(0);
