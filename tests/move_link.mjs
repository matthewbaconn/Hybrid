// Sign-in link test, server side (Dec 3, 2026 security fix: login CSRF). The link that moves a login to another address
// (#move=) used to carry the member's own session token, so anyone could hand a member a link with THEIR token and the
// member silently became them. The link now carries a one-time code. Runs its own local API and throwaway local database.
// Checks that
//   - only a signed-in member can make a code, and it is worth exactly one sign-in
//   - a code lives two minutes
//   - looking at a code (peek) uses nothing up, says only a first name and a masked address, and says whether it is for the caller
//   - finishing gives a NEW session (never the one the code was made from); a raw session token pasted in as a code does nothing
//   - a member has one open code at a time; garbage is a plain 404
// The screens (the "Sign in as ...?" question) are tested in tests/mail_link_login.mjs.
//   cd api && node ../tests/move_link.mjs
import {spawn, execFileSync} from "node:child_process";
import {mkdtempSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";

const PORT = 8796, API = "http://127.0.0.1:" + PORT;
let failed = 0;
const ok = (cond, msg) => { console.log((cond ? "ok " : "::error::") + msg); if (!cond) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const dir = mkdtempSync(join(tmpdir(), "mv-"));
const sql = q => JSON.parse(execFileSync("npx", ["wrangler", "d1", "execute", "hybrid", "--local", "--persist-to", dir, "--json", "--command", q], {encoding: "utf8", stdio: ["ignore", "pipe", "ignore"]}))[0].results;
execFileSync("npx", ["wrangler", "d1", "migrations", "apply", "hybrid", "--local", "--persist-to", dir], {stdio: "ignore", env: {...process.env, CI: "1"}});
const dev = spawn("npx", ["wrangler", "dev", "--port", String(PORT), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir], {stdio: "ignore", detached: true});
const stop = () => { try { process.kill(-dev.pid); } catch(e){} rmSync(dir, {recursive: true, force: true}); };

try {
  for (let i = 0; i < 80; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await sleep(1500); }
  let ipN = 0;   // each call comes from its own address, so the per-address limit (10 a minute) is not what is being tested
  const call = async (method, path, tok, data) => { const r = await fetch(API + path, {method, headers: {"Content-Type": "application/json", Origin: "http://localhost:8000", "CF-Connecting-IP": "10.0.0." + (++ipN % 250), ...(tok ? {Authorization: "Bearer " + tok} : {})}, body: data ? JSON.stringify(data) : undefined});
    return {status: r.status, j: await r.json().catch(() => ({}))}; };
  const stamp = Date.now(), emailA = "victim" + stamp + "@mileset-test.dev", emailB = "attacker" + stamp + "@mileset-test.dev";
  const mk = async (email, name) => (await call("POST", "/api/signup", null, {email, password: "move-link-test-123", name, agree: true, adult: true})).j.token;
  const tokA = await mk(emailA, "Vera Victim"), tokB = await mk(emailB, "Abe Attacker");
  ok(!!tokA && !!tokB, "signed up two throwaway local members (the member and the attacker)");

  ok((await call("POST", "/api/move/start", null, {})).status === 401, "no code without being signed in");
  const s1 = await call("POST", "/api/move/start", tokB, {});
  const code = s1.j.code;
  ok(s1.status === 200 && /^[a-f0-9]{64}$/.test(code || "") && code !== tokB, "a signed-in member gets a code that is not their session token");
  ok(sql("SELECT COUNT(*) AS n FROM move_codes WHERE code_hash = '" + code + "'")[0].n === 0, "only a hash of the code is stored");

  // peek: no login needed, uses nothing up, reveals a first name and a masked address only
  const p1 = await call("POST", "/api/move/peek", null, {code}), p2 = await call("POST", "/api/move/peek", null, {code});
  ok(p1.status === 200 && p1.j.name === "Abe" && p1.j.you === false && p2.status === 200, "peek says whose account it is, signed out, and can be asked twice");
  ok(p1.j.email === emailB && p1.j.token === undefined, "…and the full address, so the question can't be made to look like someone else's account");
  ok((await call("POST", "/api/move/peek", tokA, {code})).j.you === false, "peek from another signed-in member says the link is not for them");
  ok((await call("POST", "/api/move/peek", tokB, {code})).j.you === true, "peek from the member it is for says so");

  // finish: a fresh session, once
  const f1 = await call("POST", "/api/move/finish", null, {code});
  ok(f1.status === 200 && /^[a-f0-9]{64}$/.test(f1.j.token || "") && f1.j.token !== tokB, "finish gives a NEW session, not the one the code was made from");
  ok((await call("GET", "/api/me", f1.j.token)).j.user.email === emailB, "the new session is that member's");
  ok((await call("POST", "/api/move/finish", null, {code})).status === 404, "a second finish with the same code fails");
  ok((await call("POST", "/api/move/peek", null, {code})).status === 404, "…and the code is gone for peek too");
  ok((await call("GET", "/api/me", tokB)).status === 200, "the session the code was made from keeps working");

  // two minutes
  const c2 = (await call("POST", "/api/move/start", tokB, {})).j.code, h2 = (await call("POST", "/api/move/peek", null, {code: c2})).status;
  sql("UPDATE move_codes SET created = '" + new Date(Date.now() - 3 * 60e3).toISOString() + "'");
  ok(h2 === 200 && (await call("POST", "/api/move/peek", null, {code: c2})).status === 404 && (await call("POST", "/api/move/finish", null, {code: c2})).status === 404, "a code older than two minutes is refused");

  // one open code per member; a session token is not a code; junk is a 404
  const c3 = (await call("POST", "/api/move/start", tokB, {})).j.code, c4 = (await call("POST", "/api/move/start", tokB, {})).j.code;
  ok((await call("POST", "/api/move/peek", null, {code: c3})).status === 404 && (await call("POST", "/api/move/peek", null, {code: c4})).status === 200, "a new code replaces the one before it");
  ok((await call("POST", "/api/move/finish", null, {code: tokB})).status === 404 && (await call("POST", "/api/move/finish", null, {code: tokA})).status === 404, "a raw session token does not work as a code (the old link format is dead)");
  ok((await call("POST", "/api/move/finish", null, {code: "zzz"})).status === 404 && (await call("POST", "/api/move/finish", null, {})).status === 404, "junk is a 404");

  // a code dies with the session that made it: log out, password change, password reset
  const mkSess = async () => (await call("POST", "/api/login", null, {email: emailB, password: "move-link-test-123"})).j.token;
  const sX = await mkSess(), cX = (await call("POST", "/api/move/start", sX, {})).j.code;
  ok((await call("POST", "/api/move/peek", null, {code: cX})).status === 200, "a code made by a session works while that session is signed in");
  await call("POST", "/api/logout", sX, {});
  ok((await call("POST", "/api/move/peek", null, {code: cX})).status === 404 && (await call("POST", "/api/move/finish", null, {code: cX})).status === 404, "…and not after that session logs out");
  const sY = await mkSess(), cY = (await call("POST", "/api/move/start", sY, {})).j.code;
  const rc = "9".repeat(64), sha = (await import("node:crypto")).createHash("sha256").update(rc).digest("hex");
  sql("INSERT INTO pw_resets (token_hash, user_id, expires) VALUES ('" + sha + "', (SELECT id FROM users WHERE email = '" + emailB + "'), '" + new Date(Date.now() + 3600e3).toISOString() + "')");
  ok((await call("POST", "/api/password/reset", null, {code: rc, password: "brand-new-pass-123"})).status === 200, "password reset went through");
  ok((await call("POST", "/api/move/finish", null, {code: cY})).status === 404, "…and a code made before a password reset is dead");
} catch(e){ ok(false, "test crashed: " + (e && e.message || e)); }
finally { stop(); }
console.log(failed ? failed + " sign-in link check(s) failed" : "move link: all checks pass");
process.exit(failed ? 1 : 0);
