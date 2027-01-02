// How a drag ends (Jan 2, 2027): a pause before letting go is no flick, a touch the phone takes away changes nothing, a sideways swipe never
// pulls the page down, and a pull on its way back up doesn't refresh. Run: node tests/gesture_ends.mjs
process.env.ENGINE = process.env.ENGINE || "chromium"; process.env.SWEEP = "0";
import {chromium} from "playwright";
const {openApp, member, srv} = await import("../tools/build11_audit_shots.mjs");
let bad = 0; const t = (ok, n, x) => { console.log((ok ? "ok   " : "FAIL ") + n + (ok || x == null ? "" : " " + JSON.stringify(x).slice(0, 500))); if (!ok) bad++; };
const b = await chromium.launch(); const {p, ctx, errs} = await openApp(b, {native: true, me: member(), dsf: 1}); await p.waitForTimeout(600);
const c = await ctx.newCDPSession(p), T = (type, x, y) => c.send("Input.dispatchTouchEvent", {type, touchPoints: type === "touchEnd" || type === "touchCancel" ? [] : [{x, y}]});
const ev = s => p.evaluate(s => __t.ev(s), s);
const drag = async (a, z, {n = 8, gap = 12, rest = 0, end = "touchEnd", mid} = {}) => { await T("touchStart", ...a); for (let i = 1; i <= n; i++){ await T("touchMove", a[0] + (z[0] - a[0]) * i / n, a[1] + (z[1] - a[1]) * i / n); await p.waitForTimeout(gap); } if (rest) await p.waitForTimeout(rest); const m = mid ? await p.evaluate(mid) : null; await T(end); await p.waitForTimeout(550); return m; };
try {
  await p.evaluate(() => { __t.ev("window.__re = 0"); });
  const shift = "document.getElementById('app').style.transform";
  const hits = []; p.on("request", r => { if (/\/api\/me(\?|$)/.test(r.url())) hits.push(r.url()); });
  await ev("tab = 'today', scr = null, render(), scrollTo(0, 0)"); await p.waitForTimeout(300);
  let m = await drag([300, 300], [120, 330], {mid: shift}); t(!/translateY\((?!0)/.test(m || ""), "a sideways swipe doesn't pull the page down", m);
  await drag([200, 250], [200, 480], {end: "touchCancel"}); t(hits.length === 0, "a pull the phone takes away doesn't refresh", hits);
  await T("touchStart", 200, 250); for (let y = 260; y <= 480; y += 20){ await T("touchMove", 200, y); await p.waitForTimeout(8); } for (let y = 470; y >= 410; y -= 15){ await T("touchMove", 200, y); await p.waitForTimeout(8); } await T("touchEnd"); await p.waitForTimeout(500); t(hits.length === 0, "a pull on its way back up doesn't refresh", hits);
  await drag([200, 250], [200, 480], {rest: 120}); await p.waitForTimeout(300); t(hits.length >= 1, "a full pull refreshes", hits);
  await ev("tab = 'plan', scr = null, render(), scrollTo(0, 0)"); await p.waitForTimeout(500);
  const box = await p.evaluate(() => { const e = document.querySelector(".pane:not(.off) .weekhead-card") || document.querySelector(".weekhead-card"); const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; }), y = box[1] + box[3] / 2, wk = () => p.evaluate(() => (document.querySelector(".pane:not(.off) .weekhead-card") || document.querySelector(".weekhead-card")).textContent.slice(0, 160) + __t.ev("String(typeof wk === 'undefined' ? '' : wk)"));
  const w0 = await wk(); await drag([300, y], [225, y], {n: 5, gap: 8, rest: 160}); t(await wk() === w0, "a short drag that rests keeps the week", [w0, await wk()]);
  await drag([330, y], [100, y], {end: "touchCancel"}); t(await wk() === w0, "a week swipe the phone takes away keeps the week");
  await drag([330, y], [230, y], {n: 5, gap: 8}); t(await wk() !== w0, "a flick still turns the week", await wk());
  await ev("qsOpen('look')"); await p.waitForTimeout(500);   // no Apple part in this test, so ours shows
  const up = () => p.evaluate(() => !!document.querySelector("body > .back:not(.out) .sheet")), s = await p.evaluate(() => { const r = document.querySelector("body > .back .sheet").getBoundingClientRect(); return [r.left + r.width / 2, r.top + 12]; });
  await drag(s, [s[0], s[1] + 200], {end: "touchCancel"}); t(await up(), "a slide-up stays when the phone takes the touch away"); await drag(s, [s[0], s[1] + 200]); t(!(await up()), "and closes when it is pulled down");
  t(!errs.length, "no errors", errs);
} catch (e){ t(false, "ran to the end", String(e.stack)); }
await b.close(); srv.close(); console.log(bad ? bad + " FAILED" : "ALL PASS"); process.exit(bad ? 1 : 0);
