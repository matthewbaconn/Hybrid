// Layout check for milesetapp.com (Dec 6, 2026, the site takes the app's new look). Opens every page in home/ on a phone (390x844)
// and a desktop (1280x860), in Dark and in Light, and fails when something is laid out badly:
//   1. the page scrolls sideways, or something sticks out past the edge of the screen
//   2. text is cut off by the box it sits in
//   3. two cards, buttons or rows sit on top of each other
//   4. text is hard to read: contrast under 4.5:1 (3:1 for large text), measured against what is really behind it
//   5. a phone tap target (button or link on its own) is shorter than 24 px
//   6. a green or orange colour shows anywhere on the page (the brand has neither)
// Serves home/ itself (clean URLs like the live site), the brand logos from brand/, and blocks every other network request.
//   node tests/site_layout_check.mjs            (CHROME=/path/to/chromium if the default isn't found; PAGES=index,hyrox-training-plan to limit)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const repo = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const root = path.join(repo, "home");
const T = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".woff2": "font/woff2", ".png": "image/png", ".webp": "image/webp", ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".txt": "text/plain"};
const PORT = 8137;
const srv = http.createServer((q, r) => {
  let p = decodeURIComponent(q.url.split("?")[0]); if (p === "/") p = "/index.html"; else if (!path.extname(p)) p += ".html";
  const f = p.startsWith("/brand/") ? path.join(repo, p) : path.join(root, p);
  fs.readFile(f, (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": T[path.extname(f)] || "application/octet-stream"}); r.end(b); });
}).listen(PORT);
const only = process.env.PAGES ? process.env.PAGES.split(",") : null;
const pages = fs.readdirSync(root).filter(f => f.endsWith(".html") && !/^google/.test(f)).map(f => f.replace(/\.html$/, "")).filter(n => !only || only.includes(n)).sort();
const VIEWS = {phone: {viewport: {width: 390, height: 844}, deviceScaleFactor: 1, isMobile: true, hasTouch: true}, desktop: {viewport: {width: 1280, height: 860}, deviceScaleFactor: 1}};
let bad = 0, checked = 0; const t = (ok, name, extra) => { checked++; if (!ok){ bad++; console.log("FAIL " + name + (extra ? "\n     " + extra : "")); } };

const measure = () => {
  const W = innerWidth, out = {side: [], clip: [], overlap: [], contrast: [], small: [], hue: []};
  const vis = el => { const cs = getComputedStyle(el), r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && cs.display !== "none" && +cs.opacity > 0.05; };
  const name = el => el.tagName.toLowerCase() + (typeof el.className === "string" && el.className.trim() ? "." + el.className.trim().split(/\s+/).slice(0, 2).join(".") : "") + ' "' + (el.textContent || "").trim().replace(/\s+/g, " ").slice(0, 34) + '"';
  const scroller = el => { for (let e = el.parentElement; e && e !== document.body; e = e.parentElement){ const ox = getComputedStyle(e).overflowX; if (ox === "auto" || ox === "scroll" || ox === "hidden") return true; } return false; };
  const all = [...document.body.querySelectorAll("*")].filter(el => !/^(SCRIPT|STYLE|NOSCRIPT|SOURCE|PATH|SVG|BR)$/i.test(el.tagName) && vis(el));
  for (const el of all){ const r = el.getBoundingClientRect(); if ((r.right > W + 1 || r.left < -1) && r.left > -1000 && !scroller(el)) out.side.push(name(el) + " " + Math.round(r.left) + ".." + Math.round(r.right)); }
  // text cut off by a box that hides its overflow (a deliberate ellipsis or a scrolling strip is fine)
  for (const el of all){
    if (![...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) continue;
    const r = el.getBoundingClientRect();
    for (let e = el.parentElement; e && e !== document.body; e = e.parentElement){
      const cs = getComputedStyle(e); if (cs.overflowX === "visible" && cs.overflowY === "visible") continue;
      if (/auto|scroll/.test(cs.overflowX + cs.overflowY)) break;
      const q = e.getBoundingClientRect(); if (e.tagName === "DETAILS" || cs.textOverflow === "ellipsis") break;
      if (r.bottom > q.bottom + 2 || r.top < q.top - 2 || r.right > q.right + 2 || r.left < q.left - 2) out.clip.push(name(el) + " cut off by " + name(e));
      break;
    }
  }
  // siblings that sit on top of each other
  const BOX = /^(BUTTON|SECTION|A|LABEL|LI|ARTICLE|FIGURE)$/;
  for (const par of new Set(all.map(e => e.parentElement))){
    if (!par) continue;
    const kids = [...par.children].filter(k => vis(k) && BOX.test(k.tagName) && !/absolute|fixed|sticky/.test(getComputedStyle(k).position) && !/^(contents|inline)$/.test(getComputedStyle(k).display));
    for (let i = 0; i < kids.length; i++) for (let j = i + 1; j < kids.length; j++){
      const a = kids[i].getBoundingClientRect(), c = kids[j].getBoundingClientRect();
      const ox = Math.min(a.right, c.right) - Math.max(a.left, c.left), oy = Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top);
      if (ox > 3 && oy > 3) out.overlap.push(name(kids[i]) + " and " + name(kids[j]) + " overlap " + Math.round(oy) + "px");
    }
  }
  // contrast: the text colour against what really sits behind it (opaque ancestor colours; for a gradient, its worst stop)
  const parse = c => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const v = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return [v[0], v[1], v[2], v.length > 3 ? v[3] : 1]; };
  const lum = ([r, g, b]) => { const f = x => { x /= 255; return x <= .03928 ? x / 12.92 : Math.pow((x + .055) / 1.055, 2.4); }; return .2126 * f(r) + .7152 * f(g) + .0722 * f(b); };
  const over = (top, under) => [0, 1, 2].map(i => top[i] * top[3] + under[i] * (1 - top[3])).concat(1);
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
  const page = parse(getComputedStyle(document.documentElement).backgroundColor); const pageBg = page && page[3] ? page : parse(getComputedStyle(document.body).backgroundColor) || [255, 255, 255, 1];
  const backs = el => {   // list of possible backgrounds (more than one when a gradient or a picture is behind)
    let layers = [];
    for (let e = el; e; e = e.parentElement){
      const cs = getComputedStyle(e), bg = parse(cs.backgroundColor), img = cs.backgroundImage;
      if (img && img !== "none" && /gradient/.test(img)){
        const stops = (img.match(/rgba?\([^)]+\)/g) || []).map(parse).filter(Boolean);
        const solid = stops.filter(s => s[3] >= .6); if (solid.length) return solid.map(s => over(s, pageBg));
        // a faint glow: blend each stop over this element's own colour (or the page) and take the worst
        const under = bg && bg[3] ? over(bg, pageBg) : pageBg; return stops.length ? stops.map(s => over(s, under)).concat([under]) : [under];
      }
      if (img && img !== "none" && /url\(/.test(img)) return null;   // a picture behind text: skipped
      if (bg && bg[3] > 0){ layers.push(bg); if (bg[3] >= .99) break; }
    }
    let base = pageBg; for (const l of layers.reverse()) base = over(l, base); return [base];
  };
  for (const el of all){
    if (![...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) continue;
    if (el.closest("img, picture, svg, [aria-hidden=true]")) continue;
    const cs = getComputedStyle(el); const fg = parse(cs.color); if (!fg) continue;
    const bgs = backs(el); if (!bgs) continue;
    const size = parseFloat(cs.fontSize), large = size >= 24 || (size >= 18.66 && +cs.fontWeight >= 700), need = large ? 3 : 4.5;
    for (const bg of bgs){ const f = fg[3] < 1 ? over(fg, bg) : fg, r = ratio(f, bg); if (r < need){ out.contrast.push(name(el) + " " + r.toFixed(2) + ":1 (needs " + need + ")"); break; } }
  }
  // phone tap targets that stand alone
  if (W < 500) for (const el of all){ if (!/^(BUTTON|A)$/.test(el.tagName)) continue; const r = el.getBoundingClientRect(), inText = el.closest("p, li, footer, h1, h2, h3, details") && !el.closest("nav, .ctas, .group, .links, .pick, .seg");
    if (!inText && r.height < 24) out.small.push(name(el) + " " + Math.round(r.height) + "px tall"); }
  // no green or orange anywhere (hue ranges, for anything with some colour in it)
  const hueOf = c => { if (!c || c[3] < .3) return null; const r = c[0] / 255, g = c[1] / 255, b = c[2] / 255, M = Math.max(r, g, b), m = Math.min(r, g, b), d = M - m; if (d < .12 || M < .2) return null;
    let h = M === r ? ((g - b) / d) % 6 : M === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; if (h < 0) h += 360; return h; };
  for (const el of all){ const cs = getComputedStyle(el), r = el.getBoundingClientRect(); if (el.closest("img, picture") || r.width < 4) continue;
    for (const [k, v] of [["color", cs.color], ["background", cs.backgroundColor], ["border", cs.borderTopColor]]){
      if (k === "border" && parseFloat(cs.borderTopWidth) === 0) continue; const h = hueOf(parse(v));
      if (h != null && ((h >= 75 && h <= 170) || (h >= 8 && h <= 35))) out.hue.push(name(el) + " " + k + " " + v + " (hue " + Math.round(h) + ")"); } }
  out.scrollW = document.scrollingElement.scrollWidth; out.W = W; return out;
};

const exe = process.env.CHROME ? {executablePath: process.env.CHROME} : {};
const b = await chromium.launch(exe);
for (const pg of pages) for (const [vn, vw] of Object.entries(VIEWS)) for (const scheme of ["dark", "light"]){
  const ctx = await b.newContext({...vw, colorScheme: scheme}), p = await ctx.newPage(), errs = [];
  p.on("pageerror", e => errs.push(e.message));
  await p.route(/^https?:\/\/(?!localhost)/, r => { const u = new URL(r.request().url()); if (u.hostname === "app.milesetapp.com" && u.pathname.startsWith("/brand/")) return r.fulfill({status: 200, contentType: T[path.extname(u.pathname)] || "image/png", body: fs.existsSync(path.join(repo, u.pathname)) ? fs.readFileSync(path.join(repo, u.pathname)) : Buffer.alloc(0)}); return r.abort(); });
  await p.goto("http://localhost:" + PORT + "/" + (pg === "index" ? "" : pg), {waitUntil: "load"}); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(500);
  // open every closed <details> so its text is checked too, and bring the lazy pictures in
  await p.evaluate(() => { document.querySelectorAll("details").forEach(d => d.open = true); document.querySelectorAll("img[loading=lazy]").forEach(i => i.loading = "eager"); document.querySelectorAll(".screen").forEach(s => s.classList.add("on")); });
  await p.waitForTimeout(400);
  const m = await p.evaluate(measure), tag = pg + " " + vn + " " + scheme + ": ";
  t(!errs.length, tag + "no script errors", errs[0]);
  // Dec 23, 2026: the Strava logo's 150px width in site.css also hit the HYROX calculator's station rows (same class name)
  if (pg === "hyrox-pace-calculator"){ const w = await p.evaluate(() => [...document.querySelectorAll("div.st")].map(e => e.getBoundingClientRect().width / e.parentElement.clientWidth));
    t(w.length === 9 && w.every(x => x > .85), tag + "all nine station rows use the full width of their card", w.map(x => Math.round(x * 100) + "%").join(" ")); }
  t(m.scrollW <= m.W + 1, tag + "no sideways scroll (" + m.scrollW + " wide on " + m.W + ")");
  t(!m.side.length, tag + "nothing sticks out past the screen", m.side.slice(0, 4).join("; "));
  t(!m.clip.length, tag + "no text cut off", m.clip.slice(0, 4).join("; "));
  t(!m.overlap.length, tag + "no boxes on top of each other", m.overlap.slice(0, 4).join("; "));
  t(!m.contrast.length, tag + "text is readable (contrast)", m.contrast.slice(0, 5).join("; "));
  t(!m.small.length, tag + "phone tap targets are at least 24 px tall", m.small.slice(0, 4).join("; "));
  t(!m.hue.length, tag + "no green or orange", m.hue.slice(0, 4).join("; "));
  await ctx.close();
}
await b.close(); srv.close();
console.log((bad ? "FAIL " : "ok   ") + "site layout: " + (checked - bad) + " of " + checked + " checks pass across " + pages.length + " pages x 2 sizes x dark and light");
process.exit(bad ? 1 : 0);
