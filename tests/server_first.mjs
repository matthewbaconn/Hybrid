// Build 13 is open to every member (January 1, 2027): wrangler.toml names each feature, a new member has them all, a set's own weight is
// kept and today's saves still work. Before the release this file checked that nothing was open yet (#1067, the server half).
// The real Worker with a throwaway database, nothing outside is reached.   Run: node tests/server_first.mjs
import fs from "node:fs"; import path from "node:path"; import {fileURLToPath} from "node:url"; import {DatabaseSync} from "node:sqlite";
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."); let bad = 0; const t = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (c ? "" : " " + JSON.stringify(x))); if (!c) bad++; };
globalThis.fetch = async () => new Response("{}", {status: 503});
const {default: worker} = await import("../api/worker.js"), {BUILD13} = await import("../api/build13.mjs");
t(!fs.existsSync(path.join(root, "api/next")), "one copy of the plan rules again: the server uses the app's plan.js");
const raw = new DatabaseSync(":memory:"), mig = path.join(root, "api/migrations"); for (const f of fs.readdirSync(mig).filter(x => x.endsWith(".sql")).sort()) raw.exec(fs.readFileSync(path.join(mig, f), "utf8"));
const st = (sql, p = []) => ({bind: (...a) => st(sql, a), first: async c => { const r = raw.prepare(sql).get(...p); return r ? c ? r[c] : r : null; }, all: async () => ({results: raw.prepare(sql).all(...p), success: true}), run: async () => { const i = raw.prepare(sql).run(...p); return {success: true, results: [], meta: {changes: Number(i.changes)}}; }});
const toml = fs.readFileSync(path.join(root, "api/wrangler.toml"), "utf8"), V = k => (new RegExp("^" + k + ' = "([^"]*)"', "m").exec(toml) || [])[1];
const env = {DB: {prepare: s => st(s), exec: async s => raw.exec(s), batch: async l => { const r = []; for (const s of l) r.push(/^\s*(SELECT|WITH)/i.test(s.sql || "") ? await s.all() : await s.all().catch(() => s.run())); return r; }}, OWNER_EMAIL: "owner@new.test", APP_URL: "https://app.milesetapp.com", BUILD13_OPEN: V("BUILD13_OPEN"), CONNECT_FROM: V("CONNECT_FROM")};
const named = env.BUILD13_OPEN.split(","); t(BUILD13.every(k => named.includes(k)) && named.length === BUILD13.length && !named.includes("all"), "wrangler.toml names every feature, never \"all\"", BUILD13.filter(k => !named.includes(k)));
t(/^2027-01-\d\d$/.test(env.CONNECT_FROM), "the reminder to connect has its first day", env.CONNECT_FROM);
const req = async (m, p, b, tok) => { const w = []; const r = await worker.fetch(new Request("https://hybrid-api.hybridapp.workers.dev" + p, {method: m, headers: {"content-type": "application/json", origin: "https://app.milesetapp.com", "CF-Connecting-IP": "10.1.1.1", ...(tok ? {authorization: "Bearer " + tok} : {})}, body: b ? JSON.stringify(b) : undefined}), env, {waitUntil: x => w.push(Promise.resolve(x).catch(() => {}))}); await Promise.all(w); return {s: r.status, ...(await r.json().catch(() => ({})))}; };
const join = async n => (await req("POST", "/api/signup", {email: n + "@new.test", password: "Practice-run-1!", name: n, agree: true})).token, own = await join("owner"), mem = await join("casey"), rev = await join("review");
raw.prepare("INSERT INTO not_members (user_id, why, created) SELECT id, 'review', '2026-12-10' FROM users WHERE email = 'review@new.test'").run();
const on = async tok => { const f = (await req("GET", "/api/me", null, tok)).features || {}; return BUILD13.filter(k => f[k]); };
for (const [k, n] of [[mem, "a member"], [rev, "Apple's review account"], [own, "the owner"]]){ const f = await on(k); t(f.length === BUILD13.length, n + " has every feature", BUILD13.filter(x => !f.includes(x))); }
// switching one off again: only that one goes
{ const all = env.BUILD13_OPEN; env.BUILD13_OPEN = named.filter(k => k !== "hrpace").join(","); const f = await on(mem); t(!f.includes("hrpace") && f.length === BUILD13.length - 1, "taking a name out switches off just that feature", f); env.BUILD13_OPEN = all; }
const D = new Date().toISOString().slice(0, 10), lift = await req("PUT", "/api/lifts", {date: D, sets: [{ex: "Back squat", weight: 185, hit: true, reps: 5, sets: 3}]}, mem); t(lift.s === 200, "today's app can save a lift", lift);
const run = await req("POST", "/api/activity", {date: D, type: "run", name: "Run", mi: 5, minutes: 45, cid: "abcdef123456"}, mem), me = await req("GET", "/api/me", null, mem); t(run.s === 200 && me.activities.length === 1 && me.activities[0].minutes === 45 && me.lifts.length === 1, "today's app can save a run and reads both back", [run, me.activities, me.lifts]);
const sets = [[180, 5], [190, 5], [200, 3]], own1 = await req("PUT", "/api/lifts", {date: D, sets: [{ex: "Deadlift", weight: 200, hit: true, reps: 5, sets: 3, each: sets}]}, mem), back = (await req("GET", "/api/me", null, mem)).lifts.find(l => l.ex === "Deadlift");
t(own1.s === 200 && JSON.stringify(back && back.each) === JSON.stringify(sets), "each set's own weight is kept", [own1, back]);
process.exit(bad ? 1 : 0);
