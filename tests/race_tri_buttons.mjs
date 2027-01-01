// "Add a race" (Goals, Other races) has buttons for sprint and Olympic triathlons beside the running races and HYROX (Boss, Dec 31, 2026).
// Each one fills the name, saves, and lands on its day as a race, on both copies of the web app: the normal place and /jan1/ (until Hybrid #877 joins them).
// A made-up member, a mocked API, no network. Run: node tests/race_tri_buttons.mjs   (SHOTS=<dir> saves pictures; BASE=<git ref> draws that version, for the before pictures)
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import {execFileSync} from "node:child_process"; import {createRequire} from "node:module"; import {fileURLToPath} from "node:url";
import {BUILD13} from "../api/build13.mjs";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), SHOTS = process.env.SHOTS || "", BASE = process.env.BASE || "";
const {chromium} = createRequire(path.join(root, "package.json"))("playwright");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".woff2": "font/woff2"};
let dir = "";   // "jan1": that folder's files first, as the Worker serves them
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html"; const j = path.join(root, dir, p), f = fs.existsSync(j) ? j : path.join(root, p);
  if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()){ r.writeHead(404); return r.end(); }
  r.writeHead(200, {"content-type": types[path.extname(f)] || "application/octet-stream"}); const body = BASE && p === "/index.html" ? execFileSync("git", ["show", BASE + ":" + path.relative(root, f)], {cwd: root, maxBuffer: 64e6}) : fs.readFileSync(f);
  r.end(p === "/index.html" ? body.toString().replace(/const APP_VERSION = "\d+";/, m => m + " window.__plan = () => plan;") : body); });   // the app keeps its plan to itself: a window into it, for this test only
