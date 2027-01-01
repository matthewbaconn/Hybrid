// After a hard workout, the server eases the next morning's session too (Dec 30, 2026, Build 13, held as `hardnext`). The real Worker
// over a made-up database, no network, no member data. The rules themselves: tests/plan_hard_next.mjs.
//   node tests/hard_next_api.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import worker from "../api/worker.js";
import { nightCopy, todayOf } from "../api/morning.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
function openSqliteD1(){
  const raw = new DatabaseSync(":memory:");
  const wrapStmt = (sql, params = []) => {
    const stmt = raw.prepare(sql);
    return {
      bind(...args){ return wrapStmt(sql, args); },
      async first(col){
        const row = stmt.get(...params);
        if (!row) return null;
        return col ? row[col] : row;
      },
      async all(){ return { results: stmt.all(...params), success: true }; },
      async run(){
        if (/^\s*(SELECT|WITH|PRAGMA)\b/i.test(sql)) return { results: stmt.all(...params), success: true };
        const info = stmt.run(...params);
        return { success: true, results: [], meta: { changes: Number(info.changes), last_row_id: Number(info.lastInsertRowid) } };
      },
    };
  };
  const db = {
    raw,
    prepare(sql){ return wrapStmt(sql); },
    async exec(sql){ raw.exec(sql); },
    async batch(stmts){
      const out = [];
      raw.exec("BEGIN");
      try { for (const s of stmts) out.push(await s.run()); raw.exec("COMMIT"); }
      catch(e){ try { raw.exec("ROLLBACK"); } catch{} throw e; }
      return out;
    },
  };
  const migDir = path.join(root, "api", "migrations");
  for (const f of fs.readdirSync(migDir).filter(x => x.endsWith(".sql")).sort()){
    raw.exec(fs.readFileSync(path.join(migDir, f), "utf8"));
  }
  return db;
}

// Local mock HTTP server for Anthropic + Garmin watch push (no network)
const seen = [];
const mockSrv = http.createServer((req, res) => {
  let body = "";
  req.on("data", d => body += d);
  req.on("end", () => {
    if (req.url.includes("/v1/messages")) seen.push(body);
    if (req.url.includes("/v1/messages")){
      let text = JSON.stringify({items: [{name: "Eggs", cal: 210, protein: 18, carbs: 2, fat: 14}], note: ""});
      text = JSON.stringify({answer: "Keep it easy today.", actions: [], headline: "Good to go", lines: ["a", "b", "c"], numbers: "", meaning: "m", next: "n"});
      res.writeHead(200, {"Content-Type": "application/json"});
      return res.end(JSON.stringify({content: [{type: "text", text}], usage: {input_tokens: 10, output_tokens: 10}}));
    }
    if (req.url.includes("/user/permissions")){
      res.writeHead(200, {"Content-Type": "application/json"});
      return res.end(JSON.stringify({permissions: ["ACTIVITY_EXPORT", "WORKOUT_IMPORT"]}));
    }
    if (req.url.includes("/training-api/")){
      res.writeHead(200, {"Content-Type": "application/json"});
      return res.end(JSON.stringify({workoutId: "wk-1", workoutScheduleId: "sch-1"}));
    }
    res.writeHead(200, {"Content-Type": "application/json"});
    res.end("{}");
  });
});
await new Promise(r => mockSrv.listen(0, "127.0.0.1", r));
const mockBase = "http://127.0.0.1:" + mockSrv.address().port;

const db = openSqliteD1();
const baseEnv = {
  DB: db,
  OWNER_EMAIL: "owner@ease.test",
  APP_URL: "https://app.milesetapp.com",
  OUTBOX_URL: "http://127.0.0.1:1/none",
  ANTHROPIC_API_KEY: "sk-ant-mock",
  ANTHROPIC_URL: mockBase + "/v1/messages",
  GARMIN_API: mockBase,
  GARMIN_CLIENT_ID: "g-id",
  GARMIN_CLIENT_SECRET: "g-sec",
  OURA_CLIENT_ID: "o-id",
  OURA_CLIENT_SECRET: "o-sec",
  STRAVA_CLIENT_ID: "s-id",
  STRAVA_CLIENT_SECRET: "s-sec",
};
const envOff = {...baseEnv, PAYWALL_ENABLED: "0"};
const envOn = {...baseEnv, PAYWALL_ENABLED: "1"};
const ctx = { waitUntil(p){ return Promise.resolve(p).catch(() => {}); } };

