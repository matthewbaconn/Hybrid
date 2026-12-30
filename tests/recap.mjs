// Workout recap (Matthew, Nov 29: "After each workout is completed I want the notification to bring the customer to something
// similar like this ... make it better"). Tapping the workout notification opens #recap=<activity id>: the session's numbers,
// the week against the plan, the coach's note, what's next, refuel, effort, and coach questions. Mocks the API in the browser
// (no live data). Also checks the service worker turns a workout notification (tag "run-<id>") into that link.
// Run: node tests/recap.mjs  (serves this folder itself). SHOTS=<folder> also saves phone screenshots.
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import vm from "node:vm";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };

// 1. The service worker: which page a notification opens
const swShown = [];
const swCtx = {self: {addEventListener: (k, f) => { swCtx["on" + k] = f; }, registration: {showNotification: (title, o) => { swShown.push(o.data.url); return Promise.resolve(); }}, skipWaiting(){}, clients: {}},
  caches: {}, fetch(){}, URL, Promise, setTimeout, clearTimeout};
vm.runInNewContext(fs.readFileSync(path.join(root, "sw.js"), "utf8"), swCtx);
const push = d => swCtx.onpush({data: {json: () => d, text: () => ""}, waitUntil(){}});
push({title: "Easy run: Right on target", body: "x", tag: "run-a-today", url: "./#today"});
push({title: "x", tag: "run-strava:123", url: "./#today"});
push({title: "x", tag: "run-a1", url: "./#plan"});
push({title: "Your week", tag: "weekly"});
push({title: "x", tag: "run-"});
t(swShown[0] === "./#recap=a-today", "a workout notification opens that workout's recap (" + swShown[0] + ")");
t(swShown[1] === "./#recap=strava%3A123", "odd characters in the id are escaped (" + swShown[1] + ")");
t(swShown[2] === "./#plan", "a link the server sets itself still wins");
t(swShown[3] === "./#today" && swShown[4] === "./#today", "other notifications still open Today");

