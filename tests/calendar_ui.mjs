// Month calendar (Dec 10, 2026): the Plan header's calendar button, the month screen, and its ••• sheet.
// Mocks the API in the browser. Checks: the button; the screen; the grid (first weekday, day count, marks); months by arrows and by a
// touch swipe; the month and year picker; Today; tapping a day lands on Plan at that day; the ••• sheet with its six rows; Pause opens
// the time-off sheet; busy days, events and the goal race save the right profile; Move opens the move sheet; the key toggle; weekly totals.
// HP.cleanBusy / HP.cleanEvents come from plan.js (Part 2); if the page lacks them, a test-only shim stands in.
// Run: node tests/calendar_ui.mjs  (serves this folder itself). SHOTS=<dir> saves phone screenshots (SHOTS_DARK=1 for dark, W=320 for width).
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const PORT = 8131;
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(PORT);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const iso = x => x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0");
const today = iso(new Date()), add = (d, n) => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + n); return iso(x); };
const dw = d => (new Date(d + "T12:00:00").getDay() + 6) % 7, monday = add(today, -dw(today));
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const monthOf = d => MONTHS[+d.slice(5, 7) - 1] + " " + d.slice(0, 4);
const allDays = [0, 1, 2, 3, 4, 5, 6].filter(d => d !== dw(add(today, 1)));
const prof = {name: "Casey", goal: "half", raceDate: add(monday, 7 * 14 + 6), weekly: 20, longest: 8, prDist: "none", days: allDays, longDay: dw(add(today, 2)), lifts: 2, liftExp: "Some", weight: 170, start: add(monday, -14), built: add(monday, -14), pv: 2};
// PREFILL=1 (screenshots only): a busy day and an added race this month, so the grid shows their marks. The save checks expect an empty start.
if (process.env.PREFILL){ prof.busy = [add(today, 5)]; prof.events = [{date: add(today, 9), name: "Jingle 5K"}]; }
const me = (profile, extra) => ({user: {id: "u1", name: "Casey Runner", email: "u1@t.test", terms_at: "2026-11-01T10:00:00Z"}, profile, activities: [], done: [add(today, -9) + "-0"], features: {},
  strava: {available: true, connected: false}, garmin: {available: true, connected: false}, push: {key: "", devices: 0}, ...extra});
const W = +process.env.W || 390, DARK = !!process.env.SHOTS_DARK;
const b = await chromium.launch();
async function open(j, o = {}){
  const ctx = await b.newContext({viewport: {width: W, height: 844}, hasTouch: true, deviceScaleFactor: process.env.SHOTS ? 2 : 1, ...o}), p = await ctx.newPage(), puts = [];
  p.on("pageerror", e => { console.log("FAIL page error: " + e.message); bad++; });
  await ctx.addInitScript(dark => { try { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-ck-" + new Date().toISOString().slice(0, 10), "1"); localStorage.setItem("hy-theme", dark ? "dark" : "light"); } catch(e){}
    // test-only stand-ins for plan.js's Part 2 cleaners, when the page's plan.js does not have them yet
    addEventListener("DOMContentLoaded", () => { const H = window.HP; if (!H) return;
      if (!H.cleanBusy) H.cleanBusy = l => [...new Set((Array.isArray(l) ? l : []).filter(x => /^\d{4}-\d{2}-\d{2}$/.test(x)))].sort().slice(0, 120);
      if (!H.cleanEvents) H.cleanEvents = l => (Array.isArray(l) ? l : []).filter(x => x && /^\d{4}-\d{2}-\d{2}$/.test(x.date) && String(x.name || "").trim()).map(x => ({date: x.date, name: String(x.name).trim().slice(0, 40)})).sort((a, c) => a.date.localeCompare(c.date)).slice(0, 20); }); }, DARK);
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => { const u = new URL(r.request().url()).pathname;
    if (u === "/api/profile" && r.request().method() === "PUT") puts.push(JSON.parse(r.request().postData()));
    return r.fulfill({json: u === "/api/me" ? j : u === "/api/founding" ? {left: 80, max: 100, members: 20} : {ok: true}}); });
  await p.goto("http://localhost:" + PORT + "/");
  await p.waitForSelector("#tabbar", {timeout: 15000});
  await p.waitForFunction(() => !document.querySelector("#splash:not(.out)"), null, {timeout: 8000}).catch(() => {}); await p.waitForTimeout(900);
  await p.click('#tabbar [data-tab="plan"]'); await p.waitForTimeout(400);
  return {p, ctx, puts};
}
const txt = (p, sel) => p.$eval(sel, e => e.innerText).catch(() => "");
const title = p => txt(p, ".cal-t span");
const swipe = async (p, ctx, dx) => { const cdp = await ctx.newCDPSession(p), r = await p.$eval(".cal-vp", e => { const q = e.getBoundingClientRect(); return {x: q.left + q.width / 2, y: q.top + 120}; });
  const pt = x => [{x, y: r.y, id: 1}]; await cdp.send("Input.dispatchTouchEvent", {type: "touchStart", touchPoints: pt(r.x)});
  for (let i = 1; i <= 6; i++){ await cdp.send("Input.dispatchTouchEvent", {type: "touchMove", touchPoints: pt(r.x + dx * i / 6)}); await p.waitForTimeout(16); }
  await cdp.send("Input.dispatchTouchEvent", {type: "touchEnd", touchPoints: []}); await p.waitForTimeout(600); };
