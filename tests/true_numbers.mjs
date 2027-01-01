// The number saved is the number done (Dec 30, 2026, iPhone Simulator): 135 typed over a 10 became 13510 and saved 1,310 lb, and
// Next then Finish on a run saved the whole planned distance after 3 minutes. The API is mocked in the browser: made-up people only.
// Run: node tests/true_numbers.mjs
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
import "../units.js"; import "../plan.js";
const HP = globalThis.HP; let bad = 0; const t = (ok, n, x) => { console.log((ok ? "ok   " : "FAIL ") + n + (ok || x === undefined ? "" : "\n     " + JSON.stringify(x))); if (!ok) bad++; };
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), ".."), PORT = 8191, MIME = {".html": "text/html", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".woff2": "font/woff2"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html"; fs.readFile(path.join(root, p), (e, b) => { r.writeHead(e ? 404 : 200, {"content-type": MIME[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(PORT);
const day = n => { const d = new Date(Date.now() + n * 864e5); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }, TODAY = day(0), MON = -((new Date().getDay() + 6) % 7);
const E = {title: "Easy run", type: "easy", mi: 3, steps: [["Warm up 1 mi easy", 1, "E"], ["2 mi easy", 2, "E"]]};
const LIFT = {type: "lift", title: "Strength · lower body", steps: [["Back squat 4 × 5"], ["Romanian deadlift 3 × 8"], ["Plank 3 × 45 s"]]};
const RIDE = {title: "Endurance ride", type: "bike", min: 60, steps: [["Ride 60 min easy", null, "E"]]};
const b = await chromium.launch();
async function open({s = E, race = false, scr = "session", fail = false, units = "imperial"} = {}){
  const ctx = await b.newContext({viewport: {width: 393, height: 852}, isMobile: true, hasTouch: true, serviceWorkers: "block", reducedMotion: "reduce"}), p = await ctx.newPage(), calls = []; p.setDefaultTimeout(6000); p.on("pageerror", e => t(false, "page error: " + e.message));
  const mk = longDay => ({name: "T", goal: "half", start: day(MON - 7), raceDate: day(70), goalSec: 6240, weekly: 20, longest: 8, prDist: "10k", prSec: 2910, weight: 178, height: 70, age: 30, sex: "m", lifts: 2, liftExp: "Some", days: [0, 1, 2, 3, 4, 5, 6], longDay, custom: {[TODAY + "-0"]: s},
    myWorkouts: [{id: "w1", name: "Push day", ex: [{n: "Bench press", s: 3, r: 8}]}]});
  const pr = race ? {...mk(6), custom: {}, start: day(MON - 70), raceDate: TODAY} : [6, 5, 4, 3, 2, 1, 0].map(mk).find(q => { const x = HP.dayOf(HP.buildPlan(q, TODAY), TODAY); return x && x.sessions[0] && x.sessions[0].title === s.title; }); if (!pr) throw new Error("no plan with that workout today");
  await ctx.route(/^https:\/\//, r => { const u = new URL(r.request().url()), m = r.request().method(); if (!/workers\.dev$/.test(u.hostname)) return r.abort();
    const d = m === "GET" ? null : r.request().postDataJSON(); if (d) calls.push({m, u: u.pathname, d});
    if (d && fail && /activity|lifts/.test(u.pathname)) return r.fulfill({status: 500, json: {error: "Try again."}});
    if (u.pathname === "/api/activity" && m === "POST") return r.fulfill({json: {activity: {...d, id: "abcdef0123456789abcd", source: "manual"}}});
    if (u.pathname === "/api/me") return r.fulfill({json: {user: {id: "u1", name: "Tess", email: "t@t.test", terms_at: "2026-11-01T00:00:00Z", created: day(-60)}, profile: pr, activities: [], done: [], weights: [{date: day(-3), lb: 178}], lifts: [{date: day(-7), ex: "Back squat", weight: 185, reps: 5, sets: 4, hit: 1}, {date: day(-7), ex: "Bench press", weight: 10, reps: 8, sets: 3, hit: 1}],
      features: {liftdays: true, simple: true, setorder: true, eachset: true}, settings: {tz: "America/New_York", run_time: "07:00", notif_ask: 1, units_pref: units, tips: ["today", "plan", "food", "training", "activities", "friends", "progress"]}}});
    return r.fulfill({json: {}}); });
  await ctx.addInitScript(() => { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-ftour", "1"); try { speechSynthesis.speak = () => {}; } catch(e){} });
  await p.clock.install({time: new Date()}); await p.goto("http://localhost:" + PORT + "/index.html"); await p.waitForSelector("#tabbar", {timeout: 15000}); await p.waitForTimeout(1200); if (scr) await act(p, scr === "mine" ? {act: "mywopen", id: "w1"} : {act: "go", scr});
  return {p, ctx, calls, posts: () => calls.filter(c => c.m === "POST" && c.u === "/api/activity").map(c => c.d), lifts: () => calls.filter(c => c.u === "/api/lifts").map(c => c.d)};
}
const act = async (p, d) => { await p.evaluate(d => { const x = document.createElement("button"); Object.assign(x.dataset, d); (document.querySelector(".view") || document.body).append(x); x.click(); x.remove(); }, d); await p.waitForTimeout(400); };
const pl = (p, k) => p.click('#player [data-pl="' + k + '"]'), min = (p, n) => p.clock.runFor(n * 60e3).then(() => p.waitForTimeout(50)), val = (p, q) => p.inputValue(q).catch(() => null);
const last = async p => { for (let i = 0; i < 40 && !/Last step/.test(await p.$eval("#player .pl-next", e => e.innerText).catch(() => "Last step")); i++) await pl(p, "next"); };
const play = async o => { const x = await open(o); await act(x.p, {act: "play", key: TODAY + "-0"}); await x.p.waitForSelector("#player"); return x; };
const finish = async p => { await pl(p, "end"); await p.click('#player [data-pl="endyes"]', {timeout: 400}).catch(() => {}); await p.clock.runFor(1200); await p.waitForTimeout(500); };
// tap a box as a finger does, then type
const tapType = async (p, q, v) => { await p.locator(q).first().scrollIntoViewIfNeeded(); await p.tap(q); await p.clock.runFor(400); await p.keyboard.type(v); };

const jobs = [
async () => { const {p, ctx, posts, calls} = await play(); await min(p, 3); await last(p); await finish(p);
  t(!posts().length && !calls.some(c => c.u === "/api/done"), "3 minutes, Next, Finish: nothing saves by itself", posts()); t(await val(p, "#a-mi") === "" && await val(p, "#a-min") === "3" && await val(p, "#a-type") === "run", "the form has the 3 minutes and no made-up distance", [await val(p, "#a-mi"), await val(p, "#a-min")]);
  t(/didn't measure the distance/.test(await p.$eval(".aform .err", e => e.textContent)), "and says why it's empty"); await tapType(p, "#a-mi", "3"); await p.click('[data-act="asave"]'); await p.waitForTimeout(300); t(!posts().length && /too far for that time/.test(await p.$eval(".aform .err", e => e.textContent)) && await val(p, "#a-mi") === "3", "3 miles in 3 minutes gets a question, and keeps what was typed");
  await tapType(p, "#a-mi", "0.3"); await p.click('[data-act="asave"]'); await p.waitForTimeout(400); t(posts().length === 1 && posts()[0].mi === .3 && posts()[0].minutes === 3 && posts()[0].typed === 1, "0.3 miles is saved as typed", posts()); await ctx.close(); },
async () => { const {p, ctx, posts} = await play(); await min(p, 18); await last(p); await finish(p); t(!posts().length && await val(p, "#a-mi") === "", "about half of it without GPS: asked, not guessed", posts()); await ctx.close(); },
async () => { const {p, ctx, posts} = await play(); await min(p, 40); if (await p.$("#player")){ await last(p); await finish(p); } t(posts().length === 1 && posts()[0].mi === 3 && posts()[0].type === "run", "the whole run done: saved with its planned distance", posts()); await ctx.close(); },
async () => { const {p, ctx, posts} = await play(); await min(p, 4); await pl(p, "pause"); await min(p, 60); await finish(p); t(!posts().length && await val(p, "#a-min") === "4", "an hour's pause isn't running time", [posts(), await val(p, "#a-min")]); await ctx.close(); },
async () => { const {p, ctx, posts} = await play({race: true}); await min(p, 6); await last(p); await finish(p); t(!posts().length && await val(p, "#a-mi") === "", "a race: 6 minutes is never 13.1 miles", posts()); await ctx.close(); },
async () => { const {p, ctx, posts} = await play({s: RIDE}); await min(p, 5); await finish(p); t(!posts().length && await val(p, "#a-type") === "bike", "a ride ended early stays a ride", await val(p, "#a-type")); await ctx.close(); },
async () => { const {p, ctx, lifts} = await open({s: LIFT}); await p.click('[data-act="gtstart"]'); await p.waitForSelector("#gtimer"); const W = '#gtimer [data-gi="0,0,w"]', R = '#gtimer [data-gi="0,0,r"]';
  t(+await val(p, W) > 0, "the strength timer starts with a weight in the box"); await tapType(p, W, "135"); t(await val(p, W) === "135", "tap the box and type 135: it's 135", await val(p, W)); await tapType(p, R, "8"); t(await val(p, R) === "8", "the same for reps", await val(p, R));
  await p.tap(W); await p.clock.runFor(400); await p.keyboard.press("End"); await p.keyboard.type("99"); t(await val(p, W) === "1359" || await val(p, W) === "135", "a number too big for the box never shows one thing and saves another", await val(p, W)); const shown = +await val(p, W);
  await p.click('#gtimer [data-gt="done"]'); await p.waitForTimeout(80); await p.click('#gtimer [data-gt="end"]'); await p.waitForTimeout(80); await p.click('#gtimer [data-gt="save"]'); await p.waitForTimeout(500); const q = lifts()[0] && lifts()[0].sets.find(x => x.ex === "Back squat"); t(q && q.weight === shown && q.reps === 8, "what was in the box is what is saved", [shown, q]); await ctx.close(); },
async () => { const {p, ctx} = await open({s: LIFT}); await p.click('[data-act="gtstart"]'); await p.waitForSelector("#gtimer"); await p.click('#gtimer [data-gt="done"]'); await p.waitForTimeout(80); await p.click('#gtimer [data-gt="sheet"]'); await p.waitForTimeout(80); const W = '#gtimer [data-gi="0,0,w"]';
  if (await p.$(W)){ await tapType(p, W, "13"); await p.clock.runFor(5 * 60e3); await p.waitForTimeout(80); await p.keyboard.type("5"); t(await val(p, W) === "135", "a rest that ends while a weight is typed doesn't cut it short", await val(p, W)); } else t(false, "the list of sets has a box for the set just done"); await ctx.close(); },
async () => { const {p, ctx} = await open({s: LIFT}); await p.click('[data-act="lopen"]'); await tapType(p, "#lw-0", "205"); t(await val(p, "#lw-0") === "205", "the lift log: tap and type", await val(p, "#lw-0")); await ctx.close(); },
async () => { const {p, ctx} = await open({scr: "workouts"}); await act(p, {act: "atoggle"}); await tapType(p, "#a-mi", "3"); await tapType(p, "#a-min", "30"); await tapType(p, "#a-mi", "5"); t(await val(p, "#a-mi") === "5", "the log form: tap a filled box and type", await val(p, "#a-mi"));
  await p.tap("#a-mi"); await p.clock.runFor(400); await p.waitForTimeout(900); await p.tap("#a-mi"); await p.clock.runFor(400); const sel = await p.$eval("#a-mi", e => e.selectionStart !== e.selectionEnd); t(!sel, "a second tap in the same box puts the cursor in it"); await ctx.close(); },
async () => { const {p, ctx, posts} = await open({scr: "workouts", fail: true}); await act(p, {act: "atoggle"}); await tapType(p, "#a-mi", "4"); await tapType(p, "#a-min", "38"); await p.selectOption("#a-type", "bike"); await p.click('[data-act="asave"]'); await p.waitForTimeout(700); t(await val(p, "#a-mi") === "4" && await val(p, "#a-min") === "38" && await val(p, "#a-type") === "bike", "a failed save keeps what was typed", [await val(p, "#a-mi"), await val(p, "#a-type")]); await ctx.close(); },
// every filled number box on the main screens: a tap selects what's there
async () => { const {p, ctx} = await open({scr: null}); let n = 0; const miss = [], seen = [];
  for (const scr of ["today", "food", "fuelplan", "fuel", "weight", "tools", "workouts", "account", "goals"]){ await act(p, {act: "go", scr}); const ids = await p.$$eval("input", e => e.filter(x => x.offsetParent && x.id && x.value && /decimal|numeric/.test(x.inputMode)).map(x => x.id));
    for (const id of ids){ const q = "#" + id; if (!await p.locator(q).first().isVisible().catch(() => false)) continue; await p.tap(q).catch(() => {}); await p.clock.runFor(400); const r = await p.$eval(q, e => document.activeElement !== e || (e.selectionStart === 0 && e.selectionEnd === e.value.length)).catch(() => true); n++; seen.push(id); if (!r) miss.push(scr + " " + id); } }
  console.log("     boxes: " + seen.join(", ")); t(n > 3 && !miss.length, "every filled number box on the main screens takes a new number on a tap (" + n + ")", miss); await ctx.close(); }
];
await Promise.all([0, 1, 2, 3].map(async k => { for (let i = k; i < jobs.length; i += 4) await jobs[i]().catch(e => t(false, "check " + (i + 1) + ": " + e.message.split("\n").slice(0, 3).join(" "))); }));
await b.close(); srv.close(); console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
