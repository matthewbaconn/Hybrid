// Light mode (Matthew, Dec 5: "fix ... light mode"; "there will be option for system, dark, and light mode right?").
// The light look is worked out from the dark one the first time Light is on (#lightgen in index.html). This opens the main screens in
// Light with a fake member (no live data) and fails when any visible text is hard to read on what's behind it (under 3:1),
// when the page or the tab bar isn't light, or when Dark changes. Run: node tests/light_mode.mjs  (serves this folder itself)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const T = {".html": "text/html", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": T[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(8134);
let bad = 0; const t = (ok, name, extra) => { console.log((ok ? "ok   " : "FAIL ") + name + (ok || !extra ? "" : "\n     " + extra)); if (!ok) bad++; };
// Clock pinned to Wednesday Dec 23, 2026 so the test never depends on the day it runs (on a Saturday the plan has a rest day and no Start button).
const NOW = Date.UTC(2026, 11, 23, 17, 0, 0);
const day = n => { const d = new Date(NOW + n * 864e5); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const profile = {name: "T", goal: "half", start: day(-9), raceDate: day(70), goalSec: 6240, weekly: 20, longest: 8, prDist: "10k", prSec: 2910, weight: 178, goalWeight: 172, lifts: 2, liftExp: "Some", days: [0, 1, 2, 3, 4, 5, 6], longDay: 6};
const health = [1, 2, 3, 4, 5, 0].map(i => ({date: day(-i), sleep_h: 7.6, sleep_score: 82, hrv: 58, rhr: 50, source: "garmin"}));
const b = await chromium.launch();
async function open(theme, acts = []){
  const ctx = await b.newContext({viewport: {width: 390, height: 844}}), p = await ctx.newPage(), errs = [];
  p.on("pageerror", e => errs.push(e.message));
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => { const u = new URL(r.request().url());
    if (u.pathname === "/api/me") return r.fulfill({json: {user: {id: "u1", name: "Tess", email: "t@t.test", terms_at: "2026-11-01T00:00:00Z"}, profile, food: [{id: "f1", date: day(0), meal: "Lunch", name: "Chicken burrito bowl", cal: 640, protein: 42, carbs: 68, fat: 19}, {id: "f2", date: day(-1), meal: "Dinner", name: "Salmon, rice and broccoli", cal: 780, protein: 46, carbs: 74, fat: 30}], activities: acts, done: [], health, weights: [{date: day(-1), lb: 177.6}], features: {ready2: true, ask: true},
      ai: {on: true, asked: true, needs: false, available: true}, coach: true, garmin: {available: true, connected: true, last_push: new Date().toISOString()}, strava: {available: true, connected: true, name: "Tess"}}});
    return r.fulfill({json: {}}); });
  await ctx.addInitScript(off => { const R = Date; class D extends R { constructor(...a){ if (a.length) super(...a); else super(R.now() + off); } static now(){ return R.now() + off; } } window.Date = D; }, NOW - Date.now());
  await ctx.addInitScript(th => { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-ftour", "1"); if (th) localStorage.setItem("hy-theme", th); }, theme);
  await p.goto("http://localhost:8134/index.html"); await p.waitForTimeout(2200);
  return {p, ctx, errs};
}
const TAB = (p, x) => p.evaluate(x => [...document.querySelectorAll("#tabbar button")].find(b => (b.getAttribute("aria-label") || b.textContent).trim().toLowerCase().startsWith(x)).click(), x);
const GO = (p, x) => p.evaluate(x => { const b = document.createElement("button"); b.dataset.act = "go"; b.dataset.scr = x; document.querySelector(".view").appendChild(b); b.click(); }, x);
// every visible piece of text against the first solid colour behind it
const lowText = p => p.evaluate(() => {
  const cv = document.createElement("canvas").getContext("2d");
  const rgba = c => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = "#000"; cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); const d = cv.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const lum = ([r, g, b]) => { const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }; return .2126 * f(r) + .7152 * f(g) + .0722 * f(b); };
  const bgOf = el => { if (el.closest && el.closest("#tabbar [aria-current=\"page\"]") && document.querySelector("#tabbar.lens-on .tb-lens")) return null; /* the red lens slides behind the current tab: a gradient fill, like the skip below */ for (let e = el; e; e = e.parentElement){ const cs = getComputedStyle(e); if (/gradient|url\(/.test(cs.backgroundImage)) return null; const c = rgba(cs.backgroundColor); if (c[3] > 0.6) return c; } return rgba(getComputedStyle(document.body).backgroundColor); };
  const out = [];
  for (const el of document.querySelectorAll("#app *, #tabbar *")){
    if (![...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) continue;
    const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
    if (!r.width || !r.height || r.bottom < 0 || r.top > innerHeight || cs.visibility === "hidden" || +cs.opacity < 0.5 || el.closest("[disabled], .vh, .sr-only, [aria-hidden=\"true\"], .thm-sw")) continue;
    const bg = bgOf(el); if (!bg) continue;
    const fg = rgba(cs.color), L1 = lum(fg), L2 = lum(bg), ratio = (Math.max(L1, L2) + .05) / (Math.min(L1, L2) + .05);
    if (ratio < 3) out.push(el.textContent.trim().slice(0, 30) + " (" + ratio.toFixed(2) + ":1)");
  }
  return out;
});
// More's outer cards (Tinted, Dec 6): the card edge must stay soft. A dark outline came back when the light twin of a border shorthand was
// lost or re-emitted as a colour alone; judge every drawn side as it looks over white, and fail when it is darker than rgb(200,180,180).
const cardEdges = p => p.evaluate(() => {
  const out = [], n = document.querySelectorAll("#app .scards").length;
  for (const el of document.querySelectorAll("#app .scards")){
    const cs = getComputedStyle(el);
    for (const s of ["Top", "Right", "Bottom", "Left"]){
      if (!(parseFloat(cs["border" + s + "Width"]) > 0) || cs["border" + s + "Style"] === "none") continue;
      const c = (cs["border" + s + "Color"].match(/[\d.]+/g) || []).map(Number), a = c.length > 3 ? c[3] : 1, v = c.slice(0, 3).map(x => Math.round(x * a + 255 * (1 - a)));
      if (v[0] < 200 || v[1] < 180 || v[2] < 180) out.push(s.toLowerCase() + " rgb(" + v.join(",") + ")");
    }
  }
  return {n, out};
});
// red-filled buttons and pills (solid or gradient): their label and icon must stay white, or reach 4.5:1 (the generator once turned white to near-black)
const redLabels = p => p.evaluate(() => {
  const cv = document.createElement("canvas").getContext("2d");
  const rgba = c => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = "#000"; cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); const d = cv.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const lum = ([r, g, b]) => { const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }; return .2126 * f(r) + .7152 * f(g) + .0722 * f(b); };
  const isRed = ([r, g, b, a]) => a > 0.9 && r > 100 && r > g * 2 && r > b * 1.6 && r <= 255;
  const redOf = el => { const cs = getComputedStyle(el), cols = [cs.backgroundColor, ...(cs.backgroundImage.match(/rgba?\([^)]*\)/g) || [])].map(rgba);
    if (/gradient/.test(cs.backgroundImage)) return cols.slice(1).filter(isRed).length && cols.slice(1).every(c => c[3] < 0.05 || isRed(c)) ? cols.slice(1).filter(isRed) : null;
    return isRed(cols[0]) ? [cols[0]] : null; };
  const shown = el => { const r = el.getBoundingClientRect(), cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight && cs.visibility !== "hidden" && +cs.opacity >= 0.5 && !el.closest(".vh, .sr-only, #splash, .thm-sw"); };
  const ok = (fg, reds) => (fg[0] > 235 && fg[1] > 235 && fg[2] > 235) || reds.every(rd => { const a = lum(fg), b2 = lum(rd); return (Math.max(a, b2) + .05) / (Math.min(a, b2) + .05) >= 4.5; });
  const out = [], seen = new Set();
  for (const box of document.querySelectorAll("#app *, #tabbar *")){
    const reds = redOf(box); if (!reds || !shown(box)) continue;
    for (const el of [box, ...box.querySelectorAll("*")]){
      if (seen.has(el) || !shown(el) || (el !== box && redOf(el) === null && getComputedStyle(el).backgroundColor !== "rgba(0, 0, 0, 0)")) continue; seen.add(el);
      const cs = getComputedStyle(el), hasText = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
      if (hasText && !ok(rgba(cs.color), reds)) out.push((el.textContent.trim().slice(0, 24) || el.className) + " text " + cs.color);
      if (el instanceof SVGElement && /^(path|circle|rect|line|polyline|polygon|ellipse)$/i.test(el.tagName)){ for (const k of ["stroke", "fill"]){ const v = cs[k]; if (v && v !== "none"){ const c = rgba(v); if (c[3] > 0.2 && !ok(c, reds)) out.push((box.textContent.trim().slice(0, 20) || box.className) + " icon " + k + " " + v); } } }
    }
  }
  return {n: seen.size, out};
});
// visible borders that come out near-black in Light: a faint hairline gone solid black boxes every row in. Narrow on purpose: a side
// counts only when it really draws (width > 0, style not none, mostly opaque) and every colour channel is under 120.
const darkBorders = p => p.evaluate(() => {
  const out = [], rgb = c => (c.match(/[\d.]+/g) || []).map(Number);
  for (const el of document.querySelectorAll("#app *, #tabbar, #tabbar *")){
    const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
    if (!r.width || !r.height || r.bottom < 0 || r.top > innerHeight || cs.visibility === "hidden" || el.closest(".thm-sw, .ww-row, [aria-hidden=\"true\"]")) continue;
    for (const s of ["Top", "Right", "Bottom", "Left"]){
      if (!(parseFloat(cs["border" + s + "Width"]) > 0) || cs["border" + s + "Style"] === "none") continue;
      const c = rgb(cs["border" + s + "Color"]); if (c.length > 3 && c[3] < 0.5) continue;
      if (Math.max(c[0], c[1], c[2]) < 120){ out.push((el.className && String(el.className).slice(0, 24) || el.tagName.toLowerCase()) + " " + s.toLowerCase() + " rgb(" + c.slice(0, 3).join(",") + ")"); break; }
    }
  }
  return out;
});
// outline strokes on cards: Dark draws its cards as filled surfaces with no visible edge, so Light must not box them in with lines
const outlined = p => p.evaluate(() => {
  const out = [];
  for (const el of document.querySelectorAll("#app .card, #app .scard, #app .scards, #app .slist, #app .day")){
    const r = el.getBoundingClientRect(), cs = getComputedStyle(el); if (!r.width || !r.height) continue;
    for (const s of ["Top", "Right", "Bottom", "Left"]){
      if (!(parseFloat(cs["border" + s + "Width"]) > 0) || cs["border" + s + "Style"] === "none") continue;
      // a faint divider between two rows of one list is what Dark draws too (More), not a box
      if (s === "Top" && el.matches(".scard + .scard") && (cs.borderTopColor.match(/[\d.]+/g) || []).slice(0, 3).map(Number).every(v => v >= 200)) continue;
      if (s === "Top" && el.matches(".sx-days > .day + .day")) continue;   // Build 13: the week is one card, its days split by a thin line
      const c = (cs["border" + s + "Color"].match(/[\d.]+/g) || []).map(Number); if ((c.length > 3 ? c[3] : 1) > 0.06){ out.push(String(el.className).slice(0, 28) + " " + s.toLowerCase()); break; }
    }
  }
  return out;
});
// gold is not a Mileset colour: a hue of 35-70 with real saturation is the cream logo run through the light converter
const isGold = c => { const [r, g, b] = (c.match(/[\d.]+/g) || []).map(Number).map(v => v / 255), M = Math.max(r, g, b), m = Math.min(r, g, b), d = M - m; if (!d) return false;
  const l = (M + m) / 2, s = d / (1 - Math.abs(2 * l - 1)); let h = M === r ? ((g - b) / d) % 6 : M === g ? (b - r) / d + 2 : (r - g) / d + 4; h = (h * 60 + 360) % 360; return h >= 35 && h <= 70 && s > 0.4; };
