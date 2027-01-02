// Apple's own tab bar in the iPhone app (Jan 1, 2027, held as `applebar`): our bar stays in charge, unseen; Apple's copies it and its taps
// press ours. Here a stand-in answers for the iPhone. Run: node tests/apple_bar.mjs   (made-up member, mocked API, serves this folder itself)
process.env.ENGINE = process.env.ENGINE || "chromium"; process.env.SWEEP = "0";
import {chromium} from "playwright";
const {openApp, member, srv} = await import("../tools/build11_audit_shots.mjs");
let bad = 0; const t = (ok, n, x) => { console.log((ok ? "ok   " : "FAIL ") + n + (ok || x == null ? "" : "\n     " + JSON.stringify(x).slice(0, 500))); if (!ok) bad++; };
const b = await chromium.launch(), NEW = b.newContext.bind(b); let answer = "on";
b.newContext = async o => { const c = await NEW(o); await c.addInitScript(a => { window.__b = {setup: 0, sync: [], gone: 0, tap: null, tabs: null}; if (a === "none") return; const go = () => { const C = window.Capacitor; if (!C || !C.Plugins) return;
  C.Plugins.MilesetBar = {addListener: (k, f) => { if (k === "tap") window.__b.tap = f; return {remove(){}}; }, setup: async o => { __b.setup++; __b.tabs = o.tabs; if (a === "throw") throw new Error("no"); return {on: a === "on"}; }, sync: async o => { __b.sync.push({...o, sp: !!document.getElementById("splash")}); return {on: true}; }, remove: async () => { __b.gone++; }}; };
  let v; Object.defineProperty(window, "Capacitor", {configurable: true, get: () => v, set: x => { v = x; go(); }}); }, answer); return c; };
