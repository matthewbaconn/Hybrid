// AI failure messages (Dec 11, 2026). Every member AI feature spends Mileset's own ANTHROPIC_API_KEY (the Worker secret,
// billed on the API) and only through api/ai_guard.mjs. When that call fails (busy, overloaded, out of credit, timed out),
// the member gets a plain message: the server answers each failure with a friendly error or the fixed-rule fallback, and
// the app's AI requests have a time limit, so a stuck answer ends with a message instead of an endless spinner.
// Runs in PR checks from tests/webhooks.mjs (pr-checks.yml is a protected file).   node tests/ai_failures.mjs
import {readFileSync, readdirSync} from "node:fs";
import {join, dirname} from "node:path";
import {fileURLToPath} from "node:url";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const W = readFileSync(join(ROOT, "api", "worker.js"), "utf8"), G = readFileSync(join(ROOT, "api", "ai_guard.mjs"), "utf8");
const H = readFileSync(join(ROOT, "index.html"), "utf8");
let failed = 0;
const ok = (c, m) => { console.log((c ? "ok " : "::error::") + "AI failures: " + m); if (!c) failed++; };

// 1. One door to Anthropic, with the API key secret
const apiFiles = readdirSync(join(ROOT, "api")).filter(f => /\.(m?js)$/.test(f));
const direct = apiFiles.filter(f => f !== "ai_guard.mjs" && /api\.anthropic\.com|x-api-key/.test(readFileSync(join(ROOT, "api", f), "utf8")));
ok(!direct.length, "only ai_guard.mjs calls Anthropic" + (direct.length ? " (also: " + direct.join(", ") + ")" : ""));
ok(/"x-api-key": env\.ANTHROPIC_API_KEY/.test(G), "the call uses the ANTHROPIC_API_KEY Worker secret");
ok(/AbortSignal\.timeout\(timeoutMs\)/.test(G) && /\.catch\(\(\) => null\)/.test(G), "the call has a time limit and a dropped call comes back empty, not as a crash");

