// A swapped-in workout shows only its own steps and notes (Dec 7, 2026). Before this, a run swapped for strength showed the run's
// step under each exercise ("instead of Easy, you should be able to talk") and offered it in the exercise dropdown as "(planned)".
// Checks every swap direction (run -> strength, run with strides -> strength, run -> ride, strength -> run, strength -> another
// strength, "Your own" with the type changed), and that an exercise swapped inside the planned strength session still says
// "instead of <planned exercise>" and can be put back (members' saved swaps keep working; nothing stored changes).
// Fake member and a mocked API only, phone size 390. Run: node tests/swap_notes.mjs   (SHOTS=<dir> also saves pictures)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
import "../plan.js";
const HP = globalThis.HP;
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const T = {".html": "text/html", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const PORT = +process.env.PORT || 8147;
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": T[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(PORT);
let bad = 0; const t = (ok, name, extra) => { console.log((ok ? "ok   " : "FAIL ") + name + (ok || !extra ? "" : "\n     " + extra)); if (!ok) bad++; };
const day = n => { const d = new Date(Date.now() + n * 864e5); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const TODAY = day(0), monday = n => { const d = new Date(Date.now() + n * 864e5); return day(n - (d.getDay() + 6) % 7); };   // the app always starts a plan on a Monday
const base = {name: "T", goal: "half", start: monday(-9), raceDate: day(70), goalSec: 6240, weekly: 20, longest: 8, prDist: "10k", prSec: 2910, weight: 178, goalWeight: 172, lifts: 2, liftExp: "Some", days: [0, 1, 2, 3, 4, 5, 6], longDay: 6};
const plan0 = HP.buildPlan(base, TODAY), days = plan0.weeks.flatMap(w => w.days).filter(d => d.date >= TODAY && d.date <= day(13));
const RUN = ["easy", "long", "workout"], find = f => { for (const d of days) { const i = d.sessions.findIndex(s => f(s, d)); if (i >= 0) return {key: d.date + "-" + i, s: d.sessions[i]}; } return null; };
const used = new Set(), pick = f => find((s, d) => !used.has(d.date) && f(s)) || {};
const take = x => { if (x.key) used.add(x.key.slice(0, 10)); return x; };
const runA = take(pick(s => RUN.includes(s.type) && s.steps.length === 1));
const runStr = take(pick(s => RUN.includes(s.type) && s.steps.some(x => /strides/i.test(x[0]))));
const easyB = take(pick(s => s.type === "easy"));
const liftA = take(pick(s => s.type === "lift"));
const liftB = take(pick(s => s.type === "lift"));
const liftC = take(pick(s => s.type === "lift"));
t(runA.key && runStr.key && easyB.key && liftA.key && liftB.key && liftC.key, "the test plan has the sessions it needs in the next two weeks");
const lib = HP.library(plan0), strength = lib.find(x => x.type === "lift"), strength2 = lib.filter(x => x.type === "lift").find(x => x.title !== liftC.s.title);
const ride = HP.alternatives(plan0, easyB.s).find(x => x.type === "bike"), easyRun = lib.find(x => x.type === "workout") || lib.find(x => RUN.includes(x.type));
const strip = x => { const {tags, note, ...r} = x; return r; };
// an exercise swapped inside the planned strength session, as the app saves it ({...s, steps})
const exSwap = {...liftA.s, steps: liftA.s.steps.map((st, j) => j === 0 ? ["Leg press" + (st[0].match(/\s\d+\s*[×x].*$/) || [""])[0], null, null] : st)};
delete exSwap.o;
const custom = {[runA.key]: strip(strength), [runStr.key]: strip(strength), [easyB.key]: strip(ride), [liftB.key]: strip(easyRun), [liftC.key]: strip(strength2), [liftA.key]: exSwap};
const profile = {...base, custom};
// the same plan in the app's own logic: wasType is worked out, never stored
const plan1 = HP.buildPlan(profile, TODAY), sOf = k => plan1.weeks.flatMap(w => w.days).find(d => d.date === k.slice(0, 10)).sessions[+k.slice(11)];
t(sOf(runA.key).wasType === runA.s.type && sOf(liftA.key).wasType === "lift", "plan.js notes what the swapped session replaced");
t(JSON.stringify(profile.custom) === JSON.stringify(custom), "the saved swaps are unchanged by building the plan");

const ME = {user: {id: "u1", name: "Tess", email: "t@t.test", terms_at: "2026-11-01T00:00:00Z"}, profile, activities: [], done: [], health: [], weights: [],
  features: {ready2: true}, ai: {on: true, asked: true, needs: false, available: true}, coach: true,
  garmin: {available: true, connected: false, last_push: null}, strava: {available: true, connected: false}};
const b = await chromium.launch();
async function open(theme, me){
  const ctx = await b.newContext({viewport: {width: 390, height: 844}, deviceScaleFactor: 2, isMobile: true, hasTouch: true}), p = await ctx.newPage(), errs = [];
  p.on("pageerror", e => errs.push(e.message));
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => { const pn = new URL(r.request().url()).pathname;
    r.fulfill({json: pn === "/api/me" ? me : {}}); });
  await ctx.addInitScript(th => { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-ftour", "1"); localStorage.setItem("hy-theme", th); }, theme);
  await p.goto("http://localhost:" + PORT + "/index.html"); await p.waitForTimeout(2000);
  return {p, ctx, errs};
}
const RUNCUE = /you should be able to talk|conversational|strides|\/mi\b|effort \d of 10|instead of (Easy|Warm|Repeat|Last|Finish)/i;
// opens the Plan tab on the week that holds the day, and reads that session's card as the member sees it
async function toDay(p, date){
  await p.evaluate(() => document.querySelectorAll(".back").forEach(x => x.remove()));
  await p.evaluate(() => { const b = document.querySelector('#tabbar button[data-tab="plan"]'); if (b) b.click(); }); await p.waitForTimeout(250);
  for (let n = 0; n < 6; n++) {
    const where = await p.evaluate(d => { if (document.getElementById("d-" + d)) return 0; const a = [...document.querySelectorAll("article.day")].map(x => x.id.slice(2)); return a.length && d < a[0] ? -1 : 1; }, date);
    if (!where) return true;
    await p.evaluate(dir => { const b = document.querySelector('[data-act="wk"][data-dir="' + dir + '"]'); if (b) b.click(); }, where); await p.waitForTimeout(200);
  }
  return false;
}
// Plan v6 (Dec 22): a day's workouts are in its sheet; tap the day card to open it
async function openDay(p, date){ await p.click("#d-" + date); await p.waitForSelector(".back:not(.out) .sheet.pds", {timeout: 3000}); await p.waitForTimeout(150); }
async function card(p, key){
  if (!await toDay(p, key.slice(0, 10))) return null;
  await openDay(p, key.slice(0, 10));
  return p.evaluate(key => { const el = document.querySelectorAll(".back:not(.out) .sheet.pds .sess")[+key.slice(11)]; if (!el) return null;
    return {text: el.querySelector(".steps").textContent, opts: [...el.querySelectorAll("select[data-exsw] option")].map(o => o.textContent), was: [...el.querySelectorAll(".exwas")].map(x => x.textContent)}; }, key);
}

const {p, ctx, errs} = await open("dark", ME);
for (const [k, name] of [[runA.key, "run swapped for strength"], [runStr.key, "run with strides swapped for strength"]]) {
  const c = await card(p, k);
  t(c && !RUNCUE.test(c.text) && !c.was.length, name + ": no run cue or 'instead of' under the exercises", c && c.text);
  t(c && c.opts.length && !c.opts.some(o => RUNCUE.test(o) || /Easy|Warm up|Finish with/.test(o)), name + ": the swap list offers only exercises", c && c.opts.join(" | "));
}
let c = await card(p, easyB.key);
t(c && !/instead of/.test(c.text) && !c.opts.length, "run swapped for a ride: the ride's own steps, no exercise swap list", c && c.text);
c = await card(p, liftB.key);
t(c && !/instead of|Bench|Squat|Deadlift|Pull-ups|press/i.test(c.text) && !c.opts.length, "strength swapped for a run: the run's own steps only", c && c.text);
c = await card(p, liftC.key);
t(c && !c.was.length && c.opts.filter(o => /\(planned\)/.test(o)).every(o => strength2.steps.some(z => z[0].startsWith(o.replace(" (planned)", "")))), "strength swapped for another strength session: no 'instead of' the old exercises", c && JSON.stringify(c));
c = await card(p, liftA.key);
const plannedFirst = liftA.s.steps[0][0].replace(/\s+\d+\s*[×x].*$/, "").trim();
t(c && c.was.length === 1 && c.was[0] === "instead of " + plannedFirst && c.opts.some(o => o === plannedFirst + " (planned)"), "an exercise swapped in the planned strength session still says 'instead of " + plannedFirst + "' and can go back", c && JSON.stringify(c));
// putting the planned exercise back clears the swap, as before
await toDay(p, liftA.key.slice(0, 10)); await openDay(p, liftA.key.slice(0, 10));
await p.locator('select[data-exsw="' + liftA.key + '"][data-i="0"]').selectOption(plannedFirst); await p.waitForTimeout(600);
c = await card(p, liftA.key);
t(c && !c.was.length && c.text.startsWith(liftA.s.steps[0][0]), "choosing the planned exercise again puts the session back", c && c.text.slice(0, 120));
// "Your own": changing a planned run's type to Strength doesn't carry the run's steps over
const ownKey = runA.key.slice(0, 10) === TODAY ? null : find((s, d) => RUN.includes(s.type) && !used.has(d.date) && d.date > TODAY);
if (ownKey) {
  await p.evaluate(k => { const b = document.createElement("button"); b.dataset.act = "chgopen"; b.dataset.key = k; document.querySelector(".view").appendChild(b); b.click(); }, ownKey.key);
  await p.waitForTimeout(250);
  await p.click('.chgtabs [data-k="own"]'); await p.waitForTimeout(150);
  await p.selectOption("#co-type", "lift"); await p.fill("#co-title", "Gym session");
  await p.click('[data-act="chgown"]'); await p.waitForTimeout(500);
  const c2 = await card(p, ownKey.key);
  t(c2 && !RUNCUE.test(c2.text) && /Gym session/.test(c2.text), "Your own: a run changed to Strength doesn't keep the run's steps", c2 && c2.text);
}
t(!errs.length, "no page errors", errs.join(" | "));
await ctx.close();

// pictures for the PR (SHOTS=<dir>): today's planned run swapped for strength, on the session screen
if (process.env.SHOTS) {
  const tk = find((s, d) => d.date === TODAY && RUN.includes(s.type));
  if (tk) for (const theme of ["dark", "light"]) {
    const me = {...ME, profile: {...base, custom: {[tk.key]: strip(strength)}}}, o = await open(theme, me);
    await o.p.evaluate(() => { const b = document.createElement("button"); b.dataset.act = "go"; b.dataset.scr = "session"; document.querySelector(".view").appendChild(b); b.click(); });
    await o.p.waitForTimeout(700);
    const el = await o.p.$(".sess.t-lift"); if (el) await el.scrollIntoViewIfNeeded();
    await o.p.screenshot({path: path.join(process.env.SHOTS, (process.env.SHOT_TAG || "after") + "-" + theme + ".png")});
    await o.ctx.close();
  }
}
await b.close(); srv.close();
console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
