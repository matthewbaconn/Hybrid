// Send to watch, the Plan tab button and sheet (Dec 10, 2026). Mocks the API in the browser (no live data). Checks:
//   - the Plan tab shows a "Send to watch" row; tapping opens ONE sheet
//   - Garmin connected: "Send my plan to Garmin" POSTs /api/garmin/workouts, toasts the count, the row then reads "On your watch · n workouts"
//   - Garmin needs permission: the sheet shows Reconnect Garmin
//   - nothing connected: Connect Garmin goes to Devices and apps, no POST
//   - Apple Health / Apple Watch: "Coming soon", no button, no API call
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
async function open(garmin, o = {}){
  const ctx = await b.newContext({viewport: {width: o.w || 390, height: 844}, deviceScaleFactor: o.dsf || (process.env.SHOTS ? 2 : 1)}), p = await ctx.newPage(), calls = [];
  p.on("pageerror", e => { console.log("FAIL page error: " + e.message); bad++; });
  await ctx.addInitScript(th => { try { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-ck-" + new Date().toISOString().slice(0, 10), "1"); localStorage.setItem("hy-theme", th); } catch(e){} }, o.theme || process.env.THEME || "dark");
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => { const u = new URL(r.request().url()).pathname, m = r.request().method();
    if (u !== "/api/me" && u !== "/api/founding") calls.push(m + " " + u);
    const body = u === "/api/me" ? me(garmin) : u === "/api/founding" ? {left: 80, max: 100, members: 20} : u === "/api/garmin/workouts" ? (o.reply || {ok: true, added: 5, upcoming: 5}) : {ok: true};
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
    t(/Apple Health and Apple Watch\s*Coming soon/.test((await txt(p, ".sheet.sws")).replace(/\n+/g, " ")), "Apple row says Coming soon");
    t((await p.$$(".sws .swt")).length === 2 && !(await p.$(".sws .swt:nth-of-type(2) button")), "Apple row has no button");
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
} finally { await b.close(); srv.close(); }
console.log(bad ? bad + " FAILED" : "all ok"); process.exit(bad ? 1 : 0);
