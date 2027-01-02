// The Mileset Pro box (Jan 1, 2027, Boss's pick "1 and 3 together"): a small button at the top of Today and a red card in Profile.
// Only members on Free see it: never founding, complimentary or paying members, and never before charging starts. It sits on
// Today and Profile only, says "Try" only when a free trial is there to try, and opens the paywall. Test members only.
//   node tests/pro_box.mjs        SHOTS=<dir> node tests/pro_box.mjs
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), ".."), SHOTS = process.env.SHOTS || "";
/* the app, with a fake member */
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".json": "application/json", ".woff2": "font/woff2"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html"; const f = path.join(root, p); if (!f.startsWith(root)){ r.writeHead(404); r.end(); return; }
  fs.readFile(f, (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); });
await new Promise(r => srv.listen(0, "127.0.0.1", r)); const ORIGIN = "http://127.0.0.1:" + srv.address().port;
const FONT_CSS = fs.readFileSync(path.join(root, "ios", "fonts", "fonts.css"), "utf8").replace(/url\(fonts\//g, "url(" + ORIGIN + "/ios/fonts/");
const TODAY = "2027-01-12", NOW = TODAY + "T14:00:00Z";   // a Tuesday, once charging is on
const add = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const BASE = {name: "Alex", goal: "half", raceDate: add(TODAY, 68), goalSec: 6300, weekly: 28, longest: 9, prDist: "10k", prSec: 2880, days: [0, 1, 3, 5, 6], longDay: 6, lifts: 2, liftDays: [1, 4], liftExp: "Some", ownWeek: 1,
  weight: 168, heightIn: 69, age: 31, sex: "f", start: add(TODAY, -15), built: add(TODAY, -15), pv: 4};
const FEATS = {ask: true, clean: true, nav: true, simple: true, calmstart: true, friends: true};
const meOf = o => { o = o || {}; return {
  user: {id: "u1", name: "Alex Runner", email: "fit@example.com", terms_at: "2026-11-01T10:00:00Z", created: add(TODAY, -20), plan: "free", paywall: true},
  profile: o.noPlan ? null : {...BASE, ...(o.profile || {})},
  activities: [1, 3, 5, 8, 10, 12, 15, 17, 20, 23, 26].map(n => ({id: "a" + n, date: add(TODAY, -n), type: "run", name: "Morning run", mi: 3 + n % 4, minutes: 30 + 9 * (n % 5), distance_mi: 3 + n % 4, avg_hr: 148, source: "garmin"})),
  done: [], food: [], features: FEATS, ai: {available: true, on: true}, strava: {available: true, connected: false}, garmin: {available: true, connected: true, workouts: null, last_push: NOW, paused: !!o.paused},
  devices: [{id: "oura", name: "Oura", brings: "Sleep, HRV and resting heart rate", available: true, connected: !!o.paused, paused: !!o.paused}, {id: "whoop", name: "WHOOP", brings: "Sleep, HRV and resting heart rate", available: true, connected: false}],
  checkins: o.noScore ? [] : [{date: TODAY, sleep_h: o.low ? 5.2 : 7.6, sleep_q: o.low ? 2 : 4, soreness: o.low ? 4 : 2, energy: o.low ? 1 : 4, stress: o.low ? 4 : 2}],
  weights: [40, 33, 26, 19, 12, 5, 1].map(n => ({date: add(TODAY, -n), lb: 168 + n / 20})),
  settings: {tz: "America/New_York", run_time: "07:00"},
  entitlement: {tier: "free", active: false, paid: false, source: null, expires_at: null, trial: false, paywall: true},
  limits: {limited: true, paywall_enabled: true, auto_adjust: false, dynamic_fuel: true, fuel_extras: false, watch_workouts: false, meal_prep: false, race_search: false, max_devices: 1, primary_device: "garmin", paused_devices: o.paused ? ["oura"] : [], history_days: 30, coach_week: {used: 3, limit: 3, remaining: 0, unlimited: false}},
  ...(o.me || {})}; };
const PRODUCTS = [{id: "mileset_monthly", displayPrice: "$12.99", price: 12.99, introTrialDays: 7, introEligible: true}, {id: "mileset_yearly", displayPrice: "$79.99", price: 79.99, introTrialDays: 7, introEligible: true}];
const b = await chromium.launch(); if (SHOTS) fs.mkdirSync(SHOTS, {recursive: true});
async function open(o){
  const {w = 393, h = 852, theme = "dark", native = true, big = 1, me, still = true, trial = true, api: reply} = o;
  const ctx = await b.newContext({viewport: {width: w, height: h}, isMobile: true, hasTouch: true, deviceScaleFactor: SHOTS ? 2 : 1, colorScheme: theme, timezoneId: "America/New_York", locale: "en-US", serviceWorkers: "block", reducedMotion: still ? "reduce" : "no-preference"});
  await ctx.clock.setFixedTime(new Date(NOW));
  await ctx.addInitScript(({theme, products, native}) => {
    localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-theme", theme);
    ["hy-new", "hy-nonew", "hy-ftour"].forEach(k => localStorage.setItem(k, "9999")); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-actpop", JSON.stringify([1, 3, 5, 8].map(n => "a" + n)));
    window.__hap = 0;
    if (native) window.Capacitor = {isNativePlatform: () => true, getPlatform: () => "ios", Plugins: {MilesetStoreKit: {getProducts: async () => ({products}), purchase: async () => ({cancelled: true}), restorePurchases: async () => ({transactions: []})}, Haptics: {impact: async () => { window.__hap++; }, notification: async () => {}}}};
  }, {theme, products: PRODUCTS.map(x => ({...x, introEligible: trial})), native});
  await ctx.route("**/*", r => { const u = new URL(r.request().url()); if (u.origin === ORIGIN) return r.continue();
    if (u.hostname === "fonts.googleapis.com") return r.fulfill({contentType: "text/css", body: FONT_CSS});
    if (u.pathname === "/api/me") return r.fulfill({json: me || meOf()});
    const x = reply && reply(u.pathname, r.request().method()); if (x) return r.fulfill(x);
    if (u.hostname.endsWith("workers.dev") || u.hostname.startsWith("api.")) return r.fulfill({json: {ok: true, items: [], list: []}});
    return r.abort(); });
  const p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
  try { const cdp = await ctx.newCDPSession(p); await cdp.send("Emulation.setSafeAreaInsetsOverride", {insets: h < 700 || !native ? {top: 0, bottom: 0} : {top: 59, bottom: 34}}); } catch {}
  await p.goto(ORIGIN + "/"); await p.waitForSelector(o.wait || "#tabbar:not([hidden])"); await p.evaluate(() => document.fonts.ready);
  if (big !== 1) await p.addStyleTag({content: "html{font-size:" + 100 * big + "%!important}"});
  await p.waitForTimeout(200); await p.evaluate(() => document.querySelectorAll(".back").forEach(x => x.remove()));
  return p;
}

const errs = [], t = (c, what) => { console.log((c ? "ok   " : "FAIL ") + what); if (!c) errs.push(what); };
const see = (p, s) => p.evaluate(s => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return r.width && getComputedStyle(e).display !== "none" && getComputedStyle(e).visibility !== "hidden" ? {l: r.left, r: r.right, w: r.width, h: r.height, tx: e.textContent.trim(), act: e.dataset.act} : null; }, s);
const go = async (p, sel) => { await p.evaluate(s => document.querySelector(s).click(), sel); await p.waitForTimeout(700); };
const tab = async (p, k) => { await p.evaluate(() => document.querySelectorAll(".back").forEach(x => x.remove())); const s = '#tabbar [data-tab="' + k + '"]';
  if (await p.evaluate(s => document.querySelector(s).inert, s)) await go(p, '#tabbar [aria-current="page"]');   // folded tabs on a small phone: open them first
  await go(p, s); await p.evaluate(() => document.querySelectorAll(".back").forEach(x => x.remove())); };
const profile = p => go(p, ".ibar-tab .pfav");
const ready = async p => { await p.waitForSelector("#splash", {state: "hidden", timeout: 15000}); await p.waitForTimeout(600); await p.evaluate(() => document.querySelectorAll(".back").forEach(x => x.remove())); };
const clash = p => p.evaluate(() => { const r = [...document.querySelectorAll(".ibar-tab .ibar-logo, .ibar-tab .getapp, .ibar-tab .hdr-act > button")].map(e => e.getBoundingClientRect()).filter(x => x.width).sort((a, b) => a.left - b.left);
  return r.some((x, i) => i && x.left < r[i - 1].right - 1) || r[r.length - 1].right > innerWidth || document.documentElement.scrollWidth > innerWidth; });
const SEEN = {tier: "free", active: false, paid: false, source: null, trial: false, paywall: true};
const run = [];
for (const [tag, o] of [["iPhone dark", {}], ["iPhone light", {theme: "light"}], ["small iPhone", {w: 320, h: 568}], ["larger text", {big: 1.35}], ["small iPhone, larger text", {w: 320, h: 568, big: 1.35}], ["website", {native: false, w: 900, h: 900, desk: true}]]) run.push((async () => {
  const p = await open(o); await ready(p);
  const b1 = await see(p, ".ibar-tab .trypro"); t(b1 && b1.tx === "Try Pro" && b1.h >= 44 && b1.w >= 44, tag + ": Today has the Try Pro button, 44 or taller");
  t(!(await clash(p)), tag + ": nothing in the top bar overlaps or runs off the screen");
  if (SHOTS) await p.screenshot({path: SHOTS + "/" + tag.replace(/\W+/g, "-") + "-today.png"});
  await go(p, ".ibar-tab .trypro"); t(await see(p, ".sheet.paywall"), tag + ": it opens the paywall");
  await p.evaluate(() => document.querySelectorAll(".back").forEach(x => x.remove()));
  await tab(p, "plan"); await p.waitForFunction(() => { const e = document.querySelector(".trypro"); return !e || getComputedStyle(e).visibility === "hidden"; }, null, {timeout: 5000}).catch(() => {}); t(!(await see(p, ".trypro")), tag + ": no Pro button on Plan");
  await tab(p, "today"); await profile(p);
  const c = await see(p, ".procard"); t(c && /Mileset Pro/.test(c.tx) && /Try it free/.test(c.tx) && c.l >= 16, tag + ": Profile has the red card");
  const pad = await p.evaluate(() => { const c = document.querySelector(".procard").getBoundingClientRect(), b = document.querySelector(".procard b").getBoundingClientRect(), e = document.querySelector(".procard em").getBoundingClientRect(); return Math.min(b.left - c.left, c.right - e.right, c.bottom - e.bottom); });
  t(pad >= 14, tag + ": its words and button keep away from the edges");
  if (SHOTS) await p.screenshot({path: SHOTS + "/" + tag.replace(/\W+/g, "-") + "-profile.png"});
  await go(p, ".procard"); t(await see(p, ".sheet.paywall"), tag + ": the card opens the paywall");
  await p.evaluate(() => document.querySelectorAll(".back").forEach(x => x.remove()));
  if (!o.desk && !o.w){ await go(p, '.pf-me[data-scr="set-acct"], .pf-me-go'); t(await see(p, '[data-act="skrestore"]'), tag + ": Restore purchases is still in Account"); }
  t(!p.errs.length, tag + ": no page errors " + p.errs.join()); await p.context().close(); })());
for (const [tag, o, extra] of [["trial already used", {trial: false}, {}], ["website, had Pro before", {native: false, w: 900, h: 900}, {entitlement: {...SEEN, source: "stripe"}}]]) run.push((async () => {
  const p = await open({...o, me: meOf({me: extra})}); await ready(p);
  t((await see(p, ".trypro"))?.tx === "Get Pro", tag + ": says Get Pro, not Try"); await profile(p);
  t(/Get Pro/.test((await see(p, ".procard"))?.tx || "") && !/free/i.test((await see(p, ".procard"))?.tx), tag + ": the card promises no free trial"); await p.context().close(); })());
const OPEN = {limited: false, paywall_enabled: true, auto_adjust: true, dynamic_fuel: true, fuel_extras: true};
for (const [tag, e, x] of [["founding", {tier: "founding", active: true, source: "founding", founding_no: 12}, {founding: 12}], ["complimentary", {tier: "comp", active: true, source: "comp"}], ["paying", {tier: "paid", active: true, paid: true, source: "apple", expires_at: "2027-06-01T00:00:00Z"}],
  ["creator gift", {tier: "referral", active: true, source: "referral", referral_free_until: "2027-02-01T00:00:00Z"}], ["before charging starts", {...SEEN, paywall: false}]]) for (const native of [true, false]) run.push((async () => {
  const who = tag + (native ? ", iPhone" : ", website"), p = await open({native, w: native ? 393 : 900, me: meOf({me: {entitlement: {...SEEN, ...e}, limits: {...OPEN, paywall_enabled: e.paywall !== false}, ...(x || {})}})}); await ready(p);
  const a = await see(p, ".trypro"); await profile(p); t(!a && !(await see(p, ".procard")), who + ": no Pro button and no card"); await p.context().close(); })());
await Promise.all(run); await b.close(); srv.close();
console.log(errs.length ? "\n" + errs.length + " failed" : "\nAll passed"); process.exit(errs.length ? 1 : 0);
