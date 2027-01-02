// Forms, loading and pressed looks in the iPhone app (Jan 2, 2027; Boss: every screen up to an official iPhone app's feel):
//   Race fueling: the time can be typed on the number keyboard (it has no ":"), the sweat test as rows · Meal prep: the form without a box in a box,
//   and loading bars while it's made · Notifications: loading bars shaped like its rows · every row and button answers a touch
// Run: node tests/ios_touch.mjs   (made-up member, mocked API)   SHOTS=<dir> also saves pictures
process.env.ENGINE = "chromium"; process.env.SWEEP = "0";
import {chromium} from "playwright"; import fs from "node:fs";
const {openApp, member, srv} = await import("../tools/build11_audit_shots.mjs");
let bad = 0; const t = (ok, n, x) => { console.log((ok ? "ok   " : "FAIL ") + n + (ok || x == null ? "" : "\n     " + JSON.stringify(x).slice(0, 500))); if (!ok) bad++; };
const b = await chromium.launch(), DIR = process.env.SHOTS; if (DIR) fs.mkdirSync(DIR, {recursive: true});
const ev = (p, s) => p.evaluate(s => __t.ev(s), s), A = "#app ", go = async (p, s) => { await ev(p, `go(${JSON.stringify(s)})`); await p.waitForTimeout(900); };
const typed = async (p, keys) => { await p.locator(A + "#fp-time").fill(""); await p.locator(A + "#fp-time").pressSequentially(keys); return p.locator(A + "#fp-time").inputValue(); };
try {
  for (const theme of ["light", "dark"]) for (const w of theme === "light" ? [320, 393] : [393]){ const {p, ctx, errs} = await openApp(b, {native: true, me: member(), dsf: DIR ? 3 : 1, theme, w}), L = theme + " " + w + ": ", cut = [];
    const snap = async k => { cut.push(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)); if (DIR && w === 393) await p.screenshot({path: `${DIR}/${k}-${theme}.png`}); };
    await go(p, "fuelplan"); const v = [await typed(p, "145"), await typed(p, "1030"), await typed(p, "2")]; t(v.join() === "1:45,10:30,2", L + "a race time needs no colon key", v);
    await typed(p, "1:45"); await p.locator(A + "#fp-time").press("Backspace"); t(await p.locator(A + "#fp-time").inputValue() === "14", L + "and can be deleted");
    await typed(p, "205"); await p.locator(A + '[data-act="fpcalc"]').tap(); await p.waitForTimeout(500); t(await ev(p, "fp.min") === 125, L + "Update plan reads it as 2 h 05");
    const r = await p.$$eval(A + ".lgA-row:has([id^=sw-])", e => e.map(x => [x.innerText.replace(/\s+/g, " ").trim(), x.getBoundingClientRect().height])); t(r.length === 4 && r.every(x => x[1] >= 44) && !await p.locator(A + ".two").count(), L + "the sweat test: four rows, no grey boxes", r);
    await p.locator(A + "#sw-pre").evaluate(e => e.scrollIntoView({block: "center"})); await p.waitForTimeout(300); await snap("race-fueling-sweat-test"); await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(200); await snap("race-fueling");
    await ev(p, "mealplan = null, mpv = null"); await go(p, "meals"); t(await p.locator(A + ".mp-new .lgA-row").count() === 3 && !await p.locator(A + ".card.form .lgA-card").count() && await p.locator(A + '[data-act="mpgo"]').count() === 1, L + "Meal prep: one list of choices, no box in a box"); await snap("meal-prep-form");
    await ev(p, "mpv.busy = true, render()"); await p.waitForTimeout(300); t(await p.locator(A + ".mp-wait .sk").count() === 4, L + "loading bars while the plan is made"); await snap("meal-prep-making"); await ev(p, "mpv.busy = false, 0");
    await ev(p, "feat.friends = true"); { await go(p, "notifs"); await ev(p, "nt.d = null, nt.err = false, render()"); await p.waitForTimeout(200); t(await p.locator(A + ".nt-wait .nr").count() === 5, L + "Notifications: loading bars like its rows"); await snap("notifications-loading");
      await ev(p, "nt.d = {items: []}, render()"); await p.waitForTimeout(300); await snap("notifications-empty"); }
    const press = await p.evaluate(() => { const S = [".cm-by", ".cm-with", ".cm-more", ".pa-pr", ".cm-k", ".ne button", ".fa-go"], css = [...document.styleSheets].flatMap(x => { try { return [...x.cssRules].map(r => r.selectorText || ""); } catch(e){ return []; } }).filter(x => /native-ios/.test(x) && /:active/.test(x)).join(); return S.filter(x => !css.includes(x)); }); t(!press.length, L + "rows and buttons answer a touch", press);
    t(cut.every(x => x <= 0), L + "nothing is cut", cut); t(!errs.length, L + "no page errors", errs); await ctx.close(); }
  { const {p, ctx, errs} = await openApp(b, {native: false, me: member(), dsf: 1}); await go(p, "fuelplan"); t(await p.locator(A + ".two").count() === 2 && await typed(p, "1:45") === "1:45" && await typed(p, "145") === "1:45", "web app: Race fueling looks as before, and its time can be typed both ways");
    await ev(p, "mealplan = null, mpv = null"); await go(p, "meals"); t(await p.locator(A + ".card.form .mp-h").count() === 1 && !await p.locator(A + ".mp-new").count(), "web app: Meal prep as before"); t(!errs.length, "web app: no page errors", errs); await ctx.close(); }
} catch (e){ t(false, "the test ran to the end", String(e.stack || e)); }
console.log(bad ? bad + " FAILED" : "ALL PASS"); await b.close(); srv && srv.close && srv.close(); process.exit(bad ? 1 : 0);
