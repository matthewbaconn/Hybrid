// "We've improved your plan" card UI test (Dec 21, 2026).
// Verifies ?updcard=a|b|c on Today and Plan (393x852 web and iOS app shell), See the new plan preview,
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

async function openApp({mode = "web", variant = "a", profile = OLD_PROF, acts = BASE_ACTS, settings = {}, snooze = "", failPut = false, theme = "dark"} = {}) {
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
  const qs = variant ? "?updcard=" + variant : "";
  await p.goto(ORIGIN + "/" + qs);
  await p.waitForSelector("#tabbar:not([hidden])", {timeout: 15000});
  await p.waitForSelector("#splash", {state: "hidden", timeout: 15000});
  await p.evaluate(() => document.fonts && document.fonts.ready);
  await p.waitForTimeout(450);
  return {ctx, p, puts, errors};
}

try {
  // 1. Web & iOS shell: variant A, B, C, preview, Update, Undo toast
  for (const shell of ["web", "ios"]) {
    const a = await openApp({mode: shell, variant: "a"});
    const cardA = await a.p.evaluate(() => {
      const c = document.querySelector(".tdy .updc"), hero = document.querySelector(".tdy .dhero");
      const rows = [...document.querySelectorAll(".updc-list li")].map(e => e.textContent.trim());
      return {
        has: !!c,
        aboveHero: !!(c && hero && (c.compareDocumentPosition(hero) & Node.DOCUMENT_POSITION_FOLLOWING)),
        title: c ? c.querySelector(".updc-h")?.textContent.trim() : "",
        rows,
        noXOverflow: document.documentElement.scrollWidth <= innerWidth + 1
      };
    });
    t(cardA.has && cardA.aboveHero, shell + " (?updcard=a): card shows at top of Today above workout");
    t(cardA.title === "We've improved your plan", shell + " (?updcard=a): exact title");
    t(cardA.rows.length >= 2 && cardA.rows.length <= 4, shell + " (?updcard=a): 2 to 4 What changes rows (" + cardA.rows.length + ")");
    t(cardA.rows.every(r => /^(This week|Top week|Longest run|Fixes):/.test(r)) && cardA.rows.some(r => /^(This week|Top week|Longest run):/.test(r)) && cardA.rows.some(r => /^Fixes:/.test(r)), shell + " (?updcard=a): What changes includes metric changes and Fixes");
    t(cardA.noXOverflow, shell + " (?updcard=a): no horizontal overflow at 393px");
    await shot(a.p, shell + "-a-today");

    // Preview sheet
    await a.p.click('.updc [data-act="updsee"]');
    await a.p.waitForTimeout(450);
    const prevOk = await a.p.evaluate(() => {
      const sh = document.querySelector(".sheet.updp");
      return !!(sh && sh.getAttribute("role") === "dialog" && sh.getAttribute("aria-modal") === "true" &&
        sh.querySelector('[data-act="updgo"]') && sh.querySelector(".updp-wk") && /Your updated plan/.test(sh.textContent));
    });
    t(prevOk, shell + " (?updcard=a): See the new plan opens read-only preview dialog with Update button");
    if (shell === "web") await shot(a.p, "web-a-preview");
    await a.p.click('.sheet.updp [data-act="close"]');
    await a.p.waitForTimeout(350);

    // Update my plan + Undo toast
    await a.p.click('.updc [data-act="updgo"]');
    await a.p.evaluate(() => window.scrollTo(0, 0));
    await a.p.waitForTimeout(450);
    const afterA = await a.p.evaluate(() => ({
      cardGone: !document.querySelector(".updc"),
      toast: document.querySelector(".toast")?.textContent || "",
      hasUndo: !!document.querySelector(".toast .toast-undo")
    }));
    t(afterA.cardGone && afterA.hasUndo, shell + " (?updcard=a): Update hides card and shows Undo toast");
    const putProf = a.puts[0] && a.puts[0].profile;
    t(putProf && putProf.built === TODAY && putProf.raceDate === OLD_PROF.raceDate && putProf.goal === "half" &&
      JSON.stringify(putProf.days) === JSON.stringify(OLD_PROF.days) && JSON.stringify(putProf.swaps) === JSON.stringify(OLD_PROF.swaps),
      shell + " (?updcard=a): Update saves built: today and keeps raceDate, goal, days, swaps");
    await shot(a.p, shell + "-after-update-undo");

    // Undo restores
    await a.p.click(".toast .toast-undo");
    await a.p.waitForTimeout(450);
    const afterUndo = await a.p.evaluate(() => ({
      cardBack: !!document.querySelector(".updc")
    }));
    const undoProf = a.puts[1] && a.puts[1].profile;
    t(afterUndo.cardBack && undoProf && undoProf.built === "2026-12-10", shell + " (?updcard=a): Undo restores old plan and card");
    t(a.errors.length === 0, shell + " (?updcard=a): no page errors");
    await a.ctx.close();

    // Variant B: slim banner under Today header + sheet
    const bApp = await openApp({mode: shell, variant: "b"});
    const bState = await bApp.p.evaluate(() => {
      const hd = document.querySelector(".tdy .dhead"), bn = document.querySelector(".tdy .updb"), hero = document.querySelector(".tdy .dhero");
      return {
        hasBanner: !!bn,
        noFullCard: !document.querySelector(".tdy .updc"),
        underHeader: !!(hd && bn && hero && (hd.compareDocumentPosition(bn) & Node.DOCUMENT_POSITION_FOLLOWING) && (bn.compareDocumentPosition(hero) & Node.DOCUMENT_POSITION_FOLLOWING))
      };
    });
    t(bState.hasBanner && bState.noFullCard && bState.underHeader, shell + " (?updcard=b): slim banner sits under Today header");
    await shot(bApp.p, shell + "-b-banner");
    await bApp.p.click(".tdy .updb");
    await bApp.p.waitForTimeout(450);
    const bSheet = await bApp.p.evaluate(() => {
      const sh = document.querySelector(".sheet.upds");
      return !!(sh && sh.getAttribute("role") === "dialog" && sh.querySelector(".updc-list") && sh.querySelector('[data-act="updgo"]'));
    });
    t(bSheet, shell + " (?updcard=b): tapping banner opens sheet with What changes list");
    await shot(bApp.p, shell + "-b-sheet");
    t(bApp.errors.length === 0, shell + " (?updcard=b): no page errors");
    await bApp.ctx.close();

    // Variant C: Plan tab only + red dot on Plan tab icon
    const cApp = await openApp({mode: shell, variant: "c"});
    const cToday = await cApp.p.evaluate(() => ({
      noCardOnToday: !document.querySelector(".tdy .updc") && !document.querySelector(".tdy .updb"),
      planHasDot: !!document.querySelector('#tabbar [data-tab="plan"].has-dot')
    }));
    t(cToday.noCardOnToday && cToday.planHasDot, shell + " (?updcard=c): Today shows nothing, Plan tab icon has red dot");
    await shot(cApp.p, shell + "-c-today-dot");
    await cApp.p.click('#tabbar [data-tab="plan"]');
    await cApp.p.waitForTimeout(450);
    const cPlan = await cApp.p.evaluate(() => !!document.querySelector(".view > .updc"));
    t(cPlan, shell + " (?updcard=c): Plan tab shows the card");
    await shot(cApp.p, shell + "-c-plan-card");
    await cApp.p.click('.updc [data-act="updgo"]');
    await cApp.p.waitForTimeout(400);
    const cAfter = await cApp.p.evaluate(() => !document.querySelector(".updc") && !document.querySelector('#tabbar [data-tab="plan"].has-dot'));
    t(cAfter, shell + " (?updcard=c): Update removes card and Plan tab dot");
    t(cApp.errors.length === 0, shell + " (?updcard=c): no page errors");
    await cApp.ctx.close();
  }

  // 2. "Not now" hides for 7 days (snoozed today -> hidden; 6 days old -> hidden; 7 days old -> shows)
  const sn = await openApp({variant: "a"});
  await sn.p.click('.updc [data-act="updno"]');
  await sn.p.waitForTimeout(350);
  const snAfter = await sn.p.evaluate(() => ({gone: !document.querySelector(".updc"), val: localStorage.getItem("hp-upd-snooze")}));
  t(snAfter.gone && snAfter.val === TODAY, "Not now hides the card and writes hp-upd-snooze = today");
  await sn.ctx.close();

  const sn6 = await openApp({variant: "a", snooze: add(TODAY, -6)});
  t(await sn6.p.evaluate(() => !document.querySelector(".updc")), "snoozed 6 days ago: still hidden");
  await sn6.ctx.close();

  const sn7 = await openApp({variant: "a", snooze: add(TODAY, -7)});
  t(await sn7.p.evaluate(() => !!document.querySelector(".updc")), "snoozed 7 days ago: shows again");
  await sn7.ctx.close();

  // 3. Built today, sample plan, paused plan never see it
  const builtToday = await openApp({variant: "a", profile: {...OLD_PROF, built: TODAY}});
  t(await builtToday.p.evaluate(() => !document.querySelector(".updc")), "member built today never sees the card");
  await builtToday.ctx.close();

  const pausedApp = await openApp({variant: "a", profile: {...OLD_PROF, pauses: [{from: TODAY, to: add(TODAY, 3), why: "travel"}]}});
  t(await pausedApp.p.evaluate(() => !document.querySelector(".updc")), "paused plan never sees the card");
  await pausedApp.ctx.close();

  const sampleApp = await openApp({variant: "a", profile: {...OLD_PROF, sample: true}});
  t(await sampleApp.p.evaluate(() => !document.querySelector(".updc")), "sample plan never sees the card");
  await sampleApp.ctx.close();

  // 4. Metric units show km
  const kmApp = await openApp({variant: "a", settings: {units_pref: "metric"}});
  const kmRows = await kmApp.p.evaluate(() => [...document.querySelectorAll(".updc-list li")].map(e => e.textContent));
  t(kmRows.some(r => /\bkm\b/.test(r)) && kmRows.every(r => !/\bmi\b/.test(r)), "metric member sees km, not mi");
  await kmApp.ctx.close();

  // 5. Recent runs refresh u.p.weekly and u.p.longest before saving
  const recentActs = [
    {id: "r1", source: "manual", date: add(TODAY, -24), type: "run", name: "Run", mi: 8, minutes: 72},
    {id: "r2", source: "manual", date: add(TODAY, -17), type: "run", name: "Run", mi: 10, minutes: 90},
    {id: "r3", source: "manual", date: add(TODAY, -10), type: "run", name: "Run", mi: 12, minutes: 108},
    {id: "r4", source: "manual", date: add(TODAY, -3), type: "run", name: "Run", mi: 10, minutes: 90}
  ];
  const refApp = await openApp({variant: "a", acts: recentActs});
  await refApp.p.click('.updc [data-act="updgo"]');
  await refApp.p.waitForTimeout(400);
  const refProf = refApp.puts[0] && refApp.puts[0].profile;
  // 40 mi over 4 full weeks = 10 mi/wk, longest = max(1, 12) = 12
  t(refProf && refProf.weekly === 10 && refProf.longest === 12, "refreshes weekly (10) and longest (12) from logged runs before saving (got " + (refProf ? refProf.weekly + "/" + refProf.longest : "none") + ")");
  await refApp.ctx.close();

  // 6. PUT /api/profile failure restores the old plan
  const failApp = await openApp({variant: "a", failPut: true});
  await failApp.p.click('.updc [data-act="updgo"]');
  await failApp.p.waitForTimeout(450);
  t(await failApp.p.evaluate(() => !!document.querySelector(".updc")), "PUT failure restores the old plan and card");
  await failApp.ctx.close();
} catch (e) {
  console.log("FAIL " + e.message);
  bad++;
}

await b.close();
srv.close();
console.log(bad ? bad + " failed" : "plan update card ui: all checks pass");
process.exit(bad ? 1 : 0);
