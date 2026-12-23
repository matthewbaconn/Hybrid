// Today's workout card (Dec 23, 2026): one plain line on what the workout is for, why it changed when the plan changed it, and, once it's
// done, how it went against the plan with one tap to the recap. Made-up member, mocked API.   node tests/today_purpose.mjs   SHOTS=<dir>
process.env.ENGINE = process.env.ENGINE || "chromium"; process.env.SWEEP = "0";
import fs from "node:fs"; import { chromium } from "playwright";
const { openApp, member, pageChecks, TODAY } = await import("../tools/build11_audit_shots.mjs");
let bad = 0; const t = (c, m, x) => { console.log((c ? "ok   " : "FAIL ") + m + (c || x === undefined ? "" : " " + JSON.stringify(x))); if (!c) bad++; };
const SH = process.env.SHOTS; if (SH) fs.mkdirSync(SH, {recursive: true});
const add = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); }, wd = (new Date(TODAY + "T12:00:00Z").getUTCDay() + 6) % 7;
const b = await chromium.launch(), at = k => (wd + k + 7) % 7;
const PROF = {name: "Sam", goal: "half", goalSec: 6300, raceDate: add(TODAY, 70), weekly: 25, longest: 9, prDist: "none", prSec: null, shortDays: [], lifts: 2, pv: 4, rwFit: 1, start: add(TODAY, -wd), built: add(TODAY, -wd)};
// the plan that puts each kind of workout on today, found by trying which day of the week is the long run and which days are run days
const KINDS = {easy: p => p.type === "easy", workout: p => p.type === "workout", long: p => p.type === "long"};
const hero = p => p.evaluate(() => [...document.querySelectorAll(".t6hero,.hero.t6h,.t6ses")].filter(e => !e.closest(".pane.off")).map(e => e.innerText).join("\n---\n"));
const line = p => p.evaluate(() => [...document.querySelectorAll(".t6coach")].filter(e => !e.closest(".pane.off")).map(e => e.innerText.trim()));
await import("../plan.js"); const HP = globalThis.HP;
const find = f => { for (const longDay of [0, 1, 2, 3, 4, 5, 6]) for (const days of [[0, 1, 3, 5, 6], [0, 2, 3, 5, 6], [1, 2, 4, 5, 6], [0, 1, 2, 4, 6], [0, 2, 4, 5, 6]]) { if (!days.includes(longDay)) continue; const pr = member({profile: {...PROF, longDay, days}}).profile; const d = HP.dayOf(HP.buildPlan(pr, TODAY), TODAY); if (d && d.sessions[0] && f(d.sessions[0], d)) return pr; } return null; };
const sess = p => p.evaluate(() => { const s = __t.ev("dayOf(TODAY).sessions[0]"); return {type: s.type, title: s.title, why: s.why, mi: s.mi, adj: !!(s.back || s.adapt || s.adj)}; });
const run = (s, o = {}) => ({id: "a9001", date: TODAY, type: "run", name: "Morning Run", mi: s.mi, minutes: Math.round(s.mi * 10.5), avg_hr: 132, source: "garmin", start_local: TODAY + "T06:40:00", ...o});
for (const [w, h, sz] of [[375, 667, "smallest"], [440, 956, "largest"]]) for (const theme of ["light", "dark"]){
  const tag = sz + " " + theme;
  const open = async (pr, acts) => { const me = member({profile: pr}); me.done = []; me.activities = acts || []; const r = await openApp(b, {theme, native: false, me, w, h, dsf: SH ? 2 : 1}); await r.p.setViewportSize({width: w, height: h}); await r.p.waitForTimeout(500); return r; };
  const shot = async (p, n) => { if (SH){ await p.evaluate(() => { localStorage.setItem("x", "1"); window.scrollTo(0, 0); }); await p.waitForTimeout(200); await p.screenshot({path: SH + "/today-" + n + "-" + sz + "-" + theme + ".png"}); } };
  const clean = async (p, n) => { const r = (await p.evaluate(pageChecks)).filter(x => ["sideways", "offscreen", "clipped", "sheetcut"].includes(x.k)); t(!r.length, tag + " " + n + ": nothing cut off", r.slice(0, 3)); };
  for (const k in KINDS){
    const pr = find(KINDS[k]); if (!pr){ t(false, tag + ": no plan with a " + k + " today"); continue; }
    const {ctx, p, errs} = await open(pr), L = await line(p), s = await sess(p);
    t(L.length && L[0] === s.why, tag + " " + k + ": says what it's for", [L, s.why]); t(new Set(L).size === L.length, tag + " " + k + ": never the same line twice", L); await clean(p, k); await shot(p, k); t(!errs.length, tag + " " + k + ": no page errors", errs); await ctx.close();
  }
  { const pr = find(KINDS.easy), s = HP.dayOf(HP.buildPlan(pr, TODAY), TODAY).sessions[0];
    const {ctx, p, errs} = await open(pr, [run(s)]), l = await p.$$eval(".t6how", x => x.filter(e => !e.closest(".pane.off")).map(e => ({t: e.innerText.trim(), h: e.getBoundingClientRect().height})));
    t(l.length === 1 && /This easy run matched the plan\./.test(l[0].t) && l[0].h >= 44, tag + " done: says how it went", l); t(!(await line(p)).includes(s.why), tag + " done: the what-for line is gone"); await clean(p, "done"); await shot(p, "done");
    await p.evaluate(() => [...document.querySelectorAll(".t6how")].find(e => !e.closest(".pane.off")).click()); await p.waitForTimeout(900);
    t(/Morning Run|matched|Easy run/i.test(await p.evaluate(() => document.querySelector("#app").innerText)) && await p.evaluate(() => __t.ev("scr")) === "recap", tag + " done: tap opens the recap"); t(!errs.length, tag + " done: no page errors", errs); await ctx.close(); }
  { const pr = find(KINDS.long), s = HP.dayOf(HP.buildPlan(pr, TODAY), TODAY).sessions[0], {ctx, p} = await open(pr, [run(s, {mi: +(s.mi * .7).toFixed(1), minutes: Math.round(s.mi * 7.4)})]);
    const l = await p.$$eval(".t6how", x => x.filter(e => !e.closest(".pane.off")).map(e => e.innerText.trim())); t(l.length && /Shorter than the plan/.test(l[0]), tag + " short long run: says so kindly", l); await shot(p, "short"); await ctx.close(); }
}
{ const g = {goal: "tri_half", hours: 8, raceDate: add(TODAY, 120)}, {ctx, p} = await openApp(b, {theme: "dark", native: true, me: member({profile: g}), w: 393, h: 852, dsf: 1}); await p.waitForTimeout(500);
  const c = await p.evaluate(() => [...document.querySelectorAll(".t6hero")].filter(e => e.getClientRects().length).map(e => [e.querySelector(".t6t").innerText, (e.querySelector(".t6d") || {}).innerText || ""]));
  t(c.length && c.every(([m, d]) => !d.replace(/,/g, "").includes(m.replace(/,/g, "")) && !(/^\d+ h$/.test(m) && /^\d+:\d\d/.test(d))), "triathlon: a ride or swim never says its length twice", c); await ctx.close(); }
await b.close(); console.log(bad ? bad + " failed" : "all ok"); process.exit(bad ? 1 : 0);
