// Sign-ups, log-ins and app openings left waiting leave one event, with codes and seconds only (api/slow_answers.mjs).
//   node tests/slow_answers.mjs      (plain Node, no network, no database)
import {readFileSync} from "node:fs"; import {fileURLToPath} from "node:url";
import {watched, watchSlow, slowDetail, SLOW_MS, _reset} from "../api/slow_answers.mjs";
import {safeDetail, routeOf} from "../api/events_safe.mjs";
let bad = 0; const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) bad++; };
const nap = ms => new Promise(r => setTimeout(r, ms));
ok(watched("POST", "/api/signup") && watched("POST", "/api/login") && watched("GET", "/api/me"), "sign-up, log-in and opening the account are watched");
ok(!watched("POST", "/api/ask") && !watched("POST", "/api/food") && !watched("GET", "/api/hq-state") && !watched("GET", "/api/signup"), "AI, food and HQ are not");
for (const m of ["POST /api/signup", "POST /api/login", "POST /api/login/2fa", "POST /api/auth/google", "GET /api/me", "PUT /api/settings", "POST /api/account/terms"]){
  const [a, p] = m.split(" "), d = slowDetail(a, routeOf(p), 17400, 15200, true); ok(safeDetail(d) === d, "the event's text passes the privacy filter whole: " + d); }
{ const d = slowDetail("POST", "/api/login", 25000, 21000, false); ok(safeDetail(d) === d && /down$/.test(d), "still waiting at the end says so: " + d); }
const run = async (workMs, dbMs, o = {}) => { const got = []; const r = await watchSlow({work: nap(workMs), method: "POST", route: "/api/login", ping: () => nap(dbMs), log: async d => { got.push(d); }, slowMs: 60, maxMs: 700, ...o}); return {r, got}; };
{ _reset(); const x = await run(5, 5); ok(!x.r && !x.got.length, "a normal answer logs nothing"); }
{ _reset(); const x = await run(200, 5); ok(x.got.length === 1 && x.got[0] === "POST /api/login 0, db 0", "a slow answer logs one event"); const y = await run(200, 5); ok(!y.got.length, "a second one in the same minute adds nothing"); }
{ _reset(); const got = []; let t = 1e6; const w = watchSlow({work: nap(200).then(() => { t += 17000; }), method: "POST", route: "/api/signup", ping: () => nap(150), log: async d => { got.push(d); }, slowMs: 60, maxMs: 700, now: () => t}); await w;
  ok(got[0] === "POST /api/signup 17, db 17", "it says how long the answer and the database took: " + got[0]); }
{ _reset(); const x = await run(5000, 5000, {maxMs: 200}); ok(x.got.length === 1 && /down$/.test(x.got[0]), "an answer that never comes is still logged"); }
{ _reset(); const got = []; await watchSlow({work: nap(100).then(() => { throw new Error("secret@example.com"); }), method: "POST", route: "/api/login", ping: () => { throw new Error("x"); }, log: async d => { got.push(d); }, slowMs: 30, maxMs: 500}); ok(got.length === 1 && !/secret|Error/.test(got[0]), "a failing request or database never breaks it, and its words are not logged"); }
const w = readFileSync(fileURLToPath(new URL("../api/worker.js", import.meta.url)), "utf8");
ok(/ctx\.waitUntil\(watchSlow\(/.test(w) && /finally \{ if \(said\) said\(\); \}/.test(w) && /logEvent\(env, "slow_answer", false, d\)/.test(w), "the server watches beside the request, never in its way");
ok(SLOW_MS >= 3000 && SLOW_MS <= 6000, "slow means about 6 seconds");
console.log(bad ? bad + " failed" : "slow answer log: all checks pass"); process.exit(bad ? 1 : 0);
