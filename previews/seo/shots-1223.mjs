// PREVIEW ONLY: phone pictures of the new parts, before (main) and after (this branch), dark and light
import {chromium} from "playwright"; import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const TY = {".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".woff2": "font/woff2"};
const serve = (root, port) => http.createServer((q, r) => { let f = decodeURIComponent(q.url.split("?")[0]); if (!path.extname(f)) f += ".html"; fs.readFile(path.join(root, "home", f), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": TY[path.extname(f)] || "text/html"}); r.end(b); }); }).listen(port);
const S = [serve("/tmp/before", 8101), serve(process.cwd(), 8102)], b = await chromium.launch();
const P = [["5k-plan-for-beginners", "3 miles yet?", "8-week 5K running plan"], ["race-pace-calculator", "How to use your race pace", "Race pace chart"], ["hybrid-training-plan", "How the week fits together", "What does a hybrid training week"],
  ["run-or-lift-first", "What the research says", "Does it matter if you run or lift first"], ["marathon-plan-that-adapts-to-sleep", "Does one bad night ruin", "Is there an app that adjusts workouts"],
  ["training-app-with-food-tracking", "How does the food tracking work", "How big is the food database"], ["marathon-plan-with-lifting", "Your week", "Your week"], ["hyrox-training-plan", "How many days a week should I train for HYROX", "Is there an app that builds a HYROX"], ["triathlon-training-plan", "Most of it should feel easy", "Is there a triathlon training app"]];
for (const theme of ["dark", "light"]){
  const ctx = await b.newContext({viewport: {width: 390, height: 844}, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: theme}), p = await ctx.newPage(); await p.route(/^https?:\/\/(?!localhost)/, r => r.abort());
  for (const [slug, was, h] of P) for (const [port, who, find] of [[8101, "before", was], [8102, "after", h]]){
    if (!find) continue;
    await p.goto("http://localhost:" + port + "/" + slug); await p.waitForTimeout(400);
    const y = await p.evaluate(x => { const d = [...document.querySelectorAll("summary")].find(e => e.textContent.includes(x)); if (d) d.parentElement.open = true; const e = d || [...document.querySelectorAll("h2")].find(e => e.textContent.includes(x)); return e ? e.getBoundingClientRect().top + scrollY - 90 : -1; }, find);
    console.log(theme, who, slug, y, "sideways scroll:", await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1));
    if (y < 0) continue; await p.evaluate(v => scrollTo(0, v), y); await p.waitForTimeout(250); await p.screenshot({path: "shots/" + slug + "-" + who + "-" + theme + ".png"});
  }
  await ctx.close();
}
await b.close(); S.forEach(s => s.close());
