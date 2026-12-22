// Progress version A (Dec 22, Build 11): Recovery | Progress. A fake member and a fixed day (Thursday Dec 10, 2026, 9am ET),
// a mocked API, no network.
//   1 Recovery for a Garmin member: the readiness ring and chip, what's driving it (HRV up is good, resting HR down is good),
//     Body Battery and Stress, HRV / sleep / resting HR charts (a short night gets an alert chip), muscle freshness, the
//     not-saved-yet note; the chart sheet with 7D to 90D and low / high / average
//   2 chips follow direction: resting HR above normal is a warning, HRV below normal too
//   3 an Oura member gets no Garmin tiles; a WHOOP member gets WHOOP recovery
//   4 no watch: an empty ring, "See your recovery", Connect a watch
//   5 Progress: the status word, the fitness ring and chips, Load / Plan done / Streak (the load word matches Recovery's),
//     fitness and fatigue, the race prediction, weekly volume, easy vs hard, strength with e1RM (Epley), records
//   6 no workouts: "Your progress starts with your first workout."
//   7 the segment is remembered: Recovery stays picked when the tab bar opens Progress again
//   8 nothing reads NaN, undefined or "--"; layout at 320, 393 and 430, dark and light, both segments
// Run: node tests/progress_a.mjs   (CHROME=<path> for another Chrome; SHOTS=<dir> for pictures)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
import {fileURLToPath} from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, "..");
const SHOTS = process.env.SHOTS || "";
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json", ".woff2": "font/woff2"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  const f = path.join(root, p); if (!f.startsWith(root)){ r.writeHead(404); r.end(); return; }
  fs.readFile(f, (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); });
