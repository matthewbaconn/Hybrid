// Member requests, first batch (Dec 30, 2026): the date of a workout logged by hand can be corrected, a color of its own for workouts
// that weren't planned (and their right names in the month), and pace compared at a heart rate the member picks. A stand-in API, no live data.
// Run: node tests/member_requests_a.mjs   SHOTS=<folder> saves pictures, light and dark. Strides are in tests/cardiac_drift.mjs.
import {chromium} from "playwright"; import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import {fileURLToPath} from "node:url";
import "../plan.js"; const HP = globalThis.HP, add = HP.addDays;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), SHOTS = process.env.SHOTS;
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".woff2": "font/woff2", ".wasm": "application/wasm"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html"; fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); return r.end(); } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); });
await new Promise(r => srv.listen(0, "127.0.0.1", r)); const O = "http://127.0.0.1:" + srv.address().port;
let bad = 0; const ok = (c, m, d) => { console.log((c ? "ok   " : "FAIL ") + m + (c || d === undefined ? "" : "  " + JSON.stringify(d))); if (!c) bad++; };
const today = "2026-12-09", hid = n => String(n).padStart(20, "a");
const PROF = {name: "Alex", goal: "half", raceDate: add(today, 88), goalSec: 6300, weekly: 24, longest: 8, prDist: "10k", prSec: 2880, days: [0, 2, 4, 6], longDay: 6, lifts: 3, liftDays: [1, 2, 4], liftExp: "Some", ownWeek: 1, weight: 168, heightIn: 69, age: 31, sex: "f", start: "2026-11-30", built: "2026-12-21", pv: HP.PLAN_V, autoAdj: false};
let n = 0; const A = (date, type, mi, minutes, name, x) => ({id: hid(++n), source: "manual", date, type, mi, minutes, name, avg_hr: 0, ...x});
const acts = [A("2026-12-08", "run", 5, 45, "Evening run"), A("2026-12-05", "bike", 12, 50, "Ride"), A("2026-12-05", "lift", 0, 35, "Core"), A("2026-12-03", "other", 0, 40, "Yoga", {sport: "Yoga"})];
// 12 weeks: an easy run at about 140 bpm that gets faster, and a harder one at about 160 that holds
for (let w = 11; w >= 1; w--){ const m = add("2026-12-07", -7 * w); acts.push(A(add(m, w === 1 ? 2 : 1), "run", w === 1 ? 5.5 : 5, 52 - (11 - w) * .5, "Easy run", {avg_hr: 139 + w % 3})); acts.push(A(add(m, w === 1 ? 4 : 3), "run", 6, 49, "Tempo run", {avg_hr: 159 + w % 3})); }
// an easy run with 6 strides at the end, second by second as Garmin sends it
const TR = (() => { const t = [0], d = [0], h = [140]; let T = 0, D = 0; const go = (s, v, hr) => { for (let k = 0; k < s; k += 5){ T += 5; D += v * 5; t.push(T); d.push(Math.round(D)); h.push(hr); } }; go(1920, 2.98, 142); for (let i = 0; i < 6; i++){ go(20, 5.2, 159); go(60, 2.7, 157); }
  let p = "", px = 0, py = 0; const e = v => { v = v < 0 ? ~(v << 1) : v << 1; let o = ""; while (v >= 32){ o += String.fromCharCode((32 | v & 31) + 63); v >>= 5; } return o + String.fromCharCode(v + 63); };
  d.forEach(m => { const x = Math.round((38.9 + m / 111000) * 1e5), y = -7700000; p += e(x - px) + e(y - py); px = x; py = y; }); return {v: 1, p, t, d, h}; })();
