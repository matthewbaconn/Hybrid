// Food & workout look fixes in the iPhone app (Jan 2, 2027): Food card corners, hairlines and pressed looks,
// Food targets 56 px hero, Add food -> Describe it single primary button, Guided Lift tabular timer & pressed looks,
// and route-zone loading placeholders. The web app stays unchanged.
// Run: node tests/ios_food_workout.mjs   (made-up member, no live server)   SHOTS=<dir> also saves pictures
process.env.ENGINE = "chromium"; process.env.SWEEP = "0";
import {chromium} from "playwright"; import fs from "node:fs"; import path from "node:path"; import {fileURLToPath} from "node:url";
const {openApp, member, srv} = await import("../tools/build11_audit_shots.mjs");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ON = fs.readFileSync(path.join(ROOT, "api", "wrangler.toml"), "utf8").match(/BUILD13_OPEN = "([^"]*)"/)[1].split(",").filter(Boolean);
let bad = 0; const t = (ok, n, x) => { console.log((ok ? "ok   " : "FAIL ") + n + (ok || x == null ? "" : "\n     " + JSON.stringify(x).slice(0, 500))); if (!ok) bad++; };
const b = await chromium.launch(), DIR = process.env.SHOTS; if (DIR) fs.mkdirSync(DIR, {recursive: true});
const ev = (p, s) => p.evaluate(s => __t.ev(s), s), A = "#app ", POLY = "_{~iF~hbvO`@oB|@{@jA{@rAeAzAkA~AcAvAeAlAeA";
const go = async (p, s) => { await ev(p, `go(${JSON.stringify(s)})`); await p.waitForTimeout(700); };
const tab = async (p, k) => { await ev(p, `setTab(${JSON.stringify(k)}, true)`); await p.waitForTimeout(700); };
const mk = () => { const m = member(); m.features = {...(m.features || {}), ...Object.fromEntries(ON.map(k => [k, true]))}; m.settings = {...m.settings, tips: ["today", "plan", "food", "training", "activities", "moved"]}; m.activities[0] = {...m.activities[0], trk: 1, poly: POLY}; return m; };
const LIFT = {type: "lift", title: "Strength · lower body", steps: [["Back squat 2 × 5"], ["Plank 1 × 45 s"]]};
try {
  for (const theme of ["light", "dark"]) for (const w of [320, 393]){
    const {p, ctx, errs} = await openApp(b, {native: true, me: mk(), dsf: DIR ? 3 : 1, theme, w}), L = theme + " " + w + ": ", cut = [];
    const snap = async k => { cut.push(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)); if (DIR && w === 393) await p.screenshot({path: `${DIR}/${k}-${theme}.png`}); };
    await p.route(/\/api\/activity\/.*\/track/, () => {});

    // 1, 3, 4. Food tab: card corners match More (16 px), 0.5 px hairlines in log box, pressed looks on rows and chips
    await tab(p, "food");
    const fc = await p.evaluate(() => {
      const r = q => { const e = document.querySelector("#app .pane:not(.off) " + q) || document.querySelector("#app " + q); return e ? getComputedStyle(e) : null; };
      const box = r(".fz .fd-box"), more = r(".qx-l"), ways = document.querySelector("#app .pane:not(.off) .ci-log .fz-ways") || document.querySelector("#app .ci-log .fz-ways"), way2 = document.querySelector("#app .pane:not(.off) .ci-log .fz-way + .fz-way") || document.querySelector("#app .ci-log .fz-way + .fz-way");
      const css = [...document.styleSheets].flatMap(x => { try { return [...x.cssRules].map(y => y.selectorText || ""); } catch(e){ return []; } }).filter(x => /native-ios/.test(x) && /:active/.test(x)).join();
      return {boxR: box?.borderTopLeftRadius, moreR: more?.borderTopLeftRadius, waysTop: ways && getComputedStyle(ways, "::before").height, wayLeft: way2 && getComputedStyle(way2, "::before").width,
        miss: [".fd-r", ".fz-way", ".fz-addrow", ".fz-rc", ".fz-log", ".fz-ib", ".gt-main", ".gt-st button"].filter(s => !css.includes(s))};
    });
    t(fc.boxR === "16px" && fc.boxR === fc.moreR, L + "Food cards match More corners (16 px)", [fc.boxR, fc.moreR]);
    t(fc.waysTop === "0.5px" && fc.wayLeft === "0.5px", L + "Food log box uses 0.5 px hairlines", [fc.waysTop, fc.wayLeft]);
    t(!fc.miss.length, L + "Food and Guided Lift controls have native :active pressed looks", fc.miss);
    await snap("food-tab");

    // 2, 3. Food targets: 56 px ink hero + 6 px bars + 0.5 px Add food divider
    await go(p, "fuel");
    const ft = await p.evaluate(() => {
      const b = document.querySelector( "#app .left .big b"), bar = document.querySelector("#app .left .bar"), mb = document.querySelector("#app .mac .bar"), row = document.querySelector("#app .fuel-log .fd-box > .qx-r");
      return {fs: parseFloat(getComputedStyle(b).fontSize), ff: getComputedStyle(b).fontFamily, barH: bar.getBoundingClientRect().height, mbH: mb.getBoundingClientRect().height, rowTop: getComputedStyle(row, "::before").height};
    });
    t(ft.fs > 48 && /Archivo/i.test(ft.ff) && ft.barH === 6 && ft.mbH === 6 && ft.rowTop === "0.5px", L + "Food targets matches Food hero (56 px Archivo, 6 px bars, 0.5 px row line)", ft);
    await snap("food-targets");

    // 5. Add food -> Describe it: only one red primary CTA ("Estimate meal"), top-right Add disabled until estimated
    await ev(p, 'openFoodAdd(false); fsh.view = "describe"; foodSheetRender()'); await p.waitForTimeout(300);
    const ds = await p.evaluate(() => ({
      navDis: document.querySelector(".sheet.fadd .fa-add")?.disabled,
      ctaCount: document.querySelectorAll('.sheet.fadd .btn.primary').length,
      ctaText: document.querySelector('.sheet.fadd .btn.primary')?.textContent.trim()
    }));
    t(ds.navDis === true && ds.ctaCount === 1 && ds.ctaText === "Estimate meal", L + "Describe it has one primary CTA (Estimate meal)", ds);
    await snap("add-food-describe");
    await p.evaluate(() => document.querySelectorAll(".back").forEach(e => e.remove()));

    // 6. Guided Lift (#gtimer): tabular-nums weight 700 countdown, 16 px top padding matching Guided Run
    await ev(p, `gtOpen(${JSON.stringify(LIFT)}, ${JSON.stringify("2026-12-17-0")})`); await p.waitForTimeout(300);
    await ev(p, 'gtDone()'); await p.waitForTimeout(200);
    const gt = await p.evaluate(() => {
      const g = document.querySelector("#gtimer"), b = document.querySelector("#gtimer .gt-now .pl-big"), gs = getComputedStyle(g), bs = getComputedStyle(b);
      return {padTop: parseFloat(gs.paddingTop), tabNum: bs.fontVariantNumeric, fw: bs.fontWeight};
    });
    t(gt.padTop >= 16 && /tabular-nums/.test(gt.tabNum) && +gt.fw === 700, L + "Guided Lift matches Guided Run timer style", gt);
    await snap("guided-lift");
    await ev(p, 'gtClose()');

    // 7. Workout Detail: loading placeholder bars while route zones load
    await ev(p, 'rcT.clear()');
    await tab(p, "activities");
    await p.locator(A + '[data-act="actopen"]').first().tap(); await p.waitForTimeout(350);
    const rc = await p.evaluate(() => ({
      wait: !!document.querySelector(".rc.rc-wait"),
      pills: document.querySelectorAll(".rc-wait .rc-p .sk").length,
      keys: document.querySelectorAll(".rc-wait .rc-k .sk").length
    }));
    t(rc.wait && rc.pills >= 3 && rc.keys >= 2, L + "Workout detail shows loading placeholders while route zones load", rc);
    await snap("workout-detail-wait");

    t(cut.every(x => x <= 0), L + "nothing is cut", cut); t(!errs.length, L + "no page errors", errs); await ctx.close();
  }

  // Web app stays unchanged
  { const {p, ctx, errs} = await openApp(b, {native: false, me: mk(), dsf: 1});
    await tab(p, "food");
    const wf = await p.evaluate(() => getComputedStyle(document.querySelector("#app .fz .fd-box")).borderTopLeftRadius);
    await go(p, "fuel");
    const wft = await p.evaluate(() => ({fs: parseFloat(getComputedStyle(document.querySelector("#app .left .big b")).fontSize), barH: document.querySelector("#app .left .bar").getBoundingClientRect().height}));
    await ev(p, 'openFoodAdd(false); fsh.view = "describe"; foodSheetRender()'); await p.waitForTimeout(200);
    const wds = await p.evaluate(() => ({navDis: document.querySelector(".sheet.fadd .fa-add")?.disabled, cta: document.querySelector('.sheet.fadd .btn.primary')?.textContent.trim()}));
    await p.evaluate(() => document.querySelectorAll(".back").forEach(e => e.remove()));
    t(wf === "20px", "web app: Food tab keeps 20 px card corners", wf);
    t(wft.fs === 44 && wft.barH === 12, "web app: Food targets keeps 44 px hero and 12 px bar", wft);
    t(wds.navDis === false && wds.cta === "Add food", "web app: Describe it unchanged", wds);
    t(!errs.length, "web app: no page errors", errs); await ctx.close(); }
} catch (e){ t(false, "the test ran to the end", String(e.stack || e)); }
console.log(bad ? bad + " FAILED" : "ALL PASS"); await b.close(); srv && srv.close && srv.close(); process.exit(bad ? 1 : 0);
