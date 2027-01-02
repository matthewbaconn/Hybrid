// The pop-up after an app update (Boss, Jan 1, 2027: only the major things up front, the smaller ones one tap in, never a slide-up, one at a time).
// A made-up member and made-up news, no live API. The iPhone half uses a stand-in for ios/App/App/MilesetUpdatePlugin.swift.
//   node tests/update_pop.mjs        SHOTS=<dir> saves the screens
import {chromium} from "playwright"; import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), ".."), SHOTS = process.env.SHOTS || "", SRC = fs.readFileSync(path.join(root, "index.html"), "utf8");
if (SHOTS) fs.mkdirSync(SHOTS, {recursive: true});
let bad = 0; const t = (ok, name, x) => { if (!ok) bad++; console.log((ok ? "ok   " : "FAIL ") + name + (ok || x == null ? "" : " :: " + JSON.stringify(x))); };

// 1. the real words: every line has both pictures, and fits without an ugly wrap
const UP = new Function("return " + SRC.match(/const NEWS_UP = (\{[\s\S]*?\n\});/)[1])(), swift = fs.readFileSync(path.join(root, "ios/App/App/MilesetUpdatePlugin.swift"), "utf8");
for (const [k, [h, l, pic, sf]] of Object.entries(UP)){
  t(h.length <= 24 && l.length <= (pic ? 34 : 28), k + ": short enough for one line each", [h.length, l.length]);
  t(pic ? ["light", "dark"].every(th => fs.existsSync(path.join(root, "brand/up-" + pic + "-" + th + ".webp"))) : true, k + ": a light and a dark picture"); t(!!sf, k + ": a symbol for its row");
}
t(Object.keys(UP).length <= 11, "no more than eight rows beside the big ones"); { const all = [...SRC.match(/const NEWS = \[[\s\S]*?\n\];/)[0].matchAll(/^  \["\w+", "([^"]+)"/gm)].map(m => m[1]); t(Object.keys(UP).every(k => all.includes(k) || k === "Your week, at the top of Today"), "every line belongs to a What's new title", Object.keys(UP).filter(k => !all.includes(k))); }   // the week row's line comes with weekrow
t(!/\bfix(ed|es)?\b|\bbugs?\b/i.test(JSON.stringify(UP)), "no bug fixes in it");
const pbx = fs.readFileSync(path.join(root, "ios/App/App.xcodeproj/project.pbxproj"), "utf8"); t(pbx.split("MilesetUpdatePlugin.swift").length === 7 && /registerPluginInstance\(MilesetUpdatePlugin\(\)\)/.test(fs.readFileSync(path.join(root, "ios/App/App/MilesetViewController.swift"), "utf8")) && /jsName = "MilesetUpdate"/.test(swift), "the iPhone piece is in the project and registered", pbx.split("MilesetUpdatePlugin.swift").length);

const T = {".html": "text/html", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".woff2": "font/woff2", ".json": "application/json"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p === "/") p = "/index.html"; fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); return r.end(); } r.writeHead(200, {"content-type": T[path.extname(p)] || "application/octet-stream"}); r.end(b); }); });
await new Promise(ok => srv.listen(0, ok)); const URL0 = "http://localhost:" + srv.address().port;
await import("../plan.js"); const HP = globalThis.HP, today = "2027-01-15", add = HP.addDays, mon = HP.mondayOf(today), OLD = "2026-11-20T10:00:00.000Z";
const me = ({trained = true} = {}) => ({user: {id: "u1", name: "Casey Runner", email: "casey@example.com", terms_at: OLD, created: OLD}, profile: {name: "Casey", goal: "half", raceDate: add(today, 80), days: [1, 3, 5, 6], longDay: 5, weekly: 22, longest: 8, prDist: "10k", prSec: 3000, lifts: 2, liftExp: "Some", weight: 160, start: mon, built: mon, pv: HP.PLAN_V, age: 30}, done: [], food: [],
  activities: trained ? [{id: "a1", source: "manual", date: add(today, -5), type: "run", name: "Run", mi: 3, minutes: 30}] : [], features: {friends: false, ask: true}, coach: true, ai: {on: true, asked: true, needs: false, available: true}, strava: {available: true, connected: false}, garmin: {available: true, connected: false}, push: {key: null, devices: 0}, settings: {tz: "America/New_York", notif_ask: "later", onb: {done: "2026-11-20"}, tips: {all: true}}});
