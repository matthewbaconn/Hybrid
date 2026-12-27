// The top of the Home Screen web app stays sharp (Dec 26, Matthew: "I don't like how it's blurry at the top"). iOS 27 lays its own blur over the
// top ~105px of an installed web app unless (1) the status bar style isn't black-translucent and (2) a fixed, full-width box over 10px tall sits at
// the top with a solid colour. A browser can't draw that blur, so this checks both conditions on every tab, a back-arrow page and logged out, dark
// and light. The real thing on a simulated iPhone: tools/top-edge-sim.   Run: node tests/top_edge.mjs
import {chromium} from "playwright"; import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const src = fs.readFileSync("tests/coach_bar_clear.mjs", "utf8"), cut = (a, b) => src.slice(src.indexOf(a), src.indexOf(b));
const {ME, NOW} = new Function("const add=(d,n)=>{const x=new Date(d+'T12:00:00Z');x.setUTCDate(x.getUTCDate()+n);return x.toISOString().slice(0,10)};" + cut("const NOW", "const add") + cut("const USER", "let bad") + "; return {ME,NOW};")();
const T = {".html": "text/html", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".json": "application/json"};
const s = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p === "/") p = "/index.html"; fs.readFile(path.join(process.cwd(), p), (e, b) => { if (e){ r.writeHead(404); return r.end(); } r.writeHead(200, {"content-type": T[path.extname(p)] || "application/octet-stream"}); r.end(b); }); });
await new Promise(ok => s.listen(0, "127.0.0.1", ok)); const URL0 = "http://127.0.0.1:" + s.address().port;
let bad = 0, n = 0; const t = (ok, name, info) => { n++; if (!ok) bad++; console.log((ok ? "ok   " : "FAIL ") + name + (ok ? "" : " :: " + JSON.stringify(info))); };
t(!/<meta[^>]+content="black-translucent"/.test(fs.readFileSync("index.html", "utf8")), "the page never asks for the see-through status bar");
const b = await chromium.launch();
async function run(theme, out){
  const ctx = await b.newContext({viewport: {width: 402, height: 812}, isMobile: true, hasTouch: true, colorScheme: theme}); await ctx.clock.setFixedTime(new Date(NOW));
  await ctx.addInitScript(([th, o]) => { for (const [k, v] of [["hy-new", "9999"], ["hy-nask", String(Date.now())], ["hy-nonew", "1"], ["hy-ftour", "1"], ["hy-theme", th], ...(o ? [] : [["hp-token", "test"]])]) localStorage.setItem(k, v); Object.defineProperty(Navigator.prototype, "standalone", {get: () => true}); }, [theme, out]);
  await ctx.route("**/*", r => { const u = new URL(r.request().url()); if (u.origin === URL0) return r.continue(); if (u.pathname === "/api/me") return r.fulfill({json: ME}); return u.hostname.endsWith("workers.dev") ? r.fulfill({json: {ok: true, items: [], list: []}}) : r.abort(); });
  const p = await ctx.newPage(); await p.goto(URL0 + "/"); await p.waitForSelector(out ? ".welcome" : "#tabbar:not([hidden])"); await p.waitForTimeout(3000);
  const shut = async () => { for (let i = 0; i < 4 && await p.evaluate(() => { const k = document.querySelector(".back:not(.out)"); if (!k) return 0; (k.querySelector('[data-act="close"],.x') || k).click(); return 1; }); i++) await p.waitForTimeout(400); };
  const look = async at => { await shut(); for (const y of [0, 200]){ await p.evaluate(v => scrollTo(0, v), y); await p.waitForTimeout(250);
    // what iOS does: hit-test 4px down in the middle, whatever its pointer-events, then walk up to the first fixed or sticky box
    const r = await p.evaluate(() => { const st = document.createElement("style"); st.textContent = "*{pointer-events:auto!important}"; document.head.append(st); let e = document.elementFromPoint(innerWidth / 2, 4); st.remove();
      while (e && !/fixed|sticky/.test(getComputedStyle(e).position)) e = e.parentElement; if (!e) return null; const c = getComputedStyle(e), q = e.getBoundingClientRect();
      return {what: e.id || e.className, wide: q.width / (innerWidth - 8), tall: q.height, same: c.backgroundColor === getComputedStyle(document.body).backgroundColor, blur: c.backdropFilter, seen: c.visibility === "visible" && +c.opacity >= .1, tap: document.elementFromPoint(innerWidth / 2, 4).id !== "edge"}; });
    t(r && r.wide >= .9 && r.tall > 10 && r.same && r.blur === "none" && r.seen && r.tap, theme + " " + at + (y ? " scrolled" : "") + ": iOS gets the page colour for the top edge", r); } };
  if (out) await look("welcome");
  else { for (const tab of ["today", "plan", "food", "training", "activities"]){ await shut(); await p.evaluate(x => document.querySelector('#tabbar [data-tab="' + x + '"]').click(), tab); await p.waitForTimeout(500); await look(tab); }
    await p.evaluate(() => { const x = document.createElement("button"); x.dataset.act = "go"; x.dataset.scr = "set-acct"; document.body.append(x); x.click(); x.remove(); }); await p.waitForTimeout(600); await look("a page with a back arrow"); }
  await ctx.close();
}
await Promise.all([run("dark"), run("light"), run("dark", true), run("light", true)]);
// an icon added before Dec 26 keeps the see-through bar and its blur, so its top row sits 20px lower; nobody else's moves
const UA = v => "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/" + v + " Mobile/15E148 Safari/604.1";
await Promise.all([["an old icon on iOS 27", "27.2", true, 62, 82], ["a new icon on iOS 27", "27.2", true, 0, 0], ["an old icon on iOS 26", "26.5", true, 62, 62], ["Safari on iOS 27", "27.2", false, 0, 0]].map(async ([who, v, alone, inset, want]) => {
  const ctx = await b.newContext({viewport: {width: 402, height: 874}, isMobile: true, hasTouch: true, userAgent: UA(v)}); await ctx.addInitScript(a => Object.defineProperty(Navigator.prototype, "standalone", {get: () => a}), alone); await ctx.route("**/*", r => r.request().url().startsWith(URL0) ? r.continue() : r.abort());
  const p = await ctx.newPage(); await (await ctx.newCDPSession(p)).send("Emulation.setSafeAreaInsetsOverride", {insets: {top: inset, bottom: 0, left: 0, right: 0}}); await p.goto(URL0 + "/"); await p.waitForTimeout(500);
  const got = await p.evaluate(() => parseFloat(getComputedStyle(document.body).paddingTop)); t(got === want, who + ": the page starts " + want + "px down", got); await ctx.close(); }));
await b.close(); s.close(); console.log(bad ? bad + " of " + n + " FAIL" : "top edge: all " + n + " checks pass"); process.exit(bad ? 1 : 0);
