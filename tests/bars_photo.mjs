import {chromium} from "playwright"; import http from "node:http"; import fs from "node:fs"; import path from "node:path";
// The bars at the top and bottom of every tab, and your own photo (Dec 22, Matthew, on his phone: the title, bell and profile circle were
// blurry once the page scrolled; the page behind the tab bar looked "blocked/blurred"; "can people add profile pictures?"):
//   - a scrolled top bar is solid with no blur on it or on anything around it, its title is fully shown, and nothing covers the profile circle
//   - the coach bar and the tabs float, solid (his pick, "A, the floating no haze"): nothing fades or blurs above them, no page text shows between
//     them, the page shows beside them, and the last line of every page scrolls fully clear
//   - what slides under a scrolled top bar fades into the page colour (Dec 26, "smooth and not so sharp"): a short strip, colour only, no blur, taps go
//     through it, none of it before you scroll, and it stays while a sheet is open
//   - your photo takes the place of your initials in the header and the Profile sheet, and the camera there opens the photo card
// Made-up member, no live API.  Run: node tests/bars_photo.mjs
const src = fs.readFileSync("tests/coach_bar_clear.mjs","utf8"); const cut = (a,b)=>src.slice(src.indexOf(a), src.indexOf(b));
const {ME, NOW} = await (async()=>{ const m = "const add=(d,n)=>{const x=new Date(d+'T12:00:00Z');x.setUTCDate(x.getUTCDate()+n);return x.toISOString().slice(0,10)};" + cut('const NOW','const add') + cut('const USER','let bad') + "; return {ME,NOW};"; return new Function(m)(); })();
ME.features = {ask:true, friends:true};
ME.activities.forEach((a,i)=>{ a.mi = a.distance_mi; a.minutes = a.moving_sec/60; a.type = a.type==='Run'?'run':'lift'; });
const T = {".html":"text/html",".js":"text/javascript",".svg":"image/svg+xml",".png":"image/png",".woff2":"font/woff2",".jpg":"image/jpeg",".json":"application/json"};
const serve = root => new Promise(ok => { const s = http.createServer((q,r)=>{ let p = decodeURIComponent(q.url.split("?")[0]); if (p==="/") p="/index.html"; fs.readFile(path.join(root,p),(e,b)=>{ if(e){r.writeHead(404);return r.end();} r.writeHead(200,{"content-type":T[path.extname(p)]||"application/octet-stream"}); r.end(b); }); }); s.listen(0,"127.0.0.1",()=>ok("http://127.0.0.1:"+s.address().port)); });
const NEW = await serve(process.cwd());
const px = "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/yQALCAABAAEBAREA/8wABgAQEAX/2gAIAQEAAD8A0s8g/9k=";
let bad = 0, n = 0; const t = (ok, name, info) => { n++; if (!ok) bad++; console.log((ok ? "ok   " : "FAIL ") + name + (ok || info == null ? "" : " :: " + JSON.stringify(info))); };
const b = await chromium.launch();
async function run(w, h, theme, photo){
  const tag = w + "x" + h + " " + theme, ctx = await b.newContext({viewport: {width: w, height: h}, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: theme}); await ctx.clock.setFixedTime(new Date(NOW));
  await ctx.addInitScript(th => { for (const [k, v] of [["hp-token", "test"], ["hy-new", "9999"], ["hy-nask", String(Date.now())], ["hy-nonew", "1"], ["hy-ftour", "1"], ["hy-theme", th]]) localStorage.setItem(k, v); window.Capacitor = {isNativePlatform: () => true, getPlatform: () => "ios", Plugins: {}}; }, theme);
  await ctx.route("**/*", r => { const u = new URL(r.request().url()); if (u.origin === NEW) return r.continue(); if (u.pathname === "/api/me") return r.fulfill({json: ME});
    if (u.pathname === "/api/community") return r.fulfill({json: {on: true, name: "Alex Runner", handle: "alex", focus: "run", friends: 0, requests: 0, photo: photo ? "ph1" : null}}); if (u.pathname === "/api/community/photo-data") return r.fulfill({json: {data: px}});
    if (u.hostname.endsWith("workers.dev")) return r.fulfill({json: {ok: true, items: [], list: [], shared: [], trains: [], posts: []}}); return r.abort(); });
  const p = await ctx.newPage(), errs = []; p.on("pageerror", e => errs.push(e.message));
  try { const cdp = await ctx.newCDPSession(p); await cdp.send("Emulation.setSafeAreaInsetsOverride", {insets: {top: h > 700 ? 59 : 20, bottom: h > 700 ? 34 : 0, left: 0, right: 0}}); } catch {}
  await p.goto(NEW + "/"); await p.waitForSelector("#tabbar:not([hidden])"); await p.waitForTimeout(800);
  for (let i = 0; i < 4; i++){ const o = await p.evaluate(() => { const k = document.querySelector(".back:not(.out)"); if (!k) return 0; const x = k.querySelector('[data-act="close"],.x'); x ? x.click() : k.click(); return 1; }); if (!o) break; await p.waitForTimeout(450); }
  for (const tab of ["plan", "food", "today", "training", "activities"]){
    await p.click('#tabbar [data-tab="' + tab + '"]'); await p.waitForTimeout(450); const rest = await p.evaluate(() => { const c = getComputedStyle(document.querySelector("#app .pane:not(.off) .ibar")); return [c.backgroundColor, c.backdropFilter || "none", getComputedStyle(document.body).backgroundColor]; });
    t(rest[0] === rest[2] && rest[1] === "none", tag + " " + tab + ": the top bar is solid before scrolling too", rest); await p.evaluate(() => scrollTo(0, 260)); await p.waitForTimeout(350);
    const r = await p.evaluate(() => { const bar = document.querySelector("#app .pane:not(.off) .ibar") || document.querySelector("#app .ibar"), cs = getComputedStyle(bar), solid = e => { const m = getComputedStyle(e).backgroundColor.match(/[\d.]+/g); return m && (m.length < 4 || +m[3] === 1); };
      let blur = []; for (let e = bar; e && e !== document.documentElement; e = e.parentElement){ const c = getComputedStyle(e); if ((c.backdropFilter || "none") !== "none" || c.filter !== "none" || (e !== bar && +c.opacity < 1)) blur.push(e.className); }
      for (const e of bar.querySelectorAll("*")){ const c = getComputedStyle(e); if ((c.backdropFilter || "none") !== "none" || (c.filter !== "none" && !/svg/i.test(e.tagName))) blur.push(e.className); }
      const pf = bar.querySelector(".pfav"), q = pf.getBoundingClientRect(), hit = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2);
      const af = getComputedStyle(document.body, "::after"), top = innerHeight - parseFloat(af.bottom) - parseFloat(af.height), ask = document.getElementById("askbar").getBoundingClientRect(), tb = document.getElementById("tabbar").getBoundingClientRect();
      return {on: bar.classList.contains("on"), solid: solid(bar), title: +getComputedStyle(bar.querySelector(".ibar-t")).opacity, blur, hit: !!(hit && hit.closest(".pfav")), img: !!pf.querySelector("img"),
        base: /^rgb\(/.test(af.backgroundColor) && af.backgroundImage === "none" && af.boxShadow === "none" && +af.opacity === 1, plate: [top, innerHeight - parseFloat(af.bottom), parseFloat(af.left), parseFloat(af.right)],
        flat: [document.getElementById("askbar"), document.getElementById("tabbar")].every(e => { const c = getComputedStyle(e); return solid(e) && /0px 0px 0px 6px/.test(c.boxShadow) && (c.backdropFilter || "none") === "none" && !/rgba?\([^)]*\) 0px \d*[1-9]\d*px(?!.*inset)/.test(c.boxShadow); }), top, ask: [ask.top, ask.bottom], tb: [tb.top, tb.bottom], w: [ask.left, innerWidth - ask.right, tb.left, innerWidth - tb.right]}; });
    const soft = () => p.evaluate(() => { const e = document.querySelector("#app .pane:not(.off) .ibar"), c = getComputedStyle(e, "::after"), q = e.getBoundingClientRect(), hit = document.elementFromPoint(innerWidth / 2, q.bottom + 6); return {op: +c.opacity, h: parseFloat(c.height), grad: /^linear-gradient/.test(c.backgroundImage), blur: c.filter + (c.backdropFilter || "none"), tap: c.pointerEvents === "none" && !(hit && hit.closest(".ibar"))}; });
    const f = await soft(); t(f.op === 1 && f.h > 12 && f.h <= 24 && f.grad && f.blur === "nonenone" && f.tap, tag + " " + tab + ": the page fades out under the scrolled bar, no blur, taps go through", f);
    await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(350); t((await soft()).op === 0, tag + " " + tab + ": no fade before you scroll"); await p.evaluate(() => scrollTo(0, 260)); await p.waitForTimeout(350);
    if (r.on){ t(r.solid && !r.blur.length, tag + " " + tab + ": the scrolled top bar is solid, with no blur", r); t(r.title === 1 && r.hit, tag + " " + tab + ": its title is fully shown and nothing covers the profile circle", r); }
    t(r.base && r.flat && r.plate[0] <= (r.ask[0] + r.ask[1]) / 2 + .5 && r.plate[1] >= (r.tb[0] + r.tb[1]) / 2 - .5 && r.tb[0] - r.ask[1] >= 4 && r.tb[0] - r.ask[1] <= 6.5, tag + " " + tab + ": the coach bar and the tabs are solid, apart, with nothing showing between them", r);
    const under = await p.evaluate(() => { const s = getComputedStyle(document.body, "::before"), tb = document.getElementById("tabbar").getBoundingClientRect(), ys = [tb.bottom + 1, (tb.bottom + innerHeight) / 2, innerHeight - 1].filter(y => y < innerHeight); return {bg: s.backgroundColor, page: getComputedStyle(document.body).backgroundColor, top: innerHeight - parseFloat(s.height), mid: (tb.top + tb.bottom) / 2, z: +s.zIndex, hit: ys.flatMap(y => [4, innerWidth / 2, innerWidth - 4].map(x => document.elementFromPoint(x, y).tagName)).filter(x => x !== "BODY")}; });
    t(under.bg === under.page && under.top <= (r.tb[0] + r.tb[1]) / 2 + 1 && under.z >= 28 && !under.hit.length, tag + " " + tab + ": the strip under the tabs is solid, nothing shows or taps below them", under);
    t(r.plate[2] >= 6 && r.plate[3] >= 6 && r.plate[0] >= r.ask[0], tag + " " + tab + ": they float: the page shows beside them and right up to them", r);
    await p.evaluate(() => scrollTo(0, document.documentElement.scrollHeight)); await p.waitForTimeout(350);
    const end = await p.evaluate(() => { let y = 0, s = ""; const v = document.querySelector("#app .pane:not(.off)"), w = document.createTreeWalker(v, NodeFilter.SHOW_TEXT); while (w.nextNode()){ const e = w.currentNode; if (!e.data.trim() || !e.parentElement.checkVisibility()) continue; const g = document.createRange(); g.selectNodeContents(e); const q = g.getBoundingClientRect(); if (q.width > 1 && q.bottom > y){ y = q.bottom; s = e.data; } } return [y, s]; });
    t(end[0] > 0 && end[0] <= r.ask[0] - 6, tag + " " + tab + ": the last line scrolls clear of both bars", [end, r.ask[0]]);
    t(r.img === photo, tag + " " + tab + ": the profile circle shows " + (photo ? "the photo" : "initials"));
  }
  await p.click("#app .pane:not(.off) .pfav"); await p.waitForTimeout(500);
  t(await p.evaluate(() => +getComputedStyle(document.querySelector("#app .pane:not(.off) .ibar"), "::after").opacity) === 1, tag + ": the fade stays while a sheet is open");
  t(await p.locator(".pfs .pf-pic img").count() === (photo ? 1 : 0), tag + ": the Profile sheet shows the same"); await p.click(".pfs .pf-pic"); await p.waitForTimeout(600);
  t(/Profile photo/.test(await p.locator(".cms h2").innerText()), tag + ": its camera opens the photo card"); t(!errs.length, tag + ": no errors", errs); await ctx.close();
}
await Promise.all([run(393, 852, "light", true), run(393, 852, "dark", false), run(320, 568, "light", true), run(440, 956, "dark", true)]);
await b.close(); console.log(bad ? bad + " of " + n + " FAIL" : "bars and photo: all " + n + " checks pass"); process.exit(bad ? 1 : 0);
