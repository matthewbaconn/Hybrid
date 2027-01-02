// Build 11 Option A Guided Welcome & multi-goal onboarding test (replaces old chips-on-welcome test).
// Checks the signed-out path as a real visitor sees it (navigator.webdriver false) in light and dark.
//   node tests/onboarding_one_button.mjs
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
import {fileURLToPath} from "node:url";
const root = process.env.ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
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
  await p.goto("http://localhost:" + PORT + "/index.html" + q); await p.waitForSelector(".welcome h1"); await p.waitForTimeout(800);
  return {ctx, p};
}
const shot = async (p, name) => { if (!SHOTS) return; await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(300); await p.screenshot({path: path.join(SHOTS, name + ".png"), fullPage: true}); };
const tap = (p, sel) => p.evaluate(s => document.querySelector(s).click(), sel);
try {
  for (const theme of ["light", "dark"]){
    const {ctx, p} = await open(theme);
    const go = '.welcome [data-act="d1"]';
    t(await p.locator(go).innerText() === "Get started", theme + ": one main button, Get started");
    t(await p.locator(go).isEnabled(), theme + ": Get started is ready right away");
    t(await p.locator('.welcome .wel-login[data-act="authlogin"]').count() === 1, theme + ": clear Log in button under it");
    t(await p.locator('.welcome .wel-brand svg.word-l').count() === 1 && await p.locator('[data-act="sample"]').count() === 0, theme + ": the MILESET word, no sample link");
    await shot(p, "1-welcome-" + theme);
    await tap(p, go); await p.waitForSelector('#obg-h');
    t(await p.locator('#obg-h').innerText() === "What are you working toward?", theme + ": asks what you're working toward once");
    for (const v of ["run", "bike", "strength"]) await tap(p, '.ob-list [data-act="gpick"][data-v="' + v + '"]');
    t(await p.locator('.ob-list [data-act="gpick"][aria-pressed="true"]').count() === 3, theme + ": three goals picked together");
    await shot(p, "2-train-" + theme);
    await tap(p, '[data-act="gnext"]'); await p.waitForSelector('#obg-h');
    t(await p.locator('#obg-h').innerText() === "Which one is your main focus?", theme + ": multiple sports ask main focus");
    await tap(p, '.ob-list [data-act="gpick"][data-v="run"]'); await tap(p, '[data-act="gnext"]');
    await p.waitForSelector('[data-act="gpick"][data-v="half"]'); await tap(p, '[data-act="gpick"][data-v="half"]');
    await p.waitForSelector('#g-rdate'); await tap(p, '.obg-foot [data-act="gnext"]');   // race and race day
    await p.waitForSelector('#g-miles'); await tap(p, '.obg-foot [data-act="gnext"]');   // how much they run now
    await p.waitForSelector('.ob-about'); await tap(p, '.obg-foot [data-act="gnext"]');   // a bit about you (days, lifts, long run)
    await p.waitForSelector('.obg-ready', {timeout: 15000});   // Jan 1, 2027: the real first week comes before the account
    t(await p.locator('.obg-ready .ob-week li').count() === 7, theme + ": your plan is ready shows week 1, before any account");
    t(await p.innerText('.obg-ready .obg-foot [data-act="gnext"]') === "Save my plan", theme + ": its button says Save my plan");
    await tap(p, '.obg-ready .obg-foot [data-act="gnext"]');
    if (await p.waitForSelector(".obg-offer", {timeout: 4000}).then(() => true, () => false)) await tap(p, ".ofr-cta");   // Dec 21: the Founding offer comes before the account
    await p.waitForSelector('.ob-sheet', {timeout: 15000});
    t(/weeks to your half marathon/.test(await p.locator("#a-saveplan").innerText()), theme + ": the Save your plan sheet names the real plan");
    await shot(p, "3-save-sheet-" + theme);
    await tap(p, '[data-act="authemail"]'); await p.waitForSelector("#authform #a-email");
    t(await p.locator("#a-saveplan").count() === 1, theme + ": Continue with email opens account creation");
    await shot(p, "4-signup-" + theme);
    await p.fill("#a-email", "test@example.com"); await p.fill("#a-pass", "Long-Test-Pass-1!"); await p.fill("#a-name", "Test");
    if (await p.locator("#a-agree").count()) await p.check("#a-agree");
    await p.click('#authform [type="submit"]');
    await p.waitForSelector('.obg-wearables', {timeout: 15000}); await tap(p, '.obg-foot [data-act="gnext"]');   // watches (web: no iOS primers)
    await p.waitForSelector("#tabbar:not([hidden])", {timeout: 15000});
    t(profSaved && profSaved.goal === "half" && JSON.stringify(profSaved.days) === "[0,2,4,6]", theme + ": guided plan saves straight into the app");
    profSaved = null;
    await ctx.close();
  }
  {
    const {ctx, p} = await open("light", "?goal=half&src=home");
    t(await p.locator(".welcome h1").count() === 1, "a plan link lands on Welcome");
    await tap(p, '.welcome [data-act="d1"]'); await p.waitForSelector("#obg-h");
    t(await p.locator('.ob-list [data-act="gpick"][data-v="run"][aria-pressed="true"]').count() === 1, "link pre-selects Running in guided step 1");
    await tap(p, '[data-act="gnext"]'); await p.waitForSelector('[data-act="gpick"][data-k="goal"][data-v="half"][aria-pressed="true"]');
    t(true, "and pre-selects Half marathon on the race step");
    await ctx.close();
  }
} finally { await b.close(); srv.close(); }
console.log(bad ? bad + " problem(s)" : "one-button first screen: all checks pass");
process.exit(bad ? 1 : 0);
