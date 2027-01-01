// The coach sets rides, swims, classes and other sports on the same days every week, and a rebuilt plan keeps the workouts a member
// added (Jan 1, 2027, Boss). Mocks the API in the browser (no live data). Checks:
//   - plan.js: added workouts stay on a rebuild; only one that a new weekly sport now covers goes, so no day has it twice
//   - the app tells the server it can change weekly sports only where "Change my plan" is on
//   - through the coach sheet: new rides with two lengths, one more day, a new length, a class, taking them off, more than four, no change
//   - changing run days, or the plan by hand, keeps added rides; a weekly strength class never turns into the plan's own lifting days
// Run: node tests/coach_weekly_sports.mjs   (serves this folder itself)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import "../units.js"; import "../plan.js";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), ".."), HP = globalThis.HP;
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(8139);
let bad = 0; const J = JSON.stringify, t = (ok, name, x) => { console.log((ok ? "ok   " : "FAIL ") + name + (ok || x == null ? "" : "\n     " + (typeof x === "string" ? x : J(x)))); if (!ok) bad++; };
const A = HP.addDays, now = new Date(), T = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(x => String(x).padStart(2, "0")).join("-"), MON = HP.mondayOf(T), NEXT = A(MON, 7);
const FIT = {weight: 185, heightIn: 70, age: 31, sex: "m", daily: "some", name: "Alex", pv: 7, rwFit: 1, start: A(MON, -14), built: A(T, -14), prDist: "none", liftExp: "Some", goal: "fitness", weekly: 15, longest: 6, easyPace: 600, days: [0, 1, 3, 6], longDay: 6, lifts: 2, liftDays: [1, 4], ownWeek: 1};
const ride = (d, min, n, from = 1) => Array.from({length: n}, (_, i) => ({id: "r" + d + i, date: A(MON, (from + i) * 7 + d), kind: "bike", title: "Easy ride · " + min + " min", min}));
const bikes = (prof, mon) => [0, 1, 2, 3, 4, 5, 6].map(i => HP.dayOf(HP.buildPlan(prof, T), A(mon, i)).sessions.filter(s => s.type === "bike").map(s => s.min).join("+")).join(",");
const cls = p => (p.classes || []).map(c => [c.sport, c.days.join(""), c.min, c.own || 0, c.name || ""].join(":")).join(" ");

/* plan.js */
{ const adds = [...ride(0, 60, 3), ...ride(5, 90, 3)], was = {adds}, q = {classes: [{sport: "bike", days: [0], min: 45, own: 1}]};
  t(J(HP.keepAdds(was, {}, T)) === J(adds), "a rebuild keeps every added workout");
  t(J(HP.keepAdds(was, q, T)) === J(ride(5, 90, 3)), "a new weekly ride on Monday replaces the Monday rides added one by one, not the Saturday ones");
  t(HP.keepAdds({adds, classes: q.classes}, q, T).length === 6, "a weekly ride that was already there takes nothing away");
  t(HP.keepAdds({adds: ride(0, 60, 2, -3)}, q, T).length === 2, "past workouts stay");
  t(HP.keepAdds({adds: ride(0, 60, 1).map(x => ({...x, kind: "swim"}))}, q, T).length === 1, "another sport on that day stays");
  t(HP.keepAdds({}, q, T).length === 0 && HP.keepAdds(null, q, T).length === 0, "nothing added, nothing kept"); }

