// Launch check for the new calm website (Dec 18, 2026). Serves home/ with clean URLs (/how-it-works -> how-it-works.html, like Cloudflare Pages) and checks:
//  1. every address that existed before still answers 200 with a title, and /ambassadors still holds the application form
//  2. the four new pages exist, each with its own title and canonical, one h1, and are in the sitemap
//  3. the home hero video has an mp4 (data-src) and a webm (data-alt), both files and the still frame exist, nothing loads from another site
//  4. every button link on the new pages carries a tracking tag (data-src, and ?src= on links to the web app)
//  5. no sideways scroll at 320, 360, 390, 430, 768 and 1440 wide on the five new pages
//   node tests/site_launch_check.mjs
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(decodeURIComponent(new URL(import.meta.url).pathname)).replace(/^\/([A-Za-z]:)/, "$1"), "..", "home");
const T = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".woff2": "font/woff2", ".png": "image/png", ".webp": "image/webp", ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".mp4": "video/mp4", ".webm": "video/webm", ".txt": "text/plain", ".xml": "application/xml", ".ico": "image/x-icon"};
const PORT = 8141;
const srv = http.createServer((q, r) => {
  let p = decodeURIComponent(q.url.split("?")[0]); if (p === "/") p = "/index.html"; else if (!path.extname(p)) p += ".html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end("nope"); return; } r.writeHead(200, {"content-type": T[path.extname(p)] || "application/octet-stream"}); r.end(b); });
}).listen(PORT);
const get = async p => fetch("http://localhost:" + PORT + p);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const rd = f => fs.readFileSync(path.join(root, f), "utf8");

// 1. nothing that existed is gone
const OLD = ["/", "/fueling-calculator", "/calorie-calculator-for-runners", "/carb-loading-calculator", "/race-pace-calculator", "/hyrox-pace-calculator", "/training-load-check", "/hyrox-training-plan",
  "/marathon-plan-with-lifting", "/running-and-strength-training-plan", "/triathlon-training-plan", "/5k-plan-for-beginners", "/half-marathon-plan-for-lifters", "/marathon-plan-that-adapts-to-sleep",
  "/runna-alternative-with-food-tracking", "/strava-plus-nutrition", "/training-app-with-food-tracking", "/train-together", "/links", "/ambassadors", "/terms", "/support", "/404", "/robots.txt", "/llms.txt", "/sitemap.xml", "/google59f1fe97e32e6c3b.html"];
for (const p of OLD) { const r = await get(p); const b = await r.text(); t(r.status === 200 && (/^\/google|\.txt$|\.xml$/.test(p) || /<title>[^<]+<\/title>/.test(b)), p + " answers 200" + (/\.xml|\.txt/.test(p) ? "" : " and has a title")); }
t(fs.existsSync(path.join(root, "..", "privacy.html")), "/privacy.html is still served from the repo root");
const amb = rd("ambassadors.html");
t(/id="applyform"/.test(amb) && /apply\.js/.test(amb), "/ambassadors keeps the current page with its application form");

// 2. new pages
const NEW = [["/", "index"], ["/how-it-works", "how-it-works"], ["/whats-new", "whats-new"], ["/founder", "founder"], ["/get-the-app", "get-the-app"]];
const titles = new Set(), sm = rd("sitemap.xml");
for (const [url, f] of NEW) {
  const h = rd(f + ".html"), title = (h.match(/<title>([^<]+)<\/title>/) || [])[1], canon = (h.match(/<link rel="canonical" href="([^"]+)"/) || [])[1];
  titles.add(title);
  t(!!title && title.length > 15 && canon === "https://milesetapp.com" + (url === "/" ? "/" : url), url + " has its own title and canonical (" + canon + ")");
  t((h.match(/<h1[ >]/g) || []).length === 1, url + " has exactly one h1");
  t(/<meta name="description" content="[^"]{40,}/.test(h) && !/noindex/.test(h) && /<html[^>]*data-route="[a-z]+"/.test(h), url + " has a description, is indexable and has its route set (no PREVIEW title prefix)");
  t(url === "/" || sm.includes("<loc>https://milesetapp.com" + url + "</loc>"), url + " is in the sitemap");
  t([...h.matchAll(/<img\b[^>]*>/g)].every(m => /\balt="/.test(m[0])), url + ": every picture has alt text");
}
t(titles.size === NEW.length, "the five new pages have five different titles");

// 3. hero video
const home = rd("index.html"), v = (home.match(/<video class="lo"[^>]*>/) || [""])[0];
const dsrc = (v.match(/data-src="([^"]+)"/) || [])[1], dalt = (v.match(/data-alt="([^"]+)"/) || [])[1], poster = (v.match(/poster="([^"]+)"/) || [])[1];
t(/\.mp4$/.test(dsrc || "") && /\.webm$/.test(dalt || ""), "the hero video has an mp4 (data-src) and a webm (data-alt)");
t(/\bmuted\b/.test(v) && /\bloop\b/.test(v) && /\bplaysinline\b/.test(v) && /\bautoplay\b/.test(v), "the hero video is muted, looping, playsinline and autoplay");
for (const f of [dsrc, dalt, poster]) { const r = f ? await get(f) : {status: 0}; const n = r.status === 200 ? (await r.arrayBuffer()).byteLength : 0; t(n > 20000, (f || "(missing)") + " exists (" + Math.round(n / 1024) + " KB)"); }
t(NEW.every(([, f]) => !/(src|poster|data-src|data-alt)="https?:\/\/(?!(?:app\.)?milesetapp\.com)[^"]*\.(mp4|webm|mov)/i.test(rd(f + ".html"))), "no video loads from another website");

// 4. tracking tags
for (const [url, f] of NEW) {
  const h = rd(f + ".html"), btns = [...h.matchAll(/<a [^>]*class="[^"]*\b(?:btn|ftry|stk)\b[^"]*"[^>]*>/g)].map(m => m[0]);
  t(btns.length >= 2 && btns.every(a => /data-src="[a-z-]+"/.test(a)), url + ": all " + btns.length + " button links carry a data-src tag");
  const appLinks = [...h.matchAll(/href="(https:\/\/app\.milesetapp\.com[^"]*)"/g)].map(m => m[1].replace(/&amp;/g, "&"));
  t(appLinks.every(l => /[?&]src=[a-z-]+/.test(l)), url + ": every link to the web app has ?src= (" + appLinks.length + ")");
}

// 5. no sideways scroll
const b = await chromium.launch(process.env.CHROME ? {executablePath: process.env.CHROME} : {});
for (const w of [320, 360, 390, 430, 768, 1440]) for (const [url] of NEW) {
  const ctx = await b.newContext({viewport: {width: w, height: w > 700 ? 900 : 800}, isMobile: w < 500, hasTouch: w < 900}), p = await ctx.newPage();
  await p.route(/^https?:\/\/(?!localhost)/, r => r.abort());
  await p.goto("http://localhost:" + PORT + url, {waitUntil: "load"}); await p.waitForTimeout(500);
  const o = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth]); t(o[0] <= o[1], w + "px " + url + ": no sideways scroll (" + o[0] + " on " + o[1] + ")");
  await ctx.close();
}
await b.close(); srv.close();
console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
