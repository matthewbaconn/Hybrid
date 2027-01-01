// Gesture tour (Dec 9, Matthew: "I want the nightly worker ... to swipe all throughout it, make sure everything's running smooth
// like a official app and there's no lagging, glitching, or any kind of stutter for anything, this goes for swiping back,
// swiping down little boxes, anything like that"). Runs every night (e2e.yml, part of nightly.yml).
//
// A real finger (CDP touch events) on an iPhone-sized page with the CPU slowed 4x (roughly an older iPhone), in dark and light:
//   1. every tab: tap it, then flick the page down and back up
//   2. every screen (all of SCR_T in index.html): open it, flick it, then swipe back from the left edge
//   3. every pop-up card a tab's buttons open: tap the button, then pull the card down to close it
// In light mode every tab, screen and card is also checked for text or icons that fade into the background (looksOff); each one
// flagged fails the tour, is listed under looks_off in the report and gets a picture in <shots>/looks-off/.
// For each gesture: every frame is timed (requestAnimationFrame), and after it the page is checked for glitches: the swipe
// landed where it should, nothing is left moved, dimmed, doubled or stuck on screen, no sideways overflow, the page still
// scrolls, and no page errors.
// Stutter limits at 4x slower CPU: while a finger moves, p95 frame <= 50 ms and worst <= 120 ms; an open/close animation
// right after a tap, worst <= 250 ms (the tap's own render) and no more than 3 frames over 50 ms after that.
// A gesture over a limit is tried once more before it counts, so one hiccup on a shared CI machine is not a failure.
// Test member only; a local copy of the app (this checkout = what main serves); every API call answered by a stand-in.
// Usage: node tests/gesture_tour.mjs [--shots <dir>]   Writes gesture-report.json (or <dir>/gesture-report.json).
import fs from "node:fs"; import path from "node:path"; import http from "node:http"; import {fileURLToPath} from "node:url";
import {createRequire} from "node:module";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(ROOT, "package.json")); const {chromium} = require("playwright");
const SHOTS = (() => { const i = process.argv.indexOf("--shots"); return i > 0 ? process.argv[i + 1] : null; })();
const TYPES = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".json": "application/json", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html"; const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()){ r.writeHead(404); return r.end(); }
  r.writeHead(200, {"Content-Type": TYPES[path.extname(f)] || "application/octet-stream"}); fs.createReadStream(f).pipe(r); });
const PORT = 8351; await new Promise(ok => srv.listen(PORT, ok));

