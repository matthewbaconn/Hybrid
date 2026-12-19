import {answerTracking} from "./run_walk.mjs";
// Day 1 preview (Matthew approved Dec 3, 2026: "Add the Day 1 preview"). A signed-out visitor taps a goal, lifting days and
// a long-run day on the welcome page's "See my Day 1 first" and sees tomorrow's workout and their first week, built by the
// real plan.js, before any account. "Save my plan, free for life" (the label only when the live Founding count says spots are
// left) opens the normal sign-up with the answers kept; the ?src= tag goes with the sign-up exactly as before; signing up
// saves THAT plan. Members never see it. API mocked; no real account is made.
//   node tests/day1_preview.mjs        (SHOTS=<dir> saves phone and desktop pictures; CHROME=<path> picks a browser)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const PORT = 8104;
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(PORT);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const b = await chromium.launch(process.env.CHROME ? {executablePath: process.env.CHROME} : {});
const SHOTS = process.env.SHOTS; if (SHOTS) fs.mkdirSync(SHOTS, {recursive: true});
let savedProfile = null, signupBody = null;
async function open(url, size = {width: 390, height: 844}, left = 80){
  const ctx = await b.newContext({viewport: size}), p = await ctx.newPage(), calls = [];
  p.on("pageerror", e => { console.log("FAIL page error: " + e.message); bad++; });
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  let profile = null;
  await p.route(/hybrid-api\.hybridapp\.workers\.dev|\/api\//, r => { const q = r.request(), u = new URL(q.url()), m = q.method(); calls.push(m + " " + u.pathname);
    if (u.pathname === "/api/signup"){ signupBody = q.postDataJSON(); return r.fulfill({json: {token: "tok-test", user: {id: "u1234567890abcdef", email: "v@t.test", name: "Vis", terms_at: "x"}}}); }
    if (u.pathname === "/api/me") return r.fulfill({json: {user: {id: "u1234567890abcdef", email: "v@t.test", name: "Vis", terms_at: "x"}, profile, done: [], food: [], checkins: [], weights: [], activities: []}});
    if (u.pathname === "/api/profile" && m === "PUT"){ profile = savedProfile = q.postDataJSON().profile; return r.fulfill({json: {ok: true}}); }
    if (u.pathname === "/api/founding") return r.fulfill({json: {left}});
    return r.fulfill({json: {}}); });
  await p.goto("http://localhost:" + PORT + url); await p.waitForSelector(".welcome h1");
  return {ctx, p, calls};
}
const shot = async (p, name) => { if (SHOTS) await p.screenshot({path: path.join(SHOTS, name + ".png")}); };
const tomorrow = new Date(Date.now() + 864e5), dayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
try {
  let {ctx, p, calls} = await open("/index.html?src=ig_bio");
  t(await p.locator('.welcome [data-act="d1"]').count() === 1 && await p.locator('.welcome [data-act="authlogin"]').count() === 1 && await p.locator('.welcome .btn.primary').count() === 1,
    "welcome (Dec 8): one primary button to the Day 1 screen, plus Log in");
  await shot(p, "after-1-welcome-phone");
  await p.click('[data-act="d1"]');
  t(await p.locator('.d1 [data-act="d1show"]').isDisabled(), "the Show button waits until goal, lifting days and long-run day are all picked");
  await p.click('[data-act="d1pick"][data-k="sport"][data-v="run"]'); await p.click('[data-act="d1pick"][data-k="goal"][data-v="half"]');
  t(await p.locator("#d1-date").count() === 1, "a race goal asks for a race date (12 weeks out by default)");
  await p.click('[data-act="d1pick"][data-k="lifts"][data-v="3"]');
  await p.click('[data-act="d1pick"][data-k="longDay"][data-v="5"]');
  t(await p.locator('.d1 [data-act="d1show"]').isEnabled(), "after the three taps the Show button is live");
  await shot(p, "after-2-ask-phone");
  await p.click('[data-act="d1show"]'); await answerTracking(p, false); await p.waitForSelector(".d1day");
  const day = await p.innerText(".d1day");
  t(/Tomorrow/.test(day) && day.includes(dayNames[tomorrow.getDay()]) || /Today/.test(day), "Day 1 card names the day (" + day.split("\n").slice(0, 2).join(" | ") + ")");
  t(await p.locator(".d1day h3").count() >= 1 && await p.locator(".d1day .d1steps li").count() >= 1, "Day 1 shows the workout and its steps (an easy run has just one step)");
  t(await p.locator("#a-preview li").count() === 7 && /3 lifting days/.test(await p.innerText(".d1 .obh")), "the rest of the first week is shown, with their 3 lifting days");
  const btn = (await p.innerText('[data-act="d1save"]')).trim();
  t(btn === "Save my plan, free for life", "button reads 'Save my plan, free for life' when the live count has spots (" + btn + ")");
  t(/80 left/.test(await p.innerText(".d1")), "it shows the live Founding count from the server (80)");
  t(!calls.some(c => /POST \/api\/(signup|login)|PUT \/api\/profile/.test(c)), "seeing Day 1 sends nothing and makes no account");
  await shot(p, "after-3-day1-phone");
  await p.click('[data-act="d1back"]'); await p.click('[data-act="wtback"]'); await p.waitForSelector('[data-act="d1show"]');
  t(await p.locator('[data-act="d1pick"][data-k="lifts"][data-v="3"][aria-pressed="true"]').count() === 1, "Change my answers keeps the taps");
  await p.click('[data-act="d1show"]'); await answerTracking(p, false); await p.waitForSelector(".d1day");
  await p.click('[data-act="d1save"]'); await p.waitForSelector("#authform");
  t(await p.locator("#a-saveplan").count() === 1 && await p.locator("#a-preview").count() === 1, "Save opens the normal sign-up with the plan ready to save");
  t(await p.evaluate(() => localStorage.getItem("hp-src")) === "ig_bio", "the ?src= tag is still stored (ig_bio)");
  await p.click('#authform [data-act="authback"]'); await p.waitForSelector(".d1day");
  t(true, "Back from sign-up returns to the Day 1 screen");
  await p.click('[data-act="d1save"]'); await p.waitForSelector("#authform");
  await p.fill("#a-name", "Vis"); await p.fill("#a-email", "v@t.test"); await p.fill("#a-pass", "Testpass123-1!"); await p.click('[data-act="heardpick"][data-v="instagram"]'); await p.check("#a-agree"); await p.click('#authform [type="submit"]');
  await p.waitForSelector(".hub-hero", {timeout: 15000});
  t(signupBody && signupBody.src === "ig_bio", "sign-up carries src=ig_bio exactly as today (" + (signupBody && signupBody.src) + ")");
  t(savedProfile && savedProfile.goal === "half" && savedProfile.lifts === 3 && savedProfile.longDay === 5 && savedProfile.days.includes(5), "the saved plan is the one previewed: half, 3 lifts, long run on Saturday, without re-entering anything");
  t(calls.indexOf("POST /api/signup") < calls.findIndex(c => c.startsWith("PUT /api/profile")), "the plan is saved after the account is made");
  t(await p.evaluate(() => localStorage.getItem("hp-pending")) === null, "the kept copy is cleared once saved");
  await ctx.close();

  // no-race goal: no date asked; spots all gone: no "free for life" claim
  ({ctx, p, calls} = await open("/index.html", {width: 390, height: 844}, 0));
  await p.click('[data-act="d1"]');
  await p.click('[data-act="d1pick"][data-k="sport"][data-v="run"]'); await p.click('[data-act="d1pick"][data-k="goal"][data-v="fitness"]');
  t(await p.locator("#d1-date").count() === 0, "'Run fitter, no race' asks for no date");
  await p.click('[data-act="d1pick"][data-k="lifts"][data-v="0"]'); await p.click('[data-act="d1pick"][data-k="longDay"][data-v="6"]');
  await p.click('[data-act="d1show"]'); await answerTracking(p, false); await p.waitForSelector(".d1day"); await p.waitForTimeout(600);
  t((await p.innerText('[data-act="d1save"]')).trim() === "Save my plan", "with no Founding spots left the button never claims 'free for life'");
  await ctx.close();

  // Get fitter (Dec 6; Matthew: "it only gives you activities for your goal options, want if someone wants just to maintain or lose
  // weight"): offered first, its focus is Lose weight / Maintain and get fitter / Build muscle, no race, no running-miles line,
  // and saving it saves the same everyday plan question 1 would (goal everyday + bodyGoal)
  savedProfile = null;
  ({ctx, p, calls} = await open("/index.html?fr=current"));
  await p.click('[data-act="d1"]');
  t((await p.getAttribute('.d1 [data-act="d1pick"][data-k="sport"] >> nth=0', "data-v")) === "fit" && /Get fitter/.test(await p.innerText('.d1 [data-act="d1pick"][data-k="sport"] >> nth=0')), "Get fitter is the first goal on the Day 1 screen");
  await p.click('[data-act="d1pick"][data-k="sport"][data-v="fit"]');
  const focus = await p.locator('.d1 [data-act="d1pick"][data-k="goal"]').allInnerTexts();
  t(focus.join("|") === "Lose weight|Maintain and get fitter|Build muscle" && /Focus/.test(await p.innerText(".d1")), "Get fitter shows its Focus: " + focus.join(", "));
  await p.click('[data-act="d1pick"][data-k="goal"][data-v="fit-lose"]');
  t(await p.locator("#d1-date").count() === 0, "Get fitter asks for no race date");
  // running is optional (#350): Get fitter has no long session, so it asks no long day at all
  t(!(await p.locator('.d1 [data-act="d1pick"][data-k="longDay"]').count()) && !/long run day/i.test(await p.innerText(".d1")), "Get fitter asks no long run or long session day");
  await p.click('[data-act="d1pick"][data-k="lifts"][data-v="2"]');
  await shot(p, "after-4-fit-ask-phone");
  await p.click('[data-act="d1show"]'); await answerTracking(p, false); await p.waitForSelector(".d1day");
  const fitTxt = await p.innerText(".d1");
  t(await p.locator(".d1day h3").count() >= 1 && await p.locator("#a-preview li").count() === 7, "Lose weight shows a Day 1 and a first week");
  t(!/15 miles|mile long run/.test(fitTxt) && !/Race day|race/i.test(await p.innerText("#a-preview")), "no race and no running-miles line for Lose weight");
  await shot(p, "after-5-fit-day1-phone");
  await p.click('[data-act="d1save"]'); await p.waitForSelector("#authform");
  await p.fill("#a-name", "Vis"); await p.fill("#a-email", "v@t.test"); await p.fill("#a-pass", "Testpass123-1!"); await p.click('[data-act="heardpick"][data-v="instagram"]'); await p.check("#a-agree"); await p.click('#authform [type="submit"]');
  await p.waitForSelector(".hub-hero", {timeout: 15000});
  t(savedProfile && savedProfile.goal === "everyday" && savedProfile.bodyGoal === "lose" && savedProfile.raceDate == null && savedProfile.fitLevel === "some" && savedProfile.cardio === "walk" && savedProfile.lifts === 2 && savedProfile.longDay === 6,
    "saving Get fitter + Lose weight saves goal everyday + bodyGoal lose, no race (" + JSON.stringify(savedProfile && {g: savedProfile.goal, b: savedProfile.bodyGoal}) + ")");
  await ctx.close();
  // the welcome chips pre-select it: Lose weight -> Get fitter + Lose weight, Get fitter -> Get fitter + Maintain and get fitter
  for (const [chip, v, lbl] of [["lose", "fit-lose", "Lose weight"]]){
    ({ctx, p} = await open("/index.html?fr=current"));
    await p.click('.welcome [data-act="intent"][data-v="' + chip + '"]');
    t((await p.innerText(".wi-hint")).includes(lbl), "welcome '" + chip + "' chip hint names " + lbl);
    await p.click('[data-act="d1"]');
    // Dec 8 (Matthew: "keep out irrelevant boxes"): they already said Lose weight, so no goal or focus row is asked again
    t(await p.locator('[data-act="d1pick"][data-k="sport"]').count() === 0 && await p.locator('[data-act="d1pick"][data-k="goal"]').count() === 0 && await p.locator('[data-act="d1pick"][data-k="lifts"][data-v="2"][aria-pressed="true"]').count() === 1,
      "welcome '" + chip + "' chip: no goal or focus row; keeps strength, 2 lifting days picked");
    await p.click('[data-act="d1show"]'); await answerTracking(p, false); await p.waitForSelector(".d1day");
    t((await p.innerText(".d1 .obh")).includes(lbl), "welcome '" + chip + "' chip builds a " + lbl + " week");
    await ctx.close();
  }

  // Dec 8: the Day 1 screen asks only what fits the welcome taps (sport row, distance/focus, lifting days)
  for (const [picks, want] of [[["run"], {sport: 0, goal: 5, lifts: 0, add: 1}], [["run", "strength"], {sport: 0, goal: 5, lifts: 5, add: 0}], [["strength"], {sport: 0, goal: 3, lifts: 5, add: 0}],
      [["hyrox"], {sport: 0, goal: 0, lifts: 5, add: 0}], [["tri"], {sport: 0, goal: 4, lifts: 0, add: 1}], [["bike"], {sport: 0, goal: 3, lifts: 0, add: 1}], [["swim"], {sport: 0, goal: 3, lifts: 0, add: 1}], [["run", "bike", "strength"], {sport: 2, goal: 5, lifts: 5, add: 0}]]){
    ({ctx, p} = await open("/index.html?fr=current"));
    for (const v of picks) await p.click('.welcome [data-act="intent"][data-v="' + v + '"]');
    await p.click('[data-act="d1"]'); await p.waitForSelector(".d1");
    const got = {sport: await p.locator('[data-act="d1pick"][data-k="sport"]').count(), goal: await p.locator('[data-act="d1pick"][data-k="goal"]').count(),
      lifts: await p.locator('[data-act="d1pick"][data-k="lifts"]').count(), add: await p.locator('[data-act="d1lift"]').count()};
    t(JSON.stringify(got) === JSON.stringify(want) && await p.locator('.d1 [data-act="d1show"]').isEnabled(), picks.join(" + ") + ": only its own questions, ready to show (" + JSON.stringify(got) + ")");
    if (!picks.includes("strength") && !picks.includes("hyrox")){ await p.click('[data-act="d1show"]'); await answerTracking(p, false); await p.waitForSelector(".d1day"); t(!/Strength|strength ·|Lift/.test(await p.innerText("#a-preview")) && !/Lifts?\b/.test(await p.innerText(".d1stats")), picks.join(" + ") + ": no Strength tap, no strength day in the week"); await p.click('[data-act="d1back"]'); await p.click('[data-act="wtback"]'); await p.waitForSelector('[data-act="d1show"]'); }
    if (picks.join() === "hyrox"){ t(await p.locator('[data-act="d1pick"][data-k="lifts"][data-v="2"][aria-pressed="true"]').count() === 1, "hyrox: keeps strength, 2 lifting days picked"); await p.click('[data-act="d1show"]'); await answerTracking(p, false); await p.waitForSelector(".d1day"); t(/2\s*Lifts/.test(await p.innerText(".d1stats")), "hyrox: the week has 2 lifts"); }
    if (got.add){ await p.click('[data-act="d1lift"]'); t(await p.locator('[data-act="d1pick"][data-k="lifts"]').count() === 5, picks.join(" + ") + ": Add strength days opens the lifting row"); }
    await ctx.close();
  }

  // Dec 8 ("Keep strength for anything that requires strength like hyrox"): Something else -> CrossFit or boxing keeps 2 lifting
  // days, Rowing gets none; HYROX with None picked by hand gets none
  for (const [sport, want] of [["CrossFit", 2], ["Boxing", 2], ["Rowing", 0]]){
    ({ctx, p} = await open("/index.html?fr=current"));
    await p.click('.welcome [data-act="intent"][data-v="other"]'); await p.click('[data-act="d1"]'); await p.fill("#d1-other", sport);
    await p.click('[data-act="d1show"]'); await answerTracking(p, false); await p.waitForSelector(".d1day");
    const st = await p.innerText(".d1stats"), m = /(\d+)\s*Lifts?/.exec(st);
    t((m ? +m[1] : 0) === want, "Something else, " + sport + ": " + want + " lifting days (" + st.replace(/\s+/g, " ") + ")");
    await ctx.close();
  }
  ({ctx, p} = await open("/index.html?fr=current"));
  await p.click('.welcome [data-act="intent"][data-v="hyrox"]'); await p.click('[data-act="d1"]'); await p.click('[data-act="d1pick"][data-k="lifts"][data-v="0"]');
  await p.click('[data-act="d1show"]'); await answerTracking(p, false); await p.waitForSelector(".d1day");
  t(!/Lifts?\b/.test(await p.innerText(".d1stats")) && !/HYROX strength/.test(await p.innerText("#a-preview")), "HYROX with None picked by hand: no strength day");
  await ctx.close();

  // a signed-in member sees nothing new
  ctx = await b.newContext({viewport: {width: 390, height: 844}}); p = await ctx.newPage();
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  const prof = {name: "Mem", goal: "half", raceDate: new Date(Date.now() + 84 * 864e5).toISOString().slice(0, 10), weekly: 20, longest: 8, prDist: "none", lifts: 2, liftExp: "Some", days: [0, 2, 4, 6], longDay: 6, start: "2026-11-30", built: "2026-12-01", pv: 2};
  await p.route(/hybrid-api\.hybridapp\.workers\.dev|\/api\//, r => { const u = new URL(r.request().url());
    if (u.pathname === "/api/me") return r.fulfill({json: {user: {id: "u1234567890abcdef", email: "m@t.test", name: "Mem", terms_at: "x"}, profile: prof, done: [], food: [], checkins: [], weights: [], activities: [], features: {}}});
    return r.fulfill({json: {}}); });
  await p.addInitScript(() => { try { localStorage.setItem("hp-token", "a".repeat(64)); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nonew", "1"); } catch(e){} });
  await p.goto("http://localhost:" + PORT + "/index.html"); await p.waitForSelector(".hub-hero, #tabbar", {timeout: 15000});
  t(await p.locator('[data-act="d1"], [data-act="d1save"]').count() === 0, "a signed-in member never sees the Day 1 preview");
  await ctx.close();

  // desktop picture
  ({ctx, p} = await open("/index.html", {width: 1280, height: 800}));
  await p.click('[data-act="d1"]'); await p.click('[data-act="d1pick"][data-k="sport"][data-v="run"]'); await p.click('[data-act="d1pick"][data-k="goal"][data-v="marathon"]'); await p.click('[data-act="d1pick"][data-k="lifts"][data-v="2"]'); await p.click('[data-act="d1pick"][data-k="longDay"][data-v="6"]');
  await shot(p, "after-2-ask-desktop"); await p.click('[data-act="d1show"]'); await answerTracking(p, false); await p.waitForSelector(".d1day"); await p.waitForTimeout(500); await shot(p, "after-3-day1-desktop");
  await ctx.close();
} catch(e){ t(false, "test crashed: " + (e && e.stack || e)); }
finally { await b.close(); srv.close(); }
console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
