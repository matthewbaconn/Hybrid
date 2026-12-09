// The phone on milesetapp.com keeps a real phone's shape on every screen (Dec 8, 2026; Matthew: "fix this in the website so it looks like a
// real phone ... make sure the site looks good for all devices and in light and dark mode"). His dad's small laptop has a short window, the
// sticky phone shrank to about 160 px wide while its corners stayed 50 px round, and it showed as a pill.
// Opens the home page at 15 window sizes (a big monitor down to a small phone, and short laptop windows) in Dark and Light and checks, for
// every phone picture on the page (the sticky one in "How it works" is switched on, the others are checked too):
//   1. the corners are a phone's: corner radius between 12% and 20% of the phone's width (the pill was 27%)
//   2. it is phone-shaped: 2.0 to 2.4 times as tall as it is wide
//   3. the picture inside loaded, and it is the light twin in Light and the dark one in Dark
//   4. on a wide window the "How it works" phone fits between the sticky menu and the bottom of the window (nothing cut off or hidden under it)
//   5. the page doesn't scroll sideways
// Serves home/ itself and blocks every other network request.   node tests/site_phone_frame.mjs   (CHROME=/path/to/chromium if needed)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const repo = path.resolve(path.dirname(new URL(import.meta.url).pathname), ".."), root = path.join(repo, "home");
const T = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".woff2": "font/woff2", ".png": "image/png", ".webp": "image/webp", ".jpg": "image/jpeg", ".svg": "image/svg+xml"};
const PORT = 8139;
const srv = http.createServer((q, r) => {
  let p = decodeURIComponent(q.url.split("?")[0]); if (p === "/") p = "/index.html"; else if (!path.extname(p)) p += ".html";
  const f = p.startsWith("/brand/") ? path.join(repo, p) : path.join(root, p);
  fs.readFile(f, (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": T[path.extname(f)] || "application/octet-stream"}); r.end(b); });
}).listen(PORT);
// [width, height, label]
const SIZES = [[1920, 1080, "monitor"], [1536, 730, "Windows laptop"], [1440, 900, "MacBook"], [1366, 625, "small laptop"], [1280, 560, "short laptop"], [1180, 520, "very short laptop"], [1024, 600, "netbook"],
  [1000, 700, "just under the two-column layout"], [1001, 600, "just over it"], [820, 1180, "tablet"], [768, 1024, "small tablet"], [430, 932, "big phone"], [390, 844, "phone"], [360, 640, "small phone"], [320, 568, "tiny phone"]];
let bad = 0, checked = 0; const t = (ok, name, extra) => { checked++; if (!ok){ bad++; console.log("FAIL " + name + (extra ? "\n     " + extra : "")); } };
const b = await chromium.launch(process.env.CHROME ? {executablePath: process.env.CHROME} : {});
for (const [w, h, label] of SIZES) for (const scheme of ["dark", "light"]){
  const ctx = await b.newContext({viewport: {width: w, height: h}, colorScheme: scheme, isMobile: w < 500, hasTouch: w < 900}), p = await ctx.newPage();
  await p.route(/^https?:\/\/(?!localhost)/, r => r.abort());
  await p.goto("http://localhost:" + PORT + "/", {waitUntil: "load"}); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(400);
  const tag = w + "x" + h + " " + label + " " + scheme + ": ";
  // bring in the lazy pictures, then look at each phone
  await p.evaluate(() => document.querySelectorAll("img[loading=lazy]").forEach(i => i.loading = "eager")); await p.waitForTimeout(300);
  const n = await p.evaluate(() => document.querySelectorAll(".screen").length); t(n >= 5, tag + "the page has its phone pictures (" + n + ")");
  for (let i = 0; i < n; i++){
    // a wide window: scroll to that phone's own text so the sticky phone is the one switched on, as a visitor would see it
    await p.evaluate(i => { const s = document.querySelectorAll(".screen")[i], c = s.closest(".feat") ? document.querySelectorAll(".feat .copy")[i] : s; (c || s).scrollIntoView({block: "center"}); }, i); await p.waitForTimeout(700);
    const m = await p.evaluate(i => { const s = document.querySelectorAll(".screen")[i], r = s.getBoundingClientRect(), cs = getComputedStyle(s), img = s.querySelector("img"), nav = document.querySelector(".nav, header"), tabs = document.querySelector(".tabs, #tabs");
      return {w: r.width, h: r.height, top: r.top, bottom: r.bottom, radius: parseFloat(cs.borderTopLeftRadius), sticky: cs.position === "sticky", on: s.classList.contains("on"), src: img && img.currentSrc, ok: !!(img && img.complete && img.naturalWidth > 0),
        navBottom: nav ? nav.getBoundingClientRect().bottom : 0, tabsBottom: tabs && getComputedStyle(tabs).position !== "static" ? tabs.getBoundingClientRect().bottom : 0, vh: innerHeight}; }, i);
    const ratio = m.radius / m.w, name = tag + "phone " + (i + 1) + " ";
    t(ratio >= .12 && ratio <= .2, name + "has a phone's corners (radius " + m.radius.toFixed(1) + " of " + m.w.toFixed(0) + " wide = " + (ratio * 100).toFixed(0) + "%)");
    t(m.h / m.w >= 2 && m.h / m.w <= 2.4, name + "is phone-shaped (" + m.w.toFixed(0) + " x " + m.h.toFixed(0) + ")");
    t(m.ok, name + "picture loaded", m.src);
    const light = /-light\.webp/.test(m.src || ""); t(scheme === "light" ? light : !light, name + "picture is the " + scheme + " one", m.src);
    if (m.sticky && m.on){ const top = Math.max(m.navBottom, m.tabsBottom); t(m.top >= top - 1 && m.bottom <= m.vh + 1, name + "fits between the sticky menu and the bottom of the window (" + Math.round(m.top) + ".." + Math.round(m.bottom) + ", menu ends " + Math.round(top) + ", window " + m.vh + ")"); }
  }
  const sw = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth]); t(sw[0] <= sw[1] + 1, tag + "no sideways scroll (" + sw[0] + " wide on " + sw[1] + ")");
  await ctx.close();
}
await b.close(); srv.close();
console.log((bad ? "FAIL " : "ok   ") + "site phone frame: " + (checked - bad) + " of " + checked + " checks pass across " + SIZES.length + " window sizes, dark and light");
process.exit(bad ? 1 : 0);
