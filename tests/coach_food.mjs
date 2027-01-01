// Food through the coach (Jan 1, 2027, Boss: "whatever a member can change by hand, they can ask the coach for"). Mocks the API in the browser
// (no live data, no AI call). Checks, through the coach sheet: delete one logged food or a whole meal, log a meal again, make a meal prep plan,
// check off the grocery list, and save a sweat rate; what is sent is what the same taps by hand send, and what can't be done is said in plain
// words. The server's side is in tests/ask.mjs. Run: node tests/coach_food.mjs   (serves this folder itself)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import "../units.js"; import "../plan.js";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), ".."), HP = globalThis.HP;
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(8147);
let bad = 0; const J = JSON.stringify, t = (ok, name, x) => { console.log((ok ? "ok   " : "FAIL ") + name + (ok || x == null ? "" : "\n     " + (typeof x === "string" ? x : J(x)))); if (!ok) bad++; };
const A = HP.addDays, now = new Date(), T = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(x => String(x).padStart(2, "0")).join("-"), MON = HP.mondayOf(T), NEXT = A(MON, 7);
const FIT = {weight: 185, heightIn: 70, age: 31, sex: "m", daily: "some", name: "Alex", pv: 7, rwFit: 1, start: MON, built: T, prDist: "none", liftExp: "Some", goal: "fitness", weekly: 15, longest: 6, easyPace: 600, days: [0, 1, 3, 6], longDay: 6, lifts: 2, liftDays: [1, 4], ownWeek: 1};

