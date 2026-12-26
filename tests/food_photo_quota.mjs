// A photo where no food is found gives a free member their one photo of the day back (Dec 26, 2026, Boss: "Build all three").
// Runs the real server code in memory with a stand-in AI: nothing is sent or paid for.
//   cd api && node ../tests/food_photo_quota.mjs      (in PR checks through tests/webhooks.mjs)
import http from "node:http";
import {readdirSync, readFileSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
import {join, dirname} from "node:path";
import {fileURLToPath} from "node:url";
import worker from "../api/worker.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
let failed = 0;
const ok = (cond, msg) => { console.log((cond ? "ok " : "::error::") + "food photo quota: " + msg); if (!cond) failed++; };

function memoryD1(){
  const raw = new DatabaseSync(":memory:");
  const wrap = (sql, params = []) => { const st = raw.prepare(sql); return {
    bind: (...a) => wrap(sql, a),
    async first(col){ const r = st.get(...params); return r ? (col ? r[col] : r) : null; },
    async all(){ return {results: st.all(...params), success: true}; },
    async run(){ if (/^\s*(SELECT|WITH|PRAGMA)\b/i.test(sql)) return this.all(); const i = st.run(...params); return {success: true, results: [], meta: {changes: Number(i.changes)}}; }}; };
  for (const f of readdirSync(join(ROOT, "api/migrations")).filter(x => x.endsWith(".sql")).sort()) raw.exec(readFileSync(join(ROOT, "api/migrations", f), "utf8"));
  return {prepare: sql => wrap(sql), exec: async sql => raw.exec(sql), batch: async list => { const out = []; for (const s of list) out.push(await s.run()); return out; }};
}

const says = text => ({status: 200, body: {stop_reason: "end_turn", content: [{type: "text", text}], usage: {input_tokens: 10, output_tokens: 10}}});
const GOOD = says('{"items":[{"name":"2 eggs","cal":140,"protein":12,"carbs":1,"fat":10}],"note":""}');
const EMPTY = says('{"items":[],"note":"No food in this photo"}');
const NAMELESS = says('{"items":[{"name":"","cal":0}],"note":""}');
const PROSE = says("I can't see any food in this photo.");
const BUSY = {status: 529, body: {type: "error", error: {type: "overloaded_error", message: "Overloaded"}}};
let script = [], calls = 0;
const mock = http.createServer((req, res) => { req.resume(); req.on("end", () => { calls++; const a = script.shift() || GOOD; res.writeHead(a.status, {"Content-Type": "application/json"}); res.end(JSON.stringify(a.body)); }); });
await new Promise(r => mock.listen(0, "127.0.0.1", r));
const DB = memoryD1();
const base = {DB, OWNER_EMAIL: "owner@quota.test", APP_URL: "https://app.milesetapp.com", OUTBOX_URL: "http://127.0.0.1:1/none", ANTHROPIC_API_KEY: "test-key", ANTHROPIC_URL: "http://127.0.0.1:" + mock.address().port + "/v1/messages"};
const ON = {...base, PAYWALL_ENABLED: "1"}, OFF = {...base, PAYWALL_ENABLED: "0"};
async function call(env, method, path, tok, body){
  const r = await worker.fetch(new Request("https://hybrid-api.hybridapp.workers.dev" + path, {method, headers: {Origin: "https://app.milesetapp.com", "Content-Type": "application/json", ...(tok ? {Authorization: "Bearer " + tok} : {})}, body: body ? JSON.stringify(body) : undefined}), env, {waitUntil: p => Promise.resolve(p).catch(() => {})});
  return {s: r.status, j: await r.json().catch(() => ({}))};
}
async function member(name, set = ""){
  const r = await call(ON, "POST", "/api/signup", null, {email: name + "@quota.test", password: "Password123!", name, agree: true, adult: true});
  const id = r.j.user.id;
  await DB.prepare("UPDATE users SET created = '2027-02-01T00:00:00.000Z'" + set + " WHERE id = ?").bind(id).run();
  await DB.prepare("INSERT OR REPLACE INTO settings (user_id, data) VALUES (?, ?)").bind(id, JSON.stringify({ai: true, tz: "America/New_York"})).run();
  const count = async table => (await DB.prepare("SELECT COALESCE(SUM(count), 0) AS n FROM " + table + " WHERE user_id = ?").bind(id).first()).n;
  return {id, photos: () => count("food_photo_usage"), reads: () => count("ai_usage"),
    photo: (steps, env = ON) => { script = [...steps]; return call(env, "POST", "/api/food/analyze", r.j.token, {image: "aGVsbG8="}); },
    text: steps => { script = [...steps]; return call(ON, "POST", "/api/food/analyze", r.j.token, {text: "2 eggs"}); },
    me: () => call(ON, "GET", "/api/me", r.j.token)};
}

try {
  await member("owner");
  const a = await member("free");
  let r = await a.photo([EMPTY]);
  ok(r.s === 200 && r.j.items.length === 0 && await a.photos() === 0, "no food found: the free photo is given back (" + await a.photos() + " used)");
  ok(await a.reads() === 1, "that read still counts toward the 30 a day, so the cost stays capped (" + await a.reads() + ")");
  ok((await a.me()).j.food_photos.remaining === 1, "the app is told one photo is left");
  r = await a.photo([NAMELESS]);
  ok(r.s === 200 && r.j.items.length === 0 && await a.photos() === 0, "a food without a name is no food either");
  r = await a.photo([PROSE, PROSE]);
  ok(r.s === 502 && await a.photos() === 0 && await a.reads() === 3, "an answer in words instead of a food list gives the photo back too, and the read counts");
  r = await a.photo([BUSY, BUSY]);
  ok(r.s === 502 && await a.photos() === 0 && await a.reads() === 3, "a busy AI gives both back, as before");
  r = await a.photo([GOOD]);
  ok(r.s === 200 && r.j.items.length === 1 && await a.photos() === 1, "the next photo with food works and uses the free photo");
  let c = calls; r = await a.photo([GOOD]);
  ok(r.s === 402 && r.j.code === "PAYWALL" && calls === c && await a.photos() === 1, "a second photo with food still asks for Pro, with no AI call");
  r = await a.text([EMPTY]);
  ok(r.s === 200 && await a.photos() === 1, "a typed meal with nothing found doesn't hand out an extra photo");

  // a photo with no food can't be sent for ever: the 30 reads a day still stop it
  const b = await member("many");
  for (let i = 0; i < 30; i++) await b.photo([EMPTY]);
  c = calls; r = await b.photo([EMPTY]);
  ok(r.s === 429 && calls === c && await b.reads() === 30 && await b.photos() === 0, "after 30 empty photos in a day the next is refused before the AI is asked (" + r.s + ")");

  // two photos at the same moment: only one free photo exists
  const d = await member("twice");
  const both = await Promise.all([d.photo([GOOD, GOOD]), d.photo([GOOD, GOOD])]);
  ok(both.map(x => x.s).sort().join() === "200,402" && await d.photos() === 1, "two photos at once: one goes through (" + both.map(x => x.s) + ")");

  for (const [name, set] of [["paid", ", plan = 'paid', source = 'stripe', expires_at = '2099-01-01T00:00:00.000Z'"], ["founder", ", plan = 'founding'"]]){
    const p = await member(name, set);
    await p.photo([EMPTY]); await p.photo([GOOD]); r = await p.photo([GOOD]);
    ok(r.s === 200 && await p.photos() === 0 && await p.reads() === 3, name + " members: nothing changes (" + r.s + ", " + await p.reads() + " reads)");
  }
  const e = await member("before");
  await e.photo([EMPTY], OFF); r = await e.photo([GOOD], OFF);
  ok(r.s === 200 && await e.photos() === 0 && await e.reads() === 2, "before January 1 nothing changes");
} catch(e){ ok(false, "test crashed: " + (e && e.stack || e)); }
mock.close();
console.log(failed ? failed + " food photo quota check(s) failed" : "food photo quota: all checks pass");
process.exit(failed ? 1 : 0);