async function call(env, m, p, tok, body){
  const headers = { Origin: "https://app.milesetapp.com" };
  if (tok) headers.Authorization = "Bearer " + tok;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const r = await worker.fetch(new Request("https://hybrid-api.hybridapp.workers.dev" + p, {
    method: m, headers, body: body === undefined ? undefined : JSON.stringify(body),
  }), env, ctx);
  return { s: r.status, j: await r.json().catch(() => ({})) };
}

const HP = globalThis.HP;
let n = 0; const ok = (c, m, info) => { assert.ok(c, m + (info ? " :: " + JSON.stringify(info).slice(0, 500) : "")); n++; console.log("ok " + m); };
// a time zone where it is a quiet hour of the morning right now, and one where it's afternoon
const hourIn = tz => +new Intl.DateTimeFormat("en-GB", {timeZone: tz, hour: "2-digit", hour12: false}).format(new Date()) % 24, zones = Array.from({length: 24}, (_, i) => "Etc/GMT" + (i < 12 ? "+" + (i + 1) : "-" + (i - 10)));
const AM = zones.find(z => hourIn(z) === 7), PM = zones.find(z => hourIn(z) === 15), dayIn = tz => new Intl.DateTimeFormat("en-CA", {timeZone: tz}).format(new Date());
const SEC = "test-secret-0123456789-abcdefghij-0123456789"; envOff.GARMIN_PUSH_SECRET = envOn.GARMIN_PUSH_SECRET = SEC;
const jobs = []; ctx.waitUntil = p => { const q = Promise.resolve(p).catch(e => console.log("bg", e && e.message)); jobs.push(q); return q; };
const settle = async () => { while (jobs.length) await jobs.shift(); };
// yesterday's hard workout: a run nobody planned that felt like 10 out of 10
const act = (today, pl, source = "manual") => ({id: "x", source, date: HP.addDays(today, -1), type: "run", name: "Run", mi: 8, minutes: 80, rpe: 10});
const HELD = {BUILD13_OPEN: ""}, OPEN = {BUILD13_OPEN: "hardnext"}, GOPEN = {BUILD13_OPEN: "hardnext,hardgarmin"};
try {
  const mk = async (email, {set, tz = AM, pmod} = {}) => {
    // any day of the week: the first made-up plan whose session today can be made easier
    const today = dayIn(tz), make = k => { const start = HP.addDays(HP.mondayOf(today), -7 * k); return {name: "Runner", goal: "half", start, built: today, pv: 4, raceDate: HP.addDays(start, 97), weekly: 35, longest: 12, prDist: "10k", prSec: 2910, weight: 170, height: 70, age: 30, sex: "m", days: [0, 1, 2, 3, 4, 5, 6], longDay: 6, lifts: 0, daily: "some"}; };
    const all = [0, 1, 2, 3].map(make).concat(Array.from({length: 240}, (_, k) => ({...make(k % 8), built: HP.addDays(HP.mondayOf(today), -7 * (k % 8)), days: [[0, 1, 2, 3, 4, 5, 6], [0, 1, 2, 3, 4, 5, 6], [0, 2, 3, 4, 5, 6]][k % 3], lifts: 1 + k % 3, longDay: [6, 2, 3, 4, 0][k % 5], liftDays: [[0], [1], [2], [3], [4], [5]][k % 6], goal: k % 2 ? "hyrox" : "half"}))).find(p => { const pl = HP.applyAuto(HP.buildPlan(p, today), [act(today)], today, new Set()); return HP.hardList(pl, {date: today, acts: [act(today, pl)]}); }); assert.ok(all, "a plan with a hard session today");
    const r = await call(envOn, "POST", "/api/signup", null, {email, password: "Password123!", name: "Sam", agree: true}); assert.equal(r.s, 200, JSON.stringify(r.j)); const uid = r.j.user.id, tok = r.j.token;
    await db.prepare("UPDATE users SET created = '2027-02-01T00:00:00.000Z'" + (set ? ", " + set : "") + " WHERE id = ?").bind(uid).run();
    await db.prepare("INSERT OR REPLACE INTO settings (user_id, data) VALUES (?, ?)").bind(uid, JSON.stringify({ai: false, tz})).run();
    const profile = pmod ? pmod(all, today) : all; assert.equal((await call(envOn, "PUT", "/api/profile", tok, {profile})).s, 200);
    await db.prepare("INSERT INTO garmin_links (user_id, garmin_user_id, access_token, refresh_token, expires_at, permissions, connected) VALUES (?, ?, 'a', 'r', ?, '[]', '2026-01-01')").bind(uid, "g" + uid, 4e9).run();
    return {uid, tok, today};
  };
  const night = async (env, u, h) => { const cal = u.today; await worker.fetch(new Request("https://hybrid-api.hybridapp.workers.dev/api/garmin/push?k=" + SEC + "", {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify({sleeps: [{userId: "g" + u.uid, summaryId: "s", calendarDate: cal, durationInSeconds: h * 3600, overallSleepScore: {value: h < 5 ? 40 : h < 7 ? 55 : 88}}]})}), env, ctx); await settle(); };
  const prof = async u => JSON.parse((await db.prepare("SELECT data FROM profiles WHERE user_id = ?").bind(u.uid).first()).data);
  const titles = (p, d) => HP.dayOf(HP.buildPlan(p, d), d).sessions.map(s => s.title).join(" + ");
  const fut = new Date(Date.now() + 20 * 864e5).toISOString();
  await mk("owner@ease.test");

  const ran = async (u, source = "manual", more = {}) => db.prepare("INSERT INTO activities (id, user_id, source, ext_id, date, type, name, mi, minutes, rpe, created, wear) VALUES (?, ?, ?, ?, ?, 'run', 'Run', 8, 80, 10, ?, ?)").bind("r" + u.uid + source, u.uid, source, "e" + u.uid, HP.addDays(u.today, -1), new Date().toISOString(), more.wear || null).run();
  const been = p => ({...p, autoHd: []}), go = async (name, {env = OPEN, src = "manual", pmod = been, base = envOff, set, wear, h = 8.3, tz} = {}) => { const u = await mk(name + "@hard.test", {pmod, set, tz}); await ran(u, src, {wear}); await night({...base, ...env}, u, h); return {u, p: await prof(u)}; };
  const eased = p => Object.values(p.custom || {}).filter(c => String(c.why).startsWith(HP.HARD_EASED)).length;
  let r = await go("open"); ok(eased(r.p) && r.p.autoHd.length === 1 && r.p.autoHd[0][0] === r.u.today && !r.p.autoEz, "a hard run yesterday and a good night: today is eased before the morning message (" + Object.values(r.p.custom).map(c => c.title) + ")", r.p.autoHd); const first = r;
  { const {custom, autoHd, ...rest} = r.p, plain = await mk("plain@hard.test", {pmod: been}), {autoHd: x, ...rest0} = await prof(plain); ok(JSON.stringify(rest) === JSON.stringify(rest0) && Object.keys(custom).every(k => k.startsWith(r.u.today)), "nothing else in the plan settings changed"); }
  const same = JSON.stringify(r.p); await night({...envOff, ...OPEN}, r.u, 8.3); ok(JSON.stringify(await prof(r.u)) === same, "the same night sent twice changes it once");
  r = await go("held", {env: HELD}); ok(!eased(r.p), "held: members get nothing"); r = await go("old", {pmod: p => p}); ok(!eased(r.p), "a member whose app has never shown it: left to the app");
  r = await go("strava", {src: "strava", env: GOPEN}); ok(!eased(r.p), "a workout from Strava never counts");
  r = await go("garmin", {src: "garmin"}); ok(!eased(r.p), "a Garmin workout isn't used while Garmin's part is held"); r = await go("garmin2", {src: "garmin", env: GOPEN}); ok(eased(r.p), "and is once it's open");
  { const E = {...envOff, BUILD13_OPEN: "all"}, who = await mk("all@hard.test", {pmod: been}), fe = async env => (await call(env, "GET", "/api/me", who.tok)).j.features;
    const a = await fe(E), c = await fe({...envOff, ...GOPEN}); await db.prepare("INSERT INTO not_members (user_id, why, created) VALUES (?, 'review', '2026-12-30')").bind(who.uid).run(); const e = await fe({...envOff, ...HELD});
    ok(a.hardnext && !a.hardgarmin && c.hardgarmin && e.hardnext && !e.hardgarmin, "Garmin's part opens only by its own name: not with everything else, not for the early accounts", [a.hardgarmin, c.hardgarmin, e.hardnext, e.hardgarmin]);
    const W = ["depth", "friendmap", "nav", "hrpace"], n = await mk("named@hard.test", {pmod: been}), only = (await call({...envOff, BUILD13_OPEN: "all,depth"}, "GET", "/api/me", n.tok)).j.features;
    ok(W.every(k => !a[k]) && a.clean && a.setorder && W.every(k => e[k]) && only.depth && !only.nav, "the screens that wait for Garmin: not opened by everything else, each by its own name, and the early accounts can try them", W.map(k => [k, a[k], e[k], only[k]])); }
  r = await go("free", {base: envOn}); ok(!eased(r.p), "charging on, Free: nothing changes by itself"); r = await go("paid", {base: envOn, set: "plan = 'paid', source = 'apple', expires_at = '" + fut + "'"}); ok(eased(r.p), "Pro: it does");
  r = await go("switch", {pmod: p => ({...been(p), autoAdj: false})}); ok(!eased(r.p), "switched off in Settings: nothing changes"); r = await go("late", {tz: PM}); ok(!eased(r.p), "in the afternoon it's left to the app");
  r = await go("undone", {pmod: (p, today) => ({...p, autoHd: [[today, "run", 1]]})}); ok(!eased(r.p), "undone by the member: the day is left alone");
  r = await go("low", {h: 4.2}); ok(!eased(r.p) && r.p.autoEz[0][1] === 2, "a very bad night too: only the deeper change");

  // the morning message: says it was eased, and never cheers on a hard day that isn't one any more
  { const pl = HP.buildPlan(first.p, first.u.today), msg = nightCopy({name: "Sam", r: {level: 0, score: 91}, hours: 8.3, t: todayOf(pl, first.u.today, () => false), eased: true, date: first.u.today, seed: "s", units: "mi"});
    ok(/We eased today|Eased to|lighter now/.test(msg.body) && !/primed|cooking|Big day|Green light/i.test(msg.title) && msg.url === "./#today", "the morning message says today was eased: " + msg.title + " / " + msg.body); }

  // the coach hears the reason only when the workout is one the AI may read, and never hears it as low recovery
  const ask = async u => { await db.prepare("UPDATE settings SET data = ? WHERE user_id = ?").bind(JSON.stringify({ai: true, tz: AM}), u.uid).run(); seen.length = 0; const r = await call({...envOff, ...GOPEN}, "POST", "/api/ask", u.tok, {q: "Why did my workout change today?"}); assert.equal(r.s, 200, JSON.stringify(r.j)); const b = JSON.parse(seen[seen.length - 1]); return JSON.parse(b.messages[b.messages.length - 1].content).context; };
  const why = c => JSON.stringify((c.calendar.find(d => d.when === "today") || {}).sessions || []);
  let c = await ask(first.u); ok(/Eased after a hard workout/.test(why(c)) && !c.changed_for_recovery, "the coach sees why today changed");
  for (const src of ["apple", "strava"]){ await db.prepare("UPDATE activities SET source = ?, wear = ? WHERE user_id = ?").bind(src, null, first.u.uid).run(); c = await ask(first.u); ok(!/hard workout/.test(JSON.stringify(c)), src + ": the AI may not read it, so the reason isn't sent"); }
  console.log("hard_next_api: " + n + " checks pass");
} finally { mockSrv.close(); }
