// Plan v6 (Dec 21, Build 11): the colour-coded week with the mileage ramp, the day cards, the day sheet and "Your block".
// A fake member and a fixed day (Thursday Dec 10, 2026, 9am ET), a mocked API, no network.
//   1 a half-marathon week: done days (Mon run, Tue run + strength), today, a rest day, a mixed day; the This week card
//     (miles done, of planned, the ramp chip against last week's done miles, the two bars, the counts), no colour-key link
//   2 the ramp chip's four cases: safe, big jump, easier, no last week (pv6Ramp, then the drawn card for each)
//   3 a km member sees km; a triathlon plan shows a ride day in rose
//   4 an empty first week: 0.0 done, no ramp, no last-week bar
//   5 tap a day: its sheet (Mark as done updates it in place); press and hold: Move, Skip, time off; arrows change the week
//   6 "Your block": one bar per week, this week outlined in red, Now, Biggest week, Taper starts; hidden for a plan with no race
//   7 layout: 320, 393 and 430 wide, text 1x, 1.35x and 1.75x (largest), dark and light: no sideways scroll, no text cut off or off screen,
//     nothing under the coach bar at the end of the page; the week strip's dates fit their circles and never touch
// Run: node tests/plan_v6.mjs   (CHROME=<path> to use another Chrome; SHOTS=<dir> for pictures)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
import {fileURLToPath} from "node:url";
// Mileset Red comes from the shared --accent token (looks legit, Dec 21): read it from the page instead of a fixed rgb
const isAccent = async (p, str) => { const a = await p.evaluate(() => ["--accent"].map(v => { const e = document.createElement("i"); document.body.append(e); e.style.color = "var(" + v + ")"; const c = getComputedStyle(e).color; e.remove(); return c; })); const x = String(str || "").replace(/\s/g, ""); return a.some(c => x.includes(c.replace(/\s/g, "").replace(/^rgba?\(|\)$/g, ""))); };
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
const USER = {id: "u1", name: "Alex Runner", email: "fit@example.com", terms_at: "2026-11-01T10:00:00Z", created: add(today, -20)};
const HALF = {name: "Alex", goal: "half", raceDate: add(today, 84), goalSec: 6300, weekly: 28, longest: 9, prDist: "10k", prSec: 2880, days: [0, 1, 3, 5, 6], longDay: 6,
  lifts: 2, liftDays: [1, 4], liftExp: "Some", ownWeek: 1, weight: 168, heightIn: 69, age: 31, sex: "f", start: add(today, -17), built: add(today, -17), pv: 3, peak: 40};
const run = (id, date, mi) => ({id, source: "garmin", date, type: "run", name: "Run", mi, minutes: Math.round(mi * 9), avg_hr: 145});
// this week: Mon Dec 7 and Tue Dec 8 run; last week (Nov 30 to Dec 6): 30.1 mi done
const LAST = [run("l1", "2026-11-30", 6), run("l2", "2026-12-01", 6.1), run("l3", "2026-12-03", 5), run("l4", "2026-12-05", 4.5), run("l5", "2026-12-06", 8.5)];
const THIS = [run("t1", "2026-12-07", 6), run("t2", "2026-12-08", 6)];
const me = (o = {}) => ({user: USER, profile: o.profile || HALF, activities: o.acts || LAST.concat(THIS), done: o.done || ["2026-12-08-1"], features: {}, strava: {available: true, connected: false},
  garmin: {available: true, connected: false}, push: {key: "x", devices: 0}, settings: {tz: "America/New_York", run_time: "07:00", units_pref: o.metric ? "metric" : "imperial"}});

