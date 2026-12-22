// A Free member never gets the numbers Pro sells from the coach, the morning note or a workout review (Dec 21, Pro launch):
//   - charging off: everyone is sent paces that follow their runs, as before
//   - charging on: Free gets the setup paces and one flat calorie target; trial, paid, comp, founding and gift members get the live ones
//   - "What Pro did for you" counts (pro_used in /api/me) go to paying members only
//   node tests/pro_free_leak.mjs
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
  OWNER_EMAIL: "owner@lim.test",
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
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log("ok " + m); };
try {
  const today = new Intl.DateTimeFormat("en-CA", {timeZone: "America/New_York"}).format(new Date()), monday = HP.mondayOf(today), start = HP.addDays(monday, -42);
  const profile = {name: "Runner", goal: "half", start, startDate: start, built: start, raceDate: HP.addDays(monday, 6 * 7 + 6), weekly: 25, longest: 9, prDist: "10k", prSec: 2910, weight: 170, height: 70, age: 30, sex: "m", days: [1, 3, 5, 6], longDay: 6, lifts: 0, daily: "some"};
  const mk = async (email, set) => {
    const r = await call(envOn, "POST", "/api/signup", null, {email, password: "Password123!", name: email.split("@")[0], agree: true}); assert.equal(r.s, 200);
    const uid = r.j.user.id, tok = r.j.token;
    await db.prepare("UPDATE users SET created = '2027-02-01T00:00:00.000Z' WHERE id = ?").bind(uid).run();
    if (set) await db.prepare("UPDATE users SET " + set + " WHERE id = ?").bind(uid).run();
    await db.prepare("INSERT OR REPLACE INTO settings (user_id, data) VALUES (?, ?)").bind(uid, JSON.stringify({ai: true, tz: "America/New_York"})).run();
    assert.equal((await call(envOn, "PUT", "/api/profile", tok, {profile})).s, 200);
    // six weeks of workouts run 12 s a mile faster than asked at a comfortable effort, and a 9 mile run today
    const pl = HP.buildPlan(profile, today); let k = 0;
    for (const w of pl.weeks) for (const d of w.days) if (d.date < today) for (const s of d.sessions){ if (!s.mi) continue;
      const t = s.type === "workout" ? HP.keyPace ? HP.keyPace(pl.P, s) : pl.P.T : null, wp = t ? t - 12 : null, pc = s.type === "workout" ? pl.P.T + 40 : pl.P.E[0] + 10;
      await db.prepare("INSERT INTO activities (id, user_id, source, ext_id, date, type, name, mi, minutes, work_pace, rpe, created) VALUES (?, ?, 'garmin', ?, ?, 'run', 'Run', ?, ?, ?, ?, ?)").bind(uid + "-" + k, uid, uid + "x" + k++, d.date, s.mi, Math.round(s.mi * pc / 60), wp || 0, wp ? 5 : 4, d.date).run(); }
    await db.prepare("INSERT INTO activities (id, user_id, source, ext_id, date, type, name, mi, minutes, created) VALUES (?, ?, 'manual', ?, ?, 'run', 'Run', 9, 85, ?)").bind(uid + "-t", uid, uid + "t", today, today).run();
    return {uid, tok};
  };
  const fut = new Date(Date.now() + 20 * 864e5).toISOString();
  await mk("owner@lim.test");
  const free = await mk("free@lim.test"), paid = await mk("paid@lim.test", "plan = 'paid', source = 'apple', expires_at = '" + fut + "'"), trial = await mk("trial@lim.test", "plan = 'paid', source = 'apple', trial = 1, expires_at = '" + fut + "'"),
    comp = await mk("comp@lim.test", "plan = 'comp', source = 'comp'"), gift = await mk("gift@lim.test", "referral_free_until = '" + fut + "'");
  const P0 = HP.buildPlan(profile, today), setup = HP.fmtPace(P0.P.T), flat = HP.fuel(P0, {}, [], "1970-01-01").cal;
  const ask = async (env, u) => { seen.length = 0; const r = await call(env, "POST", "/api/ask", u.tok, {q: "What should my tempo pace and calories be today?"}); assert.equal(r.s, 200, JSON.stringify(r.j)); const b = JSON.parse(seen[seen.length - 1]);
    return {ctx: JSON.parse(b.messages[b.messages.length - 1].content).context, sys: b.system, raw: seen.join("")}; };

  const off = await ask(envOff, free);
  ok(off.ctx.training_paces.tempo !== setup && off.ctx.fuel_target_today.calories > flat, "charging off: the coach has everyone's live paces (" + off.ctx.training_paces.tempo + ", set at " + setup + ") and today's food (" + off.ctx.fuel_target_today.calories + ", flat " + flat + ")");
  const live = off.ctx;
  const f = await ask(envOn, free);
  ok(f.ctx.training_paces.tempo === setup, "Free: the coach is sent the setup paces");
  ok(f.ctx.fuel_target_today.calories === flat && !f.ctx.fuel_target_today.how.training_logged_today, "Free: the coach is sent the flat calorie target");
  ok(!f.ctx.plan_feedback, "Free: no pace changes or plan notes");
  ok(JSON.stringify(f.ctx.predicted_race_times) !== JSON.stringify(live.predicted_race_times), "Free: the race prediction is the setup one");
  ok(!f.raw.includes(live.training_paces.tempo + '"') && !f.raw.includes(String(live.fuel_target_today.calories)), "Free: the live numbers appear nowhere in what the coach is sent");
  ok(/FREE PLAN/.test(f.sys) && /Mileset Pro updates that/.test(f.sys), "Free: the coach is told not to work them out itself");
  for (const [name, u] of [["paid", paid], ["trial", trial], ["comp", comp], ["gift", gift]]){ const x = await ask(envOn, u);
    ok(x.ctx.training_paces.tempo === live.training_paces.tempo && x.ctx.fuel_target_today.calories === live.fuel_target_today.calories && !/FREE PLAN/.test(x.sys), name + ": the coach still has the live numbers"); }

  // Dec 22 (Boss: "keep any rules like that free"): the safety rules run for Free on the server too
  const safe = await mk("safe@lim.test"); assert.equal((await call(envOn, "PUT", "/api/profile", safe.tok, {profile: {...profile, goalWeight: 160}})).s, 200);
  const before = await ask(envOn, safe); ok(before.ctx.fuel_target_today.how.training_logged_today > 0 && before.ctx.fuel_target_today.how.deficit_today > 0, "Free, losing weight: the coach's target has the cut and today's training (" + before.ctx.fuel_target_today.calories + ")");
  ok(/They are losing weight, so their food targets rise/.test(before.sys) && !/stay the same on training days/.test(before.sys) && /Mileset Pro updates that/.test(before.sys) && /stay the same on training days/.test(f.sys), "and is told theirs rise, free, while other Free members' stay the same");
  for (let k = 0; k < 7; k++) await db.prepare("INSERT INTO weights (user_id, date, lb) VALUES (?, ?, 159)").bind(safe.uid, HP.addDays(today, -k)).run();
  const at = await ask(envOn, safe); ok(at.ctx.fuel_target_today.how.deficit_today === 0 && !at.ctx.fuel_target_today.how.training_logged_today && at.ctx.fuel_target_today.calories > 1500 && /stay the same on training days/.test(at.sys) && /goal weight/.test(at.ctx.fuel_target_today.how.note), "Free, at the goal weight: the server's target is maintenance too (" + at.ctx.fuel_target_today.calories + ")");
  // the morning note, written after the check-in
  const note = async (env, u) => { seen.length = 0; await db.prepare("DELETE FROM coach_notes").run(); const r = await call(env, "PUT", "/api/checkin", u.tok, {date: today, sleep_h: 8, sleep_q: 4, soreness: 2, energy: 4, stress: 2}); assert.equal(r.s, 200, JSON.stringify(r.j)); assert.ok(seen.length, "a note was written"); return seen.join(""); };
  ok((await note(envOn, free)).includes('calories_today_target\\":' + flat), "Free: the morning note is sent the flat target");
  ok((await note(envOn, paid)).includes('calories_today_target\\":' + live.fuel_target_today.calories), "paid: the morning note has today's real target");

  // the counts behind "What Pro did for you"
  await db.prepare("INSERT INTO food_photo_usage (user_id, date, count) VALUES (?, ?, 3)").bind(trial.uid, today).run();
  await db.prepare("INSERT INTO garmin_workouts (user_id, date, idx, hash, workout_id, schedule_id, updated) VALUES (?, ?, 0, 'h', 'w', 's', ?)").bind(trial.uid, today, today).run();
  const me = async (env, u) => (await call(env, "GET", "/api/me", u.tok)).j;
  const t = await me(envOn, trial);
  ok(t.pro_used && t.pro_used.photos[today] === 3 && t.pro_used.coach[today] === 1 && t.pro_used.watch[today] === 1, "trial: /api/me counts photo meals, coach answers and workouts sent to Garmin");
  for (const [name, env, u] of [["free", envOn, free], ["comp", envOn, comp], ["gift", envOn, gift], ["charging off", envOff, paid]]) ok(!(await me(env, u)).pro_used, name + ": no counts");
  console.log("pro_free_leak: " + n + " checks pass");
} finally {
  mockSrv.close();
}
