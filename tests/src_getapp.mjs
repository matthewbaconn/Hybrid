// Tagged web visitors who tap "Get app" or "Get the iPhone beta" create a free account first so their ?src= tag
// is saved with /api/signup before they install the iPhone app via TestFlight; untagged visitors keep the old behavior.
// Run: node tests/src_getapp.mjs   (serves this folder itself; CHROME=/path/to/chrome optional)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const PORT = +(process.env.PORT || 8099);
const srv = http.createServer((q, r) => {
  let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); });
}).listen(PORT);

let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
const STORE = Date.now() >= Date.parse("2027-01-01T05:00:00Z") ? (/^const APP_STORE_URL = "([^"]*)"/m.exec(fs.readFileSync(path.join(root, "index.html"), "utf8")) || [])[1] || "" : "";   // the same button opens the App Store from January 1, midnight New York time
const TF = STORE || "https://testflight.apple.com/join/yDUYpv7V";
const b = await chromium.launch(process.env.CHROME ? {executablePath: process.env.CHROME} : {});

async function open(query, {native = false, storedSrc} = {}){
  const ctx = await b.newContext({viewport: {width: 390, height: 844}, userAgent: IPHONE, isMobile: true, hasTouch: true, deviceScaleFactor: 2});
  if (native) await ctx.addInitScript(() => { window.Capacitor = {isNativePlatform: () => true, getPlatform: () => "ios"}; });
  if (storedSrc !== undefined) await ctx.addInitScript(s => { try { localStorage.setItem("hp-src", s); } catch(e){} }, storedSrc);
  const p = await ctx.newPage(), errs = [], signups = [], betaClicks = [], tfHits = [];
  p.on("pageerror", e => errs.push(e.message));
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo|connect\.facebook|accounts\.google|googletagmanager/, r => r.abort());
  await p.route(/workers\.dev|api\.milesetapp\.com|\/api\//, r => {
    const u = new URL(r.request().url());
    if (u.pathname === "/api/signup"){
      const body = r.request().postDataJSON(); signups.push(body);
      return r.fulfill({json: {token: "t".repeat(64), user: {id: "u-src", email: body.email, name: body.name, terms_at: "2026-12-15T00:00:00Z"}}});
    }
    if (u.pathname === "/api/me") return r.fulfill({json: {user: {id: "u-src", name: "Ad Runner", email: "ad@example.com", terms_at: "2026-12-15T00:00:00Z"}, profile: null, activities: [], done: [], features: {}}});
    if (u.pathname === "/api/beta-click"){ betaClicks.push(JSON.parse(r.request().postData() || "{}")); return r.fulfill({json: {ok: true}}); }
    return u.pathname.startsWith("/api/") ? r.fulfill({json: {ok: true, left: 40}}) : r.fallback();
  });
  await p.route(/(testflight|apps)\.apple\.com/, r => { tfHits.push(r.request().url()); return r.fulfill({contentType: "text/html", body: "<title>TestFlight</title><h1>Mileset</h1>"}); });
  await p.goto("http://localhost:" + PORT + "/index.html" + query);
  await p.waitForTimeout(1000);
  return {ctx, p, errs, signups, betaClicks, tfHits};
}

async function fillSignup(p){
  await p.fill("#a-email", "ad+" + Date.now() + "@example.com");
  await p.fill("#a-pass", "Strongpass123-1!");
  await p.fill("#a-name", "Alex");
  await p.check("#a-agree");
  await p.click('#authform button[type="submit"]');
}

