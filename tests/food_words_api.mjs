// Food words, server half (Dec 30, 2026, Boss: "Send both to MILESET"): a food's name can be 200 characters, and "Update estimate"
// sends the member's new words plus the food they correct. The real server code in memory, a stand-in AI: nothing is sent or paid for.
//   node tests/food_words_api.mjs
import http from "node:http";
import {readdirSync, readFileSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
import {join, dirname} from "node:path";
import {fileURLToPath} from "node:url";
import worker from "../api/worker.js";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
let failed = 0; const ok = (c, m, d) => { console.log((c ? "ok " : "::error::") + "food words: " + m + (c || d === undefined ? "" : "  " + JSON.stringify(d))); if (!c) failed++; };
const raw = new DatabaseSync(":memory:");
for (const f of readdirSync(join(ROOT, "api/migrations")).filter(x => x.endsWith(".sql")).sort()) raw.exec(readFileSync(join(ROOT, "api/migrations", f), "utf8"));
const wrap = (sql, params = []) => { const st = raw.prepare(sql); return {bind: (...a) => wrap(sql, a),
  async first(col){ const r = st.get(...params); return r ? (col ? r[col] : r) : null; }, async all(){ return {results: st.all(...params), success: true}; },
  async run(){ if (/^\s*(SELECT|WITH|PRAGMA)\b/i.test(sql)) return this.all(); const i = st.run(...params); return {success: true, results: [], meta: {changes: Number(i.changes)}}; }}; };
const DB = {prepare: s => wrap(s), exec: async s => raw.exec(s), batch: async l => { const o = []; for (const s of l) o.push(await s.run()); return o; }};
const LONG = "Homemade pumpkin coffee cake with a brown sugar and oat streusel topping, 4 slices (~75 g each), plus a small pat of salted butter";
const asked = []; let answer = "";
const mock = http.createServer((q, s) => { let b = ""; q.on("data", d => b += d); q.on("end", () => { asked.push(JSON.parse(b)); s.writeHead(200, {"Content-Type": "application/json"}); s.end(JSON.stringify({stop_reason: "end_turn", content: [{type: "text", text: answer}], usage: {input_tokens: 10, output_tokens: 10}})); }); });
await new Promise(r => mock.listen(0, "127.0.0.1", r));
const env = {DB, OWNER_EMAIL: "owner@words.test", APP_URL: "https://app.milesetapp.com", OUTBOX_URL: "http://127.0.0.1:1/none", ANTHROPIC_API_KEY: "test-key", ANTHROPIC_URL: "http://127.0.0.1:" + mock.address().port + "/v1/messages", PAYWALL_ENABLED: "1"};
const call = async (method, path, tok, body) => { const r = await worker.fetch(new Request("https://hybrid-api.hybridapp.workers.dev" + path, {method, headers: {Origin: "https://app.milesetapp.com", "Content-Type": "application/json", ...(tok ? {Authorization: "Bearer " + tok} : {})}, body: body ? JSON.stringify(body) : undefined}), env, {waitUntil(){}}); return {s: r.status, j: await r.json().catch(() => ({}))}; };
const said = () => asked.at(-1).messages[0].content.map(c => c.text || "[" + c.type + "]").join("\n");
try {
  const up = n => call("POST", "/api/signup", null, {email: n + "@words.test", password: "Password123!", name: n, agree: true, adult: true});
  const own = (await up("owner")).j, mem = (await up("member")).j, T = mem.token;
  raw.prepare("UPDATE users SET created = '2027-02-01T00:00:00.000Z' WHERE id = ?").run(mem.user.id);
  const feats = async t => (await call("GET", "/api/me", t)).j.features;
  ok((await feats(own.token)).foodwords === true && (await feats(T)).foodwords === false, "held: the owner has it early, a member doesn't");
  env.BUILD13_OPEN = "all"; ok((await feats(T)).foodwords === false, "opening Build 13 doesn't open it");
  env.BUILD14_OPEN = "all"; ok((await feats(T)).foodwords === true, "BUILD14_OPEN opens it");
  delete env.BUILD13_OPEN; delete env.BUILD14_OPEN;

  let r = await call("POST", "/api/food", T, {date: "2027-02-02", meal: "Snack", items: [{name: LONG, cal: 880, protein: 12, carbs: 120, fat: 38}]});
  ok(r.s === 200 && r.j.items[0].name === LONG, "a long food is saved whole", r.j.items);
  ok(raw.prepare("SELECT name FROM food").get().name === LONG, "and stored whole");
  r = await call("POST", "/api/food", T, {date: "2027-02-02", meal: "Snack", items: [{name: "x".repeat(900), cal: 1}]});
  ok(r.j.items[0].name.length === 200, "never longer than 200", r.j.items[0].name.length);

  answer = JSON.stringify({items: [{name: LONG, cal: 880, protein: 12, carbs: 120, fat: 38}], note: ""});
  r = await call("POST", "/api/food/analyze", T, {text: LONG, was: {name: "Coffee cake, 3 slices", cal: 660, protein: 9, carbs: 90, fat: 28}});
  ok(r.s === 200 && r.j.items[0].name === LONG, "a read gives long names back whole", r.j);
  ok(said().includes(LONG) && said().includes("Coffee cake, 3 slices") && said().includes("660"), "the AI gets the new words and the food they correct", said());
  const n = t => raw.prepare("SELECT COALESCE(SUM(count), 0) AS n FROM " + t).get().n;
  ok(n("ai_usage") === 1 && n("food_photo_usage") === 0, "it uses one of the day's reads and no free photo");
  await call("POST", "/api/food/analyze", T, {text: "2 eggs"});
  ok(said() === "What I ate: 2 eggs", "a normal typed read is unchanged", said());
  for (const was of ["x", 7, [], {name: 5}, {cal: 100}, null]) await call("POST", "/api/food/analyze", T, {text: "2 eggs", was});
  ok(asked.slice(-6).every(a => a.messages[0].content[0].text === "What I ate: 2 eggs"), "a broken correction is ignored");
  await call("POST", "/api/food/analyze", T, {text: "2 eggs", was: {name: "y".repeat(5000), cal: 1e9}});
  ok(said().length < 700, "a huge correction is cut", said().length);
} catch(e){ ok(false, "test crashed: " + (e && e.stack || e)); }
mock.close(); console.log(failed ? failed + " failed" : "food words: all checks pass"); process.exit(failed ? 1 : 0);
