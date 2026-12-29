// Plan first, account second (Nov 27, 2026: 559 site visits a week and ~0 sign-ups; the account form came before any
// plan). A visitor builds the plan before the account; the finished plan waits in the browser (hp-pending) until an
// account saves it. This file keeps the two promises nothing else tests: a finished plan survives a reload
// and is saved to an account that has none, and an existing member's plan is never overwritten by a stale kept one. API mocked; no
// real account is made. Dec 23: the walk through the old four-step questions is gone from this file, because signed-out
// visitors no longer see them; tests/onboarding_break.mjs walks today's questions on every pull request.
//   node tests/plan_first.mjs        (CHROME=/usr/bin/google-chrome if Playwright's browser isn't installed)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(8099);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
let lastProfile = null;
const b = await chromium.launch(process.env.CHROME ? {executablePath: process.env.CHROME} : {});

async function page(existingProfile){
  const ctx = await b.newContext({viewport: {width: 390, height: 844}}), p = await ctx.newPage(), calls = [];
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  let profile = existingProfile || null;
  await p.route(/hybrid-api\.hybridapp\.workers\.dev|\/api\//, r => { const q = r.request(), u = new URL(q.url()), m = q.method();
    calls.push(m + " " + u.pathname);
    if (u.pathname === "/api/signup") return r.fulfill({json: {token: "tok-test", user: {id: "u1234567890abcdef", email: "v@t.test", name: "Vis", terms_at: "x"}}});
    if (u.pathname === "/api/login") return r.fulfill({json: {token: "tok-test", user: {id: "u1234567890abcdef", email: "v@t.test", name: "Vis"}}});
    if (u.pathname === "/api/me") return r.fulfill({json: {user: {id: "u1234567890abcdef", email: "v@t.test", name: "Vis", terms_at: "x"}, profile, done: [], food: [], checkins: [], weights: [], activities: []}});
    if (u.pathname === "/api/profile" && m === "PUT"){ const j = q.postDataJSON(); profile = j.profile; lastProfile = j.profile; calls.push("PROFILE " + JSON.stringify({goal: j.profile.goal, name: j.profile.name})); return r.fulfill({json: {ok: true}}); }
    return r.fulfill({json: {left: 80}}); });
  await p.goto("http://localhost:8099/index.html"); await p.waitForSelector(".welcome h1");
  return {ctx, p, calls};
}
// a real plan profile, as the questions make it
const KEPT = {goal: "half", name: "Vis", age: 30, sex: "m", weight: 182, height: 70, weekly: 22, longest: 8, days: [0, 1, 2, 4, 5, 6], longDay: 5, lifts: 3, liftDays: [0, 2, 4], hours: 8,
  start: new Date().toISOString().slice(0, 10), raceDate: new Date(Date.now() + 84 * 864e5).toISOString().slice(0, 10)};
const keep = (p, prof) => p.evaluate(x => localStorage.setItem("hp-pending", JSON.stringify(x)), prof);
try {
  // reload in the middle: the plan waits for the account
  let {ctx, p, calls} = await page();
  await keep(p, KEPT); await p.reload(); await p.waitForSelector(".welcome h1");
  t(await p.evaluate(() => !!JSON.parse(localStorage.getItem("hp-pending") || "null")), "a finished plan is still kept in the browser after a reload");
  t(!calls.some(c => c.startsWith("PUT /api/profile")), "nothing was saved to the server before an account exists");
  await p.click('.welcome [data-act="authlogin"]'); await p.fill("#a-email", "v@t.test"); await p.fill("#a-pass", "Testpass123-1!"); await p.click('#authform [type="submit"]');
  await p.waitForSelector(".dask", {timeout: 15000}); await p.click(".dask .btn.primary");   // the account has no plan yet: pick the days, then the kept plan is saved
  await p.waitForFunction(() => localStorage.getItem("hp-pending") === null, null, {timeout: 15000});
  t(calls.some(c => c.startsWith('PROFILE {"goal":"half"')), "the account without a plan gets the plan they built (" + calls.filter(c => c.startsWith("PROFILE")).join(",") + ")");
  t(calls.indexOf("POST /api/login") > -1 && calls.indexOf("POST /api/login") < calls.findIndex(c => c.startsWith("PUT /api/profile")), "the plan is saved only once they are signed in");
  t(await p.evaluate(() => localStorage.getItem("hp-pending")) === null, "the kept copy is cleared once it's saved");
  await ctx.close();

  // a member who already has a plan logs in on a browser with a stale kept plan: theirs is never replaced
  ({ctx, p, calls} = await page({...(lastProfile || KEPT), name: "Old"}));
  await p.evaluate(() => localStorage.setItem("hp-pending", JSON.stringify({goal: "marathon", name: "Stale"})));
  await p.reload(); await p.waitForSelector(".welcome h1");
  await p.click('.welcome [data-act="authlogin"]'); await p.fill("#a-email", "v@t.test"); await p.fill("#a-pass", "Testpass123-1!"); await p.click('#authform [type="submit"]');
  await p.waitForTimeout(2500);
  t(!calls.some(c => c.startsWith("PROFILE")), "an existing member's plan is never overwritten by a kept one");
  t(await p.evaluate(() => localStorage.getItem("hp-pending")) === null, "the stale kept plan is dropped");
  await ctx.close();
} catch(e){ t(false, "test crashed: " + (e && e.message)); }
finally { await b.close(); srv.close(); }
console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
