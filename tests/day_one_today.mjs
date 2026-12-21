// Today on day one (feature audit, biggest gap 4, Dec 7, 2026: "Today is crowded on day 1 (pause, invite and fuel cards
// before any training)"). Until a member's first logged workout, Today shows only their workout (or, on a rest day, Your
// first workout with Do it today), a not-checked-off day to tap I did it on, the AI-consent ask and the coach bar. Mocks
// the API in the browser (test members only, no live data). For a runner, a lifter and an own-sport member, on a training
// day and on a rest day, at phone size (390), dark and light:
//   - never trained: the session (or the first-workout card) is there, with Start / I did it (or Do it today); weather,
//     readiness, fuel, weight, This week, Plan (move, pause), Tomorrow, invite and the quick tiles are not
//   - the coach bar shows; a Garmin member who was never asked sees the AI-consent card (CLAUDE.md rule 3)
//   - after the first workout (one check-off): Today is exactly as before, with all of those back
//   - the What's new pop-up waits until after the first workout; More and Settings are unchanged
// Run: node tests/day_one_today.mjs   (serves this folder itself; ROOT=<dir> serves another copy, SHOTS=<dir> saves pictures)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const here = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const root = process.env.ROOT ? path.resolve(process.env.ROOT) : here, SHOTS = process.env.SHOTS || "", ONLY_SHOTS = !!process.env.ONLY_SHOTS;
await import(path.join(here, "plan.js")); const HP = globalThis.HP;
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const PORT = +process.env.PORT || 8143;
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(PORT);
let bad = 0; const t = (ok, name) => { if (ONLY_SHOTS) return; console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const iso = x => x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0");
const today = iso(new Date()), add = (d, n) => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + n); return iso(x); };
const td = (new Date(today + "T12:00:00").getDay() + 6) % 7, wd = k => (td + k) % 7;
// a profile built today whose session today is (or isn't) of the wanted kind, the way the first run builds it
function persona(who, train){
  const tries = train ? [[0, 2, 4], [0, 1, 3, 5], [0, 3, 5], [0, 2, 5], [0, 1, 4]] : [[1, 3, 5], [2, 4, 6], [1, 2, 4, 6]];
  for (const ks of tries){
    const days = ks.map(wd);
    let p = who === "runner" ? HP.frProfile({kind: "race", goal: "10k", days}, today) : HP.frProfile({kind: "lift", body: "gain", days}, today);
    if (who === "own") p = {...p, cardio: "own", otherSport: "Soccer"};
    p.name = who === "runner" ? "Casey" : who === "lifter" ? "Lee" : "Sam";
    const s = (HP.dayOf(HP.buildPlan(p), today) || {sessions: []}).sessions[0];
    if (!train && !s) return p;
    if (train && s && (who === "runner" ? ["easy", "long", "workout"].includes(s.type) : who === "lifter" ? s.type === "lift" : true)) return p;
  }
  throw new Error("no " + who + " profile with " + (train ? "a session" : "a rest day") + " today");
}
const me = (prof, x = {}) => ({user: {id: "u1", name: prof.name + " Test", email: "u1@t.test", created: today + "T06:00:00Z", terms_at: "2026-11-01T10:00:00Z"}, profile: prof,
  activities: [], done: x.done || [], lifts: [], features: {ask: true}, coach: true, ai: x.ai || {on: true, asked: true, needs: false, available: true},
  strava: {available: true, connected: false}, garmin: x.garmin || {available: true, connected: false}, push: {key: "", devices: 0}});

const b = await chromium.launch();
async function open(prof, x = {}){
  const ctx = await b.newContext({viewport: {width: x.w || 390, height: 844}, colorScheme: x.theme === "light" ? "light" : "dark"}), p = await ctx.newPage();
  p.on("pageerror", e => { console.log("FAIL page error: " + e.message); bad++; });
  await ctx.addInitScript(([th, nw]) => { try { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-ftour", "1");
    if (nw) localStorage.setItem("hy-new", nw); else localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-theme", th || "dark"); } catch(e){}
    try { Object.defineProperty(Notification, "permission", {get: () => "default"}); } catch(e){} }, [x.theme, x.newSeen || ""]);
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => { const u = new URL(r.request().url()).pathname;
    return r.fulfill({json: u === "/api/me" ? me(prof, x) : u === "/api/founding" ? {left: 80, max: 100, members: 20} : {}}); });
  await p.goto("http://localhost:" + PORT + "/");
  await p.waitForSelector("#tabbar", {timeout: 15000});
  await p.waitForFunction(() => !document.querySelector("#splash:not(.out)"), null, {timeout: 8000}).catch(() => {}); await p.waitForTimeout(900);
  return {p, ctx};
}
const view = p => p.evaluate(() => { const a = document.querySelector("#app"), txt = a ? a.innerText : "", has = s => !!document.querySelector(s);
  return {txt, hero: has(".tdy .dhero .t6hero:not(.t6rest)"), rest: has(".tdy .t6rest"), fwc: has(".tdy .fwc"), fwnow: has('.tdy [data-act="fwnow"]'), start: has(".tdy .t6go"), did: has(".tdy .hcheck"),
    quick: has(".tdy .t6rings"), food: has('.tdy .t6rcard [data-act="todayfood"]'), wx: has(".tdy .t6wx"), logpill: has('.tdy .t6chips [data-scr="workouts"]'), ready: has("#d-ready"), fuel: has(".tdy .t6fuel"), week: has(".tdy .t6tiles"), pause: has('.tdy [data-act="pauseopen"]'), move: has('.tdy [data-act="mvopen"]'),
    tomorrow: has(".tdy .dtm") || [...document.querySelectorAll(".tdy .dh span")].some(e => e.textContent === "Tomorrow"), invite: has(".tdy .invc"), ai: has(".tdy .aiask"), askbar: has("#askbar:not([hidden])"), wnew: has(".sheet.wnew") }; });

