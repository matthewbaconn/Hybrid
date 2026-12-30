// The simpler screens (Build 13, held as "simple"): Today, Progress, Log a workout, Plan, paces for a new runner and "I'm not running yet" at sign-up.
// Off: nothing changes. On: every action the old screens had can still be reached, a new runner sees no guessed pace, and the saved plan is the same
// to the letter. Made-up members, mocked API.   node tests/simple_screens.mjs     SHOTS=<dir> saves 2x pictures
process.env.ENGINE = process.env.ENGINE || "chromium"; process.env.SWEEP = "0";
import fs from "node:fs"; import {chromium} from "playwright";
const {openApp, member, pageChecks, TODAY} = await import("../tools/build11_audit_shots.mjs");
let bad = 0; const t = (c, m, x) => { console.log((c ? "ok   " : "FAIL ") + m + (c || x === undefined ? "" : " " + JSON.stringify(x))); if (!c) bad++; };
const SH = process.env.SHOTS; if (SH) fs.mkdirSync(SH, {recursive: true});
const add = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const b = await chromium.launch();
// every button a person can see in the open screen or sheet: "act:the thing it acts on"
const acts = p => p.evaluate(() => { const s = document.querySelector(".back:not(.out)") || document.querySelector("#app");
  return [...s.querySelectorAll("[data-act]")].filter(e => !e.closest(".pane.off") && e.getClientRects().length).map(e => e.dataset.act + (e.dataset.scr ? ":" + e.dataset.scr : "")); });
