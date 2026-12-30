// The coach's morning note when the AI's reply is cut off (Dec 23, 2026: 1 note in about 200 came back cut off and the
// member got none). Own local API + a stand-in AI that answers from a script; no money spent. Checks: a cut-off reply gets
// exactly one more try with more room and the member gets the note; a second cut-off gives no note and no server error; a
// normal reply and a garbled one are asked once.
// Runs in PR checks from tests/webhooks.mjs.  cd api && node ../tests/coach_cut_off.mjs
import http from "node:http";
import {spawn} from "node:child_process";
import {freshDb} from "./d1_template.mjs";
import {d1exec} from "./d1_local.mjs";
import {mkdtempSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join, dirname} from "node:path";
import {fileURLToPath} from "node:url";
const APIDIR = join(dirname(fileURLToPath(import.meta.url)), "..", "api"), PORT = 8809, MOCK = 9929, API = "http://127.0.0.1:" + PORT;
let failed = 0;
const ok = (cond, msg) => { console.log((cond ? "ok " : "::error::") + "coach note: " + msg); if (!cond) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const reply = (stop, text) => JSON.stringify({stop_reason: stop, content: [{type: "text", text}]});
const NOTE = '{"headline":"Easier day","lines":["Sleep was short.","Easy 3 miles today.","Eat carbs early."]}';
const GOOD = reply("end_turn", NOTE), CUT = reply("max_tokens", NOTE.slice(0, 40)), JUNK = reply("end_turn", "No JSON here");
let script = [], rooms = [];
const mock = http.createServer((req, res) => { let b = ""; req.on("data", d => b += d); req.on("end", () => {
  try { rooms.push(JSON.parse(b).max_tokens); } catch(e){ rooms.push(0); }
  res.writeHead(200, {"Content-Type": "application/json"}); res.end(script.shift() || GOOD); }); }).listen(MOCK, "127.0.0.1");
const dir = mkdtempSync(join(tmpdir(), "coach-"));
freshDb(dir, {cwd: APIDIR});
const sql = q => { const o = d1exec(dir, q); return JSON.parse(o.slice(o.indexOf("[")))[0].results; };
const dev = spawn("npx", ["wrangler", "dev", "--var", "AI_ASK_ALL:0", "--port", String(PORT), "--inspector-port", String(PORT + 1000), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir,
  "--var", "ANTHROPIC_URL:http://127.0.0.1:" + MOCK, "--var", "ANTHROPIC_API_KEY:test-key"], {cwd: APIDIR, stdio: "ignore", detached: true});
const stop = () => { try { process.kill(-dev.pid); } catch(e){} mock.close(); rmSync(dir, {recursive: true, force: true}); };
try {
  for (let i = 0; i < 40; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await sleep(1500); }
  const call = (token, method, path, data) => fetch(API + path, {method, headers: {"Content-Type": "application/json", Origin: "http://localhost:8000", ...(token ? {Authorization: "Bearer " + token} : {})}, body: data ? JSON.stringify(data) : undefined});
  const token = (await (await call(null, "POST", "/api/signup", {email: "coach-" + Date.now() + "@example.com", password: "Coach-cut-off-123!", name: "Coach Test", agree: true, adult: true})).json()).token;
  ok(!!token, "signed up a throwaway local member");
  const today = new Intl.DateTimeFormat("en-CA", {timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit"}).format(new Date());
  const day = n => { const d = new Date(today + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  await call(token, "PUT", "/api/profile", {profile: {name: "Coach Test", goal: "half", raceDate: day(80), goalSec: 6240, weekly: 20, longest: 8, prDist: "10k", prSec: 2910, easyPace: null, weight: 178, goalWeight: 172, lifts: 3, liftExp: "Some", days: [1, 2, 3, 5, 6], longDay: 6}});
  await call(token, "PUT", "/api/settings", {ai: true});
  const checkin = async steps => { script = [...steps]; rooms = [];
    const r = await call(token, "PUT", "/api/checkin", {date: today, sleep_h: 6, sleep_q: 3, soreness: 3, energy: 3, stress: 3}); return {status: r.status, body: await r.json().catch(() => ({})), rooms: [...rooms]}; };
  let r = await checkin([GOOD]);
  ok(r.status === 200 && r.body.note && r.body.note.headline === "Easier day" && r.rooms.length === 1, "a whole reply is asked once (" + JSON.stringify(r.rooms) + ")");
  r = await checkin([CUT, GOOD]);
  ok(r.status === 200 && r.body.note && r.body.note.lines.length === 3 && r.rooms.length === 2 && r.rooms[1] > r.rooms[0], "a cut-off reply gets one more try with more room, and the member gets the note (" + JSON.stringify(r.rooms) + ")");
  r = await checkin([CUT, CUT]);
  ok(r.status === 200 && r.body.note === null && r.rooms.length === 2, "cut off twice: no note, no error, no third try");
  r = await checkin([JUNK, GOOD]);
  ok(r.status === 200 && r.body.note === null && r.rooms.length === 1, "a reply without JSON is not asked twice");
  await sleep(500);
  const ev = sql("SELECT ok, detail FROM events WHERE kind = 'ai_coach' ORDER BY rowid");
  ok(ev.length === 4 && ev.filter(e => e.ok).length === 2, "one event per note, not per try (" + JSON.stringify(ev) + ")");
} catch(e){ ok(false, "test crashed: " + (e && e.message || e)); }
finally { stop(); }
console.log(failed ? failed + " coach note check(s) failed" : "coach note: all checks pass");
process.exit(failed ? 1 : 0);
