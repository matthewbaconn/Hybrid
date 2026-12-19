// Plan first, account second (Nov 27, 2026: 559 site visits a week and ~0 sign-ups; the account form came before any
// plan). A signed-out visitor picks what they train on the welcome screen, answers the quick plan steps, sees week 1
// with the rest locked, and only then sees the account form with "Your plan is ready". Back returns with answers kept.
// Signing up picks training days and saves THAT plan to the new account (PUT /api/profile) and lands on Today. A plan
// survives a reload until an account saves it, and an existing member's plan is never overwritten by a stale one. API
// mocked; no real account is made.
//   node tests/plan_first.mjs        (CHROME=/usr/bin/google-chrome if Playwright's browser isn't installed)
import {chromium} from "playwright";
import {answerTracking} from "./run_walk.mjs";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
import {fileURLToPath} from "node:url";
const root = fileURLToPath(new URL("..", import.meta.url));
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
async function steps(p){
  await p.click('.welcome [data-act="intent"][data-v="run"]');
  await p.click('.welcome [data-act="intent"][data-v="strength"]');
  await p.click('.welcome [data-act="d1"]');
  await p.waitForSelector('.d1 [data-act="d1show"]');
  await p.click('.d1 [data-act="d1pick"][data-k="goal"][data-v="half"]');
  const race = new Date(Date.now() + 84 * 864e5).toISOString().slice(0, 10);
  await p.fill("#d1-date", race);
  await p.click('.d1 [data-act="d1pick"][data-k="lifts"][data-v="3"]');
  await p.click('.d1 [data-act="d1show"]');
  await answerTracking(p, false);
  await p.waitForSelector('.d1lock [data-act="d1save"], [data-act="d1save"]');
}
try {
  let {ctx, p, calls} = await page();
  const go = p.locator('.welcome [data-act="d1"]');
  t(await go.count() === 1 && await go.innerText() === "Create my plan" && await go.isDisabled() && await p.locator('.welcome #wi-need').count() === 1 && await p.locator('.welcome [data-act="authlogin"]').count() === 1 && await p.locator('.welcome .btn.primary').count() === 1,
    "welcome (#609): one primary button, Create my plan (disabled until a pick), plus Log in");
  await steps(p);
  await p.click('[data-act="d1save"]');   // week 1 preview -> unlock full plan -> account form
  await p.waitForSelector("#authform", {timeout: 5000});
  t(await p.locator("#a-saveplan").count() === 1 && /Your plan is ready/.test(await p.innerText("#a-saveplan")), "after the plan steps: the account form says the plan is ready to save");
  // Preview your hybrid week (Nov 28, folded in <details> after #609): their own first week, before the email field
  t(await p.locator("#a-preview").count() === 1 && await p.locator("#a-preview li").count() === 7, "the account form has a 7-day 'Your first week' built from their answers");
  const pvSum = await p.innerText("#authform .pvd summary");
  await p.click("#authform .pvd summary");
  const pv = await p.innerText("#a-preview");
  t(/Your first week/.test(pv) && /Half/i.test(pvSum) && /3 lifting days/.test(pvSum), "the preview names their race goal and their 3 lifting days (" + pvSum + ")");
  t(await p.evaluate(() => { const a = document.getElementById("a-preview"), e = document.getElementById("a-email"); return !!(a && e && (a.compareDocumentPosition(e) & Node.DOCUMENT_POSITION_FOLLOWING)); }), "the sample week comes before the email field");
  t(!calls.some(c => c.startsWith("PUT /api/profile") || c.startsWith("POST /api/signup")), "showing the preview sends nothing to the server");
  t(!calls.some(c => c.startsWith("PUT /api/profile")), "nothing was saved to the server before an account exists");
  t(await p.evaluate(() => !!JSON.parse(localStorage.getItem("hp-pending") || "null")), "the finished plan is kept in the browser in case they reload");
  await p.click('#authform [data-act="authback"]');
  await p.waitForSelector('[data-act="d1back"]', {timeout: 3000});
  t(await p.locator("#authform").count() === 0, "Back from the account form returns to the plan preview");
  await p.click('[data-act="d1back"]'); await p.waitForSelector('[data-act="wtback"]', {timeout: 3000});
  await p.click('[data-act="wtback"]'); await p.waitForSelector('.d1 [data-act="d1show"]', {timeout: 3000});
  t(await p.locator('.d1 [data-act="d1pick"][data-k="goal"][data-v="half"][aria-pressed="true"]').count() === 1 && await p.locator('.d1 [data-act="d1pick"][data-k="lifts"][data-v="3"][aria-pressed="true"]').count() === 1, "...and back to the quick answers with every answer kept");
  await p.click('.d1 [data-act="d1show"]'); await answerTracking(p, false);
  await p.waitForSelector('[data-act="d1save"]', {timeout: 3000});
  await p.click('[data-act="d1save"]'); await p.waitForSelector("#a-saveplan", {timeout: 5000});
  await p.fill("#a-email", "v@t.test"); await p.fill("#a-pass", "testpass123"); await p.fill("#a-name", "Vis"); await p.click('[data-act="heardpick"][data-v="instagram"]'); await p.check("#a-agree"); await p.click('#authform [type="submit"]');
  await p.waitForSelector(".dask", {timeout: 15000});
  await p.click('.dask [data-act="dasksave"]');
  await p.waitForSelector(".hub-hero", {timeout: 15000});
  t(calls.some(c => c === 'PROFILE {"goal":"half","name":""}'), "signing up saves the plan they built (" + calls.filter(c => c.startsWith("PROFILE")).join(",") + ")");
  t(calls.indexOf("POST /api/signup") < calls.findIndex(c => c.startsWith("PUT /api/profile")), "the plan is saved after the account is made");
  t(await p.evaluate(() => localStorage.getItem("hp-pending")) === null, "the kept copy is cleared once it's saved");
  await ctx.close();

  // reload in the middle: the plan waits for the account
  ({ctx, p, calls} = await page());
  await steps(p); await p.click('[data-act="d1save"]'); await p.waitForSelector("#authform");
  await p.reload(); await p.waitForSelector(".welcome h1");
  t(await p.locator('.welcome .btn.primary').innerText() === "Create my plan" && await p.locator('.welcome .btn.primary').isDisabled(), "after a reload with an unsaved plan, the welcome's main button stays Create my plan (disabled until a pick)");
  await p.click('.welcome [data-act="authlogin"]'); await p.click('#authform [data-act="authsignup"]'); await p.fill("#a-name", "Vis"); await p.fill("#a-email", "v@t.test"); await p.fill("#a-pass", "testpass123"); await p.click('[data-act="heardpick"][data-v="instagram"]'); await p.check("#a-agree"); await p.click('#authform [type="submit"]');
  await p.waitForSelector(".dask", {timeout: 15000});
  await p.click('.dask [data-act="dasksave"]');
  await p.waitForSelector(".hub-hero", {timeout: 15000});
  t(calls.some(c => c.startsWith('PROFILE {"goal":"half"')), "after a reload, signing up still saves the plan they built");
  await ctx.close();

  // a member who already has a plan logs in on a browser with a stale kept plan: theirs is never replaced
  ({ctx, p, calls} = await page({...lastProfile, name: "Old"}));
  await p.evaluate(() => localStorage.setItem("hp-pending", JSON.stringify({goal: "marathon", name: "Stale"})));
  await p.reload(); await p.waitForSelector(".welcome h1");
  await p.click('.welcome [data-act="authlogin"]'); await p.fill("#a-email", "v@t.test"); await p.fill("#a-pass", "testpass123"); await p.click('#authform [type="submit"]');
  await p.waitForTimeout(2500);
  t(!calls.some(c => c.startsWith("PROFILE")), "an existing member's plan is never overwritten by a kept one");
  t(await p.evaluate(() => localStorage.getItem("hp-pending")) === null, "the stale kept plan is dropped");
  await ctx.close();
} catch(e){ t(false, "test crashed: " + (e && e.message)); }
finally { await b.close(); srv.close(); }
console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
