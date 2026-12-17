// Pre-flight: every script the checks and the ship gate run must at least parse (Dec 7: #388 sat for hours because
// a "//" comment broke tests/garmin_mail.mjs, and nothing said so until the full run reached it).
//   node tests/syntax_all.mjs        (also runs inside tests/plan_features.mjs, so PR checks catch it first)
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
let bad = 0, n = 0;
const files = (dir, ext) => { try { return readdirSync(join(root, dir)).filter(f => f.endsWith(ext)).map(f => dir + "/" + f); } catch { return []; } };
const jobs = [
  ...["tests", "api", "hq", "tools"].flatMap(d => files(d, ".mjs").map(f => ["node", ["--check", f]])),
  ...["hq", "api", "."].flatMap(d => files(d, ".js").map(f => ["node", ["--check", f]])),
  ...files("tests", ".sh").map(f => ["bash", ["-n", f]]),
];
for (const [cmd, args] of jobs) {
  const f = args[args.length - 1];
  if (cmd === "node" && /(^|\/)(vendor|node_modules)\//.test(f)) continue;
  n++;
  const opts = { cwd: root, encoding: "utf8" };
  let r;
  if (cmd === "bash" && process.platform === "win32") {
    // Git for Windows may install Bash outside PATH and check out scripts with CRLF.
    const gitBash = join(process.env.ProgramFiles || "C:\\Program Files", "Git", "bin", "bash.exe");
    const input = readFileSync(join(root, f), "utf8").replaceAll("\r\n", "\n");
    r = spawnSync(existsSync(gitBash) ? gitBash : cmd, ["-n"], {...opts, input});
  } else {
    r = spawnSync(cmd, args, opts);
  }
  if (r.status !== 0) { bad++; console.log("FAIL syntax: " + f + " - " + ((r.stderr || "").split("\n").find(l => /Error/.test(l)) || (r.stderr || "").split("\n")[0] || "does not parse").slice(0, 160)); }
}
console.log((bad ? "FAIL " : "ok   ") + n + " scripts parse" + (bad ? " (" + bad + " do not)" : ""));
if (import.meta.url.endsWith("/syntax_all.mjs") && process.argv[1] && process.argv[1].endsWith("syntax_all.mjs")) process.exit(bad ? 1 : 0);
export default bad;
