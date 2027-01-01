// Onboarding, sign-up and log-in layout (Dec 21, 2026, polish version A).
//   node tests/onboarding_layout.mjs              every screen and sheet at 320, 393 and 430 wide, text at 1x, 1.35x and 1.75x
//   QUICK=1 node tests/onboarding_layout.mjs      393 wide, 1x and 1.75x only
//   NO_TAPS=1 / TAPS_ONLY=1                       only the layout part / only the tap-every-control part
// Text size is set the way the iPhone app does it (MilesetViewController: the root font size, 16px x the text scale, capped at
// 1.75x). Fails on: a page that scrolls sideways, text off the screen or cut off, the main button or a card more than 2px off
// centre, a corner radius outside the app's scale (8, 12, 16, 20, or a full pill/circle), and, at 393 wide and 1x in the web
// app and the iPhone app (fake plugins), any button or field that does nothing when tapped or a console error.
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
import {fileURLToPath} from "node:url";
const root = process.env.ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const PORT = +process.env.PORT || 8244, BASE = "http://localhost:" + PORT + "/index.html";
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(PORT);
let bad = 0, oks = 0; const t = (ok, name, extra) => { if (ok){ oks++; if (process.env.VERBOSE) console.log("ok   " + name); return; } console.log("FAIL " + name + (extra ? "\n     " + extra : "")); bad++; };
const b = await chromium.launch(process.env.CHROME ? {executablePath: process.env.CHROME} : {});
const QUICK = !!process.env.QUICK;
const WIDTHS = process.env.WIDTHS ? process.env.WIDTHS.split(",").map(Number) : QUICK ? [393] : [320, 375, 393, 430], SCALES = QUICK ? [1, 1.75] : [1, 1.35, 1.75];   // WIDTHS=320 to check one width
const HEIGHT = {320: 568, 375: 667, 393: 852, 430: 932};   // 375: iPhone SE (Mac simulator: Sunday's day circle cut off)

async function open({width = 393, scale = 1, ios = false, fast = false} = {}){
  const ctx = await b.newContext({viewport: {width, height: HEIGHT[width] || 852}, isMobile: true, hasTouch: true, colorScheme: "dark"});
  const p = await ctx.newPage(); const st = {errors: [], reqs: 0, saved: null};
  await p.addInitScript(o => { try { Object.defineProperty(Navigator.prototype, "webdriver", {get: () => false, configurable: true});
    if (!sessionStorage.getItem("lay-init")){ sessionStorage.setItem("lay-init", "1"); localStorage.clear(); localStorage.setItem("hy-theme", "dark"); sessionStorage.setItem("hp-intro-seen", "1"); }
    if (o.ios) window.Capacitor = {isNativePlatform: () => true, getPlatform: () => "ios", Plugins: {
      MilesetAppleAuth: {async authorize(){ return {}; }}, MilesetGoogleAuth: {async authorize(){ return {}; }},
      Haptics: {async impact(){}, async notification(){}, async selectionChanged(){}}}};
    if (o.scale !== 1){ const set = () => { document.documentElement.style.fontSize = (16 * o.scale) + "px"; window.__milesetTextScale = o.scale; };
      if (document.documentElement) set(); document.addEventListener("DOMContentLoaded", set); }
    } catch(e){} }, {ios, scale});
  p.on("pageerror", e => st.errors.push(e.message));
  p.on("console", m => { if (m.type() === "error" && !/Failed to load resource|net::ERR|ERR_FAILED|blocked/i.test(m.text())) st.errors.push(m.text()); });
  p.on("request", () => st.reqs++);
  p.on("popup", w => w.close().catch(() => {}));
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo|connect\.facebook|accounts\.google|appleid\.cdn|milesetapp\.com|hybrdrunning\.com/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => { const u = new URL(r.request().url()), m = r.request().method();
    if (u.pathname === "/api/founding") return r.fulfill({json: {left: 32, max: 100}});
    if (u.pathname === "/api/auth/google/config") return r.fulfill({json: {client_id: "x.apps.googleusercontent.com", ios_client_id: "y.apps.googleusercontent.com"}});
    if (u.pathname === "/api/signup" || u.pathname === "/api/login") return r.fulfill({json: {token: "test-token"}});
    if (u.pathname === "/api/me"){ if (!(r.request().headers().authorization || "").includes("test-token")) return r.fulfill({status: 401, json: {error: "Log in again."}});
      return r.fulfill({json: {user: {id: 7, name: "Test", email: "test@example.com", terms_at: "2026-12-15"}, profile: st.saved}}); }
    if (u.pathname === "/api/profile" && m === "PUT"){ st.saved = JSON.parse(r.request().postData() || "{}").profile; return r.fulfill({json: {ok: true}}); }
    if (u.pathname === "/api/password/forgot" || u.pathname === "/api/forgot") return r.fulfill({json: {ok: true}});
    return r.fulfill({json: {}}); });
  await p.goto(BASE); await p.waitForSelector(".welcome h1"); await p.waitForTimeout(fast ? 350 : 1300);
  return {ctx, p, st};
}
const tap = (p, sel) => p.evaluate(s => { const n = document.querySelector(s); if (!n) throw new Error("missing " + s); n.click(); }, sel);
const has = async (p, sel) => (await p.locator(sel).count()) > 0;
const wait = (p, sel, ms = 8000) => p.waitForSelector(sel, {timeout: ms}).then(() => true, () => false);
const settle = p => p.waitForTimeout(450);

