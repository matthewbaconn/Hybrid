// A low recovery day changes itself on the server too, before the morning notification (Dec 22, 2026). The real Worker over a
// made-up database, no network, no member data. The rules themselves: tests/plan_auto_ease.mjs.
//   node tests/auto_ease_api.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import worker from "../api/worker.js";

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
try {
  const mk = async (email, {set, tz = AM, pmod} = {}) => {
    // any day of the week: the first made-up plan whose session today can be made easier
    const today = dayIn(tz), make = k => { const start = HP.addDays(HP.mondayOf(today), -7 * k); return {name: "Runner", goal: "half", start, built: today, pv: 4, raceDate: HP.addDays(start, 97), weekly: 35, longest: 12, prDist: "10k", prSec: 2910, weight: 170, height: 70, age: 30, sex: "m", days: [0, 1, 2, 3, 4, 5, 6], longDay: 6, lifts: 0, daily: "some"}; };
    const all = [0, 1, 2, 3].map(make).find(p => HP.easeList(HP.buildPlan(p, today), today, 2).length); assert.ok(all, "a plan with a session to ease today");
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

  const off = await mk("off@ease.test"), was = titles(await prof(off), off.today); await night(envOff, off, 4.2); const p = await prof(off);
  ok(p.autoEz && p.autoEz[0][0] === off.today && p.autoEz[0][1] === 2 && titles(p, off.today) !== was, "charging off: a 4.2 hour night makes today easier (" + was + " to " + titles(p, off.today) + ")", p.autoEz);
  const {autoEz, custom, ...rest} = p, {custom: c0, ...rest0} = {...(await prof(off))}; delete rest0.autoEz; ok(JSON.stringify(rest) === JSON.stringify(rest0) && Object.keys(custom).every(k => k.startsWith(off.today)), "nothing else in the plan settings changed");
  const again = JSON.stringify(p); await night(envOff, off, 4.2); ok(JSON.stringify(await prof(off)) === again, "the same night sent twice changes it once");
  const paid = await mk("paid@ease.test", {set: "plan = 'paid', source = 'apple', expires_at = '" + fut + "'"}); await night(envOn, paid, 4.2); ok((await prof(paid)).autoEz, "charging on, Pro: it changes by itself");
  const free = await mk("free@ease.test"); await night(envOn, free, 4.2); ok(!(await prof(free)).autoEz && !(await prof(free)).custom, "charging on, Free: nothing changes by itself");
  const good = await mk("good@ease.test"); await night(envOff, good, 8.3); ok(!(await prof(good)).autoEz, "a good night changes nothing");
  const sw = await mk("switch@ease.test", {pmod: p => ({...p, autoAdj: false})}); await night(envOff, sw, 4.2); ok(!(await prof(sw)).autoEz, "switched off in Settings: nothing changes");
  const late = await mk("late@ease.test", {tz: PM}); await night(envOff, late, 4.2); ok(!(await prof(late)).autoEz, "a night that syncs in the afternoon is left to the app");
  const did = await mk("did@ease.test"); await call(envOff, "PUT", "/api/done", did.tok, {key: did.today + "-0", done: true}); await night(envOff, did, 4.2); ok(!(await prof(did)).autoEz, "already checked off: nothing changes");
  const un = await mk("undo@ease.test", {pmod: (p, today) => ({...p, autoEz: [[today, 2, 1]]})}); await night(envOff, un, 4.2); ok(!(await prof(un)).custom, "undone by the member: the day is left alone");

  // the coach is told, and only then
  await db.prepare("UPDATE settings SET data = ? WHERE user_id IN (?, ?)").bind(JSON.stringify({ai: true, tz: AM}), off.uid, good.uid).run();
  const ask = async u => { seen.length = 0; const r = await call(envOff, "POST", "/api/ask", u.tok, {q: "Why did my workout change today?"}); assert.equal(r.s, 200, JSON.stringify(r.j)); const b = JSON.parse(seen[seen.length - 1]); return JSON.parse(b.messages[b.messages.length - 1].content).context; };
  const a = await ask(off), g = await ask(good);
  ok(a.changed_for_recovery && was.includes(a.changed_for_recovery[0].plan_had), "the coach knows today was made easier and what the plan had", a.changed_for_recovery); ok(!g.changed_for_recovery, "and hears nothing of it on a normal day");
  // an Oura or WHOOP night may not be read by the AI: the plan can change, the reason isn't sent
  await db.prepare("UPDATE health_daily SET source = 'oura' WHERE user_id = ?").bind(off.uid).run(); ok(!(await ask(off)).changed_for_recovery, "a night from a source the AI may not read isn't given to the coach as the reason");
  console.log("auto_ease_api: " + n + " checks pass");
} finally { mockSrv.close(); }
