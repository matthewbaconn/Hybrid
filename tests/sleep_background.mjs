// Sleep that reaches Mileset while the iPhone app is closed (Dec 28, 2026, Build 13). Three parts:
//   1. the Swift files say what Apple needs (watch set up at launch, always answers, no login left behind)
//   2. the real page, run as the iPhone app with a stand-in for the native plugin: when it hands over the login and takes it back
//   3. the server, on a throwaway local database: a night sent this way lands, and isn't counted as the member opening the app
// Test members only. The Swift itself runs against a simulator's Apple Health in tools/sleep-test.
//   cd api && node ../tests/sleep_background.mjs      (PAGE_ONLY=1 leaves out part 3)
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import os from "node:os";
import {spawn, execFileSync} from "node:child_process"; import {createHash, randomBytes} from "node:crypto"; import {createRequire} from "node:module";
import {d1exec} from "./d1_local.mjs";
const {chromium} = createRequire(process.cwd() + "/package.json")("playwright");
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), ".."), read = f => fs.readFileSync(path.join(root, f), "utf8");
let bad = 0; const t = (ok, name, extra) => { console.log((ok ? "ok   " : "FAIL ") + name + (ok || extra === undefined ? "" : "  got " + JSON.stringify(extra))); if (!ok) bad++; };

