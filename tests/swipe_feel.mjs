// Jan 1, 2027 (Boss's three recordings from the iPhone): swiping back jumped on the first frame and moved in uneven steps, a gray strip showed over the
// clock, the row under the thumb stayed lit; pulling up on Share dragged the sheet over the clock; round ring ends nearly touched and a 32 looked full.
//   - the page starts from where it is, covers the very top, moves evenly when the phone's touch reports don't line up with its frames
//   - what the finger landed on stops looking pressed once the page or a sheet moves, and every pressed style obeys that
//   - Share: pulling up scrolls the pictures to the last one, the sheet never rises; pulling down closes it; all of Stats can be read
//   - a ring's round ends are part of its value, with a clear gap short of full; Fitness is out of 100
// Made-up member, no live API.  Run: node tests/swipe_feel.mjs   (ROOT=<another copy of the app> to compare)
import {chromium} from "playwright"; import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const ROOT = process.env.ROOT || process.cwd(), T = {".html": "text/html", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".json": "application/json"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p === "/") p = "/index.html"; fs.readFile(path.join(ROOT, p), (e, b) => { if (e){ r.writeHead(404); return r.end(); } r.writeHead(200, {"content-type": T[path.extname(p)] || "application/octet-stream"}); r.end(b); }); });
await new Promise(ok => srv.listen(0, "127.0.0.1", ok)); const O = "http://127.0.0.1:" + srv.address().port;
let bad = 0; const t = (ok, name, info) => { if (!ok) bad++; console.log((ok ? "ok   " : "FAIL ") + name + (ok || info == null ? "" : " :: " + JSON.stringify(info))); };
const day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10), src = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
const enc = P => { let o = "", a = 0, b = 0; const e = v => { v = v < 0 ? ~(v << 1) : v << 1; let r = ""; while (v >= 32){ r += String.fromCharCode((32 | v & 31) + 63); v >>= 5; } return r + String.fromCharCode(v + 63); }; for (const [x, y] of P){ const X = Math.round(x * 1e5), Y = Math.round(y * 1e5); o += e(X - a) + e(Y - b); a = X; b = Y; } return o; };
const poly = enc(Array.from({length: 120}, (_, i) => [40 + Math.sin(i / 19) * .01, -74 + Math.cos(i / 19) * .013]));
const acts = Array.from({length: 24}, (_, i) => { const lift = i % 4 === 2; return {id: "a" + i, date: day(-Math.floor(i * 1.5)), type: lift ? "lift" : "run", name: lift ? "Upper body" : "Morning run", mi: lift ? 0 : 5, minutes: lift ? 48 : 44, avg_hr: 148, elev_ft: 212, cal: 480, source: "garmin", dv: "Garmin Forerunner 265", ...(lift ? {} : {poly, st: 1, laps: JSON.stringify([520, 524, 518, 530, 526].map(s => [1609.34, s, 150]))})}; });
const OPEN = (fs.readFileSync("api/wrangler.toml", "utf8").match(/BUILD13_OPEN = "([^"]*)"/) || [0, ""])[1].split(",").filter(Boolean);
const ME = {user: {id: "u1", name: "Alex Runner", email: "a@example.com", terms_at: "2026-11-01T10:00:00Z", created: day(-60)}, profile: {name: "Alex", goal: "half", raceDate: day(70), weekly: 28, longest: 9, prDist: "10k", prSec: 2880, days: [0, 1, 3, 5, 6], longDay: 6, lifts: 2, liftDays: [1, 4], liftExp: "Some", weight: 168, heightIn: 69, age: 31, sex: "m", start: day(-30), built: day(-30), pv: 7},
  activities: acts, done: [], food: [], weights: [], checkins: [], health: [], lifts: [], features: Object.fromEntries(["ask", "friends", "community", ...OPEN].map(k => [k, true])), strava: {available: false, connected: false}, garmin: {available: true, connected: true}, devices: [], push: {devices: 0}, settings: {tz: "UTC", run_time: "07:00", ai: "on", tips: ["today", "plan", "food", "training", "activities", "moved"]}, entitlement: {tier: "pro", active: true, paid: true}, ai: {on: true, asked: true}};
