// Build 11 audit crawler (Dec 18, 2026). Walks every screen, tab, sheet and button of the app at iPhone size, in light and
// dark, as the web app and as the iPhone app (window.Capacitor faked, so the native-ios CSS and code paths run), with a
// made-up member and a mocked API in the browser: no live API, no real member, nothing leaves the machine.
// For each screen and each sheet a button opens it records:
//   - sideways scroll, text cut off by its box, inputs too narrow for their own value/placeholder
//   - anything still under the bottom tab bar or coach bar when the page is scrolled to the very bottom
//   - wording slips in the visible text (1 days, undefined, NaN, double spaces, "HYBRD", lb/mi for a metric member, ...)
//   - page errors, console errors and failed requests; buttons that change nothing at all when tapped
// and saves a picture of each. Reused for step 3 (before/after pictures and the regression check).
//
//   node tools/build11_audit_shots.mjs                 OUT=<dir> (default e2e-shots/build11)  ENGINE=webkit|chromium
//   W=375 H=667 node tools/build11_audit_shots.mjs     small iPhone          UNITS=metric  THEMES=light  MODES=ios
//   SWEEP=0 skips the tap-every-button sweep (pictures and checks only)
import {chromium, webkit} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const here = path.dirname(new URL(import.meta.url).pathname).replace(/^\/([A-Za-z]:)/, "$1");
const root = path.resolve(process.env.ROOT || path.join(here, ".."));
const OUT = process.env.OUT || "e2e-shots/build11";
const W = +(process.env.W || 393), H = +(process.env.H || 852), DSF = +(process.env.DSF || 1);
const THEMES = (process.env.THEMES || "light,dark").split(","), MODES = (process.env.MODES || "web,ios").split(",");
const UNITS = process.env.UNITS || "imperial", SWEEP = process.env.SWEEP !== "0";
const ENGINE = process.env.ENGINE === "chromium" ? chromium : webkit;
fs.mkdirSync(OUT, {recursive: true});

const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".json": "application/json", ".webmanifest": "application/manifest+json", ".woff2": "font/woff2", ".wasm": "application/wasm"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  const f = path.join(root, p); if (!f.startsWith(root)){ r.writeHead(404); r.end(); return; }
  fs.readFile(f, (e, b) => { if (e){ r.writeHead(404); r.end(); return; }
    // test-only hook: the app runs inside one closure, so the copy served here hands the crawler a few handles to it
    if (p === "/index.html"){ const s = b.toString("utf8"), i = s.search(/\}\)\(\);\r?\n<\/script>\s*<script>setTimeout/); if (i > 0) b = Buffer.from(s.slice(0, i) + HOOK + s.slice(i)); }
    r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); });