const b = await chromium.launch();
async function open(prof, o = {}){
  const ctx = await b.newContext({viewport: {width: 393, height: 852}, isMobile: true, hasTouch: true}), p = await ctx.newPage(), s = {p, ctx, saved: null, sent: null, prof: JSON.parse(J(prof)), reply: null};
  p.on("pageerror", e => t(false, "page error", e.stack.slice(0, 300))); await p.route(/fonts\.|tile\.|open-meteo/, r => r.abort());
  await p.route(/workers\.dev|api\.milesetapp/, r => { const u = new URL(r.request().url()), m = r.request().method();
    if (u.pathname === "/api/me") return r.fulfill({json: {user: {id: "g1", name: "Alex", email: "g@t.test", terms_at: "2026-11-18T10:00:00Z", created: A(T, -90)}, profile: s.prof, activities: [], done: [], settings: {ai: true}, features: {ask: true, liftdays: true, classes: true, clean: true, nav: true, simple: true, easyplan: !o.off}, strava: {}, garmin: {}, push: {}}});
    if (u.pathname === "/api/ask"){ s.sent = JSON.parse(r.request().postData()); return r.fulfill({json: s.reply}); }
    if (m === "PUT" && u.pathname === "/api/profile"){ s.saved = JSON.parse(r.request().postData()).profile; s.prof = s.saved; }
    return r.fulfill({json: {ok: true}}); });
  await ctx.addInitScript(() => { try { localStorage.setItem("hp-token", "x"); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-tips", JSON.stringify({id: "g1", t: ["today", "plan", "food", "progress", "activities"]})); } catch(e){} });
  await p.goto("http://localhost:8139/#plan"); await p.waitForSelector("#tabbar:not([hidden])", {timeout: 20000}); await p.waitForTimeout(700); p.setDefaultTimeout(8000);
  if (await p.locator(".back.nvk").count()){ await p.locator(".back.nvk button").last().click(); await p.waitForTimeout(500); }
  // ask, tap the coach's button, read the card; then Confirm saves
  s.ask = async (q, actions) => { s.reply = {answer: "Here you go.", actions}; if (!await p.locator("#ask-q").count()){ if (!await p.locator("#askbar:visible").count()) await p.locator('#tabbar [data-tab="today"]').click(); await p.locator("#askbar:visible").click(); await p.waitForSelector("#ask-q"); await p.waitForTimeout(600); }
    const n = await p.locator(".ask-log .ask-meta").count(); await p.fill("#ask-q", q); await p.press("#ask-q", "Enter"); await p.waitForFunction(k => document.querySelectorAll(".ask-log .ask-meta").length > k, n); await p.waitForTimeout(300);
    if (!actions.length) return {}; const last = p.locator(".ask-acts").last(), btn = last.locator('[data-act="askdo"]').first(), label = await btn.count() ? await btn.innerText() : ""; if (label){ await btn.click(); await p.waitForTimeout(400); }
    return {label, text: await last.innerText(), rows: await last.locator(".ask-wk li").allInnerTexts()}; };
  s.yes = async () => { s.saved = null; await p.locator('[data-act="askwk"]').last().click(); for (let i = 0; i < 40 && !s.saved; i++) await p.waitForTimeout(100); await p.waitForTimeout(700); return s.saved; };
  return s;
}
const guard = (name, f) => f().catch(e => t(false, name + " crashed", String(e.message || e).slice(0, 400)));
const plan = sports => [{type: "plan", sports}];
let jobs = [
  () => guard("off", async () => { const s = await open(FIT, {off: 1}); await s.ask("Hi coach", []); t(!s.sent.can, "where Change my plan isn't on yet, the app doesn't offer weekly sports", s.sent); await s.ctx.close(); }),
  () => guard("rides", async () => { const s = await open(FIT); const x = await s.ask("I ride Monday, Wednesday and Sunday", plan([{sport: "bike", days: [0, 2], min: 60}, {sport: "bike", days: [6], min: 120}]));
    t(J(s.sent.can) === '["sports"]', "the app says it can change weekly sports", s.sent.can);
    t(/ride every Mon, Wed \(1 h\) and Sun \(2 h\)/.test(x.label), "the button names the days and lengths", x.label); t(/Ride/.test(x.rows[0]) && /Ride/.test(x.rows[2]) && /Ride/.test(x.rows[6]) && !/Ride/.test(x.rows[3]), "the new week shows the rides before anything is saved", x.rows); t(!s.saved || !s.saved.classes, "nothing is saved yet");
    let q = await s.yes(); t(cls(q) === "bike:02:60:1: bike:6:120:1:" && q.classes.every(c => c.from === T), "Confirm saves them as weekly rides", q.classes); t(bikes(q, NEXT) === "60,,60,,,,120" && bikes(q, A(NEXT, 28)) === "60,,60,,,,120", "every week has them", bikes(q, NEXT)); t(J(q.days) === J(FIT.days) && J(q.liftDays) === J(FIT.liftDays), "run and lifting days don't change");
    await s.ask("Friday too, and make Sunday 90 minutes", plan([{sport: "bike", days: [0, 2, 4]}, {sport: "bike", days: [6], min: 90}])); q = await s.yes(); t(cls(q) === "bike:024:60:1: bike:6:90:1:", "one more day keeps its length, and a new length is saved", cls(q));
    t(/already looks like that/.test((await s.ask("Ride Monday, Wednesday and Friday", plan([{sport: "bike", days: [0, 2, 4]}, {sport: "bike", days: [6], min: 90}]))).text), "asking for the same week again says so");
    await s.ask("Swim class on Tuesday", plan([{sport: "swim", days: [1], min: 45, own: 0}])); q = await s.yes(); t(cls(q) === "bike:024:60:1: bike:6:90:1: swim:1:45:0:", "a class is saved as a class, the rides stay", cls(q));
    const y = await s.ask("No more rides", plan([{sport: "bike", days: []}])); t(/no weekly rides/.test(y.label), "the button says the rides go", y.label); q = await s.yes(); t(cls(q) === "swim:1:45:0:", "and they do, the swim stays", cls(q));
    await s.ctx.close(); }),
  () => guard("limits", async () => { const s = await open({...FIT, classes: ["swim", "hyrox", "lift"].map((sport, i) => ({sport, days: [i], min: 45, own: 1}))}); const x = await s.ask("Rides", plan([{sport: "bike", days: [0], min: 30}, {sport: "bike", days: [2], min: 60}])); t(/up to 4/.test(x.text) && !x.label, "a fifth one is refused with the reason", x);
    const y = await s.ask("Yoga on Friday", plan([{sport: "other", name: "Yoga", days: [4], min: 30}])), q = await s.yes(); t(/yoga every Fri/i.test(y.label) && /other:4:30:1:yoga$/i.test(cls(q)), "any other sport works by name", [y.label, cls(q)]); await s.ctx.close(); }),
  () => guard("adds", async () => { const s = await open({...FIT, adds: [...ride(0, 60, 4), ...ride(5, 90, 4)]}); let x = await s.ask("Make Monday rides weekly", plan([{sport: "bike", days: [0], min: 60}]));
    t(/4 rides you added one by one on those days/.test(x.text) && /4 rides you added on other days stay/.test(x.text), "the card says what happens to rides added one by one", x.text); let q = await s.yes(); t(bikes(q, NEXT) === "60,,,,,90,", "no day has the ride twice, and the others are still there", bikes(q, NEXT));
    x = await s.ask("Run Monday, Wednesday, Friday and Sunday", [{type: "plan", days: [0, 2, 4, 6]}]); q = await s.yes(); t(bikes(q, NEXT) === "60,,,,,90,", "changing run days keeps every ride", bikes(q, NEXT)); await s.ctx.close(); }),
  () => guard("by hand", async () => { const s = await open({...FIT, adds: ride(5, 90, 4)}), p = s.p; await p.locator('[data-act="adjust"]:visible').first().click(); await p.waitForTimeout(600); await p.locator('.ed-d[data-act="gp-day"][data-k="run"][data-v="3"]').click(); await p.waitForTimeout(300); await p.click('[data-act="gp-save"]'); for (let i = 0; i < 40 && !s.saved; i++) await p.waitForTimeout(100);
    t(s.saved && !s.saved.days.includes(3) && bikes(s.saved, NEXT) === ",,,,,90,", "changing the plan by hand keeps added rides", s.saved && bikes(s.saved, NEXT)); await s.ctx.close(); }),
  () => guard("lift class", async () => { const base = {...FIT, liftDays: undefined, ownWeek: undefined}, got = [];
    for (const classes of [undefined, [{sport: "lift", days: [5], min: 60}]]){ const s = await open({...base, classes}); await s.ask("Run Monday, Wednesday, Friday and Sunday", [{type: "plan", days: [0, 2, 4, 6]}]); const q = await s.yes(); got.push(J([q.liftDays, q.lifts])); await s.ctx.close(); }
    t(got.every(x => JSON.parse(x)[1] === 2 && !JSON.parse(x)[0].includes(5)), "changing run days keeps two lifting days, and a strength class never becomes one of them", got);
    const s = await open(base); await s.ask("Ride Friday", plan([{sport: "bike", days: [4], min: 60}])); const q = await s.yes(); t(!q.liftDays && q.lifts === 2 && !q.ownWeek && J(q.days) === J(base.days), "a weekly ride alone leaves run and lifting settings as they were", [q.liftDays, q.lifts, q.ownWeek]); await s.ctx.close(); }),
  () => guard("next plan", async () => { const s = await open({...FIT, next: {start: A(NEXT, 7), set: {start: A(NEXT, 7)}, off: [], drop: []}}); const x = await s.ask("Ride Monday", plan([{sport: "bike", days: [0], min: 60}])); t(/pick your next plan again/i.test(x.text), "the card says the next plan has to be picked again", x.text); const q = await s.yes(); t(q && !q.next, "and the waiting plan is gone"); await s.ctx.close(); }),
];
if (process.env.ONLY) jobs = jobs.filter(f => String(f).includes(process.env.ONLY));
await Promise.all([0, 1, 2].map(async () => { while (jobs.length) await jobs.shift()(); }));
await b.close(); srv.close(); console.log(bad ? "\n" + bad + " failed" : "\nAll passed"); process.exit(bad ? 1 : 0);
