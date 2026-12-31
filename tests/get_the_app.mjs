// /get-the-app (Boss, Dec 31, 2026): both red buttons and the footer link used to reload the page. They now open the iPhone beta (from
// midnight Jan 1, New York time, the App Store) on an iPhone and the web app anywhere else, and a visitor's own ?src= survives.
//   node tests/get_the_app.mjs            (from api/ if Playwright is only installed there)
import {chromium, devices} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..", "home");
const T = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".woff2": "font/woff2"};
const srv = http.createServer((q, r) => { let p = q.url.split("?")[0]; if (p === "/") p = "/index.html"; else if (!path.extname(p)) p += ".html";
  fs.readFile(path.join(root, p), (e, b) => { r.writeHead(e ? 404 : 200, {"content-type": T[path.extname(p)] || "application/octet-stream"}); r.end(e ? "" : b); }); }).listen(8171);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const STORE = /var APP_STORE = "([^"]+)"/.exec(fs.readFileSync(path.join(root, "launch.js"), "utf8"))[1], BETA = "https://testflight.apple.com/join/yDUYpv7V";
const strip = d => { const {defaultBrowserType, ...x} = d; return x; };
const DEV = {iPhone: strip(devices["iPhone 15"]), "small iPhone": strip(devices["iPhone SE"]), Android: strip(devices["Pixel 7"]), iPad: strip(devices["iPad Pro 11"]), computer: {viewport: {width: 1280, height: 800}}};
const b = await chromium.launch();
try {
  for (const [when, at, live] of [["11:58 PM Dec 31", "2027-01-01T04:58:00Z", false], ["12:01 AM Jan 1", "2027-01-01T05:01:00Z", true]])
    for (const [name, dev] of Object.entries(DEV)) for (const [q, tag] of [["", ""], ["?src=ig-bio", "ig-bio"], ["?ref=abcdef12", "invite"]]){
      const c = await b.newContext({...dev, reducedMotion: "reduce"}); await c.route(/^https?:\/\/(?!localhost)/, r => r.fulfill({contentType: "text/html", body: "ok"}));
      const phone = /iPhone/.test(name), who = when + ", " + name + (q ? " " + q : "");
      const open = async () => { const p = await c.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message)); await p.clock.install({time: new Date(at)}); await p.goto("http://localhost:8171/get-the-app" + q); await p.waitForTimeout(100); return p; };
      const tap = async (sel, down) => { const p = await open(); if (down){ await p.evaluate(() => scrollTo(0, 700)); await p.waitForTimeout(50); await p.clock.runFor(500); } const l = p.locator(sel); if (sel === "#stk" && !await l.evaluate(e => e.classList.contains("show") && getComputedStyle(e).display !== "none")){ await p.close(); return "hidden"; }
        const pop = c.waitForEvent("page", {timeout: 400}).catch(() => null); await l.click(); const n = await pop, x = n || p; await x.waitForURL(u => !/localhost/.test(u.host), {timeout: 3000}).catch(() => {}); const u = x.url(); if (n) await n.close(); await p.close(); return u; };
      const right = u => { if (phone) return u === (live ? STORE : BETA); let x; try { x = new URL(u); } catch(e){ return false; } const s = x.searchParams.get("src");
        return x.host === "app.milesetapp.com" && x.searchParams.get("go") === "plan" && (tag === "ig-bio" ? s === "ig-bio" : tag === "invite" ? s === null && x.searchParams.get("ref") === "abcdef12" : /^home-calm-/.test(s)); };
      const top = await tap("header .gt"), bottom = await tap("#stk", true), foot = await tap("footer .ftry");
      t(right(top), who + ": top button -> " + top); t(dev.viewport.width > 760 ? bottom === "hidden" : right(bottom), who + ": bottom button -> " + bottom); t(right(foot), who + ": footer link -> " + foot);
      const p = await open(), all = await p.innerText("body"), hrefs = await p.$$eval("a[href]", l => l.map(a => a.href).join(" "));
      t(live ? !/testflight/i.test(all + hrefs) && await p.isVisible('.path.main img[alt="Download on the App Store"]') : !/apps\.apple\.com|App Store/.test(all + hrefs), who + (live ? ": App Store badge, no beta" : ": nothing about the App Store yet"));
      if (!q){ const box = async s => (await p.locator(s).boundingBox()), m = await box(".path.main"), w = await box(".path.web"), l = await box(".look a");
        t(m.width * m.height > w.width * w.height && l.height >= 44 && await p.getAttribute(".look a", "href") === "/" && l.y > w.y, who + ": iPhone card biggest, then the web app, then the website");
        if (!phone && !live) t(!/Try the beta/.test(await p.innerText("header")), who + ": no beta offered on the button"); }
      t(!p.errs.length && await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), who + ": fits, no errors " + p.errs); await c.close();
    }
  { const c = await b.newContext(); await c.route(/^https?:\/\/(?!localhost)/, r => r.fulfill({contentType: "text/html", body: "ok"})); const p = await c.newPage(); await p.goto("http://localhost:8171/?src=facebook"); await p.waitForTimeout(200);
    const l = p.locator("a[data-web]").first(); await l.evaluate(a => { a.addEventListener("click", e => e.preventDefault()); a.click(); }); t(new URL(await l.getAttribute("href")).searchParams.get("src") === "facebook", "homepage: a visitor's own tag stays on the web app link after the click"); await c.close(); }
} catch(e){ console.log("FAIL " + e.message); bad++; }
await b.close(); srv.close(); console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
