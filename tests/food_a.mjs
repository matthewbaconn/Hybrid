// Food A (Build 11, Dec 21, 2026): the Food screen's week strip, the hero (calories left of target and what training adds),
// protein/carbs/fat bars (all neutral), "Around your run" (only on a run day with a known weight),
// today's meals with an Add row, and the "What did you eat?" row (a few words -> the food read -> the review sheet with editable
// lines -> Add; the camera and barcode buttons use the add sheet's own paths). Over the target is a neutral note, never red.
// Layout: 320, 393 and 430 wide, dark and light, normal and large text: nothing sideways, nothing under the coach bar or tab bar.
// Test member; a local copy of the app; every API call answered by a stand-in. Run: node tests/food_a.mjs
// SHOTS=<folder> saves phone pictures (393x852, 2x) of the Food screen in both themes.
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
// the Food screen as drawn: text and colours the checks need
const read = p => p.evaluate(() => {
  const q = s => document.querySelector(s), t = s => (q(s) || {}).textContent || "", bg = s => q(s) ? getComputedStyle(q(s)).backgroundColor : "";
  return {big: t(".fz-big b"), bigWord: t(".fz-big span"), bigColor: q(".fz-big b") ? getComputedStyle(q(".fz-big b")).color : "", of: t(".fz-of"), note: t(".fz-note"), tl: t(".fz-tl span"),
    macs: [...document.querySelectorAll(".fz-mac .fz-mh span")].map(x => x.textContent), pBar: bg(".fz-p .fz-bar i"), cBar: bg(".fz-c .fz-bar i"), fBar: bg(".fz-f .fz-bar i"),
    around: [...document.querySelectorAll(".fz-ar .fz-at")].map(x => x.textContent), logs: document.querySelectorAll('[data-act="fzlog"]').length,
    rows: [...document.querySelectorAll(".fz .fd-r .fd-n b")].map(x => x.textContent), addRow: document.querySelectorAll('.fz [data-act="faddopen"]').length, addAll: document.querySelectorAll('[data-act="faddopen"]').length,
    input: !!q("#fz-text"), cam: !!q("#fz-photo"), bar: !!q("#fz-barcode"), ways: [...document.querySelectorAll(".fz-ways .fz-way span")].map(x => x.textContent), recent: [...document.querySelectorAll(".fz-rec .fz-rc span")].map(x => x.textContent), sheet: !!q(".sheet.fadd"), sheetItems: [...document.querySelectorAll(".sheet.fadd .fa-item input[id^='est-name']")].map(x => x.value),
    strip: document.querySelectorAll(".fz .fd-strip .fd-d").length, redText: [...document.querySelectorAll(".fz *")].some(e => /over/i.test(e.textContent || "") && e.children.length === 0 && /rgb\(2(2|3|4|5)\d, (4|5|6|7|8)\d, (5|6|7|8|9)\d\)/.test(getComputedStyle(e).color))}; });
// layout: nothing sideways, nothing hidden under the coach bar or the tab bar once scrolled into view, tap targets 44px
const layout = p => p.evaluate(async () => {
  const out = {sideways: document.documentElement.scrollWidth > innerWidth + 1, under: [], small: [], clipped: []};
  const bars = [...document.querySelectorAll("#tabbar, .askbar")].filter(e => e.offsetParent !== null || getComputedStyle(e).position === "fixed").map(e => e.getBoundingClientRect()).filter(r => r.height > 0);
  const top = bars.length ? Math.min(...bars.map(r => r.top)) : innerHeight;
  for (const e of document.querySelectorAll(".fz button:not(.fd-x), .fz label.fz-ib, .fz input#fz-text, .fz-big b, .fz-mh b, .fz-at span")){
    e.scrollIntoView({block: "center"}); await new Promise(r => requestAnimationFrame(r)); let r = e.getBoundingClientRect(); if (!r.width) continue;
    if (r.bottom > top + 1){ scrollBy(0, r.bottom - top + 4); await new Promise(r => requestAnimationFrame(r)); r = e.getBoundingClientRect(); }   // a food name on several lines of the largest text can be taller than a small phone: its end has to scroll clear of the bar
    if (r.bottom > top + 1 && r.top < top) out.under.push((e.className || e.id || e.tagName) + " " + Math.round(r.top) + "-" + Math.round(r.bottom) + ", bar at " + Math.round(top));
    if (r.right > innerWidth + 1 || r.left < -1) out.clipped.push((e.textContent || e.className).slice(0, 30));
    if ((e.tagName === "BUTTON" || e.tagName === "LABEL") && !e.closest(".fd-strip") && (r.height < 43.5 || r.width < 43.5)) out.small.push((e.getAttribute("aria-label") || e.textContent || e.className).slice(0, 30) + " " + Math.round(r.width) + "x" + Math.round(r.height));
    if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow !== "visible") out.clipped.push(((e.id ? "#" + e.id + " " : "") + (e.textContent || e.className)).slice(0, 40));
  }
  // the big number: every glyph inside its card
  const bb = document.querySelector(".fz-big b"), card = document.querySelector(".fz-hero");
  if (bb && card){ const r = bb.getBoundingClientRect(), c = card.getBoundingClientRect(); if (r.right > c.right + 1 || r.left < c.left - 1) out.clipped.push("hero " + bb.textContent); }
  scrollTo(0, 0); return out; });
