// The Build 13 switch for the race day plan and effort with VO2 max (Dec 23, 2026), on a real local server with made-up people: while it is held (api/build13.mjs)
// only Apple's review account and the owner get features.raceplan, features.effort, features.nextmeal and features.weekreview; BUILD13_OPEN with their names gives them to everyone. Run: cd api && node ../tests/race_plan_gate.mjs
import {spawn} from "node:child_process"; import crypto from "node:crypto"; import {mkdtempSync, rmSync, readFileSync} from "node:fs"; import {tmpdir} from "node:os"; import {join} from "node:path";
import {d1exec} from "./d1_local.mjs"; import {freshDb} from "./d1_template.mjs";
const dir = mkdtempSync(join(tmpdir(), "rplan-")), PASS = "made-up-pass-" + Date.now(), salt = "00112233445566778899aabbccddeeff", hash = crypto.pbkdf2Sync(PASS, salt, 100000, 32, "sha256").toString("hex");
let failed = 0; const ok = (c, m) => { console.log((c ? "ok " : "::error::FAIL ") + m); if (!c) failed++; };
{ const o = (/^BUILD13_OPEN = "([^"]*)"$/m.exec(readFileSync(new URL("../api/wrangler.toml", import.meta.url), "utf8")) || ["", ""])[1].split(","); ok(["raceplan", "effort", "nextmeal", "weekreview"].every(k => o.includes(k)), "open to every member since January 1, 2027"); }
freshDb(dir); const WHO = ["owner", "member", "review"];
d1exec(dir, "DELETE FROM not_members; INSERT INTO users (id, email, name, pass_hash, salt, created, terms_at) VALUES " + WHO.map((w, i) => `('${w}', '${w}@mileset.test', 'P', '${hash}', '${salt}', '2026-11-1${i}T00:00:00Z', '2026-11-1${i}T00:00:00Z')`).join(",") + "; INSERT INTO not_members VALUES ('review', 'review', '2026-12-01T00:00:00Z')");
async function run(v, port, want){
  const API = "http://127.0.0.1:" + port, dev = spawn("npx", ["wrangler", "dev", "--port", String(port), "--local-upstream", "127.0.0.1:" + port, "--persist-to", dir, "--var", "BUILD13_OPEN:" + v], {stdio: "ignore", detached: true});
  try {
    for (let i = 0; i < 90; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await new Promise(r => setTimeout(r, 1000)); }
    for (const w of WHO){ const h = {"Content-Type": "application/json", Origin: "http://localhost:8000"}, l = await (await fetch(API + "/api/login", {method: "POST", headers: h, body: JSON.stringify({email: w + "@mileset.test", password: PASS})})).json();
      const me = await (await fetch(API + "/api/me", {headers: {...h, Authorization: "Bearer " + l.token}})).json(); for (const k of ["raceplan", "effort", "nextmeal", "weekreview"]) ok(!!me.features && me.features[k] === want.includes(w), 'BUILD13_OPEN "' + v + '": ' + w + " " + (want.includes(w) ? "has " : "doesn't have ") + k); }
  } finally { try { process.kill(-dev.pid, "SIGKILL"); } catch(e){} }
}
try { await run("", 8961, ["owner", "review"]); await run("raceplan,effort,nextmeal,weekreview", 8962, WHO); } finally { rmSync(dir, {recursive: true, force: true}); }
console.log(failed ? failed + " failed" : "race plan switch: all pass"); process.exit(failed ? 1 : 0);
