// Lets the tests, written for Linux, run on Stark (Windows). Loaded with --import before each test; does nothing elsewhere.
// Windows can't start "npx" without a shell, has no process groups (process.kill(-pid)), and opens a window for a detached program.
import cp from "node:child_process"; import fs from "node:fs"; import path from "node:path"; import {pathToFileURL} from "node:url"; import {syncBuiltinESMExports, registerHooks} from "node:module";
// "/C:/Users/..." is how an address names a Windows file; the tests that find their own folder that way need "C:/Users/..."
export const fixPath = src => src.replaceAll("new URL(import.meta.url).pathname", 'decodeURIComponent(new URL(import.meta.url).pathname).replace(/^\\/([A-Za-z]:)/, "$1")');
if (process.platform === "win32" || process.env.MORNING_SHIM_TEST) registerHooks({resolve: (spec, ctx, next) => next((ctx.conditions || []).includes("import") && /^([A-Za-z]:[\\/]|\/)/.test(spec) ? pathToFileURL(spec).href : spec, ctx), load(url, ctx, next){ const r = next(url, ctx);
  if (!/\/tests\/[^/]+\.mjs$/.test(url) || !r.source) return r; const was = Buffer.from(r.source).toString("utf8"); return was.includes("import.meta.url).pathname") ? {...r, source: fixPath(was)} : r; }});
if (process.platform === "win32"){
  const npx = path.join(path.dirname(process.execPath), "node_modules", "npm", "bin", "npx-cli.js");
  const fix = (cmd, args, o) => { if (!Array.isArray(args)){ o = args; args = []; } const n = cmd === "npx" || cmd === "node"; return [n ? process.execPath : cmd, cmd === "npx" ? [npx, ...args] : args, {...(o || {}), detached: false, windowsHide: true}]; };
  for (const k of ["spawn", "spawnSync", "execFileSync"]){ const was = cp[k]; cp[k] = (c, a, o) => was(...fix(c, a, o)); }
  const kill = process.kill.bind(process);
  process.kill = (pid, sig) => { if (pid < 0){ cp.spawnSync("taskkill", ["/pid", String(-pid), "/T", "/F"], {stdio: "ignore"}); return true; } return kill(pid, sig); };
  // Windows keeps a stopped server's files busy for a moment: try again for a while, and never fail a test over its own leftovers
  const rm = fs.rmSync; fs.rmSync = (p, o) => { try { rm(p, {maxRetries: 20, retryDelay: 250, ...o}); } catch(e){ if (!["EPERM", "EBUSY", "ENOTEMPTY", "EACCES"].includes(e.code)) throw e; } };
  syncBuiltinESMExports();
}
