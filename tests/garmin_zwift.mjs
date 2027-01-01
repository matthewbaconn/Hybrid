// Devices and apps says rides from Zwift don't come through Garmin (#973): on the card once Garmin is connected, and in Garmin's details
// before and after connecting. 320 (large text) and 390 wide, light and dark. Stand-in API. Run: node tests/garmin_zwift.mjs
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
let CON = false; let hold = 200;
const OUT = process.env.SHOTS; const b = await chromium.launch(), errs = [];
async function open({theme = "dark", w = 393, h = 852, food = FOOD, profile = PROFILE, ai = true, scale = 1} = {}){
  const ctx = await b.newContext({viewport: {width: w, height: h}, isMobile: true, hasTouch: true, deviceScaleFactor: scale}), p = await ctx.newPage(); p.on("pageerror", e => errs.push(String(e)));
  let nid = 10; const seen = {analyze: 0, off: 0, posts: []};
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  await p.route(/world\.openfoodfacts\.org/, r => { seen.off++; return r.fulfill({json: {status: 1, product: {product_name: "Rye crackers", brands: "Nordic", serving_size: "2 crackers", nutriments: {"energy-kcal_serving": 90, proteins_serving: 3, carbohydrates_serving: 17, fat_serving: 1}}}}); });
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, async r => { const u = new URL(r.request().url()), m = r.request().method();
    if (u.pathname === "/api/me") return r.fulfill({json: {user: {id: "u1", name: "Casey", email: "c@t.test", terms_at: "2026-11-01T00:00:00Z"}, profile, activities: [], health: [], food,
      features: {ask: ai}, ai: {on: ai, asked: true, needs: false, available: true}, coach: ai, strava: {available: true, connected: false}, garmin: {available: true, connected: CON}}});
    if (u.pathname === "/api/food" && m === "GET") return r.fulfill({json: {food}});
    if (u.pathname === "/api/food/analyze"){ seen.analyze++; await new Promise(z => setTimeout(z, hold)); return r.fulfill({json: {items: [{name: "Two eggs", cal: 140, protein: 12, carbs: 1, fat: 10}, {name: "Toast", cal: 160, protein: 5, carbs: 28, fat: 2}], note: ""}}); }
    if (u.pathname === "/api/food" && m === "POST"){ const j = JSON.parse(r.request().postData()); seen.posts.push(j); return r.fulfill({json: {items: j.items.map(x => ({...x, id: "f" + (++nid), meal: j.meal, date: j.date}))}}); }
    return r.fulfill({json: {}}); });
  await ctx.addInitScript(th => { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-ftour", "1"); localStorage.setItem("hy-theme", th); }, theme);
  await p.goto(ORIGIN + "/index.html"); await p.waitForSelector("#tabbar:not([hidden])", {timeout: 15000});
  await p.waitForTimeout(900); return {p, ctx, seen}; }

for (const con of [false, true]) for (const theme of ["light", "dark"]) for (const w of [320, 390]){ CON = con; const {p, ctx} = await open({theme, w, h: 844}); const at = theme + " " + w + (con ? " connected: " : " not connected: ");
  if (w === 320) await p.addStyleTag({content: ":root{--fs-13:17px;--fs-15:20px;--fs-17:22px}"});
  await p.evaluate(() => { const b = document.createElement("button"); b.dataset.act = "go"; b.dataset.scr = "set-watch"; document.body.append(b); b.click(); b.remove(); }); await p.waitForTimeout(700);
  const N = "Rides from Zwift don't come through Garmin"; const chk = () => p.evaluate(N => { const e = [...document.querySelectorAll("p")].filter(e => e.offsetParent && e.textContent.includes(N)); return e.map(x => { const r = x.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth + 1 && x.scrollWidth <= x.clientWidth + 1 && x.scrollHeight <= x.clientHeight + 1; }); }, N);
  let c = await chk(); ok(c.length === (con ? 1 : 0) && c.every(Boolean), at + (con ? "the line is on the Garmin card" : "no line on the list before connecting"), c); if (c.length) await p.evaluate(N => [...document.querySelectorAll("p")].find(e => e.offsetParent && e.textContent.includes(N)).scrollIntoView({block: "center"}), N); await p.waitForTimeout(200); if (OUT) await p.screenshot({path: OUT + "/z-" + con + theme + w + ".png"});
  await p.evaluate(() => { const b = document.createElement("button"); b.dataset.act = "dvopen"; b.dataset.id = "garmin"; document.body.append(b); b.click(); b.remove(); }); await p.waitForTimeout(700); c = await chk(); ok(c.length > 0 && c.every(Boolean), at + "line in the Garmin details, nothing cut off", c); if (OUT) await p.screenshot({path: OUT + "/zs-" + con + theme + w + ".png"}); await ctx.close(); }
ok(!errs.length, "no app errors", errs.slice(0, 3)); await b.close(); srv.close(); console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