let fails = 0; const t = (ok, name, info) => { console.log((ok ? "ok   " : "FAIL ") + name + (ok || info == null ? "" : " :: " + String(info).slice(0, 400))); if (!ok) fails++; };
const b = await chromium.launch(process.env.CHROME ? {executablePath: process.env.CHROME} : {});
async function open(o = {}){
  const ctx = await b.newContext({viewport: {width: o.w || 393, height: o.h || 852}, isMobile: true, hasTouch: true, deviceScaleFactor: SHOTS ? 2 : 1, timezoneId: "America/New_York", locale: "en-US"});
  await ctx.clock.setFixedTime(new Date(NOW));
  await ctx.addInitScript(([th, sc]) => { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now()));
    localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-theme", th);
    window.Capacitor = {isNativePlatform: () => true, getPlatform: () => "ios", Plugins: {}};
    if (sc !== 1) addEventListener("DOMContentLoaded", () => { document.documentElement.style.fontSize = (16 * sc) + "px"; }); }, [o.theme || "dark", o.scale || 1]);
  const p = await ctx.newPage(), errs = [];
  p.on("pageerror", e => errs.push(e.message));
  await p.route(/fonts\.googleapis\.com/, r => r.fulfill({contentType: "text/css", body: FONT_CSS}));
  await p.route(/fonts\.gstatic|tile\.openstreetmap|open-meteo|posthog|connect\.facebook\.net|googletagmanager/, r => r.abort());
  const body = me(o);
  await p.route(/workers\.dev|api\.milesetapp\.com|api\.hybrdrunning\.com/, r => { const u = new URL(r.request().url()); if (u.pathname === "/api/me") return r.fulfill({json: body}); return r.fulfill({json: {ok: true}}); });
  await p.goto(ORIGIN + "/"); await p.waitForTimeout(1300);
  await p.evaluate(() => { document.querySelectorAll(".back").forEach(x => x.remove()); document.querySelector('.tabbar [data-tab="plan"]').click(); });
  await p.waitForTimeout(700);
  return {ctx, p, errs};
}
const txt = (p, s) => p.evaluate(s => { const e = document.querySelector(s); return e ? e.innerText.replace(/\s+/g, " ").trim() : null; }, s);
const shot = async (p, name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, {recursive: true}); await p.screenshot({path: path.join(SHOTS, name + ".png"), fullPage: true}); };