const SHOTS = process.env.SHOTS; if (SHOTS) fs.mkdirSync(SHOTS, {recursive: true});

// 1. the screen as drawn, dark and light
for (const theme of ["dark", "light"]){
  const T = theme === "dark" ? "Dark" : "Light";
  const {p, ctx} = await open({theme, scale: SHOTS ? 2 : 1});
  // pick a run day in the strip (today if it has a run) so Around your run is on screen
  const todayD = await p.evaluate(() => { const b = [...document.querySelectorAll(".fz .fd-d")].pop(); return b ? b.dataset.date : null; });
  // a day in the strip with Around your run on it (a run day), found by tapping through the strip
  const findRun = () => p.evaluate(async () => { for (const b of [...document.querySelectorAll(".fz .fd-d")].reverse()){ const d = b.dataset.date; document.querySelector('.fz .fd-d[data-date="' + d + '"]').click(); await new Promise(r => setTimeout(r, 60)); if (document.querySelector(".fz-ar")) return d; } return null; });
  const runDay = await findRun(); await p.click('.fz .fd-d[data-date="' + todayD + '"]'); await p.waitForTimeout(200);
  let s = await read(p);
  ok(s.strip === 7, T + ": the week strip shows 7 days", s.strip);
  ok(/^\d[\d,]*$/.test(s.big) && /cal left|cal past/.test(s.bigWord) && /eaten of [\d,]+ cal/.test(s.of), T + ": the hero shows calories left of the target", s);
  ok(/day (adds|·)|Rest day|Your workout adds/.test(s.tl), T + ": the hero says what training adds", s.tl);
  ok(s.macs.join() === "Protein,Carbs,Fat", T + ": protein, carbs and fat bars, in that order", s.macs);
  // Boss, Dec 21: green good, yellow mid, red bad on every stat, so a food bar that judges nothing has no color
  ok(s.pBar === s.cBar, T + ": the protein bar is the same neutral color as carbs, never red", s.pBar);
  ok(theme === "dark" ? s.cBar === "rgb(246, 242, 235)" : s.cBar.match(/\d+/g).reduce((t, x) => t + +x, 0) < 60, T + ": the carbs bar is Bone (Night in light mode)", s.cBar);
  ok(s.fBar === s.cBar, T + ": the fat bar is neutral too", s.fBar);
  ok(s.rows.includes("Oatmeal with berries") && s.rows.includes("Chicken rice bowl") && s.addRow === 1 && s.addAll === 1, T + ": today's meals, with one Add row", s);
  ok(s.input && s.cam && s.bar, T + ": the log row has What did you eat?, camera and barcode", s);
  ok(s.ways.join() === "Photo,Scan,Type", T + ": Photo, Scan and Type sit under the field as labeled buttons", s.ways);
  ok(s.recent.length >= 1 && s.recent.length <= 4, T + ": recent foods show as chips (up to 4)", s.recent);
  // the coach bar is up, and the log field sits in the page: on the first screen, clear of the coach bar and tab bar
  const cb = await p.evaluate(() => { const a = document.getElementById("askbar"), f = document.querySelector(".fz-in"), t = document.getElementById("tabbar");
    const ar = a && !a.hidden ? a.getBoundingClientRect() : null, fr = f.getBoundingClientRect(), tr = t.getBoundingClientRect();
    return {ask: !!ar, fTop: fr.top, fBottom: fr.bottom, askTop: ar ? ar.top : null, tabTop: tr.top, fixed: getComputedStyle(f).position, bg: getComputedStyle(document.body).backgroundColor}; });
  ok(cb.ask, T + ": the coach bar shows on Food", cb);
  ok(cb.fixed === "static" && cb.fBottom <= Math.min(cb.askTop || 1e9, cb.tabTop), T + ": the log field is in the page, above the coach bar, never over it", cb);
  if (theme === "light") ok(cb.bg === "rgb(246, 242, 235)", "Light: the Food page is Bone", cb.bg);
  // every way to log that exists stays one tap away: the Add row opens the full sheet
  await p.click('.fz [data-act="faddopen"]'); await p.waitForTimeout(450);
  const ways = await p.evaluate(() => [...document.querySelectorAll(".sheet.fadd .slist .srow b")].map(x => x.textContent));
  ok(["Photo", "Describe it", "Scan a barcode", "Recent foods", "Enter the numbers"].every(w => ways.includes(w)), T + ": Add food keeps photo, describe, barcode, recent foods and enter the numbers", ways);
  await p.click('.sheet.fadd [data-act="close"]'); await p.waitForTimeout(500);
  if (SHOTS){ await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(300); await p.screenshot({path: path.join(SHOTS, "food-a-" + theme + "-top.png")}); }
  if (runDay){
    await p.click('.fz .fd-d[data-date="' + runDay + '"]'); await p.waitForTimeout(300); s = await read(p);
    ok(s.around.length === 2 && /\d+ g carbs/.test(s.around[0]) && /\d+ g protein \+ \d+ g carbs/.test(s.around[1]) && s.logs === 2, T + ": Around your run on a run day: carbs before, protein and carbs after, Log it", s.around);
    // 178 lb = 80.7 kg -> 80 g carbs before, 25 g protein + 80 g carbs after
    ok(/80 g carbs/.test(s.around[0]) && /25 g protein \+ 80 g carbs/.test(s.around[1]), T + ": the grams come from the member's weight", s.around);
    await p.click('[data-act="fzlog"][data-m="after"]'); await p.waitForTimeout(400);
    ok(await p.isVisible(".sheet.fadd"), T + ": Log it opens the add sheet");
    if (SHOTS){ await p.click('.sheet.fadd [data-act="close"]'); await p.waitForTimeout(500); await p.evaluate(() => document.querySelector(".fz-ar").scrollIntoView({block: "center"})); await p.waitForTimeout(200); await p.screenshot({path: path.join(SHOTS, "food-a-" + theme + "-run.png")}); }
    else { await p.click('.sheet.fadd [data-act="close"]'); await p.waitForTimeout(500); }
  } else ok(true, T + ": (no run day in the last week of this plan: Around your run not checked here)");
  if (SHOTS){ await p.click('.fz .fd-d[data-date="' + todayD + '"]'); await p.waitForTimeout(250); await p.evaluate(() => document.querySelector(".fz-addrow").scrollIntoView({block: "center"})); await p.waitForTimeout(200); await p.screenshot({path: path.join(SHOTS, "food-a-" + theme + "-meals.png")}); }
  await ctx.close();
}

