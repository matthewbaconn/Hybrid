import {answerTracking} from "./run_walk.mjs";
// Preview screenshots for a pre-built change (Matthew, Dec 1, 2026: "When I tell you to do something, I want you to do
// it and then send me a preview of it, not just a bunch of words"). Serves one checkout of the app on this machine, mocks
// the API in the browser (made-up member, no live data, nothing leaves the machine) and saves phone and desktop PNGs of
// each named scene.
//   ROOT=<checkout> OUT=<folder> SCENES=today,setup,calendar node tests/preview_shots.mjs
// Run it once on main (the "before") and once on the change's branch (the "after"). Add a scene here for new screens.
import {chromium} from "playwright";
import {runTo} from "./run_walk.mjs";
import {listFor} from "../api/devices.mjs";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(process.env.ROOT || path.join(path.dirname(new URL(import.meta.url).pathname), ".."));
const out = path.resolve(process.env.OUT || "previews"); fs.mkdirSync(out, {recursive: true});
const scenes = (process.env.SCENES || "today,setup,calendar").split(",").map(x => x.trim()).filter(Boolean);
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const PORT = 8091;
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(PORT);
const iso = x => x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0");
const today = iso(new Date()), add = (d, n) => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + n); return iso(x); };
const dw = d => (new Date(d + "T12:00:00").getDay() + 6) % 7, monday = add(today, -dw(today));
const USER = {id: "u1", name: "Casey Runner", email: "casey@example.com", terms_at: "2026-11-01T10:00:00Z", created: today};
// never trained, plan built today, today and tomorrow are rest days, first run the day after tomorrow
const REST = {name: "Casey", goal: "10k", raceDate: add(today, 70), weekly: 12, longest: 5, prDist: "none", days: [dw(add(today, 2)), dw(add(today, 4)), dw(add(today, 6))], longDay: dw(add(today, 6)), lifts: 0, liftExp: "Some", weight: 160, start: monday, built: today, pv: 2};
const PUSH = {key: "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U", devices: 0};
const me = profile => ({user: USER, profile, activities: [], done: [], features: {}, strava: {available: true, connected: false}, garmin: {available: true, connected: false}, push: PUSH, settings: {tz: "America/New_York", run_time: "07:00", morning: "07:00", bedtime: "21:30"}});
const VIEWS = {phone: {viewport: {width: 390, height: 844}, deviceScaleFactor: 2, isMobile: true, hasTouch: true}, desktop: {viewport: {width: 1280, height: 860}, deviceScaleFactor: 1}};
const b = await chromium.launch(); let bad = 0; const saved = [];
async function page(view, j, init = {}, pre = null){   // pre: an extra init script (the watchdone scene's iPhone app stub)
  const ctx = await b.newContext(VIEWS[view] || view);
  if (pre) await ctx.addInitScript(pre);
  await ctx.addInitScript(init => { try { localStorage.setItem("hp-token", "preview"); localStorage.setItem("hy-new", "9999"); for (const k in init) localStorage.setItem(k, init[k]); } catch(e){}
    try { Object.defineProperty(Notification, "permission", {get: () => "default"}); } catch(e){} }, init);
  const p = await ctx.newPage();
  p.on("pageerror", e => { console.log("page error: " + e.message); bad++; });
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => { const u = new URL(r.request().url()); return r.fulfill({json: u.pathname === "/api/me" ? j : {ok: true}}); });
  await p.goto("http://localhost:" + PORT + "/"); await p.waitForTimeout(2200);
  return {p, ctx};
}
const shot = async (p, name, o) => { const f = path.join(out, name + ".png"); fs.mkdirSync(path.dirname(f), {recursive: true}); await p.screenshot({path: f, ...(o || {})}); saved.push(f); };
const click = (p, sel) => p.evaluate(sel => { const e = document.querySelector(sel); if (!e) throw new Error("missing " + sel); e.click(); }, sel);
// scroll so el sits just under the fixed header
const show = (p, sel) => p.evaluate(sel => { const e = document.querySelector(sel); if (e){ e.scrollIntoView({block: "start"}); window.scrollBy(0, -110); } }, sel).then(() => p.waitForTimeout(300));
async function wizard(p, toBody){   // a new member building a 10K plan; stops at Your body, or builds the plan
  await p.waitForSelector("#s-date", {timeout: 15000});
  await p.click('label.opt:has(input[value="10k"])'); await p.fill("#s-date", add(today, 70));
  await p.click('[data-act="next"]'); await p.waitForSelector("#s-weekly");   // Dec 10: one running question per screen
  const body = {body: {ft: 5, in: 9, age: 30, w: 160}};
  if (toBody === "week") return runTo(p, "long", body);   // stop on the long-run day and start day question
  await runTo(p, "body", body); await p.waitForSelector("#s-ft");
  if (toBody) return;
  await runTo(p, "build", body);
}
// a half-marathon member whose plan workouts came in about 5% faster than target at 6/10 effort, with a pace update in the
// last 6 days so the Today card shows (paces scene; the same member as tests/auto_paces.mjs)
async function fastMember(){
  await import(path.join(root, "plan.js")); const HP = globalThis.HP, mon = HP.mondayOf(today); let best = null;
  for (const bw of [4, 3, 5, 6]) for (const f of [.95, .96, .94]){
    const prof = {name: "Casey", goal: "half", raceDate: HP.addDays(mon, 7 * 6 + 6), days: [1, 3, 5, 6], longDay: 6, weekly: 25, longest: 9, prDist: "10k", prSec: 3000,
      lifts: 0, liftExp: "Some", weight: 160, start: HP.addDays(mon, -7 * (bw + 4)), built: HP.addDays(mon, -7 * bw), pv: 2, age: 30};
    const pl = HP.buildPlan(prof, today), acts = []; let n = 0;
    for (const w of pl.weeks) for (const d of w.days){ if (d.date >= today || d.date < prof.built) continue; d.sessions.forEach(s => {
      if (s.type === "workout" && !s.base && HP.PACE_KEYS.includes(s.k)){ const tg = Math.round(pl.P[s.k] * f), e = Math.round(pl.P.E[0]);
        acts.push({id: "w" + n++, source: "garmin", date: d.date, type: "run", name: s.title, mi: 4, minutes: Math.round((2 * e + 2 * tg) / 60), laps: JSON.stringify([[1609.34, e], [1609.34, tg], [1609.34, tg], [1609.34, e]]), rpe: 6, avg_hr: 158}); }
      else if (s.type === "easy" || s.type === "long"){ const mi = s.mi || 4; acts.push({id: "e" + n++, source: "garmin", date: d.date, type: "run", name: "Easy run", mi, minutes: Math.round(mi * (pl.P.E[0] + pl.P.E[1]) / 120), avg_hr: 142}); }
    }); }
    best = best || {prof, acts};
    const last = HP.applyAuto ? HP.applyAuto(HP.buildPlan(prof, today), acts, today).auto.last : null;   // main has no auto paces: first try
    if (!HP.applyAuto || last && last.to < last.from && HP.daysBetween(last.date, today) <= 6){ best = {prof, acts}; break; }
  }
  return {...me(best.prof), user: {...USER, created: best.prof.built}, activities: best.acts, garmin: {available: true, connected: true}};
}
const SCENES = {
  // Coach week change (Dec 14, 2026): a half-marathon member lifting Tue and Thu asks to lift Mon, Wed and Fri. The coach (mocked
  // answer, the same shape /api/ask sends) offers the change, the member taps it, sees the new week with Confirm, then confirms.
  async coachweek(view){
    const prof = {...REST, goal: "half", raceDate: add(today, 84), days: [1, 3, 5, 6], longDay: 6, weekly: 20, longest: 8, lifts: 2, liftDays: [1, 3], ownWeek: 1, start: monday, built: today};
    const {p, ctx} = await page(view, {...me(prof), coach: true, features: {ask: true}, ai: {on: true, asked: true, needs: false, available: true}}, {"hy-nask": String(Date.now()), "hy-nonew": "1", "hy-ftour": "1"});
    await p.route(/hybrid-api\.hybridapp\.workers\.dev\/api\/ask/, r => r.fulfill({json: {answer: "Sure. Lifting Monday, Wednesday and Friday keeps a day between each session, and your Sunday long run stays put.", actions: [{type: "plan", lift_days: [0, 2, 4]}]}}));
    await p.waitForSelector("#askbar:not([hidden])", {timeout: 15000}).catch(() => {}); await p.evaluate(() => document.getElementById("askbar").click()); await p.waitForTimeout(900);
    await p.fill("#ask-q", "Can I lift Monday, Wednesday and Friday instead?"); await p.click("#askform button[type=submit]");
    await p.waitForSelector('[data-act="askdo"]', {timeout: 8000}).catch(() => {}); await p.waitForTimeout(600); await shot(p, "coachweek-1-offer-" + view);
    if (await p.$('[data-act="askdo"]')){ await p.click('[data-act="askdo"]'); await p.waitForTimeout(700);
      await p.evaluate(() => { const e = document.querySelector(".ask-wk"); if (e) e.scrollIntoView({block: "end"}); }); await p.waitForTimeout(300); await shot(p, "coachweek-2-new-week-" + view);
      if (await p.$('[data-act="askwk"]')){ await p.click('[data-act="askwk"]'); await p.waitForTimeout(1500); await shot(p, "coachweek-3-confirmed-" + view); } }
    await ctx.close();
  },
  // Today for a brand-new member whose first day is a rest day; then what "Do it today" leads to, where the button exists
  async today(view){
    const {p, ctx} = await page(view, me(REST), {"hy-nask": String(Date.now())});
    await show(p, ".fwc");
    await shot(p, "today-first-workout-" + view);
    if (await p.$(".fwc [data-act=fwnow]")){ await click(p, ".fwc [data-act=fwnow]"); await p.waitForTimeout(4500); await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(300); await shot(p, "today-after-do-it-today-" + view); }
    await ctx.close();
  },
  // plan setup, the Your body step of a 10K plan (what a new runner types before seeing a plan)
  async setup(view){
    const {p, ctx} = await page(view, {...me(null), profile: null}, {"hy-nask": String(Date.now())});
    await wizard(p, true); await show(p, 'label[for="s-ft"]');
    await shot(p, "setup-your-body-" + view);
    await ctx.close();
  },
  // plan engine v3 (Dec 10): the running questions one per screen, then the plan preview (phases, weekly miles, paces, a sample week)
  async planv3(view){
    const {p, ctx} = await page(view, {...me(null), profile: null}, {"hy-nask": String(Date.now())});
    await p.waitForSelector("#s-date", {timeout: 15000});
    await p.click('label.opt:has(input[value="marathon"])'); await p.fill("#s-date", add(today, 26 * 7));
    await p.click('[data-act="next"]'); await p.waitForSelector("#s-weekly"); await p.fill("#s-weekly", "60"); await p.fill("#s-longest", "14");
    for (const k of ["peak", "short", "lift", "preview"]){ await runTo(p, k, {body: {w: 165}}); await p.waitForTimeout(300); await shot(p, "planv3-" + k + "-" + view, {fullPage: true}); }
    await ctx.close();
  },
  // the sign-up path of a signed-out visitor (Dec 3, Day 1 preview). On main: the welcome page, then the plan questions, then the account form.
  // On the change: the welcome page with "See my Day 1 first", the three taps, and tomorrow's workout before any account. Test data only.
  async visitor(view){
    const ctx = await b.newContext(VIEWS[view]), p = await ctx.newPage();
    await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
    await p.route(/hybrid-api\.hybridapp\.workers\.dev|\/api\//, r => { const u = new URL(r.request().url()); return r.fulfill({json: u.pathname === "/api/founding" ? {left: 80} : {ok: true}}); });
    await p.goto("http://localhost:" + PORT + "/?src=preview"); await p.waitForSelector(".welcome h1"); await p.waitForTimeout(800);
    await shot(p, "visitor-welcome-" + view);
    if (await p.$('[data-act="d1"]')){
      await click(p, '[data-act="d1"]'); await click(p, '[data-act="d1pick"][data-k="sport"][data-v="run"]'); await click(p, '[data-act="d1pick"][data-k="goal"][data-v="half"]'); await click(p, '[data-act="d1pick"][data-k="lifts"][data-v="3"]'); await click(p, '[data-act="d1pick"][data-k="longDay"][data-v="5"]');
      await shot(p, "visitor-three-taps-" + view);
      await click(p, '[data-act="d1show"]'); await answerTracking(p, false); await p.waitForSelector(".d1day"); await p.waitForTimeout(700); await shot(p, "visitor-day1-" + view);
    } else {
      await click(p, '[data-act="next"]'); await p.waitForSelector("#s-date", {timeout: 8000}); await shot(p, "visitor-first-question-" + view);
    }
    await ctx.close();
  },
  // the reminder sheet right after a first plan is built, and Settings > Notifications
  async calendar(view){
    const n = await page(view, {...me(null), profile: null});
    await wizard(n.p, false); await n.p.waitForSelector(".nask", {timeout: 8000}); await n.p.waitForTimeout(500);
    await shot(n.p, "calendar-first-plan-sheet-" + view); await n.ctx.close();
    const {p, ctx} = await page(view, me(REST), {"hy-nask": String(Date.now())});
    await click(p, "[data-act=profile]"); await click(p, ".pfs [data-act=menu]"); await p.waitForTimeout(400); await click(p, '[data-act=go][data-scr="set-notif"]'); await p.waitForTimeout(700);
    if (await p.$("[data-act=calics]")) await show(p, "[data-act=calics]");
    await shot(p, "calendar-settings-notifications-" + view);
    await ctx.close();
  },
  // Dec 3: Settings > Devices and apps with direct device links set up (made-up keys) but none linked, then Oura linked
  // with last night's readiness on Today
  async devices(view){
    const env = {OURA_CLIENT_ID: "x", OURA_CLIENT_SECRET: "x", WHOOP_CLIENT_ID: "x", WHOOP_CLIENT_SECRET: "x", POLAR_CLIENT_ID: "x", POLAR_CLIENT_SECRET: "x"};
    const ago = new Date(Date.now() - 40 * 60e3).toISOString();
    const before = {...me(REST), devices: listFor(env, [])};
    const after = {...me(REST), devices: listFor(env, [{provider: "oura", last_sync: ago, status: "ok"}]),
      health: [{date: today, sleep_h: 7.6, rhr: 49, hrv: 68, sleep_score: 86, recovery: 82, source: "oura"}, {date: add(today, -1), sleep_h: 7.1, rhr: 50, hrv: 64, sleep_score: 80, recovery: 77, source: "oura"}]};
    for (const [name, j] of [["devices-to-connect", before], ["devices-oura-linked", after]]){
      const {p, ctx} = await page(view, j, {"hy-nask": String(Date.now())});
      if (name === "devices-oura-linked"){
        await p.evaluate(() => window.scrollTo(0, 0)); await shot(p, "devices-today-" + view);
        await click(p, '.tabbar [data-tab="training"]'); await p.waitForTimeout(500); await click(p, '[data-tab2="recovery"]'); await p.waitForTimeout(600);
        await show(p, ".rrows"); await shot(p, "devices-recovery-" + view);
      }
      await click(p, "[data-act=profile]"); await click(p, ".pfs [data-act=menu]"); await p.waitForTimeout(400); await click(p, '[data-act=go][data-scr="set-watch"]'); await p.waitForTimeout(700);
      await show(p, ".devbtn, .icard:nth-of-type(4)"); await shot(p, name + "-" + view);
      await ctx.close();
    }
  },
  // Strava waitlist (Dec 6): More > Connections (Settings, Devices and apps) for a member waiting for a Strava spot, then once a spot is open
  async stravawait(view){
    for (const [name, wait] of [["strava-waitlist", {position: 3, open: false}], ["strava-spot-open", {position: 1, open: true}]]){
      const {p, ctx} = await page(view, {...me(REST), strava_wait: wait}, {"hy-nask": String(Date.now())});
      await click(p, "[data-act=profile]"); await click(p, ".pfs [data-act=menu]"); await p.waitForTimeout(400); await click(p, '[data-act=go][data-scr="set-watch"]'); await p.waitForTimeout(700);
      await show(p, ".icard"); await shot(p, name + "-" + view);
      await ctx.close();
    }
  },
  // Strava full (Dec 8): all spots taken, the member is not linked and not waiting. Connections shows "Strava is full right now"
  // and a Join waitlist button; tapping it puts them on the list (mocked #1) without a trip to Strava. Then the Today card.
  async stravafull(view){
    const {p, ctx} = await page(view, {...me(REST), strava_full: true}, {"hy-nask": String(Date.now())});
    await p.route(/hybrid-api\.hybridapp\.workers\.dev\/api\/strava\/start/, r => r.fulfill({json: {waitlist: {position: 1, open: false}}}));
    await click(p, "[data-act=profile]"); await click(p, ".pfs [data-act=menu]"); await p.waitForTimeout(400); await click(p, '[data-act=go][data-scr="set-watch"]'); await p.waitForTimeout(700);
    await show(p, ".icard"); await shot(p, "strava-full-" + view);
    await click(p, '[data-act=stconnect]'); await p.waitForTimeout(900); await shot(p, "strava-full-joined-" + view);
    await ctx.close();
  },
  // Every place Strava shows (Dec 21, Strava's app review): the Connect with Strava button, the linked row, the activity list, a run
  // with its splits and View on Strava, Today with the run checked off. Made-up runner, a made-up loop with no real street under it.
  async strava(view){
    const enc = pts => { let o = "", la = 0, lo = 0; const e = v => { v = v < 0 ? ~(v << 1) : v << 1; while (v >= 32){ o += String.fromCharCode((32 | (v & 31)) + 63); v >>= 5; } o += String.fromCharCode(v + 63); };
      for (const [y, x] of pts){ const a = Math.round(y * 1e5), b = Math.round(x * 1e5); e(a - la); e(b - lo); la = a; lo = b; } return o; };
    const loop = (k, r) => enc(Array.from({length: 121}, (_, i) => { const t = i / 120 * 2 * Math.PI, w = r * (1 + .22 * Math.sin(3 * t + k) + .1 * Math.cos(5 * t)); return [40.5 + w * Math.sin(t), -45.5 + 1.5 * w * Math.cos(t)]; }));   // mid-Atlantic
    const laps = (n, s, hr) => JSON.stringify(Array.from({length: n}, (_, i) => [1609, Math.round(s + 9 * Math.sin(i * 1.7) - i * 2), hr + i * 2]));
    const prof = {...REST, goal: "half", days: [0, 1, 2, 3, 4, 5, 6], longDay: 6, weekly: 24, longest: 9, lifts: 0, start: add(monday, -14)};
    const run = (id, ago, h, name, mi, min, hr, k, r, more) => ({id, source: "strava", ext_id: "1" + id.length + ago, date: add(today, -ago), start_local: add(today, -ago) + "T" + h, type: "run", sport: "Run", name, mi, minutes: min, avg_hr: hr, max_hr: hr + 19, cal: Math.round(mi * 104), elev_ft: 40 + ago * 13, poly: loop(k, r), laps: laps(Math.floor(mi), min * 60 / mi, hr - 5), ...more});
    const A = [run("s1", 0, "06:42", "Morning Run", 5.02, 45, 144, 0, .014), run("s2", 2, "06:30", "Tempo Run", 6.1, 49, 158, 1.4, .016), run("s3", 4, "07:15", "Easy Run", 4.05, 38, 139, 2.6, .012), {...run("s4", 6, "08:05", "Long Run", 9.01, 84, 146, 3.8, .021)}];
    const link = {available: true, connected: true, name: "Casey", last_sync: new Date(Date.now() - 6e5).toISOString()}, base = {...me(prof), user: {...USER, created: add(today, -20)}, done: [today + "-0"], features: {rename: true}};
    const seen = {"hy-nask": String(Date.now()), "hy-actpop": JSON.stringify(A.map(x => x.id))}, settings = async p => { await click(p, "[data-act=profile]"); await click(p, ".pfs [data-act=menu]"); await p.waitForTimeout(400); await click(p, '[data-act=go][data-scr="set-watch"]'); await p.waitForTimeout(900); };
    for (const th of ["dark", "light"]){
      let {p, ctx} = await page(view, base, {...seen, "hy-theme": th});
      await settings(p); await shot(p, "strava-1-connect-" + th + "-" + view, {fullPage: true});
      if (await p.$("[data-act=stvask]")){ await p.evaluate(() => { const e = document.querySelector("[data-act=stvask]"); e.scrollIntoView({block: "center"}); e.click(); }); await p.waitForTimeout(700); await shot(p, "strava-1-sheet-" + th + "-" + view); }
      await ctx.close();
      ({p, ctx} = await page(view, {...base, strava: link, activities: A}, {...seen, "hy-theme": th}));
      await shot(p, "strava-2-today-" + th + "-" + view);
      await settings(p); await shot(p, "strava-3-linked-" + th + "-" + view);
      await click(p, '#tabbar [data-tab="activities"]'); await p.waitForTimeout(1200); await shot(p, "strava-4-activities-" + th + "-" + view);
      await shot(p, "strava-4-activities-full-" + th + "-" + view, {fullPage: true});
      await click(p, '[data-act=actopen][data-id=s1]'); await p.waitForTimeout(1200); await shot(p, "strava-5-run-" + th + "-" + view); await shot(p, "strava-6-run-full-" + th + "-" + view, {fullPage: true});
      await ctx.close();
    }
  },
  // Devices and apps (Dec 8 redesign, Matthew: "redesign the look of that devices and apps section so it matches the rest of the app ...
  // easy to navigate, make it work for light and dark mode"): More > Settings > Devices and apps, whole screen, for a new member
  // (nothing linked) and a linked one (Strava, Garmin, Apple Health), in Light and Dark.
  async devices(view){
    const ago = h => new Date(Date.now() - h * 36e5).toISOString();
    const states = {new: {}, full: {strava_full: true}, linked: {strava: {available: true, connected: true, name: "Casey R.", last_sync: ago(2), apple_seen: ago(3)},
      garmin: {available: true, connected: true, last_push: ago(1), workouts: 4}, sleep: {sources: ["garmin", "apple"], pref: "auto"}, health_link: {on: true, last_used: ago(9)}}};
    for (const [st, extra] of Object.entries(states)) for (const th of ["dark", "light"]){
      const {p, ctx} = await page(view, {...me(REST), ...extra}, {"hy-nask": String(Date.now()), "hy-theme": th});
      await click(p, "[data-act=profile]"); await click(p, ".pfs [data-act=menu]"); await p.waitForTimeout(400); await click(p, '[data-act=go][data-scr="set-watch"]'); await p.waitForTimeout(900);
      await shot(p, "devices-" + st + "-" + th + "-" + view, {fullPage: true});
      await ctx.close();
    }
  },
  // Devices and apps and Settings, look A (Dec 21, Matthew: "i like A but make sure everything i mean everything has a logo"): nothing
  // linked and most things linked, on a small and a large iPhone, dark and light, plus the sheets the rows open.
  async logos(){
    const ago = h => new Date(Date.now() - h * 36e5).toISOString(), dv = (id, name, on, brings) => ({id, name, brings, sleep: true, available: true, connected: on, last_sync: on ? ago(1) : null});
    const devs = on => [dv("oura", "Oura", on, "Sleep, readiness, resting heart rate, HRV and workouts from your ring"), dv("whoop", "WHOOP", on, "Recovery, sleep, resting heart rate, HRV and workouts from your strap")];
    const states = {new: {devices: devs(false)}, linked: {devices: devs(true), strava: {available: true, connected: true, name: "Casey R.", last_sync: ago(2), apple_seen: ago(3)},
      garmin: {available: true, connected: true, last_push: ago(1), workouts: 4}, sleep: {sources: ["garmin", "oura"], pref: "auto"}, health_link: {on: true, last_used: ago(9)}}};
    for (const [st, extra] of Object.entries(states)) for (const th of ["dark", "light"]) for (const [sz, w, h] of [["small", 375, 667], ["large", 430, 932]]){
      const {p, ctx} = await page({viewport: {width: w, height: h}, deviceScaleFactor: 2, isMobile: true, hasTouch: true}, {...me(REST), ...extra}, {"hy-nask": String(Date.now()), "hy-theme": th});
      await click(p, "[data-act=profile]"); await click(p, ".pfs [data-act=menu]"); await p.waitForTimeout(700); const n = "logos-" + st + "-" + th + "-" + sz;
      await shot(p, n + "-settings"); await p.evaluate(() => scrollTo(0, 1e5)); await p.waitForTimeout(300); await shot(p, n + "-settings-bottom");
      await click(p, '[data-act=go][data-scr="set-watch"]'); await p.waitForTimeout(900); await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(200); await shot(p, n);
      const wide = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (wide > 0){ console.log("too wide: " + n); bad++; }
      const hs = await p.evaluate(() => [...document.querySelectorAll(".apps .srow.arow")].filter(e => e.querySelector(".atile")).map(e => Math.round(e.getBoundingClientRect().height))); if (new Set(hs).size > 1){ console.log("uneven rows: " + n + " " + hs); bad++; }
      const tl = await p.evaluate(() => [...document.querySelectorAll(".apps .atile")].map(e => { const r = e.getBoundingClientRect(); return r.width + "x" + r.height; })); if (new Set(tl).size > 1){ console.log("tiles differ: " + n + " " + tl); bad++; }
      await p.evaluate(() => scrollTo(0, 1e5)); await p.waitForTimeout(300); await shot(p, n + "-bottom");
      if (sz === "large") for (const id of st === "new" ? ["garmin", "strava"] : ["apple-health", "oura"]){
        await click(p, '[data-act=dvopen][data-id="' + id + '"]'); await p.waitForTimeout(700); await shot(p, n + "-sheet-" + id); await click(p, ".dvx"); await p.waitForTimeout(500); }
      await ctx.close();
    }
  },
  // Workout recap (Dec 7 redesign): the screen the after-workout notification opens, for a strength session and a run, in
  // Light and Dark, at the top and scrolled to the bottom (Done and Back to my week). A Garmin workout with its coach's note.
  async recap(view){
    const prof = {...REST, goal: "half", days: [0, 1, 2, 3, 4, 5, 6], longDay: 6, weekly: 20, longest: 8, lifts: 3};
    const W = {lift: [{id: "r-lift", source: "garmin", date: today, start_local: today + "T15:30:00", type: "lift", name: "Strength", minutes: 22, avg_hr: 112, cal: 148},
        {headline: "Strength done", meaning: "A short full-body session: enough to keep the habit and the strength without taking anything from your runs.", next: "Keep tomorrow's run easy and conversational.", verdict: "ok", title: "Strength"}],
      run: [{id: "r-run", source: "garmin", date: today, start_local: today + "T07:05:00", type: "run", name: "Morning Run", mi: 3.1, minutes: 27, avg_hr: 148},
        {headline: "Right on target", meaning: "Easy pace held all the way, which is what builds your aerobic base.", next: "Keep tomorrow easy too.", verdict: "ok", title: "Easy run"}]};
    for (const [k, [a, rv]] of Object.entries(W)) for (const th of ["light", "dark"]){
      const {p, ctx} = await page(view, {...me(prof), activities: [a], reviews: {[a.id]: rv}, coach: true, features: {ask: true}, ai: {on: true, asked: true, needs: false, available: true}},
        {"hy-theme": th, "hy-nask": String(Date.now()), "hy-actpop": JSON.stringify([a.id])});
      await p.evaluate(id => { location.hash = "#recap=" + id; }, a.id); await p.waitForTimeout(1200);
      await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(300); await shot(p, "recap-" + k + "-" + th + "-top-" + view);
      await p.evaluate(() => window.scrollTo(0, document.scrollingElement.scrollHeight)); await p.waitForTimeout(400); await shot(p, "recap-" + k + "-" + th + "-bottom-" + view);
      await ctx.close();
    }
  },
  // Activities with a few workouts, scrolled to Export workouts as CSV (Dec 3), then the toast after tapping it (export mocked)
  async export(view){
    const A = [{id: "a1", source: "strava", date: add(today, -1), start_local: add(today, -1) + "T06:40:00", type: "run", name: "Easy run", mi: 4.12, minutes: 38, avg_hr: 142},
      {id: "a2", source: "manual", date: add(today, -2), type: "lift", name: "Leg day", minutes: 52},
      {id: "a3", source: "garmin", date: add(today, -3), start_local: add(today, -3) + "T17:30:00", type: "run", name: "Tempo", mi: 5.01, minutes: 40, avg_hr: 161}];
    const {p, ctx} = await page(view, {...me(REST), activities: A}, {"hy-nask": String(Date.now()), "hy-actpop": JSON.stringify(A.map(x => x.id))});   // no after-workout sheet over the list
    await p.route(/hybrid-api\.hybridapp\.workers\.dev\/api\/activities\/export/, r => r.fulfill({json: {activities: A, lifts: [{date: add(today, -2), ex: "Back squat", weight: 225, sets: 4, reps: 5, hit: 1}], gear: []}}));
    await click(p, '#tabbar [data-tab="activities"]'); await p.waitForTimeout(800);
    const has = !!(await p.$("[data-act=actcsv]"));
    await p.evaluate(has => { const e = has && document.querySelector("[data-act=actcsv]"); if (e) e.scrollIntoView({block: "center"}); else window.scrollTo(0, document.body.scrollHeight); }, has); await p.waitForTimeout(400);
    await shot(p, "activities-export-" + view);
    if (has){ await p.evaluate(() => { try { Object.defineProperty(navigator, "canShare", {value: undefined, configurable: true}); } catch(e){} });
      await click(p, "[data-act=actcsv]"); await p.waitForTimeout(900); await shot(p, "activities-export-done-" + view); }
    await ctx.close();
  },
  // Pick your start day (Dec 3): Today and the Plan tab for a member whose plan starts Jan 1, then the start question on the
  // last step of changing the plan
  async startday(view){
    const j1 = (+today.slice(0, 4) + 1) + "-01-01", m1 = add(j1, -dw(j1));
    const prof = {...REST, raceDate: add(j1, 70), days: [1, 3, 5], longDay: 5, start: m1, startOn: j1};
    const {p, ctx} = await page(view, me(prof), {"hy-nask": String(Date.now())});
    if (await p.$(".startcard")) await show(p, ".startcard");
    await shot(p, "start-today-" + view);
    await click(p, '#tabbar [data-tab="plan"]'); await p.waitForTimeout(800); await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(300);
    await shot(p, "start-plan-tab-" + view);
    // Settings > Race, training days and lifting: Next through the saved answers to the last step and its start question
    await click(p, '#tabbar [data-tab="today"]'); await p.waitForTimeout(500);
    await p.evaluate(() => { const x = document.createElement("button"); x.dataset.act = "edit"; x.hidden = true; document.body.appendChild(x); x.click(); x.remove(); }); await p.waitForTimeout(600);
    for (let k = 0; k < 12 && !(await p.$("#s-start")) && !(await p.$("#s-week")); k++){ await click(p, '[data-act="next"]'); await p.waitForTimeout(600); }
    await p.evaluate(() => { const e = document.getElementById("s-start") || document.getElementById("s-week"); if (e){ e.scrollIntoView({block: "start"}); window.scrollBy(0, -110); } }); await p.waitForTimeout(300);
    await shot(p, "start-question-" + view);
    await ctx.close();
  },
  // the new first run (Dec 4): a signed-out visitor on "Plan your first week", then "Here's your week", for a race and a lift focus.
  // Phone 390x844 and desktop 1440x900, both at 2x. API mocked, nobody signed in, no real member data; the Founding count is mocked as 0.
  async firstrun(view){
    const size = view === "phone" ? {viewport: {width: 390, height: 844}, deviceScaleFactor: 2, isMobile: true, hasTouch: true} : {viewport: {width: 1440, height: 900}, deviceScaleFactor: 2};
    for (const ex of [{k: "race", days: [0, 1, 3, 5, 6], pick: [["sport", "run"], ["dist", "half"]]}, {k: "lift", days: [0, 1, 3, 4, 5], pick: [["sport", "lift"], ["body", "gain"]]}, {k: "tri", days: [0, 1, 3, 5, 6], pick: [["sport", "tri"], ["dist", "tri_olympic"]]}, {k: "bike", days: [1, 3, 5, 6], pick: [["sport", "bike"], ["dist", "bike:62"]]}]){
      const ctx = await b.newContext(size), p = await ctx.newPage();
      p.on("pageerror", e => { console.log("page error: " + e.message); bad++; });
      await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
      await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => r.fulfill({json: {left: 0}}));
      await p.goto("http://localhost:" + PORT + "/?fr=week"); await p.waitForSelector('[data-act="frday"]'); await p.waitForTimeout(3500);
      for (const d of ex.days) await click(p, '[data-act="frday"][data-v="' + d + '"]');
      for (const [k, v] of ex.pick) await click(p, '[data-act="frpick"][data-k="' + k + '"][data-v="' + v + '"]');
      await p.waitForTimeout(400); await shot(p, "first-run-week/screen1-" + ex.k + "-" + view, {fullPage: true});
      await click(p, '[data-act="frshow"]'); await answerTracking(p, false); await p.waitForSelector("#a-preview"); await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(400);
      await shot(p, "first-run-week/screen2-" + ex.k + "-" + view, {fullPage: true});
      await ctx.close();
    }
  },
  // a member whose workouts came in faster than target: Today, then Plan details > Training paces
  async paces(view){
    const j = await fastMember(), {p, ctx} = await page(view, j, {"hy-nask": String(Date.now()), "hy-actpop": JSON.stringify(j.activities.map(a => a.id))});
    if (await p.$(".autoc")) await show(p, ".autoc");
    await shot(p, "paces-today-" + view);
    await p.evaluate(() => { const x = document.createElement("button"); x.dataset.act = "go"; x.dataset.scr = "t-paces"; x.hidden = true; document.body.appendChild(x); x.click(); x.remove(); }); await p.waitForTimeout(700);
    await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(300); await shot(p, "paces-training-paces-" + view);
    if (await p.$(".autop")){ await show(p, ".autop"); await shot(p, "paces-what-changed-" + view); }
    await ctx.close();
  },
  // Light, dark or system (Dec 4): the main screens in the light look (main has no light look, so its pictures are the dark
  // look as it is today), then Settings > Appearance with the picker. A member with a few weeks of runs, so charts fill in.
  async theme(view){
    const j = await fastMember(), init = {"hy-nask": String(Date.now()), "hy-actpop": JSON.stringify(j.activities.map(a => a.id)), "hy-theme": "light"};
    const {p, ctx} = await page(view, j, init), top = () => p.evaluate(() => window.scrollTo(0, 0)).then(() => p.waitForTimeout(300));
    const tab = async (t, n) => { if (await p.$('#tabbar [data-tab="' + t + '"]')){ await click(p, '#tabbar [data-tab="' + t + '"]'); await p.waitForTimeout(800); await top(); await shot(p, "theme-" + n + "-" + view); } };
    await top(); await shot(p, "theme-today-" + view);
    await tab("plan", "plan"); await tab("training", "training");
    if (await p.$('[data-tab2="recovery"]')){ await click(p, '[data-tab2="recovery"]'); await p.waitForTimeout(600); await shot(p, "theme-recovery-" + view); }
    await tab("activities", "activities");
    await p.evaluate(() => { const x = document.createElement("button"); x.dataset.act = "go"; x.dataset.scr = "settings"; x.hidden = true; document.body.appendChild(x); x.click(); x.remove(); }); await p.waitForTimeout(700);
    if (await p.$(".thm")) await show(p, ".thm"); await shot(p, "theme-settings-" + view);
    await ctx.close();
    const n = await page(view, {...me(null), profile: null}, {"hy-nask": String(Date.now()), "hy-theme": "light"});
    await wizard(n.p, true); await show(n.p, 'label[for="s-ft"]'); await shot(n.p, "theme-setup-" + view); await n.ctx.close();
  },
  // The Food tab (Dec 6): a member with three days of logged meals, targets and a plan with a long run today.
  // Phone and desktop of the tab, a past day, the add sheet, light
  // mode, then close-ups of the tab bar at 320 and 390 and Today.
  async food(view){
    const L = "five", mon = add(today, -dw(today)), fid = n => "f" + n;
    const prof = {name: "Casey", goal: "half", raceDate: add(today, 70), weekly: 25, longest: 9, prDist: "10k", prSec: 3000, days: [0, 1, 2, 3, 4, 5, 6], longDay: dw(today), lifts: 1, liftExp: "Some", weight: 160, start: add(mon, -14), built: add(today, -14), pv: 2, age: 30, height: 70};
    const meal = (date, meal, name, cal, protein, carbs, fat) => ({id: fid(date + name), date, meal, name, cal, protein, carbs, fat});
    const foodRows = [meal(today, "Breakfast", "3 eggs and 2 slices of toast", 420, 27, 32, 20), meal(today, "Breakfast", "Greek yogurt with honey", 210, 17, 24, 5), meal(today, "Lunch", "Chicken burrito bowl", 640, 42, 68, 19), meal(today, "Snack", "Banana and peanut butter", 280, 8, 36, 12),
      meal(add(today, -1), "Breakfast", "Oatmeal with berries", 360, 12, 62, 7), meal(add(today, -1), "Lunch", "Turkey sandwich", 520, 34, 52, 17), meal(add(today, -1), "Dinner", "Salmon, rice and broccoli", 780, 46, 74, 30), meal(add(today, -1), "Snack", "Protein shake", 190, 30, 8, 3),
      meal(add(today, -2), "Breakfast", "Bagel with egg", 450, 21, 55, 15), meal(add(today, -2), "Lunch", "Pasta with chicken", 820, 48, 96, 22), meal(add(today, -2), "Dinner", "Beef stir fry", 690, 40, 58, 28)];
    const j = {...me(prof), food: foodRows, user: {...USER, created: add(today, -14)}, ai: {on: true, asked: true, needs: false, available: true}, coach: true, weights: [{date: add(today, -1), lb: 160.2}],
      activities: [{id: "a1", date: add(today, -1), type: "run", name: "Easy run", mi: 5, minutes: 48, source: "garmin", avg_hr: 143}, {id: "a2", date: add(today, -3), type: "run", name: "Tempo run", mi: 6, minutes: 52, source: "garmin", avg_hr: 156}]};
    const init = {"hy-nask": String(Date.now()), "hy-nonew": "1", "hy-ftour": "1", "hy-actpop": JSON.stringify(["a1", "a2"])}, top = (p) => p.evaluate(() => window.scrollTo(0, 0)).then(() => p.waitForTimeout(300)), tag = view + "-" + L;
    const {p, ctx} = await page(view, j, init);
    await top(p); await shot(p, "today-" + tag);
    await click(p, '#tabbar [data-tab="food"]'); await p.waitForTimeout(900); await top(p); await shot(p, "food-top-" + tag);
    await p.evaluate(() => window.scrollTo(0, innerHeight * .9)); await p.waitForTimeout(300); await shot(p, "food-scrolled-" + tag);
    await p.evaluate(() => window.scrollTo(0, document.scrollingElement.scrollHeight)); await p.waitForTimeout(300); await shot(p, "food-bottom-" + tag);
    await top(p); await click(p, '.fd-d:nth-child(6)'); await p.waitForTimeout(500); await shot(p, "food-past-day-" + tag);
    await click(p, '.fd-d:nth-child(7)'); await p.waitForTimeout(300); await top(p);
    await click(p, '[data-act="faddopen"]'); await p.waitForTimeout(500); await shot(p, "food-add-sheet-" + tag);
    await click(p, '.sheet.fadd [data-v="recent"]'); await p.waitForTimeout(400); await shot(p, "food-add-recent-" + tag);
    await ctx.close();
    const lt = await page(view, j, {...init, "hy-theme": "light"});
    await click(lt.p, '#tabbar [data-tab="food"]'); await lt.p.waitForTimeout(900); await top(lt.p); await shot(lt.p, "food-light-" + tag);
    await lt.p.evaluate(() => window.scrollTo(0, innerHeight * .9)); await lt.p.waitForTimeout(300); await shot(lt.p, "food-light-scrolled-" + tag);
    await lt.ctx.close();
    if (view !== "phone") return;
    for (const w of [320, 390]){   // the tab bar up close, on Today and on Food
      const t = await page({viewport: {width: w, height: 700}, deviceScaleFactor: 3, isMobile: true, hasTouch: true}, j, init), bar = {clip: {x: 0, y: 700 - 96, width: w, height: 96}};
      await shot(t.p, "tabbar-today-" + w + "-" + L, bar);
      await click(t.p, '#tabbar [data-tab="food"]'); await t.p.waitForTimeout(700); await shot(t.p, "tabbar-food-" + w + "-" + L, bar);
      await t.p.evaluate(() => window.scrollTo(0, 0)); await shot(t.p, "food-" + w + "-" + L);
      await t.ctx.close();
    }
  },
  // Watch auto-complete (Dec 11): the big Done on Today (a run day), "How did the lift go?" behind Done on a lift day, the
  // "Did you do today's Mileset lift?" card for a lift synced from a watch, the "Want a nudge to train?" question, and
  // Settings > Notifications (web, and the iPhone app with Training reminders on). Dark and light, iPhone width only.
  // Made-up members, API mocked. On main: the same members and screens as they are today (no big Done, sheet or card).
  async watchdone(view){
    if (view !== "phone") return;
    const yd = add(today, -1), td = dw(today), oth = [0, 1, 2, 3, 4, 5, 6].filter(d => d !== td && d !== dw(yd));
    const run = {name: "Casey", goal: "fitness", weekly: 20, longest: 6, prDist: "none", days: [0, 1, 2, 3, 4, 5, 6], longDay: 6, lifts: 0, liftExp: "Some", weight: 170, start: add(monday, -7), built: add(today, -9), pv: 2};
    const lift = {name: "Casey", goal: "fitness", weekly: 12, longest: 5, prDist: "none", days: [oth[0], oth[2]], longDay: oth[2], lifts: 2, liftExp: "Some", liftDays: [td, oth[4]], weight: 170, start: add(monday, -7), built: add(today, -9), pv: 2};
    const m = (prof, x = {}) => ({...me(prof), user: {...USER, created: add(today, -20)}, done: [yd + "-0"], garmin: {available: true, connected: true}, lifts: [], ...x});
    const quiet = {"hy-nask": String(Date.now())};
    const IOS = () => { const ok = async () => ({}), sub = () => ({remove: async () => {}});
      window.Capacitor = {isNativePlatform: () => true, getPlatform: () => "ios", Plugins: {
        PushNotifications: {checkPermissions: async () => ({receive: "granted"}), requestPermissions: async () => ({receive: "granted"}), register: ok, unregister: ok, addListener: sub},
        LocalNotifications: {checkPermissions: async () => ({display: "granted"}), requestPermissions: async () => ({display: "granted"}), schedule: ok, cancel: ok},
        Haptics: {notification: ok, impact: ok}, MilesetHealthKit: {isAvailable: async () => ({available: false}), addListener: sub},
        MilesetStoreKit: {getProducts: async () => ({products: []}), addListener: sub}, StatusBar: {setStyle: ok, setBackgroundColor: ok},
        Keyboard: {setAccessoryBarVisible: ok, addListener: sub}, SplashScreen: {hide: ok}, App: {addListener: sub}, Browser: {open: ok, close: ok, addListener: sub}}}; };
    for (const th of ["dark", "light"]){
      const n = (k) => "watch-done/" + k + "-" + th;
      // 1. Today on a run day
      { const {p, ctx} = await page(view, m(run), {...quiet, "hy-theme": th}); await p.evaluate(() => window.scrollTo(0, 0)); await shot(p, n("today-run")); await ctx.close(); }
      // 2. a lift day: Today, then the sheet behind Done (a few lifts with a history, so the sheet shows weights)
      { const {p, ctx} = await page(view, m(lift), {...quiet, "hy-theme": th});
        const key = await p.$eval('.tdy .hub-hero [data-key]', e => e.dataset.key).catch(() => null);
        const xs = key ? await p.evaluate(([k, prof, d]) => { try { const exName = st => String(st).replace(/\s+\d+\s*[×x].*$/, "").trim();   // the app keeps its helpers in its closure; window.HP is the shared plan.js
          return HP.dayOf(HP.buildPlan(prof, d), k.slice(0, 10)).sessions[+k.slice(11)].steps.map(st => exName(st[0])).filter(x => !/plank|push-?up|pull-?up|chin|dip|lunge|step-?up|bridge|dead bug|bird dog|carry|hang|jump|bound|hollow|inverted/i.test(x)); } catch(e){ return []; } }, [key, lift, today]) : [];
        await ctx.close();
        const hist = xs.slice(0, Math.max(1, xs.length - 1)).map((ex, i) => ({date: add(today, -7), ex, weight: 95 + i * 20, reps: 5, sets: 3, hit: 1}));
        const q = await page(view, m(lift, {lifts: hist}), {...quiet, "hy-theme": th});
        await q.p.evaluate(() => window.scrollTo(0, 0)); await shot(q.p, n("today-lift"));
        if (await q.p.$(".tdy .hub-hero .hbig")){ await click(q.p, ".tdy .hub-hero .hbig"); await q.p.waitForTimeout(600); await shot(q.p, n("lift-done-sheet")); }
        await q.ctx.close(); }
      // 3. a lift a watch synced today, no weights logged yet
      { const {p, ctx} = await page(view, m(lift, {activities: [{id: "g1", source: "garmin", date: today, type: "lift", name: "Strength", minutes: 48}]}), {...quiet, "hy-theme": th, "hy-actpop": JSON.stringify(["g1"])});
        await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(300); await shot(p, n("lift-watch-today"));
        if (await p.$(".tdy .liftask")){ await show(p, ".tdy .liftask"); await shot(p, n("lift-watch-card")); }
        await ctx.close(); }
      // 4. the notification question, first time on Today with a plan
      { const {p, ctx} = await page(view, m(run), {"hy-theme": th});
        await p.waitForSelector(".sheet.nask", {timeout: 6000}).catch(() => {}); await p.waitForTimeout(500); await shot(p, n("nudge-sheet")); await ctx.close(); }
      // 4b. (Dec 18) the iPhone app asks with Apple's own prompt on the first open, so there is no Mileset sheet to show
      // 5. Settings > Notifications: the web (off, as the page can't subscribe here), then the iPhone app with Training reminders on
      { const {p, ctx} = await page(view, m(run), {...quiet, "hy-theme": th});
        await click(p, "[data-act=profile]"); await click(p, ".pfs [data-act=menu]"); await p.waitForTimeout(400); await click(p, '[data-act=go][data-scr="set-notif"]'); await p.waitForTimeout(700); await p.evaluate(() => window.scrollTo(0, 0)); await shot(p, n("settings-notif-web")); await ctx.close(); }
      { const {p, ctx} = await page(view, m(run, {push: {...PUSH, ios: 1, ios_push: true, ios_ready: true}, settings: {tz: "America/New_York", morning: "07:00", bedtime: "21:30", n_evening: true, n_recap: true}}), {...quiet, "hy-theme": th, "hp-iosn-u1": JSON.stringify({workoutOn: true, workoutTime: "07:00", mealOn: true, mealTime: "12:30"})}, IOS);
        await click(p, "[data-act=profile]"); await click(p, ".pfs [data-act=menu]"); await p.waitForTimeout(400); await click(p, '[data-act=go][data-scr="set-notif"]'); await p.waitForTimeout(700); await p.evaluate(() => window.scrollTo(0, 0)); await shot(p, n("settings-notif-iphone")); await ctx.close(); }
    }
  },
  // Plan tab week row, before and after #519 (week view colors, calendar, time off, Send to watch). A hybrid week built 3 weeks
  // ago: Monday and Tuesday done, Thursday skipped, a busy day and an added race next week, time off the week after. Dark and light.
  // On main (the "before") the row has no colored blocks and there's no calendar button or Send to watch row: those shots are
  // skipped there, so the same scene runs on both checkouts. Test member only, mocked API.
  async weekrow(view){
    const prof = {name: "Casey", goal: "half", raceDate: add(monday, 7 * 14 + 6), weekly: 25, longest: 9, prDist: "none", days: [0, 1, 2, 3, 5], longDay: 5, lifts: 2,
      liftExp: "Some", weight: 170, start: add(monday, -21), built: add(monday, -21), pv: 2,
      skips: add(monday, 3) < today ? [add(monday, 3) + "-0"] : [], busy: [add(monday, 9)], events: [{date: add(monday, 12), name: "Holiday 10K"}],
      pauses: [{from: add(monday, 15), to: add(monday, 17), why: "travel"}]};
    const done = [add(monday, 0) + "-0", add(monday, 0) + "-1", add(monday, 1) + "-0"].filter(k => k.slice(0, 10) < today);
    for (const theme of ["dark", "light"]){
      const {p, ctx} = await page(view, {...me(prof), done}, {"hy-nask": String(Date.now()), "hy-nonew": "1", "hy-theme": theme});
      await click(p, '#tabbar [data-tab="plan"]'); await p.waitForSelector(".weekhead-card", {timeout: 10000}); await p.waitForTimeout(600);
      await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(300);
      const box = await (await p.$(".weekhead-card")).boundingBox(), vw = VIEWS[view].viewport.width;
      await shot(p, "weekrow-" + theme + "-" + view, {clip: {x: 0, y: Math.max(0, box.y - 12), width: vw, height: box.height + 24}});
      if (await p.$(".pv6-btns .calbtn")){ await click(p, ".pv6-btns .calbtn"); await p.waitForTimeout(600); await shot(p, "weekrow-month-" + theme + "-" + view); }   // the month opens in place of the week row (Dec 21)
      if (await p.$('[data-act="wkkey"]')){ await click(p, '[data-act="wkkey"]'); await p.waitForTimeout(400); await shot(p, "weekrow-key-" + theme + "-" + view); }
      if (await p.$('[data-act="swopen"]')){ await show(p, '[data-act="swopen"]'); await shot(p, "weekrow-send-row-" + theme + "-" + view);
        await click(p, '[data-act="swopen"]'); await p.waitForTimeout(500); await shot(p, "weekrow-send-sheet-" + theme + "-" + view);
        await click(p, '.back [data-act="close"]').catch(() => {}); await p.waitForTimeout(300); }
      if (await p.$('[data-act="calopen"]')){ await click(p, '[data-act="calopen"]'); await p.waitForTimeout(800); await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(300);
        await shot(p, "weekrow-calendar-" + theme + "-" + view);
        if (await p.$('[data-act="calmenu"]')){ await click(p, '[data-act="calmenu"]'); await p.waitForTimeout(500); await shot(p, "weekrow-calendar-menu-" + theme + "-" + view); } }
      await ctx.close();
    }
  },
  // milesetapp.com homepage proof section (Dec 6): the press line under the main button, the live Founding count (test number
  // from a mocked API, no live data), then the 5 questions with the first one open. Quotes stay hidden (quotes.json is []). On main: none of these.
  async homeproof(view){
    const ctx = await b.newContext(VIEWS[view]), p = await ctx.newPage();
    await p.route(/fonts\.googleapis|fonts\.gstatic|app\.milesetapp\.com|the5krunner/, r => r.abort());
    await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => r.fulfill({json: {left: 70, max: 100, ends: "2027-01-01"}, headers: {"Access-Control-Allow-Origin": "*"}}));
    // the site serves home/ at its root: map /fonts, /founding and the images there
    await p.route(u => { const x = new URL(u); return x.port === String(PORT) && !x.pathname.startsWith("/home/") && x.pathname !== "/" && fs.existsSync(path.join(root, "home", x.pathname)); },
      r => r.fulfill({path: path.join(root, "home", new URL(r.request().url()).pathname)}));
    await p.goto("http://localhost:" + PORT + "/home/index.html"); await p.waitForTimeout(1200);
    await shot(p, "homeproof-top-" + view);
    if (await p.$("#faq")){ await p.evaluate(() => { const d = document.querySelector("#faq details"); if (d) d.open = true; document.getElementById("faq").scrollIntoView(); }); await p.waitForTimeout(500); await shot(p, "homeproof-faq-" + view); }
    await ctx.close();
  },
};
for (const s of scenes) for (const v of Object.keys(VIEWS)){ try { await SCENES[s](v); } catch(e){ console.log("scene " + s + " (" + v + ") failed: " + e.message); bad++; } }
await b.close(); srv.close();
console.log(saved.map(f => "saved " + path.relative(process.cwd(), f)).join("\n"));
process.exit(bad && !saved.length ? 1 : 0);
