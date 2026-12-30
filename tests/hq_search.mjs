// HQ "Search on Google" (hq/search.js on the Growth tab): node tests/hq_search.mjs   (no network; SHOTS=dir saves screenshots)
// Fakes /api/hq-state with a sealed office that carries Vesper's `srch` block (status/search-rank.json, built by the daily
// search worker), then checks on a phone and a desktop: one card per site with its Google page in plain words, visits from
// HQ's own counter, what people searched, the worker's title idea as a before/after Google result, a site that Search
// Console can't read says so (no fake zeros), no raw dates or underscores, no sideways scroll and no console errors.
// Everything below is a TEST-ONLY fixture, encrypted with a throwaway key; it is never published.
import { chromium } from "playwright";
import { fileURLToPath } from "node:url";
import http from "node:http";
import fs from "node:fs";
import crypto from "node:crypto";
import { SRCH } from "./hq_search_fixture.mjs";
const here = p => fileURLToPath(new URL(p, import.meta.url)), SHOTS = process.env.SHOTS || "";
if (SHOTS) fs.mkdirSync(SHOTS, {recursive: true});
const errs = [], ok = [], check = (c, what) => { (c ? ok : errs).push(what); if (!c) console.log("FAIL " + what); };
const KEYB = crypto.randomBytes(32), KEY = KEYB.toString("base64url"), BOX = crypto.createHash("sha256").update("mileset-hq-box-v1:" + KEY).digest("hex");
const seal = (obj, aad) => { const iv = crypto.randomBytes(12), c = crypto.createCipheriv("aes-256-gcm", KEYB, iv); c.setAAD(Buffer.from(aad));
  const ct = Buffer.concat([c.update(JSON.stringify(obj)), c.final(), c.getAuthTag()]); return {iv: iv.toString("base64url"), ct: ct.toString("base64url")}; };
const iso = m => new Date(Date.now() - m * 60000).toISOString().slice(0, 19) + "Z", day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const PRIV = {v: 1, t: iso(1), d: [{id: "search", s: "i", last: iso(60), next: iso(-1380), runs: 1}], f: [], a: [], money: {today: 0, today_cap: 5, month: 0, month_cap: 17}, inc: {rows: []}, x: {},
  srch: SRCH, hq2: {mode: "normal", holds: [], approved: [], dev: {}, social: {}, brief: {lines: []}}};
const PUB = {v: 1, t: iso(1), ok: true, r: [["search", "i", iso(60), iso(-1380), 1]], tl: []};

