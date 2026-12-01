// Day 1 prompt (Vesper experiment app-d1-prompt, Matthew, Dec 1, 2026: "Start all three"; 6 members had a plan and no
// first workout). On a workout day, a member who has never checked off or synced a workout gets one sheet when the app
// opens: today's session and one button that starts it. Once a day, on 3 different days at most, not the day the plan is
// built (the first-plan sheet covers that), never after the first workout. Exposure goes to settings (d1p = shown, then
// tap or skip) so the nightly can count it. Nothing leaves the app. Mocks the API in the browser (no live data).
// Run: node tests/day1_prompt.mjs  (serves this folder itself; SHOTS=<dir> saves phone screenshots)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const PORT = 8103;
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(PORT);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const iso = x => x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0");
const today = iso(new Date()), add = (d, n) => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + n); return iso(x); };
const dw = d => (new Date(d + "T12:00:00").getDay() + 6) % 7, monday = add(today, -dw(today));
// plan built 3 days ago, a run today (and 3 days from now)
const runToday = {name: "Casey", goal: "fitness", weekly: 15, longest: 6, prDist: "none", days: [dw(today), dw(add(today, 3))], longDay: dw(add(today, 3)), lifts: 0, liftExp: "Some", weight: 170, start: monday, built: add(today, -3), pv: 2};
const restToday = {...runToday, days: [dw(add(today, 2)), dw(add(today, 4))], longDay: dw(add(today, 4))};
const liftToday = {...runToday, days: [dw(add(today, 2)), dw(add(today, 4))], longDay: dw(add(today, 4)), lifts: 1, liftDays: [dw(today)]};
const me = (profile, extra) => ({user: {id: "abcdef1234567890", name: "Casey Runner", email: "u1@t.test", terms_at: "2026-11-01T10:00:00Z", created: add(today, -3) + "T10:00:00Z"},
  profile, activities: [], done: [], features: {}, strava: {available: true, connected: false}, garmin: {available: true, connected: false},
  push: {key: "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U", devices: 0}, ...extra});
const b = await chromium.launch();
let cur = null; const put = [];
async function ctxNew(init = {}){
  const ctx = await b.newContext({viewport: {width: 390, height: 844}}), p = await ctx.newPage();
  p.on("pageerror", e => { console.log("FAIL page error: " + e.message); bad++; });
  await ctx.addInitScript(init => { try { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-new", "9999");
    for (const k in init) if (localStorage.getItem(k) == null) localStorage.setItem(k, init[k]); } catch(e){}
    try { Object.defineProperty(Notification, "permission", {get: () => "default"}); } catch(e){} }, init);
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev|\/api\//, async r => {
    const u = new URL(r.request().url());
    if (u.pathname === "/api/me") return r.fulfill({json: cur});
    if (u.pathname === "/api/founding") return r.fulfill({json: {left: 80, max: 100, members: 20}});
    if (u.pathname === "/api/settings" && r.request().method() === "PUT"){ const j = JSON.parse(r.request().postData() || "{}"); if (j.d1p) put.push(j.d1p);
      return r.fulfill({json: {settings: {...(cur.settings || {}), ...(j.d1p ? {d1p: j.d1p} : {})}}}); }
    return r.fulfill({json: {}});
  });
  return {ctx, p};
}
const open = async (p, j) => { cur = j; await p.goto("http://localhost:" + PORT + "/"); await p.waitForSelector("#tabbar", {timeout: 15000});
  await p.waitForFunction(() => !document.querySelector("#splash:not(.out)"), null, {timeout: 8000}).catch(() => {}); await p.waitForTimeout(1200); };
