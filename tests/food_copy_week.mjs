// Copy yesterday's meal and Weekly average (Build 11, Dec 21, 2026), on the Food A screen.
// Copy: a meal empty on the shown day but logged the day before gets one row with Copy; one tap logs those foods again (one POST,
// even on a double tap), the row goes away and the foods show. Weekly average: the 7 full days before the shown day as bars against
// each day's target, the average of the days logged only (never counted as 0), and an empty card when no full day is logged.
// Layout at 320, 393 and 430 wide, dark and light, normal and largest text. Test member, local copy, mocked API.
// Run: node tests/food_copy_week.mjs   SHOTS=<folder> saves 393x852 pictures in both themes.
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
const EAN = "4006381333931";
const barcodePng = p => p.evaluate(code => {
  const L = ["0001101","0011001","0010011","0111101","0100011","0110001","0101111","0111011","0110111","0001011"], G = L.map(x => [...x].map(b => b === "0" ? "1" : "0").reverse().join("")),
    R = L.map(x => [...x].map(b => b === "0" ? "1" : "0").join("")), PAR = ["LLLLLL","LLGLGG","LLGGLG","LLGGGL","LGLLGG","LGGLLG","LGGGLL","LGLGLG","LGLGGL","LGGLGL"];
  const d = [...code].map(Number); let bits = "101"; for (let i = 1; i <= 6; i++) bits += (PAR[d[0]][i - 1] === "L" ? L : G)[d[i]]; bits += "01010"; for (let i = 7; i <= 12; i++) bits += R[d[i]]; bits += "101";
  const m = 4, q = 12 * m, c = document.createElement("canvas"); c.width = bits.length * m + 2 * q; c.height = 260; const x = c.getContext("2d");
  x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.fillStyle = "#000"; [...bits].forEach((b, i) => { if (b === "1") x.fillRect(q + i * m, 30, m, 200); });
  return c.toDataURL("image/png").split(",")[1]; }, EAN).then(b => ({name: "barcode.png", mimeType: "image/png", buffer: Buffer.from(b, "base64")}));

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
    if (u.pathname === "/api/food/analyze"){ seen.analyze++; await new Promise(z => setTimeout(z, 200)); return r.fulfill({json: {items: [{name: "Two eggs", cal: 140, protein: 12, carbs: 1, fat: 10}, {name: "Toast", cal: 160, protein: 5, carbs: 28, fat: 2}], note: ""}}); }
    if (u.pathname === "/api/food" && m === "POST"){ const j = JSON.parse(r.request().postData()); seen.posts.push(j); return r.fulfill({json: {items: j.items.map(x => ({...x, id: "f" + (++nid), meal: j.meal, date: j.date}))}}); }
    return r.fulfill({json: {}}); });
  await ctx.addInitScript(th => { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-ftour", "1"); localStorage.setItem("hy-theme", th); }, theme);
  await p.goto(ORIGIN + "/index.html#food"); await p.waitForSelector("#tabbar:not([hidden])", {timeout: 15000});
  if (!await p.$(".fz")) { await p.click('#tabbar [data-tab="food"]'); }
  await p.waitForSelector(".fz", {timeout: 10000}); await p.waitForTimeout(600);
  return {p, ctx, seen}; }

const Y = day(-1);
const FOOD2 = [
  {id: "t1", date: day(0), meal: "Breakfast", name: "Greek yogurt", cal: 220, protein: 20, carbs: 18, fat: 6},
  {id: "y1", date: Y, meal: "Breakfast", name: "Oatmeal with berries", cal: 420, protein: 14, carbs: 70, fat: 9},
  {id: "y2", date: Y, meal: "Dinner", name: "Salmon and potatoes", cal: 720, protein: 42, carbs: 60, fat: 30},
  {id: "y3", date: Y, meal: "Dinner", name: "Side salad", cal: 120, protein: 3, carbs: 9, fat: 8},
  {id: "a1", date: day(-3), meal: "Lunch", name: "Chicken rice bowl", cal: 1800, protein: 120, carbs: 200, fat: 50},
  {id: "b1", date: day(-6), meal: "Lunch", name: "Burrito", cal: 2100, protein: 90, carbs: 250, fat: 70},
  {id: "z1", date: day(-9), meal: "Lunch", name: "Too old", cal: 5000, protein: 1, carbs: 1, fat: 1}];
const rd = p => p.evaluate(() => ({
  copies: [...document.querySelectorAll(".fz-cp")].map(e => ({t: e.querySelector(".fz-at b").textContent, s: e.querySelector(".fz-at span").textContent, m: e.querySelector("[data-act=fzcopy]").dataset.m})),
  rows: [...document.querySelectorAll(".fz .fd-r .fd-n b")].map(x => x.textContent), fresh: document.querySelectorAll(".fz .fd-r.fd-new").length,
  wk: (document.querySelector(".fz-wn") || {}).textContent || "", bars: [...document.querySelectorAll(".fz-wd")].map(e => ({l: e.getAttribute("aria-label"), h: e.querySelector(".fz-wf").style.height})),
  avg: [...document.querySelectorAll(".fz-wbox .fd-ar .h b")].map(x => x.textContent), empty: (document.querySelector(".fz .fd-empty") || {}).textContent || "",
  box: (document.querySelector(".fz-wbox") || {textContent: ""}).textContent }));
const SHOT = process.env.SHOTS; if (SHOT) fs.mkdirSync(SHOT, {recursive: true});

// 1. copy yesterday's meal
{
  const {p, ctx, seen} = await open({food: FOOD2});
  let r = await rd(p);
  ok(r.copies.length === 1 && r.copies[0].m === "Dinner", "copy row only for the meal empty today and logged yesterday (Dinner, not Breakfast)", r.copies);
  ok(r.copies[0] && r.copies[0].t === "Yesterday's dinner" && /Salmon and potatoes, Side salad · 840 cal/.test(r.copies[0].s), "copy row names yesterday's foods and calories", r.copies[0]);
  // double tap: one POST
  await p.evaluate(() => { const b = document.querySelector("[data-act=fzcopy]"); b.click(); b.click(); });
  await p.waitForTimeout(500); r = await rd(p);
  ok(seen.posts.length === 1, "a double tap sends one request", seen.posts.length);
  const ps = seen.posts[0] || {};
  ok(ps.meal === "Dinner" && ps.date === day(0) && ps.items.length === 2 && ps.items[0].name === "Salmon and potatoes" && ps.items[0].cal === 720 && ps.items[1].protein === 3, "Copy logs the same foods to today's dinner", ps);
  ok(r.rows.includes("Salmon and potatoes") && r.rows.includes("Side salad") && r.copies.length === 0, "copied foods show and the copy row goes away", r);
  ok(r.fresh === 2, "the copied foods light up for a moment", r.fresh);
  // a past day: the day before it, by weekday name
  await p.click('.fz .fd-d[data-date="' + Y + '"]'); await p.waitForTimeout(300); r = await rd(p);
  const DAYF = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"], prev = new Date(Date.now() - 2 * 864e5);
  ok(r.copies.length === 0, "yesterday shown: nothing to copy from the day before it (nothing logged then)", r.copies);
  await ctx.close();
}
{
  const f = [{id: "p1", date: day(-2), meal: "Lunch", name: "Turkey wrap", cal: 510, protein: 32, carbs: 45, fat: 18}];
  const {p, ctx, seen} = await open({food: f});
  await p.click('.fz .fd-d[data-date="' + Y + '"]'); await p.waitForTimeout(300); let r = await rd(p);
  const wd = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"][new Date(Date.now() - 2 * 864e5).getDay()];
  ok(r.copies.length === 1 && r.copies[0].t === wd + "'s lunch", "a past day offers the day before it by weekday name", r.copies);
  await p.click("[data-act=fzcopy]"); await p.waitForTimeout(400);
  ok(seen.posts.length === 1 && seen.posts[0].date === Y && seen.posts[0].meal === "Lunch", "copying onto a past day logs it on that day", seen.posts);
  await p.click('.fz .fd-d[data-date="' + day(0) + '"]'); await p.waitForTimeout(300); r = await rd(p);
  ok(r.copies.length === 1 && r.copies[0].t === "Yesterday's lunch", "today then offers yesterday's lunch that was just copied", r.copies);
  await ctx.close();
}
{
  const {p, ctx} = await open({food: [{id: "n1", date: day(0), meal: "Lunch", name: "Soup", cal: 300, protein: 10, carbs: 30, fat: 10}]});
  ok((await rd(p)).copies.length === 0, "nothing logged yesterday: no copy rows", null);
  await ctx.close();
}

// 2. weekly average
{
  const {p, ctx} = await open({food: FOOD2});
  const r = await rd(p);
  ok(r.bars.length === 7, "7 bars, one per day", r.bars.length);
  // logged full days in the last 7: yesterday (1260), day -3 (1800), day -6 (2100); today and day -9 are not in it
  ok(r.wk.trim() === "3 of 7 days logged", "says 3 of 7 days logged", r.wk);
  ok(r.avg[0] && r.avg[0].startsWith("1,720"), "Calories is the average of the 3 logged full days only (1,720), today and older days left out", r.avg);
  ok(r.avg[1] && r.avg[1].startsWith(String(Math.round((14 + 42 + 3 + 120 + 90) / 3))), "Protein row is the logged days' average", r.avg);
  ok(r.bars.filter(b => parseFloat(b.h) === 0).length === 4 && r.bars.filter(b => /nothing logged/.test(b.l)).length === 4, "unlogged days are empty bars, said as nothing logged", r.bars);
  ok(!/NaN|undefined|--|null/.test(r.box), "no NaN, dashes or blanks in the weekly card", r.box);
  await ctx.close();
}
{
  const {p, ctx} = await open({food: [{id: "n1", date: day(0), meal: "Lunch", name: "Soup", cal: 300, protein: 10, carbs: 30, fat: 10}]});
  const r = await rd(p);
  ok(r.bars.length === 0 && /No full days logged yet/.test(r.empty), "only today logged: the weekly card says it starts tomorrow", r.empty);
  await ctx.close();
}

// 3. layout: 320, 393, 430 x dark, light x normal, largest text
for (const w of [320, 393, 430]) for (const theme of ["dark", "light"]) for (const [tn, fsz] of [["normal", ""], ["largest text", "200%"]]){
  const {p, ctx} = await open({food: FOOD2, theme, w});
  if (fsz){ await p.evaluate(f => { document.documentElement.style.fontSize = f; }, fsz); await p.waitForTimeout(250); }
  const L = await p.evaluate(async () => {
    const out = {sideways: document.documentElement.scrollWidth > innerWidth + 1, clipped: [], small: [], under: []};
    const bars = [...document.querySelectorAll("#tabbar, .askbar")].map(e => e.getBoundingClientRect()).filter(r => r.height > 0), top = bars.length ? Math.min(...bars.map(r => r.top)) : innerHeight;
    for (const e of document.querySelectorAll(".fz-cp, .fz-cp *, .fz-wbox, .fz-wbox *")){
      e.scrollIntoView({block: "center"}); await new Promise(r => requestAnimationFrame(r)); const r = e.getBoundingClientRect(); if (!r.width) continue;
      if (r.right > innerWidth + 1 || r.left < -1) out.clipped.push((e.className || e.tagName) + " " + Math.round(r.right));
      if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow !== "visible") out.clipped.push("overflow " + e.className);
      if (e.tagName === "BUTTON" && (r.height < 43.5 || r.width < 43.5)) out.small.push(e.textContent + " " + Math.round(r.width) + "x" + Math.round(r.height));
      if (e.tagName === "BUTTON" && r.bottom > top + 1 && r.top < top) out.under.push(e.textContent);
    }
    return out; });
  ok(!L.sideways && !L.clipped.length, w + " " + theme + " " + tn + ": copy row and weekly card fit", L.clipped);
  ok(!L.small.length, w + " " + theme + " " + tn + ": Copy is 44pt or more", L.small);
  ok(!L.under.length, w + " " + theme + " " + tn + ": Copy is never under the coach bar or tab bar", L.under);
  await ctx.close();
}

