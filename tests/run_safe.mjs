// A run recorded with Start with my phone is never lost (Dec 8, 2026). Before, the run lived only in memory: an app update
// (reloadIfIdle) or a new day (newDay) reloaded the page mid-run when the phone was unlocked, iPhone could close the app in
// the background, and a run saved with no signal was dropped. Mocks the API in the browser (no live data) and fakes GPS. Checks:
//   - during a run its state (start, distance, step, session key) is written to the phone (localStorage hy-run)
//   - GPS: a short step counts, a gap at a believable speed (screen locked) counts in a straight line, a far jump doesn't
//   - a new version waiting does not reload the page mid-run
//   - after a reload the app offers "Your run is saved": Keep going brings the run back with its start time and distance
//   - Finish with no signal: the run waits in the outbox with its own id (cid), is checked off, and the saved run is cleared;
//     back online, it is sent once with that same id
//   - Save what I did after a reload saves the run (a short one opens the pre-filled form); Throw it away clears it
// Run: node tests/run_safe.mjs  (serves this folder itself).
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const PORT = 8171;
let newBuild = false;   // true: the app's version check sees a different index.html, as after a deploy
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } if (newBuild && p === "/index.html" && /\?v=/.test(q.url)) b = Buffer.concat([b, Buffer.from("<!-- new build -->")]);
    r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(PORT);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const iso = x => x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0");
const today = iso(new Date()), add = (d, n) => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + n); return iso(x); };
const dw = d => (new Date(d + "T12:00:00").getDay() + 6) % 7, monday = add(today, -dw(today));
const runToday = {name: "Casey", goal: "fitness", weekly: 15, longest: 6, prDist: "none", days: [dw(today), dw(add(today, 3))], longDay: dw(add(today, 3)), lifts: 0, liftExp: "Some", weight: 170, start: monday, built: add(today, -3), pv: 2};
const me = () => ({user: {id: "u1", name: "Casey Runner", email: "u1@t.test", terms_at: "2026-11-01T10:00:00Z"}, profile: runToday, activities: [], done: [], features: {},
  strava: {available: true, connected: false}, garmin: {available: true, connected: false},
  push: {key: "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U", devices: 0}});
