// The iPhone app in the App Store against this server (Jan 1, 2027). People keep an old version for weeks, so a server change must
// never break it. This takes the exact code the App Store build was made from (tests/store_app.json) and checks three things:
//   1. everything that app can call still exists here
//   2. the same member doing the same things gets the same kind of answers from its own server and from this one
//      (nothing it reads may disappear or change type; new things may be added)
//   3. the real screens of that app open and save against this server, with no errors
// Throwaway databases, a made-up member, nothing outside is reached. Needs Playwright.
//   node tests/store_app.mjs            (SKIP_SCREENS=1 leaves out part 3)
import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import {execFileSync} from "node:child_process"; import {fileURLToPath} from "node:url";
const me = fileURLToPath(import.meta.url), root = path.join(path.dirname(me), ".."), STORE = JSON.parse(fs.readFileSync(path.join(root, "tests/store_app.json"), "utf8"));
const NOW = "2027-01-05T15:00:00Z", DAY = "2027-01-05";
const PROFILE = {goal: "half", raceDate: "2027-05-02", raceName: "Spring Half", weekly: 15, longest: 6, days: [0, 1, 3, 5, 6], longDay: 5, lifts: 2, liftDays: [1, 3], weight: 170, height: 70, age: 30, sex: "m", start: "2027-01-04", built: "2027-01-04", experience: "some"};

/* ---------- one server, one member's day: run as a child with ROOT set ---------- */
if (process.argv[2] === "--day"){
  const {kit} = await import("./path_kit.mjs"), routes = JSON.parse(fs.readFileSync(process.argv[3], "utf8")), out = {}, log = console.log; console.log = () => {};
  const k = await kit({api: true, now: NOW, store: STORE.build, tier: "free", profile: PROFILE, env: {ALLOW_TEST_APPLE_JWS: "1"}});
  const say = (name, r) => { out[name] = {s: r.s, j: r}; return r; }, R = async (m, p, b, name = m + " " + p) => say(name, await k.req(m, p, b));
  // what the app sends on an ordinary day
  await R("GET", "/api/me", undefined, "open the app");
  await R("PUT", "/api/settings", {tz: "America/New_York", units: "imperial", theme: "dark"});
  const run = await R("POST", "/api/activity", {date: DAY, type: "run", name: "Easy run", mi: 5, minutes: 45, effort: 4, cid: "storeapprun01"});
  const id = run.id || run.activity && run.activity.id || k.rows("activities")[0].id;
  await R("PUT", "/api/activity/" + id + "/name", {name: "Morning run"}, "rename a workout"); await R("PUT", "/api/activity/" + id + "/effort", {rpe: 6}, "effort"); await R("GET", "/api/activity/" + id + "/track", undefined, "a workout's route");
  await R("PUT", "/api/done", {key: DAY + "-0", done: true}); await R("PUT", "/api/lifts", {date: DAY, sets: [{ex: "Back squat", weight: 185, hit: true, reps: 5, sets: 3}]});
  const f = await R("POST", "/api/food", {date: DAY, meal: "Lunch", items: [{name: "Rice", cal: 200, protein: 4, carbs: 45, fat: 0}]});
  await R("PUT", "/api/weight", {date: DAY, lb: 170}); await R("PUT", "/api/checkin", {date: DAY, sleep_h: 7, sleep_q: 4, soreness: 2, energy: 4, stress: 2});
  await R("POST", "/api/healthkit/sync", {tz: "America/New_York", days: [{date: DAY, steps: 9000, active_cal: 500, rhr: 52, hrv: 60}], workouts: [{uuid: "wk-1", start: DAY + "T07:03:00-05:00", duration: "43 min", type: "Running", distance: "5.05 mi", hr: 150, max_hr: 172}]}, "Apple Health");
  await R("POST", "/api/push/ios", {token: "ab".repeat(32), env: "prod"}); await R("POST", "/api/gear", {name: "Daily shoes", type: "shoes"});
  const jws = o => ["", o, ""].map((x, i) => i === 2 ? "x" : Buffer.from(JSON.stringify(i ? x : {alg: "none"})).toString("base64url")).join(".");
  await R("POST", "/api/billing/apple/verify", {signedTransaction: jws({bundleId: "com.milesetapp.app", productId: "mileset_monthly", originalTransactionId: "S1", transactionId: "S1", purchaseDate: Date.now(), expiresDate: Date.now() + 7 * 864e5, offerType: 1, price: 0, currency: "USD", environment: "Sandbox"})}, "start the free trial");
  await R("GET", "/api/me", undefined, "open the app again"); await R("PUT", "/api/profile", {profile: {...PROFILE, goal: "marathon", raceDate: "2027-06-06"}}, "change the plan");
  for (const p of routes.reads) await R("GET", p);
  const fid = f.items && f.items[0] && f.items[0].id; if (fid) await R("DELETE", "/api/food/" + fid, undefined, "delete a food"); await R("DELETE", "/api/activity/" + id, undefined, "delete a workout");
  say("sign up", await k.anon("POST", "/api/signup", {email: "new@new.test", password: "Practice-run-1!", name: "New", agree: true, ios: true})); say("log in", await k.anon("POST", "/api/login", {email: "casey@new.test", password: "Practice-run-1!"})); say("wrong password", await k.anon("POST", "/api/login", {email: "casey@new.test", password: "nope-nope-1!"}));
  say("a stranger", await k.anon("GET", "/api/me"));
  // every other address the app knows, with an empty body: only to see whether the server has it
  const known = {}; for (const [m, p] of routes.all){ if (/^DELETE \/api\/account$|logout/.test(m + " " + p)) continue; const r = await k.req(m, p, m === "GET" ? undefined : {}); known[m + " " + p] = !(r.s === 404 && r.error === "Not found."); }
  known["POST /api/logout"] = (await k.req("POST", "/api/logout", {})).s === 200;
  fs.writeFileSync(process.argv[4], JSON.stringify({out, known, failed: k.calls.filter(c => c.s >= 500 && !/set up yet/.test(c.b))})); console.log = log; process.exit(0);
}

