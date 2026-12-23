// Dragging a day and swapping two weeks in the app (Dec 23, 2026, Build 13, held: docs/build13-preview.md). A fake member on Wed Dec 9, 2026.
//   1 drag: hold a day on the Plan tab, the menu opens as before; keep holding and move, let go on another day of the week: they trade places,
//     one PUT /api/profile with one ordinary swap, and Undo puts it back
//   2 letting go off a day, or where it started, changes nothing; a finished day takes no drop; the page can follow the finger down
//   3 a drop Move would warn about opens the Move sheet with that day picked, and nothing is saved until they confirm
//   4 a hold without moving keeps the menu; a quick swipe still scrolls
//   5 swap two weeks: one line on Adjust plan, two wheels, the numbers shown are the plan's after the swap; Swap saves, lands on the week, Undo
//     puts it back; unsaved edits on the page come first; weeks that can't trade say why
//   6 held: with the features off there is no line and holding then moving does nothing new
//   7 fits at 320 and 393 wide, text 1x and 1.75x, dark and light
// Run: node tests/plan_drag_swap_app.mjs   (SHOTS=<dir> for pictures)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
import {createRequire} from "node:module"; createRequire(import.meta.url)("../plan.js"); const HP = globalThis.HP;
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), ".."), SHOTS = process.env.SHOTS || "";
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".woff2": "font/woff2"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html"; const f = path.join(root, p); if (!f.startsWith(root)){ r.writeHead(404); r.end(); return; }
  fs.readFile(f, (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); });
