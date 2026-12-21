// Pick your start day (#271, Dec 3): the parts plan_features.mjs doesn't reach. Every goal type (including the
// multi-sport builders), the "Starting in January?" homepage line (home/jan.js, with a fake page and a fake clock), and
// the three worker pushes that must wait for Day 1. No server, no network, no member data.
//   node tests/start_day.mjs
import "../plan.js";
import {readFileSync} from "node:fs";
import vm from "node:vm";
const HP = globalThis.HP; let bad = 0;
const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const today = "2026-12-03", j1 = "2027-01-01", tmrw = "2026-12-04";

// 1. every goal type: nothing before the start day, training from it, no startOn = unchanged plan
for (const goal of ["5k", "10k", "half", "marathon", "hyrox", "tri_sprint", "tri_olympic", "tri_half", "swim", "bike", "fitness", "everyday"]){
  for (const so of [j1, tmrw]){
    const base = {goal, raceDate: "2027-05-02", days: [0, 1, 3, 5, 6], longDay: 6, weekly: 20, longest: 8, hours: 5, built: today, bodyGoal: "lose", fitLevel: "some", cardio: "walk"};
    let P; try { P = HP.buildPlan({...base, start: HP.mondayOf(so), startOn: so}, today); } catch(e){ t(false, goal + " builds with startOn " + so + ": " + e.message); continue; }
    const days = P.weeks.flatMap(w => w.days);
    t(days.filter(d => d.date < so).every(d => d.pre && !d.sessions.length), goal + " start " + so + ": every earlier day is empty and marked");
    t(days.filter(d => d.date >= so).some(d => d.sessions.length) && !days.filter(d => d.date >= so).some(d => d.pre), goal + " start " + so + ": training runs from the start day");
    const w0 = P.weeks[0], sum = w0.days.reduce((a, d) => a + d.sessions.reduce((b, s) => b + (s.mi || 0), 0), 0);
    t(Math.abs((w0.miles || 0) - sum) < 0.6, goal + " start " + so + ": week 1's miles match its remaining days (" + w0.miles + " vs " + sum.toFixed(1) + ")");
    t(HP.preStart(P, HP.addDays(so, -1)) && !HP.preStart(P, so) && !HP.preStart(P, HP.addDays(so, 1)), goal + " start " + so + ": preStart flips exactly on the start day");
  }
}

// 2. a start day must survive the things that rebuild or rewrite a plan: a pause, and a change of plan with the same profile
{
  const base = {goal: "half", raceDate: "2027-04-18", days: [0, 1, 3, 5, 6], longDay: 6, weekly: 20, longest: 8, built: today, start: HP.mondayOf(j1), startOn: j1};
  const P = HP.buildPlan(base, today), again = HP.buildPlan(P.profile, today);
  t(JSON.stringify(P.weeks.flatMap(w => w.days.map(d => [d.date, !!d.pre, d.sessions.length]))) === JSON.stringify(again.weeks.flatMap(w => w.days.map(d => [d.date, !!d.pre, d.sessions.length]))), "rebuilding from the saved profile keeps the same empty days");
  const dp = HP.buildPlan({...base, pauses: [{from: "2027-01-05", to: "2027-01-08"}]}, today), dd = dp.weeks.flatMap(w => w.days);
  t(dd.filter(d => d.date < j1).every(d => !d.sessions.length), "a pause after the start doesn't put sessions back before it");
  t(HP.preStart(dp, today), "a paused plan still reports it hasn't started");
}

// 3. nothing before Day 1 counts as missed
{
  const P = HP.buildPlan({goal: "half", raceDate: "2027-04-18", days: [0, 1, 3, 5, 6], longDay: 6, weekly: 20, longest: 8, built: today, start: HP.mondayOf(j1), startOn: j1}, today);
  for (const d of ["2026-12-28", "2026-12-30", "2026-12-31"]){
    let fb; try { fb = HP.feedback(P, [], d); } catch(e){ t(false, d + " feedback does not crash: " + e.message); continue; }
    t(!fb || !(fb.missed || (fb.list || []).some(x => x && x.missed)), d + " (before Day 1) has no missed session");
  }
}

