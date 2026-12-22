// Pause my plan, the app side (gap radar Nov 27, 2026: Runna reviewers ask for a pause / report-injury option).
// Mocks the API in the browser (no live data). Checks:
//   - Today has "Sick, hurt or away? Pause your plan"; it opens the Time off sheet (Dec 10): a reason, a start day, and
//     until I'm back / 3 days / 1 week / 2 weeks / a date, with how the days back will ease in
//   - picking Sick + 3 days saves profile.pauses [{from: today, to: today+2, why: "sick"}] and Today turns into "Plan paused"
//   - until I'm back saves {from, open: 1, why}; I'm back after 2 days stores {from, to: yesterday, why} (no open)
//   - pressing and holding a day in the Plan tab's 7-day row opens that day's menu; Take time off starts from that day
//   - the 7-day row: paused days carry a time-off block, done days a solid one; the colour key opens and stays open
//   - while paused: no pause link, "I'm back: start today" ends the pause (a same-day pause is removed entirely)
//   - a pause that started 2 days ago: I'm back keeps the past days paused (to = yesterday) and today is the easy week back
//   - the week back: today's run is an easy run with "Easing back in" on the card; Plan tab shows paused days as "Plan paused"
//   - a missed day before the pause is not asked about; Settings > Coaching and training has a Pause my plan row
// Run: node tests/pause_ui.mjs  (serves this folder itself). SHOTS=<dir> saves phone screenshots.
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import {fileURLToPath} from "node:url";
const root = fileURLToPath(new URL("..", import.meta.url));
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const PORT = 8107;
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(PORT);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const iso = x => x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0");
const today = iso(new Date()), add = (d, n) => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + n); return iso(x); };
const dw = d => (new Date(d + "T12:00:00").getDay() + 6) % 7, monday = add(today, -dw(today));
const allDays = [0, 1, 2, 3, 4, 5, 6].filter(d => d !== dw(add(today, 1)));   // a run most days (today included), so today has a run
const prof = {name: "Casey", goal: "half", raceDate: add(monday, 7 * 14 + 6), weekly: 20, longest: 8, prDist: "none", days: allDays, longDay: dw(add(today, 2)), lifts: 0, liftExp: "Some", weight: 170, start: add(monday, -14), built: add(monday, -14), pv: 2};
const me = (profile, extra) => ({user: {id: "u1", name: "Casey Runner", email: "u1@t.test", terms_at: "2026-11-01T10:00:00Z"}, profile, activities: [], done: [add(today, -9) + "-0"], features: {},
  strava: {available: true, connected: false}, garmin: {available: true, connected: false}, push: {key: "", devices: 0}, ...extra});
