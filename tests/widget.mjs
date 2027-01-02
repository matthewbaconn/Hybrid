// Home and lock screen widget (Dec 25, 2026, Build 13, held as features.widget): what the iPhone app hands the widget, day by day, and
// what a tap on it opens. The real app runs in a browser as the iPhone app; a stand-in for the native plugin keeps what it was sent.
// Test member, mocked API, a clock the test moves. The widget itself is Swift: ios/App/MilesetWidget. No live data.
// Run: node tests/widget.mjs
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
const START = "2027-01-04", add = (s, n) => new Date(Date.parse(s + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const b = await chromium.launch(), net = () => new Promise(r => setTimeout(r, 250));

async function open(o = {}){
  const today = o.today || "2027-01-13", ctx = await b.newContext({viewport: {width: 393, height: 852}, timezoneId: "America/New_York", hasTouch: true, reducedMotion: "reduce"}), p = await ctx.newPage(), errs = [];
  p.on("pageerror", e => errs.push(String(e)));
  await p.clock.install({time: new Date(today + "T09:00:00-05:00")});
  await p.route(/^https:/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev|api\.milesetapp\.com/, async r => {
    const u = new URL(r.request().url());
    if (u.pathname === "/api/me") return r.fulfill({json: {user: {id: "u1", name: "Tess", email: "t@t.test", terms_at: "2026-11-01T00:00:00Z", created: START + "T15:00:00Z"},
      profile: o.noPlan ? null : {name: "T", goal: "half", start: START, raceDate: "2027-04-18", goalSec: 6240, weekly: 20, longest: 8, prDist: "10k", prSec: 2910, weight: 178, goalWeight: 172, lifts: 2, liftExp: "Some", days: [1, 3, 5, 6], longDay: 6, ...(o.profile || {})},
      done: o.done || [], activities: o.acts || [], lifts: [], food: o.food || [], checkins: [], settings: {tz: "America/New_York", ...(o.settings || {})}, gear: [], features: {widget: o.held ? false : true}, strava: {}, entitlement: {tier: "free", paywall: false}}});
    if (u.pathname === "/api/community") return r.fulfill({json: {on: false}});
    return r.fulfill({json: {}});
  });
  await ctx.addInitScript(o => {
    if (!o.out) localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-ftour", "1"); localStorage.setItem("hy-actpop", "[]");
    window.sent = []; window.cleared = 0; window.on = {};
    if (!o.web) window.Capacitor = {isNativePlatform: () => true, getPlatform: () => "ios", Plugins: {
      App: {addListener: (k, f) => { window.on[k] = f; }, getLaunchUrl: async () => o.launch ? {url: o.launch} : null},
      ...(o.noPlugin ? {} : {MilesetWidget: {set: async x => { window.sent.push(x.json); }, clear: async () => { window.cleared++; }}})}};
  }, o);
  await p.goto(BASE); await p.waitForFunction(() => document.querySelector("#app .view") && !document.querySelector(".skl"), null, {timeout: 10000}).catch(() => {});
  await net(); await p.clock.runFor(2500); await net();
  return {p, ctx, errs, run: s => p.clock.runFor(s * 1000), sent: () => p.evaluate(() => window.sent.map(x => JSON.parse(x))), last: () => p.evaluate(() => JSON.parse(window.sent[window.sent.length - 1] || "null"))};
}
const days = {};   // one plain read of a week, so each case below can pick the day it needs
{ const a = await open(), d = await a.last();
  t(!!d && d.v === 1 && d.days.length === 14 && d.days[0].d === "2027-01-13", "two weeks go to the widget, today first", d && d.days.length);
  for (const x of d.days) days[x.d] = x; if (process.env.SHOW) console.log(d.days);
  t(d.days.every(x => x.cal > 1000 && x.eat === 0), "every day has its calories, nothing eaten yet", d.days.map(x => x.cal));
  t(d.days.every(x => x.name.length && !/undefined|NaN|null|—|·/.test(JSON.stringify(x))), "no broken words");
  t(d.days.every(x => (x.line || "").length <= 22), "each short line fits the small widget", d.days.map(x => x.line).filter(x => x.length > 22));
  t(new Blob([JSON.stringify(d)]).size < 6000, "it stays small", JSON.stringify(d).length);
  t(!/Tess|t@t|178|weight/i.test(JSON.stringify(d)), "no name, email or weight in it");
  const hero = await a.p.evaluate(() => ({t: (document.querySelector(".t6hero .t6lab") || {}).textContent + " " + (document.querySelector(".t6hero .t6t") || {}).textContent + " " + (document.querySelector(".t6hero .t6d") || {}).textContent, fuel: [...document.querySelectorAll(".t6ring")].map(x => x.getAttribute("aria-label")).find(x => /^Fuel/.test(x))}));
  const w = d.days[0]; if (w.big) t(hero.t.includes(w.big + " " + w.unit), "same distance as the card on Today", [hero, w]);
  t(hero.fuel && hero.fuel.includes(w.cal.toLocaleString("en-US") + " calories left"), "same calories as the Fuel ring", [hero.fuel, w.cal]);
  const n = (await a.sent()).length; await a.p.evaluate(() => window.dispatchEvent(new Event("hashchange"))); await a.run(5); t((await a.sent()).length === n, "nothing changed: nothing is sent again");
  t(!a.errs.length, "no errors", a.errs); await a.ctx.close(); }
const work = Object.values(days).find(x => x.k === "work"), rest = Object.values(days).find(x => x.k === "rest");
let two = Object.values(days).find(x => x.after);
t(!!work && !!rest, "the week has a workout and a rest day");
t(/^Next: .+, (Mon|Tue|Wed|Thu|Fri|Sat|Sun)$/.test(rest.line), "a rest day says what's next", rest.line);
if (two) t(/, then (lift|run)$/.test(two.line), "two workouts in a day: the second is named", two.line);
const before = d => { const o = []; for (let x = START; x < d; x = add(x, 1)) for (let i = 0; i < 3; i++) o.push(x + "-" + i); return o; };
const nx = async (o, f) => { const a = await open(o); await f(await a.last(), a); t(!a.errs.length, "  no errors", a.errs); await a.ctx.close(); };
await nx({today: work.d, settings: {run_time: "07:00"}, food: [{id: "f1", date: work.d, name: "Oats", cal: 640, protein: 20, carbs: 90, fat: 12}]}, d => {
  t(d.days[0].time === "7:00 AM", "the usual training time shows", d.days[0].time); t(d.days[0].eat === 640 && d.days[1].eat === 0, "food eaten today counts today only", d.days[0]); });
await nx({today: work.d, done: [0, 1, 2].map(i => work.d + "-" + i)}, d => t(d.days[0].k === "done" && d.days[0].top === "Done" && d.days[0].name === work.name, "checked off: Done", d.days[0]));
await nx({today: START}, d => { two = d.days.find(x => x.after && x.k === "work") || two; });
await nx({today: two.d, done: before(two.d).concat(two.d + "-0")}, d => t(d.days[0].k === "work" && d.days[0].name !== two.name && !d.days[0].after, "one of two done: the other one shows", d.days[0]));
await nx({settings: {units_pref: "metric"}}, d => t(d.days.some(x => x.unit === "km") && !d.days.some(x => x.unit === "mi"), "kilometers for members on kilometers", d.days.map(x => x.unit)));
await nx({held: true}, d => t(d.days.length === 0 && /isn't on for your account/.test(d.msg), "held: no workout or food, and it says so", d));
await nx({noPlan: true}, d => t(!d || (d.days.length === 0 && /Set up your plan/.test(d.msg)), "no plan yet: it asks for one", d));
await nx({noPlugin: true}, (d, a) => t(d === null, "an older iPhone build without the widget is left alone"));
await nx({web: true}, d => t(d === null, "nothing on the website"));
{ const a = await open({out: true}); t(await a.p.evaluate(() => window.cleared) === 1 && !(await a.sent()).length, "opened logged out: the widget is emptied"); await a.ctx.close(); }
// changes made in the app: checking off, then leaving at once; logging out
{ const run = Object.values(days).find(x => x.k === "work" && x.unit === "mi" && !x.after), a = await open({today: run.d, done: before(run.d)}); await a.p.$eval('[data-act="done"]:not([aria-pressed="true"])', e => e.click()); t((await a.last()).days[0].k === "work", "(not sent yet)");
  await a.p.evaluate(() => { Object.defineProperty(document, "visibilityState", {configurable: true, get: () => "hidden"}); document.dispatchEvent(new Event("visibilitychange")); });
  await net(); t((await a.last()).days[0].k === "done", "check a workout off and leave: it's sent at once"); await a.ctx.close(); }
{ const a = await open(); await a.p.evaluate(() => { window.on.appUrlOpen({url: "mileset://food"}); }); await a.run(1); t(await a.p.evaluate(() => location.hash) === "#food", "a tap on the calories opens Food");
  await a.p.evaluate(() => { window.on.appUrlOpen({url: "mileset://today"}); }); await a.run(1); t(await a.p.evaluate(() => location.hash) === "#today", "a tap on the workout opens Today");
  await a.p.evaluate(() => { window.on.appUrlOpen({url: "mileset://evil#reset=1"}); }); await a.run(1); t(await a.p.evaluate(() => location.hash) === "#today", "any other link of that kind does nothing"); await a.ctx.close(); }
{ const a = await open({launch: "mileset://food"}); await a.run(3); t(await a.p.evaluate(() => location.hash) === "#food", "the same when the app was closed", await a.p.evaluate(() => location.hash)); await a.ctx.close(); }
{ const a = await open(); await a.p.route(/hybrid-api|api\.milesetapp/, r => r.fulfill({status: 401, json: {error: "Please log in again."}})); await a.p.evaluate(() => window.dispatchEvent(new Event("online")));
  await a.p.evaluate(() => { const x = document.createElement("button"); x.dataset.act = "logout"; x.id = "lo"; document.querySelector("#app").appendChild(x); x.click(); }); await a.run(2); await net(); await a.run(2);
  const y = await a.p.$('.back [data-act*="logout"], .back [data-act="lo-yes"]'); if (y) await y.click(); await a.run(3); await net();
  t(await a.p.evaluate(() => window.cleared) >= 1, "logging out empties the widget"); await a.ctx.close(); }
await b.close(); srv.close(); console.log(bad ? bad + " failed" : "All good"); process.exit(bad ? 1 : 0);
