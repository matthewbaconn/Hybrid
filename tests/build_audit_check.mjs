// Build audit check (Dec 18, 2026, build 11: "so we don't have to keep finding bugs and misplaced words"). Catches the kinds
// of slip the build 11 audit found (docs/build11-audit.md), so they don't come back:
//   static (fast, runs with the plan tests too):
//     - British spellings in member-facing strings (practise, colour, ...)
//     - "(optional)" in brackets: the app writes "Optional" (build 9)
//   in the browser (made-up member, API answered in the page, no network), at 393x852 and 375x667, plus a bigger iPhone
//   Text Size (root font 21.6px, the way the iPhone app applies Larger Text), as the iPhone app (window.Capacitor faked):
//     - a screen's title repeated as a heading or label on the same screen (the "Notifications" twice case)
//     - the same button twice in one sheet (two Shares)
//     - text cut off: an input too narrow for its value, a chip or button whose text overflows its box
//     - the floating tab bar or coach bar over a focused text box (keyboard up), or over the end of a long form
// Run: node tests/build_audit_check.mjs        (STATIC=1 for the static part only; ENGINE=webkit to use Safari's engine)
import fs from "node:fs";
const read = f => fs.readFileSync(new URL("../" + f, import.meta.url), "utf8");
const IDX = read("index.html"), PLAN = read("plan.js");
let bad = 0;
const t = (ok, name, extra) => { console.log((ok ? "ok   " : "FAIL ") + name + (ok || !extra ? "" : "\n     " + extra)); if (!ok) bad++; };

