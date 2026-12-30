// Sources for health and food numbers (Dec 29, 2026; Apple guideline 1.4.1). Every screen with a health number has a Sources link, the
// link opens the Sources page on that topic, every source is a plain https link, and a source opens over the app: the in-app browser on
// the iPhone, a new tab on the web. Test member, local copy of the app, every API call answered by a stand-in.
// Run: node tests/health_sources.mjs   SHOTS=<folder> saves pictures (iPhone and iPad size, light and dark).
import fs from "node:fs"; import path from "node:path"; import http from "node:http"; import {fileURLToPath} from "node:url"; import {createRequire} from "node:module";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), SHOTS = process.env.SHOTS || "";
const {chromium} = createRequire(path.join(ROOT, "package.json"))("playwright");
let fails = 0; const ok = (c, m, d) => { if (c) console.log("ok   " + m); else { fails++; console.log("FAIL " + m + (d !== undefined ? "  " + JSON.stringify(d) : "")); } };
const TYPES = {".html": "text/html", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2"};
// the app keeps its functions to itself, so the copy served here hands this test the few it needs
const HOOK = "Object.assign(window, {tSRC: SRC, tAT: SRC_AT, tTab: x => setTab(x), tGo: x => go(x), tAsk: m => { ask.msgs = m; askOpen(); }, tFeel: () => openFeel(), tClose: () => closeMenu(), tBusy: () => _oauthBusy});\n";
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html"; const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()){ r.writeHead(404); return r.end(); }
  r.writeHead(200, {"Content-Type": TYPES[path.extname(f)] || "application/octet-stream"});
  if (p === "/index.html") return r.end(fs.readFileSync(f, "utf8").replace("const DOC_T = {", () => HOOK + "const DOC_T = {")); fs.createReadStream(f).pipe(r); });
await new Promise(r => srv.listen(0, "127.0.0.1", r)); const ORIGIN = "http://127.0.0.1:" + srv.address().port;
const day = n => { const d = new Date(Date.now() + n * 864e5); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const PROFILE = {name: "Casey", goal: "half", start: day(-9), raceDate: day(70), weekly: 20, longest: 8, prDist: "10k", prSec: 2910, weight: 178, goalWeight: 170, heightIn: 70, age: 31, sex: "f", lifts: 2, liftExp: "Some", days: [0, 1, 2, 3, 4, 5, 6], longDay: 6};
const FOOD = [{id: "f1", date: day(0), meal: "Breakfast", name: "Oatmeal with berries", cal: 420, protein: 14, carbs: 70, fat: 9}];
const ACTS = Array.from({length: 12}, (_, i) => ({id: "a" + i, date: day(-1 - i * 2), type: "run", name: "Easy run", mi: 4, minutes: 38, avg_hr: 141, max_hr: 160, source: "manual"}));
const HEALTH = Array.from({length: 14}, (_, i) => ({date: day(-i), sleep_h: 7.4, hrv: 62, rhr: 51, source: "oura"}));
const b = await chromium.launch(), errs = [];
async function open({w = 393, h = 852, theme = "light", scale = 1, native = false, touch = true} = {}){
  const ctx = await b.newContext({viewport: {width: w, height: h}, isMobile: touch, hasTouch: touch, deviceScaleFactor: scale}), p = await ctx.newPage(); p.on("pageerror", e => errs.push(String(e)));
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, r => r.abort());
  await ctx.route(/hybrid-api\.hybridapp\.workers\.dev/, r => { const u = new URL(r.request().url());
    if (u.pathname === "/api/me") return r.fulfill({json: {user: {id: "u1", name: "Casey", email: "c@t.test", terms_at: "2026-11-01T00:00:00Z"}, profile: PROFILE, activities: ACTS, health: HEALTH, food: FOOD, features: {ask: true, ready2: true}, ai: {on: true, asked: true, needs: false, available: true}, coach: true, strava: {available: true, connected: false}}});
    return r.fulfill({json: u.pathname === "/api/food" ? {food: FOOD} : {}}); });
  await ctx.addInitScript(([th, nat]) => { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-ftour", "1"); localStorage.setItem("hy-theme", th);
    window.__opened = [];
    if (nat) window.Capacitor = {isNativePlatform: () => true, getPlatform: () => "ios", Plugins: {Browser: {open: async o => { window.__opened.push(["app", o.url]); }, addListener: async () => ({remove: async () => {}})}}}; }, [theme, native]);
  await p.goto(ORIGIN + "/index.html"); await p.waitForSelector("#tabbar:not([hidden])", {timeout: 20000}); await p.waitForTimeout(700); return {p, ctx}; }
