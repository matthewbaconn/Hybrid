// Race day plan page (Dec 23, 2026, Build 13). Mocks the API (test members only):
//   - on (features.raceplan): race line > race page > Race day plan: goal, three paces, every mile, fuel, race morning, and race fueling one tap on
//   - off: the race page and race day look as they did, with no way in
//   - different runners: a first 5K at 65, a walk-runner, a middle half, a 3:05 marathon, a 5 hour marathon, a 50K, km; nothing runs off at 320 or the largest text
// Run: node tests/race_plan_ui.mjs   (SHOTS=<dir> saves 393 pictures, dark and light)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), ".."), SHOTS = process.env.SHOTS || "";
await import(path.join(root, "plan.js")); const HP = globalThis.HP;
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".woff2": "font/woff2"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); });
await new Promise(r => srv.listen(0, "127.0.0.1", r)); const O = "http://127.0.0.1:" + srv.address().port;
const FONT = fs.readFileSync(path.join(root, "ios/fonts/fonts.css"), "utf8").replace(/url\(fonts\//g, "url(" + O + "/ios/fonts/") + (SHOTS ? ':root{--f-body:"Inter",sans-serif!important}' + (process.env.CSS || "") : "");
let bad = 0, n = 0; const t = (ok, name) => { n++; if (!ok || process.env.VERBOSE) console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const TODAY = "2026-12-21", add = (d, k) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + k); return x.toISOString().slice(0, 10); };
const base = {name: "Alex", days: [0, 2, 4, 6], longDay: 6, weekly: 22, longest: 8, prDist: "10k", prSec: 3000, lifts: 2, liftDays: [1, 3], liftExp: "Some", weight: 160, start: add(TODAY, -21), built: add(TODAY, -21), pv: 3, age: 30};
const race = (days, o) => ({...base, goal: "half", raceDate: add(TODAY, days), raceName: "River City Half", goalSec: 6600, ...o});
const SC = {
  half: {p: race(83), rows: 14, segs: ["Miles 1 to 2", "Miles 3 to 10", "Mile 11 to the finish"], has: /3 gels/},
  "half km": {p: race(83), metric: 1, rows: 22, segs: ["Km 1 to 3", "Km 4 to 16", "Km 17 to the finish"], has: /3 gels/},
  "big goal": {p: race(83, {goalSec: 5400}), rows: 14, has: /Your training points to about/},
  "first 5K, 65": {p: race(40, {goal: "5k", raceName: "Turkey Trot", goalSec: undefined, prDist: undefined, prSec: undefined, paceUnknown: 1, weekly: 6, longest: 2, age: 65, fitLevel: "new", lifts: 1, liftDays: [1]}), rough: 1, segs: ["Mile 1", "Mile 2", "Mile 3 to the finish"], has: /Run it by feel[\s\S]*fill in here after a few runs[\s\S]*slow enough to talk[\s\S]*Water is enough[\s\S]*Walk 5 min, then jog 5 min/},
  "first half": {p: race(83, {goalSec: undefined, prDist: undefined, prSec: undefined, paceUnknown: 1, weekly: 10, longest: 4, sex: "f", age: 52}), rough: 1, has: /Run it by feel[\s\S]*A little every half hour/},
  "first half, race day": {p: race(0, {goalSec: undefined, prDist: undefined, prSec: undefined, paceUnknown: 1, weekly: 10, longest: 4}), rough: 1, has: /Run it by feel/},
  "first 5K, runs in": {p: race(40, {goal: "5k", raceName: "Turkey Trot", goalSec: undefined, prDist: undefined, prSec: undefined, paceUnknown: 1, ran: 1, weekly: 8, longest: 3, age: 65, start: add(TODAY, -28), built: add(TODAY, -28)}), rows: 4, has: /From your recent runs/},
  "marathon 3:05": {p: race(83, {goal: "marathon", raceName: "Capital Marathon", goalSec: 11100, prSec: 2350, weekly: 45, longest: 16, sex: "f"}), rows: 27, segs: ["Miles 1 to 3", "Miles 4 to 20", "Mile 21 to the finish"], has: /gels/},
  "marathon 5:00": {p: race(83, {goal: "marathon", raceName: "Capital Marathon", goalSec: 18000, prSec: 3900, weekly: 18, age: 48}), rows: 27, has: /g of carbs an hour/},
  "50K": {p: race(83, {goal: "50k", raceName: "Pine Ridge 50K", goalSec: undefined, weekly: 35, longest: 14}), rows: 32, has: /go by effort[\s\S]*save your legs/},
  "html name": {p: race(83, {raceName: "<img src=x>"}), rows: 14},
  "race day": {p: race(0), rows: 14},
  off: {p: race(83), off: 1},
  triathlon: {p: race(83, {goal: "tri_olympic", raceName: "Lake Tri", goalSec: undefined}), off: 1, on: 1},
};
const acts = p => p.paceUnknown && !p.ran ? [] : actsAll(p), actsAll = p => { const pl = HP.buildPlan(p), o = []; for (let k = 1; k <= 21; k++){ const d = add(TODAY, -k), x = HP.dayOf(pl, d); if (x) x.sessions.forEach((s, i) => { const l = s.type === "lift"; if (l || s.mi) o.push({id: "a" + d + i, date: d, type: l ? "strength" : "run", name: l ? "Strength" : "Morning run", mi: l ? 0 : s.mi, minutes: l ? 45 : Math.round(s.mi * (p.ran ? 13.3 : 10.2)), avg_hr: 135, source: "garmin"}); }); } return o; };
const done = p => { const pl = HP.buildPlan(p), o = []; for (let k = 1; k <= 21; k++){ const d = add(TODAY, -k), x = HP.dayOf(pl, d); if (x) x.sessions.forEach((s, i) => o.push(d + "-" + i)); } return o; };
const health = [...Array(15)].map((_, i) => ({date: add(TODAY, i - 14), sleep_h: 7.4, rhr: 52, hrv: i === 14 ? 70 : 62, steps: 7000 + i * 90, source: "garmin"}));
const T = [...Array(72)].map((_, h) => 40 + (h % 24 > 12 && h % 24 < 18 ? 6 : 0)), z = v => T.map(() => v);
const FC = {current: {temperature_2m: 42, apparent_temperature: 42, dew_point_2m: 30, weather_code: 0}, daily: {temperature_2m_min: [34], temperature_2m_max: [48]}, hourly: {time: T.map((_, h) => add(TODAY, Math.floor(h / 24)) + "T" + String(h % 24).padStart(2, "0") + ":00"), temperature_2m: T, apparent_temperature: T, dew_point_2m: z(30), precipitation_probability: z(0), weather_code: z(0), wind_speed_10m: z(4)}};
const me = (p, metric, on) => ({user: {id: "u1", name: "Alex Test", email: "u1@t.test", created: base.start + "T06:00:00Z", terms_at: "2026-11-01T10:00:00Z"}, profile: p, activities: acts(p), done: done(p), lifts: [], features: {ask: true, raceplan: !!on}, coach: true,
  ai: {on: true, asked: true, needs: false, available: true}, strava: {available: true, connected: false}, garmin: {available: true, connected: true}, health, food: [], devices: [], push: {key: "", devices: 0},
  settings: {tz: "America/New_York", morning: "07:00", bedtime: "22:30", run_time: "17:00", lat: 40.7, lon: -74, place: "Test City", ...(metric ? {units_pref: "metric"} : {})}});
const b = await chromium.launch();
const shutAll = async p => { for (let i = 0; i < 5; i++){ if (!await p.evaluate(() => { const k = document.querySelector(".back:not(.out):not([data-gone])"); if (!k) return false; const x = k.querySelector('[data-act="close"],[aria-label="Close"],.x'); x ? x.click() : k.click(); return true; })) return; await p.waitForTimeout(500); } };
async function run(name, w, th, big){
  const S = SC[name], metric = !!S.metric, tag = name + " " + w + " " + th + (big ? " large text" : ""), pic = SHOTS && w === 393 && !big;
  const ctx = await b.newContext({viewport: {width: w, height: 852}, deviceScaleFactor: pic ? 2 : 1, isMobile: true, hasTouch: true, colorScheme: th, timezoneId: "America/New_York", locale: "en-US"}), p = await ctx.newPage();
  try {
    await ctx.clock.setFixedTime(new Date(TODAY + "T14:00:00Z")); p.on("pageerror", e => t(false, tag + ": page error " + e.message));
    await ctx.addInitScript(([th, css, big]) => { const s = localStorage; s.setItem("hp-token", "t"); s.setItem("hy-nask", String(Date.now())); s.setItem("hy-ftour", "1"); s.setItem("hy-nonew", "1"); s.setItem("hy-new", "9999"); s.setItem("hy-theme", th);
      document.addEventListener("DOMContentLoaded", () => { const e = document.createElement("style"); e.textContent = css + (big ? "html{font-size:175%!important}" : ""); document.head.appendChild(e); }); }, [th, FONT, big]);
    await p.route("**/*", r => { const u = new URL(r.request().url()); if (u.origin === O) return r.continue(); if (/open-meteo/.test(u.host)) return r.fulfill({json: FC});
      if (/workers\.dev$|^api\./.test(u.host)) return r.fulfill({json: u.pathname === "/api/me" ? me(S.p, metric, !S.off || S.on) : u.pathname === "/api/founding" ? {left: 48, max: 100, members: 52} : {}}); return r.abort(); });
    const cdp = await ctx.newCDPSession(p); await cdp.send("Emulation.setSafeAreaInsetsOverride", {insets: {top: 47, bottom: 34, left: 0, right: 0}}).catch(() => {});
    await p.goto(O + "/"); await p.waitForSelector(".tdy.t6", {timeout: 20000}); await p.waitForTimeout(1500); await shutAll(p); if (pic) await p.waitForTimeout(3000);
    const snap = async k => { if (!pic) return; fs.mkdirSync(SHOTS, {recursive: true}); await p.screenshot({path: path.join(SHOTS, name.replace(/[ ,:]+/g, "-") + "-" + k + "-" + th + ".png")}); };
    await p.tap(".t6ln"); await p.waitForTimeout(800); await snap("1-race-page");
    const links = await p.$$eval(".rpg .rgmore", e => e.map(x => x.innerText.trim()));
    if (S.off){ t(links.join() === "Race fueling and hydration", tag + ": no race day plan here (" + links + ")"); return; }
    if (S.rough) t(!/Predicted|Race pace/.test(await p.$eval(".rpg", e => e.innerText)), tag + ": the race page shows no guess");
    t(links.join() === "Race day plan,Race fueling and hydration", tag + ": both rows on the race page (" + links + ")");
    if (name === "half" && w === 393 && !big) t(await p.$eval(".sheet.rpg", s => s.scrollHeight <= s.clientHeight + 1), tag + ": the race page still fits without scrolling");
    await p.tap('.rpg [data-act="raceplan"]'); await p.waitForSelector(".rdp"); await p.waitForTimeout(700); await snap("2-plan"); if (pic){ await p.evaluate(() => window.scrollTo(0, 9999)); await p.waitForTimeout(500); await snap("4-bottom"); await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(400); }
    const look = () => p.evaluate(() => { const s = document.querySelector(".rdp"), W = innerWidth; const vis = [...s.querySelectorAll("*")].filter(e => !e.closest("svg") && e.offsetParent);
      return {txt: s.innerText, over: vis.filter(e => e.clientWidth && e.scrollWidth > e.clientWidth + 1 && !e.matches(".sr")).map(e => e.className || e.tagName), out: vis.filter(e => !e.matches(".sr") && (e.getBoundingClientRect().right > W + 1 || e.getBoundingClientRect().left < -1)).map(e => e.className || e.tagName), side: document.documentElement.scrollWidth > W + 1,
        segs: [...s.querySelectorAll(".rdp-sec:first-of-type .rdp-card > .rdp-r b")].map(e => e.textContent), rows: s.querySelectorAll(".rdp-t tbody tr").length, open: (s.querySelector(".rdp-all") || {}).open, img: !!s.querySelector("img"), h1: document.querySelectorAll(".view h1").length, small: [...s.querySelectorAll("button,summary")].filter(e => e.getBoundingClientRect().height < 44).length}; });
    let v = await look(); const clean = v => !v.over.length && !v.out.length && !v.side && !v.img && !v.small && !/NaN|undefined|null|Infinity/.test(v.txt);
    t(clean(v), tag + ": fits, no blanks " + JSON.stringify([v.over, v.out, v.side, v.small])); t(!v.open, tag + ": every mile starts closed");
    if (S.rough){ t(S.has.test(v.txt), tag + ": says " + S.has + " in " + v.txt); if (S.segs) t(v.segs.join() === S.segs.join(), tag + ": three parts " + v.segs); t(!/\d:\d\d|Predicted|guess/i.test(v.txt) && !(await p.$(".rdp-all")), tag + ": no finish time, pace or table");
      if (pic) { await p.evaluate(() => scrollTo(0, 0)); } if (name.includes("race day")){ await p.tap('[data-act="back"]'); await p.waitForTimeout(700); await p.tap('.tdy [data-scr="session"]'); await p.waitForTimeout(700); await snap("5-session"); const x = await p.evaluate(() => document.querySelector(".sess").innerText); t(/By feel/.test(x) && !/\d:\d\d ?\/mi|About/.test(x), tag + ": race day's own page gives no pace either: " + x); } return; }
    t(v.txt.includes(metric ? "/km" : "/mi"), tag + ": paces in their own unit"); if (S.segs) t(v.segs.join() === S.segs.join(), tag + ": three parts " + v.segs); if (S.has) t(S.has.test(v.txt), tag + ": says " + S.has);
    await p.tap(".rdp-all summary"); await p.waitForTimeout(400); v = await look(); t(v.open && v.rows === S.rows && clean(v), tag + ": every mile opens, " + v.rows + " rows " + JSON.stringify([v.over, v.out, v.side]));
    if (pic){ await p.evaluate(() => window.scrollBy(0, document.querySelector(".rdp-all").getBoundingClientRect().top - 110)); await p.waitForTimeout(500); await snap("3-mile"); }
    if (w !== 393 || big) return;
    await p.tap('.rdp [data-act="racefuel"]'); await p.waitForTimeout(700); t(await p.evaluate(() => /Per hour/.test(document.querySelector("#app").innerText)), tag + ": race fueling opens");
    await p.tap('[data-act="back"]'); await p.waitForTimeout(700); t(await p.evaluate(() => !!document.querySelector(".rdp-all[open]")), tag + ": back returns to the race day plan, every mile still open");
    await p.tap('[data-act="back"]'); await p.waitForTimeout(700); t(await p.evaluate(() => !!document.querySelector(".tdy.t6")), tag + ": and back to Today");
    if (name === "race day"){ await p.tap('.tdy [data-scr="session"]'); await p.waitForTimeout(700); await snap("5-session"); const x = await p.evaluate(() => document.querySelector("#app").innerText);
      t(/Race day plan/.test(x) && !/slower than goal|Even pace/.test(x), tag + ": race day opens the plan and doesn't give a second set of start paces"); }
  } catch (e){ t(false, tag + ": " + e.message.split("\n")[0]); } finally { await ctx.close(); }
}
const jobs = []; for (const k of Object.keys(SC)) for (const th of ["dark", "light"]) jobs.push([k, 393, th]);
for (const k of ["half", "half km", "marathon 5:00", "first 5K, 65"]) for (const w of [320, 430]) for (const big of [false, true]) jobs.push([k, w, "dark", big]);
await Promise.all([0, 1, 2, 3].map(async () => { while (jobs.length) await run(...jobs.shift()); }));
await b.close(); srv.close(); console.log(bad ? bad + " of " + n + " checks failed" : "all " + n + " race day plan checks passed"); process.exit(bad ? 1 : 0);