const N = (title, go = null, id = "2027-01-14", text = "First sentence of " + title + ". More about it here.") => ["star", title, text, go, null, id];
const BIG = n => ["Big one", "Big two", "Big three", "Big four"].slice(0, n).map(x => N(x)), SMALL = [N("Small plan", "plan-tools"), N("Small food", "food"), N("Small scan"), N("No line of its own")];
const WORDS = {"Big one": ["Just ask your coach", "Move a workout or log a meal.", "coach"], "Big two": ["Change my plan", "Move your run and rest days.", "plan"], "Big three": ["A fasting timer", "Pick 12, 14 or 16 hours.", "fast"], "Big four": ["Your week, on Today", "See what's done and what's next.", "week"], "Small plan": ["Weekly rides and classes", "Tell your coach the days.", "", "figure.outdoor.cycle"], "Small food": ["Add a triathlon", "Fit one in before your race.", "", "flag.checkered"], "Small scan": ["Faster barcode scan", "Point the camera. No photo.", "", "barcode.viewfinder"]};
const page = news => SRC.replace(/NEW_ID = "[^"]+"/, 'NEW_ID = "2027-01-14"').replace(/const NEWS = \[[\s\S]*?\n\];/, () => "const NEWS = " + JSON.stringify(news) + ";").replace(/const NEWS_UP = \{[\s\S]*?\n\};/, () => "const NEWS_UP = " + JSON.stringify(WORDS) + ";");
const NATIVE = how => { const S = window.__s = {shows: [], hides: 0}; window.Capacitor = {isNativePlatform: () => true, getPlatform: () => "ios", Plugins: {MilesetUpdate: {
  show: o => { S.shows.push(o); return how === "reject" ? Promise.reject(new Error("can't show")) : new Promise(r => { S.done = r; }); }, hide: async () => { S.hides++; S.done({}); }}}}; };
