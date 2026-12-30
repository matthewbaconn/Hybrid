// Layout check (Matthew, Dec 5: "In the planned section make it evenly spaced out and look good. Go throughout the app and make sure it is good").
// Opens every main screen with a fake member (no live data), on a phone (390 wide) and a desktop (1280 wide), in Dark and Light,
// and fails when something is laid out badly:
//   1. the page scrolls sideways, or something sticks out past the edge of the screen
//   2. two rows, buttons or cards sit on top of each other (a stray negative margin, like the Plan rows on Today before Dec 6)
//   3. text is cut off by the card it sits in
//   4. the last thing on a screen can't be scrolled clear of the coach bar and the tab bar
//   5. a tap target on a phone is smaller than 24 px tall
//   6. the tab bar: every label on one line inside its slot, icons centred over their labels, equal slots, Today dead centre when the bar has 5
//   9. (Dec 6 sweep, Matthew: "all boxes are centered and there's no letters sitting outside the boxes or uneven")
//      text wider than the box it sits in, truncated labels (ellipsis), labels that wrap inside a button/chip/pill, centred
//      labels that are off-centre, icons not level with their label, tiles of unequal size in one row, numbers off a common
//      baseline in a stat row, uneven gaps between stacked cards, and sibling cards with different inside padding.
// It runs several fake members (new, mid-plan with long names, big numbers, triathlon, lifting-only, the owner), phone widths
// 320 / 390 / 430, desktop 1280, Dark and Light, and with text enlarged 115% (iOS larger text).
// Run: node tests/layout_check.mjs            (the standard set, run by hand: about 5 minutes)
//      FULL=1 node tests/layout_check.mjs     (every member x every size x Dark/Light x enlarged text)
//      ONLY=tri,owner W=320 THEME=dark TEXT=1.15 node tests/layout_check.mjs   (narrow it down)
import {strayBoxes} from "./box_fit.mjs";
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const T = {".html": "text/html", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const PORT = +process.env.PORT || 8136;
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": T[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(PORT);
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
// the different members the app has to hold up for (fake data only, never a real account)
const longActs = [{id: "l1", date: day(-1), type: "lift", name: "Afternoon Weight Training with Mobility and Core Finisher", minutes: 52, source: "garmin"},
  {id: "l2", date: day(-2), type: "run", name: "Tempo Intervals 6 x 1 mile at Threshold Pace on the Hills", mi: 9.4, minutes: 71, source: "garmin", avg_hr: 158, cal: 940},
  {id: "l3", date: day(-3), type: "run", name: "Sunrise Long Run Along the Waterfront Trail", mi: 14.2, minutes: 131, source: "garmin", avg_hr: 149, elev_ft: 1240}];
const bigActs = Array.from({length: 9}, (_, i) => ({id: "b" + i, date: day(-i), type: "run", name: "Run " + (i + 1), mi: i < 6 ? 18.7 + i : 9.2, minutes: 150 + i * 7, source: "garmin", avg_hr: 140 + i, cal: 1820 + i * 60, elev_ft: 1500 + i * 130}));
const triActs = [{id: "t1", date: day(-1), type: "swim", name: "Pool Swim", mi: 1.1, minutes: 48, source: "garmin"}, {id: "t2", date: day(-2), type: "bike", name: "Endurance Ride", mi: 42.5, minutes: 156, source: "garmin", avg_hr: 138},
  {id: "t3", date: day(-3), type: "run", name: "Brick Run", mi: 3.1, minutes: 28, source: "garmin"}];
const foodBig = [{id: "f1", date: day(0), meal: "Breakfast", name: "Oats with peanut butter, banana and whey", cal: 1250, protein: 62, carbs: 148, fat: 41}, {id: "f2", date: day(0), meal: "Lunch", name: "Chicken burrito bowl", cal: 1480, protein: 88, carbs: 160, fat: 49}];
const SCEN = {
  base: ME,
  new: {...ME, founding: 87, user: {...ME.user, name: "Sam"}, profile: {...profile, name: "Sam", start: day(0)}, activities: [], health: [], weights: [], garmin: {available: true, connected: false, last_push: null}, strava: {available: true, connected: false}, ai: {on: false, asked: false, needs: true, available: true}},
  setup: {...ME, profile: null, activities: [], health: [], weights: []},
  long: {...ME, user: {...ME.user, name: "Maximiliana", email: "maximiliana.wolfeschlegelsteinhausen@example.test"}, profile: {...profile, name: "Maximiliana", prDist: "half", prSec: 5400}, activities: longActs, food: foodBig},
  big: {...ME, user: {...ME.user, name: "Bartholomew"}, profile: {...profile, name: "Bartholomew", goal: "marathon", goalSec: 11400, weekly: 112, longest: 26, weight: 245, goalWeight: 215, prDist: "10k", prSec: 2400}, activities: bigActs, food: foodBig, weights: [{date: day(-1), lb: 244.6}, {date: day(-8), lb: 247.2}]},
  tri: {...ME, profile: {...profile, goal: "tri_half", swimLevel: "ok", weekly: 25}, activities: triActs},
  lift: {...ME, profile: {...profile, goal: "everyday", bodyGoal: "gain", lifts: 4, liftDays: [0, 2, 4, 5], cardioDays: [], cardio: "walk", days: [0, 2, 4, 5]}, activities: [{id: "k1", date: day(-1), type: "lift", name: "Upper Body Strength", minutes: 64, source: "garmin"}]},
  owner: {...ME, owner: true, founding: 87, user: {...ME.user, name: "Matthew"}, reports: [{id: "r1", text: "The Plan tab shows my long run on the wrong day and the title is way too long for the screen to hold on one line.", email: "someone.with.a.long.address@example.test", created: new Date().toISOString(), info: JSON.stringify({device: "iPhone", screen: "plan", installed: true})}, {id: "r2", text: "Short one", email: null, created: new Date().toISOString(), info: "{}"}]}
};
const MEMBERS = Array.from({length: 7}, (_, i) => ({name: i % 3 ? "Member Number " + i : "", email: "member" + i + "@example.test", goal: i % 2 ? "Half marathon" : "", race_date: i % 2 ? day(60 + i) : null, created: new Date(Date.now() - i * 864e5 * 3).toISOString(), last_seen: new Date(Date.now() - i * 864e5).toISOString(), strava: i % 2, garmin: i % 3 === 0, founding: true, src: i % 2 ? "instagram" : "", ref_name: i === 3 ? "Maximiliana" : "", no_mail: i === 5}));
const FUNNEL = {signed_up: 40, plan: 31, workout: 19, active_d7: 9, d7_eligible: 25};
const VIEWS = {320: {viewport: {width: 320, height: 568}, deviceScaleFactor: 1, isMobile: true, hasTouch: true}, 390: {viewport: {width: 390, height: 844}, deviceScaleFactor: 1, isMobile: true, hasTouch: true},
  430: {viewport: {width: 430, height: 932}, deviceScaleFactor: 1, isMobile: true, hasTouch: true}, 1280: {viewport: {width: 1280, height: 860}, deviceScaleFactor: 1}};
const b = await chromium.launch();
async function open(view, theme, scen, text = 1){
  const ctx = await b.newContext(VIEWS[view]), p = await ctx.newPage(), errs = [], me = SCEN[scen];
  p.on("pageerror", e => errs.push(e.message));
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  // the calendar link is on (Dec 6), so Settings > Notifications shows its three calendar buttons and the row under them
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => { const pn = new URL(r.request().url()).pathname;
    r.fulfill({json: pn === "/api/me" ? me : pn === "/api/cal/token" ? {on: true, url: "https://hybrid-api.hybridapp.workers.dev/api/cal/AbCdEfGhIjKlMnOpQrStUvWxYz012345.ics"} : pn === "/api/admin/members" ? {members: MEMBERS} : pn === "/api/admin/funnel" ? {funnel: FUNNEL} : {}}); });
  await ctx.addInitScript(th => { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-ftour", "1"); if (th) localStorage.setItem("hy-theme", th); }, theme);
  await enlarge(ctx, text);
  await p.goto("http://localhost:" + PORT + "/index.html"); await p.waitForTimeout(2200);
  p.act = (me.activities[0] || {}).id;
  return {p, ctx, errs};
}
// A finished workout opens its save screen over the app, and a pop-up locks the page behind it. Close every one before a screen is
// measured: with one left open nothing scrolls, and each screen's end is judged against a page that can't move.
const clear = async p => { for (let i = 0; i < 6; i++){ const open = await p.evaluate(() => document.querySelectorAll(".back:not(.out)").length); if (!open) break; await p.keyboard.press("Escape"); await p.waitForTimeout(450); }
  await p.waitForFunction(() => !document.documentElement.classList.contains("sheet-open"), null, {timeout: 3000}).catch(() => {}); };
const TAB = (p, x) => p.evaluate(x => { const b = [...document.querySelectorAll("#tabbar button")].find(b => b.dataset.tab === x); if (b) b.click(); }, x);
const GO = (p, x) => p.evaluate(x => { const b = document.createElement("button"); b.dataset.act = "go"; b.dataset.scr = x; b.hidden = true; document.querySelector(".pane:not(.off) .view, .view").appendChild(b); b.click(); b.remove(); }, x);
const TAB2 = (p, x) => p.evaluate(x => { const b = document.querySelector('[data-tab2="' + x + '"]'); if (b) b.click(); }, x);
const SCREENS = [["Today", p => TAB(p, "today")], ["Plan", p => TAB(p, "plan")], ["Activities", p => TAB(p, "activities")], ["Progress", p => TAB(p, "training")],
  ["Recovery", async p => { await TAB(p, "training"); await p.waitForTimeout(300); await TAB2(p, "recovery"); }], ["Profile", p => p.evaluate(() => { const v = [...document.querySelectorAll('[data-act="profile"]')].find(e => e.offsetParent); if (v) v.click(); })],
  ["Settings", async p => { await p.evaluate(() => { const d = document.querySelector('.pfs [data-act="close"]'); if (d) d.click(); }); await p.waitForTimeout(400); await GO(p, "settings"); }], ["Food", p => TAB(p, "food")],
  ["Food, a past day", async p => { await TAB(p, "food"); await p.waitForTimeout(300); await p.evaluate(() => { const b = document.querySelector(".fd-d:nth-child(6)"); if (b) b.click(); }); }],
  ["Food, add sheet", async p => { await TAB(p, "food"); await p.waitForTimeout(300); await p.evaluate(() => { const b = document.querySelector('[data-act="faddopen"]'); if (b) b.click(); }); }],
  ["Fuel", p => GO(p, "fuel")], ["Devices and apps", p => GO(p, "set-watch")], ["Workouts", p => GO(p, "workouts")],
  ["Weight", p => GO(p, "weight")], ["Paces", p => GO(p, "t-paces")], ["Miles", p => GO(p, "t-miles")], ["Recap", async p => { if (p.act) await p.evaluate(id => { location.hash = "#recap=" + id; }, p.act); else await GO(p, "recap"); }],
  ...["myw", "weather", "session", "set-notif", "set-health", "set-report", "set-reports", "set-account", "set-hr", "set-health-info", "set-terms", "set-profile", "set-run", "set-about", "set-email", "set-password", "p-load", "p-fit", "p-focus", "t-races", "t-body", "t-setup", "set-acct", "set-train", "set-help", "faq", "fuelplan", "meals", "crews", "invites"].map(s => [s, p => GO(p, s)])];

// everything the checks look at, measured in the page
// (a 1 px button is only there for VoiceOver, and a closed answer in a questions list isn't on the screen: neither is looked at)
const measure = p => p.evaluate(() => {
  const W = innerWidth, H = innerHeight, out = {side: [], overlap: [], clip: [], small: [], flush: [], under: [], edge: [], room: null, scrollW: document.scrollingElement.scrollWidth};
  const vis = el => { const cs = getComputedStyle(el), r = el.getBoundingClientRect(); return r.width > 1 && r.height > 1 && !(el.closest("details:not([open])") && !el.closest("summary")) && cs.visibility !== "hidden" && cs.display !== "none" && +cs.opacity > 0.05 && !el.closest(".vh, .sr-only, [aria-hidden=\"true\"], [hidden], .sheet, .back, .toast"); };
  const name = el => (el.tagName.toLowerCase() + (el.className && typeof el.className === "string" ? "." + el.className.trim().split(/\s+/).slice(0, 2).join(".") : "") + " \"" + (el.textContent || el.getAttribute("aria-label") || "").trim().replace(/\s+/g, " ").slice(0, 34) + "\"");
  const scroller = el => { for (let e = el.parentElement; e && e !== document.body; e = e.parentElement){ const ox = getComputedStyle(e).overflowX; if (ox === "auto" || ox === "scroll") return true; } return false; };
  const fixed = el => { for (let e = el; e && e !== document.body; e = e.parentElement){ const ps = getComputedStyle(e).position; if (ps === "fixed" || ps === "sticky") return true; } return false; };
  // the Plan week row slides between weeks (Dec 8, #444): the weeks that are not showing sit outside its clipped window on purpose
  const offWeek = el => { const v = el.closest(".strip-vp"); if (!v) return false; const a = v.getBoundingClientRect(), r = el.getBoundingClientRect(); return r.right <= a.left + 1 || r.left >= a.right - 1; };
  const all = [...document.querySelectorAll("#app *")].filter(vis).filter(el => !offWeek(el));
  const letters = el => { const tn = [...el.childNodes].filter(n => n.nodeType === 3 && n.textContent.trim()), rg = document.createRange(); rg.setStartBefore(tn[0]); rg.setEndAfter(tn[tn.length - 1]); return rg.getBoundingClientRect(); };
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
    const r = letters(el);   // the letters, not the button's tap area, which may reach past the card on purpose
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
  const filled = e => { const cs = getComputedStyle(e), bg = cs.backgroundColor; return (bg && bg !== "transparent" && !/rgba\(.*,\s*0\)$/.test(bg)) || (cs.backgroundImage && cs.backgroundImage !== "none") || /inset/.test(cs.boxShadow); };
  for (const el of all){
    if (!(el.matches("img, svg") || (filled(el) && parseFloat(getComputedStyle(el).borderTopLeftRadius) > 0)) || el.closest(".mseg, .seg, .segsw, .pa-seg, [role=group], [role=radiogroup], .bar, .wbar, .fbars, .dbar, .dbar4, .t")) continue;   // a progress fill sits flush in its track by design
    if (!el.matches("img, svg") && !el.textContent.trim() && el.parentElement && !el.parentElement.textContent.trim()) continue;   // a bar fill inside its track starts at the track's edge on purpose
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
  // 7. at the top of the page, nothing in the view starts underneath the floating header (a pop-up holds the page where it was scrolled to, so not with one open)
  const hdr = [...document.querySelectorAll("#app header.ibar, #app header.scrbar")].find(e => vis(e) && /fixed|sticky/.test(getComputedStyle(e).position));
  if (hdr && scrollY < 2 && !document.documentElement.classList.contains("sheet-open")){ const hb = hdr.getBoundingClientRect().bottom; for (const el of all){ if (!el.closest(".view") || el.closest("header") || fixed(el)) continue; if (![...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) continue; const r = letters(el); if (r.top < hb - 1 && r.bottom > 0) out.under.push(name(el) + " starts under the header (" + Math.round(r.top) + " < " + Math.round(hb) + ")"); } }
  // 8. cards in one column share their left and right edges (no card nudged in or out of line with the rest)
  for (const v of document.querySelectorAll(".view")){
    const cards = all.filter(e => e.closest(".view") === v && !fixed(e) && e.parentElement && e.parentElement.closest(".view") === v && (() => { const cs = getComputedStyle(e); const bg = cs.backgroundColor; return bg && bg !== "transparent" && !/,\s*0\)$/.test(bg) && parseFloat(cs.borderTopLeftRadius) >= 8 && parseFloat(cs.borderTopLeftRadius) < 40; })() && e.getBoundingClientRect().width > W * .6 && !e.matches(".mseg, .seg, .segsw, .thm, [role=group], button") && !e.parentElement.closest("[class*=card], .pc, .dg, .alist, .scards, .sheet"));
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
  const items = all.filter(e => !fixed(e) && !(e.closest("details:not([open])") && !e.closest("summary")) && e.closest(".view") && (e.children.length === 0 || /^(BUTTON|P|H\d)$/.test(e.tagName)));
  if (bars.length && items.length){ const lastBottom = Math.max(...items.map(e => e.getBoundingClientRect().bottom)); out.room = {lastBottom: Math.round(lastBottom), barTop: Math.round(Math.min(...bars)), sheet: document.documentElement.classList.contains("sheet-open"), atEnd: Math.abs(scrollY + H - document.scrollingElement.scrollHeight) < 4}; }
  return out;
});

// text zoom: what the iPhone app does for Larger Text (it scales the page's own base size; every size in the app follows it)
const enlarge = (ctx, z) => z === 1 ? null : ctx.addInitScript(z => { const set = () => { if (document.documentElement){ document.documentElement.dataset.tz = z; document.documentElement.style.fontSize = 16 * z + "px"; } }; set(); document.addEventListener("DOMContentLoaded", set); }, z);

// Dec 6 sweep: boxes, centring, letters outside boxes, uneven spacing
const measure2 = p => p.evaluate(() => {
  const W = innerWidth, out = {outside: [], spill: [], fixedside: [], pressed: [], linegap: [], trunc: [], wrap: [], centre: [], icony: [], tiles: [], base: [], gaps: [], pad: []};
  const vis = el => { const cs = getComputedStyle(el), r = el.getBoundingClientRect(); return r.width > 1 && r.height > 1 && !(el.closest("details:not([open])") && !el.closest("summary")) && cs.visibility !== "hidden" && cs.display !== "none" && +cs.opacity > 0.05 && !el.closest(".vh, .sr-only, [aria-hidden=\"true\"], [hidden], .toast"); };
  const name = el => (el.tagName.toLowerCase() + (el.className && typeof el.className === "string" ? "." + el.className.trim().split(/\s+/).slice(0, 2).join(".") : "") + " \"" + (el.textContent || el.getAttribute("aria-label") || "").trim().replace(/\s+/g, " ").slice(0, 30) + "\"");
  const scroller = el => { for (let e = el; e && e !== document.body; e = e.parentElement){ const ox = getComputedStyle(e).overflowX; if (ox === "auto" || ox === "scroll") return true; } return false; };
  const fixed = el => { for (let e = el; e && e !== document.body; e = e.parentElement){ const ps = getComputedStyle(e).position; if (ps === "fixed" || ps === "sticky") return true; } return false; };
  const filled = e => { const cs = getComputedStyle(e), bg = cs.backgroundColor; return (!!bg && bg !== "transparent" && !/,\s*0\)$/.test(bg)) || (cs.backgroundImage && cs.backgroundImage !== "none"); };
  // a box has sides: a line only along the top is a divider between rows
  const bordered = e => { const cs = getComputedStyle(e); return /inset/.test(cs.boxShadow) || parseFloat(cs.borderTopWidth) > 0 && parseFloat(cs.borderLeftWidth) > 0 && cs.borderTopStyle !== "none" && !/,\s*0\)$/.test(cs.borderTopColor); };
  const rad = e => parseFloat(getComputedStyle(e).borderTopLeftRadius) || 0;
  // the Plan week row slides between weeks (Dec 8, #444): the weeks that are not showing sit outside its clipped window on purpose
  const offWeek = el => { const v = el.closest(".strip-vp"); if (!v) return false; const a = v.getBoundingClientRect(), r = el.getBoundingClientRect(); return r.right <= a.left + 1 || r.left >= a.right - 1; };
  const all = [...document.querySelectorAll("#app *")].filter(vis).filter(el => !offWeek(el));
  const ownText = el => [...el.childNodes].filter(n => n.nodeType === 3 && n.textContent.trim());
  const textRect = el => { const tn = ownText(el); if (!tn.length) return null; const rg = document.createRange(); rg.setStartBefore(tn[0]); rg.setEndAfter(tn[tn.length - 1]); return rg.getBoundingClientRect(); };
  const lines = el => { const tops = new Set(); ownText(el).forEach(n => { const rg = document.createRange(); rg.selectNodeContents(n); [...rg.getClientRects()].forEach(q => { if (q.width > 1) tops.add(Math.round(q.top / 4)); }); }); return tops.size; };
  const shown = k => { const cs = getComputedStyle(k), r = k.getBoundingClientRect(); return r.width > 0 && r.height > 0 && cs.display !== "none" && cs.visibility !== "hidden" && +cs.opacity > 0.05; };
  const BTN = "button, [role=button], .chip, .chip2, .pill, [class*=pill], [class*=chip], .btn, .tag, .badge, .opt, .seg *, .mseg *, .segsw *, .pa-seg *";
  const lh = el => { const l = parseFloat(getComputedStyle(el).lineHeight); return l > 0 ? l : parseFloat(getComputedStyle(el).fontSize) * 1.25; };
  // 9a. letters outside the box they sit in (any filled or outlined box, not only ones that hide overflow), and labels cut with "..."
  for (const el of all){
    const r = textRect(el);
    if (r && r.width >= 1 && !scroller(el)){
      for (let e = filled(el) || bordered(el) || el.tagName === "BUTTON" ? el : el.parentElement; e && e.id !== "app" && !e.classList.contains("view"); e = e.parentElement){
        if (!(filled(e) || bordered(e)) || (rad(e) < 4 && !e.matches("button"))) continue;
        const q = e.getBoundingClientRect(); if (q.width > W - 6) break;
        if (r.right > q.right + 1 || r.left < q.left - 1) out.outside.push(name(el) + " runs " + Math.round(r.left) + ".." + Math.round(r.right) + " outside " + name(e) + " " + Math.round(q.left) + ".." + Math.round(q.right));
        else if (q.width >= 60 && (r.left - q.left < 3 || q.right - r.right < 3) && !e.matches(".tabbar, #tabbar")) out.pressed.push(name(el) + " sits " + Math.round(r.left - q.left) + "px from the left and " + Math.round(q.right - r.right) + "px from the right edge of " + name(e));
        break;
      }
    }
    const cs = getComputedStyle(el);
    if (ownText(el).length && ((cs.textOverflow === "ellipsis" && el.scrollWidth > el.clientWidth + 1) || (cs.webkitLineClamp !== "none" && cs.webkitLineClamp !== "" && el.scrollHeight > el.clientHeight + 2))) out.trunc.push(name(el) + " is cut with an ellipsis (" + el.scrollWidth + " > " + el.clientWidth + ")");
  }
  // 9a1. the floating header, the bars and any pop-up sheet: nothing sticks out of the screen sideways (the first check skips fixed things)
  for (const el of document.querySelectorAll("#app header *, #tabbar *, .askbar *, .sheet, .sheet *")){
    if (!shown(el) || el.closest(".toast") || scroller(el) || el.closest("svg") && el.tagName.toLowerCase() !== "svg") continue;
    const r = el.getBoundingClientRect(); if (r.right > W + 1 || r.left < -1) out.fixedside.push(name(el) + " " + Math.round(r.left) + ".." + Math.round(r.right));
  }
  // 9a1b. text that runs out of its own cell into the next one (a stat row where "2h 30m" touches "140 bpm"), boxed or not
  for (const el of all){
    const r = textRect(el); if (!r || r.width < 1) continue;
    if (el.tagName === "text" && getComputedStyle(el.ownerSVGElement).overflow === "visible") continue;   // a chart's side labels may reach a few px into the card's own margin
    for (let a = el; a && a.id !== "app"; a = a.parentElement){
      const pp = a.parentElement, pcs = pp && getComputedStyle(pp); if (!pp || !/grid|flex/.test(pcs.display) || /column/.test(pcs.flexDirection || "")) continue;
      const sib = [...pp.children].filter(shown).filter(k => k !== a && !/absolute|fixed/.test(getComputedStyle(k).position)); if (!sib.length) continue;
      const q = a.getBoundingClientRect(); if (q.width > W * .9 || q.width < 20) break;
      if ((r.right > q.right + 2.5 || r.left < q.left - 2.5) && getComputedStyle(el).textOverflow !== "ellipsis") out.spill.push(name(el) + " runs " + Math.round(r.left) + ".." + Math.round(r.right) + " past its cell " + Math.round(q.left) + ".." + Math.round(q.right) + " into the next one");
      break;
    }
  }
  // 9a2. a paragraph's lines are evenly spaced (an inline button taller than the text opens a gap in one line)
  for (const el of all){
    if (!el.matches("p, .sub, .hint, .lede, .hcoach, .hfirst, .dsub, li")) continue;
    const ys = []; const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n; (n = tw.nextNode());){ if (!n.textContent.trim()) continue; let blockish = false; for (let a = n.parentElement; a && a !== el; a = a.parentElement) if (!/^(inline|inline-block|contents)$/.test(getComputedStyle(a).display)) blockish = true; if (blockish) continue; const rg = document.createRange(); rg.selectNodeContents(n); [...rg.getClientRects()].forEach(q => { if (q.width > 1) ys.push((q.top + q.bottom) / 2); }); }
    const lines = []; ys.sort((a, b) => a - b).forEach(y => { if (!lines.length || y - lines[lines.length - 1] > 5) lines.push(y); });
    if (lines.length < 3) continue;
    const d = lines.slice(1).map((y, i) => y - lines[i]);
    if (Math.max(...d) - Math.min(...d) > 3) out.linegap.push(name(el) + " has uneven line spacing " + d.map(Math.round).join("/") + " px");
  }
  // 9b. a label that wraps onto a second line inside a button, chip or pill
  for (const el of all){
    if (!ownText(el).length || el.matches("p, .sub, .dsub, .lede, .hint, small, h1, h2, h3, .ql")) continue;
    const bx = el.closest(BTN); if (!bx || !vis(bx)) continue;
    if (bx !== el && (bx.textContent || "").trim() !== (el.textContent || "").trim()) continue;   // a label-only button, chip or pill (rows with a title and a description wrap on purpose; so do Settings rows, the full-width row on Today and a food's own name)
    if (!filled(bx) && !bordered(bx) && bx.matches("button")) continue;   // a plain text link has no box to burst
    if (bx.matches(".linkbtn, .inl, .dr, .srow, .t6pz, .fz-rc") || bx.closest("p, .sub, .hint")) continue;
    if (lines(el) > 1) out.wrap.push(name(el) + " wraps to " + lines(el) + " lines inside " + name(bx));
  }
  // 9c. centred boxes: what is inside sits in the middle (equal space left and right). A plain text button has no box to be centred in
  for (const el of all){
    const cs = getComputedStyle(el), flexC = /flex/.test(cs.display) && /center/.test(cs.justifyContent) && !/column/.test(cs.flexDirection);
    const txC = cs.textAlign === "center" && !/flex|grid/.test(cs.display);
    if (!(flexC || txC) || !(filled(el) || bordered(el)) || !(el.matches(BTN) || (rad(el) >= 6 && el.getBoundingClientRect().width < 280))) continue;
    if (el.closest(".seg, .mseg, .segsw, .pa-seg") && !el.matches("button")) continue;
    const q = el.getBoundingClientRect();
    let L = Infinity, R = -Infinity;
    const tr = textRect(el); if (tr && tr.width > 0){ L = Math.min(L, tr.left); R = Math.max(R, tr.right); }
    [...el.children].filter(shown).forEach(k => { if (/absolute|fixed/.test(getComputedStyle(k).position)) return; const kr = k.getBoundingClientRect(); L = Math.min(L, kr.left); R = Math.max(R, kr.right); });
    if (!isFinite(L) || (R - L) > q.width - 4) continue;
    const gl = L - q.left, gr = q.right - R;
    if (Math.abs(gl - gr) > 2.5) out.centre.push(name(el) + " is " + Math.round(gl) + "px from the left and " + Math.round(gr) + "px from the right");
  }
  // 9d. an icon beside a single line of text is level with it
  for (const el of all){
    const cs = getComputedStyle(el); if (!/flex/.test(cs.display) || /column/.test(cs.flexDirection)) continue;
    const kids = [...el.children].filter(shown).filter(k => !/absolute|fixed/.test(getComputedStyle(k).position)); if (kids.length < 2) continue;
    const ic = kids.find(k => (k.matches("svg, img, .ico, i") || k.querySelector(":scope > svg:only-child")) && k.getBoundingClientRect().width <= 44 && !k.textContent.trim());
    if (!ic) continue;
    const tx = kids.find(k => k !== ic && ownText(k).length && lines(k) === 1 && !k.matches("svg") && !(el.matches(".stk") && k.matches("span"))); if (!tx) continue;   // .stk (fitRows, Dec 27): the value sits under its title on purpose, so the title is the label
    const a = ic.getBoundingClientRect(), r = textRect(tx); if (!r || r.height > lh(tx) * 1.6 || tx.getBoundingClientRect().height > lh(tx) * 1.6 && !tx.matches("button")) continue;
    const dy = (a.top + a.bottom) / 2 - (r.top + r.bottom) / 2;
    if (Math.abs(dy) > (document.documentElement.dataset.tz ? 3 : 1.5)) out.icony.push(name(el) + " icon sits " + dy.toFixed(1) + "px " + (dy > 0 ? "below" : "above") + " its label centre");
  }
  // 9e. tiles in one row: equal height, equal width in an even grid, numbers on one baseline
  const parents = new Set(all.map(e => e.parentElement).filter(Boolean));
  for (const par of parents){
    const cards = [...par.children].filter(k => vis(k) && (filled(k) || bordered(k)) && rad(k) >= 6 && !/absolute|fixed|sticky/.test(getComputedStyle(k).position) && !/pill|chip|atile|badge/.test(k.className));
    if (cards.length < 2) continue;
    const rows = []; cards.forEach(k => { const r = k.getBoundingClientRect(), row = rows.find(x => Math.abs(x.top - r.top) < 2.5); if (row) row.k.push(k); else rows.push({top: r.top, k: [k]}); });
    const pcs = getComputedStyle(par), tracks = pcs.display === "grid" ? [...new Set(pcs.gridTemplateColumns.split(" "))] : [];
    for (const row of rows){
      if (row.k.length < 2) continue;
      const hs = row.k.map(k => k.getBoundingClientRect().height), ws = row.k.map(k => k.getBoundingClientRect().width);
      if (Math.max(...hs) - Math.min(...hs) > 1.5) out.tiles.push(name(par) + " row of " + row.k.length + " has heights " + hs.map(Math.round).join("/"));
      if (tracks.length === 1 && row.k.length === pcs.gridTemplateColumns.split(" ").length && Math.max(...ws) - Math.min(...ws) > 2) out.tiles.push(name(par) + " grid row has widths " + ws.map(Math.round).join("/"));
      const big = row.k.map(k => { let best = null; k.querySelectorAll("*").forEach(x => { if (!ownText(x).length || !vis(x)) return; const f = parseFloat(getComputedStyle(x).fontSize); if (!best || f > best.f) best = {f, x}; }); return best; });
      if (big.every(Boolean) && big[0].f >= 15 && big.every(x => Math.abs(x.f - big[0].f) < .5)){
        const bs = big.map(x => { const r = textRect(x.x); return r ? r.bottom : null; });
        if (bs.every(v => v != null) && Math.max(...bs) - Math.min(...bs) > 1.5) out.base.push(name(par) + " numbers sit at " + bs.map(Math.round).join("/") + " (not one line): " + big.map(x => (x.x.textContent || "").trim().slice(0, 8)).join(" | "));
      }
    }
  }
  // 9f. stacked cards: same gap between each pair, same inside padding for the same kind of card
  for (const par of parents){
    const kids = [...par.children].filter(vis);
    const isCard = k => (filled(k) || bordered(k)) && rad(k) >= 8 && k.getBoundingClientRect().width > par.getBoundingClientRect().width * .6 && !/absolute|fixed|sticky/.test(getComputedStyle(k).position) && !k.matches("button, .seg, .mseg, .segsw, .pa-seg");
    const gaps = [];
    for (let i = 0; i + 1 < kids.length; i++) if (isCard(kids[i]) && isCard(kids[i + 1])){ const a = kids[i].getBoundingClientRect(), c = kids[i + 1].getBoundingClientRect(); if (c.top >= a.bottom - 1 && Math.abs(c.left - a.left) < 2) gaps.push(Math.round((c.top - a.bottom) * 10) / 10); }
    if (gaps.length >= 2 && Math.max(...gaps) - Math.min(...gaps) > 2) out.gaps.push(name(par) + " has gaps " + gaps.join("/") + " between its cards");
  }
  for (const v of document.querySelectorAll(".view")){
    const cs = [...v.querySelectorAll("section.card")].filter(vis).filter(k => !k.parentElement.closest("section.card") && !fixed(k));
    const by = {}; cs.forEach(k => { const c = getComputedStyle(k), key = k.className.trim() + (k.firstElementChild && k.firstElementChild.matches(".card-h, .ph") ? " (with a header row)" : ""); (by[key] = by[key] || []).push([parseFloat(c.paddingLeft), parseFloat(c.paddingRight), parseFloat(c.paddingTop), parseFloat(c.paddingBottom), k]); });
    for (const [key, a] of Object.entries(by)){ if (a.length < 2) continue; for (let i = 0; i < 4; i++){ const vals = a.map(x => x[i]); if (Math.max(...vals) - Math.min(...vals) > 1){ out.pad.push("section." + key + " " + ["left", "right", "top", "bottom"][i] + " padding " + vals.join("/") + " (" + name(a[0][4]) + ")"); break; } } }
  }
  return out;
});
const tabbar = p => p.evaluate(() => {
  const bar = document.getElementById("tabbar"), W = innerWidth, out = [], bs = [...bar.querySelectorAll("button")].filter(b => !b.hidden && b.getBoundingClientRect().width > 0);
  if (!bs.length) return ["the tab bar isn't showing"];
  const rs = bs.map(b => b.getBoundingClientRect()), ws = rs.map(r => r.width);
  if (Math.max(...ws) - Math.min(...ws) > 1) out.push("slots are not the same width: " + ws.map(Math.round));
  // the middle tab is the M with no word (Boss, Dec 28): centred in its slot both ways, still named Today
  const mid = bs.find(b => b.classList.contains("tb-today"));
  if (mid){ const r = mid.getBoundingClientRect(), i = mid.querySelector(".ic").getBoundingClientRect(); if (mid.querySelector("span") || mid.getAttribute("aria-label") !== "Today") out.push("the middle tab should have no word and be named Today");
    if (Math.abs((i.top + i.bottom) / 2 - (r.top + r.bottom) / 2) > 1 || Math.abs((i.left + i.right) / 2 - (r.left + r.right) / 2) > 1) out.push("the M is not centred in the middle tab"); if (r.height < 43.5) out.push("the middle tab is " + Math.round(r.height) + " px tall"); }
  bs.forEach((b, i) => { if (b === mid) return; const sp = b.querySelector("span"), ic = b.querySelector(".ic"), sr = sp.getBoundingClientRect(), ir = ic.getBoundingClientRect(), r = rs[i], lh = parseFloat(getComputedStyle(sp).lineHeight) || 12, nm = sp.textContent;
    if (sr.height > lh * 1.5) out.push(nm + " wraps onto two lines");
    if (sp.scrollWidth > sp.clientWidth + 1) out.push(nm + " is cut off (" + sp.scrollWidth + " in " + sp.clientWidth + ")");
    if (sr.left < r.left - .5 || sr.right > r.right + .5) out.push(nm + " sticks out of its slot");
    if (Math.abs((sr.left + sr.right) / 2 - (ir.left + ir.right) / 2) > 1) out.push(nm + " label is not centred under its icon");
    if (Math.abs((ir.left + ir.right) / 2 - (r.left + r.right) / 2) > 1) out.push(nm + " icon is not centred in its slot");
    if (r.height < 44 - .5) out.push(nm + " tap target is " + Math.round(r.height) + " px tall"); if (r.width < 44 - .5 && W > 360) out.push(nm + " tap target is " + Math.round(r.width) + " px wide"); });
  const labs = bs.filter(b => b !== mid).map(b => Math.round(b.querySelector("span").getBoundingClientRect().top)), lab = [...new Set(labs)];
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
const ENV = process.env, FULL = !!ENV.FULL;
const list = (v, d) => v ? String(v).split(",") : d;
const ALL_SCEN = Object.keys(SCEN);
// the standard set: the original grid on the base member, plus every other member at phone widths, narrow phones and big text
const RUNS = [];
const add = (scen, view, theme, text) => RUNS.push({scen, view, theme, text});
if (ENV.ONLY || ENV.W || ENV.THEME || ENV.TEXT || FULL){
  for (const sc of list(ENV.ONLY, ALL_SCEN)) for (const w of list(ENV.W, FULL ? ["320", "390", "430", "1280"] : ["390"])) for (const th of list(ENV.THEME, ["dark", "light"])) for (const tx of list(ENV.TEXT, FULL ? ["1", "1.15"] : ["1"])) add(sc, w, th, +tx);
} else if (ENV.CI){
  // pull requests (design-checks.yml): the fast set. A new member (with the founding card), a member mid-plan, the owner's view;
  // phone 320 and 390, Dark and Light. The full set is `FULL=1 node tests/layout_check.mjs`, run by hand.
  for (const sc of ["new", "base"]) for (const w of ["320", "390"]) for (const th of ["dark", "light"]) add(sc, w, th, 1);
  add("owner", "390", "dark", 1); add("owner", "320", "light", 1);
} else {
  for (const w of ["390", "1280"]) for (const th of ["dark", "light"]) add("base", w, th, 1);
  for (const w of ["320", "430"]) add("base", w, "dark", 1);
  add("base", "390", "dark", 1.15); add("base", "320", "light", 1.15);
  for (const sc of ALL_SCEN.filter(s => s !== "base")){ add(sc, "390", "dark", 1); add(sc, "320", "light", 1.15); }
}
const NEWCHECKS = [["outside", "no letters outside their box"], ["fixedside", "header, bars and pop-ups stay inside the screen"], ["spill", "text stays inside its own cell"], ["pressed", "text and icons keep room inside their box"], ["linegap", "even line spacing in paragraphs"], ["trunc", "no label cut with an ellipsis"], ["wrap", "no label wrapping inside a button, chip or pill"], ["centre", "boxes are centred"],
  ["icony", "icons level with their label"], ["tiles", "tiles in a row are the same size"], ["base", "numbers on one baseline"], ["gaps", "even gaps between stacked cards"], ["pad", "same padding on the same cards"]];
const OWNER_ONLY = [["Members (owner)", p => GO(p, "members")], ["Reported problems (owner)", p => GO(p, "set-reports")]];
async function run(R){
  const view = R.view, theme = R.theme === "light" ? "light" : null, W = VIEWS[view].viewport.width, phone = W < 500;
  const tag = [R.scen, (theme ? "Light" : "Dark"), W + "px", R.text !== 1 ? "text x" + R.text : ""].filter(Boolean).join(", ");
  const S = await open(view, theme, R.scen, R.text), res = [];
  const T = (ok, nm, extra) => res.push([ok, tag + ", " + nm, extra]);
  const screens = R.scen === "setup" ? SCREENS.slice(0, 7) : [...SCREENS, ...(R.scen === "owner" ? OWNER_ONLY : [])];
  for (const [nm, go] of screens){
    await clear(S.p); await go(S.p); await S.p.waitForTimeout(600); await S.p.evaluate(() => scrollTo(0, 0)); await S.p.waitForTimeout(100);
    const m = await measure(S.p), n = await measure2(S.p);
    await S.p.evaluate(() => scrollTo(0, document.scrollingElement.scrollHeight)); await S.p.waitForTimeout(200);
    const e = await measure(S.p), n2 = await measure2(S.p);
    const g = k => uniq([...m[k], ...e[k]]), side = g("side"), over = g("overlap"), clip = g("clip"), small = g("small"), flush = g("flush"), under = uniq(m.under), edge = g("edge");
    T(m.scrollW <= W + 1 && !side.length, nm + ": nothing sticks out past the edge", "page " + m.scrollW + " wide; " + side.slice(0, 6).join(" | "));
    const st = await S.p.evaluate(strayBoxes); T(!st.length, nm + ": every box stays inside its row, its sheet and the button's width", st.slice(0, 6).join(" | "));
    // no plan yet ("setup"): the plan builder shows and the tab bar is hidden on purpose
    if ((nm === "Today" || nm === "Food") && R.scen !== "setup"){ const tb = await tabbar(S.p); T(!tb.length, nm + ": the tab bar is laid out cleanly", tb.slice(0, 6).join(" | ")); }
    T(!over.length, nm + ": no rows or cards on top of each other", over.slice(0, 6).join(" | "));
    T(!clip.length, nm + ": no text cut off by its card", clip.slice(0, 6).join(" | "));
    T(!flush.length, nm + ": no text pressed against the edge of its card", flush.slice(0, 6).join(" | "));
    T(!under.length, nm + ": nothing starts under the header", under.slice(0, 6).join(" | "));
    T(!edge.length, nm + ": cards line up on both edges", edge.slice(0, 6).join(" | "));
    if (phone) T(!small.length, nm + ": tap targets at least 24 px tall", small.slice(0, 6).join(" | "));
    if (e.room && !e.room.sheet) T(e.room.atEnd, nm + ": the screen scrolls to its end", "it stopped before the end");
    if (e.room && !e.room.sheet) T(e.room.lastBottom <= e.room.barTop - 4, nm + ": the end of the screen scrolls clear of the bars", "last content ends at " + e.room.lastBottom + ", bars start at " + e.room.barTop);
    for (const [k, label] of NEWCHECKS){ if (R.text !== 1 && /^(wrap|centre|pressed|spill)$/.test(k)) continue;   // enlarged text may wrap a label or fill a box on purpose; those four are judged at normal size
      const a = uniq([...n[k], ...n2[k]]); T(!a.length, nm + ": " + label, a.slice(0, 6).join(" | ")); }
  }
  T(!S.errs.length, "no page errors" + (S.errs.length ? ": " + S.errs.slice(0, 3).join(" | ") : ""));
  await S.ctx.close();
  return res;
}
// a few runs at once; each is its own browser window
const queue = [...RUNS], results = [];
await Promise.all(Array.from({length: +ENV.JOBS || 4}, async () => { while (queue.length){ const R = queue.shift(); results.push(await run(R)); } }));
for (const [ok, nm, extra] of results.flat()){ if (ok && !ENV.VERBOSE) continue; t(ok, nm, extra); }
console.log(results.flat().length + " checks over " + RUNS.length + " runs (" + RUNS.map(r => r.scen + "/" + r.view + "/" + r.theme + (r.text !== 1 ? "/x" + r.text : "")).join(" ") + ")");
await b.close(); srv.close();
console.log(bad ? bad + " layout problems" : "layout: all checks pass"); process.exit(bad ? 1 : 0);
