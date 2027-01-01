// The week in review on Today (Dec 23, 2026, Build 13, features.weekreview). Made-up members, mocked API: one card in Today's one card spot
// from Sunday evening to Wednesday, a sheet with the whole review, gone after Got it; nothing when it's held, on other days, or with Sunday's
// workout still open. Fits 320 to 430 wide, dark and light, large text.
// Run: node tests/week_review_ui.mjs   (SHOTS=<dir> saves 393 pictures)
process.env.ENGINE = "chromium"; process.env.SWEEP = "0";
import fs from "node:fs"; import {chromium} from "playwright"; await import("../plan.js"); const HP = globalThis.HP;
const {openApp, member, pageChecks} = await import("../tools/build11_audit_shots.mjs");
let bad = 0, n = 0; const t = (c, m, x) => { n++; if (!c){ bad++; console.log("FAIL " + m + (x === undefined ? "" : " " + JSON.stringify(x))); } };
const SH = process.env.SHOTS; if (SH) fs.mkdirSync(SH, {recursive: true});
const T = "2026-12-21", MON = "2026-12-14", add = (d, k) => new Date(Date.parse(d + "T12:00:00Z") + k * 864e5).toISOString().slice(0, 10), AM = T + "T14:00:00Z";
const nights = h => Array.from({length: 14}, (_, i) => ({date: add(T, -i), sleep_h: h + (i % 3) * .2, rhr: 54, hrv: 60, steps: 8000, source: "garmin"}));
const eat = (p, k = 6) => Array.from({length: k}, (_, i) => ["Breakfast", "Dinner"].map((m, j) => ({id: "w" + i + j, date: add(MON, i), meal: m, name: m, cal: 900, protein: p / 2, carbs: 90, fat: 25}))).flat();
const WHO = {
  "woman 34, full week": {p: {sex: "f", age: 34, weight: 140}, keep: () => true, h: nights(7.3), food: eat(130), has: /Every workout done/, sheet: /What went well[\s\S]*long run done[\s\S]*Nothing to fix[\s\S]*This week[\s\S]*The big one is/},
  "man 22, missed the long run": {p: {sex: "m", age: 22}, more: 1, keep: x => x.s.type !== "long", h: nights(7), has: /\d of \d workouts done/, sheet: /The long run didn't happen/},
  "woman 51, short nights": {p: {sex: "f", age: 51, weight: 150}, keep: () => true, h: nights(5.6), has: /Every workout done/, sheet: /Sleep\. You averaged 5 h/},
  "man 68, quiet week": {p: {goal: "5k", goalSec: null, prSec: null, prDist: "none", paceUnknown: true, sex: "m", age: 68, weekly: 6, longest: 2, lifts: 0, noLift: true, liftDays: [], days: [1, 3, 5], longDay: 5}, more: 1, keep: () => false, h: [], has: /A quiet week/, sheet: /Pick one easy workout this week/, no: /didn't|missed|Nothing to fix/},
  "Sunday evening": {p: {}, keep: () => true, h: [], now: "2026-12-20T23:30:00Z", has: /Every workout done/, sheet: /Next week/},
  "Sunday, run still open": {p: {}, keep: x => x.d !== "2026-12-20", h: [], now: "2026-12-20T23:30:00Z", none: 1},
  Thursday: {p: {}, keep: () => true, h: [], now: "2026-12-24T14:00:00Z", none: 1}, held: {p: {}, keep: () => true, h: [], off: 1, none: 1}};
const meOf = W => { const m = member({profile: {start: "2026-11-23", built: "2026-11-23", ...W.p}}), pl = HP.buildPlan(m.profile), k = [];
  for (let d = "2026-11-23"; d <= T; d = add(d, 1)) (HP.dayOf(pl, d) || {sessions: []}).sessions.forEach((s, i) => { if (d < MON || W.keep({d, i, s}) && d < T) k.push(d + "-" + i); });
  Object.assign(m, {activities: [], done: k, health: W.h, food: W.food || [], checkins: [{date: (W.now || AM).slice(0, 10), sleep_h: 7, sleep_q: 4, soreness: 2, energy: 4, stress: 2}], weights: [{date: T, lb: m.profile.weight}], features: {ask: true, simple: true, weekreview: !W.off}}); return m; };
const b = await chromium.launch();
async function run(name, w, theme, big){
  const W = WHO[name], tag = name + " " + w + " " + theme + (big ? " large text" : ""), pic = SH && w === 393 && !big; if (big) process.env.ROOTFS = "26px"; else delete process.env.ROOTFS;
  const {ctx, p, errs} = await openApp(b, {theme, me: meOf(W), w, h: 852, dsf: pic ? 2 : 1, now: W.now || AM});
  const snap = k => pic ? p.screenshot({path: SH + "/" + name.replace(/[ ,]+/g, "-") + "-" + k + "-" + theme + ".png"}) : 0, fits = async k => { const c = (await p.evaluate(pageChecks, undefined).catch(() => [])).filter(x => ["sideways", "offscreen", "clipped", "sheetcut"].includes(x.k)); t(!c.length, tag + ": " + k + " fits", c.slice(0, 2)); };
  try {
    await p.evaluate(() => __t.setTab("today")); await p.waitForTimeout(500); const cards = await p.$$eval(".tdy.sx .dcol > .ds", e => e.filter(x => x.offsetHeight).length), txt = await p.evaluate(() => (document.querySelector(".wrc") || {}).innerText || "");
    let got = txt;
    if (W.more){ t(!txt && /Not checked off|Pick up from here/i.test(await p.evaluate(() => document.querySelector(".tdy").innerText)), tag + ": the missed workout asks first", txt); await snap("today"); await p.click('[data-act="go"][data-scr="foryou"]'); await p.waitForTimeout(700); got = await p.evaluate(() => (document.querySelector(".wrc") || {}).innerText || ""); }
    if (W.none){ t(!txt, tag + ": no review", txt); await snap("today"); return; }
    t(W.has.test(got), tag + ": the card says how the week went", got || await p.evaluate(() => document.querySelector(".tdy").innerText.slice(0, 900))); t(cards <= 4, tag + ": still one card on Today", cards); if (!got) return;
    await fits("Today"); await p.$eval(".wrc", e => e.scrollIntoView({block: "center"})); await p.waitForTimeout(300); await snap(W.more ? "more" : "today"); await p.click('.wrc [data-act="wropen"]'); await p.waitForTimeout(700);
    const s = await p.evaluate(() => (document.querySelector(".wrs") || {}).innerText || ""); t(W.sheet.test(s) && !(W.no && W.no.test(s)) && !/undefined|NaN|null/.test(s), tag + ": the review reads right", s); await fits("the review"); await snap("review");
    await p.click('.wrs [data-act="wrdone"]'); await p.waitForTimeout(600); t(!(await p.$(".wrc")) && !(await p.$(".back:not(.out) .wrs")), tag + ": Got it puts it away");
    await p.reload(); await p.waitForTimeout(1500); t(!(await p.$(".wrc")), tag + ": and it stays away"); t(!errs.length, tag + ": no page errors", errs.slice(0, 2));
  } catch (e){ t(false, tag + ": " + e.message.split("\n")[0]); } finally { await ctx.close(); }
}
for (const k of Object.keys(WHO)) for (const th of ["dark", "light"]) await run(k, 393, th);
for (const k of Object.keys(WHO).slice(0, 4)) for (const w of [320, 430]) await run(k, w, "dark", w === 320);
await b.close(); console.log(bad ? bad + " of " + n + " failed" : "all " + n + " week review screen checks passed"); process.exit(bad ? 1 : 0);