// 1 the half-marathon week
{ const {ctx, p, errs} = await open();
  t(/^Week 3 · Build · Dec 7–13$/.test(await txt(p, ".pv6-sub") || ""), "header: Week 3 · Build · dates above the large Plan title (same month reads Dec 7–13, so it fits on one line)", await txt(p, ".pv6-sub"));
  t(await txt(p, ".pv6-h") === "Plan", "large title Plan");
  const strip = await p.evaluate(() => [...document.querySelectorAll(".weekhead-card .strip-track > .pv6-strip:nth-child(" + (+document.querySelector(".strip-track").dataset.at + 1) + ") .pv6-sd")].map(e => ({d: e.dataset.date, now: e.classList.contains("now"), dn: e.classList.contains("dn"), w: Math.round(e.querySelector("b").getBoundingClientRect().width), ring: getComputedStyle(e.querySelector("b")).backgroundColor, dots: e.querySelectorAll("i, em").length})));
  t(strip.length === 7 && strip.map(x => x.d)[0] === "2026-12-07", "strip: seven days, Monday first", JSON.stringify(strip.map(x => x.d)));
  t(strip.every(x => x.w === 38), "strip: 38px round dates", strip.map(x => x.w).join());
  t(strip.find(x => x.d === today).now && await isAccent(p, strip.find(x => x.d === today).ring), "strip: today is the red circle", strip.find(x => x.d === today).ring);
  t(strip.find(x => x.d === "2026-12-07").dn && strip.find(x => x.d === "2026-12-08").dn && !strip.find(x => x.d === "2026-12-11").dn, "strip: done days are filled, future ones plain");
  t(strip.every(x => !x.dots), "strip: no dots under the dates");
  const wk = await txt(p, ".pv6-wk");
  t(/This week/.test(wk) && /3 of 7 done/.test(wk), "This week: 3 of 7 done (two runs and a lift checked off)", wk);
  t(/Miles done this week 12\.0 of 32\.5 mi/.test(wk), "This week: 12.0 of 32.5 mi", wk);
  t(/▲ 8% vs last week/.test(wk) && /Safe ramp, under 10%/.test(wk), "ramp chip: ▲ 8% vs last week, safe ramp (32.5 planned vs 30.1 done)", wk);
  t(/This week\s*32\.5/.test(wk) && /Last week\s*30\.1/.test(wk), "bars: This week 32.5, Last week 30.1", wk);
  const bars = await p.evaluate(() => ({dn: document.querySelector(".pv6-dn").style.width, pl: document.querySelector(".pv6-pl").style.width, ls: document.querySelector(".pv6-ls").style.width}));
  t(bars.pl === "100%" && Math.abs(parseFloat(bars.dn) - 36.9) < 0.2 && Math.abs(parseFloat(bars.ls) - 92.6) < 0.2, "bars share one scale", JSON.stringify(bars));
  t(/5 runs/.test(wk) && /2 strength/.test(wk), "counts: 5 runs, 2 strength", wk);
  t(!(await p.$(".cal-vp")), "one calendar: the week row, no month card (tests/plan_calendar.mjs)");
  await p.click(".weekhead-card .calbtn"); await p.waitForTimeout(500);
  t(!!(await p.$(".pv6-mo .wkkey")) && /What the colors mean/.test(await p.innerText("#app")), "the colour key is kept, under the month calendar (Matthew, Dec 21: restyle, never drop)");
  await p.click(".weekhead-card .calbtn"); await p.waitForTimeout(500);
  const days = await p.evaluate(() => [...document.querySelectorAll(".pv6-day")].map(e => ({id: e.id, cls: e.className, bars: [...e.querySelectorAll(".pv6-gl")].map(i => i.className.replace("pv6-gl ", "")), stripe: !!e.querySelector(".pv6-cb, .pv6-cbs"), t: e.innerText.replace(/\s+/g, " ").trim(), ok: !!e.querySelector(".pv6-ok"), go: !!e.querySelector(".pv6-go"), bs: getComputedStyle(e).boxShadow})));
  const D = id => days.find(x => x.id === "d-" + id) || {};
  t(days.length === 7, "one card per day", days.length);
  t(D("2026-12-07").ok && D("2026-12-07").bars.join() === "c-run" && /Mon 7 Easy run Run · 6 mi/.test(D("2026-12-07").t), "Monday: done, run glyph, Run · 6 mi, the check", D("2026-12-07").t);
  t(D("2026-12-08").bars.join() === "c-run,c-str" && /Run \+ Strength · 6 mi · then/.test(D("2026-12-08").t) && D("2026-12-08").ok, "Tuesday (mixed): run and lift glyphs, Run + Strength · 6 mi · then ..., done", D("2026-12-08").t);
  t(/rest/.test(D("2026-12-09").cls) && D("2026-12-09").bars.join() === "" && !D("2026-12-09").ok && !D("2026-12-09").go && /Rest/.test(D("2026-12-09").t), "Wednesday: rest, grey text only", D("2026-12-09").t);
  // looks legit (Dec 21): no coloured stripe down any day; colours come from the shared tokens (--accent is Mileset Red)
  const TOK = await p.evaluate(() => { const e = document.createElement("i"); document.body.append(e); const g = v => { e.style.color = "var(" + v + ")"; return getComputedStyle(e).color; }; const r = {red: g("--accent"), word: g("--accent-2"), warn: g("--warn")}; e.parentNode.removeChild(e); return r; });
  const has = (str, rgb) => String(str || "").replace(/\s/g, "").includes(rgb.replace(/\s/g, "").replace(/^rgba?\(|\)$/g, ""));
  t(days.every(x => !x.stripe), "no coloured stripe on any day card");
  t(D(today).go && /Start ›/.test(D(today).t) && has(D(today).bs, TOK.red), "today: Start › and the red border", D(today).bs);
  const typeCol = await p.evaluate(() => getComputedStyle(document.querySelector("#d-2026-12-08 .pv6-dd b.c-run")).color);
  t(has(typeCol, TOK.word), "the type word is in the word colour (cream on dark, red in Light)", typeCol);
  await shot(p, "plan-dark-393");
  t(!errs.length, "no page errors", errs.join(" | "));
  // 5 the day sheet, the long-press menu, the week arrows
  await p.click("#d-2026-12-11"); await p.waitForSelector(".sheet.pds", {timeout: 3000}).catch(() => {});
  const sh = await txt(p, ".sheet.pds");
  t(/Friday, Dec 11/.test(sh || "") && /Mark as done/.test(sh || "") && /Move/.test(sh || "") && /Skip/.test(sh || ""), "tap a day: its sheet with the workouts, Move, Skip and Mark as done", sh);
  await p.click('.sheet.pds [data-act="done"]'); await p.waitForTimeout(300);
  t(/Done/.test(await txt(p, '.sheet.pds [data-act="done"]') || "") && await p.$("#d-2026-12-11 .pv6-ok"), "Mark as done: the sheet and the day card update", await txt(p, '.sheet.pds [data-act="done"]'));
  await p.click('.sheet.pds [data-act="close"]'); await p.waitForTimeout(400);
  t(!(await p.$(".back:not(.out) .sheet.pds")), "Close shuts the sheet");
  await p.dispatchEvent("#d-2026-12-12", "contextmenu"); await p.waitForTimeout(300);
  const lp = await txt(p, "#lpm .lp-menu");
  t(/Move this workout/.test(lp || "") && /Skip this workout/.test(lp || "") && /Take time off/.test(lp || ""), "press and hold: move, skip and time off", lp);
  await p.click('#lpm [data-act="goday"]'); await p.waitForTimeout(500);
  t(/Saturday, Dec 12/.test(await txt(p, ".back:not(.out) .sheet.pds") || ""), "See the day opens that day's sheet");
  await p.evaluate(() => { const x = document.querySelector(".back:not(.out)"); if (x) x.click(); }); await p.waitForTimeout(400);
  await p.click('.pv6-btns [data-act="wk"][data-dir="1"]'); await p.waitForTimeout(700);
  t(/^Week 4 ·/.test(await txt(p, ".pv6-sub") || ""), "next week arrow: Week 4", await txt(p, ".pv6-sub"));
  t(/sessions/.test(await txt(p, ".pv6-wk .pv6-chip") || "") && /Planned this week/.test(await txt(p, ".pv6-wk") || ""), "a future week shows what is planned", await txt(p, ".pv6-wk"));
  await ctx.close(); }

