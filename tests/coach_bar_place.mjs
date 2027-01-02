import {chromium} from "playwright"; import http from "node:http"; import fs from "node:fs"; import path from "node:path";
// The coach bar is where it belongs (Dec 22, Matthew: "make sure the coach bar is where it's supposed to be too"), on all five tabs, dark and
// light, from the smallest iPhone to the largest (and on Profile; other pages with a back arrow have only the tab bar):
//   - right above the tab bar, centered, on the screen; the last thing on a page is never under it
//   - reading down folds it; the first scroll up, and going back to the top, puts it back in exactly the same spot
//   - typing in a box on a page hides it with the tab bar, and it is back in the same spot when the keyboard goes
//   - in the coach's own sheet the box to type in stays above the keyboard
// Made-up member, no live API.  Run: node tests/coach_bar_place.mjs   (SHOTS=<dir> for pictures)
const src = fs.readFileSync("tests/coach_bar_clear.mjs","utf8"); const cut = (a,b)=>src.slice(src.indexOf(a), src.indexOf(b));
const {ME, NOW} = await (async()=>{ const m = "const add=(d,n)=>{const x=new Date(d+'T12:00:00Z');x.setUTCDate(x.getUTCDate()+n);return x.toISOString().slice(0,10)};" + cut('const NOW','const add') + cut('const USER','let bad') + "; return {ME,NOW};"; return new Function(m)(); })();
ME.features = {ask:true, friends:true};
ME.activities.forEach((a,i)=>{ a.mi = a.distance_mi; a.minutes = a.moving_sec/60; a.type = a.type==='Run'?'run':'lift'; });
const T = {".html":"text/html",".js":"text/javascript",".svg":"image/svg+xml",".png":"image/png",".woff2":"font/woff2",".jpg":"image/jpeg",".json":"application/json"};
const serve = root => new Promise(ok => { const s = http.createServer((q,r)=>{ let p = decodeURIComponent(q.url.split("?")[0]); if (p==="/") p="/index.html"; fs.readFile(path.join(root,p),(e,b)=>{ if(e){r.writeHead(404);return r.end();} r.writeHead(200,{"content-type":T[path.extname(p)]||"application/octet-stream"}); r.end(b); }); }); s.listen(0,"127.0.0.1",()=>ok("http://127.0.0.1:"+s.address().port)); });
const NEW = await serve(process.cwd());
let bad = 0, n = 0; const t = (ok, name, info) => { n++; if (!ok) bad++; console.log((ok ? "ok   " : "FAIL ") + name + (ok || info == null ? "" : " :: " + JSON.stringify(info))); };
const b = await chromium.launch();
const SHOTS = process.env.SHOTS || "", TABS = ["today", "plan", "food", "training", "activities"], KEPT = ["settings"];   // Jan 1 (Boss): Profile keeps it, so it no longer pops in while swiping back to Activities
const PAGES = ["friends", "notifs", "fuel", "weather", "weight", "workouts", "meals", "fuelplan", "set-train", "set-run", "set-profile", "set-acct", "set-watch", "set-notif", "set-hr", "set-help", "t-paces", "t-races", "set-report", "faq"];
async function run(w, h, theme){
  const tag = w + "x" + h + " " + theme, ctx = await b.newContext({viewport: {width: w, height: h}, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: theme}); await ctx.clock.install({time: new Date(NOW)});
  await ctx.addInitScript(th => { for (const [k, v] of [["hp-token", "test"], ["hy-new", "9999"], ["hy-nask", String(Date.now())], ["hy-nonew", "1"], ["hy-ftour", "1"], ["hy-theme", th]]) localStorage.setItem(k, v); window.Capacitor = {isNativePlatform: () => true, getPlatform: () => "ios", Plugins: {}}; }, theme);
  await ctx.route("**/*", r => { const u = new URL(r.request().url()); if (u.origin === NEW) return r.continue(); if (u.pathname === "/api/me") return r.fulfill({json: ME});
    if (u.pathname === "/api/community") return r.fulfill({json: {on: true, name: "Alex Runner", handle: "alex", focus: "run", friends: 0, requests: 0, photo: null}});
    if (u.hostname.endsWith("workers.dev")) return r.fulfill({json: {ok: true, items: [], list: [], shared: [], trains: [], posts: []}}); return r.abort(); });
  const p = await ctx.newPage(), errs = []; p.on("pageerror", e => errs.push(e.message));
  try { const cdp = await ctx.newCDPSession(p); await cdp.send("Emulation.setSafeAreaInsetsOverride", {insets: {top: h > 700 ? 59 : 20, bottom: h > 700 ? 34 : 0, left: 0, right: 0}}); } catch {}
  await p.goto(NEW + "/"); await p.waitForSelector("#tabbar:not([hidden])"); await p.waitForTimeout(800);
  for (let i = 0; i < 4; i++){ const o = await p.evaluate(() => { const k = document.querySelector(".back:not(.out)"); if (!k) return 0; const x = k.querySelector('[data-act="close"],.x'); x ? x.click() : k.click(); return 1; }); if (!o) break; await p.waitForTimeout(450); }
  const wheel = async d => { await p.mouse.move(w / 2, h / 2); for (let i = 0; i < Math.abs(d) / 40; i++){ await p.mouse.wheel(0, Math.sign(d) * 40); await p.waitForTimeout(16); } await p.waitForTimeout(450); };
  const at = () => p.evaluate(() => { const a = document.getElementById("askbar"), tb = document.getElementById("tabbar"), q = e => e.getBoundingClientRect(), r = q(a), k = q(tb), c = getComputedStyle(a);
    const on = !a.hidden && c.display !== "none" && c.visibility !== "hidden" && +c.opacity > .9 && r.height > 0, hit = on && document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    // the lowest thing with words, a picture or a control on the open page
    let low = 0, what = ""; const top = document.querySelector("#app .pane:not(.off)") || document.getElementById("app");
    for (const e of top.querySelectorAll("*")){ if (e.closest(".pane.off,.sr,[hidden],.askbar,.tabbar") || !e.checkVisibility({opacityProperty: true, visibilityProperty: true})) continue; const words = [...e.childNodes].some(n => n.nodeType === 3 && n.nodeValue.trim());
      if (!words && !/^(IMG|svg|INPUT|BUTTON|TEXTAREA|SELECT)$/.test(e.tagName)) continue; let f = e, fixed = false; while (f && f !== top){ if (getComputedStyle(f).position === "fixed") fixed = true; f = f.parentElement; } if (fixed) continue; const b = q(e); if (b.width > 2 && b.height > 2 && b.bottom > low){ low = b.bottom; what = (e.className && e.className.baseVal === undefined ? e.className : e.tagName) + " " + (e.textContent || "").trim().slice(0, 30); } }
    return {on, own: !!hit && a.contains(hit), gap: Math.round((k.top - r.bottom) * 10) / 10, top: Math.round(r.top), left: Math.round(r.left), right: Math.round(innerWidth - r.right), h: Math.round(r.height), tab: Math.round(innerHeight - k.bottom), low: Math.round(low), what, y: Math.round(scrollY), max: document.documentElement.scrollHeight - innerHeight}; });
  const same = (a, c) => c.on && a.top === c.top && a.left === c.left && a.h === c.h;
  let home = null;
  for (const s of [...TABS, ...KEPT, ...PAGES]){
    const name = tag + " " + s; if (TABS.includes(s)) await p.click('#tabbar [data-tab="' + s + '"]'); else await p.evaluate(x => { const k = document.createElement("button"); k.dataset.act = "go"; k.dataset.scr = x; document.body.append(k); k.click(); k.remove(); }, s);
    await p.waitForTimeout(550); await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(150); const a = await at(); home = home || a;
    if (PAGES.includes(s)){ t(!a.on, name + ": a page with a back arrow has only the tab bar", a); await p.evaluate(() => scrollTo(0, 1e6)); await p.waitForTimeout(250); const e = await at(), bar = await p.evaluate(() => document.getElementById("tabbar").getBoundingClientRect().top); t(e.low <= bar, name + ": the end of the page is clear of the tab bar", {...e, bar}); if (SHOTS) await p.screenshot({path: SHOTS + "/" + w + "-" + theme + "-" + s + ".png"}); continue; }
    t(a.on && a.own, name + ": it shows, with nothing over it", a); if (!a.on) continue;
    t(a.gap >= 4 && a.gap <= 12 && Math.abs(a.left - a.right) <= 1 && a.left >= 10 && same(home, a), name + ": right above the tab bar, in the same spot as on every page", a);
    await p.evaluate(() => scrollTo(0, 1e6)); await p.waitForTimeout(250); const e = await at(); t(e.on && e.low <= e.top, name + ": the end of the page is clear of it", e);
    await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(200);
    if (a.max > 150){ await wheel(160); const d = await at(); t(!d.on, name + ": reading down folds it", d); await wheel(-40); const u = await at(); t(same(a, u), name + ": the first scroll up puts it back in the same spot", u);
      await wheel(160); await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(500); t(same(a, await at()), name + ": and so does going to the top", await at()); }
    const box = await p.evaluateHandle(() => [...document.querySelectorAll('#app input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=date]):not([type=file]):not([type=hidden]),#app textarea')].find(x => !x.closest(".pane.off") && x.checkVisibility() && !x.disabled && !x.readOnly) || null);
    if (await box.evaluate(x => !!x)){ await box.evaluate(x => x.focus()); await p.waitForTimeout(150); const k = await at(); t(!k.on, name + ": typing on the page hides it", k); await box.evaluate(x => x.blur()); await p.waitForTimeout(550); await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(450); t(same(a, await at()), name + ": and it is back in the same spot when the keyboard goes", await at()); }
    if (SHOTS) await p.screenshot({path: SHOTS + "/" + w + "-" + theme + "-" + s + ".png"});
  }
  await p.click('#tabbar [data-tab="today"]'); await p.waitForTimeout(500); await p.click("#askbar"); await p.waitForTimeout(800);
  // the iPhone tells the app how tall the keyboard is; the box to type in has to sit on top of it
  const kb = Math.round(h * .4); await p.evaluate(k => { const f = document.querySelector(".ask-f textarea,.ask-f input"); f && f.focus(); const e = new Event("keyboardWillShow"); e.keyboardHeight = k; window.dispatchEvent(e); const d = new Event("keyboardDidShow"); d.keyboardHeight = k; window.dispatchEvent(d); }, kb); await p.waitForTimeout(800);
  const f = await p.evaluate(() => { const x = document.querySelector(".ask-f"), r = x && x.getBoundingClientRect(); return r && {top: Math.round(r.top), bottom: Math.round(r.bottom), h: innerHeight, bar: document.getElementById("askbar").checkVisibility({opacityProperty: true, visibilityProperty: true})}; });
  t(f && f.bottom <= h - kb + 1 && f.top > 0 && !f.bar, tag + ": with the keyboard open the coach's box sits right above it", {...f, kb}); if (SHOTS) await p.screenshot({path: SHOTS + "/" + w + "-" + theme + "-coach-keyboard.png"});
  t(!errs.length, tag + ": no errors", errs); await ctx.close();
}
const ALL = [[393, 852, "light"], [393, 852, "dark"], [320, 568, "light"], [320, 568, "dark"], [440, 956, "light"], [440, 956, "dark"]];
for (let i = 0; i < ALL.length; i += 3) await Promise.all(ALL.slice(i, i + 3).map(x => run(...x)));
await b.close(); console.log(bad ? bad + " of " + n + " FAIL" : "coach bar in its place: all " + n + " checks pass"); process.exit(bad ? 1 : 0);
