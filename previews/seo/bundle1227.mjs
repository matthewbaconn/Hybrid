// PREVIEW ONLY: the three new parts, phone and desktop, dark and light
import {chromium} from "playwright"; import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const TY = {".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".woff2": "font/woff2"};
const mk = (root, port) => http.createServer((q, r) => { let f = decodeURIComponent(q.url.split("?")[0]); if (!path.extname(f)) f += ".html"; fs.readFile(path.join(root, "home", f), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": TY[path.extname(f)] || "text/html"}); r.end(b); }); }).listen(port);
const S = [mk("/tmp/guides", 8103), mk("/tmp/guides", 8104)];
const b = await chromium.launch();
for (const [size, w, h] of [["phone", 390, 844], ["desktop", 1280, 860]]) for (const theme of ["dark", "light"]) for (const [when, ms] of [["dec", "2026-12-27T15:00:00Z"], ["jan", "2027-01-05T15:00:00Z"]]){
  const ctx = await b.newContext({viewport: {width: w, height: h}, deviceScaleFactor: size === "phone" ? 2 : 1, isMobile: size === "phone", hasTouch: size === "phone", colorScheme: theme}), p = await ctx.newPage(); p.on("pageerror", e => console.log("PAGE ERROR", e.message));
  await p.addInitScript(([t, th]) => { Date.now = () => Date.parse(t); try { localStorage.setItem("hy-theme", th); } catch(e){} }, [ms, theme]); await p.route(/^https?:\/\/(?!localhost)/, r => r.abort());
  for (const [pg, sel, n, port] of [["how-it-works", "#run-and-lift", "how", 8103], ["founder", "#articles", "founder", 8103], ["run-or-lift-first", "h1", "rol", 8104], ["run-or-lift-first", "h2:text('FAQ')", "rolfaq", 8104], ["how-long-to-train-for-hyrox", "h1", "hxw", 8104], ["how-long-to-train-for-hyrox", "h2:text('FAQ')", "hxwfaq", 8104]]){
    await p.goto("http://localhost:" + port + "/" + pg); await p.waitForTimeout(500);
    const el = p.locator(sel).first(); await el.evaluate(e => scrollTo(0, e.getBoundingClientRect().top + scrollY - 120)); await p.waitForTimeout(700);
    if (when === "dec") await p.screenshot({path: `shots/${n}-${size}-${theme}-${when}.png`});
    if (when === "dec" && size === "phone" && theme === "dark") await p.screenshot({path: `shots/${n}-all.png`, fullPage: true});
    console.log(size, theme, when, n, "sideways scroll:", await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), "| text:", (await el.innerText()).replace(/\s+/g, " ").slice(0, 400));
  }
  await ctx.close();
}
await b.close(); S.forEach(s => s.close());
