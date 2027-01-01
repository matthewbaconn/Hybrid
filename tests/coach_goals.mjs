// Goals and plan settings through the coach (Jan 1, 2027, Boss: "whatever a member can change by hand, they can ask the coach for"). Mocks the API
// in the browser (no live data). Checks: a new goal or race, goal time, recent race or easy pace, miles, short days, lifting set-up, a weight goal;
// the new week is shown first, nothing is saved before Confirm, everything else in the plan stays, and the app's own limits still hold. The server's
// side is in tests/ask.mjs. Run: node tests/coach_goals.mjs   (serves this folder itself)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import "../units.js"; import "../plan.js";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), ".."), HP = globalThis.HP;
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(8144);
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
  await p.goto("http://localhost:8144/#plan"); await p.waitForSelector("#tabbar:not([hidden])", {timeout: 20000}); await p.waitForTimeout(700); p.setDefaultTimeout(8000);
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
const S = x => [{type: "setup", ...x}], RACE = A(MON, 7 * 16 + 5), keep = (q, ...k) => k.every(x => J(q[x]) === J(FIT[x]));
const confirm = async s => { s.saved = null; await s.p.locator('.ask-wk [data-act="askwk"]').last().click(); await s.p.waitForTimeout(900); return s.saved; };
const one = async (s, q, x) => { const r = await s.ask(q, S(x)); if (!r.btns.length) return {...r, q: null}; await s.tap(); const early = s.saved, card = await s.p.locator(".ask-wk").last().innerText(); return {...r, early, card, q: await confirm(s)}; };
let jobs = [
  () => guard("race", async () => { const s = await open({...FIT, adds: ride(3, 60, 2)}), r = await one(s, "I signed up for a half marathon, I want 1:45", {goal: "half", race_date: RACE, goal_time: 6300}); t(s.sent.can.includes("setup"), "the app says it can", s.sent.can);
    t(/^Change my plan: Half marathon on .*goal time 1:45:00/.test(r.btns[0]), "the button names the race, the day and the time", r.btns); t(r.early === null && /Your new week/.test(r.card) && /weeks/.test(r.card), "the new week comes first, nothing saved yet", r.card);
    t(r.q && r.q.goal === "half" && r.q.raceDate === RACE && r.q.goalSec === 6300 && keep(r.q, "days", "longDay", "liftDays", "weekly", "easyPace", "weight", "name") && r.q.adds.length === 2 && r.q.built === T, "saved, with the days, lifting, miles and added rides as they were", r.q);
    await s.p.locator(".toast-undo").click(); await s.p.waitForTimeout(600); t(s.prof.goal === "fitness" && !s.prof.raceDate, "Undo brings the old plan back", s.prof); await s.ctx.close(); }),
  () => guard("needs", async () => { const s = await open(FIT); let r = await s.ask("Train me for a marathon", S({goal: "marathon"})); t(!r.btns.length && /race day/i.test(r.text), "no date: it asks for the race day", r.text); r = await s.ask("HYROX on that day", S({goal: "hyrox", race_date: RACE})); t(!r.btns.length && /hours a week/i.test(r.text), "HYROX without the hours they train: asks", r.text);
    r = await one(s, "I train 6 hours", {goal: "hyrox", race_date: RACE, hours: 6}); t(r.q && r.q.goal === "hyrox" && r.q.hours === 6, "and builds it once they say", r); await s.ctx.close(); }),
  () => guard("pace", async () => { const s = await open({...FIT, fitAt: A(T, -3)}); let r = await one(s, "I ran a 5K in 24:30", {pr_dist: "5k", pr_time: 1470}); t(/5K in 24:30/.test(r.btns[0]) && r.q.prDist === "5k" && r.q.prSec === 1470 && !r.q.easyPace && r.q.fitAt === T && r.q.goal === "fitness", "a recent race sets the paces", [r.btns, r.q]);
    r = await one(s, "My easy pace is 10:30", {easy_pace: 630}); t(/easy pace 10:30/.test(r.btns[0]) && r.q.easyPace === 630 && r.q.prDist === "none", "or their easy pace", [r.btns, r.q]); await s.ctx.close(); }),
  () => guard("miles", async () => { const s = await open(FIT); let r = await s.ask("I run 60 a week", S({weekly: 60})); t(!r.btns.length && /big jump/.test(r.text), "no big jump in miles", r.text); r = await one(s, "Build me to 30 a week, long runs of 8 lately", {peak: 30, longest: 8}); t(r.q.peak === 30 && r.q.longest === 8 && r.q.weekly === 15, "build-up and longest run", [r.btns, r.q]);
    r = await one(s, "Mondays I only have 30 minutes", {short_days: [{day: 0, min: 30}]}); t(J(r.q.shortDays) === J([{d: 0, min: 30}]) && /Mon.*30 min/.test(r.btns[0]), "a short day", [r.btns, r.q.shortDays]); await s.ctx.close(); }),
  () => guard("lift", async () => { const s = await open(FIT); let r = await one(s, "I lift at home with no equipment, 30 minutes", {gear: "home", lift_min: 30}); t(r.q.liftGear === "home" && r.q.liftMin === 30 && keep(r.q, "liftDays", "days", "goal") && /No equipment/.test(r.btns[0]) && /30 min/.test(r.btns[0]), "where and how long they lift", [r.btns, r.q]); r = await s.ask("Same again", S({gear: "home"})); t(!r.btns.length && /already/i.test(r.text), "already so: says that", r.text); await s.ctx.close(); }),
  () => guard("both", async () => { const s = await open(FIT), r = await one(s, "10K in spring, run Tue Thu Sat, lift Mon", {goal: "10k", race_date: RACE, days: [1, 3, 5], lift_days: [0], long_day: 5}); t(r.q.goal === "10k" && J(r.q.days) === "[1,3,5]" && J(r.q.liftDays) === "[0]" && r.q.longDay === 5, "a goal and its days in one go", [r.btns, r.q]); await s.ctx.close(); }),
  () => guard("weight", async () => { const s = await open(FIT); let r = await s.ask("I want to weigh 120", S({weight_goal: "lose", goal_weight: 120})); t(!r.btns.length && /doctor|healthy weight/.test(r.text), "an unsafe goal weight is refused with the app's own words", r.text); r = await one(s, "Get me to 175", {weight_goal: "lose", goal_weight: 175}); t(r.q.goalWeight === 175 && r.q.bodyGoal === "lose" && r.q.goal === "fitness" && /175 lb/.test(r.btns[0]), "a safe one is set, the workouts stay", [r.btns, r.q]);
    r = await one(s, "Forget the weight goal", {weight_goal: "none"}); t(r.q.goalWeight == null && !r.q.bodyGoal, "and taken off", r.q); r = await one(s, "I'd rather just get fitter, strength and cardio", {goal: "fit-maintain"}); t(r.q.goal === "everyday" && r.q.bodyGoal === "maintain" && r.q.lifts === 2, "switch to Get fitter", [r.btns, r.q]); await s.ctx.close(); }),
];
if (process.env.ONLY) jobs = jobs.filter(f => String(f).includes(process.env.ONLY));
await Promise.all([0, 1, 2].map(async () => { while (jobs.length) await jobs.shift()(); }));
await b.close(); srv.close(); console.log(bad ? "\n" + bad + " failed" : "\nAll passed"); process.exit(bad ? 1 : 0);