acts.push(A("2026-12-07", "run", 4.3, 40, "Easy run and strides", {source: "garmin", trk: 1, avg_hr: 144, laps: JSON.stringify(HP.trackSplits(TR, 1609.344).map(x => [Math.round(x.m), Math.round(x.s), x.hr]))})); const STR = acts.at(-1).id;
const b = await chromium.launch(), errs = [];
async function open(theme, features, w = 393){
  const c = await b.newContext({viewport: {width: w, height: 852}, deviceScaleFactor: SHOTS ? 2 : 1, isMobile: true, hasTouch: true, timezoneId: "America/New_York"}); await c.clock.setFixedTime(new Date(today + "T14:00:00Z"));
  await c.addInitScript(th => { for (const [k, v] of Object.entries({"hp-token": "t", "hy-new": "9999", "hy-nask": String(Date.now()), "hy-nonew": "1", "hy-theme": th, "hy-wkkey": "1"})) localStorage.setItem(k, v); }, theme);
  const p = await c.newPage(), sent = []; p.setDefaultTimeout(8000); p.on("pageerror", e => errs.push(e.message)); const mine = structuredClone(acts);
  await p.route(/^https?:\/\/(?!127\.0\.0\.1)/, r => { const u = new URL(r.request().url()); if (!/workers\.dev|milesetapp|hybrdrunning/.test(u.host)) return r.abort();
    const body = () => JSON.parse(r.request().postData() || "{}"), M = r.request().method();
    if (u.pathname === "/api/me") return r.fulfill({json: {user: {id: "u1", name: "Alex", email: "a@t.test", terms_at: "2026-11-01T10:00:00Z", created: "2026-09-20"}, profile: PROF, activities: mine, done: [], features, strava: {available: true}, garmin: {available: true}, push: {key: "x", devices: 0},
      settings: {tz: "America/New_York", units_pref: "imperial", tips: ["today", "plan", "food", "activities", "training"]}}});
    if (/track$/.test(u.pathname)) return r.fulfill({json: {track: TR}});
    if (M === "POST" && u.pathname === "/api/activity"){ sent.push(["log", body()]); return r.fulfill({json: {activity: {...body(), id: hid(99), source: "manual", name: "Run"}}}); }
    if (M === "PUT" && u.pathname === "/api/settings"){ sent.push(["set", body()]); return r.fulfill({json: {settings: {units_pref: "imperial", ...(body().phr_at ? {phr_at: body().phr_at} : {})}}}); }
    if (M === "PUT" && /details$/.test(u.pathname)){ const x = mine.find(a => u.pathname.includes(a.id)); sent.push(["act", body()]); Object.assign(x, body()); return r.fulfill({json: {ok: true, activity: {type: x.type, name: x.name, mi: x.mi, minutes: x.minutes, date: x.date}, gear: []}}); }
    return r.fulfill({json: {ok: true}}); });
  const go = async t => { await p.goto(O + "/#" + t); await p.reload(); await p.waitForSelector("#tabbar:not([hidden])"); await p.waitForTimeout(1200); await p.evaluate(() => document.querySelectorAll(".back").forEach(x => x.remove())); };
  const prog = async () => { await go("training"); await p.evaluate(() => { const x = document.createElement("button"); x.dataset.act = "go"; x.dataset.scr = "t-easy"; document.querySelector(".pane:not(.off), .view").append(x); x.click(); x.remove(); }); await p.waitForTimeout(700); };
  const tap = s => p.evaluate(s => [...document.querySelectorAll(s)].find(e => !e.closest(".pane.off")).click(), s);
  const shot = async (name, el) => { if (SHOTS) await (el ? p.locator(el).first() : p).screenshot({path: SHOTS + "/" + name + ".png"}); };
  return {p, c, sent, go, prog, tap, shot};
}
const ON = {simple: true, effort: true, hrpace: true, offplan: true};
await Promise.all(["light", "dark"].map(async th => {
  const {p, c, sent, go, prog, tap, shot} = await open(th, ON), at = th + ": ";
  await go("plan"); await shot("plan-week-" + th);
  const day = await p.evaluate(() => [...document.querySelectorAll(".pane:not(.off) .pv6-day")].filter(e => e.querySelector(".pv6-ex")).map(e => e.id)); ok(day.includes("d-2026-12-08"), at + "a run on a strength day carries the color on its day", day);
  await tap('[data-act="pcal"]'); await p.waitForTimeout(800); await shot("plan-month-" + th);
  const cells = await p.evaluate(() => Object.fromEntries([...document.querySelectorAll(".pane:not(.off) .cd[data-date]")].map(e => [e.dataset.date, [...e.querySelectorAll(".cl")].map(x => [x.textContent, x.className])])));
  const has = (d, t) => (cells[d] || []).some(x => x[0] === t && /c-extra/.test(x[1]));
  ok(has("2026-12-08", "Run 5"), at + "the month says Run 5, not Cardio, in the color for unplanned", cells["2026-12-08"]); ok((cells["2026-12-05"] || []).map(x => x[0]).join() === "Ride,Lift", at + "a ride and a lift on a rest day read Ride and Lift", cells["2026-12-05"]); ok(has("2026-12-03", "Yoga"), at + "yoga reads Yoga", cells["2026-12-03"]);
  ok(Object.values(cells).flat().filter(x => /c-extra/.test(x[1])).length === 4, at + "planned days keep their own colors", Object.values(cells).flat().filter(x => /c-extra/.test(x[1])));
  ok(await p.evaluate(() => /Not planned/.test(document.querySelector(".pane:not(.off) .wkkey-p").innerText)), at + "the color key names it");
  await prog(); const card = () => p.evaluate(() => document.querySelector(".pane:not(.off) .phr:not(.adrift)")?.innerText.replace(/\s+/g, " "));
  const c0 = await card(); ok(/Your easy runs are/.test(c0) && /Easy pace/.test(c0) && /Compare at/.test(c0), at + "it starts on easy runs, as before", c0); await shot("pace-easy-" + th, ".pane:not(.off) .phr:not(.adrift)");
  await p.locator(".pane:not(.off) #phr-at").selectOption("160"); await p.waitForTimeout(500); const c1 = await card();
  ok(sent.some(x => x[0] === "set" && x[1].phr_at === 160), at + "the pick is saved to the account", sent); ok(/runs around 160 bpm/.test(c1) && /155 to 165 bpm/.test(c1) && /8:10/.test(c1), at + "the card compares the runs around 160 bpm", c1); await shot("pace-160-" + th, ".pane:not(.off) .phr:not(.adrift)");
  await p.locator(".pane:not(.off) #phr-at").selectOption(""); await p.waitForTimeout(400); ok(/Your easy runs are/.test(await card()) && sent.at(-1)[1].phr_at === null, at + "and back to easy runs");
  const id = acts[0].id, edit = async () => { await p.evaluate(id => { const x = document.createElement("button"); x.dataset.act = "aedit"; x.dataset.id = id; document.body.append(x); x.click(); x.remove(); }, id); await p.waitForSelector("#apl-date"); await p.waitForTimeout(600); };
  await go("activities"); await edit(); ok(await p.inputValue("#apl-date") === "2026-12-08", at + "the edit sheet has its date"); await p.locator("#apl-date").scrollIntoViewIfNeeded(); await shot("edit-date-" + th);
  await p.fill("#apl-date", "2026-12-20"); await p.locator('[data-act="aplsave"]:visible').click(); await p.waitForTimeout(400); ok(!sent.some(x => x[0] === "act") && /Pick today or an earlier day/.test(await p.innerText(".apls")), at + "a day still to come is refused");
  await p.fill("#apl-date", "2026-12-01"); await p.locator('[data-act="aplsave"]:visible').click(); await p.waitForTimeout(900); const e = sent.filter(x => x[0] === "act"); ok(e.length === 1 && JSON.stringify(e[0][1]) === '{"date":"2026-12-01"}', at + "only the date is sent", e);
  const act = (a, x) => p.evaluate(([a, x]) => { const b = document.createElement("button"); b.dataset.act = a; Object.assign(b.dataset, x); document.body.append(b); b.click(); b.remove(); }, [a, x || {}]);
  await go("activities"); await act("actgo", {id: STR}); await p.waitForSelector(".adrift:visible"); await p.waitForTimeout(900); const dr = await p.locator(".adrift:visible").innerText();
  ok(/your 6 strides with the minute after each/.test(dr) && /Steady heart/.test(dr), at + "a run with strides leaves them out of the drift", dr); await shot("drift-" + th, ".adrift:visible");
  await go("today"); await act("alog"); await p.waitForSelector(".sx-log:visible"); await p.waitForTimeout(600); for (const [k, v] of [["a-mi", "7"], ["a-min", "56"], ["a-sec", "47"]]) await p.locator("#" + k + ":visible").fill(v); await shot("log-" + th, ".sx-log:visible");
  await p.locator('[data-act="asave"]:visible').click(); await p.waitForTimeout(700); const lg = sent.find(x => x[0] === "log"); ok(lg && lg[1].seconds === 3407 && lg[1].minutes === 57, at + "the shorter log form keeps the seconds", lg);
  await go("plan"); await tap('[data-act="pcal"]'); await p.waitForTimeout(700); ok(await p.evaluate(() => !/Run 5/.test(document.querySelector('.pane:not(.off) .cd[data-date="2026-12-08"]').innerText)), at + "the plan follows: the run left Dec 8");
  await c.close();
}).concat((async () => {   // held: members see the plan and Progress as they were, with the names in the month put right
  const {p, c, go, prog, tap} = await open("light", {simple: true, effort: true}); await go("plan"); await tap('[data-act="pcal"]'); await p.waitForTimeout(700);
  ok(await p.evaluate(() => !document.querySelector(".c-extra,.pv6-ex") && !/Not planned/.test(document.body.innerText)), "held: no new color"); ok(await p.evaluate(() => /Run 5/.test(document.querySelector('.pane:not(.off) .cd[data-date="2026-12-08"]').innerText)), "held: an extra run is called a run all the same");
  await prog(); ok(await p.evaluate(() => !document.querySelector("#phr-at") && !!document.querySelector(".phr")), "held: no heart rate to pick"); await c.close();
})(), (async () => { const {p, c, prog, shot} = await open("light", ON, 320); await prog(); await p.locator(".pane:not(.off) #phr-at").selectOption("160"); await p.waitForTimeout(400);
  ok(await p.evaluate(() => { const r = document.querySelector(".pane:not(.off) .phr-at").getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && document.documentElement.scrollWidth <= innerWidth; }), "it fits the smallest iPhone"); await shot("pace-160-320", ".pane:not(.off) .phr:not(.adrift)"); await c.close(); })()));
ok(!errs.length, "no app errors", errs.slice(0, 3)); await b.close(); srv.close(); console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
