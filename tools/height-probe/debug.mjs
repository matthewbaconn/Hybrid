import {createRequire} from "node:module"; import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = ".", {chromium} = createRequire(path.resolve(root) + "/x.js")("playwright");
const T = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png"};
const src = fs.readFileSync("index.html", "utf8"); const F = 'if (f) f.focus({preventScroll: true}); return; }\n  if ((act === "gsheetok"'; if (!src.includes(F)) throw Error("no focus line");
const V = {now: src, focusAfter: src.replace(F, F.replace("if (f) f.focus({preventScroll: true})", "if (f) queueMicrotask(() => f.focus({preventScroll: true}))")), noFocus: src.replace(F, F.replace("if (f) f.focus({preventScroll: true})", ""))};
let html = src; const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p === "/" || p === "/index.html"){ r.writeHead(200, {"content-type": "text/html"}); return r.end(html); } fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); return r.end(); } r.writeHead(200, {"content-type": T[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(8301);
const b = await chromium.launch(); const tap = (p, s) => p.evaluate(s => document.querySelector(s).click(), s), has = async (p, s) => (await p.locator(s).count()) > 0;
for (const [name, h] of Object.entries(V)){ html = h;
  const c = await b.newContext({viewport: {width: 393, height: 852}, isMobile: true, hasTouch: true}); const p = await c.newPage(); p.on("pageerror", e => console.log("ERR", e.message));
  await p.addInitScript(() => { Object.defineProperty(Navigator.prototype, "webdriver", {get: () => false, configurable: true}); localStorage.setItem("hy-units", "imperial"); sessionStorage.setItem("hp-intro-seen", "1");
    const d = Object.getOwnPropertyDescriptor(Element.prototype, "scrollTop"); window.__log = []; Object.defineProperty(Element.prototype, "scrollTop", {get: d.get, set(v){ d.set.call(this, v); if (this.classList.contains("wh")) window.__log.push("set " + this.dataset.n + "=" + v + "->" + d.get.call(this)); }}); });
  await p.route(/openstreetmap|open-meteo|connect\.facebook|accounts\.google|appleid|fonts\./, r => r.abort()); await p.route(/workers\.dev/, r => r.fulfill({json: {}}));
  await p.goto("http://localhost:8301/index.html"); await p.waitForSelector(".welcome h1"); await tap(p, '.welcome [data-act="d1"]'); await p.waitForSelector("#obg-h"); await tap(p, '.ob-list [data-act="gpick"][data-v="run"]');
  for (let i = 0; i < 10 && !(await has(p, ".ob-about")); i++){ if (await has(p, '.obg-foot [data-act="gnext"][disabled]')) await tap(p, '.ob-list [data-act="gpick"]'); await tap(p, '.obg-foot [data-act="gnext"]'); await p.waitForTimeout(250); }
  let bad = 0; for (let i = 0; i < 24; i++){ await p.waitForTimeout([0, 20, 60, 120][i % 4]);
    const r = await p.evaluate(async () => { window.__log = []; document.querySelector('[data-act="gsheet"][data-v="height"]').click(); const o = [], t0 = performance.now(); for (let k = 0; k < 26; k++){ await new Promise(r => requestAnimationFrame(r)); const s = [...document.querySelectorAll(".ob-psheet .wh")].map(w => w.scrollTop).join("/"); if (o.at(-1)?.split("@")[0] !== s) o.push(s + "@" + Math.round(performance.now() - t0)); } return {o, log: window.__log}; });
    if (r.o.at(-1).split("@")[0] !== "36/324"){ bad++; if (bad < 4) console.log("  bad", i, JSON.stringify(r)); } await tap(p, ".ob-psheet-x"); }
  console.log("OPEN", name, "wrong start:", bad, "of 24");
  // a finger, three ways
  const cdp = await c.newCDPSession(p);
  for (const how of ["synth", "touch"]){ await tap(p, '[data-act="gsheet"][data-v="height"]'); await p.waitForTimeout(700); const q = await p.locator(".ob-psheet .wh").nth(1).boundingBox(), x = q.x + q.width / 2, y = q.y + q.height / 2;
    await p.evaluate(() => { window.__ev = []; const w = document.querySelectorAll(".ob-psheet .wh")[1]; for (const e of ["touchstart", "touchmove", "touchcancel", "touchend", "pointercancel"]) w.addEventListener(e, z => window.__ev.push(e + (z.defaultPrevented ? "!" : ""))); w.addEventListener("scroll", () => window.__ev.push("s" + Math.round(w.scrollTop))); w.scrollTop = 72; });
    await p.waitForTimeout(200); const hit = await p.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return e.className + " " + e.textContent; }, [x, y]);
    if (how === "synth") await cdp.send("Input.synthesizeScrollGesture", {x, y, yDistance: -90, gestureSourceType: "touch", speed: 400});
    else { await cdp.send("Input.dispatchTouchEvent", {type: "touchStart", touchPoints: [{x, y}]}); for (let i = 1; i <= 9; i++){ await p.waitForTimeout(16); await cdp.send("Input.dispatchTouchEvent", {type: "touchMove", touchPoints: [{x, y: y - i * 10}]}); } await cdp.send("Input.dispatchTouchEvent", {type: "touchEnd", touchPoints: []}); }
    await p.waitForTimeout(700); console.log("FINGER", name, how, "on", hit, "from 72 to", await p.evaluate(() => document.querySelectorAll(".ob-psheet .wh")[1].scrollTop), (await p.evaluate(() => window.__ev.join(" "))).slice(0, 300)); await tap(p, ".ob-psheet-x"); await p.waitForTimeout(100); }
  await c.close(); }
await b.close(); srv.close();
