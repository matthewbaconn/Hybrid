// Dec 22 (Matthew: "take that out and make sure that everything knows"): our own review account is in not_members, so no
// count includes it. This checks, on a real local server with charging ON (as from Jan 1), that marking it
//   - lowers the public member count and gives the founding spot back,
//   - never takes free for life from anyone who joined after it (their number drops by one, and #101 gets in),
//   - leaves the review account itself able to sign in, with everything unlocked, whichever way it was marked.
// Local only, made-up people. Run: cd api && node ../tests/review_not_counted.mjs
import {spawn} from "node:child_process";
import crypto from "node:crypto";
import {mkdtempSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {d1exec} from "./d1_local.mjs";
import {freshDb} from "./d1_template.mjs";

const PORT = 8957, API = "http://127.0.0.1:" + PORT, PASS = "made-up-pass-" + Date.now(), dir = mkdtempSync(join(tmpdir(), "rvcount-"));
let failed = 0; const ok = (c, m) => { console.log((c ? "ok " : "::error::FAIL ") + m); if (!c) failed++; };
freshDb(dir);
const salt = "00112233445566778899aabbccddeeff", hash = crypto.pbkdf2Sync(PASS, salt, 100000, 32, "sha256").toString("hex");
// 102 accounts, one a minute: m001 is the owner (the oldest account), m050 is the review account, m102 is the 101st member
const id = n => "m" + String(n).padStart(3, "0"), at = n => new Date(Date.UTC(2026, 10, 12) + n * 6e4).toISOString();
const rows = Array.from({length: 102}, (_, i) => i + 1).map(n => `('${id(n)}', '${id(n)}@mileset.test', 'P', '${hash}', '${salt}', '${at(n)}', '${at(n)}', ${n === 50 ? "'founding', 'founding'" : "NULL, NULL"})`);
d1exec(dir, "DELETE FROM not_members; INSERT INTO users (id, email, name, pass_hash, salt, created, terms_at, plan, source) VALUES " + rows.join(",") + "; INSERT INTO not_members VALUES ('m001', 'owner', '" + at(1) + "')");
const dev = spawn("npx", ["wrangler", "dev", "--port", String(PORT), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir, "--var", "PAYWALL_ENABLED:1", "--var", "OUTBOX_URL:http://127.0.0.1:1/none"], {stdio: "ignore", detached: true});
try {
  for (let i = 0; i < 90; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await new Promise(r => setTimeout(r, 1000)); }
  const call = async (method, path, data, tok) => { const r = await fetch(API + path, {method, headers: {"Content-Type": "application/json", Origin: "http://localhost:8000", ...(tok ? {Authorization: "Bearer " + tok} : {})}, body: data ? JSON.stringify(data) : undefined}); return {s: r.status, ...await r.json().catch(() => ({}))}; };
  const tok = {}; for (const n of [10, 50, 51, 101, 102]) tok[n] = (await call("POST", "/api/login", {email: id(n) + "@mileset.test", password: PASS})).token;
  const ent = async n => (await call("GET", "/api/me", null, tok[n])).entitlement || {};
  const before = await call("GET", "/api/founding"), b = {}; for (const n of [10, 51, 101, 102]) b[n] = await ent(n);
  ok(before.members === 101 && before.left === 0, "before: 101 counted, no spots left (" + before.members + ", " + before.left + ")");
  ok(b[10].founding_no === 9 && b[51].founding_no === 50 && b[101].founding_no === 100 && b[102].tier === "comp" && b[102].founding_no === null && b[102].active, "before: founding numbers 9, 50, 100, and the 101st is free for life without a number");

  d1exec(dir, "INSERT INTO not_members VALUES ('m050', 'review', '" + at(200) + "')");
  const after = await call("GET", "/api/founding"), a = {}; for (const n of [10, 51, 101, 102]) a[n] = await ent(n);
  ok(after.members === 100, "after: one fewer member (" + after.members + ")");
  ok(a[10].founding_no === 9, "someone who joined before it keeps their number");
  ok(a[51].founding_no === 49 && a[101].founding_no === 99, "someone who joined after it moves up by one");
  ok([10, 51, 101].every(n => a[n].tier === "founding" && a[n].active && a[n].expires_at === null), "nobody loses free for life");
  ok(a[102].tier === "founding" && a[102].founding_no === 100, "the freed spot goes to the next member");

  const again = await call("POST", "/api/login", {email: "m050@mileset.test", password: PASS}), me = await call("GET", "/api/me", null, again.token);
  ok(again.s === 200 && me.s === 200 && (await call("GET", "/api/me", null, tok[50])).s === 200, "the review account signs in again, and its old session still works");
  ok(me.entitlement && me.entitlement.paywall === true && me.entitlement.active === true && me.entitlement.founding_no === null, "with charging on it has everything unlocked and no founding number");
  ok((await call("POST", "/api/food", {date: "2026-12-22", meal: "Lunch", items: [{name: "Test bowl", cal: 500, protein: 30, carbs: 50, fat: 15}]}, again.token)).s === 200, "and it can still log food");
} finally { try { process.kill(-dev.pid, "SIGKILL"); } catch(e){} rmSync(dir, {recursive: true, force: true}); }
console.log(failed ? failed + " failed" : "ALL PASS"); process.exit(failed ? 1 : 0);