// (a plan sizes itself to the miles really run, so a jump needs a nearly empty last week: 6 mi)
// 2 the ramp chip's cases, as drawn (safe is case 1)
for (const [acts, re, k, name] of [[LAST.slice(0, 1).concat(THIS), /\b1[0-9]{2}% vs last week/, "watch", "big jump drawn yellow"], [LAST.concat([run("l6", "2026-12-02", 10)], THIS), /▼ 19% vs last week/, "low", "easier week drawn grey"], [THIS, null, null, "no last week: no chip, no last-week bar"], [[run("e1", "2026-12-01", 29.55)].concat(THIS), /▲ 10% vs last week/, "good", "exactly +10% is still a safe ramp"]]){
  const {ctx, p} = await open({acts});
  const wk = await txt(p, ".pv6-wk"), cls = await p.evaluate(() => { const c = document.querySelector(".pv6-ramp"); return c ? c.className : null; });
  if (re) t(re.test(wk) && cls.includes("k-" + k) && (k !== "watch" || /Big jump: keep easy days easy/.test(wk)) && (k !== "low" || /Easier week/.test(wk)), "ramp: " + name, wk + " / " + cls);
  if (re && k === "watch"){ const wc = await p.evaluate(() => { const e = document.createElement("i"); document.body.append(e); e.style.color = "var(--warn)"; const w = getComputedStyle(e).color; e.parentNode.removeChild(e); return [getComputedStyle(document.querySelector(".pv6-ramp")).color, w]; }); t(wc[0] === wc[1], "the big-jump line is in the watch colour with !", wc.join(" vs ")); }
  t((await p.$$(".pv6-wk .pv6-chip")).length <= 1, "at most one chip on the This week card");
  if (!re) t(cls === null && !/Last week/.test(wk), "ramp: " + name, wk);
  await ctx.close(); }

