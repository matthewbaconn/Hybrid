// Edge-case & stress checks for Option A Guided Onboarding, sign-up, and pending plan recovery.
//   node tests/onboarding_break.mjs
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
import {fileURLToPath} from "node:url";
const root = process.env.ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const PORT = 8241, BASE = "http://localhost:" + PORT + "/index.html";
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(PORT);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const b = await chromium.launch(process.env.CHROME ? {executablePath: process.env.CHROME} : {});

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

async function startGuided(p, picks = ["run", "strength"]){
  await tap(p, GO); await wait(p, "#obg-h");
  for (const v of picks) await tap(p, '.ob-list [data-act="gpick"][data-v="' + v + '"]');
}
// Build 11 Option A: the questions end on the "Save your plan" sheet (A06); email opens the account form
async function finishGuidedToSheet(p){
  for (const end = Date.now() + 20000; Date.now() < end;){   // by the clock: the building ring and "Your plan is ready" come before the sheet (Jan 1, 2027)
    if (await has(p, '.ob-sheet')) return true;
    if (await has(p, '.obg-foot [data-act="gnext"][disabled]')){
      if (await has(p, '.ob-list [data-act="gpick"]')) await tap(p, '.ob-list [data-act="gpick"]');
    }
    if (await has(p, '.obg-foot [data-act="gnext"]')) await tap(p, '.obg-foot [data-act="gnext"]');
    await p.waitForTimeout(120);
  }
  return wait(p, '.ob-sheet', 10000);
}
async function toSignup(p){ await finishGuidedToSheet(p); await tap(p, '[data-act="authemail"]'); return wait(p, "#authform #a-email"); }
// after the account: watches (and the iOS primers in the app), then Today
async function finishPost(p){
  // by the clock, not a number of tries: on a slow runner 16 tries ran out with a screen still to tap (Dec 23)
  for (const end = Date.now() + 30000; Date.now() < end;){
    if (await tabsShown(p)) return true;
    for (const sel of ['[data-act="gnotifskip"]', '[data-act="gahskip"]', '.obg-foot [data-act="gnext"]:not([disabled])']) if (await has(p, sel)){ await tap(p, sel).catch(() => {}); break; }
    await p.waitForTimeout(250);
  }
  return wait(p, "#tabbar:not([hidden])", 10000);
}
async function signUp(p){ await p.fill("#a-email", "test@example.com"); await p.fill("#a-pass", "Long-Test-Pass-1!"); await p.fill("#a-name", "Test"); if (await has(p, "#a-agree")) await p.check("#a-agree"); await p.click('#authform [type="submit"]'); }

