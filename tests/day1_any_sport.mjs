import {answerTracking} from "./run_walk.mjs";
import {serve, visitor, walk, signUp} from "./guided_walk.mjs";
// Day 1 works for every sport, no long run day needed (Dec 7, 2026; Matthew: "after hitting the build my day 1 on the website,
// it wont let somebody continue without putting in their long run day ... running is optional like ive stated before").
// Walks today's sign-up from milesetapp.com's "Build my plan" at phone size as a soccer player, a lifter, a cyclist, a swimmer
// and a marathon runner; then the full plan questions (a member with no plan yet) as a lifter. Checks: Continue works without
// touching the long day, its label is in their sport's words, no running words for non-runners, the plan builds and the saved
// profile has a valid long day. Also plan.js with no longDay.
// API mocked; no real account is made.
//   node tests/day1_any_sport.mjs        (SHOTS=<dir> saves pictures; DARK=0 for light mode)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
await import(path.join(root, "plan.js")); const HP = globalThis.HP;
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const PORT = 8297;
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(PORT);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const SHOTS = process.env.SHOTS; if (SHOTS) fs.mkdirSync(SHOTS, {recursive: true});
const RUNWORDS = /\b(run|runs|running|runner|long run|miles?|mi)\b/i, RUNONLY = /\b(run|runs|running|runner|long run)\b|miles a week/i;   // a ride or swim event may name its own miles
const b = await chromium.launch(process.env.CHROME ? {executablePath: process.env.CHROME} : {});
async function open(url, logged){
  const ctx = await b.newContext({viewport: {width: 390, height: 844}, colorScheme: process.env.DARK === "0" ? "light" : "dark"}), p = await ctx.newPage(), st = {saved: null};
  p.on("pageerror", e => { console.log("FAIL page error: " + e.message); bad++; });
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev|\/api\//, r => { const q = r.request(), u = new URL(q.url()), m = q.method();
    if (u.pathname === "/api/signup") return r.fulfill({json: {token: "tok-test", user: {id: "u1234567890abcdef", email: "v@t.test", name: "Vis", terms_at: "x"}}});
    if (u.pathname === "/api/me") return r.fulfill({json: {user: {id: "u1234567890abcdef", email: "v@t.test", name: "Vis", terms_at: "x"}, profile: st.saved, done: [], food: [], checkins: [], weights: [], activities: []}});
    if (u.pathname === "/api/profile" && m === "PUT"){ st.saved = q.postDataJSON().profile; return r.fulfill({json: {ok: true}}); }
    if (u.pathname === "/api/founding") return r.fulfill({json: {left: 80}});
    return r.fulfill({json: {}}); });
  if (logged) await ctx.addInitScript(() => { try { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-nask", String(Date.now())); } catch(e){} });
  await p.goto("http://localhost:" + PORT + url);
  return {ctx, p, st};
}
const shot = async (p, name) => { if (SHOTS){ await p.waitForTimeout(400); await p.screenshot({path: path.join(SHOTS, name + ".png"), fullPage: true}); } };
const until = async (p, f, ms = 15000) => { const t0 = Date.now(); while (Date.now() - t0 < ms){ if (f()) return true; await p.waitForTimeout(100); } return false; };

try {
  /* 1. plan.js: a profile with no long day builds; a saved long day is kept exactly */
  for (const pr of [{goal: "half", raceDate: "2027-03-01", weekly: 15, longest: 6}, {goal: "everyday", bodyGoal: "gain", cardio: "walk"}, {goal: "everyday", cardio: "own", otherSport: "Soccer"}, {goal: "bike", bikeEvent: "62", raceDate: "2027-03-01"}, {goal: "swim", swimEvent: "1500", raceDate: "2027-03-01"}]){
    let ok = false; try { const pl = HP.buildPlan(Object.assign({days: [0, 2, 4, 6], lifts: 2}, pr), "2026-12-07"); ok = pl.weeks.length > 0 && pl.profile.longDay === 6; } catch(e){}
    t(ok, "plan.js builds a " + pr.goal + " plan with no long day saved (it uses Sunday)");
  }
  const kept = HP.buildPlan({goal: "half", raceDate: "2027-03-01", weekly: 15, longest: 6, days: [0, 2, 4, 5], longDay: 5, lifts: 2}, "2026-12-07");
  t(kept.profile.longDay === 5 && kept.weeks[2].days[5].sessions.some(s => s.type === "long"), "a saved long day (Saturday) is kept exactly as before");

  /* 2. the sign-up, each persona: no long-day tap needed, no running words for people who don't run, a plan that builds */
  const RUNLINE = /\b(run|runs|running|runner)\b/i;
  const personas = [
    {name: "soccer player", a: {picks: ["other"], other: "Soccer"}, day: /Longer session day/, goal: "everyday"},
    {name: "lifter", a: {picks: ["strength"], goal: "fit-gain"}, day: /Longer session day/, goal: "everyday"},
    {name: "cyclist", a: {picks: ["bike"], goal: "bike:62"}, day: /Long ride day/, goal: "bike"},
    {name: "swimmer", a: {picks: ["swim"], goal: "swim:1500"}, day: /Longest session day/, goal: "swim"},
    {name: "marathon runner", a: {picks: ["run"], goal: "marathon"}, runs: true, day: /Long run day/, goal: "marathon"}];
  for (const pz of personas){
    const {ctx, p, st} = await visitor(b, PORT, "?src=home-nav&go=plan", {dark: process.env.DARK !== "0"}); let words = "", about = "";
    const seen = await walk(p, pz.a, "account", async s => { const w = await p.innerText(".obg"); if (s !== "train" && s !== "offer") words += " " + w; if (s === "about") about = w; await shot(p, pz.name.split(" ")[0] + "-" + s); });
    t(pz.day.test(about) && /All optional except your days/.test(about), pz.name + ": the long day is named for their sport, already filled in and optional (" + (/[^\n]*(run|ride|session) day/i.exec(about) || [""])[0] + ")");
    t(seen.includes("miles") === !!pz.runs, pz.name + ": " + (pz.runs ? "asked" : "never asked") + " how much they run now (" + seen.join(" > ") + ")");
    const sheet = await p.innerText(".ob-sheet"); await shot(p, pz.name.split(" ")[0] + "-save");
    if (!pz.runs) t(!RUNLINE.test(words + " " + sheet), pz.name + ": no question and no line on the Save your plan sheet mentions running (" + ((words + " " + sheet).match(RUNLINE) || [""])[0] + ")");
    const sv = await signUp(p, st);
    t(sv && sv.goal === pz.goal && Number.isInteger(sv.longDay) && sv.days.includes(sv.longDay), pz.name + ": the saved plan has a valid long day (" + (sv && sv.longDay) + ") on a training day");
    let built = false; try { built = HP.buildPlan(sv).weeks.length > 0; } catch(e){}
    t(built && !st.errs.length, pz.name + ": the saved plan builds, no page errors" + (st.errs.length ? ": " + st.errs[0] : "")); await ctx.close();
  }

  /* 4. the full plan questions as a lifter: no long-session day without cardio days, and Build works */
  { const {ctx, p, st} = await open("/index.html", true);
    await p.waitForSelector("h2.sec-t >> text=What's your goal?", {timeout: 15000});
    await p.click('label.opt:has(input[value="fit-gain"])');
    await p.click('[data-act="next"]'); await p.waitForSelector("text=Favorite cardio");
    t(!/Running/.test(await p.locator(".setup p.hint").last().innerText()), "full questions, lifter who walks: the 'New to exercise?' hint doesn't promise running");
    await p.click('[data-act="next"]'); await answerTracking(p); await p.waitForSelector("#s-ft");
    await p.fill("#s-ft", "5"); await p.fill("#s-in", "10"); await p.fill("#s-age", "24"); await p.fill("#s-w", "170");
    await p.click('[data-act="next"]'); await p.waitForSelector("#s-week");
    for (let i = 0; i < 20; i++){ const on = await p.evaluate(() => { const e = document.querySelector('input[name="cardioDays"]:checked'); return e ? e.value : null; }); if (on == null) break; await p.click('label.opt:has(input[name="cardioDays"][value="' + on + '"])'); await p.waitForTimeout(150); }
    t(await p.locator("#s-long").count() === 0, "full questions, lifter with no cardio days: no 'Day for a longer session'");
    const sw = await p.innerText(".setup"); t(!RUNWORDS.test(sw), "full questions, lifter: the week step never mentions running (" + (sw.match(RUNWORDS) || [""])[0] + ")");
    await p.click('[data-act="next"]'); await until(p, () => st.saved);
    t(st.saved && st.saved.goal === "everyday" && Number.isInteger(st.saved.longDay), "full questions, lifter: Build my plan works and saves (" + (st.saved && st.saved.longDay) + ")");
    await ctx.close(); }
} catch(e){ t(false, "test crashed: " + (e && e.message || e)); }
await b.close(); srv.close();
console.log(bad ? bad + " Day 1 any-sport check(s) failed" : "Day 1 any sport: all checks pass");
process.exit(bad ? 1 : 0);
