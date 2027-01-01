// Cardiac drift on every run (Dec 15, 2026, Matthew: "Yes build it"). Takes lapsOf, driftOf and driftCard straight from
// index.html and checks them on made-up runs:
//   - a steady run whose heart rate holds reads a small drift and "Steady heart"
//   - the same pace with the heart rate climbing 10% in the second half reads about 10% and "Big drift"
//   - a faster second half at a higher heart rate isn't called drift when speed per beat holds
//   - short runs, runs without heart rate and non-runs show nothing
//   - the card's paces follow the km setting
//   - (Dec 16) the first 5 minutes are left out as a warm-up: a low cold-start heart rate no longer reads as drift
// Run: node tests/cardiac_drift.mjs   (also run from tests/plan_features.mjs, so the PR checks run it)
import "../units.js";
import {readFileSync} from "node:fs";
const HU = globalThis.HU, html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const grab = re => { const m = html.match(re); return m ? m[0] : ""; };
const src = grab(/function lapsOf\(a\)\{[\s\S]*?\n\/\* -+ colored route maps/).replace(/\n\/\* -+ colored route maps$/, "");
t(/function driftOf/.test(src) && /function driftCard/.test(src), "found lapsOf, driftOf and driftCard in index.html");
const make = (u, code = src) => new Function("HU", "u", "const units = () => u, uM = () => u === 'metric', rcT = new Map(), ic = () => '', uPn = p => HU.mss(HU.pace(p, units())), uPU = () => HU.pu(units());\n" + code + "\nreturn {driftOf, driftCard};")(HU, u);
const M = make("metric"), I = make("imperial");
t(/const DRIFT_WARM = 300;/.test(src), "the warm-up is 5 minutes");
const OLD = make("imperial", src.replace("const DRIFT_WARM = 300;", "const DRIFT_WARM = 0;"));   // the calculation before Dec 16
const mile = 1609.34, lap = (s, hr) => [mile, s, hr];   // one mile in s seconds at hr bpm
const warmLap = (hr, pace = 540) => [mile * 300 / pace, 300, hr];   // exactly the 5-minute warm-up, at the same pace
const run = laps => ({type: "run", minutes: laps.reduce((t, l) => t + l[1], 0) / 60, laps: JSON.stringify(laps)});
const steady = run([lap(540, 140), lap(540, 141), lap(540, 141), lap(540, 142), lap(540, 142), lap(540, 143)]);
const d1 = I.driftOf(steady);
t(d1 && d1.d < 5 && d1.k === "g" && !d1.mixed, "a steady run reads a small drift (" + (d1 && d1.d.toFixed(1)) + "%) and Steady heart");
const climb = run([warmLap(125), lap(540, 140), lap(540, 140), lap(540, 140), lap(540, 154), lap(540, 154), lap(540, 154)]);
const d2 = I.driftOf(climb);
t(d2 && Math.abs(d2.d - 9.1) < .3 && d2.k === "o", "same pace, heart rate up 10% reads about 9% (" + (d2 && d2.d.toFixed(1)) + "%)");
const big = run([lap(540, 140), lap(540, 140), lap(560, 160), lap(560, 162)]);
const d3 = I.driftOf(big);
t(d3 && d3.d > 10 && d3.k === "w", "slower and higher in the second half reads Big drift (" + (d3 && d3.d.toFixed(1)) + "%)");
const faster = run([lap(600, 140), lap(600, 140), lap(500, 168), lap(500, 168)]);
const d4 = I.driftOf(faster);
t(d4 && Math.abs(d4.d) < 1, "a faster second half at a matching higher heart rate isn't drift (" + (d4 && d4.d.toFixed(1)) + "%)");
const straddle = run([warmLap(120, 900), lap(900, 140), lap(900, 150)]);   // after the warm-up, halfway falls exactly between two laps
const d5 = I.driftOf(straddle);
t(d5 && Math.abs(d5.a.hr - 140) < .01 && Math.abs(d5.b.hr - 150) < .01, "halves split at the halfway time");
const odd = run([warmLap(120, 1200), lap(1200, 140), lap(600, 160)]);   // after the warm-up, the first lap straddles halfway: 900 s in the first half, 300 in the second
const d6 = I.driftOf(odd);
t(d6 && Math.abs(d6.b.hr - (300 * 140 + 600 * 160) / 900) < .01, "a lap across halfway is split by its seconds");
t(I.driftOf(run([lap(540, 140), lap(540, 150)])) === null, "a run under 20 minutes shows nothing");
t(I.driftOf(run([lap(540, 0), lap(540, 0), lap(540, 0)])) === null, "a run with no heart rate shows nothing");
t(I.driftOf(Object.assign(run([lap(540, 140), lap(540, 141), lap(540, 142)]), {type: "bike"})) === null, "a bike ride shows nothing");
t(I.driftOf({type: "run", minutes: 40, laps: "not json"}) === null && I.driftOf({type: "run", minutes: 40}) === null, "bad or missing laps show nothing");
const intervals = run([lap(600, 130), [400, 80, 170], [400, 150, 140], [400, 80, 172], [400, 150, 142], [400, 80, 174], [400, 150, 145], lap(600, 135), lap(600, 136)]);
const d7 = I.driftOf(intervals);
t(d7 && d7.mixed, "an interval run is flagged as changing pace on purpose");
// Cold start (Dec 16): 5 minutes at 112 bpm, then a steady 35 minutes at the same pace. The whole-run halves call that drift;
// leaving out the warm-up reads it as the steady run it was.
const cold = run([[mile * 300 / 540, 300, 112]].concat([146, 147, 147, 148, 148, 149, 149].map(hr => [mile * 300 / 540, 300, hr])));
const dOld = OLD.driftOf(cold), dNew = I.driftOf(cold);
t(dOld && dOld.d >= 5 && !dOld.warm, "before the change, a cold start reads as drift (" + (dOld && dOld.d.toFixed(1)) + "%)");
t(dNew && dNew.d < 2 && dNew.k === "g" && dNew.warm, "with the warm-up left out it reads Steady heart (" + (dNew && dNew.d.toFixed(1)) + "%)");
t(dOld && dNew && dNew.d < dOld.d - 4, "drift drops once the warm-up is left out");
t(dNew && Math.abs(dNew.a.hr - (146 + 147 + 147 + 148 / 2) / 3.5) < .01, "the first half starts after the warm-up");
const trim = I.driftOf(run([lap(600, 110), lap(540, 145), lap(540, 146), lap(540, 146), lap(540, 147)]));   // the warm-up ends inside the first lap
t(trim && Math.abs(trim.a.hr - (300 * 110 + 540 * 145 + 390 * 146) / 1230) < .01, "a lap across the 5-minute mark is trimmed by its seconds (" + (trim && trim.a.hr.toFixed(1)) + " bpm)");
t(/First 5 min left out as warm-up/.test(I.driftCard(cold)) && /\/mi/.test(I.driftCard(cold)), "the card says the warm-up was left out, in miles");
t(/First 5 min left out as warm-up/.test(M.driftCard(cold)) && /\/km/.test(M.driftCard(cold)) && !/\/mi/.test(M.driftCard(cold)), "and in km with the km setting");
t(OLD.driftOf(run([lap(540, 140), lap(540, 150)])) === null && I.driftOf(run([lap(540, 140), lap(540, 150)])) === null, "a run under 20 minutes is unchanged (still no card)");
const ci = I.driftCard(steady), cm = M.driftCard(steady);
t(/Cardiac drift/.test(ci) && /Steady heart/.test(ci) && /\/mi/.test(ci) && !/\/km/.test(ci), "the card reads Steady heart in miles");
t(/\/km/.test(cm) && !/\/mi/.test(cm), "the card's paces follow the km setting");
t(/Big drift/.test(I.driftCard(big)) && /sv-w/.test(I.driftCard(big)), "a big drift card warns");
t(/changed pace on purpose/.test(I.driftCard(intervals)), "an interval run's card says drift is a rough read");
t(I.driftCard({type: "run", minutes: 10}) === "", "no card when there is nothing to show");
// Strides (Dec 30, a member: "leave strides out of heart rate drift"): 6 x 20 s fast at the end of an easy run, heart rate up after each
{
  const pts = (blocks, step = 5) => { const T = {v: 1, t: [0], d: [0], h: [140]}; let tt = 0, dd = 0; for (const [s, v, h] of blocks) for (let k = 0; k < s; k += step){ tt += step; dd += v * step; T.t.push(tt); T.d.push(Math.round(dd)); T.h.push(h); } return T; };
  const easyV = 1609.34 / 540, many = n => Array.from({length: n}, () => [[20, 5.2, 158], [60, easyV * .95, 156]]).flat();
  const withT = (T, minutes) => { const id = "t" + Math.random(), M2 = new Map([[id, {t: T}]]), code = src;
    const api = new Function("HU", "HP", "rcT", "const units = () => 'imperial', uM = () => false, ic = () => '', uPn = p => HU.mss(HU.pace(p, units())), uPU = () => HU.pu(units());\n" + code + "\nreturn {driftOf, driftCard, strideCut};")(HU, globalThis.HP, M2);
    const lapsJ = JSON.stringify(globalThis.HP.trackSplits(T, 1609.344).map(x => [x.m, x.s, x.hr])); return {api, a: {id, type: "run", minutes, laps: lapsJ}}; };
  await import("../plan.js");
  const plain = withT(pts([[2400, easyV, 142]]), 40), D0 = plain.api.driftOf(plain.a);
  t(D0 && !D0.strides && !/strides/.test(plain.api.driftCard(plain.a)), "an easy run with no strides is read as before");
  const str = withT(pts([[1920, easyV, 142], ...many(6)]), 40), D1 = str.api.driftOf(str.a);
  const before = make("imperial", src.replace("const st = stridesOut(a, all);", "const st = null;")).driftOf(str.a);
  t(D1 && D1.strides === 6 && Math.abs(D1.d) < 1 && Math.abs(D1.b.hr - 142) < .5, "6 strides at the end are left out with the minute after each: drift " + (D1 && D1.d.toFixed(1)) + "%");
  t(before && Math.abs(before.d - D1.d) > .5, "with them in, the same run read " + (before && before.d.toFixed(1)) + "%");
  t(/First 5 min left out as warm-up, and your 6 strides with the minute after each/.test(str.api.driftCard(str.a)), "and the card says so");
  t(D1 && !D1.mixed, "an easy run with strides isn't called a run that changed pace on purpose");
  const reps = withT(pts([[600, easyV, 135], ...Array.from({length: 6}, () => [[90, 4.6, 170], [90, 2.2, 150]]).flat(), [900, easyV, 145]]), 43);
  t(!reps.api.driftOf(reps.a).strides, "400 m repeats are a workout, not strides: nothing is taken out");
  const half30 = withT(pts([[900, easyV, 140], ...Array.from({length: 20}, () => [[30, 4.6, 165], [30, 2.4, 158]]).flat(), [600, easyV, 145]]), 45);
  t(!half30.api.driftOf(half30.a).strides, "20 x 30 s on, 30 s off is a workout too");
  const two = withT(pts([[1500, easyV, 142], ...many(2), [900, easyV, 143]]), 43); t(!two.api.driftOf(two.a).strides, "one or two bursts (a road crossed, GPS) are left alone");
  const long = withT(pts([[4500, easyV, 142], ...many(6)], 10), 83); t(long.api.driftOf(long.a).strides === 6, "found on a longer run too, where the points are 10 seconds apart");
  const l = I.driftOf(run([lap(540, 140), lap(540, 141), lap(540, 141), lap(540, 142), [104, 20, 158], [170, 60, 155], [104, 20, 158], [170, 60, 155], [104, 20, 158], [170, 60, 155], [104, 20, 158], [170, 60, 155]]));
  t(l && l.strides === 4 && l.b.hr < 143, "strides pressed as laps on the watch are left out as well");
}
t(/h \+= [^;]*driftCard\(a\)/.test(html), "the run's detail screen shows the card");
console.log(bad ? bad + " failed" : "cardiac drift: all pass"); if (process.argv[1] && process.argv[1].endsWith("cardiac_drift.mjs")) process.exit(bad ? 1 : 0);
export default bad;
