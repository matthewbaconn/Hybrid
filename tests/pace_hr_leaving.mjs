// Pace vs heart rate card and the "why are you leaving?" box (Dec 15, 2026, Matthew: "Add all three"). A fake member,
// no live data, no real account. Checks:
//   - Progress shows the card for a runner: easy runs faster at a lower heart rate say "Getting fitter", with a chart
//   - a metric member sees /km, a member whose runs have no heart rate sees the empty note, a non-runner sees no card
//   - the card fits a 375-wide phone in Dark and Light, with no page errors
//   - the delete sheet has the optional box; with it empty the delete request is exactly as before (no body); with an
//     answer it sends {reason}; if that request fails, the app deletes again without the answer and the account still goes
// Pictures go to SHOTS (default e2e-shots/iphone-matrix/pace-hr). Run: node tests/pace_hr_leaving.mjs (serves this folder)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const SHOTS = process.env.SHOTS || path.join(root, "e2e-shots/iphone-matrix/pace-hr"); fs.mkdirSync(SHOTS, {recursive: true});
const T = {".html": "text/html", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": T[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(8137);
let bad = 0; const t = (ok, name, extra) => { console.log((ok ? "ok   " : "FAIL ") + name + (ok || !extra ? "" : "\n     " + extra)); if (!ok) bad++; };
const day = n => { const d = new Date(Date.now() + n * 864e5); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const profile = {name: "T", goal: "half", start: day(-90), raceDate: day(40), goalSec: 6240, weekly: 20, longest: 8, prDist: "10k", prSec: 2910, weight: 178, lifts: 2, liftExp: "Some", days: [0, 1, 2, 3, 4, 5, 6], longDay: 6};
// 12 weeks of easy runs, 3 a week: 11:10 a mile at 152 bpm at the start, 10:30 at 144 now (fitter)
const runsFit = (hr = true) => { const out = []; for (let w = 0; w < 12; w++) for (const k of [1, 3, 5]){ const n = 83 - w * 7 - k; if (n < 1) continue;
  const f = w / 11, pace = 670 - 40 * f, mi = k === 5 ? 6 : 4, a = {id: "r" + w + k, source: "garmin", date: day(-n), start_local: day(-n) + "T06:40:00", type: "run", name: "Easy run", mi, minutes: Math.round(mi * pace / 6) / 10};
  if (hr) a.avg_hr = Math.round(152 - 8 * f); out.push(a); } return out; };
const lifts = [1, 3, 5, 8].map(n => ({id: "l" + n, source: "garmin", date: day(-n), type: "lift", name: "Strength", minutes: 45}));
const b = await chromium.launch();
async function open({theme = "", acts = [], metric = false, w = 375, h = 812, prof = profile} = {}){
  const ctx = await b.newContext({viewport: {width: w, height: h}, deviceScaleFactor: 2, reducedMotion: "reduce"}), p = await ctx.newPage(), errs = [], dels = [];
  let failFirst = false; if (process.env.TALL) await p.setViewportSize({width: w, height: 1400});
  p.on("pageerror", e => errs.push(e.message));
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => { const u = new URL(r.request().url()), m = r.request().method();
    if (u.pathname === "/api/me") return r.fulfill({json: {user: {id: "u1", name: "Tess", email: "t@t.test", terms_at: "2026-11-01T00:00:00Z", created: "2026-09-01T00:00:00Z"}, profile: prof, food: [], activities: acts, done: [], health: [], weights: [], features: {},
      settings: metric ? {units_pref: "metric"} : {}, ai: {on: false, asked: true, needs: false, available: false}, coach: false, garmin: {available: true, connected: true, last_push: new Date().toISOString()}, strava: {available: true, connected: false}}});
    if (m === "DELETE" && u.pathname === "/api/account"){ const body = r.request().postData(); dels.push(body);
      if (failFirst && dels.length === 1) return r.fulfill({status: 400, json: {error: "Bad request."}});
      return r.fulfill({json: {ok: true}}); }
    return r.fulfill({json: {}}); });
  await ctx.addInitScript(th => { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-ftour", "1"); if (th) localStorage.setItem("hy-theme", th); }, theme);
  await p.goto("http://localhost:8137/index.html"); await p.waitForTimeout(2200);
  return {p, ctx, errs, dels, failFirst: v => failFirst = v};
}
const TAB = (p, x) => p.evaluate(x => { const b = document.querySelector('#tabbar button[data-tab="' + x + '"]'); if (!b) throw new Error("no " + x + " tab"); b.click(); }, x);
const GO = (p, x) => p.evaluate(x => { const b = document.createElement("button"); b.dataset.act = "go"; b.dataset.scr = x; document.querySelector(".view").appendChild(b); b.click(); }, x);
const card = p => p.evaluate(() => { const c = document.querySelector(".phr"); if (!c) return null; c.scrollIntoView({block: "center"}); const r = c.getBoundingClientRect();
  return {text: c.innerText.replace(/\s+/g, " "), left: r.left, right: r.right, sw: document.documentElement.scrollWidth, iw: innerWidth, svg: !!c.querySelector("svg.tc-s"),
    over: [...c.querySelectorAll("*")].filter(e => { const q = e.getBoundingClientRect(); return q.width && (q.right > r.right + 1 || q.left < r.left - 1); }).length}; });
try {
  for (const theme of ["dark", "light"]){
    const s = await open({theme, acts: runsFit().concat(lifts)});
    await TAB(s.p, "training"); await s.p.waitForTimeout(700);
    for (let k = 0; k < 3; k++){ const open_ = await s.p.evaluate(() => { const x = document.querySelector('.back [data-act="close"], .back .x, .back [aria-label="Close"]'); if (x){ x.click(); return true; } return !!document.querySelector(".back"); }); if (!open_) break; await s.p.keyboard.press("Escape"); await s.p.waitForTimeout(600); }
    const c = await card(s.p);
    t(c && /Pace vs heart rate/.test(c.text) && /Getting fitter\./.test(c.text) && /faster at \d+ bpm lower/.test(c.text) && c.svg, theme + ": runner sees the card, Getting fitter, a chart", c && c.text);
    t(c && /\/mi|per mi/.test(c.text) && !/NaN|undefined|null|Infinity/.test(c.text), theme + ": miles, no broken numbers", c && c.text);
    t(c && c.left >= 0 && c.right <= c.iw && c.sw <= c.iw && c.over === 0, theme + ": fits a 375-wide phone, nothing sticks out", JSON.stringify(c));
    await s.p.waitForTimeout(300);
    await s.p.waitForTimeout(1200);
    try {
      const bx = await s.p.evaluate(() => { const c = document.querySelector(".phr"); c.scrollIntoView({block: "start"}); const r = c.getBoundingClientRect(); return {top: r.top, h: r.height, iw: innerWidth, ih: innerHeight}; });
      await s.p.waitForTimeout(800);
      const y = Math.max(0, bx.top - 8), hh = Math.min(bx.h + 16, bx.ih - y);
      console.log("     card box " + JSON.stringify(bx));
      await s.p.screenshot({path: path.join(SHOTS, "pace-hr-card-" + theme + ".png"), ...(hh > 40 ? {clip: {x: 0, y, width: bx.iw, height: hh}} : {})});
    } catch(e){ console.log("     picture: " + e.message); }
    await s.p.screenshot({path: path.join(SHOTS, "pace-hr-screen-" + theme + ".png")});
    // the delete sheet with the box
    await GO(s.p, "set-account"); await s.p.waitForTimeout(500);
    await s.p.evaluate(() => document.querySelector('[data-act="delacct"]').click()); await s.p.waitForTimeout(600);
    const box = await s.p.evaluate(() => { const ta = document.getElementById("del-why"), sh = document.querySelector(".del-sheet"); if (!ta || !sh) return null; const r = ta.getBoundingClientRect();
      return {lbl: ta.closest("label").innerText.replace(/\s+/g, " "), max: ta.maxLength, w: r.width, fs: parseFloat(getComputedStyle(ta).fontSize), btnAfter: !!(ta.compareDocumentPosition(sh.querySelector('[data-act="delacctgo"]')) & 4)}; });
    t(box && /Why are you leaving\? Optional/.test(box.lbl) && box.max === 300 && box.w > 250 && box.fs >= 16 && box.btnAfter, theme + ": delete sheet has the optional box above the Delete button (16px text, so iPhone doesn't zoom)", JSON.stringify(box));
    await s.p.fill("#del-why", "Training for a marathon with my coach now");
    await s.p.evaluate(() => document.activeElement.blur()); await s.p.waitForTimeout(300);
    const sh = await s.p.$(".del-sheet"); if (sh) await sh.screenshot({path: path.join(SHOTS, "leaving-box-" + theme + ".png")});
    t(s.errs.length === 0, theme + ": no page errors", s.errs.join(" | "));
    await s.ctx.close();
  }
  // metric, no heart rate, not a runner
  const m = await open({acts: runsFit(), metric: true}); await TAB(m.p, "training"); await m.p.waitForTimeout(700);
  const mc = await card(m.p);
  t(mc && /\/km|per km/.test(mc.text) && !/\/mi\b|per mi\b/.test(mc.text) && /km/.test(mc.text), "metric member sees km", mc && mc.text);
  await m.ctx.close();
  const n = await open({acts: runsFit(false)}); await TAB(n.p, "training"); await n.p.waitForTimeout(700);
  const nc = await card(n.p);
  t(nc && /show up here/.test(nc.text) && !nc.svg, "runs with no heart rate: a short note, no chart", nc && nc.text);
  await n.ctx.close();
  const few = await open({acts: runsFit().filter(a => a.date >= day(-20))}); await TAB(few.p, "training"); await few.p.waitForTimeout(700);
  const fc = await card(few.p);
  t(fc && /Keep going/.test(fc.text) && !/Getting fitter|cost more|steady/.test(fc.text), "only recent runs: Keep going, no verdict yet", fc && fc.text);
  await few.ctx.close();
  const lp = {...profile, goal: "strength", raceDate: null, weekly: 0, longest: 0, prDist: null, prSec: null};
  const nr = await open({acts: lifts, prof: lp}); await TAB(nr.p, "training"); await nr.p.waitForTimeout(700);
  t(!(await card(nr.p)), "a member who doesn't run sees no card");
  await nr.ctx.close();
  // delete: empty box sends no body; an answer sends {reason}; a failed send deletes again without it
  const del = async (why, failFirst) => { const s = await open(); s.failFirst(failFirst); await GO(s.p, "set-account"); await s.p.waitForTimeout(400);
    await s.p.evaluate(() => document.querySelector('[data-act="delacct"]').click()); await s.p.waitForTimeout(400);
    if (why != null) await s.p.fill("#del-why", why);
    await s.p.evaluate(() => document.querySelector('[data-act="delacctgo"]').click()); await s.p.waitForTimeout(1500);
    const out = {dels: s.dels, toast: await s.p.evaluate(() => document.body.innerText.includes("Your account and data are deleted.")), errs: s.errs}; await s.ctx.close(); return out; };
  const d1 = await del(null, false);
  t(d1.dels.length === 1 && !d1.dels[0] && d1.toast, "empty box: one delete, no body, same as before", JSON.stringify(d1));
  const d2 = await del("   ", false);
  t(d2.dels.length === 1 && !d2.dels[0] && d2.toast, "spaces only: treated as empty", JSON.stringify(d2));
  const d3 = await del("Too many emails", false);
  t(d3.dels.length === 1 && JSON.parse(d3.dels[0]).reason === "Too many emails" && d3.toast, "an answer goes with the delete", JSON.stringify(d3));
  const d4 = await del("Too many emails", true);
  t(d4.dels.length === 2 && d4.dels[0] && !d4.dels[1] && d4.toast, "if the delete with the answer fails, it deletes again without it and still finishes", JSON.stringify(d4));
} catch(e){ console.log("FAIL " + (e && e.stack || e)); bad++; }
finally { await b.close(); srv.close(); }
console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
