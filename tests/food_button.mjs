// Add food from Today (Dec 8, Matthew: "when you hit the food button it gives you three options like either like scan a bar code
// or something and then put the food in manually or just scan the food and then after you do either one of those, it goes
// straight to your food diary and that shows up after you enter it"). Checks, on a phone-sized page in dark and light:
//   - Today's Add food opens the Food tab with three choices (barcode, photo, enter it yourself) and a link to the rest
//   - a barcode photo is read (the app's own scanner) and, once added, the food is in the diary, lit up
//   - a food photo is read straight away (no extra tap) and lands in the diary
//   - typing it in lands in the diary; Close leaves the diary as it was; with the AI coach off the photo choice is hidden
// Test member; a local copy of the app; every API call answered by a stand-in. Run: node tests/food_button.mjs
// SHOTS=<folder> also saves phone pictures (Today, the three choices, the diary after adding) in both themes.
import fs from "node:fs"; import path from "node:path"; import http from "node:http"; import {fileURLToPath} from "node:url";
import {createRequire} from "node:module";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(ROOT, "package.json")); const {chromium} = require("playwright");
let fails = 0; const ok = (c, m, d) => { if (c) console.log("ok   " + m); else { fails++; console.log("FAIL " + m + (d !== undefined ? "  " + JSON.stringify(d) : "")); } };
const TYPES = {".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".wasm": "application/wasm", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".json": "application/json", ".woff2": "font/woff2"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html"; const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()){ r.writeHead(404); return r.end(); }
  r.writeHead(200, {"Content-Type": TYPES[path.extname(f)] || "application/octet-stream"}); fs.createReadStream(f).pipe(r); });