const b = await chromium.launch();
async function open(){
  const ctx = await b.newContext({viewport: {width: 390, height: 844}}), p = await ctx.newPage(), calls = [], net = {down: false};
  p.on("pageerror", e => { console.log("FAIL page error: " + e.message); bad++; });
  await ctx.addInitScript(() => { try { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now())); } catch(e){}
    try { Object.defineProperty(Notification, "permission", {get: () => "default"}); } catch(e){}
    try { window.speechSynthesis && (window.speechSynthesis.speak = () => {}); } catch(e){}
    // fake GPS: the test feeds positions straight to the app's watch callback, with their own timestamps
    try { Object.defineProperty(navigator, "geolocation", {value: {watchPosition: (ok) => { window.__geo = ok; return 7; }, clearWatch: () => { window.__geo = null; }, getCurrentPosition: () => {}}}); } catch(e){} });
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => { const q = r.request(), u = new URL(q.url()).pathname, m = q.method();
    if (net.down && m !== "GET") return r.abort("internetdisconnected");
    let body = null; try { body = q.postDataJSON(); } catch(e){}
    if (m !== "GET") calls.push({m, u, body});
    if (u === "/api/activity" && m === "POST") return r.fulfill({json: {activity: {...body, id: "abcdef0123456789abcd", source: "manual"}}});
    return r.fulfill({json: u === "/api/me" ? me() : u === "/api/founding" ? {left: 80, max: 100, members: 20} : {}}); });
  await p.goto("http://localhost:" + PORT + "/"); await ready(p);
  return {p, ctx, calls, net};
}
async function ready(p){
  await p.waitForSelector("#tabbar", {timeout: 15000});
  await p.waitForFunction(() => !document.querySelector("#splash:not(.out)"), null, {timeout: 8000}).catch(() => {}); await p.waitForTimeout(1200);
}
async function lastStep(p){ for (let i = 0; i < 60 && !/Last step/.test(await p.$eval("#player .pl-next", e => e.innerText).catch(() => "Last step")); i++) await p.click('#player [data-pl="next"]'); }
// Today's look changes; the player's own action doesn't
const startRun = p => p.evaluate(k => { const x = document.createElement("button"); x.dataset.act = "play"; x.dataset.key = k; document.querySelector("#app").append(x); x.click(); x.remove(); }, today + "-0");
const stored = p => p.evaluate(() => JSON.parse(localStorage.getItem("hy-run") || "null"));
const toastTxt = p => p.$eval(".toast", e => e.innerText).catch(() => "");
// a point `mi` miles north of the start, at time t (ms)
const editRun = (p, f) => p.evaluate(f => { const r = JSON.parse(localStorage.getItem("hy-run")); new Function("r", f)(r); localStorage.setItem("hy-run", JSON.stringify(r)); }, f);
const fix = (p, mi, t) => p.evaluate(([mi, t]) => window.__geo && window.__geo({coords: {latitude: 38.9 + mi / 69.05, longitude: -77.03, accuracy: 8}, timestamp: t}), [mi, t]);
try {
  { const {p, ctx, calls, net} = await open();
    await startRun(p); await p.waitForSelector("#player", {timeout: 3000});
    await p.click('#player [data-pl="gps"]');
    const t0 = Date.now();
    await fix(p, 0, t0); await fix(p, 0.05, t0 + 20e3);              // a normal step: counts
    await fix(p, 0.55, t0 + 5 * 60e3 + 20e3);                          // 0.5 mi in 5 min (6 mph) after the screen was locked: counts
    await fix(p, 5.55, t0 + 5 * 60e3 + 30e3);                          // 5 mi in 10 s: a GPS jump, doesn't count
    await p.waitForTimeout(5600);
    const r = await stored(p);
    t(!!r && Math.abs(r.mi - 0.55) < 0.01, "GPS: a believable gap counts in a straight line, a jump doesn't (" + (r && r.mi.toFixed(3)) + " mi, want 0.55)");
    t(!!r && r.key === today + "-0" && r.start > 0 && r.gps === true && r.steps.length > 0 && r.u === "u1", "during the run its state is saved on the phone every few seconds");
    // a new version is published: coming back to the app must not reload it mid-run
    newBuild = true;
    await p.evaluate(() => { window.__still = 1; dispatchEvent(new Event("focus")); document.dispatchEvent(new Event("focusout")); }); await p.waitForTimeout(2500);
    t(await p.evaluate(() => window.__still === 1) && !!(await p.$("#player")), "a new version waiting does not reload the page mid-run");
    newBuild = false;
    // the page reloads anyway (iPhone closed it, or a crash): the run is offered back
    await p.reload(); await ready(p);
    t(!!(await p.$("#plres")) && /Your run is saved/.test(await p.$eval("#plres", e => e.innerText).catch(() => "")), "after a reload: Your run is saved, with Keep going / Save / Throw away");
    await editRun(p, "r.start -= 75 * 60e3; r.run += 75 * 60");   // as if it started 75 minutes ago
    const start = (await stored(p)).start;
    await p.reload(); await ready(p);
    await p.click('#plres [data-r="go"]'); await p.waitForTimeout(500);
    const back = await stored(p);
    t(!!(await p.$("#player")) && back && back.start === start && Math.abs(back.mi - 0.55) < 0.01 && back.gps && back.key === today + "-0", "Keep going: the run is back with its start time, distance and GPS");
    // no signal at the finish
    net.down = true;
    await lastStep(p);
    await p.click('#player [data-pl="end"]'); await p.waitForTimeout(1200);
    const ob = await p.evaluate(() => JSON.parse(localStorage.getItem("hy-outbox") || "[]"));
    const qa = ob.find(x => x.m === "POST" && x.p === "/api/activity");
    t(!!qa && !!qa.d.cid && qa.d.type === "run" && qa.d.minutes >= 70 && Math.abs(qa.d.mi - 0.55) < 0.01, "finished with no signal: the run waits on the phone with its own id (" + JSON.stringify(qa && qa.d).slice(0, 140) + ")");
    t(ob.some(x => x.p === "/api/done" && x.d.done === true), "finished with no signal: the session is still checked off (waiting to sync)");
    t(/saved on your phone/.test(await toastTxt(p)), "the toast says it's saved on the phone");
    t(!(await stored(p)), "the saved in-progress run is cleared once the run is saved");
    net.down = false; await p.evaluate(() => dispatchEvent(new Event("online"))); await p.waitForTimeout(1500);
    const sent = calls.filter(c => c.u === "/api/activity" && c.m === "POST");
    t(sent.length === 1 && sent[0].body.cid === qa.d.cid, "back online: the run is sent once, with the same id (" + sent.length + ")");
    t(!(await p.evaluate(() => localStorage.getItem("hy-outbox"))), "the outbox is empty after it syncs");
    await ctx.close(); }
  // Save what I did / Throw it away after a reload
  { const {p, ctx, calls} = await open();
    await startRun(p); await p.waitForSelector("#player", {timeout: 3000});
    await p.waitForTimeout(5600); await p.reload(); await ready(p);
    await editRun(p, "r.start -= 4 * 60e3; r.run += 240"); await p.reload(); await ready(p);
    await p.click('#plres [data-r="save"]'); await p.waitForTimeout(900);
    t(!(await stored(p)) && !(await p.$("#player")), "Save what I did: the saved run is cleared and the player doesn't reopen");
    t(!!(await p.$(".aform")) && +(await p.$eval("#a-min", e => e.value).catch(() => 0)) >= 4 && !calls.some(c => c.u === "/api/activity"), "Save what I did (a short run): the pre-filled form opens with its minutes");
    await ctx.close(); }
  { const {p, ctx, calls} = await open();
    await startRun(p); await p.waitForSelector("#player", {timeout: 3000});
    await p.reload(); await ready(p);
    await p.click('#plres [data-r="drop"]'); await p.waitForTimeout(500);
    t(!(await stored(p)) && !(await p.$("#player")) && !calls.some(c => c.u === "/api/activity"), "Throw it away: cleared, nothing saved");
    await p.reload(); await ready(p);
    t(!(await p.$("#plres")), "after Throw it away, the next open doesn't ask again");
    newBuild = true; await p.evaluate(() => { window.__still = 1; dispatchEvent(new Event("focus")); }); await p.waitForTimeout(2500);
    t(await p.evaluate(() => window.__still !== 1).catch(() => true), "control: with no run going, a new version does reload the app");
    newBuild = false; await ready(p);
    await p.click('[data-scr="session"]').catch(() => {}); await p.waitForTimeout(700);
    t(/Keep Mileset open on screen during the run/.test(await p.evaluate(() => document.body.innerText)), "Start with my phone says to keep Mileset open on screen");
    await ctx.close(); }
} catch(e){ console.log("FAIL " + (e && e.stack || e)); bad++; }
await b.close(); srv.close();
console.log(bad ? bad + " FAILED" : "ALL PASS"); process.exit(bad ? 1 : 0);