const HOOK = `window.__t = {ev: s => eval(s), go: s => go(s), setTab: (t, x) => setTab(t, x), close: () => closeMenu(), render: () => render(), askOpen: (...a) => askOpen(...a),
  get scr(){ return scr; }, set scr(v){ scr = v; }, get tab(){ return tab; }, get setup(){ return setup; }, get plan(){ return plan; }, SCR_T,
  get ask(){ return ask; }, whatsNew: f => whatsNew(f), openChange: k => openChange(k), openMove: d => openMove(d), TODAY, ev: s => eval(s)};
`;
await new Promise(r => srv.listen(0, "127.0.0.1", r)); const ORIGIN = "http://127.0.0.1:" + srv.address().port;
let FONT_CSS = ""; try { FONT_CSS = fs.readFileSync(path.join(root, "ios", "fonts", "fonts.css"), "utf8").replace(/url\(fonts\//g, "url(" + ORIGIN + "/ios/fonts/"); } catch(e){}

// ---- the made-up member: Thursday Dec 17, 2026, 9am ET, a half marathon plan with lifting, losing weight ----
export const NOW = "2026-12-17T14:00:00Z", TODAY = "2026-12-17";
const add = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
export function member(o = {}){
  const USER = {id: "u-test", name: "Alex Tester", email: "alex@example.com", terms_at: "2026-11-01T10:00:00Z", created: add(TODAY, -24) + "T12:00:00Z"};
  const PROFILE = {name: "Alex", goal: "half", raceDate: add(TODAY, 84), goalSec: 6300, weekly: 24, longest: 8, prDist: "10k", prSec: 2880, days: [0, 1, 3, 5, 6], longDay: 6,
    lifts: 2, liftDays: [1, 4], liftExp: "Some", ownWeek: 1, weight: 182, goalWeight: 170, heightIn: 70, age: 27, sex: "m", bodyGoal: "lose", trackWeight: true,
    start: "2026-11-23", built: "2026-11-23", pv: 3, peak: 36, ...(o.profile || {})};
  const laps = [8.3, 8.2, 8.1, 8.0].map(m => [1609.34, m * 60, 150 + Math.round(m)]);
  const ACTS = [1, 2, 3, 5, 6, 8].map((n, i) => ({id: "a" + n, date: add(TODAY, -n), start_local: add(TODAY, -n) + "T07:05:00", type: i === 2 ? "lift" : "run",
    name: i === 2 ? "Upper body strength" : i === 4 ? "Long run" : "Morning run", mi: i === 2 ? 0 : [3.1, 5, 0, 4, 8, 3][i], minutes: i === 2 ? 45 : [28, 45, 0, 37, 75, 28][i],
    avg_hr: 148, max_hr: 171, cal: 420, source: i % 2 ? "strava" : "garmin", ...(i === 0 ? {laps: JSON.stringify(laps.slice(0, 3))} : {})}));
  const food = [["Breakfast", "Greek yogurt with berries", 260, 22, 30, 6], ["Breakfast", "Coffee with milk", 40, 2, 4, 2], ["Lunch", "Chicken rice bowl", 640, 45, 70, 16], ["Snack", "Banana", 105, 1, 27, 0]]
    .map(([meal, name, cal, protein, carbs, fat], i) => ({id: "f" + i, date: TODAY, meal, name, cal, protein, carbs, fat}));
  const weights = Array.from({length: 30}, (_, i) => ({date: add(TODAY, -i), lb: Math.round((178 + i / 6 + Math.sin(i)) * 10) / 10}));
  const health = Array.from({length: 10}, (_, i) => ({date: add(TODAY, -i), sleep_h: 6.8 + (i % 3) * 0.4, rhr: 52 + (i % 4), hrv: 58 - (i % 5), steps: 8000 + i * 100, source: "garmin"}));
  return {user: USER, profile: o.noPlan ? null : PROFILE, activities: ACTS, done: [add(TODAY, -1) + "-0", add(TODAY, -2) + "-0"], food, weights, health,
    checkins: [{date: TODAY, sleep_h: 7, sleep_q: 4, soreness: 2, energy: 4, stress: 2}], features: {}, strava: {available: true, connected: true}, garmin: {available: true, connected: true, last_push: NOW},
    devices: [], coach: true, ai: {on: true, asked: true, needs: false, available: true}, push: {key: "x", devices: 1}, founding: 37,
    settings: {tz: "America/New_York", run_time: "07:00", units_pref: UNITS, ...(o.settings || {})}, notes: [{date: TODAY, kind: "morning", text: "Easy day. Keep the run conversational and eat a solid lunch before lifting."}],
    reviews: {}, gear: [], lifts: [], crews: [], reports: [], ...(o.extra || {})};
}

// ---- mocked API, in the browser ----
export async function mockApi(p, me, log){
  await p.route(/fonts\.googleapis\.com/, r => r.fulfill({contentType: "text/css", body: FONT_CSS}));
  await p.route(/fonts\.gstatic|tile\.openstreetmap|open-meteo|posthog|connect\.facebook|googletagmanager|accounts\.google|clarity\.ms|apple\.com|testflight/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev|api\.milesetapp\.com|api\.hybrdrunning\.com/, r => { const u = new URL(r.request().url()), m = r.request().method();
    if (log) log.push(m + " " + u.pathname);
    if (u.pathname === "/api/me") return r.fulfill({json: typeof me === "function" ? me() : me});
    if (u.pathname === "/api/founding") return r.fulfill({json: {left: 41}});
    if (u.pathname === "/api/signup" || u.pathname === "/api/login") return r.fulfill({json: {token: "test-token"}});
    if (u.pathname === "/api/ask" && p.__ask) return r.fulfill({json: p.__ask(JSON.parse(r.request().postData() || "{}"))});
    if (u.pathname === "/api/invites") return r.fulfill({json: {code: "u-test", joined: 2, plan: 1, week: 1, weeks: [{start: "2026-12-14", n: 1}, {start: "2026-11-30", n: 1}]}});
    if (u.pathname === "/api/food/search") return r.fulfill({json: {items: [{name: "Banana, raw", cal: 105, protein: 1.3, carbs: 27, fat: 0.4, serving: "1 medium (118 g)"}]}});
    if (m === "PUT" && u.pathname === "/api/profile"){ try { const b = JSON.parse(r.request().postData() || "{}"); if (b.profile && typeof me === "object") me.profile = b.profile; } catch(e){} return r.fulfill({json: {ok: true}}); }
    if (m === "PUT" && u.pathname === "/api/settings"){ try { const b = JSON.parse(r.request().postData() || "{}"); if (typeof me === "object") me.settings = {...me.settings, ...b}; return r.fulfill({json: {ok: true, settings: me.settings}}); } catch(e){} }
    return r.fulfill({json: {ok: true, items: []}}); });
}

export async function openApp(browser, {theme = "dark", native = false, me, w = W, h = H, dsf = DSF, hash = "", out = false, keepSheet = false, now = NOW, init, initArg} = {}){   // init: extra page setup, run after the defaults (tests/every_button.mjs)
  const ctx = await browser.newContext({viewport: {width: w, height: h}, deviceScaleFactor: dsf, isMobile: true, hasTouch: true,
    timezoneId: "America/New_York", locale: "en-US", colorScheme: theme, serviceWorkers: "block"});
  await ctx.clock.setFixedTime(new Date(now));
  await ctx.addInitScript(([th, nat, out, rfs]) => { try { if (!out) localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now()));
    localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-theme", th); localStorage.setItem("hp-intro-seen", "1"); sessionStorage.setItem("hp-intro-seen", "1"); } catch(e){}
    if (nat) window.Capacitor = {isNativePlatform: () => true, getPlatform: () => "ios", Plugins: {}};
    if (rfs) document.addEventListener("DOMContentLoaded", () => { document.documentElement.style.fontSize = rfs; window.__milesetTextScale = parseFloat(rfs) / 16; }); }, [theme, native, out, process.env.ROOTFS || ""]);
  if (init) await ctx.addInitScript(init, initArg);
  const p = await ctx.newPage(), errs = [], reqs = [];
  p.on("pageerror", e => errs.push("pageerror: " + e.message));
  p.on("console", m => { if (m.type() === "error" && !/Failed to load resource|net::ERR|ERR_FAILED|blocked/i.test(m.text())) errs.push("console: " + m.text().slice(0, 200)); });
  p.on("requestfailed", r => { const u = r.url(); if (u.startsWith(ORIGIN)) errs.push("request failed: " + u.replace(ORIGIN, "")); });
  p.on("response", r => { if (r.url().startsWith(ORIGIN) && r.status() >= 400 && !/favicon|\.map$/.test(r.url())) errs.push("HTTP " + r.status() + ": " + r.url().replace(ORIGIN, "")); });
  await mockApi(p, me, reqs);
  await p.goto(ORIGIN + "/" + hash); await p.waitForTimeout(1800);
  await p.evaluate(() => document.fonts && document.fonts.ready).catch(() => {});
  if (!keepSheet && !out){ await p.evaluate(() => { try { if (document.querySelector(".back:not(.out)")) __t.close(); } catch(e){} }).catch(() => {}); await p.waitForTimeout(500); }   // the post-workout sheet opens on its own
  return {ctx, p, errs, reqs};
}

// ---- checks, run in the page ----
export function pageChecks(scope){
  const out = [], vis = e => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && +s.opacity !== 0; };
  const root = scope ? document.querySelector(scope) : document.body; if (!root) return out;
  const hsc = e => { for (let x = e.parentElement; x && x !== document.body; x = x.parentElement){ const o = getComputedStyle(x).overflowX; if (/auto|scroll|hidden|clip/.test(o) && x.scrollWidth > x.clientWidth + 2) return true; } return false; };
  const label = e => (e.innerText || e.value || e.placeholder || e.getAttribute("aria-label") || "").trim().replace(/\s+/g, " ").slice(0, 70);
  const sel = e => { let s = e.tagName.toLowerCase(); if (e.id) s += "#" + e.id; else if (e.classList.length) s += "." + [...e.classList].slice(0, 2).join("."); if (e.dataset && e.dataset.act) s += '[data-act="' + e.dataset.act + '"]'; return s; };
  if (document.documentElement.scrollWidth > innerWidth + 1) out.push({k: "sideways", m: "page scrolls sideways: " + document.documentElement.scrollWidth + "px wide on a " + innerWidth + "px screen"});
  // wider than the screen
  for (const e of root.querySelectorAll("*")){ if (!vis(e) || e.closest("svg, .tabbar, .sr") || hsc(e)) continue; const r = e.getBoundingClientRect();
    if (r.right > innerWidth + 2 && r.width < innerWidth * 3 && getComputedStyle(e.parentElement || e).overflowX === "visible" && e.children.length === 0 && (e.innerText || "").trim()) out.push({k: "offscreen", m: "runs off the right edge (" + Math.round(r.right) + "px): " + sel(e) + " \"" + label(e) + "\""}); }
  // text cut off inside its box
  for (const e of root.querySelectorAll("*")){ if (!vis(e) || e.closest("svg, script, style, .sr") || /-vp$/.test(e.className) || e.scrollWidth > innerWidth) continue; const s = getComputedStyle(e);
    if (!(e.innerText || "").trim() || e.children.length > 3) continue;
    const hidX = /hidden|clip/.test(s.overflowX) || s.textOverflow === "ellipsis", hidY = /hidden|clip/.test(s.overflowY) || +s.webkitLineClamp > 0;
    if ((hidX && e.scrollWidth > e.clientWidth + 2) || (hidY && e.scrollHeight > e.clientHeight + 3 && e.clientHeight > 0)) out.push({k: "clipped", m: "text cut off: " + sel(e) + " \"" + label(e) + "\""}); }
  // an input too narrow for what's typed in it (or its example)
  const cv = document.createElement("canvas").getContext("2d");
  for (const e of root.querySelectorAll("input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=hidden]):not([type=file])")){ if (!vis(e)) continue;
    const s = getComputedStyle(e); cv.font = s.fontWeight + " " + s.fontSize + " " + s.fontFamily;
    const txt = e.value || e.placeholder || ""; const inner = e.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight);
    const need = Math.max(cv.measureText(txt).width, cv.measureText(/numeric|decimal/.test(e.inputMode) || e.type === "number" ? "000" : "").width);
    if (txt && need > inner + 1) out.push({k: "input", m: "input too narrow (" + Math.round(inner) + "px for \"" + txt + "\", needs " + Math.round(need) + "px): " + sel(e)});
    if ((/numeric|decimal/.test(e.inputMode) || e.type === "number") && inner < cv.measureText("000").width) out.push({k: "input3", m: "number box fits fewer than 3 digits (" + Math.round(inner) + "px): " + sel(e)}); }
  // covered by the bottom tab bar / coach bar (the page is already scrolled to the very bottom)
  const covers = [...document.querySelectorAll("#tabbar, #askbar")].filter(b => !b.hidden && vis(b)).map(b => b.getBoundingClientRect());
  if (covers.length && !scope){ const top = Math.min(...covers.map(r => r.top));
    for (const e of root.querySelectorAll("#app button, #app a, #app input, #app select, #app textarea, #app p, #app h2, #app h3, #app label, #app li, #app small, #app b")){
      if (!vis(e) || e.closest("#tabbar, #askbar, .back, .toast")) continue; const r = e.getBoundingClientRect();
      if (r.bottom > top + 2 && r.top < innerHeight) out.push({k: "covered", m: "under the bottom bar at the end of the page (" + Math.round(r.bottom - top) + "px hidden): " + sel(e) + " \"" + label(e) + "\""}); } }
  // a sheet whose last control ends below the screen or under the home bar
  if (scope){ const sh = document.querySelector(scope); if (sh){ const last = [...sh.querySelectorAll("button, input, a")].filter(vis).pop(); if (last){ const r = last.getBoundingClientRect();
    if (r.bottom > innerHeight + 1) out.push({k: "sheetcut", m: "sheet's last control is below the screen (scrolled to the end): " + sel(last) + " \"" + label(last) + "\""}); } } }
  // wording
  const text = (root.innerText || "").replace(/\u00a0/g, " ");
  const W = [[/\b1 (days|workouts|runs|weeks|sessions|minutes|miles|hours|meals|times|members|lifts)\b/g, "singular/plural"], [/\b(undefined|NaN|null|\[object Object\]|Infinity)\b/g, "code value on screen"],
    [/[a-z] {2,}[a-z]/gi, "double space"], [/ ,|\s\.\s|\.\.(?!\.)/g, "stray punctuation"], [/\bHYBRD\b|Hybrid Running|hybrdrunning/gi, "old brand name"], [/\b(\w+) \1\b/gi, "repeated word"],
    [/\bRHR\b|\bHealthKit\b|\bAPI\b|\bJSON\b|\btoken\b/g, "jargon"], [/Error:|TypeError|ReferenceError|Failed to fetch|status \d{3}/g, "raw error"]];
  if (document.documentElement.dataset.units === "metric" || window.__metric) W.push([/\d (mi|lb|lbs|ft|°F|mph)\b|\/mi\b/g, "imperial unit for a metric member"]);
  for (const [re, k] of W){ const m = text.match(re); if (m) out.push({k: "words", m: k + ": " + [...new Set(m)].slice(0, 5).map(x => JSON.stringify(x)).join(", ")}); }
  return out;
}

