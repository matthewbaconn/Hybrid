// A guided run with the phone locked (Jan 1, 2027). iOS pauses the page when the screen locks: the voice stopped and the distance stopped,
// and the gap was counted as one straight line. With GPS on, the iPhone app's own part (ios/App/App/MilesetRunPlugin.swift) goes on, and the
// page counts its points when it's back. This tests the page's half with a pretend iPhone part and a pretend clock:
//   - GPS on: the iPhone part gets the voice's lines as clock times (each step, "10 seconds", the end), again after Next, Pause and Resume
//   - locked and back: the real path counts, not a straight line; the splits stay quiet; the steps move on by the clock
//   - a run whose plan ends while locked is saved with its own time and distance, and the iPhone part is told to stop
//   - the page reloaded while locked: Keep going counts the points too
//   - GPS off, or the web app: nothing is sent and the page works as before
// Run: node tests/locked_run.mjs   (made-up member, mocked API, serves this folder itself)
process.env.ENGINE = process.env.ENGINE || "chromium"; process.env.SWEEP = "0";
import {chromium} from "playwright";
const {openApp, member, TODAY, NOW, srv} = await import("../tools/build11_audit_shots.mjs");
let bad = 0; const t = (ok, n, x) => { console.log((ok ? "ok   " : "FAIL ") + n + (ok || x == null ? "" : "\n     " + JSON.stringify(x).slice(0, 400))); if (!ok) bad++; };
const b = await chromium.launch();
const PHONE = on => { let vis = "visible"; Object.defineProperty(document, "visibilityState", {get: () => vis}); Object.defineProperty(document, "hidden", {get: () => vis === "hidden"});
  window.__vis = v => { vis = v; document.dispatchEvent(new Event("visibilitychange")); }; window.__said = []; window.__run = {sync: [], stop: 0, take: [], pts: []};
  speechSynthesis.speak = u => window.__said.push(u.text);
  Object.defineProperty(navigator, "geolocation", {value: {watchPosition: ok => { window.__geo = ok; return 7; }, clearWatch: () => { window.__geo = null; }, getCurrentPosition: () => {}}});
  const R = window.__run, P = {}; if (on) P.MilesetRun = {sync: async o => { R.sync.push(JSON.parse(JSON.stringify(o))); return {on: true}; }, stop: async () => { R.stop++; }, take: async o => { R.take.push(o); return {points: R.pts.filter(x => x[0] > o.since), on: true}; }};
  window.Capacitor = {isNativePlatform: () => on, getPlatform: () => on ? "ios" : "web", Plugins: P}; };
