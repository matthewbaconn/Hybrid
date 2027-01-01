// Food-read retry test (Nov 17, 2026: 6 failed AI food reads in 3 days). Own local API + a stand-in AI that answers
// from a script. Checks: a busy/overloaded API or a reply without JSON gets exactly one more try; a bad request does
// not; a read that fails on our side gives the member's daily read back (an unreadable photo still counts);
// a good read counts once. Dec 6: a normal food save and delete still work through the export-busy retry.
// Dec 26: each read is written down once as photo or text with how many milliseconds it took, and nothing else.
// Runs in PR checks from tests/webhooks.mjs (pr-checks.yml is a protected file).  cd api && node ../tests/food_retry.mjs
import http from "node:http";
import {spawn, execFileSync} from "node:child_process";
import {freshDb} from "./d1_template.mjs";
import {mkdtempSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join, dirname} from "node:path";
import {fileURLToPath} from "node:url";
const HERE = dirname(fileURLToPath(import.meta.url)), APIDIR = join(HERE, "..", "api");

let failed = 0;
const ok = (cond, msg) => { console.log((cond ? "ok " : "::error::") + "food retry: " + msg); if (!cond) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));

const GOOD = {status: 200, body: JSON.stringify({stop_reason: "end_turn", content: [{type: "text", text: '{"items":[{"name":"2 eggs","cal":140,"protein":12,"carbs":1,"fat":10}],"note":"ok"}'}]})};
const PROSE = {status: 200, body: JSON.stringify({stop_reason: "end_turn", content: [{type: "text", text: "Looks like a tasty breakfast!"}]})};
const BUSY = {status: 529, body: JSON.stringify({type: "error", error: {type: "overloaded_error", message: "Overloaded"}})};
const BAD = {status: 400, body: JSON.stringify({type: "error", error: {type: "invalid_request_error", message: "bad image"}})};

const PORT = 8797, MOCK = 9917, API = "http://127.0.0.1:" + PORT;
let script = [], calls = 0, delay = 0, systems = [], bodies = [];
const mock = http.createServer((req, res) => { let b = ""; req.on("data", d => b += d); req.on("end", () => {
  calls++; try { const j = JSON.parse(b); systems.push(j.system || ""); bodies.push(j); } catch(e){ systems.push(""); }
  const a = script.shift() || GOOD; setTimeout(() => { res.writeHead(a.status, {"Content-Type": "application/json"}); res.end(a.body); }, delay); }); }).listen(MOCK, "127.0.0.1");
const dir = mkdtempSync(join(tmpdir(), "food-"));
const wr = args => execFileSync("npx", ["wrangler", "d1", ...args], {cwd: APIDIR, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], env: {...process.env, CI: "1"}});
const sql = cmd => JSON.parse(wr(["execute", "hybrid", "--local", "--persist-to", dir, "--json", "--command", cmd]))[0].results;
freshDb(dir, {cwd: APIDIR});
const dev = spawn("npx", ["wrangler", "dev", "--var", "AI_ASK_ALL:0", "--port", String(PORT), "--inspector-port", String(PORT + 1000), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir,
  "--var", "ANTHROPIC_URL:http://127.0.0.1:" + MOCK, "--var", "ANTHROPIC_API_KEY:test-key", "--var", "PAYWALL_ENABLED:off"]   /* retries only: the Free plan's one photo a day has its own test, food_photo_quota.mjs */, {cwd: APIDIR, stdio: "ignore", detached: true});
const stop = () => { try { process.kill(-dev.pid); } catch(e){} mock.close(); rmSync(dir, {recursive: true, force: true}); };