const b = await chromium.launch();
async function open({news = [...BIG(4), ...SMALL], w = 393, h = 852, theme = "dark", seen = "2027-01-01", native = "", motion = "no-preference", px = 0, noPics = false, at = "/", m = me(), late = 0} = {}){
  const ctx = await b.newContext({viewport: {width: w, height: h}, deviceScaleFactor: SHOTS ? 2 : 1, isMobile: w < 700, hasTouch: true, colorScheme: theme, timezoneId: "America/New_York", serviceWorkers: "block", reducedMotion: motion});
  await ctx.clock.install({time: new Date(today + "T16:00:00Z")});
  await ctx.addInitScript(([seen, theme]) => { if (sessionStorage.getItem("s")) return; sessionStorage.setItem("s", "1"); for (const [k, v] of Object.entries({"hp-token": "test", "hy-new": seen, "hy-nask": String(Date.now()), "hy-ftour": "1", "hy-theme": theme})) localStorage.setItem(k, v); }, [seen, theme]);
  if (late) await ctx.addInitScript(ms => { const t = Date.now(); Object.defineProperty(document, "visibilityState", {get: () => Date.now() - t < ms ? "hidden" : "visible"}); }, late);
  if (native) await ctx.addInitScript(NATIVE, native); const errs = [];
  await ctx.route("**/*", r => { const u = new URL(r.request().url()); if (u.origin === URL0) return u.pathname === "/" ? r.fulfill({contentType: "text/html", body: page(news)}) : noPics && /brand\/up-/.test(u.pathname) ? r.abort() : r.continue();
    if (!u.hostname.endsWith("workers.dev")) return r.abort(); return r.fulfill({json: u.pathname === "/api/me" ? m : {ok: true, items: [], list: [], settings: {}}}); });
  const p = await ctx.newPage(); p.on("pageerror", e => errs.push(e.message)); const cdp = await ctx.newCDPSession(p); if (h > 800 && w < 700) await cdp.send("Emulation.setSafeAreaInsetsOverride", {insets: {top: 59, bottom: 34, left: 0, right: 0}});
  if (px) await p.addInitScript(v => addEventListener("DOMContentLoaded", () => { document.documentElement.style.fontSize = v + "px"; }), px);
  await p.goto(URL0 + at); await p.waitForSelector("#tabbar", {state: "attached"}); await p.waitForTimeout(3200);
  const x = {p, ctx, errs, up: () => p.locator(".back:not(.out) .npop").count(), saved: () => p.evaluate(() => localStorage.getItem("hy-new")), shot: n => SHOTS ? p.screenshot({path: path.join(SHOTS, n + ".png")}) : null};
  x.tab = () => p.evaluate(() => (document.querySelector('#tabbar [aria-current="page"]') || {dataset: {}}).dataset.tab);
  x.read = () => p.evaluate(() => { const q = s => document.querySelector(s), r = e => { const k = e.getBoundingClientRect(); return [k.left, k.top, k.right, k.bottom].map(Math.round); }, c = q(".npop-car"), i = Math.round(c.scrollLeft / c.clientWidth), s = document.querySelectorAll(".npop-s")[i], lines = e => { const g = document.createRange(); g.selectNodeContents(e); return new Set([...g.getClientRects()].map(k => Math.round(k.top))).size; };
    return {i, n: document.querySelectorAll(".npop-s").length, h: s.querySelector("h2").textContent, lines: [lines(s.querySelector("h2")), lines(s.querySelector("p"))], btn: q('[data-act="npnext"]').textContent, dot: [...document.querySelectorAll(".npop-d i")].findIndex(d => d.classList.contains("on")), more: (q('[data-act="npmore"]') || {}).textContent, pic: r(s.querySelector("img")), img: s.querySelector("img").naturalWidth, src: s.querySelector("img").getAttribute("src"), card: r(q(".npop")), b: r(q('[data-act="npnext"]')), W: innerWidth, H: innerHeight, over: s.scrollWidth - s.clientWidth}; });
  x.drag = async (x0, x1, y) => { const at = v => [{x: v, y}]; await cdp.send("Input.dispatchTouchEvent", {type: "touchStart", touchPoints: at(x0)}); for (let i = 1; i <= 8; i++){ await cdp.send("Input.dispatchTouchEvent", {type: "touchMove", touchPoints: at(x0 + (x1 - x0) * i / 8)}); await p.waitForTimeout(16); } await cdp.send("Input.dispatchTouchEvent", {type: "touchEnd", touchPoints: []}); await p.waitForTimeout(900); };
  x.end = async nm => { t(!x.errs.length, nm + ": no errors", x.errs); await ctx.close(); }; return x;
}
const HEADS = ["Just ask your coach", "Change my plan", "A fasting timer"];

