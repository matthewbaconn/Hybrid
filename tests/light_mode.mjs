// Light mode (Matthew, Dec 5: "fix ... light mode"; "there will be option for system, dark, and light mode right?").
// The light look is worked out from the dark one when the app loads (#lightgen in index.html). This opens the main screens in
// Light with a fake member (no live data) and fails when any visible text is hard to read on what's behind it (under 3:1),
// when the page or the tab bar isn't light, or when Dark changes. Run: node tests/light_mode.mjs  (serves this folder itself)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const T = {".html": "text/html", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": T[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(8134);
let bad = 0; const t = (ok, name, extra) => { console.log((ok ? "ok   " : "FAIL ") + name + (ok || !extra ? "" : "\n     " + extra)); if (!ok) bad++; };
const day = n => { const d = new Date(Date.now() + n * 864e5); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const profile = {name: "T", goal: "half", start: day(-9), raceDate: day(70), goalSec: 6240, weekly: 20, longest: 8, prDist: "10k", prSec: 2910, weight: 178, goalWeight: 172, lifts: 2, liftExp: "Some", days: [0, 1, 2, 3, 4, 5, 6], longDay: 6};
const health = [1, 2, 3, 4, 5, 0].map(i => ({date: day(-i), sleep_h: 7.6, sleep_score: 82, hrv: 58, rhr: 50, source: "garmin"}));
const b = await chromium.launch();
async function open(theme){
  const ctx = await b.newContext({viewport: {width: 390, height: 844}}), p = await ctx.newPage(), errs = [];
  p.on("pageerror", e => errs.push(e.message));
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => { const u = new URL(r.request().url());
    if (u.pathname === "/api/me") return r.fulfill({json: {user: {id: "u1", name: "Tess", email: "t@t.test", terms_at: "2026-11-01T00:00:00Z"}, profile, activities: [], done: [], health, weights: [{date: day(-1), lb: 177.6}], features: {ready2: true},
      ai: {on: true, asked: true, needs: false, available: true}, coach: true, garmin: {available: true, connected: true, last_push: new Date().toISOString()}, strava: {available: true, connected: true, name: "Tess"}}});
    return r.fulfill({json: {}}); });
  await ctx.addInitScript(th => { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-ftour", "1"); if (th) localStorage.setItem("hy-theme", th); }, theme);
  await p.goto("http://localhost:8134/index.html"); await p.waitForTimeout(2200);
  return {p, ctx, errs};
}
const TAB = (p, x) => p.evaluate(x => [...document.querySelectorAll("#tabbar button")].find(b => b.textContent.trim().toLowerCase().startsWith(x)).click(), x);
const GO = (p, x) => p.evaluate(x => { const b = document.createElement("button"); b.dataset.act = "go"; b.dataset.scr = x; document.querySelector(".view").appendChild(b); b.click(); }, x);
// every visible piece of text against the first solid colour behind it
const lowText = p => p.evaluate(() => {
  const cv = document.createElement("canvas").getContext("2d");
  const rgba = c => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = "#000"; cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); const d = cv.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const lum = ([r, g, b]) => { const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }; return .2126 * f(r) + .7152 * f(g) + .0722 * f(b); };
  const bgOf = el => { for (let e = el; e; e = e.parentElement){ const cs = getComputedStyle(e); if (/gradient|url\(/.test(cs.backgroundImage)) return null; const c = rgba(cs.backgroundColor); if (c[3] > 0.6) return c; } return rgba(getComputedStyle(document.body).backgroundColor); };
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
const L = await open("light");
t(await L.p.evaluate(() => document.documentElement.dataset.theme) === "light", "Light is applied before the app draws");
t(await L.p.evaluate(() => { const c = getComputedStyle(document.body).backgroundColor.match(/\d+/g).map(Number); return c[0] > 220 && c[1] > 220 && c[2] > 220; }), "the page is light");
t(await L.p.evaluate(() => { const c = getComputedStyle(document.getElementById("tabbar")).backgroundColor.match(/[\d.]+/g).map(Number); return c[0] > 200; }), "the tab bar is light");
for (const [name, go] of [["Today", p => TAB(p, "today")], ["Plan", p => TAB(p, "plan")], ["Progress", p => TAB(p, "progress")], ["More", p => TAB(p, "more")], ["Settings", p => GO(p, "settings")], ["Fuel", p => GO(p, "fuel")], ["Devices and apps", p => GO(p, "set-watch")]]){
  await go(L.p); await L.p.waitForTimeout(600);
  if (name === "More"){ const ce = await cardEdges(L.p); t(ce.n > 0 && !ce.out.length, "Light, More: the outer card edge is soft, not dark (" + ce.n + " cards)", ce.out.slice(0, 4).join(" | ")); }
  for (const y of [0, 700]){ await L.p.evaluate(y => scrollTo(0, y), y); await L.p.waitForTimeout(150); const low = await lowText(L.p); t(!low.length, "Light, " + name + (y ? " (scrolled)" : "") + ": every piece of text is readable", low.slice(0, 8).join(" | ")); }
}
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