// ---------- 1. Swift ----------
{ const sw = read("ios/App/App/MilesetSleepSync.swift"), del = read("ios/App/App/AppDelegate.swift"), pl = read("ios/App/App/MilesetHealthKitPlugin.swift"), pb = read("ios/App/App.xcodeproj/project.pbxproj"), page = read("index.html");
  t(/didFinishLaunchingWithOptions[^{]*\{\s*MilesetSleepSync\.shared\.start\(\)/.test(del), "the sleep watch is set up at every launch, before anything else");
  t(sw.includes('"' + page.match(/const API = "([^"]+)"/)[1] + '/api/healthkit/sync"'), "it sends to the same server as the page");
  t(sw.includes("AfterFirstUnlockThisDeviceOnly") && !/print\(|NSLog/.test(sw), "the login stays on this phone, out of backups and out of the log");
  t(/func disconnect\(_ call[^}]*MilesetSleepSync\.shared\.clear\(\)/.test(pl), "Disconnect turns it off on the iPhone side too");
  t((pb.match(/MilesetSleepSync\.swift/g) || []).length === 6, "the file is in the Xcode project", (pb.match(/MilesetSleepSync\.swift/g) || []).length); }

// ---------- 2. the page ----------
{ const types = {html: "text/html", js: "text/javascript", css: "text/css", svg: "image/svg+xml", png: "image/png"};
  const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
    fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); return r.end(); } r.writeHead(200, {"content-type": types[p.split(".").pop()] || "application/octet-stream"}); r.end(p === "/index.html" ? String(b).replace("async function hkSyncNow(", "window.T = {refreshMe, signedOut, hkConnect, hkDisconnect};\nasync function hkSyncNow(") : b); }); });   // the page's own functions, reachable from here
  await new Promise(r => srv.listen(0, "127.0.0.1", r));
  const b = await chromium.launch(), wait = ms => new Promise(r => setTimeout(r, ms));
  const open = async (o = {}) => {
    const ctx = await b.newContext({viewport: {width: 393, height: 852}, timezoneId: "America/New_York", reducedMotion: "reduce", serviceWorkers: "block"}), p = await ctx.newPage(), errs = []; let posts = 0;
    p.on("pageerror", e => errs.push(String(e)));
    await p.route(/^https:/, r => r.abort());
    await p.route(/hybrid-api\.hybridapp\.workers\.dev/, async r => { const u = new URL(r.request().url());
      if (u.pathname === "/api/healthkit/sync") posts++;
      if (u.pathname === "/api/me") return r.fulfill({json: {user: {id: "u1", name: "Tess", email: "t@t.test", terms_at: "2026-11-01T00:00:00Z", created: "2026-11-01T00:00:00Z"},
        profile: {name: "T", goal: "half", start: "2026-12-07", raceDate: "2027-04-18", goalSec: 6240, weekly: 20, longest: 8, prDist: "10k", prSec: 2910, weight: 178, lifts: 2, liftExp: "Some", days: [1, 3, 5, 6], longDay: 6},
        done: [], activities: [], lifts: [], food: [], checkins: [], settings: {tz: "America/New_York"}, gear: [], features: {}, strava: {}, healthkit: {last_sync: null, paused: !!o.paused}, entitlement: {tier: "free", paywall: false}}});
      return r.fulfill({json: {}}); });
    await ctx.addInitScript(o => {
      if (o.forget){ sessionStorage.setItem("hp-token", "tok1"); } else localStorage.setItem("hp-token", "tok1");
      for (const [k, v] of Object.entries({"hy-nonew": "1", "hy-nask": String(Date.now()), "hy-ftour": "1", "hy-actpop": "[]", ...(o.off ? {} : {"hp-hk-u1": '{"connected":true}'})})) localStorage.setItem(k, v);
      if (o.forget) localStorage.setItem(o.forget, "0");
      window.sent = []; window.on = {};
      window.Capacitor = {isNativePlatform: () => true, getPlatform: () => "ios", Plugins: {MilesetHealthKit: {isAvailable: async () => ({available: true}), enableBackgroundDelivery: async () => ({}), syncData: async () => ({sleep: []}), disconnect: async () => ({}),
        requestAuthorization: async () => ({granted: true}), addListener: (k, f) => { window.on[k] = f; }, ...(o.older ? {} : {setSleepSync: async x => { window.sent.push(x.token); }})}}};
    }, o);
    await p.goto("http://127.0.0.1:" + srv.address().port + "/index.html"); await p.waitForFunction(() => document.querySelector("#app .view") && !document.querySelector(".skl"), null, {timeout: 10000}).catch(() => {}); await wait(600);
    return {p, ctx, errs, sent: () => p.evaluate(() => window.sent), posts: () => posts}; };
  const run = async (name, o, f) => { const a = await open(o); await f(a); t(!a.errs.length, "  no errors: " + name, a.errs); await a.ctx.close(); };
  const REMEMBER = read("index.html").match(/REMEMBER = "([^"]+)"/)[1];
  await run("connected", {}, async a => {
    t((await a.sent()).join() === "tok1", "connected and logged in: the iPhone gets the login, once", await a.sent());
    await a.p.evaluate(() => T.refreshMe()); t((await a.sent()).length === 1, "the same login isn't handed over again");
    const n = a.posts(); await a.p.evaluate(() => window.on.healthKitSleepUpdate({})); await wait(500); t(a.posts() === n + 1, "sleep that lands while the app is open syncs right away", [n, a.posts()]);
    await a.p.evaluate(() => T.signedOut()); t((await a.sent()).at(-1) === "", "logging out takes the login back"); });
  await run("disconnect", {}, async a => { await a.p.evaluate(() => T.hkDisconnect()); t((await a.sent()).at(-1) === "", "Disconnect takes it back"); });
  await run("connects now", {off: true}, async a => { t(!(await a.sent()).includes("tok1"), "Apple Health not connected: no login is handed over", await a.sent()); await a.p.evaluate(() => T.hkConnect()); await wait(600); t((await a.sent()).at(-1) === "tok1", "tapping Connect turns it on", await a.sent()); });
  await run("paused", {paused: true}, async a => t(!(await a.sent()).includes("tok1"), "Apple Health paused on Free: off", await a.sent()));
  await run("not remembered", {forget: REMEMBER}, async a => t(!(await a.sent()).includes("tok1"), "'remember me' unticked: no login is kept", await a.sent()));
  await run("older iPhone build", {older: true}, async a => { await a.p.evaluate(() => T.signedOut()); t((await a.sent()).length === 0, "an older iPhone build is left alone"); });
  await b.close(); srv.close(); }