try {
  for (const theme of ["light", "dark"]) for (const width of [393, 320]){
    const tag = theme + " " + width + "px";
    const o = await open({theme, width}), p = o.p;
    t(await wait(p, START), tag + ": opens on welcome");
    t(await noSideways(p), tag + ": welcome fits width");
    await startGuided(p); t(await noSideways(p), tag + ": train screen fits width");
    t(await finishGuidedToSheet(p), tag + ": Save your plan sheet shows"); t(await noSideways(p), tag + ": sheet fits width");
    await tap(p, '[data-act="authemail"]'); t(await wait(p, "#authform #a-email"), tag + ": sign-up opens"); t(await noSideways(p), tag + ": sign-up fits width");
    await signUp(p); t(await finishPost(p), tag + ": watches, the ring and the plan, then lands in the app");
    t(o.st.puts === 1, tag + ": saved once");
    await done(tag + " full path", o);
  }

  // Transitions: forward slide, no slide on choice tap, backward slide
  { const o = await open(), p = o.p, cls = () => p.evaluate(() => ((document.querySelector("#app .view") || {}).className || "") + (document.querySelector(".nav-old.under") ? " push-fwd" : "") + (document.querySelector(".nav-old.over") ? " push-back" : ""));   // Dec 21: a step change is a full iOS push (the old step slides under or off)
    await tap(p, GO); await wait(p, "#obg-h"); t(/nav-fwd|push-fwd/.test(await cls()), "Get started slides train screen in");
    await p.waitForTimeout(400);
    await tap(p, '.ob-list [data-act="gpick"][data-v="run"]'); t(!/nav-|push-/.test(await cls()), "picking an item stays in place");
    await tap(p, '[data-act="gnext"]'); await wait(p, '[data-act="gpick"][data-k="goal"]'); t(/nav-fwd|push-fwd/.test(await cls()), "Continue slides next screen in");
    await p.waitForTimeout(400);
    await tap(p, '[data-act="gback"]'); await wait(p, '#obg-h'); t(/nav-back|push-back/.test(await cls()), "Back slides previous screen in");
    await done("slides", o); }

  // Reduced motion
  { const o = await open(), p = o.p; await p.emulateMedia({reducedMotion: "reduce"}); await p.reload(); await wait(p, START);
    await tap(p, GO); await wait(p, "#obg-h");
    t(!/nav-/.test(await p.evaluate(() => document.querySelector("#app .view").className)), "reduced motion: no slide");
    await done("reduced motion", o); }

  // Refresh resilience & Lose weight immediate weight wheels
  { const o = await open(), p = o.p;
    await startGuided(p, ["lose"]);
    await tap(p, '[data-act="gnext"]'); await wait(p, "#wh-cur");
    t(await has(p, "#wh-cur") && await has(p, "#wh-goal"), "Lose weight opens weight scroll wheels immediately next");
    // Dec 21 (polish A): a refresh comes back to the same screen with the same answers (kept on the phone only, hp-obdraft)
    await p.reload(); t(await wait(p, "#wh-cur") && await has(p, "#wh-goal"), "refresh mid-flow: back on the same screen with the answers");
    await done("weight and refresh", o); }

  // Since January 1 their first week leads straight to the account, with no offer in between. A refresh there keeps the answers, never back to the first question
  { const o = await open(), p = o.p;
    await startGuided(p, ["run"]); let offer = false;
    for (let i = 0; i < 14 && !await has(p, ".ob-sheet"); i++){ if (await has(p, ".obg-build")){ await p.waitForTimeout(400); continue; } if (await has(p, '.obg-foot [data-act="gnext"][disabled]')) await tap(p, '.obg-race [data-act="gpick"]'); await tap(p, '.obg-foot [data-act="gnext"]'); await p.waitForTimeout(600); offer = offer || await has(p, ".obg-offer"); }
    t(await has(p, ".ob-sheet") && !offer, "the account comes right after their own first week, and no ended offer");
    await p.reload(); await wait(p, ".obg"); await p.waitForTimeout(600);
    t(await has(p, ".obg-ready .ob-week"), "refresh on the account sheet: back with their plan, not the first question");
    await done("account sheet refresh", o); }

  // Double taps & unpicking
  { const o = await open(), p = o.p;
    await tap(p, GO); await wait(p, "#obg-h");
    await tap(p, '.ob-list [data-act="gpick"][data-v="run"]');
    await tap(p, '.ob-list [data-act="gpick"][data-v="run"]');
    t(await p.locator('[data-act="gnext"]').isDisabled(), "pick then unpick disables Continue");
    await tap(p, '.ob-list [data-act="gpick"][data-v="run"]');
    await p.locator('[data-act="gnext"]').dblclick();
    t(await wait(p, '[data-act="gpick"][data-k="goal"]'), "double tap on Continue advances once");
    await toSignup(p); await p.fill("#a-email", "test@example.com"); await p.fill("#a-pass", "Long-Test-Pass-1!"); await p.fill("#a-name", "Test"); await p.check("#a-agree");
    await p.locator('#authform [type="submit"]').dblclick(); await finishPost(p);
    t(o.st.signups === 1 && o.st.puts === 1, "double tap sign-up creates one account and saves once");
    await done("double taps", o); }

  // Website & ad links
  for (const [q, pick] of [["?goal=half&src=home", "run"], ["?goal=fit-lose", "lose"], ["?goal=fit-gain", "strength"], ["?goal=hyrox", "hyrox"], ["?goal=tri_sprint", "tri"], ["?goal=swim", "swim"], ["?go=plan", null]]){
    const o = await open({}, q), p = o.p;
    t(await wait(p, START), q + ": lands on welcome");
    if (pick){ await tap(p, GO); await wait(p, "#obg-h"); t(await has(p, '.ob-list [data-act="gpick"][data-v="' + pick + '"][aria-pressed="true"]'), q + ": pre-selects " + pick); }
    t(!(await tabsShown(p)), q + ": no app tabs");
    await done(q, o);
  }

  // Slow network, signup 400, profile PUT fallback to daysAsk
  { const o = await open({signupFail: true}), p = o.p; await startGuided(p); await toSignup(p); await signUp(p); await p.waitForTimeout(600);
    t(await has(p, "#authform") && /already has an account/.test(await p.locator("#authform").innerText()), "signup fail stays on form with reason");
    await done("signup fail", o); }
  { const o = await open({profileFail: true}), p = o.p; await startGuided(p); await toSignup(p); await signUp(p); await wait(p, ".dask");
    t(await has(p, ".dask"), "profile PUT failure falls back safely to days recovery screen");
    await tap(p, '.dask [data-act="dasksave"]'); t(await wait(p, "#tabbar:not([hidden])"), "retry saves into the app");
    await done("profile fail recovery", o); }
} finally { await b.close(); srv.close(); }
console.log(bad ? bad + " problem(s)" : "onboarding break test: all checks pass");
process.exit(bad ? 1 : 0);