await new Promise(r => srv.listen(0, "127.0.0.1", r)); const ORIGIN = "http://127.0.0.1:" + srv.address().port;
const FONT_CSS = fs.readFileSync(path.join(root, "ios", "fonts", "fonts.css"), "utf8").replace(/url\(fonts\//g, "url(" + ORIGIN + "/ios/fonts/");

const NOW = "2026-12-10T14:00:00Z", today = "2026-12-10";
const add = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const USER = {id: "u1", name: "Alex Runner", email: "fit@example.com", terms_at: "2026-11-01T10:00:00Z", created: add(today, -60)};
const HALF = {name: "Alex", goal: "half", raceDate: add(today, 84), goalSec: 6300, weekly: 28, longest: 9, prDist: "10k", prSec: 2880, days: [0, 1, 3, 5, 6], longDay: 6,
  lifts: 2, liftDays: [1, 4], liftExp: "Some", ownWeek: 1, weight: 168, heightIn: 69, age: 31, sex: "f", start: add(today, -17), built: add(today, -17), pv: 3, peak: 40};
// 8 weeks of runs (easy ones at 9:00/mi, a faster one each week) and a lift each week
const ACTS = []; let n = 0;
for (let w = 0; w < 8; w++) for (const [o, mi, pace] of [[0, 5, 9.6], [2, 6, 7.2], [5, 9, 9.8]]){ const d = add(today, -56 + w * 7 + o); if (d > today) continue; ACTS.push({id: "r" + (++n), source: "garmin", date: d, type: "run", name: "Run", mi, minutes: Math.round(mi * pace), avg_hr: null}); }
for (let w = 0; w < 8; w++){ const d = add(today, -55 + w * 7); if (d <= today) ACTS.push({id: "l" + (++n), source: "garmin", date: d, type: "lift", name: "Strength", mi: 0, minutes: 45}); }
const LIFTS = []; for (let w = 0; w < 6; w++){ const d = add(today, -40 + w * 7); LIFTS.push({date: d, ex: "Back squat", weight: 100 + w * 5, reps: 8, sets: 3}, {date: d, ex: "Bench press", weight: 80 + w * 2.5, reps: 6, sets: 3}); }
LIFTS.push({date: add(today, -1), ex: "Back squat", weight: 125, reps: 8, sets: 4});
const health = (src, o = {}) => Array.from({length: 15}, (_, i) => { const d = add(today, i - 14), last = i === 14;
  return {date: d, source: src, sleep_h: d === add(today, -2) ? 6.4 : 7.4, sleep_score: last ? 84 : 78, hrv: last ? (o.hrv || 62) : 54 + (i % 3), rhr: last ? (o.rhr || 51) : 53 + (i % 2), steps: 8000, active_cal: 400,
    bb: src === "garmin" ? 72 : null, stress: src === "garmin" ? 28 : null, recovery: src === "whoop" ? 71 : null}; });
const me = (o = {}) => ({user: USER, profile: o.profile || HALF, activities: o.acts || ACTS, done: [], features: {}, strava: {available: true, connected: false},
  garmin: {available: true, connected: o.src === "garmin"}, push: {key: "x", devices: 0}, settings: {tz: "America/New_York", run_time: "07:00"},
  health: o.src ? health(o.src, o) : [], lifts: o.lifts || LIFTS, checkins: []});

let fails = 0; const t = (ok, name, info) => { console.log((ok ? "ok   " : "FAIL ") + name + (ok || info == null ? "" : " :: " + String(info).slice(0, 400))); if (!ok) fails++; };
const b = await chromium.launch(process.env.CHROME ? {executablePath: process.env.CHROME} : {});
async function open(o = {}){
  const ctx = await b.newContext({viewport: {width: o.w || 393, height: o.h || 852}, isMobile: true, hasTouch: true, deviceScaleFactor: SHOTS ? 2 : 1, timezoneId: "America/New_York", locale: "en-US"});
  await ctx.clock.setFixedTime(new Date(NOW));
  await ctx.addInitScript(([th, seg]) => { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now()));
    localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-theme", th); if (seg) localStorage.setItem("hy-progseg", seg);
    window.Capacitor = {isNativePlatform: () => true, getPlatform: () => "ios", Plugins: {}}; }, [o.theme || "dark", o.seg || ""]);
  const p = await ctx.newPage(), errs = [];
  p.on("pageerror", e => errs.push(e.message));
  await p.route(/fonts\.googleapis\.com/, r => r.fulfill({contentType: "text/css", body: FONT_CSS}));
  await p.route(/fonts\.gstatic|tile\.openstreetmap|open-meteo|posthog|connect\.facebook\.net|googletagmanager/, r => r.abort());
  const body = me(o);
  await p.route(/workers\.dev|api\.milesetapp\.com|api\.hybrdrunning\.com/, r => { const u = new URL(r.request().url()); if (u.pathname === "/api/me") return r.fulfill({json: body}); return r.fulfill({json: {ok: true}}); });
  await p.goto(ORIGIN + "/"); await p.waitForTimeout(1300);
  await p.evaluate(() => { document.querySelectorAll(".back").forEach(x => x.remove()); document.querySelector('#tabbar [data-tab="training"]').click(); });
  await p.waitForTimeout(600);
  return {ctx, p, errs};
}
const txt = (p, s) => p.evaluate(s => { const e = s === ".view" ? [...document.querySelectorAll(".view")].filter(v => v.offsetParent).sort((a, b) => b.innerText.length - a.innerText.length)[0] : [...document.querySelectorAll(s)].find(v => v.offsetParent) || document.querySelector(s); return e ? e.innerText.replace(/\s+/g, " ").trim() : null; }, s);
const seg = async (p, k) => { await p.click('.pa-seg [data-tab2="' + k + '"]'); await p.waitForTimeout(500); };
const shot = async (p, name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, {recursive: true}); await p.screenshot({path: path.join(SHOTS, name + ".png"), fullPage: true}); };
const drv = p => p.evaluate(() => [...document.querySelectorAll(".pa-drs .pa-dr:not(.pa-fr)")].map(r => { const c = r.querySelector(".pa-chip"); return {t: r.innerText.replace(/\s+/g, " "), k: c ? c.className.replace("pa-chip ", "") : "", bar: r.querySelector(".pa-tb u").className}; }));
const chips = p => p.evaluate(() => [...document.querySelectorAll(".view .pa-chip")].map(e => [e.textContent, e.className]));
const junk = p => p.evaluate(() => { const v = [...document.querySelectorAll(".view")].filter(v => v.offsetParent).sort((a, b) => b.innerText.length - a.innerText.length)[0], s = v ? v.innerText : ""; return (s.match(/NaN|undefined|Infinity|null\b|--/g) || []).join(","); });

