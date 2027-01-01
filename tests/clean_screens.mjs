// The simpler screens and the Sleep, HRV and Resting heart rate pages (Build 13, held as `clean` and `depth`; Boss, Dec 30, 2026).
//   1. Nothing got lost: every button the usual screens have is on the simpler screen, in one of its sheets, or one page further in.
//   2. Every row that opens a sheet opens one with something in it; no page error, nothing off the edge (393 and 320 wide, larger text).
//   3. With both names off the simpler parts are nowhere.
// Made-up member, mocked API, no network.  Run: node tests/clean_screens.mjs
process.env.ENGINE = process.env.ENGINE || "chromium"; process.env.SWEEP = "0";
import {chromium} from "playwright";
const {openApp, member, TODAY, srv} = await import("../tools/build11_audit_shots.mjs"), {BUILD13} = await import("../api/build13.mjs");
let bad = 0; const t = (ok, name, x) => { if (!ok) bad++; console.log((ok ? "ok   " : "FAIL ") + name + (ok || !x ? "" : "\n     " + x)); };
const add = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const b = await chromium.launch(), errs = [];
const me = on => { const m = member(); m.features = {ask: true, rename: true, ready2: true, rough: true, ...Object.fromEntries(BUILD13.map(k => [k, on || !["clean", "depth"].includes(k)]))};
  m.settings = {...m.settings, tips: ["today", "plan", "food", "training", "activities", "moved"]};
  m.health = Array.from({length: 40}, (_, i) => ({date: add(TODAY, -i), source: "garmin", sleep_h: 7 + (i % 3) * .3, sleep_score: 78 + i % 9, hrv: 55 + i % 5, rhr: 52 + i % 3, steps: 8000, bb: 60, stress: 28, deep_m: 80, rem_m: 90, light_m: 240, awake_m: 15}));
  m.activities[0] = {...m.activities[0], minutes: 28, laps: JSON.stringify([[1609, 540, 140], [1609, 545, 144], [1609, 530, 150], [800, 260, 152]]), mi: 3.5}; return m; };
const run = (p, s) => p.evaluate(s => { __t.ev(s); }, s);
const keys = (p, only) => p.evaluate(only => [...document.querySelectorAll(only ? ".sheet [data-act]" : "#app .pane:not(.off) [data-act], #app > .view [data-act], .sheet [data-act]")].filter(e => !e.closest(".topbar,#tabbar"))
  .map(e => ["go", "qsopen"].includes(e.dataset.act) ? "scr:" + (e.dataset.scr || "sheet") : e.dataset.act).concat([...document.querySelectorAll("#app a[href^=http], .sheet a[href^=http]")].map(a => a.href)), only);
const SCREENS = {
  recovery: ["setTab('recovery')", []], progress: ["try{localStorage.setItem('hy-progseg','training')}catch(e){};setTab('training')", []], food: ["setTab('food')", []], plan: ["setTab('plan')", []],
  session: ["go('session')", []], activities: ["setTab('activities')", []], workout: ["setTab('activities');actSel='a1';render()", []], strength: ["setTab('activities');actSel='a3';render()", []],
  // the old Profile sheet and Settings together, against the one page and the pages its rows open
  profile: ["setTab('today');profileSheet()", ["set-help", "set-acct", "invites"], ["settings"]]};
// what the simpler screens leave out on purpose: a sheet's Done, "More details" folding, the page that is now this page, a row that became another
const GONE = new Set(["close", "menu", "scr:settings", "back", "actback"]);
// Change my plan (Jan 1, 2027): these three rows left the bottom of Plan for its one page: Goal (with Find my race) and Make this week easy. tests/change_plan.mjs
const MOVED = {plan: ["edit", "hurtpick", "racefind"]};
const wide = p => p.evaluate(() => [...document.querySelectorAll("#app .pane:not(.off) *, #app > .view *, .sheet.qx-sh *")].filter(e => { const r = e.getBoundingClientRect(); return r.width && (r.right > innerWidth + 1 || r.left < -1) && !e.closest(".fz-rec,.a6c,.strip-vp,[style*=overflow],.leaflet-container,.amap") && getComputedStyle(e).position !== "fixed"; }).slice(0, 3).map(e => e.className.baseVal ?? e.className));
async function open(on, o = {}){ const x = await openApp(b, {me: me(on), theme: o.theme || "dark", w: o.w || 393, h: o.h || 852, dsf: 1}); const p = x.p || x.page || x; p.on("pageerror", e => errs.push(e.message)); if (o.fs) await p.evaluate(f => { document.documentElement.style.fontSize = f; }, o.fs); return p; }
const back = p => run(p, "closeMenu();document.querySelectorAll('.back').forEach(x=>x.remove());actSel=null;scr=null;scrTrail=[];render()");

