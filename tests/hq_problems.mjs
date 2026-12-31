// HQ > Members > Problems (Boss, Dec 22: "problem reported ... in the future those should go to the hq too"). A real local
// Worker with made-up reports: only the owner reads them, the smoke test's own report stays out, one is marked done after a
// question and only that one goes, and nothing about members is kept on the device. SHOTS=<folder> saves pictures.
// Run: cd api && node ../tests/hq_problems.mjs
import {spawn, execFileSync} from "node:child_process";
import {mkdtempSync, rmSync, writeFileSync, existsSync, readFileSync, statSync, mkdirSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import http from "node:http";
import crypto from "node:crypto";
import {createRequire} from "node:module";
import "../hq/srcname.js";
const {chromium} = createRequire(import.meta.url)("playwright");
let failed = 0; const ok = (c, m) => { console.log((c ? "ok " : "::error::") + m); if (!c) failed++; }, sleep = ms => new Promise(r => setTimeout(r, ms));
// ---------- the API and the page ----------
const PORT = 8805, API = "http://127.0.0.1:" + PORT, dir = mkdtempSync(join(tmpdir(), "hp-")), qdir = mkdtempSync(join(tmpdir(), "hpq-")); let qn = 0;
const wr = (...a) => execFileSync("npx", ["wrangler", ...a], {encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], env: {...process.env, CI: "1"}, maxBuffer: 64 * 1024 * 1024});
const sql = q => { const f = join(qdir, "q" + (++qn) + ".sql"); writeFileSync(f, q); const o = JSON.parse(wr("d1", "execute", "hybrid", "--local", "--persist-to", dir, "--json", "--file", f)); return (o[o.length - 1] || {}).results || []; };
wr("d1", "migrations", "apply", "hybrid", "--local", "--persist-to", dir);
const dev = spawn("npx", ["wrangler", "dev", "--port", String(PORT), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir, "--var", "OUTBOX_URL:http://127.0.0.1:1/none"], {stdio: process.env.HM_DEBUG ? "inherit" : "ignore", detached: true});
const root = fileURLToPath(new URL("../", import.meta.url)), TYPES = {html: "text/html", js: "text/javascript", css: "text/css", json: "application/json", woff2: "font/woff2"};
const srv = http.createServer((q, r) => { const f = join(root, new URL(q.url, "http://x").pathname.replace(/\/$/, "/index.html")); if (!f.startsWith(root) || !existsSync(f) || statSync(f).isDirectory()){ r.writeHead(404); return r.end(); }
  r.writeHead(200, {"Content-Type": TYPES[f.split(".").pop()] || "application/octet-stream"}); r.end(readFileSync(f)); });
