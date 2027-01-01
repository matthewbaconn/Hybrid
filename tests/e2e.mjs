import {wxShape} from "./wx_mock.mjs";
import {answerTracking} from "./run_walk.mjs";
// Real-browser test of every screen of Hybrid. Runs against the live site and live API by default.
//   SITE=https://app.milesetapp.com/ node tests/e2e.mjs
// Uses a throwaway account (deleted at the end) and the real AI, weather and database.
// Local runs: start the local API with the coach turned on, or the coach bar and every "Go deeper" button stay hidden
// and the test can't see them covering anything (that is how #107 passed locally and failed live, rolled back in #112):
//   npx wrangler dev --port 8787 --local-upstream localhost:8787 --var ANTHROPIC_API_KEY:test-key --var ANTHROPIC_URL:http://127.0.0.1:9912
// with any stand-in AI on 9912 that answers {"content":[{"type":"text","text":"{\"answer\":\"ok\",\"actions\":[]}"}]} (see tests/ask.mjs).
import { chromium } from "playwright";
import fs from "fs";
const SITE = process.env.SITE || "https://app.milesetapp.com/";
const SHOTS = process.env.SHOTS || "e2e-shots";
// SMOKE=1: the post-deploy phone smoke test (.github/workflows/post-deploy.yml, Matthew Nov 20): right after a merge
// goes live it runs only the core flow (sign up, plan, log a workout, Plan and Activities tabs) and every "Mobile"
// check, with the AI coach switched off for the throwaway account, so it costs $0 and finishes in a few minutes.
const SMOKE = !!process.env.SMOKE, ONLY = process.env.E2E_ONLY ? new RegExp(process.env.E2E_ONLY) : null;
const SMOKE_ONLY = /^(Site loads|Sample runner|Sign-up needs|Sign up|Smoke:|Build a plan|Tab guides|Log a workout|Plan tab|Activities tab|Mobile |Log out|Delete account)/;
let smokeSkipped = 0;
const FAST = !!process.env.LOCAL;          // local runs: no internet weather/AI waits
fs.mkdirSync(SHOTS, {recursive: true});
// " Playwright MilesetTest" marks this as test traffic: the live visit counter (api/worker.js BOT_UA) skips it, so the
// nightly runs stop showing up as website visits (B2b, Nov 17). "iPhone" stays in it, so the app still treats it as an iPhone.
const iPhone = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1 Playwright MilesetTest";
const results = [], problems = [];
let step = "";
const ok = (name, detail) => { results.push("✅ " + name + (detail ? " — " + detail : "")); console.log("ok   " + name + (detail ? " — " + detail : "")); };
const fail = (name, detail) => { problems.push(name + ": " + detail); results.push("❌ " + name + " — " + detail); console.log("FAIL " + name + " — " + detail); };
// B2b guard: this browser's identity must be one the live visit counter skips (api/worker.js BOT_UA), or every
// run inflates the website visit numbers again. It must still read as an iPhone to the app.
{ const w = fs.readFileSync(new URL("../api/worker.js", import.meta.url), "utf8"), m = w.match(/const BOT_UA = \/(.+)\/i;/), bot = m && new RegExp(m[1], "i");
  if (bot && bot.test(iPhone) && /iPhone/.test(iPhone)) ok("Test traffic is marked, so it is never counted as a website visit");
  else fail("Test traffic is marked, so it is never counted as a website visit", "the visit counter's bot filter does not match this test's user agent"); }
// One failed check must not break the ones after it (Nov 14: three nightly runs each had ONE real failure that
// cascaded into 4-14, because the page was left on a stuck screen). After any failure the app is reloaded to its
// home screen (and signed back in if needed). A check that continues from a failed one is reported as "not run",
// never as a second failure and never as a pass.
const failedChecks = new Set(), notRun = [];
let recoveries = 0;
const skip = (name, why) => { notRun.push(name); results.push("⏭ " + name + " — " + why); console.log("skip " + name + " — " + why); };
async function recover(name){
  if (!results.some(r => r.startsWith("✅ Build a plan"))) return;          // before the app exists there is nothing to restore
  try {
    await page.goto(SITE, {waitUntil: "domcontentloaded", timeout: 30000});
    await page.waitForSelector("#tabbar, .welcome h1", {timeout: 20000});
    if (!(await page.isVisible("#tabbar"))){                                         // the failure left us signed out: sign back in
      await page.click('[data-act="authlogin"]'); await page.fill("#a-email", email); await page.fill("#a-pass", pass); await page.click('#authform [type="submit"]');
      await page.waitForSelector("#tabbar", {state: "visible", timeout: 20000});
    }
    await page.waitForTimeout(500); recoveries++;
    console.log("     recovered: app reloaded to its home screen after \"" + name + "\" failed");
  } catch(e){ console.log("     could NOT recover after \"" + name + "\": " + String(e && e.message || e).split("\n")[0].slice(0, 160)); }
}
// opts.needs: checks this one continues from (not run if any failed). opts.needsOne: not run only if ALL of them failed.
async function check(name, fn, opts){
  if (SMOKE && !SMOKE_ONLY.test(name)){ smokeSkipped++; return; }      // not part of the post-deploy smoke test
  if (ONLY && !ONLY.test(name) && !/^(Site loads|Get app|Sample runner|Sign-up needs|Sign up|Build a plan|Tab guides)/.test(name)) return;   // E2E_ONLY="Weigh-in|Today overview": just those, after signing up
  step = name; slowApi = [];
  const dead = opts && opts.needs && [].concat(opts.needs).find(n => failedChecks.has(n));
  const allDead = opts && opts.needsOne && opts.needsOne.every(n => failedChecks.has(n)) && opts.needsOne[0];
  if (dead || allDead){ failedChecks.add(name); return skip(name, "not run: it continues from \"" + (dead || allDead) + "\", which failed"); }
  try {
    if (process.env.E2E_BREAK === name){ await page.click('[data-scr="weather"]').catch(() => {}); throw new Error("induced failure (E2E_BREAK), page left on another screen"); }   // test of the test: see tests/README
    const d = await fn(); ok(name, d); if (slowApi.length) console.log("     slow:" + slowNote());
  } catch(e){ if (e && e.outside){ notRun.push(name); results.push("⏭ " + name + " — " + e.message); console.log("skip " + name + " — " + e.message); return; }
    if (process.env.E2E_STACK) console.log(String(e && e.stack || e).split("\n").slice(0, +process.env.E2E_STACK > 1 ? +process.env.E2E_STACK : 6).join("\n"));
    fail(name, String(e && e.message || e).split("\n")[0].slice(0, 300) + slowNote()); failedChecks.add(name); await recover(name); }
}
const ensure = async (sel, sc) => { if (!(await page.$(sel))) await open(sc); };   // open a screen only if the check isn't already on it

