// The Dec 21, 2026 Build 11 additions on the phone: first-week card, training time + Day 1 reminder in setup, "How are you
// feeling?", the optional warm-up, and the Recovery night count. Made-up member, mocked API (tools/build11_audit_shots.mjs).
//   node tests/build11_extras.mjs            SHOTS=<dir> also saves 2x pictures, dark and light
process.env.ENGINE = process.env.ENGINE || "chromium"; process.env.SWEEP = "0";
import fs from "node:fs"; import { chromium } from "playwright";
const { openApp, member, pageChecks, TODAY } = await import("../tools/build11_audit_shots.mjs");
let bad = 0; const t = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) bad++; };
const SH = process.env.SHOTS; if (SH) fs.mkdirSync(SH, {recursive: true});
const add = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const b = await chromium.launch(), themes = (process.env.THEMES || "dark,light").split(",");
const newbie = (o = {}) => { const m = member({profile: {start: "2026-12-14", built: TODAY, pv: 4, days: [0, 1, 2, 3, 5, 6], lifts: 1, liftDays: [1]}});
  Object.assign(m, {activities: [], done: [], food: [], weights: [], health: [], checkins: [], strava: {available: true, connected: false}, garmin: {available: true, connected: false}, notes: []}, o);
  m.user.created = TODAY + "T13:00:00Z"; m.settings.onb = {done: TODAY, ...(o.onb || {})}; return m; };
const txt = (p, s) => p.$eval(s, e => e.innerText).catch(() => null);
const shot = async (p, n, th) => { if (SH){ await p.evaluate(() => { const x = document.querySelector("#toast,.toast"); if (x) x.style.visibility = "hidden"; }); await p.screenshot({path: SH + "/" + n + "-" + th + ".png"}); } };
const clean = async (p, n, scope) => { const r = (await p.evaluate(pageChecks, scope)).filter(x => ["sideways", "offscreen", "clipped", "sheetcut"].includes(x.k) || (x.k === "words" && /code value|repeated|raw/.test(x.m))); t(!r.length, n + ": nothing cut off" + (r.length ? " " + JSON.stringify(r.slice(0, 3)) : "")); };
const tap = async (p, s, w = 450) => { await p.click(s); await p.waitForTimeout(w); };

