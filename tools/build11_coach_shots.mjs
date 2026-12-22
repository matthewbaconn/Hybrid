// Build 11, C-01 (Dec 18, 2026): pictures of the coach's Add card at iPhone size, light and dark, in WebKit with the
// iPhone-app flag faked (window.Capacitor), using the made-up member and mocked API of build11_audit_shots.mjs.
// No live API, no real member: the coach's reply is a fixed mock.
//   node tools/build11_coach_shots.mjs                       after pictures + option pictures (this checkout)
//   ROOT=<checkout of the old app> STAGE=before node tools/build11_coach_shots.mjs     the "before" pictures
import fs from "node:fs"; import path from "node:path";
import {webkit} from "playwright";
import {openApp, member, TODAY, srv} from "./build11_audit_shots.mjs";

const STAGE = process.env.STAGE || "after";
const FIX = "docs/build11-fixes/C-01", OPT = "docs/build11-options/C-01";
fs.mkdirSync(FIX, {recursive: true}); fs.mkdirSync(OPT, {recursive: true});
const add = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const SAT = add(TODAY, (6 - new Date(TODAY + "T12:00:00Z").getUTCDay() + 7) % 7);
const REPLIES = {
  strength: {q: "Add an extra strength session today", r: {answer: "Tap below to add it. Keep it to moderate weights, since your long run is on Saturday.", actions: [{type: "add", date: TODAY, kind: "lift", title: "Strength · full body", min: 45}]}},
  run: {q: "Add a 3 mile easy run Saturday", r: {answer: "Sure. Tap below to add an easy 3 miles on Saturday, on top of your long run. Keep it truly easy.", actions: [{type: "add", date: SAT, kind: "easy", title: "Easy run · 3 mi", mi: 3}]}}
};
const browser = await webkit.launch(), problems = [];
async function scene(theme, w, h, which){
  const me = member();
  const {ctx, p, errs} = await openApp(browser, {theme, native: true, me, w, h, dsf: 2});
  p.__ask = () => REPLIES[which].r;
  await p.evaluate(() => __t.askOpen()); await p.waitForTimeout(400);
  await p.evaluate(q => __t.ev("askSend(" + JSON.stringify(q) + ")"), REPLIES[which].q); await p.waitForTimeout(900);
  const shot = async f => { await p.evaluate(() => { const l = document.querySelector(".ask-log"); if (l) l.scrollTop = l.scrollHeight; }); await p.waitForTimeout(250); await p.screenshot({path: f}); };
  return {ctx, p, errs, shot, me};
}
const sizes = [[393, 852], [375, 667]];
for (const theme of ["light", "dark"]) for (const [w, h] of sizes){
  const tag = theme + (w === 393 ? "" : "-" + w);
  if (STAGE === "before"){
    const s = await scene(theme, w, h, "strength"); await s.shot(path.join(FIX, "before-" + tag + ".png"));
    const txt = await s.p.evaluate(() => document.querySelector(".ask-acts") ? document.querySelector(".ask-acts").innerText : "");
    if (!/isn't possible/.test(txt)) problems.push("before " + tag + ": expected the dead line, got " + JSON.stringify(txt));
    await s.ctx.close(); continue;
  }
  // after: the card, then Confirm, then Undo
  const s = await scene(theme, w, h, "strength");
  const card = await s.p.evaluate(() => { const c = document.querySelector(".ask-add"); return c ? c.innerText : ""; });
  if (!/Add to today/.test(card) || !/Strength · full body · 45 min/.test(card) || !/Not now/.test(card) || !/Confirm/.test(card)) problems.push(tag + " card text: " + JSON.stringify(card));
  const wide = await s.p.evaluate(() => { const c = document.querySelector(".ask-add"), sh = document.querySelector(".asks"); return c && sh ? c.getBoundingClientRect().right > sh.getBoundingClientRect().right + 0.5 || document.documentElement.scrollWidth > innerWidth : true; });
  if (wide) problems.push(tag + ": the card runs off the sheet");
  await s.shot(path.join(FIX, "after-card-" + tag + ".png"));
  await s.p.click('.ask-add [data-act="askdo"]'); await s.p.waitForTimeout(500);
  const doneTxt = await s.p.evaluate(() => (document.querySelector(".ask-done") || {}).innerText || "");
  const todayN = await s.p.evaluate(TODAY => __t.plan.weeks.flatMap(w => w.days).find(d => d.date === TODAY).sessions.filter(x => x.added).length, TODAY);
  const saved = JSON.stringify((s.me.profile || {}).adds || null);
  if (!/Added Strength · full body · 45 min to today/.test(doneTxt) || todayN !== 1 || !/"kind":"lift"/.test(saved)) problems.push(tag + " confirm: " + JSON.stringify({doneTxt, todayN, saved}));
  await s.shot(path.join(FIX, "after-confirmed-" + tag + ".png"));
  await s.p.click('[data-act="askundo"]'); await s.p.waitForTimeout(500);
  const todayU = await s.p.evaluate(TODAY => __t.plan.weeks.flatMap(w => w.days).find(d => d.date === TODAY).sessions.filter(x => x.added).length, TODAY);
  if (todayU !== 0 || (s.me.profile || {}).adds) problems.push(tag + " undo left the add: " + JSON.stringify({todayU, adds: s.me.profile.adds}));
  await s.shot(path.join(FIX, "after-undone-" + tag + ".png"));
  if (s.errs.length) problems.push(tag + " page errors: " + s.errs.join(" | "));
  await s.ctx.close();
  if (w !== 393) continue;
  // the Saturday run, confirmed, then the day on Today's plan
  const r = await scene(theme, w, h, "run"); await r.shot(path.join(FIX, "after-saturday-card-" + tag + ".png"));
  await r.p.click('.ask-add [data-act="askdo"]'); await r.p.waitForTimeout(400);
  await r.p.evaluate(() => { __t.close(); __t.setTab("plan"); }); await r.p.waitForTimeout(700);
  await r.p.evaluate(() => { const e = [...document.querySelectorAll("#app .day-h")].find(x => /Saturday/.test(x.textContent) && /Dec 19/.test(x.textContent)); if (e){ e.scrollIntoView({block: "start"}); scrollBy(0, -90); } }); await r.p.waitForTimeout(300);
  await r.p.screenshot({path: path.join(FIX, "after-plan-saturday-" + tag + ".png")});
  await r.ctx.close();
  // layout options (393 only): A = one-tap button, B = the card (built, default), C = one compact row
  const o = await scene(theme, w, h, "strength");
  await o.shot(path.join(OPT, "option-b-" + theme + ".png"));
  await o.p.evaluate(() => { __t.ask.msgs.forEach(m => (m.actions || []).forEach(a => { a.later = true; })); __t.ev("askRender()"); });
  await o.shot(path.join(OPT, "option-a-" + theme + ".png"));
  await o.p.evaluate(() => { const b = document.querySelector('.ask-acts [data-act="askdo"]'); if (!b) return;
    const row = document.createElement("div"); row.className = "ask-done";
    row.innerHTML = '<span style="display:grid;gap:2px"><b style="font-size:0.875rem">Strength · full body · 45 min</b><small style="color:var(--muted)">Add to today. Everything planned stays.</small></span>' +
      '<span style="display:flex;gap:6px;align-items:center;flex:none"><button type="button" class="ask-undo" style="color:var(--muted)">Not now</button><button type="button" class="btn primary" style="min-height:36px;padding:0 14px;background:var(--accent,#BE383E);color:#fff;border:0">Add</button></span>';
    b.replaceWith(row); });
  await o.shot(path.join(OPT, "option-c-" + theme + ".png"));
  await o.ctx.close();
}
await browser.close(); srv.close();
console.log(problems.length ? "PROBLEMS:\n" + problems.join("\n") : "ALL PASS (" + STAGE + ")");
process.exit(problems.length ? 1 : 0);
