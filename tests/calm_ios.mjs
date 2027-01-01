// The iPhone app's calmer screens (Jan 1, 2027): laid out like an iPhone app, with every button the web app has; the web app is unchanged.
// Run: node tests/calm_ios.mjs   (made-up member, mocked API, serves this folder itself). OUT=<folder> keeps pictures.
process.env.ENGINE = process.env.ENGINE || "chromium"; process.env.SWEEP = "0";
import {chromium} from "playwright"; import fs from "node:fs"; import path from "node:path"; import {fileURLToPath} from "node:url";
const {openApp, member, TODAY, srv} = await import("../tools/build11_audit_shots.mjs");
let bad = 0; const t = (ok, n, x) => { console.log((ok ? "ok   " : "FAIL ") + n + (ok || x == null ? "" : "\n     " + JSON.stringify(x).slice(0, 400))); if (!ok) bad++; };
const b = await chromium.launch(), OUT = process.env.OUT;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), ON = fs.readFileSync(ROOT + "/api/wrangler.toml", "utf8").match(/BUILD13_OPEN = "([^"]*)"/)[1].split(",");   // what members really have on
const me = () => { const m = member(); m.features = {...(m.features || {}), ...Object.fromEntries(ON.map(k => [k, true]))}; m.settings = {...(m.settings || {}), tips: ["today", "plan", "food", "training", "activities", "moved"]}; return m; };
const open = (native, o = {}) => openApp(b, {native, me: me(), dsf: 1, ...o});
const tap = (p, s) => p.evaluate(s => { const e = [...document.querySelectorAll(s)].find(e => !e.closest(".pane.off") && e.getClientRects().length); if (e) e.click(); return !!e; }, s);
const tab = async (p, k) => { for (let i = 0; i < 2 && !(await p.evaluate(k => !!document.querySelector(`#tabbar [data-tab="${k}"][aria-current="page"]`), k)); i++){ await tap(p, `#tabbar [data-tab="${k}"]`); await p.waitForTimeout(700); } };   // twice on the smallest iPhones, where the first tap opens the folded bar
const see = (p, s) => p.evaluate(s => [...document.querySelectorAll(s)].filter(e => !e.closest(".pane.off") && e.getClientRects().length).map(e => { const q = e.getBoundingClientRect(); return {x: q.x, y: q.y, r: q.right, w: q.width, h: q.height, t: e.textContent.trim()}; }), s);
const wide = p => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
try {
  { const {p, ctx, errs} = await open(true); await tab(p, "plan");
    const w = async () => (await see(p, ".ci-wk .pv6-sub b"))[0]?.t, w0 = await w(); t(/^Week \d+$/.test(w0), "Plan: the week stands between its arrows", w0);
    t(!(await see(p, ".pv6-top")).length && (await see(p, ".ci-wk .arrow")).length === 2 && (await see(p, ".ci-wk .calbtn")).length === 1 && (await see(p, '.ci-wk [data-act="adjust"]')).length === 1, "Plan: arrows, month and the change button are all there once");
    await tap(p, '.ci-wk .arrow[data-dir="1"]'); await p.waitForTimeout(900); const w1 = await w(); t(+w1.slice(5) === +w0.slice(5) + 1, "Plan: the arrow goes a week on", [w0, w1]); await tap(p, '.ci-wk .arrow[data-dir="-1"]'); await p.waitForTimeout(900);
    await tap(p, ".ci-wk .calbtn"); await p.waitForTimeout(700); t((await see(p, ".pv6-mo")).length === 1 && await w() === "Month", "Plan: the month opens and the arrows say what they move", await w());
    const m0 = (await see(p, ".cal-t"))[0]?.t; await tap(p, '.ci-wk .arrow[data-dir="1"]'); await p.waitForTimeout(700); t(m0 !== (await see(p, ".cal-t"))[0]?.t, "Plan: the arrow goes a month on", m0); await tap(p, ".ci-wk .calbtn"); await p.waitForTimeout(700);
    const eat = await p.evaluate(() => [...document.querySelectorAll(".pv6-day")].filter(e => !e.closest(".pane.off")).map(e => [e.classList.contains("today"), !!e.querySelector(".eat"), e.dataset.date]));
    t(eat.length === 7 && eat.every(([n, e]) => !e || n), "Plan: what to eat shows on today only", eat);
    const other = eat.find(e => !e[0] && e[2] > TODAY) || eat.find(e => !e[0]); await tap(p, `.pv6-day[data-date="${other[2]}"]`); await p.waitForTimeout(600); const e1 = (await see(p, ".sheet.pds .ci-eat"))[0]; t(e1 && /^Eat [\d,]+ cal/.test(e1.t), "Plan: every other day says it in its sheet", e1);
    await tap(p, ".sheet.pds [data-act=close]"); await p.waitForTimeout(500);
    await tab(p, "food"); t((await see(p, ".ci-log .fz-in")).length === 1 && (await see(p, ".ci-log .fz-way")).length === 3, "Food: words, photo, scan and type are in one box", await see(p, ".ci-log .fz-way"));
    t(!(await see(p, ".fz-go")).length, "Food: no send button while the line is empty"); await p.evaluate(() => { const i = document.querySelector("#fz-text"); i.value = "two eggs"; i.dispatchEvent(new Event("input", {bubbles: true})); });
    t((await see(p, ".fz-go")).length === 1, "Food: it shows once there are words"); t((await see(p, '.fz-rec [data-act="faddopen"]')).length === 1, "Food: all the ways to add are still one tap away");
    await tab(p, "activities"); t(!(await see(p, ".a6-add")).length && (await see(p, ".nv-add")).length === 1, "Activities: one plus on the screen");
    const all = (await see(p, '[data-act="actopen"]')).length; await p.selectOption("#ci-filt", "lift"); await p.waitForTimeout(400); const n = (await see(p, '[data-act="actopen"]')).length, lab = (await see(p, ".ci-pop span"))[0]?.t;
    t(lab === "Strength" && n < all, "Activities: Apple's menu filters the list", [all, n, lab]); await p.selectOption("#ci-filt", "all"); await p.waitForTimeout(400);
    await tap(p, '[data-act="actopen"]'); await p.waitForTimeout(900); const st = (await see(p, ".astats"))[0], mp = (await see(p, ".amap"))[0]; t(st && (!mp || st.y < mp.y), "A workout: the numbers come before the map", [st, mp]);
    t(!(await see(p, ".askrow")).length, "A workout: no loose links under the title"); t(!errs.length, "no errors", errs); await ctx.close(); }
  for (const w of [320, 375, 430]) for (const theme of ["dark", "light"]){ const {p, ctx, errs} = await open(true, {w, theme}); const out = [];
    for (const k of ["food", "plan", "training", "activities"]){ await tab(p, k); const o = await wide(p); if (o > 0) out.push([k, o]); if (k === "plan"){ const a = (await see(p, ".ci-wk > :is(.arrow,.pv6-sub,.calbtn,.pv6-adj)")); for (let i = 1; i < a.length; i++) if (a[i].x < a[i - 1].r - 1) out.push(["plan overlap", a[i].t]); if (a.at(-1).r > w) out.push(["plan cut", a.at(-1)]); }
      if (OUT) await p.screenshot({path: `${OUT}/${k}-${w}-${theme}.png`}); }
    t(!out.length && !errs.length, w + " wide, " + theme + ": nothing is cut or overlaps", [out, errs]); await ctx.close(); }
  // every page behind a tab: headings line up with the page's title, and the zone and pace boxes show their whole number
  for (const theme of ["dark", "light"]){ const {p, ctx, errs} = await open(true, {theme}), off = []; for (const k of await p.evaluate(() => Object.keys(__t.SCR_T))){ await p.evaluate(k => { __t.scr = k; __t.render(); }, k); await p.waitForTimeout(120);
      off.push(...await p.evaluate(k => [...document.querySelectorAll("#app .card:not(.invc):has(> .card-h:first-child) > .card-h > .lbl")].filter(e => !e.closest(".pane.off") && e.getClientRects().length).map(e => { const r = document.createRange(); r.selectNodeContents(e); return [k, e.textContent.slice(0, 20), Math.round(r.getBoundingClientRect().left)]; }).filter(x => x[2] !== 16), k));
      if (/^set-(hr|paces)$/.test(k)) off.push(...await p.evaluate(() => { const c = document.createElement("canvas").getContext("2d"); return [...document.querySelectorAll("#app .zp,#app [id^=pz-]")].filter(e => e.getClientRects().length).map(e => { const s = getComputedStyle(e); c.font = s.fontWeight + " " + s.fontSize + " " + s.fontFamily; return [e.id || "zone", c.measureText(e.value || e.placeholder).width, e.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight)]; }).filter(x => x[1] > x[2]); })); }
    t(!off.length && !errs.length, theme + ": every page's headings line up and every number fits its box", [off, errs]); await ctx.close(); }
  { const {p, ctx} = await open(false); await tab(p, "plan"); const a = await see(p, ".ci-wk"), c = await see(p, ".pv6-top"); await tab(p, "food"); const f = await see(p, ".ci-log"); await tab(p, "activities");
    t(!a.length && c.length === 1 && !f.length && !(await see(p, "#ci-filt")).length && (await see(p, ".afilt button")).length > 2 && (await see(p, ".a6-add")).length === 1, "the web app keeps its own look"); await ctx.close(); }
} catch(e){ t(false, "the test ran to its end", String(e.stack).slice(0, 380)); }
console.log(bad ? bad + " FAILED" : "ALL PASS"); await b.close(); srv.close(); process.exit(bad ? 1 : 0);
