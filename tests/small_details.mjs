import {chromium} from "playwright"; import http from "node:http"; import fs from "node:fs"; import path from "node:path";
// Little things that looked off when every screen was read side by side (Dec 22, Matthew: "I just want the little things to look good"):
//   words never break into letters, buttons in a row line up, a page doesn't say its title twice, short rows stay on one line, every row has its line, and buttons are 44px to tap.
// Made-up member, no live API.  Run: node tests/small_details.mjs
const src = fs.readFileSync("tests/coach_bar_clear.mjs","utf8"); const cut = (a,b)=>src.slice(src.indexOf(a), src.indexOf(b));
const {ME, NOW} = await (async()=>{ const m = "const add=(d,n)=>{const x=new Date(d+'T12:00:00Z');x.setUTCDate(x.getUTCDate()+n);return x.toISOString().slice(0,10)};" + cut('const NOW','const add') + cut('const USER','let bad') + "; return {ME,NOW};"; return new Function(m)(); })();
ME.features = {ask:true, friends:true};
ME.activities.forEach((a,i)=>{ a.mi = a.distance_mi; a.minutes = a.moving_sec/60; a.type = a.type==='Run'?'run':'lift'; });
const T = {".html":"text/html",".js":"text/javascript",".svg":"image/svg+xml",".png":"image/png",".woff2":"font/woff2",".jpg":"image/jpeg",".json":"application/json"};
const serve = root => new Promise(ok => { const s = http.createServer((q,r)=>{ let p = decodeURIComponent(q.url.split("?")[0]); if (p==="/") p="/index.html"; fs.readFile(path.join(root,p),(e,b)=>{ if(e){r.writeHead(404);return r.end();} r.writeHead(200,{"content-type":T[path.extname(p)]||"application/octet-stream"}); r.end(b); }); }); s.listen(0,"127.0.0.1",()=>ok("http://127.0.0.1:"+s.address().port)); });
const NEW = await serve(process.cwd());
let bad = 0, n = 0; const t = (ok, name, info) => { n++; if (!ok) bad++; console.log((ok ? "ok   " : "FAIL ") + name + (ok || info == null ? "" : " :: " + JSON.stringify(info))); };
const b = await chromium.launch();
async function run(w, h, theme){
  const tag = w + "x" + h + " " + theme, ctx = await b.newContext({viewport: {width: w, height: h}, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: theme}); await ctx.clock.setFixedTime(new Date(NOW));
  await ctx.addInitScript(th => { for (const [k, v] of [["hp-token", "test"], ["hy-new", "9999"], ["hy-nask", String(Date.now())], ["hy-nonew", "1"], ["hy-ftour", "1"], ["hy-theme", th]]) localStorage.setItem(k, v); window.Capacitor = {isNativePlatform: () => true, getPlatform: () => "ios", Plugins: {}}; }, theme);
  await ctx.route("**/*", r => { const u = new URL(r.request().url()); if (u.origin === NEW) return r.continue(); if (u.pathname === "/api/me") return r.fulfill({json: ME});
    if (u.pathname === "/api/community") return r.fulfill({json: {on: true, name: "Alex Runner", handle: "alex", focus: "run", friends: 0, requests: 0, photo: null}});
    if (u.hostname.endsWith("workers.dev")) return r.fulfill({json: {ok: true, items: [], list: [], shared: [], trains: [], posts: []}}); return r.abort(); });
  const p = await ctx.newPage(), errs = []; p.on("pageerror", e => errs.push(e.message));
  try { const cdp = await ctx.newCDPSession(p); await cdp.send("Emulation.setSafeAreaInsetsOverride", {insets: {top: h > 700 ? 59 : 20, bottom: h > 700 ? 34 : 0, left: 0, right: 0}}); } catch {}
  await p.goto(NEW + "/"); await p.waitForSelector("#tabbar:not([hidden])"); await p.waitForTimeout(800);
  for (let i = 0; i < 4; i++){ const o = await p.evaluate(() => { const k = document.querySelector(".back:not(.out)"); if (!k) return 0; const x = k.querySelector('[data-act="close"],.x'); x ? x.click() : k.click(); return 1; }); if (!o) break; await p.waitForTimeout(450); }
  const go = async x => { await p.evaluate(x => { const k = document.createElement("button"); k.dataset.act = "go"; k.dataset.scr = x; document.body.append(k); k.click(); k.remove(); }, x); await p.waitForTimeout(500); };
  const broken = sel => p.evaluate(sel => { const out = []; for (const e of document.querySelectorAll(sel)){ if (!e.checkVisibility() || e.closest(".pane.off")) continue; const k = document.createTreeWalker(e, 4); let x; while ((x = k.nextNode())) for (const m of x.nodeValue.matchAll(/[A-Za-z]{3,}/g)){ const g = document.createRange(); g.setStart(x, m.index); g.setEnd(x, m.index + m[0].length); if (new Set([...g.getClientRects()].map(r => Math.round(r.top))).size > 1) out.push(m[0]); } } return out; }, sel);
  for (const s of ["set-paces", "t-paces", "settings", "set-train", "set-hr", "set-run", "t-races"]){ await go(s); const x = await broken("#app .seg button,#app .scard > span,#app .scard > b"); t(!x.length, tag + " " + s + ": no word is broken into letters", x); }
  await go("t-paces"); const row = await p.evaluate(() => [...document.querySelectorAll("#app .pzs .fbtns .btn")].map(e => Math.round(e.getBoundingClientRect().top))); if (row.length) t(new Set(row).size === 1, tag + ": the paces buttons line up", row);
  await go("set-paces"); const row2 = await p.evaluate(() => [...document.querySelectorAll("#app .fbtns .btn")].map(e => Math.round(e.getBoundingClientRect().top))); t(row2.length < 2 || new Set(row2).size === 1, tag + ": Reset and Save line up", row2);
  await go("settings"); if (w >= 375){ const g = await p.evaluate(() => [...document.querySelectorAll("#app .srow.sseg")].map(e => Math.round(e.getBoundingClientRect().height))); t(g.length === 2 && Math.max(...g) < 72, tag + ": Appearance and Units each fit on one line", g); }
  await go("set-profile"); const line = await p.evaluate(() => { const e = [...document.querySelectorAll("#app .g-r")].find(x => /^Age/.test(x.textContent.trim())); return e && getComputedStyle(e, "::before").content; }); t(line === '""', tag + ": the Age row has its line", line);
  for (const s of ["set-account", "set-2fa"]){ await go(s); const d = await p.evaluate(() => { const v = e => e.checkVisibility() && e.getBoundingClientRect().width > 2, T = [...document.querySelectorAll("#app h1")].filter(v).map(e => e.textContent.trim().toLowerCase())[0]; return {T, twice: [...document.querySelectorAll("#app .card-h .lbl")].filter(v).slice(0, 1).map(e => e.textContent.trim()).filter(x => x.toLowerCase().startsWith(T))}; }); t(d.T && !d.twice.length, tag + " " + s + ": the title is said once", d); }
  await go("set-watch"); const c = await p.evaluate(() => [...document.querySelectorAll("#app .arow .abtn")].filter(e => e.checkVisibility()).map(e => Math.round(e.getBoundingClientRect().height))); t(!c.length || Math.min(...c) >= 44, tag + ": Connect buttons are 44px to tap", c);
  await go("set-hr"); const z = await p.evaluate(() => [...document.querySelectorAll("#app .zp")].map(e => Math.round(e.getBoundingClientRect().height))); t(z.length === 4 && Math.min(...z) >= 44, tag + ": zone boxes are 44px to tap", z);
  // the saved-workout page fills the screen, so it has no outline: it drew a thin grey line down both sides
  await go("activities"); await p.evaluate(() => { const x = document.createElement("button"); x.dataset.act = "tab"; x.dataset.tab = "activities"; document.querySelector('#tabbar [data-tab="activities"]').click(); }); await p.waitForTimeout(700);
  await p.evaluate(() => { const a = [...document.querySelectorAll("[data-act='aopen'],.actc[data-id],.actc")].find(e => e.checkVisibility()); if (a) a.click(); }); await p.waitForTimeout(900);
  await p.evaluate(() => { const e = [...document.querySelectorAll('[data-act="aedit"]')].find(e => e.checkVisibility()); if (e) e.click(); }); await p.waitForTimeout(900);
  const full = await p.evaluate(() => { const s = document.querySelector(".back:not(.out) .sheet.svb"); return s ? getComputedStyle(s).boxShadow : "never opened"; }); t(full === "none", tag + ": the full-page workout screen has no line down its sides", full);
  t(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), tag + ": nothing is wider than the screen"); t(!errs.length, tag + ": no errors", errs); await ctx.close();
}
await Promise.all([run(393, 852, "light"), run(375, 667, "dark"), run(320, 568, "light"), run(440, 956, "dark")]);
await b.close(); console.log(bad ? bad + " of " + n + " FAIL" : "small details: all " + n + " checks pass"); process.exit(bad ? 1 : 0);