// 2. every page, both looks, small to large
for (const [nm, o] of [["phone dark", {}], ["phone light", {theme: "light"}], ["SE dark", {w: 375, h: 667}], ["320 light", {w: 320, h: 568, theme: "light"}], ["large text", {px: 24}], ["computer", {w: 1280, h: 860}], ["computer light", {w: 1280, h: 860, theme: "light"}]]){
  const x = await open(o); t(await x.up() === 1 && await x.p.locator(".wnew").count() === 0, nm + ": the pop-up opens, not the long list"); if (!await x.up()){ await x.end(nm); continue; }
  for (let i = 0; i < 3; i++){ const r = await x.read(), mid = (r.card[1] + r.card[3]) / 2; await x.shot(nm.replace(/ /g, "-") + "-" + (i + 1));
    t(r.n === 3 && r.i === i && r.h === HEADS[i] && r.dot === i && r.btn === (i === 2 ? "Done" : "Next") && r.more === "4 smaller updates" && r.src.includes(o.theme || "dark"), nm + " page " + (i + 1) + ": right words, dot, button and picture", r);
    t(r.img > 0 && r.over <= 0 && r.card[1] >= 0 && r.card[3] <= r.H && r.b[3] <= r.card[3] && r.pic[3] - r.pic[1] >= 110 && Math.abs(mid - r.H / 2) < 30 && Math.abs((r.card[0] + r.card[2]) - r.W) <= 2, nm + " page " + (i + 1) + ": in the middle, nothing cut off", r);
    if (!o.px && (o.w || 393) >= 375) t(r.lines[0] === 1 && r.lines[1] === 1, nm + " page " + (i + 1) + ": title and line on one line each", r.lines);
    if (i === 1){ await x.p.click('[data-act="npmore"]'); await x.p.waitForTimeout(450); await x.shot(nm.replace(/ /g, "-") + "-smaller");
      const s = await x.p.evaluate(() => ({rows: [...document.querySelectorAll(".npop-l li")].map(e => e.innerText.replace(/\s*\n\s*/g, "|")), go: document.querySelectorAll(".npop-l button").length, b: document.querySelector('.npop-small [data-act="wndone"]').getBoundingClientRect().bottom, c: document.querySelector(".npop").getBoundingClientRect().bottom, H: innerHeight, main: !document.querySelector(".npop-main").hidden}));
      t(s.rows.join() === ["Weekly rides and classes|Tell your coach the days.", "Add a triathlon|Fit one in before your race.", "Faster barcode scan|Point the camera. No photo."].reduce((a, v) => (a.push(v), a), ["Your week, on Today|See what's done and what's next."]).join() && s.go === 2 && s.b <= s.c && s.c <= s.H && !s.main, nm + ": the smaller ones, in order, and none without a line", s);
      await x.p.click('[data-act="npmain"]'); await x.p.waitForTimeout(400); t((await x.read()).i === 1, nm + ": back goes to the same picture"); }
    await x.p.click('[data-act="npnext"]'); await x.p.waitForTimeout(900); }
  t(await x.up() === 0 && await x.saved() === "2027-01-14", nm + ": Done closes it"); await x.end(nm);
}
// 3. by hand
{ const x = await open(); await x.drag(330, 60, 350); let r = await x.read(); t(r.i === 1 && r.dot === 1, "swiping left goes on", r); await x.drag(60, 330, 350); r = await x.read(); t(r.i === 0 && r.btn === "Next", "swiping right goes back", r);
  await x.p.mouse.click(6, 200); await x.p.waitForTimeout(700); t(await x.up() === 0, "a tap outside closes it"); await x.p.reload(); await x.p.waitForTimeout(3200); t(await x.up() === 0, "next open: not again"); await x.end("by hand"); }
{ const x = await open(); await x.p.click('[data-act="npmore"]'); await x.p.waitForTimeout(400); await x.p.click('.npop-l button[data-to="food"]'); await x.p.waitForTimeout(800);
  t(await x.up() === 0 && await x.tab() === "food" && await x.p.locator("#wnpill").count() === 1, "a smaller one opens its screen, with the way back to the full list");
  await x.p.click("#wnpill"); await x.p.waitForTimeout(500); t(await x.p.locator(".back:not(.out) .wnew .wn").count() === 8, "the full list in Profile is as before"); await x.end("smaller"); }
