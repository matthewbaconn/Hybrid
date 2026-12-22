// Shared walk for the running sign-up (plan engine v3, Dec 10, 2026: one question per screen). Browser tests that only
// need to get through the running questions call runTo(p, key) from any running screen: it fills what a screen needs
// (current miles, weight) and taps Next until the screen `key` is showing ("now", "peak", "race", "days", "short",
// "lift", "long", "body", "preview"), or until the running setup is left when key is "build" (Build my plan tapped).
export async function answerTracking(p, on = true){
  // Smoke tests can also run against an earlier release.
  // Build 11 (O-01): a Lose weight pick goes straight to "Your weight and goal"; these walks skip it.
  if (await p.locator('[data-act="d1bodyskip"]').count()){ await p.click('[data-act="d1bodyskip"]'); return; }
  if (!await p.locator('[data-act="wtnext"]').count()) return;
  await p.click('[data-act="wtpick"][data-v="' + on + '"]');
  await p.click('[data-act="wtnext"]');
}
export const RS = p => p.evaluate(() => { const s = [...document.querySelectorAll("section.rsetup")].find(x => !x.closest(".nav-old")); return s ? s.dataset.rs : null; });   // .nav-old: the step sliding away (Build 11)
export async function runTo(p, key, fill = {}){
  for (let i = 0; i < 14; i++){
    await p.waitForTimeout(150);
    await answerTracking(p);
    const k = await RS(p);
    if (k === key) return true;
    if (!k){ if (key === "build") return true; throw new Error("runTo(" + key + "): not on a running screen"); }
    if (k === "now"){
      if (fill.weekly != null) await p.fill("#s-weekly", String(fill.weekly));
      else if (!(await p.inputValue("#s-weekly"))) await p.fill("#s-weekly", "12");
      if (fill.longest != null) await p.fill("#s-longest", String(fill.longest));
    }
    if (k === "body"){
      const b = Object.assign({w: 160}, fill.body || {});
      for (const [id, v] of Object.entries(b)) if (await p.$("#s-" + id) && !(await p.inputValue("#s-" + id))) await p.fill("#s-" + id, String(v));
    }
    await p.click('[data-act="next"]');
  }
  throw new Error("runTo(" + key + "): never reached it");
}
// Run on exactly these days (0 = Mon) and keep any lifting days on them, so a day off has no session at all.
export async function runDays(p, pick, fill = {}){
  await runTo(p, "days", fill);
  await p.evaluate(pick => document.querySelectorAll('input[name="days"]').forEach(x => { x.checked = pick.includes(+x.value); }), pick);
  await runTo(p, "lift", fill);
  await p.evaluate(pick => document.querySelectorAll('input[name="liftDays"]').forEach(x => { x.checked = x.checked && pick.includes(+x.value); }), pick);
}
