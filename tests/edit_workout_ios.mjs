// Edit workout in the iPhone app (Jan 2, 2027): Save at the top, effort on a slider, one row each for type, tag and shoes, and the same save.
// The web app keeps its own. Run: node tests/edit_workout_ios.mjs   (OUT=<folder> also saves pictures; made-up member, mocked API)
process.env.ENGINE = process.env.ENGINE || "chromium"; process.env.SWEEP = "0";
import {chromium} from "playwright";
const {openApp, member, srv} = await import("../tools/build11_audit_shots.mjs");
let bad = 0; const t = (ok, n, x) => { console.log((ok ? "ok   " : "FAIL ") + n + (ok || x == null ? "" : " " + JSON.stringify(x).slice(0, 700))); if (!ok) bad++; };
const b = await chromium.launch(), OUT = process.env.OUT;
try {
  const {p, ctx, errs} = await openApp(b, {native: true, me: member(), dsf: OUT ? 2 : 1}); await p.waitForTimeout(600); let sent = null; p.on("request", r => { if (r.method() !== "GET" && /activity/.test(r.url())) sent = r.postData(); });
  const id = await p.evaluate(() => __t.ev("(acts.find(a => a.type === 'run' && a.mi > 0 && !a.rpe) || acts.find(a => a.type === 'run')).id"));
  await p.evaluate(id => __t.ev("aplOpen(acts.find(a => String(a.id) === '" + id + "'))"), id); await p.waitForTimeout(700);
  const q = s => p.evaluate(s => { const e = document.querySelector(".apls " + s); return e && {t: e.textContent, v: e.value, y: e.getBoundingClientRect().top}; }, s);
  t((await q(".svb-bar .svb-save")).y < 120 && !(await q(".svb-foot")) && !(await q(".apl-scale")), "Save is at the top; no bar at the bottom, no ten boxes");
  if (OUT) await p.screenshot({path: OUT + "/edit-workout-1.png"});
  await p.evaluate(() => { const r = document.querySelector("#apl-r"); r.value = 7; r.dispatchEvent(new Event("input", {bubbles: true})); }); t(/^7\/10/.test((await q(".apl-fh b")).t), "the slider sets the effort", await q(".apl-fh b"));
  await p.click("#apl-rx"); await p.waitForTimeout(200); t((await q(".apl-fh b")).t === "Not set" && await p.evaluate(() => document.querySelector("#apl-r").dataset.off === "1"), "Clear takes it off again"); await p.evaluate(() => { const r = document.querySelector("#apl-r"); r.value = 7; r.dispatchEvent(new Event("input", {bubbles: true})); });
  await p.evaluate(() => { const d = document.querySelector(".apls .apl-more"); d.open = true; const s = document.querySelector("#apl-tg"); s.value = s.options[2].value; s.dispatchEvent(new Event("change", {bubbles: true})); document.querySelector("#apl-n").value = "knee fine"; }); const tag = (await q("#apl-tg")).v;
  if (OUT){ await p.evaluate(() => document.querySelector(".apls .apl-feel").scrollIntoView()); await p.waitForTimeout(200); await p.screenshot({path: OUT + "/edit-workout-2.png"}); }
  await p.click(".apls .svb-save"); await p.waitForTimeout(500); t(tag && sent && sent.includes('"' + tag + '"') && /knee fine/.test(sent) && /"rpe":7/.test(sent), "tag, note and effort are saved", [tag, sent]); t(!errs.length, "no errors", errs); await ctx.close();
  const w = await openApp(b, {native: false, me: member(), dsf: 1}); await w.p.waitForTimeout(500); await w.p.evaluate(id => __t.ev("aplOpen(acts.find(a => String(a.id) === '" + id + "'))"), id); await w.p.waitForTimeout(500); t(await w.p.evaluate(() => document.querySelectorAll(".apls .apl-scale button").length === 10 && !!document.querySelector(".apls .svb-foot .svb-save") && !document.querySelector("#apl-r, #apl-tg")), "the web app keeps its own"); await w.ctx.close();
} catch (e){ t(false, "ran to the end", String(e.stack)); }
await b.close(); srv.close(); console.log(bad ? bad + " FAILED" : "ALL PASS"); process.exit(bad ? 1 : 0);
