// Food-read reliability and parsing test (Dec 19, 2026: ai_food failures).
// Runs the real Worker against an in-memory D1 database (all migrations) and a stand-in HTTP AI (no network, no spend).
// Checks:
//   - low thinking effort (output_config.effort = "low") and max_tokens >= 3000, with 400 fallback only when effort/output_config is rejected
//   - max_tokens cut-off retries once and refunds daily/photo quotas if both tries truncate (unlike end_turn prose)
//   - response parsing handles prose with extra braces, bare JSON arrays, thinking blocks, null items, and null JSON bodies
//   - PNG/WebP image bytes get their real media_type and base64 whitespace is stripped before calling Anthropic
//   - AI coach off (ai=false or AI_ASK_ALL=1 unasked) does not block /api/food/analyze
//   - ai_food event rows stay privacy-safe (safeDetail)
// Run: node tests/food_reads.mjs
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import worker from "../api/worker.js";
import { safeDetail } from "../api/events_safe.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
let failed = 0;
const ok = (cond, msg) => { console.log((cond ? "ok " : "::error::") + "food reads: " + msg); if (!cond) failed++; };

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

let script = [];
const seen = [];
const mockSrv = http.createServer((req, res) => {
  let b = "";
  req.on("data", c => b += c);
  req.on("end", () => {
    try { seen.push(JSON.parse(b)); } catch(e){ seen.push({bad: b}); }
    const step = script.shift() || {status: 200, body: {stop_reason: "end_turn", content: [{type: "text", text: '{"items":[{"name":"2 eggs","cal":140,"protein":12,"carbs":1,"fat":10}],"note":"ok"}'}]}};
    res.writeHead(step.status || 200, {"Content-Type": "application/json"});
    res.end(typeof step.body === "string" ? step.body : JSON.stringify(step.body));
  });
});
await new Promise(r => mockSrv.listen(0, "127.0.0.1", r));
const mockUrl = "http://127.0.0.1:" + mockSrv.address().port + "/v1/messages";

const db = openSqliteD1();
const env = {
  DB: db,
  OWNER_EMAIL: "owner@food-reads.test",
  APP_URL: "https://app.milesetapp.com",
  OUTBOX_URL: "http://127.0.0.1:1/none",
  ANTHROPIC_API_KEY: "test-key",
  ANTHROPIC_URL: mockUrl,
  AI_ASK_ALL: "1",
  PAYWALL_ENABLED: "1",
};
const ctx = { waitUntil(p){ return Promise.resolve(p).catch(() => {}); } };
const call = async (m, p, tok, data) => {
  const headers = {Origin: "https://app.milesetapp.com"};
  if (tok) headers.Authorization = "Bearer " + tok;
  if (data !== undefined) headers["Content-Type"] = "application/json";
  const r = await worker.fetch(new Request("https://hybrid-api.hybridapp.workers.dev" + p, {
    method: m, headers, body: data === undefined ? undefined : JSON.stringify(data),
  }), env, ctx);
  return {status: r.status, body: await r.json().catch(() => ({}))};
};
const analyze = async (tok, payload, steps) => {
  script = [...steps];
  const c0 = seen.length;
  const r = await call("POST", "/api/food/analyze", tok, payload);
  return {...r, calls: seen.length - c0, sent: seen.slice(c0)};
};
const quotaSum = uid => db.raw.prepare("SELECT COALESCE(SUM(count), 0) AS n FROM ai_usage WHERE user_id = ?").get(uid).n;
const photoSum = uid => db.raw.prepare("SELECT COALESCE(SUM(count), 0) AS n FROM food_photo_usage WHERE user_id = ?").get(uid).n;

