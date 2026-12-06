// Layout check (Matthew, Dec 5: "In the planned section make it evenly spaced out and look good. Go throughout the app and make sure it is good").
// Opens every main screen with a fake member (no live data), on a phone (390 wide) and a desktop (1280 wide), in Dark and Light,
// and fails when something is laid out badly:
//   1. the page scrolls sideways, or something sticks out past the edge of the screen
//   2. two rows, buttons or cards sit on top of each other (a stray negative margin, like the Plan rows on Today before Dec 6)
//   3. text is cut off by the card it sits in
//   4. the last thing on a screen can't be scrolled clear of the coach bar and the tab bar
//   5. a tap target on a phone is smaller than 24 px tall
//   6. the tab bar: every label on one line inside its slot, icons centred over their labels, equal slots, Today dead centre when the bar has 5
// Run: node tests/layout_check.mjs  (serves this folder itself; the design checks run it after the light mode test)
// HDR_STYLE=bare node tests/layout_check.mjs runs it with the other header button look (see HDR_STYLE in index.html)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const T = {".html": "text/html", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const PORT = +process.env.PORT || 8136;
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": T[path.extname(p)] || "application/octet-stream"}); r.end(process.env.HDR_STYLE && p === "/index.html" ? b.toString().replace('const HDR_STYLE = "capsule"', 'const HDR_STYLE = "' + process.env.HDR_STYLE + '"') : b); }); }).listen(PORT);
let bad = 0; const t = (ok, name, extra) => { console.log((ok ? "ok   " : "FAIL ") + name + (ok || !extra ? "" : "\n     " + extra)); if (!ok) bad++; };
const day = n => { const d = new Date(Date.now() + n * 864e5); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const profile = {name: "T", goal: "half", start: day(-9), raceDate: day(70), goalSec: 6240, weekly: 20, longest: 8, prDist: "10k", prSec: 2910, weight: 178, goalWeight: 172, lifts: 2, liftExp: "Some", days: [0, 1, 2, 3, 4, 5, 6], longDay: 6};
const health = [1, 2, 3, 4, 5, 0].map(i => ({date: day(-i), sleep_h: 7.6, sleep_score: 82, hrv: 58, rhr: 50, source: "garmin"}));
// a long Garmin-style name, so the This week tile shows how a real one wraps
const activities = [{id: "a1", date: day(-1), type: "lift", name: "Afternoon Weight Training", minutes: 52, source: "garmin"},
  {id: "a2", date: day(-2), type: "run", name: "Morning Run", mi: 5.1, minutes: 46, source: "garmin", avg_hr: 142}];
const meal = (date, m, name, cal, protein, carbs, fat) => ({id: "f" + date + name, date, meal: m, name, cal, protein, carbs, fat});
const food = [meal(day(0), "Breakfast", "3 eggs and 2 slices of toast with a very long name that has to wrap or cut off nicely", 420, 27, 32, 20), meal(day(0), "Lunch", "Chicken burrito bowl", 640, 42, 68, 19), meal(day(0), "Snack", "Banana", 100, 1, 26, 0),
  meal(day(-1), "Dinner", "Salmon, rice and broccoli", 780, 46, 74, 30), meal(day(-2), "Lunch", "Pasta with chicken", 820, 48, 96, 22)];
const ME = {food, user: {id: "u1", name: "Tess", email: "t@t.test", terms_at: "2026-11-01T00:00:00Z"}, profile, activities, done: [], health, weights: [{date: day(-1), lb: 177.6}],
  features: {ready2: true, refreward: true}, ai: {on: true, asked: true, needs: false, available: true}, coach: true,
  garmin: {available: true, connected: true, last_push: new Date().toISOString()}, strava: {available: true, connected: true, name: "Tess"}};
const VIEWS = {phone: {viewport: {width: 390, height: 844}, deviceScaleFactor: 1, isMobile: true, hasTouch: true}, phone320: {viewport: {width: 320, height: 640}, deviceScaleFactor: 1, isMobile: true, hasTouch: true}, phone430: {viewport: {width: 430, height: 932}, deviceScaleFactor: 1, isMobile: true, hasTouch: true}, desktop: {viewport: {width: 1280, height: 860}, deviceScaleFactor: 1}};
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
const TAB = (p, x) => p.evaluate(x => { const b = [...document.querySelectorAll("#tabbar button, .hdr-act button")].find(b => b.dataset.tab === x); if (b) b.click(); }, x);
const GO = (p, x) => p.evaluate(x => { const b = document.createElement("button"); b.dataset.act = "go"; b.dataset.scr = x; document.querySelector(".view").appendChild(b); b.click(); }, x);
const TAB2 = (p, x) => p.evaluate(x => { const b = document.querySelector('[data-tab2="' + x + '"]'); if (b) b.click(); }, x);
const SCREENS = [["Today", p => TAB(p, "today")], ["Plan", p => TAB(p, "plan")], ["Activities", p => TAB(p, "activities")], ["Progress", p => TAB(p, "training")],
  ["Recovery", async p => { await TAB(p, "training"); await p.waitForTimeout(300); await TAB2(p, "recovery"); }], ["More", p => TAB(p, "more")], ["Food", p => TAB(p, "food")],
  ["Food, a past day", async p => { await TAB(p, "food"); await p.waitForTimeout(300); await p.evaluate(() => { const b = document.querySelector(".fd-d:nth-child(6)"); if (b) b.click(); }); }],
  ["Food, add sheet", async p => { await TAB(p, "food"); await p.waitForTimeout(300); await p.evaluate(() => { const b = document.querySelector('[data-act="faddopen"]'); if (b) b.click(); }); }],
  ["Settings", p => GO(p, "settings")], ["Fuel", p => GO(p, "fuel")], ["Devices and apps", p => GO(p, "set-watch")], ["Workouts", p => GO(p, "workouts")],
  ["Weight", p => GO(p, "weight")], ["Paces", p => GO(p, "t-paces")], ["Miles", p => GO(p, "t-miles")], ["Recap", p => GO(p, "recap")],
  ["Progress, training time", async p => { await TAB(p, "training"); await p.waitForTimeout(300); await p.evaluate(() => { const b = document.querySelector('[data-act="progm"][data-k="time"]'); if (b) b.click(); }); }],
  ...["myw", "weather", "session", "set-notif", "set-health", "set-report", "set-reports", "set-account", "set-hr", "set-health-info", "set-terms", "set-profile", "set-run", "set-about", "set-email", "set-password", "p-load", "p-fit", "p-focus", "t-races", "t-body", "t-setup", "set-acct", "set-train", "set-help", "faq", "fuelplan", "meals", "crews", "invites"].map(s => [s, p => GO(p, s)])];

// everything the checks look at, measured in the page
const measure = p => p.evaluate(() => {
  const W = innerWidth, H = innerHeight, out = {side: [], overlap: [], clip: [], small: [], flush: [], under: [], edge: [], room: null, scrollW: document.scrollingElement.scrollWidth};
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
      if (r.bottom > q.bottom + 1.5 || r.top < q.top - 1.5 || ((r.right > q.right + 1.5 || r.left < q.left - 1.5) && getComputedStyle(el).textOverflow !== "ellipsis")) out.clip.push(name(el) + " cut off by " + name(e) + " (text " + [r.left, r.top, r.right, r.bottom].map(Math.round) + ", card " + [q.left, q.top, q.right, q.bottom].map(Math.round) + ")");
      break;
    }
  }
  // 6. text pressed against the edge of a filled box (a card or panel with its own background and no inside room)
  for (const el of all){
    const tn = [...el.childNodes].filter(n => n.nodeType === 3 && n.textContent.trim()); if (!tn.length) continue;
    const rg = document.createRange(); rg.setStartBefore(tn[0]); rg.setEndAfter(tn[tn.length - 1]); const r = rg.getBoundingClientRect();
    for (let e = el.parentElement; e && e.id !== "app" && !e.classList.contains("view"); e = e.parentElement){
      const bg = getComputedStyle(e).backgroundColor; if (!bg || bg === "transparent" || /rgba\(.*,\s*0\)$/.test(bg)) continue;
      const q = e.getBoundingClientRect(); if (q.width < 140 || q.width > W - 8) break;
      const ta = getComputedStyle(el).textAlign, multi = r.height > parseFloat(getComputedStyle(el).lineHeight || "0") * 1.6;
      if (r.left - q.left < 4) out.flush.push(name(el) + " touches the left edge of " + name(e) + " (" + Math.round(r.left - q.left) + "px in)");
      else if (q.right - r.right < 4 && (multi || ta === "right" || ta === "end")) out.flush.push(name(el) + " touches the right edge of " + name(e) + " (" + Math.round(q.right - r.right) + "px in)");
      break;
    }
  }
  // 6b. the same for pictures, icons and small filled shapes (an avatar, an icon box, a chevron), not only text
  const filled = e => { const bg = getComputedStyle(e).backgroundColor; return bg && bg !== "transparent" && !/rgba\(.*,\s*0\)$/.test(bg); };
  for (const el of all){
    if (!(el.matches("img, svg") || (filled(el) && parseFloat(getComputedStyle(el).borderTopLeftRadius) > 0)) || el.closest(".mseg, .seg, .segsw, [role=group], [role=radiogroup], .bar, .wbar, .fbars, .dbar, .dbar4, .t")) continue;   // a progress fill sits flush in its track by design
    if (el.closest("svg") && el.tagName.toLowerCase() !== "svg" || (el.parentElement && el.parentElement.closest("svg"))) continue;
    const r = el.getBoundingClientRect();
    for (let e = el.parentElement; e && e.id !== "app" && !e.classList.contains("view"); e = e.parentElement){
      if (!filled(e)) continue;
      const q = e.getBoundingClientRect(); if (q.width < 140 || q.width > W - 8 || r.width > q.width - 12) break;
      if (r.left - q.left < 4) out.flush.push(name(el) + " touches the left edge of " + name(e) + " (" + Math.round(r.left - q.left) + "px in)");
      else if (q.right - r.right < 4) out.flush.push(name(el) + " touches the right edge of " + name(e) + " (" + Math.round(q.right - r.right) + "px in)");
      break;
    }
  }
  // 7. at the top of the page, nothing in the view starts underneath the floating header
  const hdr = [...document.querySelectorAll("#app header.top, #app header.scrbar")].find(e => vis(e) && /fixed|sticky/.test(getComputedStyle(e).position));
  if (hdr && scrollY < 2){ const hb = hdr.getBoundingClientRect().bottom; for (const el of all){ if (!el.closest(".view") || el.closest("header") || fixed(el)) continue; if (![...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) continue; const r = el.getBoundingClientRect(); if (r.top < hb - 1 && r.bottom > 0) out.under.push(name(el) + " starts under the header (" + Math.round(r.top) + " < " + Math.round(hb) + ")"); } }
  // 8. cards in one column share their left and right edges (no card nudged in or out of line with the rest)
  for (const v of document.querySelectorAll(".view")){
    const cards = all.filter(e => e.closest(".view") === v && !fixed(e) && e.parentElement && e.parentElement.closest(".view") === v && (() => { const cs = getComputedStyle(e); const bg = cs.backgroundColor; return bg && bg !== "transparent" && !/,\s*0\)$/.test(bg) && parseFloat(cs.borderTopLeftRadius) >= 8 && parseFloat(cs.borderTopLeftRadius) < 40; })() && e.getBoundingClientRect().width > W * .6 && !e.matches(".mseg, .seg, .segsw, [role=group], button") && !e.parentElement.closest("[class*=card], .pc, .dg, .alist, .scards, .sheet"));
    if (cards.length < 2) continue;
    const L = cards.map(e => Math.round(e.getBoundingClientRect().left)), R = cards.map(e => Math.round(e.getBoundingClientRect().right));
    const mode = a => { const c = {}; a.forEach(x => c[x] = (c[x] || 0) + 1); return +Object.entries(c).sort((x, y) => y[1] - x[1])[0][0]; };
    const l0 = mode(L), r0 = mode(R);
    cards.forEach((e, i) => { if (Math.abs(L[i] - l0) > 1 || Math.abs(R[i] - r0) > 1) out.edge.push(name(e) + " runs " + L[i] + ".." + R[i] + " while the other cards run " + l0 + ".." + r0); });
  }
  // 5. tap targets on a phone
  if (W < 500) for (const el of all){ if (!el.matches("button, [role=button], a[href], [data-act]") || el.closest("p, .sub, .dsub, .lede")) continue; const r = el.getBoundingClientRect(); if (r.height < 24 && r.width < 200) out.small.push(name(el) + " " + Math.round(r.height) + "px"); }
  // 4. room at the end: the last thing in the view clears the coach bar and the tab bar when scrolled to the bottom
  const bars = ["#tabbar", ".askbar"].map(s => document.querySelector(s)).filter(e => e && vis(e)).map(e => e.getBoundingClientRect().top);
  const items = all.filter(e => !fixed(e) && e.closest(".view") && (e.children.length === 0 || /^(BUTTON|P|H\d)$/.test(e.tagName)));
  if (bars.length && items.length){ const lastBottom = Math.max(...items.map(e => e.getBoundingClientRect().bottom)); out.room = {lastBottom: Math.round(lastBottom), barTop: Math.round(Math.min(...bars)), atEnd: Math.abs(scrollY + H - document.scrollingElement.scrollHeight) < 4}; }
  return out;
});
const tabbar = p => p.evaluate(() => {
  const bar = document.getElementById("tabbar"), W = innerWidth, out = [], bs = [...bar.querySelectorAll("button")].filter(b => !b.hidden && b.getBoundingClientRect().width > 0);
  if (!bs.length) return ["the tab bar isn't showing"];
  const rs = bs.map(b => b.getBoundingClientRect()), ws = rs.map(r => r.width);
  if (Math.max(...ws) - Math.min(...ws) > 1) out.push("slots are not the same width: " + ws.map(Math.round));
  bs.forEach((b, i) => { const sp = b.querySelector("span"), ic = b.querySelector(".ic"), sr = sp.getBoundingClientRect(), ir = ic.getBoundingClientRect(), r = rs[i], lh = parseFloat(getComputedStyle(sp).lineHeight) || 12, nm = sp.textContent;
    if (sr.height > lh * 1.5) out.push(nm + " wraps onto two lines");
    if (sp.scrollWidth > sp.clientWidth + 1) out.push(nm + " is cut off (" + sp.scrollWidth + " in " + sp.clientWidth + ")");
    if (sr.left < r.left - .5 || sr.right > r.right + .5) out.push(nm + " sticks out of its slot");
    if (Math.abs((sr.left + sr.right) / 2 - (ir.left + ir.right) / 2) > 1) out.push(nm + " label is not centred under its icon");
    if (Math.abs((ir.left + ir.right) / 2 - (r.left + r.right) / 2) > 1) out.push(nm + " icon is not centred in its slot");
    if (r.height < 44 - .5) out.push(nm + " tap target is " + Math.round(r.height) + " px tall"); if (r.width < 44 - .5 && W > 360) out.push(nm + " tap target is " + Math.round(r.width) + " px wide"); });
  const labs = bs.map(b => Math.round(b.querySelector("span").getBoundingClientRect().top)), lab = [...new Set(labs)];
  if (lab.length > 1) out.push("labels are not on one line: " + labs);
  for (let i = 1; i < rs.length; i++) if (rs[i].left < rs[i - 1].right - .5) out.push("slots overlap");
  // the Today button's raised outline stays clear of its neighbours' icons
  const ti = bs.findIndex(b => b.classList.contains("tb-today"));
  if (ti >= 0){ const tr = bs[ti].querySelector(".ic").getBoundingClientRect(); [ti - 1, ti + 1].filter(k => bs[k]).forEach(k => { const nr = bs[k].querySelector(".ic").getBoundingClientRect(); if (Math.min(tr.right, nr.right) - Math.max(tr.left, nr.left) > 0) out.push("Today overlaps " + bs[k].textContent.trim());
      const gap = k < ti ? tr.left - nr.right : nr.left - tr.right; if (gap < 6) out.push("Today is only " + Math.round(gap) + " px from " + bs[k].textContent.trim()); });
    if (bs.length === 5){ const c = (tr.left + tr.right) / 2; if (Math.abs(c - W / 2) > 1.5) out.push("Today is not dead centre (" + Math.round(c) + " of " + W + ")"); } }
  const first = rs[0], last = rs[rs.length - 1]; if (Math.abs(first.left - (W - last.right)) > 1.5 && getComputedStyle(bar).maxWidth === "none") out.push("the bar's left and right insets differ: " + Math.round(first.left) + " and " + Math.round(W - last.right));
  return out;
});
const uniq = a => [...new Set(a)];
const NARROW = ["phone320", "phone430"], KEEP = ["Today", "Food", "Food, add sheet", "More"];   // the narrowest and widest phones: the screens that changed
for (const view of ["phone", "phone320", "phone430", "desktop"]) for (const theme of [null, "light"]){
  const tag = (theme ? "Light" : "Dark") + ", " + view;
  const S = await open(view, theme);
  for (const [nm, go] of SCREENS.filter(x => (!NARROW.includes(view) || KEEP.includes(x[0])) && (!process.env.ONLY || process.env.ONLY.split(",").includes(x[0])))){   // ONLY="Today,Food" runs just those screens
    await go(S.p); await S.p.waitForTimeout(700); await S.p.evaluate(() => scrollTo(0, 0)); await S.p.waitForTimeout(150);
    const m = await measure(S.p);
    await S.p.evaluate(() => scrollTo(0, document.scrollingElement.scrollHeight)); await S.p.waitForTimeout(250);
    const e = await measure(S.p);
    const side = uniq([...m.side, ...e.side]), over = uniq([...m.overlap, ...e.overlap]), clip = uniq([...m.clip, ...e.clip]), small = uniq([...m.small, ...e.small]), flush = uniq([...m.flush, ...e.flush]), under = uniq(m.under), edge = uniq([...m.edge, ...e.edge]);
    t(m.scrollW <= VIEWS[view].viewport.width + 1 && !side.length, tag + ", " + nm + ": nothing sticks out past the edge", "page " + m.scrollW + " wide; " + side.slice(0, 6).join(" | "));
    if (nm === "Today" || nm === "Food"){ const tb = await tabbar(S.p); t(!tb.length, tag + ", " + nm + ": the tab bar is laid out cleanly", tb.slice(0, 6).join(" | ")); }
    t(!over.length, tag + ", " + nm + ": no rows or cards on top of each other", over.slice(0, 6).join(" | "));
    t(!clip.length, tag + ", " + nm + ": no text cut off by its card", clip.slice(0, 6).join(" | "));
    t(!flush.length, tag + ", " + nm + ": no text pressed against the edge of its card", flush.slice(0, 6).join(" | "));
    t(!under.length, tag + ", " + nm + ": nothing starts under the header", under.slice(0, 6).join(" | "));
    t(!edge.length, tag + ", " + nm + ": cards line up on both edges", edge.slice(0, 6).join(" | "));
    if (view !== "desktop") t(!small.length, tag + ", " + nm + ": tap targets at least 24 px tall", small.slice(0, 6).join(" | "));
    if (e.room && e.room.atEnd) t(e.room.lastBottom <= e.room.barTop - 4, tag + ", " + nm + ": the end of the screen scrolls clear of the bars", "last content ends at " + e.room.lastBottom + ", bars start at " + e.room.barTop);
  }
  t(!S.errs.length, tag + ": no page errors" + (S.errs.length ? ": " + S.errs.slice(0, 3).join(" | ") : ""));
  await S.ctx.close();
}
await b.close(); srv.close();
console.log(bad ? bad + " layout problems" : "layout: all checks pass"); process.exit(bad ? 1 : 0);
