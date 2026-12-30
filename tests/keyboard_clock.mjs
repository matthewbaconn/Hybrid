import {chromium} from "playwright"; import http from "node:http"; import fs from "node:fs"; import path from "node:path";
// With the keyboard open, nothing of the page may sit under the iPhone's clock (Dec 22, the Mac's simulator pass on Build 11: the sign-up
// form, Log in, the Coach sheet and the Comments sheet). Like the app: the keyboard is announced (keyboardWillShow), then the web view gets
// shorter by its height (Capacitor's Keyboard, resize "native"). Made-up member, no live API.  Run: node tests/keyboard_clock.mjs   (SHOTS=dir keeps pictures)
const src = fs.readFileSync("tests/coach_bar_clear.mjs","utf8"); const cut = (a,b)=>src.slice(src.indexOf(a), src.indexOf(b));
const {ME, NOW} = await (async()=>{ const m = "const add=(d,n)=>{const x=new Date(d+'T12:00:00Z');x.setUTCDate(x.getUTCDate()+n);return x.toISOString().slice(0,10)};" + cut('const NOW','const add') + cut('const USER','let bad') + "; return {ME,NOW};"; return new Function(m)(); })();
ME.features = {ask: true, friends: true};
ME.activities.forEach(a => { a.mi = a.distance_mi; a.minutes = a.moving_sec / 60; a.type = a.type === "Run" ? "run" : "lift"; });
const T = {".html":"text/html",".js":"text/javascript",".svg":"image/svg+xml",".png":"image/png",".woff2":"font/woff2",".jpg":"image/jpeg",".json":"application/json"};
const srv = http.createServer((q,r)=>{ let p = decodeURIComponent(q.url.split("?")[0]); if (p==="/") p="/index.html"; fs.readFile(path.join(process.cwd(),p),(e,b)=>{ if(e){r.writeHead(404);return r.end();} r.writeHead(200,{"content-type":T[path.extname(p)]||"application/octet-stream"}); r.end(b); }); });
await new Promise(ok => srv.listen(0, "127.0.0.1", ok)); const ORIGIN = "http://127.0.0.1:" + srv.address().port, SHOTS = process.env.SHOTS || "";
let bad = 0, n = 0; const t = (ok, name, info) => { n++; if (!ok) bad++; console.log((ok ? "ok   " : "FAIL ") + name + (ok || info == null ? "" : " :: " + JSON.stringify(info))); };
const COMMENTS = {on: true, title: "Morning run", items: Array.from({length: 14}, (_, i) => ({id: "c" + i, name: "Sam Field", text: "Comment number " + i, at: NOW, you: false}))};
const b = await chromium.launch();
async function run(w, h, kb, theme, scale){
  const inset = h > 700 ? 59 : 20, tag = w + "x" + h + " " + theme + (scale > 1 ? " large text" : "");
  const open = async member => { const ctx = await b.newContext({viewport: {width: w, height: h}, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: theme, reducedMotion: "reduce"}); await ctx.clock.install({time: new Date(NOW)});
    await ctx.addInitScript(([th, member, scale]) => { for (const [k, v] of [["hy-new", "9999"], ["hy-nask", String(Date.now())], ["hy-nonew", "1"], ["hy-ftour", "1"], ["hy-theme", th], ...(member ? [["hp-token", "test"]] : [])]) localStorage.setItem(k, v); window.Capacitor = {isNativePlatform: () => true, getPlatform: () => "ios", Plugins: {}};
      if (scale > 1) document.addEventListener("DOMContentLoaded", () => { document.documentElement.style.fontSize = 16 * scale + "px"; }); }, [theme, member, scale]);
    await ctx.route("**/*", r => { const u = new URL(r.request().url()); if (u.origin === ORIGIN) return r.continue(); if (u.pathname === "/api/me") return member ? r.fulfill({json: ME}) : r.fulfill({status: 401, json: {error: "sign in"}});
      if (u.pathname === "/api/community/comments") return r.fulfill({json: COMMENTS});
      if (u.pathname === "/api/community") return r.fulfill({json: {on: true, name: "Alex Runner", handle: "alex", focus: "run", friends: 0, requests: 0, photo: null, comments: true}});
      if (u.hostname.endsWith("workers.dev")) return r.fulfill({json: {ok: true, items: [], list: [], shared: [], trains: [], posts: []}}); return r.abort(); });
    const p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
    const cdp = await ctx.newCDPSession(p); await cdp.send("Emulation.setSafeAreaInsetsOverride", {insets: {top: inset, bottom: h > 700 ? 34 : 0, left: 0, right: 0}});
    await p.goto(ORIGIN + "/"); await p.waitForTimeout(1500); await p.addStyleTag({content: "body::before{pointer-events:auto!important}"}); return p; };   // so the strip under the clock counts as what is on top there
  const act = (p, d) => p.evaluate(d => { const k = document.createElement("button"); Object.assign(k.dataset, d); document.body.append(k); k.click(); k.remove(); }, d);
  const keyboard = async (p, sel, rising) => { await p.evaluate(s => document.querySelector(s).focus(), sel); const say = (name) => p.evaluate(([name, k]) => { const e = new Event(name); e.keyboardHeight = k; window.dispatchEvent(e); }, [name, kb]);
    // the iPhone's order: announced, finished moving, then the web view shrinks; and it is announced again when the word suggestions appear
    await say("keyboardWillShow"); await p.waitForTimeout(300); if (rising) await rising(); await say("keyboardDidShow"); await p.waitForTimeout(150); await p.setViewportSize({width: w, height: h - kb}); await p.waitForTimeout(300); await say("keyboardWillShow"); await say("keyboardDidShow"); await p.waitForTimeout(500); };
  // any words, box or picture that shows in the clock's strip (what is really on top there, not what is covered)
  const under = (p, front) => p.evaluate(([inset, front]) => { const out = new Set(), root = front && document.querySelector(front); for (let y = 1; y < inset; y += 3) for (let x = 6; x < innerWidth; x += 9){ const e = document.elementFromPoint(x, y); if (!e || (root && !root.contains(e))) continue;
    const words = [...e.childNodes].filter(k => k.nodeType === 3 && k.nodeValue.trim()).some(k => { const r = document.createRange(); r.selectNodeContents(k); return [...r.getClientRects()].some(q => q.top < inset && q.bottom > 0); });
    if (words || e.closest("input,textarea,button,svg,img")) out.add((e.closest("button,input,textarea") || e).tagName + " " + (e.textContent || e.placeholder || "").trim().slice(0, 30)); } return [...out]; }, [inset, front]);
  const box = (p, sel) => p.evaluate(sel => { const r = document.querySelector(sel).getBoundingClientRect(); return {top: Math.round(r.top), bottom: Math.round(r.bottom), h: innerHeight}; }, sel);
  const snap = (p, name) => SHOTS && p.screenshot({path: SHOTS + "/" + w + "-" + theme + (scale > 1 ? "-large" : "") + "-" + name + ".png"});

  for (const v of ["signup", "login"]){ const p = await open(false); await act(p, {act: v === "signup" ? "authsignup" : "authlogin"}); await p.waitForTimeout(600); if (!(await p.$("#a-email"))){ await act(p, {act: "authemail"}); await p.waitForTimeout(500); }
    await keyboard(p, "#a-pass,#a-email"); let worst = []; for (const y of [0, 30, 60, 90, 130, 180, 240, 1e5]){ await p.evaluate(y => scrollTo(0, y), y); await p.waitForTimeout(60); const u = await under(p); if (u.length > worst.length){ worst = u; await snap(p, v); } } if (!worst.length) await snap(p, v);
    t(!worst.length, tag + ": " + v + ", keyboard open, scrolled anywhere: nothing under the clock", worst); t(!p.errs.length, tag + ": " + v + ": no errors", p.errs); await p.context().close(); }

  for (const s of ["coach", "comments"]){ const p = await open(true); await p.waitForSelector("#tabbar:not([hidden])");
    for (let i = 0; i < 4; i++){ const o = await p.evaluate(() => { const k = document.querySelector(".back:not(.out)"); if (!k) return 0; const x = k.querySelector('[data-act="close"],.x'); x ? x.click() : k.click(); return 1; }); if (!o) break; await p.waitForTimeout(450); }
    await p.evaluate(() => scrollTo(0, 260)); await p.waitForTimeout(300);
    if (s === "coach") await act(p, {act: "askopen"}); else await act(p, {act: "cmtalk", sid: "s1"}); await p.waitForTimeout(900);
    const field = s === "coach" ? "#ask-q" : "#cm-cq"; if (!(await p.$(field))){ t(false, tag + ": " + s + " opened"); await p.context().close(); continue; }
    // the keyboard is up but the web view has not shrunk yet (0.5 to 1.2 s on a real iPhone): the box must be above it already
    await keyboard(p, field, async () => { const f = await box(p, field), sh = await box(p, ".back:not(.out) .sheet"); t(f.bottom <= h - kb && sh.bottom <= h - kb + 1 && sh.top >= inset, tag + ": " + s + ": rises with the keyboard, not after it", {field: f, sheet: sh, keyboard: h - kb}); }); await snap(p, s); const f = await box(p, field), sh = await box(p, ".back:not(.out) .sheet");
    t(sh.top >= inset, tag + ": " + s + ", keyboard open: the sheet starts below the clock", {...sh, inset}); t(f.bottom <= f.h && f.top > sh.top, tag + ": " + s + ": the box to type in is on screen, above the keyboard", f); t(sh.bottom >= sh.h - 1, tag + ": " + s + ": the sheet reaches down to the keyboard", sh);
    const u = await under(p); t(!u.length, tag + ": " + s + ": nothing under the clock", u); t(!p.errs.length, tag + ": " + s + ": no errors", p.errs); await p.context().close(); }
}
await Promise.all([run(375, 667, 260, "light", 1), run(440, 956, 336, "dark", 1), run(375, 667, 260, "dark", 1.75), run(393, 852, 336, "light", 1)]);
await b.close(); srv.close(); console.log(bad ? bad + " of " + n + " FAIL" : "keyboard and clock: all " + n + " checks pass"); process.exit(bad ? 1 : 0);
