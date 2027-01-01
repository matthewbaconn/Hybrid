// WHOOP's brand rules on the app's screens: data from WHOOP says "Data by WHOOP", our own score is never called "Recovery" beside WHOOP's,
// and WHOOP's recovery keeps WHOOP's colors. Garmin, Oura and members without a watch see no change.
// A made-up member on a fixed day, a mocked API, no network. Run: node tests/whoop_credit.mjs   (SHOTS=<dir> saves pictures; PAGE=<file> draws another index.html, for the before pictures)
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import {createRequire} from "node:module"; import {fileURLToPath} from "node:url";
import {BUILD13} from "../api/build13.mjs";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), SHOTS = process.env.SHOTS || "", PAGE = process.env.PAGE || "";
const {chromium} = createRequire(path.join(root, "package.json"))("playwright");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".woff2": "font/woff2"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html"; const j = path.join(root, "jan1", p), f = fs.existsSync(j) ? j : path.join(root, p);   // the new app is in /jan1/ until Hybrid #877 puts it in its normal place
  if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()){ r.writeHead(404); return r.end(); }
  r.writeHead(200, {"content-type": types[path.extname(f)] || "application/octet-stream"}); r.end(fs.readFileSync(p === "/index.html" && PAGE ? PAGE : f)); });
await new Promise(r => srv.listen(0, "127.0.0.1", r)); const O = "http://127.0.0.1:" + srv.address().port;
const FONT = fs.readFileSync(path.join(root, "ios", "fonts", "fonts.css"), "utf8").replace(/url\(fonts\//g, "url(" + O + "/ios/fonts/");
const NOW = "2027-01-05T14:00:00Z", today = "2027-01-05", add = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const PROFILE = {name: "Alex", goal: "half", raceDate: add(today, 82), goalSec: 6300, weekly: 28, longest: 9, prDist: "10k", prSec: 2880, days: [0, 1, 3, 5, 6], longDay: 6, lifts: 2, liftDays: [1, 4], liftExp: "Some", ownWeek: 1, weight: 168, heightIn: 69, age: 31, sex: "f", start: add(today, -15), built: add(today, -15), pv: 3, peak: 40};
const health = o => o.src === "none" || o.empty ? [] : Array.from({length: 15}, (_, i) => { const last = i === 14; return {date: add(today, i - 14), source: o.src, sleep_h: last ? 7.9 : 7.2, sleep_score: last ? 89 : 80, hrv: last ? 68 : 60 + i % 4, rhr: last ? 50 : 52 + i % 2, steps: null, active_cal: null, bb: null, stress: null,
  recovery: ["whoop", "oura"].includes(o.src) ? (last ? o.rec || 78 : 60) : null, ...(o.night ? {sleep_src: o.night} : {}), deep_m: 98, rem_m: 112, light_m: 264, awake_m: 22}; });
let fails = 0; const t = (ok, name, info) => { if (PAGE) return; console.log((ok ? "ok   " : "FAIL ") + name + (ok || info == null ? "" : " :: " + String(info).slice(0, 300))); if (!ok) fails++; };
const b = await chromium.launch(), errs = [];
async function open(o){
  const ctx = await b.newContext({viewport: {width: o.w || 393, height: 852}, isMobile: true, hasTouch: true, deviceScaleFactor: SHOTS ? 3 : 1, timezoneId: "America/New_York", locale: "en-US"}); await ctx.clock.setFixedTime(new Date(NOW));
  await ctx.addInitScript(th => { for (const [k, v] of Object.entries({"hp-token": "test", "hy-new": "9999", "hy-nask": String(Date.now()), "hy-nonew": "1", "hy-ftour": "1", "hy-theme": th})) localStorage.setItem(k, v); }, o.theme || "dark");
  const p = await ctx.newPage(); p.on("pageerror", e => errs.push(e.message)); await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, r => r.abort()); await ctx.route(/fonts\.googleapis\.com/, r => r.fulfill({contentType: "text/css", body: FONT}));
  const link = [o.src, o.night].filter(x => x === "whoop" || x === "oura").map(id => ({id, name: id, available: true, connected: true, last_sync: "2027-01-05T12:00:00Z"}));
  await ctx.route(/workers\.dev|api\.milesetapp\.com/, r => r.fulfill({json: new URL(r.request().url()).pathname !== "/api/me" ? {ok: true} : {user: {id: "u1", name: "Alex Runner", email: "a@t.test", terms_at: "2026-11-01T10:00:00Z", created: add(today, -60)}, profile: PROFILE, activities: [], done: [],
    features: Object.fromEntries(BUILD13.map(k => [k, !(o.off || []).includes(k)])), strava: {available: true, connected: false}, garmin: {available: true, connected: o.src === "garmin", last_push: o.src === "garmin" ? "2027-01-05T12:00:00Z" : null}, devices: link, push: {key: "x", devices: 0},
    settings: {tz: "America/New_York", run_time: "07:00", onb: {done: 1}, tips: ["today", "plan", "food", "activities", "training", "moved"]}, health: health(o), lifts: [], checkins: o.ci ? [{date: today, sleep_q: 4, sleep_h: 7, soreness: 2, energy: 4, stress: 2}] : []}}));
  await p.goto(O + "/"); await p.waitForSelector("#tabbar:not([hidden])", {state: "attached", timeout: 15000}); await p.waitForTimeout(900); await p.evaluate(() => document.querySelectorAll(".back").forEach(x => x.remove())); return {p, ctx}; }
const txt = (p, s) => p.evaluate(s => [...document.querySelectorAll(s)].filter(x => x.getClientRects().length).map(e => e.innerText.replace(/\s+/g, " ").trim()).join(" | "), s);
const wide = p => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll(".t6rl, .t6rs, .gattr")].filter(x => x.getClientRects().length).every(x => { const r = document.createRange(); r.selectNodeContents(x); const a = r.getBoundingClientRect(), c = (x.closest(".t6w") || document.body).getBoundingClientRect(); return a.left >= c.left - .5 && a.right <= c.right + .5; }));
const shot = async (p, n) => { if (SHOTS){ fs.mkdirSync(SHOTS, {recursive: true}); await p.waitForTimeout(500); await p.screenshot({path: path.join(SHOTS, n + ".png")}); } };
const tab = async p => { for (let i = 0; i < 2 && !await p.evaluate(() => !!document.querySelector('.pa-seg [data-tab2]')); i++){ await p.evaluate(() => (document.querySelector('#tabbar [data-tab="training"]') || document.querySelector('#tabbar [data-tab="recovery"]')).click()); await p.waitForTimeout(500); }   // on a small phone the first tap only opens the folded bar
  await p.evaluate(() => { const s = document.querySelector('.pa-seg [data-tab2="recovery"]'); if (s && s.getAttribute("aria-selected") !== "true") s.click(); }); await p.waitForTimeout(500); };

