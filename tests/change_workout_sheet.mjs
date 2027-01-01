// Change workout sheet looks finished in Light, Dark and the iPhone app (Dec 11, 2026, Matthew: "This needs to look better").
// Before: in Light the Type, Name, Distance, Time and Steps boxes were white on the white sheet (they read as loose text), the
// Pick one / Your own switch was two flat blocks, the search had no box, every option card looked the same, the
// "sets × reps" hint hung under the button and the button sat after a big gap. Checks: every box is filled (a different
// colour from the sheet), the chosen side of the pill switch is white (never brand red), each option leads with its type's
// icon, the hint lives inside the Steps box, the main button is held in the sheet's footer and in view on a small iPhone,
// and saving your own workout still works. Fake member and a mocked API only.
// Run: node tests/change_workout_sheet.mjs   (SHOTS=<dir> also saves light/dark pictures of both tabs)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
import "../plan.js";
const HP = globalThis.HP;
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const T = {".html": "text/html", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json", ".webp": "image/webp"};
const CHOSEN = {dark: "rgb(246, 242, 235)", light: "rgb(9, 10, 13)"};   // --ink in each look: the same as every other chosen pill
const PORT = +process.env.PORT || 8163, SHOTS = process.env.SHOTS ? path.resolve(process.env.SHOTS) : null;
if (SHOTS) fs.mkdirSync(SHOTS, {recursive: true});
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": T[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(PORT);
let bad = 0; const t = (ok, name, extra) => { console.log((ok ? "ok   " : "FAIL ") + name + (ok || !extra ? "" : "\n     " + extra)); if (!ok) bad++; };
const day = n => { const d = new Date(Date.now() + n * 864e5); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const TODAY = day(0), monday = n => { const d = new Date(Date.now() + n * 864e5); return day(n - (d.getDay() + 6) % 7); };
const base = {name: "T", goal: "half", start: monday(-9), raceDate: day(70), goalSec: 6240, weekly: 20, longest: 8, prDist: "10k", prSec: 2910, weight: 178, goalWeight: 172, lifts: 2, liftExp: "Some", days: [0, 1, 2, 3, 4, 5, 6], longDay: 6};
const plan0 = HP.buildPlan(base, TODAY), days = plan0.weeks.flatMap(w => w.days).filter(d => d.date > TODAY && d.date <= day(13));
const keyOf = type => { for (const d of days){ const i = d.sessions.findIndex(s => s.type === type); if (i >= 0) return d.date + "-" + i; } return null; };
const easyKey = keyOf("easy"), liftKey = keyOf("lift");
t(easyKey && liftKey, "the test plan has an easy run and a strength day in the next two weeks");
const ME = {user: {id: "u1", name: "Tess", email: "t@t.test", terms_at: "2026-11-01T00:00:00Z"}, profile: base, activities: [], done: [], health: [], weights: [],
  features: {ready2: true}, ai: {on: true, asked: true, needs: false, available: true}, coach: true,
  garmin: {available: true, connected: false, last_push: null}, strava: {available: true, connected: false}};
const b = await chromium.launch();
async function open(theme, {native = false, w = 390, h = 844} = {}){
  const ctx = await b.newContext({viewport: {width: w, height: h}, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: theme}), p = await ctx.newPage(), errs = [];
  p.on("pageerror", e => errs.push(e.message));
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  let puts = 0;
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => { const pn = new URL(r.request().url()).pathname; if (r.request().method() === "PUT") puts++; r.fulfill({json: pn === "/api/me" ? ME : {}}); });
  await ctx.addInitScript(([th, nat]) => { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-ftour", "1"); localStorage.setItem("hy-theme", th);
    if (nat) window.Capacitor = {isNativePlatform: () => true, getPlatform: () => "ios", Plugins: {}}; }, [theme, native]);
  await p.goto("http://localhost:" + PORT + "/index.html"); await p.waitForTimeout(2000);
  return {p, ctx, errs, puts: () => puts};
}
async function openSheet(p, key){
  await p.evaluate(k => { const b = document.createElement("button"); b.dataset.act = "chgopen"; b.dataset.key = k; document.querySelector(".view").appendChild(b); b.click(); }, key);
  await p.waitForSelector(".sheet.chg"); await p.waitForTimeout(600);
}
const look = p => p.evaluate(() => {
  const sh = document.querySelector(".sheet.chg"), bg = e => getComputedStyle(e).backgroundColor, sheetBg = bg(sh);
  const sel = sh.querySelector('.chgtabs button[aria-pressed="true"]');
  const boxes = [...sh.querySelectorAll("label.f input, label.f select, label.f textarea, .cw-search input")].map(e => ({id: e.id, bg: bg(e), r: parseFloat(getComputedStyle(e).borderTopLeftRadius)}));
  const cards = [...sh.querySelectorAll(".mvo")].map(c => ({icon: !!c.querySelector(".cw-ic svg path, .cw-ic svg circle"), left: parseFloat(getComputedStyle(c).borderLeftWidth)}));
  const foot = sh.querySelector(".cw-foot"), main = foot && foot.querySelector('[data-act="chgown"]');
  const fr = main && main.getBoundingClientRect();
  return {sheetBg, sel: sel && {bg: bg(sel), text: sel.textContent}, track: parseFloat(getComputedStyle(sh.querySelector(".chgtabs")).borderTopLeftRadius),
    boxes, cards, footPos: foot && getComputedStyle(foot).position, mainInFoot: !!main, mainVisible: !!fr && fr.bottom <= innerHeight + 1 && fr.top >= 0,
    looseHint: [...sh.querySelectorAll("p.fine")].some(x => /sets × reps/.test(x.textContent)), steps: (sh.querySelector("#co-steps") || {}).placeholder || "",
    native: document.documentElement.classList.contains("native-ios")};
});
for (const theme of ["light", "dark"]) {
  const {p, ctx, errs, puts} = await open(theme);
  await openSheet(p, easyKey);
  let L = await look(p);
  t(L.sel && L.sel.bg === CHOSEN[theme] && /Pick one/.test(L.sel.text), theme + ": the chosen side of the switch is Bone (Night in Light)", JSON.stringify(L.sel));
  t(L.track >= 20, theme + ": the switch is a pill", "radius " + L.track);
  t(L.boxes.length === 1 && L.boxes[0].id === "chg-q" && L.boxes[0].bg !== L.sheetBg, theme + ": the search box is filled, not drawn on the bare sheet", JSON.stringify(L.boxes) + " sheet " + L.sheetBg);
  t(L.cards.length >= 2 && L.cards.every(c => c.icon && c.left === 0), theme + ": every option leads with its type's icon, no grey side bar", JSON.stringify(L.cards));
  if (SHOTS) await p.screenshot({path: path.join(SHOTS, theme + "-pick-one.png")});
  await p.click('.chgtabs [data-k="own"]'); await p.waitForTimeout(400);
  L = await look(p);
  t(L.sel && L.sel.bg === CHOSEN[theme] && /Your own/.test(L.sel.text), theme + ": Your own shows as chosen in Bone (Night in Light)", JSON.stringify(L.sel));
  t(L.boxes.length === 5 && L.boxes.every(x => x.bg !== L.sheetBg && x.bg !== "rgba(0, 0, 0, 0)" && x.r >= 10), theme + ": Type, Name, Distance, Time and Steps are filled, rounded boxes", JSON.stringify(L.boxes) + " sheet " + L.sheetBg);
  t(!L.looseHint && /Back squat 4 × 5/.test(L.steps), theme + ": the sets × reps hint is inside the Steps box, not under the button", L.steps);
  t(L.mainInFoot && L.footPos === "sticky" && L.mainVisible, theme + ": Use my workout is held at the bottom of the sheet, in view", JSON.stringify({f: L.footPos, v: L.mainVisible}));
  if (SHOTS) await p.screenshot({path: path.join(SHOTS, theme + "-your-own.png")});
  // the strength day's Exercises tab gets the same icons
  await p.click('[data-act="close"]'); await p.waitForTimeout(400);
  await openSheet(p, liftKey); await p.click('.chgtabs [data-k="ex"]'); await p.waitForTimeout(300);
  L = await look(p);
  t(L.cards.length >= 2 && L.cards.every(c => c.icon), theme + ": the strength day's exercise list has the strength icon", JSON.stringify(L.cards));
  // saving your own workout still works from the footer button
  await p.click('.chgtabs [data-k="own"]'); await p.waitForTimeout(300);
  await p.fill("#co-title", "Track 400s with the club"); await p.click('.cw-foot [data-act="chgown"]'); await p.waitForTimeout(700);
  t(!(await p.$(".sheet.chg")) && puts() >= 1, theme + ": Use my workout saves and closes the sheet", "puts " + puts());
  t(!errs.length, theme + ": no page errors", errs.join(" | "));
  await ctx.close();
}
// the iPhone app, on the smallest iPhone: the button stays in view on Your own
for (const theme of ["light", "dark"]) {
  const {p, ctx, errs} = await open(theme, {native: true, w: 375, h: 667});
  await openSheet(p, easyKey); await p.click('.chgtabs [data-k="own"]'); await p.waitForTimeout(400);
  const L = await look(p);
  t(L.native && L.mainInFoot && L.mainVisible, "iPhone app (" + theme + ", iPhone SE size): Use my workout is in view without scrolling", JSON.stringify({n: L.native, v: L.mainVisible}));
  if (SHOTS) await p.screenshot({path: path.join(SHOTS, "iphone-app-" + theme + "-your-own.png")});
  t(!errs.length, "iPhone app (" + theme + "): no page errors", errs.join(" | "));
  await ctx.close();
}
// the iPhone app: the title and the X stay as the list scrolls, and the list goes under both
for (const theme of ["light", "dark"]) {
  const {p, ctx} = await open(theme, {native: true, w: 375, h: 667});
  await openSheet(p, easyKey); await p.evaluate(() => { document.querySelector(".sheet.chg").scrollTop = 170; }); await p.waitForTimeout(300);
  const r = await p.evaluate(() => { const s = document.querySelector(".sheet.chg"), b = s.getBoundingClientRect(), h = s.querySelector("h2").getBoundingClientRect(), x = s.querySelector(".btn.sx").getBoundingClientRect(), at = (a, c) => document.elementFromPoint(a, c);
    return {y: s.scrollTop, full: h.left <= b.left + 1 && h.right >= b.right - 1 && Math.abs(h.top - b.top) < 2, title: !!at(b.left + 60, h.top + h.height / 2)?.closest("h2"), x: !!at(x.left + 15, x.top + 15)?.closest(".sx"), inHead: x.top >= h.top && x.bottom <= h.bottom + 1}; });
  t(r.y > 50 && r.full && r.title && r.x && r.inHead, "iPhone app (" + theme + "): scrolled, the title and the X stay on top and cover nothing", JSON.stringify(r));
  if (SHOTS) await p.screenshot({path: path.join(SHOTS, "iphone-app-" + theme + "-scrolled.png")});
  await p.evaluate(() => { document.querySelector(".sheet.chg").scrollTop = 0; }); await p.waitForTimeout(200); if (SHOTS) await p.screenshot({path: path.join(SHOTS, "iphone-app-" + theme + "-top.png")});
  await ctx.close();
}
await b.close(); srv.close();
console.log(bad ? bad + " FAILED" : "ALL PASS"); process.exit(bad ? 1 : 0);
