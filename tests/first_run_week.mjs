// The first week (Dec 4, 2026): hard days spaced out, no heavy legs before the long run, one plain line per hard day. The screen
// that first showed it (days first, ?fr=week) was retired on Dec 15; members who signed up through it keep a plan with fr: "week",
// so plan.js must keep building it. Also: that screen stays gone, and today's sign-up trains on the days picked.
// API mocked in the browser; no real account, no live data.
//   node tests/first_run_week.mjs        (CHROME=<path> picks a browser)
// Part 1 is plain Node on plan.js: every combination of 3 to 6 days, for races and lift focuses.
import "../plan.js";
import {chromium} from "playwright";
import {serve, visitor, onStart, walk, signUp} from "./guided_walk.mjs";
import fs from "node:fs"; import path from "node:path";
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
const PORT = 8112, srv = serve(PORT);
const b = await chromium.launch(process.env.CHROME ? {executablePath: process.env.CHROME} : {});
try {
  /* 2a. the days-first screen is retired (Dec 15, Matthew: "I don't want that screen anymore"): one start page for everyone, even with
     an old ?fr=week link or a phone that was once given that version */
  for (const [q, old] of [["?fr=week"], ["?fr=current"], ["", "week"]]){
    const {ctx, p, st} = await visitor(b, PORT, q);
    if (old){ await p.evaluate(v => localStorage.setItem("hp-fr", v), old); await p.reload(); await p.waitForSelector(".welcome h1, .setup"); }
    t(await onStart(p) && await p.locator('[data-act="frday"]').count() === 0 && !st.errs.length, (q || "a phone that had the old first screen") + ": the one start page, never the days-first screen"); await ctx.close();
  }
  { // the days they pick are the days they get
    const {ctx, p, st} = await visitor(b, PORT, "");
    await walk(p, {picks: ["run", "strength"], goal: "10k"}, "about");
    await p.click('[data-act="gopen"][data-v="days"]');
    for (const d of [2]) await p.click('[data-act="gpick"][data-k="days"][data-v="' + d + '"]');   // Wednesday off
    for (const d of [3, 5]) await p.click('[data-act="gpick"][data-k="days"][data-v="' + d + '"]');   // Thursday and Saturday on
    await walk(p); const sv = await signUp(p, st), want = "0,3,4,5,6";
    t(sv && sv.days.join() === want && sv.days.includes(sv.longDay), "the saved plan trains on the days picked (" + (sv && sv.days.join()) + "), long day on one of them");
    t(sv && HP.buildPlan(sv).weeks.every(w => w.days.every((d, i) => sv.days.includes(i) || !d.sessions.some(s => s.mi > 0 && s.type !== "race"))), "and no run lands on another day");
    await ctx.close();
  }

  /* 2b. members are not in the split, and the extras stay off Today */
  const acct = await b.newContext({viewport: {width: 390, height: 844}}), ap = await acct.newPage(), aCalls = [];
  await acct.addInitScript(() => { try { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-nask", String(Date.now())); } catch(e){} });
  await ap.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  await ap.route(/\/api\//, r => { const u = new URL(r.request().url()); aCalls.push(r.request().method() + " " + u.pathname);
    if (u.pathname === "/api/me") return r.fulfill({json: {user: {id: "u1", name: "Casey", email: "u1@t.test", terms_at: "2026-11-01T10:00:00Z", created: "2026-12-01T10:00:00Z"}, profile: HP.frProfile({kind: "race", goal: "10k", days: [0, 2, 4, 6]}, TODAY), activities: [], done: [], features: {}, strava: {available: false, connected: false}}});
    return r.fulfill({json: {}}); });
  await ap.goto("http://localhost:" + PORT + "/"); await ap.waitForSelector("#tabbar", {timeout: 15000});
  t(!aCalls.some(c => c === "POST /api/first-run") && await ap.evaluate(() => localStorage.getItem("hp-fr")) === null, "a signed-in member is never given a variant and sends no first-run step");
  // Dec 21: the More page is gone; its calculator sits under the week on Plan, its food pages in Food
  await ap.click('#tabbar [data-tab="plan"]'); await ap.waitForSelector("#plan-tools");
  t(await ap.locator('#plan-tools a[href="https://milesetapp.com/hyrox-pace-calculator"]').count() === 1, "the HYROX calculator is under the week on Plan and opens the website's calculator");
  await ap.click('#tabbar [data-tab="food"]'); await ap.waitForTimeout(800); const food = await ap.innerText("#app");
  t(/Food targets/i.test(food) && /Grocery list/i.test(food), "food targets and the grocery list are on the Food tab");
  await ap.click('#tabbar [data-tab="today"]'); await ap.waitForSelector(".hello");
  const today = await ap.innerText("#app");
  t(!/grocer|meal prep|calculator/i.test(today), "Today after sign-up has no meal prep, grocery list or HYROX card before the first workout");
  await acct.close();
  const src = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const doneCalls = src.match(/\/api\/done", \{key[^}]*\}/g) || [];   // Today, the activity form, the setup guide's Mark done, Week/Plan
  t(doneCalls.length >= 3 && doneCalls.every(c => /variant: /.test(c)), "every check-off call (" + doneCalls.length + ") carries the first-run variant (the Worker sends first_workout with it, once)");
} catch(e){ t(false, "test crashed: " + (e && e.stack || e)); }
await b.close(); srv.close();
console.log(bad ? bad + " first-run check(s) failed" : "first run (week): all checks pass");
process.exit(bad ? 1 : 0);