await new Promise(k => srv.listen(0, "127.0.0.1", k)); const HQURL = "http://127.0.0.1:" + srv.address().port + "/hq/", KEY = crypto.randomBytes(32).toString("base64url");
const SHOTS = process.env.SHOTS; if (SHOTS) mkdirSync(SHOTS, {recursive: true});
let browser;
try {
  for (let i = 0; i < 60; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await sleep(1000); }
  const PW = "Members-page-123!", J = {"Content-Type": "application/json", Origin: "http://localhost:8000"};
  const up = async (email, name) => (await (await fetch(API + "/api/signup", {method: "POST", headers: J, body: JSON.stringify({email, password: PW, name, agree: true})})).json()).token;
  const ownTok = await up("owner@hq.test", "Owner"); await up("plain@hq.test", "Riley Stone");
  await fetch(API + "/api/me", {headers: {Authorization: "Bearer " + ownTok}});
  const memTok = await up("jordan.vale@people.test", "Jordan Vale");
  const rep = (text, tok, ua, x = {}) => fetch(API + "/api/report", {method: "POST", headers: {...J, "User-Agent": ua, ...(tok ? {Authorization: "Bearer " + tok} : {})}, body: JSON.stringify({text, screen: "food", version: "394", ...x})});
  await rep("Nightly test report. Please ignore.", null, "curl");
  await rep("The food photo button does nothing when I tap it. I tried twice.", memTok, "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0)"); await sleep(30);
  await rep("<img src=x onerror=alert(1)> my long run moved to the wrong day", null, "Mozilla/5.0 (Linux; Android 15)", {screen: "plan"});
  const get = tok => fetch(API + "/api/admin/reports", {headers: tok ? {Authorization: "Bearer " + tok} : {}});
  ok((await get()).status === 401 && (await get(memTok)).status === 403, "signed out and other members can't read the reports");
  const j = await (await get(ownTok)).json(); ok(j.reports.length === 2 && j.reports[1].name === "Jordan Vale" && !JSON.stringify(j).includes("Nightly test"), "the owner gets both member reports, not the test's own");
  const src = readFileSync(join(root, "api/worker.js"), "utf8"), app = readFileSync(join(root, "index.html"), "utf8"), push = src.match(/(?:problem reported|reportAlert\()[^\n]*url: "\.\/#go=([a-z-]+)"/i);
  ok(push && new RegExp('const ASK_SCREENS = \\[[^\\]]*"' + push[1] + '"').test(app), "the notification opens a screen the app accepts (" + (push && push[1]) + ")");

  browser = await chromium.launch();
  const mk = async (opt, tok) => { const ctx = await browser.newContext(opt), page = await ctx.newPage(), bad = [], sent = []; page.setDefaultTimeout(9000);
    page.on("pageerror", e => bad.push(String(e)));
    await ctx.route(/^https:\/\//, async r => { const q = r.request(), u = new URL(q.url());
      if (!/workers\.dev$/.test(u.hostname) || /\/api\/hq/.test(u.pathname)) return r.fulfill({status: 404, headers: {"access-control-allow-origin": "*"}, body: ""});
      if (q.method() === "OPTIONS") return r.fulfill({status: 204, headers: {"access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*"}});
      if (q.method() !== "GET") sent.push(q.method() + " " + u.pathname);
      const a = await fetch(API + u.pathname + u.search, {method: q.method(), headers: {...J, ...(q.headers().authorization ? {Authorization: q.headers().authorization} : {})}, body: q.postData() || undefined});
      return r.fulfill({status: a.status, contentType: "application/json", headers: {"access-control-allow-origin": "*"}, body: await a.text()}); });
    if (tok) await ctx.addInitScript(t => localStorage.setItem("hp-token", t), tok);
    return {ctx, page, bad, sent}; };
  const PHONE = {viewport: {width: 390, height: 844}, deviceScaleFactor: 2, isMobile: true, hasTouch: true}, DESK = {viewport: {width: 1440, height: 900}, deviceScaleFactor: 2};
  const fits = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1 && ![...document.querySelectorAll("#problems *")].some(e => { const r = e.getBoundingClientRect(); return r.width && (r.right > innerWidth + 1 || parseFloat(getComputedStyle(e).fontSize) < 12); }));
  const shot = (page, n) => SHOTS && page.screenshot({path: join(SHOTS, n + ".png")});
  const go = async (page, key) => { await page.goto(HQURL + (key ? "#k=" + KEY : "")); await page.click('#tabs [data-tab="members"]'); await page.click('#subtabBar [data-subtab="problems"]'); };
  { const {ctx, page} = await mk(PHONE, ownTok); await go(page, false); await sleep(300); ok(!/food photo/.test(await page.innerText("#t-members")), "without the HQ key no report shows"); await ctx.close(); }
  { const {ctx, page} = await mk(PHONE); await go(page, true); await page.waitForSelector("#mb-login"); await page.fill("#ap-mb-email", "owner@hq.test"); await page.fill("#ap-mb-pw", PW); await page.click("#mb-login button");
    await page.waitForSelector(".pr-l li"); ok(true, "signing in on Problems opens the list right there"); await ctx.close(); }
  for (const [n, opt] of [["desktop", DESK], ["phone", PHONE]]){
    const {ctx, page, bad, sent} = await mk(opt, ownTok); await go(page, true); await page.waitForSelector(".pr-l li"); const txt = await page.innerText("#problems");
    ok(/2 problems reported/.test(txt) && /Jordan Vale/.test(txt) && /Food screen · iPhone · App version 394/.test(txt) && /Someone not signed in/.test(txt) && /<img src=x/.test(txt), n + ": who, what, which screen and phone, with a report's own text shown as plain text");
    ok(await fits(page), n + ": nothing overflows, no text under 12px"); await shot(page, n + "-1-problems");
    await page.click(".pr-l li:last-child [data-pr-ask]"); await page.waitForSelector("[data-pr-yes]"); ok(!sent.length && await page.locator("[data-pr-yes]").count() === 1, n + ": Mark done asks first and sends nothing"); await shot(page, n + "-2-mark-done");
    await page.click("[data-pr-no]"); await page.waitForFunction(() => !document.querySelector("[data-pr-yes]")); ok(!sent.length, n + ": Cancel changes nothing");
    if (n === "phone"){ await page.click(".pr-l li:last-child [data-pr-ask]"); await page.click("[data-pr-yes]"); await page.waitForFunction(() => document.querySelectorAll(".pr-l li").length === 1);
      const left = sql("SELECT text FROM reports ORDER BY created").map(r => r.text); ok(sent.length === 1 && left.length === 2 && !left.some(x => /food photo/.test(x)), "phone: only the one marked done is gone");
      await page.click("[data-pr-ask]"); await page.click("[data-pr-yes]"); await page.waitForSelector("#problems .h0"); ok(/No problems waiting/.test(await page.innerText("#problems")), "phone: an empty list says so"); }
    ok(!(await page.evaluate(() => JSON.stringify(localStorage) + JSON.stringify(sessionStorage))).includes("people.test"), n + ": no member's email is stored on the device"); ok(!bad.length, n + ": no page errors " + bad.join(" | ")); await ctx.close(); }
} catch(e){ ok(false, "crashed: " + (e && e.stack || e)); }
finally { if (browser) await browser.close(); srv.close(); try { process.kill(-dev.pid); } catch(e){} for (const d of [dir, qdir]) try { rmSync(d, {recursive: true, force: true}); } catch(e){} }
console.log(failed ? failed + " failed" : "all passed"); process.exit(failed ? 1 : 0);
