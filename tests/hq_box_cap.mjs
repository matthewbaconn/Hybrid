// HQ mailbox cap (Dec 1, 2026): old, already-handled rows don't block new commands. Runs its own local API on a
// throwaway database; nothing here touches live data.   cd api && node ../tests/hq_box_cap.mjs
import {spawn, execFileSync} from "node:child_process";
import {mkdtempSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import crypto from "node:crypto";

const PORT = 8804, API = "http://127.0.0.1:" + PORT;
let failed = 0;
const ok = (cond, msg) => { console.log((cond ? "ok " : "::error::") + msg); if (!cond) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const dir = mkdtempSync(join(tmpdir(), "hqbox-"));
const sql = q => execFileSync("npx", ["wrangler", "d1", "execute", "hybrid", "--local", "--persist-to", dir, "--json", "--command", q], {encoding: "utf8", stdio: ["ignore", "pipe", "ignore"]});
execFileSync("npx", ["wrangler", "d1", "migrations", "apply", "hybrid", "--local", "--persist-to", dir], {stdio: "ignore", env: {...process.env, CI: "1"}});
const fill = (box, minutesAgo, count = 200, kind = null) => { const t = new Date(Date.now() - minutesAgo * 60e3).toISOString();
  for (let k = 0; k < count; k += 250){ const rows = [];
    for (let i = k; i < Math.min(count, k + 250); i++) rows.push(`('${box}', 'in', '${"A".repeat(16)}', '${"B".repeat(40)}', '${t}', '${crypto.randomUUID()}', ${kind ? "'" + kind + "'" : "NULL"})`);
    sql("INSERT INTO hq_box (box, d, iv, ct, created, cid, k) VALUES " + rows.join(", ")); } };
// Dec 2: every row goes in before the local API starts. Writing with the CLI while `wrangler dev` holds the same
// database failed now and then (the 2,000-row fill), which held back an approved change at the gate.
const oldBox = "a".repeat(64), busyBox = "b".repeat(64), fullBox = "c".repeat(64);
fill(oldBox, 90);                      // 200 handled commands from 90 minutes ago (what Matthew's box looked like)
fill(busyBox, 5);                      // 200 in the last five minutes (a flood)
fill(fullBox, 600, 2000);              // 2,000 kept rows, none in the last hour (Dec 4: Matthew's box after a day of normal use)
// Dec 8: HQ's tab reads (k = 'r') have their own allowance. Matthew's approvals came back "Vesper's mailbox is full" after
// an evening of refreshes, previews and retried approvals.
const readBox = "d".repeat(64), cmdBox = "e".repeat(64), readFlood = "f".repeat(64);
fill(readBox, 10, 400, "r");           // 400 reads in the last hour: commands still go in
fill(cmdBox, 10, 200);                 // 200 commands in the last hour: reads still go in
fill(readFlood, 10, 600, "r");         // 600 reads in the last hour: the read allowance is full
const dev = spawn("npx", ["wrangler", "dev", "--port", String(PORT), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir,
  "--var", "OUTBOX_URL:http://127.0.0.1:1/none"], {stdio: "ignore", detached: true});
const stop = () => { try { process.kill(-dev.pid); } catch(e){} rmSync(dir, {recursive: true, force: true}); };
const post = async (box, n, kind) => { for (let i = 0; ; i++){ try { const r = await fetch(API + "/api/hq/box/" + box, {method: "POST", headers: {"Content-Type": "application/json", "CF-Connecting-IP": "10.0.0." + n},
    body: JSON.stringify({d: "in", cid: crypto.randomUUID(), ...(kind ? {k: kind} : {}), iv: "A".repeat(16), ct: "B".repeat(40)})}); return r.status; } catch(e){ if (i >= 20) throw e; await sleep(700); } } };
try {
  ok(await post(oldBox, 1) === 200, "200 old, handled rows no longer block a new command (the Dec 1 'didn't reach Vesper')");
  ok(await post(busyBox, 2) === 429, "200 rows in the last hour still stop a flood");
  ok(await post(fullBox, 3) === 200, "2,000 kept rows, all over an hour old, are cleared and the new command goes in (the Dec 4 'didn't reach Vesper')");
  ok(await post(fullBox, 4) === 200, "and the next command goes in too");
  ok(await post(readBox, 5) === 200, "400 reads in the last hour don't block an approval (the Dec 7 'mailbox is full')");
  ok(await post(cmdBox, 6, "r") === 200, "200 commands in the last hour don't block a tab read");
  ok(await post(cmdBox, 7) === 429, "and they still stop a 201st command");
  ok(await post(readFlood, 8, "r") === 429, "600 reads in the last hour stop a read flood");
  ok(await post(readFlood, 9) === 200, "while a command still goes in");
  ok(sql("SELECT k FROM hq_box WHERE box = '" + readFlood + "' ORDER BY id DESC LIMIT 1").includes('"k": null'), "a command is stored as a command (k NULL), not a read");
} catch(e){ console.log("::error::" + (e && e.stack || e)); failed++; }
finally { stop(); }
console.log(failed ? `${failed} failed` : "HQ mailbox cap OK: 200 commands and 600 reads an hour, each on its own; old rows give way at 2,000");
process.exit(failed ? 1 : 0);
