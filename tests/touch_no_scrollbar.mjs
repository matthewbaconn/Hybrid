// Phones and tablets show no scrollbar track in the app (Dec 8, 2026; Matthew saw one on his phone); a mouse and keyboard browser keeps its scrollbar.
//   node tests/touch_no_scrollbar.mjs
import {chromium} from "playwright"; import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(decodeURIComponent(new URL(import.meta.url).pathname)), "..");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json", ".woff2": "font/woff2"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(8147);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const b = await chromium.launch();
async function sw(opts){ const ctx = await b.newContext(opts), p = await ctx.newPage(); await p.route(/hybrid-api\.hybridapp\.workers\.dev|fonts\.g/, r => r.abort());
  await p.goto("http://localhost:8147/"); await p.waitForTimeout(800);
  const v = await p.evaluate(() => [getComputedStyle(document.documentElement).scrollbarWidth, getComputedStyle(document.body).scrollbarWidth]); await ctx.close(); return v; }
const phone = await sw({viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true});
t(phone[0] === "none" && phone[1] === "none", "phone (touch): scrollbar-width none on the page and its lists (" + phone + ")");
const desk = await sw({viewport: {width: 1280, height: 800}});
t(desk[0] !== "none", "mouse browser keeps its scrollbar (" + desk + ")");
await b.close(); srv.close(); console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
