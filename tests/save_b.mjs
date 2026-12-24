// Run complete screen (Save run B, Dec 21, 2026, Build 11). Mocks the API in the browser with test members only (no live data):
// a synced workout opens the full-screen "Run complete" screen. Checks the run version (with and without laps, heart rate, a plan
// session that day and food), the strength version from logged sets, that each deeper card hides when its data is missing, that a
// record card shows only for a real record, that Save sends and closes, and the layout at 320, 393 and 430 wide, dark and light,
// and with very large text: nothing runs off the side, Share and Save sit fully on screen.
// Run: node tests/save_b.mjs   (serves this folder itself). SHOTS=<dir> also saves phone screenshots (393x852 @2x).
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(8141);
let bad = 0; const t = (ok, name, extra) => { console.log((ok ? "ok   " : "FAIL ") + name + (ok || !extra ? "" : "\n     " + extra)); if (!ok) bad++; };
const enc = pts => { let out = "", pl = 0, pg = 0; const e = v => { v = v < 0 ? ~(v << 1) : v << 1; let s = ""; while (v >= 0x20){ s += String.fromCharCode((0x20 | (v & 0x1f)) + 63); v >>= 5; } return s + String.fromCharCode(v + 63); };
  for (const [a, b] of pts){ const la = Math.round(a * 1e5), lg = Math.round(b * 1e5); out += e(la - pl) + e(lg - pg); pl = la; pg = lg; } return out; };
const day = n => { const d = new Date(Date.now() + n * 864e5); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const mon = (() => { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7) - 14); return day(Math.round((d - Date.now()) / 864e5)); })();
const route = Array.from({length: 60}, (_, i) => [27.63 + Math.sin(i / 9) * .01, -80.39 + i * .0006]);
const dowToday = (new Date().getDay() + 6) % 7;   // the app's days: 0 = Monday
const profile = (days) => ({name: "T", goal: "half", start: mon, raceDate: day(70), goalSec: 6240, weekly: 20, longest: 8, prDist: "10k", prSec: 2910, weight: 178, goalWeight: 172, lifts: 2, liftExp: "Some", days, longDay: 6});
// NOT_TODAY also leaves out yesterday and the day before: the self-adjusting week (#759) moves a run missed there onto today
const ALL = [0, 1, 2, 3, 4, 5, 6], NOT_TODAY = ALL.filter(d => d !== dowToday && d !== (dowToday + 6) % 7 && d !== (dowToday + 5) % 7);
const laps = [8.3, 8.2, 8.13, 8.0, 7.77, 7.9].map((m, i) => [1609.34, m * 60, 146 + i * 3]);
const lapsNoHr = laps.map(l => [l[0], l[1]]);
const runToday = x => ({id: "r-today", source: "strava", date: day(0), start_local: day(0) + "T07:05:00", type: "run", name: "Morning Run", mi: 6.2, minutes: 50.5, avg_hr: 152, max_hr: 176, elev_ft: 120, cal: 640, poly: enc(route), laps: JSON.stringify(laps), ...x});
// earlier runs (all shorter, so today's 6.2 mi is the longest; one same-distance run for Compare, one at the same heart rate 4 weeks ago)
const history = [
  {id: "h1", source: "garmin", date: day(-3), start_local: day(-3) + "T07:00:00", type: "run", name: "Easy", mi: 6.0, minutes: 52, avg_hr: 148, poly: enc(route)},
  {id: "h2", source: "garmin", date: day(-6), start_local: day(-6) + "T07:00:00", type: "run", name: "Easy", mi: 4, minutes: 35, avg_hr: 145},
  {id: "h3", source: "garmin", date: day(-9), start_local: day(-9) + "T07:00:00", type: "run", name: "Easy", mi: 5, minutes: 44, avg_hr: 146},
  {id: "h4", source: "garmin", date: day(-26), start_local: day(-26) + "T07:00:00", type: "run", name: "Steady", mi: 5, minutes: 43, avg_hr: 151},
];
const liftToday = {id: "l-today", source: "garmin", date: day(0), start_local: day(0) + "T17:30:00", type: "lift", name: "Strength", minutes: 55, avg_hr: 118, cal: 310};
const lifts = [
  {date: day(0), ex: "Back squat", weight: 235, reps: 5, sets: 3, hit: 1}, {date: day(0), ex: "Bench press", weight: 165, reps: 6, sets: 3, hit: 0}, {date: day(0), ex: "Pull-up", weight: 0, reps: 8, sets: 3, hit: 1},
  ...[-2, -5, -8, -12, -15, -19, -22].flatMap(n => [{date: day(n), ex: "Back squat", weight: 215, reps: 5, sets: 3, hit: 1}, {date: day(n), ex: "Bench press", weight: 165, reps: 6, sets: 3, hit: 1}])];
