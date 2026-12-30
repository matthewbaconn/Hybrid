// Hide food and fuel, the server's half (Dec 30, 2026). The real server code in memory with a stand-in AI: nothing is sent or paid for.
//   cd api && node ../tests/hide_food_api.mjs
import http from "node:http";
import {readdirSync, readFileSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
import {join, dirname} from "node:path";
import {fileURLToPath} from "node:url";
import worker from "../api/worker.js";
import {noFood} from "../api/hide_food.mjs";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
let failed = 0; const ok = (c, m, x) => { console.log((c ? "ok   " : "FAIL ") + m + (c || x === undefined ? "" : "\n     " + x)); if (!c) failed++; };
function memoryD1(){
  const raw = new DatabaseSync(":memory:");
  const wrap = (sql, params = []) => { const st = raw.prepare(sql); return {bind: (...a) => wrap(sql, a),
    async first(col){ const r = st.get(...params); return r ? (col ? r[col] : r) : null; }, async all(){ return {results: st.all(...params), success: true}; },
    async run(){ if (/^\s*(SELECT|WITH|PRAGMA)\b/i.test(sql)) return this.all(); const i = st.run(...params); return {success: true, results: [], meta: {changes: Number(i.changes)}}; }}; };
  for (const f of readdirSync(join(ROOT, "api/migrations")).filter(x => x.endsWith(".sql")).sort()) raw.exec(readFileSync(join(ROOT, "api/migrations", f), "utf8"));
  return {prepare: sql => wrap(sql), exec: async sql => raw.exec(sql), batch: async l => { const o = []; for (const s of l) o.push(await s.run()); return o; }};
}
const asked = [];
const mock = http.createServer((q, r) => { let b = ""; q.on("data", c => b += c); q.on("end", () => { const j = JSON.parse(b || "{}"); asked.push(j); const morning = /morning check-in note/.test(JSON.stringify(j.system || "") + JSON.stringify(j.messages || ""));
  r.writeHead(200, {"Content-Type": "application/json"}); r.end(JSON.stringify({stop_reason: "end_turn", usage: {input_tokens: 10, output_tokens: 10}, content: [{type: "text", text: morning ? '{"headline":"Easy day","lines":["You slept well.","Easy run today."]}' : '{"answer":"Easy run today.","actions":[{"type":"open","screen":"fuel"},{"type":"open","screen":"weather"}]}'}]})); }); });
await new Promise(r => mock.listen(0, "127.0.0.1", r));
const DB = memoryD1(), HELD = {DB, OWNER_EMAIL: "owner@hide.test", APP_URL: "https://app.milesetapp.com", OUTBOX_URL: "http://127.0.0.1:1/none", ANTHROPIC_API_KEY: "test-key", ANTHROPIC_URL: "http://127.0.0.1:" + mock.address().port + "/v1/messages"}, OPEN = {...HELD, BUILD13_OPEN: "hidefood"};
const call = async (env, m, path, tok, body) => { const r = await worker.fetch(new Request("https://hybrid-api.hybridapp.workers.dev" + path, {method: m, headers: {Origin: "https://app.milesetapp.com", "Content-Type": "application/json", ...(tok ? {Authorization: "Bearer " + tok} : {})}, body: body ? JSON.stringify(body) : undefined}), env, {waitUntil: p => { p && p.catch && p.catch(() => {}); }}); return {s: r.status, j: await r.json().catch(() => ({}))}; };
const day = n => new Date(Date.now() + n * 864e5).toLocaleDateString("en-CA", {timeZone: "America/New_York"});
const NEEDLE = /fuel_target_today|calories_today_target|protein_g|no food logged/;
try {
  const su = await call(HELD, "POST", "/api/signup", null, {email: "a@hide.test", password: "Password123!", name: "Alex", agree: true, adult: true}), tok = su.j.token, id = su.j.user.id;
  await DB.prepare("INSERT OR REPLACE INTO profiles (user_id, data, updated) VALUES (?, ?, ?)").bind(id, JSON.stringify({name: "Alex", goal: "half", raceDate: day(80), goalSec: 6300, weekly: 24, longest: 8, prDist: "10k", prSec: 2880, days: [0, 1, 3, 5, 6], longDay: 6, lifts: 2, liftDays: [1, 4], weight: 182, heightIn: 70, age: 27, sex: "m", start: day(-20), built: day(-20), pv: 4}), new Date().toISOString()).run();
  await DB.prepare("INSERT OR REPLACE INTO settings (user_id, data) VALUES (?, ?)").bind(id, JSON.stringify({ai: true, tz: "America/New_York"})).run();
  let r = await call(OPEN, "GET", "/api/me", tok);
  ok(r.j.settings.show_food === true && r.j.features.hidefood === true, "shown by default; open to everyone once it's released", JSON.stringify(r.j.features));
  ok((await call(HELD, "GET", "/api/me", tok)).j.features.hidefood === false, "held for members until then");
  const ask = async env => { asked.length = 0; const x = await call(env, "POST", "/api/ask", tok, {q: "What should I do today?"}); return {x, sent: JSON.stringify(asked[0] || {})}; };
  let a = await ask(OPEN); ok(a.x.s === 200 && NEEDLE.test(a.sent) && !/HAS HIDDEN FOOD/.test(a.sent), "food on: the coach knows the food target, as before", JSON.stringify(a.x));
  r = await call(OPEN, "PUT", "/api/settings", tok, {show_food: "no"}); ok(r.j.settings.show_food === true, "only true or false is taken");
  r = await call(OPEN, "PUT", "/api/settings", tok, {show_food: false}); ok(r.j.settings.show_food === false, "the switch is saved");
  a = await ask(OPEN); ok(a.x.s === 200 && !NEEDLE.test(a.sent) && /HAS HIDDEN FOOD/.test(a.sent), "food off: the coach gets no food numbers and is told not to bring food up");
  ok(JSON.stringify(a.x.j.actions) === '[{"type":"open","screen":"weather"}]', "and can't send them to a food screen", JSON.stringify(a.x.j.actions));
  a = await ask(HELD); ok(NEEDLE.test(a.sent), "while held, the saved setting changes nothing");
  asked.length = 0; r = await call(OPEN, "PUT", "/api/checkin", tok, {date: day(0), sleep_h: 7, sleep_q: 4, soreness: 2, energy: 4, stress: 2});
  if (!asked.length) r = await call(OPEN, "POST", "/api/checkin", tok, {date: day(0), sleep_h: 7, sleep_q: 4, soreness: 2, energy: 4, stress: 2});
  await new Promise(z => setTimeout(z, 400)); const mn = asked.map(x => JSON.stringify(x)).find(x => /morning check-in note/.test(x));
  ok(mn && !NEEDLE.test(mn) && /Two separate array items/.test(mn), "the morning note is asked for two lines, with no food numbers", mn ? mn.slice(0, 300) : "no note asked for: " + r.s + " " + JSON.stringify(r.j).slice(0, 200));
  ok(noFood("Walk, eat well, sleep early.") === "Walk, sleep early." && noFood("Easy or rest today. Walk, stretch, eat.") === "Easy or rest today. Walk, stretch." && noFood("Easy run today. Fuel up first.") === "Easy run today.", "phone notifications lose the words about eating and keep the rest");
} catch(e){ ok(false, "ran to the end", e.stack); } finally { mock.close(); }
console.log(failed ? failed + " FAILED" : "All passed"); process.exit(failed ? 1 : 0);
