// Apple Health screen (Dec 7, 2026 rebuild; Matthew: "connected in under 30 seconds with as few taps as possible").
// Settings > Devices and apps > Apple Health on a fake iPhone and a fake desktop with a made-up member (no live data).
// Checks both paths and their status lines:
//   Workouts: "Sync your Apple Watch runs through Strava": Connect Strava when it isn't, then the two picture steps,
//     "Check now" flips it to "Apple Health connected", and the connected state shows "Last synced" with Sync now.
//   Recovery: the current Shortcut's steps while the v2 link isn't published (key handed over by "Run it now", never shown),
//     and the v2 screen (served with a stand-in link): Add Shortcut, Connect opens the Shortcut with a one-time setup code,
//     the daily-automation card, Connected / "No sync in 2 days" with Fix it, and a problem the last run hit.
//   The Today nudge after 48 h with no recovery sync, the Devices card line, non-iPhone, light mode contrast.
// Run: node tests/apple_health.mjs   (serves this folder itself; SHOTS=<dir> also saves phone screenshots)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const T = {".html": "text/html", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const V2 = "https://www.icloud.com/shortcuts/0000000000000000000000000000test";
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); const v2 = p.startsWith("/v2/"); if (v2) p = p.slice(3);
  if (p === "/strava-stand-in"){ r.writeHead(200, {"content-type": "text/html"}); return r.end("<!doctype html><html><body>Strava OAuth stand-in</body></html>"); }
  if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; }
    // /v2/ serves the page with the Shortcut's link set to a stand-in; every other page as if no link were published yet (the old Shortcut's steps)
    if (p.endsWith("index.html")) b = Buffer.from(String(b).replace(/const SHORTCUT2_URL = "[^"]*"/, 'const SHORTCUT2_URL = "' + (v2 ? V2 : "") + '"'));
    r.writeHead(200, {"content-type": T[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(8199);
let bad = 0; const t = (ok, name, extra) => { console.log((ok ? "ok   " : "FAIL ") + name + (ok || !extra ? "" : "\n     " + extra)); if (!ok) bad++; };
const day = n => { const d = new Date(Date.now() + n * 864e5); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const profile = {name: "Casey", goal: "half", start: day(-9), raceDate: day(70), weekly: 20, longest: 8, prDist: "10k", prSec: 2910, weight: 178, lifts: 2, liftExp: "Some", days: [0, 1, 2, 3, 4, 5, 6], longDay: 6};
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
const KEY = "hl_testKEY0123456789abcdef", CODE = "msc_" + "c".repeat(40), ago = h => new Date(Date.now() - h * 3600e3).toISOString();
const SHOTS = process.env.SHOTS; if (SHOTS) fs.mkdirSync(SHOTS, {recursive: true});
const b = await chromium.launch();
// st: {link, strava, appleSeenAfterCheck}; screen: which screen to open
async function open(o){
  const {iphone = true, theme, v2 = false, screen = "set-health"} = o;
  const ctx = await b.newContext({viewport: {width: 390, height: 844}, deviceScaleFactor: SHOTS ? 2 : 1, isMobile: true, hasTouch: true, ...(iphone ? {userAgent: IPHONE} : {})}), p = await ctx.newPage(), errs = [], calls = [], nav = [];
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => {});
  p.on("pageerror", e => errs.push(e.message));
  const st = {link: o.link || {on: false}, strava: {available: true, connected: false, ...(o.strava || {})}};
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => { const u = new URL(r.request().url()), m = r.request().method(); calls.push(m + " " + u.pathname);
    if (u.pathname === "/api/me") return r.fulfill({json: {user: {id: "u1", name: "Casey", email: "c@t.test", terms_at: "2026-11-01T00:00:00Z"}, profile, activities: [], done: o.trained ? [day(-2) + "-0"] : [], health: [], features: {}, ai: {on: true, asked: true, needs: false, available: true}, health_link: st.link, strava: st.strava, ...(o.wait ? {strava_wait: o.wait} : {}), garmin: {available: true, connected: false}}});
    if (u.pathname === "/api/import-key") return r.fulfill({json: m === "POST" ? {key: KEY} : {ok: true}});
    if (u.pathname === "/api/apple/setup") return r.fulfill({json: {code: CODE, minutes: 30}});
    if (u.pathname === "/api/apple/strava"){ if (o.seenOnCheck) st.strava = {...st.strava, apple_on: true, apple_seen: new Date().toISOString()}; return r.fulfill({json: {apple_on: true, apple_seen: st.strava.apple_seen || null, checked: 1}}); }
    if (u.pathname === "/api/strava/start") return r.fulfill({json: {url: "http://localhost:8199/strava-stand-in"}});
    return r.fulfill({json: {}}); });
  await ctx.addInitScript(th => { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-ftour", "1"); if (th) localStorage.setItem("hy-theme", th);
    // custom-scheme links (shortcuts://, strava://) are recorded instead of followed
    window.__nav = []; const A = HTMLAnchorElement.prototype.click; document.addEventListener("click", e => { const a = e.target.closest && e.target.closest("a[href]"); if (a && /^(shortcuts|strava):/.test(a.getAttribute("href"))){ window.__nav.push(a.getAttribute("href")); e.preventDefault(); } }, true); }, theme);
  p.on("request", r => { if (/^(shortcuts|strava):/.test(r.url())) nav.push(r.url()); });
  await p.goto("http://localhost:8199/" + (v2 ? "v2/" : "") + "index.html"); await p.waitForTimeout(1800);
  if (screen !== "today"){ await p.evaluate(s => { const x = document.createElement("button"); x.dataset.act = "go"; x.dataset.scr = s; document.querySelector(".view").appendChild(x); x.click(); }, screen); await p.waitForTimeout(400); }
  return {p, ctx, errs, calls, nav, st};
}
const txt = (p, sel) => p.evaluate(sel => { const e = document.querySelector(sel); return e ? e.innerText.replace(/\s+/g, " ").trim() : ""; }, sel);
const W = ".hpart:nth-of-type(1)", R = ".hpart:nth-of-type(2)";
// a location.href change to a custom scheme fails as a navigation; read it from the console-free side: patch before the click
const trapHref = p => p.evaluate(() => { window.__hrefs = []; window.__goScheme = u => window.__hrefs.push(u); });
const shot = async (p, name) => { if (SHOTS) await p.screenshot({path: path.join(SHOTS, name + ".png"), fullPage: true}); };

// 1. iPhone, nothing connected: both paths, plain words, one tap to start each
{ const {p, ctx, errs, calls} = await open({});
  t((await p.$$(".hpart")).length === 2, "one screen, two paths");
  t(/Sync your Apple Watch runs through Strava/.test(await txt(p, W)), "workouts path says what it is", await txt(p, W));
  t(/Not connected yet/.test(await txt(p, W + " .hstat")) && !!(await p.$(W + ' [data-act="stconnect"]')), "Strava not connected: one Connect Strava button");
  t(/Add sleep, HRV and resting heart rate/.test(await txt(p, R)) && /Optional/.test(await txt(p, R)), "recovery path is marked optional");
  t((await p.$$(R + " .hstep")).length === 3 && !!(await p.$(R + ' a[data-act="hkadd"][href*="icloud.com/shortcuts/65aecedd"]')), "while v2 isn't published, recovery shows the current, live Shortcut's steps");
  const page = await p.evaluate(() => document.querySelector(".view").innerText);
  t(!/token|JSON|URL|UUID|v2/i.test(page.replace(/Shortcut/g, "")), "no jargon on the screen", page.slice(0, 300));
  t(!page.includes(KEY) && !(await p.evaluate(() => document.documentElement.innerHTML.includes("hl_"))), "the key is never on the screen");
  await shot(p, "1-connect-screen");
  await p.click(W + ' [data-act="stconnect"]'); await p.waitForTimeout(500);
  t(calls.includes("POST /api/strava/start") && await p.evaluate(() => localStorage.getItem("hy-ah-back") !== null), "Connect Strava starts the existing Strava sign-in and remembers to come back here");
  t(!errs.length, "no page errors", errs.join("; ")); await ctx.close(); }

// 1b. Strava is full (Dec 6 waitlist): the workouts path shows the member's place in line, no dead Connect button
{ const {p, ctx, errs} = await open({wait: {position: 4, open: false}});
  t(/Strava is at capacity for now/.test(await txt(p, W + " .hstat")) && /waitlist . #4/.test(await txt(p, W)) && !(await p.$(W + ' [data-act="stconnect"]')), "Strava full: shows the waitlist place, no Connect button", await txt(p, W));
  t((await p.$$(R + " .hstep")).length === 3, "Strava full: recovery path still works");
  t(!errs.length, "no page errors", errs.join("; ")); await ctx.close(); }

// 2. Strava connected, no Apple Watch workout yet: two picture steps, Check now flips it to connected
{ const {p, ctx, errs, calls} = await open({strava: {connected: true, name: "Casey"}, seenOnCheck: true});
  const w = await txt(p, W);
  t(/Waiting for an Apple Watch workout/.test(w), "connected to Strava, waiting for an Apple Watch workout", w);
  t((await p.$$(W + " .hstep")).length === 2 && (await p.$$(W + " .hstep svg.hill")).length === 2, "two steps, each with a drawing");
  t(["Strava app", "Settings", "Applications, Services, and Devices", "Health"].every(x => w.includes(x)), "step 1 spells out where to tap in Strava", w);
  t(!(await p.$(W + ' [data-act="stconnect"]')), "no Connect Strava when it already is");
  await p.click(W + ' [data-act="ahwcheck"]'); await p.waitForTimeout(900);
  t(calls.includes("POST /api/apple/strava"), "Check now asks the server to look for an Apple Watch workout");
  const s = await txt(p, W + " .hstat"); t(/Apple Health connected/.test(s) && /Last synced just now/.test(s), "status flips to Apple Health connected", s);
  t(!errs.length, "no page errors", errs.join("; ")); await ctx.close(); }

// 3. Apple Watch workouts already coming in
{ const {p, ctx} = await open({strava: {connected: true, apple_on: true, apple_seen: ago(3)}, link: {on: true, last_used: ago(5)}});
  const s = await txt(p, W + " .hstat");
  t(/Apple Health connected/.test(s) && /Last synced 3 h ago/.test(s) && !!(await p.$(W + ' [data-act="ahwsync"]')), "connected: last synced 3 h ago, with Sync now", s);
  t(!(await p.$(W + " .hstep")), "connected: no steps left on the workouts path");
  await shot(p, "2-connected-status"); await ctx.close(); }

// 4. current Shortcut (recovery, v1): Run it now hands over the key; waiting flips to connected; stale hint
{ const {p, ctx, calls} = await open({});
  await trapHref(p);
  await p.click(R + ' [data-act="hsync"]'); await p.waitForTimeout(700);
  const url = (await p.evaluate(() => window.__hrefs || []))[0] || "";
  t(/^shortcuts:\/\/run-shortcut\?name=Hybrid%20Health&input=text&text=hl_/.test(url), "Run it now opens the Shortcut with the key as its input", url || "(navigation not captured)");
  t(calls.filter(c => c === "POST /api/import-key").length === 1, "the key is made once"); await ctx.close(); }
{ const {p, ctx, st} = await open({link: {on: true, last_used: null}});
  t(/Waiting for your first sync/.test(await txt(p, R + " .hstat")), "recovery: waiting for your first sync");
  st.link = {on: true, last_used: new Date().toISOString()};
  await p.click(R + ' [data-act="hlcheck"]'); await p.waitForTimeout(900);
  t(/Connected/.test(await txt(p, R + " .hstat")), "recovery flips to Connected by itself", await txt(p, R + " .hstat")); await ctx.close(); }
{ const {p, ctx} = await open({link: {on: true, last_used: ago(72)}});
  t(/Nothing since/.test(await txt(p, R + " .hstat")), "recovery, 3 days quiet: says to check the automation", await txt(p, R + " .hstat")); await ctx.close(); }

// 5. Shortcut v2 (served with a stand-in link): Add Shortcut, Connect with the setup code inside, the daily card
{ const {p, ctx, calls, errs} = await open({v2: true});
  const r = await txt(p, R);
  t(!!(await p.$(R + ' a[data-act="hkadd"][href="' + V2 + '"]')) && /Not added yet/.test(r), "v2: Add Shortcut is one button to the iCloud link");
  t(["Shortcuts app", "Automation", "+", "Alarm", "Is Stopped", "Run Immediately", "Apple Health to Mileset"].every(x => r.includes(x)), "v2: one picture card for the daily automation, with Run Immediately", r);
  t(!/Copy my key|Text action|paste/i.test(r), "v2: nothing to copy or paste");
  await trapHref(p);
  await p.click(R + ' [data-act="ahconnect"]'); await p.waitForTimeout(700);
  const url = (await p.evaluate(() => window.__hrefs || []))[0] || "";
  t(calls.includes("POST /api/apple/setup") && (url === "shortcuts://run-shortcut?name=Apple%20Health%20to%20Mileset&input=text&text=" + CODE), "Connect gets a one-time code and opens the Shortcut with it inside", url);
  await shot(p, "3-recovery-v2-setup");
  t(!errs.length, "no page errors", errs.join("; ")); await ctx.close(); }
{ const {p, ctx} = await open({v2: true, link: {on: true, v2: true, last_used: ago(2)}});
  const s = await txt(p, R + " .hstat");
  t(/Connected/.test(s) && /Last synced 2 h ago/.test(s) && !!(await p.$(R + ' [data-act="ahrun"]')), "v2 connected: last synced, with Sync now", s);
  await trapHref(p); await p.click(R + ' [data-act="ahrun"]'); await p.waitForTimeout(400);
  const url = (await p.evaluate(() => window.__hrefs || []))[0] || "";
  t(url === "shortcuts://run-shortcut?name=Apple%20Health%20to%20Mileset", "Sync now runs the Shortcut (its key lives in the Shortcut)", url); await ctx.close(); }
{ const {p, ctx} = await open({v2: true, link: {on: true, v2: true, last_used: ago(50)}});
  const s = await txt(p, R + " .hstat");
  t(/No sync in 2 days/.test(s) && !!(await p.$(R + ' [data-act="ahfix"]')), "v2, 50 h quiet: No sync in 2 days, with Fix it", s); await ctx.close(); }
{ const {p, ctx} = await open({v2: true, link: {on: true, v2: true, last_used: ago(1), err: "Nothing readable came in (2 sleep: date not readable)."}});
  const s = await txt(p, R + " .hstat");
  t(/Nothing readable came in/.test(s) && !!(await p.$(R + ' [data-act="ahfix"]')), "v2: the last run's problem is shown, with Fix it", s); await ctx.close(); }

// 6. Today: one nudge after 48 h with no recovery sync, gone for the day with Not now; none when recent.
{ const {p, ctx} = await open({link: {on: true, v2: true, last_used: ago(60)}, screen: "today", trained: true});
  t(/No sleep or HRV in 2 days/.test(await txt(p, "#d-ahnudge")), "Today nudges after 48 h without a recovery sync", await txt(p, "#d-ahnudge"));
  await p.click('#d-ahnudge [data-act="ahnudgeoff"]'); await p.waitForTimeout(300);
  t(!(await p.$("#d-ahnudge")), "Not now hides it for the day"); await ctx.close(); }
{ const {p, ctx} = await open({link: {on: true, last_used: ago(20)}, screen: "today", trained: true});
  t(!(await p.$("#d-ahnudge")), "no nudge when it synced recently"); await ctx.close(); }
{ const {p, ctx} = await open({screen: "today", trained: true});
  t(!(await p.$("#d-ahnudge")), "no nudge for a member who never set it up"); await ctx.close(); }
// 7. Today with the new Shortcut on an iPhone (Matthew, Dec 8): a Sync now row until today's sync is in; the 2-day reminder keeps Sync now
const lastNight = () => { const d = new Date(); d.setDate(d.getDate() - 1); d.setHours(20, 0, 0, 0); return d.toISOString(); };
{ const {p, ctx} = await open({v2: true, link: {on: true, v2: true, last_used: lastNight()}, screen: "today", trained: true});
  const s = await txt(p, "#d-ahnudge");
  t(/Sync last night/.test(s) && !!(await p.$('#d-ahnudge [data-act="ahrun"]')), "v2, nothing synced yet today: a Sync last night row on Today", s);
  if (SHOTS){ await p.evaluate(() => document.querySelector("#d-ahnudge").scrollIntoView({block: "center"})); await p.waitForTimeout(200); await p.screenshot({path: path.join(SHOTS, "today-sync-last-night.png")}); }
  await trapHref(p); await p.click('#d-ahnudge [data-act="ahrun"]'); await p.waitForTimeout(400);
  const url = (await p.evaluate(() => window.__hrefs || []))[0] || "";
  t(url === "shortcuts://run-shortcut?name=Apple%20Health%20to%20Mileset", "the Today row runs the Shortcut", url);
  await ctx.close(); }
{ const {p, ctx} = await open({v2: true, link: {on: true, v2: true, last_used: new Date().toISOString()}, screen: "today", trained: true});
  t(!(await p.$("#d-ahnudge")), "v2, synced this morning (the automation ran): nothing on Today"); await ctx.close(); }
{ const {p, ctx} = await open({v2: true, link: {on: true, v2: true, last_used: ago(60)}, screen: "today", trained: true});
  const s = await txt(p, "#d-ahnudge");
  t(/No sleep or HRV in 2 days/.test(s) && !!(await p.$('#d-ahnudge [data-act="ahrun"]')) && !!(await p.$('#d-ahnudge [data-scr="set-health"]')), "v2, 2 days quiet: the reminder, with Sync now and Fix it", s);
  if (SHOTS){ await p.evaluate(() => document.querySelector("#d-ahnudge").scrollIntoView({block: "center"})); await p.waitForTimeout(200); await p.screenshot({path: path.join(SHOTS, "today-2-days-quiet.png")}); }
  await p.click('#d-ahnudge [data-act="ahnudgeoff"]'); await p.waitForTimeout(300);
  t(!(await p.$("#d-ahnudge")), "Not now hides it for the day"); await ctx.close(); }
{ const {p, ctx} = await open({v2: true, iphone: false, link: {on: true, v2: true, last_used: lastNight()}, screen: "today", trained: true});
  t(!(await p.$("#d-ahnudge")), "not on an iPhone: no Sync row (the Shortcut lives on the phone)"); await ctx.close(); }

// 7. Devices and apps card: one line per path
{ const {p, ctx} = await open({strava: {connected: true, apple_seen: ago(3)}, link: {on: true, last_used: ago(5)}, screen: "set-watch"});
  t(/Last sync\s*3 h ago/.test(await p.evaluate(() => [...document.querySelectorAll(".icard")].map(x => x.innerText).find(x => /Apple Health/.test(x)) || "")), "Devices card shows the latest sync");
  await p.click('[data-act="dvopen"][data-id="apple-health"]'); await p.waitForSelector(".dvs"); const c = await txt(p, ".dvs");
  t(/Workouts synced 3 h ago/.test(c) && /Recovery synced 5 h ago/.test(c), "its sheet shows when each path last synced", c); await ctx.close(); }

// 8. not an iPhone: the Strava path still works, recovery says it needs an iPhone
{ const {p, ctx} = await open({iphone: false, v2: true});
  t(!!(await p.$(W + ' [data-act="stconnect"]')) && /Needs an iPhone/.test(await txt(p, R)), "non-iPhone: Strava path offered, recovery needs an iPhone", await txt(p, R)); await ctx.close(); }

// 9. light mode reads
{ const {p, ctx} = await open({strava: {connected: true}, theme: "light"});
  const bg = await p.evaluate(() => getComputedStyle(document.body).backgroundColor), ink = await p.evaluate(() => getComputedStyle(document.querySelector(".hstep h3")).color);
  const lum = c => { const m = c.match(/\d+(\.\d+)?/g).map(Number).slice(0, 3).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * m[0] + .7152 * m[1] + .0722 * m[2]; };
  const cr = (a, c) => (Math.max(lum(a), lum(c)) + .05) / (Math.min(lum(a), lum(c)) + .05);
  t(cr(bg, ink) >= 7, "light mode: step titles are dark on light", bg + " / " + ink); await ctx.close(); }

await b.close(); srv.close(); console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
