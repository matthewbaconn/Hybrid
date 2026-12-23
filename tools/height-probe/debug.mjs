import {createRequire} from "node:module"; import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = ".", {chromium} = createRequire(path.resolve(root) + "/x.js")("playwright");
const T = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png"};
const src = fs.readFileSync("index.html", "utf8"); const F = 'if (f) f.focus({preventScroll: true}); return; }\n  if ((act === "gsheetok"'; if (!src.includes(F)) throw Error("no focus line");
const V = {now: src}; const X = {focusAfter: src.replace(F, F.replace("if (f) f.focus({preventScroll: true})", "if (f) queueMicrotask(() => f.focus({preventScroll: true}))")), noFocus: src.replace(F, F.replace("if (f) f.focus({preventScroll: true})", ""))};
let html = src; const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p === "/" || p === "/index.html"){ r.writeHead(200, {"content-type": "text/html"}); return r.end(html); } fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); return r.end(); } r.writeHead(200, {"content-type": T[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(8301);
const b = await chromium.launch(); const tap = (p, s) => p.evaluate(s => document.querySelector(s).click(), s), has = async (p, s) => (await p.locator(s).count()) > 0;
for (const [name, h] of Object.entries(V)){ html = h;
  const c = await b.newContext({viewport: {width: 393, height: 852}, isMobile: true, hasTouch: true}); const p = await c.newPage(); p.on("pageerror", e => console.log("ERR", e.message));
  await p.addInitScript(() => { Object.defineProperty(Navigator.prototype, "webdriver", {get: () => false, configurable: true}); localStorage.setItem("hy-units", "imperial"); sessionStorage.setItem("hp-intro-seen", "1");
    const d = Object.getOwnPropertyDescriptor(Element.prototype, "scrollTop"); window.__log = []; Object.defineProperty(Element.prototype, "scrollTop", {get: d.get, set(v){ d.set.call(this, v); if (this.classList.contains("wh")) window.__log.push("set " + this.dataset.n + "=" + v + "->" + d.get.call(this)); }}); });
  await p.route(/openstreetmap|open-meteo|connect\.facebook|accounts\.google|appleid|fonts\./, r => r.abort()); await p.route(/workers\.dev/, r => r.fulfill({json: {}}));
  await p.goto("http://localhost:8301/index.html"); await p.waitForSelector(".welcome h1"); await tap(p, '.welcome [data-act="d1"]'); await p.waitForSelector("#obg-h"); await tap(p, '.ob-list [data-act="gpick"][data-v="run"]');
  for (let i = 0; i < 10 && !(await has(p, ".ob-about")); i++){ if (await has(p, '.obg-foot [data-act="gnext"][disabled]')) await tap(p, '.ob-list [data-act="gpick"]'); await tap(p, '.obg-foot [data-act="gnext"]'); await p.waitForTimeout(250); }
  await tap(p, '[data-act="gsheet"][data-v="bday"]'); await p.waitForSelector(".ob-psheet"); await p.fill("#g-bday", "1999-04-02"); await tap(p, ".ob-psheet-ok");
  const cdp = await c.newCDPSession(p);
  for (const rate of [1, 4]) for (const key of ["Escape", "x"]){ await cdp.send("Emulation.setCPUThrottlingRate", {rate}); let bad = 0; const N = rate === 1 ? 20 : 12;
    for (let i = 0; i < N; i++){ await tap(p, '[data-act="gsheet"][data-v="height"]'); await p.waitForSelector(".ob-psheet"); if (key === "x") await tap(p, ".ob-psheet-x"); else await p.keyboard.press("Escape"); await p.waitForTimeout([100, 0, 40, 100][i % 4]);
      await p.evaluate(() => { window.__log = []; window.__t0 = performance.now(); window.__o = []; const f = () => { const s = document.querySelectorAll(".ob-psheet").length + "|" + [...document.querySelectorAll(".ob-psheet .wh")].map(w => w.scrollTop + "(" + w.scrollHeight + ")").join("/"); if (window.__o.at(-1)?.split("@")[0] !== s) window.__o.push(s + "@" + Math.round(performance.now() - window.__t0)); if (performance.now() - window.__t0 < 420) requestAnimationFrame(f); }; requestAnimationFrame(f);
        document.querySelector('[data-act="gsheet"][data-v="height"]').click(); window.__log.push("click done, sheets " + document.querySelectorAll(".ob-psheet").length); });
      await p.waitForTimeout(450); const r = await p.evaluate(() => ({end: [...document.querySelectorAll(".ob-psheet .wh")].map(w => w.scrollTop).join("/"), o: window.__o, log: window.__log}));
      if (r.end !== "36/324"){ bad++; if (bad < 3) console.log("  bad", i, JSON.stringify(r)); } await tap(p, ".ob-psheet-x"); }
    console.log("OPEN", name, "cpu/" + rate, key, "wrong start:", bad, "of", N); }
  await c.close(); }
await b.close(); srv.close();
// run 3
