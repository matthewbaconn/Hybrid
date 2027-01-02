// Phone coach "then it logs itself" (feature audit, biggest gap 6, Dec 2, 2026; incident activation-none-trained).
// Finishing Start with my phone used to open a pre-filled form that still needed Save, so a member who closed the app
// there lost the workout and stayed "never trained". Mocks the API in the browser (no live data). Checks:
//   - never trained, run today: Start it now -> an hour passes (fake clock) -> Finish: the run is POSTed to /api/activity
//     (type run, today's date, the session's name, minutes), today's session is checked off (PUT /api/done, key
//     <today>-0), the toast says "First workout logged and checked off", the workout sheet opens ("Nice run") to rate it
//   - Today then shows the session as done (no Start button)
//   - Finish after a few seconds, or after tapping Next straight to the last step: nothing is saved or checked off; the pre-filled form opens
//   - the save fails: the session stays checked off and the pre-filled form opens with the error, so nothing is lost
// Run: node tests/phone_log.mjs  (serves this folder itself). SHOTS=<dir> saves phone screenshots.
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const PORT = 8117;
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(PORT);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const iso = x => x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0");
const today = iso(new Date()), add = (d, n) => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + n); return iso(x); };
const dw = d => (new Date(d + "T12:00:00").getDay() + 6) % 7, monday = add(today, -dw(today));
const runToday = {name: "Casey", goal: "fitness", weekly: 15, longest: 6, prDist: "none", days: [dw(today), dw(add(today, 3))], longDay: dw(add(today, 3)), lifts: 0, liftExp: "Some", weight: 170, start: monday, built: add(today, -3), pv: 2};
const me = () => ({user: {id: "u1", name: "Casey Runner", email: "u1@t.test", terms_at: "2026-11-01T10:00:00Z"}, profile: runToday, activities: [], done: [], features: {},
  strava: {available: true, connected: false}, garmin: {available: true, connected: false},
  push: {key: "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U", devices: 0}});
