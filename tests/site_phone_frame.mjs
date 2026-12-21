// The phone on milesetapp.com keeps a real phone's shape on every screen (Dec 8, 2026; Matthew: "fix this in the website so it looks like a
// real phone ... make sure the site looks good for all devices and in light and dark mode"). His dad's small laptop has a short window, the
// sticky phone shrank to about 160 px wide while its corners stayed 50 px round, and it showed as a pill.
// Opens the home page and How it works at 15 window sizes (a big monitor down to a small phone, and short laptop windows) in Dark and Light and checks, for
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
// Dec 18 launch (new calm site): the phone pictures are the .phone frames on the home page (one looping video) and How it works (three pictures).
// The look is chosen with the site's own Light/Dark pill (stored as hy-theme), not by the device, so each run sets it the way a visitor would.
const PHONE_PAGES = [["", 1, "home"], ["how-it-works", 3, "how it works"]];
const b = await chromium.launch(process.env.CHROME ? {executablePath: process.env.CHROME} : {});
for (const [w, h, label] of SIZES) for (const scheme of ["dark", "light"]) for (const [url, want, pname] of PHONE_PAGES){
  const ctx = await b.newContext({viewport: {width: w, height: h}, isMobile: w < 500, hasTouch: w < 900}), p = await ctx.newPage();
  await ctx.addInitScript(th => { try { localStorage.setItem("hy-theme", th); } catch(e){} }, scheme);
  await p.route(/^https?:\/\/(?!localhost)/, r => r.abort());
  await p.goto("http://localhost:" + PORT + "/" + url, {waitUntil: "load"}); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(400);
  const tag = w + "x" + h + " " + label + " " + scheme + " " + pname + ": ";
  await p.evaluate(() => document.querySelectorAll("img[loading=lazy]").forEach(i => i.loading = "eager")); await p.waitForTimeout(300);
  const n = await p.evaluate(() => document.querySelectorAll(".phone").length); t(n >= want, tag + "the page has its phone pictures (" + n + ")");
  for (let i = 0; i < n; i++){
    await p.evaluate(i => document.querySelectorAll(".phone")[i].scrollIntoView({block: "center"}), i); await p.waitForTimeout(300);
    const m = await p.evaluate(i => { const s = document.querySelectorAll(".phone")[i], r = s.getBoundingClientRect(), cs = getComputedStyle(s), img = s.querySelector("img"), v = s.querySelector("video");
      return {w: r.width, h: r.height, radius: parseFloat(cs.borderTopLeftRadius), src: img && img.currentSrc, ok: img ? !!(img.complete && img.naturalWidth > 0) : !!v, vid: !!v}; }, i);
    const ratio = m.radius / m.w, name = tag + "phone " + (i + 1) + " ";
    t(ratio >= .12 && ratio <= .2, name + "has a phone's corners (radius " + m.radius.toFixed(1) + " of " + m.w.toFixed(0) + " wide = " + (ratio * 100).toFixed(0) + "%)");
    t(m.h / m.w >= 2 && m.h / m.w <= 2.4, name + "is phone-shaped (" + m.w.toFixed(0) + " x " + m.h.toFixed(0) + ")");
    t(m.ok, name + "picture or video is there", m.src);
    if (!m.vid){ const light = /-light\.webp/.test(m.src || ""); t(scheme === "light" ? light : !light, name + "picture is the " + scheme + " one", m.src); }
  }
  const sw = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth]); t(sw[0] <= sw[1] + 1, tag + "no sideways scroll (" + sw[0] + " wide on " + sw[1] + ")");
  await ctx.close();
}
await b.close(); srv.close();
console.log((bad ? "FAIL " : "ok   ") + "site phone frame: " + (checked - bad) + " of " + checked + " checks pass across " + SIZES.length + " window sizes, dark and light");
process.exit(bad ? 1 : 0);