try {
  // 1. Tagged visitor taps "Get the iPhone beta" -> sees "Save your plan" sign-up first -> signs up with src -> continues to TestFlight
  {
    const tag = "meta_intro_reel_ad", {ctx, p, errs, signups, betaClicks, tfHits} = await open("?src=" + tag + "&go=plan");
    await p.click("a[data-beta]");
    await p.waitForSelector("#authform", {timeout: 5000});
    const h = await p.textContent("#authform .obh h2");
    const lead = await p.textContent("#a-saveplan");
    const skip = await p.$('[data-act="getappskip"]');
    t(h.trim() === "Save your plan", "tagged beta tap: shows Save your plan sign-up screen first");
    t(lead && lead.trim() === "Save your free account first, then log in on the iPhone app.", "tagged beta tap: shows the iPhone app instruction line");
    t(!!skip && /Skip, just get the app/.test(await skip.textContent()), "tagged beta tap: keeps Skip, just get the app link");
    t(tfHits.length === 0, "tagged beta tap: does not leave for TestFlight before sign-up");
    await Promise.all([p.waitForURL(/(testflight|apps)\.apple\.com/, {timeout: 10000}), fillSignup(p)]);
    t(signups.length === 1 && signups[0].src === tag, "tagged beta tap: /api/signup body includes src=" + tag);
    t(betaClicks.length === 1 && betaClicks[0].src === tag, "tagged beta tap: logs /api/beta-click with src after sign-up");
    t(p.url().startsWith(TF), "tagged beta tap: continues to TestFlight after successful sign-up");
    t(!errs.length, "tagged beta tap: no page errors");
    await ctx.close();
  }

  // 2. Tagged visitor taps header [data-act="getapp"] -> sees "Save your plan" sign-up first -> signs up with src -> TestFlight
  {
    const tag = "meta_intro_reel_ad", {ctx, p, errs, signups, tfHits} = await open("?src=" + tag);
    await p.click('[data-act="getapp"]');
    await p.waitForSelector("#authform", {timeout: 5000});
    const lead = await p.textContent("#a-saveplan");
    t(lead && lead.trim() === "Save your free account first, then log in on the iPhone app.", "tagged header Get app: shows sign-up screen first");
    t(tfHits.length === 0, "tagged header Get app: does not open install/TestFlight before sign-up");
    await Promise.all([p.waitForURL(/(testflight|apps)\.apple\.com/, {timeout: 10000}), fillSignup(p)]);
    t(signups.length === 1 && signups[0].src === tag, "tagged header Get app: /api/signup body includes src=" + tag);
    t(p.url().startsWith(TF), "tagged header Get app: continues to TestFlight after successful sign-up");
    t(!errs.length, "tagged header Get app: no page errors");
    await ctx.close();
  }

  // 3. Tagged visitor taps Skip, just get the app -> goes straight to TestFlight without sign-up
  {
    const tag = "meta_intro_reel_ad", {ctx, p, errs, signups, betaClicks} = await open("?src=" + tag + "&go=plan");
    await p.click("a[data-beta]");
    await p.waitForSelector('[data-act="getappskip"]', {timeout: 5000});
    await Promise.all([p.waitForURL(/(testflight|apps)\.apple\.com/, {timeout: 10000}), p.click('[data-act="getappskip"]')]);
    t(signups.length === 0 && betaClicks.length === 1 && betaClicks[0].src === tag && p.url().startsWith(TF), "Skip link: bypasses sign-up and opens TestFlight");
    t(!errs.length, "Skip link: no page errors");
    await ctx.close();
  }

  // 4. Untagged visitor (and "direct" hp-src) -> goes straight to TestFlight on Get the iPhone beta and Home Screen guide on Get app
  for (const label of ["untagged", "direct"]){
    const {ctx, p, errs, signups} = await open(label === "untagged" ? "?go=plan" : "?go=plan", label === "direct" ? {storedSrc: "direct"} : {});
    t(!(await p.$("#authform")), label + ": starts outside sign-up");
    await Promise.all([p.waitForURL(/(testflight|apps)\.apple\.com/, {timeout: 10000}), p.click("a[data-beta]")]);
    t(signups.length === 0 && p.url().startsWith(TF), label + ": Get the iPhone beta goes straight to TestFlight");
    t(!errs.length, label + " beta: no page errors");
    await ctx.close();
  }
  {
    const {ctx, p, errs} = await open("");
    await p.click('[data-act="getapp"]');
    await p.waitForSelector(".sheet.inst", {timeout: 5000});
    t(!(await p.$("#authform")) && /Add to Home Screen/.test(await p.textContent(".sheet.inst")), "untagged header Get app: still opens Add to Home Screen guide");
    t(!errs.length, "untagged header Get app: no page errors");
    await ctx.close();
  }

  // 5. Real iPhone app build (Capacitor) never shows web Get app or beta button and preserves keepSrc
  {
    const {ctx, p, errs} = await open("?src=meta_intro_reel_ad&go=plan", {native: true});
    t(!(await p.$('[data-act="getapp"]')) && !(await p.$("a[data-beta]")), "Capacitor iOS build: web Get app and beta buttons stay hidden");
    const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
    t(/const keepSrc = raw =>/.test(html) && html.includes('localStorage.setItem("hp-src", sv)'), "iPhone app keepSrc logic remains unchanged");
    t(!errs.length, "Capacitor iOS build: no page errors");
    await ctx.close();
  }
} catch(e){ console.log("FAIL " + (e && e.stack || e)); bad++; }

await b.close(); srv.close();
console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