// 4. "Starting in January?" line on the homepage: shows until Jan 1, once, with the right link, never after
function runJan(now, endHref){
  const els = {}, made = [];
  const mk = tag => { const e = {tag, children: [], style: {}, setAttribute(){}, appendChild(c){ this.children.push(c); return c; }, set id(v){ this._id = v; els[v] = this; }, get id(){ return this._id; }}; made.push(e); return e; };
  const founding = {parentNode: {inserted: [], insertBefore(n){ this.inserted.push(n); }}, nextSibling: null};
  els.founding = founding;
  const attrs = {};
  els["final-h"] = {textContent: "Your next block starts Monday."}; els["final-p"] = {textContent: "Answer a few questions"};
  if (endHref !== "nolinks") els["links-jan"] = {href: "https://app.milesetapp.com/?src=ig&go=plan&start=jan1", style: {display: "none"}};
  els.endgo = {href: (endHref && endHref !== "nolinks" ? endHref : "") || "https://app.milesetapp.com/?src=home-end&go=plan", textContent: "Build my free plan", getAttribute: k => attrs[k] || null, setAttribute(k, v){ attrs[k] = v; }};
  const doc = {getElementById: id => els[id] || null, createElement: mk, createTextNode: s => ({text: s}), head: {appendChild(){}}};
  class D extends Date { constructor(...a){ super(...(a.length ? a : [now])); } static now(){ return now; } }
  vm.runInNewContext(readFileSync(new URL("../home/jan.js", import.meta.url), "utf8"), {document: doc, Date: D});
  return {founding, made, end: els.endgo, endH: els["final-h"], lj: els["links-jan"]};
}
{
  const a = runJan(Date.parse("2026-12-10T15:00:00Z")), p = a.founding.parentNode.inserted[0];
  t(a.founding.parentNode.inserted.length === 1 && p && p.id === "janline", "December: the January line is added once under the Founding note");
  const link = p && p.children.find(c => c.tag === "a");
  t(link && link.href === "https://app.milesetapp.com/?src=start-jan&go=plan&start=jan1", "its link keeps ?src=start-jan and pre-picks Jan 1");
  const b = runJan(Date.parse("2027-01-01T06:00:00Z"));
  t(b.founding.parentNode.inserted.length === 0, "after Jan 1 the line is gone");
  const c = runJan(Date.parse("2026-12-31T23:00:00-05:00"));
  t(c.founding.parentNode.inserted.length === 1, "New Year's Eve evening (ET) it still shows");
  const els = {};
  const again = (() => { const r = runJan(Date.parse("2026-12-10T15:00:00Z")); return r; })();
  t(again.founding.parentNode.inserted.length === 1, "a second page load starts clean (one line)");
  t(a.end.href === "https://app.milesetapp.com/?src=start-jan-end&go=plan&start=jan1" && a.endH.textContent === "Your next block starts Jan 1.", "December: the closing section offers the Jan 1 start with its own ?src=start-jan-end");
  t(b.end.href === "https://app.milesetapp.com/?src=home-end&go=plan" && b.endH.textContent === "Your next block starts Monday.", "after Jan 1 the closing section is back to Monday");
  const r = runJan(Date.parse("2026-12-10T15:00:00Z"), "https://app.milesetapp.com/?src=ig&go=plan&ref=1a2b3c4d");
  t(r.end.href === "https://app.milesetapp.com/?src=start-jan-end&go=plan&start=jan1&ref=1a2b3c4d", "an invite's ref is kept on the closing link");
  t(a.lj.style.display === "" && a.lj.href === "https://app.milesetapp.com/?src=links-jan&go=plan&start=jan1", "December: the bio-link page shows its Jan 1 row with its own ?src=links-jan");
  t(b.lj.style.display === "none", "after Jan 1 the bio-link Jan 1 row stays hidden");
}

