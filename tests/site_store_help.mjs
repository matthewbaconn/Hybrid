// The website's App Store buttons inside Instagram's browser, which can ignore them without a word: a box with the ways out shows then, and only then (home/store-help.js).
// Run: node tests/site_store_help.mjs   (serves home/ as the live Worker does; SHOTS=<dir> saves pictures; no live data)
import { chromium } from "playwright"; import path from "node:path"; import http from "node:http"; import fs from "node:fs"; import { sharedRoot } from "../api/domains.mjs";
const TYPE = {".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2"}, ROOT = path.resolve(import.meta.dirname, "..");
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html"; const shared = sharedRoot(p.replace(/\.html$/, "")) || sharedRoot(p); if (!path.extname(p)) p += ".html";
  fs.readFile(path.join(ROOT, shared ? "" : "home", path.normalize(p)), (e, b) => e ? r.writeHead(404).end() : r.writeHead(200, {"content-type": TYPE[path.extname(p)] || "application/octet-stream"}).end(b)); });
await new Promise(ok => srv.listen(0, ok)); const at = "http://localhost:" + srv.address().port, STORE = "https://apps.apple.com/us/app/mileset-training-nutrition/id6845660114";
const IOS = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) ", INSTA = IOS + "Mobile/15E148 Instagram 400.0.0.0", SAFARI = IOS + "Version/18.1 Mobile/15E148 Safari/604.1";
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; }, b = await chromium.launch(), LINK = 'a[href^="https://apps.apple.com/"]:visible';
async function tap(url, ua, {blocked = true, went, scheme = "dark", sel = LINK} = {}){
  const c = await b.newContext({viewport: {width: 393, height: 852}, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: scheme, userAgent: ua, permissions: ["clipboard-read", "clipboard-write"]}), p = await c.newPage(); p.setDefaultTimeout(6000); p.left = []; p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
  await c.route(u => !u.href.startsWith(at), r => { const u = r.request().url(); if (!u.startsWith("https://apps.apple.com/")) return r.abort(); p.left.push(u); return blocked ? r.fulfill({status: 204}) : r.fulfill({contentType: "text/html", body: "<title>App Store</title>"}); });   // 204: the page stays, as when Instagram ignores the link
  await p.goto(at + url); await p.waitForTimeout(700); await p.locator(sel).first().tap(); if (went) await p.evaluate(went); await p.waitForTimeout(blocked ? 2200 : 800); return p;
}
const box = p => p.locator("#sthelp").count(), jobs = [];
for (const [url, scheme] of [["/", "dark"], ["/", "light"], ["/get-the-app", "dark"], ["/get-the-app", "light"]]) jobs.push(async () => { const n = url + " " + scheme + ": ", p = await tap(url, INSTA, {scheme});
  t(await box(p) === 1, n + "Instagram ignores the link: the box shows"); if (process.env.SHOTS) await p.screenshot({path: path.join(process.env.SHOTS, "site" + url.replace(/\W/g, "_") + "-" + scheme + ".png")});
  t(await p.getAttribute("#sthelp a", "href") === "x-safari-" + STORE, n + "Open in Safari goes to our App Store page"); await p.tap("#sthelp [data-copy]"); await p.waitForTimeout(150); t(await p.evaluate(() => navigator.clipboard.readText()) === STORE, n + "the link is copied");
  await p.tap("#sthelp [data-close]"); t(await box(p) === 0 && !p.errs.length, n + "Not now closes it, no page errors " + p.errs); await p.context().close(); });
jobs.push(async () => { const p = await tap("/get-the-app", INSTA, {sel: "header .gt"}); t(await box(p) === 1, "/get-the-app, the red button at the top: the box shows too"); await p.context().close(); });
jobs.push(async () => { const p = await tap("/get-the-app", INSTA, {blocked: false}); t(/apps\.apple\.com/.test(p.url()) && p.left[0] === STORE, "the App Store opens: one tap, straight there"); await p.context().close(); });
for (const [how, went] of [["the page is hidden", () => { Object.defineProperty(document, "hidden", {get: () => true, configurable: true}); document.dispatchEvent(new Event("visibilitychange")); delete document.hidden; }], ["it opens over the page", () => dispatchEvent(new Event("blur"))], ["the phone froze the page and came back later", () => { const D = Date.now; Date.now = () => D() + 20000; }]])
  jobs.push(async () => { const p = await tap("/get-the-app", INSTA, {went}); t(await box(p) === 0, "the App Store did open (" + how + "): no box"); await p.context().close(); });
jobs.push(async () => { const p = await tap("/strava-plus-nutrition", INSTA, {sel: "h1"}); t(await box(p) === 0 && await p.locator('script[src="/store-help.js"]').count() === 1, "a guide page loads the same file, once"); await p.context().close(); });
jobs.push(async () => { const p = await tap("/get-the-app", SAFARI); t(await box(p) === 0, "Safari: never a box"); await p.context().close(); });
await Promise.all([0, 1, 2, 3].map(async () => { while (jobs.length) await jobs.shift()().catch(e => t(false, e.message.split("\n")[0])); }));
await b.close(); srv.close(); console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