const b = await chromium.launch(), errs = [];
async function phone(w, h, top, bottom, theme){
  const ctx = await b.newContext({viewport: {width: w, height: h}, isMobile: true, hasTouch: true, serviceWorkers: "block"}), p = await ctx.newPage(), c = await ctx.newCDPSession(p); p.on("pageerror", e => errs.push(e.message));
  await ctx.addInitScript(([th, ids]) => { for (const [k, v] of Object.entries({"hp-token": "t", "hy-nonew": "1", "hy-new": "9999", "hy-nask": String(Date.now()), "hy-ftour": "1", "hy-actpop": ids, "hy-theme": th})) localStorage.setItem(k, v); window.Capacitor = {isNativePlatform: () => true, getPlatform: () => "ios", Plugins: {}}; }, [theme, JSON.stringify(acts.map(a => a.id))]);
  await ctx.route("**/*", r => { const u = new URL(r.request().url()); if (u.origin === O) return r.continue(); if (u.pathname === "/api/me") return r.fulfill({json: ME}); if (/\/track$/.test(u.pathname)) return r.fulfill({json: {ok: true, track: null, stats: {dev: "Garmin Forerunner 265"}}});
    if (u.pathname.startsWith("/api/")) return r.fulfill({json: {ok: true, on: true, name: "Alex Runner", handle: "alex", items: [], list: [], shared: [], trains: [], posts: []}}); return r.abort(); });
  await c.send("Emulation.setSafeAreaInsetsOverride", {insets: {top, bottom}}); await p.goto(O + "/"); await p.waitForSelector("#tabbar:not([hidden])"); await p.waitForTimeout(1800);
  const touch = (type, x, y) => c.send("Input.dispatchTouchEvent", {type, touchPoints: type === "touchEnd" ? [] : [{x, y, id: 1}]});
  const click = s => p.evaluate(s => { const e = [...document.querySelectorAll(s)].find(e => !e.closest(".pane.off") && e.getClientRects().length); if (e) e.click(); return !!e; }, s);
  const pull = async (y0, y1, up = true) => { await touch("touchStart", w / 2, y0); for (let i = 1; i <= 12; i++){ await touch("touchMove", w / 2, y0 + (y1 - y0) * i / 12); await p.waitForTimeout(16); } if (up){ await touch("touchEnd"); await p.waitForTimeout(500); } };
  return {ctx, p, touch, click, pull}; }
const acting = async o => { await o.click("#tabbar .one"); await o.p.waitForTimeout(300); await o.click('#tabbar [data-tab="activities"]'); await o.p.waitForTimeout(600); };
const top = p => p.evaluate(() => new Promise(ok => requestAnimationFrame(() => ok(new DOMMatrix(getComputedStyle(document.getElementById("app")).transform).m41))));

