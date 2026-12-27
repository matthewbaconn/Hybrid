// Skip works the same for a run and a strength workout, also on a day with both (Dec 23, 2026): a member can skip just one of them,
// and can still skip the run after the strength workout is done (before, one done or logged workout took Skip off the whole day).
// Also: HYROX stays on one line in the month calendar on the smallest iPhone.
//   node tests/skip_one.mjs
process.env.ENGINE = "chromium"; process.env.SWEEP = "0";
const {chromium} = await import("playwright"), {openApp, member, TODAY} = await import("../tools/build11_audit_shots.mjs");
let bad = 0; const t = (ok, n) => { console.log((ok ? "ok   " : "FAIL ") + n); if (!ok) bad++; };
const b = await chromium.launch();
async function open(o, w = 393, h = 852, theme = "dark"){ const x = await openApp(b, {theme, native: true, me: member(o), w, h, dsf: 1}); return {...x, E: c => x.p.evaluate(c => __t.ev(c), c)}; }
const shown = (p, s) => p.evaluate(s => [...document.querySelectorAll(s)].filter(e => e.getClientRects().length && !e.closest(".back.out")).map(e => e.innerText.trim()), s);
const click = async (p, s) => { const n = await p.evaluate(s => { const e = [...document.querySelectorAll(s)].find(e => e.getClientRects().length && !e.closest(".back.out")); if (e) e.click(); return !!e; }, s); await p.waitForTimeout(600); return n; };
const PDS = ".back:not(.out) .pds ";

for (const theme of ["dark", "light"]){
  const {ctx, p, E, errs} = await open({}, 393, 852, theme);
  const d = await E("plan.weeks.flatMap(w => w.days).find(d => d.date > TODAY && d.sessions.length === 2 && d.sessions.some(s => s.type === 'lift') && d.sessions.some(s => s.mi)).date");
  const st = () => E("dayOf('" + d + "').sessions.map(s => [s.type, s.skipped ? 1 : 0])"), run = (await st()).findIndex(x => x[0] !== "lift"), lift = 1 - run;
  const day = async () => { await E("closeMenu(); pdsOpen('" + d + "')"); await p.waitForTimeout(500); };
  await day(); await click(p, PDS + ".skb");
  const opts = await shown(p, ".back .skp button"); t(opts.length === 4 && /both/i.test(opts[2]), theme + ": a day with a run and strength asks which one to skip (" + opts.join(" | ") + ")");
  await click(p, '.skp [data-act="skipone"][data-i="' + run + '"]'); let s = await st();
  t(s[run][1] === 1 && s[lift][1] === 0, theme + ": just the run is skipped, strength stays");
  await day(); t((await shown(p, PDS + '[data-act="unskip"]')).length === 1 && (await shown(p, PDS + ".skb")).length === 1, theme + ": the skipped run can be put back, strength can still be skipped");
  await click(p, PDS + ".skb"); s = await st(); t(s.every(x => x[1]), theme + ": then strength skips in one tap, nothing to pick");
  await day(); t((await shown(p, PDS + '[data-act="unskip"]')).length === 1, theme + ": all skipped shows one Put it back");
  await click(p, PDS + '[data-act="unskip"]'); s = await st(); t(s.every(x => !x[1]), theme + ": it puts both back");
  await day(); await click(p, PDS + ".skb"); await click(p, '.skp [data-act="skipone"][data-i="' + lift + '"]'); s = await st(); t(s[lift][1] === 1 && s[run][1] === 0, theme + ": just strength works the same way");
  await day(); await click(p, PDS + '[data-act="unskip"]'); s = await st(); t(s.every(x => !x[1]), theme + ": one skipped workout is put back on its own");
  await day(); await click(p, PDS + ".skb"); await click(p, ".skp [data-act=skipall]"); s = await st(); t(s.every(x => x[1]), theme + ": Skip both skips both");
  t(!errs.length, theme + ": no page errors " + errs.slice(0, 2)); await ctx.close();
}
// strength done, run left: today, and a day this week
{ const {ctx, p, E} = await open({profile: {liftDays: [1, 3]}});
  for (const [name, d] of [["today", TODAY], ["two days ago", "2026-12-15"]]){
    const ty = await E("dayOf('" + d + "').sessions.map(s => s.type)"), l = ty.indexOf("lift"), r = ty.findIndex(x => x !== "lift"); if (l < 0 || r < 0){ t(false, name + ": has a run and strength"); continue; }
    await E("acts = acts.filter(a => a.date !== '" + d + "'); ['0','1'].forEach(i => delete done['" + d + "-' + i]); done['" + d + "-" + l + "'] = 1; fbCache = null; render()");
    t(await E("canSkip('" + d + "')"), name + ": strength is done, the run can still be skipped");
    await E("closeMenu(); pdsOpen('" + d + "')"); await p.waitForTimeout(500); await click(p, PDS + ".skb");
    t((await E("dayOf('" + d + "').sessions.map(s => s.skipped ? 1 : 0)")).every((x, i) => x === (i === r ? 1 : 0)), name + ": only the run is skipped, the done strength stays done");
    t(!(await E("canSkip('" + d + "')")), name + ": nothing left to skip");
    if (d === TODAY){ await E("setTab('today'); render()"); await p.waitForTimeout(500); const h = (await shown(p, ".dhero"))[0] || ""; t(/strength/i.test(h) && !/also today/i.test(h), "today: the one workout left isn't called Also today"); }
  }
  await ctx.close(); }
// the month calendar
for (const w of [320, 375, 430]){ const {ctx, p, E} = await open({profile: {goal: "hyrox"}}, w, 667);
  await E("setTab('plan')"); await p.waitForTimeout(400); await E("go('cal')"); await p.waitForTimeout(800);
  const r = await p.evaluate(() => [...document.querySelectorAll(".cl")].filter(e => e.innerText.trim() === "HYROX" || e.textContent === "HYROX").map(e => { const q = document.createRange(); q.selectNodeContents(e); const c = [...q.getClientRects()], b = e.getBoundingClientRect(); return c.length === 1 && c[0].right <= b.right + .5; }));
  t(r.length > 2 && r.every(Boolean), w + " px wide: HYROX is on one line and fits (" + r.filter(Boolean).length + " of " + r.length + ")"); await ctx.close(); }
await b.close(); console.log(bad ? bad + " failed" : "skip one: all checks pass"); process.exit(bad ? 1 : 0);