const scrollBottom = p => p.evaluate(async () => { for (let i = 0; i < 4; i++){ scrollTo(0, document.documentElement.scrollHeight); await new Promise(r => setTimeout(r, 120)); } });
const sheetBottom = p => p.evaluate(async () => { const s = document.querySelector(".back:not(.out) .sheet, .back:not(.out) [class*=sheet], .back:not(.out)"); if (!s) return;
  for (const e of [s, ...s.querySelectorAll("*")]) if (e.scrollHeight > e.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(e).overflowY)) e.scrollTop = e.scrollHeight; await new Promise(r => setTimeout(r, 200)); });
const SKIP_ACT = /logout|signout|delete|delacct|acctdel|reset|rebuild|rmplan|unlink|disconnect|garmindis|stravadis|ouradis|whoopdis|sample|install|gtstart|share|export|copy|cal(dl|sub|add)|hautoopen|ext|upgrade|buy|restore|report|tfa|2fa|fphoto|fcam|barcode|scan|photo|camera|healthconn|hkconn|pushon|notifon|exit|leave/i;

async function crawl(browser, theme, mode){
  const me = member(); if (process.env.OPEN) me.features = {...(me.features || {}), ask: true, ...Object.fromEntries(fs.readFileSync(path.join(root, "api/wrangler.toml"), "utf8").match(/BUILD13_OPEN = "([^"]*)"/)[1].split(",").map(k => [k, true]))}, me.ai = {on: true, asked: true, needs: false, available: true};   // OPEN=1: everything members really have on
  const tag = mode + "-" + theme + (W !== 393 ? "-" + W : "") + (UNITS === "metric" ? "-metric" : "");
  const {ctx, p, errs} = await openApp(browser, {theme, native: mode === "ios", me});
  if (UNITS === "metric") await p.evaluate(() => { window.__metric = 1; });
  const found = [], shots = [];
  const record = async (where, checks, file) => { for (const c of checks) found.push({where, ...c, theme, mode, w: W, shot: file}); };
  const shotPage = async name => { const f = path.join(OUT, tag, name + ".png"); fs.mkdirSync(path.dirname(f), {recursive: true});
    await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(200); await p.screenshot({path: f, fullPage: true}); shots.push(f); return f; };
  const errMark = () => errs.length;
  let visit = async (name, open) => {
    const e0 = errMark();
    try { await open(); } catch(e){ found.push({where: name, k: "open", m: "could not open: " + e.message.slice(0, 120), theme, mode, w: W}); return; }
    await p.waitForTimeout(650); await scrollBottom(p);
    const checks = await p.evaluate(pageChecks, null); const f = await shotPage(name); await record(name, checks, f);
    for (const e of errs.slice(e0)) found.push({where: name, k: "error", m: e, theme, mode, w: W});
    if (SWEEP) await sweep(name, open);
  };
  const state = () => p.evaluate(() => { const b = document.querySelector(".back:not(.out)"); return {scr: __t.scr, tab: __t.tab, sheet: !!b,
    html: (document.querySelector("#app") || document.body).innerHTML.length + ":" + (b ? b.innerHTML.length : 0) + ":" + ((document.querySelector(".toast") || {}).innerText || "")}; });
  const seenSheets = new Set();
  async function sweep(name, open){
    const btns = await p.evaluate(skip => [...document.querySelectorAll("#app [data-act], #app button")].filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !e.disabled && !e.closest("#tabbar, .hdr"); })
      .map((e, i) => ({i, act: e.dataset.act || "", txt: (e.innerText || e.getAttribute("aria-label") || "").trim().replace(/\s+/g, " ").slice(0, 50), href: e.getAttribute("href") || ""}))
      .filter(b => !new RegExp(skip, "i").test(b.act + " " + b.txt)), SKIP_ACT.source);
    const done = new Set();
    for (const b of btns.slice(0, 45)){
      const key = b.act + "|" + b.txt; if (done.has(key)) continue; done.add(key);
      const before = await state(), e0 = errMark(), r0 = 0;
      const ok = await p.evaluate(([i, act, txt]) => { const els = [...document.querySelectorAll("#app [data-act], #app button")].filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !e.disabled && !e.closest("#tabbar, .hdr"); });
        const e = els.find(x => (x.dataset.act || "") === act && (x.innerText || x.getAttribute("aria-label") || "").trim().replace(/\s+/g, " ").slice(0, 50) === txt); if (!e) return false; e.scrollIntoView({block: "center"}); e.dispatchEvent(new MouseEvent("click", {bubbles: true, cancelable: true})); return true; }, [b.i, b.act, b.txt]);
      if (!ok) continue;
      await p.waitForTimeout(450);
      const after = await state();
      for (const e of errs.slice(e0)) found.push({where: name + " > tap \"" + (b.txt || b.act) + "\"", k: "error", m: e, theme, mode, w: W});
      if (!b.href && before.scr === after.scr && before.tab === after.tab && before.sheet === after.sheet && before.html === after.html)
        found.push({where: name, k: "dead", m: "tap changed nothing on screen: [data-act=\"" + b.act + "\"] \"" + b.txt + "\"", theme, mode, w: W});
      if (after.sheet && !before.sheet){
        const sk = name + ":" + b.act + ":" + b.txt;
        if (!seenSheets.has(b.act + ":" + b.txt)){ seenSheets.add(b.act + ":" + b.txt);
          const f = path.join(OUT, tag, "sheet-" + (name + "-" + (b.act || "btn") + "-" + b.txt).replace(/[^a-z0-9]+/gi, "-").slice(0, 70) + ".png");
          await p.waitForTimeout(350); await p.screenshot({path: f}); await sheetBottom(p);
          const c = await p.evaluate(pageChecks, ".back:not(.out)"); await p.screenshot({path: f.replace(".png", "-end.png")});
          for (const x of c) found.push({where: "sheet from " + name + " > \"" + (b.txt || b.act) + "\"", ...x, theme, mode, w: W, shot: f.replace(".png", "-end.png")}); }
      }
      // back to where we were
      if (after.sheet || after.scr !== before.scr || after.tab !== before.tab || before.html !== after.html){
        await p.evaluate(() => { try { __t.close(); } catch(e){} }); await p.waitForTimeout(300);
        try { await open(); } catch(e){} await p.waitForTimeout(350);
      }
    }
  }
  const tabGo = t => async () => { await p.evaluate(t => { try { __t.close(); } catch(e){} __t.scr = null; __t.setTab(t); }, t); };
  const scrGo = s => async () => { await p.evaluate(s => { try { __t.close(); } catch(e){} __t.scr = s; __t.render(); scrollTo(0, 0); }, s); };
  const FOCUS = process.env.FOCUS ? new RegExp(process.env.FOCUS) : null; const visit0 = visit; visit = async (n, o) => { if (!FOCUS || FOCUS.test(n)) await visit0(n, o); };
  for (const t of ["today", "plan", "food", "training", "activities", "more"]) await visit("tab-" + t, tabGo(t));
  const screens = await p.evaluate(() => Object.keys(__t.SCR_T));
  for (const s of screens) await visit("scr-" + s, scrGo(s));
  // activity detail (first workout in the list)
  await visit("activity-detail", async () => { await tabGo("activities")(); await p.evaluate(() => { const e = document.querySelector('#app [data-act="actopen"], #app [data-act="act"], #app .act-row, #app [data-id]'); if (e) e.click(); }); });
  await ctx.close();
  return {found, shots, errs};
}

if (process.argv[1] && process.argv[1].replace(/\\/g, "/").endsWith("tools/build11_audit_shots.mjs")){
  const browser = await ENGINE.launch(), all = [];
  for (const mode of MODES) for (const theme of THEMES){ const t0 = Date.now(); const r = await crawl(browser, theme, mode); all.push(...r.found);
    console.log(mode + "/" + theme + ": " + r.found.length + " notes, " + r.shots.length + " pictures, " + Math.round((Date.now() - t0) / 1000) + "s"); }
  await browser.close(); srv.close();
  const f = path.join(OUT, "findings" + (process.env.ROOTFS ? "-text" + process.env.ROOTFS : "") + (W !== 393 ? "-" + W : "") + (UNITS === "metric" ? "-metric" : "") + ".json"); fs.writeFileSync(f, JSON.stringify(all, null, 1));
  console.log("wrote " + f + " (" + all.length + " notes)");
} else srv.unref();
export {ORIGIN, srv, pageChecks as checks};
