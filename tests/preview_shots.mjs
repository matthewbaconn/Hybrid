// Preview screenshots for a pre-built change (Matthew, Dec 1, 2026: "When I tell you to do something, I want you to do
// it and then send me a preview of it, not just a bunch of words"). Serves one checkout of the app on this machine, mocks
// the API in the browser (made-up member, no live data, nothing leaves the machine) and saves phone and desktop PNGs of
// each named scene.
//   ROOT=<checkout> OUT=<folder> SCENES=today,setup,calendar node tests/preview_shots.mjs
// Run it once on main (the "before") and once on the change's branch (the "after"). Add a scene here for new screens.
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(process.env.ROOT || path.join(path.dirname(new URL(import.meta.url).pathname), ".."));
const out = path.resolve(process.env.OUT || "previews"); fs.mkdirSync(out, {recursive: true});
const scenes = (process.env.SCENES || "today,setup,calendar").split(",").map(x => x.trim()).filter(Boolean);
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const PORT = 8091;
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(PORT);
const iso = x => x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0");
const today = iso(new Date()), add = (d, n) => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + n); return iso(x); };
const dw = d => (new Date(d + "T12:00:00").getDay() + 6) % 7, monday = add(today, -dw(today));
const USER = {id: "u1", name: "Casey Runner", email: "casey@example.com", terms_at: "2026-11-01T10:00:00Z", created: today};
// never trained, plan built today, today and tomorrow are rest days, first run the day after tomorrow
const REST = {name: "Casey", goal: "10k", raceDate: add(today, 70), weekly: 12, longest: 5, prDist: "none", days: [dw(add(today, 2)), dw(add(today, 4)), dw(add(today, 6))], longDay: dw(add(today, 6)), lifts: 0, liftExp: "Some", weight: 160, start: monday, built: today, pv: 2};
const PUSH = {key: "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U", devices: 0};
const me = profile => ({user: USER, profile, activities: [], done: [], features: {}, strava: {available: true, connected: false}, garmin: {available: true, connected: false}, push: PUSH, settings: {tz: "America/New_York", run_time: "07:00", morning: "07:00", bedtime: "21:30"}});
const VIEWS = {phone: {viewport: {width: 390, height: 844}, deviceScaleFactor: 2, isMobile: true, hasTouch: true}, desktop: {viewport: {width: 1280, height: 860}, deviceScaleFactor: 1}};
const b = await chromium.launch(); let bad = 0; const saved = [];
async function page(view, j, init = {}){
  const ctx = await b.newContext(VIEWS[view]);
  await ctx.addInitScript(init => { try { localStorage.setItem("hp-token", "preview"); localStorage.setItem("hy-new", "9999"); for (const k in init) localStorage.setItem(k, init[k]); } catch(e){}
    try { Object.defineProperty(Notification, "permission", {get: () => "default"}); } catch(e){} }, init);
  const p = await ctx.newPage();
  p.on("pageerror", e => { console.log("page error: " + e.message); bad++; });
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => { const u = new URL(r.request().url()); return r.fulfill({json: u.pathname === "/api/me" ? j : {ok: true}}); });
  await p.goto("http://localhost:" + PORT + "/"); await p.waitForTimeout(2200);
  return {p, ctx};
}
const shot = async (p, name) => { const f = path.join(out, name + ".png"); await p.screenshot({path: f}); saved.push(f); };
const SCENES = {
  // Today for a brand-new member whose first day is a rest day; then what "Do it today" leads to, where the button exists
  async today(view){
    const {p, ctx} = await page(view, me(REST), {"hy-nask": String(Date.now())});
    await p.evaluate(() => { const c = document.querySelector(".fwc"); if (c) c.scrollIntoView({block: "center"}); }); await p.waitForTimeout(300);
    await shot(p, "today-first-workout-" + view);
    if (await p.$(".fwc [data-act=fwnow]")){ await p.click(".fwc [data-act=fwnow]"); await p.waitForTimeout(900); await p.evaluate(() => window.scrollTo(0, 0)); await shot(p, "today-after-do-it-today-" + view); }
    await ctx.close();
  },
  // plan setup, the Your body step of a 10K plan (what a new runner types before seeing a plan)
  async setup(view){
    const {p, ctx} = await page(view, {...me(null), profile: null}, {"hy-nask": String(Date.now())});
    await p.waitForSelector("h2.sec-t >> text=What's your goal?", {timeout: 15000});
    await p.click('label.opt:has(input[value="10k"])'); await p.fill("#s-date", add(today, 70));
    await p.click('[data-act="next"]'); await p.waitForSelector("#s-weekly"); await p.click('[data-act="next"]'); await p.waitForSelector("#s-ft");
    await p.evaluate(() => document.querySelector("#s-ft").scrollIntoView({block: "start"})); await p.waitForTimeout(300);
    await shot(p, "setup-your-body-" + view);
    await ctx.close();
  },
  // the reminder sheet right after a first plan, and Settings > Notifications
  async calendar(view){
    const {p, ctx} = await page(view, me(REST));
    await p.evaluate(() => { try { localStorage.removeItem("hy-nask"); } catch(e){} if (typeof askNotif === "function"){ const o = document.querySelector(".back"); if (o) o.remove(); askNotif(true); } }); await p.waitForTimeout(700);
    await shot(p, "calendar-first-plan-sheet-" + view);
    await p.evaluate(() => { const o = document.querySelector(".back"); if (o) o.remove(); go("set-notif"); }); await p.waitForTimeout(700);
    await shot(p, "calendar-settings-notifications-" + view);
    const ics = await p.evaluate(() => typeof calIcs === "function" ? calIcs().text : "");
    if (ics){ fs.writeFileSync(path.join(out, "calendar-sample.ics"), ics); saved.push(path.join(out, "calendar-sample.ics")); }
    await ctx.close();
  },
};
for (const s of scenes) for (const v of Object.keys(VIEWS)){ try { await SCENES[s](v); } catch(e){ console.log("scene " + s + " (" + v + ") failed: " + e.message); bad++; } }
await b.close(); srv.close();
console.log(saved.map(f => "saved " + path.relative(process.cwd(), f)).join("\n"));
process.exit(bad && !saved.length ? 1 : 0);
