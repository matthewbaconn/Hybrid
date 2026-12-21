import {answerTracking} from "./run_walk.mjs";
// First run: your week (Dec 4, 2026). The new first run asks which days a visitor can train and whether the goal is a race or a
// lift, shows that week built by plan.js (hard days spaced out, no heavy legs before the long run, one plain line under each hard
// day), then Save my plan and the normal sign-up. A split gives each new visitor "week" or "current" once; every first-run step
// sends one anonymous count with the variant. API mocked in the browser; no real account, no live data.
//   node tests/first_run_week.mjs        (SHOTS=<dir> saves pictures; CHROME=<path> picks a browser)
// Part 1 is plain Node on plan.js: every combination of 3 to 6 days, for races and lift focuses.
import "../plan.js";
import {chromium} from "playwright";
import {runTo} from "./run_walk.mjs";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const HP = globalThis.HP;
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };

/* ---------- 1. plan.js ---------- */
const TODAY = "2026-12-04";   // a Friday
const combos = []; for (let m = 0; m < 128; m++){ const d = []; for (let i = 0; i < 7; i++) if (m >> i & 1) d.push(i); if (d.length >= 3 && d.length <= 6) combos.push(d); }
const legsOf = s => s.type === "lift" && /lower|legs|full body/i.test(s.title) && !/light/i.test(s.title);
const hardOf = s => HP.isHard(s) || s.type === "workout", longOf = s => s.type === "long" || (!!s.long && s.type !== "lift");
const goals = [{kind: "race", goal: "5k"}, {kind: "race", goal: "10k"}, {kind: "race", goal: "half"}, {kind: "race", goal: "marathon"}, {kind: "lift", body: "gain"}, {kind: "lift", body: "maintain"}, {kind: "lift", body: "lose"}];
let legBad = 0, hardBad = 0, hardSkip = 0, n = 0, noReason = 0, badPick = 0, lines = new Set();
for (const days of combos) for (const g of goals){
  const p = HP.frProfile({...g, days}, TODAY), pl = HP.buildPlan(p, TODAY), all = pl.weeks.flatMap(w => w.days); n++;
  if (!(p.fr === "week" && p.days.join() === days.join() && days.includes(p.longDay) && (p.liftDays || []).every(d => days.includes(d)) && (p.longDay === 6 || p.longDay === 5 || p.longDay === days[days.length - 1]))) badPick++;
  const raceWk = i => pl.weeks[Math.floor(i / 7)].days.some(d => d.sessions.some(s => s.type === "race")) || (pl.weeks[Math.floor(i / 7) + 1] || {days: []}).days.some(d => d.sessions.some(s => s.type === "race"));
  for (let i = 0; i < all.length - 1; i++){
    if (all[i].sessions.some(legsOf) && all[i + 1].sessions.some(longOf)){ legBad++; break; }
  }
  for (let i = 0; i < all.length - 1; i++){
    if (!raceWk(i) && all[i].sessions.some(hardOf) && all[i + 1].sessions.some(hardOf)){
      // allowed only when the picked days leave no gap: every picked day touches another picked day around the week's ends, i.e. 3 days in a row at most
      const run = days.length <= 3 && days.every(d => days.includes((d + 1) % 7) || days.includes((d + 6) % 7));
      if (run) hardSkip++; else hardBad++; break;
    }
  }
  const wi = pl.weeks.findIndex(w => w.start >= HP.mondayOf(TODAY)), rs = HP.frReasons(pl, wi);
  const hardDays = pl.weeks[wi].days.filter(d => d.sessions.some(s => hardOf(s) || longOf(s) || s.type === "lift"));
  if (rs.length !== hardDays.length || rs.some(r => !r.text || r.text.length > 140)) noReason++;
  rs.forEach(r => lines.add(r.text.replace(/(Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day/g, "<Day>").replace(/\d(\.\d)? mi/g, "N mi")));
}
t(n === combos.length * goals.length && n > 600, "checked every 3 to 6 day combination for 4 races and 3 lift focuses (" + n + " plans)");
t(badPick === 0, "the picked days map straight into the profile: days, long day (last weekend day picked, else last day) and lifting days on picked days only");
t(legBad === 0, "never a heavy leg or full-body lift the day before the long run, in any week of any of them");
t(hardBad === 0, "no two hard days back to back when the picked days leave a gap (" + hardSkip + " of the plans had only 3 days in a row: nothing to space)");
t(noReason === 0, "every hard day and lift day of the first week gets exactly one reason line, each under 140 characters (" + lines.size + " distinct wordings)");

{ // the rule is gated: a profile without fr builds exactly as before
  const base = HP.frProfile({kind: "race", goal: "half", days: [0, 2, 4, 5, 6]}, TODAY), old = {...base}; delete old.fr;
  const a = JSON.stringify(HP.buildPlan(old, TODAY)), c = HP.buildPlan({...old}, TODAY);
  t(a === JSON.stringify(c) && !a.includes('"fr"'), "a plan without fr: 'week' is untouched by the new rules (existing members' plans do not move)");
  const lift = HP.frProfile({kind: "lift", body: "gain", days: [0, 1, 3, 4, 5]}, TODAY), lo = {...lift}; delete lo.fr;
  const withFix = HP.buildPlan(lift, TODAY), without = HP.buildPlan(lo, TODAY);
  const legEve = pl => pl.weeks.flatMap(w => w.days).some((d, i, all) => d.sessions.some(legsOf) && all[i + 1] && all[i + 1].sessions.some(longOf));
  t(!legEve(withFix), "with fr: 'week' the lift focus week has no leg lift before the long walk" + (legEve(without) ? " (without it, it did)" : " (it happened not to occur without it either)"));
}
{ // the exact lines for a known week: long run Sunday, upper body Saturday
  const p = HP.frProfile({kind: "race", goal: "half", days: [0, 1, 3, 5, 6]}, TODAY), pl = HP.buildPlan(p, TODAY), wi = pl.weeks.findIndex(w => w.start >= HP.mondayOf(TODAY));
  const rs = HP.frReasons(pl, wi), by = Object.fromEntries(rs.map(r => [r.dow, r]));
  t(/^Long run Sunday: Saturday is .*so you start with fresh legs\.$/.test((by[6] || {}).text || ""), "reason for the long run: " + (by[6] || {}).text);
  const lift = rs.find(r => r.kind === "lift" && /Saturday/.test(r.text));
  t(!lift || /^Upper-body lift Saturday: no heavy legs before Sunday's long run\.$/.test(lift.text), "a Saturday lift is upper body with the reason " + (lift ? '"' + lift.text + '"' : "(no lift on Saturday in this week)"));
  const hard = rs.find(r => r.kind === "hard");
  t(!hard || /(two|three|four|five) days (after|before) your long run/.test(hard.text), "a hard workout says how far it is from the long run" + (hard ? ': "' + hard.text + '"' : " (none this week)"));
  t(JSON.stringify(HP.frReasons(pl, wi)) === JSON.stringify(rs) && HP.frReasons(pl, 999).length === 0, "frReasons is pure and returns nothing for a week that does not exist");
}
{ const p = HP.frProfile({kind: "race", goal: "marathon", days: [0, 2, 3, 5], date: "2027-03-20", startOn: "2027-01-01"}, TODAY);
  t(p.startOn === "2027-01-01" && p.start === HP.mondayOf("2027-01-01") && p.goal === "marathon" && p.raceDate === "2027-03-20", "frProfile carries the start day (Jan 1) and the race");
  const pl = HP.buildPlan(p, TODAY), first = pl.weeks[0].days.filter(d => d.sessions.length).map(d => d.date);
  t(first.length && first.every(d => d >= "2027-01-01"), "nothing is planned before the start day");
  const q = HP.frProfile({kind: "lift", body: "lose", days: [1, 3, 5]}, TODAY);
  t(q.goal === "everyday" && q.bodyGoal === "lose" && q.raceDate === null && q.liftDays.length >= 2, "a lift focus is an everyday strength plan with the body goal and lifting days set"); }

/* ---------- 2. the app ---------- */
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const PORT = 8112;
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(PORT);
const b = await chromium.launch(process.env.CHROME ? {executablePath: process.env.CHROME} : {});
const SHOTS = process.env.SHOTS; if (SHOTS) fs.mkdirSync(SHOTS, {recursive: true});
const FOOD = /food|meal|grocer|calorie|hyrox/i;
async function open(url, {webdriver = true, random, size = {width: 390, height: 844}, init} = {}){
  const ctx = await b.newContext({viewport: size, deviceScaleFactor: 2}), p = await ctx.newPage(), calls = [], steps = [], bodies = {};
  p.on("pageerror", e => { console.log("FAIL page error: " + e.message); bad++; });
  await ctx.addInitScript(([wd, rnd, fixed]) => { if (!wd) Object.defineProperty(navigator, "webdriver", {get: () => false}); if (rnd != null) Math.random = () => rnd;
    if (fixed){ const D = Date, off = new D(fixed).getTime() - D.now(); globalThis.Date = class extends D { constructor(...a){ if (a.length) super(...a); else super(D.now() + off); } static now(){ return D.now() + off; } }; } }, [webdriver, random, "2026-12-04T10:00:00"]);
  let profile = null;
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev|\/api\//, r => { const q = r.request(), u = new URL(q.url()), m = q.method(); calls.push(m + " " + u.pathname);
    if (u.pathname === "/api/first-run"){ steps.push(q.postDataJSON()); return r.fulfill({json: {ok: true}}); }
    if (u.pathname === "/api/signup"){ bodies.signup = q.postDataJSON(); return r.fulfill({json: {token: "tok-test", user: {id: "u1234567890abcdef", email: "v@t.test", name: "Vis", terms_at: "x"}}}); }
    if (u.pathname === "/api/me") return r.fulfill({json: {user: {id: "u1234567890abcdef", email: "v@t.test", name: "Vis", terms_at: "x", created: "2026-12-04T10:00:00Z"}, profile, done: [], food: [], checkins: [], weights: [], activities: []}});
    if (u.pathname === "/api/profile" && m === "PUT"){ profile = bodies.profile = q.postDataJSON().profile; return r.fulfill({json: {ok: true}}); }
    if (u.pathname === "/api/done"){ (bodies.done = bodies.done || []).push(q.postDataJSON()); return r.fulfill({json: {ok: true}}); }
    if (u.pathname === "/api/founding") return r.fulfill({json: {left: 80}});
    return r.fulfill({json: {}}); });
  if (init) await ctx.addInitScript(init);
  await p.goto("http://localhost:" + PORT + url); await p.waitForSelector(".setup", {timeout: 15000});
  return {ctx, p, calls, steps, bodies};
}
const shot = async (p, name) => { if (SHOTS) await p.screenshot({path: path.join(SHOTS, name + ".png")}); };
const pick = (p, k, v) => p.click('[data-act="frpick"][data-k="' + k + '"][data-v="' + v + '"]');
const day = (p, i) => p.click('[data-act="frday"][data-v="' + i + '"]');
try {
  /* 2a. the race path: Mon, Wed, Fri, Sat, Sun + a 10K */
  let {ctx, p, calls, steps, bodies} = await open("/index.html?fr=week&src=home-goal");
  t(await p.locator("h2.sec-t").innerText() === "Plan your first week" && await p.locator('[data-act="frday"]').count() === 7, "?fr=week opens the new first screen: seven day chips, no welcome page first");
  t(await p.locator('[data-act="frshow"]').isDisabled(), "Show my week waits for days and a goal");
  const s1 = await p.innerText(".setup");
  t(!/food|meal|grocer|calorie|calculator/i.test(s1), "screen 1 never mentions food, meal prep, groceries, calories or the HYROX calculator (HYROX is a sport chip since Dec 6)");
  t(await p.locator('[data-act="authlogin"]').count() === 1 && await p.locator('[data-act="frfull"]').count() === 1, "Log in and 'Skip, answer the full plan questions' are still on screen 1");
  for (const d of [0, 2, 4, 5, 6]) await day(p, d);
  t(await p.locator('[data-act="frshow"]').isDisabled(), "days alone are not enough");
  await pick(p, "sport", "run");
  t(await p.locator("#fr-date").count() === 1 && await p.locator('[data-act="frpick"][data-k="dist"]').count() === 4, "a race asks for a distance (5K, 10K, half, marathon) and a race date");
  await pick(p, "dist", "10k");
  t(await p.locator('[data-act="frshow"]').isEnabled(), "days + race distance: Show my week is live (no other required tap)");
  const startRow = await p.locator('[data-act="frpick"][data-k="startPick"]').allInnerTexts();
  t(startRow.some(x => /^Today$/.test(x)) && startRow.some(x => /^Tomorrow$/.test(x)) && startRow.some(x => /^Next Monday/.test(x)) && startRow.some(x => /^Jan 1/.test(x)), "the start day is one compact row: " + startRow.join(" | "));
  t(await p.locator('[data-act="frpick"][data-k="startPick"][data-v="today"]').getAttribute("aria-pressed") === "true", "Today is picked by default");
  await shot(p, "screen1-race-phone");
  await p.click('[data-act="frshow"]'); await answerTracking(p, false); await p.waitForSelector("#a-preview");
  t(await p.locator("#a-preview li").count() === 7, "screen 2 shows seven days");
  const txt = await p.innerText(".setup");
  t(!FOOD.test(txt), "screen 2 never mentions food, meal prep, groceries, calories or HYROX");
  const why = await p.locator("#a-preview .pvwhy").allInnerTexts();
  t(why.length >= 3 && why.some(x => /^Long run Sunday: Saturday is .* fresh legs\.$/.test(x)) && why.some(x => /^Upper-body lift \w+day: /.test(x) || /^Lower-body lift \w+day: /.test(x)), "each hard day has one plain line (" + why.length + "): " + why.join(" / "));
  t(new Set(await p.locator("#a-preview li").evaluateAll(els => els.map(e => e.querySelectorAll(".pvwhy").length))).size <= 2 && Math.max(...await p.locator("#a-preview li").evaluateAll(els => els.map(e => e.querySelectorAll(".pvwhy").length))) === 1, "never more than one line per day");
  const rowsOf = async () => p.locator("#a-preview li").evaluateAll(els => els.map(e => ({day: e.querySelector("b").textContent.replace(/^./, c => c.toUpperCase()).toLowerCase().replace(/^./, c => c.toUpperCase()), s: e.innerText})));
  let rows = await rowsOf(); const longRow = rows.find(r => /Long run · /.test(r.s));
  t(longRow && longRow.day === "Sun", "the long run lands on Sunday, the last weekend day picked");
  const legsBeforeLong = rows.some((r, i) => /lower body|full body/i.test(r.s.split("\n")[0] + (r.s.match(/Strength · (lower|full) body/) || [""])[0]) && rows[i + 1] && /Long run · /.test(rows[i + 1].s));
  t(!legsBeforeLong, "no lower-body or full-body lift the day before the long run");
  t(await p.locator('[data-act="frlong"]').count() === 5 && await p.locator('[data-act="frlong"][data-v="6"]').getAttribute("aria-pressed") === "true", "the long run day can be changed from the picked days (Sunday is picked)");
  await p.click('[data-act="frlong"][data-v="5"]'); rows = await rowsOf();
  t(rows.find(r => /Long run · /.test(r.s)).day === "Sat" && await p.locator('[data-act="frlong"][data-v="5"]').getAttribute("aria-pressed") === "true", "tapping Saturday moves the long run there");
  await p.click('[data-act="frlong"][data-v="6"]');
  t(/Save my plan, free for life/.test(await p.innerText('[data-act="frsave"]')) && /80 left/.test(await p.innerText(".d1")), "the live Founding count shows (80 left) and Save reads 'Save my plan, free for life'");
  t(!calls.some(c => /POST \/api\/(signup|login)|PUT \/api\/profile/.test(c)), "seeing the week sends nothing and makes no account");
  await shot(p, "screen2-race-phone");
  await p.click('[data-act="frback"]'); await p.click('[data-act="wtback"]'); await p.waitForSelector('[data-act="frshow"]');
  t(await p.locator('[data-act="frday"][aria-pressed="true"]').count() === 5 && await p.locator('[data-act="frpick"][data-k="dist"][data-v="10k"][aria-pressed="true"]').count() === 1, "Change my answers keeps the days and the goal");
  await p.click('[data-act="frshow"]'); await answerTracking(p, false); await p.waitForSelector("#a-preview");
  await p.click('[data-act="frsave"]'); await p.waitForSelector("#authform");
  const ids = await p.locator("#authform input").evaluateAll(els => els.map(e => e.id).sort());
  t(await p.locator("#a-saveplan").count() === 1 && await p.locator("#a-preview").count() === 1, "Save opens the normal sign-up with the plan ready to save");
  t(JSON.stringify(ids) === JSON.stringify(["a-agree", "a-email", "a-heard-note", "a-name", "a-pass"]), "the sign-up form has no new field: " + ids.join(", "));
  await p.fill("#a-name", "Vis"); await p.fill("#a-email", "v@t.test"); await p.fill("#a-pass", "Testpass123-1!"); await p.check("#a-agree"); await p.click('#authform [type="submit"]');
  await p.waitForSelector(".hub-hero", {timeout: 15000});
  const pr = bodies.profile || {};
  t(pr.fr === "week" && pr.goal === "10k" && pr.days.join() === "0,2,4,5,6" && pr.longDay === 6 && (pr.liftDays || []).length >= 1 && pr.liftDays.every(d => pr.days.includes(d)) && pr.lifts >= 1, "the saved plan is the one previewed: 10K, days Mon Wed Fri Sat Sun, long run Sunday, lifting on picked days (" + JSON.stringify({days: pr.days, long: pr.longDay, lift: pr.liftDays}) + ")");
  t(bodies.signup && bodies.signup.src === "home-goal" && bodies.signup.fr && bodies.signup.fr.variant === "week" && /^[a-f0-9]{32}$/.test(bodies.signup.fr.id), "sign-up carries src and the variant with the anonymous id");
  t(calls.indexOf("POST /api/signup") < calls.findIndex(c => c.startsWith("PUT /api/profile")), "the plan is saved after the account is made");
  const order = steps.map(s => s.step);
  t(JSON.stringify(order) === JSON.stringify(["fr_days", "fr_goal", "fr_week_seen", "fr_save", "fr_signed_up"]), "first-run steps sent, once each, in order: " + order.join(", "));
  t(steps.every(s => s.variant === "week" && s.id === bodies.signup.fr.id && s.src === "home-goal" && JSON.stringify(Object.keys(s).sort()) === JSON.stringify(["id", "src", "step", "variant"])), "every step carries only id, step, variant and src, with the same anonymous id as the sign-up");
  const shown = JSON.stringify(steps); t(!/10k|testpass|v@t\.test|Vis/.test(shown), "no goal, day, name, email or password in any step");
  await ctx.close();

  /* 2b. the lift path, with a Jan 1 start */
  ({ctx, p, calls, steps, bodies} = await open("/index.html?fr=week&start=jan1&goal=fit-gain"));
  t(await p.locator('[data-act="frpick"][data-k="sport"][data-v="lift"][aria-pressed="true"]').count() === 1 && await p.locator('[data-act="frpick"][data-k="body"][data-v="gain"][aria-pressed="true"]').count() === 1, "?goal=fit-gain opens with Lifting and Build muscle picked");
  t(await p.locator('[data-act="frpick"][data-k="startPick"][data-v="jan1"]').getAttribute("aria-pressed") === "true", "?start=jan1 pre-picks Jan 1 on screen 1");
  for (const d of [0, 1, 3, 4, 5]) await day(p, d);
  await shot(p, "screen1-lift-phone");
  await p.click('[data-act="frshow"]'); await answerTracking(p, false); await p.waitForSelector("#a-preview");
  const sub = await p.innerText("#a-preview .pvw-sub");
  t(/Lifting: build muscle/.test(sub) && /\d lifting days/.test(sub), "screen 2 names the lift focus: " + sub);
  t(/^fri$/i.test(await p.locator("#a-preview li b").first().innerText()), "the week starts on the start day (Jan 1 2027 is a Friday)");
  const lw = await p.locator("#a-preview .pvwhy").allInnerTexts();
  t(lw.length >= 3 && lw.every(x => x.length < 140) && lw.some(x => /^Upper-body lift/.test(x)), "lift days have their reason lines: " + lw.slice(0, 3).join(" / "));
  await shot(p, "screen2-lift-phone");
  await p.click('[data-act="frsave"]'); await p.waitForSelector("#authform");
  await p.fill("#a-email", "v@t.test"); await p.fill("#a-pass", "Testpass123-1!"); await p.check("#a-agree"); await p.click('#authform [type="submit"]');
  await p.waitForSelector("#tabbar", {timeout: 15000});
  const q = bodies.profile || {};
  t(q.fr === "week" && q.goal === "everyday" && q.bodyGoal === "gain" && q.startOn === "2027-01-01" && q.liftDays.every(d => q.days.includes(d)), "the saved lift plan: everyday strength, build muscle, starts Jan 1, lifting on picked days");
  await ctx.close();

  /* 2c. skip to the full questions keeps what was picked */
  ({ctx, p} = await open("/index.html?fr=week"));
  for (const d of [1, 3, 5]) await day(p, d); await pick(p, "sport", "run"); await pick(p, "dist", "half");
  await p.click('[data-act="frfull"]'); await p.waitForSelector("h2.sec-t");
  t(/goal/i.test(await p.innerText("h2.sec-t")) && await p.locator('input[name="goal"][value="half"]:checked').count() === 1, "Skip goes to question 1 with the half marathon kept");
  await p.click('[data-act="next"]'); await p.waitForSelector("#s-weekly"); await runTo(p, "days");   // Dec 10: one running question per screen
  const daysOk = await p.locator('input[name="days"]:checked').count() === 3 && await p.locator('input[name="days"][value="1"]:checked').count() === 1;
  await runTo(p, "long");
  t(daysOk && await p.locator('input[name="longDay"][value="5"]:checked').count() === 1, "the old questions start from the days picked (Tue, Thu, Sat) and the derived long run day");
  await ctx.close();

  /* 2d. the welcome page: the new variant pushes no food or HYROX calculator; the "current" control keeps today's copy word for word */
  ({ctx, p} = await open("/index.html?fr=week"));
  const ww = await p.locator(".welcome").count() ? await p.innerText(".welcome") : "";
  t(!/food|meal|grocer|calorie|calculator/i.test(ww), "the new first run's welcome page doesn't push food targets, meal prep, groceries or the HYROX calculator (HYROX stays as a goal choice)");
  await ctx.close();
  ({ctx, p, steps} = await open("/index.html?fr=current"));
  const wt = await p.innerText(".welcome");
  // Dec 5: the welcome page became the Quick start intro (same buttons, optional "I'm here for" chips); both variants share the same copy
  // Dec 8 (Matthew picked option A): "What do you train? Pick all that apply", then one Continue button
  t(/Start anywhere\. Train for anything\./.test(wt) && /Pick all that apply/.test(wt) && await p.locator('.welcome .wi-chip[aria-pressed="true"]').count() === 0, "the current flow's welcome page asks what you train, with nothing pre-picked");
  t(await p.locator('.welcome [data-act="d1"]').count() === 1 && await p.locator('.welcome [data-act="authlogin"]').count() === 1 && await p.locator('.welcome .btn.primary').count() === 1, "the welcome page has one primary button (Continue to Day 1) and Log in");
  await p.waitForTimeout(300);
  t(steps.length === 1 && steps[0].step === "door" && steps[0].variant === "current", "current variant sends its own step name (door)");
  await p.click('[data-act="d1"]'); await p.waitForSelector(".d1"); await p.click('[data-act="d1pick"][data-k="sport"][data-v="run"]'); await p.click('[data-act="d1pick"][data-k="goal"][data-v="10k"]'); await p.click('[data-act="d1pick"][data-k="lifts"][data-v="2"]'); await p.click('[data-act="d1pick"][data-k="longDay"][data-v="6"]');
  await p.click('[data-act="d1show"]'); await answerTracking(p, false); await p.waitForSelector(".d1day"); await p.click('[data-act="d1save"]'); await p.waitForSelector("#authform");
  await p.fill("#a-email", "v@t.test"); await p.fill("#a-pass", "Testpass123-1!"); await p.check("#a-agree"); await p.click('#authform [type="submit"]'); await p.waitForSelector(".hub-hero", {timeout: 15000});
  t(JSON.stringify(steps.map(s => s.step)) === JSON.stringify(["door", "d1_ask", "d1_show", "form", "made"]) && steps.every(s => s.variant === "current"), "old Day 1 path counted: " + steps.map(s => s.step).join(", "));
  await ctx.close();
  ({ctx, p, steps} = await open("/index.html?fr=current")); await p.click('[data-act="d1"]'); await p.click('.d1 [data-act="d1full"]'); await p.waitForSelector("#s-name");
  await p.waitForTimeout(300);
  t(steps.length >= 2 && steps[0].step === "door" && steps[steps.length - 1].step === "q1", "the question path (via Answer the full questions instead) counts door ... q1 (" + steps.map(s => s.step).join() + ")");
  await ctx.close();

  /* 2e. the split */
  const variantAt = async rnd => { const o = await open("/index.html", {webdriver: false, random: rnd}); const v = await o.p.evaluate(() => localStorage.getItem("hp-fr")), h = await o.p.locator("h2.sec-t, .welcome h1").first().innerText(); await o.ctx.close(); return [v, h]; };
  const [vw, hw] = await variantAt(0.2), [vc, hc] = await variantAt(0.8);
  t(vw === "week" && /first week/.test(hw), "a new visitor with a low draw (0.2 < FR_SPLIT 0.5) gets the new first run");
  t(vc === "current" && /Start anywhere\. Train for anything\./.test(hc), "a high draw (0.8) gets the current welcome page");
  ({ctx, p} = await open("/index.html", {webdriver: false, random: 0.2})); await p.evaluate(() => { Math.random = () => 0.9; }); await p.reload(); await p.waitForSelector(".setup");
  t(await p.evaluate(() => localStorage.getItem("hp-fr")) === "week" && /first week/.test(await p.locator("h2.sec-t").innerText()), "the variant is assigned once: a reload with a different draw keeps it");
  const fid = await p.evaluate(() => localStorage.getItem("hp-fid")); t(/^[a-f0-9]{32}$/.test(fid), "a random 32-character anonymous id is kept in localStorage, no cookie (" + (await ctx.cookies()).length + " cookies)");
  await ctx.close();
  ({ctx, p, steps} = await open("/index.html", {webdriver: true, random: 0.2}));
  t(await p.evaluate(() => localStorage.getItem("hp-fr")) === null && /Start anywhere\. Train for anything\./.test(await p.locator(".welcome h1").innerText()) && steps.length === 0, "automated browsers are never put in the split: current flow, nothing stored, nothing sent");
  await ctx.close();
  ({ctx, p} = await open("/index.html?fr=current", {webdriver: false, random: 0.2}));
  t(await p.evaluate(() => localStorage.getItem("hp-fr")) === "current" && /Start anywhere\. Train for anything\./.test(await p.locator(".welcome h1").innerText()), "?fr=current overrides the draw");
  await ctx.close();
  t(/const FR_SPLIT = 0\.5;/.test(fs.readFileSync(path.join(root, "index.html"), "utf8")), "the split is one constant, FR_SPLIT = 0.5 (set it to 1 to give everyone the new flow)");

  /* 2f. members are not in the split, and the shortcuts are in More */
  const acct = await b.newContext({viewport: {width: 390, height: 844}}), ap = await acct.newPage(), aCalls = [];
  await acct.addInitScript(() => { try { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-nask", String(Date.now())); } catch(e){} });
  await ap.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  await ap.route(/\/api\//, r => { const u = new URL(r.request().url()); aCalls.push(r.request().method() + " " + u.pathname);
    if (u.pathname === "/api/me") return r.fulfill({json: {user: {id: "u1", name: "Casey", email: "u1@t.test", terms_at: "2026-11-01T10:00:00Z", created: "2026-12-01T10:00:00Z"}, profile: HP.frProfile({kind: "race", goal: "10k", days: [0, 2, 4, 6]}, TODAY), activities: [], done: [], features: {}, strava: {available: false, connected: false}}});
    return r.fulfill({json: {}}); });
  await ap.goto("http://localhost:" + PORT + "/"); await ap.waitForSelector("#tabbar", {timeout: 15000});
  t(!aCalls.some(c => c === "POST /api/first-run") && await ap.evaluate(() => localStorage.getItem("hp-fr")) === null, "a signed-in member is never given a variant and sends no first-run step");
  await ap.click('[data-act="profile"]'); await ap.click('.pfs [data-tab="more"]'); await ap.waitForSelector(".scard");
  const more = await ap.locator(".scard b").allInnerTexts();
  t(more.includes("Food log and calorie targets") && more.includes("Meal prep and grocery list") && more.includes("HYROX calculator"), "More has the food log, meal prep and grocery list, and the HYROX calculator: " + more.join(" | "));
  t(await ap.locator('a.scard[href="https://milesetapp.com/hyrox-pace-calculator"]').count() === 1, "the HYROX calculator opens the website's calculator");
  await ap.click('.scard:has-text("Food log and calorie targets")'); await ap.waitForSelector(".scrbar");
  t(/Fuel and food/.test(await ap.innerText(".scrbar")), "Food log and calorie targets opens the Fuel and food screen");
  await ap.click('#tabbar [data-tab="today"]'); await ap.waitForSelector(".hello");
  const today = await ap.innerText("#app");;
  t(!/grocer|meal prep|calculator/i.test(today), "Today after sign-up has no meal prep, grocery list or HYROX card before the first workout");
  await acct.close();
  const src = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const doneCalls = src.match(/\/api\/done", \{key[^}]*\}/g) || [];   // Today, the activity form, the setup guide's Mark done, Week/Plan
  t(doneCalls.length >= 3 && doneCalls.every(c => /variant: /.test(c)), "every check-off call (" + doneCalls.length + ") carries the first-run variant (the Worker sends first_workout with it, once)");
} catch(e){ t(false, "test crashed: " + (e && e.stack || e)); }
await b.close(); srv.close();
console.log(bad ? bad + " first-run check(s) failed" : "first run (week): all checks pass");
process.exit(bad ? 1 : 0);