const isRed = c => { const [r, g, b] = (c.match(/[\d.]+/g) || []).map(Number); return r > 150 && g < 90 && b < 100; };   // Mileset Red #A81F23 (color key v3, Dec 21)
// a member who has already trained gets "I did it" as the main (red) button on Today; it must not come out pale
const R = await open("light", [{id: "a1", source: "garmin", type: "run", name: "Easy run", date: day(-2), dist_mi: 4, dur_s: 2400, start: day(-2) + "T07:00:00"}]);
{ const bg = await R.p.evaluate(() => { const e = document.querySelector(".tdy.t6 .t6go"); return e && getComputedStyle(e).backgroundColor; });
  t(bg === "rgb(168, 31, 35)", "Light, Today: the main Start button is solid brand red (#A81F23, Today v6)", String(bg)); }
await R.ctx.close();
{ const ctx = await b.newContext({viewport: {width: 390, height: 844}}), sp = await ctx.newPage();
  await sp.route(/fonts\.|hybrid-api/, r => r.abort()); await ctx.addInitScript(() => localStorage.setItem("hy-theme", "light"));
  await sp.goto("http://localhost:8134/index.html");
  // Dec 28 (Daniel's logo): Light opens as the app icon does, a white M over MILESET on Mileset red
  const c = await sp.evaluate(() => [...["#splash .lg-mark path", "#splash .lg-word path"].map(q => { const e = document.querySelector(q); return e ? getComputedStyle(e).fill : ""; }), getComputedStyle(document.getElementById("splash")).backgroundImage]);
  t(c[0] === "rgb(255, 255, 255)" && c[1] === c[0], "Light, opening: the M and MILESET are one colour, white", c.join(" | "));
  t(/^linear-gradient\(rgb\(165, 31, 34\)/.test(c[2]), "Light, opening: they stand on Mileset red", c.join(" | "));
  // Boss, Dec 28: both black in the dark opening, and MILESET near the bottom of the screen
  const at = await sp.evaluate(() => { document.documentElement.dataset.theme = "dark"; const m = q => { const r = document.querySelector(q).getBoundingClientRect(); return [(r.left + r.width / 2) / innerWidth, (r.top + r.height / 2) / innerHeight].map(v => Math.round(v * 100)); };
    return {ink: ["#splash .lg-mark path", "#splash .lg-word path"].map(q => getComputedStyle(document.querySelector(q)).fill), m: m("#splash .lg-mark"), w: m("#splash .lg-word")}; });
  t(at.ink.every(x => x === "rgb(7, 8, 11)"), "Dark, opening: the M and MILESET are both black", at.ink.join(" | "));
  // Boss picked the brighter red there, so the black MILESET reads; the launch picture is the same red, and light eases from it
  const reds = await sp.evaluate(() => { const g = (e, q) => getComputedStyle(e, q).backgroundImage, s = document.getElementById("splash"), d = [g(s), g(s, "::before")]; document.documentElement.dataset.theme = "light"; return [...d, g(s), g(s, "::before"), getComputedStyle(s, "::before").animationName]; });
  t(/165, 31, 34.*196, 41, 46/.test(reds[0]) && reds[1] === reds[0] && reds[3] === reds[0], "Dark, opening: the brighter red, the same as the launch picture", reds.join(" | "));
  t(/165, 31, 34.*122, 13, 18/.test(reds[2]) && reds[4] === "sp-tone", "Light, opening: eases from the launch picture to the deeper red", reds.join(" | "));
  t(at.m.join() === "50,50" && at.w.join() === "50,92", "Opening: the M in the middle, MILESET at 92% of the height", JSON.stringify(at)); await ctx.close(); }
const L = await open("light");
t(await L.p.evaluate(() => document.documentElement.dataset.theme) === "light", "Light is applied before the app draws");
t(await L.p.evaluate(() => { const c = getComputedStyle(document.body).backgroundColor.match(/\d+/g).map(Number); return c[0] > 220 && c[1] > 220 && c[2] > 220; }), "the page is light");
t(await L.p.evaluate(() => { const c = getComputedStyle(document.getElementById("tabbar")).backgroundColor.match(/[\d.]+/g).map(Number); return c[0] > 200; }), "the tab bar is light");
await TAB(L.p, "plan"); await L.p.waitForTimeout(300);
t(await L.p.evaluate(() => { const c = getComputedStyle(document.querySelector("#tabbar .tb-today .ic")).color.match(/[\d.]+/g).map(Number); return c[0] < 150; }), "off its tab, the Today mark is grey like the other tabs, not white on the light bar");
{ const c = await L.p.evaluate(() => { const m = document.querySelector("#askbar .cav .mark"), g = document.querySelector("#askbar .go"); return [m ? getComputedStyle(m).color : "", g ? getComputedStyle(g).backgroundColor : ""]; });
  t(isRed(c[0]) && !isGold(c[0]), "Light, coach bar: the coach's logo is red", c[0]); t(isRed(c[1]), "Light, coach bar: the send button is red", c[1]); }
let redSeen = 0;
for (const [name, go] of [["Today", p => TAB(p, "today")], ["Plan", p => TAB(p, "plan")], ["Progress", p => TAB(p, "progress")], ["Activities", p => TAB(p, "activities")], ["Food", p => TAB(p, "food")], ["Settings", p => GO(p, "settings")], ["Fuel", p => GO(p, "fuel")], ["Devices and apps", p => GO(p, "set-watch")]]){
  await go(L.p); await L.p.waitForTimeout(600);
  // Tinted (Dec 7): cards stand out from the tinted page by their fill, as in Dark, not by a drawn edge
  if (name === "Plan"){ const f = await L.p.evaluate(() => { const c = document.querySelector("#app .view .pv6-wk");   /* Plan v6 (Dec 22): the This week card */ return [getComputedStyle(document.body).backgroundColor, c ? getComputedStyle(c).backgroundColor : ""]; });
    t(f[0] === "rgb(246, 242, 235)" && f[1] === "rgb(255, 255, 255)", "Light, Plan: a tinted page with white cards that stand out by their fill", f.join(" | ")); }
  if (name === "Activities"){ const ce = await cardEdges(L.p); t(ce.n > 0 && !ce.out.length, "Light, Activities: the outer card edge is soft, not dark (" + ce.n + " cards)", ce.out.slice(0, 4).join(" | ")); }
  if (name === "Today") await L.p.evaluate(() => scrollTo(0, 0));
  if (name === "Plan" || name === "Activities"){ const ol = await outlined(L.p); t(!ol.length, "Light, " + name + ": cards are filled surfaces, not boxed in with outline strokes", ol.slice(0, 6).join(" | ")); }
  if (name === "Today" || name === "Activities"){ const dk = await darkBorders(L.p); t(!dk.length, "Light, " + name + ": no row or bar gets a near-black border", dk.slice(0, 6).join(" | ")); }
  for (const y of [0, 700]){ await L.p.evaluate(y => scrollTo(0, y), y); await L.p.waitForTimeout(150); const low = await lowText(L.p); t(!low.length, "Light, " + name + (y ? " (scrolled)" : "") + ": every piece of text is readable", low.slice(0, 8).join(" | "));
    const red = await redLabels(L.p); redSeen += red.n; t(!red.out.length, "Light, " + name + (y ? " (scrolled)" : "") + ": labels and icons on red fills stay white", red.out.slice(0, 8).join(" | ")); }
}
t(redSeen > 0, "the red-fill check found red buttons to look at (" + redSeen + ")");
await GO(L.p, "settings"); await L.p.waitForTimeout(500);
t(await L.p.$$eval('.thm [data-act="theme"]', x => x.map(b => b.textContent.trim()).join(",")) === "Dark,Light,System", "Settings offers Dark, Light and System");
await L.p.click('.thm [data-v="dark"]'); await L.p.waitForTimeout(300);
t(await L.p.evaluate(() => document.documentElement.dataset.theme === "dark" && !localStorage.getItem("hy-theme")), "picking Dark switches straight back");
t(!L.errs.length, "no page errors in Light" + (L.errs.length ? ": " + L.errs.join(" | ") : ""));
await L.ctx.close();
// Dark (the default) is untouched: same body colour, and the light rules only ever apply under data-theme="light"
const D = await open(null);
t(await D.p.evaluate(() => document.documentElement.dataset.theme) === "dark" && await D.p.evaluate(() => getComputedStyle(document.body).backgroundColor) !== "rgb(255, 255, 255)", "Dark stays the default");
t(await D.p.evaluate(() => [...(document.getElementById("lightgen") || {sheet: {cssRules: []}}).sheet.cssRules].every(r => /data-theme="light"/.test(r.cssText))), "every generated light rule is scoped to Light");
const sys = await b.newContext({viewport: {width: 390, height: 844}, colorScheme: "light"}), sp = await sys.newPage();
await sp.route(/fonts\.|open-meteo|hybrid-api/, r => r.abort()); await sys.addInitScript(() => localStorage.setItem("hy-theme", "system"));
await sp.goto("http://localhost:8134/index.html"); await sp.waitForTimeout(800);
t(await sp.evaluate(() => document.documentElement.dataset.theme) === "light", "System follows a phone set to light");
await D.ctx.close(); await sys.close(); await b.close(); srv.close(); process.exit(bad ? 1 : 0);