try {
  for (let i = 0; i < 40; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await sleep(1500); }
  const call = (token, method, path, data) => fetch(API + path, {method, headers: {"Content-Type": "application/json", Origin: "http://localhost:8000", ...(token ? {Authorization: "Bearer " + token} : {})}, body: data ? JSON.stringify(data) : undefined});
  const token = (await (await call(null, "POST", "/api/signup", {email: "food-" + Date.now() + "@example.com", password: "Food-retry-test-123!", name: "Food Test", agree: true, adult: true})).json()).token;
  ok(!!token, "signed up a throwaway local member");
  const used = () => { const r = sql("SELECT COALESCE(SUM(count), 0) AS n FROM ai_usage"); return r[0].n; };
  const read = async (steps) => { script = [...steps]; const c0 = calls; systems = [];
    const r = await call(token, "POST", "/api/food/analyze", {text: "2 eggs"}); return {status: r.status, body: await r.json().catch(() => ({})), calls: calls - c0}; };

  const CUT = {status: 200, body: JSON.stringify({stop_reason: "max_tokens", content: []})};
  const NOEFF = {status: 400, body: JSON.stringify({type: "error", error: {type: "invalid_request_error", message: "output_config.effort is not supported"}})};
  let r = await read([GOOD]);
  ok(bodies[0] && bodies[0].output_config && bodies[0].output_config.effort === "low" && bodies[0].max_tokens >= 4000, "a read asks for low effort and room to think (" + JSON.stringify(bodies[0] && [bodies[0].output_config, bodies[0].max_tokens]) + ")");
  ok(r.status === 200 && r.body.items && r.body.items[0].name === "2 eggs" && r.calls === 1, "a good read answers on the first try");
  ok(used() === 1, "a good read counts once (" + used() + ")");

  r = await read([BUSY, GOOD]);
  ok(r.status === 200 && r.calls === 2, "an overloaded API (529) gets one more try and the read succeeds (" + r.status + ", " + r.calls + " calls)");
  ok(used() === 2, "the retried read still counts once (" + used() + ")");

  r = await read([PROSE, GOOD]);
  ok(r.status === 200 && r.calls === 2 && /JSON object only/.test(systems[1] || "") && !/JSON object only/.test(systems[0] || ""), "a reply without JSON gets one more try that asks for JSON only");

  bodies = [];
  r = await read([CUT, GOOD]);
  ok(r.status === 200 && r.calls === 2 && bodies[1].max_tokens > bodies[0].max_tokens, "a reply cut off by max_tokens (thinking ate the room) is retried with more room (" + r.status + ", " + bodies.map(x => x.max_tokens) + ")");
  const u0 = used();
  bodies = [];
  r = await read([NOEFF, GOOD]);
  ok(r.status === 200 && r.calls === 2 && !bodies[1].output_config && used() === u0 + 1, "a model that refuses the effort setting is retried without it, one read used");

  r = await read([BAD]);
  ok(r.status === 502 && r.calls === 1, "a bad request (400) is not retried (" + r.calls + " calls)");
  ok(used() === u0 + 1, "a failed read gives the member's read back (" + used() + ")");

  r = await read([BUSY, BUSY]);
  ok(r.status === 502 && r.calls === 2 && /try again in a minute/i.test(r.body.error || r.body.message || JSON.stringify(r.body)), "two busy answers: stop after two calls, friendly message");
  ok(used() === u0 + 1, "still no read used up (" + used() + ")");

  r = await read([PROSE, PROSE]);
  ok(r.status === 502 && r.calls === 2 && /clearer photo/i.test(JSON.stringify(r.body)), "two unreadable replies: stop, ask for a clearer photo");
  ok(used() === u0 + 2, "an unreadable photo still uses a read, so junk photos can't get around the daily cap (" + used() + ")");

  await sleep(500);
  const ev = sql("SELECT ok, detail FROM events WHERE kind = 'ai_food' ORDER BY rowid");
  // "text 812 ms, 529 overloaded_error": the kind and the time first (Dec 26), then the same safe code as before
  const TIMED = /^(photo|text) \d{1,6} ms(, (.+))?$/, code = d => (TIMED.exec(d) || [])[3];
  const fails = ev.filter(e => !e.ok).map(e => code(e.detail)), wins = ev.filter(e => e.ok).length;
  ok(wins === 5 && fails.length === 3, "one event per read, not per try (" + wins + " ok, " + fails.length + " failed)");
  ok(fails.includes("400 invalid_request_error") && fails.includes("529 overloaded_error") && fails.some(d => /^unreadable reply \d+ chars$/.test(d)), "failures keep their safe codes: " + JSON.stringify(fails));

  // Dec 26: photo or typed, how long the member waited, and whether any food was found
  ok(ev.every(e => TIMED.test(e.detail) && e.detail.startsWith("text ")), "every typed read says text and its time: " + JSON.stringify(ev.map(e => e.detail)));
  // a second member: one account may ask the AI 10 times a minute, and the reads above are most of that
  const token2 = (await (await call(null, "POST", "/api/signup", {email: "food2-" + Date.now() + "@example.com", password: "Food-retry-test-123!", name: "Food Test Two", agree: true, adult: true})).json()).token;
  const last = async (data, steps, wait = 0) => { script = [...steps]; delay = wait; const r2 = await call(token2, "POST", "/api/food/analyze", data); await r2.text(); ok(r2.status === 200, "the photo read answers (" + r2.status + ")"); delay = 0; await sleep(300);
    return sql("SELECT * FROM events WHERE kind = 'ai_food' ORDER BY rowid"); };
  const NONE = {status: 200, body: JSON.stringify({stop_reason: "end_turn", content: [{type: "text", text: '{"items":[],"note":"No food here"}'}]})};
  let all = await last({image: "aGVsbG8=", text: "pancakes at Lake Park"}, [GOOD], 700), e1 = all[all.length - 1], ms = Number(e1.detail.split(" ")[1]);
  ok(all.length === ev.length + 1 && e1.ok === 1 && /^photo \d+ ms$/.test(e1.detail) && ms >= 700 && ms < 15000, "a photo read is written down once, as a photo, with its real time (" + e1.detail + ")");
  all = await last({image: "aGVsbG8="}, [BUSY, GOOD], 400); e1 = all[all.length - 1]; ms = Number(e1.detail.split(" ")[1]);
  ok(all.length === ev.length + 2 && ms >= 800, "a read that needed a second try is one line, with both tries in the time (" + e1.detail + ")");
  all = await last({image: "aGVsbG8="}, [NONE]); e1 = all[all.length - 1];
  ok(e1.ok === 1 && /^photo \d+ ms, 0 found$/.test(e1.detail), "a photo with no food says so (" + e1.detail + ")");
  const kept = JSON.stringify(all), uids = sql("SELECT id FROM users").map(u => u.id);
  ok(!/pancake|Lake Park|eggs|aGVsbG8|No food here|example\.com/i.test(kept) && uids.length === 2 && !uids.some(u => kept.includes(u)), "no food, words, photo or member is written down");

  // Dec 6: the food save and delete run through the busy retry with a fresh copy of the request each try (api/d1_busy.mjs);
  // a normal save still reads its body, saves once and deletes once
  const day = new Intl.DateTimeFormat("en-CA", {timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit"}).format(new Date());
  const sv = await call(token, "POST", "/api/food", {date: day, meal: "Lunch", items: [{name: "Toast", cal: 80, protein: 3, carbs: 14, fat: 1}, {name: "2 eggs", cal: 140, protein: 12, carbs: 1, fat: 10}]});
  const saved = await sv.json().catch(() => ({}));
  ok(sv.status === 200 && Array.isArray(saved.items) && saved.items.length === 2, "a food save through the retry path works (" + sv.status + ")");
  ok(sql("SELECT COUNT(*) AS n FROM food")[0].n === 2, "the save wrote each item exactly once");
  const del = await call(token, "DELETE", "/api/food/" + saved.items[0].id);
  ok(del.status === 200 && sql("SELECT COUNT(*) AS n FROM food")[0].n === 1, "a food delete through the retry path works (" + del.status + ")");
  const bad = await call(token, "POST", "/api/food", {date: "nope", items: []});
  ok(bad.status === 400, "a bad food entry is still a 400, not retried into a 500 (" + bad.status + ")");
} catch(e){ ok(false, "test crashed: " + (e && e.message || e)); }
finally { stop(); }
console.log(failed ? failed + " food retry check(s) failed" : "food retry: all checks pass");
process.exit(failed ? 1 : 0);