// 2b miles for a run that's done with no distance (Dec 29, a member: "0.0 of 46.5" with the run checked off): the planned miles, never on top
// of real ones, never for a skipped run or another sport done in its place. The same rule for last week.
{ const D7 = "2026-12-07", D8 = "2026-12-08", L1 = "2026-12-01", REST = LAST.filter(a => a.date !== L1), key = d => d + "-0";
  const nums = async (o, prev) => { const {ctx, p, errs} = await open(o), wk = await txt(p, ".pv6-wk"), n = re => +(wk.match(re) || [])[1], day = {}; for (const d of [D7, D8]) day[d] = await txt(p, "#d-" + d);
    if (prev){ await p.click('.pv6-btns [data-act="wk"][data-dir="-1"]'); await p.waitForTimeout(600); day[L1] = await txt(p, "#d-" + L1); }
    await ctx.close(); return {done: n(/done this week ([\d.]+) of/), last: n(/Last week ([\d.]+)/), wk, day, errs}; };
  const base = await nums({acts: LAST, done: []}, true), pl = d => +((base.day[d] || "").match(/Run\b.*?· ([\d.]+) mi/) || [])[1], m7 = pl(D7), m8 = pl(D8), ml = pl(L1), near = (a, b) => Math.abs(a - b) < .06;
  t(m7 > 0 && m8 > 0 && ml > 0 && base.done === 0 && base.last === 30.1, "nothing done: 0 miles, last week as recorded", JSON.stringify(base));
  const chk = async (name, o, want, last) => { const r = await nums(o); t(near(r.done, want) && (last == null || near(r.last, last)) && !r.errs.length, name + ": " + want, JSON.stringify(r)); };
  await chk("a run tapped Done, nothing recorded: its planned miles", {acts: LAST, done: [key(D7)]}, m7, 30.1);
  await chk("tapped Done and recorded: the real miles once", {acts: LAST.concat(run("z", D7, 5.4)), done: [key(D7)]}, 5.4);
  await chk("saved by a watch with no distance and tapped: the planned miles once", {acts: LAST.concat({...run("z", D7, 0), minutes: Math.round(m7 * 9)}), done: [key(D7)]}, m7);
  await chk("saved by a watch with no distance, not tapped: the planned miles", {acts: LAST.concat({...run("z", D7, 0), minutes: Math.round(m7 * 9)}), done: []}, m7);
  await chk("tapped Done with only a very short run recorded: what was recorded", {acts: LAST.concat(run("z", D7, .6)), done: [key(D7)]}, .6);
  await chk("one recorded, another tapped: both", {acts: LAST.concat(run("z", D7, 5.4)), done: [key(D8)]}, 5.4 + m8);
  await chk("skipped: nothing", {acts: LAST, done: [key(D7)], profile: {...HALF, skips: [key(D7)]}}, 0);
  await chk("a ride done in its place: nothing", {acts: LAST.concat({id: "b", source: "garmin", date: D7, type: "bike", name: "Ride", mi: 15, minutes: 60}), done: [key(D7)]}, 0);
  await chk("days still ahead: nothing", {acts: LAST, done: ["2026-12-12-0", "2026-12-13-0"]}, 0);
  await chk("last week: a run tapped Done counts there too", {acts: REST, done: [key(L1)]}, 0, 24 + ml);
}

// 3 km, and a ride day in a triathlon plan
{ const {ctx, p} = await open({metric: true});
  const wk = await txt(p, ".pv6-wk");
  t(/Kilometres done this week/.test(wk) && / of 52\.3 km/.test(wk) && !/ mi\b/.test(wk), "km member: the card is in km", wk);
  t(/· 9\.7 km/.test(await txt(p, "#d-2026-12-07") || ""), "km member: day cards in km", await txt(p, "#d-2026-12-07"));
  await ctx.close(); }
{ const TRI = {...HALF, goal: "tri_olympic", raceDate: add(today, 84), swimYd: 500, bikeMi: 20, weekly: 20, lifts: 1, liftDays: [2]};
  const {ctx, p, errs} = await open({profile: TRI, acts: [], done: []});
  let found = null;
  for (let i = 0; i < 6 && !found; i++){
    found = await p.evaluate(() => { const b = document.querySelector(".pv6-dd b.c-bike"); if (!b) return null; const card = b.closest(".pv6-day"); return {t: b.textContent, col: getComputedStyle(b).color, bar: getComputedStyle(card.querySelector(".pv6-gl.c-bike")).color}; });
    if (!found){ await p.click('.pv6-btns [data-act="wk"][data-dir="1"]'); await p.waitForTimeout(500); } }
  t(found && found.t === "Ride" && /255, 154, 165/.test(found.col) && /255, 154, 165/.test(found.bar), "triathlon plan: a ride day has the rose ride glyph and Ride in rose", JSON.stringify(found));
  t(/rides?/.test(await txt(p, ".pv6-cnt") || ""), "counts name the rides", await txt(p, ".pv6-cnt"));
  t(!errs.length, "triathlon plan: no page errors", errs.join(" | "));
  await ctx.close(); }

