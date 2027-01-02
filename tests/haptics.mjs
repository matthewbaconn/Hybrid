// What each tap feels like in the iPhone app (Boss's pick, Jan 1, 2027: "Those are good options"). Runs index.html with a mocked Capacitor
// bridge and a made-up member, no live API, and records every haptic the app asks the iPhone for:
//   picking a tab, week, day or switch = selection tick · opening a page = nothing · logging, saving, checking off = Apple's success, once ·
//   starting a workout and the next step = strong tap · finishing = our own pattern, and no second feel from the save behind it ·
//   before something is turned off or deleted = Apple's warning · swipe back far enough = soft tap, once
// The web app keeps its one light tick for all of them.
// Run: node tests/haptics.mjs
import fs from "node:fs"; import http from "node:http"; import path from "node:path"; import { createRequire } from "node:module";
const { chromium } = createRequire(process.cwd() + "/package.json")("playwright");
const root = process.cwd(); let failed = 0; const ok = (c, m) => { console.log((c ? "ok   " : "::error::") + m); if (!c) failed++; };
const MIME = { html: "text/html; charset=utf-8", js: "text/javascript", css: "text/css", svg: "image/svg+xml", png: "image/png", woff2: "font/woff2", json: "application/json", webmanifest: "application/manifest+json" };
const srv = http.createServer((q, r) => { const p = decodeURIComponent(new URL(q.url, "http://x").pathname).replace(/^\//, "") || "index.html", f = path.join(root, p);
  if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()){ r.writeHead(404); return r.end(); }
  if (p === "index.html"){ r.writeHead(200, { "Content-Type": MIME.html }); return r.end(fs.readFileSync(f, "utf8").replace("\nasync function haptic(kind){", "\nwindow.__in = s => eval(s);$&")); }   // the app's own functions, from inside its script
  r.writeHead(200, { "Content-Type": MIME[f.split(".").pop()] || "application/octet-stream" }); fs.createReadStream(f).pipe(r); });
await new Promise(r => srv.listen(0, "127.0.0.1", r)); const BASE = "http://127.0.0.1:" + srv.address().port + "/index.html";
const day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const ME = { user: { id: "u1", name: "Tess", email: "t@t.test", terms_at: "2026-11-01T00:00:00Z" },
  profile: { name: "Tess", goal: "half", start: day(-9), raceDate: day(70), goalSec: 6240, weekly: 20, longest: 8, prDist: "10k", prSec: 2910, weight: 178, lifts: 2, liftExp: "Some", days: [0, 1, 2, 3, 4, 5, 6], longDay: 6 },
  activities: [], done: [], health: [], weights: [], food: [], features: {}, ai: { on: true, asked: true, needs: false, available: true }, coach: true,
  garmin: { available: true, connected: false }, strava: { available: true, connected: false }, settings: { tz: "America/New_York", run_time: "07:00" } };
const b = await chromium.launch(), errs = [];
async function open(native, own){
  const ctx = await b.newContext({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true, timezoneId: "America/New_York" });
  await ctx.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo|connect\.facebook\.net/, r => r.abort());
  await ctx.route(/hybrid-api\.hybridapp\.workers\.dev/, r => { const u = new URL(r.request().url()).pathname; return r.fulfill({ json: u === "/api/me" ? ME : { ok: true, items: [] } }); });
  const p = await ctx.newPage(); p.on("pageerror", e => errs.push(e.message));
  await p.addInitScript(([native, own]) => { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-ftour", "1");
    window.__h = []; navigator.vibrate = () => { window.__h.push("tick"); return true; }; if (!native) return;
    const rec = name => new Proxy({}, { get: (_, m) => m === "then" ? undefined : m === "addListener" ? () => ({ remove(){} }) : async o => { if (name === "Haptics" && m !== "selectionStart") window.__h.push(m === "selectionChanged" ? "selection" : o && (o.type || o.style)); return name === "MilesetHealthKit" ? { available: true } : {}; } });
    const P = Object.fromEntries(["Keyboard", "StatusBar", "Haptics", "App", "Browser", "MilesetAppearance", "MilesetHealthKit", "MilesetStoreKit"].map(n => [n, rec(n)]));
    P.MilesetHaptics = { finish: async () => { if (own === "fail") throw new Error("no haptics"); window.__h.push("FINISH"); } };
    window.Capacitor = { isNativePlatform: () => true, getPlatform: () => "ios", Plugins: P };
  }, [native, own]);
  await p.goto(BASE); await p.waitForSelector("#tabbar:not([hidden])"); await p.waitForTimeout(2200); await p.keyboard.press("Escape"); await p.waitForTimeout(500); return p;
}
const run = (p, code) => p.evaluate(c => { __in(c); }, code);
const after = async (p, f, ms = 700) => { await p.waitForTimeout(450); await p.evaluate(() => { window.__h.length = 0; }); await f(); await p.waitForTimeout(ms); return (await p.evaluate(() => window.__h)).join(","); };
// taps the first one that can be seen, or a button made for it where the screen under test doesn't show one
const tap = (p, sel) => () => p.evaluate(s => { const e = [...document.querySelectorAll(s)].find(e => e.getBoundingClientRect().width > 0 && !e.closest(".pane.off")); if (!e) throw new Error("not on screen: " + s); e.click(); }, sel);
const act = (p, d) => () => p.evaluate(d => { const e = document.createElement("button"); Object.assign(e.dataset, d); document.querySelector(".view").appendChild(e); e.click(); }, d);
const is = async (p, want, name, f, ms) => { const got = await after(p, f, ms); ok(got === want, `${name}: ${want || "nothing"}${got === want ? "" : " (got " + (got || "nothing") + ")"}`); };

