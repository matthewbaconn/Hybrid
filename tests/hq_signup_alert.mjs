// HQ's daily sign-up test alert (hq/signup-test.js, Dec 1, 2026). No browser, no network: GitHub's API is faked.
//   node tests/hq_signup_alert.mjs
import fs from "node:fs"; import vm from "node:vm";
import "./hq_broken.mjs";   // Dec 23: What's broken lists only what is broken now (no browser either)
const src = fs.readFileSync(new URL("../hq/signup-test.js", import.meta.url), "utf8");
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const H = 36e5, now = Date.parse("2026-12-02T12:00:00Z"), at = h => new Date(now - h * H).toISOString();

function load(routes){
  const store = {}, calls = [];
  const win = {localStorage: {getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; }},
    fetch: async u => { calls.push(u); const hit = Object.entries(routes).find(([k]) => u.includes(k));
      return hit ? {ok: true, json: async () => hit[1]} : {ok: false, status: 404, json: async () => ({})}; }};
  win.window = win; vm.createContext(win); vm.runInContext(src.replace(/typeof window !== "undefined" \? window : globalThis/, "window"), win);
  return {win, calls, store};
}
const tick = () => new Promise(r => setTimeout(r, 10));

// the pure part
const {win} = load({}), A = win.HQ_SIGNUP_TEST.signupAlerts;
t(A(null, now).length === 0, "no alert before the test has ever run (or while GitHub can't be read)");
t(A({run: {id: 1, c: "success", at: at(3)}}, now).length === 0, "no alert while the latest run passed");
const f = A({run: {id: 2, c: "failure", at: at(1)}, why: "Create the account: the server refused it (HTTP 500)"}, now);
t(f.length === 1 && f[0].h === "bad" && /Sign-up looks broken/.test(f[0].text) && /at Create the account: the server refused it \(HTTP 500\)\./.test(f[0].text), "a failed run is a red alert naming the step that broke (" + (f[0] || {}).text + ")");
const g = A({run: {id: 3, c: "failure", at: at(1)}, why: ""}, now);
t(g.length === 1 && g[0].h === "bad" && /Daily sign-up test/.test(g[0].text), "a failed run with no step read still alerts and says where to look");
t(A({run: {id: 4, c: "timed_out", at: at(1)}}, now)[0].h === "bad", "a run that timed out alerts too");
t(A({run: {id: 5, c: "cancelled", at: at(1)}}, now).length === 0, "a cancelled run (a newer one replaced it) doesn't alert");
const late = A({run: {id: 6, c: "success", at: at(30)}}, now);
t(late.length === 1 && late[0].h === "warn" && /hasn't run for 30 hours/.test(late[0].text), "no run for over a day is an amber alert");
t(!/@|Telegram/i.test(f[0].text + late[0].text), "alerts carry no email address and never mention Telegram");

// reading GitHub: latest run on main, then the failing job's "Sign-up test" annotation
{ const {win, calls, store} = load({
    "/actions/workflows/signup-test.yml/runs": {workflow_runs: [{id: 77, conclusion: "failure", updated_at: new Date().toISOString(), html_url: "https://github.com/x/runs/77"}]},
    "/actions/runs/77/jobs": {jobs: [{id: 9001, conclusion: "failure"}]},
    "/check-runs/9001/annotations": [{title: "Other", message: "x"}, {title: "Sign-up test", message: "Website button opens the app: the button points at https://example.org/, not the app"}]});
  t(win.HQ_SIGNUP_TEST().length === 0, "the first draw shows nothing until GitHub answers");
  await tick();
  const a = win.HQ_SIGNUP_TEST();
  t(a.length === 1 && /at Website button opens the app/.test(a[0].text), "after GitHub answers, the alert names the broken step");
  t(calls[0].includes("branch=main") && calls[0].includes("status=completed") && calls[0].includes("exclude_pull_requests=true"), "only finished runs on main count, never a pull request's run");
  const n = calls.length; win.HQ_SIGNUP_TEST(); win.HQ_SIGNUP_TEST(); await tick();
  t(calls.length === n, "GitHub is read at most every 15 minutes, not on every draw (" + calls.length + " calls)");
  t(JSON.parse(store["hq-signup-test"]).run.id === 77, "the answer is kept on the device between page loads");
}
// self-healing (Dec 3): a failed run says it's being handled, and names the fix PR once one is open
t(/A worker has been asked to fix it/.test(f[0].text), "a failure with no fix open yet says a worker has it");
{ const x = A({run: {id: 9, c: "failure", at: at(1)}, why: "Website button opens the app: no plan button", fix: {n: 264, title: "Fix: daily sign-up test finds the plan button by link"}}, now);
  t(x.length === 1 && x[0].h === "bad" && /Being fixed in #264 \(Fix: daily sign-up test/.test(x[0].text) && !/asked to fix/.test(x[0].text), "with a fix PR open, the alert says which PR is fixing it");
}
{ const {win, calls} = load({
    "/actions/workflows/signup-test.yml/runs": {workflow_runs: [{id: 79, conclusion: "failure", updated_at: new Date().toISOString()}]},
    "/actions/runs/79/jobs": {jobs: [{id: 9002, conclusion: "failure"}]},
    "/check-runs/9002/annotations": [{title: "Sign-up test", message: "Website button opens the app: no plan button"}],
    "/pulls?state=open": [{number: 250, title: "Paces that update", head: {ref: "claude/auto-paces"}}, {number: 264, title: "Tests: sturdier check", head: {ref: "claude/fix-signup-test"}}]});
  win.HQ_SIGNUP_TEST(); await tick();
  const a = win.HQ_SIGNUP_TEST();
  t(a.length === 1 && /Being fixed in #264/.test(a[0].text), "HQ finds the open fix PR by its branch name");
  t(calls.some(u => u.includes("/pulls?state=open")), "open PRs are read only on a failure");
}
{ const {win, calls} = load({"/actions/workflows/signup-test.yml/runs": {workflow_runs: [{id: 80, conclusion: "success", updated_at: new Date().toISOString()}]},
    "/pulls?state=open": []});
  win.HQ_SIGNUP_TEST(); await tick();
  t(!calls.some(u => u.includes("/pulls")), "a passing run reads no PRs");
}
{ const {win} = load({"/actions/workflows/signup-test.yml/runs": {workflow_runs: [{id: 78, conclusion: "success", updated_at: new Date().toISOString()}]}});
  win.HQ_SIGNUP_TEST(); await tick();
  t(win.HQ_SIGNUP_TEST().length === 0, "a passing run on GitHub means no alert");
}
{ const {win} = load({});   // workflow missing or GitHub down
  win.HQ_SIGNUP_TEST(); await tick();
  t(win.HQ_SIGNUP_TEST().length === 0, "GitHub unreachable: no alert and no error");
}
// the page wiring
const v2 = fs.readFileSync(new URL("../hq/v2.js", import.meta.url), "utf8"), html = fs.readFileSync(new URL("../hq/index.html", import.meta.url), "utf8");
t(/window\.HQ_SIGNUP_TEST\(\)\) alerts\.push/.test(v2), "HQ adds the sign-up test's alerts to the alerts at the top");
t(html.indexOf("signup-test.js") > -1 && html.indexOf("signup-test.js") < html.indexOf('src="v2.js'), "HQ loads signup-test.js before v2.js");
t(/connect-src[^;"]*https:\/\/api\.github\.com/.test(html), "HQ's security policy lets it read GitHub's public API");
console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
