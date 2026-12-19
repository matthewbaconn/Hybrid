// Light, Dark or System switch on milesetapp.com (Matthew, Dec 6, 2026: Option A, the three-way pill next to the top menu).
// On the homepage, a tool page and a comparison page, for each of System on a dark device, System on a light device, Light
// picked on a dark device and Dark picked on a light device, this checks:
//   1. html[data-theme] is already right before the first paint (captured the moment <body> is parsed, before theme.js runs)
//   2. the background really is light or dark
//   3. a choice made with the pill survives a reload (it is clicked on one load and checked on the next)
//   4. the app screenshot twins load -light.webp in light and never in dark, whatever the device says
//   5. the pill's aria-checked matches the choice, and the browser bar colour (theme-color) follows it
// Serves home/ itself and blocks every other request. Run: node tests/site_theme.mjs
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const repo = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const root = path.join(repo, "home");
const T = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".woff2": "font/woff2", ".png": "image/png", ".webp": "image/webp", ".jpg": "image/jpeg", ".svg": "image/svg+xml"};
const PORT = 8139;
const srv = http.createServer((q, r) => {
  let p = decodeURIComponent(q.url.split("?")[0]); if (p === "/") p = "/index.html"; else if (!path.extname(p)) p += ".html";
  const f = p.startsWith("/brand/") ? path.join(repo, p) : path.join(root, p);
  fs.readFile(f, (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": T[path.extname(f)] || "application/octet-stream"}); r.end(b); });
}).listen(PORT);
let bad = 0, n = 0; const t = (ok, name, extra) => { n++; console.log((ok ? "ok   " : "FAIL ") + name + (ok || !extra ? "" : "\n     " + extra)); if (!ok) bad++; };

// Dec 18 launch: the five new pages (home, how-it-works, whats-new, founder, get-the-app) carry their own two-way Light/Dark pill and
// start dark on every device; they are checked in the NEW block below. The tool and comparison pages keep the three-way switch.
const NEW_PAGES = ["", "how-it-works", "whats-new", "founder", "get-the-app"];
const PAGES = [["race-pace-calculator", "tool page"], ["runna-alternative-with-food-tracking", "comparison page"]];
const CASES = [{name: "System, dark device", device: "dark", pick: null, want: "dark"}, {name: "System, light device", device: "light", pick: null, want: "light"},
  {name: "Light picked, dark device", device: "dark", pick: "light", want: "light"}, {name: "Dark picked, light device", device: "light", pick: "dark", want: "dark"}];
// the moment <body> is parsed: the head's inline script has run, theme.js (defer) hasn't
const EARLY = () => { new MutationObserver((m, o) => { if (document.body){ window.__early = {theme: document.documentElement.getAttribute("data-theme"), pref: document.documentElement.getAttribute("data-pref")}; o.disconnect(); } })
  .observe(document, {childList: true, subtree: true}); };

const b = await chromium.launch();
for (const [url, label] of PAGES) for (const c of CASES) {
  const ctx = await b.newContext({viewport: {width: 390, height: 844}, colorScheme: c.device}), p = await ctx.newPage(), errs = [];
  p.on("pageerror", e => errs.push(e.message));
  await ctx.route(/^(?!http:\/\/localhost:8139\/)/, r => r.abort());
  await ctx.addInitScript(EARLY);
  const go = async () => { await p.goto("http://localhost:" + PORT + "/" + url, {waitUntil: "load"}); await p.waitForFunction(() => document.querySelectorAll(".tsw [role=radio]").length === 3); };
  await go();
  const pick = c.pick || "system";
  if (c.pick){ // choose it with the pill (on the homepage the phone menu opens first)
    if (url === "") await p.click("#menubtn");
    await p.click('.tsw [role=radio][data-t="' + c.pick + '"]');
    await go();
  }
  const tag = label + ", " + c.name + ": ";
  const s = await p.evaluate(async () => {
    const lum = c => { const v = c.match(/[\d.]+/g).slice(0, 3).map(Number); return (0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]) / 255; };
    const imgs = [...document.querySelectorAll("picture img")].filter(i => i.parentElement.querySelector('source[srcset*="-light"]'));
    for (const i of imgs){ i.loading = "eager"; i.scrollIntoView(); }
    await Promise.all(imgs.map(i => i.complete && i.currentSrc ? 0 : new Promise(r => { i.addEventListener("load", r, {once: true}); setTimeout(r, 3000); })));
    const tc = [...document.querySelectorAll('meta[name="theme-color"]')].filter(m => !m.media || matchMedia(m.media).matches).map(m => m.content);
    return {early: window.__early, theme: document.documentElement.getAttribute("data-theme"), bg: lum(getComputedStyle(document.body).backgroundColor),
      checked: [...document.querySelectorAll(".tsw [role=radio]")].filter(r => r.getAttribute("aria-checked") === "true").map(r => r.dataset.t),
      store: localStorage.getItem("hy-theme"), srcs: imgs.map(i => i.currentSrc.split("/").pop()), tc};
  });
  t(s.early && s.early.theme === c.want && s.early.pref === null, tag + "data-theme is " + c.want + " before the first paint", JSON.stringify(s.early));
  t(s.theme === c.want, tag + "data-theme stays " + c.want + " once the switch is drawn", s.theme);
  t(c.want === "light" ? s.bg > 0.8 : s.bg < 0.1, tag + "the background is " + c.want, "luminance " + s.bg.toFixed(2));
  t(s.checked.length === 1 && s.checked[0] === pick, tag + "the pill shows " + pick + " as chosen", s.checked.join(","));
  t((s.store || "system") === pick, tag + (c.pick ? "the choice survives a reload" : "nothing is stored until a visitor picks"), s.store);
  if (url !== "race-pace-calculator") t(s.srcs.length > 0 && s.srcs.every(x => /-light\.webp$/.test(x) === (c.want === "light")), tag + "the app screenshots match (" + s.srcs.join(", ") + ")");
  t(s.tc.length === 1 && s.tc[0] === (c.want === "light" ? "#F3F3F5" : "#0A0B0F"), tag + "the browser bar colour follows", s.tc.join(","));
  t(errs.length === 0, tag + "no script errors", errs.join(" | "));
  await ctx.close();
}
// System follows the device live, and a second tab picks up a choice made in the first
{ const ctx = await b.newContext({colorScheme: "dark"}), p = await ctx.newPage();
  await p.goto("http://localhost:" + PORT + "/race-pace-calculator"); await p.waitForFunction(() => document.querySelector(".tsw [role=radio]"));
  await p.emulateMedia({colorScheme: "light"}); await p.waitForTimeout(100);
  t(await p.evaluate(() => document.documentElement.dataset.theme) === "light", "System follows the device when it changes, without a reload");
  const p2 = await ctx.newPage(); await p2.goto("http://localhost:" + PORT + "/runna-alternative-with-food-tracking"); await p2.waitForFunction(() => document.querySelector(".tsw [role=radio]"));
  await p.click('.tsw [role=radio][data-t="dark"]'); await p2.waitForTimeout(150);
  t(await p2.evaluate(() => document.documentElement.dataset.theme) === "dark", "a choice made in one tab reaches the other open tabs");
  await p.focus('.tsw [role=radio][data-t="dark"]'); await p.keyboard.press("ArrowLeft");
  t(await p.evaluate(() => localStorage.getItem("hy-theme") + "/" + document.activeElement.dataset.t) === "light/light", "the arrow keys move and choose, like any radio group");
  await ctx.close(); }
// the five new pages: dark by default whatever the device says, Light/Dark pill (no System), the choice survives a reload and is shared with the other pages
for (const url of NEW_PAGES) for (const c of [{name: "device dark", device: "dark", pick: null, want: "dark"}, {name: "device light", device: "light", pick: null, want: "dark"},
  {name: "Light picked", device: "dark", pick: "light", want: "light"}, {name: "Dark picked", device: "light", pick: "dark", want: "dark"}]) {
  const label = "/" + url, tag = label + ", " + c.name + ": ";
  const ctx = await b.newContext({viewport: {width: 390, height: 844}, colorScheme: c.device}), p = await ctx.newPage(), errs = [];
  p.on("pageerror", e => errs.push(e.message)); await ctx.route(/^(?!http:\/\/localhost:8139\/)/, r => r.abort()); await ctx.addInitScript(EARLY);
  const go = async () => { await p.goto("http://localhost:" + PORT + "/" + url, {waitUntil: "load"}); await p.waitForFunction(() => document.querySelectorAll(".tsw [role=radio]").length === 2); };
  await go();
  if (c.pick){ if (await p.locator("#menubtn").isVisible()) await p.click("#menubtn"); await p.click('.tsw [role=radio][data-t="' + c.pick + '"]'); await go(); }
  const s = await p.evaluate(() => { const lum = c => { const v = c.match(/[\d.]+/g).slice(0, 3).map(Number); return (0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]) / 255; };
    return {early: window.__early, theme: document.documentElement.getAttribute("data-theme"), bg: lum(getComputedStyle(document.body).backgroundColor), store: localStorage.getItem("hy-theme"),
      checked: [...document.querySelectorAll(".tsw [role=radio]")].filter(r => r.getAttribute("aria-checked") === "true").map(r => r.dataset.t)}; });
  t(s.early && s.early.theme === c.want, tag + "data-theme is " + c.want + " before the first paint", JSON.stringify(s.early));
  t(s.theme === c.want && (c.want === "light" ? s.bg > 0.8 : s.bg < 0.1), tag + "the background is " + c.want, "luminance " + s.bg.toFixed(2));
  t(s.checked.length === 1 && s.checked[0] === c.want, tag + "the pill shows " + c.want + " as chosen", s.checked.join(","));
  t(c.pick ? s.store === c.pick : s.store === null, tag + (c.pick ? "the choice survives a reload" : "nothing is stored until a visitor picks"), s.store);
  t(errs.length === 0, tag + "no script errors", errs.join(" | "));
  await ctx.close();
}
const NEW_FILES = NEW_PAGES.map(u => (u || "index") + ".html");
for (const f of NEW_FILES){
  const h = fs.readFileSync(path.join(root, f), "utf8"), head = h.slice(0, h.indexOf("</head>"));
  t(/<script>!function\(d\)\{var t;try\{t=localStorage\.getItem\("hy-theme"\)\}catch\(e\)\{\}d\.dataset\.theme=t==="light"\?"light":"dark"\}\(document\.documentElement\)<\/script>/.test(head) && /data-tsw/.test(h) && !/@media\s*\(prefers-color-scheme/.test(h), f + ": sets the look before the first paint (dark unless Light was picked), has the pill, no colours keyed only on the device");
}
// every other page carries the same pre-paint script and the switch
for (const f of fs.readdirSync(root).filter(f => f.endsWith(".html") && !/^google/.test(f) && !NEW_FILES.includes(f))){
  const h = fs.readFileSync(path.join(root, f), "utf8"), head = h.slice(0, h.indexOf("</head>"));
  t(/^<!doctype html>\s*<html[^>]*>\s*<head>\s*<meta charset="utf-8">\s*<script>!function\(d,t\)\{try\{t=localStorage\.getItem\("hy-theme"\)/i.test(h) && /<script src="\/theme\.js" defer><\/script>/.test(head) && /data-tsw/.test(h)
    && !/@media\s*\(prefers-color-scheme/.test(h), f + ": sets the look before the first paint, loads theme.js, has the switch, no colours keyed only on the device");
}
t(!/@media\s*\(prefers-color-scheme/.test(fs.readFileSync(path.join(root, "site.css"), "utf8")), "site.css keys its light colours on html[data-theme]");
await b.close(); srv.close();
console.log(bad ? bad + " of " + n + " failed" : "all " + n + " passed"); process.exit(bad ? 1 : 0);
