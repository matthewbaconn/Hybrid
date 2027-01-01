// From January 1, 2027 "Get the iPhone app" and "Get app" open the App Store in one tap on an iPhone, for every link (ads, bio, none), with no account step first.
// Inside Instagram's browser, which can ignore the link without a word, a box with the ways out follows. The tap is counted with the visitor's tag.
// Run: node tests/get_app_store.mjs   (serves this folder itself; APP=/index.html checks another copy; SHOTS=<dir> saves pictures; no live data)
import { chromium } from "playwright"; import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), ".."), APP = process.env.APP || (fs.existsSync(path.join(root, "jan1/index.html")) ? "/jan1/index.html" : "/index.html");
const STORE = "https://apps.apple.com/us/app/mileset-training-nutrition/id6845660114", types = {".html": "text/html", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2"};
const srv = http.createServer((q, r) => { const p = q.url.split("?")[0]; fs.readFile(path.join(root, p), (e, b) => { r.writeHead(e ? 404 : 200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(e ? "" : b); }); });
await new Promise(ok => srv.listen(0, ok)); const at = "http://localhost:" + srv.address().port;
const SAFARI = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1", INSTA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 400.0.0.0", DROID = "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Mobile Safari/537.36";
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const b = await chromium.launch(), box = p => p.locator(".back:not(.out) .storehelp");
async function open(query, ua, blocked = false){
  const c = await b.newContext({viewport: {width: 393, height: 852}, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: "dark", userAgent: ua, permissions: ["clipboard-read", "clipboard-write"]}), p = await c.newPage(); p.left = []; p.taps = []; p.errs = [];
  p.on("pageerror", e => p.errs.push(e.message));
  await c.route(u => !u.href.startsWith(at), r => { const u = new URL(r.request().url());
    if (u.hostname === "apps.apple.com"){ p.left.push(u.href); return blocked ? r.fulfill({status: 204}) : r.fulfill({contentType: "text/html", body: "<title>App Store</title>"}); }   // 204: the page stays, as when Instagram ignores the link
    if (u.pathname === "/api/beta-click") p.taps.push(JSON.parse(r.request().postData() || "{}"));
    return u.pathname.startsWith("/api/") ? r.fulfill({json: {ok: true}, headers: {"access-control-allow-origin": "*"}}) : r.abort(); });
  await p.goto(at + APP + query); await p.waitForSelector(".welcome, [data-act='getapp'], a[data-beta]"); await p.waitForTimeout(500); return p;
}
const TOP = '[data-act="getapp"]', BIG = "a[data-beta]";
const toTop = async p => { if (!(await p.locator(TOP).count())){ await p.click('[data-act="sample"]'); await p.waitForSelector(TOP); } };
const jobs = [];
for (const [who, q, tag] of [["launch ad", "?src=meta_launch_ad&go=plan", "meta_launch_ad"], ["Instagram bio", "?src=ig_bio", "ig_bio"], ["Facebook bio", "?src=fb_bio", "fb_bio"], ["no tag", "?go=plan", ""]])
  for (const [inside, ua] of [["Safari", SAFARI], ["Instagram", INSTA]]) for (const [what, sel] of [["Get the iPhone app", BIG], ["Get app", TOP]]) jobs.push(async () => {
    const p = await open(q, ua), name = who + ", " + inside + ", " + what + ": "; if (sel === TOP) await toTop(p);
    await Promise.all([p.waitForURL(/apps\.apple\.com/, {timeout: 8000}), p.locator(sel).first().tap()]).catch(() => {});
    t(p.left.length === 1 && p.left[0] === STORE, name + "opens our App Store page in one tap"); t(p.taps.length === 1 && p.taps[0].src === tag, name + "counted once as '" + tag + "'"); t(!p.errs.length, name + "no page errors " + p.errs); await p.context().close(); });
jobs.push(async () => { for (const sel of [BIG, TOP]){ const p = await open("?src=meta_launch_ad&go=plan", INSTA, true); if (sel === TOP) await toTop(p); await p.locator(sel).first().tap(); await box(p).waitFor({timeout: 5000}).catch(() => {});
  t(await box(p).count() === 1, "Instagram ignores the link (" + sel + "): the box with the ways out shows"); await p.waitForTimeout(500); if (process.env.SHOTS) await p.screenshot({path: path.join(process.env.SHOTS, "store-help.png")});
  t(await box(p).locator("a.btn").getAttribute("href") === "x-safari-" + STORE, "  Open in Safari goes to the same App Store page"); await box(p).locator('[data-act="storecopy"]').tap(); await p.waitForTimeout(200);
  t(await p.evaluate(() => navigator.clipboard.readText()) === STORE, "  Copy the App Store link copies it"); await box(p).locator('[data-act="close"]').tap(); await p.waitForTimeout(700); t(await box(p).count() === 0 && !(await p.$("#authform")), "  Not now goes back to the page they were on"); t(!p.errs.length, "  no page errors " + p.errs); await p.context().close(); } });
for (const [how, went] of [["the page is hidden", () => { Object.defineProperty(document, "hidden", {get: () => true, configurable: true}); document.dispatchEvent(new Event("visibilitychange")); delete document.hidden; }], ["something opens over the page", () => dispatchEvent(new Event("blur"))], ["the phone froze the page and came back later", () => { const D = Date.now; Date.now = () => D() + 20000; }]])
  jobs.push(async () => { const p = await open("?src=meta_launch_ad&go=plan", INSTA, true); await p.locator(BIG).first().tap(); await p.evaluate(went); await p.waitForTimeout(2500); t(await box(p).count() === 0, "Instagram, the App Store did open (" + how + "): no box"); await p.context().close(); });
jobs.push(async () => { const p = await open("?src=meta_launch_ad&go=plan", SAFARI, true); await p.locator(BIG).first().tap(); await p.waitForTimeout(2500); t(await box(p).count() === 0, "Safari asks by itself before it opens the App Store: our box stays away"); await p.context().close(); });
jobs.push(async () => { const p = await open("?src=meta_launch_ad", DROID); await toTop(p); await p.locator(TOP).first().tap(); await p.waitForTimeout(600); t(!(await p.$("#authform")) && await p.locator(".sheet.inst").count() === 1 && !p.left.length, "Android: Get app shows how to add the web app, no iPhone words"); await p.context().close(); });
jobs.push(async () => { const p = await open("?src=meta_launch_ad", INSTA); await p.evaluate(() => { const x = document.createElement("button"); x.dataset.act = "authsignup"; document.querySelector(".view").appendChild(x); x.click(); }); await p.waitForSelector("#authform #a-email"); t(!p.left.length, "choosing the web app still opens the sign-up form"); await p.context().close(); });
await Promise.all([0, 1, 2, 3].map(async () => { while (jobs.length) await jobs.shift()().catch(e => t(false, e.message.split("\n")[0])); }));
await b.close(); srv.close(); console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
