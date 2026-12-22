// PREVIEW ONLY, never merged. Before and after pictures of the website pages. Nothing live, no member data.
import {chromium} from "playwright"; import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const out = path.resolve(process.env.OUT || "shots"); fs.mkdirSync(out, {recursive: true});
const T = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".svg": "image/svg+xml", ".woff2": "font/woff2"};
const serve = (root, port) => http.createServer((q, r) => { let u = decodeURIComponent(q.url.split("?")[0]); if (u === "/") u = "/index.html"; if (!path.extname(u)) u += ".html";
  fs.readFile(path.join(root, "home", u), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": T[path.extname(u)] || "application/octet-stream"}); r.end(b); }); }).listen(port);
const S = {after: serve(process.env.AFTER, 8101), before: serve(process.env.BEFORE, 8102)};
const VIEW = {phone: {viewport: {width: 390, height: 844}, deviceScaleFactor: 2, isMobile: true, hasTouch: true}, tablet: {viewport: {width: 820, height: 1100}, deviceScaleFactor: 1}, desktop: {viewport: {width: 1280, height: 860}, deviceScaleFactor: 1}};
// [name, page, heading text to scroll to (null = top), both sides?]
const L = [["hyrox-top", "hyrox-pace-calculator", null, 1], ["hyrox-table", "hyrox-pace-calculator", "What HYROX finish time", 0], ["calorie-top", "calorie-calculator-for-runners", null, 1], ["sleep-top", "marathon-plan-that-adapts-to-sleep", null, 1], ["sleep-table", "marathon-plan-that-adapts-to-sleep", "What should you change", 0],
  ["half-top", "half-marathon-plan-for-lifters", null, 1], ["half-week", "half-marathon-plan-for-lifters", "What does a half marathon week", 0], ["runna-answer", "runna-alternative-with-food-tracking", "Is there a Runna", 0], ["strava-top", "strava-plus-nutrition", null, 1], ["strava-answer", "strava-plus-nutrition", "Does Strava track", 0],
  ["food-answer", "training-app-with-food-tracking", "Which training app", 0], ["guide-top", "run-or-lift-first", null, 1], ["tri-top", "triathlon-training-plan", null, 0], ["5k-top", "5k-plan-for-beginners", null, 0], ["fuel-top", "fueling-calculator", null, 0], ["strength-page-untouched", "running-and-strength-training-plan", null, 1]];
const b = await chromium.launch();
for (const [vn, v] of Object.entries(VIEW)) for (const theme of ["dark", "light"]){
  if (vn === "tablet" && theme === "light") continue;
  const ctx = await b.newContext({...v, colorScheme: theme}), p = await ctx.newPage(); await p.route(/^https?:\/\/(?!localhost)/, r => /api\/founding$/.test(r.request().url()) ? r.fulfill({status: 200, headers: {"access-control-allow-origin": "*"}, contentType: "application/json", body: JSON.stringify({left: 31, members: 69})}) : /fonts\.g/.test(r.request().url()) ? r.continue() : r.abort());
  for (const [name, pg, at, both] of L) for (const side of both ? ["before", "after"] : ["after"]){
    if (vn === "tablet" && !/table|answer|week/.test(name)) continue;
    await p.goto("http://localhost:" + (side === "after" ? 8101 : 8102) + "/" + pg, {waitUntil: "load"}); await p.waitForTimeout(500);
    if (at === "FOOTER"){ await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight)); await p.waitForTimeout(700); const f = p.locator("footer").last(); await f.screenshot({path: path.join(out, [name, vn, theme, side].join("-") + ".png")}); }
    else { if (at) await p.evaluate(at => { const h = [...document.querySelectorAll("h2,h3")].find(x => x.textContent.trim().startsWith(at)); if (!h) throw new Error("no heading " + at); window.scrollTo(0, h.getBoundingClientRect().top + scrollY - 90); }, at);
      await p.waitForTimeout(500); await p.screenshot({path: path.join(out, [name, vn, theme, side].join("-") + ".png")}); }
    const w = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth]); if (w[0] > w[1] + 1) console.log("WIDE " + [name, vn, side, w].join(" "));
  }
  await ctx.close();
}
await b.close(); Object.values(S).forEach(s => s.close());