// 2. The screen
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(8097);
const day = n => { const d = new Date(Date.now() + n * 864e5); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const mon = (() => { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7) - 14); return day(Math.round((d - Date.now()) / 864e5)); })();
const base = {name: "Tess", goal: "half", start: mon, raceDate: day(70), goalSec: 6240, weekly: 20, longest: 8, prDist: "10k", prSec: 2910, weight: 178, goalWeight: 172, lifts: 3, liftExp: "Some", days: [0, 1, 2, 3, 4, 5, 6], longDay: 6};
// today's run has to be on the plan, whatever weekday the test runs on (a 7-day pick still gets one rest day)
await import("../plan.js"); const HP = globalThis.HP;
const profile = [6, 5, 4, 3, 2, 1, 0].map(longDay => ({...base, longDay})).find(q => ["easy", "long", "workout"].includes(((HP.dayOf(HP.buildPlan(q), day(0)) || {sessions: []}).sessions[0] || {}).type));
if (!profile) throw new Error("no plan with a run today");
const lift = {id: "a-y1", source: "garmin", date: day(-1), start_local: day(-1) + "T07:05:00", type: "lift", name: "Strength", minutes: 50};
const SHOTS = process.env.SHOTS; if (SHOTS) fs.mkdirSync(SHOTS, {recursive: true});
const b = await chromium.launch();
async function open(src, opt = {}){
  const run = {id: "a-today", source: src, ext_id: "x1", date: day(0), start_local: day(0) + "T07:05:00", type: "run", name: "Morning Run", mi: 6.2, minutes: 52, avg_hr: 152};
  const reviews = opt.noReview ? {} : src === "strava" ? {"a-today": {headline: "Done", askFeel: true, verdict: "ok", title: "Easy run"}}
    : {"a-today": {headline: "Right on target", numbers: "6.2 mi · 8:23/mi", meaning: "Easy pace held all the way, which is what builds your aerobic base.", next: "Keep tomorrow easy too.", verdict: "ok", title: "Easy run"}};
  const ctx = await b.newContext({viewport: {width: 390, height: 844}, deviceScaleFactor: 2}), p = await ctx.newPage(), calls = [];
  await p.route(/fonts\.googleapis|fonts\.gstatic/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, async r => {
    const u = new URL(r.request().url()), m = r.request().method(); calls.push({m, path: u.pathname, body: r.request().postData()});
    if (u.pathname === "/api/me") return r.fulfill({json: {user: {id: "u1", name: "Tess Ray", email: "t@t.test", terms_at: "2026-11-01T00:00:00Z"}, profile, activities: [lift, run], reviews,
      features: {rename: true, ask: true}, coach: true, ai: {on: true, asked: true, needs: false, available: true}, strava: {available: true, connected: src === "strava"}}});
    if (u.pathname === "/api/ask") return r.fulfill({json: {answer: "Sleep, easy carbs and an easy 3 tomorrow.", actions: []}});
    return r.fulfill({json: {ok: true}});
  });
  await ctx.addInitScript(() => { try { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-nask", String(Date.now())); } catch(e){} });
  await p.goto("http://localhost:8097/index.html" + (opt.hash == null ? "#recap=a-today" : opt.hash));
  return {p, ctx, calls};
}
const txt = (p, s) => p.$eval(s, e => e.textContent).catch(() => "");

// a Garmin run the coach has reviewed, opened from the notification
{ const {p, ctx, calls} = await open("garmin");
  const ok = await p.waitForSelector(".rc-hero .rc-h", {timeout: 10000}).catch(() => null);
  t(!!ok && /Workout recap/.test(await txt(p, ".scrbar h1")), "the notification's link opens the workout recap");
  t(await txt(p, ".rc-h") === "Right on target", "it leads with the coach's headline");
  t(/^Tess, that's your 1st run this week\.$/.test(await txt(p, ".rc-you")), "a personal line: first name, which run of the week (" + await txt(p, ".rc-you") + ")");
  t(/^\d+ of \d+ sessions done$/.test(await txt(p, ".rc-wkl")) && !/planned sessions/.test(await txt(p, ".rc-hero")), "the week's session count is said once, under the segments (" + await txt(p, ".rc-wkl") + ")");
  t(await p.$$eval(".rc-nums > div", x => x.length) <= 3, "at most three stat columns");
  t(/Done/.test(await txt(p, '.rc-acts [data-act="back"]')) && /Back to my week/.test(await txt(p, '.rc-acts [data-act="gotab"][data-tab="plan"]')), "Done and Back to my week at the bottom");
  { const g = await txt(p, ".rc-coach .card-h .r"); t(g === "Garmin · AI, can be wrong" && !/device-sourced/.test(await txt(p, ".rc-coach")), "the Garmin credit sits by the coach's note's heading (" + g + ")"); }
  const nums = await p.$$eval(".rc-nums > div", x => x.map(e => e.textContent));
  t(nums.some(n => /6\.2 mi/.test(n)) && nums.some(n => /8:23\/mi/.test(n)) && nums.some(n => /52m/.test(n)), "the session's own numbers: distance, pace, time (" + nums.join(", ") + ")");
  t(/Week \d+ of \d+/.test(await txt(p, ".rc-chips")) && /days to Half marathon/.test(await txt(p, ".rc-chips")), "where it sits in the plan: week of the build and days to the race");
  t(await p.$$eval(".rc-wk i.me", x => x.length) === 1 && /of \d+ sessions/.test(await txt(p, ".rc-week")), "this week against the plan, with this session lit");
  t(/aerobic base/.test(await txt(p, ".rc-coach")) && /AI, can be wrong/.test(await txt(p, ".rc-coach")) && /Garmin/.test(await txt(p, ".rc-coach")), "the coach's note, marked as AI, with the Garmin credit");
  const next = await txt(p, ".rc-next");
  t(/Tomorrow|Later today/.test(next) && /Recover/.test(next) && /Refuel/.test(next) && /cal/.test(next), "what's next: the next session, recovery and today's food");
  t(!(await p.$(".back.apl")), "the after-workout sheet doesn't slide up over it");
  t(await p.evaluate(() => location.hash) === "#today", "the address goes back to the tab, so Back and reload behave");
  const wide = await p.evaluate(() => document.scrollingElement.scrollWidth); t(wide <= 390, "nothing scrolls sideways at 390px (" + wide + ")");
  if (SHOTS){ await p.waitForTimeout(600); await p.screenshot({path: path.join(SHOTS, "recap-1-top.png")}); await p.screenshot({path: path.join(SHOTS, "recap-full.png"), fullPage: true}); }
  await p.click('.rc-feel [data-v="6"]'); await p.waitForTimeout(400);
  const eff = calls.find(c => c.m === "PUT" && /\/api\/activity\/a-today\/effort/.test(c.path));
  t(eff && JSON.parse(eff.body).rpe === 6, "How hard did it feel saves the effort the app already keeps");
  t(await p.$$eval(".rc-q", x => x.length) === 3, "three questions for the coach");
  await p.click(".rc-q >> nth=0"); await p.waitForTimeout(600);
  const ask = calls.find(c => c.path === "/api/ask"), aj = ask ? JSON.parse(ask.body) : {};
  t(/recover/i.test(aj.q || "") && /Right on target\. Easy pace/.test(aj.about || "") && !/\.\./.test(aj.about || ""), "a question asks the coach about this workout (" + (aj.about || "") + ")");
  if (SHOTS){ await p.screenshot({path: path.join(SHOTS, "recap-3-ask.png")}); }
  await p.click('[data-act="askclose"]').catch(() => {}); await p.waitForTimeout(300);
  await p.click('[data-act="recapfull"]'); await p.waitForSelector('[data-act="actback"]', {timeout: 5000}).catch(() => {});
  t(!!(await p.$('[data-act="actback"]')) && await p.evaluate(() => location.hash) === "#activities", "See the full workout opens it in Activities");
  // open again while the app is already up (notification tapped with the app open)
  await p.evaluate(() => { location.hash = "#recap=a-today"; }); await p.waitForSelector(".rc-hero", {timeout: 5000}).catch(() => {});
  t(!!(await p.$(".rc-hero")), "a notification tapped while the app is open opens the recap too");
  await p.click('.rc-acts [data-act="gotab"]'); await p.waitForTimeout(700);
  t(!(await p.$(".rc-hero")) && await p.evaluate(() => location.hash) === "#plan", "Back to my week opens the Plan tab");
  await p.evaluate(() => { location.hash = "#recap=a-today"; }); await p.waitForSelector(".rc-hero", {timeout: 5000}).catch(() => {});
  await p.click('.rc-acts [data-act="back"]'); await p.waitForTimeout(700);
  t(!(await p.$(".rc-hero")), "Done closes the recap");
  await p.evaluate(() => { location.hash = "#recap=a-nope"; }); await p.waitForSelector(".toast", {timeout: 8000}).catch(() => {});
  t(/hasn't reached Mileset yet/.test(await txt(p, ".toast")), "a workout that hasn't synced yet says so instead of a blank screen");
  await ctx.close(); }

// a Strava run: its numbers never go to the AI
{ const {p, ctx, calls} = await open("strava");
  await p.waitForSelector(".rc-hero", {timeout: 10000}).catch(() => {});
  t(!!(await p.$(".rc-coach .feelq, .rc-coach [data-act=\"feel\"]")), "a Strava run asks how it felt, and the coach takes it from there");
  if (SHOTS){ await p.waitForTimeout(600); await p.screenshot({path: path.join(SHOTS, "recap-2-strava.png")}); }
  if (await p.$(".rc-q")){ await p.click(".rc-q >> nth=0"); await p.waitForTimeout(600); }
  const ask = calls.find(c => c.path === "/api/ask"), about = ask ? JSON.parse(ask.body).about || "" : "";
  t(!ask || (!/6\.2|52|152|Morning Run/.test(about) && /^(Workout done: .+)?$/.test(about)), "a Strava workout's numbers never reach the coach (" + about + ")");
  await ctx.close(); }

// the review hasn't reached the app yet
{ const {p, ctx} = await open("garmin", {noReview: true});
  await p.waitForSelector(".rc-hero", {timeout: 10000}).catch(() => {});
  t(/writing this one/.test(await txt(p, ".rc-coach")) && (await txt(p, ".rc-h")).length > 0, "while the coach is still writing, the screen says so and still shows the numbers");
  await ctx.close(); }

await b.close(); srv.close(); process.exit(bad ? 1 : 0);
