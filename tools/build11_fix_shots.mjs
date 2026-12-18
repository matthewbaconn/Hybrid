// Before/after pictures for the build 11 fixes (Dec 18, 2026). iPhone app mode (window.Capacitor faked), 393x852 at 2x,
// light and dark, made-up member, API answered in the browser (tools/build11_audit_shots.mjs). No live API, no real member.
//   node tools/build11_fix_shots.mjs before|after [ID,ID,...]      -> docs/build11-fixes/<ID>/<before|after>-<theme>.png
//   ROOT=<other checkout> to shoot another copy (the "before" pictures came from main at 3d052f9)
import {webkit} from "playwright";
import fs from "node:fs";
const m = await import("./build11_audit_shots.mjs");
const KIND = process.argv[2] || "after", ONLY = process.argv[3] ? process.argv[3].split(",") : null;
const D = "docs/build11-fixes";
const ev = (p, s) => p.evaluate(s => __t.ev(s), s);
const scr = (p, s) => p.evaluate(s => { __t.scr = s; __t.render(); scrollTo(0, 0); }, s);
// mark the element a function finds, then picture just that element (scrolled into view)
const mark = (p, fn) => p.evaluate(fn => { const e = new Function("return (" + fn + ")()")(); if (!e) return false; document.querySelectorAll("[data-shot]").forEach(x => x.removeAttribute("data-shot")); e.setAttribute("data-shot", "1"); e.scrollIntoView({block: "center"}); return true; }, fn.toString());
const empty = () => { const x = m.member(); x.activities = []; x.done = []; x.strava = {available: true, connected: false}; return x; };
const coachOff = () => { const x = m.member(); x.ai = {on: false, asked: true, needs: false, available: true}; x.coach = false; return x; };
const limited = () => { const x = m.member(); x.founding = null; x.entitlement = {tier: "free", active: false, paid: false, paywall: true, trial: false}; return x; };
const byText = (sel, re) => `() => [...document.querySelectorAll(${JSON.stringify(sel)})].filter(e => ${re}.test(e.innerText)).sort((a, b) => a.innerText.length - b.innerText.length)[0]`;
export const SCENES = {
  "S-01": {fn: async p => { await scr(p, "set-profile"); await p.waitForTimeout(400); await p.evaluate(() => document.getElementById("pf-w").focus({preventScroll: true}));
    await p.setViewportSize({width: 393, height: 516}); await p.waitForTimeout(300);
    await p.evaluate(() => { const r = document.getElementById("pf-w").getBoundingClientRect(); if (r.bottom > innerHeight - 10) scrollBy(0, r.bottom - (innerHeight - 10)); }); }, view: true},
  "S-02": {w: 375, h: 667, me: () => m.member({profile: {heightIn: 71.5}}), fn: async p => { await p.evaluate(() => { document.documentElement.style.fontSize = "21.6px"; }); await scr(p, "set-profile"); await p.waitForTimeout(400); return mark(p, () => document.querySelector("#pf-ft, #pf-cm").closest(".two, .q")); }},
  "S-03": {fn: async p => { await scr(p, "set-profile"); return mark(p, () => document.querySelector("#pf-track").closest("label")); }, pad: 60},
  "S-06": {fn: async p => { await scr(p, "settings"); return mark(p, () => document.querySelector("#app .me-card").parentElement); }},
  "S-07": {fn: async p => { await scr(p, "set-health"); return mark(p, () => document.querySelector("#app .card, #app section")); }},
  "S-08": {fn: async p => { await scr(p, "set-notif"); }, clip: {x: 0, y: 0, width: 393, height: 560}},
  "S-08-big": {fn: async p => { await p.evaluate(() => { document.documentElement.style.fontSize = "21.6px"; }); await scr(p, "set-notif"); }, clip: {x: 0, y: 0, width: 393, height: 560}},
  "T-01": {fn: async p => mark(p, () => document.querySelector(".dtiles").closest("section"))},
  "T-02": {fn: async p => { await p.evaluate(() => __t.setTab("plan")); await p.waitForTimeout(600); }, clip: {x: 0, y: 0, width: 393, height: 240}},
  "T-03": {me: empty, fn: async p => mark(p, new Function("return " + byText("#app .card, #app section, #app .ds, #app article", "/check off on their own/"))())},
  "T-03b": {me: empty, fn: async p => mark(p, new Function("return " + byText("#app .card, #app section, #app .ds, #app article", "/checked off/"))())},
  "F-01": {fn: async p => mark(p, () => [...document.querySelectorAll(".dh span")].find(e => e.textContent.trim() === "Fuel" || e.textContent.trim() === "Food").closest("section"))},
  "F-01-screen": {fn: async p => { await scr(p, "fuel"); }, clip: {x: 0, y: 0, width: 393, height: 420}},
  "F-02": {fn: async p => { await scr(p, "meals"); }, clip: {x: 0, y: 0, width: 393, height: 300}},
  "F-02b": {fn: async p => { await scr(p, "t-body"); await p.waitForTimeout(400); return mark(p, new Function("return " + byText("#app section.card", "/Calories · last 7 days/"))()); }},
  "F-03": {fn: async p => { await scr(p, "fuel"); await p.waitForTimeout(300); return mark(p, () => document.querySelector("#app section.card")); }},
  "F-04": {fn: async p => { await scr(p, "fuelplan"); await p.waitForTimeout(300); return mark(p, new Function("return " + byText("#app p", "/Drink to thirst/"))()); }, pad: 30},
  "F-05": {fn: async p => { await p.evaluate(() => __t.setTab("food")); await p.waitForTimeout(600); return mark(p, new Function("return " + byText("#app section, #app .card", "/7-day average/"))()); }},
  "F-07": {me: coachOff, fn: async p => { await ev(p, "openFoodAdd()"); }, view: true},
  "W-01": {fn: async p => { await ev(p, "whatsNew(true)"); }, view: true},
  "P-01": {keepSheet: true, fn: async p => {}, view: true},
  "P-02": {fn: async p => { await scr(p, "cal"); await p.waitForTimeout(400); }, clip: {x: 0, y: 80, width: 393, height: 420}},
  "B-01": {native: false, me: limited, fn: async p => { await ev(p, 'upgradeFeature("coach")'); }, view: true}
};
async function onboarding(b, theme, out){   // O-01 and O-02: a visitor who picks Running + Lose weight and says No to weight tracking
  const {ctx, p} = await m.openApp(b, {theme, native: true, out: true, dsf: 2, me: {user: {id: "u-new", name: "Sam", email: "s@example.com", terms_at: "2026-12-17"}, profile: null}});
  const tap = s => p.evaluate(s => document.querySelector(s).click(), s), has = s => p.locator(s).count();
  try {
    for (const v of ["run", "lose"]) await tap('.welcome [data-act="intent"][data-v="' + v + '"]');
    await tap('.welcome [data-act="d1"]'); await p.waitForTimeout(600);
    if (await has('.d1 [data-act="d1pick"][data-k="goal"]')) await tap('.d1 [data-act="d1pick"][data-k="goal"]');
    if (await has('.d1 [data-act="d1pick"][data-k="lifts"][data-v="2"]')) await tap('.d1 [data-act="d1pick"][data-k="lifts"][data-v="2"]');
    await tap('.d1 [data-act="d1show"]'); await p.waitForTimeout(700);
    if (await has('[data-act="wtpick"]')){ await tap('[data-act="wtpick"][data-v="false"]'); await tap('[data-act="wtnext"]'); await p.waitForTimeout(700); }
    if (!ONLY || ONLY.includes("O-01")){ fs.mkdirSync(D + "/O-01", {recursive: true}); await p.screenshot({path: D + "/O-01/" + out + "-" + theme + ".png", clip: {x: 0, y: 0, width: 393, height: 700}}); }
    if (!ONLY || ONLY.includes("O-02")){
      for (let i = 0; i < 3 && !(await has("#authform")); i++){ const n = await p.evaluate(() => { const e = document.querySelector('[data-act="d1bodyskip"], [data-act="d1save"]'); if (e){ e.click(); return e.dataset.act; } return ""; }); await p.waitForTimeout(700); if (!n) break; }
      const ok = await mark(p, () => [...document.querySelectorAll("#authform .q, #authform fieldset, #authform div")].filter(e => /Where did you hear/.test(e.innerText)).sort((a, b) => a.innerText.length - b.innerText.length)[0]);
      fs.mkdirSync(D + "/O-02", {recursive: true}); if (ok) await p.locator("[data-shot]").screenshot({path: D + "/O-02/" + out + "-" + theme + ".png"});
    }
  } catch(e){ console.log("onboarding " + theme + ": " + e.message.slice(0, 120)); }
  await ctx.close();
}
if (process.argv[1] && process.argv[1].replace(/\\/g, "/").endsWith("tools/build11_fix_shots.mjs")){
  const b = await webkit.launch();
  for (const theme of ["light", "dark"]){
    for (const [id, s] of Object.entries(SCENES)){
      if (ONLY && !ONLY.includes(id) && !ONLY.includes(id.split("-").slice(0, 2).join("-"))) continue;
      const {ctx, p} = await m.openApp(b, {theme, native: s.native !== false, me: (s.me || m.member)(), w: s.w || 393, h: s.h || 852, dsf: 2, keepSheet: !!s.keepSheet});
      const dir = D + "/" + id.split("-").slice(0, 2).join("-"), f = dir + "/" + KIND + (id.split("-").length > 2 ? "-" + id.split("-").slice(2).join("-") : "") + "-" + theme + ".png";
      fs.mkdirSync(dir, {recursive: true});
      try {
        const r = await s.fn(p); await p.waitForTimeout(600);
        if (r === true) await p.locator("[data-shot]").screenshot({path: f});
        else await p.screenshot({path: f, ...(s.clip ? {clip: s.clip} : {})});
        console.log(f);
      } catch(e){ console.log("FAIL " + id + " " + theme + ": " + e.message.slice(0, 160)); }
      await ctx.close();
    }
    if (!ONLY || ONLY.some(x => /^O-0/.test(x))) await onboarding(b, theme, KIND);
  }
  await b.close(); process.exit(0);
}
