// The month calendar in the iPhone app (Jan 1, 2027; Boss: "the look of things should be iOS and non webapp"): small marks under each date,
// the chosen day's sessions as rows under the month, a sideways swipe for the next month. The web app keeps its labels.
// Run: node tests/ios_month.mjs   (made-up member, mocked API)   SHOTS=<dir> also saves pictures
process.env.ENGINE = "chromium"; process.env.SWEEP = "0";
import {chromium} from "playwright"; import fs from "node:fs";
const {openApp, member, srv} = await import("../tools/build11_audit_shots.mjs");
let bad = 0; const t = (ok, n, x) => { console.log((ok ? "ok   " : "FAIL ") + n + (ok || x == null ? "" : "\n     " + JSON.stringify(x).slice(0, 500))); if (!ok) bad++; };
const b = await chromium.launch(), DIR = process.env.SHOTS; if (DIR) fs.mkdirSync(DIR, {recursive: true});
const ev = (p, s) => p.evaluate(s => __t.ev(s), s), V = ".cal-vp .cal-m.at ";
const swipe = (p, dx, x0 = 250, end = "touchend") => p.evaluate(async ([dx, x0, end]) => { const el = document.querySelector(".cal-vp .cal-m.at .cd[data-date]"), y = el.getBoundingClientRect().top + 90, T = x => new Touch({identifier: 1, target: el, clientX: x, clientY: y}), f = (n, x) => el.dispatchEvent(new TouchEvent(n, {bubbles: true, cancelable: true, touches: /end|cancel/.test(n) ? [] : [T(x)], changedTouches: [T(x)]}));
  f("touchstart", x0); for (let i = 1; i <= 6; i++){ f("touchmove", x0 + dx * i / 6); await new Promise(r => setTimeout(r, 16)); } f(end, x0 + dx); }, [dx, x0, end]);
