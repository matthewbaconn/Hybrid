// Layout check (Matthew, Dec 5: "In the planned section make it evenly spaced out and look good. Go throughout the app and make sure it is good").
// Opens every main screen with a fake member (no live data), on a phone (390 wide) and a desktop (1280 wide), in Dark and Light,
// and fails when something is laid out badly:
//   1. the page scrolls sideways, or something sticks out past the edge of the screen
//   2. two rows, buttons or cards sit on top of each other (a stray negative margin, like the Plan rows on Today before Dec 6)
//   3. text is cut off by the card it sits in
//   4. the last thing on a screen can't be scrolled clear of the coach bar and the tab bar
//   5. a tap target on a phone is smaller than 24 px tall
// Run: node tests/layout_check.mjs  (serves this folder itself; the design checks run it after the light mode test)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const T = {".html": "text/html", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const PORT = 8136;
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": T[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(PORT);
let bad = 0; const t = (ok, name, extra) => { console.log((ok ? "ok   " : "FAIL ") + name + (ok || !extra ? "" : "\n     " + extra)); if (!ok) bad++; };
const day = n => { const d = new Date(Date.now() + n * 864e5); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const profile = {name: "T", goal: "half", start: day(-9), raceDate: day(70), goalSec: 6240, weekly: 20, longest: 8, prDist: "10k", prSec: 2910, weight: 178, goalWeight: 172, lifts: 2, liftExp: "Some", days: [0, 1, 2, 3, 4, 5, 6], longDay: 6};
const health = [1, 2, 3, 4, 5, 0].map(i => ({date: day(-i), sleep_h: 7.6, sleep_score: 82, hrv: 58, rhr: 50, source: "garmin"}));
// a long Garmin-style name, so the This week tile shows how a real one wraps
const activities = [{id: "a1", date: day(-1), type: "lift", name: "Afternoon Weight Training", minutes: 52, source: "garmin"},
  {id: "a2", date: day(-2), type: "run", name: "Morning Run", mi: 5.1, minutes: 46, source: "garmin", avg_hr: 142}];
const ME = {user: {id: "u1", name: "Tess", email: "t@t.test", terms_at: "2026-11-01T00:00:00Z"}, profile, activities, done: [], health, weights: [{date: day(-1), lb: 177.6}],
  features: {ready2: true, refreward: true}, ai: {on: true, asked: true, needs: false, available: true}, coach: true,
  garmin: {available: true, connected: true, last_push: new Date().toISOString()}, strava: {available: true, connected: true, name: "Tess"}};
const VIEWS = {phone: {viewport: {width: 390, height: 844}, deviceScaleFactor: 1, isMobile: true, hasTouch: true}, desktop: {viewport: {width: 1280, height: 860}, deviceScaleFactor: 1}};
const b = await chromium.launch();
async function open(view, theme){
  const ctx = await b.newContext(VIEWS[view]), p = await ctx.newPage(), errs = [];
  p.on("pageerror", e => errs.push(e.message));
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => r.fulfill({json: new URL(r.request().url()).pathname === "/api/me" ? ME : {}}));
  await ctx.addInitScript(th => { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-ftour", "1"); if (th) localStorage.setItem("hy-theme", th); }, theme);
  await p.goto("http://localhost:" + PORT + "/index.html"); await p.waitForTimeout(2200);
  return {p, ctx, errs};
}
const TAB = (p, x) => p.evaluate(x => { const b = [...document.querySelectorAll("#tabbar button")].find(b => b.dataset.tab === x); if (b) b.click(); }, x);
const GO = (p, x) => p.evaluate(x => { const b = document.createElement("button"); b.dataset.act = "go"; b.dataset.scr = x; document.querySelector(".view").appendChild(b); b.click(); }, x);
const TAB2 = (p, x) => p.evaluate(x => { const b = document.querySelector('[data-tab2="' + x + '"]'); if (b) b.click(); }, x);
const SCREENS = [["Today", p => TAB(p, "today")], ["Plan", p => TAB(p, "plan")], ["Activities", p => TAB(p, "activities")], ["Progress", p => TAB(p, "training")],
  ["Recovery", async p => { await TAB(p, "training"); await p.waitForTimeout(300); await TAB2(p, "recovery"); }], ["More", p => TAB(p, "more")],
  ["Settings", p => GO(p, "settings")], ["Fuel", p => GO(p, "fuel")], ["Devices and apps", p => GO(p, "set-watch")], ["Workouts", p => GO(p, "workouts")],
  ["Weight", p => GO(p, "weight")], ["Paces", p => GO(p, "t-paces")], ["Miles", p => GO(p, "t-miles")], ["Recap", p => GO(p, "recap")]];

// everything the checks look at, measured in the page
const measure = p => p.evaluate(() => { const process_info = true;
  const W = innerWidth, H = innerHeight, out = {side: [], overlap: [], clip: [], small: [], room: null, scrollW: document.scrollingElement.scrollWidth};
  const vis = el => { const cs = getComputedStyle(el), r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && cs.display !== "none" && +cs.opacity > 0.05 && !el.closest(".vh, .sr-only, [aria-hidden=\"true\"], [hidden], .sheet, .back, .toast"); };
  const name = el => (el.tagName.toLowerCase() + (el.className && typeof el.className === "string" ? "." + el.className.trim().split(/\s+/).slice(0, 2).join(".") : "") + " \"" + (el.textContent || el.getAttribute("aria-label") || "").trim().replace(/\s+/g, " ").slice(0, 34) + "\"");
  const scroller = el => { for (let e = el.parentElement; e && e !== document.body; e = e.parentElement){ const ox = getComputedStyle(e).overflowX; if (ox === "auto" || ox === "scroll") return true; } return false; };
  const fixed = el => { for (let e = el; e && e !== document.body; e = e.parentElement){ const ps = getComputedStyle(e).position; if (ps === "fixed" || ps === "sticky") return true; } return false; };
  const all = [...document.querySelectorAll("#app *")].filter(vis);
  // 1. sticks out sideways
  for (const el of all){ const r = el.getBoundingClientRect(); if ((r.right > W + 1 || r.left < -1) && !scroller(el) && !fixed(el)) out.side.push(name(el) + " " + Math.round(r.left) + ".." + Math.round(r.right)); }
  // 2. siblings on top of each other (rows, buttons, cards and sections in normal flow)
  const BOX = /^(BUTTON|SECTION|A|LABEL|LI|ARTICLE)$/;
  for (const par of new Set(all.map(e => e.parentElement))){
    if (!par) continue;
    const kids = [...par.children].filter(k => vis(k) && (BOX.test(k.tagName) || /\b(dr|card|dtile|srow|row|tile)\b/.test(k.className)) && !/absolute|fixed|sticky/.test(getComputedStyle(k).position));
    for (let i = 0; i < kids.length; i++) for (let j = i + 1; j < kids.length; j++){
      const a = kids[i].getBoundingClientRect(), c = kids[j].getBoundingClientRect();
      const ox = Math.min(a.right, c.right) - Math.max(a.left, c.left), oy = Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top);
      if (ox > 2 && oy > 2) out.overlap.push(name(kids[i]) + " and " + name(kids[j]) + " overlap " + Math.round(oy) + "px");
    }
  }
  // 3. text cut off by its card (a card that hides its overflow)
  for (const el of all){
    if (![...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) continue;
    const r = el.getBoundingClientRect();
    for (let e = el.parentElement; e && e.id !== "app"; e = e.parentElement){
      const cs = getComputedStyle(e); if (cs.overflow === "visible" && cs.overflowY === "visible") continue;
      if (/auto|scroll/.test(cs.overflowY + cs.overflowX)) break;
      const q = e.getBoundingClientRect();
      if (r.bottom > q.bottom + 1.5 || r.top < q.top - 1.5 || ((r.right > q.right + 1.5 || r.left < q.left - 1.5) && getComputedStyle(el).textOverflow !== "ellipsis")) out.clip.push(name(el) + " cut off by " + name(e) + (process_info ? " [text " + [r.left, r.top, r.right, r.bottom].map(Math.round) + " box " + [q.left, q.top, q.right, q.bottom].map(Math.round) + " " + cs.overflowX + "/" + cs.overflowY + " " + cs.contain + "]" : ""));
      break;
    }
  }
  // 5. tap targets on a phone
  if (W < 500) for (const el of all){ if (!el.matches("button, [role=button], a[href], [data-act]") || el.closest("p, .sub, .dsub, .lede")) continue; const r = el.getBoundingClientRect(); if (r.height < 24 && r.width < 200) out.small.push(name(el) + " " + Math.round(r.height) + "px"); }
  // 4. room at the end: the last thing in the view clears the coach bar and the tab bar when scrolled to the bottom
  const bars = ["#tabbar", ".askbar"].map(s => document.querySelector(s)).filter(e => e && vis(e)).map(e => e.getBoundingClientRect().top);
  const items = all.filter(e => !fixed(e) && e.closest(".view") && (e.children.length === 0 || /^(BUTTON|P|H\d)$/.test(e.tagName)));
  if (bars.length && items.length){ const lastBottom = Math.max(...items.map(e => e.getBoundingClientRect().bottom)); out.room = {lastBottom: Math.round(lastBottom), barTop: Math.round(Math.min(...bars)), atEnd: Math.abs(scrollY + H - document.scrollingElement.scrollHeight) < 4}; }
  return out;
});
const uniq = a => [...new Set(a)];
for (const view of ["phone", "desktop"]) for (const theme of [null, "light"]){
  const tag = (theme ? "Light" : "Dark") + ", " + view;
  const S = await open(view, theme);
  for (const [nm, go] of SCREENS){
    await go(S.p); await S.p.waitForTimeout(700); await S.p.evaluate(() => scrollTo(0, 0)); await S.p.waitForTimeout(150);
    const m = await measure(S.p);
    if (process.env.LAYOUT_INFO !== "0" && view === "phone" && !theme) console.log("INFO " + nm + "\n" + await S.p.evaluate(() => { const v = document.querySelector(".view"); if (!v) return "no view"; const lines = []; let prev = null;
      const nm = e => e.tagName.toLowerCase() + "." + String(e.className || "").trim().split(/\s+/).join(".") + " \"" + (e.textContent || "").trim().replace(/\s+/g, " ").slice(0, 40) + "\"";
      for (const c of v.children){ const r = c.getBoundingClientRect(); if (!r.height) continue; lines.push("  " + (prev ? "gap " + Math.round(r.top - prev.bottom) + " " : "") + "[" + Math.round(r.left) + "," + Math.round(r.top + scrollY) + " " + Math.round(r.width) + "x" + Math.round(r.height) + "] " + nm(c)); prev = r;
        for (const d of c.children){ const q = d.getBoundingClientRect(); if (!q.height) continue; const cs = getComputedStyle(d); lines.push("      [" + Math.round(q.left - r.left) + "," + Math.round(q.top - r.top) + " " + Math.round(q.width) + "x" + Math.round(q.height) + " pad " + cs.padding + " r" + cs.borderRadius + "] " + nm(d));
          if (/\b(dg|card|slist|tl|list)\b/.test(d.className)) for (const e of d.children){ const z = e.getBoundingClientRect(); if (!z.height) continue; lines.push("          [" + Math.round(z.left - q.left) + "," + Math.round(z.top - q.top) + " " + Math.round(z.width) + "x" + Math.round(z.height) + " pad " + getComputedStyle(e).padding + " fs " + getComputedStyle(e).fontSize + "] " + nm(e)); } } }
      return lines.join("\n"); }));
    await S.p.evaluate(() => scrollTo(0, document.scrollingElement.scrollHeight)); await S.p.waitForTimeout(250);
    const e = await measure(S.p);
    const side = uniq([...m.side, ...e.side]), over = uniq([...m.overlap, ...e.overlap]), clip = uniq([...m.clip, ...e.clip]), small = uniq([...m.small, ...e.small]);
    t(m.scrollW <= VIEWS[view].viewport.width + 1 && !side.length, tag + ", " + nm + ": nothing sticks out past the edge", "page " + m.scrollW + " wide; " + side.slice(0, 6).join(" | "));
    t(!over.length, tag + ", " + nm + ": no rows or cards on top of each other", over.slice(0, 6).join(" | "));
    t(!clip.length, tag + ", " + nm + ": no text cut off by its card", clip.slice(0, 6).join(" | "));
    if (view === "phone") t(!small.length, tag + ", " + nm + ": tap targets at least 24 px tall", small.slice(0, 6).join(" | "));
    if (e.room && e.room.atEnd) t(e.room.lastBottom <= e.room.barTop - 4, tag + ", " + nm + ": the end of the screen scrolls clear of the bars", "last content ends at " + e.room.lastBottom + ", bars start at " + e.room.barTop);
  }
  t(!S.errs.length, tag + ": no page errors" + (S.errs.length ? ": " + S.errs.slice(0, 3).join(" | ") : ""));
  await S.ctx.close();
}
await b.close(); srv.close();
console.log(bad ? bad + " layout problems" : "layout: all checks pass"); process.exit(bad ? 1 : 0);
