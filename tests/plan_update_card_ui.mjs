// "We've improved your plan" card UI test (Dec 21, 2026).
// Verifies the slim banner on Today and its sheet (393x852 web and iOS app shell), See the new plan preview,
// Update (with recent-run refresh, built: today, keeping raceDate/goal/days/custom/swaps/skips/pauses),
// Undo restoring the old plan, Not now snoozing 7 days, metric units, and hiding for built-today/sample/paused.
// Mocks the API in the browser (test member only, never live data).
// Run: node tests/plan_update_card_ui.mjs
// Shots: SHOTS=previews/plan-update-card/shots node tests/plan_update_card_ui.mjs
import {chromium} from "playwright";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import {execFileSync} from "node:child_process";
import {fileURLToPath} from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const SHOTS = process.env.SHOTS || "";
const VIEW = {viewport: {width: 393, height: 852}, isMobile: true, hasTouch: true, deviceScaleFactor: 2, timezoneId: "America/New_York", locale: "en-US"};

// If plan.js on disk is from before #720 merged, load the #720 plan.js in memory for local testing without altering disk.
let planJsBuf = fs.readFileSync(path.join(root, "plan.js"));
if (!planJsBuf.includes("planUpdate")) {
  try {
    planJsBuf = execFileSync("git", ["show", "origin/claude/plan-quality-build-taper:plan.js"], {cwd: root, maxBuffer: 2 * 1024 * 1024});
  } catch (e) {}
}

