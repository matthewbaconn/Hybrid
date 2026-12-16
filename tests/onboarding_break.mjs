// Try to break the signed-out start, sign-up and first-run screens (Dec 15, 2026; Matthew: "try every which way to break it and
// confuse the app"). Real-visitor browser (navigator.webdriver false), API mocked, no real account. Each case checks: no page error,
// no sideways scroll, and the screen it should land on.
//   node tests/onboarding_break.mjs
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = process.env.ROOT || path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const PORT = 8241, BASE = "http://localhost:" + PORT + "/index.html";
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(PORT);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const b = await chromium.launch(process.env.CHROME ? {executablePath: process.env.CHROME} : {});

/* opt: theme, width, slow (ms added to every API answer), signupFail, profileFail (first PUT fails), profile (an account with a plan),
   pending (an unsaved plan left on this phone), token (already signed in) */
async function open(opt = {}, q = ""){
  const ctx = await b.newContext({viewport: {width: opt.width || 393, height: 800}, isMobile: true, hasTouch: true, colorScheme: opt.theme || "light"});
  const p = await ctx.newPage(); const st = {puts: 0, signups: 0, errors: []};
  await p.addInitScript(o => { try { Object.defineProperty(Navigator.prototype, "webdriver", {get: () => false, configurable: true});
    if (!sessionStorage.getItem("brk-init")){ sessionStorage.setItem("brk-init", "1");
      localStorage.setItem("hy-theme", o.theme || "light"); sessionStorage.setItem("hp-intro-seen", "1");
      if (o.pending) localStorage.setItem("hp-pending", JSON.stringify(o.pending));
      if (o.token) localStorage.setItem("hp-token", "test-token"); } } catch(e){} }, opt);
  p.on("pageerror", e => { st.errors.push(e.message); });
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo|connect\.facebook|accounts\.google|appleid\.cdn/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, async r => {
    const u = new URL(r.request().url()), m = r.request().method();
    if (opt.slow) await new Promise(res => setTimeout(res, opt.slow));
    if (u.pathname === "/api/founding") return r.fulfill({json: {left: 41}});
    if (u.pathname === "/api/signup"){ st.signups++; return opt.signupFail ? r.fulfill({status: 400, json: {error: "That email already has an account. Log in instead."}}) : r.fulfill({json: {token: "test-token"}}); }
    if (u.pathname === "/api/login") return r.fulfill({json: {token: "test-token"}});
    if (u.pathname === "/api/me"){ if (!(r.request().headers().authorization || "").includes("test-token")) return r.fulfill({status: 401, json: {error: "Log in again."}});
      return r.fulfill({json: {user: {id: 7, name: "Test", email: "test@example.com", terms_at: "2026-12-15"}, profile: st.saved || opt.profile || null}}); }
    if (u.pathname === "/api/profile" && m === "PUT"){ st.puts++; if (opt.profileFail && st.puts === 1) return r.fulfill({status: 500, json: {error: "Could not save. Try again."}});
      st.saved = JSON.parse(r.request().postData() || "{}").profile; return r.fulfill({json: {ok: true}}); }
    return r.fulfill({json: {}}); });
  await p.goto(BASE + q); await p.waitForTimeout(300);
  return {ctx, p, st};
}
const tap = (p, sel) => p.evaluate(s => { const n = document.querySelector(s); if (!n) throw new Error("missing " + s); n.click(); }, sel);
const has = async (p, sel) => (await p.locator(sel).count()) > 0;
const wait = (p, sel, ms = 8000) => p.waitForSelector(sel, {timeout: ms}).then(() => true, () => false);
const tabsShown = p => p.evaluate(() => { const n = document.getElementById("tabbar"); return !!n && !n.hidden; });
const noSideways = p => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
const done = async (name, o) => { t(o.st.errors.length === 0, name + ": no page errors" + (o.st.errors.length ? " (" + o.st.errors[0] + ")" : "")); await o.ctx.close(); };
const START = ".welcome h1", GO = '.welcome [data-act="d1"]';
async function pickAndGo(p, picks = ["run", "strength"]){
  for (const v of picks) await tap(p, '.welcome [data-act="intent"][data-v="' + v + '"]');
  await tap(p, GO); await wait(p, ".d1 #d1-goals");
}
async function answer(p){
  if (await has(p, '.d1 [data-act="d1pick"][data-k="sport"][data-v="run"]')) await tap(p, '.d1 [data-act="d1pick"][data-k="sport"][data-v="run"]');
  if (await has(p, '.d1 [data-act="d1pick"][data-k="goal"]') && !(await has(p, '.d1 [data-act="d1pick"][data-k="goal"][aria-pressed="true"]'))) await tap(p, '.d1 [data-act="d1pick"][data-k="goal"]');
  if (await has(p, '.d1 [data-act="d1pick"][data-k="lifts"]') && !(await has(p, '.d1 [data-act="d1pick"][data-k="lifts"][aria-pressed="true"]'))) await tap(p, '.d1 [data-act="d1pick"][data-k="lifts"][data-v="2"]');
  if (await has(p, '.d1 [data-act="d1show"][disabled]') && await has(p, '.d1 [data-act="d1lift"]')){ await tap(p, '.d1 [data-act="d1lift"]'); await tap(p, '.d1 [data-act="d1pick"][data-k="lifts"][data-v="0"]'); }
}
async function toWeek(p){ await answer(p); await tap(p, '.d1 [data-act="d1show"]'); await wait(p, '.d1lock, [data-act="d1bodyskip"]');
  if (await has(p, '[data-act="d1bodyskip"]')) await tap(p, '[data-act="d1bodyskip"]');   // a lose-weight pick asks weight and goal first (optional)
  return wait(p, ".d1lock"); }