// 1 Recovery, Garmin
{ const {ctx, p, errs} = await open({src: "garmin"});
  t(await txt(p, ".pa-h") === "Progress" && (await p.$$(".pa-seg [role=tab]")).length === 2, "large title Progress and a two-part Recovery | Progress control");
  t(/Progress/.test(await txt(p, '.pa-seg [aria-selected="true"]')), "Progress is picked first");
  await seg(p, "recovery");
  const sel = await p.evaluate(() => { const e = document.querySelector('.pa-seg [aria-selected="true"]'); return [e.textContent, getComputedStyle(e).backgroundColor, getComputedStyle(e).color]; });
  t(sel[0] === "Recovery" && /168, 31, 35/.test(sel[1]) && /255, 255, 255/.test(sel[2]), "Recovery picked: red with white text", sel.join(" | "));
  const ring = await p.evaluate(() => ({n: document.querySelector(".pa-rec .pa-rc b").textContent, w: document.querySelector(".pa-rec .pa-ring").getBoundingClientRect().width, sw: getComputedStyle(document.querySelector(".pa-rec .pa-rf")).strokeWidth, fs: getComputedStyle(document.querySelector(".pa-rec .pa-rc b")).fontSize}));
  t(/^\d+$/.test(ring.n) && Math.round(ring.w) === 170 && ring.sw === "14px" && ring.fs === "56px", "readiness ring: 170px, 14px stroke, score at 56px", JSON.stringify(ring));
  const rec = await txt(p, ".pa-rec");
  t(/✓ Ready to train|! Go easier today|✕ Recovery day/.test(rec) && /Thursday, Dec 10 · Garmin/.test(rec), "a chip with a symbol and the source line", rec);
  t(/HRV is above your normal/.test(rec) && /stays as planned|eased a little|easy or rest|rest day/.test(rec), "one plain sentence that names today's plan", rec);
  const dr = await txt(p, ".pa-drs");
  t(/HRV 62 ms ▲ \d+ above/.test(dr), "HRV above normal: ▲ n above", dr);
  t(/Resting HR 51 bpm ▼ \d, better/.test(dr), "resting HR below normal: ▼ n, better", dr);
  t(/Sleep 7h 24m Score 84/.test(dr) && /Recent load \d+/.test(dr), "sleep with its score, recent load", dr);
  const D = await drv(p);
  t(D.filter(x => x.k).length === 1 && D[0].k === "k-good" && D[0].bar === "c-good" && D.slice(1).every(x => !x.k && x.bar === "c-low"), "one chip on the card (HRV, green); the other rows are plain with grey bars", JSON.stringify(D));
  t(!/[✓✕!] /.test(D.slice(1).map(x => x.t).join(" ")) && /▼ 3, better/.test(D[1].t), "plain rows carry no status symbols; resting HR down still reads better", JSON.stringify(D));
  const tiles = await txt(p, ".pa-tiles");
  t(/Body Battery 72 ✓ Charged/.test(tiles || "") && /Stress 28 Low/.test(tiles || "") && (await p.$$(".pa-tiles .pa-chip")).length === 1, "Garmin: Body Battery and Stress tiles", tiles);
  const view = await txt(p, ".view");
  t(/HRV 14 days/.test(view) && /Sleep 7 nights ✕ Tue short, 6h 24m/.test(view) && /Resting HR 14 days/.test(view), "HRV, sleep (a short night as an alert chip) and resting HR charts", view.slice(0, 900));
  const bars = await p.evaluate(() => [...document.querySelectorAll('[data-k="sleep"] .pa-bar')].map(e => getComputedStyle(e).fill));
  t(bars.length === 7 && /246, 242, 235/.test(bars[6]) && bars.slice(0, 6).every(f => !/168, 31, 35|240, 78, 83|255, 69, 58/.test(f)), "sleep bars grey, the latest in Bone, never red", bars.join(" ; "));
  t(/Muscle freshness/.test(view) && /Legs/.test(view) && /Upper body/.test(view) && /Core/.test(view), "muscle freshness: legs, upper body, core", view);
  const fr = await txt(p, ".pa-fresh");
  t(/Legs ✕ Loaded|Legs ! Recovering|Legs ✓ Fresh/.test(fr) && /Back squat, yesterday/.test(fr), "what loaded it: yesterday's squats", fr);
  t(!/Sleep stages|SpO2|Not saved yet/.test(view), "no card for data we don't have (sleep stages, SpO2)", view);
  const per = await p.evaluate(() => [...document.querySelectorAll(".view .pa-card")].filter(c => c.offsetParent).map(c => c.querySelectorAll(".pa-chip").length));
  t(per.every(n => n <= 1), "at most one chip per card", per.join());
  t(await p.evaluate(() => getComputedStyle(document.querySelector(".pa-card")).borderRadius) === "16px", "cards are 16px round");
  t(!(await junk(p)), "nothing reads NaN, undefined or --", await junk(p));
  await shot(p, "recovery-dark-393");
  await p.click('[data-act="pachart"][data-k="hrv"]'); await p.waitForSelector(".sheet.pa-sh");
  const sh = await txt(p, ".sheet.pa-sh");
  t(/7D 14D 30D 90D/.test(sh) && /Low/.test(sh) && /High/.test(sh) && /Average/.test(sh), "tap a chart: 7D, 14D, 30D, 90D with low, high and average", sh);
  await p.click('.sheet.pa-sh [data-n="7"]'); await p.waitForTimeout(200);
  t(await p.getAttribute('.sheet.pa-sh [data-n="7"]', "aria-pressed") === "true" && /7 days with a reading/.test(await txt(p, ".sheet.pa-sh")), "7D picks a week", await txt(p, ".sheet.pa-sh"));
  await p.click('.sheet.pa-sh [data-act="close"]'); await p.waitForTimeout(400);
  // 7 remembered
  await p.click('#tabbar [data-tab="today"]'); await p.waitForTimeout(400); await p.click('#tabbar [data-tab="training"]'); await p.waitForTimeout(500);
  t(/Recovery/.test(await txt(p, '.pa-seg [aria-selected="true"]')) && !!(await p.$(".pa-rec")), "the tab bar opens Recovery again (remembered)");
  t(!errs.length, "no page errors", errs.join(" | "));
  await ctx.close(); }