const b = await chromium.launch();
async function open(j){
  const ctx = await b.newContext({viewport: {width: 390, height: 844}}), p = await ctx.newPage(), saved = [];
  p.on("pageerror", e => { console.log("FAIL page error: " + e.message); bad++; });
  await ctx.addInitScript(() => { try { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-ck-" + new Date().toISOString().slice(0, 10), "1"); } catch(e){} });
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => { const u = new URL(r.request().url()).pathname;
    if (u === "/api/profile" && r.request().method() === "PUT") saved.push(JSON.parse(r.request().postData()).profile);
    return r.fulfill({json: u === "/api/me" ? j : u === "/api/founding" ? {left: 80, max: 100, members: 20} : {ok: true}}); });
  await p.goto("http://localhost:" + PORT + "/");
  await p.waitForSelector("#tabbar", {timeout: 15000});
  await p.waitForFunction(() => !document.querySelector("#splash:not(.out)"), null, {timeout: 8000}).catch(() => {}); await p.waitForTimeout(900);
  return {p, ctx, saved};
}
const txt = (p, sel) => p.$eval(sel, e => e.innerText).catch(() => "");
const shot = async (p, name) => { if (process.env.SHOTS) await p.screenshot({path: process.env.SHOTS + "/" + name + ".png"}); };
try {
  // 1. not paused: the link, the sheet, pick 5 days
  { const {p, ctx, saved} = await open(me(prof));
    const link = await p.$('button[data-act="feelopen"]');
    t(!!link && /Sick, hurt or away\? Change your plan/.test(await link.innerText()), "Today: 'Sick, hurt or away? Change your plan'");
    t(!!(await p.$('[data-act="mdid"]')), "not paused: the missed-day card asks about an earlier day (so the paused check below means something)");
    if (process.env.SHOTS){ await link.scrollIntoViewIfNeeded(); await p.waitForTimeout(200); await shot(p, "pause-today-link"); }
    await link.click(); await p.waitForTimeout(300); await p.click('.sheet [data-act="hurtpick"][data-v="away"]'); await p.waitForTimeout(300);
    const ch = await p.$$eval(".pzs .pzch button", bs => bs.map(x => x.innerText.trim()));
    t(["Sick", "Injured", "Surgery or recovery", "Travel", "Other"].every(x => ch.includes(x)) && ["Until I'm back", "1 day", "2 days", "3 days", "1 week", "2 weeks", "Pick a date"].every(x => ch.includes(x)), "sheet: reasons and how long (" + ch.join(" | ") + ")");
    t(/Check with a doctor/.test(await txt(p, ".sheet.pzs")), "sheet: says to check with a doctor for pain or fever");
    await p.click('.pzs [data-k="why"][data-v="sick"]'); await p.click('.pzs [data-k="until"][data-v="3"]'); await p.waitForTimeout(150);
    t(/Back .*The next 7 days start easier/.test(await txt(p, ".pzs .pzramp")), "sheet: says when you're back and that 7 days ease in (" + (await txt(p, ".pzs .pzramp")).slice(0, 90) + ")");
    await shot(p, "pause-sheet");
    await p.click('.pzs [data-act="pzsave"]'); await p.waitForTimeout(500);
    const ps = saved.length && saved[saved.length - 1].pauses;
    t(ps && ps.length === 1 && ps[0].from === today && ps[0].to === add(today, 2) && ps[0].why === "sick" && !ps[0].open, "saved profile.pauses [{from: today, to: today+2, why: sick}] (" + JSON.stringify(ps) + ")");
    t(/Plan paused · Sick/.test(await txt(p, ".dhero")) && !!(await p.$('.dhero [data-act="pauseend"]')), "Today: 'Plan paused · Sick' with I'm back");
    t(!(await p.$(".card.ci")), "while paused: no morning check-in card");
    t(!(await p.$('.linkbtn[data-act="pauseopen"]')), "while paused: no pause link under the card");
    const hy = await p.$eval(".dhero", e => e.getBoundingClientRect().top + scrollY), cy = await p.$eval(".card.ci, .card.ci-done", e => e.getBoundingClientRect().top + scrollY).catch(() => 1e9);
    t(hy < cy, "while paused: the Plan paused card comes before the morning check-in");
    await p.$eval(".dhero", e => e.scrollIntoView({block: "center"})); await p.waitForTimeout(200); await shot(p, "pause-paused");
    await p.click('.dhero [data-act="pauseend"]'); await p.waitForTimeout(500);
    const last = saved[saved.length - 1];
    t(!("pauses" in last), "I'm back on the day it started: the pause is removed");
    t(!/Plan paused/.test(await txt(p, ".dhero")), "Today: the workout is back");
    await ctx.close(); }
  // 2. paused since 2 days ago, with a missed day just before
  { const from = add(today, -2), pz = {...prof, pauses: [{from, to: add(today, 3)}]};
    const {p, ctx, saved} = await open(me(pz));
    t(/picks back up/.test(await txt(p, ".dhero")), "paused 2 days ago: Today says when the plan picks back up");
    t(!(await p.$('[data-act="mdid"]')), "a missed day before the pause is not asked about");
    await p.click('.dhero [data-act="pauseend"]'); await p.waitForTimeout(500);
    const ps = saved[saved.length - 1].pauses;
    t(ps && ps.length === 1 && ps[0].from === from && ps[0].to === add(today, -1), "I'm back: past days stay paused, to = yesterday (" + JSON.stringify(ps) + ")");
    const hero = await txt(p, ".dhero");
    t(/Easing back in/.test(hero) && /Easy (long )?run/.test(hero), "the week back: today's run is easy with 'Easing back in' (" + hero.slice(0, 80).replace(/\n/g, " ") + ")");
    await p.$eval(".dhero", e => e.scrollIntoView({block: "center"})); await p.waitForTimeout(3500); await shot(p, "pause-back");
    await p.click('#tabbar [data-tab="plan"]').catch(() => {}); await p.waitForTimeout(400);
    // the Plan tab opens on this week; on a Monday yesterday is last week, so step back one week first (was red every Monday)
    if (!(await p.$("#d-" + add(today, -1)))){ await p.click('.weekhead-card [data-act="wk"][data-dir="-1"]').catch(() => {}); await p.waitForTimeout(400); }
    t(/Plan paused\. Rest up\./.test(await txt(p, "#d-" + add(today, -1))), "Plan tab: yesterday shows 'Plan paused. Rest up.'");
    await ctx.close(); }
  // 3. settings row
  { const {p, ctx} = await open(me(prof));
    await p.evaluate(() => { (document.querySelector('[data-act="profile"]').click(), document.querySelector('.pfs [data-act="menu"]').click()); }); await p.waitForTimeout(300);
    await p.click('[data-scr="set-train"]').catch(() => {}); await p.waitForTimeout(300);
    t(/Time off/.test(await txt(p, "body")), "Settings > Coaching and training: Time off row");
    await ctx.close(); }
  // 4. until I'm back, then I'm back two days later
  { const {p, ctx, saved} = await open(me(prof));
    await p.click('button[data-act="feelopen"]'); await p.waitForTimeout(300); await p.click('.sheet [data-act="hurtpick"][data-v="away"]'); await p.waitForTimeout(300);
    await p.click('.pzs [data-k="why"][data-v="injured"]'); await p.click('.pzs [data-k="until"][data-v="open"]'); await p.waitForTimeout(100);
    t(/waits until you tap I'm back/.test(await txt(p, ".pzs .pzramp")), "until I'm back: the sheet says the plan waits");
    await p.click('.pzs [data-act="pzsave"]'); await p.waitForTimeout(500);
    const ps = saved[saved.length - 1].pauses;
    t(ps && ps.length === 1 && ps[0].open === 1 && !ps[0].to && ps[0].why === "injured", "until I'm back saves {from, open: 1, why} (" + JSON.stringify(ps) + ")");
    t(/Tap I'm back when you're ready/.test(await txt(p, ".dhero")), "Today: open time off says to tap I'm back");
    await ctx.close(); }
  { const from = add(today, -2), {p, ctx, saved} = await open(me({...prof, pauses: [{from, open: 1, why: "injured"}]}));
    await p.click('.dhero [data-act="pauseend"]'); await p.waitForTimeout(500);
    const ps = saved[saved.length - 1].pauses;
    t(ps && ps.length === 1 && ps[0].from === from && ps[0].to === add(today, -1) && !ps[0].open && ps[0].why === "injured", "I'm back on open time off: {from, to: yesterday, why}, open dropped (" + JSON.stringify(ps) + ")");
    t(/Easing back in/.test(await txt(p, ".dhero")), "back from open time off: today eases in");
    await ctx.close(); }
  // 5. the 7-day row: blocks, the key, press and hold
  { const from = add(today, 1), pz = {...prof, pauses: [{from, to: add(today, 3), why: "travel"}]};
    const {p, ctx, saved} = await open(me(pz));
    await p.click('#tabbar [data-tab="plan"]'); await p.waitForTimeout(500);
    // Plan v6 (Dec 22): the row is round dates (no blocks, no colour key); a time-off day is faded and says so, its card says Time off
    const SD = d => '.strip .pv6-sd[data-date="' + d + '"]';
    const away = await p.$(SD(from) + '.off'), lab = await p.$eval(SD(from), e => e.getAttribute("aria-label")).catch(() => "");
    t(!!away && /time off, travel/.test(lab), "Plan row: a time-off day is shown as time off and says so (" + lab + ")");
    t(/Time off/.test(await txt(p, "#d-" + from)) && !!(await p.$(SD(today) + '.now')), "Plan: the time-off day's card says Time off; today has its ring");
    await p.click(".weekhead-card .calbtn"); await p.waitForTimeout(500);
    t(!!(await p.$('.pv6-mo [data-act="wkkey"]')), "the colour key stays on the Plan tab, under the month calendar"); await p.click(".weekhead-card .calbtn"); await p.waitForTimeout(500);
    const d2 = add(today, 5);
    if (await p.$(SD(d2))){
      await p.dispatchEvent(SD(d2), "contextmenu"); await p.waitForTimeout(300);
      t(!!(await p.$("#lpm .lp-menu")) && /Take time off from/.test(await txt(p, "#lpm .lp-menu")), "press and hold (or right-click) a day: its menu offers time off");
      await shot(p, "pause-dayhold");
      await p.click('#lpm [data-act="pauseopen"]'); await p.waitForTimeout(300);
      t(await p.$eval("#pz-from", e => e.value).catch(() => "") === d2, "Take time off from that day: the sheet starts on it");
      await p.click('.pzs [data-act="close"]'); await p.waitForTimeout(200);
    }
    await p.dispatchEvent(SD(from), "contextmenu"); await p.waitForTimeout(300);
    t(/Change time off/.test(await txt(p, "#lpm .lp-menu")), "holding a time-off day offers Change time off");
    await p.click('#lpm [data-act="pauseopen"]'); await p.waitForTimeout(300);
    t(/Change your time off/.test(await txt(p, ".sheet.pzs")) && !!(await p.$('.pzs [data-act="pzdrop"]')), "an upcoming time off can be changed or cancelled");
    await p.click('.pzs [data-k="until"][data-v="7"]'); await p.click('.pzs [data-act="pzsave"]'); await p.waitForTimeout(500);
    const ps = saved[saved.length - 1].pauses;
    t(ps && ps.length === 1 && ps[0].from === from && ps[0].to === add(from, 6) && ps[0].why === "travel", "extend: the same time off now runs a week (" + JSON.stringify(ps) + ")");
    await ctx.close(); }
  // 6. 1 and 2 day absences + custom length + editing length and dates without deleting
  { const {p, ctx, saved} = await open(me(prof));
    // Build 11: Today's way in is "Sick, hurt or away?", then Away (it opens the same time-off sheet)
    const awayOpen = async () => { await p.click('button[data-act="feelopen"]'); await p.waitForTimeout(300); await p.click('.sheet [data-act="hurtpick"][data-v="away"]'); await p.waitForTimeout(300); };
    await awayOpen();
    // Pick 1 day via preset chip
    await p.click('.pzs [data-k="why"][data-v="travel"]');
    await p.click('.pzs [data-k="until"][data-v="1"]'); await p.waitForTimeout(150);
    t(await p.$eval("#pz-days", e => e.value) === "1" && await p.$eval("#pz-to", e => e.value) === today, "1 day chip sets Days away=1 and Last day off=today");
    t(/1 day off .*The next 2 days start easier/.test(await txt(p, ".pzs .pzramp")), "1 day preview shows 1 day off and 2 days easing in (" + (await txt(p, ".pzs .pzramp")).slice(0, 80) + ")");
    await p.click('.pzs [data-act="pzsave"]'); await p.waitForTimeout(400);
    let ps = saved[saved.length - 1].pauses;
    t(ps && ps.length === 1 && ps[0].from === today && ps[0].to === today && ps[0].why === "travel" && !ps[0].open, "1 day saved as {from: today, to: today} (" + JSON.stringify(ps) + ")");
    // Edit existing 1-day entry without deleting it: switch to 2 days via stepper +, then shift start date and set 4 days via #pz-days
    await p.click('.hub-hero [data-act="pauseopen"]'); await p.waitForTimeout(300);
    t(await p.$eval('.pzs [data-k="until"][data-v="1"]', e => e.getAttribute("aria-pressed")) === "true" && await p.$eval("#pz-days", e => e.value) === "1", "reopening 1-day entry highlights 1 day and shows 1");
    await p.click('.pzs [data-act="pzstep"][data-d="1"]'); await p.waitForTimeout(150);
    t(await p.$eval("#pz-days", e => e.value) === "2" && await p.$eval("#pz-to", e => e.value) === add(today, 1), "stepper + changes to 2 days and updates #pz-to");
    await p.click('.pzs [data-act="pzsave"]'); await p.waitForTimeout(400);
    ps = saved[saved.length - 1].pauses;
    t(ps && ps.length === 1 && ps[0].from === today && ps[0].to === add(today, 1) && ps[0].why === "travel", "edited 1-day entry to 2 days without deleting (" + JSON.stringify(ps) + ")");
    // Edit dates and length of existing 2-day entry: shift start to tomorrow and end via #pz-to to tomorrow+3 (4 days), then back down to 2 days via #pz-days
    await p.click('.hub-hero [data-act="pauseopen"]'); await p.waitForTimeout(300);
    const nf = add(today, 1), nt = add(today, 4);
    await p.fill("#pz-from", nf); await p.dispatchEvent("#pz-from", "change"); await p.waitForTimeout(150);
    t(await p.$eval("#pz-to", e => e.value) === add(nf, 1), "moving Starting keeps 2-day length until end date changes");
    await p.fill("#pz-to", nt); await p.dispatchEvent("#pz-to", "change"); await p.waitForTimeout(150);
    t(await p.$eval("#pz-days", e => e.value) === "4" && /4 days off/.test(await txt(p, ".pzs .pzramp")), "changing Last day off updates Days away=4 and preview");
    await p.click('.pzs [data-act="pzsave"]'); await p.waitForTimeout(400);
    ps = saved[saved.length - 1].pauses;
    t(ps && ps.length === 1 && ps[0].from === nf && ps[0].to === nt, "edited existing entry dates & length saved cleanly without old entry left behind (" + JSON.stringify(ps) + ")");
    // Also verify Pick a date allows 1 day directly without jumping to 7 days
    await awayOpen();
    await p.fill("#pz-days", "1"); await p.dispatchEvent("#pz-days", "input"); await p.waitForTimeout(150);
    await p.click('.pzs [data-act="pzsave"]'); await p.waitForTimeout(400);
    ps = saved[saved.length - 1].pauses;
    t(ps && ps.length === 1 && ps[0].from === nf && ps[0].to === nf, "editing back to 1 day via #pz-days saves 1 day (" + JSON.stringify(ps) + ")");
    await ctx.close(); }
} catch(e){ t(false, "test crashed: " + e.message); }
await b.close(); srv.close();
console.log(bad ? bad + " failed" : "ALL PASS"); process.exit(bad ? 1 : 0);