async function run(name, ctxOpt, withData){
  const browser = await chromium.launch(process.env.CHROME ? {executablePath: process.env.CHROME} : {}), ctx = await browser.newContext(ctxOpt), page = await ctx.newPage(), cErr = [];
  const priv = withData ? PRIV : {...PRIV, srch: undefined};
  const state = () => ({v: 2, now: new Date().toISOString(), founding: {max: 100, claimed: 18, left: 82, ends: null}, members: {total: 18, active_d7: 7},
    activation: {signed_up: 18, first_workout: 9, with_plan: 15, rate: 50, within_72h: {eligible: 7, trained: 1}}, retention: {eligible: 10, week1: 6, week2: 3},
    stalled_72h: {total: 7, with_plan: 5, app_emailed: 6}, signups: {d1: 1, d7: 3, last_at: iso(300)}, sources: {},
    visits: {site_7d: 41, app_7d: 12, days: Array.from({length: 14}, (_, i) => [day(i - 13), 3 + (i % 4), 1])}, history: [],
    server: {cron_last_ok: iso(30), events_24h: []},
    vesper: {relay_last_seen: iso(1), office_at: iso(1), state: {id: 8, at: iso(1), ...seal(priv, "mileset-hq-v1")}},
    github: {ok: true, pulls: [], runs: []}, not_connected: []});
  page.on("console", m => { if (m.type() === "error" && !/favicon|404|ERR_FAILED/.test(m.text())) cErr.push(m.text()); }); page.on("pageerror", e => cErr.push(String(e)));
  const json = (route, obj, status = 200) => route.fulfill({status, contentType: "application/json", headers: {"access-control-allow-origin": "*"}, body: JSON.stringify(obj)});
  await ctx.route(/^https:\/\//, async route => { const q = route.request(), u = q.url();
    if (/\/api\/hq-state\?box=/.test(u)) return new URL(u).searchParams.get("box") === BOX ? json(route, state()) : json(route, {error: "No HQ here."}, 404);
    if (/hq-data\/hq\.json|contents\/hq\.json/.test(u)) return json(route, PUB);
    if (/hq-full\.json/.test(u)) return json(route, {v: 1, ...seal(priv, "mileset-hq-v1")});
    if (/\/pulls\?/.test(u)) return json(route, []);
    if (/check-runs/.test(u)) return json(route, {check_runs: []});
    if (/actions\/runs/.test(u)) return json(route, {workflow_runs: []});
    if (/\/api\/founding/.test(u)) return json(route, {left: 82, max: 100, members: 18});
    if (/\/api\/me$/.test(u)) return json(route, {error: "no"}, 401);
    if (/\/api\/hq\/tel\//.test(u)) return json(route, {tel: null, now: new Date().toISOString()});
    if (/\/api\/hq\/box\//.test(u)){
      if (q.method() === "OPTIONS") return route.fulfill({status: 204, headers: {"access-control-allow-origin": "*", "access-control-allow-headers": "content-type"}});
      if (q.method() === "POST") return json(route, {id: 1}, 201);
      return json(route, {rows: []}); }
    return route.fulfill({status: 404, body: ""}); });
  const BASE = (await serve()) + "/hq/", T = w => name + ": " + w, txt = s => page.innerText(s).catch(() => "");
  const shot = n => SHOTS ? page.locator("#search").screenshot({path: `${SHOTS}/${name}-${n}.png`}).catch(() => null) : null;

  await page.goto(BASE); await page.waitForSelector("#tabs [data-tab=growth]");
  await page.click("#tabs [data-tab=growth]"); await page.click("#subtabBar [data-subtab=search]"); await page.waitForTimeout(200);
  const lockedTxt = await txt("main");
  check(!/hyrox calculator|Station Splits/.test(lockedTxt), T("locked: no search terms or ideas without the key"));

  await page.goto(BASE + "#k=" + KEY); await page.reload();
  await page.waitForSelector("#tabs [data-tab=growth]"); await page.click("#tabs [data-tab=growth]"); await page.click("#subtabBar [data-subtab=search]");
  await page.waitForFunction(w => { const s = document.querySelector("#search"); return s && (w ? /Page 6/.test(s.innerText) : /first run/.test(s.innerText)); }, withData, {timeout: 9000}).catch(() => {});
  const s = await txt("#search");
  if (!withData){
    check(/Search on Google/.test(s) && /Waiting for the search worker's first run/.test(s), T("before the first run the section says it's waiting, not zeros"));
    check(!cErr.length, T("no console errors" + (cErr.length ? ": " + cErr.slice(0, 3).join(" | ") : "")));
    await browser.close(); return; }
  check(await page.locator("#search .srch-site").count() === 4, T("one card for each of the 4 sites"));
  check(/milesetapp\.com/.test(s) && /Page 6/.test(s) && /about result #51/.test(s), T("milesetapp.com shows Google page 6, about result #51"));
  check(/hybrdrunning\.com/.test(s) && /Page 4/.test(s) && /sends people to the same page on milesetapp\.com/.test(s), T("the old site shows page 4 and that Google is moving it over"));
  check(/app\.hybrdrunning\.com/.test(s) && /Not tracked/.test(s) && /Not in Google Search Console yet/.test(s), T("a site Search Console can't read says so instead of showing zeros"));
  check(/Not showing yet/.test(s), T("a tracked site with no Google showings says not showing yet"));
  const m = await txt("#search .srch-site:first-of-type");
  check(/86/.test(m) && /\b2\b/.test(m) && /41/.test(m), T("website card: shown on Google 86, clicks 2, and 41 visits this week from HQ's own counter"));
  check(/hyrox calculator/.test(m), T("what people searched is open on the website card"));
  check(await page.locator("#search .srch-site:first-of-type svg rect").count() > 0, T("daily chart drawn"));
  check(/HYROX Calculator: Race Time, Run Pace and Station Splits/.test(s) && await page.locator("#search .srch-g").count() >= 2, T("the worker's title idea shows as a before and after Google result"));
  check(/What it tried/.test(s) && /better/i.test(s), T("experiments show their verdict"));
  const bad = s.match(/\b\w+_\w+\b|\b\d{4}-\d\d-\d\d\b/g);
  check(!bad, T("no underscores or raw dates" + (bad ? " (" + bad.slice(0, 4).join(", ") + ")" : "")));
  check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), T("no sideways scroll"));
  await shot("search");
  await page.locator("#search .srch-site:first-of-type details summary").first().click(); await page.waitForTimeout(100);
  const closed = await page.evaluate(() => !document.querySelector("#search details[data-q]").open);
  await page.click("#tabs [data-tab=overview]"); await page.waitForTimeout(150); await page.click("#tabs [data-tab=growth]"); await page.click("#subtabBar [data-subtab=search]"); await page.waitForTimeout(150);
  check(closed && await page.evaluate(() => !document.querySelector("#search details[data-q]").open), T("a list he closed stays closed when the tab redraws"));
  check(!cErr.length, T("no console errors" + (cErr.length ? ": " + cErr.slice(0, 3).join(" | ") : "")));
  await browser.close();
}
let srvUrl = null;
function serve(){ if (srvUrl) return srvUrl;
  const TYPES = {html: "text/html", js: "text/javascript", json: "application/json", png: "image/png", webmanifest: "application/manifest+json"};
  const srv = http.createServer((q, r) => { const f = here("../") + decodeURIComponent(new URL(q.url, "http://x").pathname).replace(/^\/+/, "").replace(/\/$/, "/index.html");
    if (f.includes("..") || !fs.existsSync(f) || fs.statSync(f).isDirectory()){ r.writeHead(404); return r.end(); }
    r.writeHead(200, {"Content-Type": TYPES[f.split(".").pop()] || "application/octet-stream"}); fs.createReadStream(f).pipe(r); });
  return srvUrl = new Promise(k => srv.listen(0, "127.0.0.1", () => k(`http://127.0.0.1:${srv.address().port}`))); }

const PHONE = {viewport: {width: 390, height: 844}, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"};
await run("phone", PHONE, true);
await run("desktop", {viewport: {width: 1366, height: 900}, deviceScaleFactor: 1}, true);
await run("phone-empty", PHONE, false);
console.log(ok.length + " passed, " + errs.length + " failed");
if (errs.length){ console.log("FAILED:\n- " + errs.join("\n- ")); process.exit(1); }
console.log("HQ search OK: a card per site with its Google page, visits, searches, the worker's ideas, phone + desktop");
process.exit(0);
