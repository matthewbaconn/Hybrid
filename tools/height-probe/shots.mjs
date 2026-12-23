// node shots.mjs <repo root> <tag> <out>: the height sheet in light and dark, phone sizes, large text, ft/in and cm
import {createRequire} from "node:module"; import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const [root, tag, out] = process.argv.slice(2); const {chromium} = createRequire(path.resolve(root) + "/x.js")("playwright");
const T = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p === "/") p = "/index.html"; fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); return r.end(); } r.writeHead(200, {"content-type": T[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(8300);
fs.mkdirSync(out, {recursive: true}); const b = await chromium.launch();
const tap = (p, s) => p.evaluate(s => document.querySelector(s).click(), s), has = async (p, s) => (await p.locator(s).count()) > 0;
for (const [n, w, h, theme, units, scale, key] of [["dark-ft", 393, 852, "dark", "imperial", 1, "height"], ["light-ft", 393, 852, "light", "imperial", 1, "height"], ["dark-cm", 393, 852, "dark", "metric", 1, "height"], ["light-cm", 393, 852, "light", "metric", 1, "height"], ["small-bigtext-ft", 320, 568, "dark", "imperial", 1.75, "height"], ["small-bigtext-cm", 320, 568, "light", "metric", 1.75, "height"], ["desktop-ft", 1280, 800, "dark", "imperial", 1, "height"], ["dark-bday", 393, 852, "dark", "imperial", 1, "bday"]]){
  const c = await b.newContext({viewport: {width: w, height: h}, isMobile: w < 600, hasTouch: w < 600, deviceScaleFactor: 2}); const p = await c.newPage();
  await p.addInitScript(o => { try { Object.defineProperty(Navigator.prototype, "webdriver", {get: () => false, configurable: true}); localStorage.setItem("hy-theme", o.theme); localStorage.setItem("hy-units", o.units); sessionStorage.setItem("hp-intro-seen", "1"); document.addEventListener("DOMContentLoaded", () => { if (o.scale !== 1) document.documentElement.style.fontSize = 16 * o.scale + "px"; }); } catch(e){} }, {theme, units, scale});
  await p.route(/openstreetmap|open-meteo|connect\.facebook|accounts\.google|appleid/, r => r.abort());
  await p.route(/workers\.dev/, r => r.fulfill({json: /founding/.test(r.request().url()) ? {left: 32, max: 100} : {}}));
  await p.goto("http://localhost:8300/index.html"); await p.waitForSelector(".welcome h1"); await tap(p, '.welcome [data-act="d1"]'); await p.waitForSelector("#obg-h"); await tap(p, '.ob-list [data-act="gpick"][data-v="run"]');
  for (let i = 0; i < 10 && !(await has(p, ".ob-about")); i++){ if (await has(p, '.obg-foot [data-act="gnext"][disabled]')) await tap(p, '.ob-list [data-act="gpick"]'); await tap(p, '.obg-foot [data-act="gnext"]'); await p.waitForTimeout(250); }
  await tap(p, '[data-act="gsheet"][data-v="' + key + '"]'); await p.waitForTimeout(900); await p.screenshot({path: path.join(out, tag + "-" + n + ".jpg"), type: "jpeg", quality: 60, scale: w > 600 ? "css" : "device"}); await c.close(); }
await b.close(); srv.close();
// run 3: 19cdf2a
