// Deleting an account leaves nothing under its id (Dec 22, 2026; Boss: "yes" to clearing the leftover ID-only records too). Every
// table with a user_id column gets a row for two members; one deletes the account. Nothing of theirs may stay except a payment
// record with the person's link blanked, and nothing of the other member's may go. A new table that forgets the delete fails here.
//   cd api && node ../tests/account_delete.mjs      (starts wrangler dev on a throwaway local database)
import fs from "node:fs"; import path from "node:path";
import {spawn, execFileSync} from "node:child_process";
import {tmpdir} from "node:os";
import {d1exec} from "./d1_local.mjs";
import {ID_ONLY} from "../api/hq_state.mjs";
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
// the SQL calls above block this process, so a kept-open connection can be stale by the next request: one more try on a fresh one
const fetchRetry = async (u, o) => { try { return await fetch(u, o); } catch(e){ await sleep(500); return fetch(u, o); } };
const PORT = 8846, BASE = "http://127.0.0.1:" + PORT, dir = fs.mkdtempSync(path.join(tmpdir(), "acctdel-"));
const sql = q => JSON.parse(d1exec(dir, q))[0].results;
execFileSync("npx", ["wrangler", "d1", "migrations", "apply", "hybrid", "--local", "--persist-to", dir], {stdio: "ignore", env: {...process.env, CI: "1"}});
const dev = spawn("npx", ["wrangler", "dev", "--port", String(PORT), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir], {stdio: "ignore", detached: true});
const H = {"Content-Type": "application/json", Origin: "https://milesetapp.com"};
const su = async (email, name) => (await (await fetch(BASE + "/api/signup", {method: "POST", headers: H, body: JSON.stringify({email, password: "Leaving-box-123!", name, agree: true})})).json()).token;
try {
  for (let i = 0; i < 40; i++){ try { if ((await fetch(BASE + "/api/health")).ok) break; } catch(e){} await sleep(1500); }
  await su("owner@del.test", "Owner"); const tok = await su("gone@del.test", "Gone"); await su("stays@del.test", "Stays");
  const id = e => sql("SELECT id FROM users WHERE email = '" + e + "@del.test'")[0].id, G = id("gone"), S = id("stays");
  const tables = sql("SELECT m.name AS t FROM sqlite_master m WHERE m.type = 'table' AND EXISTS(SELECT 1 FROM pragma_table_info(m.name) WHERE name = 'user_id') ORDER BY m.name IN ('community_comments', 'community_kudos'), 1").map(r => r.t);   // a comment or a kudos needs its shared workout first
  const count = u => sql("SELECT " + tables.map(x => "(SELECT COUNT(*) FROM " + x + " WHERE user_id = '" + u + "') AS " + x).join(", "))[0];
  const box = "a".repeat(64);
  // one row per member in every such table: made-up text in each required column, unique per member
  const stmts = ["INSERT INTO crews (id, name, code, owner_id, created) VALUES ('crew1', 'Crew', 'CODE1', '" + S + "', '2026-12-01')"], info = sql("SELECT m.name AS t, c.name, c.type, c.\"notnull\" AS nn, c.pk FROM sqlite_master m, pragma_table_info(m.name) c WHERE m.type = 'table' AND m.name IN ('" + tables.join("','") + "')");
  for (const x of tables) for (const u of [G, S]){
    const cols = info.filter(c => c.t === x && ( c.name === "user_id" || c.nn || (c.pk && !/INT/i.test(c.type)) || c.name === "tx_id"));
    stmts.push("INSERT OR IGNORE INTO " + x + " (" + cols.map(c => c.name).join(", ") + ") VALUES (" + cols.map(c => ["user_id", "from_id", "blocked_id"].includes(c.name) ? "'" + u + "'" : c.name === "crew_id" ? "'crew1'" :
      x === "admin_log" && c.name === "kind" ? "'welcome'" : /INT|REAL/i.test(c.type) ? "1" : "'t-" + u.slice(0, 8) + "'").join(", ") + ")");
  }
  stmts.push("INSERT INTO ai_spend (k, micros, calls) VALUES ('u:2026-12-20:" + G + "', 5, 1), ('u:2026-12-20:" + S + "', 5, 1), ('g:2026-12-20', 10, 2)");
  d1exec(dir, stmts.join("; "));
  const g0 = count(G), s0 = count(S);
  t(tables.length > 30 && tables.every(x => g0[x] > 0 && s0[x] > 0), "both members have a row in all " + tables.length + " tables with a member id" + (tables.filter(x => !g0[x]).length ? " MISSING " + tables.filter(x => !g0[x]) : ""));
  t(ID_ONLY.every(x => tables.includes(x)), "every ID-only table exists");
  const r = await fetchRetry(BASE + "/api/account", {method: "DELETE", headers: {Origin: H.Origin, Authorization: "Bearer " + tok}});
  const g1 = count(G), s1 = count(S), left = tables.filter(x => g1[x] > 0);
  t(r.status === 200 && !sql("SELECT 1 AS x FROM users WHERE id = '" + G + "'").length, "the account is deleted");
  t(!left.length, "nothing stays under the deleted account's id" + (left.length ? ": " + left : ""));
  t(!sql("SELECT 1 AS x FROM ai_spend WHERE k LIKE '%" + G + "'").length && sql("SELECT COUNT(*) AS n FROM ai_spend WHERE k IN ('u:2026-12-20:" + S + "', 'g:2026-12-20')")[0].n === 2, "the account's own AI cost counter goes; the other member's and the daily total stay");
  t(sql("SELECT COUNT(*) AS n FROM subscription_payments WHERE user_id IS NULL AND tx_id = 't-" + G.slice(0, 8) + "'")[0].n === 1, "the payment record stays with the person's link blanked");
  t(tables.every(x => s1[x] === s0[x]), "the other member keeps every row" + (tables.filter(x => s1[x] !== s0[x]).map(x => " " + x)));
  // rows from accounts deleted before this: counted for HQ, never touched
  d1exec(dir, ["INSERT INTO lifecycle_mail (user_id, kind, sent_at) VALUES ('oldgone1', 'nudge7', '2026-12-01')", "INSERT INTO ai_spend (k, micros, calls) VALUES ('u:2026-12-01:oldgone1', 5, 1)",
    "INSERT INTO admin_log (sig_hash, kind, user_id, at) VALUES ('sigx', 'okrec', 'notamember', '2026-12-01')",
    "INSERT INTO hq_box (box, d, iv, ct, created) VALUES ('" + box + "', 'state', 'x', 'y', '2099-01-01T00:00:00.000Z')"].join("; "));
  const src = fs.readFileSync(new URL("../api/hq_state.mjs", import.meta.url), "utf8");
  const hs = await (await fetchRetry(BASE + "/api/hq-state?box=" + box)).json(), L = hs.left_after_delete || {};
  t(L.lifecycle_mail === 1 && L.ai_spend === 1 && L.admin_log === 0 && L.member_trained === 0, "HQ's live state counts what older deletions left behind " + JSON.stringify(L));
  t(sql("SELECT COUNT(*) AS n FROM lifecycle_mail WHERE user_id = 'oldgone1'")[0].n === 1 && !/DELETE FROM/.test(src), "and only counts it: nothing is cleared");
} catch(e){ console.log("FAIL " + (e && e.stack || e), (String(e && e.message).match(/"text": .*/g) || []).join(" ")); bad++; }
finally { try { process.kill(-dev.pid); } catch(e){} fs.rmSync(dir, {recursive: true, force: true}); }
console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
