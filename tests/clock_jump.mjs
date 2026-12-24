// Move a page's pretend clock (Playwright's p.clock) forward, and make sure it really moved (Dec 24, 2026).
// In Playwright 1.56, which GitHub's checks use, a tick of the clock's own that was already running can set the clock back when it
// ends, so a jump of 70 seconds became 2 in about 1 run in 20. The app then rightly did nothing, and the test blamed the app.
// Stop the ticking, jump, let that tick end, look at the page's clock, and only then start it again.
export async function jumpClock(p, ms){
  const now = () => p.evaluate(() => Date.now()), to = await now() + ms;
  await p.clock.pauseAt(to);
  for (let i = 0; i < 20; i++){ await p.waitForTimeout(60); const d = to - await now(); if (d <= 0) break; await p.clock.fastForward(d); }
  if (await now() < to) throw new Error("the pretend clock didn't move on: the test is broken, not the app");
  await p.clock.resume();
}