// 4b. the same line on the plan and calculator pages (Dec 10): inside the "Start free" card (white in light, dark grey in dark since the site restyle), own ?src=start-jan-<page>, gone on Jan 1
function runPage(now, pg, ref){
  const els = {}, cta = {children: [], appendChild(c){ this.children.push(c); return c; }};
  const mk = tag => ({tag, children: [], style: {}, appendChild(c){ this.children.push(c); return c; }, set id(v){ this._id = v; els[v] = this; }, get id(){ return this._id; }});
  const doc = {currentScript: {getAttribute: k => k === "data-jan" ? pg : null}, getElementById: id => els[id] || null, querySelector: q => q === "section.cta" ? cta : null,
    createElement: mk, createTextNode: s => ({text: s}), head: {appendChild(c){ cta.css = (cta.css || "") + (c.textContent || ""); }}};
  const store = {getItem: k => k === "ms-ref" ? (ref || null) : null};
  class D extends Date { constructor(...a){ super(...(a.length ? a : [now])); } static now(){ return now; } }
  vm.runInNewContext(readFileSync(new URL("../home/jan.js", import.meta.url), "utf8"), {document: doc, Date: D, localStorage: store});
  return cta;
}
{
  const c = runPage(Date.parse("2026-12-10T15:00:00Z"), "calorie"), p = c.children[0], a = p && p.children.find(x => x.tag === "a");
  t(c.children.length === 1 && p.id === "janline" && p.className === "jan-cta", "December: a plan or calculator page gets one Jan 1 line in its Start free card");
  t(a && a.href === "https://app.milesetapp.com/?src=start-jan-calorie&go=plan&start=jan1", "its link carries the page's own ?src=start-jan-<page> and pre-picks Jan 1");
  t(p && /food targets/.test(p.children.map(x => x.text || "").join("")) && !/[\u2013\u2014]/.test(p.children.map(x => x.text || x.textContent || "").join("")), "the line mentions food targets and has no dashes");
  const r = runPage(Date.parse("2026-12-10T15:00:00Z"), "5k", "1a2b3c4d").children[0];
  t(r && r.children.find(x => x.tag === "a").href === "https://app.milesetapp.com/?src=start-jan-5k&go=plan&start=jan1&ref=1a2b3c4d", "an invite's ref is kept on the page's Jan 1 link");
  t(runPage(Date.parse("2027-01-01T06:00:00Z"), "5k").children.length === 0, "after Jan 1 the plan page line is gone");
  t(runPage(Date.parse("2026-12-10T15:00:00Z"), "bad tag!").children.length === 0, "a malformed page tag adds nothing");
  // Dec 20: the pre-check caught pale pink text on the now white card; the line takes the card's own colours from site.css
  const css = runPage(Date.parse("2026-12-10T15:00:00Z"), "5k").css || "", rules = css.split("}").filter(x => /jan-cta/.test(x)).join("}");
  t(/\.jan-cta\{[^}]*color:var\(--muted\)/.test(css) && /\.jan-cta a\{[^}]*color:var\(--ink\)/.test(css) && !/#ffe3e4|#fff\b|rgba\(255,255,255/i.test(rules), "the Jan 1 line uses the card's own text colours, no hard-coded pale pink or white");
  {
    const site = readFileSync(new URL("../home/site.css", import.meta.url), "utf8"), lum = h => { const v = [1,3,5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(c => c <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4); return .2126 * v[0] + .7152 * v[1] + .0722 * v[2]; };
    const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
    const theme = sel => { const m = new RegExp(sel.replace(/[[\]"]/g, "\\$&") + "\\{([^}]*)").exec(site), o = {}; for (const [, k, v] of m[1].matchAll(/--(surface|muted|ink):(#[0-9A-Fa-f]{6})/g)) o[k] = v; return o; };
    for (const [name, th] of [["dark", theme(":root")], ["light", theme(':root[data-theme="light"]')]])
      t(ratio(th.muted, th.surface) >= 4.5 && ratio(th.ink, th.surface) >= 4.5, "the Jan 1 line is readable on the " + name + " Start free card (" + ratio(th.muted, th.surface).toFixed(1) + ":1)");
  }
  const fs = await import("node:fs"), dir = new URL("../home/", import.meta.url), seen = new Set();
  const pages = ["5k-plan-for-beginners", "half-marathon-plan-for-lifters", "hyrox-training-plan", "marathon-plan-with-lifting", "marathon-plan-that-adapts-to-sleep", "running-and-strength-training-plan",
    "triathlon-training-plan", "calorie-calculator-for-runners", "carb-loading-calculator", "fueling-calculator", "hyrox-pace-calculator", "race-pace-calculator", "training-load-check"];
  for (const f of pages){
    const h = fs.readFileSync(new URL(f + ".html", dir), "utf8"), m = /<script src="\/jan\.js" data-jan="([a-z0-9-]+)"><\/script>/.exec(h);
    t(m && !seen.has(m[1]) && h.indexOf(m[0]) > h.indexOf("First-touch source") && /<section class="card cta">/.test(h), f + " loads jan.js after the first-touch script with its own tag" + (m ? " (start-jan-" + m[1] + ")" : ""));
    if (m) seen.add(m[1]);
  }
}

// 5. the worker's morning, bedtime, weekly and wake pushes wait for Day 1 (the guards sit in api/worker.js)
{
  const src = readFileSync(new URL("../api/worker.js", import.meta.url), "utf8");
  const n = (src.match(/HP\.preStart\(/g) || []).length;
  t(n >= 4, "worker has a pre-start guard on wake, morning, bedtime and weekly pushes (found " + n + ")");
  t(/HP\.preStart\(u\.plan, tm\)/.test(src), "bedtime push checks tomorrow, so the night before Day 1 still goes out");
  t(/HP\.preStart\(U\.plan, L\.date\)\) return/.test(src), "the 3 am wake read stops before Day 1");
}
console.log(bad ? bad + " failed" : "ALL PASS"); process.exit(bad ? 1 : 0);
