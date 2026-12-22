// Post-plan onboarding, in the app (Dec 7, 2026, Matthew: "All 4 sign-ups this week built a plan and none logged a workout").
// Mocks the API in the browser (no live data), on an iPhone-sized screen. Checks:
//   - a new member with a plan and no workout gets the flow: 4 progress dots, Log your first meal first (Dec 9): today's
//     calorie and protein target, Log your first meal opens the Food tab's add sheet and its photo picker; a photo read and
//     saved brings the flow back showing the meal (meal log, meal saved counted); closing the sheet comes back to the meal
//     screen; Skip for now goes on to Connect your gear (Garmin, Strava, Apple Health,
//     Oura, WHOOP; Wahoo, Polar, Suunto coming soon), Skip for now goes to When do you start
//   - When do you start: Today, Tomorrow and Jan 1 (Next Monday once Jan 1 has passed), today picked; Tomorrow shifts the plan
//     (PUT /api/profile with startOn) and screen 3 offers Add to calendar; Back, then Today, shifts it back and offers Start
//   - Start opens the phone coach for a run; a lift day offers Mark done, which checks it off and shows Day 1 done with
//     what's next; on a rest day the next workout moves up to today
//   - progress resumes on the screen they left; a finished flow never shows; a member who has trained only sees it from
//     Settings > Setup guide, and the X closes it to Today; ?src=meta_day1 lands on screen 3
//   - back from connecting Strava: screen 1 with Strava marked Connected, counted once
//   - the first workout checked off on Today shows Day 1 done
//   - every step posts onboarding_step codes; nothing shows to automated browsers without the test flag (other tests unchanged)
//   - every screen fits a 390x844 phone: the main button is on screen, nothing scrolls sideways; no page errors
// Run: node tests/onboarding.mjs  (serves this folder itself). SHOTS=<dir> saves phone screenshots; THEME=light takes them in the light look.
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const PORT = 8113;
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(PORT);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const iso = x => x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0");
const today = iso(new Date()), add = (d, n) => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + n); return iso(x); };
const dw = d => (new Date(d + "T12:00:00").getDay() + 6) % 7, monday = add(today, -dw(today));
const runToday = {name: "Casey", goal: "fitness", weekly: 15, longest: 6, prDist: "none", days: [dw(today), dw(add(today, 3))], longDay: dw(add(today, 3)), lifts: 0, liftExp: "Some", weight: 170, start: monday, built: today, pv: 2};
const restToday = {...runToday, days: [dw(add(today, 2)), dw(add(today, 4))], longDay: dw(add(today, 4))};
const liftToday = {...runToday, days: [dw(add(today, 2)), dw(add(today, 4))], longDay: dw(add(today, 4)), lifts: 1, liftDays: [dw(today)]};
const user = (created, extra) => ({id: "u1", name: "Casey Runner", email: "u1@t.test", terms_at: "2026-11-01T10:00:00Z", created: created + "T10:00:00.000Z", ...extra});
const me = (profile, extra) => ({user: user(today), profile, activities: [], done: [], features: {}, settings: {}, devices: [],
  strava: {available: true, connected: false}, garmin: {available: true, connected: false},
  push: {key: "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U", devices: 0}, ...extra});
