// What the crowd test found on Dec 27, 2026 stays fixed. Made-up members on this machine only (tests/crowd/run.mjs).
//   node tests/crowd/check.mjs
import {execFileSync} from "node:child_process";
import {mkdtempSync, readFileSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
const dir = mkdtempSync(join(tmpdir(), "crowd-check-")), here = new URL("./run.mjs", import.meta.url).pathname; let failed = 0;
const ok = (c, m) => { console.log((c ? "ok " : "::error::") + m); if (!c) failed++; };
const run = (args, env = {}) => { const out = join(dir, "out.json"), text = execFileSync("node", ["--no-warnings", here, ...args.map(String)], {env: {...process.env, CROWD_DIR: dir, OUT: out, DB_MS: "0", PUSH_MS: "0", AI_MS: "0", ...env}, encoding: "utf8"}); return {text, ...JSON.parse(readFileSync(out, "utf8"))}; };
try {
  // 1. the 15-minute job: Cloudflare lets one run ask for 10,000 things. It asked about six for every member even when nothing was due
  const quiet = run([400, "cron"], {ONLY: "quiet"}).cron[0], six = run([400, "cron"], {ONLY: "6:00"}).cron[0], seven = run([400, "cron"], {ONLY: "7:00"}).cron[0];
  ok(quiet.calls < 600, "a quiet run for 400 members asks for little (" + quiet.calls + " calls)");
  ok(six.calls / 400 < 10.5, "6 PM asks for at most 10.5 per member (" + (six.calls / 400).toFixed(1) + ")");
  ok(six.pushes === 280 && seven.pushes === 140, "everyone due still gets a reminder: " + six.pushes + " of 280 at 6 PM, " + seven.pushes + " of 140 at 7 AM");   // 7 AM since #992: everyone whose watch sent the night, once each
  // 2. a Garmin delivery that carries more than 100 members (the most values one database question takes)
  const g = run([300, "garmin"]).text.match(/stored for (\d+)/g) || [];
  ok(g.length === 2 && g.every(x => x === "stored for 150"), "a delivery with 150 members is stored for all of them, with our key and without (" + g.join(", ") + ")");
  // 3. the friends' feed starts from the friends, not from every workout anyone ever shared
  const feed = run([400, "crowd", 5], {SECS: "4", COPIES: "1", SCANS: "1"}).text;
  ok(!/SCAN [^\n]*(SCAN s\b|SCAN a\b)[^\n]*AS sid/.test(feed) && /errors \{\}/.test(feed), "the friends' feed reads only friends' workouts, and nobody got an error");
} finally { rmSync(dir, {recursive: true, force: true}); }
process.exit(failed ? 1 : 0);
