// Day one without a watch, and the one reminder to connect (Dec 30, 2026; both held, docs/build13-preview.md). A made-up member, no live data.
// Checks, dark and light, 390 and 320 wide: "No watch? Check in instead" turns the watch step into the check-in and is saved to the account;
// the check-in gives a recovery score and counts as the step; Done sits beside Start and checks the workout off; someone with a watch, and
// everyone while it's held, sees Today as before. The reminder is a slim row (tests/slim_rows.mjs has the look): it shows once, opens Devices and apps, is
// used up by the notification's tap, and never comes with a device connected, in week one, or when the server says no.
//   node tests/no_watch.mjs        SHOTS=folder saves the pictures
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), ".."), T = "2027-01-19", SHOTS = process.env.SHOTS; if (SHOTS) fs.mkdirSync(SHOTS, {recursive: true});
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json", ".woff2": "font/woff2"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html"; fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(0);
await new Promise(r => srv.on("listening", r)); const PORT = srv.address().port; await import("../plan.js"); const HP = globalThis.HP;
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const b = await chromium.launch(), {BUILD13} = await import("../api/build13.mjs"), MINE = ["nowatch", "connectask"];
async function open({ago = 0, feats = MINE, me: more = {}, set = {}, theme = "dark", w = 390, h = 844, hash = "", hm = "07:40", show = true, ls = [], css = "", nav = false} = {}){
  const joined = HP.addDays(T, -ago), mon = HP.mondayOf(joined), features = {ask: true, ...Object.fromEntries([...BUILD13.filter(k => !MINE.includes(k) && (nav || k !== "nav")), ...feats].map(k => [k, true]))};
  // miAsked: this member already said 15 miles is right. Without it the one-time miles question comes before the first-week card (tests/ask_miles.mjs).
  const me = {user: {id: "u1", name: "Casey", email: "c@t.test", terms_at: joined + "T10:00:00Z", created: joined + "T12:00:00Z"}, profile: {name: "Casey", goal: "hyrox", raceDate: HP.addDays(mon, 14 * 7 + 5), days: [0, 1, 2, 3, 4, 5], longDay: 5, weekly: 15, longest: 6, miAsked: joined, prDist: "none", lifts: 2, liftExp: "Some", weight: 160, age: 30, start: mon, startOn: joined, built: joined, pv: 6, rwFit: 1},
    activities: [], done: ago ? [joined + "-0"] : [], features, coach: true, strava: {available: true, connected: false}, garmin: {available: true, connected: false}, settings: {tz: "America/New_York", ai: true, tips: ["today", "plan", "food", "training", "activities", "moved"], ...set}, ...more};
  const c = await b.newContext({viewport: {width: w, height: h}, deviceScaleFactor: SHOTS ? 2 : 1, isMobile: true, hasTouch: true, colorScheme: theme, timezoneId: "America/New_York", serviceWorkers: "block"});
  await c.addInitScript(l => { for (const [k, v] of l) if (localStorage.getItem(k) === null) localStorage.setItem(k, v); }, [["hp-token", "t"], ["hy-new", "9999"], ["hy-nask", String(Date.parse("2028-01-01"))], ["hy-ftour", "1"], ["hy-theme", theme], ...ls]);
  if (css) await c.addInitScript(x => addEventListener("DOMContentLoaded", () => { const s = document.createElement("style"); s.textContent = x; document.head.appendChild(s); }), css);
  const p = await c.newPage(); p.puts = []; p.asks = 0; p.errs = []; p.on("pageerror", e => p.errs.push(e.message)); await p.clock.install({time: new Date(T + "T" + hm + ":00-05:00")});
  await p.route(u => u.port !== String(PORT), async r => { const u = new URL(r.request().url()); if (!/workers\.dev|milesetapp/.test(u.host)) return r.abort();
    if (u.pathname === "/api/me") return r.fulfill({json: me});
    if (u.pathname === "/api/settings"){ const x = JSON.parse(r.request().postData() || "{}"); p.puts.push(x); Object.assign(me.settings, x); return r.fulfill({json: {settings: me.settings}}); }
    if (u.pathname === "/api/connect-ask"){ p.asks++; const yes = show && !me.settings.connect_asked; if (yes) me.settings.connect_asked = true; return r.fulfill({json: yes ? {show: true} : {show: false, done: show}}); }
    return r.fulfill({json: {ok: true}}); });
  p.run = async ms => { for (let i = 0; i < ms; i += 500){ await p.clock.runFor(500); await p.waitForTimeout(30); } };
  p.start = async () => { await p.goto("http://localhost:" + PORT + "/" + hash); await p.waitForSelector("#tabbar"); await p.run(6000); };
  p.txt = s => p.locator(s).first().innerText().catch(() => ""); p.has = s => p.locator(s).count().then(n => n > 0); p.tap = async s => { await p.locator(s).first().evaluate(e => e.click()); await p.run(1500); };
  p.shot = async n => { if (SHOTS) await p.screenshot({path: path.join(SHOTS, n + ".png")}); };
  p.end = async () => { t(!p.errs.length, "no page errors" + (p.errs.length ? ": " + p.errs[0] : "")); await c.close(); };
  await p.start(); return p;
}
const wide = p => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
try {
  // 1. day one, no watch
  for (const [theme, w, h] of [["dark", 390, 844], ["light", 320, 568]]){ const n = theme + " " + w + ": ", p = await open({theme, w, h});
    t(/Connect a watch/.test(await p.txt(".t6week, .t6nx")) && /No watch\? Check in instead/.test(await p.txt(".t6no")), n + "the watch step offers a check-in instead");
    const go = await p.locator(".t6go2 .t6go").first().boundingBox(), dn = await p.locator(".t6go2 .t6done").first().boundingBox();
    t(go && dn && Math.abs(go.y - dn.y) < 2 && dn.x > go.x + go.width - 1 && dn.height >= 44 && go.width > dn.width, n + "Done sits beside Start");
    t(await p.locator(".t6hero").first().locator(".t6done").count() === 1 && /See the workout/.test(await p.txt(".t6hero .t6link")), n + "one Done, and the details one row below");
    await p.tap("[data-act=fwnowatch]"); t(p.puts.some(x => x.nowatch === true), n + "no watch is saved to the account, so every phone knows");
    t(/Check in this morning/.test(await p.txt(".t6nx")) && /Check in for recovery/.test(await p.txt(".t6wl")), n + "the step and the link under the rings are the check-in now");
    t(await wide(p) <= 0, n + "nothing runs off the side"); await p.shot("day-one-" + theme);
    await p.tap(".t6nx"); t(await p.has("[data-act=cisave], .card.ci"), n + "it opens the check-in"); for (const [k, v] of [["sleep_h", 7], ["sleep_q", 4], ["soreness", 2], ["energy", 4], ["stress", 2]]) await p.locator(`[data-act=ciset][data-k=${k}][data-v="${v}"]`).first().click(); await p.tap("[data-act=cisave]");
    t(/\d\d/.test(await p.txt(".t6ring")), n + "a recovery score, with no watch: " + (await p.txt(".t6ring")).replace(/\s+/g, " "));
    t(/Log one meal/.test(await p.txt(".t6nx")) && /1 of 3/.test(await p.evaluate(() => document.querySelector("#app").innerText)), n + "checked in: the step counts and the meal is next");
    await p.tap(".t6go2 .t6done"); t(await p.has(".t6hero.t6dn") || await p.has(".back:not(.out)"), n + "Done checks the workout off"); await p.end(); }
  { const p = await open({hm: "15:10", set: {nowatch: true}}); t(/Log one meal/.test(await p.txt(".t6nx")) , "in the afternoon the meal comes first, and no watch is remembered on a new phone: " + /Check in for recovery/.test(await p.txt(".t6wl"))); await p.end(); }
  for (const [n, o] of [["Garmin connected", {me: {garmin: {available: true, connected: true}}}], ["Oura connected", {me: {devices: [{id: "oura", available: true, connected: true, sleep: true}]}}], ["held", {feats: []}]]){
    const p = await open(o); t(!(await p.has(".t6go2 .t6done")) && await p.has(".t6hero .hbig") && !/Check in instead/.test(await p.txt("#app")), n + ": Today is as it was"); await p.end(); }
  // the new Today (`nav`, its own layout): the same first step, and its one Done sits beside Start
  { const p = await open({nav: true}); t(/No watch\? Check in instead/.test(await p.txt(".t6no")), "new Today: the watch step offers a check-in too"); const go = await p.locator(".t6go2 .t6go").first().boundingBox(), dn = await p.locator(".t6go2 .t6dn2").first().boundingBox();
    t(go && dn && Math.abs(go.y - dn.y) < 2 && dn.height >= 44 && await p.locator(".t6hero .t6done").count() === 0, "new Today: one Done, beside Start"); await p.tap("[data-act=fwnowatch]"); t(/Check in this morning/.test(await p.txt(".t6nx")) && p.puts.some(x => x.nowatch === true), "new Today: the step is the check-in now, and it's saved"); await p.shot("day-one-new"); await p.end(); }
  // 2. the reminder's row
  for (const theme of ["dark", "light"]){ const p = await open({ago: 8, theme}); t(await p.has(".slm") && p.asks === 1, theme + ": eight days in, nothing connected: the slim row"); await p.shot("row-" + theme);
    t(await wide(p) <= 0 && await p.locator(".slm:visible button").evaluateAll(l => l.length === 2 && l.every(x => x.getBoundingClientRect().height >= 44)), theme + ": fits, buttons are easy to tap");
    if (theme === "dark"){ await p.tap(".slm:visible [data-act=cago]"); t(/Devices and apps/.test(await p.txt("#app")), "tapping it opens Devices and apps"); await p.tap("#app [data-act=back]:visible"); t(await p.has(".t6hero:visible") && !(await p.has(".slm:visible")), "back on Today: the row is gone"); }
    else { await p.tap(".slm:visible [data-act=cax]"); t(!(await p.has(".slm")) && !(await p.has(".wask")), "the X closes it, and the small Link a watch card is gone too"); }
    await p.start(); t(!(await p.has(".slm")) && p.asks === 1, theme + ": opened again: not shown, not even asked"); await p.end(); }
  { const p = await open({ago: 8, w: 320, h: 568}); const x = await p.locator(".slm:visible").boundingBox(); t(x && x.height <= 56 && await wide(p) <= 0, "the smallest iPhone: still one thin row"); await p.shot("row-small"); await p.end(); }
  { const p = await open({ago: 8, hash: "#connect"}); t(!(await p.has(".slm")) && /Devices and apps/.test(await p.txt("#app")) && p.asks === 1, "the notification's tap opens Devices and apps, and uses up the one reminder"); await p.start(); t(!(await p.has(".slm")) && p.asks === 1, "no row after it"); await p.end(); }
  { const p = await open({ago: 8}); t(!(await p.has(".back")) && await p.evaluate(() => getComputedStyle(document.body).overflow !== "hidden" && document.activeElement === document.body), "quiet: nothing dimmed, the page still scrolls, the keyboard focus stays put");
    await p.tap('#tabbar [data-tab="plan"]'); await p.tap('#tabbar [data-tab="today"]'); await p.run(3000); t(await p.has(".slm") && p.asks === 1, "leaving Today and coming back: still there, asked for once"); await p.end(); }
  { const p = await open({ago: 8, hash: "#connect", set: {connect_asked: true}}); t(!(await p.has(".slm")) && /Devices and apps/.test(await p.txt("#app")), "tapped after it was seen: Devices and apps, not the row again"); await p.end(); }
  { const p = await open({ago: 8, hash: "#food"}); t(!(await p.has(".slm")) && !p.asks, "on another tab: it waits, and nothing is used up"); await p.end(); }
  for (const [n, o] of [["week one", {ago: 6}], ["Garmin connected", {ago: 8, me: {garmin: {available: true, connected: true}}}], ["the server says no", {ago: 8, show: false}], ["held", {ago: 8, feats: []}]]){ const p = await open(o); t(!(await p.has(".slm")) && p.asks === (n === "the server says no" ? 1 : 0), n + ": no row"); await p.end(); }
} catch(e){ console.log("FAIL " + e.stack); bad++; }
await b.close(); srv.close(); console.log(bad ? bad + " failed" : "no watch: all checks pass"); process.exit(bad ? 1 : 0);