// 2 direction: resting HR up alone gets the alert chip; a low HRV gets it too
{ const {ctx, p} = await open({src: "garmin", seg: "recovery", hrv: 55, rhr: 60});
  const D = await drv(p), r = D.find(x => /Resting HR/.test(x.t));
  t(r && r.k === "k-alert" && /Resting HR 60 bpm ✕ \d+ above/.test(r.t), "resting HR well above normal gets the card's chip: ✕ n above, alert", JSON.stringify(D));
  await ctx.close(); }
{ const {ctx, p} = await open({src: "garmin", seg: "recovery", hrv: 44});
  const D = await drv(p);
  t(D[0].k === "k-alert" && /HRV 44 ms ✕ \d+ below/.test(D[0].t), "HRV well below normal: ✕ n below, alert", JSON.stringify(D));
  await ctx.close(); }
// 3 Oura: no Garmin tiles; WHOOP: recovery
{ const {ctx, p} = await open({src: "oura", seg: "recovery"});
  t(!(await p.$(".pa-tiles")) && !/Body Battery|Stress \d/.test(await txt(p, ".view")), "Oura: no Body Battery or Stress tiles");
  t(/Oura/.test(await txt(p, ".pa-rec .pa-sub")), "Oura named as the source", await txt(p, ".pa-rec .pa-sub"));
  await ctx.close(); }
{ const {ctx, p} = await open({src: "whoop", seg: "recovery"});
  t(/WHOOP recovery 71% ✓ Green/.test(await txt(p, ".pa-tiles") || ""), "WHOOP: its recovery score", await txt(p, ".pa-tiles"));
  await ctx.close(); }
// 4 no watch
{ const {ctx, p, errs} = await open({seg: "recovery"});
  const e = await txt(p, ".pa-rec");
  t(/See your recovery/.test(e) && !!(await p.$('.pa-rec [data-scr="set-watch"]')) && /check-in/.test(e), "no watch: empty ring, See your recovery, Connect a watch and the check-in", e);
  const rows = await p.evaluate(() => [...document.querySelectorAll(".pa-drs .pa-dr:not(.pa-fr)")].map(x => x.innerText.replace(/\s+/g, " ")).join(" ; "));
  t(!/HRV|Resting HR|Sleep/.test(rows) && !(await junk(p)), "no watch: no HRV, resting HR or sleep numbers made up (workout load only)", rows + " | " + await junk(p));
  t(!errs.length, "no watch: no page errors", errs.join(" | "));
  await ctx.close(); }
