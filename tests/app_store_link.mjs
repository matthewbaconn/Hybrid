// The web app's iPhone buttons (Dec 30, 2026): they offer the TestFlight beta until APP_STORE_URL in index.html holds Apple's address,
// then all of them open the App Store and none says beta. The website (home/launch.js) and the app must switch together, to one address.
// Mocks the API; no member data.   node tests/app_store_link.mjs   (SHOTS=<dir> also saves pictures)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), ".."), SRC = fs.readFileSync(path.join(root, "index.html"), "utf8"), SITE = fs.readFileSync(path.join(root, "home", "launch.js"), "utf8");
const T = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json", ".woff2": "font/woff2"};
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const TF = "https://testflight.apple.com/join/yDUYpv7V", FAKE = "https://apps.apple.com/us/app/mileset/id1234567890", CARD = "https://testflight.apple.com/join/AbC123xY";
const appUrl = (/^const APP_STORE_URL = "([^"]*)";/m.exec(SRC) || [])[1], siteUrl = (/var APP_STORE = "([^"]*)";/.exec(SITE) || [])[1], siteOn = /var ON = true;/.test(SITE);
t(appUrl !== undefined && appUrl === siteUrl, "the app and the website hold the same App Store address (" + (appUrl || "none yet") + ")");
t(siteOn === !!siteUrl, "the website's switch is on exactly when it has the address");
t(!appUrl || /^https:\/\/apps\.apple\.com\/[a-z]{2}\/app\/[^\/]+\/id\d{6,}$/.test(appUrl), "an address, when set, is a real App Store page address");
let page = SRC;
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  if (p === "/index.html"){ r.writeHead(200, {"content-type": "text/html"}); r.end(page); return; }
  fs.readFile(path.join(root, p), (e, b) => { r.writeHead(e ? 404 : 200, {"content-type": T[path.extname(p)] || "application/octet-stream"}); r.end(e ? "" : b); }); }).listen(8196);
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
const day = n => { const d = new Date(Date.now() + n * 864e5); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const profile = {name: "Casey", goal: "half", start: day(-9), raceDate: day(70), weekly: 20, longest: 8, prDist: "10k", prSec: 2910, weight: 178, lifts: 2, liftExp: "Some", days: [0, 1, 2, 3, 4, 5, 6], longDay: 6};
const SHOTS = process.env.SHOTS; if (SHOTS) fs.mkdirSync(SHOTS, {recursive: true});
const b = await chromium.launch();
async function open({member = false, card = false, native = false, query = ""} = {}){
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
  await p.goto("http://localhost:8196/index.html" + query); await p.waitForTimeout(2200); return p; }
const shot = async (p, n) => { if (SHOTS) await p.screenshot({path: path.join(SHOTS, n + ".png")}); };
try {
  for (const [name, url] of [["beta", ""], ["store", FAKE]]){
    page = SRC.replace(/^const APP_STORE_URL = "[^"]*";/m, 'const APP_STORE_URL = "' + url + '";');
    const to = url || TF, label = url ? "Get the iPhone app" : "Get the iPhone beta", says = " (" + name + ")";
    { const p = await open(); const a = await p.$eval("a.betabtn", e => [e.href, e.innerText.trim()]).catch(() => []); t(a[0] === to && a[1] === label, "start page button" + says + ": " + a.join(" "));
      await shot(p, "start-" + name); await Promise.all([p.waitForURL(/apple\.com/, {timeout: 8000}), p.click("a.betabtn")]); t(p.left[0] === to, "  tapping it opens " + to); t(!p.errs.length, "  no page errors " + p.errs); await p.context().close(); }
    { const p = await open({query: "?src=x-test-1&go=plan"}); await p.click("a.betabtn"); await p.waitForTimeout(500); await Promise.all([p.waitForURL(/apple\.com/, {timeout: 8000}), p.click('[data-act="getappskip"]')]); t(p.left[0] === to, "ad visitor, sign-up first, then Skip opens the right place" + says); await p.context().close(); }
    { const p = await open({member: true, card: true}); const c = (await p.locator(".iosbeta").innerText().catch(() => "")).replace(/\s+/g, " "); t(url ? /Mileset is on the App Store Download the iPhone app/.test(c) && !/beta|TestFlight/i.test(c) : /\(beta\) Get it in TestFlight/.test(c), "Today card" + says + ": " + c); await shot(p, "today-" + name);
      const [pop] = await Promise.all([p.context().waitForEvent("page"), p.click('[data-act="iosbetago"]')]); await pop.waitForLoadState(); t(pop.url() === (url || CARD), "  it opens " + (url || "the saved beta link"));
      await p.evaluate(() => { const x = document.createElement("button"); x.dataset.act = "go"; x.dataset.scr = "set-watch"; document.querySelector(".view").appendChild(x); x.click(); }); await p.waitForTimeout(500); await p.locator('[data-act="ahweb"]').first().click(); await p.waitForTimeout(600); const a = await p.$eval(".ahweb a[data-beta]", e => [e.href, e.innerText.trim()]); t(a[0] === to && a[1] === label, "Apple Health box" + says + ": " + a.join(" ")); await shot(p, "health-" + name); t(!p.errs.length, "  no page errors " + p.errs); await p.context().close(); }
    { const p = await open({member: true}); t(await p.locator(".iosbeta").count() === 0, "no Today card while the server's card switch is off" + says); await p.context().close(); }
    { const p = await open({member: true, card: true, native: true}); t(await p.locator(".iosbeta,.betabtn").count() === 0, "never inside the iPhone app" + says); await p.context().close(); }
  }
} catch(e){ console.log("FAIL " + e.message); bad++; }
await b.close(); srv.close(); console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
