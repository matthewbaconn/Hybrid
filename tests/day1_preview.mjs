// The sign-up asks only what fits, and saves exactly what was answered (Dec 2 to 8; moved to today's guided sign-up, which replaced the
// Day 1 preview screen in Build 11). Checks at phone size, API mocked, no real account:
//   - the start page has one main button and log in; nothing is sent and no account is made before the Save your plan sheet
//   - each mix of goals gets only its own questions (Matthew, Dec 8: "keep out irrelevant boxes"), and strength days only where they
//     belong ("Keep strength for anything that requires strength like hyrox"), all the way into the saved plan
//   - answers survive Back and a refresh; the ?src= tag goes with the sign-up; the plan is saved after the account is made
//   - the free-for-life offer shows until Jan 1 whatever the count; a signed-in member never sees any of it
//   node tests/day1_preview.mjs        (SHOTS=<dir> saves pictures)
import {chromium} from "playwright";
import fs from "node:fs"; import path from "node:path";
import {serve, visitor, onStart, screenOf, ticked, tick, walk, signUp} from "./guided_walk.mjs";
import "../plan.js";
const HP = globalThis.HP, PORT = 8098, srv = serve(PORT);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const b = await chromium.launch(process.env.CHROME ? {executablePath: process.env.CHROME} : {});
const SHOTS = process.env.SHOTS; if (SHOTS) fs.mkdirSync(SHOTS, {recursive: true});
const shot = async (p, name) => { if (SHOTS) await p.screenshot({path: path.join(SHOTS, name + ".png")}); };
const aboutRow = async (p, v) => (await p.innerText('.ob-about [data-act="gopen"][data-v="' + v + '"]')).replace(/\s+/g, " ").trim();
const pickAbout = async (p, k, v) => { const row = k === "longDay" ? "long" : k; await p.click('[data-act="gopen"][data-v="' + row + '"]'); await p.click('.ob-about [data-act="gpick"][data-k="' + k + '"][data-v="' + v + '"]'); };
const lifts = sv => HP.buildPlan(sv).weeks.reduce((n, w) => n + w.days.reduce((m, d) => m + d.sessions.filter(s => s.type === "lift").length, 0), 0);
try {
  { // the whole way as a half marathon runner who lifts, changing the defaults
    const {ctx, p, st} = await visitor(b, PORT, "?src=ig_bio");
    t(await onStart(p) && await p.locator(".welcome .btn.primary").count() === 1, "the start page has one main button, Get started, and log in"); await shot(p, "1-start");
    await walk(p, {picks: ["run", "strength"], goal: "half"}, "race"); await tick(p, "goal", "half");
    t(await p.locator("#g-rdate").count() === 1, "a race asks for its day (12 weeks out by default)");
    await tick(p, "goal", "fitness"); t(await p.locator("#g-rdate").count() === 0, "'No race, just run fitter' asks for no date");
    await tick(p, "goal", "half"); await walk(p, {}, "about");
    await pickAbout(p, "days", 5); await pickAbout(p, "lifts", 3); await pickAbout(p, "longDay", 5);
    t(/3 a week/.test(await aboutRow(p, "lifts")) && /Saturday/.test(await aboutRow(p, "long")), "3 lifting days and a Saturday long run are shown back (" + await aboutRow(p, "lifts") + ", " + await aboutRow(p, "long") + ")"); await shot(p, "2-about");
    await p.click('[data-act="gback"]'); await p.waitForTimeout(400); await walk(p, {}, "about");
    t(/3 a week/.test(await aboutRow(p, "lifts")) && /Saturday/.test(await aboutRow(p, "long")), "Back and forward keeps every answer");
    await p.reload(); await p.waitForSelector(".ob-about, .welcome h1");
    t(await screenOf(p) === "about" && /3 a week/.test(await aboutRow(p, "lifts")) && /Saturday/.test(await aboutRow(p, "long")), "a refresh comes back to the same question with the same answers");
    let offer = ""; await walk(p, {}, "account", async s => { if (s === "offer") offer = await p.innerText(".obg-offer"); });
    t(/Join before January 1/.test(offer) && !/spot/i.test(offer), "the free-for-life offer shows, with no count of spots");
    const sheet = await p.innerText(".ob-sheet"); await shot(p, "3-save");
    t(/12 weeks to your half marathon/.test(sheet) && /lift 3/.test(sheet) && /Free for life/.test(sheet), "the Save your plan sheet names the plan they built and the offer");
    t(!st.calls.some(c => /POST \/api\/(signup|login)|PUT \/api\/profile/.test(c)), "nothing is saved and no account is made before that sheet's button");
    const sv = await signUp(p, st);
    t(st.signup && st.signup.src === "ig_bio", "the sign-up carries the ?src= tag (" + (st.signup && st.signup.src) + ")");
    t(sv && sv.goal === "half" && sv.lifts === 3 && sv.longDay === 5 && sv.days.join() === "0,2,4,5,6", "the saved plan is the one they built: half marathon, 3 lifts, long run on Saturday, without entering anything again (" + (sv && [sv.goal, sv.lifts, sv.longDay, sv.days].join(" | ")) + ")");
    t(st.calls.indexOf("POST /api/signup") < st.calls.indexOf("PUT /api/profile"), "the plan is saved after the account is made");
    t(await p.evaluate(() => localStorage.getItem("hp-pending")) === null, "the kept copy is cleared once saved");
    t(!st.errs.length, "no page errors" + (st.errs.length ? ": " + st.errs[0] : "")); await ctx.close();
  }

  // only the questions that fit, and the strength days that belong
  for (const [picks, a, seq, want] of [[["run"], {goal: "10k"}, "train,race,miles,about,offer,account", 0], [["run", "strength"], {goal: "10k"}, "train,race,miles,about,offer,account", 2], [["strength"], {}, "train,race,about,offer,account", 3],
      [["lose"], {}, "train,weight,about,offer,account", 2], [["hyrox"], {}, "train,race,about,offer,account", 2], [["tri"], {goal: "tri_sprint"}, "train,race,about,offer,account", 0], [["bike"], {goal: "bike:62"}, "train,race,about,offer,account", 0],
      [["swim"], {goal: "swim:1500"}, "train,race,about,offer,account", 0], [["run", "bike", "strength"], {main: "bike", goal: "bike:62"}, "train,main,race,about,offer,account", 2], [["other"], {other: "Rowing"}, "train,about,offer,account", 0]]){
    const {ctx, p, st} = await visitor(b, PORT, ""), name = a.other || picks.join(" + "); let row = "";
    const seen = await walk(p, Object.assign({picks}, a), "account", async s => { if (s === "about") row = await aboutRow(p, "lifts"); });
    t(seen.join() === seq, name + ": only its own questions (" + seen.join(" > ") + ")");
    const sv = await signUp(p, st), n = sv ? lifts(sv) : -1;
    t(sv && sv.lifts === want && (want ? row.includes(want + " a week") && n > 0 : /None/.test(row) && n === 0), name + ": " + (want || "no") + " lifting days, on the screen and in the plan (" + row + "; " + n + " lifts planned)");
    if (picks[0] === "lose") t(sv.goal === "everyday" && sv.bodyGoal === "lose" && sv.raceDate == null, "Lose weight saves an everyday plan to lose weight, with no race");
    await ctx.close();
  }
  { // HYROX, but no strength days by their own choice
    const {ctx, p, st} = await visitor(b, PORT, ""); await walk(p, {picks: ["hyrox"]}, "about"); await pickAbout(p, "lifts", 0); await walk(p);
    const sv = await signUp(p, st); t(sv && sv.lifts === 0 && lifts(sv) === 0, "HYROX with None picked by hand: no strength day in the plan"); await ctx.close();
  }
  { // all 100 founding numbers taken: the offer is the same
    const {ctx, p} = await visitor(b, PORT, "", {left: 0}); const seen = await walk(p, {picks: ["run"], goal: "10k"});
    t(seen.includes("offer") && /free for life/i.test(await p.innerText(".ob-sheet")) && !/spot/i.test(await p.innerText(".ob-sheet")), "with no Founding spots left the offer still shows and nobody is told it's full (" + seen.join(" > ") + ")"); await ctx.close();
  }
  { // a signed-in member
    const {ctx, p} = await visitor(b, PORT, "", {token: true, profile: {name: "Mem", goal: "half", raceDate: new Date(Date.now() + 84 * 864e5).toISOString().slice(0, 10), weekly: 20, longest: 8, prDist: "none", lifts: 2, liftExp: "Some", days: [0, 2, 4, 6], longDay: 6, start: "2026-11-30", built: "2026-12-01", pv: 2}});
    t(await p.locator('[data-act="d1"], .obg').count() === 0, "a signed-in member never sees the sign-up questions"); await ctx.close();
  }
  { // a computer
    const {ctx, p} = await visitor(b, PORT, "", {viewport: {width: 1280, height: 800}}); await walk(p, {picks: ["run"], goal: "marathon"}, "about");
    t(!await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), "on a computer the questions fit, no sideways scroll"); await shot(p, "4-about-desktop"); await ctx.close();
  }
} catch(e){ t(false, "test crashed: " + (e && e.stack || e)); }
finally { await b.close(); srv.close(); }
console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
