// Run with --unit for the release handler alone, or without flags for the mocked app too.
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
const start = html.indexOf("const settle = (to, ms");
const stop = html.indexOf('addEventListener("touchend"', start);
assert(start >= 0 && stop > start);
const release = new vm.Script(html.slice(start, stop) + "end(cancelled)");
for (const isNativeIOS of [true, false]) for (const reduceMotion of [true, false])
  for (const cancelled of [true, false]){
    const events = [], timers = [];
    const state = {isNativeIOS, reduceMotion, cancelled, x0: 1, on: true, dx: 220,
      pts: [[0, 220]], lastT: 0, v: 0, past: true, innerWidth: 393, busy: false,
      performance: {now: () => 2000}, sysBackAt: 0, swipeBackAt: 0, noVT: false,
      appEl: {style: {}}, under: null, edge: null, raf: 7,
      cancelAnimationFrame: id => events.push(id), paint: () => events.push("paint"),
      btn: {isConnected: true, click: () => events.push("back")}, clear: () => events.push("clear"),
      setTimeout: (fn, ms) => timers.push({fn, ms})};
    release.runInNewContext(state);
    const instant = isNativeIOS && reduceMotion;
    assert.equal(state.busy, !instant);
    assert.equal(state.raf, 0);
    assert.equal(timers.length, instant ? 0 : 1);
    if (!instant){
      assert.deepEqual(events, [7, "paint"]);
      assert.equal(timers[0].ms, cancelled ? 240 : 288);
      timers[0].fn();
    }
    assert.deepEqual(events, [7, ...instant ? [] : ["paint"], ...cancelled ? [] : ["back"], "clear"]);
    assert.equal(state.busy, false);
  }
console.log("Swipe release checks passed");

if (!process.argv.includes("--unit")){
  process.env.ENGINE = "chromium";
  process.env.SWEEP = "0";
  const {chromium} = await import("playwright");
  const {openApp, member, srv} = await import("../tools/build11_audit_shots.mjs");
  let browser;
  try {
    browser = await chromium.launch();
    for (const native of [true, false]){
      const {p, ctx, errs} = await openApp(browser, {native, me: member(), dsf: 1});
      await p.emulateMedia({reducedMotion: "reduce"});
      await p.waitForFunction(() => __t.ev("reduceMotion"));
      await p.evaluate(() => __t.ev('go("fuel")'));
      await p.locator('.scrbar [data-act="back"]:visible').first().waitFor();
      await p.waitForTimeout(900);
      for (const cancel of [true, false]){
        const tracking = await p.evaluate(cancel => {
          const app = document.getElementById("app");
          const touch = (type, x) => app.dispatchEvent(new TouchEvent(type, {
            bubbles: true, cancelable: true, touches: x == null ? [] :
              [new Touch({identifier: 1, target: app, clientX: x, clientY: 300})]
          }));
          touch("touchstart", 2);
          touch("touchmove", 25);
          touch("touchmove", innerWidth * .7);
          const started = app.classList.contains("swiping");
          touch(cancel ? "touchcancel" : "touchend");
          return [started, app.classList.contains("swiping")];
        }, cancel);
        assert.deepEqual(tracking, [true, !native]);
        await p.waitForTimeout(400);
        assert.equal(await p.locator("#swipe-under, #swipe-edge, #app.swiping").count(), 0);
        assert.equal(await p.evaluate(() => __t.ev('scr === "fuel"')), cancel);
      }
      assert.deepEqual(errs, []);
      await ctx.close();
    }
  } finally { await browser?.close(); srv?.close(); }
}