for (const theme of ["dark", "light"]){
  const o = await phone(393, 852, 59, 34, theme), {p, touch} = o; await acting(o); await o.click('[data-act="profile"]'); await p.waitForTimeout(800);
  const row = await p.evaluate(() => { const e = [...document.querySelectorAll("#app button,#app [data-act]")].find(e => { const r = e.getBoundingClientRect(); return r.left < 24 && r.width > 200 && r.top > 250 && r.bottom < 700; }); const r = e.getBoundingClientRect(); return r.top + r.height / 2; });
  await touch("touchStart", 20, row); await p.waitForTimeout(80); await touch("touchMove", 27, row); await p.waitForTimeout(50); const first = await top(p);
  t(first < 2, theme + ": a swipe starts from where the page is, with no jump", first);
  for (const x of [40, 80, 140, 200]){ await touch("touchMove", x, row); await p.waitForTimeout(20); } await p.waitForTimeout(60);
  t(Math.abs(await top(p) - 171) < 5, theme + ": and ends up under the finger", await top(p));
  const lit = await p.evaluate(() => { const n = [...document.querySelectorAll("#app :active")]; return {on: n.length, held: n.filter(e => !e.classList.contains("np")).length}; });
  t(lit.held === 0 && await p.evaluate(() => document.querySelectorAll("#app .np").length > 0), theme + ": the row under the thumb isn't pressed any more", lit);
  const png = (await p.screenshot()).toString("base64"), strip = await p.evaluate(async s => { const i = new Image(); i.src = "data:image/png;base64," + s; await i.decode(); const c = new OffscreenCanvas(i.width, i.height).getContext("2d"); c.drawImage(i, 0, 0); return [0, 4, 12, 30].map(y => [...c.getImageData(340, y, 1, 1).data].slice(0, 3).join()); }, png);
  t(new Set(strip).size === 1, theme + ": the page reaches the very top, no strip over the clock", strip);
  await touch("touchEnd"); await p.waitForTimeout(600); t(await p.evaluate(() => !document.querySelector(".np,#swipe-under,#app.sw-ready") && ![...document.querySelectorAll('#app [data-act="back"]')].some(e => e.getClientRects().length)), theme + ": it lands on Activities and leaves nothing behind");
  // even steps: the finger moves at one steady speed, its reports land up to 9 ms early or late against the frames
  await o.click('[data-act="profile"]'); await p.waitForTimeout(800);
  const even = await p.evaluate(() => new Promise(ok => { const el = document.querySelector("#app .view"), a = document.getElementById("app"), V = .4, t0 = performance.now(), F = []; let n = 0;
    const ev = (k, x) => el.dispatchEvent(new TouchEvent(k, {bubbles: true, cancelable: true, touches: k === "touchend" ? [] : [new Touch({identifier: 1, target: el, clientX: x, clientY: 400})], changedTouches: [new Touch({identifier: 1, target: el, clientX: x, clientY: 400})]}));
    ev("touchstart", 4); const go = () => { const now = performance.now(); ev("touchmove", 4 + V * (now - t0)); if (now - t0 < 620){ n++; setTimeout(go, Math.max(0, t0 + n * 16.67 + [0, 9, 2, 8, 1, 7, 9, 0][n % 8] - performance.now())); } else ev("touchcancel", 4); }; go();
    const f = ts => { F.push([ts, new DOMMatrix(getComputedStyle(a).transform).m41]); if (ts - t0 < 560) requestAnimationFrame(f); else { const s = []; for (let i = 1; i < F.length; i++) if (F[i - 1][0] - t0 > 120) s.push(F[i][1] - F[i - 1][1] - V * (F[i][0] - F[i - 1][0])); ok({rms: +Math.sqrt(s.reduce((a, x) => a + x * x, 0) / s.length).toFixed(2), frames: s.length, worst: +Math.max(...s.map(Math.abs)).toFixed(1)}); } }; requestAnimationFrame(f); }));
  t(even.rms < 1.3, theme + ": even steps, " + JSON.stringify(even) + " px off a steady finger", even); await p.waitForTimeout(500);
  await o.ctx.close();
}
for (const [w, h, tp, bt] of [[393, 852, 59, 34], [375, 667, 20, 0], [440, 956, 62, 34]]){
  const o = await phone(w, h, tp, bt, "dark"), {p, touch} = o, n = w + "x" + h; await acting(o); await o.click('#app [data-act="actopen"]'); await p.waitForTimeout(700); await o.click('#app [data-act="ashare"]'); await p.waitForSelector(".slk canvas"); await p.waitForTimeout(900);
  const info = () => p.evaluate(() => { const s = document.querySelector(".back:not(.out) > .sheet"), g = s && s.querySelector(".slk-g"); return s && {top: Math.round(s.getBoundingClientRect().top), cards: g.children.length, y: g.scrollTop, more: g.scrollHeight - g.clientHeight, last: Math.round(g.lastElementChild.getBoundingClientRect().bottom), foot: Math.round(g.getBoundingClientRect().bottom)}; });
  const a = await info(); t(a.cards >= 5 && a.more > 0, n + ": five pictures, more than fit", a);
  await o.pull(h * .65, h * .25, false); const u = await info(); await touch("touchEnd"); await p.waitForTimeout(400); t(u.top === a.top, n + ": pulling up doesn't lift the sheet", [a.top, u.top]); t(u.y > 40, n + ": it scrolls the pictures", u);
  for (let i = 0; i < 4; i++) await o.pull(h * .65, h * .25); const z = await info(); t(z.last <= z.foot + 1, n + ": down to the whole last picture", z);
  await o.click('[data-lk="opts"]'); await p.waitForTimeout(400); const st = () => p.evaluate(() => { const l = document.querySelector(".slk-l"), r = l.lastElementChild.getBoundingClientRect(), q = l.getBoundingClientRect(); return {txt: l.lastElementChild.textContent.slice(0, 8), cut: Math.round(r.bottom - Math.min(q.bottom, innerHeight)), scr: l.scrollHeight - l.clientHeight}; });
  const s0 = await st(); if (h > 800) t(s0.cut <= 0, n + ": all of Stats shows, Garmin's line too", s0); await o.pull(h * .8, h * .4); const s1 = await st(); t(s1.txt.startsWith("Garmin") && s1.cut <= 0, n + ": and its last line can always be reached", s1);
  await o.pull(a.top + 30, h * .85); t(!(await info()), n + ": pulling down closes it"); await o.ctx.close();
}
// rings
const css = src.slice(src.indexOf("<style"), src.lastIndexOf("</style>")).replace(/\/\*[\s\S]*?\*\//g, ""), loose = css.match(/:active(?![\w-])(?!:where\(:not\(\.np\)\))/g) || []; t(!loose.length, "every pressed style lets go during a drag (write :active:where(:not(.np)))", loose.length);
t(!/stroke-dasharray="' \+ \((?:c|C|f)\b/.test(src), "no ring draws its own dash: ringArc does it");
if (src.includes("function ringArc(")){ const i = src.indexOf("function ringArc("), ringArc = new Function(src.slice(i, src.indexOf("\n}", i) + 2) + ";return ringArc")();
  for (const [r, sw] of [[78, 14], [31, 7], [28, 6], [52, 9]]){ const cap = sw / (2 * Math.PI * r) * 100, seen = f => { const m = /dasharray="([\d.]+) 200"(?: stroke-dashoffset="(-?[\d.]+)")?/.exec(ringArc(f, r, sw)); return m[2] ? +m[1] + cap : 100; };
    t([.1, .32, .5, .8, .9].every(f => Math.abs(seen(f) - f * 100) < .1) && [.95, .97, .99].every(f => 100 - seen(f) >= Math.min(cap, 100 - f * 100) && 100 - seen(f) >= cap) && seen(1) === 100, "ring r" + r + ": the ends are part of the value, a clear gap until it's full"); } } else t(false, "ringArc is there");
t((src.match(/paRing\(cur\.ctl \/ 100,/g) || []).length === 2, "the Fitness circle is the score out of 100");
t(!errs.length, "no errors on screen", errs.slice(0, 3)); await b.close(); srv.close(); console.log(bad ? bad + " failed" : "swipe feel: all checks pass"); process.exit(bad ? 1 : 0);
