// Strength through the coach (Jan 1, 2027, Boss: "whatever a member can change by hand, they can ask the coach for"). Mocks the API in the
// browser (no live data). Checks, through the coach sheet: swap one exercise, a new exercise list for one day, log weights and reps (the same
// every set, and set by set), did it as planned, the set order, and My workouts made, changed and deleted; what is saved is what the same taps
// by hand save, and what can't be done is said in plain words. The server's side is in tests/ask.mjs.
// Run: node tests/coach_strength.mjs   (serves this folder itself)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import "../units.js"; import "../plan.js";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), ".."), HP = globalThis.HP;
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(8146);
let bad = 0; const J = JSON.stringify, t = (ok, name, x) => { console.log((ok ? "ok   " : "FAIL ") + name + (ok || x == null ? "" : "\n     " + (typeof x === "string" ? x : J(x)))); if (!ok) bad++; };
const A = HP.addDays, now = new Date(), T = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(x => String(x).padStart(2, "0")).join("-"), MON = HP.mondayOf(T), NEXT = A(MON, 7);
const FIT = {weight: 185, heightIn: 70, age: 31, sex: "m", daily: "some", name: "Alex", pv: 7, rwFit: 1, start: MON, built: T, prDist: "none", liftExp: "Some", goal: "fitness", weekly: 15, longest: 6, easyPace: 600, days: [0, 1, 3, 6], longDay: 6, lifts: 2, liftDays: [1, 4], ownWeek: 1};