const me = (on = true) => { const m = member(); m.features = {...(m.features || {}), simple: true, nav: true, clean: true, ask: true, applebar: on}; m.ai = {on: true, asked: true, needs: false, available: true}; m.settings = {...(m.settings || {}), tips: ["today", "plan", "food", "training", "activities", "moved"]}; return m; };
const open = async (a, o = {}) => { answer = a; const x = await openApp(b, {native: true, me: me(o.on), dsf: 1, ...o}); await x.p.waitForTimeout(700); return x; };
const last = p => p.evaluate(() => __b.sync[__b.sync.length - 1]), cls = p => p.evaluate(() => [document.documentElement.classList.contains("apb"), document.documentElement.classList.contains("apb-in"), document.getElementById("tabbar").getAttribute("aria-hidden"), getComputedStyle(document.querySelector("#tabbar [data-tab]")).opacity]);
const press = async (p, k) => { await p.evaluate(k => __b.tap({tab: k}), k); await p.waitForTimeout(700); }, on = p => p.evaluate(() => document.querySelector('#tabbar [aria-current="page"]')?.dataset.tab);
const hit = async (p, s) => { await p.evaluate(s => { const e = [...document.querySelectorAll(s)].find(e => !e.closest(".pane.off") && e.getClientRects().length); if (!e) throw new Error("not on screen: " + s); e.click(); }, s); await p.waitForTimeout(700); };
try {
  for (const theme of ["dark", "light"]){ const {p, ctx, errs} = await open("on", {theme}); const T = await p.evaluate(() => __b.tabs.map(x => [x.id, x.title, x.icon.length])), q = await last(p), r = await p.evaluate(() => { const r = document.getElementById("tabbar").getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; });
    t(T.map(x => x[1]).join() === "Today,Plan,Food,Progress,Activities" && T.every(x => x[2] > 400), theme + ": Apple's bar gets our five tabs and icons", T);
    t(q.shown && !q.folded && q.tab === "today" && [q.x, q.y, q.w, q.h].join() === r.join(), theme + ": it lies exactly on ours", [q, r]); t(JSON.stringify(await cls(p)) === '[true,true,"true","0"]', theme + ": ours is unseen, and VoiceOver finds one bar", await cls(p));
    t(!await p.evaluate(() => __b.sync.some(x => x.sp && x.shown)), theme + ": nothing of it over the opening screen");
    const ink = await p.evaluate(async () => { const out = []; for (const x of __b.tabs){ const i = new Image(); i.src = x.icon; await i.decode(); const c = document.createElement("canvas"); c.width = c.height = 78; const g = c.getContext("2d"); g.drawImage(i, 0, 0); const d = g.getImageData(0, 0, 78, 78).data; let n = 0; for (let j = 3; j < d.length; j += 4) if (d[j] > 128) n++; out.push(n); } return out; });
    t(ink.every(n => n > 200 && n < 3200), theme + ": the icons are lines, not blocks", ink);
    for (const k of ["plan", "food", "training", "activities", "today"]){ await press(p, k); const z = await last(p); t(await on(p) === k && z.tab === k && z.shown, theme + ": a tap on " + k + " opens it", [await on(p), z]); }
    t(!errs.length, theme + ": no errors", errs); await ctx.close(); }
  { const {p, ctx, errs} = await open("on"); const gone = async n => { const z = await last(p); t(!z.shown && (await cls(p))[3] === "0" && z.w > 0, n + ": Apple's bar steps aside, and ours doesn't take its place", [z, await cls(p)]); }, back = async n => { const z = await last(p); t(z.shown, n + " closed: it's back", z); };
    await hit(p, ".nv-add"); await gone("the + menu"); await p.evaluate(() => document.querySelector(".nv-s").click()); await p.waitForTimeout(700); await back("the + menu");
    await hit(p, "#askbar"); await p.waitForTimeout(500); t(!(await last(p)).shown, "the coach: Apple's bar steps aside", await last(p)); await p.keyboard.press("Escape"); await p.waitForTimeout(900); await back("the coach");
    await press(p, "food"); await hit(p, '[data-act="faddopen"]'); await gone("Add food"); await hit(p, ".fadd [data-act=close], .fadd .fa-tb"); await p.waitForTimeout(700); await back("Add food");
    await p.evaluate(() => { const i = document.createElement("input"); i.id = "kbtest"; document.body.appendChild(i); i.focus({preventScroll: true}); }); for (let i = 0; i < 20 && (await last(p)).shown; i++) await p.waitForTimeout(50); t(!(await last(p)).shown, "the keyboard: Apple's bar steps aside"); await p.evaluate(() => document.getElementById("kbtest").blur()); await p.waitForTimeout(300); await back("the keyboard");
    await press(p, "plan"); await p.evaluate(() => { dispatchEvent(new Event("wheel")); scrollTo(0, 60); }); await p.waitForTimeout(120); await p.evaluate(() => { dispatchEvent(new Event("wheel")); scrollTo(0, 300); }); await p.waitForTimeout(800);
    t((await last(p)).folded, "scrolling down folds it, as ours does", await last(p)); await press(p, "plan"); t(!(await last(p)).folded && await on(p) === "plan", "a tap on the round button opens it again", await last(p));
    const n = await p.evaluate(() => __b.sync.length); await p.waitForTimeout(2500); t(await p.evaluate(() => __b.sync.length) - n < 2, "a still screen sends nothing", await p.evaluate(n => __b.sync.slice(n), n));
    t(!errs.length, "no errors", errs); await ctx.close(); }
  for (const [a, o, n] of [["off", {}, "an older iPhone"], ["throw", {}, "an iPhone that doesn't answer"], ["none", {}, "an app without the part"], ["on", {on: false}, "the switch off"], ["on", {w: 320, h: 568}, "the smallest iPhone"], ["on", {native: false}, "the web app"]]){
    const {p, ctx, errs} = await open(a, o); const c = await cls(p); t(!c[0] && !c[1] && c[2] === null && c[3] !== "0" && !(await p.evaluate(() => __b.sync.length)) && !errs.length, n + ": our own bar, as it is now", [c, errs]); await ctx.close(); }
} catch(e){ t(false, "the test ran to its end", String(e.stack).slice(0, 500)); }
console.log(bad ? bad + " FAILED" : "ALL PASS"); await b.close(); srv.close(); process.exit(bad ? 1 : 0);
