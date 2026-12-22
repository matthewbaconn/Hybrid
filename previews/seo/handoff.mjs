// PREVIEW ONLY: what the app's first screen shows for the website's button links. Every outside request is stubbed; no account is made.
import {chromium} from "playwright"; import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const T = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml", ".json": "application/json", ".woff2": "font/woff2"}, root = process.cwd();
http.createServer((q, r) => { let p = q.url.split("?")[0]; if (p === "/") p = "/index.html"; fs.readFile(path.join(root, p), (e, b) => { r.writeHead(e ? 404 : 200, {"content-type": T[path.extname(p)] || "text/html"}); r.end(e ? "" : b); }); }).listen(8098);
const b = await chromium.launch();
for (const qs of ["?src=offer-hyrox&goal=hyrox&go=plan", "?src=calc-hyrox&goal=hyrox", "?src=offer-half&goal=half&go=plan", "?src=offer-5k&goal=5k&go=plan", "?src=offer-sleep&goal=marathon&go=plan", "?src=offer-pace&go=plan", "?src=calc-pace&goal=marathon&gt=12600"]){
  const ctx = await b.newContext({viewport: {width: 390, height: 844}, deviceScaleFactor: 2}), p = await ctx.newPage(), sent = [], errs = []; p.on("pageerror", e => errs.push(e.message));
  await p.route(/^https?:\/\/(?!localhost)/, r => { if (r.request().method() !== "GET") sent.push(new URL(r.request().url()).pathname); return /workers\.dev/.test(r.request().url()) ? r.fulfill({json: {left: 31}}) : r.abort(); });
  await p.goto("http://localhost:8098/index.html" + qs); await p.waitForTimeout(3500);
  const o = await p.evaluate(() => ({h: [...document.querySelectorAll("h1,h2")].filter(x => x.offsetParent).map(x => x.textContent.trim()).slice(0, 3), on: [...document.querySelectorAll('[aria-pressed="true"],input:checked,[aria-checked="true"]')].filter(x => x.offsetParent).map(x => (x.dataset.v || x.value || "") + "|" + x.textContent.trim().slice(0, 20))}));
  const look = () => p.evaluate(() => ({h: [...document.querySelectorAll("h1,h2")].filter(x => x.offsetParent).map(x => x.textContent.trim()).slice(0, 3), on: [...document.querySelectorAll('[aria-pressed="true"],input:checked,[aria-checked="true"],[aria-selected="true"]')].filter(x => x.offsetParent).map(x => (x.dataset.v || x.value || "") + "|" + x.textContent.trim().slice(0, 20))}));
  for (let k = 1; k <= 2; k++){ const g = p.locator("button.btn, .obbtn, button", {hasText: /^(Get started|Continue|Next)$/}).filter({visible: true}).first(); if (!await g.count() || !await g.isEnabled()) break; await g.click(); await p.waitForTimeout(1200); console.log("   tap " + k + " " + JSON.stringify(await look())); await p.screenshot({path: "shots/app-" + (new URLSearchParams(qs).get("src")) + "-" + k + ".png"}); }
  console.log(qs, JSON.stringify(o), "sent:", sent.join(), "errors:", errs.join(" | ")); await p.screenshot({path: "shots/app-" + (new URLSearchParams(qs).get("src")) + ".png"}); await ctx.close();
}
await b.close(); process.exit(0);
