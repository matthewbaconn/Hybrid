// An answer that never comes must not leave a member stuck (Dec 23, 2026: the live phone test sat on the log-in screen for 15
// seconds with no error, once; the next try worked). Logging in and loading the account are asked once more after 8 seconds,
// and if that fails too the log-in screen says so and can be used again. Real browser, API mocked, no real account.
//   node tests/slow_answer.mjs
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import {fileURLToPath} from "node:url";
const root = process.env.ROOT || fileURLToPath(new URL("../", import.meta.url)), PORT = 8817;
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(PORT);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const b = await chromium.launch(process.env.CHROME ? {executablePath: process.env.CHROME} : {});
const day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const user = {id: "u1234567890abcdef", email: "v@t.test", name: "Vis", terms_at: "x", created: day(-10) + "T10:00:00Z"};
const profile = {goal: "half", name: "Vis", age: 30, sex: "m", weight: 182, height: 70, weekly: 22, longest: 8, days: [0, 1, 2, 4, 5, 6], longDay: 5, lifts: 3, hours: 8, start: day(-10), raceDate: day(84), goalSec: 6300, prDist: "10k", prSec: 2900};
// silent: how many requests to each path get no answer at all; slow: a path that takes that many ms
async function open(silent, slow = {}){
  const ctx = await b.newContext({viewport: {width: 390, height: 844}}), p = await ctx.newPage(), n = {};
  await p.addInitScript(() => { try { localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-nonew", "1"); } catch(e){} });
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo|accounts\.google|connect\.facebook/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, async r => { const u = new URL(r.request().url()).pathname; n[u] = (n[u] || 0) + 1;
    if (silent[u] && n[u] <= silent[u]) return;   // never answered
    if (slow[u]) await new Promise(x => setTimeout(x, slow[u]));
    return r.fulfill({json: u === "/api/login" ? {token: "tok-test", user} : u === "/api/me" ? {user, profile, done: [], food: [], checkins: [], weights: [], activities: []} : u === "/api/auth/google/config" ? {} : {left: 80}}).catch(() => {}); });
  await p.goto("http://localhost:" + PORT + "/index.html"); await p.waitForSelector(".welcome h1");
  await p.click('.welcome [data-act="authlogin"]'); await p.fill("#a-email", "v@t.test"); await p.fill("#a-pass", "Testpass123-1!");
  const t0 = Date.now(); await p.click('#authform [type="submit"]');
  return {ctx, p, n, t0};
}
const inApp = (p, ms) => p.waitForSelector(".dhero", {timeout: ms}).then(() => true, () => false);
try {
  { const {ctx, p, n} = await open({});
    t(await inApp(p, 7000) && n["/api/login"] === 1 && n["/api/me"] === 1, "a normal log-in asks once"); await ctx.close(); }
  { const {ctx, p, n, t0} = await open({"/api/login": 1});
    t(await inApp(p, 14000) && n["/api/login"] === 2, "log-in: no answer to the first try, asked again, and in (" + Math.round((Date.now() - t0) / 1000) + " s)"); await ctx.close(); }
  { const {ctx, p, n, t0} = await open({"/api/me": 1});
    t(await inApp(p, 14000) && n["/api/me"] === 2, "the account: no answer to the first try, asked again, and in (" + Math.round((Date.now() - t0) / 1000) + " s)"); await ctx.close(); }
  { const {ctx, p, n} = await open({}, {"/api/login": 5000});
    t(await inApp(p, 12000) && n["/api/login"] === 1, "a slow answer that does come is not asked twice"); await ctx.close(); }
  { const {ctx, p, n} = await open({"/api/login": 9});
    const said = await p.waitForSelector("#authform .err:not(:empty)", {timeout: 45000}).then(() => p.innerText("#authform .err"), () => "");
    t(/Couldn't reach the server/.test(said) && n["/api/login"] === 2 && await p.locator('#authform [type="submit"]:not([disabled])').count() === 1, "no answer twice: it says so and Log in works again (\"" + said + "\")"); await ctx.close(); }
} catch(e){ t(false, "test crashed: " + (e && e.message)); }
finally { await b.close(); srv.close(); }
console.log(bad ? bad + " failed" : "slow answers: all checks pass"); process.exit(bad ? 1 : 0);
