// Local Load Test: 100 concurrent sign-ups + meal log + Today (x10 rounds = 1,000 users),
// 100 concurrent sign-ins, 100 concurrent food photo uploads, and duplicate-race checks.
// Runs purely locally against a throwaway SQLite file in OS temp dir, mock AI, and fake email. NEVER hits prod.
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import worker from "../api/worker.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "mileset-load-"));
const dbPath = path.join(tmpDir, "load.sqlite");

const raw = new DatabaseSync(dbPath);
raw.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 5000;");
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

// Realistic Wrangler rate limiter simulator matching api/wrangler.toml: LIMITER = 10/60s, APPLE_LIMITER = 120/60s
function makeLimiter(maxPerMin){
  const buckets = new Map();
  return {
    async limit({ key }){
      const nowMs = Date.now();
      const arr = (buckets.get(key) || []).filter(t => t > nowMs - 60_000);
      if (arr.length >= maxPerMin){ buckets.set(key, arr); return { success: false }; }
      arr.push(nowMs);
      buckets.set(key, arr);
      return { success: true };
    },
    reset(){ buckets.clear(); }
  };
}

let aiCalls = 0, mailCalls = 0;
const mockExt = http.createServer((req, res) => {
  req.on("data", () => {});
  req.on("end", () => {
    if (req.url === "/emails"){ mailCalls++; res.writeHead(200, {"Content-Type": "application/json"}); return res.end('{"id":"fake"}'); }
    aiCalls++;
    res.writeHead(200, {"Content-Type": "application/json"});
    res.end(JSON.stringify({ content: [{ type: "text", text: JSON.stringify({ items: [{ name: "Bowl", cal: 500, protein: 35, carbs: 55, fat: 14 }], note: "" }) }], usage: { input_tokens: 10, output_tokens: 10 } }));
  });
});
await new Promise(r => mockExt.listen(0, "127.0.0.1", r));
const EXT = "http://127.0.0.1:" + mockExt.address().port;

const limiter = makeLimiter(10);
const appleLimiter = makeLimiter(120);
const env = {
  DB: db,
  LIMITER: limiter,
  APPLE_LIMITER: appleLimiter,
  PAYWALL_ENABLED: "0",
  APP_URL: "https://app.milesetapp.com",
  OUTBOX_URL: "http://127.0.0.1:1/none",
  RESEND_API_KEY: "re_test_fake",
  RESEND_URL: EXT + "/emails",
  ANTHROPIC_API_KEY: "sk-ant-mock",
  ANTHROPIC_URL: EXT + "/v1/messages",
};
const ctx = { waitUntil(p){ return Promise.resolve(p).catch(() => {}); } };

async function hit(method, p, { tok, body, ip = "198.51.100.1" } = {}){
  const t0 = performance.now();
  const headers = { Origin: "https://app.milesetapp.com", "CF-Connecting-IP": ip };
  if (tok) headers.Authorization = "Bearer " + tok;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  try {
    const r = await worker.fetch(new Request("https://hybrid-api.hybridapp.workers.dev" + p, {
      method, headers, body: body === undefined ? undefined : JSON.stringify(body),
    }), env, ctx);
    await r.arrayBuffer();
    return { status: r.status, ms: performance.now() - t0 };
  } catch (e){
    return { status: 599, ms: performance.now() - t0, err: String(e && e.message || e) };
  }
}
const pct = (arr, q) => {
  if (!arr.length) return 0;
  const s = arr.slice().sort((a, b) => a - b);
  return +s[Math.min(s.length - 1, Math.floor(s.length * q))].toFixed(1);
};
function summarize(label, list){
  const times = list.map(x => x.ms);
  const okCount = list.filter(x => x.status >= 200 && x.status < 300).length;
  const rate429 = list.filter(x => x.status === 429).length;
  const err409 = list.filter(x => x.status === 409).length;
  const err5xx = list.filter(x => x.status >= 500).length;
  const errOther = list.filter(x => x.status >= 400 && x.status !== 429 && x.status !== 409).length;
  return {
    label, n: list.length, ok: okCount,
    rate429, err409, err5xx, errOther,
    errRatePct: +(((list.length - okCount) / list.length) * 100).toFixed(2),
    p50Ms: pct(times, 0.5), p95Ms: pct(times, 0.95), maxMs: pct(times, 1),
  };
}