const b = await chromium.launch();
async function open(j, {flag = true, src = null, url = "/"} = {}){
  const ctx = await b.newContext({viewport: {width: 390, height: 844}, hasTouch: true, deviceScaleFactor: process.env.SHOTS ? 2 : 1}), p = await ctx.newPage(), calls = [];
  p.on("pageerror", e => { console.log("FAIL page error: " + e.message); bad++; });
  await ctx.addInitScript(([flag, src, theme]) => { try { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now()));
    if (flag) localStorage.setItem("hy-onb-test", "1"); if (src) localStorage.setItem("hp-src", src); if (theme) localStorage.setItem("hy-theme", theme); } catch(e){} }, [flag, src, process.env.THEME || ""]);
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  let onb = (j.settings && j.settings.onb) || {};
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => { const q = r.request(), u = new URL(q.url()).pathname; let body = null; try { body = q.postDataJSON(); } catch(e){}
    calls.push({m: q.method(), u, body});
    if (u === "/api/onboarding"){ const s = body.step; if (["meal", "gear", "start", "first"].includes(s)) onb = {...onb, s}; if (!onb.v) onb.v = body.via || "auto";
      if ((s === "first" && body.act !== "seen") || (s === "flow" && body.act === "close")) onb.done = today; return r.fulfill({json: {onb}}); }
    if (u === "/api/food/analyze") return r.fulfill({json: {items: [{name: "Chicken rice bowl", cal: 640, protein: 42, carbs: 70, fat: 18}], note: ""}});
    if (u === "/api/food" && q.method() === "POST") return r.fulfill({json: {items: body.items.map((x, k) => ({...x, id: "f" + k, date: body.date, meal: body.meal}))}});
    return r.fulfill({json: u === "/api/me" ? j : u === "/api/founding" ? {left: 80, max: 100, members: 20} : {}}); });
  await p.goto("http://localhost:" + PORT + url);
  await p.waitForSelector("#tabbar", {timeout: 15000});
  await p.waitForFunction(() => !document.querySelector("#splash:not(.out)"), null, {timeout: 8000}).catch(() => {}); await p.waitForTimeout(900);
  return {p, ctx, calls};
}
const txt = (p, sel) => p.$eval(sel, e => e.innerText).catch(() => "");
const cur = p => p.$("#onb .onb-p:not(.gone)");
const head = async p => (await txt(p, "#onb .onb-p:not(.gone) .onb-h")).trim();
const steps = calls => calls.filter(c => c.u === "/api/onboarding").map(c => c.body.step + " " + c.body.act + (c.body.dev ? " " + c.body.dev : ""));
const tap = async (p, sel) => { await p.click("#onb .onb-p:not(.gone) " + sel); await p.waitForTimeout(520); };
async function fits(p, name){   // the main button is on a phone screen and nothing scrolls sideways
  const r = await p.evaluate(() => { const c = document.querySelector("#onb .onb-p:not(.gone) .onb-cta, #onb .onb-p:not(.gone) .onb-skip"), b = c && c.getBoundingClientRect(), pn = document.querySelector("#onb .onb-p:not(.gone)");
    return {bottom: b ? b.bottom : 9999, wide: pn ? pn.scrollWidth - pn.clientWidth : 0}; });
  t(r.bottom <= 844 && r.wide <= 1, name + ": main button on screen (bottom " + Math.round(r.bottom) + "), no sideways scroll");
}
const shot = async (p, n) => { if (process.env.SHOTS){ await p.waitForTimeout(450); await p.screenshot({path: process.env.SHOTS + "/" + n + ".png"}); } };
try {
  // 1. a new member, run today: the whole flow
  { const {p, ctx, calls} = await open(me(runToday));
    t(!!(await p.$("#onb[role=dialog][aria-modal=true]")), "a new member with a plan and no workout gets the flow (a dialog)");
    t((await p.$$("#onb .onb-dots i")).length === 4 && !!(await p.$("#onb .onb-dots i:first-child.now")), "four progress dots, the first one current");
    t(await head(p) === "Log your first meal", "screen 1: Log your first meal");
    t(/Log your first meal/.test(await txt(p, "#onb .onb-p:not(.gone) .onb-cta")) && !!(await p.$('#onb .onb-p:not(.gone) .onb-cta[data-act="onbmeal"]')), "the main button is Log your first meal");
    t((await txt(p, "#onb .onb-p:not(.gone) .onb-skip")).trim() === "Skip for now", "Skip for now under it");
    t(/Today's fuel/.test(await txt(p, "#onb .onb-card .when")) && /cal/.test(await txt(p, "#onb .onb-card .st")) && /protein/.test(await txt(p, "#onb .onb-card .st")), "today's calorie and protein target from the plan (" + (await txt(p, "#onb .onb-card .st")).replace(/\s+/g, " ") + ")");
    t(!(await p.$eval("#onb .onb-p:not(.gone)", e => e.innerHTML)).match(/#[0-9a-f]{3,6}\b|rgb\(/i), "the meal screen sets no colours of its own (the flow's red and greys only)");
    await fits(p, "meal screen"); await shot(p, "0-meal");
    await tap(p, '[data-act="onbmealskip"]');
    t(await head(p) === "Connect your gear" && !!(await p.$("#onb .onb-dots i:nth-child(2).now")), "Skip for now goes to Connect your gear, second dot current");
    const rows = await p.$$eval("#onb .onb-p:not(.gone) .onb-row b", e => e.map(x => x.textContent));
    t(JSON.stringify(rows) === JSON.stringify(["Garmin Connect", "Apple Health", "Strava", "Oura", "WHOOP"]), "Workouts: Garmin, Apple Health, Strava; Recovery: Oura, WHOOP (" + rows.join(", ") + ")");
    t(/COROS and Zwift/.test(await txt(p, "#onb .onb-p:not(.gone)")), "Strava says it covers COROS and Zwift");
    t(!!(await p.$('#onb [data-act="stvask"][data-from="onb"]')) && !!(await p.$('#onb [data-act="onbcon"][data-dev="garmin"]')), "Connect buttons for Strava and Garmin (the existing connect flows)");
    // Dec 21: Strava's Connect looks like Garmin's and opens a small sheet over the flow with Strava's own button
    await tap(p, '[data-act="stvask"]');
    t(await p.evaluate(() => { const e = document.querySelector('.stvask [data-act="onbcon"][data-dev="strava"] img'); if (!e) return false; const r = e.getBoundingClientRect(), top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return r.height === 48 && r.bottom <= innerHeight && !!top && e.closest("button").contains(top); }), "Strava's Connect opens the sheet with Strava's own 48px button, on top of the flow");
    await p.click('.stvask [data-act="close"]'); await p.waitForTimeout(500);
    t(!(await p.$(".stvask")) && await head(p) === "Connect your gear", "Not now closes the sheet and stays on Connect your gear");
    t(/Coming soon: Wahoo, Polar and Suunto/.test(await txt(p, "#onb .onb-soon")), "Wahoo, Polar and Suunto shown as coming soon");
    t((await p.$$("#onb .onb-row.off")).length === 3, "not available here (Apple Health off iPhone, Oura and WHOOP without a link) are greyed");
    await fits(p, "screen 1"); await shot(p, "1-gear");
    await p.setViewportSize({width: 390, height: 664}); await p.waitForTimeout(300);   // an iPhone with the browser bars showing
    const clip = await p.evaluate(() => { const pg = document.querySelector("#onb .onb-p:not(.gone)"), lists = [...pg.querySelectorAll(".onb-list")];
      const squashed = lists.filter(l => l.scrollHeight > l.clientHeight + 1).length, last = [...pg.querySelectorAll(".onb-row")].pop();
      last.scrollIntoView({block: "end"}); pg.scrollTop += 200;
      const r = last.getBoundingClientRect(), f = pg.querySelector(".onb-foot").getBoundingClientRect();
      return {squashed, reach: r.bottom <= f.top + 1, foot: f.bottom <= innerHeight + 1}; });
    t(clip.squashed === 0 && clip.reach && clip.foot, "screen 1 on a 664px-tall screen: no list is squashed, the last row (WHOOP) scrolls fully into view above the button, and the button stays on screen (" + JSON.stringify(clip) + ")");
    await p.evaluate(() => { document.querySelector("#onb .onb-p:not(.gone)").scrollTop = 0; }); await p.setViewportSize({width: 390, height: 844}); await p.waitForTimeout(300);
    await tap(p, '[data-act="onbskip"]');
    t(await head(p) === "When do you start?" && !!(await p.$("#onb .onb-dots i:nth-child(3).now")), "Skip for now goes to When do you start, third dot current");
    const opts = await p.$$eval("#onb .onb-p:not(.gone) .onb-opt b", e => e.map(x => x.textContent));
    t(opts[0] === "Today" && opts[1] === "Tomorrow" && (opts[2] === "Jan 1" || opts[2] === "Next Monday") && opts.length === 3, "Today, Tomorrow and Jan 1 (" + opts.join(", ") + ")");
    t(await p.$eval('#onb .onb-opt[data-v="today"]', e => e.getAttribute("aria-pressed")) === "true", "today is picked to start with");
    t(/min/.test(await txt(p, '#onb .onb-opt[data-v="today"] em')), "each option says what's first that day (" + (await txt(p, '#onb .onb-opt[data-v="today"] em')) + ")");
    await fits(p, "screen 2"); await shot(p, "2-start");
    await tap(p, '.onb-opt[data-v="tomorrow"]'); await tap(p, '[data-act="onbstartgo"]');
    const put = calls.filter(c => c.m === "PUT" && c.u === "/api/profile").pop();
    t(put && put.body.profile.startOn === add(today, 1), "Tomorrow shifts the plan: startOn = tomorrow, saved in the background");
    { const h3 = await head(p), w3 = await txt(p, "#onb .onb-card .when");
      t(h3 === "Ready, Casey." && w3 && !/^Today/.test(w3), "screen 3: Ready, Casey, first session on or after the start day, not today (" + h3 + " / " + w3 + ")"); }
    t(/Add to calendar/.test(await txt(p, "#onb .onb-p:not(.gone) .onb-cta")), "a later start: one button, Add to calendar");
    t(/Goal: /.test(await txt(p, "#onb .onb-goal")) && (await p.$$("#onb .onb-wk > div")).length === 7, "screen 3 shows the goal and a 7-day week preview");
    await p.click('#onb [data-act="onbback"]'); await p.waitForTimeout(520);
    t(await p.$eval('#onb .onb-p:not(.gone) .onb-opt[data-v="tomorrow"]', e => e.getAttribute("aria-pressed")) === "true", "Back: screen 2 shows Tomorrow picked");
    await tap(p, '.onb-opt[data-v="today"]'); await tap(p, '[data-act="onbstartgo"]');
    const put2 = calls.filter(c => c.m === "PUT" && c.u === "/api/profile").pop();
    t(put2 && !put2.body.profile.startOn, "Today shifts it back (no startOn)");
    t(/^Today( at \d+:\d\d [AP]M)?$/.test(await txt(p, "#onb .onb-card .when")) && (await txt(p, "#onb .onb-p:not(.gone) .onb-cta")).trim() === "Start", "today's run: one button, Start");
    await fits(p, "screen 3"); await shot(p, "3-first");
    await tap(p, '[data-act="onbgo"]');
    t(!(await p.$("#onb")) && !!(await p.$("#player")), "Start closes the flow and opens the phone coach");
    const ev = steps(calls);
    t(["meal seen", "meal skip", "gear seen", "gear skip", "start seen", "start tomorrow", "first seen", "start today", "first start"].every(x => ev.includes(x)), "onboarding_step events: " + ev.join(", "));
    t(ev.filter(x => x === "first seen").length === 1, "a screen seen twice is counted once");
    await ctx.close(); }
  // 1b. Log your first meal: the Food photo flow, then back to the flow with the meal shown
  { const {p, ctx, calls} = await open(me(runToday));
    const [fc] = await Promise.all([p.waitForEvent("filechooser", {timeout: 5000}).catch(() => null), p.click('#onb .onb-p:not(.gone) [data-act="onbmeal"]')]);
    await p.waitForTimeout(400);
    t(!!fc, "Log your first meal opens the photo picker (snap or choose a photo)");
    t(!!(await p.$("#onb[hidden]")) && !!(await p.$(".sheet.fadd")) && !!(await p.$('#tabbar [data-tab="food"][aria-current], #tabbar [data-tab="food"].on, #tabbar [data-tab="food"][aria-selected="true"]')) , "the flow steps aside for the Food tab's own Add food sheet");
    if (fc) await fc.setFiles(path.join(root, "icon-192.png"));
    await p.waitForSelector(".sheet.fadd .thumb img", {timeout: 5000}).catch(() => {});
    t(!!(await p.$(".sheet.fadd .thumb img")) && !!(await p.$('.sheet.fadd [data-act="fadd"]')), "the photo shows in the sheet with Add food (and a box to add words)");
    await shot(p, "0b-meal-photo");
    await p.click('.sheet.fadd [data-act="fadd"]');
    await p.waitForSelector("#onb:not([hidden]) .onb-p:not(.gone) .onb-card", {timeout: 8000}).catch(() => {}); await p.waitForTimeout(500);
    t(calls.some(c => c.u === "/api/food/analyze" && c.body.image) && calls.some(c => c.m === "POST" && c.u === "/api/food" && c.body.items[0].name === "Chicken rice bowl"), "the photo is read and the meal saved through the existing food endpoints");
    t(await head(p) === "First meal logged." && /Chicken rice bowl/.test(await txt(p, "#onb .onb-card")) && /640/.test(await txt(p, "#onb .onb-card .st")), "the flow comes back: First meal logged, with the meal and its calories (" + (await txt(p, "#onb .onb-card")).replace(/\s+/g, " ").slice(0, 120) + ")");
    t(!(await p.$(".sheet.fadd")) && !(await p.$("#onbpill")), "the sheet is closed, nothing left over");
    await fits(p, "meal logged"); await shot(p, "0c-meal-logged");
    await tap(p, '[data-act="onbmealnext"]');
    t(await head(p) === "Connect your gear", "Continue goes on to Connect your gear");
    t(["meal seen", "meal log", "meal saved", "meal next"].every(x => steps(calls).includes(x)), "meal seen, log, saved and next are counted: " + steps(calls).join(", "));
    t(!calls.some(c => /push|mail|notify/.test(c.u)), "no push, email or nudge is sent");
    await ctx.close(); }
  // 1c. the Food sheet closed without a meal: back to the meal screen
  { const {p, ctx, calls} = await open(me(runToday));
    await Promise.all([p.waitForEvent("filechooser", {timeout: 5000}).catch(() => null), p.click('#onb .onb-p:not(.gone) [data-act="onbmeal"]')]);
    await p.waitForTimeout(400);
    await p.click('.sheet.fadd [data-act="close"]'); await p.waitForTimeout(500);
    t(!(await p.$("#onb[hidden]")) && await head(p) === "Log your first meal" && !(await p.$(".sheet.fadd")), "closing the sheet brings back the meal screen, Skip for now still there");
    t(!steps(calls).includes("meal saved"), "nothing counted as saved");
    await ctx.close(); }
  // 2. lift day: Mark done, then Day 1 done
  { const {p, ctx, calls} = await open(me(liftToday));
    await tap(p, '[data-act="onbmealskip"]'); await tap(p, '[data-act="onbskip"]'); await tap(p, '.onb-opt[data-v="today"]'); await tap(p, '[data-act="onbstartgo"]');
    t((await txt(p, "#onb .onb-p:not(.gone) .onb-cta")).trim() === "Mark done", "a lift today: one button, Mark done");
    await tap(p, '[data-act="onbgo"]');
    t(calls.some(c => c.m === "PUT" && c.u === "/api/done" && c.body.done === true && c.body.key === today + "-0"), "Mark done checks today's session off");
    t(await head(p) === "Day 1 done." && /:/.test(await txt(p, "#onb .onb-next b")), "Day 1 done, with what's next (" + (await txt(p, "#onb .onb-next b")) + ")");
    await fits(p, "Day 1 done"); await shot(p, "4-day1");
    await tap(p, '[data-act="onbd1"]');
    t(!(await p.$("#onb")) && !!(await p.$(".dhero .hdone")), "See Today: Today shows the session done");
    t(steps(calls).includes("first done") && steps(calls).includes("day1 seen") && steps(calls).includes("day1 next"), "first done, day1 seen and day1 next are counted");
    await ctx.close(); }
  // 3. rest day today: the first workout moves up
  { const {p, ctx, calls} = await open(me(restToday));
    await tap(p, '[data-act="onbmealskip"]'); await tap(p, '[data-act="onbskip"]'); await tap(p, '.onb-opt[data-v="today"]'); await tap(p, '[data-act="onbstartgo"]');
    t(/^Today, moved up from /.test(await txt(p, "#onb .onb-card .when")), "rest day today: screen 3 offers the next workout today (" + (await txt(p, "#onb .onb-card .when")) + ")");
    t(!!(await p.$(".onb-wk .d1")), "the week preview marks today as Day 1");
    await tap(p, '[data-act="onbgo"]');
    t(calls.some(c => c.m === "PUT" && c.u === "/api/profile" && c.body.profile.swaps && c.body.profile.swaps.length === 1), "the workout is moved to today (the Do it today swap)");
    await ctx.close(); }
  // 4. resume where they stopped
  { const {p, ctx, calls} = await open(me(runToday, {settings: {onb: {s: "start", v: "auto"}}}));
    t(await head(p) === "When do you start?", "left on screen 2: opens on screen 2");
    t(steps(calls).includes("flow resume"), "the resume is counted");
    await ctx.close(); }
  // 5. finished: never again
  { const {p, ctx} = await open(me(runToday, {settings: {onb: {s: "first", done: today}}}));
    t(!(await p.$("#onb")), "a finished flow never opens on its own");
    await ctx.close(); }
  // 6. an existing member who has trained: only from Settings
  { const {p, ctx, calls} = await open(me(runToday, {user: user(add(today, -60)), done: [add(today, -1) + "-0"]}));
    t(!(await p.$("#onb")), "an existing member who has trained doesn't get it on their own");
    await p.click('[data-act="profile"]'); await p.click('.pfs [data-act="menu"]'); await p.waitForTimeout(600);
    t(/Setup guide/.test(await p.$$eval(".scards", e => e.map(x => x.innerText).join(" "))), "Settings has Setup guide");
    await p.click('[data-act="onbopen"]'); await p.waitForTimeout(500);
    t(await head(p) === "Log your first meal" && steps(calls).includes("flow open"), "Setup guide opens it on screen 1, the first meal (counted as opened from Settings)");
    await tap(p, '[data-act="onbmealskip"]');
    t(calls.filter(c => c.u === "/api/onboarding").every(c => c.body.via === "settings"), "its steps are tagged settings");
    await tap(p, '[data-act="onbskip"]');
    t(/under way/.test(await head(p)), "a member who has trained can't restart their plan here: Your plan is under way");
    await p.click('#onb [data-act="onbx"]'); await p.waitForTimeout(450);
    t(!(await p.$("#onb")) && !!(await p.$(".tdy")) && steps(calls).includes("flow close"), "the X closes it to Today (counted)");
    await ctx.close(); }
  // 7. ?src=meta_day1 sign-ups land on screen 3
  { const {p, ctx, calls} = await open(me(runToday), {src: "meta_day1"});
    t(/^Ready, /.test(await head(p)) && !!(await p.$("#onb .onb-dots i:nth-child(4).now")), "meta_day1: opens straight on the first-workout screen (unchanged)");
    t(calls.filter(c => c.u === "/api/onboarding").every(c => c.body.via === "meta_day1"), "its steps are tagged meta_day1");
    await shot(p, "5-meta-day1");
    await ctx.close(); }
  // 8. back from connecting Strava
  { const {p, ctx, calls} = await open(me(runToday, {settings: {onb: {s: "gear", v: "auto"}}, strava: {available: true, connected: true, name: "Casey"}}), {url: "/?strava=connected#today"});
    t(await head(p) === "Connect your gear" && /Connected/.test(await txt(p, "#onb .onb-row:nth-child(3)")), "back from Strava: screen 1 with Strava marked Connected");
    t(steps(calls).filter(x => x === "gear connected strava").length === 1, "the connection is counted once");
    t((await txt(p, "#onb .onb-p:not(.gone) .onb-cta")).trim() === "Continue", "with something connected the button reads Continue");
    await shot(p, "1b-gear-connected");
    await ctx.close(); }
  // 9. first check-off on Today, flow already finished: Day 1 done shows
  { const {p, ctx} = await open(me(runToday, {settings: {onb: {s: "first", done: today}}}));
    await p.click(".dhero .hcheck"); await p.waitForTimeout(600);
    t(await head(p) === "Day 1 done.", "the first I did it on Today shows Day 1 done");
    await ctx.close(); }
  // 10. automated browsers without the test flag: nothing changes for other tests
  { const {p, ctx} = await open(me(runToday), {flag: false});
    t(!(await p.$("#onb")), "no flow for automated browsers without the test flag");
    await ctx.close(); }
} catch(e){ console.log("FAIL crashed: " + e.message); bad++; }
await b.close(); srv.close();
console.log(bad ? bad + " failed" : "all onboarding checks pass");
process.exit(bad ? 1 : 0);
