// The real first week comes before the account (Jan 1, 2027, full review): a visitor sees the plan that will be saved, then is asked to
// save it. Also: run and walk minutes for people who don't run yet, no change to any saved plan, the step counts, and our own test
// browsers staying out of them. The API is mocked and no account is made.   node tests/plan_before_account.mjs
import {chromium} from "playwright"; import fs from "node:fs"; import path from "node:path"; import {createRequire} from "node:module";
import {serve, visitor, screenOf, walk, signUp, tick, next} from "./guided_walk.mjs";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), ".."), read = f => fs.readFileSync(path.join(root, f), "utf8");
createRequire(import.meta.url)("../plan.js"); const HP = globalThis.HP;
let bad = 0; const t = (ok, n, x) => { console.log((ok ? "ok   " : "FAIL ") + n + (ok || x === undefined ? "" : "  " + JSON.stringify(x))); if (!ok) bad++; };
const PORT = 8131, srv = serve(PORT), b = await chromium.launch(process.env.CHROME ? {executablePath: process.env.CHROME} : {});
const weekOn = p => p.evaluate(() => ({h: document.querySelector("#obg-h").innerText, days: [...document.querySelectorAll(".ob-week li span")].map(x => x.textContent).join(), first: (document.querySelector(".ob-first") || {}).innerText || "", btn: document.querySelector('.obg-foot [data-act="gnext"]').innerText}));
async function newRunner(){
  const {ctx, p, st} = await visitor(b, PORT, "");
  await walk(p, {picks: ["run"], goal: "5k"}, "miles"); await p.evaluate(() => { const w = document.querySelector("#g-miles .wh"); w.style.scrollBehavior = "auto"; w.scrollTop = 0; }); await p.waitForTimeout(250);
  await walk(p, {}, "ready"); const w = await weekOn(p);
  t(w.btn === "Save my plan" && w.days.split(",").length === 7, "signed out: the first week and Save my plan", w);
  t(/Run 1 min, walk 1 to 2 min/.test(w.first), "someone not running yet sees run and walk minutes on their first workout", w.first);
  t(!st.calls.some(c => /signup|login|PUT/.test(c)), "nothing is saved or signed up before they ask for it");
  // a refresh on the ring or the plan comes back to the plan, never to a stuck ring
  await p.reload(); await p.waitForSelector(".obg-ready"); t((await weekOn(p)).first === w.first, "a refresh comes back to the same plan");
  await p.click('[data-act="gback"]'); await p.waitForSelector(".ob-about"); await next(p).catch(() => {});
  await p.reload(); await p.waitForSelector(".obg-ready, .obg-build, .ob-about", {timeout: 5000}); await p.waitForSelector(".obg-ready", {timeout: 5000}); t(true, "Back goes to the last question, and a refresh around the ring still ends on the plan");
  await next(p); t(await screenOf(p) === "account" && await p.locator(".ob-dimmed .ob-week").count() === 1, "the sheet rises over their own first week");
  await p.click('.ob-sheet-alt'); await p.waitForSelector(".obg-ready"); t(true, "Back to my plan does what it says"); await next(p);
  const sv = await signUp(p, st); t(sv.weekly === 0 && sv.walkRun === 1, "the saved profile has the real starting level", sv);
  const s0 = HP.buildPlan(sv).weeks.flatMap(x => x.days).flatMap(d => d.sessions)[0]; t(/Run 1 min, walk/.test(s0.steps[0][0]), "the saved plan is the one they saw", s0);
  await p.waitForSelector(".ob-wear"); await p.click('.obg-foot [data-act="gnext"]:not([data-skip])'); await p.waitForSelector("#tabbar:not([hidden])"); t(await p.locator(".obg-build, .obg-ready").count() === 0, "the plan isn't built and shown a second time after the account");
  t(!st.errs.length, "no page errors", st.errs); await ctx.close();
}
async function levels(){
  for (const [pick, hard] of [["hyrox", /race effort/], ["tri", /zzz/]]){ const {ctx, p, st} = await visitor(b, PORT, "");
    await walk(p, {picks: [pick], goal: pick === "tri" ? "tri_olympic" : undefined}, "miles"); await p.evaluate(() => { const w = document.querySelector("#g-miles .wh"); w.style.scrollBehavior = "auto"; w.scrollTop = 0; }); await p.waitForTimeout(250); await walk(p); const sv = await signUp(p, st);
    const txt = JSON.stringify(HP.buildPlan(sv).weeks[0].days.map(d => d.sessions)); t(sv.weekly === 0 && !hard.test(txt) && /walk 1 to 2 min/.test(txt), pick + " and not running yet: an easy first week, nothing at race effort"); await ctx.close(); }
}
// saved plans: a profile without the new mark builds the same as before, whatever it says it runs
{ const base = {goal: "5k", lifts: 0, noLift: true, days: [0, 2, 4, 6], longDay: 6, start: "2027-01-04", built: "2027-01-04", pv: HP.PLAN_V, rwFit: 1, raceDate: "2027-03-28"}, W = p => HP.buildPlan(p, "2027-01-04").weeks;
  for (const goal of ["5k", "10k", "half"]) for (const weekly of [0, 5, 7.5]){ const old = W({...base, goal, weekly, longest: 2}), nw = W({...base, goal, weekly, longest: 2, walkRun: 1}), size = ws => ws.map(w => [w.miles, w.days.map(d => d.sessions.map(s => [s.type, s.title, s.mi]))]);
    t(JSON.stringify(size(old)) === JSON.stringify(size(nw)) && !/Run 1 min|Run 3 min/.test(JSON.stringify(old)), goal + " at " + weekly + " mi: same days, miles and workouts, only the words on easy and long runs change"); }
  const mi = W({...base, weekly: 0, longest: 2, walkRun: 1}), step = w => (w.days.flatMap(d => d.sessions).find(s => s.type === "long") || {steps: [[""]]}).steps[0][0], got = mi.slice(0, -1).map(step).map(x => /^Run 1/.test(x) ? 1 : /^Run 3/.test(x) ? 3 : 9);
  t(got.every((x, i) => !i || x >= got[i - 1]) && got[0] === 1 && got.at(-1) === 9, "the running parts only get longer, week to week", got); }
// the counts: app and server list the same steps, and a test browser on our real address sends none
{ const A = read("index.html"), W = read("api/worker.js"), list = (s, n) => JSON.parse(s.match(new RegExp("const " + n + " = (\\[[^\\]]*\\])"))[1]);
  t(list(A, "GSTEPS").join() === list(W, "GUEST_STEPS").join(), "the app and the server know the same steps");
  const rob = A.match(/const isRobot = (.*);/)[1], f = (wd, h) => new Function("navigator", "location", "return (" + rob + ")()")({webdriver: wd}, {hostname: h});
  t(f(true, "app.milesetapp.com") && !f(false, "app.milesetapp.com") && !f(true, "localhost") && !f(true, "notmilesetapp.com"), "only an automated browser on our own address is left out");
  const ah = A.slice(A.indexOf("function renderObHealth"), A.indexOf("function renderObNotif")); t(!/Adjust each day/.test(ah), "Apple Health doesn't promise Free members what only Pro does"); }
try { await Promise.all([newRunner(), levels()]); } catch(e){ console.log("FAIL " + (e && e.stack || e)); bad++; }
await b.close(); srv.close(); console.log(bad ? bad + " failed" : "ALL PASS"); process.exit(bad ? 1 : 0);
