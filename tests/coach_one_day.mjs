// One-day changes through the coach (Jan 1, 2027, Boss: "whatever a member can change by hand, they can ask the coach for"). Mocks the API
// in the browser (no live data). Checks, through the coach sheet: skip one workout and put it back, take off one they added, move only one
// workout of a day, put a named workout in another's place, tick a workout as done, four changes in one answer, Undo, and what is refused.
// The server's side is in tests/ask.mjs. Run: node tests/coach_one_day.mjs   (serves this folder itself)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import "../units.js"; import "../plan.js";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), ".."), HP = globalThis.HP;
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(8141);
let bad = 0; const J = JSON.stringify, t = (ok, name, x) => { console.log((ok ? "ok   " : "FAIL ") + name + (ok || x == null ? "" : "\n     " + (typeof x === "string" ? x : J(x)))); if (!ok) bad++; };
const A = HP.addDays, now = new Date(), T = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(x => String(x).padStart(2, "0")).join("-"), MON = HP.mondayOf(T), NEXT = A(MON, 7);
const FIT = {weight: 185, heightIn: 70, age: 31, sex: "m", daily: "some", name: "Alex", pv: 7, rwFit: 1, start: MON, built: T, prDist: "none", liftExp: "Some", goal: "fitness", weekly: 15, longest: 6, easyPace: 600, days: [0, 1, 3, 6], longDay: 6, lifts: 2, liftDays: [1, 4], ownWeek: 1};
const ride = (d, min, n, from = 1) => Array.from({length: n}, (_, i) => ({id: "r" + d + i, date: A(MON, (from + i) * 7 + d), kind: "bike", title: "Easy ride · " + min + " min", min}));
const bikes = (prof, mon) => [0, 1, 2, 3, 4, 5, 6].map(i => HP.dayOf(HP.buildPlan(prof, T), A(mon, i)).sessions.filter(s => s.type === "bike").map(s => s.min).join("+")).join(",");
const cls = p => (p.classes || []).map(c => [c.sport, c.days.join(""), c.min, c.own || 0, c.name || ""].join(":")).join(" ");