// 4. colours: no red on the weekly card, bars Bone/Night, target tick Stone
for (const theme of ["dark", "light"]){
  const {p, ctx} = await open({food: FOOD2, theme, scale: SHOT ? 2 : 1});
  const c = await p.evaluate(() => { const g = s => getComputedStyle(document.querySelector(s)); return {fill: g(".fz-wd .fz-wf").backgroundColor, tick: g(".fz-wd .fz-wg").backgroundColor, big: g(".fz-wkey i").backgroundColor}; });
  const isBone = v => theme === "dark" ? v === "rgb(246, 242, 235)" : v.match(/\d+/g).reduce((t, x) => t + +x, 0) < 60;   // light: Night (the theme fade can still be settling)
  ok(isBone(c.fill) && !isBone(c.big), theme + ": weekly bars are " + (theme === "dark" ? "Bone" : "Night"), c);
  ok(!/168, 31, 35|240, 78, 83/.test(c.tick + c.fill), theme + ": no red in the weekly card", c);
  if (SHOT){
    await p.waitForFunction(() => { const e = document.getElementById("splash"); return !e || getComputedStyle(e).display === "none" || +getComputedStyle(e).opacity === 0; }, null, {timeout: 8000}).catch(() => {});
    await p.evaluate(() => { const e = document.getElementById("splash"); if (e) e.remove(); }); await p.waitForTimeout(400);
    await p.evaluate(() => document.querySelector(".fz-cp").scrollIntoView({block: "center"})); await p.waitForTimeout(300);
    await p.screenshot({path: path.join(SHOT, "food-copy-" + theme + ".png")});
    await p.evaluate(() => document.querySelector(".fz-wbox").scrollIntoView({block: "center"})); await p.waitForTimeout(300);
    await p.screenshot({path: path.join(SHOT, "food-week-" + theme + ".png")});
  }
  await ctx.close();
}
ok(!errs.length, "No page errors", errs);
await b.close(); srv.close();
console.log(fails ? fails + " failed" : "all ok"); process.exit(fails ? 1 : 0);