await new Promise(r => srv.listen(0, "127.0.0.1", r)); const O = "http://127.0.0.1:" + srv.address().port;
const FONT = fs.readFileSync(path.join(root, "ios", "fonts", "fonts.css"), "utf8").replace(/url\(fonts\//g, "url(" + O + "/ios/fonts/");
const today = "2027-01-05", NOW = today + "T14:00:00Z", add = n => { const x = new Date(today + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const PROFILE = {name: "Alex", goal: "tri_half", raceDate: add(120), hours: 8, weekly: 15, longest: 7, swimLevel: "ok", longRide: 30, prDist: "none", days: [0, 1, 3, 5, 6], longDay: 6, lifts: 1, liftExp: "Some", weight: 168, heightIn: 69, age: 31, sex: "f", start: add(-15), built: add(-15), pv: 4};
const NAMES = ["5K", "10K", "Half marathon", "Marathon", "HYROX", "Sprint triathlon", "Olympic triathlon"];
let fails = 0; const t = (ok, name, info) => { console.log((ok ? "ok   " : "FAIL ") + name + (ok || info == null ? "" : " :: " + JSON.stringify(info).slice(0, 300))); if (!ok) fails++; };
const b = await chromium.launch();
async function open(o){
  const ctx = await b.newContext({viewport: {width: o.w || 393, height: 852}, isMobile: true, hasTouch: true, deviceScaleFactor: SHOTS ? 2 : 1, timezoneId: "America/New_York", locale: "en-US"}); await ctx.clock.setFixedTime(new Date(NOW));
  await ctx.addInitScript(th => { for (const [k, v] of Object.entries({"hp-token": "test", "hy-new": "9999", "hy-nask": String(Date.now()), "hy-nonew": "1", "hy-ftour": "1", "hy-theme": th})) localStorage.setItem(k, v); }, o.theme || "dark");
  const p = await ctx.newPage(), s = {p, ctx, saved: null, errs: []}; p.on("pageerror", e => s.errs.push(e.message));
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, r => r.abort()); await ctx.route(/fonts\.googleapis\.com/, r => r.fulfill({contentType: "text/css", body: FONT}));
  await ctx.route(/workers\.dev|api\.milesetapp\.com/, r => { const u = new URL(r.request().url()).pathname; if (u === "/api/profile" && r.request().method() === "PUT") s.saved = JSON.parse(r.request().postData()).profile;
    return r.fulfill({json: u !== "/api/me" ? {ok: true} : {user: {id: "u1", name: "Alex Runner", email: "a@t.test", terms_at: "2026-11-01T10:00:00Z", created: add(-60)}, profile: PROFILE, activities: [], done: [], features: Object.fromEntries(BUILD13.map(k => [k, true])), strava: {}, garmin: {}, devices: [], push: {key: "x", devices: 0},
      settings: {tz: "America/New_York", onb: {done: 1}, tips: ["today", "plan", "food", "activities", "training", "moved"]}, health: [], lifts: [], checkins: []}}); });
  await p.goto(O + "/#plan"); await p.waitForSelector("#tabbar:not([hidden])", {state: "attached", timeout: 20000}); await p.waitForTimeout(700); await p.evaluate(() => document.querySelectorAll(".back").forEach(x => x.remove()));
  if (o.fs) await p.addStyleTag({content: "html{font-size:" + o.fs * 100 + "%!important}"});
  await p.evaluate(() => { const x = document.createElement("button"); x.dataset.act = "edit"; document.body.append(x); x.click(); x.remove(); }); await p.waitForSelector('.ed[data-ed="goals"]'); await p.waitForTimeout(500);
  s.sheet = async () => { await p.click('.ed-plus[data-act="gp-ev"]'); await p.waitForTimeout(600); }; return s;
}
const chips = p => p.evaluate(() => [...document.querySelectorAll('.eds-chips [data-act="gp-evn"]')].map(e => { const r = e.getBoundingClientRect(); return {n: e.textContent, in: r.left >= 0 && r.right <= innerWidth + .5, one: e.scrollWidth <= e.clientWidth, h: r.height}; }));
const done = '.back:not(.out) [data-act="gp-done"]';

for (const d of ["", "jan1"]){
  if (d && !fs.existsSync(path.join(root, d, "index.html"))) continue;
  dir = d; const at = d ? "new app" : "normal place";
  for (const o of [{}, {theme: "light"}, {w: 320}, {w: 320, fs: 1.75}]){
    const s = await open(o), n = at + (o.theme ? ", light" : "") + (o.w ? ", " + o.w + " wide" : "") + (o.fs ? ", large text" : ""); await s.sheet(); const c = await chips(s.p);
    t(c.map(x => x.n).join() === NAMES.join(), n + ": the buttons are the running races, HYROX and the two triathlons", c.map(x => x.n));
    t(c.every(x => x.in && x.one && x.h >= 36), n + ": every button fits", c);
    if (SHOTS){ fs.mkdirSync(SHOTS, {recursive: true}); await s.p.waitForTimeout(300); await s.p.screenshot({path: path.join(SHOTS, (d || "root") + (BASE ? "-before" : "-after") + (o.theme ? "-light" : "-dark") + (o.w ? "-" + o.w : "") + (o.fs ? "-large" : "") + ".png")}); }
    t(!s.errs.length, n + ": no script errors", s.errs); await s.ctx.close();
  }
  if (BASE) continue;
  for (const name of ["Sprint triathlon", "Olympic triathlon"]){
    const s = await open({}); await s.sheet(); await s.p.click('[data-act="gp-evn"][data-v="' + name + '"]'); await s.p.waitForTimeout(150);
    t(await s.p.inputValue("#eds-t") === name, at + ": " + name + " fills the name"); if (SHOTS) await s.p.screenshot({path: path.join(SHOTS, (d || "root") + "-tapped-" + name.split(" ")[0].toLowerCase() + ".png")});
    await s.p.click(done); await s.p.waitForTimeout(600); t((await s.p.innerText(".ed")).includes(name), at + ": " + name + " is listed under Other races"); if (SHOTS) await s.p.screenshot({path: path.join(SHOTS, (d || "root") + "-listed-" + name.split(" ")[0].toLowerCase() + ".png")});
    await s.p.click('[data-act="gp-next"]'); await s.p.waitForTimeout(700); await s.p.click('[data-act="gp-save"]'); for (let i = 0; i < 40 && !s.saved; i++) await s.p.waitForTimeout(100); await s.p.waitForTimeout(1100);
    const ev = s.saved && (s.saved.events || [])[0]; t(ev && ev.name === name && s.saved.goal === "tri_half" && s.saved.raceDate === PROFILE.raceDate, at + ": " + name + " is saved and the 70.3 stays the main goal", s.saved && s.saved.events);
    const r = await s.p.evaluate(d => { const ds = window.__plan().weeks.flatMap(w => w.days), i = ds.findIndex(x => x.date === d), h = x => x && x.sessions.some(q => q.type === "workout" && !q.base); return {on: ds[i].sessions.map(q => q.type + ":" + q.title), near: [h(ds[i - 1]), h(ds[i + 1])]}; }, ev && ev.date);
    t(r.on.join() === "race:" + name && !r.near.some(Boolean), at + ": " + name + " is the race on its day, with no hard workout the day before or after", r); t(!s.errs.length, at + ": " + name + " no script errors", s.errs); await s.ctx.close();
  }
}
await b.close(); srv.close(); console.log(fails ? fails + " triathlon button check(s) failed" : "triathlon buttons: all checks pass"); process.exit(fails && !BASE ? 1 : 0);
