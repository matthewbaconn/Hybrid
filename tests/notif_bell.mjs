// The Notifications bell (Dec 21, 2026, option C "answers first"): beside the profile button on every tab, on only with Friends
// (features.friends). A fake member and a mocked API only. The shape is api/community.mjs's inbox().
// Run: node tests/notif_bell.mjs        SHOTS=<dir> also saves phone pictures (393 wide, dark and light).
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
import {fileURLToPath} from "node:url";
const root = path.resolve(process.env.ROOT || path.join(path.dirname(fileURLToPath(import.meta.url)), "..")), SHOTS = process.env.SHOTS || "";
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json", ".woff2": "font/woff2"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html"; const f = path.join(root, p); if (!f.startsWith(root)){ r.writeHead(404); r.end(); return; }
  fs.readFile(f, (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); });
await new Promise(r => srv.listen(0, "127.0.0.1", r)); const ORIGIN = "http://127.0.0.1:" + srv.address().port;
const NOW = "2026-12-10T14:00:00Z", today = "2026-12-10", ago = m => new Date(Date.parse(NOW) - m * 60e3).toISOString();
const add = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const PROFILE = {name: "Alex", goal: "half", raceDate: add(today, 84), goalSec: 6300, weekly: 28, longest: 9, prDist: "10k", prSec: 2880, days: [0, 1, 3, 5, 6], longDay: 6, lifts: 2, liftDays: [1, 4], liftExp: "Some", ownWeek: 1, weight: 168, heightIn: 69, age: 31, sex: "f", start: add(today, -17), built: add(today, -17), pv: 3, peak: 40};
const me = friends => ({user: {id: "u1", name: "Alex Runner", email: "bell@example.com", terms_at: "2026-11-01T10:00:00Z", created: add(today, -40)}, profile: PROFILE, activities: [], lifts: [], done: [], features: friends ? {friends: true} : {},
  strava: {available: true, connected: false}, garmin: {available: true, connected: true}, push: {key: "x", devices: 0}, settings: {tz: "America/New_York", run_time: "07:00"}});
const ITEMS = () => [
  {id: "n9", kind: "friend_request", title: "Jordan K wants to be friends", line: "Accept to see each other's workouts.", at: ago(5), seen: false, photo: null, initials: "JK", open: "#go=invites", answers: [{label: "Accept", yes: true}, {label: "Decline", yes: false}]},
  {id: "n8", kind: "invite", title: "Maya invited you to run", line: "Sunday, 7:00 AM. Long run, 4.5 mi.", at: ago(62), seen: false, photo: null, initials: "M", open: "#go=invites", answers: [{label: "I'm in", yes: true}, {label: "Can't make it", yes: false}]},
  {id: "n7", kind: "likes", title: "4 kudos on your 5 mi run", line: "Devon, Maya and 2 more.", at: ago(130), seen: false, photo: null, initials: "D", open: "#go=invites"},
  {id: "n6", kind: "club", title: "Sunday Long Run <b>Club</b>", line: "No meetup this Sunday.", at: ago(3 * 1440), seen: true, photo: null, initials: "", open: "#go=nothere"}];