// 2. Every caller handles no reply and an error reply
const callers = [...W.matchAll(/AI\.paidFetch\(env, \{feature: "(\w+)"/g)].map(m => m[1]);
for (const f of ["food", "ask", "weekly", "race", "meal"]) ok(callers.includes(f), "the " + f + " feature goes through the guard");
const slice = (from, n = 4000) => { const i = W.indexOf(from); return i < 0 ? "" : W.slice(i, i + n); };
const food = slice('const ask = (nudge, tokens, noEffort) => AI.paidFetch(env, {feature: "food"'), coach = slice("async function askCoach("),
  chat = slice('const send = extra => AI.paidFetch(env, {feature: "ask"'), weekly = slice('const send = extra => AI.paidFetch(env, {feature: "weekly"'),
  race = slice('const r = await AI.paidFetch(env, {feature: "race"'), meal = slice('const ask = sys => AI.paidFetch(env, {feature: "meal"');
ok(/if \(!r\)/.test(food) && /if \(!r\.ok\)/.test(food) && /Try again in a minute/.test(food), "food photo and text: no reply or an error reply ends in a plain message");
ok(/if \(!r\)\{[^}]*return null/.test(coach) && /if \(!r\.ok\)\{[^]*?return null/.test(coach), "morning note and workout reviews: a failure falls back to the fixed-rule note");
ok(/await r\.json\(\)\.catch\(/.test(coach), "morning note: a garbled reply falls back too, never a server error");
ok(/if \(!r \|\| !r\.ok\) await unanswered/.test(chat) && /The coach didn't answer\. Try again in a moment\./.test(W), "coach chat: a failure says the coach didn't answer");
ok(/if \(!r \|\| !r\.ok\)\{[^}]*continue; \}/.test(weekly) && /ai \|\| weeklyTemplate\(/.test(W), "weekly email: a failure sends the fixed template");
ok(/if \(!r\) throw/.test(race) && /Race search didn't work just now/.test(W), "race search: a failure says it didn't work and to try again");
ok(/if \(!rr\)\{/.test(meal) && /if \(!rr\.ok\)\{/.test(meal) && /Couldn't make a plan just now\. Try again in a minute\./.test(W), "meal prep: a failure says to try again in a minute");
ok(/"AI features have reached today's limit\. They're back tomorrow\."/.test(G) && /That's today's AI limit for your account/.test(G), "the spend caps answer in plain words");

// 3. The app ends every AI wait with a message
const timeouts = id => (W.match(new RegExp('feature: "' + id + '"[^\\n]*?\\}, (\\d+)\\)')) || [])[1];
const AIW = (H.match(/const AI_WAIT = (\{[^}]*\});/) || [])[1];
ok(!!AIW, "the app has a time limit for AI requests");
const wait = AIW ? JSON.parse(AIW) : {};
ok(wait["/api/ask"] > 2 * Number(timeouts("ask") || 1e9), "coach chat waits past the server's two tries");
ok(wait["/api/mealplan"] > 2 * Number((meal.match(/\}, (\d+)\);/) || [])[1] || 1e9), "meal prep waits past the server's two tries");
ok(wait["/api/races/search"] > 2 * 60000, "race search waits past the server's two tries");
// run the app's own request helper with a fetch that times out, and one that can't connect
const fn = H.slice(H.indexOf("async function api(method, path, data){"), H.indexOf("function loadAccount(j){"));
const run = new Function("AI_WAIT", "fetch", "AbortSignal", "token", "canWait", "obMine", "API", "let rateErr = 0; const RATE = {ERR: 1};" + fn + "; return api;");   // rateErr: the App Store rating popup waits after an error
const sig = {timeout: () => ({})};
const timedOut = run(wait, async () => { const e = new Error("signal timed out"); e.name = "TimeoutError"; throw e; }, sig, "t", () => false, () => [], "");
const offline = run(wait, async () => { throw new TypeError("Load failed"); }, sig, "t", () => false, () => [], "");
const msg = async p => { try { await p; return ""; } catch(e){ return e.message; } };
ok(await msg(timedOut("POST", "/api/ask", {q: "hi"})) === "That took too long. Try again in a minute.", "a stuck coach answer ends with a plain message");
ok(await msg(timedOut("POST", "/api/mealplan", {})) === "That took too long. Try again in a minute.", "a stuck meal plan ends with a plain message");
ok(/Couldn't reach the server/.test(await msg(offline("POST", "/api/ask", {q: "hi"}))), "no signal still says to check the signal");
let gotSignal = null;
const spy = run(wait, async (u, o) => { gotSignal = o.signal; return {ok: true, status: 200, json: async () => ({answer: "ok"})}; }, {timeout: ms => ({ms})}, "t", () => false, () => [], "");
await spy("POST", "/api/ask", {q: "hi"}); ok(gotSignal && gotSignal.ms === wait["/api/ask"], "the coach request carries the time limit");
gotSignal = "none"; await spy("GET", "/api/profile"); ok(gotSignal === undefined, "ordinary requests are unchanged");

// 4. The screens clear their busy state and show the message
ok(/catch\(e\)\{[^\n]*ask\.err = e\.message[^\n]*\n\s*ask\.busy = false/.test(H), "coach chat: the spinner stops and the message shows");
ok(/catch\(e\)\{ (?:if \(e && e\.status === 402\)\{ v\.busy = false; upgradeFeature\("race_search"\); return; \} )?v\.err = e\.message; \}\n\s*v\.busy = false; rsRender\(\)/.test(H), "race search: the spinner stops and the message shows");
ok(/\.catch\(e => \{ v\.busy = false;[^\n]*v\.err = e\.message; render\(\)/.test(H), "meal prep: the spinner stops and the message shows");
ok(/That took too long\. Check your signal and try again\./.test(H) && /fs\.busy = false;[^\n]*\n?[^\n]*fs\.err/.test(H), "food photo: a stuck read ends with a message and the spinner stops");

if (failed){ console.log(failed + " AI failure check(s) failed"); process.exit(1); }
console.log("AI failure messages: all checks passed");