for (const th of themes){
  const dsf = SH ? 2 : 1, open = me => openApp(b, {theme: th, native: false, me, dsf});
  // 1. first-week card
  { const me = newbie(), {ctx, p, errs} = await open(me), at = s => p.evaluate(x => { const e = document.querySelector(x); e.scrollIntoView({block: "center"}); }, s);
    t(/0 of 3 done/.test(await txt(p, ".t6week")) && /Log one meal/.test(await txt(p, ".t6week")), th + " first week: starts at 0 of 3 with the meal");
    t(!!(await p.$(".t6first .t6inl")), th + " first week: the watch link stays in the Day 1 text while the card is on the meal");
    await clean(p, th + " first week"); await at(".t6week"); await shot(p, "first-week-meal", th);
    await tap(p, '[data-act="fwmeal"]', 700); t(!!(await p.$(".sheet.fadd")), th + " first week: the meal step opens Add food");
    await p.evaluate(() => { __t.close(); __t.ev('food[TODAY] = [{id: "x", date: TODAY, meal: "Lunch", name: "Rice bowl", cal: 600, protein: 40, carbs: 70, fat: 15}]; setTab("today")'); }); await p.waitForTimeout(700);
    t(/1 of 3 done/.test(await txt(p, ".t6week")) && /Garmin or Apple Watch/.test(await txt(p, ".t6week")), th + " first week: then the watch, 1 of 3");
    await at(".t6week"); await clean(p, th + " watch step"); await shot(p, "first-week-watch", th);
    await tap(p, '[data-act="fwnowatch"]'); t(/2 of 3 done/.test(await txt(p, ".t6week")) && /first workout/i.test(await txt(p, ".t6week")), th + " first week: no watch counts, then the first workout");
    await p.evaluate(() => __t.ev('done[TODAY + "-0"] = 1; render()')); t(!(await p.$(".t6week")), th + " first week: gone when all three are done");
    t(!errs.length, th + " first week: no page errors " + errs.slice(0, 2).join(" | ")); await ctx.close(); }
  { const me = newbie(); me.user.created = add(TODAY, -8) + "T13:00:00Z"; const {ctx, p} = await open(me); t(!(await p.$(".t6week")), th + ": gone after 7 days"); await ctx.close(); }
  // 2. setup: training time and reminder
  { const me = newbie(); me.settings.onb = {s: "start", v: "auto"}; const puts = [];
    const {ctx, p, errs} = await openApp(b, {theme: th, me, dsf, keepSheet: true}); p.on("request", r => { if (r.method() === "PUT" && /settings/.test(r.url())) puts.push(JSON.parse(r.postData())); });
    await p.evaluate(() => { __t.ev('pushState = {on: true, checked: true}; onb || onbOpen(2, "auto"); if (onb.i !== 2) onbGo(2); else onbPaint(null)'); }); await p.waitForTimeout(700);
    t(/When do you start/.test(await txt(p, "#onb .onb-p:not(.gone) .onb-h")) && /What time do you usually train/.test(await txt(p, "#onb-time")), th + " setup: the start screen asks the training time");
    await tap(p, '#onb-time [data-v="18:00"]'); t(await p.$eval("#onb-t", e => e.value) === "18:00" && /Today at 5:30 PM, before Day 1/.test(await txt(p, "#onb-time")), th + " setup: Evening is 6:00 PM, reminder at 5:30");
    await clean(p, th + " setup", "#onb"); await shot(p, "setup-time", th);
    await p.fill("#onb-t", "06:15"); await p.dispatchEvent("#onb-t", "change"); await p.waitForTimeout(200);
    t(await p.$eval('#onb-time [data-v="07:00"]', e => e.getAttribute("aria-pressed")) === "true" && /passed/.test(await txt(p, "#onb-time")), th + " setup: a typed time picks its part of the day; a time already gone today says so");
    await tap(p, '#onb-time [data-v="18:00"]'); await tap(p, '[data-act="onbstartgo"]', 900);
    t(puts.length === 1 && puts[0].run_time === "18:00" && puts[0].n_day1 === true, th + " setup: Continue saves the time and the reminder " + JSON.stringify(puts));
    t(/Reminder is on/.test(await txt(p, "#onb .onb-p:not(.gone)")) && /Today at 6:00 PM/.test(await txt(p, "#onb .onb-card .when")) && /Add my plan to my calendar/.test(await txt(p, "#onb .onb-p:not(.gone)")), th + " setup: the last screen shows the time, the reminder and the calendar");
    await clean(p, th + " setup end", "#onb"); await shot(p, "setup-ready", th); t(!errs.length, th + " setup: no page errors " + errs.slice(0, 2).join(" | ")); await ctx.close(); }
  // 3. it hurts, 4. warm-up, 5. nights
  { const me = member({profile: {pv: 4, days: [0, 1, 2, 3, 5, 6], liftDays: [1, 4]}}), {ctx, p, errs} = await open(me), P = () => me.profile;
    await p.evaluate(() => document.querySelector('[data-act="feelopen"]').scrollIntoView({block: "center"})); await tap(p, '[data-act="feelopen"]', 700);
    t((await p.$$(".fls [data-act=hurtpick]")).length === 5 && /doctor or physical therapist/.test(await txt(p, ".fls")), th + " hurt: five choices and see a professional");
    await clean(p, th + " hurt sheet", ".sheet.fls"); await shot(p, "hurt-sheet", th);
    await tap(p, '.fls [data-v="run"]', 900); t(P().hurt && P().hurt.length === 1 && P().hurt[0].kind === "run" && P().hurt[0].from === TODAY && P().hurt[0].to === add(TODAY, 6), th + " hurt: runs pause 7 days, saved " + JSON.stringify(P().hurt));
    t(/Runs are paused/.test(await txt(p, ".t6ht")) && /Back Thursday, Dec 24/.test(await txt(p, ".t6ht")), th + " hurt: Today says so and when it ends"); await clean(p, th + " paused"); await p.waitForTimeout(300); await shot(p, "hurt-today", th);
    const run = await p.evaluate(() => __t.ev('plan.weeks.flatMap(w => w.days).filter(d => d.date >= TODAY && d.date <= addDays(TODAY, 6)).flatMap(d => d.sessions).map(s => [s.type, !!s.skipped])')); t(run.some(x => x[1]) && run.every(x => ["easy", "long", "workout"].includes(x[0]) ? x[1] : true), th + " hurt: every run that week is paused");
    await tap(p, '.t6ht [data-act="feelopen"]', 700); await tap(p, '.fls [data-v="sore"]', 900); t(P().hurt.length === 1 && P().hurt[0].kind === "sore", th + " hurt: changing it replaces it"); await shot(p, "hurt-sore", th);
    await tap(p, '.t6ht [data-act="hurtend"]', 900); t(!P().hurt && !(await p.$(".t6ht")), th + " hurt: I'm back the same day puts the plan back");
    await p.evaluate(() => __t.ev('openFeel()')); await tap(p, '.fls [data-v="lift"]', 900); await p.evaluate(() => __t.ev('openFeel()')); await tap(p, '.fls [data-v="off"]', 900);
    t(!P().hurt && P().pauses && P().pauses[0].open && P().pauses[0].why === "injured", th + " hurt: I can't train is time off, and takes over"); await p.evaluate(() => __t.ev('endPause()')); await p.waitForTimeout(500);
    await p.evaluate(() => __t.ev('openFeel()')); await tap(p, '.fls [data-v="away"]', 700); t(!!(await p.$(".sheet.pzs")), th + " hurt: sick or away opens the time-off sheet"); await p.evaluate(() => __t.close()); await p.waitForTimeout(400);
    // warm-up
    t(!!(await p.$(".t6wu")), th + " warm-up: the row is on today's session"); await p.evaluate(() => document.querySelector(".t6wu").scrollIntoView({block: "center"})); await p.waitForTimeout(3500); await shot(p, "warmup-row", th);
    await tap(p, ".t6wu", 700); t((await p.$$(".fls li")).length === 5, th + " warm-up: five moves"); await clean(p, th + " warm-up sheet", ".sheet.fls"); await shot(p, "warmup-sheet", th);
    await tap(p, '[data-act="wustart"]', 500); t(!!(await p.$("#gtimer")) && /5 seconds/.test(await txt(p, "#gtimer")), th + " warm-up: the timer opens"); await tap(p, '[data-gt="skip"]'); await tap(p, '[data-gt="skip"]');
    t(/Leg swings|Arm circles/.test(await txt(p, "#gtimer")) && /Switch/.test(await txt(p, "#gtimer")) && /0:40/.test(await txt(p, "#gtimer")), th + " warm-up: each move has its time and how to do it"); await clean(p, th + " warm-up timer", "#gtimer"); await shot(p, "warmup-timer", th);
    for (let i = 0; i < 4; i++) await tap(p, '[data-gt="skip"]', 200);
    t(/You're warm/.test(await txt(p, "#gtimer")) && !(await p.$('[data-gt="save"]')), th + " warm-up: ends without logging anything"); await shot(p, "warmup-done", th);
    await tap(p, '[data-gt="warmgo"]', 700); t(!(await p.$("#gtimer.x")) && !/You're warm/.test(await txt(p, "body")), th + " warm-up: then the session"); await ctx.close();
    t(!errs.length, th + " hurt and warm-up: no page errors " + errs.slice(0, 2).join(" | ")); }
  { const {ctx, p} = await open(member()); await p.evaluate(() => [...document.querySelectorAll('#tabbar button')].find(x => /Progress/.test(x.innerText)).click()); await p.waitForTimeout(700); if (!(await p.$(".pa-nts"))){ const s = await p.$('[data-act="paseg"][data-tab2="recovery"]'); if (s){ await s.click(); await p.waitForTimeout(700); } }
    t(/Your normal: 10 of 14 nights so far/.test(await txt(p, ".pa-nts")), th + " recovery: 10 of 14 nights"); await clean(p, th + " recovery"); await shot(p, "recovery", th);
    await p.evaluate(() => __t.ev('dev[addDays(TODAY, -20)] = {sleep_h: 7}; render()')); t(!(await p.$(".pa-nts")), th + " recovery: gone once the watch has 2 weeks behind it"); await ctx.close(); }
}
await b.close(); console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
