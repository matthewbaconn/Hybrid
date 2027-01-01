// Hand-logged workouts keep seconds, and time and distance can be corrected (#972): the form and the edit sheet, in both log layouts.
// 320 and 390 wide, light and dark. A stand-in API, no live data. Run: OUT=<folder> node tests/manual_time_ui.mjs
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
const ACTS = []; let hold = 200;
const OUT = process.env.OUT || fs.mkdtempSync("/tmp/mt-"); const b = await chromium.launch(), errs = [];
async function open({theme = "dark", w = 393, h = 852, food = FOOD, profile = PROFILE, ai = true, scale = 1} = {}){
  const ctx = await b.newContext({viewport: {width: w, height: h}, isMobile: true, hasTouch: true, deviceScaleFactor: scale}), p = await ctx.newPage(); p.on("pageerror", e => errs.push(String(e)));
  let nid = 10; const seen = {analyze: 0, off: 0, posts: []};
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  await p.route(/world\.openfoodfacts\.org/, r => { seen.off++; return r.fulfill({json: {status: 1, product: {product_name: "Rye crackers", brands: "Nordic", serving_size: "2 crackers", nutriments: {"energy-kcal_serving": 90, proteins_serving: 3, carbohydrates_serving: 17, fat_serving: 1}}}}); });
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, async r => { const u = new URL(r.request().url()), m = r.request().method();
    if (u.pathname === "/api/me") return r.fulfill({json: {user: {id: "u1", name: "Casey", email: "c@t.test", terms_at: "2026-11-01T00:00:00Z"}, profile, activities: ACTS, health: [], food,
      features: {ask: ai}, ai: {on: ai, asked: true, needs: false, available: true}, coach: ai, strava: {available: true, connected: false}}});
    if (u.pathname === "/api/food" && m === "GET") return r.fulfill({json: {food}});
    if (u.pathname === "/api/food/analyze"){ seen.analyze++; await new Promise(z => setTimeout(z, hold)); return r.fulfill({json: {items: [{name: "Two eggs", cal: 140, protein: 12, carbs: 1, fat: 10}, {name: "Toast", cal: 160, protein: 5, carbs: 28, fat: 2}], note: ""}}); }
    if (u.pathname === "/api/food" && m === "POST"){ const j = JSON.parse(r.request().postData()); seen.posts.push(j); return r.fulfill({json: {items: j.items.map(x => ({...x, id: "f" + (++nid), meal: j.meal, date: j.date}))}}); }
    if (u.pathname === "/api/activity" && m === "POST"){ const j = JSON.parse(r.request().postData()); seen.posts.push(j); const a = {...j, id: "a".repeat(20), source: "manual", name: "Run"}; return r.fulfill({json: {activity: a}}); }
    if (/details$/.test(u.pathname)){ const j = JSON.parse(r.request().postData()); seen.posts.push(j); return r.fulfill({json: {ok: true, activity: {type: "run", name: "Run", mi: 7, minutes: 57, seconds: 3407, ...j}, gear: []}}); }
    return r.fulfill({json: {}}); });
  await ctx.addInitScript(th => { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-ftour", "1"); localStorage.setItem("hy-theme", th); }, theme);
  await p.goto(ORIGIN + "/index.html"); await p.waitForSelector("#tabbar:not([hidden])", {timeout: 15000});
  await p.waitForTimeout(900); return {p, ctx, seen}; }

for (const theme of ["light", "dark"]) for (const w of [320, 390]){ const {p, ctx, seen} = await open({theme, w, h: 844, scale: 1}); const at = theme + " " + w + ": ";
  const vis = s => p.evaluate(s => [...document.querySelectorAll(s)].filter(e => e.offsetParent).length, s);
  await p.evaluate(() => { const b = document.createElement("button"); b.dataset.act = "alog"; document.body.append(b); b.click(); b.remove(); }); await p.waitForSelector(".aform", {timeout: 5000}); await p.waitForTimeout(600);
  ok(await vis("#a-sec") === 1, at + "the form has seconds"); const F = async (id, v) => p.locator("#" + id + ":visible").fill(v);
  await F("a-mi", "7"); await F("a-min", "56"); await F("a-sec", "47"); await p.locator(".aform:visible").screenshot({path: OUT + "/form-" + theme + w + ".png"});
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll(".aform input")].filter(e => e.offsetParent).every(e => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.height >= 44; })), at + "fits, 44px fields");
  await p.locator('[data-act="asave"]:visible').click(); await p.waitForTimeout(900);
  ok(seen.posts[0]?.seconds === 3407 && seen.posts[0].minutes === 57 && seen.posts[0].mi === 7, at + "sends 3407 s", seen.posts[0]);
  const txt = await p.evaluate(() => document.body.innerText); ok(/56:47/.test(txt) && /8:07/.test(txt), at + "shows 56:47 and 8:07/mi", txt.match(/.{0,40}7 mi.{0,60}/g));
  await p.screenshot({path: OUT + "/after-" + theme + w + ".png"});
  await p.evaluate(() => { const b = document.createElement("button"); b.dataset.act = "aedit"; b.dataset.id = "a".repeat(20); document.body.append(b); b.click(); b.remove(); }); await p.waitForTimeout(800);
  if (await vis("#apl-sec")){ ok(await p.inputValue("#apl-min") === "56" && await p.inputValue("#apl-sec") === "47", at + "edit starts from 56:47"); await p.locator("#apl-sec").scrollIntoViewIfNeeded(); await p.screenshot({path: OUT + "/edit-" + theme + w + ".png"});
    await p.fill("#apl-sec", "75"); await p.locator('[data-act="aplsave"]:visible').click(); await p.waitForTimeout(400); ok(seen.posts.length === 1, at + "75 seconds is refused"); await p.fill("#apl-sec", "30"); await p.locator('[data-act="aplsave"]:visible').click(); await p.waitForTimeout(700); ok(seen.posts[1]?.seconds === 3390, at + "the correction is sent", seen.posts[1]); }
  else ok(false, at + "edit sheet has seconds");
  await ctx.close(); }
ok(!errs.length, "no app errors", errs.slice(0, 3)); await b.close(); srv.close(); console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
