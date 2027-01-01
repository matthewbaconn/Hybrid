// The quiet Garmin credit (Matthew, Dec 30, 2026: take the long sentence off the open screens, "clean and simple view").
// Garmin's API Brand Guidelines (V 6.30.2025) still want Garmin named by the heading or the data, never only in a footnote or something
// you open. So: a screen that had the sentence now says "Garmin" in a line it already has (Today's card keeps it until its redraw), one workout's
// screens name the watch when Garmin sent its model, the sentence is on the Sources page, and
// someone without Garmin numbers sees neither. A night from another tracker is named beside it.
// A made-up member on a fixed day, a mocked API, no network. Run: node tests/garmin_credit.mjs
//   SHOTS=<dir> saves pictures; PAGE=<file> draws another index.html (the one before this change) and only takes pictures.
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import {createRequire} from "node:module"; import {fileURLToPath} from "node:url";
import {BUILD13} from "../api/build13.mjs";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), SHOTS = process.env.SHOTS || "", PAGE = process.env.PAGE || "";
const {chromium} = createRequire(path.join(root, "package.json"))("playwright");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".woff2": "font/woff2"};
const HOOK = "Object.assign(window, {tTab: x => setTab(x), tGo: x => go(x), tAct: id => { scr = null; tab = 'activities'; actSel = id; render(); }, tAsk: m => { ask.msgs = m; askOpen(); }});\n";
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html"; const f = path.join(root, p);
  if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()){ r.writeHead(404); return r.end(); }
  r.writeHead(200, {"content-type": types[path.extname(f)] || "application/octet-stream"});
  r.end(p === "/index.html" ? fs.readFileSync(PAGE || f, "utf8").replace("const DOC_T = {", () => HOOK + "const DOC_T = {") : fs.readFileSync(f)); });
