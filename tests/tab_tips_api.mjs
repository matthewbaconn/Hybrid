// First-time tab tips and the calmer start, the server's half (Dec 25, 2026). The real server code on throwaway local databases, made-up members only.
// Held: only the early accounts have the two names. Open: tips only for members in their first 30 days. A tip once seen is never forgotten, and "done" finishes setup.
//   cd api && node ../tests/tab_tips_api.mjs
import {spawn} from "node:child_process"; import {mkdtempSync, rmSync} from "node:fs"; import {tmpdir} from "node:os"; import {join} from "node:path";
import {d1exec} from "./d1_local.mjs"; import {freshDb} from "./d1_template.mjs";
let failed = 0; const ok = (c, m, x) => { console.log((c ? "ok " : "::error::") + m + (c || x == null ? "" : "\n   " + JSON.stringify(x).slice(0, 600))); if (!c) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function server(port, open, body){
  const API = "http://127.0.0.1:" + port, dir = mkdtempSync(join(tmpdir(), "tips-")); freshDb(dir);
  const dev = spawn("npx", ["wrangler", "dev", "--port", String(port), "--inspector-port", String(port + 100), "--local-upstream", "127.0.0.1:" + port, "--persist-to", dir, "--var", "OUTBOX_URL:http://127.0.0.1:1/none", ...(open ? ["--var", "BUILD13_OPEN:" + open] : [])], {stdio: "ignore", detached: true});
  try {
    for (let i = 0; i < 60; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await sleep(1000); }
    let tok = null; const call = async (method, path, data) => { const r = await fetch(API + path, {method, headers: {"Content-Type": "application/json", Origin: "http://localhost:8000", ...(tok ? {Authorization: "Bearer " + tok} : {})}, body: data ? JSON.stringify(data) : undefined}); return {s: r.status, ...(await r.json().catch(() => ({})))}; };
    if (!open){ tok = (await call("POST", "/api/signup", {email: "first@mileset-test.dev", password: "Tips-test-123!", name: "Owner", agree: true, adult: true})).token; const f = (await call("GET", "/api/me")).features; ok(f.tabtips && f.calmstart, "held: the owner's account (the first one here) has both early", f); tok = null; }
    tok = (await call("POST", "/api/signup", {email: "tips@mileset-test.dev", password: "Tips-test-123!", name: "Casey", agree: true, adult: true})).token;
    await body(call, q => JSON.parse(d1exec(dir, q))[0].results);
  } finally { try { process.kill(-dev.pid, "SIGKILL"); } catch(e){} await sleep(300); try { rmSync(dir, {recursive: true, force: true}); } catch(e){} }
}
const res = await Promise.allSettled([
  server(8911, "", async call => { const f = (await call("GET", "/api/me")).features; ok(!f.tabtips && !f.calmstart, "held: a member has neither", f); }),
  server(8912, "tabtips,calmstart", async (call, sql) => {
    const f = (await call("GET", "/api/me")).features; ok(f.tabtips && f.calmstart, "open: a new member has both", f);
    await call("PUT", "/api/settings", {tips: ["food", "junk", 7]}); let s = (await call("GET", "/api/me")).settings; ok(JSON.stringify(s.tips) === '["food"]', "only real tabs are kept", s.tips);
    await call("PUT", "/api/settings", {tips: ["plan"]}); await call("PUT", "/api/settings", {tips: []}); s = (await call("GET", "/api/me")).settings; ok(JSON.stringify(s.tips) === '["plan","food"]', "seen on one phone, seen on the other: only ever added to", s.tips);
    await call("PUT", "/api/settings", {tips: "today"}); await call("PUT", "/api/settings", {tz: "UTC"}); s = (await call("GET", "/api/me")).settings; ok(s.tips.length === 2, "another setting leaves them alone", s.tips);
    await call("PUT", "/api/settings", {tips: ["moved"]}); s = (await call("GET", "/api/me")).settings; ok(s.tips.includes("moved") && s.tips.length === 3, "the card about the new bar is remembered too", s.tips);
    ok((await call("POST", "/api/onboarding", {step: "flow", act: "junk"})).s === 400, "an unknown step is refused");
    const o = await call("POST", "/api/onboarding", {step: "flow", act: "done"}); s = (await call("GET", "/api/me")).settings; ok(o.s === 200 && s.onb.done && s.tips.length === 3, "done finishes setup, on the account", [o, s.onb]);
    sql("UPDATE users SET created = '" + new Date(Date.now() - 31 * 864e5).toISOString() + "'"); const g = (await call("GET", "/api/me")).features; ok(!g.tabtips && g.calmstart, "open: someone here over 30 days gets no tips", g);
  })]);
for (const r of res) if (r.status === "rejected") ok(false, "ran to the end", String(r.reason));
console.log(failed ? failed + " failed" : "all ok"); process.exit(failed ? 1 : 0);
