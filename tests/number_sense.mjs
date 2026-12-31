// Numbers nobody can do are never saved (Dec 30, 2026): 3 miles after 3 minutes, 1,310 lb where 135 was typed over 10.
// First the rules by themselves, then this checkout's own API on a throwaway local database (what the installed iPhone app sends too).
// Run: cd api && node ../tests/number_sense.mjs
import {spawn, execFileSync} from "node:child_process"; import fs from "node:fs"; import path from "node:path"; import {tmpdir} from "node:os"; import {fileURLToPath} from "node:url";
import rulesBad from "./number_rules.mjs"; import {d1exec} from "./d1_local.mjs";
let bad = rulesBad; const t = (ok, name, got) => { console.log((ok ? "ok   " : "FAIL ") + name + (ok ? "" : " :: " + JSON.stringify(got))); if (!ok) bad++; };

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."); process.chdir(path.join(root, "api"));
const PORT = +process.env.PORT || 8837, API = "http://127.0.0.1:" + PORT, WR = "node_modules/wrangler/bin/wrangler.js", dir = fs.mkdtempSync(path.join(tmpdir(), "ns-")), sleep = ms => new Promise(r => setTimeout(r, ms));
execFileSync(process.execPath, [WR, "d1", "migrations", "apply", "hybrid", "--local", "--persist-to", dir], {stdio: "ignore", env: {...process.env, CI: "1"}});
const dev = spawn(process.execPath, [WR, "dev", "--port", String(PORT), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir, "--var", "OUTBOX_URL:http://127.0.0.1:1/none"], {stdio: "ignore", detached: process.platform !== "win32"});
const stop = async () => { try { process.kill(process.platform === "win32" ? dev.pid : -dev.pid); } catch(e){} await sleep(800); try { fs.rmSync(dir, {recursive: true, force: true, maxRetries: 5}); } catch(e){} };
for (const s of ["SIGTERM", "SIGINT"]) process.on(s, async () => { await stop(); process.exit(1); });
try {
  let up = false; for (let i = 0; i < 60 && !up; i++){ try { up = (await fetch(API + "/api/health")).ok; } catch(e){} if (!up) await sleep(1000); }
  if (!up) throw new Error("the local API didn't start");
  let tok = ""; const call = async (method, p, b) => { const r = await fetch(API + p, {method, headers: {"Content-Type": "application/json", Origin: "http://localhost:8000", ...(tok ? {Authorization: "Bearer " + tok} : {})}, body: b && JSON.stringify(b)}); return {s: r.status, j: await r.json().catch(() => ({}))}; };
  tok = (await call("POST", "/api/signup", {email: "a@number-sense.test", password: "Number-sense-123!", name: "A", agree: true, adult: true})).j.token;
  const date = new Date().toISOString().slice(0, 10), act = x => call("POST", "/api/activity", {date, type: "run", name: "Easy run", ...x}), rows = q => JSON.parse(d1exec(dir, q))[0].results;
  let r = await act({mi: 3, minutes: 3}); t(r.s === 400 && /too far for that time/.test(r.j.error), "3 miles in 3 minutes is refused with a message to check both numbers", r);
  r = await act({mi: 3, minutes: 30}); t(r.s === 200 && r.j.activity.mi === 3, "3 miles in 30 minutes is saved", r);
  r = await act({mi: 0, minutes: 25}); t(r.s === 200, "a time with no distance is saved", r);
  r = await act({mi: 450, minutes: 60, type: "bike"}); t(r.s === 400, "450 miles isn't quietly saved as 200", r);
  r = await act({mi: 3, minutes: 30, avg_hr: 14060}); t(r.s === 400, "a heart rate of 14060 is refused", r);
  r = await act({mi: 13.11, minutes: 6, cid: "numbersense1"}); t(r.s === 200 && r.j.activity.mi === 0 && r.j.activity.minutes === 6, "a run the phone coach saved by itself keeps its time, not a distance nobody ran", r);
  r = await act({mi: 3, minutes: 29, cid: "numbersense2"}); t(r.s === 200 && r.j.activity.mi === 3, "one that fits is saved whole", r);
  const lift = weight => call("PUT", "/api/lifts", {date, sets: [{ex: "Bench press", weight, reps: 5, sets: 3}]});
  r = await lift(1310); t(r.s === 400 && /Bench press/.test(r.j.error), "1,310 lb on the bench press is refused", r);
  r = await lift(135); t(r.s === 200, "135 lb is saved", r);
  t(JSON.stringify(rows("SELECT mi FROM activities ORDER BY mi").map(x => x.mi)) === "[0,0,3,3]" && rows("SELECT weight FROM lift_logs").map(x => x.weight).join() === "135", "nothing refused reached the database", rows("SELECT mi FROM activities"));
} catch(e){ t(false, "ran to the end", e.message); }
await stop(); console.log(bad ? bad + " failed" : "All good."); process.exit(bad ? 1 : 0);