// one screen: sideways scroll, text off screen or cut off, centring, corner radii
const CENTRED = ['.obg-foot [data-act="gnext"]', ".ob-list", ".ob-about", ".ob-sheet", ".ob-psheet", ".ob-psum", ".lgA-card", ".lgA-foot .btn", '.welcome [data-act="d1"]', ".ob-sheet .gsi", "#authform.lgA .gsi"];
const RADII = [".ob-list", ".ob-about", ".ob-sheet", ".ob-psheet", ".ob-psum", ".lgA-card", ".ob-gic", ".wa-chip", ".ob-sheet .applebtn", ".ob-sheet .googlebtn", "#authform.lgA .applebtn", "#authform.lgA .googlebtn", ".ob-psheet-body input", ".ob-psheet .wh-band", ".ob-fbar-t"];
async function check(p, tag){
  const r = await p.evaluate(([CENTRED, RADII]) => {
    const W = innerWidth, out = [];
    if (document.documentElement.scrollWidth > W + 1) out.push("the page scrolls sideways (" + document.documentElement.scrollWidth + " wide)");
    const vis = e => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && cs.display !== "none" && +cs.opacity > 0.05; };
    const hidden = e => { for (let n = e; n; n = n.parentElement){ const cs = getComputedStyle(n); if (cs.display === "none" || cs.visibility === "hidden" || n.hidden || n.getAttribute("aria-hidden") === "true" && n !== e) return true; } return false; };
    const scroller = e => { for (let n = e.parentElement; n; n = n.parentElement){ const cs = getComputedStyle(n); if (/(auto|scroll)/.test(cs.overflowX) && n.scrollWidth > n.clientWidth + 1) return true; } return false; };
    const nm = e => e.tagName.toLowerCase() + (e.id ? "#" + e.id : "") + (typeof e.className === "string" && e.className.trim() ? "." + e.className.trim().split(/\s+/).slice(0, 3).join(".") : "") + ' "' + (e.textContent || "").trim().slice(0, 30) + '"';
    for (const e of document.querySelectorAll("#app *")){
      if (e.closest("svg") || !vis(e) || hidden(e)) continue;
      const text = [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()); if (!text) continue;
      const r = e.getBoundingClientRect(), cs = getComputedStyle(e);
      if (!scroller(e) && (r.right > W + 1 || r.left < -1)) out.push("off the screen: " + nm(e) + " (" + Math.round(r.left) + " to " + Math.round(r.right) + ")");
      if (cs.overflowX !== "visible" && cs.textOverflow !== "ellipsis" && e.scrollWidth > e.clientWidth + 1 && !/(auto|scroll)/.test(cs.overflowX)) out.push("text cut off: " + nm(e));
      if (cs.overflowY !== "visible" && !/(auto|scroll)/.test(cs.overflowY) && e.scrollHeight > e.clientHeight + 2) out.push("text cut off (height): " + nm(e));
      // Dec 21 (Build 11 simulator: Save your plan sheet, smallest iPhone, largest text): a button's words must stay inside the button
      const btn = e.closest("button, .btn, a.btn"); if (btn && r.bottom > 0 && r.top < innerHeight){ /* scrolled-away wheel options don't count */ const rg = document.createRange(); rg.selectNodeContents(e); const tr = rg.getBoundingClientRect(), br = (btn || e).getBoundingClientRect();
        if (tr.width && (tr.left < br.left - 1 || tr.right > br.right + 1 || tr.top < br.top - 1 || tr.bottom > br.bottom + 1)) out.push("words spill out of their button: " + nm(btn || e)); }
      // text clipped by a parent card (overflow hidden) that ends before it
      for (let n = e.parentElement; n && n.id !== "app"; n = n.parentElement){ const ps = getComputedStyle(n); if (ps.overflow === "hidden" || ps.overflowX === "hidden" || ps.overflowX === "clip"){ const pr = n.getBoundingClientRect(); if (r.right > pr.right + 1 || r.left < pr.left - 1) out.push("text cut off by " + nm(n) + ": " + nm(e)); break; } }
    }
    for (const s of CENTRED) for (const e of document.querySelectorAll(s)){ if (!vis(e) || hidden(e)) continue; const r = e.getBoundingClientRect(), c = r.left + r.width / 2;
      if (Math.abs(c - W / 2) > 2) out.push("off centre: " + s + " (centre " + Math.round(c) + ", screen " + W / 2 + ")"); }
    for (const s of RADII) for (const e of document.querySelectorAll(s)){ if (!vis(e) || hidden(e)) continue; const cs = getComputedStyle(e), r = e.getBoundingClientRect();
      for (const k of ["borderTopLeftRadius", "borderTopRightRadius", "borderBottomRightRadius", "borderBottomLeftRadius"]){ const v = cs[k]; if (/%/.test(v)) continue; const px = parseFloat(v) || 0;
        if (!(px === 0 || [8, 12, 16, 20].includes(px) || px >= Math.min(r.width, r.height) / 2 - 1)) out.push("radius " + px + "px on " + s + " (scale: 8, 12, 16, 20, pill)"); } }
    return [...new Set(out)];
  }, [CENTRED, RADII]);
  t(!r.length, tag, r.slice(0, 6).join("\n     "));
}