try {
  // Seed 1st user as owner
  await hit("POST", "/api/signup", { body: { email: "owner@load.test", password: "Password123!", name: "Owner", agree: true }, ip: "198.51.100.0" });
  limiter.reset();

  const signupAll = [], mealAll = [], meAll = [], tokens = [];
  const today = new Date().toISOString().slice(0, 10);

  // 1. 10 rounds x 100 concurrent sign-ups + meal log + GET /api/me (distinct IPs)
  for (let round = 0; round < 10; round++){
    const roundRes = await Promise.all(Array.from({ length: 100 }, async (_, idx) => {
      const uid = `r${round}u${idx}`;
      const ip = `10.${round}.${idx >> 4}.${(idx % 16) + 1}`;
      const su = await hit("POST", "/api/signup", {
        body: { email: `${uid}@load.test`, password: "Password123!", name: uid, agree: true, referral_code: "runclub" },
        ip,
      });
      signupAll.push(su);
      let tok = null;
      if (su.status === 200){
        const r = await worker.fetch(new Request("https://hybrid-api.hybridapp.workers.dev/api/login", {
          method: "POST",
          headers: { Origin: "https://app.milesetapp.com", "Content-Type": "application/json", "CF-Connecting-IP": `10.99.${round}.${idx + 1}` },
          body: JSON.stringify({ email: `${uid}@load.test`, password: "Password123!" }),
        }), env, ctx);
        const j = await r.json().catch(() => ({}));
        tok = j.token;
        if (tok) tokens.push({ tok, email: `${uid}@load.test`, ip });
      }
      if (tok){
        mealAll.push(await hit("POST", "/api/food", { tok, body: { date: today, meal: "Lunch", items: [{ name: "Load Bowl", cal: 550, protein: 35, carbs: 60, fat: 15 }] }, ip }));
        meAll.push(await hit("GET", "/api/me", { tok, ip }));
      }
    }));
    void roundRes;
  }

  // 2. Shared-IP event test: 100 real people signing up simultaneously from ONE run-club/expo Wi-Fi IP
  limiter.reset();
  const sharedIpSignups = await Promise.all(Array.from({ length: 100 }, (_, i) =>
    hit("POST", "/api/signup", {
      body: { email: `expo${i}@load.test`, password: "Password123!", name: `Expo ${i}`, agree: true },
      ip: "203.0.113.55",
    })
  ));

  // 3. 100 concurrent sign-ins across distinct accounts
  limiter.reset();
  const loginSample = tokens.slice(0, 100);
  const logins = await Promise.all(loginSample.map((u, i) =>
    hit("POST", "/api/login", { body: { email: u.email, password: "Password123!" }, ip: `172.16.0.${(i % 200) + 1}` })
  ));

  // 4. 100 concurrent food photo uploads (mocked AI)
  limiter.reset();
  const photoSample = tokens.slice(100, 200);
  const photos = await Promise.all(photoSample.map((u, i) =>
    hit("POST", "/api/food/analyze", { tok: u.tok, body: { image: "aGVsbG8=" }, ip: `172.17.0.${(i % 200) + 1}` })
  ));

  // 5. Duplicate-email race: 10 concurrent signups for the exact same email
  limiter.reset();
  const dupEmail = "race-dup@load.test";
  const dupRace = await Promise.all(Array.from({ length: 10 }, (_, i) =>
    hit("POST", "/api/signup", { body: { email: dupEmail, password: "Password123!", name: "Race", agree: true }, ip: `192.0.2.${i + 1}` })
  ));
  const dupRows = (await db.prepare("SELECT COUNT(*) AS n FROM users WHERE email = ?").bind(dupEmail).first()).n;

  const summary = {
    signup10x100: summarize("10x100 Signups (distinct IPs)", signupAll),
    meal1000: summarize("1,000 Meal Logs", mealAll),
    me1000: summarize("1,000 Today Loads (/api/me)", meAll),
    sharedIp100: summarize("100 Concurrent Signups (single shared IP)", sharedIpSignups),
    logins100: summarize("100 Concurrent Sign-ins", logins),
    photos100: summarize("100 Concurrent Photo Uploads (mock AI)", photos),
    dupRace: { ...summarize("10-way Duplicate Email Race", dupRace), dbRowCount: dupRows },
    fakeEmailsCaptured: mailCalls,
    mockAiCalls: aiCalls,
  };
  console.log(JSON.stringify(summary, null, 2));
} finally {
  mockExt.close();
  try { raw.close(); } catch{}
  try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch{}
}