// 5 Progress
{ const {ctx, p, errs} = await open({src: "garmin"});
  const fit = await txt(p, ".pa-fit");
  t(/Status (Building|Holding|Recovering|Easing off|Overreaching)/.test(fit) && /(▲ Fitness up|▼ Fitness down) \d+|– Fitness steady|✕ Too much fatigue/.test(fit), "the status word with its sentence and fitness chip", fit);
  t(/Fitness/.test(fit) && /[▲▼] \d+ in 6 wks/.test(fit) && /Form [+−]\d+/.test(fit) && /Fatigue/.test(fit), "the fitness ring, its chips and the fitness / fatigue / form trio", fit);
  const tl = await txt(p, ".pa-tiles");
  t(/Load \d+/.test(tl) && /Plan done (\d+%|–)/.test(tl) && /Streak \d+ wk/.test(tl), "tiles: Load, Plan done, Streak", tl);
  const lw = await p.evaluate(() => document.querySelector(".pa-tiles .pa-tile .pa-chip").textContent.replace(/^[✓!✕] /, ""));
  t((await p.$$(".pa-tiles .pa-chip")).length === 1, "Load, Plan done, Streak: one chip (Load), the others plain");
  const fc = await p.evaluate(() => [...document.querySelectorAll(".pa-fit .pa-chip")].length);
  t(fc === 1, "the fitness card has one chip", fc);
  const view = await txt(p, ".view");
  t(/Fitness and fatigue 14 days/.test(view) && /Race prediction/.test(view) && /Half marathon · \d:\d\d:\d\d/.test(view) && /Goal 1:45:00/.test(view), "fitness and fatigue chart, the race prediction and goal", view.slice(view.indexOf("Race prediction"), view.indexOf("Race prediction") + 300));
  t(/Weekly volume 8 weeks/.test(view) && /\d+\.\d mi so far · 1 lift|\d+\.\d mi so far/.test(view) && (await p.$$(".pa-bar.c-run")).length >= 6, "weekly volume, 8 weeks stacked", view);
  const eh = await txt(p, ".pa-eh");
  t(/Easy vs hard, this week/.test(eh || "") && /\d+% easy · \d+% hard/.test(eh || "") && /(✓ On target|! A bit hard|✕ Too hard)/.test(eh || ""), "easy vs hard this week", eh);
  const st = await txt(p, ".view .pa-card:has(.pa-lift)");
  t(/Back squat 125 lb × 8 · e1RM 158 lb/.test(st || "") && /▲ \+\d+ lb/.test(st || ""), "strength: 125 lb × 8, e1RM 158 lb (Epley), a change chip", st);
  t((await p.$$(".pa-pr .pa-star")).length >= 2 && /Longest run/.test(view), "records with stars", view);
  t(/More numbers/.test(view) && /Plan details/.test(view), "the other cards and Plan details stay below");
  t(!(await junk(p)), "nothing reads NaN, undefined or --", await junk(p));
  await shot(p, "progress-dark-393");
  await seg(p, "recovery");
  const rl = await p.evaluate(() => { const r = [...document.querySelectorAll(".pa-dr")].find(x => /Recent load/.test(x.textContent)); return r ? r.querySelector(".pa-chip, .pa-wd").textContent.replace(/^[✓!✕] /, "") : null; });
  t(rl === lw, "the load word matches on both (" + lw + " / " + rl + ")");
  await p.click('[data-act="go"][data-scr="set-watch"]').catch(() => {});
  t(!errs.length, "no page errors", errs.join(" | "));
  await ctx.close(); }