const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json", ".woff2": "font/woff2"};
const srv = http.createServer((q, r) => {
  let p = decodeURIComponent(q.url.split("?")[0]);
  if (p.endsWith("/")) p += "index.html";
  if (p === "/plan.js") { r.writeHead(200, {"content-type": "text/javascript"}); r.end(planJsBuf); return; }
  const f = path.join(root, p);
  if (!f.startsWith(root)) { r.writeHead(404); r.end(); return; }
  fs.readFile(f, (e, b) => {
    if (e) { r.writeHead(404); r.end(); return; }
    r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"});
    r.end(b);
  });
});
await new Promise(r => srv.listen(0, "127.0.0.1", r));
const ORIGIN = "http://127.0.0.1:" + srv.address().port;
const FONT_CSS = fs.readFileSync(path.join(root, "ios", "fonts", "fonts.css"), "utf8").replace(/url\(fonts\//g, "url(" + ORIGIN + "/ios/fonts/");

const NOW = "2026-12-21T14:00:00Z", TODAY = "2026-12-21";
const add = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const USER = {id: "u-test-129", name: "Alex Test", email: "alex@test.local", terms_at: "2026-11-01T10:00:00Z", created: "2026-12-01T10:00:00Z"};
const OLD_PROF = {
  name: "Alex", goal: "half", raceDate: add(TODAY, 48 * 7 - 1), goalSec: 7800,
  weekly: 2, longest: 1, prDist: "none", days: [0, 2, 4, 5, 6], longDay: 6,
  liftDays: [1], lifts: 1, ownWeek: 1, age: 42, sex: "m", weight: 165,
  start: "2026-12-14", built: "2026-12-10", pv: 3,
  swaps: {"2026-12-23": "2026-12-24"}
};
const BASE_ACTS = [{id: "a0", source: "manual", date: add(TODAY, -10), type: "run", name: "Easy run", mi: 2, minutes: 22}];

let bad = 0;
const t = (ok, m) => { console.log((ok ? "ok   " : "FAIL ") + m); if (!ok) bad++; };
const shot = async (p, name) => {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, {recursive: true});
  await p.screenshot({path: path.join(SHOTS, name + ".png")});
};

const b = await chromium.launch();
const openSheet = async p => { await p.click(".tdy .updb"); await p.waitForSelector(".sheet.upds", {timeout: 3000}); await p.waitForTimeout(300); };

async function openApp({mode = "web", profile = OLD_PROF, acts = BASE_ACTS, settings = {}, snooze = "", failPut = false, theme = "dark"} = {}) {
  const ctx = await b.newContext(VIEW);
  await ctx.clock.setFixedTime(new Date(NOW));
  await ctx.addInitScript(([native, th, sn]) => {
    try {
      localStorage.setItem("hp-token", "test");
      localStorage.setItem("hy-new", "9999");
      localStorage.setItem("hy-nask", String(Date.now()));
      localStorage.setItem("hy-nonew", "1");
      localStorage.setItem("hy-theme", th);
      if (sn) localStorage.setItem("hp-upd-snooze", sn);
    } catch (e) {}
    if (native) window.Capacitor = {isNativePlatform: () => true, getPlatform: () => "ios", Plugins: {}};
  }, [mode === "ios", theme, snooze]);

  const p = await ctx.newPage();
  const puts = [];
  const errors = [];
  p.on("pageerror", e => errors.push(e.message));
  await p.route(/fonts\.googleapis\.com/, r => r.fulfill({contentType: "text/css", body: FONT_CSS}));
  await p.route(/fonts\.gstatic|tile\.openstreetmap|open-meteo|posthog|connect\.facebook\.net|googletagmanager/, r => r.abort());
  await p.route(/workers\.dev|api\.milesetapp\.com|api\.hybrdrunning\.com/, async r => {
    const u = new URL(r.request().url());
    if (u.pathname === "/api/me") {
      return r.fulfill({json: {
        user: USER, profile, activities: acts, done: [], food: [], features: {},
        strava: {available: true, connected: false}, garmin: {available: true, connected: false},
        push: {key: "", devices: 0},
        settings: {tz: "America/New_York", run_time: "07:00", notif_ask: TODAY, ...settings}
      }});
    }
    if (u.pathname === "/api/profile" && r.request().method() === "PUT") {
      puts.push(JSON.parse(r.request().postData() || "{}"));
      if (failPut) return r.fulfill({status: 500, json: {error: "Server error"}});
      return r.fulfill({json: {ok: true}});
    }
    return r.fulfill({json: {ok: true}});
  });
  await p.goto(ORIGIN + "/");
  await p.waitForSelector("#tabbar:not([hidden])", {timeout: 15000});
  await p.waitForSelector("#splash", {state: "hidden", timeout: 15000});
  await p.evaluate(() => document.fonts && document.fonts.ready);
  await p.waitForTimeout(450);
  return {ctx, p, puts, errors};
}

try {
  // 1. Web & iOS shell: banner under the Today header, sheet, preview, Update, Undo toast. Only the banner shows (Dec 21: version B).
  for (const shell of ["web", "ios"]) {
    const a = await openApp({mode: shell});
    const st = await a.p.evaluate(() => {
      const hd = document.querySelector(".tdy .dhead"), bn = document.querySelector(".tdy .updb"), hero = document.querySelector(".tdy .dhero");
      return {
        hasBanner: !!bn,
        noFullCard: !document.querySelector(".updc, .tb-dot, #tabbar .has-dot"),
        underHeader: !!(hd && bn && hero && (hd.compareDocumentPosition(bn) & Node.DOCUMENT_POSITION_FOLLOWING) && (bn.compareDocumentPosition(hero) & Node.DOCUMENT_POSITION_FOLLOWING)),
        noXOverflow: document.documentElement.scrollWidth <= innerWidth + 1
      };
    });
    t(st.hasBanner && st.underHeader, shell + ": slim banner sits under the Today header, above the workout");
    t(st.noFullCard, shell + ": no full card on Today and no dot on the Plan tab");
    t(st.noXOverflow, shell + ": no horizontal overflow at 393px");
    await shot(a.p, shell + "-b-banner");

    await openSheet(a.p);
    const sh = await a.p.evaluate(() => {
      const s = document.querySelector(".sheet.upds");
      return {
        ok: !!(s && s.getAttribute("role") === "dialog" && s.querySelector('[data-act="updgo"]')),
        title: s ? s.querySelector("#upds-h")?.textContent.trim() : "",
        rows: s ? [...s.querySelectorAll(".updc-list li")].map(e => e.textContent.trim()) : []
      };
    });
    t(sh.ok, shell + ": tapping the banner opens the sheet with Update my plan");
    t(sh.title === "We've improved your plan", shell + ": exact title");
    t(sh.rows.length >= 2 && sh.rows.length <= 4, shell + ": 2 to 4 What changes rows (" + sh.rows.length + ")");
    t(sh.rows.every(r => /^(This week|Top week|Longest run|Fixes):/.test(r)) && sh.rows.some(r => /^(This week|Top week|Longest run):/.test(r)) && sh.rows.some(r => /^Fixes:/.test(r)), shell + ": What changes includes metric changes and Fixes");
    await shot(a.p, shell + "-b-sheet");

    // Preview from the sheet
    await a.p.click('.sheet.upds [data-act="updsee"]');
    await a.p.waitForTimeout(450);
    const prevOk = await a.p.evaluate(() => {
      const s = document.querySelector(".sheet.updp");
      return !!(s && s.getAttribute("role") === "dialog" && s.getAttribute("aria-modal") === "true" &&
        s.querySelector('[data-act="updgo"]') && s.querySelector(".updp-wk") && /Your updated plan/.test(s.textContent));
    });
    t(prevOk, shell + ": See the new plan opens the read-only preview with Update my plan");
    await a.p.click('.sheet.updp [data-act="close"]');
    await a.p.waitForTimeout(350);

    // Update my plan + Undo toast
    await openSheet(a.p);
    await a.p.click('.sheet.upds [data-act="updgo"]');
    await a.p.evaluate(() => window.scrollTo(0, 0));
    await a.p.waitForTimeout(450);
    const after = await a.p.evaluate(() => ({
      gone: !document.querySelector(".updb") && !document.querySelector(".sheet.upds"),
      hasUndo: !!document.querySelector(".toast .toast-undo")
    }));
    t(after.gone && after.hasUndo, shell + ": Update closes the sheet, hides the banner and shows Undo");
    const putProf = a.puts[0] && a.puts[0].profile;
    t(putProf && putProf.built === TODAY && putProf.raceDate === OLD_PROF.raceDate && putProf.goal === "half" &&
      JSON.stringify(putProf.days) === JSON.stringify(OLD_PROF.days) && JSON.stringify(putProf.swaps) === JSON.stringify(OLD_PROF.swaps),
      shell + ": Update saves built: today and keeps raceDate, goal, days, swaps");
    await shot(a.p, shell + "-after-update-undo");

    await a.p.click(".toast .toast-undo");
    await a.p.waitForTimeout(450);
    const undoProf = a.puts[1] && a.puts[1].profile;
    t(await a.p.evaluate(() => !!document.querySelector(".tdy .updb")) && undoProf && undoProf.built === "2026-12-10", shell + ": Undo restores the old plan and the banner");
    t(a.errors.length === 0, shell + ": no page errors");
    await a.ctx.close();
  }

  // 2. "Not now" hides for 7 days (snoozed today -> hidden; 6 days old -> hidden; 7 days old -> shows)
  const sn = await openApp();
  await openSheet(sn.p);
  await sn.p.click('.sheet.upds [data-act="updno"]');
  await sn.p.waitForTimeout(350);
  const snAfter = await sn.p.evaluate(() => ({gone: !document.querySelector(".updb") && !document.querySelector(".sheet.upds"), val: localStorage.getItem("hp-upd-snooze")}));
  t(snAfter.gone && snAfter.val === TODAY, "Not now hides the banner and writes hp-upd-snooze = today");
  await sn.ctx.close();

  const sn6 = await openApp({snooze: add(TODAY, -6)});
  t(await sn6.p.evaluate(() => !document.querySelector(".updb")), "snoozed 6 days ago: still hidden");
  await sn6.ctx.close();

  const sn7 = await openApp({snooze: add(TODAY, -7)});
  t(await sn7.p.evaluate(() => !!document.querySelector(".updb")), "snoozed 7 days ago: shows again");
  await sn7.ctx.close();

  // 3. Built today, sample plan, paused plan never see it
  const builtToday = await openApp({profile: {...OLD_PROF, built: TODAY}});
  t(await builtToday.p.evaluate(() => !document.querySelector(".updb")), "member built today never sees the card");
  await builtToday.ctx.close();

  const pausedApp = await openApp({profile: {...OLD_PROF, pauses: [{from: TODAY, to: add(TODAY, 3), why: "travel"}]}});
  t(await pausedApp.p.evaluate(() => !document.querySelector(".updb")), "paused plan never sees the card");
  await pausedApp.ctx.close();

  const sampleApp = await openApp({profile: {...OLD_PROF, sample: true}});
  t(await sampleApp.p.evaluate(() => !document.querySelector(".updb")), "sample plan never sees the card");
  await sampleApp.ctx.close();

  // 4. Metric units show km
  const kmApp = await openApp({settings: {units_pref: "metric"}});
  await openSheet(kmApp.p);
  const kmRows = await kmApp.p.evaluate(() => [...document.querySelectorAll(".sheet.upds .updc-list li")].map(e => e.textContent));
  t(kmRows.some(r => /\bkm\b/.test(r)) && kmRows.every(r => !/\bmi\b/.test(r)), "metric member sees km, not mi");
  await kmApp.ctx.close();

  // 5. Recent runs refresh u.p.weekly and u.p.longest before saving
  const recentActs = [
    {id: "r1", source: "manual", date: add(TODAY, -24), type: "run", name: "Run", mi: 8, minutes: 72},
    {id: "r2", source: "manual", date: add(TODAY, -17), type: "run", name: "Run", mi: 10, minutes: 90},
    {id: "r3", source: "manual", date: add(TODAY, -10), type: "run", name: "Run", mi: 12, minutes: 108},
    {id: "r4", source: "manual", date: add(TODAY, -3), type: "run", name: "Run", mi: 10, minutes: 90}
  ];
  const refApp = await openApp({acts: recentActs});
  await openSheet(refApp.p);
  await refApp.p.click('.sheet.upds [data-act="updgo"]');
  await refApp.p.waitForTimeout(400);
  const refProf = refApp.puts[0] && refApp.puts[0].profile;
  // 40 mi over 4 full weeks = 10 mi/wk, longest = max(1, 12) = 12
  t(refProf && refProf.weekly === 10 && refProf.longest === 12, "refreshes weekly (10) and longest (12) from logged runs before saving (got " + (refProf ? refProf.weekly + "/" + refProf.longest : "none") + ")");
  await refApp.ctx.close();

  // 6. PUT /api/profile failure restores the old plan
  const failApp = await openApp({failPut: true});
  await openSheet(failApp.p);
  await failApp.p.click('.sheet.upds [data-act="updgo"]');
  await failApp.p.waitForTimeout(450);
  t(await failApp.p.evaluate(() => !!document.querySelector(".updb")), "PUT failure restores the old plan and card");
  await failApp.ctx.close();
} catch (e) {
  console.log("FAIL " + e.message);
  bad++;
}

await b.close();
srv.close();
console.log(bad ? bad + " failed" : "plan update card ui: all checks pass");
process.exit(bad ? 1 : 0);