const browser = await chromium.launch();
const ctx = await browser.newContext({viewport: {width: 390, height: 844}, userAgent: iPhone, deviceScaleFactor: 2, isMobile: true, hasTouch: true});
await ctx.addInitScript(() => { try { localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-nonew", "1"); } catch(e){} });   // skip the "turn on notifications?" pop-up
const page = await ctx.newPage(); if (process.env.E2E_WAIT) page.setDefaultTimeout(+process.env.E2E_WAIT);   // E2E_WAIT=6000: fail faster while working on this file
const consoleErrors = [];
page.on("pageerror", e => consoleErrors.push("[" + step + "] " + e.message));
// Outside services we don't run (Apple Weather, behind our own /api/weather). A slow or unreachable one is the sandbox's/network's
// problem, not the app's (Nov 15 nightly: open-meteo timed out -> 2 false failures on a commit that passed an hour before).
const OUTSIDE = /\/api\/weather\?/;
const outsideTrouble = [];
// Google's sign-in script (Dec 8): the test server carries the real GOOGLE_CLIENT_ID, and Google refuses its button on a localhost
// origin (403 + "origin is not allowed"), which stalled the log-in screens. Stand in a do-nothing Google here; tests/signin_ui.mjs
// checks the real button wiring with its own fake.
await page.route(/accounts\.google\.com\/gsi\//, r => r.fulfill({contentType: "text/javascript", body: "window.google={accounts:{id:{initialize(){},renderButton(){},prompt(){},cancel(){},disableAutoSelect(){}}}};"}));
if (process.env.E2E_BLOCK_OUTSIDE) await page.route(OUTSIDE, r => process.env.E2E_BLOCK_OUTSIDE === "503" ? r.fulfill({status: 503, body: "down"}) : r.abort("timedout"));   // test of the test: weather service "down" (timeout, or E2E_BLOCK_OUTSIDE=503) must give a not-run, never a failure
// Our own server's slow or missing answers (Dec 25: at 23:20 UTC two answers in a row took over 8 s and the nightly could only say "timeout").
// A failed check names every request that took 5 s or more, so an alarm says whether the server was slow or the app is broken.
// E2E_STALL="Heart rate zones|PUT|/api/settings" (test of the test): in that check the first such request is never answered and the next one takes 3 s.
const askedAt = new Map(); let slowApi = [];
const ours = r => /^\/api\//.test(new URL(r.url()).pathname) && r.method() !== "OPTIONS", nameOf = r => r.method() + " " + new URL(r.url()).pathname, secs = t => ((Date.now() - t) / 1000).toFixed(1) + " s";
const answered = how => r => { const t = askedAt.get(r); askedAt.delete(r); if (t && Date.now() - t >= 5000) slowApi.push(nameOf(r) + " " + how + " after " + secs(t)); };
page.on("request", r => { if (ours(r)) askedAt.set(r, Date.now()); });
page.on("requestfinished", answered("answered")); page.on("requestfailed", answered("not answered, given up"));
const slowNote = () => { const l = slowApi.concat([...askedAt].filter(([, t]) => Date.now() - t >= 1000).map(([r, t]) => nameOf(r) + " still waiting after " + secs(t))); return l.length ? " [our server was slow: " + l.join("; ").slice(0, 400) + "]" : ""; };
if (process.env.E2E_STALL){ const [at, m, path] = process.env.E2E_STALL.split("|"); let n = 0;
  await page.route(u => u.pathname === path, async r => { if (step !== at || r.request().method() !== m || ++n > 2) return r.fallback(); if (n === 2){ await new Promise(x => setTimeout(x, 3000)); await r.fallback(); } }); }
const outsideInFlight = new Set();
page.on("request", r => { if (OUTSIDE.test(r.url())) outsideInFlight.add(r.url()); });
page.on("requestfinished", r => outsideInFlight.delete(r.url()));
page.on("requestfailed", r => { outsideInFlight.delete(r.url()); if (OUTSIDE.test(r.url())) outsideTrouble.push(new URL(r.url()).host + " " + ((r.failure() && r.failure().errorText) || "failed")); });
// An outside service answering with a server error (Dec 1 live nightly: open-meteo 503) is the same outage as a timeout:
// the request "finishes", so record it here too. Only 5xx/429 from OUTSIDE hosts; our own API's errors still fail.
page.on("response", r => { if (OUTSIDE.test(r.url()) && (r.status() >= 500 || r.status() === 429)) outsideTrouble.push(new URL(r.url()).host + " HTTP " + r.status()); });
// Requests a check cuts off on purpose (route.abort): Chrome logs one "Failed to load resource" line for each. Each
// deliberate abort excuses exactly ONE such line for that exact URL; anything beyond that is still an error
// (Nov 17: the ask-bar dead-network step tripped the live nightly this way while the app behaved correctly).
const selfAborted = new Map();
const abortOnPurpose = route => { const k = route.request().url().split("?")[0]; selfAborted.set(k, (selfAborted.get(k) || 0) + 1); return route.abort(); };
page.on("console", m => {
  if (m.type() !== "error") return;
  const t = m.text(), u = (m.location() && m.location().url) || "";
  const k = u.split("?")[0];
  if (/^Failed to load resource: net::ERR_FAILED$/.test(t) && selfAborted.get(k) > 0){ selfAborted.set(k, selfAborted.get(k) - 1); return; }
  if (/fonts\.g|favicon|ERR_NAME/.test(t) || (step === "Delete account" && /401/.test(t))) return;
  // the crafted-link check feeds the app a made-up #move code on purpose: the server's 404 for it is the expected answer, not an app error
  if (step === "A crafted #move link can't switch a signed-in member into another account" && /status of 404\b/.test(t) && /\/api\/move\/peek$/.test(k)) return;
  if (/net::ERR_/.test(t) && OUTSIDE.test(u)) return;                                       // outside service down/slow: not an app error
  if (/status of (5\d\d|429)\b/.test(t) && OUTSIDE.test(u)) return;                        // outside service answered 5xx/429: its outage, not an app error
  consoleErrors.push("[" + step + "] " + t + (u && /Failed to load resource/.test(t) ? " (" + u.split("?")[0] + ")" : ""));   // name the URL so the next failure is diagnosable
});
const shot = (n, screen) => page.screenshot({path: SHOTS + "/" + n + ".png", fullPage: !screen});   // screen = just what the phone shows (for things pinned to the bottom)
// Dec 21: the More page is gone; what it held sits in Plan, Food, Activities and the Profile sheet. The Profile button lives in the header, which a tab's own open screen covers with its Back bar (the tab keeps that screen,
// Mobile 4). A member taps Back first, so the test does too, instead of waiting 30 s for a button that isn't there.
const toTop = async () => { for (let i = 0; i < 4 && !(await page.isVisible('[data-act="profile"]')) && await page.$(".scrbar"); i++){ await back(); await page.waitForTimeout(300); } };
// Jan 1: Profile is one page of rows. FAQ is one level deeper, in Help and support.
const profile = async p => { await p.click('[data-act="profile"]:visible'); await p.waitForSelector('#app .scrbar h1:has-text("Profile")', {timeout: 5000}); await p.waitForTimeout(400); };
const prof = async sc => { await toTop(); await profile(page); if (sc === "faq"){ await page.click('[data-scr="set-help"]:visible'); await page.waitForTimeout(500); } await page.click('[data-scr="' + sc + '"]:visible'); await page.waitForSelector(".scrbar", {timeout: 5000}); await page.waitForTimeout(400); };   // a screen from Profile
// Jan 1: a new member gets a short guide the first time a tab opens (its own check below); Skip closes it, two skips end them all
const noTip = async p => { const x = p.locator('.tg [data-tg="skip"]'); if (await x.count() && await x.isVisible()){ await x.click(); await p.locator(".tg").waitFor({state: "detached", timeout: 3000}); } };
// Jan 1: the bar folds to the open tab while you scroll down; one tap on it brings all five back
const unfold = async p => { if (await p.locator("#tabbar.min").count()){ await p.click("#tabbar .one"); await p.waitForFunction(() => !document.querySelector("#tabbar.min"), null, {timeout: 3000}); await p.waitForTimeout(300); } };
const tab = async t => { await noTip(page); await unfold(page); await page.click('#tabbar [data-tab="' + (t === "recovery" ? "training" : t) + '"]'); await page.waitForTimeout(400); if (t === "recovery" || t === "training"){ const sg = page.locator('.pa-seg [data-tab2="' + t + '"]'); if (await sg.count() && (await sg.getAttribute("aria-selected")) !== "true"){ await sg.click(); await page.waitForTimeout(400); } } };   /* Progress, version A (Dec 22): Recovery | Progress switch at the top of the tab */
const open = async sc => { if (!(await page.$('[data-scr="' + sc + '"]:visible'))) await tab(sc === "fuel" ? "food" : "today");   // Food targets is in Food's Plan ahead
  if (sc === "myw" && !(await page.$('[data-scr="myw"]:visible'))){ await tab("plan"); await page.click('[data-scr="tools"]:visible'); await page.waitForSelector('[data-scr="myw"]:visible'); await page.waitForTimeout(400); }   // Plan > More tools
  await page.click('[data-scr="' + sc + '"]:visible'); await page.waitForSelector(".scrbar", {timeout: 5000}); await page.waitForTimeout(250); };
// Dec 22: Back from a screen that the Profile sheet opened lands on that sheet again, as in Apple's own apps; these checks go on to a tab, so they close it
const noPf = async p => { const x = await p.$('.back:not(.out) .pfs [data-act="close"]'); if (x){ await x.click(); await p.waitForSelector(".pfs", {state: "detached"}); await p.waitForTimeout(200); } };
const back = async () => { await page.click('[data-act="back"]'); await page.waitForTimeout(250); await noPf(page); };
const settings = async () => { if (!(await page.$('[data-act="profile"]:visible'))) await tab("today"); await profile(page); };   // Jan 1: every setting is a row on the Profile page
// Plan v6 (Dec 22): the Plan tab shows one card per day; the day's workouts, Move, Skip, Change workout and Mark as done are in its sheet
const PDS = ".back:not(.out) .sheet.pds";
const closeDay = async () => { if (await page.$(PDS)){ await page.click(PDS + ' [data-act="close"]'); await page.waitForTimeout(450); } };
const openDay = async d => { await closeDay(); await page.locator("#d-" + d).scrollIntoViewIfNeeded(); await page.click("#d-" + d); await page.waitForSelector(PDS); await page.waitForTimeout(200); };
const dayIds = () => page.$$eval("article.pv6-day", es => es.map(e => e.id.slice(2)));
const findDay = async (test, order) => { for (const d of (order === "last" ? (await dayIds()).reverse() : await dayIds())){ await openDay(d); if (await test(d)) return d; } await closeDay(); return null; };
const noOverflow = async () => { const w = await page.evaluate(() => document.documentElement.scrollWidth); if (w > 392) throw new Error("page is " + w + " px wide at 390 (sideways scroll)"); };
const email = "e2e-" + Date.now() + "@example.com", pass = "Nightly-Check-" + Math.random().toString(36).slice(2, 8) + "!";

await check("Site loads", async () => { await page.goto(SITE, {waitUntil: "networkidle"}); await page.waitForSelector(".welcome h1", {timeout: 15000}); await noOverflow(); await shot("01-welcome"); return await page.title(); });
// Build 11 (Option A): the signed-out welcome shows only Get started and "I already have an account"; Get app is in the app's header
await check("Get app (iPhone)", async () => { if (!(await page.locator('[data-act="getapp"]').count())){ await page.click('[data-act="sample"]'); await page.waitForSelector(".dhero"); }
  // since January 1 it opens the App Store on an iPhone, not the Home Screen steps
  const home = page.url(), store = /^https:\/\/apps\.apple\.com\/us\/app\/mileset-training-nutrition\/id6845660114$/; await page.route(/apps\.apple\.com\//, r => r.fulfill({contentType: "text/html", body: "App Store"}));
  await page.click('[data-act="getapp"]'); await page.waitForURL(store, {timeout: 10000}); await page.goto(home, {waitUntil: "networkidle"}); return "opens the App Store"; });
await check("Sample runner", async () => {
  if (!(await page.locator(".dhero").count())){ await page.click('[data-act="sample"]'); await page.waitForSelector(".dhero"); } for (const t of ["plan", "activities", "recovery", "training", "today"]){ await tab(t); await noOverflow(); }
  await page.click('[data-act="profile"]:visible'); await page.click('.pfs [data-act="menu"]'); await page.click('[data-act="authsignup"]'); await page.waitForSelector("#authform");   // logged out, Profile is still the sheet
});
await check("Sign-up needs the 18+ / terms box", async () => { await page.fill("#a-name", "Nightly"); await page.fill("#a-email", email); await page.fill("#a-pass", pass); await page.click('#authform [type="submit"]');
  await page.waitForSelector("#authform .err:not(:empty)", {timeout: 5000}); const t = await page.innerText("#authform .err"); if (!/18/.test(t)) throw new Error(t);
  await page.click('[data-act="doc"][data-k="health"]'); await page.waitForSelector(".sheet.legal"); const h = await page.innerText(".sheet.legal"); await page.click('.sheet [data-act="close"]');
  if (!/not a dietitian/.test(h) || !/866-662-1235/.test(h)) throw new Error("health notice text"); return "blocked until checked · notice opens";
});
await check("Sign up", async () => { await page.fill("#a-name", "Nightly"); await page.fill("#a-email", email); await page.fill("#a-pass", pass); await page.click('[data-act="heardpick"][data-v="other"]'); await page.check("#a-agree"); await page.click('#authform [type="submit"]'); await page.waitForSelector("h2.sec-t >> text=What's your goal?", {timeout: 15000}); });
if (SMOKE) await check("Smoke: AI coach off for the test account (no AI cost)", async () => {
  const r = await page.evaluate(async api => { const t = localStorage.getItem("hp-token"); const x = await fetch(api + "/api/settings", {method: "PUT", headers: {"Content-Type": "application/json", Authorization: "Bearer " + t}, body: JSON.stringify({ai: false})}); await x.text(); return x.status; },
    await page.evaluate(() => { const m = document.documentElement.innerHTML.match(/const API = "([^"]+)"/); return m ? m[1] : ""; }));
  if (r !== 200) throw new Error("settings answered " + r); return "coach off";
});
if (!SMOKE) await check("AI coach: this account says yes (the server asks everyone first since Dec 14)", async () => {
  const r = await page.evaluate(async api => { const t = localStorage.getItem("hp-token"); const x = await fetch(api + "/api/settings", {method: "PUT", headers: {"Content-Type": "application/json", Authorization: "Bearer " + t}, body: JSON.stringify({ai: true})}); await x.text(); return x.status; },
    await page.evaluate(() => { const m = document.documentElement.innerHTML.match(/const API = "([^"]+)"/); return m ? m[1] : ""; }));
  if (r !== 200) throw new Error("settings answered " + r); return "coach on";
});
await check("Build a plan (4 steps)", async () => {
  await page.click('label.opt:has(input[value="half"])');
  const race = new Date(Date.now() + 84 * 864e5).toISOString().slice(0, 10);
  await page.fill("#s-date", race); await page.click("#s-goal"); await page.keyboard.type("14500");
  if (await page.inputValue("#s-goal") !== "1:45:00") throw new Error("goal time didn't format: " + await page.inputValue("#s-goal"));
  await page.click('[data-act="next"]');
  // Dec 10: running goals ask one question per screen (now, peak, race, days, short days, lifting, long run, about you)
  // and end on a plan preview; SMOKE runs against the live site, so the older 4-step setup still walks here too
  await page.fill("#s-weekly", "22"); await page.fill("#s-longest", "8");
  for (let i = 0; i < 14 && !(await page.locator(".dhero").count()); i++){
    if (await page.locator("#s-pr").count() === 0 && await page.locator('input[name="prDist"][value="10k"]:not(:checked)').count()){ await page.click('label.opt:has(input[name="prDist"][value="10k"])'); await page.waitForSelector("#s-pr"); }
    if (await page.locator("#s-pr").count() && !(await page.inputValue("#s-pr"))){ await page.click("#s-pr"); await page.keyboard.type("4830"); }
    await answerTracking(page);
    if (await page.locator("#s-w").count() && !(await page.inputValue("#s-w"))){ await page.fill("#s-ft", "5"); await page.fill("#s-in", "10"); await page.fill("#s-age", "30"); await page.fill("#s-w", "182"); if (await page.locator("#s-gw").count()) await page.fill("#s-gw", "175"); }
    if (await page.locator('section.rsetup[data-rs="preview"]').count()) await shot("01b-plan-preview");
    if (await page.locator('[data-act="next"]').count()) await page.click('[data-act="next"]'); await page.waitForTimeout(400);
  }
  await page.waitForSelector(".dhero", {timeout: 15000}); await noOverflow(); await shot("02-today");
  const t = await page.innerText(".dhero .t6t");
  if (await page.locator('.t6hero [data-scr="session"]').count()){ await open("session"); await page.waitForSelector(".hero .sess-t, .qx-sess > .qx-h"); await noOverflow(); await shot("02b-session"); await back(); }
  return t;
});
await check("First workout: one tap on Today checks it off (then undone)", async () => {
  await tab("today"); if (await page.waitForSelector(".tg .tg-c", {timeout: 4000}).then(() => true, () => false)) await noTip(page);   // the guide for Today opens over the card after a moment
  const btn = page.locator(".dhero :is(.hcheck, .t6dn2)").first();
  if (!(await btn.count())){ if (await page.locator(".t6first").count()) throw new Error("first-workout tip shown without a check-off button"); return "rest day today: no button (correct)"; }
  if (!(await page.locator(".dhero .t6first").count())) throw new Error("new member: first-workout tip missing");
  await shot("02c-first-workout"); await btn.click();
  // Dec 11: on a lift day the big Done asks how it went first; "Did it as planned" saves the plan's lifts and checks it off
  if (await page.locator(".sheet.ldone").count() || await page.waitForSelector(".sheet.ldone", {timeout: 800}).then(() => true, () => false)) await page.click('.sheet.ldone [data-act="liftplan"]');
  await page.waitForSelector(".dhero :is(.hdone, .dwr.t6dn)", {timeout: 5000});
  const msg = await page.innerText(".toast"); if (!/First workout checked off/.test(msg)) throw new Error("toast: " + msg);
  if (await page.locator(".dhero .t6first").count()) throw new Error("tip still shown after the check-off"); await shot("02d-first-done");
  await open("session"); await page.click(':is(.hero, .qx-sess) [data-act="done"]:visible >> nth=0'); await back();   // undo: later checks expect today's workout open
  await page.waitForSelector(".dhero :is(.hcheck, .t6dn2)", {timeout: 5000}); return "tip + one tap + toast, undone";
}, {needs: "Build a plan (4 steps)"});
await check("Tab guides: the first visit to a tab shows one, Skip closes it, two skips end them", async () => {
  const [me] = await Promise.all([page.waitForResponse(r => /\/api\/me$/.test(r.url()) && r.request().method() === "GET" && r.ok()), page.reload({waitUntil: "networkidle"})]);
  if (!((await me.json()).features || {}).tabtips) return "guides are switched off on this server";
  await page.waitForSelector("#tabbar:not([hidden])"); let n = 0; const at = [];
  for (const t of ["today", "plan", "food", "training"]){ await page.click('#tabbar [data-tab="' + t + '"]', {timeout: 6000}).catch(async e => { if (!(await page.locator(".tg .tg-c").count())) throw e; });   // Today's guide can open before the tap lands
    if (!(await page.waitForSelector(".tg .tg-c", {timeout: 4000}).then(() => true, () => false))){ if (n < 2) continue; break; }
    if (!(await page.innerText(".tg .tg-c p")).trim()) throw new Error("the guide on " + t + " has no words");
    at.push(t); await noTip(page); n++; if (n > 2) throw new Error("a guide still showed on " + t + " after two skips"); if (!(await page.isVisible("#tabbar"))) throw new Error("no tab bar after Skip"); }
  if (n !== 2) throw new Error(n + " guides showed after skipping each, expected 2");
  await page.waitForTimeout(800); await tab("today"); return "shown on " + at.join(" and ") + ", skipped, no more after that";
}, {needs: "Build a plan (4 steps)"});
await check("Move a day (calendar picker, preview, saved, put back)", async () => {
  await tab("plan"); await page.waitForSelector("article.pv6-day");
  const from = await findDay(async () => !!(await page.locator(PDS + " .day-h .mvb").count()), "last"); if (!from) throw new Error("no Move button on the plan");
  const label = async d => { await openDay(d); const h = page.locator(PDS + " .sess-t, " + PDS + " .qx-sess > .qx-h"), t = await h.count() ? (await h.first().textContent()).replace(/\s*·\s*/g, "").trim() : "Rest"; await closeDay(); return t; };
  const before = await label(from);
  await openDay(from); await page.locator(PDS + " .day-h .mvb").click(); await page.waitForSelector(".sheet.mvs .mvcal"); await noOverflow(); await shot("02c-move-sheet");
  const to = await page.evaluate(() => { const c = [...document.querySelectorAll('.sheet.mvs .mvd[data-act="mvsel"]')].find(x => document.getElementById("d-" + x.dataset.d)); return c ? c.dataset.d : null; });
  if (!to){ await page.evaluate(() => { const b = document.querySelector(".back"); if (b) b.remove(); }); return "skipped: no open day left this week (last day of the week)"; }
  await page.click('.sheet.mvs .mvd[data-d="' + to + '"]'); await page.waitForSelector(".sheet.mvs .mvpv");
  const pv = await page.innerText(".sheet.mvs .mvpv"); if (!/After the move/i.test(pv)) throw new Error("no preview: " + pv);
  await shot("02c2-move-preview");
  await page.locator('.sheet.mvs .mvpv ~ [data-act="mvpick"]').first().click(); await page.waitForTimeout(700);
  await tab("plan"); const toBefore = (await page.locator("#d-" + to).count()) ? await label(to) : null;
  if (toBefore !== before) throw new Error("day didn't move: " + from + " → " + to + " shows " + toBefore);
  await page.waitForTimeout(600); await page.reload({waitUntil: "networkidle"}); await page.waitForSelector("#tabbar:not([hidden])", {timeout: 15000}); await page.waitForTimeout(300); await tab("plan");
  if (await page.locator("#d-" + to).count() && await label(to) !== before) throw new Error("move wasn't saved to the account");
  await shot("02d-moved");
  await openDay(to); const back = page.locator(PDS + ' .mvb'); if (await back.count()){ await back.click(); await page.waitForSelector(".sheet.mvs"); const pb = page.locator('.sheet.mvs [data-act="mvpick"]:has-text("Put it back")'); if (await pb.count()){ await pb.click(); await page.waitForTimeout(800); } else await page.click('.sheet.mvs [data-act="close"]'); }
  await closeDay(); if (await label(from) !== before) throw new Error("put back didn't restore");
  await tab("today"); return from + " → " + to + " · " + pv.replace(/\n/g, " ").slice(0, 90);
});
await check("Skip a run (Skip next to Move on a run card, stays as skipped, put back)", async () => {
  await tab("plan"); await page.waitForSelector("article.pv6-day");
  const d = await findDay(async d => !!(await page.locator("#d-" + d + " .pv6-gl.c-run").count()) && !!(await page.locator(PDS + " .mvb").count()) && !!(await page.locator(PDS + " .skb").count())); await closeDay();
  if (!d) return "skipped: no future run day with Move and Skip on this plan";
  for (const th of ["dark", "light", "dark"]){   // load each theme the way the app does (stored choice + reload), not by flipping the attribute
    await page.evaluate(t => localStorage.setItem("hy-theme", t), th); await page.reload({waitUntil: "networkidle"}); await page.waitForSelector("#tabbar:not([hidden])", {timeout: 15000}); await tab("plan"); await page.waitForSelector("#d-" + d);
    await page.locator("#d-" + d).scrollIntoViewIfNeeded(); await page.waitForTimeout(400); await page.locator("#d-" + d).screenshot({path: SHOTS + "/run-card-move-skip-" + th + ".png"});
  }
  await openDay(d); await page.locator(PDS + " .skb").click(); await page.waitForTimeout(500);
  const both = page.locator('.back:not(.out) .skp [data-act="skipall"]'); if (await both.count()){ await both.click(); await page.waitForTimeout(500); }   // a day with a run and strength asks which one (Dec 23)
  await openDay(d);
  if (!(await page.locator(PDS + " .sess.skipped").count())) throw new Error("the run isn't shown as skipped");
  if (await page.locator(PDS + " .mvb").count()) throw new Error("a skipped day still offers Move");
  if ((await page.locator(PDS + " [data-act=unskip]").count()) !== 1) throw new Error("a skipped day should show one Put it back");
  await page.locator(PDS + " [data-act=unskip]").first().click(); await page.waitForTimeout(500); await openDay(d);
  if (await page.locator(PDS + " .sess.skipped").count()) throw new Error("put back didn't restore the run");
  await closeDay();
  return d + " skipped and put back";
});
await check("Change a workout (similar option, saved, back to planned)", async () => {
  await tab("plan"); await page.waitForSelector("article.pv6-day");
  const d = await findDay(async () => !!(await page.locator(PDS + ' [data-act="chgopen"]').count())); if (!d) throw new Error("no Change workout button");
  const key = await page.locator(PDS + ' [data-act="chgopen"]').first().getAttribute("data-key");
  const title = async () => { await openDay(d); const t = (await page.locator(PDS + " .sess-t, " + PDS + " .qx-sess > .qx-h").nth(+key.slice(11)).textContent()).replace(/\s*·\s*/g, "").trim(); await closeDay(); return t; };
  const chg = async () => { await openDay(d); await page.click(PDS + ' [data-act="chgopen"][data-key="' + key + '"]'); };
  const before = await title();
  await chg(); await page.waitForSelector(".sheet.chg"); await noOverflow(); await shot("02e-change-sheet");
  const opt = page.locator('.sheet.chg [data-act="chgpick"]').first(); if (!(await opt.count())) throw new Error("no similar options for " + before);
  const pick = (await opt.locator("b").innerText()).trim(); await opt.click(); await page.waitForTimeout(800);
  // the title draws its distance as a grey part ("Long run-walk" + "8 mi"), so " · " isn't in the text
  const pickT = pick.replace(/\s*·\s*/g, "");
  if (await title() !== pickT) throw new Error("title is " + await title() + ", expected " + pickT);
  await page.reload({waitUntil: "networkidle"}); await page.waitForSelector("#tabbar:not([hidden])", {timeout: 15000}); await page.waitForTimeout(300); await tab("plan");
  if (await title() !== pickT) throw new Error("change wasn't saved to the account");
  await openDay(d); if (!/Planned:/.test(await page.innerText(PDS))) throw new Error("no 'Planned:' note");
  await chg(); await page.waitForSelector(".sheet.chg");
  if (!(await page.locator('#chg-res [data-act="chgpick"]').count())) throw new Error("no similar options shown first");
  await page.fill("#chg-q", "bike"); await page.waitForTimeout(200);
  const hits = await page.locator('#chg-res [data-act="chgpick"]').count(); if (!hits) throw new Error("search 'bike' found nothing");
  await page.click('.sheet.chg [data-act="chgtab"][data-k="own"]'); await page.fill("#co-title", "Club track night"); await page.fill("#co-mi", "5"); await page.fill("#co-steps", "Warm up 2 mi\n6 × 400 m hard, 200 m jog\nCool down 1 mi");
  await page.click('[data-act="chgown"]'); await page.waitForTimeout(800); if (await title() !== "Club track night") throw new Error("own workout not set: " + await title());
  await chg(); await page.waitForSelector(".sheet.chg"); await page.click('[data-act="chgreset"]'); await page.waitForTimeout(800);
  if (await title() !== before) throw new Error("reset didn't restore: " + await title());
  await tab("today"); return before + " → " + pick + " → own → back · search 'bike': " + hits;
});
await check("Swap one exercise from its dropdown (saved, then put back)", async () => {
  await tab("plan"); await page.waitForSelector("article.pv6-day");
  let sd = null; for (let k = 0; k < 3 && !(sd = await findDay(async () => !!(await page.locator(PDS + " select[data-exsw]").count()))); k++){ await page.click('.weekhead-card [data-act="wk"][data-dir="1"]'); await page.waitForTimeout(400); }
  const sel = page.locator(PDS + " select[data-exsw]").first(); if (!sd || !(await sel.count())) throw new Error("no swap dropdown on any strength exercise");
  const key = await sel.getAttribute("data-exsw"), i = await sel.getAttribute("data-i");
  const li = () => page.locator('select[data-exsw="' + key + '"][data-i="' + i + '"]').locator("xpath=ancestor::li[1]");
  const before = (await li().innerText()).split("\n")[0];
  const pick = await sel.evaluate(s => [...s.options].find(o => o.value && o.value !== "__other" && !o.disabled).value);
  await sel.selectOption(pick); await page.waitForTimeout(800); await openDay(sd); await shot("02h-exercise-swap");
  const after = await li().innerText(); if (!after.startsWith(pick) || !/instead of/.test(after)) throw new Error("swap not shown: " + after.replace(/\n/g, " | "));
  await page.reload({waitUntil: "networkidle"}); await page.waitForSelector("#tabbar:not([hidden])", {timeout: 15000}); await page.waitForTimeout(300); await tab("plan");
  for (let k = 0; k < 3 && !(await page.locator("#d-" + sd).count()); k++){ await page.click('.weekhead-card [data-act="wk"][data-dir="1"]'); await page.waitForTimeout(400); }
  await openDay(sd); if (!(await li().innerText()).startsWith(pick)) throw new Error("swap wasn't saved");
  const planned = await page.locator('select[data-exsw="' + key + '"][data-i="' + i + '"]').evaluate(s => [...s.options].find(o => / \(planned\)$/.test(o.text)).value);
  await page.locator('select[data-exsw="' + key + '"][data-i="' + i + '"]').selectOption(planned); await page.waitForTimeout(800); await openDay(sd);
  if (!(await li().innerText()).startsWith(before.replace(/\s+\d+\s*[×x].*$/, "")) || /instead of/.test(await li().innerText())) throw new Error("put back didn't restore");
  await closeDay(); await tab("today"); return before + " → " + pick + " → back";
});
await check("Missed workout moves forward, custom workouts follow their day (plan logic)", async () => {
  const r = await page.evaluate(() => { const p = {goal: "half", raceDate: "2027-02-07", goalSec: 6300, weekly: 22, longest: 8, days: [0, 2, 4, 6], longDay: 6, lifts: 2, start: "2026-11-09", prDist: "10k", prSec: 2910};
    const pl = HP.buildPlan(p, "2026-11-14"), sun = pl.weeks[0].days[6], mon = pl.weeks[1].days[0], wed = pl.weeks[0].days[2];
    const x = HP.buildPlan({...p, swaps: [[sun.date, mon.date]]}, "2026-11-14"), alt = HP.alternatives(pl, wed.sessions[0])[0];
    const y = HP.buildPlan({...p, custom: {[wed.sessions[0].o]: alt}, swaps: [[wed.date, pl.weeks[0].days[4].date]]}, "2026-11-14");
    const bad = HP.buildPlan({...p, custom: {[wed.sessions[0].o]: {type: "easy", title: "", steps: []}}}, "2026-11-14");
    return {cross: x.weeks[1].days[0].sessions[0].title === sun.sessions[0].title && x.weeks[0].miles + x.weeks[1].miles === pl.weeks[0].miles + pl.weeks[1].miles,
      follows: y.weeks[0].days[4].sessions[0].title === alt.title, ignored: bad.weeks[0].days[2].sessions[0].title === wed.sessions[0].title,
      ex: HP.exAlts("Back squat").list.includes("Goblet squat"), lib: HP.library(pl).length > 30}; });
  if (Object.values(r).some(v => !v)) throw new Error(JSON.stringify(r)); return JSON.stringify(r);
});
await check("Log weights and reps, see strength progress", async () => {
  await tab("plan"); await page.waitForSelector("article.pv6-day");
  if (!(await findDay(async () => !!(await page.locator(PDS + ' [data-act="lopen"]').count())))) return "no strength session on or before today this week (skipped)";
  const lo = page.locator(PDS + ' [data-act="lopen"]').first();
  await lo.click(); await page.waitForSelector(".liftlog #lr-0"); await noOverflow(); await shot("02f-liftlog");
  const ex = (await page.locator(".liftlog .lrow b").first().innerText()).trim();
  await page.fill("#lw-0", "100"); await page.fill("#lr-0", "8"); await page.click('[data-act="lsave"]'); await page.waitForTimeout(800);
  await page.reload({waitUntil: "networkidle"}); await page.waitForSelector("#tabbar:not([hidden])", {timeout: 15000}); await page.waitForTimeout(300);
  await tab("training"); await page.waitForSelector('[data-scr="t-strength"]:visible', {timeout: 5000});
  await open("t-strength"); const t = await page.innerText("#app"); await shot("02g-strength");
  if (!t.includes(ex) || !/100 lb × 8/.test(t)) throw new Error("progress card: " + t.replace(/\n/g, " ").slice(0, 160));
  await tab("today"); return ex + " 100 lb × 8 saved and shown";
});
await check("My workouts: build a shoulder day, log it, it's kept, progress shows, edit and delete", async () => {
  // a member's idea (Nov 18): your own workouts + progressive overload, week to week
  await tab("plan"); await open("myw"); await page.waitForSelector('[data-act="mywnew"]'); await noOverflow();
  await page.click('[data-act="mywnew"]'); await page.waitForSelector(".sheet.myws #myw-name");
  await page.click('[data-act="mywsave"]'); if (!/name/i.test(await page.innerText(".sheet.myws .err"))) throw new Error("saving without a name wasn't stopped");
  await page.fill("#myw-name", "Shoulder day"); await page.fill("#myw-n-0", "Overhead press"); await page.fill("#myw-s-0", "4"); await page.fill("#myw-r-0", "8");
  await page.fill("#myw-n-1", "Lateral raise"); await page.fill("#myw-r-1", "12"); await page.fill("#myw-n-2", "overhead press");   // a duplicate is dropped
  await noOverflow(); await shot("02h-myw-edit");
  await page.click('[data-act="mywsave"]'); await page.waitForSelector(".mywdo #mw-w-0");
  if (await page.locator(".mywdo .lrow").count() !== 2) throw new Error("expected 2 exercises (duplicate dropped), got " + await page.locator(".mywdo .lrow").count());
  await page.fill("#mw-w-0", "95"); await page.fill("#mw-r-0", "8"); await page.fill("#mw-r-1", "12"); await page.click('[data-act="mywlog"]'); await page.waitForTimeout(900);
  await page.reload({waitUntil: "networkidle"}); await page.waitForSelector("#tabbar:not([hidden])", {timeout: 15000}); await page.waitForTimeout(300);
  await tab("plan"); await open("myw"); await page.waitForSelector(".mywc"); if (!/Shoulder day/.test(await page.innerText(".mywl"))) throw new Error("the workout wasn't kept after a reload");
  await page.click(".mywc"); await page.waitForSelector(".mywp"); await noOverflow(); await shot("02i-myw-do");
  const prog = await page.innerText(".mywp >> nth=0"); if (!/95 lb × 8/.test(prog)) throw new Error("progress didn't show the logged set: " + prog.replace(/\n/g, " "));
  await tab("training"); const spc = page.locator('[data-scr="t-strength"]:visible');
  if (!(await spc.count())) throw new Error("no Strength progress card on " + (await page.evaluate(() => { const v = [...document.querySelectorAll(".view")].filter(e => e.offsetParent).sort((a, b) => b.innerText.length - a.innerText.length)[0]; return (location.hash + " " + (v ? v.innerText : "")).replace(/\s+/g, " ").slice(0, 200); })));
  await open("t-strength"); const sp = await page.innerText("#app"); if (!/Overhead press/.test(sp)) throw new Error("Strength progress doesn't include it"); await back();
  await tab("plan"); if (!(await page.$('[data-act="mywedit"]:visible'))){ await open("myw"); await page.click(".mywc"); }   // Plan keeps the workout you had open (Nov 20 tab memory)
  await page.click('[data-act="mywedit"]'); await page.waitForSelector(".sheet.myws");
  await page.click('[data-act="mywdel"]'); await page.waitForSelector(".sheet.myws", {state: "detached"});   // one tap since Dec 5, with Undo in the toast
  if (!(await page.locator(".toast .toast-undo").count())) throw new Error("deleting didn't offer Undo"); await page.waitForTimeout(600);
  if (await page.locator(".mywc").count()) throw new Error("the workout wasn't deleted");
  await tab("today"); return "built, logged 95 lb × 8, kept after reload, in Strength progress, deleted";
});
await check("Move check flags hard back-to-back days (plan logic)", async () => {
  const r = await page.evaluate(() => { const p = {goal: "half", raceDate: "2027-02-07", goalSec: 6300, weekly: 22, longest: 8, days: [0, 1, 3, 4, 5], longDay: 5, lifts: 3, start: "2026-11-09", prDist: "10k", prSec: 2910, age: 30, weight: 182};
    const pl = HP.buildPlan(p, "2026-11-14"), w = pl.weeks[1].days, wk = pl.weeks[1].miles, sw = HP.buildPlan({...p, swaps: [[w[1].date, w[2].date]]}, "2026-11-14");
    return {legs: HP.swapCheck(pl, w[2].date, w[4].date), same: sw.weeks[1].miles === wk, moved: sw.weeks[1].days[2].sessions.some(s => s.type === "workout"), bad: HP.buildPlan({...p, swaps: [[w[1].date, pl.weeks[3].days[1].date]]}, "2026-11-14").weeks[1].days[1].sessions.some(s => s.type === "workout")}; });
  if (!r.same || !r.moved || !r.bad || !r.legs.some(x => /Leg day the day before your long run/.test(x))) throw new Error(JSON.stringify(r));
  return "week miles unchanged · swaps over a week apart ignored · leg-day warning";
});
await check("Morning check-in + AI coach note", async () => {
  if (!(await page.locator('[data-act="cisave"]').count())){ await tab("today"); await page.click('[data-act="ringsci"]:visible'); await page.waitForSelector('[data-act="cisave"]', {timeout: 5000}); }   // after noon the check-in is hidden unless opened
  for (const [k, v] of [["sleep_h", "6"], ["sleep_q", "3"], ["soreness", "3"], ["energy", "3"], ["stress", "3"]]) await page.click('[data-act="ciset"][data-k="' + k + '"][data-v="' + v + '"]');
  await page.click('[data-act="cisave"]'); await page.waitForSelector(".ci-row", {timeout: 30000});
  const score = await page.innerText(".ci-row > b");
  if (FAST) return "readiness " + score;
  await page.waitForSelector(".ci-done .coach", {timeout: 30000});
  return "readiness " + score + " · " + (await page.innerText(".ci-done .coach b"));
});
await check("Watch connected: readiness and sleep replace the morning survey, and there is no way into the survey", async () => {
  // Pretend a watch sent last night's numbers (only the app's view changes). Matthew, Nov 16: "whoever has a watch connected, there should be no survey".
  const today = await page.evaluate(() => HP.isoLocal(new Date()));
  let coachOn = false, saved = false;   // coach off / on; with and without a check-in already saved today
  const fake = async route => { const r = await route.fetch(); const j = await r.json(); j.features = {...(j.features || {}), ask: coachOn};
    j.checkins = (j.checkins || []).filter(c => c.date !== today).concat(saved ? [{date: today, sleep_h: 6, sleep_q: 3, soreness: 3, energy: 3, stress: 3}] : []);
    j.health = [1, 2, 3, 4, 5].map(i => ({date: HPaddDays(today, -i), sleep_h: 7.4, sleep_score: 80, hrv: 60, rhr: 50, source: "garmin"})).concat([{date: today, sleep_h: 7.2, sleep_score: 82, hrv: 61, rhr: 49, source: "garmin"}]);
    await route.fulfill({response: r, json: j}); };
  const HPaddDays = (d, n) => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
  const SURVEY = '.card.ci .ciq, [data-act="ciopen"], [data-act="ciedit"], [data-act="gotoday"], [data-act="cisave"]';
  const noSurvey = async where => { const n = await page.locator(SURVEY).count(); if (n) throw new Error("a way into the survey shows " + where + " with a watch connected (" + n + ")"); };
  // Jan 1: Today's Recovery tile opens the Recovery page, where the watch's numbers are rows
  const REC = "#app .pane:not(.off)";
  const load = async () => { await page.reload({waitUntil: "networkidle"}); await page.waitForSelector("#tabbar"); await tab("today"); await noSurvey("on Today"); await page.click('[data-act="gotab"][data-tab="recovery"]:visible'); await page.waitForSelector(".pa-rec .pa-ring >> visible=true"); await page.waitForTimeout(400); return (await page.innerText(REC)).replace(/\s+/g, " "); };
  const numbers = (t, when) => { if (!/Garmin/.test(t) || /device-sourced/.test(t) || !/Sleep score 7h 12m 82|82/.test(t) || !/7h 12m|7\.2 ?h/.test(t) || !/HRV.*\b61\b/.test(t) || !/Resting HR.*\b49\b/.test(t)) throw new Error("the watch's numbers are wrong on Recovery" + when + ": " + t.slice(0, 260)); };
  await page.route("**/api/me", fake);
  try {
    numbers(await load(), ""); await noSurvey("on Recovery"); await noOverflow();
    // a check-in saved earlier today (before this change) must not bring the survey or its Edit link back
    saved = true; const t2 = await load(); if (!/Garmin/.test(t2) || !/HRV.*\b61\b/.test(t2)) throw new Error("with a check-in saved today the watch's numbers are gone: " + t2.slice(0, 200)); await noSurvey("on Recovery (check-in already saved)");
    // with the coach on: how you feel is typed to the coach, from Recovery and from the + button
    saved = false; coachOn = true; await load(); await noSurvey("on Recovery (coach on)");
    const asks = async where => { await page.waitForSelector(".sheet.asks #ask-q"); const ph = await page.getAttribute("#ask-q", "placeholder"); if (!/how do you feel/i.test(ph || "")) throw new Error("the coach did not open asking how you feel from " + where + ": " + ph);
      await page.click('.sheet.asks [data-act="askclose"]'); await page.waitForSelector(".sheet.asks", {state: "detached"}); };
    await page.click('#app [data-act="askfeel"]:visible'); await asks("Recovery");
    await tab("today"); await page.click(".nv-add"); await page.click('[data-nx="feel"]'); await page.waitForSelector(".back:not(.out) .sheet >> text=/feeling/i"); await noSurvey("after + > How you feel");   // its own short sheet, not the survey
    await page.keyboard.press("Escape"); await page.waitForSelector(".back", {state: "detached"}); await tab("recovery");
    if (!(await page.locator('#app [data-act="askfeel"]').count())) throw new Error("Recovery has no 'Tell your coach how you feel' link with the coach on");
  } finally {
    await page.unroute("**/api/me", fake); await page.reload({waitUntil: "networkidle"}); await page.waitForSelector("#tabbar");
  }
}, {needs: "Morning check-in + AI coach note"});
await check("Accessibility: zoom allowed, no button inside a button on Today, day headers readable on Plan", async () => {
  await tab("today"); await page.waitForSelector(".dhero");
  const vp = await page.getAttribute('meta[name="viewport"]', "content");
  if (/user-scalable\s*=\s*no|maximum-scale\s*=\s*1(\D|$)/.test(vp)) throw new Error("the page still switches zoom off: " + vp);
  const nested = await page.evaluate(() => [...document.querySelectorAll('#app [role="button"], #app button, body [role="button"], body button')].filter(el => el.querySelector('button, [role="button"], a[href]')).map(el => el.className).slice(0, 5));
  if (nested.length) throw new Error("a button holds another button: " + nested.join(" | "));
  if (await page.locator(".dhero :is(.hcheck, .t6dn2)").count() && !(await page.locator(".t6hero :is(button.t6det, button.t6hd)").count())) throw new Error("the workout card lost its way to open the session by keyboard");
  await tab("plan"); await page.waitForSelector("article.pv6-day");
  await findDay(async () => !!(await page.locator(PDS + " .day-h .mvb").count()));   // the day sheet holds the day title and Move
  const low = await page.evaluate(() => {
    const lum = c => { const [r, g, b] = c.match(/[\d.]+/g).slice(0, 3).map(v => { v = v / 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }); return .2126 * r + .7152 * g + .0722 * b; };
    const probe = document.createElement("canvas").getContext("2d");
    const rgb = c => { probe.fillStyle = "#000"; probe.fillStyle = c; probe.clearRect(0, 0, 1, 1); probe.fillRect(0, 0, 1, 1); const d = probe.getImageData(0, 0, 1, 1).data; return "rgb(" + d[0] + "," + d[1] + "," + d[2] + ")"; };
    // a see-through header shows the page behind it: use the first ancestor with a colour of its own (Dec 5 redesign: day headers have none)
    const bgOf = el => { for (let e = el; e; e = e.parentElement){ const c = getComputedStyle(e).backgroundColor; if (!/rgba\(.*,\s*0\)$|transparent/.test(c)) return c; } return getComputedStyle(document.body).backgroundColor || "#000"; };
    return [...document.querySelectorAll(".day-h .mvb, .day-h b, .pv6-dt, .pv6-dl")].map(b => { const fg = lum(rgb(getComputedStyle(b).color)), bg = lum(rgb(bgOf(b.closest(".day-h")))); return Math.round((Math.max(fg, bg) + .05) / (Math.min(fg, bg) + .05) * 100) / 100; }).filter(x => x < 4.5);
  });
  await closeDay(); if (low.length) throw new Error("a day title or Move button is hard to read in " + low.length + " place(s): " + low.join(", ") + ":1");
  await tab("today");
}, {needs: "Build a plan (4 steps)"});
await check("A crafted #move link can't switch a signed-in member into another account", async () => {
  const mine = await page.evaluate(() => localStorage.getItem("hp-token"));
  if (!/^[a-f0-9]{64}$/.test(mine || "")) throw new Error("no login to protect");
  await page.goto(SITE + "#move=" + "ab".repeat(32)); await page.reload({waitUntil: "networkidle"}); await page.waitForSelector("#tabbar");
  const after = await page.evaluate(() => localStorage.getItem("hp-token"));
  if (after !== mine) throw new Error("the link replaced the member's login");
  if (/move=/.test(page.url())) throw new Error("the token stayed in the address bar");
}, {needs: "Sign up"});
const toWeather = async () => { await settings(); await page.click('[data-scr="set-train"]:visible'); await page.waitForTimeout(400); await page.click('[data-scr="set-run"]:visible'); await page.waitForTimeout(400); await page.click('[data-act="wxset"]:visible');   // Profile > Coaching and training > Running
  await page.waitForSelector("#wx-city, .wx-t, .scrbar >> text=Weather"); await page.waitForTimeout(300); };
if (!FAST) await check("Weather + best time to run", async () => {
  await toWeather();
  try {
    const before = outsideTrouble.length;
    await page.fill("#wx-city", "Vero Beach"); await page.click('[data-act="wxcity"]');
    try { await page.waitForSelector(".wx-t, .card:has-text('taking a short break')", {timeout: 20000}); }
    catch(e){   // excused only when the outside weather service itself failed or is still hanging; a broken screen still fails
      const why = outsideTrouble.slice(before).concat([...outsideInFlight].map(u => new URL(u).host + " still waiting after 20s"));
      if (why.length) throw Object.assign(new Error("not run: weather service didn't answer (" + why.join(", ") + ")"), {outside: true});
      throw e;
    }
    if (!(await page.$(".wx-t"))) throw Object.assign(new Error("not run: this server has no Apple Weather key, so the weather is hidden"), {outside: true});
    if (!(await page.$('.wxcr a[href*="data-source-attribution"]'))) throw new Error("the forecast shows without Apple's credit");
    const best = await page.$(".wx-best"); return (await page.innerText(".wx-t")) + " in " + (await page.innerText(".wx-c span")) + (best ? " · " + (await best.innerText()).replace(/\n/g, " ") : "");
  } finally { while (await page.$('[data-act="back"]:visible')) await back(); }   // the weather service being slow mustn't fail every check after this one
});
await check("Today shows the weather and the best time to run", async () => {
  // A made-up forecast stands in for the weather service: 64° and clear now, coolest tomorrow 6 to 9 AM.
  const today = await page.evaluate(() => HP.isoLocal(new Date())), tomorrow = await page.evaluate(d => HP.addDays(d, 1), today);
  const time = [], temp = [];
  for (const d of [today, tomorrow]) for (let h = 0; h < 24; h++){ time.push(d + "T" + String(h).padStart(2, "0") + ":00"); temp.push(d === tomorrow && h >= 6 && h <= 8 ? 55 : 75); }
  const geo = route => route.fulfill({json: {place: {lat: 27.64, lon: -80.4, place: "Testville, Florida"}}});
  const fc = route => route.fulfill({json: wxShape({current: {temperature_2m: 64, apparent_temperature: 64, dew_point_2m: 50, weather_code: 0}, daily: {temperature_2m_min: [55], temperature_2m_max: [75]},
    hourly: {time, temperature_2m: temp, apparent_temperature: temp, dew_point_2m: time.map(() => 50), precipitation_probability: time.map(() => 0), weather_code: time.map(() => 0)}})});
  await page.route("**/api/places?**", geo); await page.route("**/api/weather?**", fc);
  try {
    await tab("today"); if (await page.locator('.tl[data-scr="weather"]').count()) throw new Error("the old Weather tile is still on Today too");
    // Jan 1: without a city Today has no weather line; the city is asked once as a card, and Coaching and training always has it
    if (await page.locator('.t6wx.t6wxa:visible').count()) throw new Error("Today still asks for a city in the weather line");
    await toWeather();
    if (!(await page.$("#wx-city"))) await page.click('[data-act="wxchange"]');
    await page.fill("#wx-city", "Testville"); await page.click('[data-act="wxcity"]'); await page.waitForSelector(".wx-t", {timeout: 10000});
    await toTop(); await tab("today"); const LN = ":is(.t6wx:not(.t6wxa), .dwl)"; await page.waitForSelector(LN);   // .dwl: the one line under the week row, which carries the weather until something else matters more
    const t = (await page.innerText(LN + " >> visible=true")).replace(/\s+/g, " ");
    if (await page.locator(".dwl:visible").count() && !/°/.test(t)){ if (!/^(Rest day|All done|.{2,40} (done\.|at \d)|Carb snack)/i.test(t)) throw new Error("the day's line is wrong: " + t); return "the day's line says: " + t; }   // rest day, done for the day, or a start time: tests/week_row.mjs has the weather in it
    if (!/64°/.test(t) || !/clear/i.test(t) || !/best tomorrow 6–9 AM/i.test(t)) throw new Error("weather line wrong: " + t);
    await noOverflow(); await shot("03-today-weather");
    await page.reload({waitUntil: "networkidle"}); await page.waitForSelector(LN, {timeout: 8000});   // a saved forecast shows straight away after reopening
    return t;
  } finally { await page.unroute("**/api/places?**", geo); await page.unroute("**/api/weather?**", fc); while (await page.$('[data-act="back"]')) await back(); }
}, {needs: "Build a plan (4 steps)"});
await check("Ask bar: shows only when the server says so; ask, confirm a move, put it back", async () => {
  await tab("today"); await page.waitForSelector(".dhero");
  // released Nov 17: the bar shows exactly when /api/me says features.ask (coach set up, feature not held in preview)
  const [meResp] = await Promise.all([page.waitForResponse(r => /\/api\/me$/.test(r.url()) && r.request().method() === "GET" && r.ok(), {timeout: 20000}).catch(() => null), page.reload({waitUntil: "networkidle"})]);
  await page.waitForSelector("#tabbar:not([hidden])", {timeout: 15000}); await tab("today"); await page.waitForSelector(".dhero");
  const meJson = meResp ? await meResp.json().catch(() => null) : null, says = meJson ? !!(meJson.features && meJson.features.ask) : null;
  const shown = await page.locator("#askbar").isVisible();
  if (says !== null && shown !== says) throw new Error("the server says the ask bar is " + (says ? "on" : "off") + " for this account but the app " + (shown ? "shows" : "hides") + " it");
  // Switch the preview on for this account in the app's view only, with a stand-in coach (no AI call, nothing leaves the test).
  // wait for the week, not for a Move button: on the last day of the week (Sunday) this week has no day left to move,
  // so ".day-h .mvb" never appears until next week is opened below (every PR's checks failed on Sunday UTC, Nov 22).
  await tab("plan"); await page.waitForSelector("article.pv6-day");
  // a future day with a workout whose next day is a valid target (a rest day can carry a Move button too, and the coach's
  // Move is only offered for a day that has sessions: picking the first future day failed on days the plan rests, Nov 18).
  // Look at this week AND next week: late in the week the days left can all be rest days, or the next day is the following
  // Monday, which isn't on screen (failed on a Friday, Nov 20). The app checks the move against the plan, not the screen.
  // Plan v6: a day card is rest when it has the rest class; Move is offered on any day that isn't past (moveBtn), and a race day's card names the race
  const seen = {}, look = () => page.evaluate(() => [...document.querySelectorAll("article.pv6-day")].map(el => ({date: el.id.slice(2), rest: el.classList.contains("rest"), race: /\brace\b/i.test(el.querySelector(".pv6-dd") ? el.querySelector(".pv6-dd").textContent : ""), mv: el.id.slice(2) > HP.isoLocal(new Date())})));
  for (const x of await look()) seen[x.date] = x;
  const nextWk = page.locator('.weekhead-card [data-act="wk"][data-dir="1"]');
  if (await nextWk.count() && await nextWk.isEnabled()){ await nextWk.click();
    // wait for next week's days to be there, not a fixed time: on a Sunday every day left is in next week, and a busy test machine took longer than 300 ms (Dec 27)
    await page.waitForFunction(last => [...document.querySelectorAll("article.pv6-day")].some(el => el.id.slice(2) > last), Object.keys(seen).sort().pop() || "", {timeout: 10000}).catch(() => {});
    await page.waitForTimeout(300); for (const x of await look()) seen[x.date] = x; }
  const today = await page.evaluate(() => HP.isoLocal(new Date()));
  let pick = null;
  for (const d of Object.keys(seen).sort()){ if (d <= today) continue;
    const t = await page.evaluate(x => HP.addDays(x, 1), d), A = seen[d], B = seen[t];
    if (A.mv && !A.rest && B && !B.race){ pick = [d, t]; break; } }
  if (!pick) throw new Error("no future workout day to move in the test plan");
  const [from, to] = pick, asked = [];
  const me = async route => { const r = await route.fetch(); const j = await r.json(); j.features = {...(j.features || {}), ask: true}; await route.fulfill({response: r, json: j}); };
  const coach = async route => { const b = route.request().postDataJSON(); asked.push(b);
    await route.fulfill({json: {answer: "Done thinking: moving it a day keeps your long run fresh.", garmin: asked.length === 1, actions: [{type: "move", from, to}, {type: "open", screen: "fuel"}]}}); };
  await page.route("**/api/me", me); await page.route("**/api/ask", coach);
  try {
    await page.reload({waitUntil: "networkidle"}); await page.waitForSelector("#tabbar"); await tab("today");
    await page.waitForSelector("#askbar:visible");
    const gap = await page.evaluate(() => { const a = document.querySelector("#askbar").getBoundingClientRect(), t = (document.querySelector("#tabbar .tb-today") || document.querySelector("#tabbar")).getBoundingClientRect(); return Math.round(t.top - a.bottom); });
    if (gap < 2) throw new Error("the ask bar overlaps the tab bar (gap " + gap + "px)");
    await noOverflow(); await shot("03-ask-bar", true);
    await page.click("#askbar"); await page.waitForSelector(".sheet.asks #ask-q");
    { const st = await page.locator('.ck-q [data-act="askchip"]').allInnerTexts(); if (st.length < 3 || !st.includes("Sort out my food")) throw new Error("the coach page's starter questions are missing: " + st.join(" | ")); }
    await page.fill("#ask-q", "Can you move that workout a day later?"); await page.press("#ask-q", "Enter");
    await page.waitForSelector(".ask-acts .btn");
    if (asked[0].q !== "Can you move that workout a day later?") throw new Error("the question sent was: " + JSON.stringify(asked[0]));
    // Garmin attribution: an answer the server marks as built with Garmin data shows Garmin's line right under it
    if ((await page.locator(".sheet.asks .gsrc").count()) !== 1 || (await page.innerText(".sheet.asks .gsrc")).trim() !== "Uses Garmin data") throw new Error("the Garmin attribution line is missing or worded differently under a Garmin-based answer");
    const labels = await page.locator(".ask-acts .btn").allInnerTexts();
    if (labels.length !== 2 || !/^Move /.test(labels[0]) || !/^Open Food targets$/.test(labels[1])) throw new Error("action buttons: " + labels.join(" | "));
    // the Coach sheet is solid once it has risen out of the coach bar: only its backdrop dims, so the page behind can't show through the messages
    await page.waitForFunction(() => !document.querySelector(".back.askback.ck-mv"), null, {timeout: 5000});
    { const op = await page.evaluate(() => { const b = document.querySelector(".back.askback"), sh = b && b.querySelector(".sheet.asks"); return b && sh ? [getComputedStyle(b).opacity, getComputedStyle(sh).opacity, getComputedStyle(sh).backgroundColor] : null; });
      if (!op || op[0] !== "1" || op[1] !== "1" || /rgba\(.*,\s*0(\.\d+)?\)$/.test(op[2])) throw new Error("the Coach sheet is see-through: " + JSON.stringify(op)); }
    await page.waitForTimeout(300);   // let the backdrop's dim finish so the shot shows the settled sheet
    await shot("03-ask-sheet", true);
    // the sheet follows the visible area: on a phone the keyboard shrinks it, and the input must stay above it
    { const vp = page.viewportSize(); await page.setViewportSize({width: vp.width, height: Math.round(vp.height * 0.55)}); await page.waitForTimeout(500);
      const fit = await page.evaluate(() => { const b = document.querySelector(".back"), f = document.querySelector("#askform"), vv = window.visualViewport; return {bh: Math.round(b.getBoundingClientRect().height), vh: Math.round(vv.height), fb: Math.round(f.getBoundingClientRect().bottom)}; });
      await page.setViewportSize(vp); await page.waitForTimeout(200);
      if (Math.abs(fit.bh - fit.vh) > 2 || fit.fb > fit.vh) throw new Error("the coach sheet does not fit above the keyboard: " + JSON.stringify(fit)); }
    await page.click(".ask-acts .btn >> nth=0"); await page.waitForSelector(".toast");
    const t1 = await page.innerText(".toast"); if (!/swapped|moved/i.test(t1)) throw new Error("after the move button: " + t1);
    if (!(await page.waitForSelector(".sheet.asks", {state: "detached", timeout: 3000}).then(() => true, () => false))) throw new Error("the coach page stayed open after the move");
    // ask again: the thread is still there, and the same move now puts the days back
    await page.click("#askbar"); await page.waitForSelector(".sheet.asks .ask-m.u");
    if (!/✓/.test(await page.innerText(".ask-acts"))) throw new Error("the finished change is not marked as done");
    await page.fill("#ask-q", "Put it back please"); await page.press("#ask-q", "Enter");
    await page.waitForFunction(() => document.querySelectorAll(".ask-acts").length === 2);
    if (!asked[1].history || asked[1].history.length < 2) throw new Error("the follow-up went without the earlier messages");
    await page.click(".ask-acts >> nth=1 >> .btn >> nth=0"); await page.waitForFunction(() => /Put back/.test((document.querySelector(".toast") || {}).textContent || ""));
    // a screen button opens that screen
    await page.click("#askbar"); await page.waitForSelector(".sheet.asks"); await page.click('.ask-acts >> nth=1 >> .btn >> text=Open Food targets'); await page.waitForSelector(".scrbar");
    if (await page.locator("#askbar").isVisible()) throw new Error("the ask bar shows on top of a detail screen");
    await back();
    return labels[0];
  } finally {
    await page.unroute("**/api/me", me); await page.unroute("**/api/ask", coach); await page.reload({waitUntil: "networkidle"}); await page.waitForSelector("#tabbar");
  }
}, {needs: "Build a plan (4 steps)"});
await check("Recovery with a watch: ring, plain sentence, 3 numbers vs normal, a page each", async () => {
  const today = await page.evaluate(() => HP.isoLocal(new Date()));
  const HPaddDays = (d, n) => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
  const me = async route => { const r = await route.fetch(); const j = await r.json(); j.features = {...(j.features || {}), ask: true, ready2: true}; j.ai = {on: true, asked: true, needs: false, available: true}; j.coach = true;
    j.checkins = (j.checkins || []).filter(c => c.date !== today);
    j.health = [1, 2, 3, 4, 5].map(i => ({date: HPaddDays(today, -i), sleep_h: 7.4, sleep_score: 80, hrv: 55, rhr: 52, source: "garmin"})).concat([{date: today, sleep_h: 8.9, sleep_score: 88, hrv: 64, rhr: 48, source: "garmin"}]);
    await route.fulfill({response: r, json: j}); };
  await page.route("**/api/me", me);
  try {
    await page.reload({waitUntil: "networkidle"}); await page.waitForSelector("#tabbar"); await tab("today");
    const tile = (await page.innerText('[data-act="gotab"][data-tab="recovery"]:visible')).replace(/\s+/g, " "); if (!/\d/.test(tile)) throw new Error("Today's Recovery tile has no score: " + tile);
    await page.click('[data-act="gotab"][data-tab="recovery"]:visible'); await page.waitForSelector(".pa-rec .pa-ring >> visible=true"); await page.waitForTimeout(400);
    const t = (await page.innerText("#app .pane:not(.off)")).replace(/\s+/g, " ");
    if (!/Ready to train|Train as planned/.test(t) || !/8h 54m|8\.9 h/.test(t) || !/HRV.*\b64\b/.test(t) || !/Resting HR.*\b48\b/.test(t) || !/Garmin/.test(t) || /device-sourced/.test(t)) throw new Error("Recovery page text: " + t.slice(0, 360));
    const h = await page.evaluate(() => { const e = [...document.querySelectorAll(".pa-rec")].find(x => x.offsetParent); return Math.round(e.getBoundingClientRect().height); });
    if (h > 400) throw new Error("the recovery ring takes " + h + "px");
    await noOverflow(); await shot("03d-readiness-v2", true);
    // the coach sheet follows the visible area (the keyboard shrinks it on a phone)
    await page.click('#app [data-act="askfeel"]:visible'); await page.waitForSelector(".sheet.asks #ask-q");
    const vp = page.viewportSize(); await page.setViewportSize({width: vp.width, height: Math.round(vp.height * 0.55)}); await page.waitForTimeout(500);
    const fit = await page.evaluate(() => { const b = document.querySelector(".back"), f = document.querySelector("#askform"); const vv = window.visualViewport; return {bh: Math.round(b.getBoundingClientRect().height), vh: Math.round(vv.height), fb: Math.round(f.getBoundingClientRect().bottom)}; });
    await page.setViewportSize(vp);
    if (Math.abs(fit.bh - fit.vh) > 2 || fit.fb > fit.vh) throw new Error("the coach sheet does not fit the visible area: " + JSON.stringify(fit));
    await page.click('.sheet.asks [data-act="askclose"]'); await page.waitForSelector(".sheet.asks", {state: "detached"});
    // Jan 1: Sleep, HRV and Resting HR open a page each, and Back returns to Recovery
    for (const [k, name] of [["hrv", "HRV"], ["rhr", "Resting HR|Resting heart rate"], ["sleep", "Sleep"]]){
      await page.click('[data-act="pachart"][data-k="' + k + '"]:visible'); await page.waitForSelector(".scrbar h1"); await page.waitForTimeout(400);
      const h1 = await page.innerText(".scrbar h1 >> visible=true"); if (!new RegExp(name, "i").test(h1)) throw new Error("tapping " + name + " opened " + h1);
      await noOverflow(); await back(); await page.waitForSelector(".pa-rec .pa-ring >> visible=true"); await page.waitForTimeout(300);
    }
    await tab("today");
    return tile + " · sheet fits a " + fit.vh + "px visible area · Sleep, HRV, Resting HR open their pages";
  } finally { await page.unroute("**/api/me", me); await page.reload({waitUntil: "networkidle"}); await page.waitForSelector("#tabbar"); }
});
await check("AI coach consent: a Garmin member is asked once; yes turns the coach on, the Settings switch turns it off", async () => {
  // Only the app's view changes: /api/me says "Garmin linked, never asked", and the save goes to a stand-in that answers the way the API does.
  let st = {on: false, asked: false, needs: true, available: true}; const puts = [];
  const me = async route => { const r = await route.fetch(); const j = await r.json(); j.features = {...(j.features || {}), ask: true}; j.ai = st; j.coach = st.on; await route.fulfill({response: r, json: j}); };
  const put = async route => { if (route.request().method() !== "PUT") return route.continue(); const b = route.request().postDataJSON() || {};
    if (typeof b.ai !== "boolean") return route.continue(); puts.push(b.ai); st = {on: b.ai, asked: true, needs: false, available: true}; await route.fulfill({json: {settings: {tz: "America/New_York", morning: "07:00", bedtime: "21:30", run_time: "07:00", n_morning: true, n_run: true, n_weekly: true, n_bed: true, ai: b.ai}, ai: st}}); };
  await page.route("**/api/me", me); await page.route("**/api/settings", put);
  try {
    await page.reload({waitUntil: "networkidle"}); await page.waitForSelector("#tabbar"); await tab("today"); await page.waitForSelector(".card.aiask");
    const t = (await page.textContent(".card.aiask")).replace(/\s+/g, " ");
    if (!/AI/.test(t) || !/Garmin/.test(t) || !/Anthropic/.test(t) || !/never used to train/.test(t) || !/Settings/.test(t)) throw new Error("the consent card does not say what it should: " + t.slice(0, 240));
    if (await page.locator("#askbar").isVisible()) throw new Error("the coach bar shows before the member has said yes");
    await noOverflow(); await shot("03c-ai-consent", true);
    await page.click('.card.aiask [data-act="aiset"][data-v="1"]'); await page.waitForSelector(".card.aiask", {state: "detached"});
    await page.waitForFunction(() => { const b = document.getElementById("askbar"); return b && !b.hidden; }, null, {timeout: 5000});
    if (puts.join() !== "true") throw new Error("yes was not saved once: " + puts.join());
    // the switch in Settings turns it off again, and the coach bar goes away
    await settings(); await open("set-train"); await page.waitForSelector('input[data-ai]');
    if (!(await page.isChecked('input[data-ai]'))) throw new Error("the AI coach switch is not on after saying yes");
    await noOverflow();
    await page.click('label.tgl:has(input[data-ai])'); await page.waitForFunction(() => { const b = document.getElementById("askbar"); return b && b.hidden; }, null, {timeout: 5000});
    for (let i = 0; i < 50 && puts.length < 2; i++) await page.waitForTimeout(100);   // the bar can hide (Settings is open) before the save lands; wait for the save itself (Dec 15)
    if (puts.join() !== "true,false") throw new Error("off was not saved: " + puts.join());
    if (await page.isChecked('input[data-ai]')) throw new Error("the AI coach switch still shows on");
    await back(); await back(); await tab("today"); await page.waitForSelector(".dhero");
    if (await page.locator(".card.aiask").count()) throw new Error("the member is asked again after answering");
    return "asked once, yes -> coach on, Settings switch -> coach off";
  } finally {
    await page.unroute("**/api/me", me); await page.unroute("**/api/settings", put); await page.reload({waitUntil: "networkidle"}); await page.waitForSelector("#tabbar");
  }
});
await check("Ask bar stress: hostile replies, bad buttons, a burst of taps, 14 random moves, a dead network, a tiny screen", async () => {
  // The coach is a stand-in that this check controls, so it can send things a real reply never should.
  let reply = {answer: "ok", actions: []}, calls = 0, dead = false, step = "start";
  const me = async route => { const r = await route.fetch(); const j = await r.json(); j.features = {...(j.features || {}), ask: true}; await route.fulfill({response: r, json: j}); };
  const coach = async route => { calls++; if (dead) return abortOnPurpose(route); await route.fulfill({json: typeof reply === "function" ? reply(route.request().postDataJSON()) : reply}); };
  // send a question and wait for its answer (counting bubbles would stall once the conversation reaches its 40-message limit)
  const say = async q => { const c = calls; await page.fill("#ask-q", q); await page.press("#ask-q", "Enter"); for (let i = 0; i < 100 && calls === c; i++) await page.waitForTimeout(50);
    await page.waitForFunction(() => !document.querySelector(".ask-m.busy") && document.querySelector("#ask-q") && !document.querySelector('.ask-f button[disabled]')); };
  // the coach sheet slides up (Nov 18): measure it once it has landed
  const settled = () => page.waitForFunction(() => { const s = document.querySelector(".sheet.asks"); return s && s.getAnimations().every(a => a.playState !== "running"); });
  const openSheet = async () => { if (!(await page.$(".sheet.asks"))){ await page.click("#askbar"); await page.waitForSelector(".sheet.asks #ask-q"); await settled(); } };
  const closeSheet = async () => { if (await page.$(".sheet.asks")){ await page.keyboard.press("Escape"); await page.waitForFunction(() => !document.querySelector(".sheet.asks")); } };
  const planText = async () => { await closeSheet(); await tab("plan"); await page.waitForSelector("article.pv6-day"); const t = await page.evaluate(() => [...document.querySelectorAll("article.pv6-day")].slice(0, 21).map(d => d.id + ":" + [...d.querySelectorAll(".pv6-dt")].map(x => x.textContent.trim()).join("+")).join("|")); await tab("today"); return t; };
  await page.route("**/api/me", me); await page.route("**/api/ask", coach);
  try {
    await page.reload({waitUntil: "networkidle"}); await page.waitForSelector("#askbar:visible");
    const before = await planText();
    await openSheet();
    step = "part 1";
    // 1. markup and script in a reply are shown as text, never run
    reply = {answer: '<img src=x onerror="window.__pwn=1"><script>window.__pwn=2</scr' + 'ipt><b>bold</b> ' + "x".repeat(320) + " " + "Long answer. ".repeat(400), actions: []};
    await say("show me markup");
    const inj = await page.evaluate(() => ({pwn: window.__pwn || 0, tags: document.querySelectorAll(".ask-log img, .ask-log script, .ask-log b").length, text: document.querySelector(".ask-m.a").textContent.slice(0, 20)}));
    if (inj.pwn || inj.tags || !inj.text.startsWith("<img")) throw new Error("markup from a reply was not shown as plain text: " + JSON.stringify(inj));
    await noOverflow();
    if (!(await page.locator("#ask-q").isVisible()) || !(await page.locator('.ask-f button[type="submit"]').isVisible())) throw new Error("a very long answer pushed the message box off the screen");
    step = "part 2";
    // 2. buttons the app should never offer
    const today = await page.evaluate(() => HP.isoLocal(new Date()));
    reply = {answer: "Bad buttons.", actions: [{type: "open", screen: "members"}, {type: "move", from: "2020-01-01", to: "2020-01-02"}]}; await say("bad buttons 1");
    reply = {answer: "More bad buttons.", actions: [{type: "delete_account"}, {type: "change", date: "1999-01-01"}, {type: "open", screen: "set-account"}, {type: "open", screen: "fuel"}]}; await say("bad buttons 2");
    reply = {answer: "Junk.", actions: [null, 7, "move", {type: "move", from: {a: 1}, to: ["x"]}]}; await say("bad buttons 3");
    reply = {answer: "Not a list.", actions: {type: "open", screen: "fuel"}}; await say("bad buttons 4");
    const offered = await page.locator(".ask-acts .btn").allInnerTexts();
    // "bad buttons 2" holds one good button behind three bad ones: it is the only one that may show (up to 4 buttons an answer since Jan 1, 2027)
    if (offered.join(" | ") !== "Open Food targets") throw new Error("only Open Food targets is allowed here, offered: " + (offered.join(" | ") || "nothing"));
    step = "part 3";
    // 3. five taps on Send in a row: one question goes out
    reply = {answer: "Once.", actions: []}; const c0 = calls;
    await page.fill("#ask-q", "tap tap tap"); for (let i = 0; i < 5; i++) await page.press("#ask-q", "Enter").catch(() => {});
    await page.waitForFunction(() => !document.querySelector(".ask-m.busy")); await page.waitForTimeout(300);
    if (calls - c0 !== 1) throw new Error("5 quick taps sent " + (calls - c0) + " questions");
    step = "part 4";
    // 4. 14 random moves: any button that is offered must work, and putting it back must work, every time
    let tried = 0, done = 0;
    for (let k = 0; k < 14; k++){
      const from = await page.evaluate(([d, n]) => HP.addDays(d, n), [today, 1 + (k * 5) % 9]), to = await page.evaluate(([d, n]) => HP.addDays(d, n), [from, [1, -1, 2, 3, -2, 6, 7][k % 7]]);
      step = "part 4, move " + k + " (" + from + " to " + to + ")"; reply = {answer: "Move " + k + ".", actions: [{type: "move", from, to}]};
      await openSheet();
      await say("move " + k); tried++;
      const btn = page.locator(".ask-acts").last().locator(".btn");
      if (!(await btn.count())) continue;                                   // not allowed on this plan: correctly not offered
      step += " tap the move"; await btn.first().click(); await page.waitForFunction(() => !document.querySelector(".sheet.asks"));
      const t1 = (await page.innerText(".toast")).trim(); if (/can't move|Too many/i.test(t1)) throw new Error("an offered move (" + from + " to " + to + ") was refused when tapped: " + t1);
      step += ", reopen"; await openSheet(); step += ", ask to undo"; await say("undo " + k);
      const undo = page.locator(".ask-acts").last().locator(".btn"); if (!(await undo.count())) throw new Error("no way offered to put " + from + " and " + to + " back");
      step += ", tap undo"; await undo.first().click(); await page.waitForFunction(() => /Put back/.test((document.querySelector(".toast") || {}).textContent || "")); await page.waitForFunction(() => !document.querySelector(".sheet.asks")); done++;
    }
    if (done < 3) throw new Error("only " + done + " of " + tried + " random moves were possible: the check proved too little");
    const after = await planText();
    if (after !== before) throw new Error("after " + done + " moves each put back, the plan is not the same as before");
    step = "part 5";
    // 5. the network dies mid-question: a plain message, and the typed words are kept
    await openSheet();
    dead = true; await page.fill("#ask-q", "are you still there"); await page.press("#ask-q", "Enter"); await page.waitForSelector(".sheet.asks .err");
    if ((await page.inputValue("#ask-q")) !== "are you still there") throw new Error("the typed question was lost when the network failed");
    dead = false;
    step = "part 6";
    // 6. a long conversation stays bounded, and Escape closes the sheet without losing it
    reply = {answer: "Short.", actions: []}; for (let i = 0; i < 12; i++) await say("more " + i);
    const bubbles = await page.locator(".ask-m:not(.busy)").count(); if (bubbles > 40) throw new Error("the conversation grew to " + bubbles + " messages (40 is the limit)");
    await closeSheet(); await openSheet(); await page.waitForSelector(".sheet.asks .ask-m");
    step = "part 7";
    // 7. a 320px phone: nothing runs off the side, the box and Send are on screen
    const vp = page.viewportSize(); await page.setViewportSize({width: 320, height: 568});
    // the sheet follows the visible area through visualViewport "resize", which can land a frame or two after the
    // screen changes on a slow CI runner (PR checks, Nov 17: Send measured at the old 844px height). Give it up to 2 s.
    try { await noOverflow(); await settled(); const send = page.locator('.sheet.asks .ask-f button[type="submit"]'), onScreen = b => b && b.x + b.width <= 321 && b.y + b.height <= 569;
      let box = await send.boundingBox(); for (let i = 0; i < 20 && !onScreen(box); i++){ await page.waitForTimeout(100); box = await send.boundingBox(); }
      if (!onScreen(box)) throw new Error("Send is off the screen on a small phone: " + JSON.stringify(box)); }
    finally { await page.setViewportSize(vp); }
    return done + " of " + tried + " random moves made and put back; plan unchanged";
  } catch(e){ if (process.env.ASK_DEBUG){ await page.screenshot({path: process.env.ASK_DEBUG}).catch(() => {}); console.log("ASK_DEBUG step=" + step + " | " + await page.evaluate(() => { const b = document.querySelector(".back"), t = document.querySelector(".toast"), a = document.querySelector("#askbar"); return (b ? "sheet " + b.firstElementChild.className : "no sheet") + ", askbar " + (a && !a.hidden ? "shown" : "hidden") + ", toast: " + (t ? t.textContent : "none") + ", " + (document.querySelector(".scrbar") ? "detail screen" : "tab") + ", bubbles " + document.querySelectorAll(".ask-m").length + ", last acts: " + ([...document.querySelectorAll(".ask-acts")].pop() || {textContent: "-"}).textContent.slice(0, 160); }).catch(x => "eval failed " + x.message)); }
    e.message = step + ": " + e.message; throw e;
  } finally {
    await page.unroute("**/api/me", me); await page.unroute("**/api/ask", coach); await page.keyboard.press("Escape").catch(() => {}); await page.reload({waitUntil: "networkidle"}); await page.waitForSelector("#tabbar");
  }
}, {needs: "Build a plan (4 steps)"});
const runDay = new Date().toDateString();   // Dec 30: the nightly run can cross midnight, and Weigh-in is saved for the day it starts on. Read here, not at the log-out check: a run that crossed midnight between the two failed
// Jan 1: your weight is one tap away in the + menu, from any tab
const openWeight = async () => { await tab("today"); await page.click(".nv-add"); await page.click('.nv-m [data-n="kg"], [data-nx="kg"]'); await page.waitForSelector("#w-lb, .wrow", {timeout: 5000}); await page.waitForTimeout(300); };
await check("Weigh-in", async () => { await openWeight(); await page.fill("#w-lb >> visible=true", "182.4"); await page.click('[data-act="wsave"]:visible');
  await page.waitForSelector(".wrow"); const t = (await page.innerText(".wrow")).replace(/\n/g, " "); await back(); return t; });
await check("Log a workout (with rep pace)", async () => {
  await tab("activities"); await page.click('[data-act="alog"]:visible'); await page.waitForTimeout(500); if (!(await page.$('[data-act="asave"]:visible'))) await page.click('[data-act="atoggle"]:visible');
  if (!(await page.$("#a-hr:visible"))) await page.click('[data-act="amore"]:visible');   // Jan 1: sport, date and heart rate sit under More details
  await page.selectOption("#a-type", "run"); await page.fill("#a-mi", "5"); await page.fill("#a-min", "44"); await page.click("#a-wp"); await page.keyboard.type("750"); await page.fill("#a-hr", "152");
  await page.click('[data-act="asave"]'); await page.waitForSelector(".fl li.act", {timeout: 15000});
  return (await page.innerText(".fl li.act .fi")).replace(/\n/g, " · ");
});
if (!FAST) await check("AI review after workout", async () => { await page.waitForSelector(".view .coach", {timeout: 40000}); const t = (await page.locator(".view .coach").first().innerText()).split("\n")[0]; return t; }, {needs: "Log a workout (with rep pace)"});
await check("Fuel card counts training", async () => { if (await page.$('[data-act="back"]')) await back(); await open("fuel"); const t = await page.innerText(".left + .macs ~ p"); if (!/training/.test(t)) throw new Error(t); return t; }, {needs: "Log a workout (with rep pace)"});
if (!FAST) await check("Food by text (AI)", async () => {
  await ensure("#food-text", "fuel"); await page.fill("#food-text", "2 scrambled eggs and a slice of toast"); await page.click('[data-act="fadd"]');
  await page.waitForFunction(() => [...document.querySelectorAll(".card:has(.fdate) .fl li .fi b")].length >= 1, null, {timeout: 40000});
  return (await page.locator(".card:has(.fdate) .fl li .fi b").allInnerTexts()).join(", ");
});
if (!FAST) await check("Food by photo (AI reads a label)", async () => {
  await ensure("#food-text", "fuel"); const before = await page.locator(".card:has(.fdate) .fl li").count();
  await page.setInputFiles("#food-photo", "tests/label.jpg"); await page.waitForSelector(".thumb img", {timeout: 10000}); await page.click('[data-act="fadd"]');
  await page.waitForFunction(n => document.querySelectorAll(".card:has(.fdate) .fl li").length > n, before, {timeout: 45000});
  return (await page.locator(".card:has(.fdate) .fl li .fi b").allInnerTexts()).slice(-1)[0];
});
await check("Food by hand, for yesterday", async () => {
  await ensure("#food-text", "fuel"); await page.click('[data-act="fday"][data-dir="-1"]'); await page.click('[data-act="fmanual"]').catch(() => {});
  await page.fill("#m-name", "Pasta"); await page.fill("#m-cal", "700"); await page.fill("#m-protein", "25"); await page.click('[data-act="fsave"]');
  await page.waitForSelector(".card:has(.fdate) .fl li >> text=Pasta", {timeout: 15000}); const d = await page.innerText(".fdate"); await page.click('[data-act="fday"][data-dir="1"]'); return d.replace(/\n/g, " ");
});
await check("Eaten shows on fuel card", async () => { await ensure("#food-text", "fuel"); const t = await page.innerText(".left .sub"); if (/^0 eaten/.test(t) && !FAST) throw new Error(t); await shot("03-fuel"); await back(); return t; }, FAST ? undefined : {needsOne: ["Food by text (AI)", "Food by photo (AI reads a label)"]});
await check("Plan tab", async () => {
  await tab("plan"); await noOverflow(); const n = await page.locator("article.pv6-day:visible").count(), left = await page.evaluate(() => 7 - (new Date().getDay() + 6) % 7);
  if (n < left || n > 7) throw new Error(n + " day cards, " + left + " days left this week");   // Jan 1: the days before a new plan starts are left out
  await page.click('[data-act="wk"][data-dir="1"]'); await page.waitForTimeout(400); const nx = await page.locator("article.pv6-day:visible").count(); if (nx !== 7) throw new Error(nx + " day cards next week"); const tips = await page.locator(".fueltip").count(); await shot("04-plan"); return n + " days · " + tips + " fuel tips next week";
});
await check("Recovery tab", async () => { await tab("recovery"); await noOverflow(); await page.waitForSelector(".pa-rec"); await shot("05-recovery"); if (!(await page.$(".pa-rec .pa-ring"))) throw new Error("no readiness ring"); return (await page.innerText(".pa-rec")).replace(/\s+/g, " ").slice(0, 60); });
await check("Progress tab", async () => { await tab("training"); await noOverflow(); await page.waitForSelector('[data-scr="t-races"]:visible'); for (const k of ["t-races", "t-records", "t-strength", "p-load", "t-easy", "t-body", "t-setup"]) if (!(await page.locator('[data-scr="' + k + '"]:visible').count())) throw new Error("Progress has no " + k + " row"); await shot("06-progress"); const cards = [];
  for (const k of ["races", "paces", "miles", "body", "setup"]){ if (k === "paces" || k === "miles") await open("t-setup"); await open("t-" + k); await noOverflow(); cards.push(...await page.locator(".card-h .lbl, .card-h ~ * .lbl, #app h2, #app h3, .scrbar h1").allTextContents()); await back(); if (k === "paces" || k === "miles") await back(); } for (const need of ["Race predictions", "Your training paces", "Weekly miles", "Calories · last 7 days", "Calorie check · 14 days"]) if (!cards.some(c => c.toLowerCase() === need.toLowerCase())) throw new Error("missing " + need); return cards.length + " cards"; });
await check("Activities tab (feed + detail)", async () => {
  await tab("activities"); await toTop(); await noOverflow(); await page.waitForSelector(".actc", {timeout: 5000}); const n = await page.locator(".actc").count(); await shot("06b-activities");
  await page.click(".actc >> nth=0"); await page.waitForSelector(".adet-h", {timeout: 5000}); const t = await page.innerText(".adet-h h1"); await noOverflow(); await shot("06c-activity");
  await page.click('[data-act="actback"]'); await page.waitForSelector(".afilt");
  return n + " activit" + (n === 1 ? "y" : "ies") + " · opened " + t;
}, {needs: "Log a workout (with rep pace)"});
await check("Export workouts as CSV (Activities): the file has a header and this account's own workouts", async () => {
  await tab("activities"); await page.waitForSelector('[data-act="actcsv"]', {timeout: 5000}); await noOverflow();
  await page.evaluate(() => { try { Object.defineProperty(navigator, "canShare", {value: undefined, configurable: true}); } catch(e){} });   // a desktop-style download, so the test can read the file
  const [dl, resp] = await Promise.all([page.waitForEvent("download", {timeout: 15000}), page.waitForResponse(r => /\/api\/activities\/export$/.test(r.url()), {timeout: 15000}), page.click('[data-act="actcsv"]')]);
  if (!resp.ok()) throw new Error("the export endpoint answered " + resp.status());
  const j = await resp.json(); if (!Array.isArray(j.activities) || !Array.isArray(j.lifts)) throw new Error("the export endpoint did not send workouts and lifts");
  if (!/^mileset-workouts-\d{4}-\d{2}-\d{2}\.csv$/.test(dl.suggestedFilename())) throw new Error("file name " + dl.suggestedFilename());
  const txt = fs.readFileSync(await dl.path(), "utf8").replace(/^\uFEFF/, ""), lines = txt.trim().split(/\r\n/);
  if (!/^Date,Start time,Type,.*Distance \(mi\)/.test(lines[0])) throw new Error("header: " + lines[0].slice(0, 80));
  if (lines.length - 1 < j.activities.length) throw new Error(lines.length - 1 + " rows for " + j.activities.length + " workouts");
  if (j.activities.length && !lines.some(l => /,Run,|,Strength,|,Ride,|,Swim,|,Other,/.test(l))) throw new Error("no workout rows in the file");
  await page.waitForSelector('[data-act="actcsv"]:not([disabled])', {timeout: 5000}); await shot("06e-export");
  return dl.suggestedFilename() + " · " + j.activities.length + " workout" + (j.activities.length === 1 ? "" : "s") + ", " + (lines.length - 1) + " rows";
}, {needs: "Log a workout (with rep pace)"});
await check("Back lands where you were (Progress card -> back, Activities detail -> back)", async () => {
  await tab("training"); await page.waitForSelector('[data-scr="t-body"]');
  await page.evaluate(() => { const c = document.querySelector('[data-scr="t-body"]'); window.scrollTo(0, Math.max(0, c.getBoundingClientRect().top + window.scrollY - 200)); });
  const short = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight < 20);   // Jan 1: Progress can fit on one screen; then there is nothing to scroll back to
  await page.waitForTimeout(150); const y0 = await page.evaluate(() => Math.round(window.scrollY));
  if (y0 < 20 && !short) throw new Error("the page did not scroll (" + y0 + ")");
  await page.click('[data-scr="t-body"]'); await page.waitForSelector(".scrbar"); await page.waitForTimeout(250);
  await page.click('[data-act="back"]'); await page.waitForSelector('[data-scr="t-body"]'); await page.waitForTimeout(350);
  const y1 = await page.evaluate(() => Math.round(window.scrollY));
  if (Math.abs(y1 - y0) > 4) throw new Error("back from Weight went to " + y1 + ", was " + y0);
  return "Progress: back to " + y1 + "px (was " + y0 + ")";
});
await check("Rename a workout: the pencil shows when the server says so; type, save, see it in the list, original back", async () => {
  // released Nov 17: the pencil shows exactly when /api/me says features.rename
  const [meResp] = await Promise.all([page.waitForResponse(r => /\/api\/me$/.test(r.url()) && r.request().method() === "GET" && r.ok(), {timeout: 20000}).catch(() => null), page.reload({waitUntil: "networkidle"})]);
  const meJson = meResp ? await meResp.json().catch(() => null) : null, says = meJson ? !!(meJson.features && meJson.features.rename) : null;
  await page.waitForSelector("#tabbar"); await tab("activities"); await page.waitForSelector(".actc", {timeout: 5000});
  await page.click(".actc >> nth=0"); await page.waitForSelector(".adet-h h1");
  const pencil = (await page.locator('[data-act="anedit"]').count()) > 0;
  if (says !== null && pencil !== says) throw new Error("the server says rename is " + (says ? "on" : "off") + " for this account but the app " + (pencil ? "shows" : "hides") + " the pencil");
  // From here the app is told rename is on, and the save goes to a stand-in that answers the way the API does (the real API is tested in tests/one_push.mjs).
  const sent = []; let orig = null;
  const me = async route => { const r = await route.fetch(); const j = await r.json(); j.features = {...(j.features || {}), rename: true}; await route.fulfill({response: r, json: j}); };
  const put = async route => { const b = route.request().postDataJSON(); sent.push(b); const nm = String(b.name || "").trim();
    await route.fulfill({json: nm && nm !== orig ? {ok: true, name: nm, src_name: orig} : {ok: true, name: orig, src_name: null}}); };
  await page.route("**/api/me", me); await page.route("**/api/activity/*/name", put);
  try {
    await page.reload({waitUntil: "networkidle"}); await page.waitForSelector("#tabbar"); await tab("activities"); await page.waitForSelector(".actc");
    await page.click(".actc >> nth=0"); await page.waitForSelector(".adet-h h1"); orig = (await page.innerText(".adet-h h1")).trim();
    await page.click('[data-act="anedit"]'); await page.waitForSelector("#an-q");
    if ((await page.inputValue("#an-q")) !== orig) throw new Error("the name box does not start with the current name");
    await noOverflow(); await shot("06d-rename", true);
    await page.click('[data-act="ancancel"]'); await page.waitForSelector(".adet-h h1");
    if ((await page.innerText(".adet-h h1")).trim() !== orig || sent.length) throw new Error("Cancel changed something");
    await page.click('[data-act="anedit"]'); await page.fill("#an-q", "Sunday long run <b>with</b> Dad"); await page.press("#an-q", "Enter");
    await page.waitForFunction(() => { const h = document.querySelector(".adet-h h1"); return h && /Sunday long run/.test(h.textContent); }, null, {timeout: 5000});
    const shown = (await page.innerText(".adet-h h1")).trim();
    if (await page.locator(".adet-h h1 b").count()) throw new Error("typed markup was put into the page");
    if (!sent.length || /[<>]/.test(sent[sent.length - 1].name)) throw new Error("the name was not cleaned before it was sent: " + JSON.stringify(sent));
    await page.click('[data-act="actback"]'); await page.waitForSelector(".actc");
    if (!(await page.locator(".actc h3").allInnerTexts()).some(t => /Sunday long run/.test(t))) throw new Error("the new name does not show in the Activities list");
    await page.click('.actc:has(h3:has-text("Sunday long run"))'); await page.waitForSelector('[data-act="anedit"]');
    await page.click('[data-act="anedit"]'); await page.click('[data-act="anreset"]');
    await page.waitForFunction(o => { const h = document.querySelector(".adet-h h1"); return h && h.textContent.trim() === o; }, orig, {timeout: 5000});
    await page.click('[data-act="actback"]'); await page.waitForSelector(".afilt");
    return '"' + orig + '" -> "' + shown + '" -> back to the original';
  } finally {
    await page.unroute("**/api/me", me); await page.unroute("**/api/activity/*/name", put); await page.reload({waitUntil: "networkidle"}); await page.waitForSelector("#tabbar");
  }
}, {needs: "Log a workout (with rep pace)"});
await check("Today overview", async () => {
  // the Dec 5 Today: the workout first, then readiness and weather, then Fuel, Weight and the rest (Matthew: the workout comes first)
  await tab("today"); await page.waitForSelector(".tdy");
  const r = await page.evaluate(() => {
    const q = s => document.querySelector(".tdy " + s), before = (a, b) => !!(a && b && (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING));
    const hero = q(".t6hero, .hero, .hero2, .dhero"), ahead = q(".t6fuel"), fuel = ahead || q('[data-act="gotab"][data-tab="food"]'), weight = document.querySelector(".nv-add");
    return {hero: !!hero, fuel: !!fuel, weight: !!weight, order: !ahead || before(hero, ahead), first: !!hero && [...document.querySelectorAll(".tdy .dhero, .tdy .hero, .tdy .hero2, .tdy .dhero")][0] === (hero.closest(".ds") || hero)};
  });
  for (const k of ["hero", "fuel", "weight"]) if (!r[k]) throw new Error("Today is missing its " + (k === "weight" ? "+ button (weight, food, workout)" : k));
  if (!r.order) throw new Error("the workout should come before Fuel");
  await noOverflow(); await shot("08-today-overview"); return "workout, fuel tile, + button there" + (r.first ? ", workout first" : "");
});
await check("Settings: Watch", async () => {
  await settings(); await shot("07-settings"); await open("set-watch"); const t = await page.innerText(".apps");
  const strava = await page.locator('[data-act="stvask"], [data-act="stconnect"]').count(); await back(); await back();
  if (!/Apple Health/.test(t) || !/Strava/.test(t) || !/Garmin/.test(t)) throw new Error(t.slice(0, 120)); if (!strava) throw new Error("Connect Strava button missing"); return "Strava + sleep/heart rate shown";
});
await check("Meal prep, barcode and clubs screens", async () => {
  await tab("food"); if (!(await page.locator('[data-act="bclive"]:visible').count())) throw new Error("no barcode button");
  await page.click('[data-act="gofood"][data-scr="meals"] >> nth=0'); await page.waitForSelector(".scrbar"); await page.waitForTimeout(400); const m = await page.innerText("#app"); await back();
  // an account made since January 1 is on Free: it gets the Pro card here, and only then
  const pro = await page.evaluate(async () => { const api = document.documentElement.innerHTML.match(/const API = "([^"]+)"/)[1], r = await fetch(api + "/api/me", {headers: {Authorization: "Bearer " + localStorage.getItem("hp-token")}}); return (await r.json()).limits.meal_prep === false; });
  if (!(pro ? /Weekly meal prep[\s\S]*Meal prep & grocery list[\s\S]*Pro/ : /Make (my|a meal prep) plan|Make a new plan/).test(m) || pro === /Make my plan/.test(m)) throw new Error((pro ? "Free: " : "Pro: ") + m.replace(/\s+/g, " ").slice(0, 160));
  // clubs: inside Friends once the server has community; the Clubs row under your own workouts before that
  await tab("activities"); let c; if (await page.locator('.pane:not(.off) [data-act="cmseg"]').count()){ await page.locator('.pane:not(.off) [data-act="cmseg"][data-k="friends"]').click(); await page.waitForTimeout(600); c = await page.innerText("#app"); if (!/private until you share|club/i.test(c)) throw new Error(c.slice(0, 120)); await page.locator('.pane:not(.off) [data-act="cmseg"][data-k="you"]').click(); }
  else { await open("crews"); c = await page.innerText("#app"); await back(); if (!/nickname/i.test(c)) throw new Error(c.slice(0, 120)); }
  if (/\bcrews?\b/i.test(c)) throw new Error("says crew"); await noOverflow(); return (pro ? "meal prep's Pro card" : "meal prep form") + ", barcode button, private clubs";
});
await check("What More held is in Plan, Food and Profile, an old #more link opens Profile, and FAQ", async () => {
  const has = async (sel, l) => { const t = await page.innerText(sel); const miss = l.filter(x => !t.includes(x)); if (miss.length) throw new Error(sel + " is missing " + miss.join(", ")); };
  await tab("plan"); await noOverflow(); await has("#app", ["Change my plan", "More tools"]); await page.click('[data-act="adjust"]:visible'); await page.waitForSelector(".scrbar >> text=Change my plan", {timeout: 5000}); await has("#app", ["Goal", "Make this week easy", "More settings"]); await page.click('[data-act="gp-back"]:visible'); await page.waitForSelector("article.pv6-day"); await page.click('[data-scr="tools"]:visible'); await page.waitForTimeout(500); await has("#app", ["My workouts", "Send to watch"]); await back();
  await tab("food"); await noOverflow(); await has("#app .fz", ["Meal prep", "Grocery list", "Food targets"]);
  await tab("today"); await page.evaluate(() => { location.hash = "more"; }); await page.waitForSelector('[data-scr="set-acct"]:visible'); await page.waitForTimeout(400); await has("#app", ["Invite a friend", "What's new", "Help and support", "Devices and apps", "Notifications", "Coaching and training", "Log out"]);
  await back(); if (await page.evaluate(() => location.hash) !== "#today") throw new Error("the old link left " + await page.evaluate(() => location.hash));
  await prof("faq"); const n = await page.locator(".faq details").count(); await back(); await tab("today"); if (n < 5) throw new Error("FAQ has " + n + " questions"); return n + " FAQ questions";
});
await check("Your invite link (link + joined count, no names)", async () => {
  await prof("invites"); await page.waitForSelector(".invbig", {timeout: 10000}); const t = await page.innerText("#app");
  if (!/\?ref=[a-f0-9]{8}/.test(t) || !/Joined through your link/.test(t)) throw new Error(t.slice(0, 160)); const n = await page.innerText(".invbig"); await back(); await tab("today"); return n + " joined";
});
await check("Edit profile", async () => {
  await settings(); await open("set-acct"); await open("set-profile"); await page.fill("#pf-name", "Nightly Two"); await page.fill("#pf-gw", "174"); await page.click('[data-act="pfsave"]');
  await page.waitForSelector(".scrbar >> text=Account and profile", {timeout: 10000}); await back(); await page.waitForSelector('[data-scr="set-acct"]:visible >> text=Nightly Two', {timeout: 10000}); await back(); await tab("today"); await page.waitForSelector(".tdy.t6"); return "Nightly Two on Profile";   // Today has no greeting: the name shows on Profile
});
await check("Heart rate zones", async () => {
  await settings(); await open("set-train"); await open("set-hr"); await page.click('[data-act="hrm"][data-m="lthr"]'); await page.fill("#hr-base", "172"); await page.click('[data-act="hrsave"]');
  // when an answer never comes, the app asks once more after 8 s (sayAgain in index.html): give that second ask time to land
  await page.waitForSelector(".scrbar >> text=Coaching and training", {timeout: 25000}); const t = await page.innerText('[data-scr="set-hr"]'); await back(); await back();
  if (!/172/.test(t)) throw new Error(t); return t.replace(/\n/g, " ");
});
await check("Report a problem", async () => {
  await settings(); await open("set-help"); await open("set-report"); await page.fill("#rp-text", "Nightly test report. Please ignore.");
  await page.click('[data-act="rpsend"]'); await page.waitForSelector(".view >> text=Thanks, got it", {timeout: 15000}); await back(); await back(); await back(); return "sent";
});
await check("Settings: notifications", async () => {
  await settings(); await open("set-notif"); await page.waitForSelector(".nset", {timeout: 5000}); const t = await page.innerText(".nset"); await back(); await back();
  if (/being set up/i.test(t)) throw new Error("server has no notification key");
  return "notifications: " + (/Turn on notifications/.test(t) ? "offered" : /blocked/.test(t) ? "offered (this test browser blocks them)" : t.replace(/\n/g, " ").slice(0, 80));
});
await check("Glitch scan: every screen fits the phone, tab bar never covered", async () => {
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
  await page.route(/tile\.openstreetmap\.org/, r => r.fulfill({status: 200, contentType: "image/png", body: png}));   // real map layers, no outside wait
  const bad = [];
  const settle = () => page.waitForFunction(() => !document.documentElement.dataset.nav && !document.querySelector(".nav-old"), null, {timeout: 3000}).catch(() => {});   // screen-change animation finished
  const covered = async () => { const n = await probeBar(); if (!n) return 0; await page.waitForTimeout(700); return probeBar(); };   // only a real overlap, not a frame of the screen-change animation
  const probeBar = async () => { await settle(); return page.evaluate(() => { const bar = document.querySelector("#tabbar"); if (!bar || bar.hidden) return 0; const r = bar.getBoundingClientRect();
    return [0.15, 0.35, 0.65, 0.85].reduce((n, fx) => n + [12, 30].filter(dy => { const e = document.elementFromPoint(r.left + r.width * fx, r.top + dy); return e && !e.closest("#tabbar") && !e.closest(".toast"); }).length, 0); }); };
  for (const t of ["today", "plan", "activities", "training", "recovery", "food"]){
    await tab(t); const H = await page.evaluate(() => document.documentElement.scrollHeight);
    for (let y = 0; y < H; y += 350){ await page.evaluate(y => window.scrollTo(0, y), y); await page.waitForTimeout(120); const n = await covered(); if (n){ bad.push(t + " tab bar covered at " + y + "px"); break; } }
    const w = await page.evaluate(() => document.documentElement.scrollWidth); if (w > 392) bad.push(t + " is " + w + "px wide");
    // the coach bar floats above the tab bar: the last thing on the tab must still scroll clear of it (#107 dropped the room for it and was rolled back in #112)
    const hid = await page.evaluate(async () => { const a = document.querySelector("#askbar"); if (!a || a.hidden) return ""; window.scrollTo(0, document.documentElement.scrollHeight); await new Promise(r => setTimeout(r, 150));
      const els = [...document.querySelectorAll(".view button, .view a")].filter(e => !e.closest(".pane.off") && e.offsetParent && e.getBoundingClientRect().height > 0);   /* .pane.off: another tab, kept loaded but hidden */ const last = els[els.length - 1]; if (!last) return "";
      return last.getBoundingClientRect().bottom > a.getBoundingClientRect().top + 1 ? (last.innerText || last.className).trim().slice(0, 40) : ""; });
    if (hid) bad.push(t + ": the coach bar covers \"" + hid + "\" at the bottom");
  }
  await tab("today");
  const screens = ["fuel", "workouts", "weather", "weight", "settings", "set-acct", "set-train", "set-help", "set-watch", "set-notif", "set-hr", "set-run", "set-profile", "set-about", "t-races", "t-paces", "t-miles", "t-body", "t-setup", "faq", "fuelplan", "meals", "crews", "myw"];
  for (const s of screens){
    await page.evaluate(s => { const x = document.createElement("button"); x.dataset.act = "go"; x.dataset.scr = s; x.hidden = true; document.body.appendChild(x); x.click(); x.remove(); }, s);
    await page.waitForTimeout(250);
    const w = await page.evaluate(() => document.documentElement.scrollWidth); if (w > 392) bad.push(s + " is " + w + "px wide");
    if (await covered()) bad.push(s + " covers the tab bar");
    while (await page.locator('#app [data-act="back"]').count()){ await page.click('#app [data-act="back"]'); await page.waitForTimeout(150); await settle(); }
  }
  await page.unroute(/tile\.openstreetmap\.org/); await tab("today");
  if (bad.length) throw new Error(bad.join("; ")); return "6 tabs scrolled top to bottom, " + screens.length + " screens";
});
await check("Go deeper: a plan screen ends with a button that asks the coach about it", async () => {
  await tab("today"); if (!(await page.isVisible("#askbar"))) return "coach is off on this server, so no button (correct)";
  await page.evaluate(() => { const x = document.createElement("button"); x.dataset.act = "go"; x.dataset.scr = "t-paces"; x.hidden = true; document.body.appendChild(x); x.click(); x.remove(); });
  await page.waitForSelector(".scrbar", {timeout: 5000}); await page.click(".view .deep"); await page.waitForSelector(".sheet.asks", {timeout: 5000}); await page.waitForTimeout(300);
  const t = await page.innerText(".sheet.asks"); await page.keyboard.press("Escape"); await page.evaluate(() => { const b = document.querySelector(".back"); if (b) b.remove(); });
  while (await page.locator('[data-act="back"]').count()){ await page.click('[data-act="back"]'); await page.waitForTimeout(150); }
  if (!/Explain this in depth/.test(t)) throw new Error(t.slice(0, 160)); return "Training paces -> coach opens with 3 starters";
});
/* ---------- Nov 20 mobile regressions: six live bugs Matthew found on his phone, fixed in one PR. Each check below
   fails if its bug comes back. The nightly run (nightly.yml) runs them against the live app every night. ---------- */
// Build 11 (Dec 18): opening or closing a screen slides a still copy of the old one (.nav-old, outside #app) for 0.4 s; it keeps
// that screen's buttons and Back bar, so a check waits for it to leave before looking for .scrbar or a Back button.
const settleNav = () => page.waitForFunction(() => !document.documentElement.dataset.nav && !document.querySelector(".nav-old"), null, {timeout: 3000}).catch(() => {});
await check("Mobile 1: pull-down after a run summary never sticks, dims the screen or fights the map", async () => {
  await tab("activities"); await page.waitForSelector(".actc", {timeout: 5000}); await page.click(".actc >> nth=0"); await page.waitForSelector(".adet-h", {timeout: 5000}); await settleNav();
  const r = await page.evaluate(async () => {
    const wait = ms => new Promise(f => setTimeout(f, ms)), app = document.getElementById("app");
    const touch = (type, el, y) => { const t = new Touch({identifier: 7, target: el, clientX: 200, clientY: y}); el.dispatchEvent(new TouchEvent(type, {bubbles: true, cancelable: true, touches: type === "touchend" || type === "touchcancel" ? [] : [t], targetTouches: [], changedTouches: [t]})); };
    window.scrollTo(0, 0); await wait(80); const out = [];
    // an interrupted pull (a call, a notification, the OS taking the gesture) must put everything back
    const h = document.querySelector(".adet-h"); touch("touchstart", h, 120); touch("touchmove", h, 200); touch("touchmove", h, 260); touch("touchcancel", h, 260); await wait(320);
    if (app.style.transform) out.push("app left moved down (" + app.style.transform + ") after an interrupted pull");
    if (app.classList.contains("pulling")) out.push("app left in the pulling state");
    // a short pull that is let go: the spinner slides back and is never mistaken for a pop-up
    touch("touchstart", h, 120); touch("touchmove", h, 150); touch("touchend", h, 150); await wait(60);
    const p = document.getElementById("ptr");
    if (!p) out.push("pull spinner was removed from the page");
    else { if (p.matches(".back")) out.push("pull spinner wears the pop-up class .back"); const cs = getComputedStyle(p); if (parseFloat(cs.width) > 60) out.push("pull spinner covers the screen (" + cs.width + ")"); }
    if (document.querySelector(".back")) out.push("a dark pop-up backdrop is on screen");
    await wait(300);
    // a drag that starts on the route map scrolls the page; it does not start a refresh, and one finger does not pan the map
    const m = document.querySelector(".amap"); if (m){ touch("touchstart", m, 300); touch("touchmove", m, 420); await wait(30);
      if (app.style.transform) out.push("dragging down on the map started a refresh"); touch("touchend", m, 420);
      if (m._map && m._map.dragging && m._map.dragging.enabled() && matchMedia("(pointer:coarse)").matches) out.push("one finger pans the map on a phone, so the page can't scroll past it"); }
    await wait(300); return {out, map: !!m};
  });
  await page.click('[data-act="actback"]'); await page.waitForSelector(".afilt");
  if (r.out.length) throw new Error(r.out.join("; ")); return "interrupted pull resets · spinner stays a spinner" + (r.map ? " · map lets the page scroll" : "");
}, {needs: "Log a workout (with rep pace)"});
await check("Mobile 2: Plan tab never flashes light/dark (tab switch, tapping a past day)", async () => {
  await tab("today"); await settleNav();
  const seen = await page.evaluate(() => new Promise(done => { let bad = 0; const t0 = performance.now();
    const look = () => { const v = document.querySelector(".view"); if (document.documentElement.dataset.nav && v && v.classList.contains("stagger")) bad++; if (performance.now() - t0 < 900) requestAnimationFrame(look); else done(bad); };
    document.querySelector('#tabbar [data-tab="plan"]').click(); requestAnimationFrame(look); }));
  if (seen) throw new Error("cards faded in from blank on top of the screen fade (" + seen + " frames)");
  await settleNav(); const out = [];
  const scheme = await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme + "|" + ((document.querySelector('meta[name="color-scheme"]') || {}).content || ""));
  if (!/dark/.test(scheme.split("|")[0]) || !/dark/.test(scheme.split("|")[1])) out.push("page is not marked dark (" + scheme + "), so the phone can paint it light first");
  const old = await page.evaluate(() => { for (const sh of document.styleSheets){ let rules; try { rules = sh.cssRules; } catch(e){ continue; } for (const r of rules) if (r.selectorText === "::view-transition-old(root)" && /ui-out|vt-fade-out/.test(r.style.animationName || r.style.animation || "")) return r.cssText; } return ""; });
  if (old) out.push("the old screen still fades to blank before the new one shows: " + old.slice(0, 80));
  const past = page.locator("article.pv6-day .pv6-dl").first();
  if (await past.count()){ await past.scrollIntoViewIfNeeded(); const box = await past.boundingBox(); const o0 = await page.evaluate(() => getComputedStyle(document.querySelector("article.pv6-day")).opacity);
    await page.mouse.move(box.x + 4, box.y + 4); await page.mouse.down(); const o1 = await page.evaluate(() => getComputedStyle(document.querySelector("article.pv6-day")).opacity); await page.mouse.up(); await closeDay();
    if (o0 !== o1) out.push("a past day jumps from " + o0 + " to " + o1 + " opacity when touched"); }
  await page.evaluate(() => window.scrollTo(0, 0));
  if (out.length) throw new Error(out.join("; ")); return "no blank frame on the tab switch · page marked dark · past days hold still";
});
await check("Mobile 3: paces are never NaN, 0:00, Infinity or rounded off by whole minutes", async () => {
  const r = await page.evaluate(() => { const out = [], f = HP.fmtPace;
    for (const [v, want] of [[485, "8:05"], [479.6, "8:00"], [599.5, "10:00"], [NaN, "–:––"], [0, "–:––"], [-30, "–:––"], [Infinity, "–:––"], [undefined, "–:––"], [86400, "–:––"]]){ const g = f(v); if (g !== want) out.push("fmtPace(" + v + ") = " + g + ", want " + want); }
    const a = {type: "run", mi: 3.1, minutes: 24, laps: JSON.stringify([[1609, 470, 0], [1609, 475, 0], [1611, 470, 0], [160, 54, 0]])};
    const s = HP.runSecs(a); if (s !== 1469) out.push("a 24:29 run counted as " + s + " s"); const p = f(s / a.mi); if (p !== "7:54") out.push("pace of 3.1 mi in 24:29 shows " + p + ", want 7:54");
    const far = HP.runSecs({mi: 3.1, minutes: 24, laps: [[800, 200, 0]]}); if (far !== 1440) out.push("laps that don't cover the run were trusted (" + far + " s)");
    return out; });
  const shown = [];
  for (const t of ["today", "plan", "activities", "training"]){ await tab(t); await settleNav(); const txt = await page.innerText("#app"); const m = txt.match(/NaN|Infinity|undefined\/mi|\b0:00\/mi|\d{3,}:\d\d\/mi/); if (m) shown.push(t + " shows \"" + m[0] + "\""); }
  const all = r.concat(shown); if (all.length) throw new Error(all.join("; ")); return "bad inputs show –:–– · exact lap seconds used · 4 tabs clean";
});
await check("Mobile 4: each tab keeps its screen, week and scroll when you switch tabs", async () => {
  await tab("plan"); await settleNav(); const out = [];
  const nxt = page.locator('.weekhead-card [data-act="wk"][data-dir="1"]'); if (await nxt.isEnabled()){ await nxt.click(); await page.waitForTimeout(350); }
  const wk = async () => (await page.innerText(".pv6-sub")).replace(/\s+/g, " ").slice(0, 40);
  const w0 = await wk(); await page.evaluate(() => window.scrollTo(0, 600)); await page.waitForTimeout(150); const y0 = await page.evaluate(() => Math.round(window.scrollY));
  await tab("today"); await settleNav(); await tab("plan"); await settleNav(); await page.waitForTimeout(150);
  const w1 = await wk(), y1 = await page.evaluate(() => Math.round(window.scrollY));
  if (w1 !== w0) out.push("Plan came back on \"" + w1 + "\", was \"" + w0 + "\""); if (Math.abs(y1 - y0) > 4) out.push("Plan came back at " + y1 + "px, was " + y0);
  await tab("plan"); await settleNav(); if (await page.evaluate(() => Math.round(window.scrollY)) > 4) out.push("tapping Plan again did not go back to the top");
  await tab("today"); await settleNav(); await prof("faq"); await settleNav();
  await tab("plan"); await settleNav(); await tab("today"); await settleNav(); if (!(await page.$(".scrbar"))) out.push("Today forgot its open Profile page"); await tab("today"); await settleNav(); if (await page.$(".scrbar")) out.push("tapping Today did not close the Profile page");   // Jan 1: Profile is a page of the tab it was opened from
  await page.evaluate(() => { const b = document.createElement("button"); b.dataset.act = "go"; b.dataset.scr = "faq"; document.body.append(b); b.click(); b.remove(); }); await settleNav();   // the same page opened by the tab itself
  await tab("plan"); await settleNav(); await tab("today"); await settleNav();
  const h = await page.$eval(".scrbar h1", e => e.textContent).catch(() => ""); if (!h) out.push("Today forgot its open screen (FAQ)");
  await tab("today"); await settleNav(); if (await page.$(".scrbar")) out.push("tapping Today again did not close the screen");
  await tab("today"); await settleNav();
  if (out.length) throw new Error(out.join("; ")); return "Plan kept " + w1.slice(0, 22) + " at " + y1 + "px · Today kept FAQ · re-tap goes to the top";
});
await check("Mobile 5: the top bar sits under the status bar and its Profile button is whole and never covered", async () => {
  await tab("plan"); await settleNav(); await page.evaluate(() => window.scrollTo(0, 0));   // Today's Profile button sits on the large-title row; the other tabs carry it in the bar
  const r = await page.evaluate(() => { const out = [], bar = [...document.querySelectorAll("#app header.ibar-tab")].find(e => !e.closest(".pane.off")), m = bar && bar.querySelector(".pfav");
    if (!bar || !m) return ["top bar or its Profile button missing"];
    const br = bar.getBoundingClientRect(), mr = m.getBoundingClientRect();
    // Nov 20, 7:15pm: the header sat right under the iPhone status bar. The bar's buttons start below the safe area.
    const pt = parseFloat(getComputedStyle(bar).paddingTop), safe = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--sat") || "0");
    if (getComputedStyle(bar).position !== "sticky") out.push("the bar doesn't stay at the top (" + getComputedStyle(bar).position + ")");
    if (mr.top < br.top + pt - 1) out.push("the Profile button reaches into the status bar");
    if (mr.width < 44 || mr.height < 44) out.push("the Profile button is " + Math.round(mr.width) + "x" + Math.round(mr.height) + " px");
    if (mr.right > innerWidth || mr.left < 0) out.push("the Profile button is off screen");
    const at = document.elementFromPoint(mr.left + mr.width / 2, mr.top + mr.height / 2); if (!at || !at.closest(".pfav")) out.push("something covers the Profile button");
    return out; });
  await tab("today"); await settleNav();
  if (r.length) throw new Error(r.join("; ")); return "bar under the status bar, Profile button whole and clear";
});
await check("Mobile 6: Back stays on screen while you scroll, and the phone's own Back closes the screen", async () => {
  /* Nov 22 (Matthew: "swiping back, its like glitching and showing different screens"): this check used to press the phone's
     Back with page.goBack() on the iPhone profile. A real iPhone has no Back button: its Back is an edge swipe, on the same
     finger as the app's own swipe-back, and it only exists once the app has put a step in the history. So the iPhone half now
     checks that no step is added and that the app's swipe goes back exactly one screen, and the phone-Back half runs on an
     Android profile, including a swipe and the phone's Back arriving together. */
  await tab("today"); await settleNav(); const out = [];
  const reach = async sel => page.evaluate(sel => { const b = document.querySelector(sel); if (!b) return "no back button"; const r = b.getBoundingClientRect(); if (r.top < 0 || r.bottom > innerHeight * .25) return "back button is at " + Math.round(r.top) + "px";
    const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return e && e.closest(sel) ? "" : "back button is covered"; }, sel);
  const settle = p => p.waitForFunction(() => !document.documentElement.dataset.nav && !document.querySelector(".nav-old"), null, {timeout: 3000}).catch(() => {});
  const swipeBack = async (p, thenBack) => { const c = await p.context().newCDPSession(p);   // a finger from the left edge to past the middle
    await c.send("Input.dispatchTouchEvent", {type: "touchStart", touchPoints: [{x: 6, y: 420}]});
    for (let x = 20; x <= 240; x += 20){ await c.send("Input.dispatchTouchEvent", {type: "touchMove", touchPoints: [{x, y: 420}]}); await p.waitForTimeout(12); }
    await c.send("Input.dispatchTouchEvent", {type: "touchEnd", touchPoints: []});
    if (thenBack != null){ await p.waitForTimeout(thenBack); await p.goBack().catch(() => {}); }
    await p.waitForTimeout(900); await settle(p); await c.detach().catch(() => {}); await noPf(p); };
  const title = p => p.evaluate(() => { const h = [...document.querySelectorAll("#app .scrbar h1")].find(e => e.offsetParent); return h ? h.textContent : "(no screen open)"; });   // the open screen, not one a tab keeps out of sight
  // iPhone: the on-screen Back stays in reach, no history step, and the app's swipe goes back one screen at a time
  const len0 = await page.evaluate(() => history.length);
  await prof("faq"); await settleNav(); await page.evaluate(() => window.scrollTo(0, 900)); await page.waitForTimeout(150);
  if (await page.evaluate(() => window.scrollY) < 100) out.push("FAQ too short to test scrolling");
  let e = await reach('#app .scrbar [data-act="back"]'); if (e) out.push("FAQ: " + e);
  const guarded = () => page.evaluate(() => !!(history.state && history.state.hy));   // the app's guard step is the current history entry
  if (await guarded() || await page.evaluate(() => history.length) !== len0) out.push("iPhone: an open screen sits on a history step (that switches on iOS's own swipe-Back on top of the app's)");
  await swipeBack(page); if ((await title(page)) !== "Help and support") out.push("iPhone: one swipe from the FAQ landed on \"" + (await title(page)) + "\", not Help and support"); await toTop(); if (!(await page.isVisible("#tabbar"))) out.push("iPhone: the swipe left the app");
  await toTop(); await profile(page); await settleNav();
  await page.click('[data-scr="set-acct"]'); await settleNav(); await page.waitForTimeout(300); await page.click('[data-scr="set-profile"]'); await settleNav(); await page.waitForTimeout(300);
  if ((await title(page)) !== "Body and goals") out.push("could not open Profile > Account and profile > Body and goals (" + (await title(page)) + ")");
  await swipeBack(page); if ((await title(page)) !== "Account and profile") out.push("iPhone: one swipe from Body and goals landed on \"" + (await title(page)) + "\", not Account and profile");
  await swipeBack(page); if ((await title(page)) !== "Profile") out.push("iPhone: the second swipe landed on \"" + (await title(page)) + "\", not Profile");
  await swipeBack(page); if (await page.$(".scrbar")) out.push("iPhone: the third swipe left Profile open");
  if (await guarded() || await page.evaluate(() => history.length) !== len0) out.push("iPhone: a history step was left behind after the screens closed");
  await tab("activities"); await page.waitForSelector(".actc", {timeout: 5000}); await page.click(".actc >> nth=0"); await page.waitForSelector(".adet-h"); await settleNav();
  await page.evaluate(() => window.scrollTo(0, 700)); await page.waitForTimeout(150);
  if (await page.evaluate(() => window.scrollY) > 100){ e = await reach('[data-act="actback"]'); if (e) out.push("workout: " + e); }
  await swipeBack(page); if (await page.$(".adet-h")) out.push("iPhone: the swipe left the workout open"); if (!(await page.isVisible("#tabbar"))) out.push("iPhone: the swipe on a workout left the app");
  // Android: the phone's own Back closes the open screen, and a swipe with the phone's Back on the same gesture is one Back
  const actx = await browser.newContext({viewport: {width: 390, height: 844}, userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36 Playwright MilesetTest", deviceScaleFactor: 2, isMobile: true, hasTouch: true, storageState: await ctx.storageState()});
  await actx.addInitScript(() => { try { localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-nonew", "1"); } catch(e){} });
  try {
    const ap = await actx.newPage(), atab = async t => { await noTip(ap); await unfold(ap); await ap.click('#tabbar [data-tab="' + t + '"]'); await ap.waitForTimeout(400); };
    // a screen from the Profile sheet: an open screen covers the header with its own Back bar, so go Back to reach the button
    const ahome = async () => { for (let i = 0; i < 6 && !(await ap.isVisible('[data-act="profile"]:visible')) && await ap.$('.scrbar [data-act="back"]:visible'); i++){ await ap.click('.scrbar [data-act="back"]:visible'); await ap.waitForTimeout(350); await settle(ap); } };
    const aprof = async (...rows) => { await ahome(); await profile(ap); await settle(ap); for (const r of rows){ await ap.click(r + ":visible"); await ap.waitForTimeout(300); await settle(ap); } };
    await ap.goto(SITE, {waitUntil: "domcontentloaded"}); await ap.waitForSelector("#tabbar", {state: "visible", timeout: 20000});
    await aprof('[data-scr="set-help"]', '[data-scr="faq"]');
    await ap.goBack(); await ap.waitForTimeout(600); await settle(ap); await noPf(ap);
    if ((await title(ap)) !== "Help and support") out.push("the phone's Back on the FAQ landed on \"" + (await title(ap)) + "\", not Help and support"); if (!(await ap.isVisible("#tabbar"))) out.push("the phone's Back left the app");
    await atab("activities"); await ap.waitForSelector(".actc", {timeout: 5000}); await ap.click(".actc >> nth=0"); await ap.waitForSelector(".adet-h"); await settle(ap);
    await ap.goBack(); await ap.waitForTimeout(600); await settle(ap); await noPf(ap);
    if (await ap.$(".adet-h")) out.push("the phone's Back left the workout open"); if (!(await ap.isVisible("#tabbar"))) out.push("the phone's Back left the app");
    for (const gap of [350, 1]){   // the phone's Back landing after the app's swipe, then before it
      await aprof();
      await ap.click('[data-scr="set-acct"]'); await settle(ap); await ap.waitForTimeout(300); await ap.click('[data-scr="set-profile"]'); await settle(ap); await ap.waitForTimeout(300);
      await swipeBack(ap, gap);
      if ((await title(ap)) !== "Account and profile") out.push("a swipe with the phone's Back " + (gap > 1 ? "after" : "before") + " it landed on \"" + (await title(ap)) + "\", not Account and profile (two Backs for one gesture)");
    }
    // a fast tab switch right after closing and reopening screens must never walk the history out of the app
    await aprof('[data-scr="set-help"]', '[data-scr="faq"]'); await atab("plan"); await atab("today"); await atab("today");
    await atab("today"); await ap.waitForTimeout(500);
    if (!(await ap.isVisible("#tabbar"))) out.push("quick tab switches with a screen open walked out of the app (" + ap.url() + ")");
  } finally { await actx.close().catch(() => {}); }
  await page.goto(SITE, {waitUntil: "domcontentloaded"}).catch(() => {}); await page.waitForSelector("#tabbar", {state: "visible", timeout: 20000}).catch(() => {});
  if (out.length) throw new Error(out.join("; ")); return "iPhone: no history step, one swipe = one screen back · Android: phone Back closes screens, a swipe plus Back is one Back";
}, {needs: "Log a workout (with rep pace)"});
await check("Mobile sweep: every button on every tab does something", async () => {
  const r = await page.evaluate(async () => { const src = await (await fetch(location.href.split("#")[0], {cache: "no-store"})).text(); return src; }).then(async src => {
    const dead = new Set();
    for (const t of ["today", "plan", "activities", "training", "recovery", "food"]){ await tab(t); await settleNav();
      const acts = await page.$$eval("#app [data-act], #tabbar [data-tab]", es => es.filter(e => e.offsetParent).map(e => e.dataset.act || ""));
      for (const a of acts) if (a && src.split('"' + a + '"').length - src.split('data-act="' + a + '"').length < 1 && !src.includes('[data-act="' + a + '"]')) dead.add(t + ": " + a);   // the name must appear somewhere besides the buttons themselves (its handler)
      const links = await page.$$eval("#app a[href]", es => es.map(e => e.getAttribute("href")));
      for (const h of links) if (!/^(https?:|mailto:|tel:|sms:|\/|#[a-z])/i.test(h)) dead.add(t + ": link " + h); }
    return [...dead]; });
  await tab("today"); if (r.length) throw new Error("buttons with no handler: " + r.join(", ")); return "6 tabs: every button has a handler, every link a real target";
});
await check("Log out and back in (data kept)", async () => {
  await open("fuel"); const before = await page.locator(".card:has(.fdate) .fl li").count(); await back();
  // Dec 15: Log out asks first; Cancel keeps you logged in, Log out in the sheet logs out
  await settings(); await page.click('[data-act="logout"]'); await page.waitForSelector(".sheet.lgout", {timeout: 5000});
  await page.click('.sheet.lgout [data-act="close"]'); await page.waitForSelector(".sheet.lgout", {state: "detached", timeout: 5000});
  if (await page.$(".welcome h1")) throw new Error("Cancel on the log-out question logged out anyway");
  await page.click('[data-act="logout"]'); await page.waitForSelector(".sheet.lgout", {timeout: 5000});
  await page.click('.sheet.lgout [data-act="logoutgo"]'); await page.waitForSelector(".welcome h1", {timeout: 10000});
  await page.click('[data-act="authlogin"]'); await page.waitForSelector("#a-remember", {timeout: 5000});
  if (!(await page.isChecked("#a-remember"))) throw new Error("Remember me box isn't ticked to start"); await page.fill("#a-email", email); await page.fill("#a-pass", pass); await page.click('#authform [type="submit"]');
  // Dec 22: say what is on screen when Today never comes (this check failed on and off with only "Timeout", which named nothing)
  await page.waitForSelector(".dhero", {timeout: 15000}).catch(async () => { const st = await page.evaluate(() => { const v = s => { const e = document.querySelector(s); return e ? e.value !== undefined ? String(e.value.length) : e.textContent.trim() : "-"; };
      return {welcome: !!document.querySelector(".welcome h1"), form: !!document.querySelector("#authform"), err: v("#authform .err"), email: v("#a-email"), pass: v("#a-pass"), token: !!localStorage.getItem("hp-token"), toast: v(".toast"), at: location.hash, sees: document.body.innerText.replace(/\s+/g, " ").slice(0, 90)}; });
    throw new Error("Today didn't open after logging back in: " + JSON.stringify(st)); });
  await page.waitForTimeout(800);
  await open("fuel"); const after = await page.locator(".card:has(.fdate) .fl li").count(); await back(); const w = SMOKE ? "not checked (smoke run skips Weigh-in)" : !results.some(r => r.startsWith("✅ Weigh-in")) ? "not checked (Weigh-in didn't pass)" : (await openWeight(), await page.waitForSelector(".wrow b", {timeout: 8000}).then(() => page.innerText(".wrow b"), async () => { if (new Date().toDateString() !== runDay) return "not checked (the run crossed midnight, so today has no weigh-in yet)"; throw new Error("Weigh-in row is missing on the weight screen after logging back in"); })); if (!w.startsWith("not checked")) await back();
  if (after !== before) throw new Error("food items " + before + " → " + after); return after + " food items, weight " + w;
});
await check("Delete account", async () => {
  await settings(); await open("set-acct"); await open("set-account"); await page.click('[data-act="delacct"]'); await page.click('[data-act="delacctgo"]');   // iOS build 2: the button opens a sheet that lists what goes, then "Delete my account for good"
  await page.waitForSelector(".welcome h1", {timeout: 10000});
  await page.click('[data-act="authlogin"]'); await page.fill("#a-email", email); await page.fill("#a-pass", pass); await page.click('#authform [type="submit"]');
  await page.waitForSelector("#authform .err:not(:empty)", {timeout: 10000}); return await page.innerText("#authform .err");
});
if (consoleErrors.length) fail("No JavaScript errors", consoleErrors.slice(0, 5).join(" | ")); else ok("No JavaScript errors");
await browser.close();
const summary = "## Hybrid browser test\n\n" + results.map(r => "- " + r).join("\n") + "\n";
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
if (SMOKE) console.log("smoke run: " + smokeSkipped + " longer checks left to the nightly run");
console.log("\n" + (problems.length ? problems.length + " problem(s)" : "All browser checks passed.") + (notRun.length ? " · " + notRun.length + " not run (they continue from a failed check)" : "") + (recoveries ? " · recovered " + recoveries + " time(s)" : ""));
if (problems.length){ for (const p of problems) console.log("::error::" + p); process.exit(1); }