// the walk: every screen and sheet from welcome to Today, and log in / forgot password
async function walk(o, tag, visit){
  const p = o.p;
  await visit("welcome");
  await tap(p, '.welcome [data-act="d1"]'); await wait(p, "#obg-h"); await settle(p);
  for (const v of ["run", "strength", "lose"]) await tap(p, '.ob-list [data-act="gpick"][data-v="' + v + '"]');
  await visit("goals");
  const seen = new Set(["train"]);
  for (let i = 0; i < 40 && !(await has(p, ".ob-sheet")); i++){
    const scr = await p.evaluate(() => (/obg-(\w+)/.exec(document.querySelector("#app .obg")?.className || "") || [])[1] || "");
    if (scr === "build" && seen.has(scr)){ await p.waitForTimeout(200); continue; }   // the ring moves on by itself to their first week (Jan 1, 2027)
    if (scr && !seen.has(scr)){ seen.add(scr); await settle(p); if (scr === "build"){ await visit(scr); continue; }
      if (await has(p, '.obg-foot [data-act="gnext"][disabled]') && await has(p, '.ob-list [data-act="gpick"]')) await tap(p, '.ob-list [data-act="gpick"]');
      await visit(scr);
      if (scr === "miles"){ await tap(p, '[data-act="gsheet"][data-v="longest"]'); await wait(p, ".ob-psheet"); await settle(p); await visit("miles, longest run sheet"); await tap(p, ".ob-psheet-x"); await p.waitForTimeout(100); }
      if (scr === "about"){
        for (const k of ["bday", "height"]){ await tap(p, '[data-act="gsheet"][data-v="' + k + '"]'); await wait(p, ".ob-psheet"); await settle(p); await visit("about, " + k + " sheet"); await tap(p, ".ob-psheet-x"); await p.waitForTimeout(100); }
        if (await has(p, '[data-act="gopen"][data-v="days"]')){ await tap(p, '[data-act="gopen"][data-v="days"]'); await settle(p); await visit("about, training days open"); await tap(p, '[data-act="gopen"][data-v="days"]'); }
      }
    }
    if (await has(p, '.obg-foot [data-act="gnext"][disabled]') && await has(p, '.ob-list [data-act="gpick"]')) await tap(p, '.ob-list [data-act="gpick"]');
    await tap(p, '.obg-foot [data-act="gnext"]'); await p.waitForTimeout(200);
  }
  t(await wait(p, ".ob-sheet"), tag + ": Save your plan sheet opens"); await settle(p); await visit("save your plan sheet");
  await tap(p, '.ob-sheet [data-act="authemail"]'); await wait(p, "#a-email"); await settle(p); await visit("sign-up form");
  await p.fill("#a-email", "test@example.com"); await p.fill("#a-pass", "Long-Test-Pass-1!"); await p.fill("#a-name", "Test"); if (await has(p, "#a-agree")) await p.check("#a-agree");
  await tap(p, '#authform [type="submit"]');
  const post = new Set();
  for (let i = 0; i < 18; i++){
    if (await p.evaluate(() => { const n = document.getElementById("tabbar"); return !!n && !n.hidden; })) break;
    const scr = await p.evaluate(() => (/obg-(\w+)/.exec(document.querySelector("#app .obg")?.className || "") || [])[1] || "");
    if (scr && !post.has(scr)){ post.add(scr); await settle(p); await visit("after sign-up: " + scr); }
    for (const sel of ['[data-act="gnotifskip"]', '[data-act="gahskip"]', '.obg-foot [data-act="gnext"]:not([disabled])']) if (await has(p, sel)){ await tap(p, sel).catch(() => {}); break; }
    await p.waitForTimeout(300);
  }
  t(seen.has("ready") && post.size >= 1, tag + ": the screens after sign-up were checked", [...post].join());
}
async function walkLogin(o, visit){
  const p = o.p;
  await tap(p, ".wel-login"); await wait(p, "#authform.lgA"); await settle(p); await visit("log in");
  await tap(p, '[data-act="authforgot"]'); await p.waitForTimeout(300); await settle(p); await visit("forgot password");   // the screen slides in (fit and feel), so let it land
}

