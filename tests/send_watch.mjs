// Send to watch, the Plan tab button and sheet (Dec 10, 2026). Mocks the API in the browser (no live data). Checks:
//   - the Plan tab shows a "Send to watch" row; tapping opens ONE sheet
//   - Garmin connected: "Send my plan to Garmin" POSTs /api/garmin/workouts, toasts the count, the row then reads "On your watch · n workouts"
//   - Garmin needs permission: the sheet shows Reconnect Garmin
//   - nothing connected: Connect Garmin goes to Devices and apps, no POST
//   - Apple Watch in a browser: "Coming soon", no button, no API call
//   - Apple Watch in the iPhone app (Dec 21, a mocked MilesetWatch plugin): switch on asks once and sends the week; a done workout goes
//     over again on its own; an unchanged week doesn't; off takes them off; denied, iOS 16, the paywall and signing out
//   - no horizontal overflow at 320 and 390
// Run: node tests/send_watch.mjs  (serves this folder itself). SHOTS=<dir> saves phone screenshots.
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const PORT = 8141;
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(PORT);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const iso = x => x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0");
const today = iso(new Date()), add = (d, n) => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + n); return iso(x); };
const dw = d => (new Date(d + "T12:00:00").getDay() + 6) % 7, monday = add(today, -dw(today));
const prof = {name: "Casey", goal: "half", raceDate: add(monday, 7 * 14 + 6), weekly: 20, longest: 8, prDist: "none", days: [0, 1, 2, 3, 4, 5, 6].filter(d => d !== dw(add(today, 1))), longDay: dw(add(today, 2)), lifts: 0, liftExp: "Some", weight: 170, start: add(monday, -14), built: add(monday, -14), pv: 2};
const me = garmin => ({user: {id: "u1", name: "Casey Runner", email: "u1@t.test", terms_at: "2026-11-01T10:00:00Z"}, profile: prof, activities: [], done: [], features: {},
  strava: {available: true, connected: false}, garmin: {available: true, connected: false, ...garmin}, push: {key: "", devices: 0}});
const b = await chromium.launch();
// the iPhone app: Capacitor's bridge with a pretend MilesetWatch that remembers what it was asked
const nativeShell = o => { const L = window.__aw = [], P = {MilesetWatch: {status: async () => { L.push(["status"]); return {state: o.state || "ask"}; }, request: async () => { L.push(["request"]); if (o.after) o.state = o.after; return {state: o.state || "ask"}; },
    sync: async a => { L.push(["sync", a.items]); return {state: o.state, added: a.items.length, removed: 0, total: a.items.length}; }, clear: async () => { L.push(["clear"]); }}};
  window.Capacitor = {isNativePlatform: () => true, getPlatform: () => "ios", Plugins: P}; };
