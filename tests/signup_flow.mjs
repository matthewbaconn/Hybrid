import {answerTracking} from "./run_walk.mjs";
// Daily sign-up flow test (Matthew, Dec 1, 2026: "395 site visits, 0 sign-ups in 7 days. Add a daily synthetic sign-up
// through milesetapp.com ... that alerts in HQ, never Telegram, if any step breaks").
// A phone-sized browser does exactly what a new visitor does: opens milesetapp.com, taps the homepage's main plan button,
// lands in the app, builds a plan (4 steps), creates an account on the "Your plan is ready" form and reaches Today. Then
// it checks the account and its plan on the server and deletes the account.
// Dec 3: the button is found by where it goes (the app, with ?go=plan), not by its words, so a copy change on the
// homepage (Dec 2: "Claim a free-for-life spot" became "Build my free plan") can't raise a false "sign-up looks broken"
// alert in HQ. The app may open on its welcome page or, for a visitor coming from the site, straight on question 1.
// - The account is <...>@example.com: the server never emails it (no owner notice, no welcome mail, no member email) and
//   leaves it out of every member count, the funnel and the sign-up sources (REAL() in api/worker.js).
// - The browser is marked "Playwright MilesetTest", so its two page loads are never counted as website visits (BOT_UA).
// - The AI coach is never used, so a run costs $0.
// Result: exit 0 when every step passed; otherwise exit 1 with the step that broke in a "Sign-up test" error annotation,
// which HQ reads and shows as an alert (hq/v2.js signupTest). Vesper's sweep only texts for the post-deploy smoke test,
// so a failure here is HQ only (Matthew: never Telegram).
//   node tests/signup_flow.mjs                       (live; CHROME=/path/to/chrome if Playwright's browser isn't installed)
//   SITE=https://milesetapp.com/ API=https://hybrid-api.hybridapp.workers.dev node tests/signup_flow.mjs
// Dec 4: FR=week or FR=current forces the first-run variant (?fr=) so both paths can be checked; without it automated browsers get the
// current flow (they are never put in the experiment's split). If the app opens on the new first screen, the test builds its plan there.
import {chromium} from "playwright";
import fs from "node:fs";

const SITE = process.env.SITE || "https://milesetapp.com/";
const API = process.env.API || "https://hybrid-api.hybridapp.workers.dev";
const APP = /^https:\/\/app\.(milesetapp|hybrdrunning)\.com\//;
const SHOTS = "signup-shots";
const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1 Playwright MilesetTest";
const email = "signup-test-" + Date.now() + "@example.com", pass = "Signup-check-" + Math.random().toString(36).slice(2, 10) + "!";
fs.mkdirSync(SHOTS, {recursive: true});

// The visit counter must skip this browser, or every run adds a fake website visit (same guard as tests/e2e.mjs).
{ const w = fs.readFileSync(new URL("../api/worker.js", import.meta.url), "utf8"), m = w.match(/const BOT_UA = \/(.+)\/i;/);
  if (!m || !new RegExp(m[1], "i").test(UA)){ console.log("::error title=Sign-up test::Test setup: the visit counter would count this test as a website visit"); process.exit(1); } }

const done = [];
let step = "", token = null, signupStatus = null, signupErr = "";
const b = await chromium.launch(process.env.CHROME ? {executablePath: process.env.CHROME} : {});
const ctx = await b.newContext({viewport: {width: 390, height: 844}, userAgent: UA, isMobile: true, hasTouch: true});
const page = await ctx.newPage();
page.setDefaultTimeout(20000);
await page.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap/, r => r.abort());
page.on("response", async r => { if (/\/api\/signup$/.test(new URL(r.url()).pathname) && r.request().method() === "POST"){
  signupStatus = r.status(); if (!r.ok()) signupErr = (await r.json().catch(() => ({}))).error || ""; } });

