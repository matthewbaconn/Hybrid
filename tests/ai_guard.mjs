// AI spend guard test (Dec 4, 2026; api/ai_guard.mjs). Own local API, throwaway database and a stand-in AI that counts
// every call it receives: no real AI, no money spent. Checks, for the coach (Ask bar) and food (photo/text reads):
//   - signed out, AI coach switched off, over the daily count and over the dollar caps: refused with ZERO provider calls
//   - simultaneous requests can't all pass one check: the last free food read, raced twice, reaches the AI once;
//     a burst from one account is held to AI_USER_INFLIGHT calls in flight
//   - the global day cap refuses new calls and alerts once; the pause switch stops one feature and not the other
//   - if the quota store is down, nothing is sent
//   - a normal member still gets food reads and coach answers, and only amounts (never messages) are recorded
// Runs locally: cd api && node ../tests/ai_guard.mjs
import http from "node:http";
import {spawn, execFileSync} from "node:child_process";
import {freshDb} from "./d1_template.mjs";
import {mkdtempSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join, dirname} from "node:path";
import {fileURLToPath} from "node:url";
const HERE = dirname(fileURLToPath(import.meta.url)), APIDIR = join(HERE, "..", "api");

let failed = 0;
const ok = (cond, msg) => { console.log((cond ? "ok " : "::error::") + "ai guard: " + msg); if (!cond) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const iso = d => d.toISOString().slice(0, 10), addDays = (s, n) => iso(new Date(Date.parse(s + "T12:00:00Z") + n * 864e5));
const localDate = tz => new Intl.DateTimeFormat("en-CA", {timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit"}).format(new Date());

const FOOD = '{"items":[{"name":"2 eggs","cal":140,"protein":12,"carbs":1,"fat":10}],"note":""}';
const ASK = '{"answer":"Keep today easy and conversational.","actions":[]}';
let calls = 0, delay = 0, bodies = [];
const mock = http.createServer((req, res) => { let b = ""; req.on("data", d => b += d); req.on("end", async () => {
  calls++; bodies.push(b); if (delay) await sleep(delay);
  const sys = (() => { try { return String(JSON.parse(b).system || ""); } catch(e){ return ""; } })();
  res.writeHead(200, {"Content-Type": "application/json"});
  res.end(JSON.stringify({stop_reason: "end_turn", usage: {input_tokens: 900, output_tokens: 120}, content: [{type: "text", text: /^You estimate nutrition/.test(sys) ? FOOD : ASK}]})); }); });
const MOCK = 9921; await new Promise(r => mock.listen(MOCK, "127.0.0.1", r));

const dirs = [], devs = [];
const wr = (dir, args) => execFileSync("npx", ["wrangler", "d1", ...args], {cwd: APIDIR, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], env: {...process.env, CI: "1"}});
const sqlIn = dir => cmd => JSON.parse(wr(dir, ["execute", "hybrid", "--local", "--persist-to", dir, "--json", "--command", cmd]))[0].results;
async function server(port, vars){
  const dir = mkdtempSync(join(tmpdir(), "aiguard-")); dirs.push(dir);
  freshDb(dir, {cwd: APIDIR});
  const v = {ANTHROPIC_URL: "http://127.0.0.1:" + MOCK + "/v1/messages", ANTHROPIC_API_KEY: "test-key", AI_DAY_USD: "10", AI_USER_DAY_USD: "2", AI_USER_INFLIGHT: "2", AI_ASK_ALL: "0", ...vars};   // AI_ASK_ALL "0": these test members count as having said yes to the AI coach (wrangler.toml asks everyone first)
  const dev = spawn("npx", ["wrangler", "dev", "--port", String(port), "--inspector-port", String(port + 1000), "--local-upstream", "127.0.0.1:" + port, "--persist-to", dir,
    ...Object.entries(v).flatMap(([k, x]) => ["--var", k + ":" + x])], {cwd: APIDIR, stdio: "ignore", detached: true}); devs.push(dev);
  const API = "http://127.0.0.1:" + port;
  for (let i = 0; i < 40; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await sleep(1500); }
  const call = (token, method, path, data) => fetch(API + path, {method, headers: {"Content-Type": "application/json", Origin: "http://localhost:8000", ...(token ? {Authorization: "Bearer " + token} : {})}, body: data ? JSON.stringify(data) : undefined});
  const member = async tag => {
    const token = (await (await call(null, "POST", "/api/signup", {email: tag + "-" + Date.now() + "@example.com", password: "Ai-guard-test-123!", name: "Guard Test", agree: true, adult: true})).json()).token;
    const today = localDate("America/New_York"), dow = (new Date(today + "T12:00:00Z").getUTCDay() + 6) % 7, monday = addDays(today, -dow);
    const profile = {name: "Guard Test", goal: "half", raceDate: addDays(monday, 11 * 7 + 6), goalSec: 6240, weekly: 20, longest: 8, prDist: "10k", prSec: 2910, easyPace: null, weight: 178, goalWeight: 172, lifts: 3, liftExp: "Some", days: [1, 2, 3, 5, 6], longDay: 6};
    await call(token, "PUT", "/api/profile", {profile});
    const id = sqlIn(dir)("SELECT s.user_id AS id FROM sessions s ORDER BY s.created DESC LIMIT 1")[0].id;
    return {token, id};
  };
  return {call, member, sql: sqlIn(dir)};
}
const stopAll = () => { for (const d of devs){ try { process.kill(-d.pid); } catch(e){} } mock.close(); for (const d of dirs) rmSync(d, {recursive: true, force: true}); };
// Dec 15: the day's food reads are keyed by the member's local date (default America/New_York), not the UTC date
{ const left = 864e5 - Date.now() % 864e5; if (left < 4 * 6e4) await new Promise(r => setTimeout(r, left + 1000)); }   // the caps start over at midnight UTC: never run across it
const day = iso(new Date()), fday = localDate("America/New_York");   // day: the spend caps' UTC day; fday: the member's own day
const tried = async (fn) => { const c0 = calls; const r = await fn(); return {status: r.status, body: await r.json().catch(() => ({})), calls: calls - c0}; };

try {
  const A = await server(8801, {});
  const m = await A.member("guard");
  ok(!!m.token, "signed up a throwaway local member with a plan");
  const food = (t, text = "2 eggs") => A.call(t, "POST", "/api/food/analyze", {text});
  const ask = (t, q = "How should today feel?") => A.call(t, "POST", "/api/ask", {q});

  // normal members can use both features
  let r = await tried(() => food(m.token));
  ok(r.status === 200 && r.body.items && r.body.items[0].name === "2 eggs" && r.calls === 1, "a member's food read works (" + r.status + ", " + r.calls + " call)");
  r = await tried(() => ask(m.token));
  ok(r.status === 200 && /easy/.test(r.body.answer || "") && r.calls === 1, "a member's coach question is answered (" + r.status + ", " + r.calls + " call)");

  // spend is recorded per account and per feature, as amounts only
  const rows = A.sql("SELECT k, micros, calls FROM ai_spend ORDER BY k");
  const g = rows.find(x => x.k === "g:" + day), u = rows.find(x => x.k === "u:" + day + ":" + m.id);
  ok(g && g.calls === 2 && g.micros > 0 && g.micros < 10000, "the day's spend is settled to the real usage, not the worst case (" + (g && g.micros) + " millionths of $)");
  ok(u && u.micros === g.micros, "the account's spend matches");
  ok(rows.some(x => x.k === "f:" + day + ":food") && rows.some(x => x.k === "f:" + day + ":ask"), "spend is kept per feature");
  ok(!JSON.stringify(rows).includes("eggs") && !JSON.stringify(rows).includes("today feel"), "no food text or coach message is stored with the spend");
  ok(A.sql("SELECT COUNT(*) AS n FROM ai_inflight")[0].n === 0, "no call is left marked in flight");

  // signed out: refused, nothing sent
  for (const [name, path, data] of [["food read", "/api/food/analyze", {text: "toast"}], ["coach question", "/api/ask", {q: "hi there"}], ["meal plan", "/api/mealplan", {cal: 2500, protein: 150}], ["race search", "/api/races/search", {q: "boston marathon"}], ["coach review", "/api/review/feel", {feel: "easy", activity_id: "x"}]]){
    r = await tried(() => A.call(null, "POST", path, data));
    ok(r.status === 401 && r.calls === 0, "signed out " + name + " is refused with no AI call (" + r.status + ", " + r.calls + ")");
    r = await tried(() => A.call("f".repeat(64), "POST", path, data));
    ok(r.status === 401 && r.calls === 0, "a made-up session token is refused for " + name + " with no AI call");
  }

  // ineligible: a member who turned the AI coach off
  const off = await A.member("off");
  await A.call(off.token, "PUT", "/api/settings", {ai: false});
  r = await tried(() => ask(off.token));
  ok(r.status === 403 && r.calls === 0, "a member with the AI coach off can't reach the coach (" + r.status + ", " + r.calls + ")");
  r = await tried(() => A.call(off.token, "POST", "/api/mealplan", {cal: 2500, protein: 150}));
  ok(r.status === 403 && r.calls === 0, "or AI meal prep (" + r.status + ")");

  // over the daily counts
  const q = await A.member("quota");
  A.sql("INSERT INTO ai_usage (user_id, day, count) VALUES ('" + q.id + "', '" + fday + "', 30)");
  r = await tried(() => food(q.token));
  ok(r.status === 429 && r.calls === 0, "the 31st food read of the day is refused with no AI call (" + r.status + ", " + r.calls + ")");
  // the coach's daily count is keyed by the member's local date (default America/New_York), not the UTC date
  A.sql("INSERT INTO ai_usage (user_id, day, count) SELECT '" + q.id + "', 'ask:' || '" + new Intl.DateTimeFormat("en-CA", {timeZone: "America/New_York"}).format(new Date()) + "', 40");
  r = await tried(() => ask(q.token));
  ok(r.status === 429 && r.calls === 0, "the 41st coach question is refused with no AI call (" + r.status + ", " + r.calls + ")");

  // Dec 15 (Matthew: "Reset the daily AI limits at each member's own midnight, not UTC midnight"): a member whose own date
  // differs from the UTC date gets a fresh day at their midnight. Pick a zone that is on another date than UTC right now.
  {
    const utc = new Date().toISOString().slice(0, 10), tz = localDate("Pacific/Kiritimati") !== utc ? "Pacific/Kiritimati" : "Pacific/Pago_Pago";
    const m = await A.member("mid");
    await A.call(m.token, "PUT", "/api/settings", {tz});
    A.sql("INSERT INTO ai_usage (user_id, day, count) VALUES ('" + m.id + "', '" + utc + "', 30)");
    r = await tried(() => food(m.token));
    ok(r.status === 200 && r.calls === 1, "reads used up on the UTC date don't count against the member's own day (" + tz + ", " + r.status + ")");
    A.sql("INSERT INTO ai_usage (user_id, day, count) VALUES ('" + m.id + "', '" + localDate(tz) + "', 30) ON CONFLICT (user_id, day) DO UPDATE SET count = 30");
    r = await tried(() => food(m.token));
    ok(r.status === 429 && r.calls === 0, "a full day on the member's own date is refused (" + r.status + ")");
  }

  // duplicate: the last free read sent twice at once reaches the AI once
  const d = await A.member("dup");
  A.sql("INSERT INTO ai_usage (user_id, day, count) VALUES ('" + d.id + "', '" + fday + "', 29)");
  let c0 = calls; delay = 400;
  const both = await Promise.all([food(d.token), food(d.token)]); delay = 0;
  ok(both.map(x => x.status).sort().join() === "200,429" && calls - c0 === 1, "the last free read, sent twice at once, is answered once and refused once (" + both.map(x => x.status) + ", " + (calls - c0) + " AI call)");

  // simultaneous: a burst of 6 from one account; at most 2 in flight
  const b = await A.member("burst");
  c0 = calls; delay = 1500;
  const burst = await Promise.all(Array.from({length: 6}, (_, i) => food(b.token, "rice " + i))); delay = 0;
  const okN = burst.filter(x => x.status === 200).length, busy = burst.filter(x => x.status === 429).length;
  ok(okN === 2 && busy === 4 && calls - c0 === 2, "6 reads at once from one account: 2 reach the AI, 4 are told to wait (" + burst.map(x => x.status) + ")");
  const bq = A.sql("SELECT count FROM ai_usage WHERE user_id = '" + b.id + "' AND day = '" + fday + "'")[0].count;
  ok(bq === 2, "the refused ones don't use up the member's daily reads (" + bq + ")");

  // per-account dollar cap: an account at its cap is refused before the call
  const cap = await A.member("cap");
  A.sql("INSERT INTO ai_spend (k, micros, calls) VALUES ('u:" + day + ":" + cap.id + "', 1990000, 50)");
  r = await tried(() => food(cap.token));
  ok(r.status === 429 && r.calls === 0, "an account at its $2 day cap is refused with no AI call (" + r.status + ", " + r.calls + ")");
  const cq = A.sql("SELECT COALESCE(SUM(count), 0) AS n FROM ai_usage WHERE user_id = '" + cap.id + "'")[0].n;
  ok(cq === 0, "and the refused read is given back (" + cq + ")");

  // global dollar cap: every account is refused, the owner is alerted once
  const g0 = A.sql("SELECT micros FROM ai_spend WHERE k = 'g:" + day + "'")[0].micros;
  A.sql("UPDATE ai_spend SET micros = 10000000 WHERE k = 'g:" + day + "'");
  const fresh = await A.member("fresh");
  r = await tried(() => food(fresh.token));
  ok(r.status === 503 && r.calls === 0, "at the $10 day cap for all of Mileset a new account is refused with no AI call (" + r.status + ", " + r.calls + ")");
  r = await tried(() => ask(fresh.token));
  ok(r.status === 503 && r.calls === 0, "the coach too (" + r.status + ")");
  ok(A.sql("SELECT COUNT(*) AS n FROM ai_spend WHERE k = 'x:" + day + "'")[0].n === 1, "the cap alert is recorded once");
  ok(A.sql("SELECT micros FROM ai_spend WHERE k = 'u:" + day + ":" + fresh.id + "'").every(x => x.micros === 0), "the refused account's reservation is handed back");

  // near the cap: the warning alert fires once
  A.sql("UPDATE ai_spend SET micros = 7999000 WHERE k = 'g:" + day + "'");
  r = await tried(() => food(fresh.token));
  ok(r.status === 200 && A.sql("SELECT COUNT(*) AS n FROM ai_spend WHERE k = 'a:" + day + "'")[0].n === 1, "passing 80% of the day cap records the warning alert (" + r.status + ")");
  A.sql("UPDATE ai_spend SET micros = " + g0 + " WHERE k = 'g:" + day + "'");

  // the hidden food connector: one tool call per request, and the wrong link is a 404 before anything else
  r = await tried(() => fetch("http://127.0.0.1:8801/mcp/food/not-the-key", {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify({jsonrpc: "2.0", id: 1, method: "tools/call", params: {name: "estimate_nutrition", arguments: {prompt: "x"}}})}));
  ok(r.status === 404 && r.calls === 0, "the food connector without its key is a 404 with no AI call");

  // quota store down: nothing is sent
  A.sql("DROP TABLE ai_inflight");
  r = await tried(() => food(m.token, "an apple"));
  ok(r.status === 503 && r.calls === 0, "with the quota store down, paid calls pause (" + r.status + ", " + r.calls + ")");
  r = await tried(() => ask(m.token, "Is a rest day fine?"));
  ok(r.status === 503 && r.calls === 0, "the coach too (" + r.status + ")");

  // pause switch: food paused, coach still on
  const B = await server(8802, {AI_PAUSE: "food"});
  const p = await B.member("pause");
  r = await tried(() => B.call(p.token, "POST", "/api/food/analyze", {text: "toast"}));
  ok(r.status === 503 && r.calls === 0, "AI_PAUSE=food stops food reads with no AI call (" + r.status + ")");
  const pq = B.sql("SELECT COALESCE(SUM(count), 0) AS n FROM ai_usage WHERE user_id = '" + p.id + "'")[0].n;
  ok(pq === 0, "a paused read doesn't use up the member's daily reads (" + pq + ")");
  r = await tried(() => B.call(p.token, "POST", "/api/ask", {q: "How should today feel?"}));
  ok(r.status === 200 && r.calls === 1, "while the coach keeps answering (" + r.status + ")");

  // Dec 10 (build 4 review): the app-wide in-flight cap queues instead of refusing. 6 members log a meal at once with
  // room for 2 calls: every read waits its turn and comes back.
  const C = await server(8803, {AI_INFLIGHT: "2", AI_QUEUE_MS: "15000"});
  const cm = [];
  for (let i = 0; i < 6; i++) cm.push(await C.member("queue" + i));
  c0 = calls; delay = 1200;
  const qd = await Promise.all(cm.map(x => C.call(x.token, "POST", "/api/food/analyze", {text: "rice"})));
  delay = 0;
  ok(qd.every(x => x.status === 200) && calls - c0 === 6, "6 members at once with room for 2: all 6 reads come back (" + qd.map(x => x.status) + ", " + (calls - c0) + " AI calls)");
  ok(C.sql("SELECT COUNT(*) AS n FROM ai_inflight")[0].n === 0, "and no slot is left held after the queue drains");
  // a queue that can't drain in time gives a friendly busy answer the app retries on, and uses up nothing
  const D = await server(8804, {AI_INFLIGHT: "1", AI_QUEUE_MS: "300"});
  const d1 = await D.member("busy1"), d2 = await D.member("busy2");
  delay = 2500;
  const [b1, b2] = await Promise.all([D.call(d1.token, "POST", "/api/food/analyze", {text: "rice"}), sleep(300).then(() => D.call(d2.token, "POST", "/api/food/analyze", {text: "rice"}))]);
  delay = 0;
  const bj = await b2.json().catch(() => ({}));
  ok(b1.status === 200 && b2.status === 429 && bj.code === "BUSY" && bj.retry_after === 3 && b2.headers.get("retry-after") === "3", "when the queue is still full after the wait: 429, code BUSY, Retry-After 3 (" + b1.status + ", " + b2.status + ", " + JSON.stringify(bj) + ")");
  ok(/few seconds/.test(bj.error || ""), "with a friendly message (" + bj.error + ")");
  const bq2 = D.sql("SELECT COALESCE(SUM(count), 0) AS n FROM ai_usage WHERE user_id = '" + d2.id + "'")[0].n;
  ok(bq2 === 0, "the busy read doesn't use up the member's daily reads (" + bq2 + ")");
} catch(e){ ok(false, "test crashed: " + (e && e.stack || e)); }
finally { stopAll(); }
console.log(failed ? failed + " ai guard check(s) failed" : "ai guard: all checks passed");
process.exit(failed ? 1 : 0);
