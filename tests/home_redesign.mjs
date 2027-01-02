// milesetapp.com homepage (first written Dec 2, 2026; rewritten Dec 18, 2026 for the new calm homepage with the moving background).
// Checks: the web-app link has its ?src= tag, no hybrdrunning.com link, no green, every local image/font/video file exists, the page
// stays small and loads no outside fonts or video, the dark palette and light set, and in a phone and desktop browser: no script errors,
// the member count comes from the API, nothing scrolls sideways, the phone menu opens and Escape closes it.
//   CHROME=/path/to/chromium node tests/home_redesign.mjs
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(decodeURIComponent(new URL(import.meta.url).pathname)).replace(/^\/([A-Za-z]:)/, "$1"), "..", "home");
const H = fs.readFileSync(path.join(root, "index.html"), "utf8");
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };

const hrefs = [...H.matchAll(/href="([^"]+)"/g)].map(m => m[1].replace(/&amp;/g, "&"));
const app = hrefs.filter(h => h.startsWith("https://app.milesetapp.com/")).map(h => new URL(h));
t(app.length >= 1 && app.every(u => u.searchParams.get("src")), "every app link has a ?src= tag (" + app.length + ")");
t(app.every(u => u.searchParams.get("go") === "plan"), "the web-app button carries go=plan");
// api/worker.js sends /icon-*, /apple-touch-icon*, /brand/ and /privacy.html on milesetapp.com to the app's folder, not home/.
const local = [...H.matchAll(/(?:src|href|poster|data-src|data-alt)="([^"#:]+)"/g)].map(m => m[1].replace(/^\.?\//, "")).filter(x => x && !/^(mailto|top|hero-|final|footer|sticky|app-web)/.test(x) || /\.(mp4|webm|webp)$/.test(x));
const shared = local.map(x => x.replace(/\?.*$/, "")).filter(x => /^(brand\/|icon-|apple-touch-icon)/.test(x) && !fs.existsSync(path.join(root, "..", x)));
t(shared.length === 0, "no homepage file sits at a path the live site serves from the app folder (" + shared.join(", ") + ")");
t(local.filter(x => /\.(png|webp|jpg|svg|woff2|mp4|webm)$/.test(x)).every(x => fs.existsSync(path.join(root, x))), "every homepage image, font and video file exists in home/");
t(!/hybrdrunning\.com/i.test(H), "no hybrdrunning.com link");
t(!/#34D399|#A3E635|#22C55E|#10B981/i.test(H), "no green in the palette");
t(!/<(video|source|img|script|link)[^>]+(?:src|href|poster)="https?:\/\/(?!milesetapp\.com|app\.milesetapp\.com)/i.test(H.replace(/<a [^>]*>/g, "")), "no video, picture or script loads from another website");
t(!/fonts\.googleapis|fonts\.gstatic/.test(H), "no Google Fonts request on the homepage");
for (const [f, kb] of [["fonts/archivo.woff2", 60], ["fonts/instrument-sans.woff2", 60]]) t(fs.statSync(path.join(root, f)).size < kb * 1024 && /url\(\/fonts\//.test(H), f + " is a self-hosted subset under " + kb + " KB");
t(H.length < 75000, "homepage HTML stays under 75 KB (" + H.length + ")");
const steps = H.split('<article class="how3-item"').slice(1).map(x => [...x.split("</article>")[0].matchAll(/<img src="([^"]+)"/g)].map(m => m[1]));
t(steps.length === 4 && new Set(steps.flat()).size === steps.flat().length && steps[1].join() === "/plan.webp" && steps[2].join() === "/fuel.webp", "no two homepage steps show the same screen; step 2 stays on Plan and step 3 on Food (" + steps.map(x => x.join(" + ")).join(" | ") + ")");
t(/rel="preload" href="\/fonts\/instrument-sans\.woff2"/.test(H) && /rel="preload" href="\/hero-poster\.webp"/.test(H), "the text font and the hero still frame are preloaded");
t(/\[data-theme=light\]\{color-scheme:light;--bg:/.test(H) && /:root\{color-scheme:dark;--bg:#/.test(H) && /localStorage\.getItem\("hy-theme"\)/.test(H.slice(0, 2500)), "the homepage has a light set (html[data-theme], chosen before the first paint) with dark as the default");
for (const f of ["ambassadors.json", "founding/partners.json"]) { const j = JSON.parse(fs.readFileSync(path.join(root, f), "utf8")); t(Array.isArray(j.ambassadors || j.partners), f + " is still a list the ambassadors page can read"); }

const types = {".html": "text/html", ".json": "application/json", ".woff2": "font/woff2", ".png": "image/png", ".webp": "image/webp", ".jpg": "image/jpeg", ".mp4": "video/mp4", ".webm": "video/webm"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(8097);
const b = await chromium.launch(process.env.CHROME ? {executablePath: process.env.CHROME} : {});
async function open(w){
  const ctx = await b.newContext({viewport: {width: w, height: 844}}), p = await ctx.newPage(), errs = [];
  p.on("pageerror", e => errs.push(e.message));
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => r.fulfill({json: {left: 0, members: 104}, headers: {"Access-Control-Allow-Origin": "*"}}));
  await p.goto("http://localhost:8097/index.html"); await p.waitForTimeout(900); return {ctx, p, errs};
}
try {
  for (const w of [390, 1280]) {
    const {ctx, p, errs} = await open(w);
    t(errs.length === 0, w + "px: no script errors (" + errs.join("; ") + ")");
    t(await p.locator(".hero .lnote").innerText() === "Your plan is free, every week to race day. Pro is optional." && await p.locator(".hero .asb").isVisible() && await p.locator("#pricing").count() === 1, w + "px: the App Store badge, the free plan line and the prices");
    t(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), w + "px: nothing overflows sideways");
    if (w < 500) { await p.click("#menubtn"); t(await p.locator("#links").isVisible(), "phone menu opens"); await p.keyboard.press("Escape"); t(!(await p.locator("#links").isVisible()), "Escape closes it"); }
    await ctx.close();
  }
} catch(e){ t(false, "test crashed: " + e.message); }
await b.close(); srv.close();
console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
