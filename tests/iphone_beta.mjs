// iPhone beta button (Dec 14): a signed-out visitor on an iPhone browser who lands from an ad
// (?src=<ad tag>&go=plan) sees "Get the iPhone beta" at the top of the page, above the start screen's plan button, which keeps working.
// Dec 15: the start screens changed (one "See my plan" button and Log in), so the checks look for that button, not the old plan picker.
// Android and computers see the page exactly as before; the iPhone app itself never shows it. The tap keeps the tag in
// hp-src, sends one /api/beta-click with it, then opens TestFlight in the same tab. Mocks the API; no member data.
//   node tests/iphone_beta.mjs            (SHOTS=<dir> also saves the screenshots; TF=1 lets the TestFlight page really load)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
import {safeDetail} from "../api/events_safe.mjs";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const PORT = +(process.env.PORT || 8098), SHOTS = process.env.SHOTS || "";
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(PORT);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
const DEVICES = {
  iphone: {viewport: {width: 390, height: 844}, userAgent: IPHONE, isMobile: true, hasTouch: true, deviceScaleFactor: 2},
  android: {viewport: {width: 412, height: 915}, userAgent: ANDROID, isMobile: true, hasTouch: true},
  desktop: {viewport: {width: 1280, height: 800}}
};
const STORE = Date.now() >= Date.parse("2027-01-01T05:00:00Z") ? (/^const APP_STORE_URL = "([^"]*)"/m.exec(fs.readFileSync(path.join(root, "index.html"), "utf8")) || [])[1] || "" : "";   // the same button opens the App Store from January 1, midnight New York time
const TF = STORE || "https://testflight.apple.com/join/yDUYpv7V";
const b = await chromium.launch();
async function open(dev, query, {native = false} = {}){
  const ctx = await b.newContext(DEVICES[dev]), p = await ctx.newPage(), errs = [], beta = [], live = [];
  p.on("pageerror", e => errs.push(e.message));
  if (native) await p.addInitScript(() => { window.Capacitor = {isNativePlatform: () => true, getPlatform: () => "ios"}; });
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo|connect\.facebook|accounts\.google/, r => r.abort());
  await p.route(/workers\.dev|api\.milesetapp\.com|\/api\//, r => { const u = new URL(r.request().url());
    if (u.pathname === "/api/beta-click") beta.push(JSON.parse(r.request().postData() || "{}"));
    return u.pathname.startsWith("/api/") ? r.fulfill({json: {ok: true}}) : r.fallback(); });
  await p.route(/(testflight|apps)\.apple\.com/, r => { live.push(r.request().url()); return process.env.TF === "1" ? r.continue() : r.fulfill({contentType: "text/html", body: "<title>TestFlight</title><h1>Join the Mileset beta</h1>"}); });
  await p.goto("http://localhost:" + PORT + "/index.html" + query); await p.waitForTimeout(2600);
  return {ctx, p, errs, beta, live};
}
const START = '.welcome [data-act="d1"]';      // the start screen's "See my plan" button
const box = async (p, sel) => { const e = await p.$(sel); return e ? e.boundingBox() : null; };
try {
  for (const tag of ["x-scale-winner-1207-75e0-v3", "x-scale-winner-1207-75e0-v1"]){
    const q = "?src=" + tag + "&go=plan", v = tag.slice(-2);
    // iPhone: the button is at the top, above the fold, big, brand style, and the start screen's plan button is still right under it
    {
      const {ctx, p, errs} = await open("iphone", q);
      const btn = await box(p, "a[data-beta]"), pick = await box(p, START), hdr = await box(p, ".welcome > header, header.ibar");   // Build 11: the start screen has its own top bar (.wel-top), not the app's .ibar
      const a = await p.$eval("a[data-beta]", a => ({href: a.href, target: a.target, cls: a.className, text: a.innerText.trim()})).catch(() => null);
      t(!!btn && !!a && a.text === (STORE ? "Get the iPhone app" : "Get the iPhone beta"), "iPhone " + v + ": shows Get the iPhone beta");
      t(!!btn && !!hdr && btn.y >= hdr.y + hdr.height - 1 && btn.y + btn.height < 844 / 2, "iPhone " + v + ": it sits right under the header, in the top half of the screen (y=" + (btn && Math.round(btn.y)) + ")");
      t(!!btn && btn.height >= 48 && btn.width >= 320, "iPhone " + v + ": big enough to tap (" + (btn && Math.round(btn.width) + "x" + Math.round(btn.height)) + ")");
      t(!!a && /\bbtn\b/.test(a.cls) && /\bprimary\b/.test(a.cls) && !a.target, "iPhone " + v + ": brand button style, same tab (no target)");
      t(!!a && a.href === TF, "iPhone " + v + ": points at the TestFlight link");
      t(!!pick && !!btn && pick.y > btn.y, "iPhone " + v + ": the start screen's plan button is still there, under the button");
      t(await p.evaluate(() => localStorage.getItem("hp-src")) === tag, "iPhone " + v + ": the ad tag is kept in hp-src");
      t(!errs.length, "iPhone " + v + ": no page errors" + (errs.length ? ": " + errs[0] : ""));
      if (SHOTS) await p.screenshot({path: path.join(SHOTS, "iphone-" + v + ".png")});
      await ctx.close();
    }
    // computer: no button, same page as before
    {
      const {ctx, p, errs} = await open("desktop", q); await p.waitForTimeout(1200);
      t(!(await p.$("a[data-beta]")) && !!(await p.$(START)), "desktop " + v + ": no beta button, the start screen as before");
      t(!errs.length, "desktop " + v + ": no page errors" + (errs.length ? ": " + errs[0] : ""));
      if (SHOTS) await p.screenshot({path: path.join(SHOTS, "desktop-" + v + ".png")});
      await ctx.close();
    }
  }
  // Android, the iPhone app, the other first-run variant
  {
    const {ctx, p} = await open("android", "?src=x-scale-winner-1207-75e0-v3&go=plan");
    t(!(await p.$("a[data-beta]")) && !!(await p.$(START)), "Android: no beta button, the start screen as before"); await ctx.close();
  }
  {
    const {ctx, p} = await open("iphone", "?src=x-scale-winner-1207-75e0-v3&go=plan", {native: true});
    t(!(await p.$("a[data-beta]")), "inside the iPhone app itself: no beta button"); await ctx.close();
  }
  {
    const {ctx, p} = await open("iphone", "?src=x-scale-winner-1207-75e0-v3&go=plan&fr=week");
    t(!!(await p.$("a[data-beta]")), "iPhone, the 'week' first run: the button shows there too"); await ctx.close();
  }
  // Dec 14 fix (Matthew: a red "Get the beta" box flashed and went away when he opened the web app): a member with a saved
  // sign-in never sees the button, not even while the app is still loading their account
  {
    const ctx = await b.newContext(DEVICES.iphone), p = await ctx.newPage();
    await p.addInitScript(() => { try { localStorage.setItem("hp-token", "t-member"); } catch(e){}
      window.__betaSeen = false; new MutationObserver(() => { if (document.querySelector("a[data-beta]")) window.__betaSeen = true; }).observe(document, {childList: true, subtree: true}); });
    await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo|connect\.facebook|accounts\.google/, r => r.abort());
    await p.route(/workers\.dev|api\.milesetapp\.com|\/api\//, async r => { await new Promise(res => setTimeout(res, 1500)); return r.fulfill({status: 503, json: {error: "slow"}}); });
    await p.goto("http://localhost:" + PORT + "/index.html?src=x-scale-winner-1207-75e0-v3&go=plan"); await p.waitForTimeout(2600);
    t(!(await p.evaluate(() => window.__betaSeen)), "iPhone, signed-in member while the account loads: the beta button never flashes");
    await ctx.close();
  }
  // the tap: keeps the tag, logs beta_click with it, opens TestFlight in the same tab
  {
    const tag = "x-scale-winner-1207-75e0-v3", {ctx, p, beta, live} = await open("iphone", "?src=" + tag + "&go=plan");
    await p.evaluate(() => localStorage.removeItem("hp-src"));      // the tap itself saves it when the page load didn't
    const pages = ctx.pages().length;
    await Promise.all([p.waitForURL(/(testflight|apps)\.apple\.com/, {timeout: 10000}), p.tap("a[data-beta]")]);
    await p.waitForTimeout(process.env.TF === "1" ? 2500 : 300);
    t(beta.length === 1 && beta[0].src === tag, "tap: one beta_click sent with the ad tag (" + JSON.stringify(beta) + ")");
    t(p.url().startsWith(TF) && ctx.pages().length === pages && live.length >= 1, "tap: TestFlight opens in the same tab (" + p.url() + ")");
    if (SHOTS) await p.screenshot({path: path.join(SHOTS, "tap-testflight.png")});
    await p.goBack().catch(() => {}); await p.waitForTimeout(500);
    t(await p.evaluate(() => localStorage.getItem("hp-src")).catch(() => null) === tag, "tap: the tag was saved in hp-src before leaving");
    await ctx.close();
  }
  // server side, statically: rate limited, one event, the tag only when it's a plain code; the event log keeps it
  const W = fs.readFileSync(path.join(root, "api", "worker.js"), "utf8"), R = W.slice(W.indexOf('path === "/api/beta-click"'), W.indexOf('path === "/api/first-run"'));
  t(/await limit\(env, "beta:"/.test(R) && /logEvent\(env, "beta_click", true, "src-"/.test(R) && /\[a-z0-9_-\]\{1,48\}/.test(R) && !/INSERT|UPDATE|DELETE/.test(R), "API: /api/beta-click is rate limited and only logs one beta_click event");
  t(safeDetail("src-x-scale-winner-1207-75e0-v3") === "src-x-scale-winner-1207-75e0-v3" && safeDetail("src-ig_intro_ad") === "src-ig_intro_ad" && safeDetail("src-none") === "src-none",
    "event log keeps the ad tag (src-x-scale-winner-1207-75e0-v3)");
  t(safeDetail("src-jane@x.com") === "[removed]" && safeDetail("src-" + "a".repeat(60)) === "[removed]" && safeDetail("src-Jane Doe") === "[removed]", "event log still removes anything that isn't a plain code");
} catch(e){ console.log("FAIL " + (e && e.stack || e)); bad++; }
await b.close(); srv.close();
console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