const b = await chromium.launch();
async function open(prof, o = {}){
  const ctx = await b.newContext({viewport: {width: 393, height: 852}, isMobile: true, hasTouch: true}), p = await ctx.newPage(), s = {p, ctx, saved: null, sent: null, ticks: [], log: [], prof: JSON.parse(J(prof)), reply: null};
  p.on("pageerror", e => t(false, "page error", e.stack.slice(0, 300))); await p.route(/fonts\.|tile\.|open-meteo/, r => r.abort());
  await p.route(/workers\.dev|api\.milesetapp/, r => { const u = new URL(r.request().url()), m = r.request().method();
    if (u.pathname === "/api/me") return r.fulfill({json: {user: {id: "g1", name: "Alex", email: "g@t.test", terms_at: "2026-11-18T10:00:00Z", created: A(T, -90)}, profile: s.prof, activities: o.acts || [], ...(o.me || {}), done: [], settings: {ai: true, ...(o.set || {})}, features: {ask: true, liftdays: true, classes: true, moveone: true, clean: true, nav: true, simple: true, easyplan: !o.off, setorder: true, eachset: true}, strava: {}, garmin: {}, push: {}}});
    if (u.pathname === "/api/ask"){ s.sent = JSON.parse(r.request().postData()); return r.fulfill({json: s.reply}); }
    if (m !== "GET" && !/done|profile/.test(u.pathname)){ const d = r.request().postData(); s.log.push([m, u.pathname, d ? JSON.parse(d) : null]); }
    if (u.pathname === "/api/food/analyze") return s.foodErr ? r.fulfill({status: 429, json: {error: s.foodErr}}) : r.fulfill({json: {items: [{name: "Eggs", cal: 160, protein: 12, carbs: 1, fat: 11}, {name: "Toast", cal: 120, protein: 4, carbs: 22, fat: 2}], note: ""}});
    if (u.pathname === "/api/food" && m === "POST"){ const d = JSON.parse(r.request().postData()); return r.fulfill({json: {items: d.items.map((x, i) => ({...x, id: "f000000000000000000" + i, meal: d.meal, date: d.date}))}}); }
    if (u.pathname === "/api/activity" && m === "POST") return r.fulfill({json: {activity: {...JSON.parse(r.request().postData()), id: "a0000000000000000001", source: "manual"}}});
    if (u.pathname === "/api/done") s.ticks.push(JSON.parse(r.request().postData())); if (m === "PUT" && u.pathname === "/api/profile"){ s.saved = JSON.parse(r.request().postData()).profile; s.prof = s.saved; }
    return r.fulfill({json: {ok: true}}); });
  await ctx.addInitScript(() => { try { localStorage.setItem("hp-token", "x"); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-tips", JSON.stringify({id: "g1", t: ["today", "plan", "food", "progress", "activities"]})); } catch(e){} });
  await p.goto("http://localhost:8146/#plan"); await p.waitForSelector("#tabbar:not([hidden])", {timeout: 20000}); await p.waitForTimeout(700); p.setDefaultTimeout(8000);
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
const E = (what, x) => ({type: "lift", what, ...x}), FRI = A(NEXT, 4), names = (prof, d) => on(prof, d).filter(x => x.type === "lift")[0].steps.map(x => x[0]), EX = names(FIT, FRI), bare = x => x.replace(/ \d+ ×.*$/, ""), FIRST = bare(EX[0]);
const TOD = {...FIT, liftDays: [HP.dow(T), (HP.dow(T) + 3) % 7]}, TN = names(TOD, T);   // strength today
let jobs = [
  () => guard("swap", async () => { const s = await open(FIT), x = await s.ask("No " + FIRST + " on Friday", [E("swap", {date: FRI, from: FIRST.toLowerCase(), to: "leg press"})]); t(s.sent.can.includes("lift"), "the app says it can change strength", s.sent.can); t(x.btns[0] === "Swap " + FIRST + " for Leg press, Friday" || /^Swap .* for Leg press, Fri/.test(x.btns[0]), "the button names both exercises and the day", x.btns);
    let q = await s.tap(); t(q && names(q, FRI)[0] === EX[0].replace(FIRST, "Leg press") && J(names(q, FRI).slice(1)) === J(EX.slice(1)) && await s.p.locator("#ask-q").count() === 1, "one exercise changes, with its sets and reps", q && names(q, FRI)); await undo(s); t(J(names(s.prof, FRI)) === J(EX), "Undo brings it back", names(s.prof, FRI));
    const y = await s.ask("Swap the zercher carry", [E("swap", {date: FRI, from: "Zercher carry", to: "Farmer carry"})]); t(!y.btns.length && y.text.includes(FIRST), "an exercise that isn't in it: says what is", y);
    const z = await s.ask("Only squats and rows on Friday", [E("steps", {date: FRI, steps: ["Back squat 5 × 5", "Barbell row 4 × 8"], title: "My short day"})]); q = await s.tap(); t(/2 exercises/.test(z.btns[0]) && /Back squat 5 × 5/.test(z.text) && q && J(names(q, FRI)) === J(["Back squat 5 × 5", "Barbell row 4 × 8"]), "a whole new list for one day, shown before it is saved", [z, q && names(q, FRI)]);
    const r = await s.ask("On Wednesday", [E("steps", {date: A(NEXT, 2), steps: ["Back squat 5 × 5"]})]); t(!r.btns.length && /no strength/i.test(r.text), "a day without strength says so", r); await s.ctx.close(); }),
  () => guard("lifts", async () => { const s = await open(TOD), n0 = bare(TN[0]), x = await s.ask("I did it, 185 for 5", [L("lifts", {sets: [{ex: n0.toUpperCase(), lb: 185, reps: 5, sets: 4}]})]); t(x.btns[0].includes(n0) && /185 lb/.test(x.btns[0]) && /4 × 5/.test(x.btns[0]), "the button shows weight, sets and reps", x.btns);
    await s.tap(); const w = sent(s, "PUT", "/api/lifts"); t(w.length === 1 && w[0].date === T && w[0].sets.length === 1 && w[0].sets[0].ex === n0 && w[0].sets[0].weight === 185 && w[0].sets[0].reps === 5 && w[0].sets[0].sets === 4 && !w[0].sets[0].each, "saved under the plan's own name for it", w); t(s.ticks.length === 1 && s.ticks[0].done === true, "and today's strength is checked off", s.ticks);
    await s.ask("Curls: 30 for 12, then 35 for 8", [L("lifts", {sets: [{ex: "Hammer curl", each: [[30, 12], [35, 8]]}]})]); await s.tap(); const v = sent(s, "PUT", "/api/lifts").pop(); t(v.sets[0].weight === 35 && v.sets[0].reps === 8 && J(v.sets[0].each) === J([[30, 12], [35, 8]]), "each set keeps its own numbers", v); t(s.ticks.length === 1, "nothing is checked off twice", s.ticks); await s.ctx.close(); }),
  () => guard("planned", async () => { const s = await open(TOD), x = await s.ask("Did today's lift just like you said", [L("lifts_planned")]); t(/as planned/i.test(x.btns[0]), "did it as planned", x.btns); await s.tap(); t(s.ticks.length === 1 && /✓/.test(await s.said()), "checked off", [s.ticks, s.log]); const y = await s.ask("Again", [L("lifts_planned")]); t(!y.btns.length && /already/i.test(y.text), "only once", y); await s.ctx.close(); }),
  () => guard("order", async () => { const s = await open(FIT), x = await s.ask("I want to go round the exercises", [E("order", {order: "turn"})]); let q = await s.tap(); t(/one set of each/i.test(x.btns[0]) && q && q.liftOrder === "turn", "set order changes for every strength workout", [x.btns, q && q.liftOrder]); await undo(s); t(!s.prof.liftOrder, "and back", s.prof.liftOrder); await s.ctx.close(); }),
  () => guard("mine", async () => { const s = await open(FIT), ex = [{n: "Shoulder press", s: 4, r: 8}, {n: "Lateral raise", s: 3, r: 15}], x = await s.ask("Make me a shoulder day", [E("workout", {name: "Shoulder day", ex})]); let q = await s.tap(); t(/Shoulder day/.test(x.btns[0]) && /Lateral raise 3 × 15/.test(x.text) && q && q.myWorkouts.length === 1 && J(q.myWorkouts[0].ex) === J(ex) && /^w[0-9a-z]{8}$/.test(q.myWorkouts[0].id), "a new workout in My workouts", [x, q && q.myWorkouts]); const id = q.myWorkouts[0].id;
    await s.ask("Add dips", [E("workout", {name: "shoulder day", ex: ex.concat({n: "Dips", s: 3, r: 10})})]); q = await s.tap(); t(q && q.myWorkouts.length === 1 && q.myWorkouts[0].id === id && q.myWorkouts[0].ex.length === 3 && q.myWorkouts[0].name === "Shoulder day", "the same name changes that workout", q && q.myWorkouts);
    const y = await s.ask("Delete it", [E("workout_off", {name: "Shoulder day"})]); q = await s.tap(); t(/^Delete/.test(y.btns[0]) && q && !q.myWorkouts, "deleted", [y.btns, q && q.myWorkouts]); await undo(s); t(s.prof.myWorkouts && s.prof.myWorkouts.length === 1, "Undo brings it back", s.prof.myWorkouts); await s.ctx.close(); }),
];
if (process.env.ONLY) jobs = jobs.filter(f => String(f).includes(process.env.ONLY));
await Promise.all([0, 1, 2].map(async () => { while (jobs.length) await jobs.shift()(); }));
await b.close(); srv.close(); console.log(bad ? "\n" + bad + " failed" : "\nAll passed"); process.exit(bad ? 1 : 0);