const off = await open(false), had = {};
// the fastest split is a whole one: never the last bit of a mile or a kilometer, never a lap button pressed twice; repeats count
{ const M = (n, ...p) => p.map(x => [n, Math.round(x * n / 1609.34), 150]), best = l => off.evaluate(l => { __t.ev("window.__lb = lapBest(" + l + ").i"); return window.__lb; }, JSON.stringify(l));
  t(await best([...M(1609, 561, 547, 535, 545, 530, 518, 529), [306, 94, 163]]) === 5, "fastest split: 0.19 mi left over at the end doesn't count");
  t(await best([...M(1000, 540, 520, 530), [240, 60, 160]]) === 1, "fastest split: the same in kilometers");
  t(await best([...M(1609, 540, 520, 530), [1602, 500, 160]]) === 3, "fastest split: a full last mile counts");
  t(await best([[2400, 900, 130], [400, 96, 170], [400, 160, 150], [400, 92, 172], [400, 165, 150], [1700, 640, 135]]) === 3, "fastest split: a 400 m repeat counts");
  t(await best([...M(1609, 540, 520), [60, 12, 160], ...M(1609, 530)]) === 1, "fastest split: a lap button pressed twice doesn't");
  t(await best([[1609, 540, 140], [500, 120, 150]]) === -1, "fastest split: one whole mile has nothing to be faster than");
  const html = await off.evaluate(l => { __t.ev("window.__lb = splitsHtml(" + l + ")"); const d = document.createElement("div"); d.innerHTML = window.__lb; return [...d.querySelectorAll(".sp")].map(e => (e.classList.contains("best") ? "*" : "") + e.innerText.slice(0, 1) + (e.querySelector("i") ? parseFloat(e.querySelector("i").style.width) : "")).join(" "); }, JSON.stringify([...M(1609, 561, 547, 518), [306, 94, 163]]));
  t((html.match(/\*/g) || []).length === 1 && html.includes("*3100") && !/NaN/.test(html) && html.split(" ").every(x => !(parseFloat(x.replace("*", "").slice(1)) > 100)), "the star and the full bar sit on that split", html); }
for (const [n, [js, , more]] of Object.entries(SCREENS)){ await back(off); await run(off, js); await off.waitForTimeout(500); had[n] = new Set(await keys(off, n === "profile"));
  for (const s of more || []){ await back(off); await run(off, "go('" + s + "')"); await off.waitForTimeout(300); (await keys(off)).forEach(k => had[n].add(k)); }
  if (n !== "food") t(!(await off.evaluate(() => document.querySelector("#app .pane:not(.off) .qx-l, #app > .view .qx-l"))), "names off: " + n + " has none of the simpler parts"); }
await off.context().close();

for (const [label, o] of [["393", {}], ["320, light", {w: 320, h: 568, theme: "light"}], ["larger text", {fs: "22px"}]]){
  const p = await open(true, o);
  for (const [n, [js, pages]] of Object.entries(SCREENS)){ await back(p); await run(p, js); await p.waitForTimeout(500);
    const got = new Set(await keys(p)), W = await wide(p); t(!W.length, label + ": " + n + " fits", W.join(" | "));
    const ks = await p.evaluate(() => [...new Set([...document.querySelectorAll('#app .pane:not(.off) [data-act="qsopen"], #app > .view [data-act="qsopen"]')].map(e => e.dataset.k))]), empty = [];
    for (const k of ks){ await run(p, "qsOpen('" + k + "')"); await p.waitForTimeout(120); const len = await p.evaluate(() => { const s = document.querySelector(".sheet.qx-sh"); return s ? s.innerText.replace(/\s+/g, " ").length : 0; }); if (len < 30) empty.push(k); const w = await wide(p); if (w.length) empty.push(k + " wide " + w); (await keys(p)).forEach(x => got.add(x)); await run(p, "closeMenu();document.querySelectorAll('.back').forEach(x=>x.remove())"); }
    if (ks.length) t(!empty.length, label + ": " + n + ", " + ks.length + " sheets open with something in them", empty.join(", "));
    if (label !== "393") continue;
    for (const s of pages){ await back(p); await run(p, "go('" + s + "')"); await p.waitForTimeout(300); (await keys(p)).forEach(k => got.add(k)); }
    const lost = [...had[n]].filter(k => !got.has(k) && !GONE.has(k) && !(MOVED[n] || []).includes(k)); t(!lost.length, n + ": every button of the usual screen is still there", lost.join(", ")); }
  for (const s of ["t-sleep", "t-hrv", "t-rhr"]) for (const r of ["w", "m", "q"]){ await back(p); await run(p, "dpR='" + r + "';go('" + s + "')"); await p.waitForTimeout(550); const W = await wide(p), ok = await p.evaluate(() => !!document.querySelector("svg.qx-big") && document.body.innerText.includes("Garmin")); t(ok && !W.length, label + ": " + s + " " + r + " has its chart and names Garmin", W.join(" | ")); }
  // eased after yesterday's hard workout: the note and, when Garmin workouts were looked at, the word Garmin right under it
  for (const g of [true, false]){ await back(p); await run(p, "feat.hardgarmin=" + g + ";(()=>{const d=dayOf(TODAY);d.sessions=[{...plan.weeks.flatMap(w=>w.days).flatMap(d=>d.sessions).find(x=>x.type==='easy'),o:1,custom:1,was:'Tempo run · 6 mi',why:HP.HARD_EASED}]})();go('session')"); await p.waitForTimeout(400);
    const e = await p.evaluate(() => { const e = [...document.querySelectorAll(".qx-sess .fbnote")].find(x => /yesterday's hard workout/.test(x.textContent)); return e ? ((e.nextElementSibling || {}).textContent || "none") : "no note"; });
    if (process.env.SHOT && g) await p.screenshot({path: process.env.SHOT + "-" + label.slice(0, 3) + ".png"}); t(/^Uses Garmin data$/.test(e) === g && e !== "no note", label + ": an eased workout " + (g ? "names Garmin under its note" : "has no Garmin word when no Garmin workout counts"), e); }
  await p.context().close(); }
t(!errs.length, "no page errors", [...new Set(errs)].slice(0, 3).join(" | "));
console.log(bad ? bad + " FAILED" : "ALL OK"); await b.close(); srv.close && srv.close(); process.exit(bad ? 1 : 0);
