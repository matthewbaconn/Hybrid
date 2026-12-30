// PREVIEW ONLY, never merged: the website home page on a phone, one CSS file per version
import {chromium} from "playwright"; import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const VER = process.env.VER || "before"; import {site as recolor} from "./versions.mjs";
const TY = {".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".woff2": "font/woff2", ".json": "application/json"};
const s = http.createServer((q, r) => { let f = decodeURIComponent(q.url.split("?")[0]); if (f === "/") f = "/index"; if (!path.extname(f)) f += ".html"; const send = (e, b) => { if (e){ r.writeHead(404); r.end(); return; } if (path.extname(f) === ".html") b = Buffer.from(recolor(String(b), VER)); if (path.extname(f) === ".js" && VER !== "before") b = Buffer.from(String(b).replace(/#F04E53/gi, "#A81F23")); r.writeHead(200, {"content-type": TY[path.extname(f)] || "text/html"}); r.end(b); };
  fs.readFile(path.join("home", f), (e, b) => e ? fs.readFile(path.join(".", f), send) : send(null, b)); });
await new Promise(r => s.listen(0, "127.0.0.1", r)); const O = "http://127.0.0.1:" + s.address().port, out = "shots/" + VER; fs.mkdirSync(out, {recursive: true});
const b = await chromium.launch();
for (const theme of ["dark", "light"]){
  const ctx = await b.newContext({viewport: {width: 393, height: 852}, isMobile: true, hasTouch: true, deviceScaleFactor: 2, colorScheme: theme}), p = await ctx.newPage();
  await p.addInitScript(th => { try { localStorage.setItem("hy-theme", th); localStorage.setItem("theme", th); } catch(e){} }, theme); await p.route(/^https?:\/\/(?!127\.0\.0\.1)/, r => { const u = new URL(r.request().url()), f = path.join(".", u.pathname); return u.hostname === "app.milesetapp.com" && u.pathname.startsWith("/brand/") && fs.existsSync(f) ? r.fulfill({body: fs.readFileSync(f), contentType: TY[path.extname(f)]}) : r.abort(); });
  for (const [n, u] of [["home", "/"], ["guide", "/training-app-with-food-tracking"], ["calc", "/calorie-calculator-for-runners"]]){ await p.goto(O + u); await p.waitForTimeout(n === "home" ? 5000 : 900); const h = await p.evaluate(() => document.documentElement.scrollHeight);
    for (let y = 0, i = 0; y < h && i < (n === "home" ? 2 : 2); y += 780, i++){ await p.evaluate(y => scrollTo({top: y, behavior: "instant"}), y); await p.waitForTimeout(700); await p.screenshot({path: `${out}/site-${theme}-${n}-${i}.png`}); } }
  await ctx.close();
}
await b.close(); s.close();