const txt = p => p.evaluate(() => [...document.querySelectorAll("#app *")].length ? (document.querySelector(".pane:not(.off)") || document.querySelector("#app")).innerText : "");
const NEW = {goal: "5k", raceDate: null, goalSec: null, weekly: 0, longest: null, prDist: "none", prSec: null, paceUnknown: true, days: [1, 3, 5], longDay: 5, lifts: 0, noLift: true, liftDays: [], pv: 4, rwFit: 1, peak: null, start: "2026-12-14", built: "2026-12-14"};
const WHO = {
  runner: {me: () => member()},
  newrunner: {me: () => { const m = member({profile: {...NEW}}); m.activities = []; m.done = []; m.garmin = {available: true, connected: false}; m.strava = {available: true, connected: false}; m.health = []; m.devices = []; return m; }},
  hyrox: {me: () => member({profile: {goal: "hyrox", raceDate: add(TODAY, 66)}})},
  cyclist: {me: () => member({profile: {goal: "bike", raceDate: null, goalSec: null}})}
};
async function walk(who, on, o = {}){
  const me = WHO[who].me(); me.features = {...me.features, simple: on, source: true, rough: true, ask: true};
  const {ctx, p, errs} = await openApp(b, {theme: "light", me, dsf: SH ? 2 : 1, ...o}), E = x => p.evaluate(x => __t.ev(x), x), R = {A: {}, T: {}, bad: []};
  const see = async k => { R.A[k] = await acts(p); R.T[k] = await txt(p); const c = (await p.evaluate(pageChecks, undefined).catch(() => [])).filter(x => ["sideways", "offscreen", "clipped", "sheetcut"].includes(x.k)); if (c.length) R.bad.push([k, c.slice(0, 2)]);
    if (SH) await p.screenshot({path: SH + "/" + who + "-" + (on ? "new" : "old") + "-" + k + ".png", fullPage: true}); };
  const go = async s => { await E('go("' + s + '")'); await p.waitForTimeout(450); }, tab = async x => { await E('setTab("' + x + '")'); await p.waitForTimeout(450); };
  R.plan = await E("JSON.stringify(plan)");
  await tab("today"); await see("today");
  if (on){ for (const v of ["change", "log"]){ if (!await p.$('[data-act=tdopen][data-v=' + v + ']')) continue; await E('openTd("' + v + '")'); await p.waitForTimeout(400); await see("sheet-" + v); await p.evaluate(() => __t.close()); await p.waitForTimeout(400); }
    if (R.A.today.includes("go:foryou")){ await go("foryou"); await see("foryou"); } }
  await tab("training"); await see("progress"); for (const s of on ? ["t-races", "t-records", "t-strength", "p-load", "t-easy", "t-body", "t-setup"] : []) if (R.A.progress.includes("go:" + s)){ await go(s); await see(s); await tab("training"); }
  await tab("plan"); await see("plan"); if (on){ await go("tools"); await see("tools"); }
  await tab("today"); await go("workouts"); await E('aw = {open: true, err: "", busy: false}, render()'); await p.waitForTimeout(400); await see("log");
  R.ids = await p.evaluate(() => [...document.querySelectorAll(".aform input,.aform select")].map(e => e.id).filter(Boolean).sort());
  R.after = await E("JSON.stringify(plan)"); R.errs = errs; R.prof = JSON.stringify(me.profile); R.close = () => ctx.close(); R.p = p; R.E = E; return R;
}
for (const who of (process.env.WHO || Object.keys(WHO).join()).split(",")){
  const O = await walk(who, false), N = await walk(who, true);
  t(!O.errs.length && !N.errs.length, who + ": no page errors", O.errs.concat(N.errs).slice(0, 3));
  t(!N.bad.length, who + ": nothing cut off", N.bad.slice(0, 3));
  t(O.plan === N.plan && N.plan === N.after && N.prof === O.prof, who + ": the plan is the same to the letter, and nothing is saved to it");
  t(!O.A.today.includes("tdopen") && !/More detail/.test(O.T.progress) && !O.A.plan.includes("go:tools"), who + ": off, the old screens stay");
  t(N.A.today.includes("go:foryou") && /Change today|Rough night/.test(N.T.today) && /More detail/.test(N.T.progress), who + ": on, the new screens show");
  const all = new Set(Object.entries(N.A).flatMap(([, a]) => a)), lost = [...new Set(Object.values(O.A).flat())].filter(a => !all.has(a) && a !== "go:p-fit");   // Fitness and form moved into the Training load page
  if (O.A.progress.includes("go:p-fit")) t(/Fatigue/.test(N.T["p-load"] || "") && /Form = fitness minus fatigue/.test(N.T["p-load"]), who + ": fitness, fatigue and form are on the Training load page");
  t(!lost.length, who + ": every old button can still be reached", lost);
  t(JSON.stringify(O.ids) === JSON.stringify(N.ids) && N.ids.length > 6, who + ": Log a workout keeps every box", [O.ids, N.ids]);
  const cards = await N.E('setTab("today"),1') && (await N.p.waitForTimeout(400), await N.p.evaluate(() => [...document.querySelectorAll(".tdy.sx .dcol > .ds")].filter(e => e.offsetHeight).length)); t(cards <= 4, who + ": Today is rings, workout, at most one card and the list", cards);
  if (who === "newrunner"){ const all = Object.values(N.T).join("\n"), pace = all.match(/\b\d{1,2}:\d\d(?:–\d{1,2}:\d\d)?\/mi/g); t(!pace, "a new runner sees no guessed pace anywhere", pace); t(/slow enough to talk/.test(all) && /[Ww]alk breaks are fine/.test(all), "and is told how it should feel"); }
  if (who === "runner") t(/\d:\d\d\/mi|\d:\d\d–/.test(Object.values(N.T).join("\n")), "a runner with real runs keeps their paces");
  if (who === "hyrox") t(N.A.plan.join() !== O.A.plan.join() && /HYROX calculator/.test(N.T.plan) && !/HYROX calculator/.test(N.T.tools), "a HYROX athlete keeps the calculator on Plan");
  await O.close(); await N.close();
}
{ // smallest phone with larger text, dark
  const N = await walk("runner", true, {theme: "dark", w: 375, h: 667}); t(!N.bad.length && !N.errs.length, "smallest phone: nothing cut off", N.bad.slice(0, 3)); await N.close(); }
{ // sign-up: "I'm not running yet" gives exactly what the wheel's 0 gives
  const wheel = {}; for (const on of [false, true]){
    const {ctx, p, errs} = await openApp(b, {theme: "dark", me: member({noPlan: true}), out: true, dsf: 1}), E = x => p.evaluate(x => __t.ev(x), x);
    const press = x => p.evaluate(x => { const e = [...document.querySelectorAll(x)].find(e => e.getClientRects().length && !e.disabled); if (e) e.click(); }, x);
    await press('#app [data-act="d1"]'); await p.waitForTimeout(500); await press('#app [data-act="gpick"]'); await p.waitForTimeout(200); await E('obSimple = ' + on + '; guidedSetScr(setup, "miles"); render()'); await p.waitForTimeout(500); const k = await E("obCtx().scr");
    t(k === "miles", "sign-up reaches the miles step (" + (on ? "on" : "off") + ")", k); const row = await p.$('[data-act="gnorun"]'); t(!!row === on, on ? "the button is there" : "off: no new button");
    if (SH) await p.screenshot({path: SH + "/signup-" + (on ? "new" : "old") + ".png"});
    if (on){ await row.click(); await p.waitForTimeout(600); const d = await E("({s: obCtx().scr, w: obCtx().d1.weekly, l: obCtx().d1.longest})"); t(d.s !== "miles" && d.w === 0 && d.l === null, "one tap answers 0 and moves on", d); }
    t(!errs.length, "sign-up: no page errors", errs.slice(0, 2)); await ctx.close(); } }
await b.close(); console.log(bad ? bad + " failed" : "all ok"); process.exit(bad ? 1 : 0);