// ---- static ----
// the quoted strings of a script, comments left out (a rough cut, good enough for words)
const strings = src => { const out = []; const code = src.replace(/\/\*[\s\S]*?\*\//g, "").split("\n").map(l => l.replace(/(^|[^:"'\\])\/\/.*$/, "$1")).join("\n");
  for (const m of code.matchAll(/"((?:[^"\\\n]|\\.){3,})"|'((?:[^'\\\n]|\\.){3,})'/g)) out.push(m[1] || m[2]); return out; };
const BRIT = /\b(practise[sd]?|colou?rs? |colour\w*|favourite\w*|organis(e|ed|ing)|optimis(e|ed|ing)|analys(e|ed|ing)|centre[sd]?|metres?|kilometres?|fibre|programmes?|travell(ed|ing)|labelled|fuelled|personalis\w+|recognis\w+|apologis\w+|behaviour\w*|honour\w*|grey)\b/i;
const S = [...strings(IDX), ...strings(PLAN)];
const brit = [...new Set(S.filter(s => /[a-z] [a-z]/i.test(s) && BRIT.test(s) && !/colors?\b/i.test(s.match(BRIT)[0])).map(s => s.match(BRIT)[0].trim()))];
t(!brit.length, "no British spellings on screen (the app is in American English)", brit.join(", "));
// and line by line, for strings the rough cut above misses (an apostrophe inside double quotes)
const live = src => src.replace(/\/\*[\s\S]*?\*\//g, "").split("\n").filter(l => !/^\s*(\/\/|\/\*|\*)/.test(l)).map(l => l.replace(/\/\/[^'"]*$/, ""));
const opt = [...S.filter(s => /\(optional\)/i.test(s)), ...live(IDX + "\n" + PLAN).filter(l => /\(optional\)/i.test(l)).map(l => l.trim().slice(0, 80))];
t(!opt.length, "\"Optional\" is written one way, never \"(optional)\"", opt.slice(0, 3).join(" | "));

// ---- browser ----
// browserCheck() is exported so another browser test can run it too (tests/iphone_layout_matrix.mjs runs it in Design checks)
export async function browserCheck(){
  const bad0 = bad;
  const pw = await import("playwright"), ENG = process.env.ENGINE === "webkit" ? pw.webkit : pw.chromium;
  const H = await import("../tools/build11_audit_shots.mjs"); H.srv.unref();
  const b = await ENG.launch();
  const VIEWS = [[393, 852, ""], [375, 667, ""], [375, 667, "21.6px"]];
  const LONG_FORMS = ["set-profile", "set-paces", "set-hr", "fuelplan", "set-run", "meals", "crews", "set-report"];
  const SKIP_TITLE = new Set(["Weather", "Weigh-in", "Delete account", "Training paces", "Race predictions", "Weekly miles", "Your setup", "Two-factor auth"]);   // these say their name once more as a card label on purpose
  for (const [w, h, fs0] of VIEWS){
    const tag = w + "x" + h + (fs0 ? " text " + fs0 : "");
    const {ctx, p, errs} = await H.openApp(b, {theme: "dark", native: true, me: H.member(), w, h, dsf: 1});
    if (fs0) await p.evaluate(f => { document.documentElement.style.fontSize = f; }, fs0);
    const screens = await p.evaluate(() => Object.keys(__t.SCR_T));
    const probs = {title: [], clip: [], cover: [], dup: []};
    const open = s => p.evaluate(s => { __t.close(); if (s.startsWith("tab:")){ __t.scr = null; __t.setTab(s.slice(4)); } else { __t.scr = s; __t.render(); } scrollTo(0, 0); }, s);
    for (const s of ["tab:today", "tab:plan", "tab:food", "tab:training", "tab:activities", ...screens]){
      await open(s); await p.waitForTimeout(350);
      const r = await p.evaluate(([skip]) => {
        const vis = e => { const r = e.getBoundingClientRect(), st = getComputedStyle(e); return r.width > 0 && r.height > 0 && st.visibility !== "hidden" && +st.opacity !== 0; };
        const out = {title: [], clip: []};
        const h1 = document.querySelector("#app .scrbar h1"), tt = h1 ? h1.innerText.trim() : "";
        if (tt && !skip.includes(tt)) for (const e of document.querySelectorAll("#app .lbl, #app h2, #app h3, #app .sec-t, #app legend"))
          if (vis(e) && e.innerText.trim().toLowerCase() === tt.toLowerCase()) out.title.push(tt);
        const cv = document.createElement("canvas").getContext("2d");
        for (const e of document.querySelectorAll("#app input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=hidden]):not([type=file]):not([type=time]):not([type=date])")){
          if (!vis(e) || !e.value) continue; const st = getComputedStyle(e); cv.font = st.fontWeight + " " + st.fontSize + " " + st.fontFamily;
          const room = e.clientWidth - parseFloat(st.paddingLeft) - parseFloat(st.paddingRight);
          if (cv.measureText(e.value).width > room + 1) out.clip.push("input #" + (e.id || e.name) + " \"" + e.value + "\" (" + Math.round(room) + "px)"); }
        for (const e of document.querySelectorAll("#app button, #app .chip, #app .cl, #app .opt, #app .srow b, #app .dtile, #app .scard b, #app .card"))
          if (vis(e) && e.scrollWidth > e.clientWidth + 2 && /hidden|clip/.test(getComputedStyle(e).overflowX) && (e.innerText || "").trim())
            out.clip.push(e.tagName.toLowerCase() + "." + [...e.classList].join(".") + " \"" + e.innerText.trim().replace(/\s+/g, " ").slice(0, 40) + "\"");
        return out;
      }, [[...SKIP_TITLE]]);
      for (const x of r.title) probs.title.push(s + ": \"" + x + "\" twice");
      for (const x of r.clip) probs.clip.push(s + ": " + x);
      // the end of a long form clears the bars
      if (LONG_FORMS.includes(s)){
        await p.evaluate(async () => { for (let i = 0; i < 3; i++){ scrollTo(0, document.documentElement.scrollHeight); await new Promise(r => setTimeout(r, 120)); } });
        const c = await p.evaluate(() => { const bars = [...document.querySelectorAll("#tabbar, #askbar")].filter(x => !x.hidden && x.getBoundingClientRect().height > 0).map(x => x.getBoundingClientRect()); if (!bars.length) return null;
          const top = Math.min(...bars.map(r => r.top)), last = [...document.querySelectorAll("#app button, #app input, #app select, #app textarea, #app a")].filter(e => e.getBoundingClientRect().height > 0 && !e.closest(".pane.off")).pop();
          return last && last.getBoundingClientRect().bottom > top + 2 ? (last.innerText || last.id || last.tagName).trim().slice(0, 40) : null; });
        if (c) probs.cover.push(s + ": the last control (\"" + c + "\") is under the bottom bar at the end of the page");
        // keyboard up: every text box, with the page shrunk by the keyboard as the iPhone app does. A kept tab (.pane.off) is invisible
        // and inert, so its boxes (Food's "What did you eat?" since Food A) can't be typed in and aren't checked.
        const ids = await p.evaluate(() => [...document.querySelectorAll("#app input:not([type=checkbox]):not([type=radio]):not([type=hidden]):not([type=file]), #app textarea")].filter(e => e.getBoundingClientRect().height > 0 && !e.closest(".pane.off")).map((e, i) => { if (!e.id) e.id = "bac-" + i; return e.id; }));
        for (const id of ids.slice(0, 8)){
          await p.setViewportSize({width: w, height: h}); await p.evaluate(() => scrollTo(0, 0));
          await p.evaluate(id => document.getElementById(id).focus({preventScroll: true}), id);
          await p.setViewportSize({width: w, height: h - 336}); await p.waitForTimeout(150);
          await p.evaluate(id => { const r = document.getElementById(id).getBoundingClientRect(); if (r.bottom > innerHeight - 10) scrollBy(0, r.bottom - (innerHeight - 10)); }, id);
          await p.waitForTimeout(120);
          const hit = await p.evaluate(id => { const r = document.getElementById(id).getBoundingClientRect();
            return [...document.querySelectorAll("#tabbar, #askbar")].some(x => { const s = getComputedStyle(x), q = x.getBoundingClientRect(); return !x.hidden && s.display !== "none" && q.height > 0 && r.bottom > q.top && r.top < q.bottom; }); }, id);
          if (hit) probs.cover.push(s + ": the bottom bar covers the box #" + id + " while typing");
          await p.evaluate(() => document.activeElement && document.activeElement.blur());
        }
        await p.setViewportSize({width: w, height: h});
      }
    }
    // sheets: the same button twice
    for (const [name, js] of [["post-workout", null], ["Add food", "openFoodAdd()"], ["Change workout", 'openChange(TODAY + "-0")'], ["Move", "openMove(TODAY)"], ["coach", "askOpen()"]]){
      await p.evaluate(() => __t.close()); await p.waitForTimeout(300);
      if (js) await p.evaluate(js => __t.ev(js), js); else await p.evaluate(() => __t.ev("aplOpen && acts[0] && aplOpen(acts[0])")).catch(() => {});
      await p.waitForTimeout(500);
      const d = await p.evaluate(() => { const s = document.querySelector(".back:not(.out)"); if (!s) return null; const seen = {}, dup = [];
        for (const e of s.querySelectorAll("button")){ const r = e.getBoundingClientRect(); if (!r.width) continue; const k = (e.innerText || e.getAttribute("aria-label") || "").trim().toLowerCase();
          if (!/^(share|save|done|delete|add food|log food|confirm|send)$/.test(k)) continue; if (seen[k]) dup.push(k); seen[k] = 1; } return dup; });
      if (d && d.length) probs.dup.push(name + " sheet: \"" + d.join("\", \"") + "\" twice");
    }
    t(!probs.title.length, tag + ": no screen repeats its own title as a heading", probs.title.join("; "));
    t(!probs.dup.length, tag + ": no sheet has the same button twice", probs.dup.join("; "));
    t(!probs.clip.length, tag + ": no text cut off in boxes, buttons or chips", probs.clip.slice(0, 12).join("; "));
    t(!probs.cover.length, tag + ": the bottom bar never covers a box being typed in or the end of a form", probs.cover.slice(0, 12).join("; "));
    t(!errs.length, tag + ": no page errors", errs.slice(0, 5).join("; "));
    await ctx.close();
  }
  // Build 11 (Matthew: "Trim and say so"): an added run that makes the plan trim other runs says which ones, in the member's units
  for (const units of ["imperial", "metric"]){
    const {ctx, p} = await H.openApp(b, {theme: "dark", native: true, me: H.member({settings: {units_pref: units}}), dsf: 1});
    p.__ask = () => ({answer: "Tap below to add it.", actions: [{type: "add", date: "2026-12-19", kind: "easy", title: "Easy run · 3 mi", mi: 3}]});
    await p.evaluate(() => __t.askOpen()); await p.waitForTimeout(400);
    await p.evaluate(() => __t.ev('askSend("Add a 3 mile easy run Saturday")')); await p.waitForTimeout(900);
    const card = await p.evaluate(() => { const c = document.querySelector(".ask-add"); return c ? c.innerText.replace(/\s+/g, " ") : ""; });
    const unit = units === "metric" ? / km\b/ : / mi\b/, wrong = units === "metric" ? /\d mi\b/ : /\d km\b/;
    t(/get shorter/.test(card) && /Sunday's long run, [\d.]+ to [\d.]+/.test(card) && unit.test(card) && !wrong.test(card) && !/Everything already planned/.test(card),
      units + ": the Add card names the runs it shortens, day and distance, in " + (units === "metric" ? "km" : "mi"), card);
    await ctx.close();
  }
  await b.close();
  return bad - bad0;
}
const MAIN = process.argv[1] && process.argv[1].replace(/\\/g, "/").endsWith("build_audit_check.mjs");
if (MAIN && !process.env.STATIC) await browserCheck();
if (process.argv[1] && process.argv[1].replace(/\\/g, "/").endsWith("build_audit_check.mjs")){ console.log(bad ? bad + " failed" : "ALL PASS"); process.exit(bad ? 1 : 0); }
export default bad;