const seen = p => p.evaluate(() => [...document.querySelectorAll('[data-k="sources"]')].filter(x => x.offsetParent && !x.closest(".off")).map(x => { const r = x.getBoundingClientRect(); return {s: x.dataset.s, h: Math.round(r.height), fs: parseFloat(getComputedStyle(x.querySelector('span')).fontSize), out: r.right > innerWidth + 1 || r.left < -1}; }));
const tab = async (p, t) => { await p.evaluate(x => { tTab(x); }, t); await p.waitForTimeout(500); };
const screen = async (p, s) => { await p.evaluate(x => { tGo(x); }, s); await p.waitForTimeout(500); };
const shot = async (p, n) => { if (SHOTS){ fs.mkdirSync(SHOTS, {recursive: true}); await p.screenshot({path: path.join(SHOTS, n + ".png")}); } };
const has = (l, k, m) => ok(l.some(x => !k || x.s === k) && l.every(x => x.h >= 44 && !x.out && x.fs >= 12 && x.fs <= 12.5), m, l);   // small, still readable, a full-size tap area (Boss, Dec 29)

{ const {p, ctx} = await open();
  // the list itself
  const src = await p.evaluate(() => Object.entries(tSRC).map(([k, v]) => ({k, t: v[0], n: v.length - 1, links: v.slice(1).flatMap(x => x.slice(1))})));
  const all = src.flatMap(x => x.links);
  ok(src.length >= 8 && src.every(x => x.t && x.n && x.links.length), "every topic has a title and sources", src.filter(x => !x.links.length).map(x => x.k));
  ok(!all.some(([, u]) => /\/\/nap\.edu|nku\.edu/.test(u)), "none of the addresses that failed in a real browser (Dec 29)");
  ok(all.every(([n, u]) => n && /^https:\/\/[^\s"<>]+$/.test(u)), "every source has a name and an https address (" + all.length + ")", all.filter(([, u]) => !/^https:\/\//.test(u)));
  ok(!/[—–]/.test(JSON.stringify(await p.evaluate(() => tSRC))), "no dashes in the wording");
  for (const [t, k] of [["today", "ready"], ["food", "food"], ["recovery", "ready"], ["training", "load"]]){ await tab(p, t); has(await seen(p), k, t + " tab has its Sources link"); }
  await tab(p, "food");
  ok(await p.evaluate(() => { const a = document.querySelector(".fz-hero .srcb"); return !!a && a.getBoundingClientRect().bottom < innerHeight - 100; }), "Food: the link is inside the target box, on the first screenful");
  for (const s of ["fuel", ...Object.keys(await p.evaluate(() => tAT))]){ await screen(p, s); has(await seen(p), s === "fuel" ? "food" : await p.evaluate(x => tAT[x], s), s + " screen has its Sources link"); }
  await screen(p, "set-help"); ok(await p.locator('[data-scr="set-sources"]').count() === 1, "Settings, Help has a Sources row");
  await screen(p, "set-sources"); ok(await p.locator(".srcl a:visible").count() === all.length, "the Sources page lists every link");
  await screen(p, "set-health-info"); has(await seen(p), "", "Health and safety links to Sources");
  // opens on its topic, and a source opens a new tab
  await tab(p, "food"); await p.locator(".fz-hero .srcb").click(); await p.waitForTimeout(500);
  ok(await p.locator(".srcs h3").first().textContent() === src[0].t, "from Food it opens on calories, protein, carbs and fat");
  const small = await p.evaluate(() => [...document.querySelectorAll(".srcs .srcl a")].filter(x => x.getBoundingClientRect().height < 44 || x.scrollWidth > x.clientWidth + 1).length); ok(!small, "every source row is 44 px or taller and fits", small);
  const [np] = await Promise.all([ctx.waitForEvent("page"), p.locator(".srcs .srcl a").first().click()]);
  ok(np !== p && p.url().startsWith(ORIGIN), "on the web a source opens a new tab and the app stays"); await np.close();
  await p.locator('.srcs [data-act="close"]').click(); await p.waitForTimeout(600); ok(!await p.locator(".back").count() && !await p.evaluate(() => document.documentElement.classList.contains("sheet-open")), "Close puts the page back");
  // on top of the coach: the answer keeps its link, and closing Sources goes back to the coach
  await p.evaluate(() => tAsk([{r: "u", t: "How much protein?"}, {r: "a", t: "About 160 g today."}])); await p.waitForTimeout(600);
  await shot(p, "coach"); ok(await p.locator(".asks .srcb").count() >= 1, "coach answers have a Sources link");
  if (await p.locator(".asks .srcb").count()){ await p.locator(".asks .srcb").first().click(); await p.waitForTimeout(500); await p.locator('.srcs [data-act="close"]').click(); await p.waitForTimeout(600);
    ok(await p.locator(".sheet.asks").isVisible() && !await p.locator(".srcs").count(), "closing Sources goes back to the coach"); }
  await p.evaluate(() => tClose()); await p.waitForTimeout(500); await p.evaluate(() => tFeel()); await p.waitForTimeout(500); await shot(p, "feeling"); ok(await p.locator('.fls [data-s="pain"]').count() === 1, "How are you feeling has a Sources link");
  await ctx.close(); }

{ const {p, ctx} = await open({native: true}); await tab(p, "food"); await p.locator(".fz-hero .srcb").click(); await p.waitForTimeout(500); const urls = await p.evaluate(() => [...document.querySelectorAll(".srcs .srcl a")].map(x => x.href));
  for (let i = 0; i < urls.length; i++) await p.locator(".srcs .srcl a").nth(i).click();
  const o = await p.evaluate(() => __opened); ok(o.length === urls.length && o.every(([w, u], i) => w === "app" && u === urls[i]), "in the iPhone app every source opens in the in-app browser", o.slice(0, 2));
  ok(await p.evaluate(() => !tBusy()), "opening a source isn't treated as a sign-in"); await ctx.close(); }

for (const [n, w, h] of [["iphone", 393, 852], ["iphone-small", 320, 568], ["ipad", 820, 1180]]) for (const theme of ["light", "dark"]){
  const {p, ctx} = await open({w, h, theme, scale: SHOTS ? 2 : 1});
  await p.waitForTimeout(3500);
  for (const t of ["today", "food", "recovery", "training"]){ await tab(p, t); await shot(p, n + "-" + theme + "-" + t); const l = await seen(p); ok(l.length && l.every(x => !x.out), n + " " + theme + " " + t + ": links fit", l); }
  await screen(p, "fuel"); await shot(p, n + "-" + theme + "-targets"); await screen(p, "set-help"); await shot(p, n + "-" + theme + "-help"); await tab(p, "food"); await p.locator(".fz-hero .srcb").click(); await p.waitForTimeout(600); await shot(p, n + "-" + theme + "-sources");
  ok(!await p.evaluate(() => { const s = document.querySelector(".srcs .sheet"); return s.scrollWidth > s.clientWidth + 1; }), n + " " + theme + ": the Sources page fits"); await ctx.close(); }
ok(!errs.length, "no script errors", errs.slice(0, 3));
await b.close(); srv.close(); console.log(fails ? fails + " FAILED" : "ALL PASSED"); process.exit(fails ? 1 : 0);
