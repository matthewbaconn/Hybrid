// The web app's iPhone buttons (Dec 31, 2026; Boss: "Yes, hold it to midnight"): the TestFlight beta until January 1, 2027, 00:00 New York
// time, then the App Store, by the clock alone: on a fresh open, and on a page left open or asleep through
// midnight. Nothing on screen says App Store before. The website's pages hold the same address.
// Mocks the API; no member data.   node tests/app_store_link.mjs   (SHOTS=<dir> also saves pictures)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), ".."), SRC = fs.readFileSync(path.join(root, "index.html"), "utf8"), SITE = fs.readFileSync(path.join(root, "home", "get-the-app.html"), "utf8");
const T = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json", ".woff2": "font/woff2"};
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const TF = "https://testflight.apple.com/join/yDUYpv7V", CARD = "https://testflight.apple.com/join/AbC123xY";
const appUrl = (/^const APP_STORE_URL = "([^"]*)"/m.exec(SRC) || [])[1], siteUrl = (/class="path main" href="([^"]*)"/.exec(SITE) || [])[1], siteOn = !/testflight/i.test(SITE);
t(appUrl !== undefined && appUrl === siteUrl, "the app and the website hold the same App Store address (" + (appUrl || "none yet") + ")");
t(siteOn === !!siteUrl, "the website's switch is on exactly when it has the address");
t(!appUrl || /^https:\/\/apps\.apple\.com\/[a-z]{2}\/app\/[^\/]+\/id\d{6,}$/.test(appUrl), "an address, when set, is a real App Store page address");
t(/APP_STORE_FROM = Date\.parse\("2027-01-01T05:00:00Z"\)/.test(SRC), "the web app switches at midnight New York time");
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  if (p === "/index.html"){ r.writeHead(200, {"content-type": "text/html"}); r.end(SRC); return; }
  fs.readFile(path.join(root, p), (e, b) => { r.writeHead(e ? 404 : 200, {"content-type": T[path.extname(p)] || "application/octet-stream"}); r.end(e ? "" : b); }); }).listen(8196);
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
const day = n => { const d = new Date(Date.now() + n * 864e5); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const profile = {name: "Casey", goal: "half", start: day(-9), raceDate: day(70), weekly: 20, longest: 8, prDist: "10k", prSec: 2910, weight: 178, lifts: 2, liftExp: "Some", days: [0, 1, 2, 3, 4, 5, 6], longDay: 6};
const SHOTS = process.env.SHOTS; if (SHOTS) fs.mkdirSync(SHOTS, {recursive: true});
const b = await chromium.launch();
async function open({at, member = false, card = false, native = false, query = ""} = {}){
  const ctx = await b.newContext({viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true, deviceScaleFactor: 2, userAgent: IPHONE, colorScheme: "dark"}), p = await ctx.newPage(); p.errs = []; p.left = [];
  p.on("pageerror", e => p.errs.push(e.message));
  if (native) await p.addInitScript(() => { window.Capacitor = {isNativePlatform: () => true, getPlatform: () => "ios"}; });
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo|connect\.facebook|accounts\.google/, r => r.abort());
  await ctx.route(/apps\.apple\.com|testflight\.apple\.com/, r => { p.left.push(r.request().url()); return r.fulfill({contentType: "text/html", body: "<title>Apple</title>"}); });
  await p.route(/workers\.dev|api\.milesetapp\.com/, r => { const u = new URL(r.request().url());
    if (member && u.pathname === "/api/me") return r.fulfill({json: {user: {id: "u1", name: "Casey", email: "c@t.test", terms_at: "2026-11-01T00:00:00Z"}, profile, activities: [], done: [], health: [], features: {}, ios_beta_url: card ? CARD : null,
      ai: {on: true, asked: true, needs: false, available: true}, health_link: {on: false}, strava: {available: true, connected: false}, garmin: {available: true, connected: false}}});
    return r.fulfill({json: {ok: true}}); });
  await ctx.addInitScript(m => { if (m) localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-ftour", "1"); }, member);
  await p.clock.install({time: Date.parse(at)}); await p.goto("http://localhost:8196/index.html" + query); await p.waitForTimeout(2200); return p; }
const shot = async (p, n) => { if (SHOTS) await p.screenshot({path: path.join(SHOTS, n + ".png")}); };
const BEFORE = "2027-01-01T04:59:20Z", AFTER = "2027-01-01T05:00:30Z", STORE = appUrl;
const btn = p => p.$eval("a.betabtn", e => [e.href, e.innerText.trim()]).catch(() => []);
const leave = (p, sel) => Promise.all([p.waitForURL(/apple\.com/, {timeout: 8000}), p.click(sel)]);
const healthBox = async p => { await p.evaluate(() => { const x = document.createElement("button"); x.dataset.act = "go"; x.dataset.scr = "set-watch"; document.querySelector(".view").appendChild(x); x.click(); }); await p.waitForTimeout(500); await p.locator('[data-act="ahweb"]').first().click(); await p.waitForTimeout(600); };
const boxBtn = p => p.$eval(".ahweb a[data-beta]", e => [e.href, e.innerText.trim()]);
const card = p => p.locator(".iosbeta").innerText().then(x => x.replace(/\s+/g, " "), () => "");
try {
  for (const [name, at, to, label] of [["before midnight", BEFORE, TF, "Get the iPhone beta"], ["after midnight", AFTER, STORE, "Get the iPhone app"]]){
    const live = at === AFTER, says = " (" + name + ")";
    { const p = await open({at}); const a = await btn(p); t(a[0] === to && a[1] === label, "start page button" + says + ": " + a.join(" ")); if (!live) t(!/app store/i.test(await p.evaluate(() => document.title + document.body.innerText + [...document.querySelectorAll("meta[content]")].map(m => m.content).join(" "))), "  nothing on the start page or in its search text says App Store");
      await shot(p, "start-" + (live ? "after" : "before")); await leave(p, "a.betabtn"); t(p.left[0] === to, "  tapping it opens " + to); t(!p.errs.length, "  no page errors " + p.errs); await p.context().close(); }
    { const p = await open({at, query: "?src=x-test-1&go=plan"}); if (live) await leave(p, "a.betabtn"); else { await p.click("a.betabtn"); await p.waitForTimeout(500); await leave(p, '[data-act="getappskip"]'); } t(p.left[0] === to, "ad visitor: " + (live ? "one tap opens the App Store" : "sign-up first, then Skip opens the right place") + says); await p.context().close(); }
    { const p = await open({at, member: true, card: true}); const c = await card(p); t(live ? /Mileset is on the App Store Download the iPhone app/.test(c) && !/beta|TestFlight/i.test(c) : /\(beta\) Get it in TestFlight/.test(c), "Today card" + says + ": " + c); if (!live) t(!/app store/i.test(await p.evaluate(() => document.body.innerText)), "  nothing on Today says App Store");
      const [pop] = await Promise.all([p.context().waitForEvent("page"), p.click('[data-act="iosbetago"]')]); await pop.waitForLoadState(); t(pop.url() === (live ? STORE : CARD), "  it opens " + (live ? STORE : "the saved beta link"));
      await p.evaluate(() => { const x = document.createElement("button"); x.dataset.act = "wnopen"; document.querySelector(".view").appendChild(x); x.click(); }); await p.waitForTimeout(500); const n = await p.locator(".wnew").innerText(); t(/Mileset is on the App Store/.test(n), "  What's new tells members");   /* the January 1 release goes live after midnight, so its line has no clock of its own */ await p.click('[data-act="wndone"]'); await p.waitForTimeout(500);
      await healthBox(p); const a = await boxBtn(p); t(a[0] === to && a[1] === label, "Apple Health box" + says + ": " + a.join(" ")); await shot(p, "health-" + (live ? "after" : "before")); t(!p.errs.length, "  no page errors " + p.errs); await p.context().close(); }
    { const p = await open({at, member: true}); t(await p.locator(".iosbeta").count() === 0, "no Today card while the server's card switch is off" + says); await p.context().close(); }
    { const p = await open({at, member: true, card: true, native: true}); t(await p.locator(".iosbeta,.betabtn").count() === 0, "never inside the iPhone app" + says); await p.context().close(); }
  }
  // the page is already open when midnight comes: it changes by itself, without a reload
  { const p = await open({at: BEFORE}); await p.clock.runFor(30000); t((await btn(p))[0] === TF, "left open, 10 seconds to midnight: still the beta"); await p.clock.runFor(20000); const a = await btn(p); t(a[0] === STORE && a[1] === "Get the iPhone app", "left open through midnight: the button changes by itself: " + a.join(" ")); await leave(p, "a.betabtn"); t(p.left[0] === STORE, "  and opens the App Store"); await p.context().close(); }
  { const p = await open({at: BEFORE, member: true, card: true}); await healthBox(p); t((await boxBtn(p))[0] === TF, "Apple Health box open before midnight: the beta"); await p.clock.runFor(60000); t((await boxBtn(p))[0] === STORE, "  the open box changes too"); await p.locator('.ahweb [data-act="close"]').click(); await p.context().close(); }
  { const p = await open({at: BEFORE, member: true, card: true}); await p.clock.runFor(60000); t(/on the App Store/.test(await card(p)) && !/beta|TestFlight/i.test(await card(p)), "Today card left open through midnight changes by itself"); t(!p.errs.length, "  no page errors " + p.errs); await p.context().close(); }
  // a phone asleep through midnight: its timers never ran, so coming back to the page switches it
  { const p = await open({at: BEFORE}); await p.clock.pauseAt(Date.parse("2027-01-01T04:59:40Z")); await p.evaluate(() => { const D = Date.now; Date.now = () => D() + 8 * 36e5; document.dispatchEvent(new Event("visibilitychange")); }); t((await btn(p))[0] === STORE, "asleep through midnight, then opened again: the App Store"); await p.context().close(); }
  // sign-up form opened from the beta button before midnight, finished after
  { const p = await open({at: BEFORE, query: "?src=x-test-1&go=plan"}); await p.click("a.betabtn"); await p.waitForTimeout(400); await p.clock.runFor(60000); await leave(p, '[data-act="getappskip"]'); t(p.left[0] === STORE, "sign-up opened before midnight, finished after: the App Store"); await p.context().close(); }
} catch(e){ console.log("FAIL " + e.message); bad++; }
await b.close(); srv.close(); console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