const p = await open(true);
await is(p, "selection", "a tab", tap(p, '#tabbar button[data-tab="plan"]'));
await is(p, "selection", "the week arrow", tap(p, '[data-act="wk"][data-dir="1"]'));
for (const [d, w] of [["fpick", "a day on Food"], ["calpm", "a month in the calendar's list"], ["festsrv", "servings of a food"], ["leach", "one line or each set"], ["mvone", "what to move"]])   // Jan 2, 2027: these five gave nothing
  await is(p, "selection", w, () => p.evaluate(d => { const e = document.createElement("button"); e.dataset.act = d; e.dataset.d = "x"; document.querySelector(".view").appendChild(e); e.addEventListener("click", x => x.stopPropagation()); e.click(); e.remove(); }, d));
await is(p, "", "opening a page", act(p, { act: "go", scr: "weight" }));
await is(p, "SUCCESS", "saving a weight", () => p.evaluate(() => { document.querySelector("#w-lb").value = "171.4"; [...document.querySelectorAll('[data-act="wsave"]')].find(e => e.getBoundingClientRect().width > 0).click(); }));
await is(p, "", "opening Settings", act(p, { act: "go", scr: "set-train" }));
await is(p, "selection", "a switch", tap(p, ".tgl input"));
await is(p, "WARNING", "the sheet before something is turned off", () => run(p, `askSheet("Disconnect Garmin?", "Test.", "Disconnect", () => {})`));
await run(p, "closeMenu()"); await p.waitForTimeout(500);
await run(p, 'setTab("today", true)'); await p.waitForTimeout(500);
await is(p, "SUCCESS", "checking off a workout", act(p, { act: "done", key: "2026-01-01-0", hap: "success" }));
await is(p, "SUCCESS", "logging food", () => run(p, `addFood("Snack", [{ name: "Banana", cal: 105, protein: 1, carbs: 27, fat: 0 }])`), 1500);
await is(p, "HEAVY", "the next step of a workout", () => run(p, "buzz([200, 100, 200])"));
await is(p, "FINISH", "finishing a workout, and the save right behind it", () => run(p, `haptic("finish"); setTimeout(() => { haptic("success"); toast("Saved."); }, 500)`), 900);
await p.waitForTimeout(2600);
await is(p, "MEDIUM", "press and hold", () => run(p, `haptic("medium")`));
await is(p, "selection,selection,selection", "three numbers on a wheel", () => run(p, `for (let i = 0; i < 3; i++) setTimeout(() => haptic("selection"), i * 60)`));
await is(p, "ERROR", "something failing, said twice", () => run(p, `haptic("error"); haptic("error")`));
// a swipe back: one soft tap as it gets far enough, whether the finger stops or carries on
await run(p, 'setTab("activities", true)'); await act(p, { act: "go", scr: "weight" })(); await p.waitForTimeout(700);
const cdp = await p.context().newCDPSession(p), T = (type, x) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y: 400 }] });
await is(p, "LIGHT", "swiping back far enough", async () => { await T("touchStart", 4); for (let x = 20; x <= 300; x += 20){ await T("touchMove", x); await p.waitForTimeout(16); } await T("touchEnd"); }, 900);
ok(await p.evaluate(() => !document.querySelector("#app #w-lb")), "the swipe went back");

const q = await open(true, "fail");
await is(q, "SUCCESS", "a phone that can't play our own pattern gets Apple's", () => run(q, `haptic("finish")`));
const w = await open(false);
await is(w, "tick", "web app, a tab", tap(w, '#tabbar button[data-tab="plan"]'));
ok(errs.length === 0, "no page errors " + errs.slice(0, 3).join(" | "));
await b.close(); srv.close(); console.log(failed ? failed + " failed" : "all passed"); process.exit(failed ? 1 : 0);