// every feature members have: the names open in api/wrangler.toml (Jan 1, 2027: the new bar, Today and pages)
const FEATURES = Object.fromEntries((/^BUILD13_OPEN = "([^"]*)"/m.exec(fs.readFileSync(path.join(ROOT, "api", "wrangler.toml"), "utf8")) || ["", ""])[1].split(",").filter(Boolean).map(k => [k, true]));
const day = n => { const d = new Date(Date.now() + n * 864e5); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const profile = {name: "Casey", goal: "half", start: day(-20), raceDate: day(70), weekly: 20, longest: 8, prDist: "10k", prSec: 2910, weight: 178, goalWeight: 172,
  lifts: 2, liftExp: "Some", days: [0, 1, 2, 3, 4, 5, 6], longDay: 6};
const activities = [...Array(12).keys()].map(i => ({id: "a" + i, source: "strava", date: day(-1 - i), type: i % 4 === 3 ? "lift" : "run", name: i % 4 === 3 ? "Lift" : "Easy run",
  mi: i % 4 === 3 ? 0 : 3 + (i % 3), minutes: 30 + i, avg_hr: 140 + i, start_local: day(-1 - i) + "T07:00:00"}));
const health = [...Array(14).keys()].map(i => ({date: day(-i), sleep_h: 6.5 + (i % 4) * .4, hrv: 50 + i, rhr: 52 - (i % 3), steps: 8000 + i * 100, source: "garmin"}));
const ME = {user: {id: "u1", name: "Casey", email: "c@t.test", terms_at: "2026-11-01T00:00:00Z"}, profile, activities, done: [day(-2) + "-0", day(-3) + "-0", day(-5) + "-0"], health,
  ai: {on: true, asked: true, needs: false, available: true}, strava: {available: true, connected: true}, garmin: {available: true, connected: true}, features: FEATURES, settings: {tips: ["today", "plan", "food", "training", "activities", "moved"]}};
// the app's screens and their titles, read from index.html (its code isn't reachable from the page)
const SCR = (() => { const h = fs.readFileSync(path.join(ROOT, "index.html"), "utf8"), i = h.indexOf("const SCR_T = {"); let d = 0, j = i + 14;
  for (; j < h.length; j++){ if (h[j] === "{") d++; if (h[j] === "}" && !--d) break; }
  return Object.fromEntries([...h.slice(i + 14, j + 1).matchAll(/(?:^|[{,\s])"?([a-z][a-z0-9-]*)"?:\s*"([^"]*)"/g)].map(m => [m[1], m[2]])); })();
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
// buttons the tour never taps: they leave the app, sign out, delete, disconnect, send or pay (all answered by stand-ins anyway)
const SKIP_ACT = /logout|signout|delete|^del|disc|hloff|reset|leave|remove|wipe|share|copy|scheme|strava|garmin|oura|whoop|wahoo|connect|link|pay|buy|send|email|export|csv|download|print|install|sync|import|cam|photo|scan|mic|voice|gps|play|record|^gotab$/i;

let fails = 0; const report = [], looks = [];
const T0 = Date.now(), el_ = () => process.env.GT_TIME ? " [" + Math.round((Date.now() - T0) / 1000) + "s]" : "";
const ok = (c, m, d) => { if (c) console.log("ok   " + m + el_()); else { fails++; console.log("FAIL " + m + (d !== undefined ? "  " + JSON.stringify(d).slice(0, 400) : "")); } };
const stats = fr => { const s = fr.slice().sort((a, b) => a - b); return {n: s.length, p95: Math.round(s[Math.floor(s.length * .95)] || 0), worst: Math.round(s[s.length - 1] || 0), over50: s.filter(x => x > 50).length}; };

const b = await chromium.launch();
// GT_QUICK=1: dark only, 3 screens (a fast local run). GT_JANK=1: the test of the test, every touch move stalls 140 ms and the tour must fail.
const QUICK = !!process.env.GT_QUICK;
for (const theme of QUICK ? ["dark"] : ["dark", "light"]){
  const T = theme === "dark" ? "Dark" : "Light";
  const ctx = await b.newContext({viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true, userAgent: IPHONE, deviceScaleFactor: 1});
  const p = await ctx.newPage(); const errs = []; p.on("pageerror", e => errs.push(String(e).slice(0, 200)));
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => { const u = new URL(r.request().url());
    if (u.pathname === "/api/me") return r.fulfill({json: ME});
    if (/\/api\/(food|meals|crews|invites|reports|notes|gear|lifts|weights|checkins|myw)/.test(u.pathname) && r.request().method() === "GET") return r.fulfill({json: {items: [], list: [], ok: true}});
    return r.fulfill({json: {ok: true}}); });
  await ctx.addInitScript(th => { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-nask", String(Date.now()));
    localStorage.setItem("hy-ftour", "1"); localStorage.setItem("hy-actpop", '["a0","a1","a2"]'); localStorage.setItem("hy-theme", th); }, theme);
  if (process.env.GT_JANK) await ctx.addInitScript(() => addEventListener("touchmove", () => { const t = performance.now(); while (performance.now() - t < 140); }, {capture: true, passive: true}));
  await p.goto(`http://localhost:${PORT}/index.html`); await p.waitForSelector("#tabbar:not([hidden])", {timeout: 20000}); await p.waitForTimeout(1200);
  const c = await ctx.newCDPSession(p);
  const sleep = ms => p.waitForTimeout(ms);
  const frOn = () => p.evaluate(() => { window.__fr = []; let last = performance.now(); window.__frOn = true; const tick = t => { window.__fr.push(t - last); last = t; if (window.__frOn) requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
  const frOff = () => p.evaluate(() => { window.__frOn = false; return (window.__fr || []).slice(1); });
  const touch = (type, x, y) => c.send("Input.dispatchTouchEvent", {type, touchPoints: type === "touchEnd" ? [] : [{x, y}]});
  // a raw finger tap at an element's middle (Playwright's tap waits for the page to sit still, which a frame timer never lets it)
  const tapAt = async target => { const h = typeof target === "string" ? await p.$(target) : target; if (!h) return false;
    const r = await h.evaluate(x => { const q = x.getBoundingClientRect(); return q.width && q.height && q.bottom > 0 && q.top < innerHeight ? {x: Math.round(q.left + q.width / 2), y: Math.round(q.top + q.height / 2)} : null; }).catch(() => null);
    if (!r) return false; await touch("touchStart", r.x, r.y); await sleep(40); await touch("touchEnd"); return true; };
  const within = (ms, pr) => Promise.race([pr, new Promise(z => setTimeout(() => z({err: "took over " + ms + " ms"}), ms))]);
  const title = () => p.evaluate(() => { const h = document.querySelector("#app .scrbar h1"); return h ? h.textContent : ""; });
  const scrNow = () => p.evaluate(() => { const h = document.querySelector("#app .scrbar h1"); return h ? h.textContent || "(untitled)" : null; });
  const sheetOpen = () => p.evaluate(() => !!document.querySelector(".back:not(.out) .sheet, .back:not(.out) [role=dialog]"));
  // leftovers after a gesture settles: anything moved, dimmed, doubled, stuck or wider than the phone
  // Light mode only (Dec 9, Matthew: the Today tab "is not looking right" in light mode): text under 3:1 or an icon under 1.6:1
  // against what's behind it. Anything flagged fails the tour and gets its own picture in <shots>/looks-off/ for the nightly fix.
  const looksOff = async where => { if (theme !== "light") return;
    const bad = await p.evaluate(() => {
      const cv = document.createElement("canvas").getContext("2d");
      const rgba = c => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = "#000"; cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); const d = cv.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
      const lum = ([r, g, b]) => { const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }; return .2126 * f(r) + .7152 * f(g) + .0722 * f(b); };
      const ratio = (x, y) => { const a = lum(x), b = lum(y); return (Math.max(a, b) + .05) / (Math.min(a, b) + .05); };
      const bgOf = el => { if (el.closest("#tabbar [aria-current=\"page\"]") && document.querySelector("#tabbar.lens-on .tb-lens")) return null;
        for (let e = el; e; e = e.parentElement){ const cs = getComputedStyle(e); if (/gradient|url\(/.test(cs.backgroundImage)) return null; const c = rgba(cs.backgroundColor); if (c[3] > 0.6) return c; }
        return rgba(getComputedStyle(document.body).backgroundColor); };
      const shown = el => { const r = el.getBoundingClientRect(), cs = getComputedStyle(el); if (!r.width || !r.height || r.bottom < 0 || r.top > innerHeight || cs.visibility === "hidden" || el.closest("[disabled], .vh, .sr-only, .thm-sw, #splash")) return false;
        let o = 1; for (let e = el; e; e = e.parentElement) o *= +getComputedStyle(e).opacity; return o >= 0.5; };
      const out = [];
      for (const el of document.querySelectorAll("#app *, #tabbar *, .back:not(.out) *")){
        if (el instanceof SVGElement && el.tagName !== "svg") continue;
        const svg = el.tagName === "svg";
        if (!svg && ![...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) continue;
        if (!shown(el) || (!svg && el.closest("[aria-hidden=\"true\"]"))) continue;
        const cs = getComputedStyle(el), paint = svg ? (cs.stroke && cs.stroke !== "none" && !/url\(/.test(cs.stroke) ? cs.stroke : cs.fill) : cs.color;
        if (!paint || paint === "none" || /url\(/.test(paint)) continue;
        const bg = bgOf(el), fg = rgba(paint); if (!bg || fg[3] < 0.3) continue;
        const r = ratio(fg, bg); if (r < (svg ? 1.6 : 3)) out.push((svg ? "icon in " + ((el.closest("[data-tab],[data-act],[data-scr]") || el.parentElement).textContent.trim().slice(0, 24) || "?") : el.textContent.trim().slice(0, 30)) + " (" + r.toFixed(2) + ":1)");
      }
      return [...new Set(out)].slice(0, 8);
    });
    if (bad.length && SHOTS){ const d = path.join(SHOTS, "looks-off"); fs.mkdirSync(d, {recursive: true}); await p.screenshot({path: path.join(d, where.replace(/[^a-z0-9-]/gi, "_") + ".png")}); }
    if (bad.length) looks.push({where, bad});
    ok(!bad.length, "Light: everything on " + where + " is easy to see", bad);
  };
  const glitches = () => p.evaluate(() => { const a = document.getElementById("app"), out = [];
    if (a && a.style.transform && !/none|translate\(0(px)?, ?0(px)?\)/.test(a.style.transform)) out.push("app left moved: " + a.style.transform);
    if (a && /swip/.test(a.className)) out.push("app left in swipe state: " + a.className);
    if (document.getElementById("swipe-under")) out.push("swipe copy left on screen");
    if (document.querySelectorAll(".back.out").length) out.push("a closed card is still on screen");
    if (document.querySelectorAll("#app .scrbar h1").length > 1) out.push("screen title doubled");
    if (document.documentElement.scrollWidth > innerWidth + 1) out.push("page wider than the phone: " + document.documentElement.scrollWidth);
    const bs = getComputedStyle(document.body); if (!document.querySelector(".back:not(.out)") && (bs.overflow === "hidden" || bs.position === "fixed")) out.push("page scroll still locked after the card closed");
    return out; });
  // tries a measured gesture, and once more if it went over a limit (one hiccup on a shared CI machine is not a failure)
  const measured = async (name, kind, run, extra, prepare) => {
    let last = null;
    for (let tryN = 1; tryN <= 2; tryN++){
      // Keep opening and settling frames out of the gesture's smoothness sample.
      const start = prepare && await prepare(tryN);
      if (prepare && !start){
        if (tryN === 1) continue;
        ok(false, T + ": " + name + " could not start (card did not settle within 2 seconds)");
        return;
      }
      await c.send("Emulation.setCPUThrottlingRate", {rate: 4}); await frOn();
      const res = await within(20000, run(start)).catch(e => ({err: String(e).slice(0, 160)}));
      const fr = await frOff(); await c.send("Emulation.setCPUThrottlingRate", {rate: 1});
      const st = stats(kind === "move" ? fr : fr.slice(1));   // after a tap, the first frame is the tap's own render
      const smooth = kind === "move" ? st.p95 <= 50 && st.worst <= 120 : (fr[0] || 0) <= 250 && st.over50 <= 3;
      last = {name: T + ": " + name, kind, ...st, first: Math.round(fr[0] || 0), smooth, res, try: tryN};
      if (smooth || res && res.err) break;
    }
    report.push(last);
    ok(last.smooth, last.name + " is smooth (" + (kind === "move" ? "p95 " + last.p95 + " ms, worst " + last.worst + " ms" : "first frame " + last.first + " ms, " + last.over50 + " slow frames") + ")", last);
    if (extra) await extra(last.res);
    return last.res;
  };
  const flick = async () => { for (const [y0, y1] of [[640, 200], [200, 640]]){ await touch("touchStart", 200, y0); const n = 12;
    for (let i = 1; i <= n; i++){ await touch("touchMove", 200, y0 + (y1 - y0) * i / n); await sleep(16); } await touch("touchEnd"); await sleep(450); } };
  const swipeBack = async () => { await touch("touchStart", 6, 430); for (let x = 22; x <= 300; x += 16){ await touch("touchMove", x, 430); await sleep(16); } await touch("touchEnd"); await sleep(700); };
  const preparePull = async (tryN, sel) => {
    if (tryN === 2 && !(await sheetOpen())) await tapAt(sel);
    const deadline = Date.now() + 2000;
    let prev = null;
    while (Date.now() < deadline){
      const r = await p.evaluate(() => {
        const s = document.querySelector(".back:not(.out) .sheet") || document.querySelector(".back:not(.out) [role=dialog]");
        if (!s || s.getAnimations().some(a => a.playState === "running")) return null;
        const h = s.querySelector(".grab, .handle, h2, h3") || s.firstElementChild || s, q = h.getBoundingClientRect();
        const x = Math.round(q.left + Math.min(40, q.width / 2)), y = Math.round(q.top + Math.min(8, q.height / 2));
        return q.width && q.height && s.contains(document.elementFromPoint(x, y)) ? {x, y, t0: s.getBoundingClientRect().top} : null;
      });
      if (r && prev && r.t0 === prev.t0 && r.x === prev.x && r.y === prev.y) return r;
      prev = r;
      await sleep(50);
    }
    return null;
  };
  const pullDown = async ({t0, ...r}) => {
    const top = () => p.evaluate(() => { const s = document.querySelector(".back:not(.out) .sheet") || document.querySelector(".back:not(.out) [role=dialog]"); return s ? s.getBoundingClientRect().top : null; });
    let follow = null;
    await touch("touchStart", r.x, r.y);
    for (let i = 1; i <= 14; i++){ await touch("touchMove", r.x, r.y + i * 26); await sleep(16); if (i === 7){ const t1 = await top(); follow = t1 == null ? null : Math.round(t1 - t0); } }
    await touch("touchEnd"); await sleep(700); return {...r, finger: 7 * 26, card: follow}; };
  const home = async () => { for (let i = 0; i < 4 && (await sheetOpen()); i++){ await p.keyboard.press("Escape"); await sleep(350); }
    if (await sheetOpen()) await p.evaluate(() => { const b = document.querySelector(".back:not(.out)"); b && b.dispatchEvent(new MouseEvent("click", {bubbles: true})); }); await sleep(300);
    for (let i = 0; i < 6 && (await scrNow()); i++){ await p.evaluate(() => { const x = document.querySelector('#app .scrbar [data-act="back"]'); x && x.click(); }); await sleep(350); } };
  const shot = async n => { if (SHOTS){ fs.mkdirSync(SHOTS, {recursive: true}); await p.screenshot({path: path.join(SHOTS, (theme + "-" + n).replace(/[^a-z0-9-]/gi, "_") + ".png")}); } };

  // 1. tabs: tap, then flick down and up
  const tabs = await p.$$eval("#tabbar [data-tab]", xs => xs.map(x => x.dataset.tab));
  ok(tabs.length >= 4, T + ": tab bar has its tabs (" + tabs.join(", ") + ")");
  for (const tb of tabs){
    await measured("tap the " + tb + " tab", "tap", async () => { await tapAt(`#tabbar [data-tab="${tb}"]`); await sleep(600); });
    await measured("flick through " + tb, "move", flick, async () => { const g = await glitches(); ok(!g.length, T + ": " + tb + " is clean after flicking", g); });
    await shot("tab-" + tb);
    await looksOff("the " + tb + " tab");
  }
  await tapAt('#tabbar [data-tab="today"]'); await sleep(500);

  // 2. every screen: open, flick, swipe back
  const screens = Object.keys(SCR).filter(s => !["members", "recap", "crew", "mywdo"].includes(s)).slice(0, QUICK ? 3 : 99);
  ok(QUICK || screens.length >= 30, T + ": found the app's screens (" + screens.length + ")");
  let opened = 0;
  for (const s of screens){
    await home();
    const res = await measured("open " + s, "tap", async () => { await p.evaluate(s => { const x = document.createElement("button"); x.type = "button"; x.dataset.act = "go"; x.dataset.scr = s; x.hidden = true; document.body.appendChild(x); x.click(); x.remove(); }, s); await sleep(700); return {scr: await scrNow(), title: await title()}; });
    if (!res || !res.scr){ console.log("     (" + s + " doesn't open on its own for this member; skipped)"); continue; }
    opened++;
    await looksOff("the " + s + " screen");
    await measured("flick through " + s, "move", flick);
    await measured("swipe back from " + s, "move", async () => { await swipeBack(); return {scr: await scrNow(), title: await title()}; },
      async r => { ok(r && r.scr !== res.scr, T + ": swiping back leaves " + s, r); const g = await glitches(); ok(!g.length, T + ": nothing left behind after swiping back from " + s, g); });
  }
  ok(QUICK || opened >= 25, T + ": opened and swiped back from " + opened + " screens");

  // 3. pop-up cards: every tab's buttons, tapped; a card that opens is pulled down to close
  let cards = 0; const seen = new Set();
  for (const tb of tabs){
    await home(); await tapAt(`#tabbar [data-tab="${tb}"]`); await sleep(500);
    const acts = await p.$$eval("#app [data-act]:not([disabled])", xs => [...new Set(xs.filter(x => x.offsetParent && !x.closest("a[href^=http]")).map(x => x.dataset.act + "|" + (x.dataset.i || x.dataset.k || x.dataset.d || x.dataset.scr || "")))]);
    for (const a of acts){
      const [act, arg] = a.split("|"); if (SKIP_ACT.test(act) || act === "go" || act === "back" || seen.has(act)) continue;
      await home(); await tapAt(`#tabbar [data-tab="${tb}"]`); await sleep(400);
      const sel = `#app [data-act="${act}"]` + (arg ? `[data-i="${arg}"],#app [data-act="${act}"][data-k="${arg}"],#app [data-act="${act}"][data-d="${arg}"]` : "");
      const el = await p.$(sel); if (!el) continue;
      await el.evaluate(x => x.scrollIntoView({block: "center"})); await sleep(250);
      const pre = await scrNow(), url = p.url();
      await c.send("Emulation.setCPUThrottlingRate", {rate: 4}); await frOn();
      await within(8000, tapAt(el)); await sleep(700);
      const fr = await frOff(); await c.send("Emulation.setCPUThrottlingRate", {rate: 1});
      if (p.url().split("#")[0] !== url.split("#")[0] || await p.$("#player, #gtimer")){   // left the app, or started a run or lift timer that covers every page: start again
        await p.evaluate(() => { for (const k of Object.keys(localStorage)) if (/run|timer|play|gt/i.test(k)) localStorage.removeItem(k); }); await p.goto(`http://localhost:${PORT}/index.html`); await p.waitForSelector("#tabbar:not([hidden])"); await sleep(800); continue; }
      if (!(await sheetOpen())){ if ((await scrNow()) !== pre) await home(); continue; }
      seen.add(act); cards++;
      const st = stats(fr.slice(1)), opn = {name: T + ": open the card behind " + act + " (" + tb + ")", kind: "tap", ...st, first: Math.round(fr[0] || 0), smooth: (fr[0] || 0) <= 250 && st.over50 <= 3};
      report.push(opn); ok(opn.smooth, opn.name + " opens smoothly (first frame " + opn.first + " ms, " + opn.over50 + " slow frames)", opn);
      await shot("card-" + act);
      await looksOff("the card behind " + act);
      await measured("pull down the card behind " + act, "move", pullDown, async r => {
        ok(r && r.card != null && r.card >= r.finger * .6, T + ": the card behind " + act + " follows the finger while pulled (finger " + (r && r.finger) + " px, card " + (r && r.card) + " px)", r);
        const still = await sheetOpen(); ok(!still, T + ": the card behind " + act + " closes on the first pull down", r);
        if (still){ await home(); }
        const g = await glitches(); ok(!g.length, T + ": nothing left behind after closing the card behind " + act, g); }, tryN => preparePull(tryN, sel));
    }
  }
  // the new bar's + (Jan 1, 2027) sits outside the page: its menu opens and closes on a tap, and the How you feel card behind it is pulled down like the others
  if (await p.$(".nv-add")){
    const menu = () => p.evaluate(() => document.body.classList.contains("nv-menu"));
    await home(); await tapAt('#tabbar [data-tab="today"]'); await sleep(600);
    await measured("open the + menu", "tap", async () => { await tapAt(".nv-add"); await sleep(600); }, async () => ok(await menu(), T + ": the + opens its menu"), async tryN => { if (tryN === 2 && await menu()){ await tapAt(".nv-add"); await sleep(500); } return true; });
    await shot("plus-menu"); await looksOff("the + menu");
    await tapAt(".nv-add"); await sleep(500); ok(!(await menu()), T + ": the + closes its menu"); { const g = await glitches(); ok(!g.length, T + ": nothing left behind after the + menu", g); }
    const openFeel = async () => { await tapAt(".nv-add"); await sleep(500); await tapAt('.nv-m [data-nx="feel"]'); await sleep(900); };
    await openFeel(); ok(await sheetOpen(), T + ": How you feel on the + menu opens its card"); cards++; seen.add("+ how you feel"); await shot("card-plus-feel"); await looksOff("the How you feel card");
    await measured("pull down the How you feel card", "move", pullDown, async r => { ok(r && r.card != null && r.card >= r.finger * .6, T + ": the How you feel card follows the finger", r); ok(!(await sheetOpen()), T + ": the How you feel card closes on the first pull down", r);
      const g = await glitches(); ok(!g.length, T + ": nothing left behind after closing the How you feel card", g); }, async tryN => { if (tryN === 2 && !(await sheetOpen())) await openFeel(); return preparePull(1); });
  }
  ok(cards >= 3, T + ": found and pulled down " + cards + " pop-up cards (" + [...seen].join(", ") + ")");
  ok(!errs.length, T + ": no page errors", errs.slice(0, 5));
  await ctx.close();
}
await b.close(); srv.close();
const out = SHOTS ? path.join(SHOTS, "gesture-report.json") : path.join(ROOT, "gesture-report.json");
fs.mkdirSync(path.dirname(out), {recursive: true}); fs.writeFileSync(out, JSON.stringify({when: new Date().toISOString(), fails, looks_off: looks, gestures: report}, null, 1));
const slow = report.filter(r => !r.smooth);
console.log(`\n${report.length} gestures timed; ${slow.length} over the limit` + (slow.length ? ":\n" + slow.map(r => "  - " + r.name + " (p95 " + r.p95 + ", worst " + r.worst + ", first " + r.first + ")").join("\n") : ""));
console.log(fails ? fails + " gesture check(s) failed" : "gesture tour: all checks pass");
process.exit(fails ? 1 : 0);
