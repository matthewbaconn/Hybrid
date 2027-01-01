// "Time for a new look" card (Dec 22, 2026): three swipes, shown once to members who knew the old app, and only when the server says so.
// A made-up member, no live API; the server half runs the real Worker with a throwaway database.
//   node tests/new_look.mjs        SHOTS=<dir> saves every page     SKIP_API=1 leaves the server half out
import {chromium} from "playwright"; import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import os from "node:os"; import {spawn} from "node:child_process";
import {freshDb} from "./d1_template.mjs";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), ".."), SHOTS = process.env.SHOTS || "";
if (SHOTS) fs.mkdirSync(SHOTS, {recursive: true});
let bad = 0; const t = (ok, name, x) => { if (!ok) bad++; console.log((ok ? "ok   " : "FAIL ") + name + (ok || x == null ? "" : " :: " + JSON.stringify(x))); };
const T = {".html": "text/html", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".woff2": "font/woff2", ".json": "application/json"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p === "/") p = "/index.html"; fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); return r.end(); } r.writeHead(200, {"content-type": T[path.extname(p)] || "application/octet-stream"}); r.end(b); }); });
await new Promise(ok => srv.listen(0, ok)); const URL0 = "http://localhost:" + srv.address().port;
await import("../plan.js"); const HP = globalThis.HP, today = "2026-12-29", add = HP.addDays, mon = HP.mondayOf(today);
const OLD = "2026-11-20T10:00:00.000Z", NEWER = "2026-12-24T10:00:00.000Z";
function me({created = OLD, on = true, seen = false, trained = false, plan = true} = {}){
  const prof = {name: "Casey", goal: "half", raceDate: add(today, 80), days: [1, 3, 5, 6], longDay: 5, weekly: 22, longest: 8, prDist: "10k", prSec: 3000, lifts: 2, liftExp: "Some", weight: 160, start: mon, built: mon, pv: HP.PLAN_V, age: 30};
  return {user: {id: "u1", name: "Casey Runner", email: "casey@example.com", terms_at: OLD, created}, profile: plan ? prof : null, done: [], food: [], activities: trained ? [{id: "a1", source: "manual", date: add(today, -5), type: "run", name: "Run", mi: 3, minutes: 30}] : [],
    features: {friends: false, ask: true, newlook: on}, coach: true, ai: {on: true, asked: true, needs: false, available: true}, strava: {available: true, connected: false}, garmin: {available: true, connected: false}, push: {key: null, devices: 0},
    settings: {tz: "America/New_York", notif_ask: "later", onb: {done: "2026-11-20"}, ...(seen ? {new_look: true} : {})}};
}
const OLDNEWS = [...fs.readFileSync(path.join(root, "index.html"), "utf8").matchAll(/^  \["\w+", "([^"]+)",.*"(2026-12-\d\d(?:\.\d+)?)"\],?$/gm)].filter(m => m[2] <= "2026-12-22.13").map(m => m[1]);   // What's new titles the card stands in for
const b = await chromium.launch();
async function open(j, {w = 393, h = 852, theme = "dark", ls = {}, native = false, at = "/", motion = "no-preference", px = 0, noPics = false, newer = ""} = {}){
  const ctx = await b.newContext({viewport: {width: w, height: h}, deviceScaleFactor: SHOTS ? 2 : 1, isMobile: w < 700, hasTouch: true, colorScheme: theme, timezoneId: "America/New_York", serviceWorkers: "block", reducedMotion: motion});
  await ctx.clock.install({time: new Date(today + "T16:00:00Z")});
  await ctx.addInitScript(([ls, native, theme]) => { if (!sessionStorage.getItem("s")){ sessionStorage.setItem("s", "1"); for (const [k, v] of Object.entries({"hp-token": "test", "hy-new": "2026-12-22.13", "hy-nask": String(Date.now()), "hy-ftour": "1", "hy-theme": theme, ...ls})) if (v != null) localStorage.setItem(k, v); }
    if (native) window.Capacitor = {isNativePlatform: () => true, getPlatform: () => "ios", Plugins: {}}; }, [ls, native, theme]);
  const puts = [], errs = []; let cur = j;
  await ctx.route("**/*", r => { const q = r.request(), u = new URL(q.url()); if (newer && u.origin === URL0 && u.pathname === "/") return r.fulfill({contentType: "text/html", body: fs.readFileSync(path.join(root, "index.html"), "utf8").replace(/NEW_ID = "[^"]+"/, 'NEW_ID = "' + newer + '"').replace("const NEWS = [", 'const NEWS = [["star", "A later release", "Newer than the new look.", null, null, "' + newer + '"],').replace("const NEWS_UP = {", 'const NEWS_UP = {"A later release": ["A later release", "Newer.", "coach"],')}); if (u.origin === URL0) return noPics && /new-look/.test(u.pathname) ? r.abort() : r.continue();
    if (!u.hostname.endsWith("workers.dev")) return r.abort(); if (u.pathname === "/api/me") return r.fulfill({json: cur});
    if (u.pathname === "/api/settings" && q.method() === "PUT"){ const d = q.postDataJSON(); puts.push(d); cur = {...cur, settings: {...cur.settings, ...d}}; return r.fulfill({json: {ok: true, settings: cur.settings}}); }
    return r.fulfill({json: {ok: true, items: [], list: []}}); });
  const p = await ctx.newPage(); p.on("pageerror", e => errs.push(e.message));
  const cdp = await ctx.newCDPSession(p); if (h > 800 && w < 700) await cdp.send("Emulation.setSafeAreaInsetsOverride", {insets: {top: 59, bottom: 34, left: 0, right: 0}});
  if (px) await p.addInitScript(v => addEventListener("DOMContentLoaded", () => { document.documentElement.style.fontSize = v + "px"; }), px);
  await p.goto(URL0 + at); await p.waitForSelector("#tabbar", {state: "attached"}); await p.waitForTimeout(3200);
  const o = {p, ctx, cdp, puts, errs, up: () => p.locator(".back:not(.out) .sheet.nlk").count(), big: () => p.locator(".back:not(.out) :is(.wnew,.npop)").count()};
  o.read = () => p.evaluate(() => { const c = document.querySelector(".nlk-car"), i = Math.round(c.scrollLeft / c.clientWidth), s = document.querySelectorAll(".nlk-s")[i], r = e => { const q = e.getBoundingClientRect(); return [q.left, q.top, q.right, q.bottom].map(Math.round); };
    return {i, h: s.querySelector("h2").textContent, btn: document.querySelector('[data-act="nlnext"]').textContent, dot: [...document.querySelectorAll(".nlk-d i")].findIndex(d => d.classList.contains("on")), pic: r(s.querySelector(".nlk-ph")), b: r(document.querySelector(".nlk-b .btn")), sheet: r(document.querySelector(".nlk")), W: innerWidth, H: innerHeight, over: s.scrollWidth - s.clientWidth, tall: s.scrollHeight - s.clientHeight, imgs: [...s.querySelectorAll("img")].every(x => x.naturalWidth > 0), t: r(s.querySelector(".nlk-t")), hs: parseFloat(getComputedStyle(s.querySelector("h2")).fontSize) / parseFloat(getComputedStyle(s.querySelector("p")).fontSize), hy: r(s.querySelector("h2"))[1], bg: getComputedStyle(document.querySelector(".nlk")).backgroundColor === getComputedStyle(document.body).backgroundColor}; });
  o.drag = async (x0, y0, x1, y1) => { const at = (x, y) => [{x, y}]; await cdp.send("Input.dispatchTouchEvent", {type: "touchStart", touchPoints: at(x0, y0)}); for (let i = 1; i <= 8; i++){ await cdp.send("Input.dispatchTouchEvent", {type: "touchMove", touchPoints: at(x0 + (x1 - x0) * i / 8, y0 + (y1 - y0) * i / 8)}); await p.waitForTimeout(16); } await cdp.send("Input.dispatchTouchEvent", {type: "touchEnd", touchPoints: []}); await p.waitForTimeout(900); };
  return o;
}
const HEADS = ["Time for a new look", "Your plan and your food", "Train with friends"];

// 1. every page, both looks, small to large phones, larger text, a computer
for (const [nm, o] of [["phone dark", {}], ["phone light", {theme: "light"}], ["SE dark", {w: 375, h: 667}], ["320 light", {w: 320, h: 568, theme: "light"}], ["large text", {w: 393, h: 852, px: 28}], ["Pro Max", {w: 440, h: 956, theme: "light"}], ["computer", {w: 1280, h: 860, theme: "dark"}]]){
  const x = await open(me(), o); t(await x.up() === 1 && !(await x.big()), nm + ": the card opens, and not the long What's new list"); if (!(await x.up())){ await x.ctx.close(); continue; }
  let hy = null; for (let i = 0; i < 3; i++){
    const r = await x.read(); if (SHOTS) await x.p.screenshot({path: path.join(SHOTS, nm.replace(/ /g, "-") + "-" + (i + 1) + ".png")});
    t(r.i === i && r.h === HEADS[i] && r.dot === i && r.btn === (i === 2 ? "Let's go" : "Next") && r.imgs, nm + " page " + (i + 1) + ": right words, dot, button and pictures", r);
    t(r.over <= 0 && r.pic[0] >= r.sheet[0] && r.pic[2] <= r.sheet[2] && r.pic[1] >= r.t[3] - 1 && r.b[3] <= r.H && (o.px || r.tall <= 1 && r.pic[3] <= r.b[1]), nm + " page " + (i + 1) + ": nothing cut off or overlapping", r);
    hy = hy == null ? r.hy : hy; t(r.hs > 1.5 && r.bg && Math.abs(r.hy - hy) <= 1, nm + " page " + (i + 1) + ": the title is the biggest words, in the same place on every page, on the page colour", r);
    await x.p.click('[data-act="nlnext"]'); await x.p.waitForTimeout(900);
  }
  t(await x.up() === 0, nm + ": Let's go closes it"); t(x.puts.filter(d => d.new_look === true).length === 1, nm + ": seen is saved on the account, once", x.puts); t(!x.errs.length, nm + ": no errors", x.errs); await x.ctx.close();
}
// 2. by hand: swipe on, swipe back, pull down to close; then never again, and no long list behind it
{ const x = await open(me({trained: true}), {ls: {"hy-new": "2026-12-01"}});
  await x.drag(330, 450, 60, 450); let r = await x.read(); t(r.i === 1 && r.dot === 1, "swiping left goes to page 2", r);
  await x.drag(60, 450, 330, 450); r = await x.read(); t(r.i === 0 && r.dot === 0 && r.btn === "Next", "swiping right goes back", r);
  await x.drag(200, 400, 205, 760); t(await x.up() === 0, "pulling down closes it");
  await x.p.waitForTimeout(1800); t(!(await x.up()) && !(await x.big()), "nothing opens after it");
  await x.p.reload(); await x.p.waitForTimeout(3200); const l = await x.p.locator(".back:not(.out) :is(.wnew,.npop)").innerText().catch(() => "");
  t(!(await x.up()) && !OLDNEWS.some(n => l.includes(n)), "next open: not again, and none of the new look's own news (newer news may show)", l.slice(0, 200)); await x.ctx.close(); }
// 3. who sees it
const sees = async (name, want, j, o) => { const x = await open(j, o); t((await x.up() === 1) === want, name, {up: await x.up()}); t(!x.errs.length, name + " (no errors)", x.errs); await x.ctx.close(); };
await sees("switch off: nobody sees it (web)", false, me({on: false})); await sees("switch off: nobody sees it (iPhone)", false, me({on: false}), {native: true});
await sees("trained member who already closed today's What's new", true, me({trained: true})); await sees("iPhone, joined before", true, me(), {native: true});
{ const x = await open(me({trained: true}), {ls: {"hy-new": "2026-12-01"}, newer: "2026-12-30"}); t(await x.up() === 1 && !(await x.big()), "a later release too: the card still comes first");
  await x.p.reload(); await x.p.waitForTimeout(3200); const s = await x.p.locator(".back:not(.out) :is(.wnew,.npop)").innerText().catch(() => ""); t(!(await x.up()) && /A later release/.test(s), "next open: the later release's news still shows", s.slice(0, 200)); await x.ctx.close(); }
await sees("a phone with nothing saved on it yet", true, me(), {ls: {"hy-new": null}});
await sees("joined after the new look: not shown", false, me({created: NEWER})); await sees("joined later on the old iPhone app, then updated", true, me({created: NEWER}), {native: true, ls: {"hy-new": "2026-12-14"}});
await sees("joined later on the new iPhone app", false, me({created: NEWER}), {native: true, ls: {"hy-new": "2026-12-22.13"}}); await sees("seen on another device", false, me({seen: true}));
await sees("pictures didn't load: no empty card", false, me(), {noPics: true}); await sees("opened from a link to another screen", false, me(), {at: "/#go=settings"}); await sees("no plan yet", false, me({plan: false}));
{ const x = await open(me({on: false, trained: true}), {ls: {"hy-new": "2026-12-01"}}); t(await x.big() === 1, "switch off: What's new works as before"); await x.ctx.close(); }
{ const x = await open(me(), {motion: "reduce"}); await x.p.click('[data-act="nlnext"]'); await x.p.waitForTimeout(150); t((await x.read()).i === 1, "Reduce Motion: pages change at once"); await x.ctx.close(); }
await b.close(); srv.close();

// 4. the server: off by default, on by its switch, and the seen mark is kept
if (!process.env.SKIP_API){
  t(/^NEW_LOOK = "(on|off)"$/m.test(fs.readFileSync(path.join(root, "api/wrangler.toml"), "utf8")), "wrangler.toml has the switch");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "newlook-")); freshDb(dir, {cwd: path.join(root, "api")});
  for (const [v, port] of [["off", 8897], ["on", 8898]]){
    const API = "http://127.0.0.1:" + port, dev = spawn("npx", ["wrangler", "dev", "--port", String(port), "--local-upstream", "127.0.0.1:" + port, "--persist-to", dir, "--var", "NEW_LOOK:" + v, "--var", "OUTBOX_URL:http://127.0.0.1:1/none"], {cwd: path.join(root, "api"), stdio: "ignore", detached: true});
    try { for (let i = 0; i < 90; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await new Promise(r => setTimeout(r, 1000)); }
      let tok = ""; const call = async (m, p, d) => (await fetch(API + p, {method: m, headers: {"Content-Type": "application/json", Origin: "http://localhost:8000", ...(tok ? {Authorization: "Bearer " + tok} : {})}, body: d ? JSON.stringify(d) : undefined})).json();
      tok = (await call("POST", "/api/signup", {email: "newlook-" + v + "@mileset-test.dev", password: "New-look-test-123!", name: "Test", agree: true, adult: true})).token;
      let j = await call("GET", "/api/me"); t(j.features && j.features.newlook === (v === "on") && !j.settings.new_look, "server, switch " + v + ": says " + (v === "on"), j.features);
      await call("PUT", "/api/settings", {new_look: "yes"}); j = await call("GET", "/api/me"); t(!j.settings.new_look, "server: only a real true counts");
      await call("PUT", "/api/settings", {new_look: true}); await call("PUT", "/api/settings", {bedtime: "22:00"}); j = await call("GET", "/api/me"); t(j.settings.new_look === true && j.settings.bedtime === "22:00", "server: the seen mark is kept beside other settings", j.settings);
    } catch(e){ t(false, "server, switch " + v, e.message); } finally { try { process.kill(-dev.pid); } catch(e){} }
  }
  fs.rmSync(dir, {recursive: true, force: true});
}
console.log(bad ? bad + " failed" : "new look: all checks pass"); process.exit(bad ? 1 : 0);
