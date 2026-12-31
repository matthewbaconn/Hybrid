// What Oura, WHOOP and Apple Health bring never reaches the coach, directly or through something made from it (Dec 31, 2026; the
// promise in privacy.html, and Oura's API agreement 4(d)). The real Worker over a made-up database and a stand-in AI: no network, no
// member data. Every check marked [new] fails on the code before Dec 31.
//   node tests/coach_data_out.mjs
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
let n = 0, bad = 0; const ok = (c, m, info) => { if (c){ n++; console.log("ok " + m); } else { bad++; console.log("FAIL " + m + (info === undefined ? "" : " :: " + String(JSON.stringify(info)).slice(0, 500))); } };
// a time zone where it is a quiet hour of the morning right now, and one where it's afternoon
const hourIn = tz => +new Intl.DateTimeFormat("en-GB", {timeZone: tz, hour: "2-digit", hour12: false}).format(new Date()) % 24, zones = Array.from({length: 24}, (_, i) => "Etc/GMT" + (i < 12 ? "+" + (i + 1) : "-" + (i - 10)));
const AM = zones.find(z => hourIn(z) === 7), dayIn = tz => new Intl.DateTimeFormat("en-CA", {timeZone: tz}).format(new Date());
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
  await mk("owner@ease.test");
  const prompts = () => seen.map(b => { const x = JSON.parse(b), c = x.messages[x.messages.length - 1].content; try { return JSON.parse(c); } catch(e){ return c; } });
  const ago = (d, k) => HP.addDays(d, -k), nowS = new Date(Date.now() - 3600e3).toISOString();
  const dayRow = async (u, d, src, h, rhr, hrv, sc, rec) => { for (const t of ["health_daily", "health_nights"]) await db.prepare("INSERT OR REPLACE INTO " + t + " (user_id, date, sleep_h, rhr, hrv, sleep_score, recovery, source, updated) VALUES (?,?,?,?,?,?,?,?,?)").bind(u.uid, d, h, rhr, hrv, sc, rec, src, nowS).run(); };
  const aiOn = u => db.prepare("UPDATE settings SET data = ? WHERE user_id = ?").bind(JSON.stringify({ai: true, tz: AM}), u.uid).run();
  const ask = async (u, extra) => { seen.length = 0; const r = await call(envOff, "POST", "/api/ask", u.tok, {q: "What is today?", ...(extra || {})}); assert.equal(r.s, 200, JSON.stringify(r.j)); return prompts().pop(); };
  const act = (u, id, src, d, o) => db.prepare("INSERT INTO activities (id, user_id, source, ext_id, date, type, name, mi, minutes, cal, avg_hr, rpe, start_local, created) VALUES (?,?,?,?,?,?,?,?,?,300,?,?,?,?)").bind(id, u.uid, src, "x" + id, d, o.type || "run", o.name || "Run", o.mi || 0, o.min, o.hr || 0, o.rpe || null, d + "T06:00", nowS).run();
  const mkAi = async (name, pmod) => { const u = await mk(name + "@ease.test", {pmod}); await aiOn(u); return u; };
  const older = (p, today) => ({...p, start: HP.addDays(HP.mondayOf(today), -28), built: HP.addDays(HP.mondayOf(today), -28), raceDate: HP.addDays(HP.mondayOf(today), 69)});
  const said = c => JSON.stringify(c), todayOf = c => c.calendar.find(x => x.when === "today");
  // the app's own rule eases today from the numbers the member sees, saved the way the app saves it
  const easeIt = async (u, level) => { const p = await prof(u), e = HP.autoEase(HP.buildPlan(p, u.today), {date: u.today, r: {level}, build: q => HP.buildPlan(q, u.today)}); assert.ok(e, "eased"); assert.equal((await call(envOff, "PUT", "/api/profile", u.tok, {profile: e.profile})).s, 200); };
  const lowNights = async (u, src) => { for (let k = 1; k < 14; k++) await dayRow(u, ago(u.today, k), src, 7.7, 47, 81, 88, 83); await dayRow(u, u.today, src, 4.2, 60, 40, 40, 20); };

  // 1. a day eased by a night the AI may not read
  for (const src of ["oura", "whoop", "apple"]){
    const u = await mkAi("low" + src); const before = (await ask(u)).context;
    await lowNights(u, src); await easeIt(u, 2);
    const plan = (await prof(u)).custom; ok(Object.values(plan).some(c => /^Eased for a low/.test(c.why)), src + ": the member's own day is eased");
    const c = (await ask(u)).context;
    ok(said(todayOf(c)) === said(todayOf(before)), "[new] " + src + ": the coach gets today as it was planned", todayOf(c));
    ok(!/low recovery|Eased for|changed_for_recovery/.test(said(c)), "[new] " + src + ": and no reason");
    ok(said(c) === said(before), "[new] " + src + ": the whole context is the same as without the tracker");
    ok(said((await prof(u)).custom) === said(plan), src + ": the member's plan stays eased");
    // the check-in the member typed says "low" too, but less so than the night did
    seen.length = 0; await call(envOff, "PUT", "/api/checkin", u.tok, {date: u.today, sleep_h: 6, sleep_q: 3, soreness: 3, energy: 3, stress: 3}); await settle();
    const note = prompts().find(x => x && x.adjustment_rule);
    ok(note && !/already made easier|nothing was changed/.test(note.adjustment_rule) && note.today === todayOf(before).sessions.map(s => s.title).join(" + "), "[new] " + src + ": the morning note's prompt too", note && [note.today, note.adjustment_rule]);
    if (src !== "apple"){
      await db.prepare("INSERT INTO device_links (user_id, provider, ext_user_id, access_token, refresh_token, expires_at, connected) VALUES (?, ?, 'x', 'a', 'r', ?, '2026-01-01')").bind(u.uid, src, 4e9).run();
      await db.prepare("DELETE FROM checkins WHERE user_id = ?").bind(u.uid).run();
      await call(envOff, "POST", "/api/device/" + src + "/disconnect", u.tok, {});
      ok(!/low recovery|Eased for/.test(said((await ask(u)).context)), "[new] " + src + ": nor after they disconnect it");
    }
  }
  { // Garmin's own night may be read: nothing changes there
    const u = await mkAi("lowgarmin"); await lowNights(u, "garmin"); await easeIt(u, 2); const c = (await ask(u)).context;
    ok(/Eased for a low recovery day/.test(said(todayOf(c))) && c.changed_for_recovery, "a Garmin night: the coach still knows today was eased and why");
  }
  { // the meal plan's calorie target: the app's average counts today's workouts, wherever they came from
    for (const src of ["whoop", "garmin"]){ const u = await mkAi("meal" + src); await act(u, "m" + src, src, u.today, {type: "lift", min: 90, name: "Lift"});
      seen.length = 0; await call(envOff, "POST", "/api/mealplan", u.tok, {cal: 3000, protein: 150, diet: "any"}); const sent = +/about (\d+) cal/.exec(String(prompts()[0]))[1];
      ok(src === "garmin" ? sent === 3000 : sent < 3000 && sent >= 2900, (src === "whoop" ? "[new] " : "") + "the meal plan's target " + (src === "whoop" ? "leaves out what a WHOOP workout added" : "stays as it was with a Garmin workout"), sent); }
  }
  { // eased after yesterday's hard workout: the same, by who brought that workout
    for (const src of ["whoop", "garmin"]){ const u = await mkAi("hard" + src); const before = (await ask(u)).context; await easeIt(u, 2); const p = await prof(u);
      for (const c of Object.values(p.custom)) c.why = c.why.replace("Eased for a low recovery day.", "Eased after a hard workout."); delete p.autoEz; p.autoHd = [[u.today, "legs"]];
      assert.equal((await call(envOff, "PUT", "/api/profile", u.tok, {profile: p})).s, 200); await act(u, "h" + src, src, ago(u.today, 1), {mi: 6, min: 50, rpe: 10, name: "Hard run"});
      const t = said(todayOf((await ask(u)).context)); if (src === "whoop") ok(t === said(todayOf(before)), "[new] eased after a hard WHOOP workout: the coach gets the day as planned", t); else ok(/Eased after a hard workout/.test(t), "eased after a hard Garmin workout: the coach still knows", t); }
  }

  // 2. reviews
  const easyDays = (u, p) => { const pl = HP.buildPlan(p, u.today); return Array.from({length: 21}, (_, k) => ago(u.today, k + 1)).filter(d => HP.dayOf(pl, d).sessions.some(s => s.type === "easy" && s.mi)).slice(0, 4).map(d => [d, HP.dayOf(pl, d).sessions.find(s => s.type === "easy").mi]); };
  const review = async (u, id) => { seen.length = 0; const r = await call(envOff, "POST", "/api/review/feel", u.tok, {activity_id: id, feel: "easy", note: ""}); assert.equal(r.s, 200, JSON.stringify(r.j)); return {p: prompts().pop(), rv: r.j.review}; };
  const base = {};
  for (const src of ["manual", "oura", "whoop", "apple", "strava"]){
    const u = await mkAi("rv" + src, older); for (const [i, [d, mi]] of easyDays(u, await prof(u)).entries()) await act(u, src + i, src, d, {mi, min: mi * 5});
    await act(u, "g" + src, "garmin", u.today, {type: "lift", min: 40, hr: 110, name: "Garmin lift"});
    const {p} = await review(u, "g" + src), notes = said([p.pace_changes_for_next_workouts_s_per_mi, p.upcoming_notes]);
    if (src === "manual") ok(/easy runs were too fast/.test(notes), "workouts typed by hand still shape the review", notes); else ok(!/too fast/.test(notes), "[new] a Garmin workout's review isn't shaped by " + src + " workouts", notes);
  }
  { const u = await mkAi("rveased"); await lowNights(u, "whoop"); await easeIt(u, 2); const s = HP.dayOf(HP.buildPlan(await prof(u), u.today), u.today).sessions.find(x => x.mi);
    await act(u, "geased", "garmin", u.today, {mi: s ? s.mi : 3, min: 30, hr: 130, name: "Garmin run"}); const {p, rv} = await review(u, "geased");
    ok(!p, "[new] a Garmin run on a day WHOOP eased: fixed-rule review, nothing sent", p); ok(!s || rv.title === s.title, "and it's held against the session they were given", rv); }

  // 3. Apple Health beside a Garmin
  { const u = await mkAi("mix"); await db.prepare("INSERT INTO health_daily (user_id, date, steps, source, updated) VALUES (?, ?, 3000, 'garmin', ?)").bind(u.uid, u.today, nowS).run();
    const k = await call(envOff, "POST", "/api/import-key", u.tok, {}); await call(envOff, "GET", "/api/import?key=" + k.j.key + "&sleep=" + encodeURIComponent("6 hr 5 min") + "&hrv=" + encodeURIComponent("58 ms"));
    const row = await db.prepare("SELECT * FROM health_daily WHERE user_id = ? AND date = ?").bind(u.uid, u.today).first(); ok(row.sleep_h > 6 && row.source === "garmin", "the member still sees Apple Health's night on the Garmin day", row);
    const c = (await ask(u)).context; ok(!c.watch_today || (c.watch_today.sleep_hours == null && c.watch_today.hrv_ms == null), "[new] Apple Health's sleep and HRV on a Garmin day stay out", c.watch_today);
    ok(!c.readiness_today, "[new] and the score made from them");
    await night(envOff, u, 7.5); const w = (await ask(u)).context.watch_today;
    ok(w && w.sleep_hours === 7.5 && w.hrv_ms == null, "[new] once Garmin's night is in the coach reads that, still without Apple's HRV", w); }

  // 4. "Ask about this" on a workout the AI may not read
  for (const src of ["whoop", "oura", "apple", "garmin"]){
    const u = await mkAi("about" + src); await act(u, "a" + src, src, ago(u.today, 1), {mi: 4.13, min: 37, name: "Morning loop"});
    await db.prepare("INSERT INTO reviews (activity_id, user_id, date, data, created) VALUES (?, ?, ?, ?, ?)").bind("a" + src, u.uid, ago(u.today, 1), JSON.stringify({headline: "On target", numbers: "", meaning: "Averaged 8:58/mi, right where an easy run should be.", next: "Next sessions stay as planned."}), nowS).run();
    for (const about of ["Morning loop on " + ago(u.today, 1) + ". On target. Averaged 8:58/mi, right where an easy run should be", "On target Averaged 8:58/mi, right where an easy run should be. Next: Next sessions stay as planned.", "Morning loop on " + ago(u.today, 1) + ". Done"]){
      const sent = (await ask(u, {about})).coach_note_they_are_asking_about;
      if (src === "garmin") ok(sent === about, "a Garmin workout's note still goes along"); else ok(sent && !/8:58|Morning loop|On target/.test(sent), "[new] a " + src + " workout's note doesn't", sent); } }

  console.log("coach_data_out: " + n + " checks pass, " + bad + " fail"); if (bad) process.exitCode = 1;
} finally { mockSrv.close(); }