// Build 11: Continue (or "Not now") on the question showing; false when there is nothing to tap yet (the plan is being built)
async function obNext(){
  const b = page.locator('.obg:not(.ob-still) .obg-foot :is([data-act="gnext"]:not([disabled]), [data-act="gnotifskip"], [data-act="gahskip"])').first();
  if (!await b.count()) return false;
  await b.click({timeout: 5000}).catch(() => {}); return true;   // a screen that moved on mid-tap is looked at again
}
async function run(name, fn){ step = name; await fn(); done.push(name); console.log("ok   " + name); }
const api = (method, path) => fetch(API + path, {method, headers: {Origin: "https://app.milesetapp.com", Authorization: "Bearer " + token}})
  .then(async r => ({status: r.status, j: await r.json().catch(() => ({}))}));

let failed = null;
try {
  await run("Website loads", async () => {
    const r = await page.goto(SITE, {waitUntil: "domcontentloaded", timeout: 30000});
    if (!r || r.status() !== 200) throw new Error("milesetapp.com answered HTTP " + (r && r.status()));
    await page.waitForSelector("h1");
    if (!/Train for anything/.test(await page.innerText("h1"))) throw new Error("the homepage headline is missing");
  });
  await run("Website button opens the app", async () => {
    // the first visible plan button on the homepage (hero first on a phone; the nav one may be hidden)
    const ctas = page.locator('a[href*="go=plan"]');
    let cta = null;
    for (let i = 0, n = await ctas.count(); i < n; i++){ const a = ctas.nth(i); if (await a.isVisible()){ cta = a; break; } }
    if (!cta) throw new Error("no plan button (a link into the app) on the homepage");
    const href = await cta.getAttribute("href");
    if (!APP.test(href || "")) throw new Error("the plan button points at " + href + ", not the app");
    await cta.click();
    await page.waitForURL(APP, {timeout: 30000});
    if (process.env.FR && !/[?&]fr=/.test(page.url())) await page.goto(page.url() + (page.url().includes("?") ? "&" : "?") + "fr=" + process.env.FR);
    // a visitor from the site goes straight to question 1 (Dec 2); otherwise the welcome page shows first
    // Dec 3: a site visitor may open on the Day 1 screen instead; its "Skip" link goes to question 1
    // Dec 8: the welcome's one main button is Continue (data-act d1), to the Day 1 screen; "next" is kept for an app still cached on a phone
    await page.waitForSelector('#s-name, .welcome [data-act="d1"], .welcome [data-act="next"], .d1 [data-act="d1full"], [data-act="frday"]', {timeout: 30000});
    if (!await page.locator("#s-name").count() && !await page.locator('.welcome [data-act="d1"], .welcome [data-act="next"]').count() && !await page.locator('.d1 [data-act="d1full"]').count() && !await page.locator('[data-act="frday"]').count())
      throw new Error('the app opened without its "Build my free plan" button or the first plan question');
  });
  await run("Build a plan", async () => {
    if (await page.locator('[data-act="frday"]').count()){   // the new first run: days, goal, your week, Save
      for (const d of [0, 2, 4, 6]) await page.click('[data-act="frday"][data-v="' + d + '"]');
      await page.click('[data-act="frpick"][data-k="kind"][data-v="race"]'); await page.click('[data-act="frpick"][data-k="dist"][data-v="10k"]');
      await page.click('[data-act="frshow"]'); await answerTracking(page, false); await page.waitForSelector("#a-preview");
      if (await page.locator("#a-preview li").count() !== 7) throw new Error("the new first run's week did not show seven days");
      await page.click('[data-act="frsave"]'); return;
    }
    // Dec 15 (Matthew: "only two different paths, make an account or login"): signed out, the start page's "Create my plan" waits
    // for a pick, the quick answers end on week 1 with the rest locked, and "Unlock my full plan" opens the account form
    if (await page.locator('.welcome [data-act="d1"]').count()){
      if (await page.locator('.welcome [data-act="d1"][disabled]').count()) await page.click('.welcome [data-act="intent"][data-v="run"]');   // the Dec 15 start page
      await page.click('.welcome [data-act="d1"]'); await page.waitForSelector('.obg, .d1 [data-act="d1full"], .d1 [data-act="d1show"]');
    }
    // Build 11 (Option A, Guided): one question per screen. Pick Running and 10K, then Continue until the
    // sign-up sheet; the number of screens depends on the answers, so the test follows whatever button the screen shows.
    if (await page.locator('.obg').count()){
      await page.click('[data-act="gpick"][data-k="pick"][data-v="run"]');
      await page.click('[data-act="gnext"]');
      await page.waitForSelector('[data-act="gpick"][data-k="goal"][data-v="10k"]');
      await page.click('[data-act="gpick"][data-k="goal"][data-v="10k"]');
      // Dec 22: the questions end on the "Save your plan" sheet, over a dimmed copy of the last question (.ob-still) whose
      // Continue can't be tapped. Tap only the live screen's button, and go on with email from the sheet as a member would.
      for (let i = 0; i < 16 && !await page.locator(".ob-sheet").count(); i++){ await obNext(); await page.waitForTimeout(300); }
      await page.waitForSelector('.ob-sheet [data-act="authemail"]', {timeout: 15000});
      await page.click('.ob-sheet [data-act="authemail"]'); return;
    }
    if (!await page.locator('.d1 [data-act="d1full"]').count() && await page.locator('.d1 [data-act="d1show"]').count()){
      if (await page.locator('.d1 [data-act="d1pick"][data-k="goal"][data-v="10k"]').count()) await page.click('.d1 [data-act="d1pick"][data-k="goal"][data-v="10k"]');
      if (await page.locator('.d1 [data-act="d1pick"][data-k="lifts"][data-v="2"]').count()) await page.click('.d1 [data-act="d1pick"][data-k="lifts"][data-v="2"]');
      await page.click('.d1 [data-act="d1show"]'); await answerTracking(page, false); await page.waitForSelector('[data-act="d1save"]', {timeout: 30000});
      await page.click('[data-act="d1save"]'); return;
    }
    if (await page.locator('.d1 [data-act="d1full"]').count()) await page.click('.d1 [data-act="d1full"]');
    else if (!await page.locator("#s-name").count()) await page.click('.welcome [data-act="next"]');
    await page.waitForSelector("#s-name"); await page.fill("#s-name", "Signuptest");
    await page.click('[data-act="next"]');
    await page.waitForSelector("#s-weekly");
    // Dec 10: running goals ask one question per screen, ending on a plan preview (the older 4-step setup works here too):
    // fill the body step when it shows and tap Next until the account form opens
    for (let i = 0; i < 14 && !await page.locator("#authform").count(); i++){
      await answerTracking(page);
      if (await page.locator("#s-w").count() && !await page.inputValue("#s-w")){ await page.fill("#s-ft", "5"); await page.fill("#s-in", "10"); await page.fill("#s-age", "30"); await page.fill("#s-w", "180"); }
      if (await page.locator('[data-act="next"]').count()) await page.click('[data-act="next"]'); await page.waitForTimeout(400);
    }   // the last Next is "Build my plan"
  });
  await run("Account form shows", async () => {
    await page.waitForSelector("#authform", {timeout: 30000});
    if (!await page.locator("#a-saveplan").count()) throw new Error('the account form opened without "Your plan is ready"');
    if (!await page.locator("#a-agree").count()) throw new Error("the 18+ / terms box is missing");
  });
  await run("Create the account", async () => {
    // Dec 10: on the live app the Google sign-in config lands just after the form opens and redraws it (gsiRedraw); typing
    // that starts mid-redraw goes into the box being replaced and is lost ("Enter a valid email."). A real member's
    // typing is kept by the redraw; the test checks what the boxes hold and types again until it sticks.
    for (let i = 0; i < 4; i++){
      await page.fill("#a-email", email); await page.fill("#a-pass", pass); await page.fill("#a-name", "Signuptest"); await page.check("#a-agree");
      await page.waitForTimeout(300);
      if (await page.inputValue("#a-email") === email && await page.inputValue("#a-pass") === pass && await page.inputValue("#a-name") === "Signuptest" && await page.isChecked("#a-agree")) break;
    }
    await page.click('#authform [type="submit"]');
    try {
      // Dec 22: Build 11 asks about watches, builds the plan and shows the first week after the account, then Today opens. The older
      // "Which days can you train?" screen (Dec 15) can show for a moment while the plan is saving: give it 5 s to move on by
      // itself, and only then answer it.
      const today = page.locator(".hub-hero, .dhero"), dask = page.locator('.dask [data-act="dasksave"]:not([disabled])');
      let daskAt = 0;
      for (const end = Date.now() + 60000; !await today.count(); ){
        if (Date.now() > end) throw new Error("Today never opened");
        if (await dask.count()){ daskAt = daskAt || Date.now(); if (Date.now() - daskAt > 5000) await dask.click({timeout: 3000}).catch(() => {}); }
        else await obNext();
        await page.waitForTimeout(300);
      }
    }
    catch(e){
      const shown = await page.locator("#authform .err").first().innerText().catch(() => "");
      throw new Error(signupStatus && signupStatus !== 200 ? "the server refused it (HTTP " + signupStatus + (signupErr ? ": " + signupErr : "") + ")"
        : signupStatus == null ? "tapping Create account sent nothing to the server" + (shown ? " (form says: " + shown + ")" : "")
        : "the account was made but Today never opened" + (shown ? " (form says: " + shown + ")" : ""));
    }
    token = await page.evaluate(() => localStorage.getItem("hp-token"));
    if (!token) throw new Error("Today opened but the app holds no sign-in");
  });
  await run("Plan saved to the account", async () => {
    let me = await api("GET", "/api/me");
    for (let i = 0; i < 5 && me.status === 200 && !(me.j.profile && me.j.profile.goal); i++){   // the app saves the plan just after sign-up
      await page.waitForTimeout(2000); me = await api("GET", "/api/me"); }
    if (me.status !== 200) throw new Error("the new account can't load (HTTP " + me.status + ")");
    if (!me.j.profile || !me.j.profile.goal) throw new Error("the account exists but the plan they built wasn't saved to it");
    if ((me.j.user || {}).email !== email) throw new Error("the server returned a different account");
  });
} catch(e){
  failed = {step, why: String(e && e.message || e).split("\n")[0].slice(0, 220)};
  await page.screenshot({path: SHOTS + "/failed.png", fullPage: true}).catch(() => {});
}