const sheet = p => p.$eval(".sheet.d1p", e => e.innerText.replace(/\s+/g, " ")).catch(() => "");
const shot = async (p, f) => { if (process.env.SHOTS) await p.screenshot({path: process.env.SHOTS + "/" + f}); };
try {
  // 1. never trained, a run today, plan built earlier: the sheet, one Start button, the server is told
  { const {ctx, p} = await ctxNew({"hy-nask": String(Date.now())});
    const n0 = put.length; await open(p, me(runToday));
    const s = await sheet(p);
    t(/Day 1/.test(s) && /Your first workout is today/.test(s), "never trained, run today: the Day 1 sheet opens (" + s.slice(0, 90) + ")");
    t((await p.$$(".sheet.d1p [data-act=d1pgo]")).length === 1 && /Start it now/.test(s), "one Start it now button");
    t(/No watch needed/.test(s) && !!(await p.$(".sheet.d1p [data-act=d1pskip]")), "says no watch is needed, with Not today");
    t(put.slice(n0).join() === "shown", "the server is told it was shown, once (" + put.slice(n0).join() + ")");
    await shot(p, "d1p-run.png");
    await p.click(".sheet.d1p [data-act=d1pgo]"); await p.waitForTimeout(500);
    t(!(await p.$(".sheet.d1p")) && !!(await p.$("#player")), "one tap closes the sheet and opens the phone coach for today's run");
    t(put.slice(n0).join() === "shown,tap", "the tap is saved (" + put.slice(n0).join() + ")");
    await shot(p, "d1p-coach.png");
    // same phone, same day: not again
    await open(p, me(runToday)); t(!(await p.$(".sheet.d1p")), "opened again the same day: no second sheet");
    await ctx.close(); }

  // 2. Not today: gone, saved as skip, and no notifications sheet stacks up behind it on this open
  { const {ctx, p} = await ctxNew();
    const n0 = put.length; await open(p, me(runToday));
    t(!!(await p.$(".sheet.d1p")), "the Day 1 sheet leads, ahead of the notifications ask");
    await p.click(".sheet.d1p [data-act=d1pskip]"); await p.waitForTimeout(3500);
    t(!(await p.$(".back")), "Not today: the sheet is gone and nothing else pops up on this open");
    t(put.slice(n0).join() === "shown,skip", "Not today is saved as skip (" + put.slice(n0).join() + ")");
    await ctx.close(); }

  // 3. a lift day: the button opens today's session
  { const {ctx, p} = await ctxNew({"hy-nask": String(Date.now())});
    await open(p, me(liftToday));
    const s = await sheet(p);
    t(/Open today's workout/.test(s) && /exercises/.test(s), "lift day: Open today's workout, with the exercise count (" + s.slice(0, 90) + ")");
    await shot(p, "d1p-lift.png");
    await p.click(".sheet.d1p [data-act=d1pgo]"); await p.waitForTimeout(500);
    t(!(await p.$(".sheet.d1p")) && !(await p.$("#player")) && /Today's session/.test(await p.evaluate(() => document.body.innerText)), "one tap opens today's session screen, not the phone coach");
    await ctx.close(); }

  // 4. who never gets it
  const none = async (j, init, name) => { const {ctx, p} = await ctxNew({"hy-nask": String(Date.now()), ...init}); const n0 = put.length; await open(p, j);
    t(!(await p.$(".sheet.d1p")) && put.slice(n0).length === 0, name); await ctx.close(); };
  await none(me(runToday, {done: [add(today, -1) + "-0"]}), {}, "trained already (a check-off): no sheet, nothing sent");
  await none(me(runToday, {activities: [{id: "a1", date: add(today, -1), type: "run", name: "Run", source: "strava", mi: 3}]}), {}, "a synced run since joining: no sheet");
  await none(me(restToday), {}, "rest day today: no sheet (the first-workout card on Today covers it)");
  await none(me({...runToday, built: today}), {}, "plan built today: no sheet (the first-plan sheet already leads with Day 1)");
  await none(me(runToday, {settings: {d1p: "skip", d1p_n: 3}}), {}, "shown on 3 days already (server count): no sheet");
  await none(me(runToday), {"hy-d1p": add(today, -1) + " 3 abcdef12"}, "shown on 3 days already (this phone): no sheet");
  await none(me(runToday), {"hy-nod1p": "1"}, "test opt-out: no sheet");

  // 5. another account used this phone today: this member still gets it
  { const {ctx, p} = await ctxNew({"hy-nask": String(Date.now()), "hy-d1p": today + " 1 zzzzzzzz"});
    await open(p, me(runToday)); t(!!(await p.$(".sheet.d1p")), "another account's mark on this phone doesn't count");
    t(/^\d{4}-\d\d-\d\d 1 abcdef12$/.test(await p.evaluate(() => localStorage.getItem("hy-d1p"))), "this phone now remembers the day for this account");
    await ctx.close(); }

  // 6. a second day: shown again, the count goes up
  { const {ctx, p} = await ctxNew({"hy-nask": String(Date.now()), "hy-d1p": add(today, -1) + " 1 abcdef12"});
    await open(p, me(runToday, {settings: {d1p: "skip", d1p_n: 1}}));
    t(!!(await p.$(".sheet.d1p")) && (await p.evaluate(() => localStorage.getItem("hy-d1p"))) === today + " 2 abcdef12", "skipped yesterday, still never trained: shown again today (day 2 of 3)");
    await ctx.close(); }
} catch(e){ console.log("FAIL error: " + e.message); bad++; }
await b.close(); srv.close();
console.log(bad ? bad + " FAILED" : "ALL PASS"); process.exit(bad ? 1 : 0);
