// Option pictures for the build 11 layout changes members see (Dec 18, 2026). Option A is what the branch builds; B and C
// are drawn by changing the page in the browser only (nothing in the app), or taken from main's "before" picture.
//   node tools/build11_option_shots.mjs   -> docs/build11-options/<ID>/option-<a|b|c>-<theme>.png
import {webkit} from "playwright";
import fs from "node:fs";
const m = await import("./build11_audit_shots.mjs");
const {SCENES} = await import("./build11_fix_shots.mjs");
const D = "docs/build11-options";
const copy = (from, id, opt) => { for (const th of ["light", "dark"]){ const f = from.replace("{t}", th); if (fs.existsSync(f)){ fs.mkdirSync(D + "/" + id, {recursive: true}); fs.copyFileSync(f, D + "/" + id + "/option-" + opt + "-" + th + ".png"); } } };
// A = the built default (the after picture); the "before" picture is one of the options where keeping today's layout is a choice
const FIX = "docs/build11-fixes/";
copy(FIX + "O-01/after-{t}.png", "O-01", "a"); copy(FIX + "O-01/before-{t}.png", "O-01", "b");
copy(FIX + "S-02/after-{t}.png", "S-02", "a");
copy(FIX + "S-06/after-{t}.png", "S-06", "a"); copy(FIX + "S-06/before-{t}.png", "S-06", "c");
copy(FIX + "F-01/after-{t}.png", "F-01", "a"); copy(FIX + "F-01/before-{t}.png", "F-01", "c");
copy(FIX + "P-01/after-{t}.png", "P-01", "a"); copy(FIX + "P-01/before-{t}.png", "P-01", "c");
copy(FIX + "P-02/after-{t}.png", "P-02", "a"); copy(FIX + "P-02/before-{t}.png", "P-02", "c");
copy(FIX + "B-01/after-{t}.png", "B-01", "a"); copy(FIX + "B-01/before-{t}.png", "B-01", "b");
// drawn options: [id, opt, scene, tweak run in the page after the scene opens]
const DRAWN = [
  ["S-02", "b", "S-02", () => { const q = document.querySelector("#pf-ft").closest(".hgt"); q.innerHTML = '<span class="unit" style="width:100%"><input value="71.5" style="width:100%" inputmode="decimal"> in</span>'; q.style.gridTemplateColumns = "1fr"; }],
  ["S-02", "c", "S-02", () => { document.querySelectorAll(".hgt .unit").forEach(u => { u.childNodes.forEach(n => { if (n.nodeType === 3) n.textContent = n.textContent.includes("ft") ? "′" : "″"; }); }); document.querySelector(".two").style.gridTemplateColumns = "minmax(0,1.35fr) minmax(0,.85fr)"; }],
  ["S-06", "b", "S-06", () => { const b = document.querySelector(".fbadge"); if (b) b.remove(); const c = document.querySelector(".me-card"); c.insertAdjacentHTML("afterend", '<div class="sgroup"><p class="sg-h" style="margin:18px 16px 6px;color:var(--muted);font-size:.8125rem">Membership</p><div class="slist"><div class="srow"><div><b>Founding Member #37</b><span>Free for life</span></div></div></div></div>'); }],
  ["F-01", "b", "F-01", () => { const h = [...document.querySelectorAll(".dh span")].find(e => e.textContent.trim() === "Food"); if (h) h.textContent = "Fuel"; document.querySelectorAll("#tabbar [data-tab=food] span").forEach(s => { s.textContent = "Fuel"; }); }],
  ["P-01", "b", "P-01", () => { const t = document.querySelector(".apl-sh-top"); if (t) t.remove(); const b = document.querySelector(".apl-b"); if (b) b.insertAdjacentHTML("beforeend", '<button class="btn apl-sh" type="button"><span>Share</span></button>'); }],
  ["P-02", "b", "P-02", () => { document.querySelectorAll(".cl").forEach(e => { e.textContent = e.textContent.replace(/^Tempo /, "T ").replace(/^Easy /, "E ").replace(/^Long /, "L ").replace(/^Hills /, "H ").replace(/^Intervals /, "I "); e.style.whiteSpace = "nowrap"; }); }],
  ["O-01", "c", null, null],
  ["B-01", "c", "B-01", () => { const l = document.querySelector(".pw-web-ben"); if (l) l.remove(); }]
];
const b = await webkit.launch();
for (const theme of ["light", "dark"]) for (const [id, opt, scene, tweak] of DRAWN){
  if (!scene) continue;
  const s = SCENES[scene];
  const {ctx, p} = await m.openApp(b, {theme, native: s.native !== false, me: (s.me || m.member)(), w: s.w || 393, h: s.h || 852, dsf: 2, keepSheet: !!s.keepSheet});
  try { const r = await s.fn(p); await p.waitForTimeout(500); await p.evaluate(fn => new Function("return (" + fn + ")()")(), tweak.toString()); await p.waitForTimeout(300);
    fs.mkdirSync(D + "/" + id, {recursive: true}); const f = D + "/" + id + "/option-" + opt + "-" + theme + ".png";
    if (r === true) await p.locator("[data-shot]").screenshot({path: f}); else await p.screenshot({path: f, ...(s.clip ? {clip: s.clip} : {})}); console.log(f);
  } catch(e){ console.log("FAIL " + id + opt + " " + theme + ": " + e.message.slice(0, 140)); }
  await ctx.close();
}
await b.close(); process.exit(0);
