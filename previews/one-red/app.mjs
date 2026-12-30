// PREVIEW ONLY, never merged: pictures for "one red everywhere". A copy of tests/readability.mjs (made-up member, no live data) that adds one CSS file per version.
// Readability on every screen (Boss, Dec 21, 2026: one readability pass over the whole app). Opens every tab, every screen the app
// names, the main sheets, log in, sign-up and the setup questions with a made-up member on a fixed day (API mocked, nothing leaves
// this machine) and measures every piece of text as it is drawn, in dark and light:
//   contrast  WCAG AA: 4.5:1 for normal text, 3:1 for large text (24px, or 18.66px bold), with see-through layers and faded
//             parents worked out. Switched-off buttons are exempt, as in WCAG. White on brand red (Boss, Dec 21: it stays) is
//             3.24:1, so it passes only as large bold text, like everything else.
//   small     nothing under 11px as drawn (chart text shrinks with its chart); a sentence (60+ characters) is at least 12px
//   big       at 1.75x, the largest size the iPhone app grows text to (MilesetViewController.maxTextScale): no sideways scroll,
//             no text off the screen, cut off by its box, or drawn over other text
// Run: node tests/readability.mjs    ONLY=contrast|small|big  THEME=dark|light  W=320,393  SCREENS=today,settings  SHOTS=<dir>  VERBOSE=1
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import {fileURLToPath} from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(process.env.ROOT || path.join(here, "..", ".."));
const env = (k, d) => (process.env[k] || d).split(",").filter(Boolean), ONLY = env("ONLY", "contrast,small,big"), THEMES = env("THEME", "dark,light"), WIDTHS = env("W", "320,393").map(Number), WANT = env("SCREENS", "");
const VER = process.env.VER || "before"; import {app as recolor} from "./versions.mjs";
const SHOTS = process.env.SHOTS || "", VERBOSE = !!process.env.VERBOSE;
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json", ".woff2": "font/woff2"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  const f = path.join(root, p); if (!f.startsWith(root)){ r.writeHead(404); r.end(); return; }
  fs.readFile(f, (e, b) => { if (e){ r.writeHead(404); r.end(); return; }
    if (p === "/index.html") b = Buffer.from(String(b).replace("function go(s){", "window.__go = s => go(s); window.__ev = c => eval(c);\nfunction go(s){")); if (p === "/index.html") b = Buffer.from(recolor(String(b), VER));   // test only: open a screen by name
    r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); });
