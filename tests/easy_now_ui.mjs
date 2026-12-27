// "Make this week easy" on the phone (Dec 23, 2026): the row on Plan and in How are you feeling?, one tap, Today, Undo, I'm back, and why it's
// off before a race. Made-up member, mocked API.   node tests/easy_now_ui.mjs     SHOTS=<dir> saves 2x pictures
process.env.ENGINE = process.env.ENGINE || "chromium"; process.env.SWEEP = "0";
import fs from "node:fs"; import { chromium } from "playwright";
const { openApp, member, pageChecks, TODAY } = await import("../tools/build11_audit_shots.mjs");
let bad = 0; const t = (c, m, x) => { console.log((c ? "ok   " : "FAIL ") + m + (c || x === undefined ? "" : " " + JSON.stringify(x))); if (!c) bad++; };
const SH = process.env.SHOTS; if (SH) fs.mkdirSync(SH, {recursive: true});
const add = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const b = await chromium.launch(), txt = (p, s) => p.$eval(s, e => e.innerText).catch(() => null), tap = async (p, s, w = 700) => { await p.click(s); await p.waitForTimeout(w); };
const PROF = {name: "Sam", goal: "marathon", goalSec: 11700, raceDate: add(TODAY, 75), weekly: 40, longest: 16, prDist: "half", prSec: 5400, days: [0, 1, 3, 5, 6], shortDays: [], longDay: 6, lifts: 2, liftDays: [1, 4], pv: 4, rwFit: 1, start: "2026-11-23", built: "2026-11-23"};
for (const [w, h, sz] of [[375, 667, "smallest"], [440, 956, "largest"]]) for (const th of ["light", "dark"]){
  const tag = sz + " " + th, me = member({profile: PROF}); me.done = [];
  me.activities = [...Array(24)].map((_, k) => ({id: 900 + k, date: add(TODAY, -1 - k), type: "run", name: "Run", mi: [16, 0, 6, 6, 0, 6, 6][(new Date(add(TODAY, -1 - k) + "T12:00:00Z").getUTCDay())], source: "manual"})).filter(a => a.mi).map(a => ({...a, minutes: a.mi * 9, avg_pace: 540})); const {ctx, p, errs} = await openApp(b, {theme: th, native: true, me, dsf: SH ? 2 : 1}); await p.setViewportSize({width: w, height: h}); await p.waitForTimeout(300);
  const E = x => p.evaluate(x => __t.ev(x), x), P = () => me.profile, before = await E("JSON.stringify(plan.weeks)"), size = JSON.parse(await E("JSON.stringify(plan.weeks.flatMap(w => w.days).flatMap(d => d.sessions).filter(s => s.mi > 0).map(s => [s.o, s.mi]))"));
  const shot = async n => { if (!SH) return; await p.evaluate(() => { const x = document.querySelector("#toast,.toast"); if (x) x.style.visibility = "hidden"; }); await p.waitForTimeout(250); await p.screenshot({path: SH + "/easy-week-" + n + "-" + sz + "-" + th + ".png"}); };
  const clean = async (n, sc) => { const r = (await p.evaluate(pageChecks, sc)).filter(x => ["sideways", "offscreen", "clipped", "sheetcut"].includes(x.k)); t(!r.length, tag + " " + n + ": nothing cut off", r.slice(0, 3)); };
  const mid = s => p.evaluate(s => { const e = [...document.querySelectorAll(s)].find(x => !x.closest(".pane.off")); e.scrollIntoView({block: "center"}); }, s);
  await E("openFeel()"); await p.waitForTimeout(700); t((await p.$$(".fls [data-act=hurtpick]")).length === 6 && /Make this week easy\s*3 easy runs of up to [\d.]+ mi over the next 7 days/.test(await txt(p, ".fls")), tag + ": the row says what it does", await txt(p, ".fls"));
  await clean("sheet", ".sheet.fls"); await shot("choice"); await tap(p, '.fls [data-v="easy"]', 900);
  const H = P().hurt; t(H && H.length === 1 && H[0].kind === "easy" && H[0].keep.length === 3 && H[0].from >= TODAY, tag + ": saved", H);
  t(/Your easy week/.test(await txt(p, ".t6ht")) && /The full plan is back/.test(await txt(p, ".t6ht")), tag + ": Today says so", await txt(p, ".t6ht")); t(/next 7 days are easy/.test(await txt(p, ".toast")), tag + ": and the message has Undo", await txt(p, ".toast"));
  const live = await E('plan.weeks.flatMap(w => w.days).filter(d => d.date >= plan.profile.hurt[0].from && d.date <= plan.profile.hurt[0].to).flatMap(d => d.sessions).filter(s => !s.skipped)'), runs = live.filter(s => s.mi > 0);
  t(runs.length === 3 && runs.every(s => s.type === "easy" && s.mi <= 5 && s.mi <= size.find(z => z[0] === s.o)[1]) && live.every(s => s.type !== "workout"), tag + ": three easy runs, nothing hard", runs.map(s => s.title));
  await clean("Today"); await p.evaluate(() => window.scrollTo(0, 0)); await shot("today"); await mid(".t6ht"); await shot("today-card");
  await tap(p, ".toast-undo", 900).catch(() => 0); if (!SH) t(!P().hurt && await E("JSON.stringify(plan.weeks)") === before, tag + ": Undo puts the plan back exactly", P().hurt); else await E('endHurt()');
  await E('setTab("plan")'); await p.waitForTimeout(700); const R = '#plan-tools [data-act="hurtpick"]'; await mid(R); await clean("Plan"); await shot("plan-row"); await tap(p, R, 1000);
  t(P().hurt && P().hurt[0].kind === "easy", tag + ": one tap on Plan does it too"); await p.waitForTimeout(300); await E("wkSel = Math.max(0, weekOf(plan.profile.hurt[0].to)); render(); window.scrollTo(0, 0)"); await p.waitForTimeout(400);
  const days = await p.$$eval("#app .pv6-day", x => x.filter(e => !e.closest(".pane.off")).map(e => e.innerText.replace(/\s+/g, " "))); t(days.length === 7 && !days.some(x => /Skipped/.test(x)), tag + ": left out runs read as Rest", days); await clean("Plan week"); await shot("plan");
  { const wk = await txt(p, ".pv6-wk"); t(!/Big jump/.test(wk), tag + ": the week after an easy one isn't called a big jump", wk); }
  t(/Your easy week is on/.test(await txt(p, "#plan-tools")), tag + ": and the row says it's on");
  const rest = await E('(plan.weeks.flatMap(w => w.days).find(d => d.date > TODAY && d.sessions.some(s => s.ezOff)) || {}).date'); await E('pdsOpen && pdsOpen("' + rest + '")').catch(() => 0); await p.waitForTimeout(500); const ds = await txt(p, ".sheet"); t(!ds || /Left out of your easy week/.test(ds) && !/Put it back/.test(ds), tag + ": the day itself says why", ds); await p.evaluate(() => __t.close()); await p.waitForTimeout(400);
  await E("endHurt()"); await p.waitForTimeout(700); t(!P().hurt && await E("JSON.stringify(plan.weeks)") === before, tag + ": back to normal the same day puts everything back"); t(!errs.length, tag + ": no page errors", errs.slice(0, 2)); await ctx.close(); }
{ const me = member({profile: {...PROF, raceDate: add(TODAY, 9)}}), {ctx, p} = await openApp(b, {theme: "light", native: false, me, dsf: 1}), E = x => p.evaluate(x => __t.ev(x), x);
  await E("openFeel()"); await p.waitForTimeout(600); t(await p.$eval('.fls [data-v="easy"]', e => e.disabled) && /already easing off for your race/.test(await txt(p, ".fls")), "before a race: off, and it says why"); await p.evaluate(() => __t.close()); await p.waitForTimeout(400); await E('setTab("plan")'); await p.waitForTimeout(500); t(!(await p.$('#plan-tools [data-act="hurtpick"]')), "and no row on Plan"); await ctx.close(); }
await b.close(); console.log(bad ? bad + " failed" : "all ok"); process.exit(bad ? 1 : 0);
