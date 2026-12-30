// Food words on the review screen (Dec 30, 2026, Boss: "Send both to MILESET"; held as `foodwords`): the box grows to fit the whole text and
// takes 200 characters, and once the words change an "Update estimate" button reads them again. A stand-in API, no live data.
//   node tests/food_words.mjs      SHOTS=<folder> saves pictures (before and after, light and dark)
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
const LONG = "Homemade pumpkin coffee cake with a brown sugar and oat streusel topping, 3 slices (~75 g each)", FOUR = LONG.replace("3 slices", "4 slices");
const d0 = new Date(), today = d0.getFullYear() + "-" + String(d0.getMonth() + 1).padStart(2, "0") + "-" + String(d0.getDate()).padStart(2, "0");
const start = new Date(Date.now() - 9 * 864e5).toISOString().slice(0, 10), race = new Date(Date.now() + 70 * 864e5).toISOString().slice(0, 10);
const PROFILE = {name: "Casey", goal: "half", start, raceDate: race, weekly: 20, longest: 8, prDist: "10k", prSec: 2910, weight: 178, lifts: 2, liftExp: "Some", days: [0, 1, 2, 3, 4, 5, 6], longDay: 6};
const CAKE = {name: LONG, cal: 660, protein: 9, carbs: 90, fat: 28}, EGGS = {name: "Two eggs", cal: 140, protein: 12, carbs: 1, fat: 10};
const plate = p => p.evaluate(() => { const c = document.createElement("canvas"); c.width = c.height = 300; const x = c.getContext("2d"); x.fillStyle = "#e9e2d0"; x.fillRect(0, 0, 300, 300); x.fillStyle = "#a8703a"; for (const y of [60, 130, 200]) x.fillRect(80, y, 140, 48); return c.toDataURL("image/jpeg").split(",")[1]; })
  .then(b => ({name: "plate.jpg", mimeType: "image/jpeg", buffer: Buffer.from(b, "base64")}));