const SH = process.env.SHOTS, shot = async (p, name) => { if (SH) await p.screenshot({path: SH + "/" + name + (DARK ? "-dark" : "-light") + (W !== 390 ? "-" + W : "") + ".png"}); };
// Plan v6 opens the month in place of its week row, and the Calendar screen from there (Dec 21, tests/plan_calendar.mjs); the Plan pane stays in the page behind the Calendar screen, so its
// copy is taken out here and every check below reads the Calendar screen alone
const dropPlanCal = p => p.evaluate(() => document.querySelectorAll(".pane.off .pv6-mo").forEach(e => e.remove()));
const openCal = async p => { if (!(await p.$('.pane:not(.off) .pv6-mo, .view .pv6-mo'))){ await p.click('.weekhead-card .calbtn'); await p.waitForTimeout(600); } await p.click('.pv6-mo [data-act="calopen"]'); await p.waitForTimeout(150); await dropPlanCal(p); await p.waitForSelector(".cal-track", {timeout: 4000}); await p.waitForTimeout(450); await dropPlanCal(p); };
const openMenu = async p => { await p.click('[data-act="calmenu"]'); await p.waitForSelector(".sheet.calm", {timeout: 3000}); await p.waitForTimeout(350); };
const nextTitle = d => { const x = new Date(d + "T12:00:00"); x.setDate(1); x.setMonth(x.getMonth() + 1); return monthOf(iso(x)); };
const prevTitle = d => { const x = new Date(d + "T12:00:00"); x.setDate(1); x.setMonth(x.getMonth() - 1); return monthOf(iso(x)); };
try {
  { const {p, ctx} = await open(me(prof));
    await shot(p, "plan-header");
    const btn = await p.$('.weekhead-card .calbtn');
    t(!!btn && await btn.getAttribute("aria-label") === "Month calendar", "Plan header: a calendar button labelled Month calendar");
    const bx = await btn.boundingBox(); t(bx.width >= 44 && bx.height >= 44, "the button is a 44px target (" + bx.width + "x" + bx.height + ")");
    const arrows = await p.$$eval(".weekhead-card .pv6-btns > button", bs => bs.map(x => { const r = x.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.right)]; }));
    t(arrows.every((a, i) => i === 0 || a[0] >= arrows[i - 1][1]) && arrows[arrows.length - 1][1] <= W, "the header buttons do not overlap or overflow (" + JSON.stringify(arrows) + ")");
    await openCal(p);
    t(await txt(p, ".scrbar h1") === "Calendar" && !!(await p.$(".cal-sb")), "the button opens the calendar screen");
    t(await title(p) === monthOf(today), "title is the month and year (" + await title(p) + ")");
    // grid shape
    const shape = await p.evaluate(() => { const at = +document.querySelector(".cal-track").dataset.at, m = document.querySelectorAll(".cal-m")[at];
      return {n: document.querySelectorAll(".cal-m").length, lead: [...m.children].findIndex(e => e.classList.contains("cd")), cells: m.querySelectorAll(".cd").length, wd: [...document.querySelectorAll(".cal-wd span")].map(e => e.textContent).join(""), rows: getComputedStyle(m).gridTemplateRows.split(" ").length}; });
    const first = today.slice(0, 8) + "01", dim = new Date(+today.slice(0, 4), +today.slice(5, 7), 0).getDate();
    t(shape.wd === "MTWTFSS", "weekday header runs M T W T F S S (" + shape.wd + ")");
    t(shape.lead === dw(first), "the 1st sits under the right weekday (lead " + shape.lead + ", want " + dw(first) + ")");
    t(shape.cells === dim, "the month has " + dim + " day cells (" + shape.cells + ")");
    t(shape.n <= 3 && shape.rows === 6, "only prev/current/next months are rendered (" + shape.n + ") on a six-row grid");
    const marks = await p.$$eval(".cal-m .cd .cl", es => es.length), todayBlocks = await p.$$eval('.cd.now .cl', es => es.length);
    t(marks > 5 && todayBlocks > 0, "day cells carry a label per session (" + marks + " in all, " + todayBlocks + " today)");
    t(await p.$eval(".cd.now b", e => getComputedStyle(e).backgroundColor) !== "rgba(0, 0, 0, 0)", "today is a filled circle");
    t(!(await p.$('[data-act="caltoday"]')), "Today is hidden on the current month");
    await shot(p, "calendar");
    // months by arrows
    await p.click('[data-act="calmon"][data-dir="1"]'); await p.waitForTimeout(600);
    t(await title(p) === nextTitle(today), "next arrow: " + await title(p));
    t(!!(await p.$('[data-act="caltoday"]')), "Today shows off the current month");
    await p.click('[data-act="calmon"][data-dir="-1"]'); await p.waitForTimeout(600);
    t(await title(p) === monthOf(today), "previous arrow comes back");
    // by swipe
    await swipe(p, ctx, -260);
    t(await title(p) === nextTitle(today), "swipe left: next month (" + await title(p) + ")");
    await swipe(p, ctx, 260);
    t(await title(p) === monthOf(today), "swipe right: previous month (" + await title(p) + ")");
    // picker
    await p.click(".cal-t"); await p.waitForTimeout(300);
    const mo = await p.$$eval(".cal-mo button", es => es.map(e => [e.textContent, e.disabled]));
    t(mo.length === 12 && !(await p.$(".cal-vp")), "the title opens a 12-month picker instead of the grid");
    await shot(p, "calendar-picker");
    const yr = await p.$eval(".cal-yr b", e => +e.textContent);
    const nx = await p.$('[data-act="calyr"][data-dir="1"]:not([disabled])');
    if (nx){ await nx.click(); await p.waitForTimeout(200); t(await p.$eval(".cal-yr b", e => +e.textContent) === yr + 1, "the year moves forward"); }
    else t(true, "(plan stays in one year: year forward is disabled)");
    const pick = await p.$('.cal-mo button:not([disabled]):not([aria-pressed="true"])');
    const lab = await pick.getAttribute("aria-label"); await pick.click(); await p.waitForTimeout(400);
    t(await title(p) === lab && !!(await p.$(".cal-vp")), "picking a month shows its grid (" + lab + ")");
    await p.click('[data-act="caltoday"]'); await p.waitForTimeout(300);
    t(await title(p) === monthOf(today) && !(await p.$('[data-act="caltoday"]')), "Today returns to this month and hides itself");
    // a day: lands on Plan at that day's week
    const tgt = add(monday, 7 + 3), tm = monthOf(tgt);
    while (await title(p) !== tm){ const dir = tm > await title(p) ? 1 : -1; await p.click('[data-act="calmon"][data-dir="' + dir + '"]'); await p.waitForTimeout(550); if (await title(p) === monthOf(today) && dir < 0) break; }
    await p.click('.cd[data-date="' + tgt + '"]'); await p.waitForTimeout(700);
    const where = await p.evaluate(d => { const el = document.getElementById("d-" + d); return {on: !!document.querySelector(".weekhead-card") && !document.querySelector(".scrbar"), top: el ? Math.round(el.getBoundingClientRect().top) : null}; }, tgt);
    t(where.on && where.top !== null && where.top >= -2 && where.top < 600, "tapping a day goes to Plan with that day in view (top " + where.top + ")");
    await ctx.close(); }
  // the ••• sheet
  { const {p, ctx, puts} = await open(me(prof));
    await openCal(p); await openMenu(p);
    t(await p.$$eval(".back", e => e.length) === 1 && await p.$$eval(".sheet.calm .srow", e => e.length) === 6, "the ••• opens ONE sheet with six rows");
    const rows = await p.$$eval(".sheet.calm .srow", es => es.map(e => e.querySelector("b").textContent));
    t(JSON.stringify(rows) === JSON.stringify(["Pause training", "Add race or event", "Mark busy days", "Move a workout", "Show color key", "Weekly totals"]), "rows: " + rows.join(" | "));
    t(await p.$$eval(".sheet.calm .srow span", e => e.every(x => x.textContent.length > 10)), "each row has a plain one-line description");
    await shot(p, "calendar-menu");
    // pause
    await p.click('.calm [data-act="pauseopen"]'); await p.waitForTimeout(350);
    t(!!(await p.$(".sheet.pzs")) && await p.$$eval(".back", e => e.length) === 1, "Pause training opens the Time off sheet (one sheet)");
    await shot(p, "calendar-pause");
    await p.click('.pzs [data-act="close"]'); await p.waitForTimeout(250);
    // busy days
    await openMenu(p); await p.click('.calm [data-act="calbz"]'); await p.waitForTimeout(350);
    t(await p.$$eval(".bz-d", e => e.length) === 42 && await p.$eval(".bz-d:not([disabled])", e => e.dataset.date) === today, "busy sheet: six weeks from this Monday, past days not tappable");
    t((await p.$$eval(".bz-d", es => es.filter(e => e.disabled).length)) === dw(today), "exactly the days before today are disabled");
    const d1 = add(today, 2), d2 = add(today, 3), d3 = add(today, 9);
    for (const d of [d1, d2, d3]) await p.click('.bz-d[data-date="' + d + '"]');
    await p.click('.bz-d[data-date="' + d2 + '"]');   // and off again
    t(/2 days marked/.test(await txt(p, "#bz-n")), "tapping toggles: 2 days marked");
    await p.waitForTimeout(400); await shot(p, "calendar-busy");
    await p.click('.calb [data-act="bzsave"]'); await p.waitForTimeout(500);
    const bp = puts[puts.length - 1];
    t(bp && JSON.stringify(bp.profile.busy) === JSON.stringify([d1, d3].sort()) && !("resetFrom" in bp), "busy days saved to profile.busy " + JSON.stringify(bp && bp.profile.busy));
    t(/Busy days saved\. Workouts move around them\./.test(await txt(p, ".toast")), "toast says: Busy days saved. Workouts move around them.");
    // event
    await openMenu(p); await p.click('.calm [data-act="calev"]'); await p.waitForTimeout(350);
    t(!!(await p.$("#ev-g")), "the event sheet offers 'This is my goal race' when the plan has one");
    await p.click('.cale [data-act="evsave"]'); await p.waitForTimeout(150);
    t(/Add a name/.test(await txt(p, "#ev-e")), "a name is required");
    await p.fill("#ev-n", "City 10K"); await p.fill("#ev-d", add(today, 30)); await p.click('.cale [data-act="evsave"]'); await p.waitForTimeout(500);
    const ep = puts[puts.length - 1];
    t(ep && JSON.stringify(ep.profile.events) === JSON.stringify([{date: add(today, 30), name: "City 10K"}]) && !("resetFrom" in ep) && ep.profile.raceDate === prof.raceDate, "event saved to profile.events, no plan reset " + JSON.stringify(ep && ep.profile.events));
    await openMenu(p); await p.click('.calm [data-act="calev"]'); await p.waitForTimeout(300);
    t(/City 10K/.test(await txt(p, ".cs-ev")), "existing events are listed");
    await p.click('.cale [data-act="evrm"]'); await p.waitForTimeout(500);
    t(!("events" in puts[puts.length - 1].profile), "Remove drops it from the profile");
    // goal race
    await openMenu(p); await p.click('.calm [data-act="calev"]'); await p.waitForTimeout(300);
    t(await p.$eval("#ev-gn", e => e.hidden), "the rebuild note is hidden until the goal race is ticked");
    await p.fill("#ev-n", "Fall Half"); const newRace = add(monday, 7 * 16 + 6); await p.fill("#ev-d", newRace); await p.click("#ev-g"); await p.waitForTimeout(150);
    t(!(await p.$eval("#ev-gn", e => e.hidden)) && /rebuilds from this week toward that date/.test(await txt(p, "#ev-gn")), "ticking it says plainly the plan rebuilds from this week");
    await p.evaluate(() => { const x = document.querySelector(".toast"); if (x) x.remove(); }); await shot(p, "calendar-race");
    await p.click('.cale [data-act="evsave"]'); await p.waitForTimeout(700);
    const gp = puts[puts.length - 1];
    t(gp && gp.resetFrom === today && gp.profile.raceDate === newRace && gp.profile.raceName === "Fall Half", "goal race goes through the rebuild path: PUT with resetFrom today and the new raceDate");
    t(/Goal race set: Fall Half/.test(await txt(p, ".toast")) && !(await p.$(".sheet")), "the sheet closes and a toast confirms the new goal race");
    // move
    await openMenu(p); await p.click('.calm [data-act="calmv"]'); await p.waitForTimeout(300);
    const mrows = await p.$$eval(".calv .srow", es => es.length);
    t(mrows >= 1 && mrows <= 14, "move list shows the next two weeks' movable sessions (" + mrows + ")");
    await p.click(".calv .srow"); await p.waitForTimeout(350);
    t(!!(await p.$(".sheet.mvs")) && await p.$$eval(".back", e => e.length) === 1, "tapping one opens the move sheet");
    await p.click('.mvs [data-act="close"]').catch(() => {}); await p.mouse.click(5, 5); await p.waitForTimeout(250);
    // key
    await p.evaluate(() => localStorage.removeItem("hy-wkkey"));
    await openMenu(p); await p.click('.calm [data-act="calkey"]'); await p.waitForTimeout(350);
    t(await p.evaluate(() => localStorage.getItem("hy-wkkey")) === "1" && !!(await p.$(".cal-key .wkkey-l")), "Show color key turns hy-wkkey on and shows the key under the grid");
    await shot(p, "calendar-key");
    await openMenu(p);
    t(/Hide color key/.test(await txt(p, '.calm [data-act="calkey"]')), "the row now reads Hide color key");
    await p.click('.calm [data-act="calkey"]'); await p.waitForTimeout(300);
    t(await p.evaluate(() => localStorage.getItem("hy-wkkey")) === "0" && !(await p.$(".cal-key")), "Hide color key turns it off");
    // totals
    await openMenu(p); await p.click('.calm [data-act="calwk"]'); await p.waitForTimeout(400);
    const now = await p.$$eval(".cw-r.now", es => es.length), rowsN = await p.$$eval(".cw-r", es => es.length);
    t(now === 1 && rowsN >= 10, "weekly totals: " + rowsN + " weeks, this week highlighted");
    const vis = await p.evaluate(() => { const e = document.querySelector(".cw-r.now").getBoundingClientRect(), s = document.querySelector(".sheet.calw").getBoundingClientRect(); return e.top >= s.top - 1 && e.bottom <= s.bottom + 1; });
    t(vis, "this week is scrolled into view");
    t(/\d of [\d.]+ (mi|km)/.test(await txt(p, ".cw-r.now")) && /\d of \d+ sessions/.test(await txt(p, ".cw-r.now")), "this week reads planned against done (" + (await txt(p, ".cw-r.now")).replace(/\n/g, " | ") + ")");
    await shot(p, "calendar-totals");
    await ctx.close(); }
  // day labels: what is on each day, in words (Dec 10). A rest day, a planned easy run, a busy day and an added race, at 390 and 320.
  for (const w of [390, 320]){
    const bz = add(today, 3), ev = add(today, 6), pr = {...prof, busy: [bz], events: [{date: ev, name: "Jingle Bell 5K Fun Run"}]};
    const {p, ctx} = await open(me(pr), {viewport: {width: w, height: 760}});
    await openCal(p);
    const cell = d => p.$eval('.cd[data-date="' + d + '"]', e => ({lab: [...e.querySelectorAll(".cl")].map(x => x.textContent), cls: [...e.querySelectorAll(".cl")].map(x => x.className)}));
        const all = await p.$$eval(".cal-m .cd", es => es.filter(e => e.dataset.date >= new Date().toISOString().slice(0, 10)).map(e => [e.dataset.date, [...e.querySelectorAll(".cl")].map(x => x.textContent)]));
    const easy = all.find(([d, l]) => l.some(x => /^Easy \d/.test(x)));
    if (w === 390){
      t(!!easy, "a planned easy day shows a label with its miles (" + (easy && easy[1].join("|")) + ")");
      const rd = all.find(([d, l]) => l.join() === "Rest"); t(!!rd, "a rest day shows Rest (" + (rd && rd[0]) + ")");
      t((await cell(bz)).lab.join() === "Busy", "a busy day shows Busy (" + (await cell(bz)).lab.join() + ")");
      const e = await cell(ev); t(e.lab.join().startsWith("Jingle Bell") && e.cls[0].includes("c-race"), "an added race shows its name (" + e.lab.join() + ")");
      t(await p.$eval('.cd[data-date="' + bz + '"]', e => !!e.getAttribute("aria-label")) && (await p.$eval('.cd[data-date="' + ev + '"]', e => e.getAttribute("aria-label"))).includes("Race"), "the cell's aria-label still lists the sessions");
    }
    const fit = await p.evaluate(() => { const bad = [];   /* labels wrap to at most 2 lines since Build 11 fix P-02 (c2d4c2d): no clipped words */ document.querySelectorAll(".cal-m .cd").forEach(c => { const r = c.getBoundingClientRect(); c.querySelectorAll(".cl").forEach(l => { const q = l.getBoundingClientRect(); if (q.right > r.right + .5 || q.left < r.left - .5 || q.height > 29.5) bad.push(c.dataset.date); }); });
      const m = [...document.querySelectorAll(".cal-m")].map(e => e.getBoundingClientRect().height); return {bad, same: new Set(m.map(Math.round)).size === 1, sx: document.documentElement.scrollWidth <= innerWidth}; });
    t(fit.bad.length === 0 && fit.same && fit.sx, w + "px: labels stay inside their cells, every month is the same height, no sideways scroll" + (fit.bad.length ? " (" + fit.bad.slice(0, 3) + ")" : ""));
    await ctx.close(); }
  // narrow phone: nothing overflows
  { const {p, ctx} = await open(me(prof), {viewport: {width: 320, height: 640}});
    await openCal(p);
    t(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "320px: the calendar does not scroll sideways");
    await openMenu(p); await p.click('.calm [data-act="calbz"]'); await p.waitForTimeout(300);
    t(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.querySelector(".sheet.calb").scrollWidth <= document.querySelector(".sheet.calb").clientWidth), "320px: the busy-days sheet fits");
    await ctx.close(); }
} catch(e){ console.log("FAIL " + e.message); bad++; }
await b.close(); srv.close();
console.log(bad ? bad + " FAILED" : "all passed"); process.exit(bad ? 1 : 0);
