// Apple's own "Are you sure?" boxes and short lists in the iPhone app (Jan 1, 2027): the page's box stays in charge, unseen, and a pick in
// Apple's presses its button. Here a stand-in answers for the iPhone. Run: node tests/own_pops.mjs   (made-up member, mocked API)
process.env.ENGINE = process.env.ENGINE || "chromium"; process.env.SWEEP = "0";
import {chromium} from "playwright"; import fs from "node:fs";
const {openApp, member, srv} = await import("../tools/build11_audit_shots.mjs");
let bad = 0; const t = (ok, n, x) => { console.log((ok ? "ok   " : "FAIL ") + n + (ok || x == null ? "" : "\n     " + JSON.stringify(x).slice(0, 600))); if (!ok) bad++; };
const pbx = fs.readFileSync("ios/App/App.xcodeproj/project.pbxproj", "utf8"), sw = fs.readFileSync("ios/App/App/MilesetAskPlugin.swift", "utf8"), ids = [...pbx.matchAll(/^\t\t([0-9A-F]{24}) \/\* .* = \{isa = (?:PBXBuildFile|PBXFileReference)/gm)].map(x => x[1]);
t(pbx.split("MilesetAskPlugin.swift").length === 7 && new Set(ids).size === ids.length && /registerPluginInstance\(MilesetAskPlugin\(\)\)/.test(fs.readFileSync("ios/App/App/MilesetViewController.swift", "utf8")), "the iPhone part is in the app, under ids of its own");
t(["sure", "pick", "hide"].every(m => sw.includes('name: "' + m + '"') && sw.includes("@objc func " + m)), "it answers to the page's three calls");
const b = await chromium.launch(), NEW = b.newContext.bind(b); let how = "on";
b.newContext = async o => { const c = await NEW(o); await c.addInitScript(a => { window.__o = {calls: [], hides: 0, end: null}; if (a === "none") return; const go = () => { const C = window.Capacitor; if (!C || !C.Plugins) return;
  const ask = k => o => a === "throw" ? Promise.reject(new Error("can't show")) : new Promise(r => { __o.calls.push({k, ...o}); __o.end = i => { __o.end = null; r(i == null ? {} : {i}); }; });
  C.Plugins.MilesetAsk = {sure: ask("sure"), pick: ask("pick"), hide: async () => { __o.hides++; if (__o.end) __o.end(); }}; };
  let v; Object.defineProperty(window, "Capacitor", {configurable: true, get: () => v, set: x => { v = x; go(); }}); }, how); return c; };
const open = async (a, native = true) => { how = a; const m = member(); m.features = {...(m.features || {}), simple: true, nav: true, clean: true, ask: true}; const x = await openApp(b, {native, me: m, dsf: 1}); await x.p.waitForTimeout(500); return x; };
const act = async (p, d) => { await p.evaluate(d => { const b = document.createElement("button"); Object.assign(b.dataset, d); document.querySelector(".view").appendChild(b); b.click(); b.remove(); }, d); await p.waitForTimeout(450); };
const last = p => p.evaluate(() => __o.calls[__o.calls.length - 1]), count = p => p.evaluate(() => __o.calls.length), end = async (p, i) => { await p.evaluate(i => __o.end(i), i); await p.waitForTimeout(900); };
const ours = p => p.evaluate(() => [...document.querySelectorAll("body > .back:not(.out)")].map(x => [x.querySelector("h2")?.textContent, getComputedStyle(x).visibility])), locked = p => p.evaluate(() => document.documentElement.classList.contains("sheet-open"));
const shut = p => p.evaluate(() => { const l = [...document.querySelectorAll("body > .back:not(.out)")].pop(); l.querySelector('[data-act="close"]').click(); });
try {
  for (const a of ["on"]){ const {p, ctx, errs} = await open(a);
    await act(p, {act: "logout"}); let q = await last(p); t(q && q.k === "sure" && q.title === "Log out of Mileset?" && q.yes === "Log out" && q.no === "Cancel" && q.red && /stay saved/.test(q.text), "Log out asks in Apple's box", q);
    t((await ours(p))[0][1] === "hidden", "ours is unseen meanwhile", await ours(p)); await end(p, null); t(!(await ours(p)).length && !(await locked(p)), "Cancel: nothing changes, the page is free again", await ours(p));
    let off = 0; p.on("request", r => { if (r.method() === "DELETE" && /import-key/.test(r.url())) off++; }); await act(p, {act: "hloff"}); q = await last(p); t(q.title === "Disconnect Apple Health?" && q.yes === "Disconnect" && q.red, "every Are you sure uses it", q);
    await end(p, 0); t(off === 1 && !(await ours(p)).length, "the red button runs once");
    await act(p, {act: "hloff"}); await end(p, null); t(off === 1, "Cancel doesn't run it");
    await act(p, {act: "feelopen"}); q = await last(p); t(q.k === "pick" && q.title === "How are you feeling?" && q.rows.length >= 6 && q.rows[0].title === "A little sore" && /3 days go easier/.test(q.rows[0].text) && /can't tell you what's wrong/.test(q.note), "How are you feeling? is Apple's list, with its note", q);
    const s = q.rows.findIndex(x => x.title === "Sources"); t(s >= 0 && q.rows[s].act && !q.rows[0].act, "Sources is a button under the list", q.rows); const n = await count(p); await end(p, s);
    t((await ours(p)).some(x => x[1] === "visible"), "Sources open", await ours(p)); await shut(p); await p.waitForTimeout(900); t(await count(p) === n + 1 && (await last(p)).title === "How are you feeling?", "closing them brings the list back", await ours(p));
    await end(p, q.rows.findIndex(x => /sick or away/.test(x.title))); t((await ours(p)).length === 1 && (await ours(p))[0][1] === "visible" && !/feeling/.test((await ours(p))[0][0]), "a pick opens what it says", await ours(p)); await shut(p); await p.waitForTimeout(500);
    for (const [v, w] of [["log", "Log something"], ["change", "Change today"]]){ await act(p, {act: "tdopen", v}); q = await last(p); t(q.title === w && q.rows.length && q.rows.every(x => x.title && !x.act), w + " is Apple's list", q); await end(p, null); t(!(await ours(p)).length, w + " closes"); }
    await act(p, {act: "feelopen"}); const h = await p.evaluate(() => __o.hides); await shut(p); await p.waitForTimeout(600); t(await p.evaluate(() => __o.hides) > h && !(await ours(p)).length, "the page closing its own takes Apple's away");
    await p.evaluate(() => { const b = document.createElement("div"); b.className = "back"; b.innerHTML = '<div class="sheet dhs skp"><h2>Skip which workout?</h2><p class="sub">Today, Jan 1</p><div class="dhs-acts"><button class="btn" id="z1">Easy run</button><button class="btn">Skip both</button><button class="btn" data-act="close">Cancel</button></div></div>'; document.body.appendChild(b); b.querySelector("#z1").onclick = () => { window.__z = 1; b.remove(); }; }); await p.waitForTimeout(300); q = await last(p);
    t(q.k === "pick" && q.text === "Today, Jan 1" && q.rows.map(x => x.title).join() === "Easy run,Skip both" && q.rows.every(x => !x.act), "Skip which workout? is Apple's list", q); await end(p, 0); t(await p.evaluate(() => window.__z) === 1, "and skips the one picked");
    await p.evaluate(() => { const b = document.createElement("div"); b.className = "back"; b.innerHTML = '<div class="sheet mvs chg cnt"><h2>Which workout was this?</h2><p class="sub">Your plan moves to match.</p><div class="mvl"><button class="mvo"><div><b>Easy run</b><span>Yesterday. It won\'t show as missed.</span><em>Two hard days in a row</em></div></button></div><button data-act="close">Cancel</button></div>'; document.body.appendChild(b); }); await p.waitForTimeout(300); q = await last(p);
    t(q.rows.length === 1 && q.rows[0].text === "Yesterday. It won't show as missed. Two hard days in a row", "Which workout was this? keeps its warning", q); await end(p, null);
    t(!(await ours(p)).length && !(await locked(p)) && !errs.length, "no errors", errs); await ctx.close(); }
  for (const [a, native, w] of [["throw", true, "an iPhone that can't show it"], ["none", true, "an older build"], ["on", false, "the web app"]]){ const {p, ctx, errs} = await open(a, native);
    await act(p, {act: "feelopen"}); await p.waitForTimeout(300); const o = await ours(p); t(o.length === 1 && o[0][1] === "visible" && !(await count(p)), w + ": our own list, as it is now", o); await shut(p); await p.waitForTimeout(500);
    await act(p, {act: "logout"}); await p.waitForTimeout(300); t((await ours(p))[0]?.[1] === "visible" && !errs.length, w + ": our own box", [await ours(p), errs]); await ctx.close(); }
} catch(e){ t(false, "the test ran to its end", String(e.stack).slice(0, 500)); }
console.log(bad ? bad + " FAILED" : "ALL PASS"); await b.close(); srv.close(); process.exit(bad ? 1 : 0);
