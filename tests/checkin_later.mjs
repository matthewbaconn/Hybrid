// The morning check-in saves without waiting for the coach's note (Dec 27, 2026: Save sat on its button until the AI had
// answered, up to half a minute). Own local API + a slow stand-in AI; no money spent. The app's half: tests/auto_ease_app.mjs
//   cd api && node ../tests/checkin_later.mjs
import http from "node:http";
import {spawn} from "node:child_process";
import {freshDb} from "./d1_template.mjs";
import {d1exec} from "./d1_local.mjs";
import {mkdtempSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join, dirname} from "node:path";
import {fileURLToPath} from "node:url";
const APIDIR = join(dirname(fileURLToPath(import.meta.url)), "..", "api"), PORT = 8829, MOCK = 9949, WAIT = 3000, API = "http://127.0.0.1:" + PORT;
let failed = 0;
const ok = (cond, msg) => { console.log((cond ? "ok " : "::error::") + "check-in: " + msg); if (!cond) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const NOTE = JSON.stringify({stop_reason: "end_turn", content: [{type: "text", text: '{"headline":"Easier day","lines":["Sleep was short.","Easy 3 miles today.","Eat carbs early."]}'}]});
let asks = 0;
const mock = http.createServer((req, res) => { req.resume(); req.on("end", () => { asks++; setTimeout(() => { res.writeHead(200, {"Content-Type": "application/json"}); res.end(NOTE); }, WAIT); }); }).listen(MOCK, "127.0.0.1");
const dir = mkdtempSync(join(tmpdir(), "checkin-"));
freshDb(dir, {cwd: APIDIR});
const sql = q => { const o = d1exec(dir, q); return JSON.parse(o.slice(o.indexOf("[")))[0].results; };
const dev = spawn("npx", ["wrangler", "dev", "--var", "AI_ASK_ALL:0", "--port", String(PORT), "--inspector-port", String(PORT + 1000), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir,
  "--var", "ANTHROPIC_URL:http://127.0.0.1:" + MOCK, "--var", "ANTHROPIC_API_KEY:test-key"], {cwd: APIDIR, stdio: "ignore", detached: true});
const stop = () => { try { process.kill(-dev.pid); } catch(e){} mock.close(); rmSync(dir, {recursive: true, force: true}); };
try {
  for (let i = 0; i < 40; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await sleep(1500); }
  const call = (token, method, path, data) => fetch(API + path, {method, headers: {"Content-Type": "application/json", Origin: "http://localhost:8000", ...(token ? {Authorization: "Bearer " + token} : {})}, body: data ? JSON.stringify(data) : undefined});
  const token = (await (await call(null, "POST", "/api/signup", {email: "checkin-" + Date.now() + "@example.com", password: "Coach-cut-off-123!", name: "Coach Test", agree: true, adult: true})).json()).token;
  ok(!!token, "signed up a throwaway local member");
  const today = new Intl.DateTimeFormat("en-CA", {timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit"}).format(new Date());
  const day = n => { const d = new Date(today + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  await call(token, "PUT", "/api/profile", {profile: {name: "Coach Test", goal: "half", raceDate: day(80), goalSec: 6240, weekly: 20, longest: 8, prDist: "10k", prSec: 2910, easyPace: null, weight: 178, goalWeight: 172, lifts: 3, liftExp: "Some", days: [1, 2, 3, 5, 6], longDay: 6}});
  await call(token, "PUT", "/api/settings", {ai: true});
  const A = {date: today, sleep_h: 6, sleep_q: 3, soreness: 3, energy: 3, stress: 3}, put = async d => { const at = Date.now(), r = await call(token, "PUT", "/api/checkin", d); return {status: r.status, ms: Date.now() - at, body: await r.json().catch(() => ({}))}; };
  const kept = () => sql("SELECT sleep_h, energy FROM checkins")[0] || {};
  let r = await put({...A, later: 1});
  ok(r.status === 200 && r.body.ok && r.body.note_next === true && !("note" in r.body) && r.ms < WAIT && !asks, "the answers are saved without waiting for the AI (" + r.ms + " ms, AI takes " + WAIT + ")");
  ok(kept().sleep_h === 6, "and they are in the database");
  await put({...A, sleep_h: 8, energy: 5, later: 1});
  r = await put({...A, ask: 1});
  ok(r.status === 200 && r.body.note && r.body.note.headline === "Easier day" && asks === 1, "asked for next, the note comes back, for one AI call");
  ok(kept().sleep_h === 8 && kept().energy === 5, "a late note request never puts older answers back");
  ok(sql("SELECT COUNT(*) AS n FROM coach_notes WHERE kind = 'morning'")[0].n === 1, "the note is kept for the next time the app opens");
  r = await put({...A, sleep_h: 7});
  ok(r.status === 200 && r.body.note && r.ms >= WAIT && kept().sleep_h === 7, "an app that sends neither gets the save and the note in one reply, as before");
  r = await put({...A, energy: 9, later: 1}); ok(r.status === 400 && kept().sleep_h === 7, "a missing answer is still refused");
  await call(token, "PUT", "/api/settings", {ai: false}); const n = asks;
  r = await put({...A, later: 1}); ok(r.body.ok && r.body.note_next === false, "AI coach off: saved, and no note is promised");
  r = await put({...A, ask: 1}); ok(r.body.ok && !r.body.note && asks === n, "and asking anyway never reaches the AI");
} catch(e){ ok(false, "test crashed: " + (e && e.message || e)); }
finally { stop(); }
console.log(failed ? failed + " check-in check(s) failed" : "check-in: all checks pass");
process.exit(failed ? 1 : 0);
