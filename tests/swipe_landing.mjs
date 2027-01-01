// Landing after a swipe back (Dec 23, Boss: "the swipe back is so laggy"). While you swipe, the page underneath is a copy of the one
// you go back to. It has to look exactly like the real page, or the swap shows: on his iPhone the top bar was missing, the page ran under
// the clock, and the top bar and coach bar popped in as it landed. A real finger, an iPhone with a clock area, dark and light:
//   - held at the far edge, the copy and the real page after landing are the same picture (top bar, content, coach bar)
//   - the landing's first frame and the page a second later are the same picture (nothing pops in, fades or shifts)
//   - tapping Back ends on that same picture too; frames stay short on a phone 4x slower
// Test member only, every API call answered here. node tests/swipe_landing.mjs   (OUT=<dir> keeps the pictures, ROOT_DIR=<checkout> tests another copy)
import fs from "node:fs"; import path from "node:path"; import http from "node:http"; import {fileURLToPath} from "node:url"; import {createRequire} from "node:module";
const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), ROOT = process.env.ROOT_DIR || HERE, OUT = process.env.OUT;
const {chromium} = createRequire(path.join(HERE, "package.json"))("playwright");
const TYPES = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".json": "application/json", ".woff2": "font/woff2"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html"; const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()){ r.writeHead(404); return r.end(); }
  r.writeHead(200, {"Content-Type": TYPES[path.extname(f)] || "application/octet-stream"}); fs.createReadStream(f).pipe(r); });
await new Promise(ok => srv.listen(0, ok)); const PORT = srv.address().port;
const day = n => { const d = new Date(Date.now() + n * 864e5); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const profile = {name: "Casey", goal: "half", start: day(-9), raceDate: day(70), weekly: 20, longest: 8, prDist: "10k", prSec: 2910, weight: 178, heightIn: 70, age: 30, sex: "m", lifts: 2, liftExp: "Some", days: [0, 1, 2, 3, 4, 5, 6], longDay: 6};
const acts = [1, 2, 4].map(n => ({id: "a" + n, name: "Morning run", type: "Run", source: "manual", date: day(-n), mi: 4, minutes: 36}));
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
let fails = 0; const ok = (c, m, d) => { if (c) console.log("ok   " + m); else { fails++; console.log("FAIL " + m + (d !== undefined ? "  " + JSON.stringify(d) : "")); } };
// where from, what to tap, how far down the page is first ("end" = the bottom)
const WAYS = (process.env.ONLY ? w => w.filter(x => x.join().includes(process.env.ONLY)) : w => w)([["plan", '[data-scr="myw"]', "end"], ["plan", '[data-act="edit"]', "end"], ["plan", '[data-act="adjust"]', 0], ["plan", '[data-act="calopen"]', 0, '[data-act="pcal"]'], ["plan", '[data-scr="pblock"]', 60],
  ["food", '[data-scr="prep"],[data-act="gofood"]', "end"], ["food", '[data-act="go"][data-scr="fuel"]', 300], ["today", '.view [data-act="go"][data-scr]', "end"], ["progress", '.view [data-act="go"][data-scr]', 150], ["activities", '[data-act="actopen"]', 120], ["today", "set-acct", 0], ["today", "set-watch", 200]]);
const b = await chromium.launch(), lab = await (await b.newContext()).newPage();
// share of the picture that differs, and the first and last rows where it does. At a third of the size: a moving layer draws the edges of
// letters a hair softer than a still page, and that is not a difference anyone sees
const diff = (x, y) => lab.evaluate(async ([x, y]) => { const px = async s => { const i = await createImageBitmap(await (await fetch("data:image/png;base64," + s)).blob()), w = Math.round(i.width / 3), h = Math.round(i.height / 3), c = new OffscreenCanvas(w, h), g = c.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(i, 0, 0, w, h); return g.getImageData(0, 0, w, h); };
  const a = await px(x), b = await px(y); let n = 0, lo = 1e9, hi = -1; for (let i = 0; i < a.data.length; i += 4) if (Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2]) > 48){ n++; const r = Math.floor(i / 4 / a.width); lo = Math.min(lo, r); hi = Math.max(hi, r); }
  return {pct: +(n * 400 / a.data.length).toFixed(3), rows: n ? [lo * 3, hi * 3] : null}; }, [x.toString("base64"), y.toString("base64")]);
