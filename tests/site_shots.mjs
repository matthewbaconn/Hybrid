// Before/after pictures of the milesetapp.com homepage (home/) on a phone and a desktop, for the preview Matthew asked
// for with every change (Dec 1, 2026). Serves one checkout's home/ folder on this machine; the founding-spots API is
// blocked so no live data shows.   ROOT=<checkout>/home OUT=<folder> node tests/site_shots.mjs
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(process.env.ROOT || "home"), out = path.resolve(process.env.OUT || "shots"); fs.mkdirSync(out, {recursive: true});
const types = {".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".png": "image/png", ".webp": "image/webp", ".jpg": "image/jpeg", ".woff2": "font/woff2", ".svg": "image/svg+xml", ".json": "application/json"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html"; let f = path.join(root, p);
  if (!fs.existsSync(f) && fs.existsSync(f + ".html")) f += ".html"; if (!fs.existsSync(f)){ r.writeHead(404); return r.end(); }
  r.writeHead(200, {"content-type": types[path.extname(f)] || "application/octet-stream"}); fs.createReadStream(f).pipe(r); }).listen(8093);
const b = await chromium.launch(); let bad = 0;
for (const [name, vp, mob] of [["phone", {width: 390, height: 844}, true], ["desktop", {width: 1440, height: 900}, false]]){
  const ctx = await b.newContext({viewport: vp, deviceScaleFactor: mob ? 2 : 1, isMobile: mob, hasTouch: mob}), p = await ctx.newPage();
  p.on("pageerror", e => { console.log(name + " page error: " + e.message); bad++; });
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => r.abort());
  await p.goto("http://localhost:8093/", {waitUntil: "load"}); await p.waitForTimeout(1600);
  await p.screenshot({path: path.join(out, name + "-top.png")});
  await p.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 500){ scrollTo(0, y); await new Promise(r => setTimeout(r, 120)); } scrollTo(0, 0); });
  await p.waitForTimeout(800);
  await p.screenshot({path: path.join(out, name + "-full.png"), fullPage: true});
  console.log(name + " sideways overflow: " + await p.evaluate(() => document.documentElement.scrollWidth - innerWidth) + "px");
  await ctx.close();
}
await b.close(); srv.close(); process.exit(bad ? 1 : 0);