const b = await chromium.launch();
async function open(prof, o = {}){
  const ctx = await b.newContext({viewport: {width: 393, height: 852}, isMobile: true, hasTouch: true}), p = await ctx.newPage(), s = {p, ctx, saved: null, sent: null, ticks: [], log: [], prof: JSON.parse(J(prof)), reply: null};
  p.on("pageerror", e => t(false, "page error", e.stack.slice(0, 300))); await p.route(/fonts\.|tile\.|open-meteo/, r => r.abort());
  await p.route(/workers\.dev|api\.milesetapp/, r => { const u = new URL(r.request().url()), m = r.request().method();
    if (u.pathname === "/api/me") return r.fulfill({json: {user: {id: "g1", name: "Alex", email: "g@t.test", terms_at: "2026-11-18T10:00:00Z", created: A(T, -90)}, profile: s.prof, activities: o.acts || [], ...(o.me || {}), done: [], settings: {ai: true, ...(o.set || {})}, features: {ask: true, liftdays: true, classes: true, moveone: true, clean: true, nav: true, simple: true, easyplan: !o.off}, strava: {}, garmin: {}, push: {}}});
    if (u.pathname === "/api/ask"){ s.sent = JSON.parse(r.request().postData()); return r.fulfill({json: s.reply}); }
    if (m !== "GET" && !/done|profile/.test(u.pathname)){ const d = r.request().postData(); s.log.push([m, u.pathname, d ? JSON.parse(d) : null]); }
    if (u.pathname === "/api/food/analyze") return s.foodErr ? r.fulfill({status: 429, json: {error: s.foodErr}}) : r.fulfill({json: {items: [{name: "Eggs", cal: 160, protein: 12, carbs: 1, fat: 11}, {name: "Toast", cal: 120, protein: 4, carbs: 22, fat: 2}], note: ""}});
    if (u.pathname === "/api/food" && m === "POST"){ const d = JSON.parse(r.request().postData()); return r.fulfill({json: {items: d.items.map((x, i) => ({...x, id: "f000000000000000000" + i, meal: d.meal, date: d.date}))}}); }
    if (u.pathname === "/api/mealplan") return s.planErr ? r.fulfill({status: 402, json: {error: s.planErr}}) : r.fulfill({json: {mealplan: {...MP, diet: "vegetarian"}}});
    if (u.pathname === "/api/settings" && m === "PUT") return r.fulfill({json: {settings: JSON.parse(r.request().postData())}});
    if (u.pathname === "/api/activity" && m === "POST") return r.fulfill({json: {activity: {...JSON.parse(r.request().postData()), id: "a0000000000000000001", source: "manual"}}});
    if (u.pathname === "/api/done") s.ticks.push(JSON.parse(r.request().postData())); if (m === "PUT" && u.pathname === "/api/profile"){ s.saved = JSON.parse(r.request().postData()).profile; s.prof = s.saved; }
    return r.fulfill({json: {ok: true}}); });
  await ctx.addInitScript(() => { try { localStorage.setItem("hp-token", "x"); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-tips", JSON.stringify({id: "g1", t: ["today", "plan", "food", "progress", "activities"]})); } catch(e){} });
  await p.goto("http://localhost:8147/#plan"); await p.waitForSelector("#tabbar:not([hidden])", {timeout: 20000}); await p.waitForTimeout(700); p.setDefaultTimeout(8000);
  if (await p.locator(".back.nvk").count()){ await p.locator(".back.nvk button").last().click(); await p.waitForTimeout(500); }
  // ask, see the buttons, tap the n-th
  s.ask = async (q, actions) => { s.reply = {answer: "Here you go.", actions}; if (!await p.locator("#ask-q").count()){ if (!await p.locator("#askbar:visible").count()) await p.locator('#tabbar [data-tab="today"]').click(); await p.locator("#askbar:visible").click(); await p.waitForSelector("#ask-q"); await p.waitForTimeout(600); }
    const n = await p.locator(".ask-log .ask-meta").count(); await p.fill("#ask-q", q); await p.press("#ask-q", "Enter"); await p.waitForFunction(k => document.querySelectorAll(".ask-log .ask-meta").length > k, n); await p.waitForTimeout(300);
    return {btns: await p.locator(".ask-acts").last().locator('[data-act="askdo"]').allInnerTexts(), text: await p.locator(".ask-acts").last().innerText()}; };
  s.tap = async () => { s.saved = null; await p.locator(".ask-acts").last().locator('[data-act="askdo"]').first().click(); await p.waitForTimeout(700); return s.saved; };
  s.said = () => p.locator(".ask-acts").last().innerText();
  return s;
}
const guard = (name, f) => f().catch(e => t(false, name + " crashed", String(e.message || e).slice(0, 400)));
const on = (prof, d) => HP.dayOf(HP.buildPlan(prof, T), d).sessions, ty = (prof, d) => on(prof, d).map(s => s.type + (s.skipped ? "-" : "")).join("+");
const L = (what, x) => ({type: "log", what, date: T, ...x}), sent = (s, m, p) => s.log.filter(x => x[0] === m && x[1].startsWith(p)).map(x => x[2]);
const undo = async s => { await s.p.locator(".ask-acts").last().locator(".ask-undo").last().click(); await s.p.waitForTimeout(600); };
const MP = {id: "mp1", diet: "any", avoid: "", preps: [{label: "Prep 1", meals: [{slot: "Lunch", name: "Chicken bowl", cal: 700, protein: 45}]}], grocery: [{section: "Protein", items: ["Chicken breast, 3 lb", "Eggs, 1 dozen"]}, {section: "Grains", items: ["Rice, 2 lb"]}], tips: []};
const F = (what, x) => ({type: "food", what, ...x}), Y = A(T, -1), fd = (id, date, meal, name, cal) => ({id, date, meal, name, cal, protein: 20, carbs: 10, fat: 5});
const ATE = [fd("f0000000000000000011", T, "Breakfast", "Greek yogurt", 150), fd("f0000000000000000012", T, "Breakfast", "Granola", 220), fd("f0000000000000000013", Y, "Lunch", "Chicken burrito", 780), fd("f0000000000000000014", Y, "Lunch", "Chips", 210)];
let jobs = [
  () => guard("remove", async () => { const s = await open(FIT, {me: {food: ATE}}), x = await s.ask("I didn't eat the granola", [F("remove", {date: T, name: "granola"})]); t(s.sent.can.includes("food"), "the app says it can change food", s.sent.can); t(/^Delete Granola/.test(x.btns[0]) && /220 cal/.test(x.btns[0]), "the button names the food and its calories", x.btns);
    await s.tap(); t(s.log.filter(l => l[0] === "DELETE").map(l => l[1]).join() === "/api/food/f0000000000000000012" && /✓/.test(await s.said()), "only that food goes", s.log); await undo(s); const back = sent(s, "POST", "/api/food").filter(d => d.items); t(back.length === 1 && back[0].meal === "Breakfast" && back[0].date === T && back[0].items[0].name === "Granola" && back[0].items[0].cal === 220, "Undo puts it back with its numbers", back);
    const y = await s.ask("Delete yesterday's lunch", [F("remove", {date: Y, meal: "Lunch"})]); t(/lunch/i.test(y.btns[0]) && /990 cal/.test(y.btns[0]) && /Chicken burrito, Chips/.test(y.text), "a whole meal, with what's in it", y); await s.tap(); t(s.log.filter(l => l[0] === "DELETE").length === 3, "both foods go", s.log);
    const z = await s.ask("Delete the pizza", [F("remove", {date: T, name: "Pizza"})]); t(!z.btns.length && /Greek yogurt/.test(z.text), "a food that isn't there: says what is", z); await s.ctx.close(); }),
  () => guard("again", async () => { const s = await open(FIT, {me: {food: ATE}}), x = await s.ask("Same lunch as yesterday", [F("again", {from: Y, meal: "Lunch", date: T})]); t(/lunch/i.test(x.btns[0]) && /990 cal/.test(x.btns[0]), "the button names the meal", x.btns); await s.tap(); const f = sent(s, "POST", "/api/food").filter(d => d.items); t(f.length === 1 && f[0].date === T && f[0].meal === "Lunch" && f[0].items.map(i => i.cal).join() === "780,210", "the same foods with the same numbers, no AI read", s.log); t(!sent(s, "POST", "/api/food/analyze").length, "nothing is read again"); await undo(s); t(s.log.filter(l => l[0] === "DELETE").length === 2, "Undo takes them out", s.log);
    const y = await s.ask("Same dinner", [F("again", {from: Y, meal: "Dinner", date: T})]); t(!y.btns.length && /nothing logged/i.test(y.text), "an empty meal says so", y); await s.ctx.close(); }),
  () => guard("prep", async () => { const s = await open(FIT), x = await s.ask("Make me a vegetarian meal prep without mushrooms", [F("mealplan", {diet: "vegetarian", avoid: "mushrooms", time: "quick"})]); t(/vegetarian/i.test(x.btns[0]) && /mushrooms/.test(x.btns[0]) && /check labels/i.test(x.text), "the button says what is made, with the allergy line", x); await s.tap(); const m = sent(s, "POST", "/api/mealplan"); t(m.length === 1 && m[0].diet === "vegetarian" && m[0].avoid === "mushrooms" && m[0].time === "quick" && m[0].cal >= 1500 && m[0].protein > 40, "made like the Meal prep page does, on their own targets", m); t(/✓/.test(await s.said()), "and it says it's ready", await s.said());
    const y = await s.ask("Got the chicken and rice", [F("grocery", {items: ["chicken breast", "rice"], on: true})]); await s.tap(); t(/^Check off Chicken breast, 3 lb and Rice, 2 lb/.test(y.btns[0]) && J(await s.p.evaluate(() => Object.keys(JSON.parse(localStorage.getItem("hy-groc-mp1"))))) === J(["0-0", "1-0"]), "groceries are ticked", y.btns); await s.ctx.close(); }),
  () => guard("free", async () => { const s = await open(FIT, {me: {limits: {meal_prep: false}}}), x = await s.ask("Meal prep please", [F("mealplan", {diet: "any"})]); t(!x.btns.length && /Pro/.test(x.text), "a Free member hears it's part of Pro", x); const y = await s.ask("Got the rice", [F("grocery", {items: ["rice"], on: true})]); t(!y.btns.length && /no grocery list/i.test(y.text), "no list yet", y); await s.ctx.close(); }),
  () => guard("sweat", async () => { const s = await open(FIT), x = await s.ask("I went from 185 to 183.5 in an hour and drank 10 oz", [F("sweat", {pre: 185, post: 183.5, oz: 10, min: 60})]); t(/34 oz an hour/.test(x.btns[0]), "the sweat rate is on the button", x.btns); await s.tap(); t(J(sent(s, "PUT", "/api/settings").filter(z => z.sweat_oz)) === J([{sweat_oz: 34}]), "saved like the Race fueling page", s.log); const y = await s.ask("185 to 200", [F("sweat", {pre: 185, post: 200, oz: 0, min: 60})]); t(!y.btns.length && /check the numbers/i.test(y.text), "numbers that can't be", y); await s.ctx.close(); }),
];
if (process.env.ONLY) jobs = jobs.filter(f => String(f).includes(process.env.ONLY));
await Promise.all([0, 1, 2].map(async () => { while (jobs.length) await jobs.shift()(); }));
await b.close(); srv.close(); console.log(bad ? "\n" + bad + " failed" : "\nAll passed"); process.exit(bad ? 1 : 0);