const head = p => p.locator(".cal-t span").first().textContent(), day = p => p.locator(".cal-day h2").textContent();
try {
  for (const theme of ["light", "dark"]) for (const w of theme === "light" ? [320, 393] : [393]){ const {p, ctx, errs} = await openApp(b, {native: true, me: member(), dsf: DIR ? 3 : 1, theme, w}), L = theme + " " + w + ": ", snap = k => DIR && w === 393 && p.screenshot({path: `${DIR}/${k}-${theme}.png`});
    await ev(p, "setTab('plan')"); await p.waitForTimeout(700); await ev(p, "calOpen()"); await p.waitForTimeout(900);
    const today = await ev(p, "TODAY"), sel = () => p.$$eval(V + '.cd[aria-pressed="true"]', e => e.map(x => x.dataset.date));
    t(await p.locator(V + ".cl").count() === 0 && await p.locator(V + ".mk").count() > 20, L + "marks under the dates, no boxed words");
    t((await sel()).join() === today && /^Today, /.test(await day(p)), L + "opens with today chosen", [await sel(), await day(p)]);
    const two = await p.$$eval(V + ".cd[data-date]", (es, td) => (es.find(e => e.dataset.date > td && e.querySelectorAll(".mk").length === 2) || {dataset: {}}).dataset.date, today);
    await snap("calendar"); await p.locator(V + `.cd[data-date="${two}"]`).tap(); await p.waitForTimeout(400);
    const rows = await p.$$eval(".cal-r", e => e.map(x => ({t: x.innerText, h: x.getBoundingClientRect().height})));
    const want = await ev(p, `dayOf("${two}").sessions.filter(s => !s.skipped).map(s => uX(s.title).split(" · ")[0])`);
    t((await sel()).join() === two && rows.length === want.length && want.every(x => rows.some(r => r.t.includes(x))) && rows.every(r => r.h >= 44), L + "a tap chooses a day and lists its sessions", [two, want, rows]);
    t(await ev(p, "scr") === "cal", L + "the tap stays on the calendar"); await snap("calendar-day");
    t(await p.$$eval(V + ".cd[data-date]", e => e.every(x => x.getBoundingClientRect().height >= 44 && x.getBoundingClientRect().width >= 40)), L + "every date is big enough to tap");
    t(await p.$$eval(V + ".cd[data-date]", e => e.every(x => /^\w+day .+: .+/.test(x.getAttribute("aria-label")))), L + "VoiceOver hears the date and what's on it");
    const kinds = await p.$$eval(V + ".mk:not(.c-rest)", e => Object.fromEntries(e.map(x => [(/c-(\w+)/.exec(x.className) || [])[1], x.innerHTML]))); t(Object.keys(kinds).length >= 3 && new Set(Object.values(kinds)).size === Object.keys(kinds).length, L + "each kind of workout has its own picture, not only its own color", Object.keys(kinds));
    t(await p.$$eval(V + ".mk:not(.c-rest)", e => e.every(x => x.getBoundingClientRect().width >= 20)) && await p.$$eval(V + ".cd", e => e.every(x => x.scrollWidth <= x.clientWidth + 1)), L + "the marks are big enough and fit their day");
    t(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 0, L + "nothing is cut");
    if (w === 393){ const m0 = await head(p); await swipe(p, -160); await p.waitForTimeout(900); const m1 = await head(p); t(m1 !== m0 && (await sel()).length === 1, L + "a swipe left shows the next month", [m0, m1]); await snap("calendar-next-month");
      await swipe(p, 160, 12); await p.waitForTimeout(700); t(await ev(p, "scr") !== "cal", L + "a swipe from the left edge goes back, as on every screen"); await ev(p, "calOpen()"); await p.waitForTimeout(900); await swipe(p, -160); await p.waitForTimeout(900);
      await swipe(p, 40, 200, "touchcancel"); await p.waitForTimeout(600); const tr = await p.evaluate(() => { const r = document.querySelector(".cal-vp").getBoundingClientRect(), m = document.querySelector(".cal-vp .cal-m.at").getBoundingClientRect(); return Math.abs(r.left - m.left); }); t(await head(p) === m1 && tr < 2, L + "an interrupted swipe settles back", tr);
      await p.locator('[data-act="caltoday"]').tap(); await p.waitForTimeout(500); t(await head(p) === m0 && (await sel()).join() === today, L + "Today comes back to today");
      await p.locator('[data-act="calmon"][data-dir="1"]').tap(); await p.waitForTimeout(900); t(await head(p) === m1, L + "the arrows still work"); await p.locator('[data-act="caltoday"]').tap(); await p.waitForTimeout(500);
      await p.locator('.cal-t').tap(); await p.waitForTimeout(400); t(await p.locator(".cal-pk").count() === 1, L + "the month name still opens the picker"); await p.locator('.cal-t').tap(); await p.waitForTimeout(400); }
    await ev(p, "localStorage.setItem('hy-wkkey', '1'), render()"); await p.waitForTimeout(300); t(await p.locator(".cal-key .mk").count() >= 12, L + "the key shows the same marks"); if (w === 393){ await p.locator(".cal-key").evaluate(e => e.scrollIntoView({block: "end"})); await p.waitForTimeout(200); await snap("calendar-key"); } await ev(p, "localStorage.removeItem('hy-wkkey'), render()");
    await p.locator(V + `.cd[data-date="${two}"]`).tap(); await p.waitForTimeout(300); await p.locator(".cal-r").first().tap(); await p.waitForTimeout(1200);
    t(await ev(p, "!scr && tab") === "plan" && await p.locator("#d-" + two).count() > 0, L + "a row opens that day on Plan, as the day tap did", await ev(p, "[scr, tab]"));
    t(!errs.length, L + "no page errors", errs); await ctx.close(); }
  { const {p, ctx, errs} = await openApp(b, {native: false, me: member(), dsf: 1}); await ev(p, "setTab('plan')"); await p.waitForTimeout(700); await ev(p, "calOpen()"); await p.waitForTimeout(900);
    t(await p.locator(V + ".cl").count() > 20 && await p.locator(".cal-day").count() === 0 && await p.locator(V + "[aria-pressed]").count() === 0, "web app: the calendar as before");
    await p.locator(V + ".cd.now").click(); await p.waitForTimeout(1000); t(await ev(p, "!scr && tab") === "plan", "web app: a day tap goes to Plan as before"); t(!errs.length, "web app: no page errors", errs); await ctx.close(); }
} catch (e){ t(false, "the test ran to the end", String(e.stack || e)); }
console.log(bad ? bad + " FAILED" : "ALL PASS"); await b.close(); srv && srv.close && srv.close(); process.exit(bad ? 1 : 0);
