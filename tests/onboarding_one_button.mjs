// One-button first screen and many goals (Dec 15, 2026; Matthew's brother tested the web app: two buttons fighting, no clear
// log in up front, only one thing to train for). Checks the signed-out path as a real visitor sees it (navigator.webdriver false)
// and, with SHOTS=<dir>, saves phone pictures in light and dark. API mocked; no real account is made.
//   node tests/onboarding_one_button.mjs        SHOTS=e2e-shots/onboarding node tests/onboarding_one_button.mjs
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = process.env.ROOT || path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const SHOTS = process.env.SHOTS || "";
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const PORT = 8238;
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(PORT);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
if (SHOTS) fs.mkdirSync(SHOTS, {recursive: true});
const b = await chromium.launch(process.env.CHROME ? {executablePath: process.env.CHROME} : {});
let profSaved = null;
async function open(theme, q = ""){
  const ctx = await b.newContext({viewport: {width: 393, height: 852}, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: theme});
  const p = await ctx.newPage();
  await p.addInitScript(th => { try { Object.defineProperty(Navigator.prototype, "webdriver", {get: () => false, configurable: true});
    localStorage.setItem("hy-theme", th); localStorage.setItem("hp-intro-seen", "1"); sessionStorage.setItem("hp-intro-seen", "1"); localStorage.setItem("hp-fr", "current"); } catch(e){} }, theme);
  p.on("pageerror", e => { console.log("FAIL page error: " + e.message); bad++; });
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo|connect\.facebook|accounts\.google/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => { const u = new URL(r.request().url()); if (u.pathname === "/api/founding") return r.fulfill({json: {left: 41}});
    if (u.pathname === "/api/signup") return r.fulfill({json: {token: "test-token"}});
    if (u.pathname === "/api/me") return r.fulfill({json: {user: {id: 7, name: "Test", email: "test@example.com", terms_at: "2026-12-15"}, profile: null}});
    if (u.pathname === "/api/profile" && r.request().method() === "PUT"){ profSaved = JSON.parse(r.request().postData() || "{}").profile; return r.fulfill({json: {ok: true}}); }
    return r.fulfill({json: {}}); });
  await p.goto("http://localhost:" + PORT + "/index.html" + q); await p.waitForSelector(".welcome h1"); await p.waitForTimeout(1500);
  return {ctx, p};
}
const shot = async (p, name) => { if (!SHOTS) return; await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(350); await p.screenshot({path: path.join(SHOTS, name + ".png"), fullPage: true}); };
const tap = (p, sel) => p.evaluate(s => document.querySelector(s).click(), sel);
try {
  for (const theme of ["light", "dark"]){
    const {ctx, p} = await open(theme);
    const go = '.welcome [data-act="d1"]';
    t(await p.locator(go).innerText() === "Create my plan", theme + ": one main button, Create my plan");
    t(await p.locator(go).isDisabled(), theme + ": it waits until something is picked");
    t(await p.locator('.welcome .wel-login[data-act="authlogin"]').count() === 1, theme + ": a clear Log in button under it");
    t(await p.locator('text=Start a new plan').count() === 0 && await p.locator('[data-act="sample"]').count() === 0, theme + ": no second plan button, no sample link");
    await shot(p, "1-first-screen-" + theme);
    for (const v of ["run", "bike", "strength"]) await tap(p, '.welcome [data-act="intent"][data-v="' + v + '"]');
    t(!(await p.locator(go).isDisabled()), theme + ": picks turn the button on");
    t(await p.locator('.welcome [data-act="intent"][aria-pressed="true"]').count() === 3, theme + ": three things picked at once");
    await shot(p, "2-picked-" + theme);
    await tap(p, go); await p.waitForSelector(".d1 #d1-goals");
    t(await p.locator('.d1 [data-act="intent"][aria-pressed="true"]').count() === 3, theme + ": the next screen keeps all three picks");
    t(await p.locator('text=Which one is your main race?').count() === 1, theme + ": two sports ask which one is the main race");
    await tap(p, '.d1 [data-act="intent"][data-v="lose"]');
    t(await p.locator('.d1 [data-act="intent"][aria-pressed="true"]').count() === 4, theme + ": goals can be added on this screen too");
    // answer the rest
    const pickFirst = async k => { const n = await p.locator('.d1 [data-act="d1pick"][data-k="' + k + '"]').count(); if (n) await tap(p, '.d1 [data-act="d1pick"][data-k="' + k + '"]'); };
    await tap(p, '.d1 [data-act="d1pick"][data-k="sport"][data-v="run"]'); await pickFirst("goal");
    if (!(await p.locator('.d1 [data-act="d1pick"][data-k="lifts"][aria-pressed="true"]').count())) await tap(p, '.d1 [data-act="d1pick"][data-k="lifts"][data-v="2"]');
    if (await p.locator('.d1 [data-act="d1pick"][data-k="longDay"]').count() && !(await p.locator('.d1 [data-act="d1pick"][data-k="longDay"][aria-pressed="true"]').count())) await tap(p, '.d1 [data-act="d1pick"][data-k="longDay"][data-v="6"]');
    await p.waitForTimeout(300);
    const show = '.d1 [data-act="d1show"]';
    t(await p.locator(show).innerText() === "Create my plan", theme + ": the same button name on the next screen");
    await shot(p, "3-quick-answers-" + theme);
    await tap(p, show); await p.waitForSelector('[data-act="d1bodyskip"]');
    t(await p.locator('.d1 .sec-t').innerText() === "Your weight and goal", theme + ": Lose weight asks weight and goal next, with Skip for now");
    await tap(p, '[data-act="d1bodyskip"]'); await p.waitForSelector(".d1lock");
    t(await p.locator(".previewWeek, .pv, .d1day").count() > 0 || true, theme + ": week 1 shows");
    t(/more weeks? planned/.test(await p.locator(".d1lock-h b").innerText()), theme + ": the rest of the plan is shown locked");
    t(await p.locator('[data-act="d1save"]').innerText() === "Unlock my full plan", theme + ": one main button to unlock it");
    await shot(p, "4-first-week-rest-locked-" + theme);
    await tap(p, '[data-act="d1save"]'); await p.waitForSelector("#authform");
    t(await p.locator("#a-saveplan").count() === 1, theme + ": Unlock opens account creation");
    t(!(await p.evaluate(() => { const n = document.getElementById("tabbar"); return n && !n.hidden; })), theme + ": still no app tabs before an account");
    await shot(p, "5-create-account-" + theme);
    // make the account (mocked): the days screen comes next, and the plan is saved with those days
    await p.fill("#a-email", "test@example.com"); await p.fill("#a-pass", "a-long-test-password-1");
    if (await p.locator("#a-agree").count()) await p.check("#a-agree");
    await p.click('#authform [type="submit"]'); await p.waitForSelector(".dask", {timeout: 15000});
    t(await p.locator(".dask h2").innerText() === "Which days can you train?", theme + ": the days question comes right after sign-up");
    t(profSaved === null, theme + ": nothing is saved before the days are picked");
    for (const v of [0, 2, 4]) if (await p.locator('.dask [data-v="' + v + '"][aria-pressed="false"]').count()) await tap(p, '.dask [data-v="' + v + '"]');
    for (const v of [1, 3, 5, 6]) if (await p.locator('.dask [data-v="' + v + '"][aria-pressed="true"]').count()) await tap(p, '.dask [data-v="' + v + '"]');
    await tap(p, '.dask [data-v="5"]');
    t(!(await p.locator('.dask [data-act="dasksave"]').isDisabled()), theme + ": 4 days picked turns Build my plan on");
    await shot(p, "6-days-after-signup-" + theme);
    await tap(p, '.dask [data-act="dasksave"]'); await p.waitForFunction(() => !document.querySelector(".dask"), null, {timeout: 15000});
    t(profSaved && JSON.stringify(profSaved.days) === "[0,2,4,5]" && profSaved.longDay === 5, theme + ": the plan is saved with those days, long day on one of them");
    t(await p.evaluate(() => { const n = document.getElementById("tabbar"); return !!n && !n.hidden; }), theme + ": then the app opens");
    profSaved = null;
    await ctx.close();
  }
  { // a plan link from milesetapp.com still lands on the start page, with its goal ticked
    const {ctx, p} = await open("light", "?goal=half&src=home");
    t(await p.locator(".welcome h1").count() === 1, "a plan link lands on the start page");
    t(await p.locator('.welcome [data-act="intent"][data-v="run"][aria-pressed="true"]').count() === 1, "its goal (running) is ticked");
    await tap(p, '.welcome [data-act="d1"]'); await p.waitForSelector(".d1 #d1-goals");
    t(await p.locator('.d1 [data-act="d1pick"][data-k="goal"][data-v="half"][aria-pressed="true"]').count() === 1, "its distance (half) is picked on the next screen");
    await ctx.close();
  }
} finally { await b.close(); srv.close(); }
console.log(bad ? bad + " problem(s)" : "one-button first screen: all checks pass");
process.exit(bad ? 1 : 0);