async function open(on = true){ const me = member(); const o = await openApp(b, {native: on, me, init: PHONE, initArg: on, dsf: 1}); await o.p.evaluate(() => { window.__said.length = 0; }); return o; }
const STEPS = [{label: "Warm up", sec: 60, k: "E", kind: "warm"}, {label: "Steady", sec: 600, k: "E", kind: "work"}, {label: "Cool down", sec: 120, k: "E", kind: "cool"}];
// the page's clock is set by hand; its own timers still run on real time
const at = async (p, ms) => { await p.context().clock.setFixedTime(new Date(Date.parse(NOW) + ms)); };
const start = p => p.evaluate(S => { __t.ev(`playerOpen(dayOf(TODAY).sessions[0], TODAY + "-0"); PL.steps = ${JSON.stringify(S)}; PL.i = 0; PL.left = 60; plAct("gps")`); }, STEPS);
const PL = p => p.evaluate(() => __t.ev("PL && ({i: PL.i, left: PL.left, mi: PL.mi, run: PL.run, split: PL.split, splitAt: PL.splitAt, hold: !!PL.hold, pts: PL.pts.length})"));
const T0 = Date.parse(NOW), pt = (s, mi, side = 0) => [T0 + s * 1e3, 38.9 + mi / 69.05, -77.03 + side / 53.7, 8, 12];
const geo = (p, s, mi) => p.evaluate(x => window.__geo({coords: {latitude: x[1], longitude: x[2], accuracy: 8}, timestamp: x[0]}), pt(s, mi));
try {
  { const {p, ctx, errs} = await open(); await start(p); let R = await p.evaluate(() => window.__run), s = R.sync.at(-1);
    t(s && s.voice && !s.paused && s.cues.length === 6, "GPS on: the voice's lines go to the iPhone part", s);
    t(s.cues.map(c => Math.round((c.at - T0) / 1e3)).join() === "50,60,650,660,770,780" && /^Steady/.test(s.cues[1].say) && s.cues[0].say === "10 seconds" && s.cues[5].end === true, "each line at its own clock time, the last one ends the run", s.cues);
    await geo(p, 1, 0); await at(p, 5e3); await p.waitForTimeout(400); await p.evaluate(() => { window.__said.length = 0; __vis("hidden"); });
    // locked for 5 minutes: 0.5 mi out and 0.5 mi back. A straight line would count almost nothing
    const pts = []; for (let i = 1; i <= 60; i++) pts.push(pt(5 + i * 5, i <= 30 ? i / 60 : 1 - i / 60)); await p.evaluate(x => { window.__run.pts = x; }, pts);
    await at(p, 305e3); await p.waitForTimeout(700); const h = await PL(p); t(h.i === 0 && h.mi < .01, "locked: the page counts nothing by itself", h);
    await geo(p, 304, .01); t((await PL(p)).mi < .01, "a fix that lands before the locked part is counted doesn't draw a straight line");
    await p.evaluate(() => __vis("visible")); await p.waitForTimeout(600); const a = await PL(p);
    t(Math.abs(a.mi - 1) < .02, "back: the real path counts, out and back (1.00 mi)", a); t(a.i === 1 && Math.abs(a.left - 355) < 2 && Math.abs(a.run - 305) < 2, "back: the clock is on the right step", a);
    t(a.pts > 20, "back: the map has the locked part too", a); t(!(await p.evaluate(() => window.__said)).some(x => /split/.test(x)), "a mile passed while locked isn't said twice", await p.evaluate(() => window.__said));
    s = (await p.evaluate(() => window.__run)).sync.at(-1); t(Math.round((s.cues[1].at - T0) / 1e3) === 660 && Math.abs(s.metres - 1609) < 35, "and the iPhone part is up to date again", s);
    await p.click('#player [data-pl="pause"]'); s = (await p.evaluate(() => window.__run)).sync.at(-1); t(s.paused && !s.cues.length, "Pause: no lines left to say", s);
    await p.click('#player [data-pl="pause"]'); await p.click('#player [data-pl="next"]'); s = (await p.evaluate(() => window.__run)).sync.at(-1); t(!s.paused && s.cues.length === 2 && Math.round((s.cues[1].at - T0) / 1e3) === 425, "Next: the lines move to the new step", s);
    await p.click('#player [data-pl="voice"]'); t((await p.evaluate(() => window.__run)).sync.at(-1).voice === false, "Voice off is passed on"); await p.click('#player [data-pl="voice"]');
    await p.click('#player [data-pl="gps"]'); t((await p.evaluate(() => window.__run)).stop >= 1, "GPS off: the iPhone part stops"); t(!errs.length, "no page errors", errs); await ctx.close(); }
  { const {p, ctx} = await open(); let saved = null; await p.route(/\/api\/activity$/, r => { saved = r.request().postDataJSON(); r.fulfill({json: {activity: {...saved, id: "x1", source: "manual"}}}); });
    await start(p); await geo(p, 1, 0); await at(p, 5e3); await p.waitForTimeout(400); await p.evaluate(() => __vis("hidden"));
    const pts = []; for (let i = 1; i <= 400; i++) pts.push(pt(5 + i * 5, i * 5 / 600)); await p.evaluate(x => { window.__run.pts = x; }, pts);   // they ran on past the plan's end (780 s)
    await at(p, 2005e3); await p.evaluate(() => __vis("visible")); await p.waitForTimeout(1500);
    t(saved && saved.minutes === 13 && Math.abs(saved.mi - 1.29) < .03, "the plan ended while locked: saved with its own 13 minutes and distance", saved && {m: saved.minutes, mi: saved.mi});
    t((await p.evaluate(() => window.__run)).stop >= 1, "and location stops"); await ctx.close(); }
  { const {p, ctx} = await open(); await start(p); await geo(p, 1, 0); await at(p, 5e3); await p.waitForTimeout(400); await p.evaluate(() => __vis("hidden")); await at(p, 65e3);
    await p.reload(); await at(p, 65e3); await p.waitForSelector("#plres", {timeout: 15000}); await p.evaluate(x => { window.__run.pts = x; }, Array.from({length: 12}, (_, i) => pt(5 + (i + 1) * 5, (i < 6 ? i + 1 : 11 - i) / 60)));
    await p.click('#plres [data-r="go"]'); await p.waitForTimeout(700); const a = await PL(p); t(a && Math.abs(a.mi - 12 / 60) < .02 && a.i === 1, "the page was reloaded while locked: Keep going counts the path too", a); await ctx.close(); }
  { const {p, ctx} = await open(false); await start(p); await geo(p, 1, 0); await p.evaluate(() => __vis("hidden")); await geo(p, 60, .1); await p.evaluate(() => __vis("visible")); await p.waitForTimeout(300);
    const a = await PL(p), R = await p.evaluate(() => window.__run); t(Math.abs(a.mi - .1) < .005 && !R.sync.length && !R.take.length, "the web app counts as before", [a, R]); await ctx.close(); }
} catch(e){ console.log("FAIL " + (e && e.stack || e)); bad++; }
await b.close(); srv.close(); console.log(bad ? bad + " FAILED" : "ALL PASS"); process.exit(bad ? 1 : 0);
