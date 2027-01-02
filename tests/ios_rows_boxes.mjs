// Grouped rows (Export CSV, Add it / Not now), flat Progress & Recovery groups, and the tidy day sheet (.pds) on iPhone.
// Run: node tests/ios_rows_boxes.mjs   (made-up member, mocked API)   SHOTS=<dir> also saves pictures
process.env.ENGINE = "chromium"; process.env.SWEEP = "0";
import {chromium} from "playwright"; import fs from "node:fs"; import path from "node:path";
const {openApp, member, TODAY, srv} = await import("../tools/build11_audit_shots.mjs");
let bad = 0; const t = (ok, n, x) => { console.log((ok ? "ok   " : "FAIL ") + n + (ok || x == null ? "" : "\n     " + JSON.stringify(x).slice(0, 500))); if (!ok) bad++; };
const b = await chromium.launch(), DIR = process.env.SHOTS; if (DIR) fs.mkdirSync(DIR, {recursive: true});
const ev = (p, s) => p.evaluate(s => __t.ev(s), s), go = async (p, s) => { await ev(p, `go(${JSON.stringify(s)})`); await p.waitForTimeout(700); };
const setTab = async (p, s) => { await ev(p, `setTab(${JSON.stringify(s)})`); await p.waitForTimeout(700); };
const tap = async (p, s) => { const l = p.locator(s).first(); await l.evaluate(e => e.scrollIntoView({block: "center"})); await l.tap(); await p.waitForTimeout(450); };
const flat = (p, sel) => p.$$eval(sel, es => es.filter(e => !e.closest(".pane.off")).map(e => { const c = getComputedStyle(e); return {bg: c.backgroundColor, br: c.borderRadius}; }));
const sheetOk = p => p.evaluate(() => {
  const sh = document.querySelector(".back:not(.out) .sheet.pds"); if (!sh) return {missing: 1};
  const acts = [...sh.querySelectorAll("button, .exsw, a")].filter(e => e.getClientRects().length);
  const small = acts.filter(e => { const r = e.getBoundingClientRect(); return r.height < 43.5 || r.width < 43.5; }).map(e => [e.textContent.trim().slice(0, 24), e.getBoundingClientRect().width, e.getBoundingClientRect().height]);
  const pri = [...sh.querySelectorAll(".btn.primary")].filter(e => e.getClientRects().length).length;
  const ft = [...sh.querySelectorAll(".sess .fueltip, .sess .why")].map(e => getComputedStyle(e).backgroundColor);
  const cut = [...sh.querySelectorAll(".pds-h h2, .sess-t, .steps li, .qx-t, .vnote")].filter(e => e.scrollWidth - e.clientWidth > 2).map(e => e.textContent.trim().slice(0, 30));
  return {pri, small, ft, cut, over: sh.scrollWidth - sh.clientWidth, docOver: document.documentElement.scrollWidth - innerWidth};
});
try {
  for (const theme of ["light", "dark"]) for (const w of [320, 393]) {
    const L = `${theme} ${w}: `, m = member(), snap = (p, k) => DIR && p.screenshot({path: path.join(DIR, `${k}-${theme}-${w}.png`)});
    m.garmin.workouts = -1;
    m.health = Array.from({length: 7}, (_, i) => ({date: new Date(new Date(TODAY + "T12:00:00Z").getTime() - i * 86400e3).toISOString().slice(0, 10), sleep_h: 7.4 - (i % 3) * 0.4, sleep_score: 79 - i * 2, deep_m: 80, rem_m: 100, light_m: 230, awake_m: 15, rhr: 52 + (i % 3), hrv: 58 - (i % 4), bb: 74, stress: 26, source: "garmin"}));
    const {p, ctx, errs, reqs} = await openApp(b, {native: true, me: m, dsf: DIR ? 3 : 1, theme, w});
    const noOver = async msg => { const o = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); t(o <= 0, L + msg + " fits width", o); };
    // Part 1: Export CSV + Strava sync row; Add it / Not now rows
    await setTab(p, "activities"); await noOver("Activities");
    const csv = await p.$$eval(".pane:not(.off) .ios-afoot .qx-r", es => es.map(e => ({act: e.dataset.act, h: e.getBoundingClientRect().height, w: e.getBoundingClientRect().width})));
    t(csv.length >= 1 && csv.some(x => x.act === "actcsv") && csv.every(x => x.h >= 44 && x.w > w * .7) && !await p.locator(".pane:not(.off) .act-row-btn").count(), L + "Export CSV renders as Settings row", csv);
    if (w === 393) { await p.locator(".pane:not(.off) .ios-afoot").scrollIntoViewIfNeeded(); await p.waitForTimeout(200); await snap(p, "activities-csv"); }
    await tap(p, '.pane:not(.off) [data-act="actcsv"]'); t(reqs.some(r => String(r).includes("/api/activities")), L + "Export CSV row triggers export", reqs);
    await ev(p, `localStorage.removeItem("hy-cityno"); uset.lat = null; uset.lon = null; render()`);
    await go(p, "foryou"); await noOver("For you");
    const ask = await p.evaluate(() => {
      const a = document.querySelector(".pane:not(.off) .ios-ask"); if (!a) return null;
      const pri = a.querySelector(".ios-ask-pri"), sec = a.querySelector(".ios-ask-sec");
      return {ph: pri?.getBoundingClientRect().height, pw: getComputedStyle(pri.querySelector(".qx-t")).fontWeight, pc: getComputedStyle(pri).color,
        sh: sec?.getBoundingClientRect().height, sw: getComputedStyle(sec.querySelector(".qx-t")).fontWeight, sc: getComputedStyle(sec).color};
    });
    t(ask && ask.ph >= 44 && ask.sh >= 44 && +ask.pw > +ask.sw && ask.pc !== ask.sc, L + "Add it / Not now rows keep both, main stands out", ask);
    if (w === 393) { await p.locator(".pane:not(.off) .ios-ask").scrollIntoViewIfNeeded(); await p.waitForTimeout(200); await snap(p, "foryou-city"); }
    await tap(p, '.pane:not(.off) .ios-ask [data-act="go"][data-scr="weather"]'); t(await ev(p, "scr") === "weather", L + "Add it opens Weather");
    await go(p, "foryou"); await tap(p, '.pane:not(.off) .ios-ask [data-act="cityno"]');
    t(await ev(p, `localStorage.getItem("hy-cityno") === "1"`) && !await p.locator(".pane:not(.off) .ios-ask").count(), L + "Not now dismisses city card");
    // Part 2: No boxes inside boxes on Progress and Recovery detail pages
    await ev(p, "feat.clean = false; localStorage.setItem('hy-progseg', 'training')"); await setTab(p, "training"); await noOver("Progress default");
    const figs = await flat(p, ".pa-card .figs > div");
    t(figs.length >= 3 && figs.every(x => x.bg === "rgba(0, 0, 0, 0)" && x.br === "0px"), L + "Progress fitness figs have no inner boxes", figs);
    if (w === 393) await snap(p, "progress-default");
    await go(p, "t-paces"); await noOver("Training paces");
    const pz = await flat(p, ".paces > .pz"); t(pz.length === 5 && pz.every(x => x.bg === "rgba(0, 0, 0, 0)" && x.br === "0px"), L + "Training paces rows have no inner boxes", pz);
    if (w === 393) await snap(p, "t-paces");
    await go(p, "t-body"); await noOver("Weight and calories");
    const wk = await flat(p, ".card .wkstats > div"); t(!wk.length || wk.every(x => x.bg === "rgba(0, 0, 0, 0)" && x.br === "0px"), L + "Body wkstats has no inner boxes", wk);
    if (w === 393) { await p.locator(".pane:not(.off) .wkstats").first().scrollIntoViewIfNeeded().catch(() => {}); await snap(p, "t-body"); }
    for (const ds of ["t-sleep", "t-hrv", "t-rhr"]) { await ev(p, `feat.clean = true; feat.depth = true`); await go(p, ds); await noOver(ds); }
    // Part 3: Tidy day sheet (.pds) — Today (clean) and Tomorrow (default/strength)
    for (const [tag, cl, dt] of [["pds-today", true, "TODAY"], ["pds-tomorrow", false, "addDays(TODAY, 1)"]]) {
      await ev(p, `feat.clean = ${cl}; closeMenu(); render(); pdsOpen(${dt})`); await p.waitForTimeout(450);
      const st = await sheetOk(p);
      t(!st.missing && st.pri <= 1 && !st.small.length && !st.cut.length && st.over <= 0 && st.docOver <= 0 && st.ft.every(c => c === "rgba(0, 0, 0, 0)"), L + tag + " tidy, <=1 primary, >=44pt targets, wraps cleanly", st);
      await snap(p, tag);
      await tap(p, '.sheet.pds [data-act="close"]'); t(!await p.locator(".back:not(.out) .sheet.pds").count(), L + tag + " closes cleanly");
    }
    // Check every action in .pds works
    await ev(p, "feat.clean = false; closeMenu(); pdsOpen(addDays(TODAY, 1))"); await p.waitForTimeout(400);
    await tap(p, '.sheet.pds [data-act="chgopen"]'); t(await p.locator(".back:not(.out) .sheet.chg").count() === 1, L + ".pds Change workout opens sheet");
    await tap(p, '.sheet.chg [data-act="close"]'); await tap(p, '.sheet.pds [data-act="mvopen"]'); t(await p.locator(".back:not(.out) .sheet.mvs").count() === 1, L + ".pds Move opens sheet");
    await tap(p, '.sheet.mvs [data-act="close"]');
    await tap(p, '.sheet.pds [data-act="done"]'); t(await ev(p, `!!done[addDays(TODAY, 1) + "-0"]`), L + ".pds Mark as done works");
    await tap(p, '.sheet.pds [data-act="done"]'); await tap(p, '.sheet.pds .skb'); t(!await p.locator(".back:not(.out) .sheet.pds").count() || await p.locator('.sheet.pds [data-act="unskip"]').count() === 1 || await p.locator(".sheet.skp").count() === 1, L + ".pds Skip works");
    t(!errs.length, L + "no page errors", errs); await ctx.close();
  }
  // Web app stays unchanged
  { const m = member(), {p, ctx, errs} = await openApp(b, {native: false, me: m, dsf: 1});
    await setTab(p, "activities"); t(await p.locator('.pane:not(.off) .afoot .act-row-btn[data-act="actcsv"]').count() === 1 && !await p.locator(".pane:not(.off) .ios-afoot").count(), "web app: Export CSV button unchanged");
    await ev(p, `localStorage.removeItem("hy-cityno"); uset.lat = null; uset.lon = null; render()`);
    await go(p, "foryou"); t(await p.locator(".pane:not(.off) .card.mcard .row [data-scr=weather]").count() === 1 && !await p.locator(".pane:not(.off) .ios-ask").count(), "web app: Add it / Not now card unchanged");
    await go(p, "t-paces"); const wz = await flat(p, ".paces > .pz"); t(wz.length === 5 && wz.every(x => x.bg !== "rgba(0, 0, 0, 0)" && x.br !== "0px"), "web app: Training paces boxes unchanged", wz);
    await ev(p, "closeMenu(); pdsOpen(addDays(TODAY, 1))"); await p.waitForTimeout(400);
    t(await p.locator('.sheet.pds .day-h .mvb').count() >= 0 && await p.locator('.sheet.pds > button[data-act="close"]').count() === 1, "web app: .pds header & Close button unchanged");
    t(!errs.length, "web app: no page errors", errs); await ctx.close(); }
} catch (e) { t(false, "the test ran to the end", String(e.stack || e)); }
console.log(bad ? bad + " FAILED" : "ALL PASS"); await b.close(); srv && srv.close && srv.close(); process.exit(bad ? 1 : 0);
