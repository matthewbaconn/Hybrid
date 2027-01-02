// Export my workouts, API side (Dec 3): every workout all time (older than the 120 days /api/me sends), the lift log, only the
// member's own rows, signed-out refused; then the CSV built from it (HP.activityCsv, plan.js).
// Run: cd api && wrangler d1 migrations apply hybrid --local && wrangler dev --port 8787, then: node tests/activity_export_api.mjs
import "../plan.js";
const HP = globalThis.HP, API = process.env.API || "http://localhost:8787"; let bad = 0;
const t = (ok, n) => { console.log((ok ? "ok   " : "FAIL ") + n); if (!ok) bad++; };
const call = async (tok, M, p, b) => { const r = await fetch(API + p, {method: M, headers: {"Content-Type": "application/json", Origin: "http://localhost:8000", ...(tok ? {Authorization: "Bearer " + tok} : {})}, body: b ? JSON.stringify(b) : undefined}); return {s: r.status, j: await r.json().catch(() => ({}))}; };
const signup = async e => (await call(null, "POST", "/api/signup", {email: e, password: "Csv-test-12345!", name: "C", agree: true})).j.token;
const k = Date.now(), A = await signup("a-" + k + "@csv.test"), B = await signup("b-" + k + "@csv.test");
const old = "2025-03-01", today = new Date().toISOString().slice(0, 10);
await call(A, "POST", "/api/activity", {date: old, type: "run", name: "Old run", mi: 6.2, minutes: 50});
const r = await call(A, "POST", "/api/activity", {date: today, type: "lift", name: "Leg day", minutes: 50});
await call(A, "PUT", "/api/lifts", {date: today, sets: [{ex: "Back squat", weight: 225, sets: 4, reps: 5}]});
await call(B, "POST", "/api/activity", {date: today, type: "run", name: "B's run", mi: 3, minutes: 27});
const e = await call(A, "GET", "/api/activities/export");
t(e.s === 200 && e.j.activities.length === 2 && e.j.lifts.length === 1, "export has both workouts (incl. one older than 120 days) and the lift: " + e.s + " " + JSON.stringify(e.j).slice(0, 200));
t(!e.j.activities.some(a => /B's/.test(a.name)), "only the member's own workouts");
const me = await call(A, "GET", "/api/me"); t(me.j.activities.length === 1, "/api/me still only has recent ones (" + me.j.activities.length + ")");
t((await call(null, "GET", "/api/activities/export")).s === 401, "signed out is refused");
// each set's own numbers (Dec 30): kept when the sets differ, gone again when they don't, refused when they aren't numbers
const L = {ex: "Bench press", weight: 155, reps: 5, sets: 3, each: [[135, 8], [145, 6], [155, 5]]}, bench = async () => (await call(A, "GET", "/api/me")).j.lifts.find(x => x.ex === "Bench press");
await call(A, "PUT", "/api/lifts", {date: today, sets: [L]}); let bp = await bench(); t(bp.weight === 155 && JSON.stringify(bp.each) === JSON.stringify(L.each), "each set comes back as saved: " + JSON.stringify(bp));
t(!("each" in me.j.lifts[0]), "a row without them looks as it always did"); t((await call(A, "GET", "/api/activities/export")).j.lifts.some(x => (x.each || []).length === 3), "the export has them too");
t((await call(A, "PUT", "/api/lifts", {date: today, sets: [{...L, each: [["x", 5]]}]})).s === 400 && (await call(A, "PUT", "/api/lifts", {date: today, sets: [{...L, each: Array(21).fill([1, 1])}]})).s === 400, "bad numbers or too many sets are refused");
await call(A, "PUT", "/api/lifts", {date: today, sets: [{ex: "Bench press", weight: 150, reps: 5, sets: 3}]}); bp = await bench(); t(bp.weight === 150 && !bp.each, "saved again by an older app: one weight, no leftover sets");
const csv = HP.activityCsv(e.j.activities, e.j.lifts, e.j.gear);
t(/Old run,,6\.2,50:00,8:04/.test(csv), "old run row with pace");
for (const tok of [A, B]) await call(tok, "DELETE", "/api/account", {password: "Csv-test-12345!"});
process.exit(bad ? 1 : 0);
