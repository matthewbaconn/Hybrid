// The run screen on small phones, the largest text and a phone on its side (Dec 30, 2026): Pause, Next and Finish are always in reach,
// and the voice and GPS buttons can be scrolled to. Before, on a small iPhone with the largest text, a run could only be left by closing the app.
// Run: node tests/run_screen_fits.mjs
import {kit} from "./path_kit.mjs";
const {p, t, act, open, wait, step, end} = await kit({wall: true, ios: true, now: "2027-01-10T15:00:00Z", profile: {goal: "half", raceDate: "2027-04-18", weekly: 20, longest: 7, days: [1, 3, 4, 6], longDay: 6, prDist: "none", weight: 170, heightIn: 70, age: 30, sex: "m", daily: "some", pv: 6, start: "2026-12-07", built: "2026-12-07", rwFit: 1}});
await open();
const reach = s => p.evaluate(s => [...document.querySelectorAll(s)].filter(b => { const r = b.getBoundingClientRect(), h = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !(r.left >= 0 && r.right <= innerWidth + 1 && r.top >= 0 && r.bottom <= innerHeight + 1 && (h === b || b.contains(h))); }).map(b => b.innerText), s);
for (const [w, h, fs] of [[320, 568, 28], [375, 667, 28], [375, 667, 16], [393, 852, 28], [667, 375, 16], [852, 393, 16]]) await step(w + " by " + h + ", text " + fs, async () => {
  await p.setViewportSize({width: w, height: h}); await p.evaluate(f => { document.documentElement.style.fontSize = f + "px"; }, fs); await act({act: "play", key: "2027-01-10-0"}); await wait(300);
  const off = await reach("#player .pl-btns button"); await p.evaluate(() => { const e = document.getElementById("player"); e.scrollTop = e.scrollHeight; }); await wait(100); const off2 = await reach("#player button");
  t(!off.length && !off2.length, w + " by " + h + ", text " + fs + ": every button of the run is in reach", [off, off2]); await p.evaluate(() => { document.documentElement.style.fontSize = ""; document.getElementById("player").scrollTop = 1e5; });
  await p.locator('#player [data-pl="end"]').click(); await wait(100); const off3 = await reach("#player .pl-btns button"); t(!off3.length, w + " by " + h + ", text " + fs + ": so are Finish and Keep going when it asks", off3);
  await p.locator('#player [data-pl="endyes"]').click(); await wait(400); });
await end();
