// The run screen in the iPhone app (Boss, Jan 1, 2027: "B, Pause in middle"): Next, a large Pause, Finish, all round, Pause in the middle.
//   - Next can be taken back for 8 seconds, and the clock counts on meanwhile; Undo goes away by itself
//   - Next on the last step asks before it ends a run early, like Finish; the clock reaching a step's end offers no Undo
//   - the web app keeps its own three buttons and has no Undo
// Run: node tests/run_round.mjs   (made-up member, mocked API)   SHOTS=<dir> also saves the screen in light and dark
process.env.ENGINE = process.env.ENGINE || "chromium"; process.env.SWEEP = "0";
import {chromium} from "playwright"; import fs from "node:fs";
const {openApp, member, srv} = await import("../tools/build11_audit_shots.mjs");
let bad = 0; const t = (ok, n, x) => { console.log((ok ? "ok   " : "FAIL ") + n + (ok || x == null ? "" : "\n     " + JSON.stringify(x).slice(0, 400))); if (!ok) bad++; };
const b = await chromium.launch(), DIR = process.env.SHOTS; if (DIR) fs.mkdirSync(DIR, {recursive: true});
const PHONE = on => { speechSynthesis.speak = () => {}; if (on) window.Capacitor = {isNativePlatform: () => true, getPlatform: () => "ios", Plugins: {}}; };
const STEPS = [{label: "Warm up", sec: 600, k: "E", kind: "warm"}, {label: "Steady", sec: 1200, k: "E", kind: "work"}, {label: "Cool down", sec: 300, k: "E", kind: "cool"}];
const open = async (on, theme) => { const o = await openApp(b, {native: on, me: member(), init: PHONE, initArg: on, dsf: DIR ? 3 : 1, theme}); await o.p.evaluate(S => { __t.ev(`playerOpen(dayOf(TODAY).sessions[0], TODAY + "-0"); PL.steps = ${JSON.stringify(S)}; PL.i = 0; PL.left = 600; plDraw()`); }, STEPS); return o; };
const PL = p => p.evaluate(() => __t.ev("PL && ({i: PL.i, left: PL.left, run: PL.run, ask: !!PL.ask, paused: !!PL.paused, und: !!PL.und})")), hit = (p, k) => p.tap('#player [data-pl="' + k + '"]');
const undo = p => p.locator('#player [data-pl="undo"]').count(), line = p => p.locator("#player .pl-next").innerText();
try {
  for (const theme of ["light", "dark"]){ const {p, ctx, errs} = await open(true, theme), snap = n => DIR && p.screenshot({path: DIR + "/guided-run-" + n + theme + ".png"});
    const box = await p.$$eval("#player .pl-btns button", a => a.map(e => { const r = e.querySelector("i").getBoundingClientRect(); return {k: e.dataset.pl, x: r.x + r.width / 2, w: r.width, h: r.height, round: getComputedStyle(e.querySelector("i")).borderRadius, name: e.innerText.trim()}; })), W = p.viewportSize().width;
    t(box.map(x => x.k + ":" + x.name).join() === "next:Next,pause:Pause,end:Finish", theme + ": Next, Pause, Finish", box);
    t(Math.abs(box[1].x - W / 2) < 2 && box[1].w > box[0].w * 1.3 && box[0].w === box[2].w && box.every(x => x.w === x.h && x.round === "50%"), theme + ": all round, Pause largest and in the middle", box); await snap("");
    t(!(await undo(p)), theme + ": no Undo before Next"); await hit(p, "next"); let a = await PL(p); t(a.i === 1 && !a.ask && await undo(p) === 1, theme + ": one tap on Next moves on at once and offers Undo", a); await snap("undo-");
    const u = await p.locator('#player [data-pl="undo"]').boundingBox(); t(u.height >= 44 && u.width >= 44, theme + ": Undo is large enough to hit", u);
    await p.evaluate(() => __t.ev("PL.run += 5")); await hit(p, "undo"); a = await PL(p); t(a.i === 0 && a.left >= 590 && a.left <= 595 && !(await undo(p)), theme + ": Undo goes back, and the 5 seconds in between still count", a);
    await hit(p, "pause"); a = await PL(p); t(a.paused && (await p.locator("#player .pl-mid").innerText()).trim() === "Resume", theme + ": the middle button says Resume", a); await snap("paused-"); await hit(p, "pause");
    await p.evaluate(() => __t.ev("plNext()")); t(!(await undo(p)), theme + ": a step that ends by the clock offers no Undo");
    await hit(p, "next"); await p.waitForTimeout(8400); t(!(await undo(p)) && /Last step/.test(await line(p)), theme + ": Undo is gone after 8 seconds");
    await hit(p, "next"); a = await PL(p); t(a && a.i === 2 && a.ask, theme + ": Next on the last step asks before it ends the run", a); await hit(p, "endno"); a = await PL(p); t(a && a.i === 2 && !a.ask, theme + ": Keep going goes on", a); t(!errs.length, theme + ": no page errors", errs); await ctx.close(); }
  { const {p, ctx, errs} = await open(false); t((await p.$$eval("#player .pl-btns button", a => a.map(e => e.innerText.trim() + !!e.querySelector("i")))).join() === "Pausefalse,Nextfalse,Finishfalse", "web app: its own buttons, in its own order");
    await hit(p, "next"); t((await PL(p)).i === 1 && !(await undo(p)), "web app: Next as before, no Undo"); t(!errs.length, "web app: no page errors", errs); await ctx.close(); }
} finally { await b.close(); srv && srv.close && srv.close(); }
console.log(bad ? bad + " FAILED" : "ALL PASS"); process.exit(bad ? 1 : 0);