const b = await chromium.launch();
async function open({failSave = false} = {}){
  const ctx = await b.newContext({viewport: {width: 390, height: 844}}), p = await ctx.newPage(), calls = [];
  await p.clock.install();
  p.on("pageerror", e => { console.log("FAIL page error: " + e.message); bad++; });
  await ctx.addInitScript(() => { try { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now())); } catch(e){}
    try { Object.defineProperty(Notification, "permission", {get: () => "default"}); } catch(e){}
    try { window.speechSynthesis && (window.speechSynthesis.speak = () => {}); } catch(e){} });
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => { const q = r.request(), u = new URL(q.url()).pathname, m = q.method();
    let body = null; try { body = q.postDataJSON(); } catch(e){}
    if (m !== "GET") calls.push({m, u, body});
    if (u === "/api/activity" && m === "POST"){
      if (failSave) return r.fulfill({status: 500, json: {error: "Couldn't save just now. Try again."}});
      return r.fulfill({json: {activity: {...body, id: "abcdef0123456789abcd", source: "manual"}}});
    }
    return r.fulfill({json: u === "/api/me" ? me() : u === "/api/founding" ? {left: 80, max: 100, members: 20} : {}}); });
  await p.goto("http://localhost:" + PORT + "/");
  await p.waitForSelector("#tabbar", {timeout: 15000});
  await p.waitForFunction(() => !document.querySelector("#splash:not(.out)"), null, {timeout: 8000}).catch(() => {}); await p.waitForTimeout(900);
  return {p, ctx, calls};
}
async function lastStep(p){ for (let i = 0; i < 60 && !/Last step/.test(await p.$eval("#player .pl-next", e => e.innerText).catch(() => "Last step")); i++) await p.click('#player [data-pl="next"]'); }
const toastTxt = p => p.$eval(".toast", e => e.innerText).catch(() => "");
try {
  // 1. full session finished
  { const {p, ctx, calls} = await open();
    await p.click(".t6hero .t6go"); await p.waitForSelector("#player", {timeout: 3000});
    await p.clock.fastForward("01:15:00"); await lastStep(p);   // 75 minutes in, then on to the last step
    await p.click('#player [data-pl="end"]'); await p.click('#player [data-pl="endyes"]', {timeout: 400}).catch(() => {}); await p.waitForTimeout(700);
    const post = calls.find(c => c.u === "/api/activity" && c.m === "POST"), dn = calls.find(c => c.u === "/api/done");
    t(!!post && post.body.type === "run" && post.body.date === today && !!post.body.name && post.body.minutes >= 1, "finished: the run is saved by itself (" + JSON.stringify(post && post.body).slice(0, 120) + ")");
    t(!!dn && dn.body.key === today + "-0" && dn.body.done === true, "finished: today's session is checked off");
    t(/First workout logged and checked off/.test(await toastTxt(p)), "first workout toast shows");
    t(!!(await p.$(".back.apl .apls")) && /run complete/i.test(await p.$eval(".back.apl .apl-k", e => e.innerText).catch(() => "")), "the workout sheet opens to rate how it felt");
    t(!(await p.$(".aform")), "no pre-filled form that still needs Save");
    if (process.env.SHOTS) await p.screenshot({path: process.env.SHOTS + "/phone-log-sheet.png"});
    await p.click('.back.apl [data-act="close"]').catch(() => {}); await p.waitForTimeout(400);
    t(!(await p.$(".t6hero .t6go")), "Today: the Start button is gone once the run is logged");
    if (process.env.SHOTS) await p.screenshot({path: process.env.SHOTS + "/phone-log-today.png"});
    await ctx.close(); }
  // 2. finished early
  { const {p, ctx, calls} = await open();
    await p.click(".t6hero .t6go"); await p.waitForSelector("#player", {timeout: 3000});
    const many = /^1 \/ ([2-9]|\d\d)/.test(await p.$eval("#player .pl-top span:last-child", e => e.innerText).catch(() => ""));
    await p.click('#player [data-pl="end"]'); await p.click('#player [data-pl="endyes"]', {timeout: 400}).catch(() => {}); await p.waitForTimeout(700);
    t(many, "the test run has more than one step");
    t(!calls.some(c => c.u === "/api/activity" || c.u === "/api/done"), "finished after a few seconds: nothing saved or checked off");
    t(!!(await p.$(".aform")) && (await p.$eval("#a-name", e => e.value).catch(() => "")) !== "", "finished early: the pre-filled form opens instead");
    await ctx.close(); }
  // 2b. tapped Next straight through
  { const {p, ctx, calls} = await open();
    await p.click(".t6hero .t6go"); await p.waitForSelector("#player", {timeout: 3000});
    await lastStep(p); await p.click('#player [data-pl="end"]'); await p.click('#player [data-pl="endyes"]', {timeout: 400}).catch(() => {}); await p.waitForTimeout(700);
    t(!calls.some(c => c.u === "/api/activity" || c.u === "/api/done") && !!(await p.$(".aform")), "tapped Next to the last step in seconds: nothing saved, the pre-filled form opens");
    await ctx.close(); }
  // 3. save fails
  { const {p, ctx, calls} = await open({failSave: true});
    await p.click(".t6hero .t6go"); await p.waitForSelector("#player", {timeout: 3000});
    await p.clock.fastForward("01:15:00"); await lastStep(p);
    await p.click('#player [data-pl="end"]'); await p.click('#player [data-pl="endyes"]', {timeout: 400}).catch(() => {}); await p.waitForTimeout(900);
    t(calls.some(c => c.u === "/api/done" && c.body.done === true), "save failed: the session is still checked off");
    t(!!(await p.$(".aform")) && /Couldn't save/.test(await p.$eval(".aform .err", e => e.innerText).catch(() => "")), "save failed: the pre-filled form opens with the error, so nothing is lost");
    await ctx.close(); }
} catch(e){ console.log("FAIL " + (e && e.stack || e)); bad++; }
await b.close(); srv.close();
console.log(bad ? bad + " FAILED" : "ALL PASS"); process.exit(bad ? 1 : 0);
