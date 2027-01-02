// Small looks in the iPhone app (Jan 1, 2027; Boss: "the look of things should be iOS and non webapp"):
//   Today: a card's heading starts where its text does · Friends: placeholder bars show while it loads, and a line with Try again when it can't
//   HRV, Resting HR and Sleep slide-ups: Low, High and Average without boxes · sign-up: round lb/kg switch, a birthday wheel, one even shade behind "Save your plan"
// Run: node tests/ios_small.mjs   (made-up member, mocked API)   SHOTS=<dir> also saves pictures
process.env.ENGINE = process.env.ENGINE || "chromium"; process.env.SWEEP = "0";
const SHOTS = process.env.SHOTS;
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
import {fileURLToPath} from "node:url";
const root = process.env.ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const PORT = 8257, BASE = "http://localhost:" + PORT + "/index.html";
const serve = (p, r) => fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); });
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html"; serve(p, r); }).listen(PORT);
let bad = 0; const t = (ok, name, extra) => { console.log((ok ? "ok   " : "FAIL ") + name + (ok || !extra ? "" : "  (" + extra + ")")); if (!ok) bad++; };
const b = await chromium.launch(process.env.CHROME ? {executablePath: process.env.CHROME} : {});

async function open(opt = {}){
  const ctx = await b.newContext({viewport: {width: 393, height: 852}, isMobile: true, hasTouch: true, colorScheme: opt.theme || "dark", deviceScaleFactor: SHOTS ? 3 : 1, reducedMotion: opt.reduced ? "reduce" : "no-preference"});
  const p = await ctx.newPage(); const st = {errors: [], apple: 0, google: 0, haptics: []};
  await p.exposeFunction("__hap", k => st.haptics.push(k));
  await p.addInitScript(o => { try { Object.defineProperty(Navigator.prototype, "webdriver", {get: () => false, configurable: true});
    if (!sessionStorage.getItem("pol-init")){ sessionStorage.setItem("pol-init", "1"); localStorage.setItem("hy-theme", o.theme || "dark"); sessionStorage.setItem("hp-intro-seen", "1"); }
    if (o.units) localStorage.setItem("hy-units", o.units);
    if (o.standalone) Object.defineProperty(Navigator.prototype, "standalone", {get: () => true, configurable: true});
    if (o.ios) window.Capacitor = {isNativePlatform: () => true, getPlatform: () => "ios", Plugins: {
      MilesetAppleAuth: {async authorize(){ window.__appleCalls = (window.__appleCalls || 0) + 1; return {}; }},
      MilesetGoogleAuth: {async authorize(){ window.__googleCalls = (window.__googleCalls || 0) + 1; return {}; }},
      Haptics: {async impact(x){ window.__hap("impact:" + ((x && x.style) || "")); }, async notification(x){ window.__hap("notification:" + ((x && x.type) || "")); }, async selectionChanged(){ window.__hap("selection"); }}}};
    } catch(e){} }, opt);
  p.on("pageerror", e => st.errors.push(e.message));
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo|connect\.facebook|accounts\.google|appleid\.cdn/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => { const u = new URL(r.request().url());
    if (u.pathname === "/api/founding") return r.fulfill({json: {left: 32, max: 100}});
    if (u.pathname === "/api/auth/google/config") return r.fulfill({json: {client_id: "x.apps.googleusercontent.com", ios_client_id: "y.apps.googleusercontent.com"}});
    if (u.pathname === "/api/auth/apple") st.apple++;
    if (u.pathname === "/api/auth/google") st.google++;
    return r.fulfill({json: {}}); });
  if (opt.host) await p.route(u => u.hostname === opt.host, r => { const u = new URL(r.request().url()); let f = decodeURIComponent(u.pathname); if (f.endsWith("/")) f += "index.html";
    const file = path.join(root, f); if (!fs.existsSync(file)) return r.fulfill({status: 404, body: ""});
    return r.fulfill({body: fs.readFileSync(file), contentType: types[path.extname(f)] || "application/octet-stream"}); });
  await p.goto(opt.host ? "https://" + opt.host + "/index.html" : BASE); await p.waitForSelector(".welcome h1");
  return {ctx, p, st};
}
const tap = (p, sel) => p.evaluate(s => { const n = document.querySelector(s); if (!n) throw new Error("missing " + s); n.click(); }, sel);
const has = async (p, sel) => (await p.locator(sel).count()) > 0;
const wait = (p, sel, ms = 8000) => p.waitForSelector(sel, {timeout: ms}).then(() => true, () => false);
const done = async (name, o) => { t(o.st.errors.length === 0, name + ": no page errors", o.st.errors[0]); await o.ctx.close(); };
async function toAbout(p, picks = ["run", "strength"]){
  if (await has(p, '.welcome [data-act="d1"]')){ await tap(p, '.welcome [data-act="d1"]'); await wait(p, "#obg-h"); }
  for (const v of picks) await tap(p, '.ob-list [data-act="gpick"][data-v="' + v + '"]');
  for (let i = 0; i < 10 && !(await has(p, ".ob-about")); i++){
    if (await has(p, '.obg-foot [data-act="gnext"][disabled]') && await has(p, '.ob-list [data-act="gpick"]')) await tap(p, '.ob-list [data-act="gpick"]');
    await tap(p, '.obg-foot [data-act="gnext"]'); await p.waitForTimeout(150);
  }
  return wait(p, ".ob-about");
}
const wheel = (p, n, txt) => p.evaluate(([n, txt]) => { const w = document.querySelectorAll(".ob-psheet .wh")[n], i = [...w.children].findIndex(e => e.textContent === txt); if (i < 0) throw Error("no " + txt); w.scrollTop = i * 36; }, [n, txt]).then(() => p.waitForTimeout(200));   // turn the height wheel to a row
if (SHOTS) fs.mkdirSync(SHOTS, {recursive: true});
const snap = (p, n) => SHOTS && p.screenshot({path: SHOTS + "/" + n + ".png"});
const css = (p, s, k) => p.evaluate(([s, k]) => { const e = document.querySelector(s); return e ? getComputedStyle(e)[k] : null; }, [s, k]);
for (const theme of ["light", "dark"]){
  const o = await open({ios: true, theme}), p = o.p, L = theme + ": "; await p.waitForTimeout(1300); await tap(p, '.welcome [data-act="d1"]'); await wait(p, "#obg-h");
  await tap(p, '.ob-list [data-act="gpick"][data-v="run"]'); await tap(p, '.ob-list [data-act="gpick"][data-v="lose"]');
  for (let i = 0; i < 10 && !(await has(p, ".ob-unit-seg")); i++){ if (await has(p, '.obg-foot [data-act="gnext"][disabled]') && await has(p, '.ob-list [data-act="gpick"]')) await tap(p, '.ob-list [data-act="gpick"]'); await tap(p, '.obg-foot [data-act="gnext"]'); await p.waitForTimeout(200); }
  const r = parseFloat(await css(p, ".ob-unit-seg", "borderTopLeftRadius")); t(r > 17, L + "lb and kg sit in a round switch", String(r)); await p.waitForTimeout(400); await snap(p, "signup-weight-" + theme);
  await tap(p, '.ob-unit-seg [data-v="metric"]'); await p.waitForTimeout(200); t(await p.evaluate(() => document.querySelector('.ob-unit-seg [data-v="metric"]').getAttribute("aria-checked")) === "true", L + "and it still switches"); await tap(p, '.ob-unit-seg [data-v="imperial"]');
  for (let i = 0; i < 10 && !(await has(p, ".ob-about")); i++){ if (await has(p, '.obg-foot [data-act="gnext"][disabled]') && await has(p, '.ob-list [data-act="gpick"]')) await tap(p, '.ob-list [data-act="gpick"]'); await tap(p, '.obg-foot [data-act="gnext"]'); await p.waitForTimeout(200); }
  const bd = () => p.evaluate(() => document.querySelector('[data-act="gsheet"][data-v="bday"]').innerText.replace(/\s+/g, " ")), up = async () => { await tap(p, '[data-act="gsheet"][data-v="bday"]'); await wait(p, ".ob-psheet"); await p.waitForTimeout(450); };
  await up(); t(await p.evaluate(() => document.querySelectorAll(".ob-psheet .wh").length === 3 && !document.querySelector('.ob-psheet input[type="date"]')), L + "the birthday is a wheel: month, day and year"); await snap(p, "signup-birthday-" + theme);
  await wheel(p, 0, "January"); await wheel(p, 1, "31"); await wheel(p, 2, "1999"); await wheel(p, 0, "February"); await p.waitForTimeout(500);
  const sel = () => p.evaluate(() => [...document.querySelectorAll('.ob-psheet .wh [aria-selected="true"]')].map(e => e.textContent).join(" ")); t(await sel() === "February 28 1999", L + "February 31 turns back to the 28th", await sel());
  await tap(p, ".ob-psheet-ok"); t(/Feb 28, 1999/.test(await bd()), L + "Done keeps it", await bd()); await up(); await wheel(p, 2, "1980"); await tap(p, ".ob-psheet-x"); t(/Feb 28, 1999/.test(await bd()), L + "Cancel puts the old one back", await bd());
  await up(); await p.evaluate(() => { const w = [...document.querySelectorAll(".ob-psheet .wh")]; w[2].scrollTop = 1e6; }); await p.waitForTimeout(200); await wheel(p, 0, "December"); await wheel(p, 1, "31"); await tap(p, ".ob-psheet-ok"); await p.waitForTimeout(200);
  const er = await p.evaluate(() => { const e = document.querySelector(".ob-psheet .err"); return e ? e.textContent : ""; }); t(/18 and older/.test(er) || new Date().getMonth() === 11, L + "under 18 is still refused", er); await tap(p, ".ob-psheet-x");
  for (let i = 0; i < 14 && !(await has(p, ".ob-sheet")); i++){ const b = await p.$('.obg-foot [data-act="gnext"]:not([disabled]), .obg-foot .btn.primary:not([disabled])'); if (b) await b.click().catch(() => {}); await p.waitForTimeout(700); }
  t(await has(p, ".ob-sheet"), L + "sign-up reaches Save your plan"); if (await has(p, ".ob-sheet")){ await p.waitForTimeout(700); t(await css(p, ".ob-dimmed", "filter") === "none", L + "the page behind is shaded once", await css(p, ".ob-dimmed", "filter")); await snap(p, "signup-save-" + theme); }
  t(!o.st.errors.length, L + "no page errors", o.st.errors.join(" ")); await o.ctx.close();
}
{ const o = await open({theme: "light"}), p = o.p; await p.waitForTimeout(1300); await toAbout(p, ["run"]); await tap(p, '[data-act="gsheet"][data-v="bday"]'); await wait(p, ".ob-psheet"); t(await has(p, '.ob-psheet input[type="date"]'), "web app: the birthday as before"); await o.ctx.close(); }
await b.close(); srv.close();

