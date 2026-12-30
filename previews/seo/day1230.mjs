// PREVIEW ONLY: the new question on the food tracking page
import {chromium} from "playwright"; import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const TY = {".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".woff2": "font/woff2"};
const s = http.createServer((q, r) => { let f = decodeURIComponent(q.url.split("?")[0]); if (!path.extname(f)) f += ".html"; fs.readFile(path.join("home", f), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": TY[path.extname(f)] || "text/html"}); r.end(b); }); }).listen(8104);
const b = await chromium.launch();
for (const [size, w, h] of [["phone", 390, 844], ["desktop", 1280, 860]]) for (const theme of ["dark", "light"]){
  const ctx = await b.newContext({viewport: {width: w, height: h}, isMobile: size === "phone", hasTouch: size === "phone", colorScheme: theme}), p = await ctx.newPage();
  await p.addInitScript(th => { try { localStorage.setItem("hy-theme", th); } catch(e){} }, theme); await p.route(/^https?:\/\/(?!localhost)/, r => r.abort());
  await p.goto("http://localhost:8104/training-app-with-food-tracking"); const q = p.locator("summary", {hasText: "What app replaces a running app"}); await q.scrollIntoViewIfNeeded(); await q.click(); console.log(size, theme, "opens:", await q.evaluate(e => e.parentElement.open), "questions:", await p.locator("section.faq details").count()); await q.evaluate(e => scrollTo(0, e.getBoundingClientRect().top + scrollY - 300)); await p.waitForTimeout(500);
  await p.screenshot({path: `shots/food-${size}-${theme}.png`}); console.log(size, theme, "sideways scroll:", await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)); await ctx.close();
}
await b.close(); s.close();
