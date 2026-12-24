// App Store rating (Build 11, Dec 22, 2026): when the iPhone app may ask Apple for its own star popup, and when it must stay
// quiet. The real app runs in a browser as the iPhone app (a stand-in for the native plugin counts the calls), with a test
// member, a mocked API and a clock the test moves. No live data.
// Run: node tests/rating_prompt.mjs
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
import {createRequire} from "node:module";
const {chromium} = createRequire(process.cwd() + "/package.json")("playwright");
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const types = {html: "text/html", js: "text/javascript", css: "text/css", svg: "image/svg+xml", png: "image/png"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); return r.end(); } r.writeHead(200, {"content-type": types[p.split(".").pop()] || "application/octet-stream"}); r.end(b); }); });
await new Promise(r => srv.listen(0, "127.0.0.1", r));
const BASE = "http://127.0.0.1:" + srv.address().port + "/index.html";
let bad = 0; const t = (ok, name, extra) => { console.log((ok ? "ok   " : "FAIL ") + name + (ok || extra === undefined ? "" : "  got " + JSON.stringify(extra))); if (!ok) bad++; };

const SUN = "2027-01-17", add = (s, n) => new Date(Date.parse(s + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const DAY = 864e5, keys = (from, to) => { const o = []; for (let d = from; d <= to; d = add(d, 1)) for (let i = 0; i < 4; i++) o.push(d + "-" + i); return o; };
const START = "2027-01-04", ALL = keys(START, SUN);   // two weeks of the plan, every session checked off
const b = await chromium.launch();

const net = () => new Promise(r => setTimeout(r, 250));   // the page clock is moved by hand; answers from the mocked API arrive in real time
async function open(o = {}){
  const today = o.today || SUN;
  const ctx = await b.newContext({viewport: {width: 393, height: 852}, timezoneId: "America/New_York", hasTouch: true, reducedMotion: "reduce"}), p = await ctx.newPage();
  await p.clock.install({time: new Date(today + "T18:00:00-05:00")});
  await p.route(/^https:/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev|api\.milesetapp\.com/, async r => {
    const u = new URL(r.request().url());
    if (u.pathname === "/api/me") return r.fulfill({json: {user: {id: "u1", name: "Tess", email: "t@t.test", terms_at: "2026-11-01T00:00:00Z", created: o.created || START + "T15:00:00Z"},
      profile: o.noPlan ? null : {name: "T", goal: "half", start: START, raceDate: "2027-04-18", goalSec: 6240, weekly: 20, longest: 8, prDist: "10k", prSec: 2910, weight: 178, goalWeight: 172, lifts: 2, liftExp: "Some", days: [1, 3, 5, 6], longDay: 6, ...(o.profile || {})},
      done: o.done || ALL, activities: o.medal ? [{id: "m1", source: "garmin", date: today, start_local: today + "T07:00:00", type: "other", name: "Row", minutes: 45}] : [], lifts: [], food: [], checkins: [], settings: {tz: "America/New_York"}, gear: [], features: {friends: !!o.medal}, strava: {}, entitlement: {tier: "free", paywall: true}}});
    if (u.pathname === "/api/community") return r.fulfill({json: {on: false}});
    if (u.pathname === "/api/community/medals") return r.fulfill({json: {medals: [{n: "5K", u: "run", t: "First 5K", src: "run", act: "m1", ...o.medal}]}});
    if (o.fail && u.pathname === o.fail) return r.fulfill({status: 500, json: {error: "Something went wrong. Try again."}});
    return r.fulfill({json: {}});
  });
  await ctx.addInitScript(o => {
    localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-ftour", "1"); localStorage.setItem("hy-actpop", "[]");
    if (o.last && !localStorage.getItem("hy-rate")) localStorage.setItem("hy-rate", JSON.stringify({at: Date.now() - o.last}));
    window.asked = 0; if (o.medal){ /* until friends and medals land: a stand-in list; after that the app's own cm is used */ window.cm = {medals: [o.medal]}; }
    if (o.hurt) window.hurtNow = () => o.hurt;
    if (!o.web) window.Capacitor = {isNativePlatform: () => true, getPlatform: () => "ios", Plugins: o.noPlugin ? {} : {MilesetReview: {request: async () => { window.asked++; return {asked: !o.testflight}; }}}};
  }, o);
  await p.goto(BASE); await p.waitForFunction(() => document.querySelector("#app .view") && !document.querySelector(".skl"), null, {timeout: 10000}).catch(() => {});
  // a synced run opens Run complete, where the medal shows; the member saves it and goes on
  await net(); if (o.medal){ await p.clock.runFor(3000); await net(); await p.$eval('[data-act="aplsave"]', e => e.click()).catch(() => {}); await p.clock.runFor(1000); await net(); }
  return {p, ctx, run: s => p.clock.runFor(s * 1000), asked: () => p.evaluate(() => window.asked), saved: () => p.evaluate(() => JSON.parse(localStorage.getItem("hy-rate") || "null"))};
}
// opens the app one way, waits a minute, and says how often it asked
async function count(o){ const a = await open(o); await a.run(60); const n = await a.asked(); await a.ctx.close(); return n; }

const cases = [
  async () => { const a = await open(); await a.run(10); t(await a.asked() === 0, "nothing in the first seconds after the app opens", await a.asked());
    await a.run(50); t(await a.asked() === 1, "a finished week asks once", await a.asked());
    t((await a.saved() || {}).at > 0, "the day it asked is kept on the phone");
    await a.run(300); t(await a.asked() === 1, "it doesn't ask again while the app stays open", await a.asked());
    await a.p.reload(); await a.run(60); t(await a.asked() === 0, "or the next time the app opens", await a.asked()); await a.ctx.close(); },
  async () => { const last = ALL.filter(k => !k.startsWith(SUN)), a = await open({done: last}); await a.run(60);
    t(await a.asked() === 0, "one session still to do: it waits", await a.asked());
    for (let i = 0; i < 4 && await a.p.$('[data-act="done"]:not([aria-pressed="true"])'); i++){ await a.p.$eval('[data-act="done"]:not([aria-pressed="true"])', e => e.click()); await a.run(1); }
    t(await a.asked() === 0, "never the moment Done is tapped", await a.asked());
    await a.run(15); t(await a.asked() === 1, "checking off the week's last session asks once the screen is quiet", await a.asked()); await a.ctx.close(); },
  async () => { const a = await open(); await a.p.evaluate(() => { const s = document.createElement("div"); s.className = "back"; s.innerHTML = '<div class="sheet">x</div>'; document.body.appendChild(s); });
    await a.run(60); t(await a.asked() === 0, "never over an open sheet", await a.asked()); await a.ctx.close(); },
  async () => { const a = await open(); for (let i = 0; i < 20; i++){ await a.p.evaluate(() => document.body.dispatchEvent(new PointerEvent("pointerdown", {bubbles: true}))); await a.run(2); }
    t(await a.asked() === 0, "never while the member is tapping around", await a.asked()); await a.run(10); t(await a.asked() === 1, "but once they stop", await a.asked()); await a.ctx.close(); },
  async () => { const a = await open(); await a.p.$eval('[data-tab="fuel"], [data-tab="food"]', e => e.click()); await a.run(60); t(await a.asked() === 0, "never on the Food tab, mid-log", await a.asked()); await a.ctx.close(); },
  async () => { const a = await open(); await a.p.evaluate(() => { const x = document.createElement("button"); x.dataset.act = "openpaywall"; x.id = "pwt"; document.querySelector("#app").appendChild(x); x.click(); });
    await a.run(2); const shown = await a.p.$(".sheet.paywall"); t(!!shown, "(the Pro screen opened)");
    await a.p.keyboard.press("Escape"); await a.p.evaluate(() => { const c = document.querySelector('.back [data-act="close"]'); if (c) c.click(); }); await a.run(120);
    t(!(await a.p.$(".back:not(.out)")) && await a.asked() === 0, "not after a payment screen, even once it's closed", await a.asked());
    await a.p.reload(); await a.run(60); t(await a.asked() === 0, "or after reopening the app that day", await a.asked()); await a.ctx.close(); },
  // a medal earned today would ask; first a failed save, then yesterday's workout missed, keep it quiet
  async () => { const a = await open({fail: "/api/done", done: ALL.filter(k => !k.startsWith(SUN)), medal: {key: "run5k", date: SUN}}); await a.run(1);
    await a.p.$eval('[data-act="done"]:not([aria-pressed="true"])', e => e.click()); await net(); await a.run(60);
    t(await a.asked() === 0, "not right after an error", await a.asked()); await a.run(600); await a.p.evaluate(() => document.body.dispatchEvent(new PointerEvent("pointerdown", {bubbles: true}))); await a.run(10);
    t(await a.asked() === 1, "ten minutes later it may", await a.asked()); await a.ctx.close(); },
  async () => t(await count({done: ALL.filter(k => !k.startsWith(add(SUN, -1))), medal: {key: "run5k", date: SUN}}) === 0, "not the day after a missed workout, medal or not"),
  async () => t(await count({web: true}) === 0, "never on the website or web app"),
  async () => t(await count({noPlugin: true}) === 0, "an older iPhone build without the popup is left alone"),
  async () => t(await count({noPlan: true}) === 0, "never during setup"),
  async () => t(await count({created: add(SUN, -3) + "T15:00:00Z"}) === 0, "never in the first week of an account"),
  async () => t(await count({done: ALL.filter(k => !k.startsWith(add(SUN, -2)) && !k.startsWith(add(SUN, -1)))}) === 0, "not after a missed workout"),
  async () => { const hurt = {kind: "run", from: SUN, to: add(SUN, 2)}; t(await count({hurt, profile: {hurt: [hurt]}}) === 0, "not while something hurts"); },
  async () => t(await count({last: 100 * DAY}) === 0, "not again within 122 days"),
  async () => t(await count({last: 123 * DAY}) === 1, "again after 122 days"),
  async () => t(await count({today: add(SUN, 1)}) === 1, "a week finished on Sunday still counts on Monday"),
  async () => t(await count({today: add(SUN, 2)}) === 0, "but not on Tuesday"),
  async () => t(await count({done: ALL.filter(k => k < add(SUN, -3)), today: add(SUN, -4), medal: {key: "run5k", date: add(SUN, -4)}}) === 1, "a medal earned today asks mid-week (friends and medals update)"),
  async () => t(await count({done: ALL.filter(k => k < add(SUN, -3)), today: add(SUN, -4), medal: {key: "run5k", date: add(SUN, -30)}}) === 0, "an old medal doesn't"),
  async () => t(await count({done: ALL.filter(k => k < add(SUN, -3)), today: add(SUN, -4)}) === 0, "an ordinary mid-week day doesn't"),
  async () => { const a = await open({testflight: true}); await a.run(120); t(await a.asked() === 1 && !((await a.saved() || {}).at), "a TestFlight build, where Apple shows nothing, doesn't use up the four months", [await a.asked(), await a.saved()]); await a.ctx.close(); },
];
let next = 0; await Promise.all([1, 2, 3].map(async () => { while (next < cases.length){ const i = next++; try { await cases[i](); } catch(e){ t(false, "case " + i + ": " + e.message.split("\n")[0]); } } }));
await b.close(); srv.close();
console.log(bad ? bad + " failed" : "Rating popup: all good"); process.exit(bad ? 1 : 0);
