// Week swap and dragging are held for Build 13 (Dec 23, 2026; docs/build13-preview.md): the real server code on a throwaway local
// database, made-up accounts only. A member has neither; Apple's review account has both; opened, everyone has. A profile with a week swap
// saves and comes back unchanged.   cd api && node ../tests/plan_moves_api.mjs
import {spawn} from "node:child_process"; import {mkdtempSync, rmSync} from "node:fs"; import {tmpdir} from "node:os"; import {join} from "node:path";
import {d1exec} from "./d1_local.mjs"; import {freshDb} from "./d1_template.mjs";
let failed = 0; const ok = (c, m, x) => { console.log((c ? "ok " : "::error::") + m + (c || x == null ? "" : " " + JSON.stringify(x).slice(0, 400))); if (!c) failed++; };
const one = async (port, open) => {
  const API = "http://127.0.0.1:" + port, dir = mkdtempSync(join(tmpdir(), "moves-")); freshDb(dir);
  const dev = spawn("npx", ["wrangler", "dev", "--port", String(port), "--inspector-port", String(port + 1000), "--local-upstream", "127.0.0.1:" + port, "--persist-to", dir, "--var", "OUTBOX_URL:http://127.0.0.1:1/none", "--var", "BUILD13_OPEN:" + (open ? "weekswap,dragday" : "none")], {stdio: "ignore", detached: true});
  try {
    for (let i = 0; i < 90; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await new Promise(r => setTimeout(r, 1000)); }
    const call = async (tok, method, path, data) => (await fetch(API + path, {method, headers: {"Content-Type": "application/json", Origin: "http://localhost:8000", ...(tok ? {Authorization: "Bearer " + tok} : {})}, body: data ? JSON.stringify(data) : undefined})).json();
    const tok = {};   // the first account on an empty database counts as the owner's, so the member comes second
    for (const n of ["own", "mem", "rev"]) tok[n] = (await call(null, "POST", "/api/signup", {email: n + "-moves@mileset-test.dev", password: "Moves-test-123!", name: "Real" + n, agree: true, adult: true})).token;
    d1exec(dir, "INSERT INTO not_members (user_id, why, created) SELECT id, 'review', datetime('now') FROM users WHERE email LIKE 'rev-%'");
    const f = async n => { const x = (await call(tok[n], "GET", "/api/me")).features || {}; return [x.weekswap, x.dragday]; }, m = await f("mem"), r = await f("rev");
    if (open) ok(m.every(x => x === true), "opened: a member has both", m);
    else { ok(m.every(x => x === false), "held: a member has neither", m); ok(r.every(x => x === true), "held: Apple's review account has both", r);
      const profile = {name: "Alex", goal: "half", raceDate: "2027-05-02", weekly: 20, longest: 7, days: [1, 3, 5], longDay: 5, start: "2026-12-21", built: "2026-12-23", pv: 4, swaps: [["2027-01-04", "2027-01-11", "w"]]};
      await call(tok.mem, "PUT", "/api/profile", {profile}); const b = (await call(tok.mem, "GET", "/api/me")).profile; ok(JSON.stringify(b && b.swaps) === JSON.stringify(profile.swaps), "a week swap saves and comes back as it was", b && b.swaps); }
  } catch(e){ ok(false, "ran: " + e.message); } finally { try { process.kill(-dev.pid); } catch(e){} rmSync(dir, {recursive: true, force: true}); }
};
await Promise.all([one(8896, false), one(8897, true)]); console.log(failed ? failed + " failed" : "ALL PASS"); process.exit(failed ? 1 : 0);
