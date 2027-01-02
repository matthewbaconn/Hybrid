// Apple's own slide-ups for what you type in (Jan 1, 2027): Add food and Edit food. The page's sheet stays in charge, unseen; the iPhone gets what is
// on it and sends taps and letters back. Here a stand-in answers for the iPhone. Run: node tests/own_sheets.mjs   (made-up member, mocked API)
process.env.ENGINE = process.env.ENGINE || "chromium"; process.env.SWEEP = "0";
import {chromium} from "playwright"; import fs from "node:fs";
const {openApp, member, srv} = await import("../tools/build11_audit_shots.mjs");
let bad = 0; const t = (ok, n, x) => { console.log((ok ? "ok   " : "FAIL ") + n + (ok || x == null ? "" : "\n     " + JSON.stringify(x).slice(0, 1500))); if (!ok) bad++; };
const pbx = fs.readFileSync("ios/App/App.xcodeproj/project.pbxproj", "utf8"), sw = fs.readFileSync("ios/App/App/MilesetSheetPlugin.swift", "utf8"), ids = [...pbx.matchAll(/^\t\t([0-9A-F]{24}) \/\* .* = \{isa = (?:PBXBuildFile|PBXFileReference)/gm)].map(x => x[1]);
t(pbx.split("MilesetSheetPlugin.swift").length === 7 && new Set(ids).size === ids.length && /registerPluginInstance\(MilesetSheetPlugin\(\)\)/.test(fs.readFileSync("ios/App/App/MilesetViewController.swift", "utf8")), "the iPhone part is in the app, under ids of its own");
t(["show", "update", "hide"].every(m => sw.includes('name: "' + m + '"') && sw.includes("@objc func " + m)), "it answers to the page's three calls");
const b = await chromium.launch(), NEW = b.newContext.bind(b); let how = "on";
b.newContext = async o => { const c = await NEW(o); await c.addInitScript(a => { window.__s = {f: null, up: false, shows: 0, hides: 0, ups: 0, n: 0}; if (a === "none") return; const go = () => { const C = window.Capacitor; if (!C || !C.Plugins) return;
  const put = f => { const ids = f.parts.flatMap(p => p.rows.map(r => r.id)); if (new Set(ids).size !== ids.length || new Set(f.parts.map(p => p.id)).size !== f.parts.length) __s.twice = ids; __s.f = f; };
  C.Plugins.MilesetSheet = {addListener: (n, f) => { __s.ev = f; }, show: async f => { if (a === "throw") throw new Error("can't show"); __s.shows++; __s.up = true; put(f); }, update: async f => { __s.ups++; put(f); }, hide: async () => { __s.hides++; __s.up = false; }}; };
  let v; Object.defineProperty(window, "Capacitor", {configurable: true, get: () => v, set: x => { v = x; go(); }}); }, how); return c; };
const open = async (a, native = true) => { how = a; const m = member(); m.features = {...(m.features || {}), simple: true, nav: true, clean: true, ask: true}; const x = await openApp(b, {native, me: m, dsf: 1}); await x.p.waitForTimeout(500); return x; };
const act = async (p, d) => { await p.evaluate(d => { const b = document.createElement("button"); Object.assign(b.dataset, d); document.querySelector(".view").appendChild(b); b.click(); b.remove(); }, d); await p.waitForTimeout(450); };
const S = p => p.evaluate(() => { const {ev, ...x} = __s; return x; }), rows = s => s.f.parts.flatMap(q => q.rows);
const ev = async (p, k, v) => { await p.evaluate(([k, v]) => { const e = {k, n: ++__s.n}; if (v != null) e.v = v; __s.ev(e); }, [k, v]); await p.waitForTimeout(200); };
const tap = async (p, name) => { const s = await S(p), r = [...rows(s), ...rows(s).flatMap(r => (r.items || []).map(i => ({...i}))), s.f.left, s.f.right].find(x => x && x.t === name); if (!r) throw new Error("no " + name + " in " + JSON.stringify(s.f).slice(0, 900)); await ev(p, r.k); };
const ours = p => p.evaluate(() => [...document.querySelectorAll("body > .back:not(.out)")].map(x => getComputedStyle(x).visibility));
const shut = p => p.evaluate(() => { const l = [...document.querySelectorAll("body > .back:not(.out)")].pop(); (l.querySelector('[data-act="close"]') || l.querySelector("button")).click(); });
try {
  { const {p, ctx, errs} = await open("on"); await act(p, {act: "fwmeal"}); let s = await S(p);
    if (process.env.SHOW) console.log(JSON.stringify(s.f, (k, v) => k === "icon" && v ? "#" : v, 1));
    t(s.up && s.f.title === "Add food" && s.f.sub && s.f.left.t === "Cancel" && s.f.right.t === "Add" && s.f.right.off, "Add food is Apple's sheet, with the same title and buttons", s.f);
    t((await ours(p)).join() === "hidden", "ours is unseen meanwhile", await ours(p));
    const seg = rows(s).find(r => r.kind === "seg"); t(seg && seg.items.length === 4 && seg.items.filter(i => i.on).length === 1, "the meals are Apple's segments", seg);
    const list = rows(s).filter(r => r.kind === "tap"); t(list.length >= 3 && list.every(r => r.t && r.s && r.chev && r.icon), "every way to add food is a row with its picture and line", list.map(r => [r.t, r.s, !!r.icon]));
    const same = await p.evaluate(() => [...document.querySelectorAll(".fadd .srow b")].map(x => x.textContent)); t(same.join() === list.map(r => r.t).join(), "the same rows in the same order as the page's", [same, list.map(r => r.t)]);
    await tap(p, "Dinner"); s = await S(p); t(rows(s).find(r => r.kind === "seg").items.find(i => i.on).t === "Dinner", "picking a meal picks it");
    const num = list.find(r => /^Enter/.test(r.t)); await ev(p, num.k); s = await S(p); if (process.env.SHOW) console.log(JSON.stringify(s.f, null, 1));
    const f = rows(s).filter(r => r.kind === "field"); t(s.f.full && f.length === 5 && f[1].t === "Calories" && f[1].num === "n" && f[2].u === "g" && s.f.parts.some(q => q.head === "Per serving") && s.f.parts.some(q => /at 0/.test(q.foot)), "the numbers are Apple's rows, with the number keyboard", s.f.parts);
    await tap(p, "Add"); s = await S(p); t(rows(s).some(r => r.red && /name/i.test(r.t)), "Add with no name says what is missing", s.f.parts);
    await ev(p, "#m-name", "Test bowl"); await ev(p, "#m-cal", "4"); await ev(p, "#m-cal", "42"); await ev(p, "#m-cal", "420"); s = await S(p);
    t(rows(s).find(r => r.k === "#m-name").v === "Test bowl" && rows(s).find(r => r.k === "#m-cal").v === "420" && s.f.n === s.n, "letters reach the page, and its answer says how many it saw", s.f);
    let post = null; p.on("request", r => { if (r.method() === "POST" && /\/api\/food/.test(r.url())) post = r.postDataJSON(); }); await p.route(u => u.pathname === "/api/food", r => r.request().method() === "POST" ? r.fulfill({json: {items: r.request().postDataJSON().items.map((x, i) => ({id: "new" + i, meal: r.request().postDataJSON().meal, ...x}))}}) : r.fallback()); await tap(p, "Add"); await p.waitForTimeout(1200);
    t(post && /Test bowl/.test(JSON.stringify(post)) && /420/.test(JSON.stringify(post)) && /Dinner/.test(JSON.stringify(post)), "Add saves that food in that meal", post);
    await p.waitForTimeout(600); s = await S(p); t(!s.up && s.hides && !(await ours(p)).length, "and the slide-up goes away", [s.up, s.hides, await ours(p), s.f.parts.slice(-2)]);
    await act(p, {act: "fwmeal"}); s = await S(p); const d = rows(s).find(r => r.t === "Describe it"); if (d){ await ev(p, d.k); s = await S(p); t(rows(s).some(r => r.kind === "area" && r.ph) && rows(s).some(r => r.kind === "big"), "Describe it is Apple's text box with its buttons", s.f.parts); }
    await ev(p, "close"); await p.waitForTimeout(600); t(!(await ours(p)).length && !(await p.evaluate(() => document.documentElement.classList.contains("sheet-open"))), "swiped down: the page is free again", await ours(p));
    await act(p, {act: "fwmeal"}); s = await S(p); const re = rows(s).find(r => r.t === "Recent foods"); if (re){ await ev(p, re.k); s = await S(p); const r = rows(s).filter(r => r.kind === "tap"); t(r.length && r.every(x => x.t && /^P \d/.test(x.s) && x.v), "recent foods keep their numbers", r); } await ev(p, "close"); await p.waitForTimeout(600);
    const id = await p.evaluate(() => document.querySelector('[data-act="fedit"]')?.dataset.id); t(!!id, "a logged food to edit"); await act(p, {act: "fedit", id}); s = await S(p); if (process.env.SHOW) console.log(JSON.stringify(s.f, null, 1));
    t(s.up && s.f.title === "Edit food" && s.f.right.t === "Save" && s.f.right.off && rows(s).filter(r => r.kind === "seg").length === 2 && rows(s).some(r => r.kind === "date" && r.v && r.max) && rows(s).some(r => r.t === "Delete food" && r.red), "Edit food is Apple's too: amount, numbers, meal, day, delete", s.f);
    const cal = +rows(s).find(r => r.k === "#fed-cal").v; await tap(p, "2"); s = await S(p); t(+rows(s).find(r => r.k === "#fed-cal").v === cal * 2 && !s.f.right.off, "twice the amount doubles the numbers and turns Save on", [cal, rows(s).find(r => r.k === "#fed-cal")]);
    await ev(p, "close"); await p.waitForTimeout(600); s = await S(p);
    t(!s.twice && !errs.length && !(await ours(p)).length, "no name used twice, no errors", [s.twice, errs]); await ctx.close(); }
  { const {p, ctx, errs} = await open("on"); let sent = null, n = 0; await p.route(u => u.pathname === "/api/ask", async r => { sent = r.request().postDataJSON(); n++; await new Promise(z => setTimeout(z, 500)); const d = new Date(Date.now() + 864e5), day = await p.evaluate(() => TODAY).catch(() => d.toISOString().slice(0, 10));
      r.fulfill(n === 2 ? {status: 500, json: {error: "The coach can't answer right now."}} : {json: {answer: "Your legs are ready.\nKeep it easy.", asked: true, actions: [{type: "add", date: day, kind: "easy", min: 20}, {type: "open", screen: "recovery"}]}}); });
    await act(p, {act: "askopen"}); let s = await S(p); if (!s.f){ await p.evaluate(() => document.querySelector("#askbar [data-act], #askbar")?.click()); await p.waitForTimeout(600); s = await S(p); }
    if (process.env.SHOW) console.log(JSON.stringify(s.f, (k, v) => String(v).startsWith("data:") ? "#" : v, 1)); const kinds = s => rows(s).map(r => r.kind);
    t(s.up && s.f.chat && s.f.title === "Coach" && /AI coach/.test(s.f.sub) && s.f.logo && s.f.input.ph && rows(s).some(r => r.kind === "chip") && (await ours(p)).join() === "hidden", "the coach is Apple's sheet: logo, name, questions and the box", s.f);
    const same = await p.evaluate(() => [...document.querySelectorAll(".asks .ask-m, .asks .ck-q button, .asks .ck-s, .asks .ck-f, .asks .ask-chips button")].map(x => x.textContent)); t(same.join("|") === rows(s).filter(r => r.kind !== "note").map(r => r.t).join("|"), "the same words in the same order", [same, rows(s).map(r => r.t)]);
    await ev(p, "#ask-q", "How do my legs look?"); await ev(p, s.f.right.k); s = await S(p); t(kinds(s).includes("busy") && s.f.busy && s.f.input.v === "" && rows(s).find(r => r.kind === "me").t === "How do my legs look?", "sending shows the question, the dots and an empty box", s.f);
    await p.waitForTimeout(900); s = await S(p); t(sent && sent.q === "How do my legs look?" && rows(s).some(r => r.kind === "it" && /ready\.\nKeep/.test(r.t)) && !kinds(s).includes("busy"), "the answer comes, with its line breaks", [sent, rows(s)]);
    const card = rows(s).find(r => r.kind === "card"); t(card && /^Add to/.test(card.t) && card.lines.length === 1 && card.lines[0].t && card.items.map(i => i.t).join() === "Not now,Confirm" && card.items[1].on, "a change is a card with Not now and Confirm", rows(s)); t(rows(s).some(r => r.kind === "meta" && r.items.map(i => i.t).join() === "Sources,Report answer"), "Sources and Report answer stay under it", rows(s));
    await ev(p, card.items[1].k); s = await S(p); t(rows(s).some(r => r.kind === "done" && /^✓ Added/.test(r.t) && r.items[0]?.t === "Undo"), "Confirm does it, with Undo", rows(s));
    await ev(p, "#ask-q", "And tomorrow?"); await ev(p, s.f.right.k); await p.waitForTimeout(900); s = await S(p); t(s.f.err && s.f.input.v === "And tomorrow?", "no answer: it says so, and the words are back in the box", [s.f.err, s.f.input]);
    const src = rows(s).filter(r => r.kind === "meta").pop().items[0].k; await ev(p, src); await p.waitForTimeout(500); s = await S(p); t(!s.up && (await ours(p)).pop() === "visible", "Sources open over it", [s.up, await ours(p)]); await shut(p); await p.waitForTimeout(900); s = await S(p); t(s.up && s.f.chat, "closing them brings the coach back", [s.up, await ours(p)]);
    await ev(p, "close"); await p.waitForTimeout(900); t(!(await ours(p)).length && !errs.length, "swiped down: closed, no errors", [await ours(p), errs]);
    t(!s.twice, "no name used twice", s.twice); await ctx.close(); }
  for (const [a, native, w] of [["throw", true, "an iPhone that can't show it"], ["none", true, "an older build"], ["on", false, "the web app"]]){ const {p, ctx, errs} = await open(a, native);
    await act(p, {act: "fwmeal"}); await p.waitForTimeout(300); const s = await S(p); t((await ours(p)).join() === "visible" && !s.shows && !errs.length, w + ": our own sheet, as it is now", [await ours(p), s, errs]); await ctx.close(); }
} catch(e){ t(false, "the test ran to its end", String(e.stack).slice(0, 1500)); }
console.log(bad ? bad + " FAILED" : "ALL PASS"); await b.close(); srv.close(); process.exit(bad ? 1 : 0);
