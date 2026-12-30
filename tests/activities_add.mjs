// The + beside the Activities title (Dec 23, 2026): one tap opens the log form, Back returns to Activities, and a saved workout is in the
// list. Both iPhone sizes, light and dark, made-up member, mocked API.   node tests/activities_add.mjs   SHOTS=<dir>
process.env.ENGINE = process.env.ENGINE || "chromium"; process.env.SWEEP = "0";
import fs from "node:fs"; import { chromium } from "playwright";
const { openApp, member, pageChecks, TODAY } = await import("../tools/build11_audit_shots.mjs");
let bad = 0; const t = (c, m, x) => { console.log((c ? "ok   " : "FAIL ") + m + (c || x === undefined ? "" : " " + JSON.stringify(x))); if (!c) bad++; };
const SH = process.env.SHOTS; if (SH) fs.mkdirSync(SH, {recursive: true}); const b = await chromium.launch();
for (const [w, h, sz] of [[320, 568, "narrow"], [375, 667, "smallest"], [440, 956, "largest"]]) for (const theme of ["light", "dark"]){
  const tag = sz + " " + theme, me = member(); const {ctx, p, errs} = await openApp(b, {theme, native: sz === "largest", me, w, h, dsf: SH ? 2 : 1}); const E = x => p.evaluate(x => __t.ev(x), x);
  const live = s => p.evaluateHandle(s => [...document.querySelectorAll(s)].find(e => !e.closest(".pane.off")) || null, s);
  await E('setTab("activities")'); await p.waitForTimeout(700);
  const box = await p.evaluate(() => { const f = s => { const e = [...document.querySelectorAll(s)].find(e => !e.closest(".pane.off")); if (!e) return null; const r = document.createRange(); r.selectNodeContents(e); const q = e.matches("button") ? e.getBoundingClientRect() : r.getBoundingClientRect(); return {x: q.left, r: q.right, y: q.top, b: q.bottom}; }; return {a: f(".a6-add"), h: f(".a6-ttl .sec-t"), s: f(".a6-ttl .tsub"), w: innerWidth}; });
  const hit = (A, B) => A && B && A.x < B.r && B.x < A.r && A.y + 2 < B.b && B.y + 2 < A.b;
  t(box.a && box.a.r - box.a.x >= 44 && box.a.b - box.a.y >= 44 && box.a.r <= box.w, tag + ": a 44 point + on the page", box); t(!hit(box.a, box.h) && !hit(box.a, box.s), tag + ": clear of the title and the week line", box);
  const cl = (await p.evaluate(pageChecks)).filter(x => ["sideways", "offscreen", "clipped"].includes(x.k)); t(!cl.length, tag + ": nothing cut off", cl.slice(0, 3)); if (SH) await p.screenshot({path: SH + "/activities-plus-" + sz + "-" + theme + ".png"});
  await (await live('[data-act="alog"]')).click(); await p.waitForTimeout(1000);
  t(await E("scr") === "workouts" && !!(await p.$(".aform #a-min")), tag + ": one tap opens the form"); const top = await p.$eval(".aform", e => e.getBoundingClientRect().top); t(top >= 0 && top < h * .7, tag + ": the form is on screen", top);
  if (SH) await p.screenshot({path: SH + "/activities-form-" + sz + "-" + theme + ".png"});
  const bk = await live('[data-act="back"],.nb-back,.bk'); if (bk.asElement()) await bk.click(); else await E('history.back()'); await p.waitForTimeout(900);
  t(await E("scr") === null && await E("tab") === "activities", tag + ": Back goes to Activities", [await E("scr"), await E("tab")]); t(!errs.length, tag + ": no page errors", errs.slice(0, 2)); await ctx.close(); }
// with a workout already logged today the form sits below it: + still shows the form from its first field, not from the middle
for (const [w, h] of [[375, 667], [440, 956]]){ const me = member(); me.activities.unshift({...me.activities[0], id: "now1", date: TODAY, start_local: TODAY + "T06:40:00"}); const {ctx, p} = await openApp(b, {theme: "dark", native: true, me, w, h, dsf: 1});
  await p.evaluate(() => __t.ev('setTab("activities")')); await p.waitForTimeout(700); await p.evaluate(() => [...document.querySelectorAll(".a6-add")].find(e => e.getClientRects().length).click()); await p.waitForTimeout(1500);
  const top = await p.evaluate(() => [...document.querySelectorAll(".aform select")].find(e => e.getClientRects().length).getBoundingClientRect().top);
  t(top >= 64 && top < h * .5, w + " wide, one logged today: the first field is in view (" + Math.round(top) + ")", top); await ctx.close(); }
await b.close(); console.log(bad ? bad + " failed" : "all ok"); process.exit(bad ? 1 : 0);