async function open(garmin, o = {}){
  const ctx = await b.newContext({viewport: {width: o.w || 390, height: 844}, deviceScaleFactor: o.dsf || (process.env.SHOTS ? 2 : 1)}), p = await ctx.newPage(), calls = [];
  p.on("pageerror", e => { console.log("FAIL page error: " + e.message); bad++; });
  await ctx.addInitScript(th => { try { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-ck-" + new Date().toISOString().slice(0, 10), "1"); localStorage.setItem("hy-theme", th); } catch(e){} }, o.theme || process.env.THEME || "dark");
  if (o.native) await ctx.addInitScript(nativeShell, o.native);
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => { const u = new URL(r.request().url()).pathname, m = r.request().method();
    if (u !== "/api/me" && u !== "/api/founding") calls.push(m + " " + u);
    const body = u === "/api/me" ? {...me(garmin), ...(o.me || {})} : u === "/api/founding" ? {left: 80, max: 100, members: 20} : u === "/api/garmin/workouts" ? (o.reply || {ok: true, added: 5, upcoming: 5}) : {ok: true};
    return r.fulfill({json: body}); });
  await p.goto("http://localhost:" + PORT + "/");
  await p.waitForSelector("#tabbar", {timeout: 15000});
  await p.waitForFunction(() => !document.querySelector("#splash:not(.out)"), null, {timeout: 8000}).catch(() => {}); await p.waitForTimeout(900);
  await p.click('#tabbar [data-tab="plan"]'); await p.waitForTimeout(500);
  return {p, ctx, calls};
}
const txt = (p, sel) => p.$eval(sel, e => e.innerText).catch(() => "");
const overflow = async p => { const r = await p.evaluate(() => ({sw: document.documentElement.scrollWidth, iw: innerWidth, bad: [...document.querySelectorAll(".sheet.sws, .sheet.sws *, .swb")].filter(e => e.getBoundingClientRect().right > innerWidth + 1 || e.getBoundingClientRect().left < -1).map(e => (e.className.baseVal ?? e.className) + JSON.stringify(e.getBoundingClientRect()))})); if (r.bad.length || r.sw > r.iw + 1) console.log("overflow", JSON.stringify(r)); return r.bad.length > 0 || r.sw > r.iw + 1; };
const shot = async (p, name) => { if (process.env.SHOTS) await p.screenshot({path: process.env.SHOTS + "/" + name + ".png"}); };
try {
  { const {p, ctx, calls} = await open({connected: true, workouts: null});
    t(/Send to watch/.test(await txt(p, ".swb")), "Plan tab: a 'Send to watch' row");
    t(!(await overflow(p)), "390: row fits");
    await shot(p, "plan-send");
    await p.click(".swb"); await p.waitForTimeout(300);
    t((await p.$$(".back .sheet")).length === 1 && !!(await p.$('.sheet.sws[role="dialog"][aria-modal="true"]')), "opens exactly one sheet");
    t(/Apple Watch\s*Coming soon/.test((await txt(p, ".sheet.sws")).replace(/\n+/g, " ")), "Apple row says Coming soon");
    t((await p.$$(".sws .swt")).length === 2 && !(await p.$(".sws .swt:nth-of-type(2) button, .sws .swt:nth-of-type(2) input")), "Apple row has no button");
    await shot(p, "send-sheet");
    await p.click('.sws [data-act="gwsync"]'); await p.waitForTimeout(700);
    t(calls.filter(c => c === "POST /api/garmin/workouts").length === 1, "tap send: one POST /api/garmin/workouts (" + calls.join(", ") + ")");
    t(/5 workouts sent/.test(await p.evaluate(() => document.body.innerText)), "toast: 5 workouts sent");
    t(/5 upcoming workouts are on your Garmin/.test(await txt(p, ".sheet.sws")) && (await p.$$(".back .sheet")).length === 1, "sheet stays, one sheet, shows the count");
    await p.click('.sws [data-act="close"]'); await p.waitForTimeout(300);
    t(/On your watch · 5 workouts/.test(await txt(p, ".swb")), "row now reads 'On your watch · 5 workouts'");
    t(calls.every(c => !/apple|health/i.test(c)), "no Apple API call");
    await ctx.close(); }
  { const {p, ctx} = await open({connected: true, workouts: null}, {reply: {ok: false, why: "needs_permission"}});
    await p.click(".swb"); await p.click('.sws [data-act="gwsync"]'); await p.waitForTimeout(700);
    t(/Reconnect Garmin/.test(await txt(p, ".sheet.sws")) && !!(await p.$('.sws [data-act="gmconnect"]')), "needs permission: sheet shows Reconnect Garmin");
    await ctx.close(); }
  { const {p, ctx} = await open({connected: true, workouts: -1});
    await p.click(".swb");
    t(!!(await p.$('.sws [data-act="gmconnect"]')) && !(await p.$('.sws [data-act="gwsync"]')), "garmin.workouts -1: Reconnect Garmin, no send");
    await ctx.close(); }
  { const {p, ctx, calls} = await open({connected: false});
    await p.click(".swb"); await p.waitForTimeout(300);
    t(/Connect Garmin/.test(await txt(p, ".sheet.sws")) && !(await p.$('.sws [data-act="gwsync"]')), "not connected: Connect Garmin, no send button");
    await shot(p, "send-sheet-none");
    await p.click('.sws [data-act="swconnect"]'); await p.waitForTimeout(500);
    t(/Devices and apps/.test(await txt(p, "body")) && !(await p.$(".sheet.sws")), "Connect Garmin opens Devices and apps and closes the sheet");
    t(calls.every(c => !/garmin\/workouts/.test(c)), "no POST to /api/garmin/workouts (" + calls.join(", ") + ")");
    await ctx.close(); }
  { const {p, ctx} = await open({connected: true, workouts: 5}, {w: 320});
    t(/On your watch · 5 workouts/.test(await txt(p, ".swb")), "320: row reads On your watch · 5 workouts");
    t(!(await overflow(p)), "320: row fits");
    await p.click(".swb"); await p.waitForTimeout(300);
    t(!(await overflow(p)), "320: sheet fits (no horizontal overflow)");
    await ctx.close(); }
  { const {p, ctx} = await open({connected: false}, {w: 320, theme: "light"});
    await p.click(".swb"); await p.waitForTimeout(300);
    t(!(await overflow(p)), "320 light: sheet fits");
    await ctx.close(); }
  const aw = p => p.evaluate(() => window.__aw.map(x => [x[0], x[1] && x[1].length, JSON.stringify(x[1] || "")])), count = async (p, k) => (await aw(p)).filter(x => x[0] === k).length;
  const act = (p, a, d = {}) => p.evaluate(([a, d]) => { const e = document.createElement("button"); e.dataset.act = a; Object.assign(e.dataset, d); document.body.append(e); e.click(); e.remove(); }, [a, d]);   // the app's own handler for that button
  { const {p, ctx, calls} = await open({connected: false}, {native: {state: "ask", after: "on"}});
    await p.waitForTimeout(1800);
    t(await count(p, "sync") === 0 && await count(p, "request") === 0, "iPhone app: nothing asked or sent before the switch is on");
    await p.click(".swb"); await p.waitForTimeout(300);
    t(/^Send to watch\s+Apple Watch/.test(await txt(p, ".sheet.sws")) && !/Coming soon/.test(await txt(p, ".sheet.sws")), "iPhone app: Apple Watch first, no Coming soon");
    t(!(await overflow(p)), "iPhone app: sheet fits"); await shot(p, "apple-off");
    await p.click('.sws [data-aw]'); await p.waitForTimeout(700);
    const L = await aw(p), s1 = L.filter(x => x[0] === "sync")[0], its = s1 ? JSON.parse(s1[2]) : [];
    t(L.filter(x => x[0] === "request").length === 1 && its.length > 0 && its.every(x => /^\d{4}-\d\d-\d\d-\d$/.test(x.key) && x.date >= today && x.date <= add(today, 6) && x.w.blocks.length), "switch on: asks Apple once, sends " + its.length + " workouts of the next 7 days");
    t(new RegExp(its.length + " workouts? (is|are) in the Workout app").test(await txt(p, ".sheet.sws")) && await p.$eval(".sws [data-aw]", e => e.checked), "sheet: says how many are there, switch on"); await shot(p, "apple-on");
    t(!!(await p.$('.sws [data-act="hkconnect"]')), "Apple Health not linked: offers it, so workouts check off");
    await p.click('.sws [data-act="close"]'); await p.waitForTimeout(2500);
    t(new RegExp("On your watch · " + its.length).test(await txt(p, ".swb")), "row reads On your watch"); t(await count(p, "sync") === 1, "same week: not sent twice");
    await act(p, "done", {key: its[0].key}); await p.waitForTimeout(2300);
    const s2 = (await aw(p)).filter(x => x[0] === "sync");
    t(s2.length === 2 && JSON.parse(s2[1][2]).length === its.length - 1, "a workout checked off comes off by itself");
    t(calls.every(c => !/watch|garmin\/workouts/.test(c)), "nothing about it goes to the server");
    await p.click(".swb"); await p.waitForTimeout(200); await p.click('.sws [data-aw]'); await p.waitForTimeout(400);
    t(await count(p, "clear") === 1 && !(await p.$eval(".sws [data-aw]", e => e.checked)), "switch off: taken off the watch"); await p.click('.sws [data-act="close"]'); await p.click('#tabbar [data-tab="today"]'); await p.waitForTimeout(1900); await p.click('#tabbar [data-tab="plan"]'); await p.click(".swb"); await p.waitForTimeout(300);
    t(await count(p, "sync") === 2, "off stays off");
    await p.click('.sws [data-aw]'); await p.waitForTimeout(500); await act(p, "logoutgo"); await p.waitForTimeout(300);
    t(await count(p, "clear") === 2, "signing out takes them off"); await ctx.close(); }
  { const {p, ctx} = await open({connected: true, workouts: 5}, {native: {state: "ask", after: "denied"}, w: 320, theme: "light"});
    await p.click(".swb"); await p.waitForTimeout(200); await p.click('.sws [data-aw]'); await p.waitForTimeout(500);
    t(/turned off for Mileset/.test(await txt(p, ".sheet.sws")) && !(await p.$eval(".sws [data-aw]", e => e.checked)) && await count(p, "sync") === 0, "Don't Allow: says where to allow it, nothing sent"); t(!(await overflow(p)), "320 light: Apple sheet fits"); await shot(p, "apple-denied"); await ctx.close(); }
  { const {p, ctx} = await open({connected: false}, {native: {state: "old"}});
    await p.click(".swb"); await p.waitForTimeout(300);
    t(/Needs iOS 17/.test(await txt(p, ".sheet.sws")) && !(await p.$(".sws [data-aw]")), "iOS 16: says it needs iOS 17, no switch"); await ctx.close(); }
  { const {p, ctx} = await open({connected: false}, {native: {state: "on"}, me: {limits: {limited: true, paywall_enabled: true, auto_adjust: true, dynamic_fuel: true, watch_workouts: false, meal_prep: true, race_search: true}}});
    await p.click(".swb"); await p.waitForTimeout(200); await p.click('.sws [data-aw]'); await p.waitForTimeout(500);
    t(await count(p, "request") === 0 && await count(p, "sync") === 0, "behind Pro like Garmin: opens the upgrade, sends nothing"); await ctx.close(); }
} finally { await b.close(); srv.close(); }
console.log(bad ? bad + " FAILED" : "all ok"); process.exit(bad ? 1 : 0);