const b = await chromium.launch();
async function open(prof, o = {}){
  const ctx = await b.newContext({viewport: {width: 393, height: 852}, isMobile: true, hasTouch: true}), p = await ctx.newPage(), s = {p, ctx, saved: null, sent: null, ticks: [], prof: JSON.parse(J(prof)), reply: null};
  p.on("pageerror", e => t(false, "page error", e.stack.slice(0, 300))); await p.route(/fonts\.|tile\.|open-meteo/, r => r.abort());
  await p.route(/workers\.dev|api\.milesetapp/, r => { const u = new URL(r.request().url()), m = r.request().method();
    if (u.pathname === "/api/me") return r.fulfill({json: {user: {id: "g1", name: "Alex", email: "g@t.test", terms_at: "2026-11-18T10:00:00Z", created: A(T, -90)}, profile: s.prof, activities: [], done: [], settings: {ai: true}, features: {ask: true, liftdays: true, classes: true, moveone: true, clean: true, nav: true, simple: true, easyplan: !o.off}, strava: {}, garmin: {}, push: {}}});
    if (u.pathname === "/api/ask"){ s.sent = JSON.parse(r.request().postData()); return r.fulfill({json: s.reply}); }
    if (u.pathname === "/api/done") s.ticks.push(JSON.parse(r.request().postData())); if (m === "PUT" && u.pathname === "/api/profile"){ s.saved = JSON.parse(r.request().postData()).profile; s.prof = s.saved; }
    return r.fulfill({json: {ok: true}}); });
  await ctx.addInitScript(() => { try { localStorage.setItem("hp-token", "x"); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-tips", JSON.stringify({id: "g1", t: ["today", "plan", "food", "progress", "activities"]})); } catch(e){} });
  await p.goto("http://localhost:8141/#plan"); await p.waitForSelector("#tabbar:not([hidden])", {timeout: 20000}); await p.waitForTimeout(700); p.setDefaultTimeout(8000);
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
const TUE = A(NEXT, 1), WED = A(NEXT, 2), THU = A(NEXT, 3), act = (o, date, type, x) => ({type: "day", do: o, date, kind: type, ...x});
let jobs = [
  () => guard("one", async () => { const s = await open(FIT); t(ty(FIT, TUE) === "workout+lift" && ty(FIT, WED) === "" && ty(FIT, THU) === "easy", "the plan this test expects", [ty(FIT, TUE), ty(FIT, WED), ty(FIT, THU)]);
    let x = await s.ask("Skip Tuesday's run", [act("skip", TUE, "workout")]); t(s.sent.can.includes("day"), "the app says it can do one-day changes", s.sent.can); t(x.btns.length === 1 && /^Skip Tuesday/.test(x.btns[0]), "the button names the workout and day", x.btns);
    let q = await s.tap(); t(q && ty(q, TUE) === "workout-+lift", "only that workout is skipped", q && ty(q, TUE)); t(await s.p.locator("#ask-q").count() === 1 && /✓/.test(await s.said()), "the coach stays open and says it's done", await s.said());
    x = await s.ask("Put it back", [act("unskip", TUE, "workout")]); q = await s.tap(); t(q && ty(q, TUE) === "workout+lift", "and put back", x);
    x = await s.ask("Move Tuesday's strength to Wednesday", [act("move", TUE, "lift", {to: WED})]); q = await s.tap(); t(q && ty(q, TUE) === "workout" && ty(q, WED) === "lift", "only the strength moves", q && [ty(q, TUE), ty(q, WED)]);
    t(await s.p.locator(".toast-undo").count() === 0, "Undo sits in the chat, not over the next button"); await s.p.locator(".ask-acts").last().locator(".ask-undo").click(); await s.p.waitForTimeout(600); t(ty(s.prof, TUE) === "workout+lift" && !/✓/.test(await s.said()), "Undo puts it back, and the coach shows the button again", [ty(s.prof, TUE), await s.said()]);
    x = await s.ask("Swim instead of Thursday's run", [act("replace", THU, "easy", {with: {kind: "swim", title: "Easy swim", min: 45}})]); t(/swim/i.test(x.btns[0]) && /Thursday/.test(x.btns[0]), "the button says what comes in its place", x.btns); q = await s.tap(); t(q && ty(q, THU) === "swim" && on(q, THU)[0].min === 45, "the named workout takes its place", q && on(q, THU).map(z => z.title)); await s.ctx.close(); }),
  () => guard("added", async () => { const s = await open({...FIT, adds: ride(3, 60, 2)}); const x = await s.ask("Take off Thursday's ride", [act("remove", THU, "bike")]), q = await s.tap(); t(/^Take off Thursday/.test(x.btns[0]) && ty(q, THU) === "easy" && ty(q, A(THU, 7)).endsWith("bike"), "one added workout goes, the next week's stays", [x.btns, ty(q, THU), ty(q, A(THU, 7))]);
    const z = await s.ask("Skip Tuesday's run", [act("skip", TUE, "easy")]); t(/^Skip Tuesday/.test(z.btns[0]), "a run the app has made easier, or harder, than the server's copy is still found", z.btns);
    const y = await s.ask("Take off Thursday's run", [act("remove", THU, "easy")]); t(!y.btns.length && /isn't possible/.test(y.text), "a workout of the plan itself can be skipped, not taken off", y); await s.ctx.close(); }),
  () => guard("four", async () => { const s = await open(FIT); const x = await s.ask("Clear my Tuesday and Thursday", [act("skip", TUE, "workout"), act("move", TUE, "lift", {to: WED}), act("skip", THU, "easy"), act("skip", A(NEXT, 4), "lift"), act("skip", A(NEXT, 6), "long")]); t(x.btns.length === 4, "up to four changes in one answer", x.btns);
    await s.tap(); await s.tap(); const q = await s.tap(); t(q && ty(q, THU) === "easy-" && ty(q, WED) === "lift" && /workout-/.test(ty(q, TUE)), "each one is its own tap, and they add up", [ty(q, TUE), ty(q, WED), ty(q, THU)]); const un = s.p.locator(".ask-acts").last().locator(".ask-undo"); t(await un.count() === 1, "only the last change can be undone, so an earlier Undo never takes later ones with it", await un.count()); await un.click(); await s.p.waitForTimeout(700); t(ty(s.prof, THU) === "easy" && ty(s.prof, WED) === "lift" && await un.count() === 1, "then the one before it", [ty(s.prof, THU), await un.count()]); await s.ctx.close(); }),
  () => guard("done", async () => { const p7 = {...FIT, days: [0, 1, 2, 3, 4, 5, 6], weekly: 30, lifts: 0, liftDays: undefined, ownWeek: undefined, noLift: true}, k = on(p7, T)[0].type, s = await open(p7); const x = await s.ask("I did today's run", [act("done", T, k)]); await s.tap(); t(/^Mark today/.test(x.btns[0]) && s.ticks.length === 1 && s.ticks[0].key === T + "-0" && s.ticks[0].done === true, "today's workout is ticked", [x.btns, s.ticks]);
    const y = await s.ask("Tomorrow's too", [act("done", A(T, 1), "easy")]); t(!y.btns.length, "a workout that hasn't come yet can't be ticked", y); const z = await s.ask("Skip today", [act("skip", T, k)]); t(!z.btns.length, "a done workout can't be skipped", z);
    await s.ask("I didn't do it after all", [act("undone", T, k)]); await s.tap(); t(s.ticks.length === 2 && s.ticks[1].done === false, "the tick comes off again", s.ticks); await s.ctx.close(); }),
];
if (process.env.ONLY) jobs = jobs.filter(f => String(f).includes(process.env.ONLY));
await Promise.all([0, 1, 2].map(async () => { while (jobs.length) await jobs.shift()(); }));
await b.close(); srv.close(); console.log(bad ? "\n" + bad + " failed" : "\nAll passed"); process.exit(bad ? 1 : 0);