try {
  // Seed non-founding member (after 2027 so free paywall rules apply too)
  const su = await call("POST", "/api/signup", null, {email: "member@food-reads.test", password: "Password123!", name: "Food Tester", agree: true, adult: true});
  ok(su.status === 200 && !!su.body.token, "signed up test member");
  const tok = su.body.token, uid = su.body.user.id;
  db.raw.prepare("UPDATE users SET created = '2027-02-01T00:00:00.000Z' WHERE id = ?").run(uid);

  // 1. AI coach off / unasked (AI_ASK_ALL=1) still allows /api/food/analyze
  let r = await analyze(tok, {text: "2 eggs"}, [{}]);
  ok(r.status === 200 && r.body.items?.[0]?.name === "2 eggs", "unasked member (AI_ASK_ALL=1) can still analyze food");
  ok(r.sent[0].max_tokens >= 3000 && r.sent[0].output_config?.effort === "low", "requests low thinking effort and >=3000 max_tokens");

  await call("PUT", "/api/settings", tok, {ai: false});
  const askOff = await call("POST", "/api/ask", tok, {q: "Hi?"});
  ok(askOff.status === 403, "AI coach off still blocks /api/ask");
  r = await analyze(tok, {text: "toast"}, [{}]);
  ok(r.status === 200 && r.body.items?.[0]?.name === "2 eggs", "AI coach off does not block /api/food/analyze");

  // 2. output_config rejected with 400 -> retries once without output_config and succeeds
  r = await analyze(tok, {text: "oatmeal"}, [
    {status: 400, body: {type: "error", error: {type: "invalid_request_error", message: "output_config: Extra inputs are not permitted"}}},
    {status: 200, body: {stop_reason: "end_turn", content: [{type: "text", text: '{"items":[{"name":"Oatmeal","cal":150,"protein":5,"carbs":27,"fat":3}],"note":""}'}]}},
  ]);
  ok(r.status === 200 && r.calls === 2 && !r.sent[1].output_config && r.body.items?.[0]?.name === "Oatmeal", "falls back without output_config when model rejects effort");

  // 3. Real 400 (bad image) is NOT retried and refunds quota
  const qBefore400 = quotaSum(uid);
  r = await analyze(tok, {text: "bad"}, [{status: 400, body: {type: "error", error: {type: "invalid_request_error", message: "bad image"}}}]);
  ok(r.status === 502 && r.calls === 1 && quotaSum(uid) === qBefore400, "real 400 is not retried and refunds daily read");

  // 4. max_tokens truncation: retries once and succeeds; if both tries truncate, refunds daily + photo quota
  const validPngB64 = Buffer.concat([Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]), Buffer.alloc(16, 1)]).toString("base64");
  const spacedPng = validPngB64.slice(0, 12) + "\n  " + validPngB64.slice(12);
  const qBeforeCut = quotaSum(uid), pBeforeCut = photoSum(uid);
  r = await analyze(tok, {image: spacedPng, mediaType: "image/jpeg"}, [
    {status: 200, body: {stop_reason: "max_tokens", content: [{type: "thinking", thinking: "long..."}, {type: "text", text: '{"items":[{"name":"Partial'}]}},
    {status: 200, body: {stop_reason: "max_tokens", content: [{type: "thinking", thinking: "long..."}]}},
  ]);
  ok(r.status === 502 && r.calls === 2 && /try again in a minute/i.test(r.body.error || "") && quotaSum(uid) === qBeforeCut && photoSum(uid) === pBeforeCut,
    "max_tokens truncation on both tries refunds daily and photo quota");
  // Check PNG sniffing + whitespace stripping on the sent payload
  const imgPart = r.sent[0].messages?.[0]?.content?.find(c => c.type === "image");
  ok(imgPart?.source?.media_type === "image/png" && !/\s/.test(imgPart?.source?.data || ""),
    "PNG bytes override mismatched JPEG mediaType and base64 whitespace is stripped");

  // WebP sniffing
  const validWebpB64 = Buffer.from([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 1, 2, 3, 4]).toString("base64");
  r = await analyze(tok, {image: validWebpB64}, [{}]);
  const webpPart = r.sent[0].messages?.[0]?.content?.find(c => c.type === "image");
  ok(r.status === 200 && webpPart?.source?.media_type === "image/webp", "WebP bytes sniffed as image/webp when mediaType omitted");

  // 5. Response parsing edge cases
  // 5a. Prose with extra braces before and after JSON + thinking block + null item in items
  r = await analyze(tok, {text: "salad"}, [{status: 200, body: {stop_reason: "end_turn", content: [
    {type: "thinking", thinking: "considering portion"},
    {type: "text", text: 'Here is {approx} estimate:\n```json\n{"items":[null,{"name":"Greek salad","cal":320,"protein":12,"carbs":14,"fat":24}],"note":"dressed"}\n```\nHope {this} helps!'},
  ]}}]);
  ok(r.status === 200 && r.body.items?.length === 1 && r.body.items[0].name === "Greek salad", "parses JSON surrounded by prose containing braces and null items");

  // 5b. Bare JSON array (single item and multi-item)
  r = await analyze(tok, {text: "banana"}, [{status: 200, body: {stop_reason: "end_turn", content: [{type: "text", text: '[{"name":"Banana","cal":105,"protein":1,"carbs":27,"fat":0}]'}]}}]);
  ok(r.status === 200 && r.body.items?.length === 1 && r.body.items[0].name === "Banana", "parses single-item bare JSON array");

  r = await analyze(tok, {text: "eggs and toast"}, [{status: 200, body: {stop_reason: "end_turn", content: [{type: "text", text: '[{"name":"2 eggs","cal":140,"protein":12,"carbs":1,"fat":10},{"name":"Toast","cal":80,"protein":3,"carbs":14,"fat":1}]'}]}}]);
  ok(r.status === 200 && r.body.items?.length === 2 && r.body.items[1].name === "Toast", "parses multi-item bare JSON array");

  // 5c. null upstream JSON body never crashes with 500
  r = await analyze(tok, {text: "mystery"}, [{status: 200, body: "null"}, {status: 200, body: "null"}]);
  ok(r.status === 502, "null upstream JSON body returns 502 instead of 500 (" + r.status + ")");

  // 6. All logged ai_food events use privacy-safe codes
  const ev = db.raw.prepare("SELECT ok, detail FROM events WHERE kind = 'ai_food'").all();
  ok(ev.some(e => e.ok === 1) && ev.some(e => e.ok === 0), "logged both ok and failed ai_food events");
  ok(ev.every(e => e.detail === null || safeDetail(e.detail) === e.detail), "every ai_food event detail passes safeDetail");
} catch(e){
  ok(false, "test crashed: " + (e && e.stack || e));
} finally {
  mockSrv.close();
}
console.log(failed ? failed + " food reads check(s) failed" : "ALL PASS");
process.exit(failed ? 1 : 0);