const PORT = 8347; await new Promise(r => srv.listen(PORT, r));
const day = n => { const d = new Date(Date.now() + n * 864e5); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const profile = {name: "Casey", goal: "half", start: day(-9), raceDate: day(70), weekly: 20, longest: 8, prDist: "10k", prSec: 2910, weight: 178, lifts: 2, liftExp: "Some", days: [0, 1, 2, 3, 4, 5, 6], longDay: 6};
// an EAN-13 barcode drawn in the page, as a phone photo of a package would hand it over
const EAN = "4006381333931";
const barcodePng = p => p.evaluate(code => {
  const L = ["0001101","0011001","0010011","0111101","0100011","0110001","0101111","0111011","0110111","0001011"], G = L.map(x => [...x].map(b => b === "0" ? "1" : "0").reverse().join("")),
    R = L.map(x => [...x].map(b => b === "0" ? "1" : "0").join("")), PAR = ["LLLLLL","LLGLGG","LLGGLG","LLGGGL","LGLLGG","LGGLLG","LGGGLL","LGLGLG","LGLGGL","LGGLGL"];
  const d = [...code].map(Number); let bits = "101"; for (let i = 1; i <= 6; i++) bits += (PAR[d[0]][i - 1] === "L" ? L : G)[d[i]]; bits += "01010"; for (let i = 7; i <= 12; i++) bits += R[d[i]]; bits += "101";
  const m = 4, q = 12 * m, c = document.createElement("canvas"); c.width = bits.length * m + 2 * q; c.height = 260; const x = c.getContext("2d");
  x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.fillStyle = "#000"; [...bits].forEach((b, i) => { if (b === "1") x.fillRect(q + i * m, 30, m, 200); });
  return c.toDataURL("image/png").split(",")[1]; }, EAN).then(b => ({name: "barcode.png", mimeType: "image/png", buffer: Buffer.from(b, "base64")}));
const plate = p => p.evaluate(() => { const c = document.createElement("canvas"); c.width = c.height = 400; const x = c.getContext("2d"); x.fillStyle = "#e9e2d0"; x.fillRect(0, 0, 400, 400);
  x.fillStyle = "#fff"; x.beginPath(); x.arc(200, 200, 160, 0, 7); x.fill(); x.fillStyle = "#c58b3a"; x.fillRect(130, 150, 140, 90); return c.toDataURL("image/jpeg").split(",")[1]; })
  .then(b => ({name: "plate.jpg", mimeType: "image/jpeg", buffer: Buffer.from(b, "base64")}));

const b = await chromium.launch(), errs = [];
async function open(theme, ai = true){
  const ctx = await b.newContext({viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true}), p = await ctx.newPage(); p.on("pageerror", e => errs.push(String(e)));
  let nid = 0; const seen = {analyze: 0, off: 0};
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  await p.route(/world\.openfoodfacts\.org/, r => { seen.off++; return r.fulfill({json: {status: 1, product: {product_name: "Rye crackers", brands: "Nordic", serving_size: "2 crackers", nutriments: {"energy-kcal_serving": 90, proteins_serving: 3, carbohydrates_serving: 17, fat_serving: 1}}}}); });
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, async r => { const u = new URL(r.request().url()), m = r.request().method();
    if (u.pathname === "/api/me") return r.fulfill({json: {user: {id: "u1", name: "Casey", email: "c@t.test", terms_at: "2026-11-01T00:00:00Z"}, profile, activities: [], health: [], food: [],
      ai: {on: ai, asked: true, needs: false, available: true}, coach: ai, strava: {available: true, connected: false}}});
    if (u.pathname === "/api/food/analyze"){ seen.analyze++; await new Promise(z => setTimeout(z, 300)); return r.fulfill({json: {items: [{name: "Toast with peanut butter", cal: 310, protein: 11, carbs: 30, fat: 16}], note: ""}}); }
    if (u.pathname === "/api/food" && m === "POST"){ const j = JSON.parse(r.request().postData()); return r.fulfill({json: {items: j.items.map(x => ({...x, id: "f" + (++nid), meal: j.meal, date: j.date}))}}); }
    return r.fulfill({json: {}}); });
  await ctx.addInitScript(th => { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-ftour", "1"); localStorage.setItem("hy-theme", th); }, theme);
  if (process.env.SLOW) await (await ctx.newCDPSession(p)).send("Emulation.setCPUThrottlingRate", {rate: +process.env.SLOW});
  await p.goto(`http://localhost:${PORT}/index.html#today`); await p.waitForSelector("#tabbar:not([hidden])", {timeout: 15000}); await p.waitForTimeout(700);
  return {p, ctx, seen}; }
const state = p => p.evaluate(() => { const sh = document.querySelector(".sheet.fadd"), cur = document.querySelector("#tabbar [aria-current]"), nw = document.querySelector(".fd-r.fd-new");
  const r = nw && nw.getBoundingClientRect();
  return {tab: cur ? cur.dataset.tab : null, sheet: !!sh, rows: sh ? [...sh.querySelectorAll(".slist .srow b")].map(x => x.textContent) : [], more: !!(sh && sh.querySelector('[data-act="fsmore"]')),
    capture: sh ? [...sh.querySelectorAll('input[type="file"]')].map(i => i.id + ":" + i.getAttribute("capture")) : [], diary: [...document.querySelectorAll(".fd-r .fd-n b")].map(x => x.textContent),
    lit: nw ? nw.querySelector(".fd-n b").textContent : null, litInView: !!r && r.top >= 0 && r.bottom <= innerHeight, err: sh ? (sh.querySelector(".err") || {}).textContent || "" : ""}; });
const SHOTS = process.env.SHOTS; if (SHOTS) fs.mkdirSync(SHOTS, {recursive: true});
const shot = (p, n) => SHOTS ? p.screenshot({path: path.join(SHOTS, n + ".png")}) : null;
// after Add: wait for the sheet to finish closing and the new food to be lit and scrolled to, however slow the machine (a fixed 700 ms caught the sheet mid-slide on GitHub, Dec 23)
const added = (p, re) => p.waitForFunction(re => { const n = document.querySelector(".fd-r.fd-new .fd-n b"); const r = n && n.closest(".fd-r").getBoundingClientRect(); return !document.querySelector(".sheet.fadd") && n && new RegExp(re).test(n.textContent) && r.top >= 0 && r.bottom <= innerHeight; }, re, {timeout: 8000, polling: 50}).catch(() => {}).then(() => p.waitForTimeout(400));
const addFood = p => p.click('.t6add[data-act="todayfood"] >> visible=true').then(() => p.waitForTimeout(500));

for (const theme of ["dark", "light"]){
  const T = theme === "dark" ? "Dark" : "Light";
  let {p, ctx, seen} = await open(theme);
  ok(await p.isVisible('.t6add[data-act="todayfood"] >> visible=true'), T + ": Today has an Add food button");
  if (SHOTS){ await p.waitForFunction(() => !document.getElementById("splash") || getComputedStyle(document.getElementById("splash")).opacity === "0", null, {timeout: 8000}).catch(() => {}); await p.waitForTimeout(800); await shot(p, theme + "-1-today"); }
  await addFood(p); await p.waitForTimeout(300); await shot(p, theme + "-2-choices"); let s = await state(p);
  ok(s.tab === "food" && s.sheet && s.rows.length === 3 && /barcode/i.test(s.rows[0]) && /photo/i.test(s.rows[1]) && /yourself/i.test(s.rows[2]) && s.more,
    T + ": it opens the Food tab with three choices: barcode, photo, enter it yourself", s);
  ok(s.capture.includes("food-barcode:environment") && s.capture.includes("food-photo:environment"), T + ": barcode and photo open the camera", s.capture);
  // 1. barcode: the app's own scanner reads it, then Add puts it in the diary
  await p.setInputFiles("#food-barcode", await barcodePng(p)); await p.waitForSelector('.sheet.fadd [data-act="bcadd"]', {timeout: 15000}).catch(() => {});
  s = await state(p); ok(seen.off === 1 && await p.isVisible('.sheet.fadd [data-act="bcadd"]'), T + ": a barcode photo is read and the product found", {seen, s});
  await p.click('.sheet.fadd [data-act="bcadd"]'); await added(p, "Rye crackers"); s = await state(p);
  ok(!s.sheet && s.tab === "food" && s.diary.some(x => /Rye crackers/.test(x)), T + ": barcode: added, and the food diary shows it", s);
  ok(/Rye crackers/.test(s.lit || "") && s.litInView, T + ": the new food is lit up and on screen", s); await shot(p, theme + "-3-diary");
  // 2. photo: read straight away, no extra tap
  await p.click('.tabbar [data-tab="today"]'); await p.waitForTimeout(500); await addFood(p);
  await p.setInputFiles("#food-photo", await plate(p)); await added(p, "Toast"); s = await state(p);
  ok(seen.analyze === 1 && !s.sheet && s.tab === "food" && s.diary.some(x => /Toast with peanut butter/.test(x)) && /Toast/.test(s.lit || ""), T + ": photo: read right away and in the diary, lit up", {seen, s});
  // 3. enter it yourself
  await p.click('.tabbar [data-tab="today"]'); await p.waitForTimeout(500); await addFood(p);
  await p.click('.sheet.fadd [data-act="fsv"][data-v="manual"]'); await p.waitForTimeout(250);
  await p.fill("#m-name", "Banana"); await p.fill("#m-cal", "105"); await p.fill("#m-carbs", "27");
  await p.click('.sheet.fadd [data-act="fsave"]'); await added(p, "Banana"); s = await state(p);
  ok(!s.sheet && s.tab === "food" && s.diary.length === 3 && /Banana/.test(s.lit || ""), T + ": typed in: in the diary, lit up", s);
  // the link to the other ways, then Close changes nothing
  await p.click('.tabbar [data-tab="today"]'); await p.waitForTimeout(500); await addFood(p);
  await p.click('.sheet.fadd [data-act="fsmore"]'); await p.waitForTimeout(250); s = await state(p);
  ok(s.rows.some(x => /Describe/.test(x)) && s.rows.some(x => /Recent/.test(x)), T + ": the link opens the other ways (describe it, recent foods)", s.rows);
  await p.click('.sheet.fadd [data-act="close"]'); await p.waitForTimeout(400); s = await state(p);
  ok(!s.sheet && s.tab === "food" && s.diary.length === 3, T + ": Close leaves the diary as it was", s);
  await ctx.close();
}
// two foods in a row: the first one's "stop lighting up" timer (2.4 s) must not switch off the second's. Here it goes off at the worst moment,
// just before the second is drawn, as it did on a slow GitHub machine (Dec 23)
{ const {p, ctx} = await open("dark");
  const manual = async n => { await p.click('.tabbar [data-tab="today"]'); await p.waitForTimeout(500); await addFood(p); await p.click('.sheet.fadd [data-act="fsv"][data-v="manual"]'); await p.waitForTimeout(250);
    await p.fill("#m-name", n); await p.fill("#m-cal", "95"); await p.click('.sheet.fadd [data-act="fsave"]'); await added(p, n); };
  await p.evaluate(() => { const st = window.setTimeout, held = []; window.setTimeout = (f, d, ...a) => d === 2400 ? (held.push(f), 0) : st(d ? f : () => { held.splice(0).forEach(h => h()); f(); }, d, ...a); });
  await manual("Apple"); await manual("Pear"); const s = await state(p);
  ok(s.diary.length === 2 && /Pear/.test(s.lit || "") && s.litInView, "two foods in a row: the second is lit up too", s); await ctx.close(); }
// AI coach off (build 11, F-07): the photo choice stays; only that photo goes to AI, and only after "Send meal photo to AI?"
let {p, ctx} = await open("dark", false); await addFood(p); const s = await state(p);
ok(s.sheet && s.rows.length === 3 && s.rows.some(x => /photo/i.test(x)) && s.rows.some(x => /barcode/i.test(x)), "AI coach off: barcode, photo and enter it yourself", s.rows);
ok(await p.evaluate(() => /Your AI coach stays off/.test((document.querySelector(".sheet.fadd") || {}).innerText || "")), "AI coach off: the sheet says the coach stays off and only that photo or text is read");
await ctx.close();
ok(!errs.length, "no page errors", errs);
await b.close(); srv.close();
console.log(fails ? fails + " Add food check(s) failed" : "Add food from Today: all checks pass"); process.exit(fails ? 1 : 0);
