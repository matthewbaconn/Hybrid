// PREVIEW ONLY: phone pictures of the new parts, before (main) and after (this branch), dark and light
import {chromium} from "playwright"; import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const TY = {".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".woff2": "font/woff2"};
const serve = (root, port) => http.createServer((q, r) => { let f = decodeURIComponent(q.url.split("?")[0]); if (!path.extname(f)) f += ".html"; fs.readFile(path.join(root, "home", f), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": TY[path.extname(f)] || "text/html"}); r.end(b); }); }).listen(port);
const S = [serve("/tmp/before", 8103), serve("/tmp/first4", 8104)], b = await chromium.launch();
for (const theme of ["dark", "light"]){
  const ctx = await b.newContext({viewport: {width: 390, height: 844}, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: theme}), p = await ctx.newPage(); await p.addInitScript(() => { Date.now = () => Date.parse("2027-01-05T15:00:00Z"); }); await p.route(/^https?:\/\/(?!localhost)/, r => r.abort());
  for (const [port, who] of [[8103, "full"], [8104, "first4"]]){
    await p.goto("http://localhost:" + port + "/5k-plan-for-beginners"); await p.waitForTimeout(400);
    const at = async (sel, n) => { await p.evaluate(s => { const e = s.startsWith("text:") ? [...document.querySelectorAll("h2")].find(x => x.textContent.includes(s.slice(5))) : document.querySelector(s); scrollTo(0, e.getBoundingClientRect().top + scrollY - 60); }, sel); await p.waitForTimeout(250); await p.screenshot({path: "shots/5k-" + who + "-" + n + "-" + theme + ".png"}); };
    await p.screenshot({path: "shots/5k-" + who + "-top-" + theme + ".png"});
    await p.click("#wk button:nth-child(4)"); await at("#wk", "week4");
    await p.click("#wk button:nth-child(5)"); await at("#wk", "week5");
    await at("text:8-week 5K", "table"); await at("#rest,.card.cta", "card"); await p.screenshot({path: "shots/5k-" + who + "-all-" + theme + ".png", fullPage: true});
    console.log(theme, who, "sideways scroll:", await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1));
  }
  await ctx.close();
}
await b.close(); S.forEach(s => s.close());
