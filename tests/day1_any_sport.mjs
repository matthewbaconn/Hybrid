import {answerTracking} from "./run_walk.mjs";
// Day 1 works for every sport, no long run day needed (Dec 7, 2026; Matthew: "after hitting the build my day 1 on the website,
// it wont let somebody continue without putting in their long run day ... running is optional like ive stated before").
// Walks the Day 1 screen (milesetapp.com's "Build my plan") at phone size as a soccer player, a lifter, a cyclist, a swimmer
// and a marathon/ultra runner; then the first-week screen (?fr=week) as a lifter and a soccer player; then the full plan questions
// as a lifter. Checks: Show/Continue works without tapping a long day, only plans with a long endurance session ask for one, no
// running words for non-runners, the plan builds and the saved profile has a valid long day. Also plan.js with no longDay.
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
const pick = (p, k, v) => p.click('[data-act="d1pick"][data-k="' + k + '"][data-v="' + v + '"]');
// outside the goal chips (which list Running as a choice), the Day 1 screen's words
const askWords = p => p.evaluate(() => { const s = document.querySelector(".d1").cloneNode(true); s.querySelectorAll('[aria-label="Your goal"]').forEach(e => e.remove()); return s.innerText; });

try {
  /* 1. plan.js: a profile with no long day builds; a saved long day is kept exactly */
  for (const pr of [{goal: "half", raceDate: "2027-03-01", weekly: 15, longest: 6}, {goal: "everyday", bodyGoal: "gain", cardio: "walk"}, {goal: "everyday", cardio: "own", otherSport: "Soccer"}, {goal: "bike", bikeEvent: "62", raceDate: "2027-03-01"}, {goal: "swim", swimEvent: "1500", raceDate: "2027-03-01"}]){
    let ok = false; try { const pl = HP.buildPlan(Object.assign({days: [0, 2, 4, 6], lifts: 2}, pr), "2026-12-07"); ok = pl.weeks.length > 0 && pl.profile.longDay === 6; } catch(e){}
    t(ok, "plan.js builds a " + pr.goal + " plan with no long day saved (it uses Sunday)");
  }
  const kept = HP.buildPlan({goal: "half", raceDate: "2027-03-01", weekly: 15, longest: 6, days: [0, 2, 4, 5], longDay: 5, lifts: 2}, "2026-12-07");
  t(kept.profile.longDay === 5 && kept.weeks[2].days[5].sessions.some(s => s.type === "long"), "a saved long day (Saturday) is kept exactly as before");

  /* 2. the Day 1 screen, each persona: no long-day tap needed */
  const fitChip = async p => await p.locator('[data-act="d1pick"][data-k="sport"][data-v="fit"]').count() > 0;   // Get fitter (#331), when it is on main
  const personas = [
    {name: "soccer player", sport: "other", other: "Soccer", runs: false, long: false},
    {name: "lifter (build muscle)", lift: true, runs: false, long: false},
    {name: "cyclist", sport: "bike", goal: "bike:62", runs: false, long: true, word: /ride/i},
    {name: "swimmer", sport: "swim", goal: "swim:1500", runs: false, long: true, word: /session/i},
    {name: "marathon / ultra runner", sport: "run", goal: "marathon", runs: true, long: true, word: /run/i}];
  for (const pz of personas){
    const {ctx, p, st} = await open("/index.html?fr=current&src=home-nav&go=plan");   // milesetapp.com's Build my plan lands on Day 1
    await p.waitForSelector('[data-act="d1show"]');
    if (pz.lift){ if (await fitChip(p)){ await pick(p, "sport", "fit"); await pick(p, "goal", "fit-gain"); } else { await pick(p, "sport", "other"); await p.fill("#d1-other", "Weightlifting"); } }
    else { await pick(p, "sport", pz.sport); if (pz.goal) await pick(p, "goal", pz.goal); if (pz.other) await p.fill("#d1-other", pz.other); }
    await pick(p, "lifts", pz.lift ? 3 : 2);
    t(await p.locator('[data-act="d1show"]').isEnabled(), pz.name + ": Show my Day 1 works without picking a long day");
    const rowN = await p.locator('[data-act="d1pick"][data-k="longDay"]').count();
    t(pz.long ? rowN === 7 : rowN === 0, pz.name + ": " + (pz.long ? "the long day is asked (optional)" : "no long run / long session day asked"));
    if (pz.long){ const lbl = await p.locator('.q:has([data-k="longDay"]) .ql').innerText(); t(/Optional/.test(lbl) && pz.word.test(lbl), pz.name + ": its label is in their sport's words and says Optional (" + lbl.replace(/\s+/g, " ") + ")"); }
    const w1 = await askWords(p);
    if (!pz.runs) t(!RUNWORDS.test(w1), pz.name + ": the Day 1 questions never mention running (" + (w1.match(RUNWORDS) || [""])[0] + ")");
    await shot(p, "ask-" + pz.name.split(" ")[0]);
    await p.click('[data-act="d1show"]'); await answerTracking(p, false); await p.waitForSelector("#a-preview", {timeout: 8000});
    const sh = await p.innerText(".d1");
    t(await p.locator("#a-preview li").count() === 7, pz.name + ": the first week builds and shows 7 days");
    const rw = pz.long ? RUNONLY : RUNWORDS;
    if (!pz.runs) t(!rw.test(sh), pz.name + ": Day 1 and the first week say nothing about running" + (pz.long ? "" : " or miles") + " (" + (sh.match(rw) || [""])[0] + ")");
    await shot(p, "show-" + pz.name.split(" ")[0]);
    await p.click('[data-act="d1save"]'); await p.waitForSelector("#authform");
    await p.fill("#a-name", "Vis"); await p.fill("#a-email", "v@t.test"); await p.fill("#a-pass", "Testpass123-1!");
    if (await p.locator('[data-act="heardpick"][data-v="instagram"]').count()) await p.click('[data-act="heardpick"][data-v="instagram"]');
    await p.check("#a-agree"); await p.click('#authform [type="submit"]');
    await until(p, () => st.saved);
    const sv = st.saved;
    t(sv && Number.isInteger(sv.longDay) && sv.days.includes(sv.longDay), pz.name + ": the saved plan has a valid long day (" + (sv && sv.longDay) + ") on a training day");
    let built = false; try { built = HP.buildPlan(sv).weeks.length > 0; } catch(e){}
    t(built, pz.name + ": the saved plan builds");
    await ctx.close();
  }

  /* 3. the first-week screen (?fr=week): no long-day row for lifting or an own sport; a race keeps it */
  for (const [name, sport, extra, want] of [["lifter", "lift", ["body", "gain"], 0], ["soccer player", "other", null, 0], ["runner", "run", ["dist", "10k"], 1]]){
    const {ctx, p} = await open("/index.html?fr=week&src=home-nav"); await p.waitForSelector('[data-act="frday"]');
    for (const d of [0, 2, 4, 6]) await p.click('[data-act="frday"][data-v="' + d + '"]');
    await p.click('[data-act="frpick"][data-k="sport"][data-v="' + sport + '"]');
    if (extra) await p.click('[data-act="frpick"][data-k="' + extra[0] + '"][data-v="' + extra[1] + '"]');
    if (sport === "other") await p.fill("#fr-other", "Soccer");
    await p.click('[data-act="frshow"]'); await answerTracking(p, false); await p.waitForSelector("#a-preview");
    t(await p.locator(".frlong").count() === want, "first-week screen, " + name + ": " + (want ? "the long run day is still offered" : "no longest session day to pick"));
    if (want) t(/Optional/.test(await p.innerText(".frlong .ql")), "first-week screen, runner: the long run day says Optional");
    else t(!RUNWORDS.test(await p.innerText(".setup")), "first-week screen, " + name + ": no running words");
    await ctx.close();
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