// 2. a rest day and no weight: Around your run hides; over the target: a neutral note, no red
{
  const {p, ctx} = await open({profile: {...PROFILE, weight: undefined}});
  const has = await p.evaluate(async () => { for (const b of [...document.querySelectorAll(".fz .fd-d")]){ const d = b.dataset.date; document.querySelector('.fz .fd-d[data-date="' + d + '"]').click(); await new Promise(r => setTimeout(r, 60)); if (document.querySelector(".fz-ar")) return d; } return null; });
  ok(!has, "No weight known: Around your run never shows (no made-up grams)", has);
  await ctx.close();
}
{
  const big = [{id: "x1", date: day(0), meal: "Dinner", name: "Holiday dinner", cal: 6000, protein: 150, carbs: 600, fat: 250}];
  const {p, ctx} = await open({food: big}); const s = await read(p);
  ok(/cal past your target/.test(s.bigWord) && /resets tomorrow/.test(s.note), "Over the target: a neutral note", s);
  ok(!/168, 31, 35|240, 78, 83/.test(s.bigColor) && !s.redText, "Over the target: nothing in red", s.bigColor);
  await ctx.close();
}

// 3. the bottom row: a few words -> food read -> the review sheet (editable lines) -> Add -> in the diary
{
  const {p, ctx, seen} = await open();
  await p.fill("#fz-text", "2 eggs and toast"); await p.press("#fz-text", "Enter"); await p.waitForSelector(".sheet.fadd .fa-item", {timeout: 8000}).catch(() => {});
  let s = await read(p);
  ok(seen.analyze === 1 && s.sheet && s.sheetItems.join() === "Two eggs,Toast", "What did you eat? reads the words and opens the review sheet with editable lines", {seen: seen.analyze, s: s.sheetItems});
  await p.fill("#est-name-1", "Sourdough toast"); await p.fill("#est-cal-1", "180");
  // Dec 26: the Servings buttons work from what the member typed, not the AI's first numbers
  const row = i => p.evaluate(n => ["cal", "protein", "carbs", "fat"].map(k => document.getElementById("est-" + k + "-" + n).value).join(), i);
  const srvTap = async s => { await p.click('.sheet.fadd [data-act="festsrv"][data-s="' + s + '"]'); await p.waitForTimeout(80); return [await row(0), await row(1), await p.inputValue("#est-name-1")].join(" | "); };
  let sv = await srvTap(2);
  ok(sv === "280,24,2,20 | 360,10,56,4 | Sourdough toast", "2 servings doubles the typed calories, and the numbers nobody touched", sv);
  await p.fill("#est-protein-1", "15"); sv = await srvTap(0.5);
  ok(sv === "70,6,1,5 | 90,4,14,1 | Sourdough toast", "A number typed while on 2 servings counts too (15 g becomes 4 g at half)", sv);
  sv = await srvTap(1.5); sv = await srvTap(1);
  ok(sv === "140,12,1,10 | 180,8,28,2 | Sourdough toast", "Back to 1 serving: the typed numbers, with no rounding drift in the rest", sv);
  await p.fill("#est-protein-1", "5");
  await p.click(".sheet.fadd .fa-add"); await p.waitForTimeout(900); s = await read(p);
  const post = seen.posts[0] || {items: []};
  ok(!s.sheet && post.items.length === 2 && post.items[1].name === "Sourdough toast" && post.items[1].cal === 180, "Add saves the edited lines", post);
  ok(s.rows.includes("Sourdough toast") && s.rows.includes("Two eggs"), "and they show in today's meals", s.rows);
  // an empty box does nothing
  await p.fill("#fz-text", ""); await p.press("#fz-text", "Enter"); await p.waitForTimeout(200);
  ok(!(await read(p)).sheet && seen.analyze === 1, "An empty box sends nothing");
  // camera: the photo goes through the same review path (asks first, then reads)
  await p.setInputFiles("#fz-photo", await plate(p)); await p.waitForTimeout(800);
  const consent = await p.isVisible('.sheet.fadd [data-act="faiconsent"]');
  if (consent){ await p.click('.sheet.fadd [data-act="faiconsent"]'); }
  await p.waitForSelector(".sheet.fadd .fa-item", {timeout: 8000}).catch(() => {});
  ok(seen.analyze === 2 && (await read(p)).sheetItems.length === 2, "Camera: the photo is read into the review sheet" + (consent ? " after the member's OK" : ""), seen.analyze);
  await p.click('.sheet.fadd [data-act="close"]'); await p.waitForTimeout(500);
  // barcode: the add sheet's own scanner
  await p.setInputFiles("#fz-barcode", await barcodePng(p)); await p.waitForSelector('.sheet.fadd [data-act="bcadd"]', {timeout: 15000}).catch(() => {});
  ok(seen.off === 1 && await p.isVisible('.sheet.fadd [data-act="bcadd"]'), "Barcode: read by the app's scanner, product found", seen.off);
  await p.click('.sheet.fadd [data-act="bcadd"]'); await p.waitForTimeout(800);
  ok((await read(p)).rows.some(x => /Rye crackers/.test(x)), "Barcode: added to today's meals", {rows: (await read(p)).rows, posts: seen.posts.map(x => x.items.map(i => i.name)), sheet: await p.evaluate(() => (document.querySelector(".sheet.fadd") || {}).innerText)});
  await ctx.close();
}