await new Promise(r => srv.listen(0, "127.0.0.1", r)); const ORIGIN = "http://127.0.0.1:" + srv.address().port;
const FONT_CSS = fs.readFileSync(path.join(root, "ios", "fonts", "fonts.css"), "utf8").replace(/url\(fonts\//g, "url(" + ORIGIN + "/ios/fonts/") +
  // the app's body text is the phone's own font (SF Pro), which no test machine has: Inter, a hair wider, stands in for it from a file, so
  // every machine measures the same (GitHub's fell back to DejaVu Sans, far wider than any phone's font)
  '@font-face{font-family:"Phone font";font-weight:100 900;src:url(data:font/woff2;base64,' + fs.readFileSync(path.join(root, "tests", "fixtures", "inter-latin.woff2")).toString("base64") + ') format("woff2")}:root{--f-body:"Phone font",sans-serif!important}';
const html = fs.readFileSync(path.join(root, "index.html"), "utf8"), IDS = [...html.match(/const SCR_T\s*=\s*\{([\s\S]*?)\};/)[1].matchAll(/(?:^|[,\s])"?([a-z][a-z0-9-]*)"?\s*:\s*"[^"]*"/g)].map(x => x[1]);

// a made-up member with 8 weeks of training, 15 nights from a watch, food and weigh-ins, so the charts and stats are filled in
const NOW = "2026-12-10T14:00:00Z", today = "2026-12-10";
const add = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const HALF = {name: "Alex", goal: "half", raceDate: add(today, 84), goalSec: 6300, weekly: 28, longest: 9, prDist: "10k", prSec: 2880, days: [0, 1, 3, 5, 6], longDay: 6, lifts: 2, liftDays: [1, 4], liftExp: "Some", ownWeek: 1, weight: 168, goalWeight: 160, heightIn: 69, age: 31, sex: "f", start: add(today, -17), built: add(today, -17), pv: 3, peak: 40};
const ACTS = []; for (let w = 0, n = 0; w < 9; w++) for (const [o, type, mi, min] of [[0, "run", 5, 48], [1, "lift", 0, 45], [2, "run", 6, 43], [4, "bike", 14, 55], [5, "run", 9, 88]]){ const d = add(today, -57 + w * 7 + o); if (d <= today) ACTS.push({id: "a" + ++n, source: "garmin", date: d, type, name: {run: "Morning run", lift: "Upper body strength", bike: "Evening ride"}[type], mi, minutes: min, avg_hr: 146, cal: 480, elev_ft: 210}); }
const NIGHTS = Array.from({length: 15}, (_, i) => ({date: add(today, i - 14), source: "garmin", sleep_h: i % 5 ? 7.4 : 6.2, sleep_score: 81, hrv: 54 + (i * 7) % 11, rhr: 50 + (i * 5) % 6, steps: 7000 + i * 240, active_cal: 420, bb: 72, stress: 28, deep_min: 80, rem_min: 95, light_min: 265, awake_min: 20}));
const eat = (n, meal, name, cal, protein, carbs, fat) => ({id: "f" + n + name, date: add(today, -n), meal, name, cal, protein, carbs, fat});
const FOOD = [0, 1, 2, 3, 4, 5].flatMap(n => [eat(n, "Breakfast", "Eggs and toast", 420, 27, 32, 20), eat(n, "Lunch", "Chicken burrito bowl", 640, 42, 68, 19)]);
const USER = {id: "u1", name: "Alex Runner", email: "fit@example.com", terms_at: "2026-11-01T10:00:00Z", created: add(today, -60)};
const ME = {user: USER, profile: HALF, activities: ACTS, done: [], features: {ready2: true, ask: true, raceplan: true, effort: true}, health: NIGHTS, food: FOOD, weights: [0, 7, 14, 21, 28].map(n => ({date: add(today, -n), lb: 168 + n / 7})), checkins: [], coach: true, ai: {on: true, asked: true, needs: false, available: true},
  lifts: [28, 21, 14, 7, 1].map(n => ({date: add(today, -n), ex: "Back squat", weight: 130 - n, reps: 8, sets: 3})), garmin: {available: true, connected: true, last_push: NOW}, strava: {available: true, connected: false}, push: {key: "x", devices: 0}, settings: {tz: "America/New_York", run_time: "07:00", morning: "07:00", bedtime: "21:30"}};
// a brand-new member with nothing logged: the empty screens
const NEW = {...ME, activities: [], health: [], food: [], weights: [], lifts: [], profile: {...HALF, start: today, built: today}, garmin: {available: true, connected: false}, ai: {on: false, asked: false, needs: true, available: true}};

// runs in the page
function audit({big}){
  const cv = document.createElement("canvas"); cv.width = cv.height = 1; const cx = cv.getContext("2d", {willReadFrequently: true}), memo = {};
  const rgba = c => memo[c] || (memo[c] = (() => { let m = /^rgba?\(([\d.]+), ([\d.]+), ([\d.]+)(?:, ([\d.]+))?\)$/.exec(c); if (m) return [+m[1], +m[2], +m[3], m[4] == null ? 1 : +m[4]];
    m = /^color\(srgb ([\d.e-]+) ([\d.e-]+) ([\d.e-]+)(?: \/ ([\d.e-]+))?\)$/.exec(c); if (m) return [m[1] * 255, m[2] * 255, m[3] * 255, m[4] == null ? 1 : +m[4]];
    cx.clearRect(0, 0, 1, 1); cx.fillStyle = "#000"; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; })());
  const over = (f, b, a = f[3]) => [0, 1, 2].map(i => f[i] * a + b[i] * (1 - a)).concat(1);
  const lum = c => { const f = v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }; return .2126 * f(c[0]) + .7152 * f(c[1]) + .0722 * f(c[2]); };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
  const hex = c => "#" + c.slice(0, 3).map(v => Math.round(v).toString(16).padStart(2, "0")).join("").toUpperCase();
  const name = e => e.tagName.toLowerCase() + (typeof e.className === "string" ? e.className : e.className && e.className.baseVal || "").trim().split(/\s+/).filter(Boolean).slice(0, 3).map(c => "." + c).join("");
  const at = e => { const a = []; for (let x = e; x && x !== document.body && a.length < 3; x = x.parentElement) a.unshift(name(x)); return a.join(" > "); };
  const page = rgba(getComputedStyle(document.body).backgroundColor), out = [], drawn = [], vw = document.documentElement.clientWidth;
  // every colour that can be behind e: a gradient counts at each of its stops; null when it's a photo or a map
  const behind = e => { const chain = []; for (let x = e; x && x !== document.documentElement; x = x.parentElement) chain.unshift(x);
    let bgs = [page];
    for (const x of chain){ const s = getComputedStyle(x), im = s.backgroundImage, o = +s.opacity; let next = bgs;
      const c = rgba(s.backgroundColor); if (c[3] > 0) next = next.map(b => over(c, b));
      if (/url\(/.test(im) && c[3] < 1 && !/data:image\/svg/.test(im)) return null;
      if (/gradient/.test(im) && s.backgroundSize === "auto" && s.webkitBackgroundClip !== "text"){ const st = im.match(/rgba?\([^)]*\)|color\([^)]*\)/g) || []; if (st.length) next = [...st.map(rgba).slice(0, 1), ...st.map(rgba).slice(-1)].flatMap(c => next.map(b => over(c, b))); }
      if (s.position === "fixed" && (s.backdropFilter || "none") !== "none") next = next.slice();
      bgs = next.slice(0, 6); }
    return bgs; };
  const sheet = [...document.querySelectorAll(".back:not(.out)")].pop(), scope = sheet ? [sheet] : [document.getElementById("app"), document.getElementById("tabbar"), ...document.querySelectorAll(".top, .askbar")].filter(Boolean);
  const seenN = new Set();
  for (const s of scope){ const w = document.createTreeWalker(s, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()){
      const t = n.textContent.replace(/\s+/g, " ").trim(), e = n.parentElement; if (!t || seenN.has(n) || /^(SCRIPT|STYLE|OPTION|TITLE)$/i.test(e.tagName)) continue; seenN.add(n);
      if (e.closest('[hidden], .vh, .sr, .sr-only, #swipe-under, .toast:not(.on)') || e.closest("details:not([open])") && !e.closest("summary")) continue;
      const cs = getComputedStyle(e); if (cs.visibility === "hidden") continue;
      const rg = document.createRange(); rg.selectNodeContents(n); const rs = [...rg.getClientRects()].filter(r => r.width > 1 && r.height > 1); if (!rs.length) continue;
      const r = rg.getBoundingClientRect(); let op = 1, clip = null, fixed = false, side = false;
      for (let x = e; x && x !== document.body; x = x.parentElement){ const k = getComputedStyle(x); op *= +k.opacity; if (k.position === "fixed" || k.position === "sticky") fixed = true; if (x !== e || k.display !== "inline"){ if (!side && /auto|scroll/.test(k.overflowX) && x.scrollWidth > x.clientWidth + 1) side = true; if (!clip && !side && (k.overflowX !== "visible" || k.overflowY !== "visible") && !(x instanceof SVGElement)) clip = x; } }
      if (op < .06) continue;
      if (clip){ const q = clip.getBoundingClientRect(); if (r.right <= q.left + 1 || r.left >= q.right - 1 || r.bottom <= q.top + 1 || r.top >= q.bottom - 1) continue; }
      { let gone = false; for (let x = e.parentElement; x && x !== document.body; x = x.parentElement){ if (getComputedStyle(x).overflowX === "visible") continue; const q = x.getBoundingClientRect(); if (r.right <= q.left + 1 || r.left >= q.right - 1){ gone = true; break; } } if (gone) continue; }   // another month of the calendar, swiped out of view
      if (side && (r.right <= 0 || r.left >= vw)) continue;
      const svg = e instanceof SVGElement, m = svg && e.getScreenCTM(), size = parseFloat(cs.fontSize) * (m ? Math.hypot(m.a, m.b) : 1), wt = +cs.fontWeight;
      const off = e.closest(":disabled, [aria-disabled=true]");
      const row = (kind, what, k) => out.push({kind, what, at: at(e), text: t.slice(0, 46), k: kind + "|" + (k || "") + at(e)});
      if (!big){
        const bgs = off || cs.webkitTextFillColor === "rgba(0, 0, 0, 0)" ? null : behind(svg ? e.ownerSVGElement.parentElement : e);
        if (bgs){ const col = rgba(svg ? cs.fill : cs.webkitTextFillColor || cs.color), large = size >= 23.9 || size >= 18.6 && wt >= 700;
          // a faded parent fades the words and their own box alike; judged against what's behind the faded part
          if (svg) for (const q of e.ownerSVGElement.querySelectorAll("rect, circle")){ const z = q.getBoundingClientRect(); if (q.compareDocumentPosition(e) & 4 && z.left <= r.left && z.right >= r.right && z.top <= r.top + 3 && z.bottom >= r.bottom - 3){ const f = getComputedStyle(q), c = rgba(f.fill === "none" ? "rgba(0,0,0,0)" : f.fill); if (c[3]) for (let i = 0; i < bgs.length; i++) bgs[i] = over(c, bgs[i], c[3] * f.opacity * f.fillOpacity); } }   // a label on its own pill inside a chart
          const worst = bgs.map(b => { const f = over(col, b, col[3] * op); return [ratio(f, b), f, b]; }).sort((a, b) => a[0] - b[0])[0], [v, f, b] = worst;
          const need = large ? 3 : 4.5;
          if (v < need - .005) row("contrast", v.toFixed(2) + ":1 needs " + need + " (" + hex(col) + (op < 1 ? " at " + op.toFixed(2) : "") + " on " + hex(b) + ", " + size.toFixed(0) + "px)"); }
        if (size < 10.95) row("small", size.toFixed(1) + "px"); else if (t.length >= 60 && size < 11.95) row("small", "a sentence at " + size.toFixed(1) + "px");
      } else {
        if (!side && rs.some(q => q.right > vw + 1.5 || q.left < -1.5)) row("big", "off the screen (" + Math.round(r.left) + " to " + Math.round(r.right) + " of " + vw + ")");
        if (clip && !svg){ const q = clip.getBoundingClientRect(), k = getComputedStyle(clip), hy = /hidden|clip/.test(k.overflowY), hx = /hidden|clip/.test(k.overflowX), lh = r.height / rs.length;
          const ell = [e, clip].find(x => getComputedStyle(x).textOverflow === "ellipsis" && x.scrollWidth > x.clientWidth + 2);
          if (e.closest('.cls')) {} /* the month calendar's tiny day chips: two lines at most in a seventh of the screen; the day opens in full with a tap */ else if (ell) row("big", "cut short with …"); else if (hx && rs.some(z => z.right > q.right + 2 && z.left < q.right - 2 || z.left < q.left - 2 && z.right > q.left + 2)) row("big", "cut off at the side");
          else if (hy && rs.some(z => z.bottom > q.bottom + lh * .3 && z.top < q.bottom - 2)) row("big", "cut off at the bottom"); }
        if (!svg && !fixed) rs.forEach(q => { if (clip){ const c = clip.getBoundingClientRect(); if (q.top >= c.bottom - 3 || q.bottom <= c.top + 3) return; q = {left: Math.max(q.left, c.left), right: Math.min(q.right, c.right), top: Math.max(q.top, c.top), bottom: Math.min(q.bottom, c.bottom), height: q.height}; } drawn.push({e, q, t, at: at(e)}); });
      }
    } }
  if (big){ if (document.documentElement.scrollWidth > vw + 1) out.push({kind: "big", what: "the page scrolls sideways (" + document.documentElement.scrollWidth + " of " + vw + ")", at: "page", text: "", k: "big|page"});
    for (let i = 0; i < drawn.length; i++) for (let j = i + 1; j < drawn.length; j++){ const a = drawn[i], b = drawn[j]; if (a.e === b.e || a.e.contains(b.e) || b.e.contains(a.e)) continue;
      const ox = Math.min(a.q.right, b.q.right) - Math.max(a.q.left, b.q.left), oy = Math.min(a.q.bottom, b.q.bottom) - Math.max(a.q.top, b.q.top);
      if (ox > 3 && oy > Math.min(a.q.height, b.q.height) * .45) out.push({kind: "big", what: "drawn over \"" + b.t.slice(0, 30) + "\"", at: a.at, text: a.t.slice(0, 40), k: "over|" + a.at + b.at}); } }
  return out;
}

const b = await chromium.launch(), hits = new Map(), counts = {screens: 0}, missed = new Set(), errs = new Set();
async function look(p, cfg, name){
  if (WANT.length && !WANT.some(w => name === w || name.startsWith(w + "/"))) return;
  await p.evaluate(() => Promise.race([Promise.all(document.getAnimations().filter(a => a.effect && a.effect.getComputedTiming().iterations !== Infinity).map(a => a.finished.catch(() => {}))), new Promise(r => setTimeout(r, 1500))])); await p.waitForTimeout(120);
  const found = (await p.evaluate(audit, {big: cfg.scale > 1})).filter(f => ONLY.includes(f.kind)); counts.screens++;
  const tag = cfg.theme + (cfg.scale > 1 ? "/" + cfg.w : "");
  for (const f of found){ const k = cfg.theme + (cfg.scale > 1 ? "big" : "") + "|" + f.k; const key = f.kind === "big" ? f.k + f.what.replace(/\d+/g, "") : k; if (!hits.has(key)) hits.set(key, {...f, where: new Set()}); hits.get(key).where.add(tag + "/" + name); }
  if (SHOTS){ const dir = path.join(SHOTS, cfg.theme + "-" + cfg.w + (cfg.scale > 1 ? "-largest" : "")); fs.mkdirSync(dir, {recursive: true}); await p.screenshot({path: path.join(dir, name.replace(/[^a-z0-9-]+/gi, "_") + ".png"), fullPage: !(await p.$(".back:not(.out)"))}).catch(() => {}); }
}
async function open(cfg, me, url = "/"){
  const ctx = await b.newContext({viewport: {width: cfg.w, height: cfg.w < 340 ? 568 : 852}, isMobile: true, hasTouch: true, deviceScaleFactor: +(process.env.DPR || 1), timezoneId: "America/New_York", locale: "en-US", serviceWorkers: "block"});
  await ctx.clock.setFixedTime(new Date(NOW));
  await ctx.addInitScript(([theme, scale, inn]) => { localStorage.setItem("hy-theme", theme); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-ftour", "1"); if (inn) localStorage.setItem("hp-token", "test");
    const set = () => { if (document.documentElement) document.documentElement.style.fontSize = 16 * scale + "px"; }; if (scale > 1){ set(); document.addEventListener("DOMContentLoaded", set); } }, [cfg.theme, cfg.scale, !!me]);   // what the iPhone app does for Larger Text
  await ctx.route("**/*", r => { const u = new URL(r.request().url()); if (u.origin === ORIGIN) return r.continue(); if (u.hostname === "fonts.googleapis.com") return r.fulfill({contentType: "text/css", body: FONT_CSS});
    if (u.pathname === "/api/me") return me ? r.fulfill({json: me}) : r.fulfill({status: 401, json: {error: "auth"}}); if (u.pathname === "/api/founding") return r.fulfill({json: {left: 37, max: 100, ends: "2027-01-01", members: 63}});
    if (/workers\.dev$/.test(u.hostname) || u.hostname.startsWith("api.")) return r.fulfill({json: {ok: true, items: [], list: []}}); return r.abort(); });
  const p = await ctx.newPage(); p.on("pageerror", e => errs.add(e.message)); await p.goto(ORIGIN + url); await p.waitForTimeout(1500); await p.evaluate(() => document.fonts.ready);
  if (!await p.evaluate(() => [...document.fonts].some(f => /Phone font/.test(f.family) && f.status === "loaded"))) throw new Error("the stand-in phone font did not load"); return {p, ctx};
}
const click = (p, sel) => p.evaluate(sel => { const e = [...document.querySelectorAll(sel)].find(x => x.getClientRects().length) || document.querySelector(sel); if (!e) return false; e.click(); return true; }, sel);
const SHEETS = [["profile", "today", '[data-act="profile"]'], ["food-add", "food", '[data-act="faddopen"]'], ["rings", "today", "openRings()"], ["move", "plan", "openMove(plan.weeks.flatMap(w => w.days).find(d => d.date > TODAY && d.sessions.length).date)"], ["day", "plan", "openDayHold(TODAY)"], ["time-off", "plan", "openPause()"], ["change-workout", "plan", "openChange((() => { const w = plan.weeks.flatMap(w => w.days).find(d => d.date >= TODAY && d.sessions.length); return w.date + '|0'; })())"],
  ["watch", "plan", "openSendWatch()"], ["race-search", "today", "openRaceSearch()"], ["install", "today", "openInstall()"], ["paywall", "today", "openPaywall('plan')"], ["delete", "today", "openDeleteSheet()"], ["height", "today", "openHeightPicker()"], ["terms", "today", "openDoc('terms')"], ["coach", "today", '#askbar']];
async function walk(cfg){
  const {p, ctx} = await open(cfg, ME);
  const home = async tab => { await p.evaluate(() => document.querySelectorAll(".back").forEach(x => x.remove())); await p.evaluate(() => { try { closeMenu(); } catch(e){} }); await click(p, '#tabbar [data-tab="' + tab + '"]'); await p.waitForTimeout(260); };
  for (const tab of await p.locator("#tabbar [data-tab]").evaluateAll(xs => xs.map(x => x.dataset.tab))){ await home(tab); await look(p, cfg, tab);
    const subs = await p.evaluate(() => [...document.querySelectorAll("#app [role=tab][data-tab2], #app .seg button")].map(x => x.dataset.tab2).filter(Boolean));
    for (const s of new Set(subs)){ if (await click(p, '#app [data-tab2="' + s + '"]')){ await p.waitForTimeout(300); await look(p, cfg, tab + "/" + s);
      for (const k of await p.evaluate(() => [...document.querySelectorAll('[data-act="recm"]')].map(x => x.dataset.k))){ await click(p, '[data-act="recm"][data-k="' + k + '"]'); await p.waitForTimeout(150); await look(p, cfg, tab + "/" + s + "/" + k); } } } }
  await home("activities"); if (await click(p, '#app [data-act="actopen"], #app [data-act="act"], #app .actc')){ await p.waitForTimeout(400); await look(p, cfg, "activity"); }
  for (const id of IDS){ await home("today"); await p.evaluate(id => window.__go(id), id); await p.waitForTimeout(260); if (!await p.locator("#app .scrbar h1").count()){ missed.add(id); continue; } await look(p, cfg, id); }
  for (const [nm, tab, how] of SHEETS){ await home(tab); if (/\)$/.test(how) && !/^[.\[]/.test(how)) await p.evaluate(f => { try { window.__ev(f); } catch(e){ console.log(e.message); } }, how); else await click(p, how); await p.waitForTimeout(420); if (!await p.$(".back:not(.out)")){ missed.add("sheet " + nm); continue; } await look(p, cfg, "sheet/" + nm); }
  await ctx.close();
}
async function fresh(cfg){   // nothing logged yet, signed out, and the setup questions
  { const {p, ctx} = await open(cfg, NEW); for (const tab of ["today", "plan", "food", "activities", "training"]){ await click(p, '#tabbar [data-tab="' + tab + '"]'); await p.waitForTimeout(300); await look(p, cfg, "new/" + tab); }
    for (const id of ["weight", "workouts", "myw", "recap", "t-races", "p-load", "p-fit", "crews"]){ await p.evaluate(id => window.__go(id), id); await p.waitForTimeout(260); await look(p, cfg, "new/" + id); } await ctx.close(); }
  { const {p, ctx} = await open(cfg, null); await look(p, cfg, "welcome"); for (const v of ["login", "signup", "forgot"]){ if (await p.evaluate(v => { try { window.__ev("authv.view = '" + v + "'; render()"); return true; } catch(e){ return false; } }, v)){ await p.waitForTimeout(250); await look(p, cfg, "auth/" + v); } } await ctx.close(); }
  for (const goal of ["half", "hyrox", "everyday"]){ const {p, ctx} = await open(cfg, {...NEW, profile: null}); await click(p, 'label.opt:has(input[name="goal"][value="' + goal + '"])'); await p.waitForTimeout(200); await look(p, cfg, "setup/" + goal + "-1");
    for (let i = 2; i <= 14; i++){ for (const [id, v] of [["s-date", add(today, 84)], ["s-weekly", "20"], ["s-long", "7"], ["s-ft", "5"], ["s-in", "9"], ["s-age", "31"], ["s-w", "168"], ["s-gw", "158"]]) if (await p.$("#" + id) && !(await p.inputValue("#" + id).catch(() => "x"))) await p.fill("#" + id, v).catch(() => {});
      if (!await click(p, '[data-act="next"]')) break; await p.waitForTimeout(380); await look(p, cfg, "setup/" + goal + "-" + i); } await ctx.close(); }
}

// the pictures' own made-up member: seven weeks of the plan done, today a tempo run
await import(path.join(root, "plan.js")); const HP = globalThis.HP, D = (d, n) => HP.addDays(d, n);
const PM = {name: "Alex", goal: "half", raceDate: D(today, 73), goalSec: 6300, weekly: 24, longest: 8, prDist: "10k", prSec: 2880, days: [1, 3, 5, 6], longDay: 6, lifts: 2, liftDays: [0, 4], liftExp: "Some", ownWeek: 1, weight: 168, goalWeight: 160, heightIn: 70, age: 29, sex: "m", start: "2026-10-19", built: "2026-10-19", pv: 6};
const DONE = []; let dn = 0;
for (const w of HP.buildPlan(PM, today).weeks) for (const d of w.days){ if (d.date >= today) continue; if (["2026-11-18", "2026-12-02"].includes(d.date)) DONE.push({id: "d" + ++dn, source: "garmin", date: d.date, type: "bike", name: "Evening ride", mi: 14.2, minutes: 52, avg_hr: 131, cal: 430, elev_ft: 310});
  d.sessions.forEach(s => { const k = ++dn; if (s.type === "lift") DONE.push({id: "d" + k, source: "garmin", date: d.date, type: "lift", name: s.title.replace(/ · .*body.*/, "") + " session", mi: 0, minutes: 41 + k % 9, avg_hr: 118, cal: 310}); else { const hard = s.type === "workout", mi = +(s.mi + (k % 4) * .1).toFixed(1); DONE.push({id: "d" + k, source: "garmin", date: d.date, type: "run", name: s.title.split(" · ")[0], mi, minutes: Math.round(mi * (hard ? 8.6 : 9.6) - (k % 5) * .6), avg_hr: hard ? 158 : 141 + k % 5, cal: Math.round(mi * 108), elev_ft: 120 + k * 7 % 160}); } }); }
const PME = {...ME, user: {...USER, name: "Alex Reed", created: "2026-10-19"}, profile: PM, activities: DONE, features: {...ME.features}};
const OUT = path.join(root, "shots", VER); fs.mkdirSync(OUT, {recursive: true});
const settle = async p => { await p.evaluate(() => Promise.race([Promise.all(document.getAnimations().filter(a => a.effect && a.effect.getComputedTiming().iterations !== Infinity).map(a => a.finished.catch(() => {}))), new Promise(r => setTimeout(r, 1500))])); await p.waitForTimeout(350); };
async function scenes(theme){
  const cfg = {theme, w: 393, scale: 1}, {p, ctx} = await open(cfg, PME);
  const snap = async n => { await settle(p); await p.screenshot({path: path.join(OUT, theme + "-" + n + ".png")}); };
  const home = async tab => { await p.evaluate(() => document.querySelectorAll(".back").forEach(x => x.remove())); await p.evaluate(() => { try { closeMenu(); } catch(e){} }); await click(p, '#tabbar [data-tab="' + tab + '"]'); await p.waitForTimeout(400); await p.evaluate(() => scrollTo(0, 0)); };
  const down = async y => { await p.evaluate(y => scrollTo(0, y), y); await p.waitForTimeout(200); };
  const acts = async n => { if (theme === "dark" && VER === "before") console.log(n, JSON.stringify(await p.evaluate(() => [...new Set([...document.querySelectorAll("#app [data-act]")].map(x => x.dataset.act + (x.dataset.scr ? ":" + x.dataset.scr : "") + (x.dataset.tab2 ? ":" + x.dataset.tab2 : "")))]))); };
  for (const t of ["today", "plan", "food", "training", "activities"]){ await home(t); await acts(t); await snap(t); for (const y of [700, 1400]){ await down(y); if (await p.evaluate(() => scrollY) > y - 500) await snap(t + "-" + y); } }
  for (const t of ["plan", "training"]){ await home(t); const subs = await p.evaluate(() => [...new Set([...document.querySelectorAll("#app [data-tab2]")].map(x => x.dataset.tab2))]); for (const s of subs){ await click(p, '#app [data-tab2="' + s + '"]'); await p.waitForTimeout(500); await down(0); await acts(t + "/" + s); await snap(t + "-" + s); await down(620); await snap(t + "-" + s + "-620"); } }
  await home("activities"); if (await click(p, '#app [data-act="actopen"], #app [data-act="act"], #app .actc')){ await p.waitForTimeout(500); await acts("activity"); await snap("activity"); await down(650); await snap("activity-650"); }
  for (const id of ["session", "cal", "pblock", "t-miles", "weight", "friends", "recap", "t-easy", "p-focus"]){ await home("today"); await p.evaluate(id => window.__go(id), id); await p.waitForTimeout(450); await down(0); if (id === "session") await acts("session"); await snap("scr-" + id); await down(620); if (await p.evaluate(() => scrollY) > 200) await snap("scr-" + id + "-620"); }
  for (const [n, how] of [["day", "openDayHold(TODAY)"], ["rings", "openRings()"], ["coach", null]]){ await home("today"); if (how) await p.evaluate(f => { try { window.__ev(f); } catch(e){ console.log(e.message); } }, how); else await click(p, "#askbar"); await p.waitForTimeout(500); await snap("sheet-" + n); }
  await ctx.close();
  { const {p, ctx} = await open(cfg, {...NEW, profile: null}); const sn = async n => { await settle(p); await p.screenshot({path: path.join(OUT, theme + "-" + n + ".png")}); }; await sn("setup-1"); await click(p, 'label.opt:has(input[name="goal"][value="half"])'); await p.waitForTimeout(250); await sn("setup-1b"); if (await p.$("#s-date")) await p.fill("#s-date", add(today, 84)).catch(() => {}); await click(p, '[data-act="next"]'); await p.waitForTimeout(450); await sn("setup-2"); await ctx.close(); }
  { const {p, ctx} = await open(cfg, null); await settle(p); await p.screenshot({path: path.join(OUT, theme + "-welcome.png")}); await ctx.close(); }
}
await Promise.all(THEMES.map(th => scenes(th).catch(e => { console.log("FAIL", th, e.message.split("\n")[0]); })));
await b.close(); srv.close(); for (const e of errs) console.log("page error: " + e);