for (const [name, o, credit, word] of [["WHOOP", {src: "whoop"}, "Data by WHOOP", "Readiness"], ["WHOOP, light", {src: "whoop", theme: "light"}, "Data by WHOOP", "Readiness"], ["WHOOP, 320 wide", {src: "whoop", w: 320}, "Data by WHOOP", "Readiness"], ["WHOOP with a check-in", {src: "whoop", ci: 1}, "Data by WHOOP", "Readiness"],
  ["WHOOP linked, nothing sent yet", {src: "whoop", empty: 1}, "", "Readiness"], ["Garmin with WHOOP nights", {src: "garmin", night: "whoop"}, "Sleep data by WHOOP", "Readiness"], ["Garmin", {src: "garmin"}, "", "Recovery"], ["Oura", {src: "oura"}, "", "Recovery"], ["no watch", {src: "none"}, "", "Recovery"]]){
  const {p, ctx} = await open(o), n = name.toLowerCase().replace(/\W+/g, "-");
  const tile = await txt(p, ".t6w3 .t6w .t6rl"), cr = await txt(p, ".t6s > .gattr"); t(tile.startsWith(word), name + ": Today calls our score " + word, tile); t(cr === credit, name + ": Today's credit is " + (credit || "absent"), cr); t(await wide(p), name + ": Today fits"); await shot(p, "today-" + n);
  const say = await p.evaluate(() => (document.querySelector(".t6w3 .t6w") || {getAttribute: () => ""}).getAttribute("aria-label")); t(say.startsWith(word), name + ": VoiceOver says the same word", say);
  if (!o.empty && o.src !== "none"){ await tab(p); const when = await txt(p, ".pa-rec .pa-sub"), all = await txt(p, ".view"); await shot(p, "recovery-" + n);
    if (o.src === "whoop"){ t(/data by WHOOP/i.test(when), name + ": the readiness card says Data by WHOOP", when); const c = await p.evaluate(() => { const e = document.querySelector(".wdot"); return e && getComputedStyle(e).backgroundColor; }); t(c === "rgb(22, 236, 6)" && /WHOOP recovery 78% Green/.test(all), name + ": WHOOP recovery has WHOOP's green", c + " " + all.slice(0, 200)); }
    else t(!/Data by WHOOP/.test(all), name + ": no whole-day WHOOP credit on Recovery", when);
    if (n === "whoop"){ await p.evaluate(() => document.querySelector('[data-act=pachart][data-k="sleep"]').click()); await p.waitForTimeout(700); t(/Last night · Data by WHOOP/.test(await txt(p, ".qx-when")), "WHOOP: the Sleep page says it too", await txt(p, ".qx-when")); await shot(p, "sleep-whoop"); } }
  await ctx.close();
}
for (const [v, c, w] of [[67, "rgb(22, 236, 6)", "Green"], [66, "rgb(255, 222, 0)", "Yellow"], [34, "rgb(255, 222, 0)", "Yellow"], [33, "rgb(255, 0, 38)", "Red"]]) for (const off of [[], ["clean"]]){ const {p, ctx} = await open({src: "whoop", rec: v, off}); await tab(p);
  const g = await p.evaluate(() => { const e = document.querySelector(".wdot"); return e ? getComputedStyle(e).backgroundColor + " " + e.parentElement.innerText.trim() : ""; }); t(g === c + " " + w, "WHOOP recovery " + v + "% is " + w + " in WHOOP's color" + (off.length ? " (older layout)" : ""), g); await ctx.close(); }
{ const {p, ctx} = await open({src: "whoop", off: ["nav", "simple", "clean", "depth"]}); const x = await txt(p, ".t6rcard"); t(/Readiness/.test(x) && /Data by WHOOP/.test(x) && !/Recovery/.test(x), "the older Today says the same", x); await ctx.close(); }
t(!errs.length, "no script errors", errs.join(" | ")); await b.close(); srv.close();
console.log(fails ? fails + " WHOOP credit check(s) failed" : "whoop credit: all checks pass"); process.exit(fails ? 1 : 0);
