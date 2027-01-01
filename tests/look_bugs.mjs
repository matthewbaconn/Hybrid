// Three look bugs (Dec 27, 2026, Hybrid #970): the Servings buttons had the browser's gray outline, the loading bars and the
// remove X on a meal photo couldn't be seen, the chosen serving looked like the others, and Finish on the red button must be white.
// 320 and 390 wide, light and dark. A stand-in API, no live data. Run: node tests/look_bugs.mjs   SHOTS=<folder> saves pictures.
import fs from "node:fs"; import path from "node:path"; import http from "node:http"; import {fileURLToPath} from "node:url";
import {createRequire} from "node:module";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(ROOT, "package.json")); const {chromium} = require("playwright");
let fails = 0; const ok = (c, m, d) => { if (c) console.log("ok   " + m); else { fails++; console.log("FAIL " + m + (d !== undefined ? "  " + JSON.stringify(d) : "")); } };
const TYPES = {".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".wasm": "application/wasm", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".json": "application/json", ".woff2": "font/woff2"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html"; const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()){ r.writeHead(404); return r.end(); }
  r.writeHead(200, {"Content-Type": TYPES[path.extname(f)] || "application/octet-stream"}); fs.createReadStream(f).pipe(r); });
await new Promise(r => srv.listen(0, "127.0.0.1", r)); const ORIGIN = "http://127.0.0.1:" + srv.address().port;
const day = n => { const d = new Date(Date.now() + n * 864e5); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const PROFILE = {name: "Casey", goal: "half", start: day(-9), raceDate: day(70), weekly: 20, longest: 8, prDist: "10k", prSec: 2910, weight: 178, lifts: 2, liftExp: "Some", days: [0, 1, 2, 3, 4, 5, 6], longDay: 6};
const FOOD = [{id: "f1", date: day(0), meal: "Breakfast", name: "Oatmeal with berries", cal: 420, protein: 14, carbs: 70, fat: 9}, {id: "f2", date: day(0), meal: "Lunch", name: "Chicken rice bowl", cal: 680, protein: 45, carbs: 80, fat: 16},
  {id: "f3", date: day(-1), meal: "Dinner", name: "Salmon and potatoes", cal: 720, protein: 42, carbs: 60, fat: 30}];
const plate = p => p.evaluate(() => { const c = document.createElement("canvas"); c.width = c.height = 300; const x = c.getContext("2d"); x.fillStyle = "#e9e2d0"; x.fillRect(0, 0, 300, 300); x.fillStyle = "#c58b3a"; x.fillRect(90, 100, 120, 80); return c.toDataURL("image/jpeg").split(",")[1]; })
  .then(b => ({name: "plate.jpg", mimeType: "image/jpeg", buffer: Buffer.from(b, "base64")}));
let hold = 200;
const b = await chromium.launch(), errs = [];
async function open({theme = "dark", w = 393, h = 852, food = FOOD, profile = PROFILE, ai = true, scale = 1} = {}){
  const ctx = await b.newContext({viewport: {width: w, height: h}, isMobile: true, hasTouch: true, deviceScaleFactor: scale}), p = await ctx.newPage(); p.on("pageerror", e => errs.push(String(e)));
  let nid = 10; const seen = {analyze: 0, off: 0, posts: []};
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  await p.route(/world\.openfoodfacts\.org/, r => { seen.off++; return r.fulfill({json: {status: 1, product: {product_name: "Rye crackers", brands: "Nordic", serving_size: "2 crackers", nutriments: {"energy-kcal_serving": 90, proteins_serving: 3, carbohydrates_serving: 17, fat_serving: 1}}}}); });
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, async r => { const u = new URL(r.request().url()), m = r.request().method();
    if (u.pathname === "/api/me") return r.fulfill({json: {user: {id: "u1", name: "Casey", email: "c@t.test", terms_at: "2026-11-01T00:00:00Z"}, profile, activities: [], health: [], food,
      features: {ask: ai}, ai: {on: ai, asked: true, needs: false, available: true}, coach: ai, strava: {available: true, connected: false}}});
    if (u.pathname === "/api/food" && m === "GET") return r.fulfill({json: {food}});
    if (u.pathname === "/api/food/analyze"){ seen.analyze++; await new Promise(z => setTimeout(z, hold)); return r.fulfill({json: {items: [{name: "Two eggs", cal: 140, protein: 12, carbs: 1, fat: 10}, {name: "Toast", cal: 160, protein: 5, carbs: 28, fat: 2}], note: ""}}); }
    if (u.pathname === "/api/food" && m === "POST"){ const j = JSON.parse(r.request().postData()); seen.posts.push(j); return r.fulfill({json: {items: j.items.map(x => ({...x, id: "f" + (++nid), meal: j.meal, date: j.date}))}}); }
    return r.fulfill({json: {}}); });
  await ctx.addInitScript(th => { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-ftour", "1"); localStorage.setItem("hy-theme", th); }, theme);
  await p.goto(ORIGIN + "/index.html#food"); await p.waitForSelector("#tabbar:not([hidden])", {timeout: 15000});
  if (!await p.$(".fz")) { await p.click('#tabbar [data-tab="food"]'); }
  await p.waitForSelector(".fz", {timeout: 10000}); await p.waitForTimeout(600);
  return {p, ctx, seen}; }

const lum = c => { const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }; return .2126 * f(c[0]) + .7152 * f(c[1]) + .0722 * f(c[2]); };
const ratio = (x, y) => { const a = lum(x), c = lum(y); return (Math.max(a, c) + .05) / (Math.min(a, c) + .05); };
// colours as painted: a see-through one is laid over what is behind it
const paint = (p, sel) => p.evaluate(sel => { const cv = document.createElement("canvas"); cv.width = cv.height = 1; const x = cv.getContext("2d", {willReadFrequently: true});
  const over = list => { x.clearRect(0, 0, 1, 1); list.forEach(c => { x.fillStyle = c; x.fillRect(0, 0, 1, 1); }); return [...x.getImageData(0, 0, 1, 1).data].slice(0, 3); };
  return [...document.querySelectorAll(sel)].map(e => { const up = []; for (let n = e; n; n = n.parentElement) up.unshift(getComputedStyle(n).backgroundColor); const s = getComputedStyle(e);
    return {text: e.textContent.trim(), on: e.getAttribute("aria-pressed") === "true", border: s.borderTopStyle === "none" ? 0 : parseFloat(s.borderTopWidth), fg: over([...up, s.color]), bg: over(up), behind: over(up.slice(0, -1)), op: +s.opacity, h: e.getBoundingClientRect().height}; }); }, sel);
for (const theme of ["dark", "light"]) for (const w of [320, 390]){
  const at = theme + " " + w + ": "; hold = 4000; const {p, ctx} = await open({theme, w, h: 844, scale: process.env.SHOTS ? 2 : 1});
  const snap = n => process.env.SHOTS ? p.screenshot({path: path.join(process.env.SHOTS, n + "-" + theme + "-" + w + ".png")}) : null;
  await p.setInputFiles("#fz-photo", await plate(p)); await p.waitForTimeout(900);
  for (const act of ["faiconsent", "fadd"]) if (!await p.$(".fadd .skc") && await p.isVisible('.sheet.fadd [data-act="' + act + '"]')) { await p.click('.sheet.fadd [data-act="' + act + '"]'); await p.waitForTimeout(300); }
  await p.waitForSelector(".fadd .skc .sk", {timeout: 5000});
  // the lowest contrast the bars reach through one whole pulse
  let low = 99; for (let i = 0; i < 12; i++){ for (const s of await paint(p, ".fadd .skc .sk")) low = Math.min(low, ratio(s.bg.map((v, k) => v * s.op + s.behind[k] * (1 - s.op)), s.behind)); await p.waitForTimeout(130); }
  ok(low >= 1.15, at + "loading bars show against the sheet through the whole pulse", +low.toFixed(2)); await snap("loading");
  const [x] = await paint(p, ".fadd .thumb button"); ok(x && ratio(x.fg, x.bg) >= 4.5, at + "the X reads on its button (4.5:1)", x);
  // the button's own fill has to show on any photo, so it must be solid
  ok(await p.evaluate(() => { const c = getComputedStyle(document.querySelector(".fadd .thumb button")).backgroundColor; return /^rgb\(/.test(c); }), at + "the X sits on a solid button, whatever the photo");
  await p.waitForSelector(".fa-srv button", {timeout: 9000}); const sv = await paint(p, ".fa-srv button"); await snap("servings");
  ok(sv.length === 4 && sv.every(s => s.border === 0), at + "Servings buttons have no gray outline", sv.map(s => s.border));
  ok(sv.every(s => ratio(s.fg, s.bg) >= 4.5), at + "Servings numbers read (4.5:1)", sv.map(s => +ratio(s.fg, s.bg).toFixed(1)));
  ok(sv.every(s => s.h >= 44), at + "Servings buttons are big enough to tap (44px)", sv.map(s => s.h));
  const on = sv.find(s => s.on), off = sv.find(s => !s.on); ok(on && off && ratio(on.bg, off.bg) >= 3, at + "the chosen serving looks different (3:1)", [on, off]);
  // the workout player's Finish, drawn with the app's own styles
  const fin = await p.evaluate(() => { const d = document.createElement("div"); d.className = "pl-btns"; d.innerHTML = '<button type="button">Pause</button><button type="button">Next</button><button type="button" class="pl-end lb">Finish</button>'; document.body.append(d); return 1; }) && (await paint(p, ".pl-end.lb"))[0];
  ok(ratio(fin.fg, fin.bg) >= 4.5 && lum(fin.fg) > .9, at + "Finish is white on red", fin);
  await ctx.close(); }
ok(!errs.length, "no app errors", errs.slice(0, 3));
await b.close(); srv.close(); console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
