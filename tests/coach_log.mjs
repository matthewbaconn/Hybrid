// Logging through the coach (Jan 1, 2027, Boss: "whatever a member can change by hand, they can ask the coach for"). Mocks the API in the
// browser (no live data). Checks, through the coach sheet: food in words, a workout, weight and the check-in, each saved the way the app's own
// form saves it, Undo, units, and what is refused. The server's side is in tests/ask.mjs. Run: node tests/coach_log.mjs   (serves this folder itself)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import "../units.js"; import "../plan.js";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), ".."), HP = globalThis.HP;
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(8142);
let bad = 0; const J = JSON.stringify, t = (ok, name, x) => { console.log((ok ? "ok   " : "FAIL ") + name + (ok || x == null ? "" : "\n     " + (typeof x === "string" ? x : J(x)))); if (!ok) bad++; };
const A = HP.addDays, now = new Date(), T = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(x => String(x).padStart(2, "0")).join("-"), MON = HP.mondayOf(T), NEXT = A(MON, 7);
const FIT = {weight: 185, heightIn: 70, age: 31, sex: "m", daily: "some", name: "Alex", pv: 7, rwFit: 1, start: MON, built: T, prDist: "none", liftExp: "Some", goal: "fitness", weekly: 15, longest: 6, easyPace: 600, days: [0, 1, 3, 6], longDay: 6, lifts: 2, liftDays: [1, 4], ownWeek: 1};
const ride = (d, min, n, from = 1) => Array.from({length: n}, (_, i) => ({id: "r" + d + i, date: A(MON, (from + i) * 7 + d), kind: "bike", title: "Easy ride · " + min + " min", min}));
const bikes = (prof, mon) => [0, 1, 2, 3, 4, 5, 6].map(i => HP.dayOf(HP.buildPlan(prof, T), A(mon, i)).sessions.filter(s => s.type === "bike").map(s => s.min).join("+")).join(",");
const cls = p => (p.classes || []).map(c => [c.sport, c.days.join(""), c.min, c.own || 0, c.name || ""].join(":")).join(" ");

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
    if (u.pathname === "/api/activity" && m === "POST") return r.fulfill({json: {activity: {...JSON.parse(r.request().postData()), id: "a0000000000000000001", source: "manual"}}});
    if (u.pathname === "/api/done") s.ticks.push(JSON.parse(r.request().postData())); if (m === "PUT" && u.pathname === "/api/profile"){ s.saved = JSON.parse(r.request().postData()).profile; s.prof = s.saved; }
    return r.fulfill({json: {ok: true}}); });
  await ctx.addInitScript(() => { try { localStorage.setItem("hp-token", "x"); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-tips", JSON.stringify({id: "g1", t: ["today", "plan", "food", "progress", "activities"]})); } catch(e){} });
  await p.goto("http://localhost:8142/#plan"); await p.waitForSelector("#tabbar:not([hidden])", {timeout: 20000}); await p.waitForTimeout(700); p.setDefaultTimeout(8000);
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
let jobs = [
  () => guard("food", async () => { const s = await open(FIT), x = await s.ask("I had two eggs and toast for breakfast", [L("food", {meal: "Breakfast", text: "two eggs and toast"})]); t(s.sent.can.includes("log"), "the app says it can log", s.sent.can); t(x.btns[0] === "Log breakfast: two eggs and toast", "the button names the meal and food", x.btns);
    await s.tap(); const f = sent(s, "POST", "/api/food").filter(d => d.items); t(f.length === 1 && f[0].meal === "Breakfast" && f[0].date === T && f[0].items.length === 2 && sent(s, "POST", "/api/food/analyze")[0].text === "two eggs and toast", "read like typed food, and saved to that meal", s.log); t(/✓ Breakfast.*280/.test((await s.said()).replace(/\n/g, " ")), "the coach says the calories", await s.said());
    await undo(s); t(sent(s, "DELETE", "/api/food/").length === 2 && !/✓/.test(await s.said()), "Undo takes both foods out again", [s.log, await s.said()]);
    s.foodErr = "You've hit today's limit of 30 food reads."; await s.ask("And oats", [L("food", {text: "oats"})]); await s.tap(); t(!/✓/.test(await s.said()) && (await s.p.locator(".toast").innerText()).includes("limit") && (await s.p.locator('.ask-acts [data-act="askdo"]').last().isEnabled()), "a refused read says why and the button stays", await s.said()); await s.ctx.close(); }),
  () => guard("workout", async () => { const s = await open(FIT), x = await s.ask("I ran 5 miles in 45 minutes, felt like a 6", [L("workout", {kind: "run", mi: 5, min: 45, rpe: 6})]); t(/^Log a run: 5 mi · 45 min · effort 6\/10/.test(x.btns[0]), "the button shows what will be saved", x.btns);
    await s.tap(); const w = sent(s, "POST", "/api/activity"); t(w.length === 1 && w[0].type === "run" && w[0].mi === 5 && w[0].minutes === 45 && w[0].rpe === 6 && w[0].date === T && w[0].typed === 1 && /^[a-z0-9]{6,40}$/.test(w[0].cid), "saved like the log form", w); await undo(s); t(sent(s, "DELETE", "/api/activity/a0").length === 1, "Undo takes it out", s.log);
    const y = await s.ask("5 miles in 5 minutes", [L("workout", {kind: "run", mi: 5, min: 5})]); t(!y.btns.length && /check the numbers/i.test(y.text), "a time nobody can run is refused in plain words", y); const z = await s.ask("I lifted for 50 minutes yesterday", [L("workout", {kind: "lift", min: 50, date: A(T, -1), name: "Leg day"})]); t(/^Log Leg day: 50 min, yesterday/i.test(z.btns[0]), "a name and another day are on the button", z.btns); await s.ctx.close(); }),
  () => guard("twice", async () => { const s = await open(FIT, {acts: [{id: "g1", source: "garmin", type: "run", date: T, name: "Morning Run", mi: 5.1, minutes: 46}]}), x = await s.ask("Log my 5 mile run", [L("workout", {kind: "run", mi: 5, min: 45})]); t(x.btns.length === 1 && /already have a run.*Morning Run/i.test(x.text), "warns when the watch already has that run", x); await s.ctx.close(); }),
  () => guard("weight", async () => { const s = await open(FIT), x = await s.ask("I'm 182.4 today", [L("weight", {lb: 182.4})]); t(x.btns[0] === "Log your weight: 182.4 lb", "weight on the button", x.btns); await s.tap(); t(J(sent(s, "PUT", "/api/weight")) === J([{date: T, lb: 182.4}]), "weight saved", s.log); await undo(s); t(sent(s, "PUT", "/api/weight")[1].lb === null, "Undo clears a day that had none", s.log);
    await s.ask("Actually 183", [L("weight", {lb: 183})]); await s.tap(); await s.ask("No, 181", [L("weight", {lb: 181})]); await s.tap(); await undo(s); t(sent(s, "PUT", "/api/weight").pop().lb === 183, "Undo puts the day's earlier weight back", s.log); await s.ctx.close(); }),
  () => guard("units", async () => { const s = await open(FIT, {set: {units_pref: "metric"}}), x = await s.ask("82.5 kilo, and I ran 10k in an hour", [L("weight", {lb: 181.9}), L("workout", {kind: "run", mi: 6.21, min: 60})]); t(/82\.5 kg/.test(x.btns[0]) && /10 km/.test(x.btns[1]) && !/ mi\b/.test(x.btns.join()), "kilograms and kilometers for a metric member", x.btns); await s.ctx.close(); }),
  () => guard("checkin", async () => { const c = {sleep_h: 7, sleep_q: 4, soreness: 2, energy: 4, stress: 1}, s = await open(FIT), x = await s.ask("Check me in", [L("checkin", c)]); t(/^Check in: Sleep 7, Quality Good, Legs Light, Energy Good, Stress Calm$/.test(x.btns[0]), "the five answers are on the button", x.btns); await s.tap(); t(J(sent(s, "PUT", "/api/checkin")) === J([{date: T, ...c}]) && /✓/.test(await s.said()), "check-in saved", s.log);
    const w = await open(FIT, {me: {health: [{date: T, sleep_h: 7, rhr: 50, hrv: 60}]}}), y = await w.ask("Check me in", [L("checkin", c)]); t(!y.btns.length && /watch/i.test(y.text), "no survey when a watch fills it in", y); await s.ctx.close(); await w.ctx.close(); }),
];
if (process.env.ONLY) jobs = jobs.filter(f => String(f).includes(process.env.ONLY));
await Promise.all([0, 1, 2].map(async () => { while (jobs.length) await jobs.shift()(); }));
await b.close(); srv.close(); console.log(bad ? "\n" + bad + " failed" : "\nAll passed"); process.exit(bad ? 1 : 0);
