// The iPhone app's plain rows (Jan 1, 2027; Boss: "the look of things should be iOS and non webapp"): Food targets' food log, race predictions, Medals
// with none yet and the invite link. The web app keeps its own pages.
// Run: node tests/ios_rows.mjs   (made-up member, mocked API)   SHOTS=<dir> also saves the pages in light and dark
process.env.ENGINE = process.env.ENGINE || "chromium"; process.env.SWEEP = "0";
import {chromium} from "playwright"; import fs from "node:fs";
const {openApp, member, srv} = await import("../tools/build11_audit_shots.mjs");
let bad = 0; const t = (ok, n, x) => { console.log((ok ? "ok   " : "FAIL ") + n + (ok || x == null ? "" : "\n     " + JSON.stringify(x).slice(0, 500))); if (!ok) bad++; };
const b = await chromium.launch(), DIR = process.env.SHOTS; if (DIR) fs.mkdirSync(DIR, {recursive: true});
const go = async (p, s) => { await p.evaluate(s => __t.ev(`go(${JSON.stringify(s)})`), s); await p.waitForTimeout(900); };
const see = (p, s) => p.evaluate(s => [...document.querySelectorAll(s)].filter(e => !e.closest(".pane.off") && e.getClientRects().length).map(e => { const r = e.getBoundingClientRect(); return {t: e.textContent.replace(/\s+/g, " ").trim(), h: r.height, w: r.width, act: e.dataset.act}; }), s);
const wide = p => p.evaluate(() => document.documentElement.scrollWidth - innerWidth), n = async (p, s) => (await see(p, s)).length, A = "#app ";
try {
  for (const theme of ["light", "dark"]) for (const w of theme === "light" ? [320, 393] : [393]){ const {p, ctx, errs} = await openApp(b, {native: true, me: member(), dsf: DIR ? 3 : 1, theme, w}), L = theme + " " + w + ": ", snap = k => DIR && w === 393 && p.screenshot({path: `${DIR}/${k}-${theme}.png`}), cut = [];
    await go(p, "fuel"); const fed = await see(p, A + '.fuel-log .fd-r'), log = await p.evaluate(() => __t.ev("(food[TODAY] || []).map(x => x.name)"));
    t(log.length > 0 && fed.length === log.length && log.every(x => fed.some(f => f.t.includes(x))), L + "Food targets lists every food of the day", [log, fed]);
    t(!await n(p, A + ":is(#food-meal,#food-text,.fform,.fl,.fbtns)"), L + "no drop-down, text box or loose buttons on the page");
    t(await n(p, A + '.fdate [data-act="fday"]') === 2 && await n(p, A + ".macs") === 1 && await n(p, A + '[data-act="doc"][data-k="health"]') === 1 && await n(p, A + '[data-scr="meals"]') >= 1, L + "the day arrows, the targets, Health and safety and Meal prep are still there");
    await p.locator(A + ".fuel-log").evaluate(e => e.scrollIntoView({block: "center"})); await p.waitForTimeout(300); await snap("food-targets"); cut.push(await wide(p));
    await p.locator(A + '.fuel-log [data-act="fday"][data-dir="-1"]').tap(); await p.waitForTimeout(500); await p.locator(A + '.fuel-log [data-act="faddopen"]').tap(); await p.waitForTimeout(900);
    const s = await see(p, ".sheet.fadd"); t(s.length === 1 && /Yesterday/.test(s[0].t) && /arcode/.test(s[0].t) && /hoto/.test(s[0].t), L + "Add food opens for the day being looked at, with every way to add", s);
    await p.locator('.sheet.fadd [data-act="close"]').first().tap(); await p.waitForTimeout(700); await p.locator(A + '.fuel-log [data-act="fday"][data-dir="1"]').tap(); await p.waitForTimeout(500);
    await p.locator(A + '.fuel-log .fd-n').first().tap(); await p.waitForTimeout(900); t(await n(p, ".sheet.fed") === 1, L + "a tap on a food opens Edit food"); await p.locator('.sheet.fed [data-act="close"]').first().tap(); await p.waitForTimeout(700);
    const c0 = await n(p, A + ".fuel-log .fd-r"); await p.evaluate(() => { const x = document.querySelector('#app .pane:not(.off) .fuel-log [data-act="fdel"], #app .fuel-log [data-act="fdel"]'); x.click(); }); await p.waitForTimeout(700); t(await n(p, A + ".fuel-log .fd-r") === c0 - 1, L + "a food can still be removed", c0); await p.evaluate(() => document.querySelectorAll(".toast").forEach(e => e.remove()));
    await go(p, "t-races"); const pr = await see(p, A + ".preds > div"); t(pr.length === 4 && pr.every(x => x.h >= 44 && x.w > w * .7), L + "race predictions: four full rows", pr); await snap("race-predictions"); cut.push(await wide(p));
    await p.evaluate(() => __t.ev("cm.medals = []; cm.medalsAt = Date.now()")); await go(p, "medals"); t(await n(p, A + ".estate") === 1 && /No medals yet/.test((await see(p, A + ".estate"))[0].t), L + "Medals: a calm empty page"); await snap("medals-empty"); cut.push(await wide(p));
    await go(p, "invites"); const iv = (await see(p, "#app .pane:not(.off), #app"))[0].t; t(!/https?:|\?ref=/.test(iv) && await n(p, A + '[data-act="invcopy"]') === 1 && await n(p, A + '[data-act="invite"]') === 1, L + "the invite page: Share and Copy link, no web address", iv.slice(0, 300));
    t(/Joined ?\d/.test(iv) && /Last 7 days ?\d/.test(iv) && /Built a plan ?\d/.test(iv) && /never names or emails/.test(iv), L + "its three numbers and the privacy line are there", iv.slice(0, 400)); await snap("invite-link"); cut.push(await wide(p));
    t(cut.every(x => x <= 0), L + "nothing is cut", cut); t(!errs.length, L + "no page errors", errs); await ctx.close(); }
  { const {p, ctx, errs} = await openApp(b, {native: false, me: member(), dsf: 1}); await go(p, "fuel"); t(await n(p, A + "#food-meal") === 1 && await n(p, A + ".fl") >= 1 && !await n(p, A + ".fuel-log"), "web app: Food targets as before");
    await go(p, "t-races"); t((await see(p, A + ".preds > div")).every(x => x.w < 200), "web app: race predictions as before"); await p.evaluate(() => __t.ev("cm.medals = []; cm.medalsAt = Date.now()")); await go(p, "medals"); t(!await n(p, A + ".estate"), "web app: Medals as before");
    await go(p, "invites"); t(await n(p, A + ".invurl") === 1 && await n(p, A + ".wkstats") === 1, "web app: the invite page as before"); t(!errs.length, "web app: no page errors", errs); await ctx.close(); }
} finally { await b.close(); srv && srv.close && srv.close(); }
console.log(bad ? bad + " FAILED" : "ALL PASS"); process.exit(bad ? 1 : 0);
