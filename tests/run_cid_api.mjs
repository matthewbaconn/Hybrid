// A run saved from the phone coach may be sent twice (Dec 8, 2026): it waits in the phone's offline outbox and is sent again
// when the signal is back, maybe after the first send already reached the server. It carries its own id (cid), and the
// server keeps one workout per id. Checks: the same cid twice gives one workout (same id back); another cid adds a new one;
// no cid still adds a workout each time (the manual log form); someone else's cid is their own; a bad cid is ignored.
// Run: cd api && wrangler d1 migrations apply hybrid --local && wrangler dev --port 8787, then: node tests/run_cid_api.mjs
const API = process.env.API || "http://localhost:8787"; let bad = 0;
const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const call = async (tok, M, p, b) => { const r = await fetch(API + p, {method: M, headers: {"Content-Type": "application/json", Origin: "http://localhost:8000", ...(tok ? {Authorization: "Bearer " + tok} : {})}, body: b ? JSON.stringify(b) : undefined}); return {s: r.status, j: await r.json().catch(() => ({}))}; };
const signup = async e => (await call(null, "POST", "/api/signup", {email: e, password: "Cid-test-12345!", name: "C", agree: true})).j.token;
const k = Date.now(), A = await signup("a-" + k + "@cid.test"), B = await signup("b-" + k + "@cid.test");
const today = new Date().toISOString().slice(0, 10), run = {date: today, type: "run", name: "Easy run", mi: 3.1, minutes: 30, venue: "outside"};
const r1 = await call(A, "POST", "/api/activity", {...run, cid: "mj1abc23x9"}), r2 = await call(A, "POST", "/api/activity", {...run, cid: "mj1abc23x9"});
t(r1.s === 200 && r2.s === 200 && r1.j.activity.id && r1.j.activity.id === r2.j.activity.id && r2.j.activity.mi === 3.1, "the same run sent twice: one workout, the same id back");
const r3 = await call(A, "POST", "/api/activity", {...run, cid: "mj1abc23y0"});
t(r3.s === 200 && r3.j.activity.id !== r1.j.activity.id, "a different run id adds a new workout");
const n1 = await call(A, "POST", "/api/activity", run), n2 = await call(A, "POST", "/api/activity", run);
t(n1.j.activity.id !== n2.j.activity.id, "no run id (the log form): each save is its own workout, as before");
const rb = await call(B, "POST", "/api/activity", {...run, cid: "mj1abc23x9"});
t(rb.s === 200 && rb.j.activity.id !== r1.j.activity.id, "another member using the same id gets their own workout");
const x1 = await call(A, "POST", "/api/activity", {...run, cid: "BAD id!"}), x2 = await call(A, "POST", "/api/activity", {...run, cid: "BAD id!"});
t(x1.s === 200 && x2.s === 200 && x1.j.activity.id !== x2.j.activity.id, "a malformed id is ignored (saved like the log form)");
const me = (await call(A, "GET", "/api/me")).j;
t(me.activities.filter(a => a.date === today).length === 6, "the member has 6 workouts today, not 7 (" + me.activities.filter(a => a.date === today).length + ")");
for (const tok of [A, B]) await call(tok, "DELETE", "/api/account", {password: "Cid-test-12345!"});
console.log(bad ? bad + " FAILED" : "ALL PASS"); process.exit(bad ? 1 : 0);
