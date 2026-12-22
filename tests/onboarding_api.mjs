// Post-plan onboarding, server side (Dec 7, 2026): POST /api/onboarding keeps a member's progress through the three screens
// (settings.onb) and logs one onboarding_step event per step with code words only. Own local API and local D1.
// Checks: needs a signed-in member; refuses unknown screens, actions, devices; remembers the last screen; screen 3 answered or
// the flow closed marks it finished (and /api/me says so, so it never opens on its own again); the event detail is codes only;
// test accounts (@example.com) are stored but never counted; other settings survive. Runs in PR checks from tests/webhooks.mjs.
// Run: cd api && node ../tests/onboarding_api.mjs
import {spawn, execFileSync} from "node:child_process";
import {mkdtempSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join, dirname} from "node:path";
import {fileURLToPath} from "node:url";
const HERE = dirname(fileURLToPath(import.meta.url)), APIDIR = join(HERE, "..", "api");
let failed = 0;
const ok = (c, m) => { console.log((c ? "ok " : "::error::") + "onboarding api: " + m); if (!c) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 8825, API = "http://127.0.0.1:" + PORT, dir = mkdtempSync(join(tmpdir(), "onb-"));
const wr = a => execFileSync("npx", ["wrangler", "d1", ...a], {cwd: APIDIR, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "ignore"], env: {...process.env, CI: "1"}});
const sql = q => JSON.parse(wr(["execute", "hybrid", "--local", "--persist-to", dir, "--json", "--command", q]))[0].results;
wr(["migrations", "apply", "hybrid", "--local", "--persist-to", dir]);
const dev = spawn("npx", ["wrangler", "dev", "--var", "AI_ASK_ALL:0", "--port", String(PORT), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir], {cwd: APIDIR, stdio: "ignore", detached: true});
const H = token => ({"Content-Type": "application/json", Origin: "http://localhost:8000", ...(token ? {Authorization: "Bearer " + token} : {})});
const signup = async email => (await (await fetch(API + "/api/signup", {method: "POST", headers: H(), body: JSON.stringify({email, password: "Onboarding-test-123!", name: "Onb Test", agree: true})})).json()).token;
const step = (token, data) => fetch(API + "/api/onboarding", {method: "POST", headers: H(token), body: JSON.stringify(data)});
const me = async token => (await (await fetch(API + "/api/me", {headers: H(token)})).json());
const events = () => sql("SELECT kind, detail FROM events WHERE kind = 'onboarding_step' ORDER BY rowid");
try {
  for (let i = 0; i < 40; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await sleep(1500); }
  ok((await step(null, {step: "gear", act: "seen"})).status === 401, "needs a signed-in member");
  const token = await signup("onb-" + Date.now() + "@t.test");
  ok(!!token, "signed up a throwaway local member");
  ok(!(await me(token)).settings.onb, "a new member has no onboarding progress yet");
  for (const bad of [{step: "nope", act: "seen"}, {step: "gear", act: "jump"}, {step: "gear", act: "connect"}, {step: "gear", act: "connect", dev: "fitbit"},
    {step: "start", act: "next-year"}, {step: "first", act: "<script>"}, {}])
    ok((await step(token, bad)).status === 400, "refuses " + JSON.stringify(bad));
  ok(events().length === 0, "nothing refused was logged");
  // keep a setting the member already has
  await fetch(API + "/api/settings", {method: "PUT", headers: H(token), body: JSON.stringify({run_time: "06:30"})});
  let j = await (await step(token, {step: "gear", act: "seen"})).json();
  ok(j.onb && j.onb.s === "gear" && !j.onb.done && j.onb.v === "auto", "screen 1 seen: progress is 'gear', not finished, opened automatically");
  await step(token, {step: "gear", act: "connect", dev: "strava", via: "auto"});
  await step(token, {step: "gear", act: "connected", dev: "strava"});
  j = await (await step(token, {step: "start", act: "jan1"})).json();
  ok(j.onb.s === "start" && !j.onb.done, "picked Jan 1 on screen 2: progress moves to 'start'");
  ok((await me(token)).settings.onb.s === "start", "/api/me hands the progress back, so the app picks up where they stopped");
  j = await (await step(token, {step: "first", act: "seen"})).json();
  ok(j.onb.s === "first" && !j.onb.done, "screen 3 seen is not the end yet");
  j = await (await step(token, {step: "first", act: "cal"})).json();
  ok(/^\d{4}-\d{2}-\d{2}$/.test(j.onb.done || ""), "Add to calendar on screen 3 finishes the flow (done = a date)");
  const s = (await me(token)).settings;
  ok(s.onb.done && s.run_time === "06:30", "finished shows in /api/me, and the member's other settings are untouched");
  j = await (await step(token, {step: "day1", act: "seen"})).json();
  ok(j.onb.d1 === 1 && j.onb.s === "first", "the Day 1 done screen is recorded without moving the screen back");
  const ev = events().map(e => e.detail);
  ok(ev.length === 7, "one event per accepted step (" + ev.length + ")");
  ok(ev.includes("gear connect strava auto") && ev.includes("gear connected strava auto") && ev.includes("start jan1 auto") && ev.includes("first cal auto"), "details read as codes: " + ev.join(" | "));
  ok(!ev.some(d => d === "[removed]" || /@|Onb/.test(d || "")), "no detail was scrubbed and none carries a name or email");
  // a second member opens it from Settings, then closes it with the X
  const t2 = await signup("onb2-" + Date.now() + "@t.test");
  j = await (await step(t2, {step: "flow", act: "open", via: "settings"})).json();
  ok(j.onb.v === "settings" && !j.onb.s && !j.onb.done, "opened from Settings: remembered how it opened, no screen yet");
  j = await (await step(t2, {step: "flow", act: "close", via: "settings"})).json();
  ok(!!j.onb.done, "closing with the X also finishes it, so it never opens on its own again");
  ok(events().some(e => e.detail === "flow open settings"), "the Settings open is counted");
  // a ?src=meta_day1 member
  const t3 = await signup("onb3-" + Date.now() + "@t.test");
  j = await (await step(t3, {step: "first", act: "seen", via: "meta_day1"})).json();
  ok(j.onb.v === "meta_day1" && j.onb.s === "first", "meta_day1 sign-ups start on screen 3 and are tagged");
  ok(events().some(e => e.detail === "first seen meta_day1"), "meta_day1 is a code word in the event");
  // test accounts: stored, never counted
  const n0 = events().length, t4 = await signup("onb-" + Date.now() + "@example.com");
  j = await (await step(t4, {step: "gear", act: "skip"})).json();
  ok(j.onb.s === "gear" && events().length === n0, "an @example.com test account's step is stored but not counted");
} catch(e){ ok(false, "crashed: " + e.message); }
finally { try { process.kill(-dev.pid); } catch(e){} rmSync(dir, {recursive: true, force: true}); }
process.exit(failed ? 1 : 0);
