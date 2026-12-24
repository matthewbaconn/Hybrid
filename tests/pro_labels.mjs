// The small "Pro" label (Dec 22, 2026; Boss: "Yes, add the labels"): what only Pro has says so where it's described, once charging is on.
// Shown to a Free member and, at sign-up, when the server says charging is on. Never before that, never to a Founding or paying member,
// and never on something that stays free (food log, race fueling, weather, time off, the safety rules). Made-up members, no live API.
//   node tests/pro_labels.mjs            SHOTS=<folder> saves the pictures
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(process.env.ROOT || path.join(path.dirname(new URL(import.meta.url).pathname), ".."));
const SHOTS = process.env.SHOTS || ""; if (SHOTS) fs.mkdirSync(SHOTS, {recursive: true});
let bad = 0; const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) bad++; };
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".woff2": "font/woff2"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  const f = path.join(root, p); if (!f.startsWith(root)){ r.writeHead(404); r.end(); return; }
  fs.readFile(f, (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); });
await new Promise(r => srv.listen(0, "127.0.0.1", r)); const ORIGIN = "http://127.0.0.1:" + srv.address().port;
const FONT_CSS = fs.readFileSync(path.join(root, "ios", "fonts", "fonts.css"), "utf8").replace(/url\(fonts\//g, "url(" + ORIGIN + "/ios/fonts/");

const NOW = "2027-01-06T14:00:00Z", today = "2027-01-06";
const add = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const OFF = {auto_adjust: false, dynamic_fuel: false, watch_workouts: false, meal_prep: false, race_search: false, max_devices: 1, history_days: 30, coach_week: {used: 0, limit: 3, remaining: 3, unlimited: false}};
const WHO = {
  free: {entitlement: {tier: "free", active: false, paid: false, source: null, trial: false, paywall: true}, limits: {limited: true, paywall_enabled: true, ...OFF}},
  before: {entitlement: {tier: "free", active: false, paid: false, source: null, trial: false, paywall: false}},   // charging not on yet
  founding: {entitlement: {tier: "founding", active: true, paid: false, source: "founding", founding_no: 12, trial: false, paywall: true}, founding: 12},
  pro: {entitlement: {tier: "pro", active: true, paid: true, source: "apple", trial: false, paywall: true}}};
const ME = who => ({
  user: {id: "u1", name: "Alex Runner", email: "fit@example.com", terms_at: "2026-11-01T10:00:00Z", created: add(today, -20)},
  profile: {name: "Alex", goal: "half", raceDate: add(today, 84), goalSec: 6300, weekly: 28, longest: 9, prDist: "10k", prSec: 2880, days: [0, 1, 3, 5, 6], longDay: 6,
    lifts: 2, liftDays: [1, 4], liftExp: "Some", ownWeek: 1, weight: 168, heightIn: 69, age: 31, sex: "f", start: add(today, -17), built: add(today, -17), pv: 3, peak: 40},
  activities: [1, 2, 4].map(n => ({id: "a" + n, date: add(today, -n), type: "Run", name: "Morning run", distance_mi: 4 + n, moving_sec: 2400, avg_hr: 148, source: "garmin"})),
  done: [], features: {}, strava: {available: true, connected: false}, garmin: {available: true, connected: true, workouts: 0},
  checkins: [{date: today, sleep_h: 7.6, sleep_q: 4, soreness: 2, energy: 4, stress: 2}], settings: {tz: "America/New_York", run_time: "07:00"}, ...WHO[who]});
const b = await chromium.launch();
async function open(who, {theme = "dark", w = 393, h = 852, out = false, pay = true, scale = SHOTS ? 2 : 1, lose = false} = {}){
  const ctx = await b.newContext({viewport: {width: w, height: h}, isMobile: true, hasTouch: true, deviceScaleFactor: scale, colorScheme: theme, timezoneId: "America/New_York", locale: "en-US", serviceWorkers: "block"});
  await ctx.clock.install({time: new Date(NOW)});
  await ctx.addInitScript(({theme, out}) => { if (!out) localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-theme", theme); localStorage.setItem("hy-new", "9999");
    localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-ftour", "1"); localStorage.setItem("hy-actpop", '["a1","a2","a4"]');
    if (out){ localStorage.setItem("hp-intro-seen", "1"); sessionStorage.setItem("hp-intro-seen", "1"); } }, {theme, out});
  const st = {prof: null};
  await ctx.route("**/*", r => { const u = new URL(r.request().url()), m = r.request().method(); if (u.origin === ORIGIN) return r.continue();
    if (u.hostname === "fonts.googleapis.com") return r.fulfill({contentType: "text/css", body: FONT_CSS});
    if (!u.hostname.endsWith("workers.dev") && !u.hostname.startsWith("api.")) return r.abort();
    if (u.pathname === "/api/founding") return r.fulfill({json: {left: 0, max: 100, members: 120, ends: "2027-01-01", paywall: pay}});
    if (u.pathname === "/api/signup") return r.fulfill({json: {token: "t", user: {id: "u1", name: "Casey", email: "casey@example.com", terms_at: "2027-01-06"}}});
    if (u.pathname === "/api/profile" && m === "PUT"){ st.prof = JSON.parse(r.request().postData() || "{}").profile; return r.fulfill({json: {ok: true}}); }
    if (u.pathname === "/api/me") return r.fulfill({json: out ? {...ME(who), profile: st.prof, activities: [], checkins: [], garmin: {available: true, connected: false}} : lose ? {...ME(who), profile: {...ME(who).profile, goalWeight: 150}} : ME(who)});
    return r.fulfill({json: {ok: true, items: [], list: []}}); });
  const p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message)); p.on("dialog", d => d.dismiss());
  await p.goto(ORIGIN + "/"); await p.waitForSelector(out ? ".welcome h1" : "#tabbar:not([hidden])"); await p.evaluate(() => document.fonts.ready); await p.waitForFunction(() => !document.querySelector("#splash:not(.out)"), null, {timeout: 8000}).catch(() => {}); await p.waitForTimeout(SHOTS ? 1200 : 400);
  return p;
}
// the app keeps its functions private, so go places the way a tap does
const tap = async (p, d) => { await p.evaluate(d => { document.querySelectorAll(".back").forEach(x => x.remove()); const e = document.createElement("button"); Object.assign(e.dataset, d); e.hidden = true; document.body.append(e); e.click(); e.remove(); }, d); await p.waitForTimeout(700); };
const tags = p => p.evaluate(() => [...(document.querySelector(".back .sheet") || document).querySelectorAll(".ptag")].filter(e => e.checkVisibility({visibilityProperty: true, opacityProperty: true}) && !e.closest('[aria-hidden="true"],[inert]')).map(e => { const h = e.parentElement.cloneNode(true); h.querySelectorAll(".ptag").forEach(x => x.remove()); return h.textContent.trim(); }));
const fits = p => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1 && [...document.querySelectorAll(".ptag")].filter(e => e.offsetParent).every(e => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth + 1 && r.height < 30; }));
const shot = async (p, name, sel) => { if (!SHOTS) return; if (sel) await p.evaluate(s => { const e = document.querySelector(s); if (e) e.scrollIntoView({block: "center"}); }, sel); await p.waitForTimeout(250); await p.screenshot({path: path.join(SHOTS, name + ".png")}); };
const PLACES = [
  ["food", {act: "gotab", tab: "food"}, ["Meal prep", "Grocery list"], ".fz .mgrp .scards"],
  ["food log", {act: "go", scr: "fuel"}, ["Meal prep and grocery list"]],
  // Build 11 (#779): the More page is gone; Find a race sits under the week on Plan, meal prep at the bottom of Food
  ["plan", {act: "gotab", tab: "plan"}, ["Find a race"], "#plan-tools .ptag"],
  ["profile", {act: "profile"}, []],
  ["send to watch", {act: "swopen"}, ["Send to watch"]],
  ["whats new", {act: "wnopen"}, ["Low recovery days adjust themselves", "Strength that builds", "Food targets that follow your training", "Your week adjusts when you miss a day", "Send your plan to your watch"], ".wnew .ptag"],
  ["faq", {act: "go", scr: "faq"}, ["How do I find my race?"]],
  ["about", {act: "go", scr: "set-about"}, null]];