// 3b every day's small icon is really drawn (Dec 23: swim days had an empty space), for each sport, dark and light
for (const theme of ["dark", "light"]) for (const goal of ["tri_olympic", "swim", "hyrox"]){
  const {ctx, p} = await open({theme, profile: {...HALF, goal, raceDate: add(today, 84), swimLevel: "ok", swimEvent: "1500", hours: 6, days: [0, 1, 3, 4, 5, 6], lifts: 1, liftDays: [2]}, acts: [], done: []});
  const seen = await p.evaluate(() => [...document.querySelectorAll(".pv6-day .pv6-gl")].map(g => { const r = [...g.querySelectorAll("svg > *")].map(x => x.getBoundingClientRect()); return {k: g.className.replace("pv6-gl c-", ""), drawn: r.some(q => q.width > 4 && q.height > 1)}; }));
  t(seen.length > 2 && seen.every(x => x.drawn) && (goal === "hyrox" || seen.some(x => x.k === "swim")), goal + " " + theme + ": every day's sport icon is drawn", JSON.stringify(seen));
  await shot(p, "icons-" + goal + "-" + theme); await ctx.close(); }

// 4 an empty first week
{ const NEWP = {...HALF, start: today, built: today};
  const {ctx, p, errs} = await open({profile: NEWP, acts: [], done: []});
  const wk = await txt(p, ".pv6-wk");
  t(/0\.0 of/.test(wk) && !/vs last week/.test(wk) && !/Last week/.test(wk), "empty first week: 0.0 done, no ramp chip, no last-week bar", wk);
  t(!errs.length, "empty first week: no page errors", errs.join(" | "));
  await ctx.close(); }

// 6 Your block
{ const {ctx, p} = await open();
  await p.click(".pv6-blk"); await p.waitForSelector(".pblk", {timeout: 3000}).catch(() => {}); await p.waitForTimeout(900);
  const bl = await p.evaluate(() => ({n: document.querySelectorAll(".pblk-b").length, weeks: (document.querySelector(".pblk-ch").getAttribute("aria-label").match(/Week \d+/g) || []).length, now: [...document.querySelectorAll(".pblk-b")].findIndex(e => e.classList.contains("now")),
    out: (() => { const e = document.querySelector(".pblk-b.now"); return e ? getComputedStyle(e).outlineColor : ""; })(), t: document.querySelector(".pblk").innerText.replace(/\s+/g, " "),
    peak: (() => { const e = document.querySelector(".pblk-b.k-peak"); return e ? getComputedStyle(e).backgroundColor : ""; })(), lt: document.querySelectorAll(".pblk-b.lt").length, ltop: (() => { const e = document.querySelector(".pblk-b.lt"); return e ? getComputedStyle(e).opacity : ""; })()}));
  t(bl.n === bl.weeks && bl.n > 4, "Your block: one bar per week", bl.n + " of " + bl.weeks);
  t(bl.now === 2 && await isAccent(p, bl.out), "Your block: this week (week 3) outlined in red", JSON.stringify([bl.now, bl.out]));
  t(!(await isAccent(p, bl.peak)) && !!bl.peak && (!bl.lt || bl.ltop === "0.45"), "Your block: Peak isn't red (red means bad on a stat, Boss, Dec 22), easier weeks at 45%", JSON.stringify([bl.peak, bl.lt, bl.ltop]));
  t(/Now: Build, weeks? \d/.test(bl.t) && /Biggest week/.test(bl.t) && /Taper starts/.test(bl.t), "Your block: Now, Biggest week, Taper starts", bl.t);
  await shot(p, "block-dark-393");
  await ctx.close(); }
{ const NORACE = {...HALF, goal: "fitness", raceDate: null, goalSec: null};
  const {ctx, p} = await open({profile: NORACE});
  t(!(await p.$(".pv6-blk")), "no race: no Your block link");
  await ctx.close(); }