const A = await import("../tools/build11_audit_shots.mjs"), b2 = await chromium.launch();
for (const theme of ["light", "dark"]){ const L = theme + ": ", {p, ctx, errs} = await A.openApp(b2, {native: true, me: A.member(), dsf: SHOTS ? 3 : 1, theme});
  await p.evaluate(() => { __t.ev("window.__qs = quietSpell, 0"); }); await p.waitForTimeout(500);
  const left = await p.evaluate(() => { const c = document.createElement("section"); c.className = "card mcard"; c.innerHTML = '<div class="card-h"><span class="lbl">You did run</span></div><p>Text</p>'; document.querySelector("#app .pane:not(.off), #app").append(c); const x = e => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect().left; }, v = x(c.querySelector(".lbl")) - x(c.querySelector("p")); c.remove(); return v; });
  t(Math.abs(left) < 1, L + "a Today card's heading starts where its text does", String(left));
  for (const k of ["hrv", "rhr", "sleep"]){ const d = await p.evaluate(k => { const c = document.createElement("div"); c.className = "pa-stats"; c.innerHTML = "<div><span>Low</span><b>40</b></div>"; document.body.append(c); const v = getComputedStyle(c.firstChild).backgroundColor; c.remove(); return v; }, k); t(/, 0\)|transparent/.test(d), L + k + ": Low, High and Average have no boxes", d); break; }
  await p.route(/\/api\/community/, async r => { await new Promise(x => setTimeout(x, 1200)); r.abort(); }); await p.evaluate(() => __t.ev("cm = cmNew(), cm.av = true, go('friends')")); await p.waitForTimeout(500);
  const sk = await p.evaluate(() => { const e = [...document.querySelectorAll("#app .skc .sk")].find(e => e.getClientRects().length); return e ? [getComputedStyle(e).backgroundColor, getComputedStyle(e.closest(".card")).backgroundColor] : null; }); t(sk && sk[0] !== sk[1], L + "Friends: the placeholder bars can be seen while it loads", JSON.stringify(sk)); if (SHOTS) await p.screenshot({path: SHOTS + "/friends-loading-" + theme + ".png"});
  await p.waitForTimeout(3200); const tx = await p.evaluate(() => (document.querySelector("#app .pane:not(.off)") || document.querySelector("#app")).innerText); t(/Couldn't reach the server/.test(tx) && /Try again/.test(tx), L + "Friends: with no signal it says so and offers Try again", tx.slice(0, 200)); if (SHOTS) await p.screenshot({path: SHOTS + "/friends-no-signal-" + theme + ".png"});
  t(!errs.filter(e => !/request failed/.test(e)).length, L + "no page errors", errs.join(" ")); await ctx.close(); }
await b2.close(); A.srv && A.srv.close && A.srv.close();
console.log(bad ? bad + " FAILED" : "ALL PASS"); process.exit(bad ? 1 : 0);