// 5b the Fitness ring, chip and word share one color (Boss, Dec 22: "if its trending up we make it green and if its going down
//    we make it red"). Holding is yellow; a dip the plan asked for has no color, and the word says why.
const daily = f => { const o = []; for (let i = 88; i >= 0; i--){ const m = Math.round(f(i)); if (m > 0) o.push({id: "s" + i, source: "garmin", date: add(today, -i), type: "run", name: "Run", mi: +(m / 10).toFixed(2), minutes: m}); } return o; };
const DIP = daily(i => i > 27 ? 55 : 26);
for (const theme of ["dark", "light"]) for (const [want, k, chip, acts, prof] of [
  ["Building", "good", /^▲ Fitness up \d+$/, daily(i => 20 + (88 - i) * .5)], ["Holding", "watch", /^– Fitness steady$/, daily(i => i > 40 ? 52 : 41)],
  ["Easing off", "alert", /^▼ Fitness down \d+$/, DIP], ["Overreaching", "alert", /^✕ Too much fatigue$/, daily(i => i > 6 ? 45 : 110)],
  ["Recovering", "low", /^▼ Fitness down \d+$/, daily(i => i > 8 ? 50 : 14)], ["Taper", "low", /^▼ Fitness down \d+$/, DIP, {raceDate: add(today, 10), start: add(today, -80), built: add(today, -80)}], ["Easy week", "low", /^▼ Fitness down \d+$/, DIP, {start: add(today, -24), built: add(today, -24)}]]){
  const {ctx, p, errs} = await open({src: "garmin", theme, acts, profile: {...HALF, ...prof}});
  const g = await p.evaluate(() => { const c = [...document.querySelectorAll(".pa-fit")].find(e => e.offsetParent), n = v => { const e = document.createElement("i"); e.style.color = "var(" + v + ")"; document.body.append(e); const x = getComputedStyle(e).color; e.remove(); return x; };
    return {w: c.querySelector(".pa-stw").textContent, ring: getComputedStyle(c.querySelector(".pa-rf")).stroke, chip: c.querySelector(".pa-chip").textContent, ck: c.querySelector(".pa-chip").className, col: {good: n("--good"), watch: n("--warn"), alert: n("--crit"), low: n("--ink")}, figs: c.innerText.replace(/\s+/g, " ")}; });
  t(g.w === want && g.ring === g.col[k] && g.ck === "pa-chip k-" + k && chip.test(g.chip) && !errs.length, "fitness ring, " + theme + ": " + want + " is " + {good: "green", watch: "yellow", alert: "red", low: "neutral"}[k], JSON.stringify(g));
  if (SHOTS) await p.locator(".pa-fit:visible").first().screenshot({path: path.join(SHOTS, "ring-" + want.replace(" ", "-") + "-" + theme + ".png")});
  await ctx.close();
}
{ const {ctx, p} = await open({src: "garmin"}); const c = await p.evaluate(() => [getComputedStyle(document.querySelector(".pa-bar.c-run")).fill, getComputedStyle(document.querySelector(".pa-key.vol .c-run")).backgroundColor, getComputedStyle(document.querySelector(".pa-key:not(.vol) .c-run")).backgroundColor, getComputedStyle(document.documentElement).getPropertyValue("--accent").trim()]);
  t(c[0] === c[1] && c[1] !== c[2], "weekly volume: runs are Mileset red (a workout type, not a score); the fitness line's key isn't", c.join(" | ")); await ctx.close(); }
// 6 no workouts
{ const {ctx, p, errs} = await open({acts: [], lifts: []});
  t(/Your progress starts with your first workout\./.test(await txt(p, ".view")) && !(await junk(p)), "no workouts: the empty state, no numbers made up", (await txt(p, ".view")).slice(0, 300));
  t(!errs.length, "no workouts: no page errors", errs.join(" | "));
  await ctx.close(); }
// 8 layout
for (const theme of ["dark", "light"]) for (const w of [320, 393, 430]) for (const sg of ["training", "recovery"]){
  const {ctx, p, errs} = await open({w, h: w === 320 ? 568 : 852, theme, src: "garmin", seg: sg});
  if (sg === "recovery") await seg(p, "recovery");
  const bad = await p.evaluate(() => { const out = [], W = innerWidth;
    if (document.documentElement.scrollWidth > W + 1) out.push("sideways scroll " + document.documentElement.scrollWidth);
    for (const e of document.querySelectorAll(".pa-head *, .pa-card *")){
      if (![...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) continue;
      const r = e.getBoundingClientRect(); if (!r.width) continue; const c = e.closest(".pa-card, .pa-head"), cr = c.getBoundingClientRect();
      if (r.right > cr.right + 1 || r.left < cr.left - 1) out.push("out of its card: " + e.className + " " + e.textContent.trim().slice(0, 30));
    } return out; });
  t(!bad.length && !errs.length, "layout " + theme + " " + w + "px " + sg + ": nothing out of its card, no sideways scroll", bad.concat(errs).join(" | "));
  if (w === 393 && theme === "light") await shot(p, (sg === "training" ? "progress" : "recovery") + "-light-393");
  await ctx.close();
}
await b.close(); srv.close();
console.log(fails ? fails + " PROGRESS CHECK(S) FAILED" : "ALL PROGRESS CHECKS PASSED");
process.exit(fails ? 1 : 0);