const food = [{id: "f1", date: day(0), meal: "Breakfast", name: "Oats and banana", cal: 520, protein: 18, carbs: 92, fat: 9}, {id: "f2", date: day(0), meal: "Lunch", name: "Chicken rice bowl", cal: 690, protein: 48, carbs: 80, fat: 16}];
const b = await chromium.launch();
let sent = null;
async function open(opt){
  const ctx = await b.newContext({viewport: {width: opt.w || 393, height: opt.h || 852}, deviceScaleFactor: opt.dpr || 1, colorScheme: "dark"}), p = await ctx.newPage(), errs = [];
  p.on("pageerror", e => errs.push(e.message));
  await p.route(/fonts\.googleapis|fonts\.gstatic|open-meteo/, r => r.abort());
  const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
  await p.route(/tile\.openstreetmap/, r => r.fulfill({body: PNG, contentType: "image/png"}));
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, async r => {
    const u = new URL(r.request().url()), m = r.request().method();
    if (u.pathname === "/api/me") return r.fulfill({json: {user: {id: "u1", name: "Tess", email: "t@t.test", terms_at: "2026-11-01T00:00:00Z"}, profile: profile(opt.days || ALL), activities: opt.acts, lifts: opt.lifts || [], food: opt.food || [],
      checkins: opt.checkins || [], settings: {hr_max: opt.hrmax || null, tz: "America/New_York"}, gear: opt.gear || [], features: {rename: true}, strava: {available: true, connected: true, name: "Tess"}}});
    if (m === "PUT" && /\/api\/activity\/.+\/details/.test(u.pathname)){ sent = JSON.parse(r.request().postData()); return r.fulfill({json: {ok: true, activity: sent}}); }
    if (m === "PUT" && /\/api\/activity\/.+\/name/.test(u.pathname)){ const n = JSON.parse(r.request().postData()).name; return r.fulfill({json: {name: n}}); }
    return r.fulfill({json: {}});
  });
  await ctx.addInitScript(([th, big]) => { try { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-ftour", "1"); if (th) localStorage.setItem("hy-theme", th); } catch(e){}
    if (big) document.addEventListener("DOMContentLoaded", () => { document.documentElement.style.fontSize = big; }); }, [opt.theme || null, opt.big || null]);
  await p.goto("http://localhost:8141/index.html");
  await p.waitForSelector(".back.apl .sheet.svb", {timeout: 12000}).catch(() => {});
  await p.waitForFunction(() => !document.getAnimations().some(x => x.playState === "running" && !(x.effect && x.effect.target && x.effect.target.closest && x.effect.target.closest(".svb-conf,.leaflet-container"))), null, {timeout: 4000}).catch(() => {});
  await p.waitForTimeout(300);
  return {p, ctx, errs};
}
const has = (p, s) => p.$(".svb " + s).then(x => !!x);
const txt = (p, s) => p.$eval(".svb " + s, e => e.textContent).catch(() => "");

