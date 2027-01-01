// The paywall shows what the member just tried to use (Dec 22, 2026, Matthew: "when someone who is on the free plan hits it, it comes up with
// the paywall and shows something representing what the user tried to use that was pro").
//   1. Every Pro feature named anywhere in the app or sent by the server has its own top in PW_TOP (index.html). A new Pro limit without
//      one fails here, before it ships.
//   2. Every top really draws, on the iPhone and on the website, in Dark and Light, on a small phone and with larger text: a headline, a picture,
//      nothing off the screen, no "undefined", and never the paces, calories or carbs that Pro sells.
//   3. The recovery top is true for every kind of plan, for rest days, for someone with no score, and for someone with no plan yet.
//   4. Taps that used to do nothing or show only an error now open the right paywall.
// Fake member, no live API.   node tests/paywall_tops.mjs   (SHOTS=<folder> saves the pictures)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const here = path.dirname(new URL(import.meta.url).pathname), root = path.resolve(process.env.ROOT || path.join(here, "..")), SHOTS = process.env.SHOTS || "";
let bad = 0; const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) bad++; };

/* 1. the list */
const html = fs.readFileSync(path.join(root, "index.html"), "utf8"), api = fs.readFileSync(path.join(root, "api", "worker.js"), "utf8");
const block = html.slice(html.indexOf("const PW_TOP = {"), html.indexOf("const PW_GENERAL")), TOPS = [...block.matchAll(/^  (\w+): \["([^"]+)", "([^"]*)", (\w+)\]/gm)].map(m => ({k: m[1], h: m[2], fn: m[4]})), KEYS = TOPS.map(t => t.k);
const GENERAL = JSON.parse(/const PW_GENERAL = (\[[^\]]*\])/.exec(html)[1]);
const used = new Map(), saw = (f, where) => used.set(f, (used.get(f) || new Set()).add(where));
for (const m of html.matchAll(/\b(proAct|milesetLock|upgradeFeature|openPaywall|openWebUpgrade)\("(\w+)"/g)) saw(m[2], m[1]);
for (const m of html.matchAll(/\bproStop\(\w+, "(\w+)"\)/g)) saw(m[1], "proStop");
for (const m of html.matchAll(/\{k: "\w+", f: "(\w+)", h:/g)) saw(m[1], "the Pro card");
for (const m of html.matchAll(/data-act="(?:openpaywall|webupgrade)" data-f="(\w+)"/g)) saw(m[1], "a button");
for (const m of api.matchAll(/code: "PAYWALL", feature: "(\w+)"/g)) saw(m[1], "the server");
ok(used.size >= 10 && KEYS.length >= 10, "found the Pro features in the code (" + used.size + ") and their tops (" + KEYS.length + ")");
const none = [...used].filter(([f]) => !KEYS.includes(f) && !GENERAL.includes(f)).map(([f, w]) => f + " (" + [...w].join(", ") + ")");
ok(!none.length, "every Pro feature has its own top on the paywall" + (none.length ? ". Missing: " + none.join("; ") + ". Add it to PW_TOP in index.html" : ""));
ok(TOPS.every(t => t.h && html.includes("function " + t.fn + "(")) && new Set(TOPS.map(t => t.fn)).size === TOPS.length, "every top has a headline and a picture of its own");
// every limit the server sends for the Free plan points at a feature (a new limit must be added here, with its top)
const LIMIT = {auto_adjust: "ease", dynamic_fuel: "upgrade", fuel_extras: "carbload", watch_workouts: "watch_workouts", meal_prep: "mealplan", race_search: "race_search", max_devices: "devices", primary_device: "devices", paused_devices: "devices", history_days: "history", coach_week: "coach", limited: "upgrade", paywall_enabled: "upgrade"};
const lim = [...(/\n      limits: \{\n([\s\S]*?)\n      \},/.exec(api) || ["", ""])[1].matchAll(/^        (\w+)[:,]/gm)].map(m => m[1]);
ok(lim.length >= 10 && lim.every(k => LIMIT[k] && (KEYS.includes(LIMIT[k]) || GENERAL.includes(LIMIT[k]))), "every Free limit from the server has a top" + (lim.some(k => !LIMIT[k]) ? ". New: " + lim.filter(k => !LIMIT[k]).join(", ") : ""));
ok(!KEYS.some(k => /safe|injur|pain|sick|health/i.test(k)), "no safety rule is sold");
ok(!/upgradeFeature\([^)]*\).{0,40}(?:setInterval|visibilitychange)/.test(html), "nothing opens the paywall by itself");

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
const meOf = o => { o = o || {}; return {
  user: {id: "u1", name: "Alex Runner", email: "fit@example.com", terms_at: "2026-11-01T10:00:00Z", created: add(TODAY, -20), plan: "free", paywall: true},
  profile: o.noPlan ? null : {...BASE, ...(o.profile || {})},
  activities: [1, 3, 5, 8, 10, 12, 15, 17, 20, 23, 26].map(n => ({id: "a" + n, date: add(TODAY, -n), type: "run", name: "Morning run", mi: 3 + n % 4, minutes: 30 + 9 * (n % 5), distance_mi: 3 + n % 4, avg_hr: 148, source: "garmin"})),
  done: [], food: [], features: {ask: true}, ai: {available: true, on: true}, strava: {available: true, connected: false}, garmin: {available: true, connected: true, workouts: null, last_push: NOW, paused: !!o.paused},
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
  const {w = 393, h = 852, theme = "dark", native = true, big = 1, me, still = true, api: reply} = o;
  const ctx = await b.newContext({viewport: {width: w, height: h}, isMobile: true, hasTouch: true, deviceScaleFactor: SHOTS ? 2 : 1, colorScheme: theme, timezoneId: "America/New_York", locale: "en-US", serviceWorkers: "block", reducedMotion: still ? "reduce" : "no-preference"});
  await ctx.clock.setFixedTime(new Date(NOW));
  await ctx.addInitScript(({theme, products, native}) => {
    localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-theme", theme);
    ["hy-new", "hy-nonew", "hy-ftour"].forEach(k => localStorage.setItem(k, "9999")); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-actpop", JSON.stringify([1, 3, 5, 8].map(n => "a" + n)));
    window.__hap = 0;
    if (native) window.Capacitor = {isNativePlatform: () => true, getPlatform: () => "ios", Plugins: {MilesetStoreKit: {getProducts: async () => ({products}), purchase: async () => ({cancelled: true}), restorePurchases: async () => ({transactions: []})}, Haptics: {impact: async () => { window.__hap++; }, notification: async () => {}}}};
  }, {theme, products: PRODUCTS, native});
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
const hit = (p, d) => p.evaluate(d => { document.querySelectorAll(".back").forEach(x => x.remove()); const e = document.createElement("button"); Object.assign(e.dataset, d); e.hidden = true; document.body.append(e); e.click(); e.remove(); }, d);
const look = p => p.evaluate(() => { const s = [...document.querySelectorAll(".sheet.paywall")].pop(); if (!s) return null; const top = s.querySelector(".pwx"), r = e => e.getBoundingClientRect(), v = s.querySelector(".px-v");
  const btn = s.querySelector(".pw-dock .btn.primary"), bs = getComputedStyle(btn), W = innerWidth;
  const dot = document.createElement("i"); dot.style.cssText = "background:var(--accent)"; s.append(dot); const red = getComputedStyle(dot).backgroundColor; dot.remove();
  return {red, key: (top.className.match(/pwx-(\w+)/) || [])[1], h: s.querySelector("h2").textContent, txt: top.innerText, all: s.innerText, pic: v.getBoundingClientRect().height, art: !!v.querySelector("svg,img,.px-road,.px-bars,.px-chat,.px-live,.px-pace,.px-w"),
    off: [...s.querySelectorAll("*")].filter(e => { const x = r(e); return x.width && !e.closest("svg") && (x.left < -1 || x.right > W + 1); }).map(e => e.className || e.tagName).slice(0, 3),
    cut: [...top.querySelectorAll("b,small,span,p,h2,li")].filter(e => e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).display !== "inline").map(e => e.className + ":" + e.textContent.slice(0, 20)).slice(0, 3),
    btn: {size: parseFloat(bs.fontSize) / parseFloat(getComputedStyle(document.documentElement).fontSize) * 16, weight: bs.fontWeight, bg: bs.backgroundColor, color: bs.color, seen: r(btn).bottom <= innerHeight + 1 && r(btn).top > 0}, keep: /Keep Free/.test(s.innerText)}; });
const SELLS = /\/mi\b|\/km\b|min\/|pace \d|\d+ g carbs|cal target/i;   // the numbers Pro sells
const shot = async (p, n) => { if (SHOTS) await p.screenshot({path: path.join(SHOTS, n + ".png")}); };
try {
  /* the website's prices: two rows, one button, and the button starts exactly the plan that is picked (Dec 24, Boss's pick A) */
  for (const theme of ["dark", "light"]){
    let hold = null; const sent = [], p = await open({native: false, theme}), S = ".sheet.pw-web ", t = "website prices, " + theme + ": ";
    await p.route("**/api/billing/stripe/checkout", async r => { if (r.request().method() === "OPTIONS") return r.fulfill({status: 204, headers: {"access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*"}});
      sent.push(r.request().postDataJSON().plan); if (hold) await hold; return r.fulfill({status: 503, headers: {"access-control-allow-origin": "*"}, json: {error: "Try again in a minute."}}); });
    const now = () => p.evaluate(S => { const q = x => [...document.querySelectorAll(S + x)]; return {rows: q(".pw-plan").map(x => x.innerText.replace(/\s+/g, " ").trim()), on: q('.pw-plan[aria-checked="true"]').map(x => x.dataset.id).join(), btns: q(".pw-dock .btn").map(x => x.innerText.trim()), sum: q(".pw-dock .pw-sum")[0].innerText, act: q(".pw-go")[0].dataset.act, h: Math.min(...q(".pw-plan").map(x => x.getBoundingClientRect().height))}; }, S);
    await hit(p, {act: "webupgrade", f: "upgrade"}); let x = await now();
    ok(x.rows.length === 2 && /Yearly.*\$79\.99/.test(x.rows[0]) && /Monthly.*\$12\.99/.test(x.rows[1]) && x.on === "yearly" && x.btns.join() === "Start 7-day free trial" && x.h >= 44, t + "two prices with Yearly picked, one button " + JSON.stringify(x));
    ok(x.sum === "7 days of Mileset Pro free, then $79.99 a year. Cancel anytime.", t + "the line under the button says what comes after the trial");
    await p.click(S + ".pw-go"); await p.waitForFunction(S => !document.querySelector(S + ".pw-go").disabled, S); ok(sent.join() === "yearly", t + "the button starts Yearly, and works again after an error (" + sent + ")");
    await p.click(S + '.pw-plan[data-id="monthly"]'); x = await now(); ok(x.on === "monthly" && x.sum === "7 days of Mileset Pro free, then $12.99 a month. Cancel anytime.", t + "tapping Monthly changes the line, and starts nothing (" + sent + ")");
    let free; hold = new Promise(r => { free = r; }); await p.click(S + ".pw-go"); await p.waitForTimeout(150); await p.click(S + '.pw-plan[data-id="yearly"]'); x = await now();
    ok(sent.join() === "yearly,monthly" && x.on === "monthly", t + "the button starts Monthly, and the plan can't change while checkout opens (" + sent + ")"); free(); hold = null;
    await p.waitForFunction(S => !document.querySelector(S + ".pw-go").disabled, S); await p.click(S + '.pw-plan[data-id="yearly"]'); x = await now(); ok(x.on === "yearly" && x.act === "stripecheckout-yr" && /79\.99 a year/.test(x.sum), t + "and back to Yearly");
    await p.click(S + ".pw-see"); ok(await p.locator(S + ".pw-go").isVisible() && /79\.99 a year/.test((await now()).sum), t + "the Free and Pro table keeps the price by the button"); await p.click(S + ".pw-bar button");
    await p.click(S + ".pw-keep"); ok(await p.locator(S).count() === 0 && !p.errs.length, t + "Keep Free closes it " + p.errs.join()); await p.context().close();
  }

  const W = [{}, {w: 320, h: 568}, {big: 1.35}, {w: 320, h: 568, big: 1.35}, {w: 320, h: 568, big: 1.75}, {w: 375, h: 667, big: 1.75}, {big: 1.75}];
  for (const o of [...W.map(o => ({...o, native: true})), ...W.map(o => ({...o, native: false})), {w: 1280, h: 800, native: false}]){   // no two pieces of a price row touch, at any size (1.75 is the iPhone app's largest text)
    const p = await open(o), who = o.native ? "iPhone" : "website"; await hit(p, {act: o.native ? "openpaywall" : "webupgrade", f: "upgrade"}); await p.waitForTimeout(80);
    const bad = await p.evaluate(() => { const box = e => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect(); }, rows = [...document.querySelectorAll(".paywall .pw-plan")]; if (rows.length !== 2) return ["rows: " + rows.length];
      return rows.filter(x => { const w = x.getBoundingClientRect(), q = [...x.querySelectorAll(".pw-n, .pw-s, strong, .pw-t")].map(box); return q.some((a, i) => a.right > w.right || a.bottom > w.bottom + 1 || q.slice(i + 1).some(c => a.right > c.left - 4 && a.left < c.right + 4 && a.bottom > c.top + 1 && a.top < c.bottom - 1)); }).map(x => x.innerText); });
    if (SHOTS) await p.evaluate(() => document.querySelector(".paywall .pw-plans").scrollIntoView({block: "center"}));
    ok(!bad.length, who + " prices, " + (o.w || 393) + " wide" + (o.big ? ", text " + o.big + "x" : "") + ": name and price stay apart " + bad.join()); await shot(p, (o.native ? "app" : "web") + "-prices-" + (o.w || 393) + "-" + (o.big || 1)); await p.context().close();
  }

  /* 2. every top */
  for (const o of [{}, {theme: "light"}, {w: 320, h: 568}, {big: 1.35}, {w: 320, h: 568, big: 1.75}, {native: false}, {native: false, theme: "light"}]){
    const p = await open(o), tag = (o.native === false ? "website" : "iPhone") + " " + (o.w || 393) + " " + (o.theme || "dark") + (o.big ? " text " + o.big + "x" : ""), fails = [];
    for (const {k, h} of [...TOPS, {k: "upgrade", h: "Alex, your road to race day"}]){
      await hit(p, {act: o.native === false ? "webupgrade" : "openpaywall", f: k}); await p.waitForTimeout(o.native === false ? 40 : 60); const x = await look(p);
      if (!x) { fails.push(k + ": didn't open"); continue; }
      if (x.key !== (k === "upgrade" ? "road" : k) || x.h !== h) fails.push(k + ": shows " + x.key + ' "' + x.h + '"');
      if (!x.art || x.pic < 60) fails.push(k + ": no picture"); if (x.off.length) fails.push(k + ": off the screen " + x.off); if (x.cut.length) fails.push(k + ": cut off " + x.cut);
      if (/undefined|NaN|null|\[object/.test(x.txt)) fails.push(k + ": broken words"); if (!["food_photo"].includes(k) && SELLS.test(x.txt)) fails.push(k + ": shows a number Pro sells");
      if (x.btn.size < 19.9 || +x.btn.weight < 700 || x.btn.bg !== x.red || x.btn.color !== "rgb(255, 255, 255)" || !x.btn.seen) fails.push(k + ": button " + JSON.stringify(x.btn)); if (!x.keep) fails.push(k + ": no Keep Free"); if (!/Mileset Pro/.test(x.all)) fails.push(k + ": doesn't name Mileset Pro (Apple needs the subscription's title)");
      if (!o.w && !o.big) await shot(p, (o.native === false ? "web-" : "") + k + "-" + (o.theme || "dark")); else if (["ease", "devices", "mealplan"].includes(k)) await shot(p, (o.w && o.big ? "largest-" : o.w ? "small-" : "large-") + k);
    }
    ok(!fails.length && !p.errs.length, tag + ": all " + (TOPS.length + 1) + " tops draw what was tapped, with the red button in view" + (fails.length || p.errs.length ? ": " + fails.concat(p.errs).join(" | ") : ""));
    await p.context().close();
  }
  /* 3. true for everyone */
  const say = p => p.evaluate(() => ({when: [...document.querySelectorAll(".px-live small")].pop().textContent, n: document.querySelector(".px-n").textContent, u: document.querySelector(".px-big i").textContent, k: document.querySelector(".px-k").textContent, s: document.querySelector(".px-say").textContent, rec: +document.querySelector(".px-rec").textContent, lab: document.querySelector(".px-rl").textContent, src: !!document.querySelector(".px-src"), ex: !!document.querySelector(".px-live .px-ex")}));
  const seen = {};
  for (const [n, profile] of Object.entries({"half marathon": {}, "5K": {goal: "5k"}, HYROX: {goal: "hyrox"}, triathlon: {goal: "tri_olympic"}, cycling: {goal: "bike"}, swimming: {goal: "swim"}, "strength and walking": {goal: "everyday", raceDate: null}, "no race": {goal: "fitness", raceDate: null}, "weight loss": {goalWeight: 150, bodyGoal: "lose"}, kilometers: {units: "km"}})){
    const p = await open({me: meOf({profile, ...(n === "kilometers" ? {me: {settings: {tz: "America/New_York", units_pref: "metric"}}} : {})})}); await hit(p, {act: "openpaywall", f: "ease"}); await p.waitForTimeout(80);
    const x = seen[n] = await say(p), a = await look(p); await p.focus(".px-sl"); for (let i = 0; i < 12; i++) await p.keyboard.press("ArrowRight"); await p.waitForTimeout(300); const y = await say(p);
    ok((n !== "kilometers" || x.u === "km") && !x.ex && x.rec === 38 && y.rec === 98 && +y.n > +x.n && /^Worn out: Pro makes it (easy|lighter), /.test(x.s) && /stays as it is/.test(y.s) && !p.errs.length, n + ": " + x.when + ", " + y.n + " " + y.u + " (" + y.k + ") goes to " + x.n + " " + x.u + " (" + x.k + ")");
    if (["cycling", "swimming", "strength and walking"].includes(n)){ await hit(p, {act: "openpaywall", f: "upgrade"}); await p.waitForTimeout(80); const g = await look(p); ok(!/your runs/.test(g.txt) && /Missed days/.test(g.txt) && /your (road to race day|next \d+ weeks)$/.test(g.h), n + ": no running words on the general top (" + g.h + ")"); }
    if (n === "HYROX" || n === "swimming" || n === "strength and walking") await shot(p, "plan-" + n.split(" ")[0]);
    await p.context().close();
  }
  { const p = await open({me: meOf({low: true})}); await hit(p, {act: "openpaywall", f: "ease"}); await p.waitForTimeout(80); const x = await say(p); await shot(p, "low-today");
    ok(x.when === "Today" && x.lab === "Your recovery" && x.rec < 70, "a low score today: their own score (" + x.rec + ") and today's workout"); await p.context().close(); }
  { const p = await open({me: meOf({noScore: true, profile: {days: [0, 3, 5, 6], liftDays: [3], lifts: 1}})}); await hit(p, {act: "openpaywall", f: "ease"}); await p.waitForTimeout(80); const x = await say(p); await shot(p, "no-score");
    ok(x.src && x.lab === "Recovery" && x.when !== "Today", "no score, and a rest day: says where the score comes from, and shows " + x.when); await p.context().close(); }
  { const p = await open({me: meOf({noPlan: true}), wait: "body"}); await p.waitForTimeout(900); await hit(p, {act: "openpaywall", f: "ease"}); await p.waitForTimeout(80); const x = await say(p); await shot(p, "no-plan");
    ok(x.ex, "no plan yet: marked as an example"); await p.context().close(); }
  // moving: it plays once, stops under a finger, taps the phone lightly, and a plan tap doesn't restart it
  { const p = await open({still: false}); await hit(p, {act: "openpaywall", f: "ease"}); await p.waitForTimeout(500); const a = await say(p); await p.waitForTimeout(3600); const c = await say(p);
    ok(a.rec > 75 && c.rec === 38, "it plays by itself from recovered to worn out (" + a.rec + ", then " + c.rec + ")");
    const box = await p.locator(".px-sl").boundingBox(); await p.mouse.move(box.x + box.width * .38, box.y + 22); await p.mouse.down(); await p.mouse.move(box.x + box.width * .6, box.y + 22, {steps: 5}); await p.waitForTimeout(700); const m = await say(p); await p.mouse.move(box.x + box.width * .9, box.y + 22, {steps: 5}); await p.mouse.up(); await p.waitForTimeout(700); const d = await say(p);
    ok(Math.abs(m.rec - 60) <= 1 && /^A bit tired/.test(m.s) && d.rec > 88 && await p.evaluate(() => window.__hap) >= 2, "dragging moves it (" + m.rec + ", " + d.rec + ") with a light tap at each step");
    await p.evaluate(() => { document.querySelector(".px-sl").mark = 1; document.querySelector('[data-id="mileset_monthly"]').click(); }); await p.waitForTimeout(500);
    ok(await p.evaluate(() => document.querySelector(".px-sl").mark === 1 && document.querySelector('[data-id="mileset_monthly"]').getAttribute("aria-checked") === "true" && /\$12\.99 a month/.test(document.querySelector(".pw-sum").textContent)) && (await say(p)).rec === d.rec, "picking Monthly keeps the slider where it was");
    await p.evaluate(() => document.querySelector('[data-act="pwall"]').click()); await p.waitForTimeout(500); const t = await p.evaluate(() => ({tb: !!document.querySelector(".pw-tb").offsetHeight, hero: document.querySelector(".pwx").offsetHeight, buy: document.querySelector('[data-act="skbuy"]').offsetHeight})); await shot(p, "table");
    ok(t.tb && !t.hero && t.buy, "See everything opens Free and Pro side by side in the same sheet, button still there"); await p.evaluate(() => document.querySelector(".pw-bar button").click()); await p.waitForTimeout(100);
    ok(await p.evaluate(() => !!document.querySelector(".pwx").offsetHeight && !document.querySelector(".pw-tb").offsetHeight) && !p.errs.length, "Back returns to the slider" + p.errs.join()); await p.context().close(); }
  // their own question and photo come back on the top
  { const p = await open({api: u => u === "/api/ask" ? {status: 402, json: {error: "Used up", code: "PAYWALL", feature: "coach"}} : null}); await p.evaluate(() => { const e = document.createElement("button"); e.dataset.act = "askopen"; document.body.append(e); e.click(); e.remove(); }); await p.waitForTimeout(500);
    if (await p.locator("#ask-q").count()){ await p.fill("#ask-q", "Can I swap <b>Sunday</b> for Saturday?"); await p.evaluate(() => document.querySelector("#ask-q").form.requestSubmit()); await p.waitForTimeout(700); const x = await look(p); await shot(p, "coach-own");
      ok(x && x.key === "coach" && x.txt.includes("Can I swap <b>Sunday</b> for Saturday?") && !/Example/.test(x.txt), "the coach's top shows the question they just asked"); } else ok(false, "coach didn't open"); await p.context().close(); }

  /* 4. taps that did nothing, or showed only an error */
  const E402 = f => ({status: 402, json: {error: "That's part of Mileset Pro.", code: "PAYWALL", feature: f}});
  for (const native of [true, false]){
    const n = native ? "iPhone: " : "website: ", p = await open({native, me: meOf({paused: true}), api: (u, m) => m === "POST" && /import-key|apple\/setup|garmin\/start/.test(u) ? E402("devices") : u === "/api/mealplan" ? E402("mealplan") : null});
    const goes = async (label, want, tap) => { await p.evaluate(() => document.querySelectorAll(".back,.toast").forEach(x => x.remove())); await tap(); await p.waitForTimeout(450); const x = await look(p), t = await p.evaluate(() => (document.querySelector(".toast") || {}).textContent || ""); ok(x && x.key === want && !t, n + label + " opens the paywall on " + want + (x && x.key === want ? "" : " (got " + (x ? x.key : "nothing") + (t ? ', only the words "' + t + '"' : "") + ")")); };
    const go = async scr => { await hit(p, {act: "go", scr}); await p.waitForTimeout(350); };
    const click = s => p.evaluate(s => { const e = document.querySelector(s); if (!e) throw new Error("not on the screen: " + s); e.click(); }, s);
    await go("set-watch"); await goes("a paused device", "devices", async () => { await click('[data-act="dvopen"][data-id="garmin"]'); await p.waitForTimeout(300); await click('.sheet.dvs [data-f="devices"]'); });
    if (!native) await goes("Apple Health sync past the limit", "devices", () => hit(p, {act: "hsync"}));
    await goes("a 3 month weight chart", "history", () => hit(p, {act: "wtperiod", n: "90"}));
    await goes("a 4 month weight chart", "history", () => hit(p, {act: "wrange", n: "120"}));
    ok(!p.errs.length, n + "no errors" + p.errs.join()); await p.context().close(); }
  // Dec 24: a message sits in front of an open sheet (it used to be behind it, so nobody could read it)
  const msg = p => p.evaluate(() => { const t = document.querySelector(".toast"); if (!t) return null; const r = t.getBoundingClientRect(), e = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2), sh = document.querySelector(".back .sheet");
    return {txt: t.textContent, front: t.contains(e), sheet: !!sh, onScreen: r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth}; });
  { const SOON = "Paying on the website opens soon. You can keep using Free for now.", p = await open({native: false, api: u => u === "/api/billing/stripe/checkout" ? {status: 404, json: {error: SOON}} : null}); await hit(p, {act: "webupgrade", f: ""}); await p.waitForTimeout(450);
    await p.click('.sheet.pw-web [data-act="stripecheckout-yr"]'); await p.waitForTimeout(700); await shot(p, "pay-soon");
    const m = await msg(p); ok(m && m.txt === SOON && m.front && m.sheet, "website: the message after tapping a price can be read, in front of the sheet " + JSON.stringify(m)); await p.context().close(); }
  for (const o of [{}, {theme: "light"}, {w: 320, h: 568}]){ const p = await open(o), tag = "iPhone " + (o.w || 393) + " " + (o.theme || "dark"); await p.evaluate(() => { window.Capacitor.Plugins.MilesetStoreKit.purchase = async () => { throw new Error(""); }; });
    await hit(p, {act: "openpaywall", f: ""}); await p.waitForTimeout(450); await p.locator(".sheet.paywall .pw-dock .btn.primary").tap(); await p.waitForTimeout(700); await shot(p, "pay-failed-" + (o.w || 393) + "-" + (o.theme || "dark"));
    const m = await msg(p), buy = await p.evaluate(() => { const b = document.querySelector(".sheet.paywall .pw-dock .btn.primary"), t = document.querySelector(".toast"); if (!b || !t) return null; const x = b.getBoundingClientRect(), y = t.getBoundingClientRect(); return !(y.bottom > x.top && y.top < x.bottom) && !b.disabled; });
    ok(m && m.txt === "Purchase didn't go through." && m.front && m.sheet && m.onScreen, tag + ": a failed purchase says so, in front of the sheet " + JSON.stringify(m)); ok(buy, tag + ": and the buy button is free to tap again"); await p.context().close(); }
  // and the people who must never see it
  for (const [n, ent, limits] of [["a founding member", {tier: "founding", active: true, paywall: true}, {limited: false}], ["a paying member", {tier: "paid", active: true, paid: true, source: "apple", paywall: true}, {limited: false}], ["everyone before charging starts", {tier: "free", active: true, paywall: false}, {limited: false, paywall_enabled: false}]]){
    const me = meOf(); me.entitlement = {...me.entitlement, ...ent}; me.limits = {limited: false, auto_adjust: true, dynamic_fuel: true, watch_workouts: true, meal_prep: true, race_search: true, max_devices: null, paused_devices: [], history_days: null, coach_week: {used: 0, limit: 3, remaining: null, unlimited: true}, ...limits};
    const p = await open({me}); let any = 0; for (const s of ["settings", "set-watch", "myw", "p-fit", "t-body"]){ await hit(p, {act: "go", scr: s}); await p.waitForTimeout(120); any += await p.evaluate(() => document.querySelectorAll('.pro-lock,.ptag,.pro-btn,[data-act="openpaywall"]').length); }
    await hit(p, {act: "wtperiod", n: "365"}); await p.waitForTimeout(100); ok(!any && !await p.evaluate(() => !!document.querySelector(".sheet.paywall")), n + ": no lock, label or paywall anywhere"); await p.context().close(); }
} finally { await b.close(); srv.close(); }
console.log(bad ? bad + " FAILED" : "all good"); process.exit(bad ? 1 : 0);