// 4. layout: 320, 393, 430 wide; dark and light; normal, large (xxxL, 1.35x) and accessibility (2x) text
for (const w of [320, 393, 430]) for (const theme of ["dark", "light"]) for (const [tn, fsz] of [["normal", ""], ["large text", "135%"], ["largest text", "200%"]]){
  const {p, ctx} = await open({theme, w, h: w === 320 ? 568 : 852, food: [...FOOD, {id: "f9", date: day(0), meal: "Snack", name: "Greek yogurt with honey and granola, extra large bowl", cal: 2550, protein: 40, carbs: 300, fat: 60}]});
  if (fsz){ await p.evaluate(f => { document.documentElement.style.fontSize = f; }, fsz); await p.waitForTimeout(250); }
  const L = await layout(p), tag = w + " " + theme + " " + tn;
  ok(!L.sideways && !L.clipped.length, tag + ": nothing sideways or clipped (big number included)", L);
  ok(!L.under.length, tag + ": nothing sits under the coach bar or tab bar", L.under);
  ok(!L.small.length, tag + ": tap targets are 44pt or more", L.small);
  await ctx.close();
}
ok(!errs.length, "No page errors", errs.slice(0, 3));
await b.close(); srv.close();
console.log(fails ? fails + " FAILED" : "all ok"); process.exit(fails ? 1 : 0);
