// Time off, feeling sore or hurt, an easy week, busy days and extra races through the coach (Jan 1, 2027, Boss: "whatever a member can change
// by hand, they can ask the coach for"). Mocks the API in the browser (no live data). Each answer must save exactly what the same taps by hand
// save, keep the coach open, come back with Undo, and say in plain words why something can't be done.
// The server's side is in tests/ask.mjs. Run: node tests/coach_time_off.mjs   (serves this folder itself)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import "../units.js"; import "../plan.js";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), ".."), HP = globalThis.HP;
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(8145);
let bad = 0; const J = JSON.stringify, t = (ok, name, x) => { console.log((ok ? "ok   " : "FAIL ") + name + (ok || x == null ? "" : "\n     " + (typeof x === "string" ? x : J(x)))); if (!ok) bad++; };
const A = HP.addDays, now = new Date(), T = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(x => String(x).padStart(2, "0")).join("-"), MON = HP.mondayOf(T), NEXT = A(MON, 7);
const FIT = {weight: 185, heightIn: 70, age: 31, sex: "m", daily: "some", name: "Alex", pv: 7, rwFit: 1, start: MON, built: T, prDist: "none", liftExp: "Some", goal: "fitness", weekly: 15, longest: 6, easyPace: 600, days: [0, 1, 3, 6], longDay: 6, lifts: 2, liftDays: [1, 4], ownWeek: 1};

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
  await p.goto("http://localhost:8145/#plan"); await p.waitForSelector("#tabbar:not([hidden])", {timeout: 20000}); await p.waitForTimeout(700); p.setDefaultTimeout(8000);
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
const act = (what, x) => ({type: "off", what, ...x}), TUE = A(NEXT, 1), WED = A(NEXT, 2), THU = A(NEXT, 3);
let jobs = [
  () => guard("timeoff", async () => { const s = await open(FIT); let x = await s.ask("I'm away next Tuesday to Thursday", [act("timeoff", {from: TUE, to: THU, why: "travel"})]); t(s.sent.can.includes("off"), "the app says it can do this", s.sent.can); t(x.btns.length === 1 && /time off/i.test(x.btns[0]) && /Tue/.test(x.btns[0]) && /Thu/.test(x.btns[0]), "the button names the days", x.btns);
    let q = await s.tap(); t(q && J(q.pauses) === J([{from: TUE, to: THU, why: "travel"}]), "the time off is saved as by hand", q && q.pauses); t(await s.p.locator("#ask-q").count() === 1 && /✓/.test(await s.said()), "the coach stays open and says it's done", await s.said());
    t(await s.p.locator(".toast-undo").count() === 0, "Undo sits in the chat, not over the next button"); await s.p.locator(".ask-acts").last().locator(".ask-undo").click(); await s.p.waitForTimeout(600); t(!s.prof.pauses && !/✓/.test(await s.said()), "Undo takes it off and brings the button back", [s.prof.pauses, await s.said()]); q = await s.tap();
    x = await s.ask("I'm not going after all", [act("back")]); q = await s.tap(); t(/cancel/i.test(x.btns[0]) && q && !q.pauses, "time off that hasn't started can be cancelled", [x.btns, q && q.pauses]);
    x = await s.ask("I can't train until I'm better", [act("timeoff", {from: T, open: true, why: "sick"})]); q = await s.tap(); t(/until you're back/i.test(x.btns[0]) && /doctor/i.test(x.text) && q && q.pauses.length === 1 && q.pauses[0].open === 1 && q.pauses[0].why === "sick", "time off with no end, and when to see a doctor", [x, q && q.pauses]);
    x = await s.ask("Make it until Thursday", [act("timeoff", {from: T, to: THU, why: "sick"})]); q = await s.tap(); t(q && q.pauses.length === 1 && q.pauses[0].to === THU && !q.pauses[0].open, "time off that is going gets a new end", q && q.pauses);
    x = await s.ask("Just a bit sore", [act("sore")]); t(!x.btns.length && /paused/i.test(x.text), "nothing goes easier while the plan is paused, and it says so", x);
    x = await s.ask("I'm back", [act("back")]); q = await s.tap(); t(/back/i.test(x.btns[0]) && q && !q.pauses, "back again", [x.btns, q && q.pauses]); await s.ctx.close(); }),
  () => guard("ended", async () => { const s = await open({...FIT, pauses: [{from: A(T, -5), to: A(T, 5), why: "injured"}]}); const x = await s.ask("I'm back", [act("back")]), q = await s.tap(); t(q && J(q.pauses) === J([{from: A(T, -5), to: A(T, -1), why: "injured"}]), "coming back early keeps the days that were off, so the plan eases in", [x.btns, q && q.pauses]); await s.ctx.close(); }),
  () => guard("hurt", async () => { const s = await open(FIT); let x = await s.ask("My knee hurts when I run", [act("run")]), q = await s.tap(); t(/pause runs/i.test(x.btns[0]) && /doctor/i.test(x.text) && q && q.hurt.length === 1 && q.hurt[0].kind === "run" && HP.daysBetween(q.hurt[0].from, q.hurt[0].to) === 6, "runs pause for 7 days, and when to see a doctor", [x, q && q.hurt]);
    x = await s.ask("It's just sore really", [act("sore")]); q = await s.tap(); t(q && q.hurt.at(-1).kind === "sore" && q.hurt.filter(h => h.to >= T).length === 1, "a new answer takes over from the old one", q && q.hurt);
    x = await s.ask("All good again", [act("back")]); q = await s.tap(); t(q && !(q.hurt || []).some(h => h.to >= T), "back to normal", [x.btns, q && q.hurt]);
    x = await s.ask("Back?", [act("back")]); t(!x.btns.length && /no time off/i.test(x.text), "nothing to come back from", x); await s.ctx.close(); }),
  () => guard("easy", async () => { const s = await open(FIT); const x = await s.ask("Make this week easy", [act("easy")]), q = await s.tap(); t(/7 days easy/i.test(x.btns[0]) && q && q.hurt[0].kind === "easy" && Array.isArray(q.hurt[0].keep), "an easy week", [x, q && q.hurt]); await s.ctx.close();
    const r = await open({...FIT, goal: "10k", raceDate: A(T, 4), start: A(MON, -56), built: A(MON, -56)}), y = await r.ask("Make this week easy", [act("easy")]); t(!y.btns.length && /race/i.test(y.text), "not over a race, and it says why", y); await r.ctx.close(); }),
  () => guard("busy", async () => { const s = await open({...FIT, busy: [A(NEXT, 5)]}); let x = await s.ask("I can't train Tuesday and Thursday", [act("busy", {dates: [THU, TUE]})]), q = await s.tap(); t(/Tue/.test(x.btns[0]) && /Thu/.test(x.btns[0]) && q && J(q.busy) === J([TUE, THU, A(NEXT, 5)]) && ty(q, TUE) === "", "busy days are marked and the workouts move", [x.btns, q && q.busy, q && ty(q, TUE)]);
    x = await s.ask("Tuesday works now", [act("free", {dates: [TUE]})]); q = await s.tap(); t(q && J(q.busy) === J([THU, A(NEXT, 5)]), "one day is free again", [x.btns, q && q.busy]);
    x = await s.ask("Thursday is busy", [act("busy", {dates: [THU]})]); t(!x.btns.length && /already/i.test(x.text), "already marked", x); x = await s.ask("And in three months", [act("busy", {dates: [A(T, 90)]})]); t(!x.btns.length && /six weeks/i.test(x.text), "busy days reach six weeks ahead, as by hand", x); await s.ctx.close(); }),
  () => guard("race", async () => { const s = await open({...FIT, goal: "half", raceDate: A(NEXT, 76), weekly: 20}); let x = await s.ask("I'm also running the Town 10K", [act("race", {date: A(NEXT, 27), name: "Town 10K"})]), q = await s.tap(); t(/Town 10K/.test(x.btns[0]) && q && J(q.events) === J([{date: A(NEXT, 27), name: "Town 10K"}]) && q.raceDate === A(NEXT, 76), "an extra race, with the goal race untouched", [x.btns, q && q.events]);
    x = await s.ask("And this one", [act("race", {date: A(NEXT, 27), name: "Other"})]); t(!x.btns.length && /already/i.test(x.text) && /Town 10K/.test(x.text), "one event a day, and it says which", x);
    x = await s.ask("After my half", [act("race", {date: A(NEXT, 90), name: "Late 5K"})]); t(x.btns.length === 1 && /next plan/i.test(x.text), "a race after the plan says so first", x);
    x = await s.ask("Town 10K is off", [act("race_off", {date: A(NEXT, 27)})]); q = await s.tap(); t(/Town 10K/.test(x.btns[0]) && q && !q.events, "and off again", [x.btns, q && q.events]); await s.ctx.close(); }),
];
if (process.env.ONLY) jobs = jobs.filter(f => String(f).includes(process.env.ONLY));
await Promise.all([0, 1, 2].map(async () => { while (jobs.length) await jobs.shift()(); }));
await b.close(); srv.close(); console.log(bad ? "\n" + bad + " failed" : "\nAll passed"); process.exit(bad ? 1 : 0);