if (!process.env.TAPS_ONLY) for (const ios of [false, true]) for (const width of WIDTHS) for (const scale of SCALES){
  const tag = (ios ? "iPhone app" : "web app") + " " + width + "px, text " + scale + "x";
  let o = await open({width, scale, ios});
  await walk(o, tag, n => check(o.p, tag + ": " + n));
  t(!o.st.errors.length, tag + ": no console errors", o.st.errors.slice(0, 3).join(" | ")); await o.ctx.close();
  o = await open({width, scale, ios});
  await walkLogin(o, n => check(o.p, tag + ": " + n));
  t(!o.st.errors.length, tag + ": log in, no console errors", o.st.errors.slice(0, 3).join(" | ")); await o.ctx.close();
}

// tap every control: each one has to do something (change the screen, open a sheet, focus a field, toggle, or call the server)
const SCREEN = p => p.evaluate(() => [document.querySelector("#app .view")?.className.replace(/\bnav-\w+/g, "").trim(), !!document.querySelector(".ob-psheet"), !!document.querySelector(".ob-sheet"),
  document.querySelector("#authform")?.className || "", (document.querySelector("#app h1, #app h2") || {}).textContent || ""].join("|"));
async function tapAll(ios, name, reach){
  const tag = (ios ? "iPhone app" : "web app") + ", " + name;
  let o = await open({ios, fast: true}); await reach(o.p); await settle(o.p);
  const home = await SCREEN(o.p);
  const n = await o.p.evaluate(() => { let i = 0; const box = document.querySelector(".ob-psheet, .ob-sheet") || document.querySelector("#app");   // a sheet open: only its own controls (the screen behind is covered)
    for (const e of box.querySelectorAll('button, a[href], input:not([type="hidden"]), select, textarea')){
    const r = e.getBoundingClientRect(), lab = e.closest("label"), lr = lab && lab.getBoundingClientRect();
    if ((r.width > 2 && r.height > 2 || lr && lr.width > 2) && !e.disabled && !e.closest("[hidden]") && getComputedStyle(e).visibility !== "hidden") e.setAttribute("data-lt", i++); } return i; });
  const quiet = [];
  for (let i = 0; i < n; i++){
    if (await SCREEN(o.p) !== home || !(await has(o.p, '[data-lt="' + i + '"]'))){ await o.ctx.close(); o = await open({ios, fast: true}); await reach(o.p); await settle(o.p);
      await o.p.evaluate(() => { let i = 0; const box = document.querySelector(".ob-psheet, .ob-sheet") || document.querySelector("#app");   // a sheet open: only its own controls (the screen behind is covered)
    for (const e of box.querySelectorAll('button, a[href], input:not([type="hidden"]), select, textarea')){
        const r = e.getBoundingClientRect(), lab = e.closest("label"), lr = lab && lab.getBoundingClientRect();
        if ((r.width > 2 && r.height > 2 || lr && lr.width > 2) && !e.disabled && !e.closest("[hidden]") && getComputedStyle(e).visibility !== "hidden") e.setAttribute("data-lt", i++); } }); }
    const desc = await o.p.evaluate(i => { const e = document.querySelector('[data-lt="' + i + '"]'); if (!e) return null;
      window.__mut = 0; if (!window.__mo){ window.__mo = new MutationObserver(l => { window.__mut += l.length; }); window.__mo.observe(document.body, {subtree: true, childList: true, attributes: true, characterData: true}); }
      window.__focus0 = document.activeElement; return e.tagName.toLowerCase() + (e.dataset.act ? "[" + e.dataset.act + (e.dataset.v ? "=" + e.dataset.v : "") + "]" : e.id ? "#" + e.id : "") + ' "' + (e.textContent || e.placeholder || e.getAttribute("aria-label") || "").trim().slice(0, 28) + '"'; }, i);
    if (!desc) continue;
    const r0 = o.st.reqs, u0 = o.p.url();
    const loc = o.p.locator('[data-lt="' + i + '"]');
    await loc.click({timeout: 2500}).catch(() => loc.evaluate(e => (e.closest("label") || e).click()).catch(() => {}));
    await o.p.waitForTimeout(220);
    // a field or picker counts when it takes the focus (the phone's own keyboard or picker opens)
    const did = await o.p.evaluate(i => { const e = document.querySelector('[data-lt="' + i + '"]'); return window.__mut > 0 || document.activeElement !== window.__focus0 || !!e && /^(INPUT|SELECT|TEXTAREA)$/.test(e.tagName) && document.activeElement === e; }, i).catch(() => true);
    if (!did && o.st.reqs === r0 && o.p.url() === u0) quiet.push(desc);
  }
  t(!quiet.length, tag + ": every control does something when tapped (" + n + " controls)", quiet.join(", "));
  t(!o.st.errors.length, tag + ": no console errors while tapping", o.st.errors.slice(0, 3).join(" | "));
  await o.ctx.close();
}
async function toScreen(p, target){
  await tap(p, '.welcome [data-act="d1"]'); await wait(p, "#obg-h");
  if (target === "goals") return;
  for (const v of ["run", "lose"]) await tap(p, '.ob-list [data-act="gpick"][data-v="' + v + '"]');
  for (let i = 0; i < 40; i++){
    const scr = await p.evaluate(() => (/obg-(\w+)/.exec(document.querySelector("#app .obg")?.className || "") || [])[1] || "");
    if (scr === "build"){ await p.waitForTimeout(200); continue; }
    if (scr === target) return;
    if (target === "sheet" && await has(p, ".ob-sheet")) return;
    if (await has(p, '.obg-foot [data-act="gnext"][disabled]') && await has(p, '.ob-list [data-act="gpick"]')) await tap(p, '.ob-list [data-act="gpick"]');
    await tap(p, '.obg-foot [data-act="gnext"]'); await p.waitForTimeout(200);
  }
}
if (!process.env.NO_TAPS) for (const ios of [false, true]){
  await tapAll(ios, "welcome", async () => {});
  await tapAll(ios, "goals", p => toScreen(p, "goals"));
  await tapAll(ios, "weight", p => toScreen(p, "weight"));
  await tapAll(ios, "about", p => toScreen(p, "about"));
  await tapAll(ios, "birthday sheet", async p => { await toScreen(p, "about"); await tap(p, '[data-act="gsheet"][data-v="bday"]'); await wait(p, ".ob-psheet"); });
  await tapAll(ios, "height sheet", async p => { await toScreen(p, "about"); await tap(p, '[data-act="gsheet"][data-v="height"]'); await wait(p, ".ob-psheet"); });
  await tapAll(ios, "your plan is ready", p => toScreen(p, "ready"));
  await tapAll(ios, "save your plan sheet", async p => { await toScreen(p, "sheet"); await wait(p, ".ob-sheet"); });
  await tapAll(ios, "log in", async p => { await tap(p, ".wel-login"); await wait(p, "#authform.lgA"); });
}

await b.close(); srv.close();
console.log(bad ? bad + " failed, " + oks + " passed" : "ALL " + oks + " ONBOARDING LAYOUT CHECKS PASSED"); process.exit(bad ? 1 : 0);
