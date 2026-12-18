// Visitor-style check of a deployed (or local) copy of the site: the hero video must actually move, smooth, on desktop and iPhone size.
//   node verify-site.mjs https://<preview-host>   [--shots <dir>]
import {chromium, devices} from "playwright";
import fs from "node:fs";
const base = process.argv[2].replace(/\/$/, ""); const si = process.argv.indexOf("--shots"); const shots = si > 0 ? process.argv[si + 1] : null; if (shots) fs.mkdirSync(shots, {recursive: true});
const pages = ["/", "/how-it-works", "/whats-new", "/founder", "/get-the-app", "/ambassadors", "/fueling-calculator", "/calorie-calculator-for-runners", "/carb-loading-calculator", "/race-pace-calculator", "/hyrox-pace-calculator", "/training-load-check", "/hyrox-training-plan", "/marathon-plan-with-lifting", "/running-and-strength-training-plan", "/triathlon-training-plan", "/5k-plan-for-beginners", "/half-marathon-plan-for-lifters", "/marathon-plan-that-adapts-to-sleep", "/runna-alternative-with-food-tracking", "/privacy.html", "/terms", "/support", "/sitemap.xml", "/robots.txt"];
let bad = 0; const say = (ok, m) => { console.log((ok ? "PASS " : "FAIL ") + m); if (!ok) bad++; };
for (const p of pages) { const r = await fetch(base + p, {redirect: "follow"}); say(r.status === 200, `${p} -> ${r.status}`); }
const b = await chromium.launch({channel: "chrome"});
for (const [name, ctxo] of [["desktop", {viewport: {width: 1440, height: 900}}], ["iphone", {...devices["iPhone 14"], channel: undefined}]]) {
  for (const reduced of [false, true]) {
    const ctx = await b.newContext({...ctxo, colorScheme: "dark", reducedMotion: reduced ? "reduce" : "no-preference"}); const p = await ctx.newPage(); const errs = [];
    p.on("pageerror", e => errs.push(String(e).slice(0, 120))); p.on("requestfailed", r => { if (!/hybrid-api/.test(r.url())) errs.push("failed " + r.url().slice(0, 90)); });
    await p.goto(base + "/", {waitUntil: "load"}); await p.waitForTimeout(3500);
    const t0 = await p.evaluate(() => document.querySelector(".bgv .lo").currentTime); await p.waitForTimeout(2500);
    const s = await p.evaluate(() => { const v = document.querySelector(".bgv .lo"); const q = v.getVideoPlaybackQuality(); return {t: v.currentTime, paused: v.paused, w: v.videoWidth, src: v.currentSrc.replace(/^.*\//, "").slice(0, 30), dropped: q.droppedVideoFrames, total: q.totalVideoFrames, over: document.documentElement.scrollWidth - innerWidth}; });
    // pixels really change: compare two hero crops 1 s apart
    const a = await p.screenshot({clip: {x: 0, y: 120, width: ctxo.viewport?.width || 390, height: 300}}); await p.waitForTimeout(1000); const c = await p.screenshot({clip: {x: 0, y: 120, width: ctxo.viewport?.width || 390, height: 300}});
    const moved = Buffer.compare(a, c) !== 0;
    say(!s.paused && s.t - t0 > 2 && s.w >= 1280 && s.over <= 0 && moved && s.dropped / Math.max(1, s.total) < .05, `${name}${reduced ? " reduced-motion" : ""}: video ${s.src} playing t+${(s.t - t0).toFixed(1)}s in 2.5s, ${s.w}px wide, dropped ${s.dropped}/${s.total}, pixels change=${moved}, overflow=${s.over}${errs.length ? " errors: " + errs.join("; ") : ""}`);
    if (shots && !reduced) await p.screenshot({path: `${shots}/${name}-home.png`}); await ctx.close();
  }
}
await b.close(); console.log(bad ? `${bad} FAILED` : "ALL PASSED"); process.exit(bad ? 1 : 0);