async function toSignup(p){ await toWeek(p); await tap(p, '[data-act="d1save"]'); return wait(p, "#authform"); }
async function signUp(p){ await p.fill("#a-email", "test@example.com"); await p.fill("#a-pass", "a-long-test-password-1"); if (await has(p, "#a-agree")) await p.check("#a-agree"); await p.click('#authform [type="submit"]'); }

try {
  for (const theme of ["light", "dark"]) for (const width of [393, 320]){
    const tag = theme + " " + width + "px";
    // 1. the whole way through, checking each screen fits the phone
    { const o = await open({theme, width}), p = o.p;
      t(await wait(p, START), tag + ": opens on the start page");
      t(await noSideways(p), tag + ": start page fits the width");
      await pickAndGo(p); t(await noSideways(p), tag + ": quick answers fit the width");
      t(await toWeek(p), tag + ": week 1 shows"); t(await noSideways(p), tag + ": week 1 fits the width");
      await tap(p, '[data-act="d1save"]'); t(await wait(p, "#authform"), tag + ": unlock opens sign-up"); t(await noSideways(p), tag + ": sign-up fits the width");
      await signUp(p); t(await wait(p, ".dask"), tag + ": days screen after sign-up"); t(await noSideways(p), tag + ": days screen fits the width");
      await tap(p, '.dask [data-act="dasksave"]'); t(await wait(p, "#tabbar:not([hidden])"), tag + ": lands in the app");
      t(o.st.puts === 1, tag + ": the plan is saved once");
      await done(tag + " full path", o); }
  }

  // 1b. each step slides in (forward one way, Back the other); a tap on a choice redraws in place without sliding
  { const o = await open(), p = o.p, cls = () => p.evaluate(() => (document.querySelector("#app .view") || {}).className || "");
    await tap(p, '.welcome [data-act="intent"][data-v="run"]'); t(!/nav-/.test(await cls()), "a tap on a choice doesn't slide the page");
    await tap(p, GO); await wait(p, ".d1 #d1-goals"); t(/nav-fwd/.test(await cls()), "Create my plan slides the next step in");
    await p.waitForTimeout(700); t(await p.evaluate(() => getComputedStyle(document.querySelector("#app .view")).animationName) === "none", "the slide is let go once it ends, so logos keep the page colour behind them");
    await tap(p, '.d1 [data-act="d1pick"][data-k="goal"]'); t(!/nav-/.test(await cls()), "a choice on quick answers doesn't slide");
    await tap(p, '.d1 [data-act="prev"]'); await wait(p, START); t(/nav-back/.test(await cls()), "Back slides the other way");
    await done("slides", o); }
  { const o = await open(), p = o.p; await p.emulateMedia({reducedMotion: "reduce"}); await p.reload(); await wait(p, START);
    await tap(p, '.welcome [data-act="intent"][data-v="run"]'); await tap(p, GO); await wait(p, ".d1 #d1-goals");
    t(!/nav-/.test(await p.evaluate(() => document.querySelector("#app .view").className)), "reduced motion: no slide");
    await done("reduced motion", o); }

  // 2. refresh on every step
  { const o = await open(), p = o.p; await pickAndGo(p); await p.reload(); t(await wait(p, START), "refresh on quick answers: back to the start page"); await done("refresh quick answers", o); }
  { const o = await open(), p = o.p; await pickAndGo(p); await toWeek(p); await p.reload(); t(await wait(p, START), "refresh on week 1: back to the start page");
    t(!(await p.locator(GO).isEnabled()) && !(await has(p, "text=Save my plan")), "after a refresh the old plan adds no second button"); await done("refresh week", o); }
  { const o = await open(), p = o.p; await pickAndGo(p); await toSignup(p); await p.reload(); t(await wait(p, START), "refresh on sign-up: back to the start page"); await done("refresh sign-up", o); }
  { const o = await open(), p = o.p; await pickAndGo(p); await toSignup(p); await signUp(p); await wait(p, ".dask"); await p.reload();
    t(await wait(p, ".dask"), "refresh on the days screen: the days screen again, plan still not lost");
    t(!(await tabsShown(p)), "refresh on the days screen: no tabs before the days are picked");
    await tap(p, '.dask [data-act="dasksave"]'); t(await wait(p, "#tabbar:not([hidden])"), "then it finishes into the app"); await done("refresh days", o); }

  // 3. browser Back and Forward, leaving and coming back
  { const o = await open(), p = o.p; await pickAndGo(p); await p.goBack().catch(() => {}); await p.goForward().catch(() => {}); await p.waitForTimeout(500);
    if (!p.url().startsWith("http")) await p.goto(BASE);
    t(await wait(p, START), "browser Back then Forward: the start page"); await done("back/forward", o); }
  { const o = await open(), p = o.p; await pickAndGo(p); await p.goto("about:blank"); await p.goto(BASE); t(await wait(p, START), "leave mid-way and come back: the start page"); await done("leave and return", o); }

  // 4. double taps, picking then unpicking
  { const o = await open(), p = o.p;
    await tap(p, '.welcome [data-act="intent"][data-v="run"]'); await tap(p, '.welcome [data-act="intent"][data-v="run"]');
    t(!(await p.locator(GO).isEnabled()), "pick then unpick: the button turns off again");
    await tap(p, '.welcome [data-act="intent"][data-v="hyrox"]'); await p.locator(GO).dblclick();
    t(await wait(p, ".d1 #d1-goals"), "double tap on Create my plan: one step forward");
    for (const v of ["hyrox", "run", "bike", "run"]) await tap(p, '.d1 [data-act="intent"][data-v="' + v + '"]');
    t(await p.locator('.d1 [data-act="intent"][aria-pressed="true"]').count() === 1, "picking and unpicking on the next screen keeps the right ones");
    await tap(p, '.d1 [data-act="intent"][data-v="bike"]');
    t(await p.locator('.d1 [data-act="intent"][aria-pressed="true"]').count() === 0, "unpicking every goal there doesn't break the screen");
    await tap(p, '.d1 [data-act="intent"][data-v="run"]'); await tap(p, '.d1 [data-act="intent"][data-v="swim"]');
    t(await has(p, "text=Which one is your main race?"), "two sports ask for the main race");
    await answer(p); await p.locator('.d1 [data-act="d1show"]').dblclick(); t(await wait(p, ".d1lock"), "double tap on Create my plan there: week 1");
    await tap(p, '[data-act="d1save"]'); await wait(p, "#authform");
    await p.fill("#a-email", "test@example.com"); await p.fill("#a-pass", "a-long-test-password-1"); if (await has(p, "#a-agree")) await p.check("#a-agree");
    await p.locator('#authform [type="submit"]').dblclick(); await wait(p, ".dask");
    t(o.st.signups === 1, "double tap on sign-up: one account");
    await p.locator('.dask [data-act="dasksave"]').dblclick(); await wait(p, "#tabbar:not([hidden])");
    t(o.st.puts === 1, "double tap on Build my plan: saved once"); await done("double taps", o); }

  // 5. Back inside the flow keeps answers; Log in and back again
  { const o = await open(), p = o.p; await pickAndGo(p, ["run", "lose"]); await tap(p, '.d1 [data-act="prev"]'); await wait(p, START);
    t(await p.locator('.welcome [data-act="intent"][aria-pressed="true"]').count() === 2, "Back to the start page keeps both picks");
    await tap(p, '.welcome [data-act="authlogin"]'); t(await wait(p, "#authform"), "Log in opens the log-in form");
    await tap(p, '[data-act="authback"]'); t(await wait(p, START), "Back from log in: the start page");
    t(await p.locator('.welcome [data-act="intent"][aria-pressed="true"]').count() === 2, "the picks are still there");
    await tap(p, GO); await wait(p, ".d1 #d1-goals"); await toWeek(p); await tap(p, '[data-act="d1back"]');
    t(await wait(p, '[data-act="d1bodyback"]'), "Change my answers with Lose weight: back to weight and goal first");
    await tap(p, '[data-act="d1bodyback"]');
    t(await wait(p, ".d1 #d1-goals"), "Change my answers: back to the quick answers");
    t(await p.locator('.d1 [data-act="d1pick"][data-k="lifts"][aria-pressed="true"]').count() === 1, "the answers are kept"); await done("back and log in", o); }

  // 6. an unsaved plan left on this phone from before
  { const o = await open({pending: {goal: "half", days: [1, 3, 5, 6], longDay: 6, lifts: 2}}), p = o.p;
    t(await wait(p, START), "an old unsaved plan: still the start page");
    t(!(await has(p, "text=Save my plan")) && !(await has(p, "text=Start a new plan")), "no Save my plan or Start a new plan");
    t(!(await p.locator(GO).isEnabled()), "the button still waits for picks"); await done("old pending plan", o); }

  // 7. website and ad links all land on the start page
  for (const [q, pick] of [["?goal=half&src=home", "run"], ["?goal=fit-lose", "lose"], ["?goal=fit-gain", "strength"], ["?goal=hyrox", "hyrox"], ["?goal=tri_sprint", "tri"], ["?goal=swim", "swim"], ["?go=plan", null], ["?src=ig_intro_ad", null], ["?fr=week", null], ["?goal=marathon&gt=12600", "run"], ["?goal=nonsense", null], ["#today", null], ["?sample=1", null]]){
    const o = await open({}, q), p = o.p;
    t(await wait(p, START), q + ": the start page");
    if (pick) t(await p.locator('.welcome [data-act="intent"][data-v="' + pick + '"][aria-pressed="true"]').count() === 1, q + ": " + pick + " is ticked");
    t(!(await tabsShown(p)), q + ": no app tabs"); await done(q, o); }

  // 8. already signed in with a plan: straight to the app, never the start page
  { const day = new Date().toISOString().slice(0, 10), prof = {name: "Alex", start: day, built: day, raceDate: "2027-04-20", goal: "half", days: [1, 3, 5, 6], longDay: 6, lifts: 2, sex: "m", wt: 170, goalWt: 170, age: 30, ht: 70, act: "mod", runDays: [1, 3, 5, 6], liftDays: [2, 4]};
    const o = await open({token: true, profile: prof}), p = o.p;
    t(await wait(p, "#tabbar:not([hidden])"), "already signed in: the app opens"); t(!(await has(p, START)), "already signed in: no start page"); await done("signed in", o);
    const o2 = await open({token: true, profile: prof}, "?goal=half&src=home"), p2 = o2.p;
    t(await wait(p2, "#tabbar:not([hidden])"), "signed in with a website link: still the app"); await done("signed in link", o2); }

  // 9. slow network, a sign-up the server refuses, a save that fails once
  { const o = await open({slow: 2500}), p = o.p; t(await wait(p, START), "slow network: the start page shows at once");
    await pickAndGo(p); await toSignup(p); await signUp(p); t(await wait(p, ".dask", 20000), "slow network: sign-up still reaches the days screen");
    await tap(p, '.dask [data-act="dasksave"]'); t(await has(p, '.dask [data-act="dasksave"][disabled]'), "slow network: Build my plan shows it's working");
    t(await wait(p, "#tabbar:not([hidden])", 20000), "slow network: lands in the app"); await done("slow", o); }
  { const o = await open({signupFail: true}), p = o.p; await pickAndGo(p); await toSignup(p); await signUp(p); await p.waitForTimeout(800);
    t(await has(p, "#authform") && /already has an account/.test(await p.locator("#authform").innerText()), "email already used: stays on sign-up with the reason"); await done("signup refused", o); }
  { const o = await open({profileFail: true}), p = o.p; await pickAndGo(p); await toSignup(p); await signUp(p); await wait(p, ".dask");
    await tap(p, '.dask [data-act="dasksave"]'); await p.waitForTimeout(600);
    t(await has(p, ".dask") && /Could not save/.test(await p.locator(".dask").innerText()), "a failed save: the reason shows, nothing lost");
    await tap(p, '.dask [data-act="dasksave"]'); t(await wait(p, "#tabbar:not([hidden])"), "tapping again saves it"); await done("save fails once", o); }

  // 10. days screen limits
  { const o = await open(), p = o.p; await pickAndGo(p); await toSignup(p); await signUp(p); await wait(p, ".dask");
    for (let i = 0; i < 7; i++) if (await has(p, '.dask [data-v="' + i + '"][aria-pressed="true"]')) await tap(p, '.dask [data-v="' + i + '"]');
    t(!(await p.locator('.dask [data-act="dasksave"]').isEnabled()), "no days picked: Build my plan waits");
    for (let i = 0; i < 7; i++) await tap(p, '.dask [data-v="' + i + '"]');
    t(!(await p.locator('.dask [data-act="dasksave"]').isEnabled()), "all 7 days: Build my plan waits (3 to 6)");
    await tap(p, '.dask [data-v="6"]'); await tap(p, '.dask [data-v="5"]'); await tap(p, '.dask [data-v="0"]'); // Tue-Fri left
    await tap(p, '.dask [data-act="dasksave"]'); await wait(p, "#tabbar:not([hidden])");
    t(o.st.saved && [1, 2, 3, 4].includes(o.st.saved.longDay) && JSON.stringify(o.st.saved.days) === "[1,2,3,4]", "weekdays only: the long day moves onto one of them");
    await done("days limits", o); }
} finally { await b.close(); srv.close(); }
console.log(bad ? bad + " problem(s)" : "onboarding break test: all checks pass");
process.exit(bad ? 1 : 0);
