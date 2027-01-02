// Workout screens wear Mileset colors only (Matthew, Jan 1, 2027: "for the workout starting make sure its mileset colors").
// Green, yellow and blue belong to stats (the locked color key), never to a workout in progress. Walks every guided screen, dark and
// light: strength (a set, a hold, the rest, paused, the Sets page, ended early, done), timed rounds (get ready, work, rest, a part
// waiting for Done, ended early, done), the warm-up, and a run (warm up, work, recover, paused, Finish early?, cool down). Each
// visible color must be red, cream, stone or night; each main button Mileset red with words that read (4.5 to 1).
// Run: node tests/workout_colors.mjs   (serves this folder itself; SHOTS=<folder> saves a picture of every screen)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), ".."), PORT = 8297, SHOTS = process.env.SHOTS;
const T = {".html": "text/html", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": T[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(PORT);
let bad = 0; const t = (ok, name, extra) => { console.log((ok ? "ok   " : "FAIL ") + name + (ok || !extra ? "" : "\n     " + extra)); if (!ok) bad++; };
const NOW = new Date("2027-01-07T15:00:00"), day = n => { const d = new Date(NOW.getTime() + n * 864e5); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const KEY = day(0) + "-0";
const LIFT = {type: "lift", title: "Strength · lower body", steps: [["Back squat 2 × 5"], ["Plank 1 × 45 s"]]};
const ROUNDS = {type: "cardio", title: "Circuit · 25 min", min: 25, steps: [["Warm up: 5 min brisk walk or easy cardio"], ["2 rounds, 40 s on and 20 s off: bodyweight squats · push-ups"], ["Cool down: 3 min easy walk"]]};
const HYROX = {type: "hyrox", title: "HYROX intervals · 2 rounds", min: 45, steps: [["2 rounds: 1 km run at race effort, then one station"], ["Rotate stations: SkiErg 500 m · sled push 2 × 25 m"]]};
const RUN = {type: "workout", title: "Intervals · 4 mi", mi: 4, steps: [["Warm up 1 mi easy", 1, "E"], ["3 × 800 m at 5K pace, 2 min easy between", 1.5, "I"], ["Cool down 1 mi easy", 1, "E"]]};
const profile = {name: "T", goal: "half", start: day(-10), raceDate: day(70), goalSec: 6240, weekly: 20, longest: 8, prDist: "10k", prSec: 2910, weight: 178, goalWeight: 172, lifts: 2, liftExp: "Some", days: [0, 1, 2, 3, 4, 5, 6], longDay: 6};
/* every visible color inside the workout screen: the words, fills and borders a person sees */
const LOOK = () => { const el = document.querySelector("#gtimer, #player"); if (!el) return null;
  const cv = document.createElement("canvas"); cv.width = cv.height = 1; const cx = cv.getContext("2d", {willReadFrequently: true});
  const rgb = c => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); return [...cx.getImageData(0, 0, 1, 1).data]; };
  const off = c => { const [r, g, b, a] = rgb(c); if (a < 20) return false; const hi = Math.max(r, g, b), lo = Math.min(r, g, b), s = hi ? (hi - lo) / hi : 0; if (s < .25 || hi < 40) return false;
    let h = hi === r ? ((g - b) / (hi - lo)) % 6 : hi === g ? (b - r) / (hi - lo) + 2 : (r - g) / (hi - lo) + 4; h = (h * 60 + 360) % 360; return h > 20 && h < 340; };
  const lum = c => { const f = rgb(c).slice(0, 3).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * f[0] + .7152 * f[1] + .0722 * f[2]; };
  const con = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
  const wrong = [], red = rgb("#A81F23").join();
  for (const e of [el, ...el.querySelectorAll("*")]){ const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue; const c = getComputedStyle(e);
    const seen = [["words", c.color, [...e.childNodes].some(n => n.nodeType === 3 && n.data.trim()) || e.tagName === "svg"], ["fill", c.backgroundColor, true], ["border", c.borderTopColor, parseFloat(c.borderTopWidth) > 0]];
    for (const [k, v, on] of seen) if (on && off(v)) wrong.push(k + " " + v + " on " + (e.className.baseVal ?? e.className ?? e.tagName) + ' "' + e.textContent.trim().slice(0, 30) + '"'); }
  for (const m of el.querySelectorAll(".gt-main, .pl-end")){ const c = getComputedStyle(m); if (rgb(c.backgroundColor).join() !== red) wrong.push('button "' + m.textContent + '" is ' + c.backgroundColor + ", not Mileset red"); if (con(c.color, c.backgroundColor) < 4.5) wrong.push('button "' + m.textContent + '" words are hard to read'); }
  const bar = el.querySelector(".gt-prog i"); if (bar && con(getComputedStyle(bar).backgroundColor, getComputedStyle(el).backgroundColor) < 3) wrong.push("the progress line is hard to see");
  return wrong; };