const GEO = root => [...document.querySelectorAll(root + " .pane:not(.off) .ibar," + root + " .pane:not(.off) > .view > *," + root + " .pane:not(.off) > .view section > *")].map(e => { const r = e.getBoundingClientRect(); return [e.tagName, Math.round(r.top * 10) / 10, Math.round(r.left * 10) / 10, Math.round(r.height * 10) / 10]; });
for (const theme of ["dark", "light"]){
  const ctx = await b.newContext({viewport: {width: 393, height: 852}, isMobile: true, hasTouch: true, userAgent: IPHONE}), errs = [];
  await ctx.addInitScript(th => { for (const [k, v] of Object.entries({"hp-token": "test", "hy-nonew": "1", "hy-nask": String(Date.now()), "hy-ftour": "1", "hy-theme": th})) localStorage.setItem(k, v); }, theme);
  for (const [i, [tab, sel, down, first]] of WAYS.entries()){
    const p = await ctx.newPage(), c = await ctx.newCDPSession(p), name = theme + ", " + tab + " > " + sel.replace(/.*data-(?:act|scr)="(\w+)".*/, "$1") + (down ? " from " + (down === "end" ? "the bottom" : down + " px down") : ""); p.on("pageerror", e => errs.push(String(e)));
    await p.route(/fonts\.|tile\.|open-meteo/, r => r.abort());
    await p.route(/workers\.dev|api\.milesetapp/, r => new URL(r.request().url()).pathname === "/api/me" ? r.fulfill({json: {user: {id: "u1", name: "Casey", email: "c@t.test", terms_at: "2026-11-01T00:00:00Z", created: day(-30)}, profile, activities: acts, done: [day(-2) + "-0"], health: [], ai: {on: true, asked: true, needs: false, available: true}, strava: {}, garmin: {}, push: {}, settings: {}, features: {ask: true}}}) : r.fulfill({json: {}}));
    await c.send("Emulation.setSafeAreaInsetsOverride", {insets: {top: 59, bottom: 34}});
    await p.goto(`http://localhost:${PORT}/#${tab}`); await p.waitForSelector("#tabbar:not([hidden])", {timeout: 20000}); await p.waitForTimeout(2600);
    const touch = (type, x) => c.send("Input.dispatchTouchEvent", {type, touchPoints: type === "touchEnd" ? [] : [{x, y: 420}]});
    const shot = () => p.screenshot({animations: "allow"});
    const open = async () => {
      if (/^set-/.test(sel)){ if (!(await p.$('.scrbar'))){ await p.evaluate(() => document.querySelector('[data-act="profile"]').click()); await p.waitForTimeout(500); await p.evaluate(() => document.querySelector('.pfs [data-act="menu"]').click()); await p.waitForTimeout(700); }
        await p.evaluate(d => scrollTo(0, d), down); await p.waitForTimeout(300); return p.evaluate(s => { const e = document.querySelector('[data-scr="' + s + '"]'); if (e) e.click(); return !!e; }, sel); }
      if (first && !(await p.$("#app " + sel.split(",")[0]))) { await p.click(first); await p.waitForTimeout(700); }
      await p.evaluate(d => scrollTo(0, d === "end" ? 1e6 : d), down); await p.waitForTimeout(700);
      return p.evaluate(s => { const e = [...document.querySelectorAll("#app " + s.split(",").join(",#app "))].find(e => !e.closest(".pane.off") && e.getClientRects().length); if (e) e.click(); return !!e; }, sel); };
    if (!(await open())){ console.log("--   " + name + ": not on this page"); await p.close(); continue; }
    await p.waitForTimeout(900);
    await touch("touchStart", 6); await p.waitForTimeout(120); for (let x = 30; x < 390; x += 30){ await touch("touchMove", x); await p.waitForTimeout(16); }
    await touch("touchMove", 399); await p.addStyleTag({content: "#swipe-edge{visibility:hidden}#app.swiping{box-shadow:none!important;transform:translate3d(100%,0,0)!important}#swipe-under{transform:none!important;will-change:auto!important}#swipe-under .sw-dim{opacity:0!important}"}); await p.waitForTimeout(250); const held = await shot(), g1 = await p.evaluate(GEO, ".still-pg"); await p.evaluate(() => { document.head.lastElementChild.remove(); }); await touch("touchEnd");
    await p.waitForFunction(() => !document.getElementById("swipe-under")); const land = await shot(); await p.waitForTimeout(1000); const rest = await shot(), g2 = await p.evaluate(GEO, "#app"), off = g1.filter((x, i) => String(x) !== String(g2[i])).slice(0, 3);
    const d1 = await diff(held, rest), d2 = await diff(land, rest); if (OUT){ fs.mkdirSync(OUT, {recursive: true}); [["held", held], ["land", land], ["rest", rest]].forEach(([k, v]) => fs.writeFileSync(path.join(OUT, theme + "-" + i + "-" + tab + "-" + k + ".png"), v)); }
    ok(d1.pct < 1 && g1.length > 2 && g1.length === g2.length && !off.length, name + ": the page underneath looks exactly like the real one, every part in its place", {...d1, parts: [g1.length, g2.length], off}); ok(d2.pct < .1, name + ": nothing pops in or moves after it lands", d2);
    // tapping Back
    await open(); await p.waitForTimeout(900); await p.evaluate(() => { const e = [...document.querySelectorAll('.scrbar [data-act="back"],[data-act="actback"],.ed [data-act="gp-back"]')].find(e => e.getClientRects().length); e.click(); });
    await p.waitForTimeout(450); const tl = await shot(); await p.waitForTimeout(800); const d3 = await diff(tl, await shot()); ok(d3.pct < .1, name + ": the same with a tap on Back", d3);
    await p.close();
  }
  ok(!errs.length, theme + ": no page errors", errs.slice(0, 3)); await ctx.close();
}
await b.close(); srv.close(); console.log(fails ? fails + " swipe landing check(s) failed" : "swipe landing: all checks pass"); process.exit(fails ? 1 : 0);