let bad = 0; const t = (ok, name, x) => { console.log((ok ? "ok   " : "FAIL ") + name + (ok || x === undefined ? "" : "  " + JSON.stringify(x))); if (!ok) bad++; };
const b = await chromium.launch();
async function open({friends = true, theme = "dark", width = 393, text = 1, items = ITEMS(), fail = {}, ua} = {}){
  const ctx = await b.newContext({viewport: {width, height: 852}, isMobile: true, hasTouch: true, deviceScaleFactor: SHOTS ? 2 : 1, timezoneId: "America/New_York", locale: "en-US", ...(ua ? {userAgent: ua} : {})});
  await ctx.clock.setFixedTime(new Date(NOW));
  await ctx.addInitScript(([theme, text]) => { try { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-theme", theme); } catch(e){}
    if (text !== 1) document.addEventListener("DOMContentLoaded", () => { document.documentElement.style.fontSize = 16 * text + "px"; }); }, [theme, text]);
  const p = await ctx.newPage(), S = {items, calls: [], errs: [], fail}; p.on("pageerror", e => S.errs.push(e.message));
  await p.route(u => u.origin !== ORIGIN && !/workers\.dev|api\.milesetapp\.com|api\.hybrdrunning\.com/.test(u.host), r => r.abort());
  await p.route(/workers\.dev|api\.milesetapp\.com|api\.hybrdrunning\.com/, async r => { const q = r.request(), u = new URL(q.url()).pathname, box = () => ({unseen: S.items.filter(x => !x.seen).length, items: S.items});
    if (u === "/api/me") return r.fulfill({json: me(friends)});
    if (!u.startsWith("/api/notifications")) return r.fulfill({json: {ok: true}});
    S.calls.push([q.method(), u.slice(18), q.postDataJSON()]);
    if (S.fail[u.slice(18)]) return r.fulfill({status: S.fail[u.slice(18)], json: {error: "That request was taken back."}});
    if (u.endsWith("/seen")){ S.items = S.items.map(x => ({...x, seen: true})); return r.fulfill({json: {ok: true, unseen: 0}}); }
    if (u.endsWith("/answer")) S.items = S.items.filter(x => x.id !== q.postDataJSON().id);
    return r.fulfill({json: box()}); });
  await p.goto(ORIGIN + "/index.html"); await p.waitForTimeout(2600);
  return {p, S, ctx};
}
const shot = async (p, n) => { if (SHOTS) await p.screenshot({path: path.join(SHOTS, n + ".png")}); };
const bell = p => p.locator(".nbell:visible"), tabTo = async (p, x) => { await p.click('#tabbar [data-tab="' + x + '"]'); await p.waitForTimeout(500); };
const heads = p => p.$$eval(".nl section", xs => xs.filter(e => e.offsetParent).map(e => e.querySelector("h2").textContent + ":" + e.querySelectorAll(".nr").length));
const dot = p => p.evaluate(() => document.documentElement.classList.contains("nt-new"));

{ const {p, S, ctx} = await open({friends: false}); let n = await bell(p).count(); for (const x of ["plan", "food", "training", "activities"]){ await tabTo(p, x); n += await bell(p).count(); }
  t(n === 0 && !S.calls.length, "Friends off: no bell anywhere and the server is never asked", [n, S.calls]);
  await p.evaluate(() => { location.hash = "#go=notifs"; }); await p.waitForTimeout(500); t(!(await p.locator(".nl:visible, .ne:visible").count()), "Friends off: a link can't open the screen"); t(!S.errs.length, "Friends off: no page errors", S.errs); await ctx.close(); }

for (const theme of ["dark", "light"]){
  const {p, S, ctx} = await open({theme}), T = (ok, n, x) => t(ok, theme + ": " + n, x);
  for (const x of ["today", "plan", "food", "training", "activities"]){ await tabTo(p, x); await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(150);
    const g = await p.evaluate(() => { const v = s => [...document.querySelectorAll(s)].find(e => e.offsetParent), q = e => { const r = e.getBoundingClientRect(); return {x: r.left, r: r.right, w: r.width, h: r.height, cy: r.top + r.height / 2}; }; const a = v(".nbell"), c = v(".pfav"); return a && c && {a: q(a), c: q(c), sw: document.documentElement.scrollWidth}; });
    T(g && g.a.r <= g.c.x + 1 && g.c.x - g.a.r < 10 && Math.abs(g.a.cy - g.c.cy) < 1.5 && g.a.w >= 44 && g.a.h >= 44 && g.c.r <= 393 && g.sw <= 393, x + ": the bell sits level beside the profile button, 44 px", g); }
  await tabTo(p, "today"); T(await dot(p), "a dot when something is new"); await shot(p, "bell-today-" + theme);
  await bell(p).click(); await p.waitForTimeout(700); await shot(p, "bell-list-" + theme);
  T((await heads(p)).join() === "Needs an answer:2,Latest:2", "answers first, then the rest", await heads(p));
  T(await p.locator(".ibar-back:visible").innerText() === "Today" && !(await dot(p)), "a pushed screen with Back to Today, and the dot is gone");
  T(S.calls.filter(c => c[1] === "/seen").length === 1, "marked seen once", S.calls); T(await p.locator(".nr-w i:visible").count() === 3, "the new rows keep their dots this visit");
  T(await p.locator(".nr b b").count() === 0 && /<b>Club/.test(await p.locator('.nr[data-nt="n6"]').innerText()), "names are shown as plain text"); T(await p.locator('.nr[data-nt="n6"] button').count() === 0, "a row whose screen isn't here isn't a dead button");
  // answering: the row folds away smoothly
  const hs = await p.evaluate(async () => { const r = document.querySelector('.nr[data-nt="n9"]'), out = [r.offsetHeight]; r.querySelector(".y").click(); const t0 = performance.now(); while (performance.now() - t0 < 330){ await new Promise(q => requestAnimationFrame(q)); out.push(r.isConnected ? r.offsetHeight : -1); } return out; });
  T(new Set(hs).size > 5 && hs.every((h, i) => !i || h <= hs[i - 1]), "Accept folds the row away in steps, never a jump", hs);
  await p.waitForTimeout(500); T(S.calls.some(c => c[1] === "/answer" && c[2].id === "n9" && c[2].yes === true) && (await heads(p)).join() === "Needs an answer:1,Latest:2", "Accept is sent and the list settles", await heads(p));
  await p.locator('[data-nt="n8"] button:not(.y):not(.nr-m)').click(); await p.waitForTimeout(900); T(S.calls.some(c => c[1] === "/answer" && c[2].id === "n8" && c[2].yes === false) && (await heads(p)).join() === "Latest:2", "the last answer takes its heading with it", await heads(p));
  // a row opens on top of the list, the gear too, and Back returns to the list
  await p.click('.nr[data-nt="n7"] .nr-m'); await p.waitForTimeout(700); T(await p.locator(".ibar-back:visible").innerText() === "Notifications" || await p.locator(".ibar-back:visible").innerText() === "Back", "a row's screen goes back to Notifications");
  const h0 = await p.evaluate(() => history.length); await p.click(".ibar-back:visible"); await p.waitForTimeout(700); T((await heads(p)).join() === "Latest:2" && await p.evaluate(() => history.length) === h0, "and it does, as a step back and not another step in");
  await p.click(".nset:visible"); await p.waitForTimeout(700); T(/Notification settings/.test(await p.locator(".ibar-lt:visible").innerText()), "the gear opens notification settings"); await shot(p, "bell-settings-" + theme); await p.click(".ibar-back:visible"); await p.waitForTimeout(700); T((await heads(p)).join() === "Latest:2", "and Back returns to the list");
  S.items = []; await p.click(".ibar-back:visible"); await p.waitForTimeout(700); T(await bell(p).count() === 1, "Back lands on Today"); await bell(p).click(); await p.waitForTimeout(800); T(/all caught up/.test(await p.locator(".ne:visible").innerText()), "nothing left: all caught up"); await shot(p, "bell-empty-" + theme);
  T(!S.errs.length, "no page errors", S.errs); await ctx.close();
}
{ const day = new Date(NOW).toISOString().slice(0, 10), {p, S, ctx} = await open({items: ITEMS().map(x => x.id === "n8" ? {...x, train: {date: day, kind: "long"}} : x)});   // a yes to a workout invite says what your own plan has that day
  await bell(p).click(); await p.waitForTimeout(700); await p.click('[data-nt="n8"] .y'); await p.waitForTimeout(900); const c = (S.calls.find(c => c[1] === "/answer") || [])[2] || {};
  t(c.id === "n8" && c.yes === true && typeof c.kind === "string" && c.mi >= 0, "I'm in sends what your plan has that day", c); t(!S.errs.length, "invite yes: no page errors", S.errs); await ctx.close(); }
{ const {p, S, ctx} = await open({fail: {"/answer": 500}}); await bell(p).click(); await p.waitForTimeout(700); await p.click('[data-nt="n9"] .y'); await p.waitForTimeout(1100);
  t((await heads(p)).join() === "Needs an answer:2,Latest:2" && /taken back/.test(await p.locator("body").innerText()), "an answer that didn't go through puts the row back and says why", await heads(p)); t(!S.errs.length, "failed answer: no page errors", S.errs); await ctx.close(); }
{ const {p, S, ctx} = await open({fail: {"": 500}}); t(!(await dot(p)), "a failed load shows no dot"); await bell(p).click(); await p.waitForTimeout(800); t(/Couldn't load/.test(await p.locator(".ne:visible").innerText()), "a failed load says so");
  S.fail = {}; await p.click('[data-act="ntretry"]'); await p.waitForTimeout(800); t((await heads(p)).join() === "Needs an answer:2,Latest:2", "Try again loads it", await heads(p)); await ctx.close(); }
{ const {p, S, ctx} = await open(); await p.evaluate(() => { location.hash = "#go=notifs"; }); await p.waitForTimeout(900); t((await heads(p)).length === 2, "#go=notifs opens it from a push");
  const c = await ctx.newCDPSession(p), touch = (type, x) => c.send("Input.dispatchTouchEvent", {type, touchPoints: type === "touchEnd" ? [] : [{x, y: 400}]}); await touch("touchStart", 4); for (let x = 20; x <= 340; x += 20){ await touch("touchMove", x); await p.waitForTimeout(12); } await touch("touchEnd"); await p.waitForTimeout(900);
  t(await bell(p).count() === 1 && !(await p.locator(".nl:visible").count()), "a swipe from the left edge goes back"); t(!S.errs.length, "swipe: no page errors", S.errs); await ctx.close(); }
for (const [width, text] of [[320, 1], [393, 1.35], [1280, 1]]){ const {p, ctx} = await open({width, text}); const w0 = await p.evaluate(() => document.documentElement.scrollWidth); await bell(p).click(); await p.waitForTimeout(700);
  const o = await p.evaluate(() => ({w: document.documentElement.scrollWidth, cut: [...document.querySelectorAll(".nr b,.nr small,.nr-b button,.nr-w,.nset")].filter(e => e.offsetParent && (e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().right > innerWidth)).map(e => e.textContent)}));
  t(w0 <= width && o.w <= width && !o.cut.length, width + " px, text x" + text + ": nothing cut or wider than the screen", [w0, o]); await shot(p, "bell-" + width + "-x" + text); await ctx.close(); }
await b.close(); srv.close(); console.log(bad ? bad + " failed" : "notifications bell: all checks pass"); process.exit(bad ? 1 : 0);