// ---------- 3. the server ----------
if (!process.env.PAGE_ONLY){
  const PORT = 8867, API = "http://127.0.0.1:" + PORT, dir = fs.mkdtempSync(path.join(os.tmpdir(), "slp-")), sql = q => JSON.parse(d1exec(dir, q))[0].results;
  execFileSync("npx", ["wrangler", "d1", "migrations", "apply", "hybrid", "--local", "--persist-to", dir], {stdio: "ignore", env: {...process.env, CI: "1"}});
  const dev = spawn("npx", ["wrangler", "dev", "--port", String(PORT), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir], {stdio: "ignore", detached: true});
  try {
    for (let i = 0; i < 60; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await new Promise(r => setTimeout(r, 1500)); }
    const mk = id => { const tok = randomBytes(32).toString("hex"); sql(`INSERT INTO users (id, email, name, pass_hash, salt, created, terms_at) VALUES ('${id}', '${id}@example.com', 'T', 'x', 'x', '2026-11-01T00:00:00Z', '2026-11-01T00:00:00Z'); INSERT INTO sessions (token_hash, user_id, created, expires) VALUES ('${createHash("sha256").update(tok).digest("hex")}', '${id}', '2026-11-01T00:00:00Z', '2099-01-01T00:00:00Z')`); return tok; };
    const day = new Intl.DateTimeFormat("en-CA", {timeZone: "UTC"}).format(new Date()), prev = new Date(Date.parse(day) - 864e5).toISOString().slice(0, 10);
    // PAYLOAD: what the Swift really sent in the simulator (tools/sleep-test writes it), else the same shape by hand
    const body = process.env.PAYLOAD ? JSON.parse(fs.readFileSync(process.env.PAYLOAD, "utf8")) : {tz: "UTC", sleep: [["23:00", "02:00", "core"], ["02:00", "02:30", "awake"], ["02:30", "06:30", "rem"]].map(([a, b, value], i) => ({uuid: "s" + i, start: (a > "12" ? prev : day) + "T" + a + ":00Z", end: day + "T" + b + ":00Z", value, source: "Watch"})), hrv: [{uuid: "h1", date: day + "T03:00:00Z", value: 61.5, source: "Watch"}], rhr: [{uuid: "r1", date: day + "T05:00:00Z", value: 52, source: "Watch"}]};
    const post = (tok, bg) => fetch(API + "/api/healthkit/sync", {method: "POST", headers: {"Content-Type": "application/json", Authorization: "Bearer " + tok, ...(bg ? {"X-Mileset-Background": "1"} : {})}, body: JSON.stringify(body)}).then(async r => ({s: r.status, j: await r.json()}));
    const seen = id => sql(`SELECT last_seen FROM users WHERE id = '${id}'`)[0].last_seen;
    const a = mk("slpa"), b = mk("slpb"), r = await post(a, true), night = sql("SELECT date, sleep_h, hrv, rhr, source FROM health_daily WHERE user_id = 'slpa' AND sleep_h IS NOT NULL ORDER BY date DESC");
    t(r.s === 200 && night.length === 1 && night[0].sleep_h === 7 && night[0].source === "apple", "the night lands: 7 hours, awake time left out", [r, night]);
    t(night[0] && night[0].hrv > 0 && night[0].rhr === 52, "with its HRV and resting heart rate", night);
    t(!seen("slpa"), "a background send doesn't count as opening Mileset", seen("slpa"));
    const again = await post(a, true); t(again.j.samples && again.j.samples.new === 0, "the same night twice is stored once", again.j);
    await post(b, false); t(!!seen("slpb"), "the page's own sync still counts as a visit");
    t((await post("0".repeat(64), true)).s === 401, "a login that ended is refused");
  } finally { try { process.kill(-dev.pid); } catch(e){} fs.rmSync(dir, {recursive: true, force: true}); }
}
console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