await new Promise(r => srv.listen(0, "127.0.0.1", r)); const ORIGIN = "http://127.0.0.1:" + srv.address().port;
const FONT = fs.readFileSync(path.join(root, "ios", "fonts", "fonts.css"), "utf8").replace(/url\(fonts\//g, "url(" + ORIGIN + "/ios/fonts/");
const NOW = "2026-12-10T14:00:00Z", today = "2026-12-10", LONG = /Insights derived in part from Garmin device-sourced data/;
const add = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const PROFILE = {name: "Alex", goal: "half", raceDate: add(today, 84), goalSec: 6300, weekly: 28, longest: 9, prDist: "10k", prSec: 2880, days: [0, 1, 3, 5, 6], longDay: 6, lifts: 2, liftDays: [1, 4], liftExp: "Some", ownWeek: 1, weight: 168, heightIn: 69, age: 31, sex: "f", start: add(today, -17), built: add(today, -17), pv: 3, peak: 40};
const WATCH = process.env.WATCH || "Garmin Forerunner 265";
const acts = (src, n = 10) => [{id: "a0", source: src, ext_id: "x1", date: today, start_local: today + "T07:05:00", type: "run", name: "Morning Run", mi: 5, minutes: 45, avg_hr: 146, ...(src === "garmin" ? {dev: WATCH} : {})},
  ...Array.from({length: n}, (_, i) => ({id: "r" + i, source: src, date: add(today, -2 - i * 3), type: "run", name: "Run", mi: 5, minutes: 46, avg_hr: n > 10 ? 139 + i % 4 : 144, ...(src === "garmin" ? {dev: i === 1 ? "unknown" : WATCH} : {})}))];
const REV = {a0: {headline: "Right on target", numbers: "5.0 mi · 9:00/mi", meaning: "Easy pace held all the way, which is what builds your aerobic base.", next: "Keep tomorrow easy too.", verdict: "ok", title: "Easy run"}};
const health = (src, o) => Array.from({length: 15}, (_, i) => { const last = i === 14; return {date: add(today, i - 14), source: src, sleep_h: 7.4, sleep_score: last ? 84 : 78, hrv: last ? (o.hrv || 55) : 54 + (i % 3), rhr: last ? 51 : 53 + (i % 2), steps: 8000,
  bb: src === "garmin" ? 72 : null, stress: src === "garmin" ? 28 : null, ...(last ? {deep_m: 92, rem_m: 104, light_m: 248, awake_m: 18, ...(o.night ? {sleep_src: o.night} : {})} : {})}; });
let fails = 0; const t = (ok, name, info) => { if (PAGE) return; console.log((ok ? "ok   " : "FAIL ") + name + (ok || info == null ? "" : " :: " + String(info).slice(0, 400))); if (!ok) fails++; };
const b = await chromium.launch(), errs = [];
async function open(o = {}){
  const src = o.src || "garmin", ctx = await b.newContext({viewport: {width: o.w || 393, height: o.h || 852}, isMobile: true, hasTouch: true, deviceScaleFactor: SHOTS ? 2 : 1, timezoneId: "America/New_York", locale: "en-US"});
  await ctx.clock.setFixedTime(new Date(o.now || NOW));
  await ctx.addInitScript(th => { for (const [k, v] of Object.entries({"hp-token": "test", "hy-new": "9999", "hy-nask": String(Date.now()), "hy-nonew": "1", "hy-ftour": "1", "hy-theme": th, "hy-progseg": "recovery"})) localStorage.setItem(k, v); }, o.theme || "dark");
  const p = await ctx.newPage(); p.on("pageerror", e => errs.push(e.message));
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, r => r.abort());
  await ctx.route(/fonts\.googleapis\.com/, r => r.fulfill({contentType: "text/css", body: FONT}));
  const dev = ["oura", "whoop"].includes(src) || o.night ? [{id: o.night || src, name: "Oura", available: true, connected: true, last_sync: "2026-12-10T12:00:00Z"}] : [];
  await ctx.route(/workers\.dev|api\.milesetapp\.com/, r => r.fulfill({json: new URL(r.request().url()).pathname !== "/api/me" ? {ok: true} : {user: {id: "u1", name: "Alex Runner", email: "a@t.test", terms_at: "2026-11-01T10:00:00Z", created: add(today, -60)}, profile: {...PROFILE, ...(o.profile || {})},
    activities: [...(o.race ? [{id: "rc", source: src === "garmin" ? "garmin" : "manual", date: add(today, -5), type: "run", name: "City 10K Race", mi: 6.22, minutes: 46, avg_hr: 172}] : []), ...acts(src === "garmin" ? "garmin" : "manual", o.runs)], reviews: o.quiet ? {} : REV, done: [], coach: !o.quiet, ai: {on: !o.quiet, asked: true, needs: false, available: true}, features: {ask: true, ready2: true, ...(o.b13 === false ? {} : Object.fromEntries(BUILD13.map(k => [k, k !== "nav" || o.nav !== false])))},
    strava: {available: true, connected: false}, garmin: {available: true, connected: src === "garmin" && !o.unlinked, last_push: src === "garmin" ? "2026-12-10T12:00:00Z" : null}, devices: dev, push: {key: "x", devices: 0},
    settings: {tz: "America/New_York", tips: ["today", "plan", "food", "activities", "training", "moved"]}, health: o.nohealth ? [] : health(src, o), lifts: [], checkins: o.ci ? [{date: today, sleep_q: 4, sleep_h: 7, soreness: 2, energy: 4, stress: 2}] : []}}));
  await p.goto(ORIGIN + "/" + (o.hash || "")); await p.waitForSelector("#tabbar:not([hidden])", {state: "attached", timeout: 15000}).catch(async e => { throw new Error("the app didn't open: " + JSON.stringify(o) + " " + (await p.evaluate(() => document.body.innerText.slice(0, 300) + " / " + document.body.className + " / " + document.querySelector("#tabbar").outerHTML.slice(0, 150))) + " " + errs.join(" | ")); }); await p.waitForTimeout(1300);
  if (!o.hash) await p.evaluate(() => document.querySelectorAll(".back").forEach(x => x.remove()));
  return {p, ctx, name: [o.tag || src, o.w || 393, o.theme || "dark"].join("-")};
}
const shown = p => p.evaluate(() => { const top = [...document.querySelectorAll(".back")].pop(); return (top || document.body).innerText.replace(/\s+/g, " "); });
const txt = (p, s) => p.evaluate(s => { const e = [...document.querySelectorAll(s)].find(x => x.getClientRects().length); return e ? e.innerText.replace(/\s+/g, " ").trim() : ""; }, s);
const left = (p, s) => p.evaluate(s => { const e = [...document.querySelectorAll(s)].find(x => x.getClientRects().length); if (!e) return null; const r = document.createRange(); r.selectNodeContents(e); return Math.round(r.getBoundingClientRect().left * 10) / 10; }, s);
const fits = p => p.evaluate(() => document.scrollingElement.scrollWidth <= innerWidth && [...document.querySelectorAll(".gby")].filter(x => x.getClientRects().length).every(x => { const r = x.getBoundingClientRect(), f = parseFloat(getComputedStyle(x).fontSize); return r.left >= 0 && r.right <= innerWidth && f >= 11; }));
const shot = async (p, n) => { if (SHOTS){ fs.mkdirSync(SHOTS, {recursive: true}); await p.waitForTimeout(500); await p.screenshot({path: path.join(SHOTS, n + ".png")}); } };
const tab = async (p, x) => { await p.evaluate(x => tTab(x), x); await p.waitForTimeout(600); };

async function walk(o, line, who){   // every screen that had the sentence: line = Today's words, who = the credit in the detail
  const {p, ctx, name} = await open(o), g = (o.src || "garmin") === "garmin", say = m => name + ": " + m, clean = async (s, re) => { const x = await shown(p); t(!LONG.test(x), say(s + " doesn't show the long sentence")); if (g) t(re.test(x), say(s + " names Garmin"), x.slice(0, 300)); else t(!/Garmin/.test(x), say(s + " doesn't mention Garmin"), x.match(/.{40}Garmin.{20}/)); t(await fits(p), say(s + " fits, and the word is at least 11 px")); };
  await tab(p, "today"); const NV = o.b13 !== false && o.nav !== false;   // the new Today: three tiles, the tracker's name on the tile its number came from
  if (NV){ const [rec, slp, fuel] = await p.evaluate(() => [...document.querySelectorAll(".t6w3 .t6w")].map(e => e.innerText.replace(/\s+/g, " "))); t(g ? /Garmin/.test(rec) && (o.night ? !/Garmin/.test(slp) : /Garmin/.test(slp)) : !/Garmin/.test(rec + slp), say("Today's Recovery and Sleep name the tracker"), [rec, slp]); t(!/Garmin/.test(fuel), say("Fuel doesn't"), fuel);
    const x = await shown(p); t(!LONG.test(x), say("Today doesn't show the long sentence")); t(await fits(p), say("Today fits, and the word is at least 11 px")); const cut = await p.evaluate(() => [...document.querySelectorAll(".t6w3 .t6rs")].filter(e => e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().height > parseFloat(getComputedStyle(e).lineHeight) * 2.2).map(e => e.innerText)); t(!cut.length, say("no tile cuts its words"), cut); await shot(p, name + "-1-today"); }
  else {
  t(line.test(await txt(p, ".t6rcard .t6why")), say("Today's line reads right"), await txt(p, ".t6rcard .t6why"));
  { const c = await txt(p, ".t6rcard"); t(g ? LONG.test(c) && !/Uses Garmin/.test(c) : !/Garmin/.test(c), say("Today's card is left as it was, until its redraw"), c); }
  const xs = [await left(p, ".t6rcard .t6why"), await left(p, ".t6rcard > .gattr"), await left(p, ".t6rcard .syncline")].filter(x => x != null); t(xs.length >= 2 && Math.max(...xs) - Math.min(...xs) < 1, say("every line under the rings starts at the same place"), xs.join(", "));
  t(((await txt(p, ".t6rcard")).match(/\d h ago/g) || []).length === 1, say("how fresh the numbers are is said once"), await txt(p, ".t6rcard"));
  await shot(p, name + "-1-today");
  await p.evaluate(() => document.querySelector('[data-act="t6rec"]').click()); await p.waitForTimeout(600);
  if (!o.ci) await clean("Today's recovery", who); await shot(p, name + "-2-recovery-sheet"); await p.evaluate(() => document.querySelectorAll(".back").forEach(x => x.remove())); }
  await tab(p, "training"); await p.evaluate(() => { const e = document.querySelector('.pa-seg [data-tab2="recovery"]'); if (e) e.click(); }); await p.waitForTimeout(500); const hero = await txt(p, ".pa-rec .pa-sub"); if (g) t(/Garmin/.test(hero), say("Recovery names Garmin over the ring"), hero); await clean("Recovery", who); await shot(p, name + "-3-recovery");
  if (g) t(/Body Battery · Garmin/i.test(await shown(p)) && /Stress · Garmin/i.test(await shown(p)), say("the Body Battery and Stress boxes each name Garmin"));
  if (o.b13 === false) { const s = await txt(p, ".pa-stg"); t(o.night || !g ? !/Garmin/.test(s) && /From your Oura/.test(s) : /last night · Garmin/.test(s) && !/From your/.test(s), say("sleep stages name the tracker that sent the night"), s); }
  else {   // Build 13's simpler Recovery: the stages are on the Sleep page, and each page names the tracker right over its number
    for (const [k, re] of [["sleep", o.night || !g ? /^Last night · Oura/ : /^Last night · Garmin/], ["hrv", o.night ? /^Last night · Oura and Garmin/ : g ? /^Last night · Garmin/ : /^Last night · Oura/], ["rhr", o.night ? /^Today · Oura and Garmin/ : g ? /^Today · Garmin/ : /^Today · Oura/]]){
      await p.evaluate(k => tGo("t-" + k), k); await p.waitForTimeout(500); const s = await txt(p, ".qx-pad"); t(re.test(s), say("the " + k + " page names the tracker over its number"), s); t(await fits(p), say("the " + k + " page fits")); await shot(p, name + "-5-" + k); }
    await p.evaluate(() => tGo(null)); await p.waitForTimeout(400); }
  await p.evaluate(() => { const e = document.querySelector(".pa-tiles") || document.querySelector(".pa-stg"); if (e) e.scrollIntoView({block: "start"}); scrollBy(0, -90); }); await shot(p, name + "-4-recovery-boxes");
  await p.evaluate(() => { const e = document.querySelector(".pa-stg"); if (e) e.scrollIntoView({block: "center"}); }); await shot(p, name + "-5-sleep-stages");
  await tab(p, "activities"); { const l = await p.evaluate(() => [...document.querySelectorAll(".actc .a6-ht > span, .qx-ac small")].map(x => (x.innerText.match(/(Garmin[^·]*|Strava|Mileset|Apple Health|Oura|WHOOP)\s*(·|$)/) || ["", x.innerText])[1].trim())); t(l.length > 2 && (g ? l[0] === WATCH && l[2] === "Garmin" : !/Garmin/.test(l.join())), say("the Activities list names the watch, or just Garmin when it's unknown"), l.join(", ")); } t(await fits(p), say("Activities fits")); await p.evaluate(() => { const e = document.querySelector(".actc"); if (e){ e.scrollIntoView({block: "start"}); scrollBy(0, -110); } }); await shot(p, name + "-10-activities");
  await p.evaluate(() => tAct("a0")); await p.waitForTimeout(700); { const c = await txt(p, ".adet-h .sub"); t(g ? c.endsWith(WATCH) : !/Garmin/.test(c), say("the top of a workout names the watch"), c); } await p.evaluate(() => scrollTo(0, 0)); await shot(p, name + "-11-workout-top"); { const e = p.locator('[data-act="qsopen"][data-k="anote"]:visible'), row = o.b13 !== false; if (row){ await e.click(); await p.waitForTimeout(500); }   // the simpler page keeps the note one tap away
    const c = await txt(p, row ? ".sheet .coach" : ".coach"); t(g ? c.includes("AI · " + WATCH) && !LONG.test(c) : !/Garmin/.test(c), say("the coach's note on a workout names the watch"), c); }
  await p.evaluate(() => { const e = document.querySelector(".coach"); if (e) e.scrollIntoView({block: "center"}); }); await shot(p, name + "-6-workout-note");
  await p.evaluate(() => document.querySelectorAll(".back").forEach(x => x.remove())); await p.evaluate(() => tGo("set-sources")); await p.waitForTimeout(500); { const s = await shown(p); t(g ? LONG.test(s) : !LONG.test(s), say(g ? "the sentence is on the Sources page" : "no Garmin section on the Sources page")); }
  await p.evaluate(() => { const e = [...document.querySelectorAll("h3")].find(x => /Your Garmin/.test(x.textContent)); if (e) e.scrollIntoView({block: "center"}); }); await shot(p, name + "-9-sources");
  await tab(p, "today"); await p.evaluate(g => tAsk([{role: "user", text: "How did I sleep?"}, {role: "assistant", text: "7.4 hours, right at your normal. Good to go.", garmin: g}]), g); await p.waitForTimeout(600);
  await clean("the coach's answer", /Uses Garmin data/); await shot(p, name + "-7-coach-answer");
  await ctx.close();
  const r = await open({...o, hash: "#recap=a0"}); await r.p.waitForSelector(".rc-coach", {timeout: 8000}); { const c = await txt(r.p, ".rc-coach .card-h"), n = await txt(r.p, ".rc-coach"); t((g ? c.endsWith(WATCH) : !/Garmin/.test(n)) && /AI, can be wrong/.test(n) && !LONG.test(n), say("the recap's coach's note names the watch by its heading and still says AI"), n); t(await fits(r.p), say("the recap fits")); }
  await r.p.evaluate(() => document.querySelector(".rc-coach").scrollIntoView({block: "center"})); await shot(r.p, name + "-8-recap"); await r.ctx.close();
}
/* The rest of the screens with numbers from Garmin workouts (Boss, Dec 30, 10:35 PM ET: "add whatever you need", "the least amount in the way and very
   minimal"): one small gray "Garmin" on a line that was already there. A member with Garmin workouts and nothing else from Garmin, no coach's note. */
async function numbers(o){
  const base = {quiet: true, nohealth: true, runs: 26, tag: (o.src || "garmin") + "-numbers", ...o}, g = (o.src || "garmin") === "garmin";
  const {p, ctx, name} = await open(base), say = m => name + ": " + m;
  const see = async (what, sel, pic, own = true) => { const r = await p.evaluate(sel => { const e = [...document.querySelectorAll(sel)].find(x => x.getClientRects().length); if (!e) return null; const y = e.querySelector(".gby"), c = y && getComputedStyle(y), m = document.createElement("i"); m.style.color = "var(--muted)"; document.body.append(m); const gray = getComputedStyle(m).color; m.remove();
      const h = e.getBoundingClientRect().height; if (y){ const q = y.closest(".gq") || y; q.style.display = "none"; } const h0 = e.getBoundingClientRect().height; if (y) (y.closest(".gq") || y).style.display = "";
      return {grew: h - h0, txt: e.innerText.replace(/\s+/g, " ").trim(), n: e.querySelectorAll(".gby").length, gray: !y || c.color === gray, thin: !y || +c.fontWeight <= 500, page: document.body.innerText}; }, sel);
    t(r && (g ? !own ? !r.n : r.n === 1 && /Garmin/.test(r.txt) : !/Garmin/.test(r.page)), say(what + (g ? own ? " names Garmin once, on a line it had" : "" : " doesn't mention Garmin")), r ? r.txt : "not on the page");
    if (g && r && o.w !== 320) t(r.grew < 6, say(what + ": the word adds no row"), r.grew); if (g && r) t(r.gray && r.thin, say(what + ": small, gray and not bold"), r.txt); t(await fits(p), say(what + " fits")); if (pic) await shot(p, name + "-" + pic); };
  const page = async k => { await p.evaluate(k => { tGo(k); scrollTo(0, 0); }, k); await p.waitForTimeout(500); };
  await tab(p, "training"); await p.evaluate(() => { const e = document.querySelector('.pa-seg [data-tab2="training"], .pa-seg button:not([data-tab2="recovery"])'); if (e) e.click(); scrollTo(0, 0); }); await p.waitForTimeout(500);
  await see("Progress", ".qx-fit .qx-fs b", "a-progress");
  await p.evaluate(() => { const e = document.querySelector('.pa-seg [data-tab2="recovery"]'); if (e) e.click(); }); await p.waitForTimeout(500);
  await p.evaluate(() => { document.querySelectorAll(".qx-r").forEach(e => { if (/Recent load|Muscles/.test(e.innerText) && !document.querySelector("[data-t-load]")) e.dataset.tLoad = "1"; }); }); await see("Recovery without a Garmin night", "[data-t-load] .qx-t", "b-recovery");
  await tab(p, "plan"); await see("Plan", ".qx-wt", "c-plan"); await tab(p, "food"); await see("Food", ".fz-of", "d-food");
  for (const [k, what, sel] of [["t-miles", "Weekly miles", ".wmiles .card-h"], ["t-records", "Personal records", ".pa-ch-h h3"], ["p-load", "Training load", ".card .sub"], ["p-fit", "Fitness and form", ".card .sub"], ["t-easy", "Easy and hard time", ".pa-eh .pa-big"], ["fuel", "Food targets", ".left > .sub"]]){ await page(k); await see(what, sel, k); }
  await page("p-load"); await p.evaluate(() => document.querySelectorAll(".card-h").forEach(e => { if (/^Last 7 days/.test(e.innerText)) e.dataset.tL7 = "1"; })); await see("The last 7 days' load", "[data-t-l7]"); await see("VO2 max from a race time you typed: no Garmin in it", ".vo2 .card-h", "", false);
  await page("p-focus"); await p.evaluate(() => document.querySelectorAll(".card-h").forEach(e => { if (/^Running/.test(e.innerText.trim())) e.dataset.tFoc = "1"; })); await see("Running focus", "[data-t-foc]", "p-focus");
  await page("session"); await see("Today's finished workout", ".assess b", "session"); await ctx.close();
  { const r = await open({...base, hash: "#recap=a0"}); await r.p.waitForSelector(".rc-kick", {timeout: 8000}); const c = await txt(r.p, ".rc-you"); t(g ? /this week · Garmin$/.test(c) : !/Garmin/.test(c), say("the recap without a coach's note " + (g ? "names Garmin under its heading" : "doesn't mention Garmin")), c); t(await fits(r.p), say("the recap fits")); await shot(r.p, name + "-recap"); await r.ctx.close(); }
  { const r = await open({...base, now: "2026-12-14T14:00:00Z"}); await tab(r.p, "today"); if (!(await txt(r.p, ".wrc h3"))){ await r.p.evaluate(() => tGo("foryou")); await r.p.waitForTimeout(500); } const c = await txt(r.p, ".wrc h3"); t(/week in review/.test(c) && /Garmin/.test(c) === g, say("the week in review card"), c); await shot(r.p, name + "-wrc");
    await r.p.evaluate(() => document.querySelector('[data-act="wropen"]').click()); await r.p.waitForTimeout(600); const d = await txt(r.p, ".wrs > .sub"); t(/^Your week, /.test(d) && /Garmin$/.test(d) === g, say("the week in review itself"), d); t(await fits(r.p), say("the week in review fits")); await shot(r.p, name + "-wrs"); await r.ctx.close(); }
  { const r = await open({...base, profile: {goalSec: null, prSec: null, prDist: null}}); await r.p.evaluate(() => tGo("raceplan")); await r.p.waitForTimeout(500); const c = await txt(r.p, ".rdp-goal"); t(/^\d/.test(c) && /Garmin$/.test(c) === g, say("the race day plan's time"), c); t(await fits(r.p), say("the race day plan fits")); await shot(r.p, name + "-raceplan"); 
    await r.p.evaluate(() => tGo("p-load")); await r.p.waitForTimeout(500); { const v = await txt(r.p, ".vo2 .card-h"); t(/Estimate/.test(v) && /Garmin$/.test(v) === g, say("VO2 max worked out from runs"), v); }
await r.ctx.close(); }
  { const r = await open({...base, race: true}); await r.p.evaluate(() => tGo("t-races")); await r.p.waitForTimeout(500); const q = await r.p.evaluate(() => [...document.querySelectorAll(".card-h")].map(e => e.innerText.replace(/\s+/g, " ")).find(x => /predictions/.test(x)) || ""); t(/from your runs/.test(q) && /Garmin$/.test(q) === g, say("race predictions worked out from runs"), q); t(await fits(r.p), say("race predictions fit")); await shot(r.p, name + "-races"); await r.ctx.close(); }
}
const GL = /7\.4 h sleep$/;   // the old Today, with the new bar (`nav`) still held
const jobs = ["dark", "light"].map(theme => () => walk({theme}, GL, /Garmin/));
if (!PAGE) jobs.push(() => numbers({theme: "dark"}), () => numbers({theme: "light"}), () => numbers({w: 320, h: 568}), () => numbers({src: "oura"}),
  () => walk({w: 320, h: 568, hrv: 62}, GL, /Garmin/), () => walk({b13: false, tag: "held"}, GL, /Garmin/), () => walk({nav: false, tag: "old-bar"}, GL, /Garmin/),
  () => walk({night: "oura", tag: "oura-night"}, GL, /Oura and Garmin/),
  () => walk({ci: true, tag: "check-in"}, /h sleep/, /your check-in and Garmin/),
  () => walk({src: "oura"}, /7\.4 h sleep$/, /./),
  async () => { const {p, ctx} = await open({unlinked: true}); await tab(p, "today"); const s = await txt(p, ".t6w3"); t(/Garmin/.test(s), "Garmin unlinked: its numbers still say Garmin", s); await ctx.close(); });
await Promise.all([0, 1, 2, 3].map(async () => { while (jobs.length) await jobs.shift()(); }));   // four at a time: about a minute
t(!errs.length, "no page errors", errs.join(" | "));
await b.close(); srv.close(); if (!PAGE) console.log(fails ? fails + " Garmin credit check(s) failed" : "Garmin credit: all checks pass"); process.exit(fails ? 1 : 0);
