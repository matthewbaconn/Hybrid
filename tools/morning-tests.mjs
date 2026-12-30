// The morning run of the app's tests, no AI (Dec 29, 2026; Matthew: "make sure everything is right, every morning, for the least amount
// of Claude usage"). Runs every test in tests/morning.json on this checkout, a few at a time. One that fails is run once more on its own,
// so a slow moment isn't called a bug. The result is one small file that Vesper's server reads at 7 AM ET (vesper-relay
// status/morning-tests.json, vesper/jobs_numbers.py): it goes in the 7:30 brief, and only a real failure starts a worker, once.
// Made-up members and throwaway databases only: nothing here touches live data, sends anything or costs money.
// On Stark: tools/morning-tests.ps1 gets the latest main and runs this with --publish.
// Run: node tools/morning-tests.mjs [--only name,name] [--area plans] [--out file] [--publish | --publish-try]
import {spawn, spawnSync, execFileSync} from "node:child_process";
import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import {fileURLToPath, pathToFileURL} from "node:url";
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."), win = process.platform === "win32";
const arg = k => { const i = process.argv.indexOf("--" + k); return i < 0 ? "" : process.argv[i + 1] || ""; }, has = k => process.argv.includes("--" + k);
const NOT_SERVED = new Set(["8000", "9999"]);   // addresses the tests name but don't serve
const LANES = Math.max(1, +arg("lanes") || Math.min(4, Math.floor(os.cpus().length / 2))), SERVERS = os.cpus().length >= 8 ? 2 : 1, LIMIT_S = 12 * 60, ALL_S = 80 * 60;
const list = JSON.parse(fs.readFileSync(path.join(root, "tests", "morning.json"), "utf8")), only = arg("only").split(",").filter(Boolean), t0 = Date.now();
const git = (...a) => { try { return execFileSync("git", a, {cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"]}).trim(); } catch(e){ return ""; } };
const limit = j => j.minutes ? j.minutes * 60 : LIMIT_S;   // a slow test has its own limit in tests/morning.json
const logs = fs.mkdtempSync(path.join(os.tmpdir(), "morning-")), shim = pathToFileURL(path.join(root, "tools", "morning-shim.mjs")).href;

const jobs = list.tests.filter(t => (!only.length || only.includes(t.name)) && (!arg("area") || t.area === arg("area"))).map(t => { const file = path.join(root, "tests", t.name + ".mjs"), src = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
  // a test that starts its own API runs from api/, and two that use the same port never run together
  return {...t, file, missing: !src, server: /persist-to|d1_local/.test(src), ports: new Set(src.match(/\b(?:8[01789]|9[0-9])\d\d\b/g) || []).difference(NOT_SERVED)}; });
if (!jobs.length){ console.log("no such test in tests/morning.json"); process.exit(2); }

function run(j){ return new Promise(done => { const at = Date.now(), log = path.join(logs, j.name + (j.again ? "-2" : "") + ".txt"), out = fs.openSync(log, "w");
  const p = spawn(process.execPath, ["--no-warnings", "--import", shim, j.file], {cwd: j.server ? path.join(root, "api") : root, stdio: ["ignore", out, out], detached: !win, windowsHide: true, env: {...process.env, CI: "1"}});
  const stop = () => { try { win ? spawnSync("taskkill", ["/pid", String(p.pid), "/T", "/F"], {stdio: "ignore"}) : process.kill(-p.pid, "SIGKILL"); } catch(e){} };
  let late = false; const timer = setTimeout(() => { late = true; stop(); }, limit(j) * 1000);
  p.on("exit", code => { clearTimeout(timer); if (!win) stop(); fs.closeSync(out); done({code: late ? -1 : code, late, log, sec: Math.round((Date.now() - at) / 1000), text: fs.readFileSync(log, "utf8")}); }); }); }
// the first line that says what is wrong, short enough for the brief
function why(j, r){ if (j.missing) return "the test file is gone"; if (r.late) return "didn't finish in " + limit(j) / 60 + " minutes";
  const l = r.text.split(/\r?\n/).filter(x => /^\s*(FAIL|::error::|✗|not ok)|AssertionError|^\w*Error:/.test(x)), s = (l[0] || r.text.trim().split(/\r?\n/).pop() || "stopped with code " + r.code).replace(/^\s*(FAIL|::error::|✗|not ok)\s*/, "").replace(/\s+/g, " ").slice(0, 130);
  return s + (l.length > 1 ? " (and " + (l.length - 1) + " more)" : ""); }

const results = [], waiting = jobs.slice(), running = new Set();
const say = (j, r, st, what) => console.log(st.padEnd(7) + j.area.padEnd(14) + j.name.padEnd(24) + (r ? r.sec + " s" : "") + (what ? "  " + what : ""));
async function lane(){ while (waiting.length){
  const i = waiting.findIndex(j => !(j.server && [...running].filter(x => x.server).length >= SERVERS) && ![...running].some(x => [...j.ports].some(p => x.ports.has(p))));
  if (i < 0){ await new Promise(r => setTimeout(r, 500)); continue; }
  const j = waiting.splice(i, 1)[0];
  if (Date.now() - t0 > ALL_S * 1000){ results.push({name: j.name, area: j.area, state: "failed", what: "not run: the whole run took too long"}); continue; }
  running.add(j); const r = j.missing ? {code: 1, text: "", sec: 0} : await run(j); running.delete(j);
  if (r.code === 0 || j.missing || r.late) finish(j, r); else again.push(j); } }
const again = [];
function finish(j, r){ const good = r.code === 0, what = good ? "" : why(j, r);
  results.push({name: j.name, area: j.area, state: good ? "passed" : "failed", ...(good ? {} : {what: j.name + ": " + what}), sec: r.sec}); say(j, r, good ? "passed" : "FAILED", what); if (!good && r.log) console.log("        " + r.log);
  const seen = new Set(); for (const m of r.text.matchAll(/^known (.+?) :: /gm)){ const k = (list.known || []).find(k => k.check === m[1]); if (k && !seen.has(k.what)){ seen.add(k.what); results.push({name: k.check, area: j.area, state: "known", what: k.what, by: k.by}); } } }
await Promise.all(Array.from({length: LANES}, lane));
for (const j of again){ console.log("again  " + j.name); j.again = true; finish(j, await run(j)); }

const n = s => results.filter(r => r.state === s).length, doc = {finished: new Date().toISOString(), version: git("rev-parse", "HEAD").slice(0, 12), minutes: Math.round((Date.now() - t0) / 60000), results};
// many failures at once have one cause (the machine, or something every screen uses): one report and one worker, not one for each part
const bad = results.filter(r => r.state === "failed");
if (!has("publish-try") && bad.length > 10) doc.results = [...results.filter(r => r.state !== "failed"), {name: "many at once", area: "code", state: "failed", what: bad.length + " of " + jobs.length + " tests failed at once, so look for one shared cause first (this machine, or a file every screen uses). For example " + bad[0].what}];
if (arg("out")) fs.writeFileSync(arg("out"), JSON.stringify(doc, null, 1));
console.log(n("passed") + " passed, " + n("failed") + " failed, " + n("known") + " known and being fixed, " + doc.minutes + " min, version " + doc.version);
if (has("publish") || has("publish-try")){ const part = only.length || arg("area") || has("publish-try");   // a trial or a part goes in its own file, which nothing acts on
  const api = "repos/matthewbaconn/vesper-relay/contents/status/morning-tests" + (part ? "-try" : "") + ".json", gh = (args, input) => spawnSync("gh", ["api", ...args], {encoding: "utf8", input, windowsHide: true}); let ok = false, last = "";
  for (let i = 0; i < 4 && !ok; i++){ const old = gh([api, "--jq", ".sha"]); const r = gh(["-X", "PUT", api, "--input", "-"], JSON.stringify({message: "status: morning tests", content: Buffer.from(JSON.stringify(doc, null, 1) + "\n").toString("base64"), ...(old.status === 0 ? {sha: old.stdout.trim()} : {})}));
    ok = r.status === 0; last = (r.stderr || String(r.error || "")).trim().slice(0, 300); if (!ok) await new Promise(r => setTimeout(r, 5000 * (i + 1))); }
  console.log(ok ? "published" : "couldn't publish the result: " + last); if (!ok) process.exit(3); }
process.exit(n("failed") ? 1 : 0);