// Always remove the test account, even after a failure. The sign-in comes from the app, or from logging in if the
// account was made but the app never got the sign-in.
let deleted = "no account was made";
try {
  if (!token && signupStatus === 200){
    const r = await fetch(API + "/api/login", {method: "POST", headers: {"Content-Type": "application/json", Origin: "https://app.milesetapp.com"}, body: JSON.stringify({email, password: pass})});
    token = (await r.json().catch(() => ({}))).token || null;
  }
  if (token){
    const r = await api("DELETE", "/api/account");
    deleted = r.status === 200 && r.j.ok ? "deleted" : "NOT deleted (HTTP " + r.status + ")";
    if (deleted !== "deleted" && !failed) failed = {step: "Delete the test account", why: "the test account wasn't removed (HTTP " + r.status + ")"};
  }
} catch(e){ deleted = "NOT deleted (" + String(e && e.message || e).slice(0, 80) + ")"; if (!failed) failed = {step: "Delete the test account", why: deleted}; }
await b.close();

const lines = ["## Daily sign-up test", "", ...done.map(s => "- ✅ " + s)];
if (failed) lines.push("- ❌ " + failed.step + ": " + failed.why);
lines.push("", "Test account: " + deleted + ".");
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join("\n") + "\n");
fs.writeFileSync(SHOTS + "/result.json", JSON.stringify({ok: !failed, passed: done, failed, deleted, at: new Date().toISOString()}));
console.log(lines.join("\n"));
if (failed){
  // HQ reads this annotation (title "Sign-up test") to say which step broke. Keep it one plain line.
  console.log("::error title=Sign-up test::" + failed.step + ": " + failed.why.replace(/[\r\n%]/g, " "));
  process.exit(1);
}
console.log("Sign-up works end to end: website, app, plan, account, Today.");