let bad = 0; const t = (c, m, x) => { if (!c) bad++; console.log((c ? "ok   " : "FAIL ") + m + (c || x === undefined ? "" : "  " + JSON.stringify(x).slice(0, 1200))); };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "store-app-")), old = path.join(tmp, "app"), git = (...a) => execFileSync("git", ["-C", root, ...a], {maxBuffer: 1 << 30, stdio: ["ignore", "pipe", "ignore"]}); fs.mkdirSync(old);
process.on("exit", () => fs.rmSync(tmp, {recursive: true, force: true}));
try { git("cat-file", "-e", STORE.commit + "^{commit}"); } catch(e){ git("fetch", "-q", "--depth", "1", "origin", STORE.commit); }
fs.writeFileSync(path.join(tmp, "app.tar"), git("archive", STORE.commit)); execFileSync("tar", ["-xf", path.join(tmp, "app.tar"), "-C", old]); fs.symlinkSync(path.join(root, "api/node_modules"), path.join(old, "api/node_modules"));
const html = fs.readFileSync(path.join(old, "index.html"), "utf8"); console.log("The App Store app: version " + STORE.version + ", build " + STORE.build + ", app version " + (/const APP_VERSION = "(\d+)"/.exec(html) || [])[1]);

/* 1 and 2 */
const all = new Map(); for (const [, m, p, more] of html.matchAll(/api\("(GET|POST|PUT|DELETE|PATCH)", ?"(\/api\/[^"]*)"(?: ?\+ ?[^,)]*(?:\([^)]*\))?(?: ?\+ ?"([^"]*)")?)?/g)) { const q = p.endsWith("/") ? p + "none1" + (/^\//.test(more || "") ? more : "") : p; all.set(m + " " + q.split("?")[0], [m, q.split("?")[0]]); }
t(all.size > 70, "the app's own list of server addresses was read (" + all.size + ")");
const reads = [...all.values()].filter(([m, p]) => m === "GET" && !/none1|\/admin\/|export$|\/places|\/weather|google/.test(p)).map(x => x[1]); fs.writeFileSync(path.join(tmp, "routes.json"), JSON.stringify({all: [...all.values()], reads}));
const day = (dir, name) => { const f = path.join(tmp, name + ".json"); execFileSync(process.execPath, [me, "--day", path.join(tmp, "routes.json"), f], {env: {...process.env, ROOT: dir, NODE_NO_WARNINGS: "1"}, stdio: ["ignore", "ignore", "inherit"]}); return JSON.parse(fs.readFileSync(f, "utf8")); };
const A = day(old, "old"), B = day(root, "new");
const gone = Object.keys(A.known).filter(k => A.known[k] && !B.known[k]); t(!gone.length, "every address the app calls still exists on this server", gone);
t(!B.failed.length, "this server never failed on what the app sends", B.failed);
// what the old answer had must still be there, of the same type. A list is the sum of its items; null stands for "nothing yet".
const kind = v => v === null || v === undefined ? "null" : Array.isArray(v) ? "list" : typeof v, sum = L => L.reduce((o, x) => { if (kind(x) === "object") for (const k in x) if (o[k] === undefined || o[k] === null) o[k] = x[k]; return o; }, {});
// ids are random, so an object keyed by ids is a list
const unkey = v => kind(v) === "object" && Object.keys(v).length && Object.keys(v).every(k => /^[a-f0-9]{16,}$/.test(k)) ? Object.values(v) : v;
function lost(a, b, at = ""){ a = unkey(a); b = unkey(b); const ka = kind(a), kb = kind(b); if (ka === "null" || (kb === "null" && b === null)) return []; if (ka !== kb) return [at + ": " + ka + " became " + (b === undefined ? "missing" : kb)];
  if (ka === "list"){ if (!a.length) return []; if (!b.length) return [at + ": the list is empty now"]; if (kind(a[0]) !== kind(b[0])) return [at + ": items changed type"]; return kind(a[0]) === "object" ? lost(sum(a), sum(b), at + "[]") : []; }
  if (ka !== "object") return []; return Object.keys(a).flatMap(k => lost(a[k], b[k], at ? at + "." + k : k)); }
for (const k in A.out){ const a = A.out[k], b = B.out[k] || {}; t(a.s === b.s, k + ": same result (" + a.s + ")", b.s + " " + JSON.stringify(b.j || {}).slice(0, 200)); if (a.s === b.s && a.s < 400){ const L = lost(a.j, b.j); if (L.length) t(false, k + ": the answer lost something the app may read", L); } }
t(Object.values(A.out).filter(x => x.s === 200).length >= 25, "the day really happened: " + Object.values(A.out).filter(x => x.s === 200).length + " answers compared", Object.entries(A.out).filter(([, x]) => x.s >= 400).map(([k, x]) => k + " " + x.s + " " + x.j.error));

/* 3 */
if (!process.env.SKIP_SCREENS){ const {kit} = await import("./path_kit.mjs"), k = await kit({now: NOW, ios: true, page: old, store: STORE.build, profile: PROFILE, settings: {ai: 1}});
  await k.step("the App Store app opens signed in", async () => { await k.open(); t(await k.has("#tabbar"), "the App Store app opens signed in"); });
  for (const tab of await k.p.$$eval("#tabbar [data-tab]", L => L.map(x => x.dataset.tab))) await k.step(tab, async () => { await k.tab(tab); const s = await k.text(); t(s.length > 60 && !/Something went wrong|undefined|NaN/.test(s), "the " + tab + " tab opens", s.slice(0, 300)); });
  await k.step("check off a workout", async () => { await k.tab("today"); await k.act({act: "done", key: DAY + "-0"}); await k.wait(1500); t(k.rows("done").length === 1, "a workout checked off in the app is on the server"); });
  await k.step("save a weight", async () => { await k.p.evaluate(() => { const i = document.createElement("input"); i.id = "w-lb"; i.value = "171.5"; document.body.prepend(i); }); await k.act({act: "wsave"}); await k.wait(1200); t(k.rows("weights")[0]?.lb === 171.5, "a weight saved in the app is on the server"); });
  await k.step("open it again", async () => { await k.open(); t(k.calls.filter(c => c.p === "/api/me" && c.s === 200).length > 1, "and it opens again"); });
  t(k.raw.prepare("SELECT iphone_build FROM users WHERE id = ?").get(k.uid).iphone_build === String(STORE.build), "HQ knows which iPhone build this member uses");
  const no = k.calls.filter(c => c.s >= 400 && !(c.p === "/api/weather" || c.p === "/api/places")); t(!no.length, "no request of the App Store app was turned away", no);
  const five = k.calls.filter(c => c.s >= 500); t(!five.length && !k.errs.length, "no server failure and no page error", [five, [...new Set(k.errs)]]); }
console.log(bad ? bad + " FAILED" : "ALL PASS"); process.exit(bad ? 1 : 0);
