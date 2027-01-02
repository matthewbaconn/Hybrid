// A finished run is kept until it's in the log (Jan 1, 2027: a member tapped Finish, nothing was saved and the run was gone). Finish wiped
// the run from the phone first, so one ended early, or one whose save failed, lived only in the form on screen and died with the app.
// The API is mocked in the browser: made-up people only.   Run: node tests/run_kept.mjs   (APP=folder picks the app; /jan1/ while it exists)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), ".."), APP = process.env.APP || (fs.existsSync(path.join(root, "jan1/index.html")) ? "jan1" : "."), PORT = +process.env.PORT || 8193;
const MIME = {".html": "text/html", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".woff2": "font/woff2"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html"; const f = [path.join(root, APP, p), path.join(root, p)].find(x => fs.existsSync(x)); if (!f){ r.writeHead(404); return r.end(); } r.writeHead(200, {"content-type": MIME[path.extname(p)] || "application/octet-stream"}); r.end(fs.readFileSync(f)); }).listen(PORT);
let bad = 0; const t = (ok, n, x) => { console.log((ok ? "ok   " : "FAIL ") + n + (ok || x === undefined ? "" : "\n     " + JSON.stringify(x))); if (!ok) bad++; };
// a Friday evening: an easy 5 miles, 50 minutes as one step, as the member had it
const DAY = "2027-01-01", KEY = DAY + "-0", RUN = {type: "easy", title: "Easy run · 5 mi", mi: 5, min: 50, k: "E", steps: [["Easy, you should be able to talk", 5, "E"]]};
const LIFT = {type: "lift", title: "Strength · upper body", mi: 0, min: 50, steps: [["Bench press 2 × 6"], ["Dumbbell row 2 × 10"]]};
const profile = s => ({name: "Sam", goal: "everyday", weekly: 10, longest: 3, prDist: "none", weight: 150, lifts: 5, liftExp: "Some", days: [0, 1, 2, 3, 4, 6], longDay: 6, cardio: "run", liftDays: [0, 1, 2, 3, 4], cardioDays: [2, 4, 6], ownWeek: 1, start: "2026-11-30", built: "2026-12-01", pv: 2, custom: {[KEY]: s}});
const b = await chromium.launch();
async function open(s = RUN){
  const ctx = await b.newContext({viewport: {width: 393, height: 852}, isMobile: true, hasTouch: true, serviceWorkers: "block", reducedMotion: "reduce", timezoneId: "America/New_York"}), p = await ctx.newPage(), calls = [], net = {say: "ok", user: "u1"}; p.setDefaultTimeout(8000);
  p.on("pageerror", e => t(false, "page error: " + e.message));
  await ctx.route(/^https:\/\//, r => { const u = new URL(r.request().url()), m = r.request().method(); if (!/workers\.dev$/.test(u.hostname)) return r.abort();
    const d = m === "GET" ? null : r.request().postDataJSON(); if (u.pathname === "/api/activity" && m === "POST"){ calls.push(d);
      if (net.say === "never") return; if (net.say === "fail") return r.fulfill({status: 500, json: {error: "Something went wrong."}}); return r.fulfill({json: {activity: {...d, id: "abcdef0123456789abcd", source: "manual"}}}); }
    if (u.pathname === "/api/me") return r.fulfill({json: {user: {id: net.user, name: "Sam", email: net.user + "@t.test", terms_at: "2026-11-01T00:00:00Z", created: "2026-11-12T00:00:00Z"}, profile: profile(s), activities: [], done: [], weights: [], features: {liftdays: true, simple: true, setorder: true, eachset: true},
      settings: {tz: "America/New_York", run_time: "07:00", notif_ask: 1, tips: ["today", "plan", "food", "training", "activities", "friends", "progress"]}}});
    return r.fulfill({json: {}}); });
  await ctx.addInitScript(() => { for (const [k, v] of [["hp-token", "test"], ["hy-nonew", "1"], ["hy-new", "9999"], ["hy-nask", String(Date.now())], ["hy-ftour", "1"]]) localStorage.setItem(k, v); try { speechSynthesis.speak = () => {}; } catch(e){} });
  await p.clock.install({time: new Date(DAY + "T19:00:00-05:00")}); const x = {p, ctx, calls, net}; await p.goto("http://localhost:" + PORT + "/index.html"); await ready(p); return x;
}
const ready = async p => { await p.waitForSelector("#tabbar", {timeout: 15000}); await p.waitForTimeout(700); await p.clock.runFor(1500); await p.waitForTimeout(300); };
const again = async p => { await p.reload(); await ready(p); };
const act = async (p, d) => { await p.evaluate(d => { const x = document.createElement("button"); Object.assign(x.dataset, d); (document.querySelector(".view") || document.body).append(x); x.click(); x.remove(); }, d); await p.waitForTimeout(300); };
const settle = async p => { await p.waitForTimeout(300); await p.clock.runFor(1200); await p.waitForTimeout(300); };
const run = async (p, min) => { await act(p, {act: "play", key: KEY}); await p.waitForSelector("#player"); await p.clock.fastForward(min * 60e3); await p.clock.runFor(500);
  await p.click('#player [data-pl="end"]'); await p.click('#player [data-pl="endyes"]', {timeout: 500}).catch(() => {}); await settle(p); };
