// One way for tests to run SQL on the local D1 database (`wrangler d1 execute --local`).
// Why (Dec 11, 2026): the local dev server holds the same SQLite file, so a write it is making at that moment can make
// one `d1 execute` fail with "database is locked". That turned PR checks and the HQ check red at random (hq_state,
// garmin webhook and garmin backfill crashes on Dec 3, 9 and 10). A locked or dropped call is retried a few times with
// a short wait; a real SQL mistake (bad syntax, a missing table, a broken constraint) fails at once with wrangler's own
// words, so a broken test still says what broke.
import {execFileSync} from "node:child_process";
import {existsSync} from "node:fs";
import {tmpdir} from "node:os";
const WR = existsSync("node_modules/wrangler/bin/wrangler.js") ? [process.execPath, ["node_modules/wrangler/bin/wrangler.js"]] : ["npx", ["wrangler"]];

const REAL_SQL_ERROR = /syntax error|no such (table|column)|constraint failed|SQLITE_ERROR|SQLITE_CONSTRAINT|datatype mismatch/i;

// Runs one SQL command and returns wrangler's JSON output as text (what `execFileSync(... "--json" ...)` returned).
export function d1exec(dir, q, tries = 5){
  for (let i = 0; ; i++){
    try {
      return execFileSync(WR[0], [...WR[1], "d1", "execute", "hybrid", "--local", "--persist-to", dir, "--json", "--command", q],
        {encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024, env: {...process.env, XDG_CONFIG_HOME: process.env.XDG_CONFIG_HOME || tmpdir()}});
    } catch(e){
      const why = String(e.stderr || "") + String(e.stdout || "") + String(e.message || "");
      if (REAL_SQL_ERROR.test(why) || i >= tries - 1) throw new Error("wrangler d1 execute failed" + (i ? " after " + (i + 1) + " tries" : "") + ": " + why.slice(-600));
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, (1 + i) * 1000);
    }
  }
}
