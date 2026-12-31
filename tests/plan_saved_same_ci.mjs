// Runs plan_saved_same.mjs in the pull request checks: main's plan.js is fetched first, because the checks only download the branch.
// Added after #1028 (Dec 30, 2026) reshaped saved plans and nothing on main compared recent plans with the live version.
// When it fails, limit the plan.js change to newer plans (gate it on the plan's built date). Run: node tests/plan_saved_same_ci.mjs
import {spawnSync} from "node:child_process"; import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import {fileURLToPath} from "node:url";
const root = fileURLToPath(new URL("..", import.meta.url)), git = (...a) => spawnSync("git", a, {cwd: root, encoding: "utf8", maxBuffer: 64e6});
let ref = "origin/main";
const shallow = git("rev-parse", "--is-shallow-repository").stdout.trim() === "true" ? ["--depth", "1"] : [];   // never cut a full clone's history
if (!process.env.OLD && git("fetch", "-q", ...shallow, "origin", "main").status === 0) ref = "FETCH_HEAD";
const src = process.env.OLD ? null : git("show", ref + ":plan.js"), dir = fs.mkdtempSync(path.join(os.tmpdir(), "mainplan-")), old = process.env.OLD || path.join(dir, "plan.js");
let bad = 0;
if (src && src.status !== 0){ bad = 1; console.log("FAIL saved plans: main's plan.js can't be read, so nothing was compared"); }
else {
  if (src) fs.writeFileSync(old, src.stdout);
  if (fs.readFileSync(old, "utf8") === fs.readFileSync(path.join(root, "plan.js"), "utf8")) console.log("ok saved plans: plan.js is the same as main's");
  else { const r = spawnSync(process.execPath, [fileURLToPath(new URL("./plan_saved_same.mjs", import.meta.url))], {encoding: "utf8", env: {...process.env, OLD: old}, maxBuffer: 64e6});
    bad = r.status === 0 ? 0 : 1; console.log((bad ? "FAIL" : "ok") + " saved plans come out the same as on main\n" + r.stdout + (r.stderr || "")); }
}
fs.rmSync(dir, {recursive: true, force: true});
if (process.argv[1] === fileURLToPath(import.meta.url)) process.exit(bad);
export default bad;
