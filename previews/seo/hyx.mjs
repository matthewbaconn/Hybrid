// PREVIEW ONLY: station rows on the HYROX calculator, before (main) and after (fix branch)
import {chromium} from "playwright"; import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const TY = {".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".woff2": "font/woff2"};
const serve = (root, port) => http.createServer((q, r) => { let f = decodeURIComponent(q.url.split("?")[0]); if (f === "/") f = "/index"; if (!path.extname(f)) f += ".html"; const full = f.startsWith("/brand/") ? path.join(root, f) : path.join(root, "home", f); fs.readFile(full, (e, b) => { if (e){ r.writeHead(404); return r.end(); } r.writeHead(200, {"content-type": TY[path.extname(f)] || "text/html"}); r.end(b); }); }).listen(port);
const S = [serve("/tmp/before", 8103), serve("/tmp/first4", 8104)], b = await chromium.launch();
for (const [vn, vp] of [["phone", {width: 390, height: 844}], ["desktop", {width: 1280, height: 860}]]) for (const [port, who, root] of [[8103, "before", "/tmp/before"], [8104, "after", "/tmp/first4"]]){
  const ctx = await b.newContext({viewport: vp, deviceScaleFactor: 2, colorScheme: "light"}), p = await ctx.newPage();
  await p.route("https://app.milesetapp.com/brand/**", r => { const f = path.join(root, new URL(r.request().url()).pathname); return fs.existsSync(f) ? r.fulfill({contentType: TY[path.extname(f)], body: fs.readFileSync(f)}) : r.abort(); });
  await p.goto("http://localhost:" + port + "/hyrox-pace-calculator"); await p.waitForTimeout(400);
  await p.locator("#stations").evaluate(e => e.closest(".card").scrollIntoView()); await p.locator("#stations").locator("xpath=..").screenshot({path: `shots/hyx-${vn}-${who}.png`});
  await p.goto("http://localhost:" + port + "/"); await p.waitForTimeout(300);
  console.log(vn, who, "logo widths", JSON.stringify(await p.evaluate(() => [...document.querySelectorAll("img.st")].map(i => getComputedStyle(i).width))));
  await ctx.close();
}
await b.close(); S.forEach(s => s.close());