for (const from of ["first", "last", "smaller"]){ const x = await open(); if (from === "last") for (let i = 0; i < 2; i++){ await x.p.click('[data-act="npnext"]'); await x.p.waitForTimeout(900); } if (from === "smaller"){ await x.p.click('[data-act="npmore"]'); await x.p.waitForTimeout(450); }
  const X = x.p.locator('.npop [data-act="npshut"]:visible'), k = await X.boundingBox(), c = await x.p.locator(".npop").boundingBox(); t(await X.count() === 1 && k.width >= 44 && k.height >= 44 && k.y - c.y < 20 && c.x + c.width - k.x - k.width < 20, "an X at the top right, " + from + " page", k);
  await X.click(); await x.p.waitForTimeout(600); t(await x.up() === 0 && await x.saved() === "2027-01-14", "the X closes it, " + from + " page"); await x.p.reload(); await x.p.waitForTimeout(3200); t(await x.up() === 0, "and it stays closed, " + from + " page"); await x.end("X " + from); }
{ const x = await open(); await x.p.keyboard.press("Escape"); await x.p.waitForTimeout(600); t(await x.up() === 0, "Escape closes it"); await x.end("escape"); }
{ const x = await open({motion: "reduce"}); t(await x.p.evaluate(() => getComputedStyle(document.querySelector(".npop")).animationName) === "none", "Reduce Motion: no movement"); await x.p.click('[data-act="npnext"]'); await x.p.waitForTimeout(150); t((await x.read()).i === 1, "Reduce Motion: pages change at once"); await x.end("reduce motion"); }
// 4. when it opens
{ const x = await open({news: [BIG(1)[0]]}); const r = await x.read(); t(r.n === 1 && r.dot === -1 && r.btn === "Done" && r.more === undefined, "one big thing: no dots, no smaller link", r); await x.shot("one-only"); await x.end("one"); }
{ const x = await open({news: SMALL}); t(await x.up() === 0 && await x.saved() === "2027-01-01", "only small things: no pop-up, and they wait for the next one"); await x.end("small only"); }
{ const x = await open({news: [N("Big one"), N("Big two", null, "2026-12-30")]}); t((await x.read()).n === 1, "only what is new since the last look"); await x.end("since"); }
{ const x = await open({noPics: true}); t(await x.up() === 0 && await x.saved() === "2027-01-01", "pictures didn't load: no empty frame, tries again next open"); await x.end("no pictures"); }
{ const x = await open({m: me({trained: false})}); t(await x.up() === 0, "before the first workout: not yet"); await x.end("day one"); }
{ const x = await open({seen: ""}); t(await x.up() === 0, "a new phone: nothing to catch up on"); await x.end("new phone"); }
{ const x = await open({late: 5000}); t(await x.up() === 0, "a slow start: not while the app is still opening"); await x.p.waitForTimeout(4000); t(await x.up() === 1, "a slow start: it comes a moment later"); await x.end("slow start"); }
{ const x = await open({late: 5000}); await x.p.locator('#tabbar [data-tab="plan"]').click(); await x.p.waitForTimeout(5000); t(await x.up() === 0 && await x.saved() === "2027-01-01", "already using the app: it waits for the next open"); await x.end("slow start, in use"); }
// 5. the iPhone app
{ const x = await open({native: "ok"}), s = await x.p.evaluate(() => __s.shows); t(s.length === 1 && await x.up() === 0, "iPhone: Apple's own pieces draw it, not the page");
  t(s[0].big.length === 3 && s[0].big[0].title === HEADS[0] && s[0].big[0].pic === "brand/up-coach-dark.webp" && s[0].small.length === 4 && s[0].small[1].symbol === "figure.outdoor.cycle" && s[0].small[1].go === true && s[0].small[3].go === false, "iPhone: the same words and order", s[0]);
  t(await x.p.evaluate(() => !!document.querySelector(".back:not(.out)")), "iPhone: it counts as open, so nothing else opens over it");
  await x.p.evaluate(() => __s.done({})); await x.p.waitForTimeout(700); t(await x.p.evaluate(() => !document.querySelector(".back") && __s.hides === 0) && await x.saved() === "2027-01-14", "iPhone: closing it lets the rest carry on"); await x.end("iPhone"); }
{ const x = await open({native: "ok"}); await x.p.evaluate(() => __s.done({go: 2})); await x.p.waitForTimeout(800); t(await x.tab() === "food" && !(await x.p.locator(".back").count()), "iPhone: a smaller one opens its screen"); await x.end("iPhone go"); }
{ const x = await open({native: "ok"}); await x.p.evaluate(() => { location.hash = "#checkin"; }); await x.p.waitForTimeout(1200); t(await x.tab() === "today" && await x.p.evaluate(() => __s.hides === 1 && !document.querySelector(".back")), "iPhone: a tapped notification closes it and wins"); await x.end("iPhone interrupted"); }
{ const x = await open({native: "reject"}); t(await x.up() === 1 && await x.p.locator(".npop-nat").count() === 0, "iPhone: if Apple's version can't open, the page draws its own"); await x.end("iPhone fallback"); }
await b.close(); srv.close(); console.log(bad ? bad + " FAILED" : "ALL PASSED"); process.exit(bad ? 1 : 0);