const b = await chromium.launch(), errs = [];
async function open({theme = "dark", w = 393, on = true, items = [CAKE], note = "Assumed three slices of about 75 g each."} = {}){
  const ctx = await b.newContext({viewport: {width: w, height: 852}, isMobile: true, hasTouch: true, deviceScaleFactor: process.env.SHOTS ? 2 : 1}), p = await ctx.newPage(); p.setDefaultTimeout(9000); p.on("pageerror", e => errs.push(String(e)));
  const api = {reads: [], posts: [], next: null, wait: 0};
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, async r => { const u = new URL(r.request().url()), m = r.request().method();
    if (u.pathname === "/api/me") return r.fulfill({json: {user: {id: "u1", name: "Casey", email: "c@t.test", terms_at: "2026-11-01T00:00:00Z"}, profile: PROFILE, activities: [], health: [], food: [],
      features: {ask: true, foodwords: on}, ai: {on: true, asked: true, needs: false, available: true}, coach: true, strava: {available: true, connected: false}}});
    if (u.pathname === "/api/food/analyze"){ const j = JSON.parse(r.request().postData()), n = api.next; api.next = null; api.reads.push(j); await new Promise(z => setTimeout(z, api.wait)); return r.fulfill(n || {json: {items, note}}); }
    if (u.pathname === "/api/food" && m === "POST"){ const j = JSON.parse(r.request().postData()); api.posts.push(j); return r.fulfill({json: {items: j.items.map((x, i) => ({...x, id: "f" + i, meal: j.meal, date: j.date}))}}); }
    return r.fulfill({json: {}}); });
  await ctx.addInitScript(th => { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-ftour", "1"); localStorage.setItem("hy-food-ai-consent", "1"); localStorage.setItem("hy-theme", th); }, theme);
  await p.goto(ORIGIN + "/index.html#food"); await p.waitForSelector("#tabbar:not([hidden])", {timeout: 15000});
  if (!await p.$(".fz")) await p.click('#tabbar [data-tab="food"]'); await p.waitForSelector(".fz", {timeout: 10000}); await p.waitForTimeout(500);
  await p.setInputFiles("#fz-photo", await plate(p)); await p.waitForSelector("#est-name-0", {timeout: 9000}); await p.waitForTimeout(300);
  return {p, ctx, api, snap: n => process.env.SHOTS ? p.screenshot({path: path.join(process.env.SHOTS, n + "-" + theme + ".png")}) : null}; }
const val = (p, id) => p.inputValue("#" + id), UPD = '[data-act="festupd"]';
const read = (...items) => ({json: {items, note: ""}});
const cake4 = {name: "Pumpkin coffee cake, 4 slices", cal: 880, protein: 12, carbs: 120, fat: 38};
const upd = async p => { await p.tap(UPD); await p.waitForFunction(() => !document.querySelector('.fa-item [aria-busy="true"]')); };

const parts = [];   // side by side, so the whole file takes seconds
for (const theme of ["dark", "light"]) parts.push(async () => { const {p, ctx, snap} = await open({theme, on: false});
  ok(await p.evaluate(() => document.querySelector("#est-name-0").tagName === "INPUT"), theme + ": held, a member sees today's screen"); await p.locator("#est-name-0").evaluate(e => { e.scrollLeft = 9999; }); await snap("before");
  await p.fill("#est-name-0", "Something else"); ok(!await p.$(UPD), theme + ": held, no button"); await ctx.close(); });

for (const theme of ["dark", "light"]) for (const w of [320, 393]) parts.push(async () => { const at = theme + " " + w + ": ", {p, ctx, api, snap} = await open({theme, w});
  const fit = () => p.locator("#est-name-0").evaluate(e => ({clip: e.scrollHeight - e.clientHeight, h: e.offsetHeight, side: e.scrollWidth - e.clientWidth}));
  let f = await fit(); ok(await val(p, "est-name-0") === LONG && f.clip <= 1 && f.side <= 1 && f.h > 60, at + "the whole text shows", f);
  ok(!await p.$(UPD), at + "no button until the words change"); if (w === 393) await snap("after-1-box");
  await p.fill("#est-name-0", "Eggs"); const small = (await fit()).h; await p.fill("#est-name-0", "a word ".repeat(28)); f = await fit(); ok(small < 60 && small >= 44 && f.clip <= 1 && f.h > small, at + "it shrinks and grows while typing", [small, f]);
  await p.fill("#est-name-0", FOUR); ok(await p.isVisible(UPD), at + "the button shows once the words change");
  const box = await p.locator(UPD).boundingBox(); ok(box.height >= 44 && box.x >= 0 && box.x + box.width <= w, at + "it is easy to tap and fits", box); if (w === 393) await snap("after-2-edited");
  api.next = read(cake4); await upd(p);
  ok(await val(p, "est-cal-0") === "880" && await val(p, "est-carbs-0") === "120" && /880 cal/.test(await p.textContent(".fa-tot b")), at + "the numbers and total follow the words");
  ok(await val(p, "est-name-0") === FOUR, at + "the member's words stay as typed", await val(p, "est-name-0")); ok(!await p.$(UPD) && !/three slices/.test(await p.textContent(".fa-body")), at + "the button and the old note are gone"); if (w === 393) await snap("after-3-updated");
  const sent = api.reads[1]; ok(sent.text === FOUR && !sent.image && sent.was.name === LONG && sent.was.cal === 660, at + "only words are sent, no photo", sent);
  await p.tap(".fa-add"); await p.waitForTimeout(400); ok(api.posts[0] && api.posts[0].items[0].name === FOUR && api.posts[0].items[0].cal === 880, at + "the whole text is saved", api.posts); if (w === 393) await snap("after-4-diary"); await ctx.close(); });

parts.push(async () => { const {p, ctx} = await open(); await p.fill("#est-name-0", FOUR); await p.fill("#est-name-0", LONG); ok(!await p.$(UPD), "typing the old words back hides the button");
  await p.locator("#est-name-0").press("End"); await p.keyboard.press("Enter"); ok(await val(p, "est-name-0") === LONG, "Return doesn't start a new line");
  await p.fill("#est-name-0", "Cake\nwith tea"); await p.tap('[data-act="festadd"]'); ok(await val(p, "est-name-0") === "Cake with tea", "a pasted line break becomes a space");
  await p.fill("#est-name-0", "  "); ok(!await p.$(UPD), "no button for an empty box"); await ctx.close(); });

parts.push(async () => { const {p, ctx, api, snap} = await open({theme: "light"}); await p.fill("#est-cal-0", "700"); await p.fill("#est-name-0", FOUR);
  ok(/replaces the numbers you typed/i.test(await p.textContent(".fa-item")), "typed numbers: it says so before the tap"); await snap("after-5-typed"); ok(await val(p, "est-cal-0") === "700", "and nothing changes until the tap");
  api.next = read(cake4); await upd(p); ok(await val(p, "est-cal-0") === "880", "the tap replaces them"); ok(!api.reads[1].was, "typed numbers aren't sent as the old estimate", api.reads[1]);
  await p.fill("#est-name-0", LONG); ok(!/you typed/i.test(await p.textContent(".fa-item")), "the warning is gone after an update"); await ctx.close(); });

parts.push(async () => { const {p, ctx, api} = await open({items: [CAKE, EGGS]}); await p.tap('[data-act="festsrv"][data-s="2"]'); await p.fill("#est-cal-1", "300"); await p.fill("#est-name-0", FOUR); ok(await p.locator(UPD).count() === 1, "two foods: only the edited one gets a button");
  api.next = read(cake4); await upd(p); ok(await val(p, "est-cal-0") === "1760" && api.reads[1].was.cal === 660, "Servings at 2: the new numbers are doubled", [await val(p, "est-cal-0"), api.reads[1]]); ok(await val(p, "est-cal-1") === "300", "the other food keeps its numbers");
  await p.tap('[data-act="festsrv"][data-s="1"]'); ok(await val(p, "est-cal-0") === "880" && await val(p, "est-cal-1") === "150", "back to 1 serving");
  await p.fill("#est-name-1", "Two eggs and toast"); api.next = read(EGGS, {name: "Toast", cal: 160, protein: 5, carbs: 28, fat: 2}); await upd(p); ok(await val(p, "est-cal-1") === "300" && await val(p, "est-name-1") === "Two eggs and toast" && !await p.$("#est-name-2"), "words that name two foods are added up in one"); await ctx.close(); });

parts.push(async () => { const {p, ctx, api, snap} = await open(); await p.tap('[data-act="festadd"]'); await p.fill("#est-name-1", "Black coffee with milk"); api.next = read({name: "Coffee", cal: 30, protein: 2, carbs: 3, fat: 1}); await upd(p);
  ok(await val(p, "est-cal-1") === "30" && !api.reads[1].was, "a food the member adds gets numbers from its words");
  await p.fill("#est-name-0", FOUR); api.next = {status: 502, json: {error: "Couldn't read that right now. Try again in a minute."}}; await upd(p);
  ok(await val(p, "est-cal-0") === "660" && /Try again in a minute/.test(await p.textContent(".fa-item")) && await p.isVisible(UPD), "a failed read keeps the numbers, says why and can be tried again"); await snap("after-6-failed");
  api.next = {json: {items: [], note: "No food found."}}; await upd(p); ok(await val(p, "est-cal-0") === "660" && !/photo/i.test(await p.textContent(".fa-item [role=alert]")), "no food found: the numbers stay");
  api.next = {status: 502, json: {error: "Couldn't read that. Try a clearer photo or add a few words."}}; await upd(p); ok(!/photo/i.test(await p.textContent(".fa-item [role=alert]")), "words that can't be read don't ask for a photo");
  api.next = {status: 429, json: {error: "You've hit today's limit of 30 food reads. Enter the numbers yourself, or try tomorrow."}}; await upd(p); ok(/limit of 30/.test(await p.textContent(".fa-item [role=alert]")), "the daily limit is said as it is"); await ctx.close(); });

parts.push(async () => { const {p, ctx, api} = await open({items: [CAKE, EGGS]}); api.wait = 900; await p.fill("#est-name-0", FOUR); api.next = read(cake4); await p.tap(UPD); await p.waitForTimeout(150);
  ok(await p.isDisabled(".fa-add") && await p.isDisabled(UPD), "while it reads, Add and the button wait"); await p.tap(UPD, {force: true}).catch(() => {}); await p.fill("#est-name-1", "Three eggs"); await p.waitForTimeout(1200);
  ok(api.reads.length === 2, "one tap, one read", api.reads.length); ok(await val(p, "est-name-1") === "Three eggs" && await p.evaluate(() => document.activeElement.id) === "est-name-1", "typing in another food isn't lost"); ok(await p.isEnabled(".fa-add"), "Add works again");
  api.next = read(EGGS); await p.tap(UPD); await p.waitForTimeout(100); await p.tap('[data-act="festdel"][data-i="1"]'); await p.waitForTimeout(1200); ok(!await p.$("#est-name-1") && await val(p, "est-cal-0") === "880" && await p.isEnabled(".fa-add"), "a food removed while it reads stays removed"); await ctx.close(); });
await Promise.all(parts.map(f => f().catch(e => ok(false, "a part stopped: " + String(e).slice(0, 200)))));
ok(!errs.length, "no app errors", errs.slice(0, 3));
await b.close(); srv.close(); console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
