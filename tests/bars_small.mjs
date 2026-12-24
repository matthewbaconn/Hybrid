import {chromium} from "playwright"; import http from "node:http"; import fs from "node:fs"; import path from "node:path";
// Smaller bars and a clean top (Dec 22, Matthew: "that shouldn't take up half the screen", "the logo should still be there and look smooth and
// nice", "there shouldn't be a separate bar hard that's harsh above the hit of the back arrow"):
//   - coach bar plus tab bar plus the space under them stay small, with every button still 44px to tap
//   - the coach bar folds away while you read down a page by hand and is back on the first scroll up, at the top, and on another tab
//   - the Mileset logo shows on every tab, at the top and scrolled, clear of the title; no line or blur marks off the top of any page
// Made-up member, no live API.  Run: node tests/bars_small.mjs
const src = fs.readFileSync("tests/coach_bar_clear.mjs","utf8"); const cut = (a,b)=>src.slice(src.indexOf(a), src.indexOf(b));
const {ME, NOW} = await (async()=>{ const m = "const add=(d,n)=>{const x=new Date(d+'T12:00:00Z');x.setUTCDate(x.getUTCDate()+n);return x.toISOString().slice(0,10)};" + cut('const NOW','const add') + cut('const USER','let bad') + "; return {ME,NOW};"; return new Function(m)(); })();
ME.features = {ask:true, friends:true};
ME.activities.forEach((a,i)=>{ a.mi = a.distance_mi; a.minutes = a.moving_sec/60; a.type = a.type==='Run'?'run':'lift'; });
const T = {".html":"text/html",".js":"text/javascript",".svg":"image/svg+xml",".png":"image/png",".woff2":"font/woff2",".jpg":"image/jpeg",".json":"application/json"};
const serve = root => new Promise(ok => { const s = http.createServer((q,r)=>{ let p = decodeURIComponent(q.url.split("?")[0]); if (p==="/") p="/index.html"; fs.readFile(path.join(root,p),(e,b)=>{ if(e){r.writeHead(404);return r.end();} r.writeHead(200,{"content-type":T[path.extname(p)]||"application/octet-stream"}); r.end(b); }); }); s.listen(0,"127.0.0.1",()=>ok("http://127.0.0.1:"+s.address().port)); });
const NEW = await serve(process.cwd());
let bad = 0, n = 0; const t = (ok, name, info) => { n++; if (!ok) bad++; console.log((ok ? "ok   " : "FAIL ") + name + (ok || info == null ? "" : " :: " + JSON.stringify(info))); };
const b = await chromium.launch();
async function run(w, h, theme, most, folded){
  const tag = w + "x" + h + " " + theme, ctx = await b.newContext({viewport: {width: w, height: h}, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: theme}); await ctx.clock.setFixedTime(new Date(NOW));
  await ctx.addInitScript(th => { for (const [k, v] of [["hp-token", "test"], ["hy-new", "9999"], ["hy-nask", String(Date.now())], ["hy-nonew", "1"], ["hy-ftour", "1"], ["hy-theme", th]]) localStorage.setItem(k, v); window.Capacitor = {isNativePlatform: () => true, getPlatform: () => "ios", Plugins: {}}; }, theme);
  await ctx.route("**/*", r => { const u = new URL(r.request().url()); if (u.origin === NEW) return r.continue(); if (u.pathname === "/api/me") return r.fulfill({json: ME});
    if (u.pathname === "/api/community") return r.fulfill({json: {on: true, name: "Alex Runner", handle: "alex", focus: "run", friends: 0, requests: 0, photo: null}});
    if (u.hostname.endsWith("workers.dev")) return r.fulfill({json: {ok: true, items: [], list: [], shared: [], trains: [], posts: []}}); return r.abort(); });
  const p = await ctx.newPage(), errs = []; p.on("pageerror", e => errs.push(e.message));
  try { const cdp = await ctx.newCDPSession(p); await cdp.send("Emulation.setSafeAreaInsetsOverride", {insets: {top: h > 700 ? 59 : 20, bottom: h > 700 ? 34 : 0, left: 0, right: 0}}); } catch {}
  await p.goto(NEW + "/"); await p.waitForSelector("#tabbar:not([hidden])"); await p.waitForTimeout(800);
  for (let i = 0; i < 4; i++){ const o = await p.evaluate(() => { const k = document.querySelector(".back:not(.out)"); if (!k) return 0; const x = k.querySelector('[data-act="close"],.x'); x ? x.click() : k.click(); return 1; }); if (!o) break; await p.waitForTimeout(450); }
  const wheel = async d => { await p.mouse.move(w / 2, h / 2); for (let i = 0; i < Math.abs(d) / 40; i++){ await p.mouse.wheel(0, Math.sign(d) * 40); await p.waitForTimeout(16); } await p.waitForTimeout(500); };
  const look = () => p.evaluate(() => { const q = e => e.getBoundingClientRect(), a = document.getElementById("askbar"), tb = document.getElementById("tabbar"), bar = document.querySelector("#app .pane:not(.off) .ibar") || document.querySelector("#app .ibar"), lg = bar.querySelector(".ibar-logo"), ti = bar.querySelector(".ibar-t"), up = a.checkVisibility({opacityProperty: true, visibilityProperty: true});
    const g = document.createRange(); g.selectNodeContents(ti); const im = lg && lg.querySelector("img"), l = im && q(im), hit = l && document.elementFromPoint(l.left + l.width / 2, l.top + l.height / 2), af = getComputedStyle(document.body, "::after");
    return {ask: up, plate: af.content !== "none" && af.display !== "none", stack: innerHeight - q(up ? a : tb).top, tap: [...tb.querySelectorAll("button"), ...(up ? [a] : [])].map(x => Math.round(q(x).height)), logo: !!hit && im.complete && im.naturalWidth > 0 && !!hit.closest(".ibar-logo"), apart: lg ? g.getBoundingClientRect().left - q(lg).right : null, on: bar.classList.contains("on"), line: getComputedStyle(bar).boxShadow, solid: getComputedStyle(bar).backgroundColor === getComputedStyle(document.body).backgroundColor, y: scrollY}; });
  for (const tab of ["plan", "food", "training", "activities", "today"]){
    await p.click('#tabbar [data-tab="' + tab + '"]'); await p.waitForTimeout(450); await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(150); const a = await look();
    t(a.ask && a.stack <= most, tag + " " + tab + ": both bars take " + Math.round(a.stack) + "px, " + most + " at most", a); t(Math.min(...a.tap) >= 44, tag + " " + tab + ": every button is still 44px to tap", a.tap); t(a.logo, tag + " " + tab + ": the logo shows at the top", a);
    await p.evaluate(() => scrollTo(0, 200)); await p.waitForTimeout(400); const s = await look(); if (s.y < 60) continue;
    t(s.ask, tag + " " + tab + ": a scroll the app makes itself leaves the coach bar", s); t(s.logo && s.solid && s.line === "none", tag + " " + tab + ": scrolled, the logo stays and the bar is one piece with the page", s); if (s.on) t(s.apart >= 6, tag + " " + tab + ": the logo and the small title don't touch", s.apart);
    if (tab !== "today") continue;
    await wheel(320); const d = await look(); t(!d.ask && !d.plate && d.stack <= folded, tag + ": reading down folds the coach bar, " + Math.round(d.stack) + "px left", d);
    await wheel(-80); t((await look()).ask, tag + ": the first scroll up brings it back"); await wheel(200); t(!(await look()).ask, tag + ": and down folds it again");
    await p.click('#tabbar [data-tab="food"]'); await p.waitForTimeout(500); t((await look()).ask, tag + ": another tab starts with the coach bar"); await p.click('#tabbar [data-tab="today"]'); await p.waitForTimeout(500); await wheel(320); await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(400); t((await look()).ask, tag + ": it is back at the top of the page");
    await p.click("#askbar"); await p.waitForTimeout(600); t(await p.evaluate(() => document.body.classList.contains("asking") || !!document.querySelector(".askback, .ask")), tag + ": one tap on it opens the coach"); await p.evaluate(() => { const x = document.querySelector('.back:not(.out) [data-act="close"], .back:not(.out) .x'); x ? x.click() : document.querySelector(".back:not(.out)")?.click(); }); await p.waitForTimeout(700);
  }
  await p.evaluate(() => { const x = document.createElement("button"); x.dataset.act = "go"; x.dataset.scr = "set-acct"; document.body.append(x); x.click(); x.remove(); }); await p.waitForTimeout(700); await p.evaluate(() => scrollTo(0, 60)); await p.waitForTimeout(350);
  const back = await p.evaluate(() => { const e = [...document.querySelectorAll("#app .ibar")].find(x => x.querySelector(".ibar-back") && x.checkVisibility()), c = getComputedStyle(e); return [c.backgroundColor === getComputedStyle(document.body).backgroundColor, c.boxShadow, c.borderBottomWidth, !!e.querySelector(".ibar-back")]; });
  t(back[0] && back[1] === "none" && back[2] === "0px" && back[3], tag + ": the back arrow's row is one piece with the page", back); t(!errs.length, tag + ": no errors", errs); await ctx.close();
}
await Promise.all([run(393, 852, "light", 124, 74), run(393, 852, "dark", 124, 74), run(320, 568, "light", 114, 64), run(440, 956, "dark", 124, 74)]);
await b.close(); console.log(bad ? bad + " of " + n + " FAIL" : "smaller bars: all " + n + " checks pass"); process.exit(bad ? 1 : 0);
