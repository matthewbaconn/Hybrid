// Every slide-up sheet uses the same rounded look as Change workout (Dec 11, Matthew: "make sure everything in slide ups
// like that are rounded and not squared off, so they match"). Opens each sheet in Light and Dark, then fails on any filled
// or outlined box, field or button whose corners are under 10px, on a text field with no fill and no outline, or on a
// sheet that does not open. SHOTS=dir saves a picture of each sheet.
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
import "../plan.js";
const HP = globalThis.HP;
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const T = {".html": "text/html", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json", ".webp": "image/webp"};
const PORT = 8171, SHOTS = process.env.SHOTS;
if (SHOTS) fs.mkdirSync(SHOTS, {recursive: true});
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": T[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(PORT);
const day = n => { const d = new Date(Date.now() + n * 864e5); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const TODAY = day(0), monday = n => { const d = new Date(Date.now() + n * 864e5); return day(n - (d.getDay() + 6) % 7); };
const base = {name: "T", goal: "half", start: monday(-9), raceDate: day(70), goalSec: 6240, weekly: 20, longest: 8, prDist: "10k", prSec: 2910, weight: 178, goalWeight: 172, lifts: 2, liftExp: "Some", days: [0,1,2,3,4,5,6], longDay: 6};
const plan0 = HP.buildPlan(base, TODAY), days = plan0.weeks.flatMap(w => w.days).filter(d => d.date > TODAY && d.date <= day(13));
const keyOf = type => { for (const d of days){ const i = d.sessions.findIndex(s => s.type === type); if (i >= 0) return d.date + "-" + i; } return null; };
const ME = {user: {id: "u1", name: "Tess", email: "t@t.test", terms_at: "2026-11-01T00:00:00Z"}, profile: base, activities: [{id: "a-run", source: "manual", date: day(-1), start_local: day(-1) + "T07:00:00", type: "run", name: "Morning Run", mi: 5, minutes: 42}], done: [], health: [], weights: [],
  features: {ready2: true, ask: true, rename: true}, ai: {on: true, asked: true, needs: false, available: true}, coach: true,
  garmin: {available: true, connected: false, last_push: null}, strava: {available: true, connected: false}};
const SHEETS = {
  change: {act: "chgopen", key: keyOf("easy")},
  move: {act: "mvopen", date: days[2].date},
  pause: {act: "pauseopen"},
  newworkout: {act: "mywnew"},
  foodadd: {act: "faddopen"},
  racesearch: {act: "racefind"},
  coach: {act: "askopen"},
  rings: {act: "ringsopen"},
  install: {act: "naskapp"},
  upgrade: {act: "webupgrade", f: "coach"},
  delete: {act: "delacct"},
  doc: {act: "doc", k: "terms"},
  whatsnew: {act: "wnopen"},
  editrun: {act: "aedit", id: "a-run"},
  share: {act: "ashare", id: "a-run"},
};
const b = await chromium.launch(); const out = {};
for (const theme of ["light", "dark"]) for (const [name, js] of Object.entries(SHEETS)) {
  const ctx = await b.newContext({viewport: {width: 390, height: 844}, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: theme}), p = await ctx.newPage(), errs = [];
  p.on("pageerror", e => errs.push(e.message));
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => { const pn = new URL(r.request().url()).pathname; r.fulfill({json: pn === "/api/me" ? ME : {}}); });
  await ctx.addInitScript(([th]) => { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-ftour", "1"); localStorage.setItem("hy-theme", th); }, [theme]);
  await p.goto("http://localhost:" + PORT + "/index.html"); await p.waitForTimeout(1800);
  try { await p.evaluate(d => { const b = document.createElement("button"); for (const [k, v] of Object.entries(d)) b.dataset[k] = v; (document.querySelector(".view") || document.body).appendChild(b); b.click(); }, js); } catch (e) { errs.push("open: " + e.message); }
  await p.waitForTimeout(900);
  const r = await p.evaluate(() => {
    const sh = [...document.querySelectorAll(".sheet")].pop(); if (!sh) return null;
    const cs = e => getComputedStyle(e), alpha = c => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return 0; const v = m[1].split(",").map(Number); return v.length > 3 ? v[3] : 1; };
    const sheetBg = cs(sh).backgroundColor, flagged = [];
    for (const e of sh.querySelectorAll("*")) {
      if (e.closest("svg")) continue;
      if (e.closest(".pw-tb") && e.getAttribute("role") !== "table") continue;   // Free/Pro table (#764): the Pro column's cells make one shaded column, rounded at its top and bottom cells only
      const s = cs(e), rc = e.getBoundingClientRect();
      if (rc.width < 24 || rc.height < 18 || s.visibility === "hidden" || s.display === "none" || +s.opacity === 0) continue;
      const fill = alpha(s.backgroundColor) > 0.02 && s.backgroundColor !== sheetBg;
      const line = ["Top","Right","Bottom","Left"].filter(k => parseFloat(s["border"+k+"Width"]) > 0 && alpha(s["border"+k+"Color"]) > 0.05).length;
      const ctl = /^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(e.tagName) || e.classList.contains("btn");
      if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.tagName) && !/checkbox|radio|range|file|hidden/.test(e.type || "") && !fill && !line && !e.closest(".ask-f,.apl-row,.apl-name") && !e.classList.contains("apl-name")) { flagged.push({tag: e.tagName.toLowerCase(), id: e.id, cls: "", txt: (e.value || e.placeholder || "").slice(0, 30), rad: -1, w: Math.round(rc.width), h: Math.round(rc.height), loose: true}); continue; }
      if (!(fill || line >= 3 || (ctl && (fill || line)))) continue;
      const rad = Math.min(...["TopLeft","TopRight","BottomLeft","BottomRight"].map(k => parseFloat(s["border"+k+"Radius"]) || 0));
      const par = e.parentElement, ps = par && cs(par), grouped = ps && ps.overflow !== "visible" && parseFloat(ps.borderTopLeftRadius) >= 12;
      if (rad < 10 && !(grouped && rad === 0)) flagged.push({tag: e.tagName.toLowerCase(), cls: (e.className && e.className.baseVal === undefined ? e.className : "").slice(0, 40), id: e.id, txt: (e.textContent || e.placeholder || "").trim().slice(0, 30), rad, w: Math.round(rc.width), h: Math.round(rc.height), fill, line});
    }
    const s0 = cs(sh); return {sheetTop: parseFloat(s0.borderTopLeftRadius), full: sh.classList.contains("svb"), flagged};   // the Run complete screen (Save run B) is full screen: no sheet corners
  });
  if (SHOTS && r) await p.screenshot({path: path.join(SHOTS, theme + "-" + name + ".png")}); if (SHOTS && r) await p.locator(".sheet").last().screenshot({path: path.join(SHOTS, "s-" + theme + "-" + name + ".png")}).catch(() => {});
  out[theme + "/" + name] = {r, errs: errs.slice(0, 2)};
  await ctx.close();
}
await b.close(); srv.close();
let bad = 0;
for (const [k, v] of Object.entries(out)) {
  if (!v.r) { bad++; console.log("FAIL " + k + ": sheet did not open " + (v.errs.join(" | ") || "")); continue; }
  if (v.r.sheetTop < 16 && !v.r.full) { bad++; console.log("FAIL " + k + ": sheet top corners " + v.r.sheetTop + "px"); }
  for (const f of v.r.flagged) { bad++; console.log("FAIL " + k + ": " + (f.loose ? "field with no fill or outline" : "square corners " + f.rad + "px") + " on <" + f.tag + (f.cls ? " ." + String(f.cls).trim().split(/\s+/).join(".") : "") + "> " + JSON.stringify(f.txt)); }
  if (v.errs.length) { bad++; console.log("FAIL " + k + ": page error " + v.errs.join(" | ")); }
}
const n = Object.keys(out).length;
console.log(bad ? bad + " problem(s) across " + n + " sheet views" : "ok: " + n + " sheet views (" + Object.keys(SHEETS).length + " sheets, light and dark) all rounded");
process.exit(bad ? 1 : 0);
