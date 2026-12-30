// Hide food and fuel (Dec 30, 2026; a member's ask). Made-up members, mocked API. With the switch off:
//   1. no Food tab, and no word about food on any screen, sheet or day, for a runner, a triathlete, HYROX, strength and a new runner
//   2. nothing is deleted: turning it back on brings back the tab, the numbers and the food that was logged
//   3. the plan is the same plan, and while the feature is held the setting does nothing and the switch isn't there
// Run: node tests/hide_food.mjs    THEME=light  WHO=runner  SHOTS=<folder> (pictures, light and dark)
process.env.ENGINE = process.env.ENGINE || "chromium"; process.env.SWEEP = "0";
import fs from "node:fs";
import {chromium} from "playwright";
import {BUILD13} from "../api/build13.mjs";
const {openApp, member, pageChecks, TODAY, srv} = await import("../tools/build11_audit_shots.mjs");
const THEME = process.env.THEME || "dark", SHOTS = process.env.SHOTS || "";
let bad = 0; const t = (ok, name, x) => { if (!ok) bad++; console.log((ok ? "ok   " : "FAIL ") + name + (ok || !x ? "" : "\n     " + x)); };
const add = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const F13 = Object.fromEntries(BUILD13.map(k => [k, true]));
const base = (o = {}, show) => { const m = member(o); m.features = {ask: true, rename: true, liftdays: true, rough: true, ready2: true, friends: true, ...F13};
  m.settings = {...m.settings, tips: ["today", "plan", "food", "training", "activities"], ...(show === undefined ? {} : {show_food: show})};
  // written before the switch: the coach's words about food are left out when they are shown
  m.notes = [{date: TODAY, kind: "morning", headline: "Easy day", lines: ["You slept well.", "Easy run today.", "Aim for 2,400 calories and plenty of protein."]}];
  m.reviews = {a1: {headline: "On target", numbers: "3.1 mi", meaning: "Right in the range. Have a snack with protein soon.", next: "Easy day tomorrow. Eat a good dinner.", verdict: "ok", title: "Easy run"}}; return m; };
const tri = {raceDate: add(TODAY, 90), goalSec: null, swimLevel: "ok", hours: 7, days: [0, 1, 3, 4, 5, 6], lifts: 1, liftDays: [2], prDist: "none", prSec: null, pv: 4, rwFit: 1, peak: null};
const WHO = {
  runner: () => base({profile: {pv: 4, rwFit: 1}}, false),
  triathlete: () => base({profile: {goal: "tri_olympic", ...tri}}, false),
  hyrox: () => base({profile: {goal: "hyrox", raceDate: add(TODAY, 66), goalSec: null, pv: 4, rwFit: 1}}, false),
  raceweek: () => base({profile: {raceDate: add(TODAY, 3), pv: 4, rwFit: 1}}, false),
  everyday: () => base({profile: {goal: "everyday", raceDate: null, goalSec: null, daily: "some", hours: 4, pv: 4, rwFit: 1}}, false),
  newrunner: () => { const m = base({profile: {goal: "5k", raceDate: null, goalSec: null, weekly: 0, longest: null, prDist: "none", prSec: null, paceUnknown: true, days: [1, 3, 5], longDay: 5, lifts: 0, noLift: true, liftDays: [], pv: 4, rwFit: 1, peak: null, start: "2026-12-14", built: "2026-12-14"}}, false);
    return Object.assign(m, {activities: [], done: [], health: [], devices: [], food: [], weights: [], garmin: {available: true, connected: false}, strava: {available: true, connected: false}}); }
};
/* the pages to read about how Mileset works, the terms, the answers and what Pro includes are the same for everyone, and so is the switch itself */
const READING = new Set(["set-help", "set-health-info", "set-sources", "set-terms", "set-about", "set-report", "set-reports", "set-account", "pro", "prorecap", "upgrade", "plans", "set-pro", "faq"]);
const WORDS = /\b(eat|eats|eating|eaten|food|foods|fuel\w*|refuel\w*|carbs?|protein|meals?|snacks?|gels?|breakfast|lunch|dinner|nutrition|calories?)\b/i;
// kept on purpose: the switch, calories burned in a workout, and what clubs can never see
const OKLINE = /^calories$|heart rate, calories$|^clubs are by invite|show food and fuel|turn this off to hide|calories burned|active calories|calories? (?:from|in) (?:your|this) workout/i;
const lines = p => p.evaluate(() => { const r = document.querySelector(".back:not(.out)") || document.querySelector("#onb:not([hidden])") || document.querySelector("#app"), bar = document.querySelector("#tabbar");
  const txt = [r.innerText, bar.getClientRects().length ? bar.innerText : ""]; r.querySelectorAll("[aria-label],[placeholder]").forEach(e => { if (e.getClientRects().length && !e.closest(".pane.off")) txt.push(e.getAttribute("aria-label") || e.getAttribute("placeholder")); });
  return txt.join("\n").split("\n").map(x => x.trim()).filter(Boolean); });