const b = await chromium.launch();
for (const theme of ["dark", "light"]){
  const open = async sess => { const ctx = await b.newContext({viewport: {width: 393, height: 852}, deviceScaleFactor: SHOTS ? 2 : 1, colorScheme: theme, reducedMotion: "reduce"}), p = await ctx.newPage(), errs = [];
    p.on("pageerror", e => errs.push(e.message)); await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
    await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => { const u = new URL(r.request().url());
      if (u.pathname === "/api/me") return r.fulfill({json: {user: {id: "u1", name: "Tess", email: "t@t.test", terms_at: "2026-11-01T00:00:00Z", created: day(-20)}, profile: {...profile, custom: {[KEY]: sess}}, activities: [], done: [], food: [], checkins: [], weights: [], features: {eachset: true}, ai: {on: false, asked: true, needs: false, available: false}, coach: false}});
      return r.fulfill({json: {}}); });
    await ctx.addInitScript(th => { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-ftour", "1"); localStorage.setItem("hy-theme", th); }, theme);
    await p.clock.install({time: NOW}); await p.goto("http://localhost:" + PORT + "/index.html"); await p.clock.runFor(2500); await p.waitForTimeout(300); await p.clock.runFor(1500);
    return {ctx, p, errs}; };
  let n = 0; const look = async (p, name) => { await p.clock.runFor(400); const w = await p.evaluate(LOOK); t(w && !w.length, theme + ": " + name, w ? [...new Set(w)].slice(0, 6).join("\n     ") : "the workout screen isn't open");
    if (SHOTS) await p.screenshot({path: SHOTS + "/" + theme + "-" + String(++n).padStart(2, "0") + "-" + name.replace(/[^a-z0-9]+/gi, "-") + ".png"}); };
  const gt = (p, k) => p.click('#gtimer [data-gt="' + k + '"]'), pl = (p, k) => p.click('#player [data-pl="' + k + '"]');
  const act = async (p, a) => { await p.evaluate(([a, k]) => { const b = document.createElement("button"); b.dataset.act = a; b.dataset.key = k; document.querySelector(".view").appendChild(b); b.click(); b.remove(); }, [a, KEY]); await p.clock.runFor(400);
    if (!await p.$("#gtimer, #player")) throw new Error(a + " did not open the workout screen"); };
  const kick = p => p.evaluate(() => (document.querySelector("#gtimer .gt-now small, #player .pl-now small") || {textContent: ""}).textContent.replace(/[ ·]*round.*?(\d+ of \d+)/i, "").trim() || "Work");

  { const {ctx, p, errs} = await open(LIFT); await act(p, "gtstart");
    await look(p, "strength, a set"); await gt(p, "pause"); await look(p, "strength, paused"); await gt(p, "pause");
    await gt(p, "sheet"); await look(p, "strength, the Sets page"); await gt(p, "back");
    await gt(p, "done"); await look(p, "strength, resting"); await gt(p, "end"); await look(p, "strength, ended early"); await gt(p, "goon");
    await gt(p, "skip"); await gt(p, "done"); await gt(p, "skip"); await look(p, "strength, a hold to start"); await gt(p, "hold"); await look(p, "strength, holding"); await p.clock.runFor(46000); await look(p, "strength, workout done");
    await gt(p, "nosave"); await act(p, "wustart"); await look(p, "warm-up, get ready"); await gt(p, "skip"); await look(p, "warm-up, a move"); await gt(p, "end"); await look(p, "warm-up, ended");
    t(!errs.length, theme + ": no page errors in strength", errs.join()); await ctx.close(); }

  { const {ctx, p, errs} = await open(ROUNDS); await act(p, "gtstart"); const seen = {};
    for (let i = 0; i < 14 && !(await p.$("#gtimer .gt-end")); i++){ const k = await kick(p); if (!seen[k]){ seen[k] = 1; await look(p, "timed rounds, " + k); } await gt(p, "skip"); }
    await look(p, "timed rounds, workout done"); t(Object.keys(seen).length >= 4, theme + ": the rounds had each kind of part", Object.keys(seen).join());
    t(!errs.length, theme + ": no page errors in timed rounds", errs.join()); await ctx.close(); }

  { const {ctx, p, errs} = await open(HYROX); await act(p, "gtstart"); await gt(p, "skip"); await look(p, "HYROX, a part that waits for Done"); await gt(p, "end"); await look(p, "HYROX, ended early");
    t(!errs.length, theme + ": no page errors in HYROX", errs.join()); await ctx.close(); }

  { const {ctx, p, errs} = await open(RUN); await act(p, "play"); const seen = {}; await pl(p, "end"); if (await p.$('#player [data-pl="endyes"]')){ await look(p, "run, Finish early?"); await pl(p, "endno"); }
    for (let i = 0; i < 30; i++){ const k = await kick(p); if (!seen[k]){ seen[k] = 1; await look(p, "run, " + k); } if (await p.evaluate(() => /Last step/.test(document.querySelector("#player").textContent))) break; await pl(p, "next"); }
    await pl(p, "pause"); await look(p, "run, paused"); t(Object.keys(seen).length >= 3, theme + ": the run had its warm-up, work and recovery", Object.keys(seen).join());
    t(!errs.length, theme + ": no page errors in a run", errs.join()); await ctx.close(); }
}
await b.close(); srv.close();
console.log(bad ? bad + " failed" : "all good"); process.exit(bad ? 1 : 0);