const val = (p, q) => p.inputValue(q).catch(() => null), ask = p => p.$eval("#ranask", e => e.innerText).catch(() => ""), err = p => p.$eval(".aform .err", e => e.textContent).catch(() => "");
const shot = async (p, n) => { if (process.env.SHOTS) await p.screenshot({path: process.env.SHOTS + "/" + n + ".png"}); };

const jobs = [
async () => { const {p, ctx, calls} = await open(); await run(p, 30);
  t(!calls.length && await val(p, "#a-min") === "30" && /Not saved yet.*didn't measure the distance.*Save workout/.test(await err(p)), "Finish after 30 of 50 minutes: the form says it isn't saved yet and what to tap", [await val(p, "#a-min"), await err(p)]); await shot(p, "1-form");
  await again(p); t(/Your run isn't in your log yet/.test(await ask(p)) && /Easy run · 5 mi: 30 min/.test(await ask(p)), "the app closes on that form: the next open still has the run", await ask(p)); await shot(p, "2-next-open");
  await p.click('#ranask [data-r="save"]'); await settle(p); t(await val(p, "#a-min") === "30" && await val(p, "#a-type") === "run" && await val(p, "#a-date") === DAY, "Check and save brings the form back with its time, type and day");
  await p.fill("#a-mi", "3.1"); await p.click('.aform [data-act="asave"]'); await settle(p); t(calls.length === 1 && calls[0].mi === 3.1 && calls[0].minutes === 30 && calls[0].date === DAY, "it saves with the distance typed", calls);
  await again(p); t(!await ask(p) && calls.length === 1, "once saved, it isn't asked about or sent again"); await ctx.close(); },
async () => { const {p, ctx, calls} = await open(); await run(p, 30); await again(p); await p.click('#ranask [data-r="drop"]'); await again(p); t(!await ask(p) && !calls.length, "Throw it away: gone, nothing saved"); await ctx.close(); },
async () => { const {p, ctx, calls, net} = await open(); await run(p, 30); net.user = "u2"; await again(p); t(!await ask(p), "someone else signed in on the same phone isn't shown it"); await ctx.close(); },
async () => { const {p, ctx, calls} = await open(); await run(p, 30); await p.click('.aform [data-act="atoggle"]'); await settle(p); await act(p, {act: "atoggle"}); await p.fill("#a-mi", "3"); await p.fill("#a-min", "30"); await p.click('.aform [data-act="asave"]'); await settle(p); await again(p);
  t(calls.length === 1 && !await ask(p), "typed into a new form instead: not asked about again", calls); await ctx.close(); },
async () => { const {p, ctx, calls, net} = await open(); net.say = "fail"; await run(p, 47); t(calls.length === 1 && /Not saved yet/.test(await err(p)) && await val(p, "#a-mi") === "5", "a full run the server couldn't save says so", await err(p));
  net.say = "ok"; await again(p); t(/isn't in your log yet/.test(await ask(p)), "and is still there on the next open"); await ctx.close(); },
async () => { const {p, ctx, calls, net} = await open(); net.say = "never"; await run(p, 47); net.say = "ok"; await again(p); await settle(p); t(calls.length === 2 && calls[0].cid === calls[1].cid && calls[1].minutes === 47, "closed while it was saving: sent again by itself, with the same id", calls);
  await again(p); t(calls.length === 2, "and only once"); await ctx.close(); },
async () => { const {p, ctx, calls} = await open(); await run(p, 47); await again(p); t(calls.length === 1 && !await ask(p) && !(await p.evaluate(() => localStorage.getItem("hy-run") || localStorage.getItem("hy-ran"))), "a full run saves by itself as before and leaves nothing behind", calls); await ctx.close(); },
async () => { const {p, ctx, calls, net} = await open(LIFT); net.say = "fail"; await act(p, {act: "go", scr: "session"}); await p.click('[data-act="gtstart"]'); await p.waitForSelector("#gtimer"); await p.click('#gtimer [data-gt="done"]'); await p.clock.fastForward(20 * 60e3); await p.click('#gtimer [data-gt="end"]'); await p.waitForTimeout(100); await p.click('#gtimer [data-gt="save"]'); await settle(p);
  await again(p); t(calls.length === 1 && /Your workout isn't in your log yet/.test(await ask(p)), "a guided strength workout that couldn't be saved is kept too", [calls, await ask(p)]); await ctx.close(); }
];
await Promise.all([0, 1, 2].map(async k => { for (let i = k; i < jobs.length; i += 3) await jobs[i]().catch(e => t(false, "check " + (i + 1) + ": " + e.message.split("\n").slice(0, 3).join(" "))); }));
await b.close(); srv.close(); console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