// 7 layout, dark and light
for (const theme of ["dark", "light"]) for (const w of [320, 393, 430]) for (const scale of [1, 1.35, 1.75]){
  const {ctx, p, errs} = await open({w, h: w === 320 ? 568 : 852, theme, scale});
  const bad = await p.evaluate(() => {
    const out = [], W = innerWidth;
    if (document.documentElement.scrollWidth > W + 1) out.push("sideways scroll " + document.documentElement.scrollWidth);
    for (const e of document.querySelectorAll(".pv6-head *, .pv6-wk *, .pv6-day *")){
      if (!e.childNodes.length || ![...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) continue;
      if (e.closest(".strip-track > .pv6-strip") && e.closest(".pv6-strip") !== e.closest(".strip-track").children[+e.closest(".strip-track").dataset.at]) continue;   // last and next week wait off screen for a swipe
      const r = e.getBoundingClientRect(); if (!r.width) continue;
      if (r.right > W + 1 || r.left < -1) out.push("off screen: " + e.className + " " + e.textContent.trim().slice(0, 30));
      const c = e.closest(".pv6-wk, .pv6-day"); if (c){ const cr = c.getBoundingClientRect(); if (r.right > cr.right + 1 || r.left < cr.left - 1) out.push("out of its card: " + e.className + " " + e.textContent.trim().slice(0, 30)); }
      if (e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).overflow !== "visible") out.push("cut off: " + e.className + " " + e.textContent.trim().slice(0, 30));
    }
    // the week strip's dates (iPhone SE at the largest text, Dec 21): each date fits inside its circle and two dates never touch
    const tr = document.querySelector(".strip-track"), cur = tr ? tr.children[+tr.dataset.at] : document.querySelector(".pv6-strip");
    const nums = cur ? [...cur.querySelectorAll(".pv6-sd b")].map(b => { const g = document.createRange(); g.selectNodeContents(b); return {t: g.getBoundingClientRect(), c: b.getBoundingClientRect(), s: b.textContent.trim()}; }) : [];
    nums.forEach((n, i) => { if (n.t.width > n.c.width - 6) out.push("date " + n.s + " fills its circle: " + Math.round(n.t.width) + " of " + Math.round(n.c.width));
      if (i && n.t.left - nums[i - 1].t.right < 6) out.push("dates " + nums[i - 1].s + " and " + n.s + " touch: " + Math.round(n.t.left - nums[i - 1].t.right) + "px apart"); });
    return out; });
  await p.evaluate(() => scrollTo(0, document.documentElement.scrollHeight)); await p.waitForTimeout(400);
  const under = await p.evaluate(() => { const ab = document.querySelector(".askbar:not([hidden])"), tb = document.querySelector("#tabbar, .tabbar"); const top = Math.min(ab && ab.getBoundingClientRect().height ? ab.getBoundingClientRect().top : innerHeight, tb ? tb.getBoundingClientRect().top : innerHeight);
    const last = [...document.querySelectorAll(".pv6-day")].pop(); return last ? Math.round(last.getBoundingClientRect().bottom - top) : 0; });
  t(!bad.length && under <= 0 && !errs.length, "layout " + theme + " " + w + "px text " + scale + "x: nothing cut off, off screen or under the coach bar", bad.concat(under > 0 ? ["last day " + under + "px under the bar"] : []).concat(errs).join(" | "));
  if (w === 393 && scale === 1) await (async () => { await p.evaluate(() => scrollTo(0, 0)); await shot(p, "plan-" + theme + "-393"); })();
  await ctx.close();
}
await b.close(); srv.close();
console.log(fails ? fails + " PLAN V6 CHECK(S) FAILED" : "ALL PLAN V6 CHECKS PASSED");
process.exit(fails ? 1 : 0);