const b = await chromium.launch();
const go = (p, s) => p.evaluate(s => { document.querySelectorAll(".back").forEach(x => x.remove()); __t.ev("setup = null, actSel = null, onb = null"); const o = document.getElementById("onb"); if (o) o.remove();
  __t.scr = null; if (s.startsWith("tab:")) __t.setTab(s.slice(4)); else { __t.scr = s; __t.render(); } scrollTo(0, 0); }, s).then(() => p.waitForTimeout(230));
const tabs = p => p.evaluate(() => [...document.querySelectorAll("#tabbar [data-tab]")].filter(e => e.getClientRects().length).map(e => e.dataset.tab).join());
try {
  await Promise.all((process.env.WHO || Object.keys(WHO).join()).split(",").filter(x => WHO[x]).map(async who => {
    const {ctx, p, errs} = await openApp(b, {theme: THEME, native: true, me: WHO[who](), dsf: 1}), found = new Map();
    const read = async where => { for (const l of await lines(p)) if (WORDS.test(l) && !OKLINE.test(l) && !found.has(l)) found.set(l, where); };
    t(await tabs(p) === "plan,today,training,activities", who + ": four tabs, no Food", await tabs(p));
    const scrs = await p.evaluate(() => ["today", "plan", "training", "activities"].map(x => "tab:" + x).concat(Object.keys(__t.SCR_T))); let wide = "";
    for (const s of scrs){ if (READING.has(s)) continue; await go(p, s).catch(e => errs.push(s + ": " + e.message.slice(0, 120))); await read(s);
      if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) wide = s;
      const acts = await p.evaluate(() => [...new Set([...document.querySelectorAll("#app [data-act]")].filter(e => e.getClientRects().length && !e.closest(".pane.off")).map(e => e.dataset.act))]);
      if (s.startsWith("tab:")) for (const a of acts){ if (/^(doc|src\w*)$|logout|delete|delacct|connect|share|photo|barcode|hk|push|done|skip|move|undo|export|install/i.test(a)) continue;   // open every sheet a main screen can open
        await go(p, s); await p.evaluate(a => { const e = [...document.querySelectorAll('#app [data-act="' + a + '"]')].find(e => e.getClientRects().length && !e.closest(".pane.off")); if (e) e.click(); }, a).catch(() => {}); await p.waitForTimeout(260); await read(s + " > " + a); } }
    // every day of the plan, opened
    const n = await p.evaluate(() => __t.ev("plan").weeks.reduce((k, w) => k + w.days.length, 0));
    const texts = await p.evaluate(() => { const out = [], P = __t.ev("plan"); for (const w of P.weeks) for (const d of w.days) for (const s of d.sessions){ const x = document.createElement("div"); try { x.innerHTML = __t.ev("sessHtml")(s, d.date + "-0", true); } catch(e){ out.push("error " + e.message); } out.push(...x.textContent.split(/(?<=[.!?])\s+/)); } return [...new Set(out)]; });
    const hit = texts.filter(x => WORDS.test(x) || /^error/.test(x)); t(!hit.length, who + ": all " + n + " plan days read without food", hit.slice(0, 5).join(" | ").slice(0, 600));
    t(!found.size, who + ": no food on " + scrs.length + " screens and their sheets", [...found].slice(0, 60).map(([l, w]) => "[" + w + "] " + l.slice(0, 130)).join("\n     "));
    t(!wide, who + ": nothing runs off the side", wide); t(!errs.length, who + ": no page errors", errs.slice(0, 3).join(" | "));
    await ctx.close();
  }));
  // the switch itself, and that nothing is lost
  { const me = base({profile: {pv: 4, rwFit: 1}}), {ctx, p, errs, reqs} = await openApp(b, {theme: THEME, me, dsf: 2}), puts = [];
    p.on("request", r => { if (r.method() === "PUT") puts.push(new URL(r.url()).pathname + " " + r.postData()); });
    const snap = () => p.evaluate(() => ({plan: JSON.stringify(__t.ev("plan").weeks), food: JSON.stringify(__t.ev("food")), cal: __t.ev("fuelFor(plan.profile, dayOf(TODAY), TODAY).cal")}));
    const shot = async n => { if (!SHOTS) return; fs.mkdirSync(SHOTS, {recursive: true}); await p.waitForTimeout(500); await p.evaluate(() => document.querySelectorAll(".toast").forEach(x => x.remove())); await p.screenshot({path: SHOTS + "/" + n + "-" + THEME + ".png"}); };
    const a = await snap(); t((await tabs(p)).includes("food"), "on by default: the Food tab is there"); await go(p, "tab:today"); await shot("1-today-on");
    await go(p, "set-profile"); t(await p.isChecked("#pf-food"), "Body and goals has the switch, on"); await p.locator("#pf-food").scrollIntoViewIfNeeded();
    await p.locator("label:has(#pf-food)").click(); await p.waitForTimeout(500);
    t(!(await tabs(p)).includes("food"), "off: the Food tab goes at once"); t(puts.length === 1 && puts[0] === '/api/settings {"show_food":false}', "it saves one setting and nothing else", puts.join(" | ")); await shot("2-switch-off");
    const c = await snap(); t(JSON.stringify(a) === JSON.stringify(c), "the plan, the food log and the targets are untouched");
    await go(p, "tab:today"); await shot("3-today-off"); await go(p, "tab:food"); t(await p.evaluate(() => __t.tab) === "today", "an old link to Food opens Today");
    await go(p, "fuel"); t(await p.evaluate(() => __t.scr) === null, "a food screen can't be left open"); await p.evaluate(() => __t.ev("openFoodAdd()")); t(!await p.locator(".back").count(), "the add food sheet stays shut");
    await go(p, "tab:plan"); await shot("4-plan-off"); await go(p, "set-profile"); await p.locator("label:has(#pf-food)").click(); await p.waitForTimeout(500);
    t((await tabs(p)) === "plan,food,today,training,activities", "on again: the Food tab is back in its place", await tabs(p)); t(JSON.stringify(await snap()) === JSON.stringify(a), "and the logged food is all there"); t(!errs.length, "no page errors", errs.join(" | ")); await ctx.close(); }
  { const me = base({}, false); me.features.hidefood = false; const {ctx, p} = await openApp(b, {theme: THEME, me, dsf: 1}); await go(p, "set-profile");
    t((await tabs(p)).includes("food") && !await p.locator("#pf-food").count(), "while held: no switch, and Food stays"); await ctx.close(); }
} finally { await b.close(); srv.close(); }
console.log(bad ? "\n" + bad + " FAILED" : "\nAll passed"); process.exit(bad ? 1 : 0);
