// Lets the tests, written for Linux, run on Stark (Windows). Loaded with --import before each test; does nothing elsewhere.
// Windows can't start "npx" without a shell, has no process groups (process.kill(-pid)), and opens a window for a detached program.
import cp from "node:child_process"; import path from "node:path"; import {syncBuiltinESMExports} from "node:module";
if (process.platform === "win32"){
  const npx = path.join(path.dirname(process.execPath), "node_modules", "npm", "bin", "npx-cli.js");
  const fix = (cmd, args, o) => { if (!Array.isArray(args)){ o = args; args = []; } const n = cmd === "npx" || cmd === "node"; return [n ? process.execPath : cmd, cmd === "npx" ? [npx, ...args] : args, {...(o || {}), detached: false, windowsHide: true}]; };
  for (const k of ["spawn", "spawnSync", "execFileSync"]){ const was = cp[k]; cp[k] = (c, a, o) => was(...fix(c, a, o)); }
  const kill = process.kill.bind(process);
  process.kill = (pid, sig) => { if (pid < 0){ cp.spawnSync("taskkill", ["/pid", String(-pid), "/T", "/F"], {stdio: "ignore"}); return true; } return kill(pid, sig); };
  syncBuiltinESMExports();
}