// 1. a run with laps, heart rate, zones, an earlier same-distance run, a run at the same HR 4 weeks ago, food and readiness
{ const {p, ctx, errs} = await open({acts: [runToday(), ...history], food, hrmax: 190, checkins: [{date: day(0), sleep_h: 7.5, sleep_q: 4, soreness: 2, energy: 4, stress: 2}]});
  t(await has(p, ".svb-k") && /run complete/i.test(await txt(p, ".svb-k")), "a synced run opens the full-screen Run complete screen");
  const box = await p.$eval(".sheet.svb", e => { const r = e.getBoundingClientRect(); return {t: r.top, b: r.bottom, h: innerHeight}; });
  t(box.t <= 1 && Math.abs(box.b - box.h) <= 1, "it fills the screen", JSON.stringify(box));
  t(await p.getAttribute(".sheet.svb", "role") === "dialog" && !!(await p.getAttribute(".sheet.svb", "aria-labelledby")), "it is a labelled dialog for VoiceOver");
  t(/Strava/.test(await txt(p, ".svb-when")) && /Today/.test(await txt(p, ".svb-when")), "the top shows when and where it came from");
  t(/6\.2/.test(await txt(p, ".svb-big")), "the big number is the distance");
  const grid = await txt(p, ".svb-grid");
  t(/Time/.test(grid) && /Pace/.test(grid) && /Avg HR/.test(grid) && /Max HR/.test(grid) && /Climb/.test(grid) && /Calories/.test(grid), "the stat grid has time, pace, avg and max HR, climb and calories");
  t(await has(p, ".svb-map"), "the route is drawn");
  t(await has(p, ".svb-rec") && /Longest run/.test(await txt(p, ".svb-rec")), "a real record (longest run of 4) gets the record card");
  t(JSON.stringify(await p.$$eval(".svb-tiles:not(.svb-more) .svb-t", x => x.map(e => e.dataset.act))) === JSON.stringify(["aplshare", "svbren", "svbnote", "svbmore"]), "four action tiles: Share card, Rename, Notes, More (no Photos: Mileset has no photo-on-workout yet)");
  t(!(await p.$("#svb-more")), "the other actions wait behind More");
  await p.click('.svb-tiles [data-act="svbmore"]'); await p.waitForSelector("#svb-more");
  for (const [act, name] of [["svbshoe", "Shoes"], ["svbcmp", "Compare"], ["aplopen", "Full run"]])
    t(await p.$('#svb-more [data-act="' + act + '"]').then(x => !!x), "behind More: " + name);
  t(await p.getAttribute('[data-act="svbmore"]', "aria-expanded") === "true", "More says it is open to VoiceOver");
  t(!(await p.$(".svb-conf")) && !/confetti/i.test(await p.content()), "no confetti");
  t(/Personal record/.test(await txt(p, ".svb-rec")), "the record shows as a quiet Personal record card");
  const caps = await p.$$eval(".svb *", xs => xs.filter(e => e.childElementCount === 0 && getComputedStyle(e).textTransform === "uppercase" && e.textContent.trim()).map(e => e.textContent.trim()).slice(0, 5));
  t(!caps.length, "sentence case: no all-caps labels", JSON.stringify(caps));
  t(await has(p, ".svb-spl") && (await p.$$eval(".svb-spl .svb-chip.g", x => x.length)) === 1 && /Fastest/.test(await txt(p, ".svb-spl .svb-chip.g")), "splits with HR; only the fastest split has the green chip");
  t(/Z[1-5]/.test(await txt(p, ".svb-zon")), "heart rate zones from the splits and the member's zones");
  t(await has(p, ".svb-aer") && /4 weeks ago/.test(await txt(p, ".svb-aer")), "aerobic efficiency against a run at the same heart rate 4 weeks ago");
  const did = await txt(p, ".svb-did");
  t(/Readiness/.test(did) && /Week's training/.test(did), "what it did to you: readiness and the week's training");
  t(await has(p, ".svb-fue") && /1,210/.test(await txt(p, ".svb-fue")), "fuel from the food log (1,210 cal)");
  t(await has(p, "#svb-cmp") && /This one/.test(await txt(p, "#svb-cmp")), "compare with earlier runs like it");
  // plan vs done shows exactly when today's planned session counts this run and has a distance
  const planLine = await has(p, ".apl-plan"), pvd = await has(p, ".svb-pvd");
  t(!pvd || planLine, "plan vs done shows only for a run that counts for a planned session (plan line " + planLine + ", card " + pvd + ")");
  // every new control is labelled and big enough to tap
  const small = await p.$$eval(".svb button, .svb select, .svb input", xs => xs.filter(e => e.offsetParent).map(e => { const r = e.getBoundingClientRect(); return {c: e.className, d: e.dataset.act || e.id, w: Math.round(r.width), h: Math.round(r.height), l: !!(e.getAttribute("aria-label") || e.textContent.trim())}; })
    .filter(x => !x.l || ((/svb/.test(x.c) || /aplsave|aplshare/.test(x.d)) && (x.w < 44 || x.h < 44))));
  t(!small.length, "new controls have a label and a 44pt tap target", JSON.stringify(small));
  await p.click('.svb-tiles [data-act="svbnote"]'); await p.waitForTimeout(300);
  t(await p.evaluate(() => document.querySelector(".svb .apl-more").open && document.activeElement && document.activeElement.id === "apl-n"), "the Notes tile opens the private notes");
  await p.click('.svb-tiles [data-act="svbren"]'); await p.waitForTimeout(200);
  t(await p.evaluate(() => document.activeElement && document.activeElement.id === "apl-q"), "the Rename tile puts the cursor in the name");
  // effort tick, then Save sends and closes
  await p.click('.svb [data-act="aplrpe"][data-n="6"]'); sent = null;
  await p.click('.svb-foot [data-act="aplsave"]');
  await p.waitForFunction(() => !document.querySelector(".back.apl"), null, {timeout: 5000}).catch(() => {});
  t(!(await p.$(".back.apl")) && sent && sent.rpe === 6, "Save sends the effort and closes the screen", JSON.stringify(sent));
  t(!errs.length, "no page errors", errs.join(" | "));
  await ctx.close(); }

// 2. a run without laps or heart rate, no plan session that day, no food, no other runs: the deeper cards hide, no record
{ const {p, ctx, errs} = await open({acts: [runToday({laps: null, avg_hr: null, max_hr: null, poly: null})], days: NOT_TODAY, hrmax: 190});
  t(await has(p, ".svb-big"), "a bare run still shows its big number");
  t(await p.$eval(".svb-foot", e => Math.abs(e.getBoundingClientRect().bottom - innerHeight) <= 1), "with little to show, Share and Save still sit at the bottom of the screen");
  await p.click('.svb-tiles [data-act="svbmore"]'); await p.waitForSelector("#svb-more");
  for (const [s, n] of [[".svb-spl", "splits"], [".svb-zon", "zones"], [".svb-aer", "aerobic efficiency"], [".svb-fue", "fuel"], ["#svb-cmp", "compare"], [".svb-rec", "record"], [".svb-pvd", "plan vs done"], [".svb-map", "route"], [".apl-plan", "plan line"], ['[data-act="svbcmp"]', "Compare tile"]])
    t(!(await has(p, s)), "no data, no " + n + " card");
  const grid = await txt(p, ".svb-grid");
  t(!/HR/.test(grid), "no heart rate in the grid when the run has none");
  t(!errs.length, "no page errors", errs.join(" | "));
  await ctx.close(); }

// 3. laps without heart rate, and no zones set: splits show without an HR column, zones hide
{ const {p, ctx, errs} = await open({acts: [runToday({laps: JSON.stringify(lapsNoHr)}), ...history]});
  t(await has(p, ".svb-spl") && !/HR/.test(await txt(p, ".svb-spl .svb-th")), "splits without heart rate have no HR column");
  t(!(await has(p, ".svb-zon")), "no zones without the member's heart rate zones");
  t(!errs.length, "no page errors", errs.join(" | "));
  await ctx.close(); }

// 4. strength from lift_logs: volume, sets, PRs, volume vs last 6 sessions, next run line
{ const {p, ctx, errs} = await open({acts: [liftToday, ...history], lifts});
  t(/strength complete/i.test(await txt(p, ".svb-k")), "a strength session says Strength complete");
  t(/lifted/.test(await txt(p, ".svb-big")) && /6,495/.test(await txt(p, ".svb-big")), "the big number is the volume lifted (6,495 lb)", await txt(p, ".svb-big"));
  const grid = await txt(p, ".svb-grid");
  t(/Sets/.test(grid) && /Avg HR/.test(grid), "sets and avg HR in the grid");
  t(/Back squat/.test(await txt(p, ".svb-sets")) && /PR/.test(await txt(p, ".svb-sets")), "sets list with the squat PR");
  t(await has(p, ".svb-rec") && /Heaviest Back squat/.test(await txt(p, ".svb-rec")), "the record card names the lift PR");
  t(/last 6 sessions/.test(await txt(p, ".svb-vol")), "volume vs the last 6 sessions");
  t(!(await has(p, ".svb-spl")) && !(await has(p, ".svb-aer")), "run-only cards don't show on strength");
  await p.click('.svb-tiles [data-act="svbmore"]'); await p.waitForSelector("#svb-more");
  t(!(await has(p, '[data-act="svbshoe"]')) && await has(p, '#svb-more [data-act="aplopen"]'), "no Shoes action on a strength session; Full session sits behind More");
  t(!errs.length, "no page errors", errs.join(" | "));
  await ctx.close(); }

// 5. strength with no sets logged: no volume, no sets card, no record; the big number is the time
{ const {p, ctx} = await open({acts: [liftToday]});
  t(!(await has(p, ".svb-sets")) && !(await has(p, ".svb-vol")) && !(await has(p, ".svb-rec")), "no logged sets: the strength cards hide");
  t(/55m/.test(await txt(p, ".svb-big")), "the big number falls back to the time");
  await ctx.close(); }

// 6. layout: 320, 393 and 430 wide, dark and light, and very large text
for (const [w, h] of [[320, 568], [393, 852], [430, 932]]) for (const theme of ["dark", "light"]) for (const big of [null, "28px"]){
  const {p, ctx} = await open({acts: [runToday(), ...history], food, hrmax: 190, w, h, theme, big});
  const L = await p.evaluate(() => {
    const sh = document.querySelector(".sheet.svb"); if (!sh) return {none: true};
    const W = innerWidth, wide = [...sh.querySelectorAll("*")].filter(e => { const r = e.getBoundingClientRect(); return r.width && (r.right > W + 1 || r.left < -1) && !e.closest(".leaflet-container,.svb-conf"); }).map(e => e.className || e.tagName).slice(0, 5);
    const over = sh.scrollWidth > sh.clientWidth + 1;
    const foot = document.querySelector(".svb-foot").getBoundingClientRect(), btns = [...document.querySelectorAll(".svb-foot .btn")].map(e => e.getBoundingClientRect());
    const clipped = [...sh.querySelectorAll(".svb-big b,.svb-grid b,.svb-t span,.svb-tr span,.svb-kv em,.svb-h")].filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.textContent.slice(0, 20));
    const tb = document.querySelector(".tabbar"), ab = document.querySelector(".askbar"), z = e => e ? +getComputedStyle(e).zIndex || 0 : 0, zs = +getComputedStyle(sh.parentElement).zIndex;
    return {wide, over, footIn: foot.bottom <= innerHeight + .5 && btns.every(r => r.bottom <= innerHeight + .5 && r.top >= 0 && r.height >= 44), clipped, onTop: zs > z(tb) && zs > z(ab)};
  });
  const tag = w + " wide, " + theme + (big ? ", large text" : "");
  t(!L.none && !L.over && !L.wide.length && !L.clipped.length, "no overflow or clipped text at " + tag, JSON.stringify(L));
  t(L.footIn && L.onTop, "Share and Save fully on screen, nothing under the coach bar or tab bar at " + tag, JSON.stringify(L));
  await ctx.close();
}

// 7. screenshots for the PR (393x852 @2x): run and strength, dark and light
if (process.env.SHOTS){
  fs.mkdirSync(process.env.SHOTS, {recursive: true});
  for (const theme of ["dark", "light"]){
    for (const [k, o] of [["run", {acts: [runToday(), ...history], food, hrmax: 190, checkins: [{date: day(0), sleep_h: 7.5, sleep_q: 4, soreness: 2, energy: 4, stress: 2}]}], ["strength", {acts: [liftToday, ...history], lifts}]]){
      const {p, ctx} = await open({...o, theme, dpr: 2}); await p.waitForTimeout(1600);
      await p.screenshot({path: path.join(process.env.SHOTS, k + "-" + theme + ".png")});
      await p.$eval(".sheet.svb", e => { e.scrollTop = e.scrollHeight * .42; }); await p.waitForTimeout(300);
      await p.screenshot({path: path.join(process.env.SHOTS, k + "-" + theme + "-cards.png")});
      await ctx.close();
    }
  }
  console.log("screenshots in " + process.env.SHOTS);
}
await b.close(); srv.close(); process.exit(bad ? 1 : 0);
