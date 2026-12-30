// PREVIEW ONLY: from Jan 1, does every page read the same as main does (where launch.js swaps the words), and what does a reader without scripts see
import {chromium} from "playwright"; import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const TY = {".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".woff2": "font/woff2"};
const serve = (root, port) => http.createServer((q, r) => { let f = decodeURIComponent(q.url.split("?")[0]); if (f === "/") f = "/index"; if (!path.extname(f)) f += ".html"; fs.readFile(path.join(root, "home", f), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": TY[path.extname(f)] || "text/html"}); r.end(b); }); }).listen(port);
const s1 = serve("/tmp/before", 8105), s2 = serve(".", 8106), b = await chromium.launch(), JAN1 = Date.parse("2027-01-01T15:00:00Z");
const OLD = /founding 100|free for life|before january 1|by december 31|first 100 (members|people)|never pay/i;
async function text(port, u, js, shot){ const ctx = await b.newContext({viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true, reducedMotion: "reduce", colorScheme: "light", javaScriptEnabled: js}), p = await ctx.newPage(), errs = []; p.on("pageerror", e => errs.push(e.message));
  await p.route(/^https?:\/\/(?!localhost)/, r => /api\/founding$/.test(r.request().url()) ? r.fulfill({json: {left: 0, members: 104}, headers: {"access-control-allow-origin": "*"}}) : r.abort());
  if (js) await p.clock.install({time: JAN1}); await p.goto("http://localhost:" + port + u); await p.waitForTimeout(250);
  const t = await p.evaluate(() => [document.title, ...[...document.querySelectorAll("meta[content]")].map(m => m.content), ...[...document.querySelectorAll("details")].map(e => e.textContent), document.body.innerText].join("\n")), wide = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
  if (shot) await p.screenshot({path: "shots/" + shot + ".png", fullPage: false}); await ctx.close(); return {t, wide, errs}; }
let same = 0, diff = 0, left = 0;
for (const f of fs.readdirSync("home").filter(f => /\.html$/.test(f) && !/^google|^404/.test(f)).sort()){
  const u = "/" + f.replace(/(index)?\.html$/, ""), a = await text(8105, u, true), c = await text(8106, u, true, /^(index|get-the-app|links|train-together|training-app-with-food-tracking|strava-plus-nutrition)\.html$/.test(f) ? "jan1-" + f.replace(".html", "") : ""), n = await text(8106, u, false), o = await text(8105, u, false);
  const A = a.t.split("\n"), C = c.t.split("\n"), d = [...A.filter(x => !C.includes(x)).map(x => "  main: " + x.slice(0, 300)), ...C.filter(x => !A.includes(x)).map(x => "  here: " + x.slice(0, 300))];
  if (d.length){ diff++; console.log("DIFFERENT " + u + "\n" + d.join("\n")); } else same++;
  if (c.wide || c.errs.length) console.log("PROBLEM " + u + " wide " + c.wide + " " + c.errs);
  const m = n.t.match(OLD); if (m && !/terms|support|ambassadors/.test(f)){ left++; console.log("NO SCRIPTS, STILL SAYS " + u + ": " + n.t.slice(Math.max(0, m.index - 80), m.index + 80).replace(/\s+/g, " ")); }
  if (OLD.test(o.t) && !m) console.log("no scripts, fixed " + u);
}
console.log(same + " pages read the same as main from Jan 1, " + diff + " differ, " + left + " still make the offer without scripts"); await b.close(); s1.close(); s2.close();