try {
  for (const [w, h, theme] of [[393, 852, "dark"], [393, 852, "light"], [320, 568, "dark"]]){
    const p = await open("free", {theme, w, h}), n = w + " " + theme;
    for (const [name, d, want, sel] of PLACES){
      await tap(p, d); const got = await tags(p);
      ok(want ? got.join("|") === want.join("|") : got.length === 2, n + ", Free: " + name + " labels " + (want ? want.join(", ") : "paces and training-day food") + (want && got.join("|") !== want.join("|") ? " GOT " + got.join("|") : ""));
      ok(await fits(p), n + ", Free: " + name + " fits the screen");
      if (w === 393) await shot(p, name.replace(/ /g, "-") + "-" + theme, sel);
    }
    ok(!p.errs.length, n + ": no script errors " + p.errs.join(" ")); await p.context().close();
  }
  // losing weight: food targets that rise on training days are free, so nothing calls them Pro (Boss: "Yes, free for them")
  for (const lose of [true, false]){
    const p = await open("free", {lose}), n = lose ? "Free, losing weight" : "Free, not losing weight";
    await tap(p, {act: "go", scr: "set-about"}); const ab = await tags(p), at = await p.evaluate(() => document.querySelector(".about").textContent);
    ok(ab.length === (lose ? 1 : 2) && /what you burn in workouts/.test(at) === lose && /Targets that rise on training days/.test(at) === !lose, n + ": How Mileset works " + (lose ? "has no Pro label on food targets" : "labels them Pro"));
    await tap(p, {act: "wnopen"}); ok((await tags(p)).some(x => /^Food targets/.test(x)) === !lose, n + ": What's new"); if (lose) await shot(p, "losing-whats-new", ".wnew .ptag");
    await tap(p, {act: "go", scr: "fuel"}); const fu = await p.evaluate(() => ({lock: !!document.querySelector('.pro-lock[data-f="fuel"]'), t: document.querySelector("#app").innerText}));
    ok(fu.lock === !lose, n + ": the food target " + (lose ? "has no lock" : "shows the lock")); if (lose) await shot(p, "losing-food-target");
    await tap(p, {act: "webupgrade", f: ""}); await p.evaluate(() => document.querySelector(".pw-web .pw-see").click()); const row = await p.evaluate(() => { const r = [...document.querySelectorAll(".pw-tb [role=row]")].find(x => /Food follows/.test(x.textContent)); return r ? r.innerText.replace(/\s+/g, " ") : ""; });
    ok(row === "Food follows training Weight loss All goals", n + ": the Free and Pro table says " + row); ok(!p.errs.length, n + ": no script errors " + p.errs.join(" ")); await p.context().close();
  }
  for (const who of ["before", "founding", "pro"]){
    const p = await open(who); let n = 0;
    for (const [, d] of PLACES){ await tap(p, d); n += (await tags(p)).length; }
    ok(n === 0, who + ": no Pro label anywhere"); await p.context().close();
  }
  // sign-up: linking a second watch or app is Pro; one is free and says nothing
  for (const theme of ["dark", "light"]) for (const who of theme === "dark" ? ["free", "before"] : ["free"]){
    const p = await open(who, {out: true, theme, pay: who === "free"}), next = async () => { await p.click('.obg-foot [data-act="gnext"]'); await p.waitForTimeout(400); };
    await p.click('[data-act="d1"]'); await p.waitForSelector("#obg-h");
    await p.click('[data-act="gpick"][data-k="pick"][data-v="run"]'); await next();
    await p.click('[data-act="gpick"][data-k="goal"][data-v="half"]'); await next(); await next(); await next();   // race, how much they run now, about you
    await p.waitForSelector(".ob-sheet"); await p.click('[data-act="authemail"]'); await p.waitForSelector("#a-pass");
    await p.fill("#a-email", "casey@example.com"); await p.fill("#a-pass", "Mileset-Runner-11!"); await p.fill("#a-name", "Casey"); await p.check("#a-agree"); await p.click('#authform [type="submit"]');
    await p.waitForSelector(".ob-wear", {timeout: 15000});
    const pick = async v => { await p.click('[data-act="gpick"][data-k="wearable"][data-v="' + v + '"]'); await p.waitForTimeout(250); };
    await pick("garmin"); const one = (await tags(p)).length; await pick("oura"); const two = await tags(p);
    ok(one === 0 && two.length === (who === "free" ? 1 : 0), "sign-up " + theme + ", " + (who === "free" ? "charging on: one watch has no label, a second one says linking more is Pro" : "charging off: no label") + " (" + one + ", " + two.join("|") + ")");
    ok(await fits(p), "sign-up " + theme + ": fits the screen");
    if (who === "free") await shot(p, "sign-up-" + theme, ".ob-pnote");
    await p.context().close();
  }
  // the sample plan, before an account: follows the server's word on charging
  for (const pay of [true, false]){
    const p = await open("free", {out: true, pay}); await tap(p, {act: "sample"}); await tap(p, {act: "gotab", tab: "food"});
    ok((await tags(p)).join("|") === (pay ? "Meal prep|Grocery list" : ""), "sample plan, charging " + (pay ? "on: Food labels meal prep" : "off: no labels")); await p.context().close();
  }
} catch(e){ console.log("FAIL " + (e && e.stack || e)); bad++; }
await b.close(); srv.close();
console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