await new Promise(r => srv.listen(0, "127.0.0.1", r)); const ORIGIN = "http://127.0.0.1:" + srv.address().port;
const FONT_CSS = fs.readFileSync(path.join(root, "ios", "fonts", "fonts.css"), "utf8").replace(/url\(fonts\//g, "url(" + ORIGIN + "/ios/fonts/");
const today = "2026-12-09", add = HP.addDays, J = JSON.stringify;
const PROF = {name: "Alex", goal: "half", raceDate: add(today, 88), goalSec: 6300, weekly: 24, longest: 8, prDist: "10k", prSec: 2880, days: [0, 2, 5, 6], longDay: 6, lifts: 2, liftDays: [1, 4], liftExp: "Some", ownWeek: 1,
  weight: 168, heightIn: 69, age: 31, sex: "f", start: "2026-12-07", built: "2026-12-21", pv: HP.PLAN_V, autoAdj: false};
let bad = 0; const t = (ok, name, x) => { console.log((ok ? "ok   " : "FAIL ") + name + (ok || x == null ? "" : " :: " + (typeof x === "string" ? x : J(x)).slice(0, 400))); if (!ok) bad++; };
const b = await chromium.launch();
async function open(o = {}){
  const ctx = await b.newContext({viewport: {width: o.w || 393, height: o.h || 852}, isMobile: true, hasTouch: true, deviceScaleFactor: SHOTS ? 2 : 1, timezoneId: "America/New_York", locale: "en-US"});
  await ctx.clock.setFixedTime(new Date(today + "T14:00:00Z"));
  await ctx.addInitScript(([th, sc]) => { for (const [k, v] of Object.entries({"hp-token": "test", "hy-new": "9999", "hy-nask": String(Date.now()), "hy-nonew": "1", "hy-theme": th})) localStorage.setItem(k, v);
    if (sc !== 1) addEventListener("DOMContentLoaded", () => { document.documentElement.style.fontSize = (16 * sc) + "px"; }); }, [o.theme || "dark", o.scale || 1]);
  const p = await ctx.newPage(), puts = []; p.on("pageerror", e => t(false, "page error", e.stack));
  await p.route(/fonts\.googleapis\.com/, r => r.fulfill({contentType: "text/css", body: FONT_CSS}));
  await p.route(/fonts\.gstatic|tile\.|open-meteo|posthog|facebook|googletagmanager/, r => r.abort());
  await p.route(/workers\.dev|api\.milesetapp\.com|api\.hybrdrunning\.com/, r => { const q = r.request(), u = new URL(q.url());
    if (u.pathname === "/api/me") return r.fulfill({json: {user: {id: "u1", name: "Alex", email: "a@t.test", terms_at: "2026-11-01T10:00:00Z", created: add(today, -20)}, profile: {...PROF, ...o.profile}, activities: [], done: ["2026-12-07-0", "2026-12-08-0"],
      features: o.off ? {} : {weekswap: true, dragday: true}, strava: {available: true, connected: false}, garmin: {available: true, connected: false}, push: {key: "x", devices: 0}, settings: {tz: "America/New_York", units_pref: "imperial"}}});
    if (q.method() === "PUT" && u.pathname === "/api/profile") puts.push(JSON.parse(q.postData()).profile);
    return r.fulfill({json: {ok: true}}); });
  await p.goto(ORIGIN + "/#plan"); await p.waitForSelector(".pane:not(.off) .pv6-day", {timeout: 20000}); await p.waitForFunction(() => !document.querySelector("#splash"), null, {timeout: 15000}); await p.waitForTimeout(900);
  await p.evaluate(() => document.querySelectorAll(".back").forEach(x => x.remove()));
  const cdp = await ctx.newCDPSession(p), T = (type, x, y) => cdp.send("Input.dispatchTouchEvent", {type, touchPoints: type === "touchEnd" ? [] : [{x, y}]});
  const row = d => p.evaluate(d => { const e = document.querySelector('.pane:not(.off) .pv6-day[data-date="' + d + '"]'), r = e.getBoundingClientRect(); return {x: r.left + 90, y: r.top + r.height / 2, top: r.top, h: r.height, text: e.innerText}; }, d);
  const show = async d => { await p.evaluate(d => { document.querySelector('.pane:not(.off) .pv6-day[data-date="' + d + '"]').scrollIntoView({block: "center", behavior: "instant"}); }, d); await p.waitForTimeout(250); };
  const drag = async (from, to, mid) => { await show(from); const a = await row(from); await T("touchStart", a.x, a.y); await p.waitForTimeout(620); if (mid === "hold") return a;
    let y = a.y; if (!to) for (const k of [20, 50, 80, 50, 20]){ await T("touchMove", a.x + 2, a.y + k); await p.waitForTimeout(16); }
    const end = async () => to ? (await row(to)).y : a.y + 4;
    for (let i = 0; i < 90; i++){ const z = await end(), aim = Math.max(118, Math.min((o.h || 852) - 150, z)), s = aim - y; if (Math.abs(z - y) < 3) break; y += Math.sign(s) * Math.min(24, Math.abs(s)); await T("touchMove", a.x + 2, y); await p.waitForTimeout(16); }
    await p.waitForTimeout(120); if (mid) await mid(y); await T("touchEnd"); await p.waitForTimeout(700); };
  return {ctx, p, puts, T, row, drag, show, text: s => p.innerText(s)};
}
const tapIn = (p, sel) => p.evaluate(s => { const e = [...document.querySelectorAll(s)].find(x => !x.closest(".pane.off,.back.out")); if (!e) throw new Error("no " + s); e.click(); }, sel);
const wheel = (p, n, txt) => p.evaluate(([n, txt]) => { const w = document.querySelectorAll(".back:not(.out) .eds .wh")[n], i = [...w.children].findIndex(e => e.textContent === txt); if (i < 0) throw new Error("not on the wheel: " + txt); w.scrollTop = i * 36; w.dispatchEvent(new Event("scroll")); }, [n, txt]).then(() => p.waitForTimeout(250));
const side = p => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
const shot = async (s, n) => { if (SHOTS){ fs.mkdirSync(SHOTS, {recursive: true}); await s.p.screenshot({path: path.join(SHOTS, n + ".png")}); } };
const plan = HP.buildPlan(PROF, today), titles = d => HP.dayOf(plan, d).sessions.map(s => s.title).join(" + ") || "Rest";
console.log("this week: " + plan.weeks[HP.weekIdx(plan, today)].days.map(d => d.date.slice(8) + " " + titles(d.date)).join(" | "));
const D = k => add("2026-12-07", k), clean = (a, z) => !HP.swapCheck(plan, a, z).length;
const wk = [2, 3, 4, 5, 6].map(D), pair = wk.flatMap(a => wk.map(z => [a, z])).find(([a, z]) => a !== z && titles(a) !== "Rest" && titles(a) !== titles(z) && clean(a, z)), warnPair = wk.flatMap(a => wk.map(z => [a, z])).find(([a, z]) => a !== z && titles(a) !== "Rest" && !clean(a, z));
{ const s = await open(), [a, z] = pair, ra = (await s.row(a)).text, rz = (await s.row(z)).text;
  let over = null; await s.drag(a, z, async () => { over = await s.p.evaluate(() => ({ghost: !!document.querySelector(".dg-g"), to: (document.querySelector(".dg-to") || {dataset: {}}).dataset.date, menu: !!document.querySelector("#lpm")})); await shot(s, "drag-dark"); });
  t(over.ghost && over.to === z && !over.menu, "the day follows the finger, the day under it is marked, the menu is gone", over);
  t(s.puts.length === 1 && J(s.puts[0].swaps) === J([[a, z]]) && !s.puts[0].autoMv, "one save, one ordinary moved day", s.puts.map(x => x.swaps));
  t((await s.row(z)).text.includes(ra.split("\n")[1]) && /Moved from/.test((await s.row(z)).text), "the workout is on the new day", (await s.row(z)).text);
  t(await s.p.evaluate(() => !document.querySelector(".dg-g,.dg-on,.dg-src,.dg-to,.dg-ok,.back")), "nothing left on the screen");
  await shot(s, "dropped-dark"); await tapIn(s.p, ".toast button"); await s.p.waitForTimeout(400);
  t((await s.row(a)).text === ra && (await s.row(z)).text === rz && !s.puts.at(-1).swaps, "Undo puts both days back");
  const n = s.puts.length; let went = null; await s.drag(a, null, async () => { went = await s.p.evaluate(() => !!document.querySelector(".dg-g") && !document.querySelector(".dg-to")); }); t(went && s.puts.length === n && !(await s.p.$("#lpm")) && !(await s.p.$(".dg-g")) && !(await s.p.$(".back")), "let go where it started: nothing changes, no sheet opens");
  let m = null; await s.drag(a, D(1), async () => { m = await s.p.evaluate(() => !!document.querySelector(".dg-g") && !document.querySelector(".dg-to")); }); t(m && s.puts.length === n, "a finished day takes no drop");
  const h = await s.drag(a, null, "hold"); t(await s.p.evaluate(() => /Move this workout/.test((document.querySelector("#lpm") || {innerText: ""}).innerText)), "holding still opens the same menu as before");
  await s.T("touchEnd"); await s.p.waitForTimeout(250); t(!!(await s.p.$("#lpm")), "and it stays when the finger lifts"); await s.p.keyboard.press("Escape"); await s.p.waitForTimeout(300);
  await s.show(D(3)); const y0 = await s.p.evaluate(() => scrollY), r = await s.row(D(3)); await s.T("touchStart", r.x, r.y); for (let i = 1; i < 9; i++){ await s.T("touchMove", r.x, r.y - i * 20); await s.p.waitForTimeout(16); } await s.T("touchEnd"); await s.p.waitForTimeout(400);
  t(await s.p.evaluate(() => scrollY) > y0 + 40 && !(await s.p.$("#lpm")) && s.puts.length === n, "a quick swipe still scrolls", [y0, await s.p.evaluate(() => scrollY)]); await s.ctx.close(); }
if (warnPair){ const s = await open({h: 640}), [a, z] = warnPair; await s.drag(a, z);
  const x = await s.p.evaluate(() => { const e = document.querySelector(".back:not(.out) .mvs"); return e && {txt: e.innerText, pick: (e.querySelector('.mvd[aria-pressed="true"]') || {dataset: {}}).dataset.d}; });
  t(x && x.pick === z && HP.swapCheck(plan, a, z).some(w => x.txt.includes(w)) && !s.puts.length, "a drop with a warning opens Move with that day picked, nothing saved yet", x || "no sheet"); await shot(s, "warn-dark");
  await tapIn(s.p, '.back [data-act="mvpick"]'); await s.p.waitForTimeout(400); t(J((s.puts[0] || {}).swaps) === J([[a, z]]), "Move there saves it"); await s.ctx.close(); }
else t(false, "a pair with a warning to test");
{ const s = await open(); await tapIn(s.p, '[data-act="adjust"]'); await s.p.waitForSelector('.ed [data-act="gp-weeks"]'); await s.p.waitForTimeout(500);
  t(await s.p.evaluate(() => document.querySelectorAll('.ed [data-act="gp-weeks"]').length) === 1, "one line on Adjust plan");
  await tapIn(s.p, '[data-act="gp-weeks"]'); await s.p.waitForTimeout(500); const n0 = await s.text(".back:not(.out) .eds"); t(/Swap two weeks/.test(n0) && /instead of/.test(n0), "the sheet says what each week becomes", n0);
  const at = await s.p.evaluate(() => [...document.querySelectorAll('.back:not(.out) .eds .wh')].map(w => [...w.children].findIndex(e => e.getAttribute("aria-selected") === "true"))); t(at[0] < at[1], "it opens with the earlier week first", at);
  const W = plan.weeks.filter(w => w.start > today && !HP.weekSwapCheck(plan, w.start, add(w.start, 7), today).no), A = W[0].start, B = add(A, 7), rng = d => { const e = add(d, 6), [m, x] = HP.fmtD(d).split(" "), [n, y] = HP.fmtD(e).split(" "); return m === n ? m + " " + x + "–" + y : m + " " + x + " – " + n + " " + y; }, lab = [rng(A), rng(B)];
  await wheel(s.p, 0, lab[0]); await wheel(s.p, 1, lab[0]); t(/Pick two different weeks/.test(await s.text("#eds-n")), "the same week twice says so"); await tapIn(s.p, '[data-act="gp-done"]'); await s.p.waitForTimeout(200); t(!s.puts.length && !!(await s.p.$(".back:not(.out) .eds")), "and can't be swapped");
  await wheel(s.p, 1, lab[1]); const after = HP.buildPlan(HP.swapWeeks(PROF, A, B), today), i = HP.weekIdx(after, A), n1 = await s.text("#eds-n"), mi = [plan, after].flatMap(q => [q.weeks[i].miles, q.weeks[i + 1].miles]);
  t(n1.includes(lab[0] + ": " + mi[2] + " mi instead of " + mi[0]) && n1.includes(lab[1] + ": " + mi[3] + " mi instead of " + mi[1]), "the numbers are the plan's own after the swap", n1);
  await tapIn(s.p, '[data-act="gp-done"]'); await s.p.waitForTimeout(1000);
  t(s.puts.length === 1 && J(s.puts[0].swaps) === J([[A, B, "w"]]) && s.puts[0].built === PROF.built, "Swap saves only the trade; the plan isn't rebuilt", s.puts[0] && [s.puts[0].swaps, s.puts[0].built]);
  t(!(await s.p.$(".ed")) && (await s.text(".pane:not(.off) .pv6-sub")).includes(lab[0].split("–")[0]) && (await s.text(".pane:not(.off) .pv6-num")).includes(String(mi[2])), "it lands on the week, with its new miles", await s.text(".pane:not(.off) .pv6-num"));
  const tb = await s.p.evaluate(() => ({t: document.querySelector(".toast").getBoundingClientRect().bottom, n: document.querySelector(".pane:not(.off) .pv6-num").getBoundingClientRect().top})); t(tb.t < 90 && tb.t < tb.n, "the message sits at the top, clear of the week's numbers", tb);
  t(!/Moved from/.test(await s.text(".pane:not(.off) .pv6-days")), "no day wrongly says it was moved"); await tapIn(s.p, ".toast button"); await s.p.waitForTimeout(400); t(!s.puts.at(-1).swaps, "Undo puts the weeks back");
  await tapIn(s.p, '[data-act="adjust"]'); await s.p.waitForSelector('.ed [data-act="gp-weeks"]'); await s.p.waitForTimeout(500); await tapIn(s.p, '.ed-d.lift[aria-pressed="true"]'); await s.p.waitForTimeout(200); await tapIn(s.p, '[data-act="gp-weeks"]'); await s.p.waitForTimeout(300);
  t(!(await s.p.$(".back:not(.out) .eds")) && /Update my plan first/.test(await s.text(".toast")), "unsaved edits come first"); await s.ctx.close(); }
{ const s = await open({off: true}), [a, z] = pair; await s.drag(a, z); t(!s.puts.length && !(await s.p.$(".dg-g")), "held: dragging does nothing"); await s.p.evaluate(() => { const l = document.querySelector("#lpm"); if (l) l.remove(); });
  await tapIn(s.p, '[data-act="adjust"]'); await s.p.waitForSelector(".ed"); await s.p.waitForTimeout(500); t(!(await s.p.$('[data-act="gp-weeks"]')), "held: no line on Adjust plan"); await s.ctx.close(); }
for (const o of [{w: 320, h: 568}, {w: 320, h: 568, scale: 1.75, theme: "light"}, {w: 393, theme: "light"}, {w: 393, scale: 1.75}, {w: 393}]){
  const s = await open(o), n = [o.w, o.scale || 1, o.theme || "dark"].join("-"); let g = null; await s.drag(pair[0], pair[1], async () => { g = await s.p.evaluate(() => { const r = document.querySelector(".dg-g"); if (!r) return null; const q = r.getBoundingClientRect(); return q.left >= 0 && q.right <= innerWidth + 1; }); if (o.theme === "light" && !o.scale) await shot(s, "drag-light"); });
  t(g && await side(s.p) && s.puts.length === 1, n + ": the dragged day fits and lands", [g, s.puts.length]); if (o.theme === "light" && !o.scale) await shot(s, "dropped-light");
  await s.p.evaluate(() => document.querySelectorAll(".toast").forEach(x => x.remove()));   // the drag's own message, so it isn't in the next pictures
  await tapIn(s.p, '[data-act="adjust"]'); await s.p.waitForSelector('.ed [data-act="gp-weeks"]'); await s.p.waitForTimeout(500); await s.p.evaluate(() => document.querySelector('[data-act="gp-weeks"]').scrollIntoView({block: "center"})); await s.p.waitForTimeout(700); if (o.w === 393 && !o.scale) await shot(s, "adjust-" + (o.theme || "dark"));
  await tapIn(s.p, '[data-act="gp-weeks"]'); await s.p.waitForTimeout(600); const f = await s.p.evaluate(() => { const e = document.querySelector(".back:not(.out) .eds"), r = e.getBoundingClientRect(), cut = [...e.querySelectorAll('.wh-i[aria-selected="true"]')].some(x => x.scrollWidth > x.clientWidth + 1); return {in: r.left >= 0 && r.right <= innerWidth + 1, cut}; });
  t(f.in && !f.cut && await side(s.p), n + ": the week sheet fits", f); if (o.w === 393 && !o.scale) await shot(s, "weeks-" + (o.theme || "dark")); if (o.w === 393 && !o.scale){ await tapIn(s.p, '[data-act="gp-done"]'); await s.p.waitForTimeout(1200); await shot(s, "swapped-" + (o.theme || "dark")); } await s.ctx.close(); }
await b.close(); srv.close(); console.log(bad ? bad + " problems" : "ALL PASS"); process.exit(bad ? 1 : 0);