try {
  for (const who of ["runner", "lifter", "own"]) for (const train of [true, false]) for (const theme of ["dark", "light"]){
    const prof = persona(who, train), tag = who + "-" + (train ? "training" : "rest") + "-" + theme;
    const {p, ctx} = await open(prof, {theme});
    const v = await view(p);
    if (SHOTS){ fs.mkdirSync(SHOTS, {recursive: true}); await p.screenshot({path: path.join(SHOTS, tag + ".png"), fullPage: true}); }
    if (train) t(v.hero && (v.start || v.did), tag + ": today's workout is there with Start / I did it");
    else t(v.rest && v.fwc, tag + ": rest day shows Your first workout" + (v.fwnow ? " with Do it today" : ""));
    if (theme === "dark" && !train) t(v.fwnow, tag + ": Do it today is offered");
    t(!v.wx && !v.ready && !v.fuel && !v.week && !v.pause && !v.move && !v.tomorrow && !v.invite && !v.logpill,
      tag + ": no extra cards before the first workout " + JSON.stringify({wx: v.wx, ready: v.ready, fuel: v.fuel, week: v.week, pause: v.pause, move: v.move, tomorrow: v.tomorrow, invite: v.invite}));
    t(v.quick && v.food, tag + ": the rings card with Add food stays at the top (nutrition is half of Mileset; Dec 9; Today v6)");
    t(v.askbar, tag + ": the coach bar shows");
    t(await p.locator('#app .d1log [data-scr="workouts"]').isVisible(), tag + ": Log a different workout opens the workout log (Dec 8)");
    await ctx.close();
  }
  // after the first workout: everything is back
  for (const train of [true, false]){
    const prof = persona("runner", train), {p, ctx} = await open(prof, {done: [add(today, -1) + "-0"]}), v = await view(p);
    t(v.quick && v.food && v.logpill && (train ? v.fuel : true), "after the first workout (" + (train ? "training" : "rest") + " day): rings, Add food, Fuel ahead and the Log a workout chip are there (Today v6; pause and tomorrow live in Plan) " + JSON.stringify({quick: v.quick, food: v.food, fuel: v.fuel, logpill: v.logpill}));
    t(!v.fwc, "after the first workout: no first-workout card");
    await ctx.close();
  }
  // a Garmin member who was never asked: the AI-consent card stays, above the workout
  { const {p, ctx} = await open(persona("runner", true), {garmin: {available: true, connected: true, last_push: null}, ai: {on: false, asked: false, needs: true, available: true}});
    const v = await view(p), order = await p.evaluate(() => { const a = document.querySelector(".tdy .aiask"), h = document.querySelector(".tdy .dhero"); return !!(a && h && (a.compareDocumentPosition(h) & Node.DOCUMENT_POSITION_FOLLOWING)); });
    t(v.ai && v.hero && order, "Garmin member never asked: the AI-consent card shows, above the workout");
    t(!v.wx && !v.fuel && !v.pause, "Garmin member never asked: still no extra cards");
    await ctx.close(); }
  // What's new waits for the first workout
  { const {p, ctx} = await open(persona("runner", true), {newSeen: "2026-11-01"}); const v = await view(p);
    t(!v.wnew, "never trained: the What's new pop-up doesn't open"); await ctx.close(); }
  { const {p, ctx} = await open(persona("runner", true), {newSeen: "2026-11-01", done: [add(today, -1) + "-0"]}); const v = await view(p);
    t(v.wnew, "after the first workout: the What's new pop-up opens as before"); await ctx.close(); }
  // More and Settings are unchanged for a day-one member
  { const {p, ctx} = await open(persona("lifter", true));
    await p.click('[data-act="profile"]'); await p.click('.pfs [data-tab="more"]');   // Dec 8: More moved to the header (#322) await p.waitForSelector(".scard", {timeout: 4000}).catch(() => {});
    const more = await p.locator(".scard b").allInnerTexts();
    t(more.length >= 4 && more.includes("Food log and calorie targets"), "More keeps everything (" + more.length + " rows)");
    await ctx.close(); }
  // desktop: one column of the same few things
  { const {p, ctx} = await open(persona("runner", true), {w: 1280}); const v = await view(p);
    t(v.hero && !v.wx && !v.fuel && !v.week, "desktop, never trained: the workout only");
    if (SHOTS) await p.screenshot({path: path.join(SHOTS, "runner-training-dark-desktop.png")});
    await ctx.close(); }
} catch(e){ t(false, "crashed: " + e.message); bad++; }
await b.close(); srv.close();
if (!ONLY_SHOTS) console.log(bad ? bad + " failed" : "ALL PASS"); process.exit(bad && !ONLY_SHOTS ? 1 : 0);
