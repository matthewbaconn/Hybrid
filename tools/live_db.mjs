// Point api/wrangler.toml at the database the app uses now (Dec 26, 2026). Run inside api/, with wrangler installed:
//   node ../tools/live_db.mjs
// The members' data moves to a fresh database (api/db_move.mjs, tools/db_move.py). One row in the fresh one, _db_move, says which
// of the two is in use. Deploys, migrations, backups and the nightly checks ask it here, so they follow the data by themselves,
// on the move and on the way back. While the copy runs, or if the switch can't be read, this stops the job: guessing could
// change or back up the wrong database. Prints which one is in use, never a row (this repo's logs are public).
import {spawnSync} from "node:child_process"; import {readFileSync, writeFileSync} from "node:fs";
const FIRST = "hybrid", FRESH = "hybrid-2", HOLE = "REPLACED_BY_DEPLOY_WORKFLOW", FILE = "wrangler.toml";
const W = (process.env.WRANGLER || "npx wrangler").split(" "), WAIT = +(process.env.LIVE_DB_WAIT || 5000);
const stop = m => { console.log("::error::" + m); process.exit(1); };
const pause = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
/** wrangler's answer as JSON, tried three times; its own words aren't shown */
const ask = (...a) => { for (let i = 0; i < 3; i++){ if (i) pause(WAIT * i);
  const r = spawnSync(W[0], [...W.slice(1), "d1", ...a, "--json"], {encoding: "utf8", maxBuffer: 1e8, env: {...process.env, CI: "1"}});
  if (r.status === 0) try { return JSON.parse(r.stdout); } catch(e){} } return null; };
const rows = sql => { const x = ask("execute", FRESH, "--remote", "--command", sql), r = Array.isArray(x) && x[0] && x[0].results; return Array.isArray(r) ? r : stop("The switch between the two databases can't be read, so nothing was done. Run this again in a few minutes."); };

const toml = readFileSync(FILE, "utf8"); if (toml.split(HOLE).length !== 2) stop(FILE + " should name the live database's place exactly once.");
const list = ask("list") || stop("Cloudflare's list of databases can't be read.");
const id = name => { const x = list.filter(d => d.name === name); return x.length === 1 ? x[0].uuid : stop("There are " + x.length + " databases called " + name + "."); };
let state = "old";
if (rows("SELECT name FROM sqlite_master WHERE type = 'table' AND name = '_db_move'").length){
  const [row] = rows("SELECT state, until FROM _db_move WHERE id = 1");
  if (row && row.state === "pause" && Date.now() < Date.parse(row.until)) stop("The members' data is being copied to the new database right now. Run this again in a few minutes.");
  if (row && row.state === "new") state = "new";   // anything else is the first one, exactly as the app reads it
}
const name = state === "new" ? FRESH : FIRST;
writeFileSync(FILE, toml.replace(HOLE, id(name))); console.log("The app's database now: " + name);
