// iPhone paywall look (Dec 14 redesign, Matthew: "we should build it, I wanna see it. For light and dark mode"): opens the paywall as a
// free member on the iPhone app, with the App Store mocked to return the real plans, in Dark and in Light, at the smallest and a
// common iPhone size. Checks the two plans sit one under the other with Yearly picked, Save is worked out from the two prices, the trial
// reminder shows only with a trial, nothing runs off the screen, and the sheet slides up instead of popping in. Saves the pictures
// to e2e-shots/iphone-matrix/paywall (the Design checks run uploads that folder). Fake member, no live API.
//   node tests/paywall_look.mjs
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const here = path.dirname(new URL(import.meta.url).pathname);
const root = path.resolve(process.env.ROOT || path.join(here, ".."));
const SHOTS = path.join(process.env.SHOTS || "e2e-shots/iphone-matrix", "paywall");
let bad = 0; const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) bad++; };

const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".woff2": "font/woff2"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  const f = path.join(root, p); if (!f.startsWith(root)){ r.writeHead(404); r.end(); return; }
  fs.readFile(f, (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); });
await new Promise(r => srv.listen(0, "127.0.0.1", r)); const ORIGIN = "http://127.0.0.1:" + srv.address().port;
const FONT_CSS = fs.readFileSync(path.join(root, "ios", "fonts", "fonts.css"), "utf8").replace(/url\(fonts\//g, "url(" + ORIGIN + "/ios/fonts/");

const NOW = "2026-12-10T14:00:00Z", today = "2026-12-10";
const add = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const ME = {
  user: {id: "u1", name: "Alex Runner", email: "fit@example.com", terms_at: "2026-11-01T10:00:00Z", created: add(today, -20), plan: "free", paywall: true},
  profile: {name: "Alex", goal: "half", raceDate: add(today, 84), goalSec: 6300, weekly: 28, longest: 9, prDist: "10k", prSec: 2880, days: [0, 1, 3, 5, 6], longDay: 6,
    lifts: 2, liftDays: [1, 4], liftExp: "Some", ownWeek: 1, weight: 168, heightIn: 69, age: 31, sex: "f", start: add(today, -17), built: add(today, -17), pv: 3, peak: 40},
  activities: [1, 2, 4].map(n => ({id: "a" + n, date: add(today, -n), type: "Run", name: "Morning run", distance_mi: 4 + n, moving_sec: 2400, avg_hr: 148, source: "garmin"})),
  done: [], features: {}, strava: {available: true, connected: false}, garmin: {available: true, connected: true},
  checkins: [{date: today, sleep_h: 7.6, sleep_q: 4, soreness: 2, energy: 4, stress: 2}],
  settings: {tz: "America/New_York", run_time: "07:00"},
  entitlement: {tier: "free", active: false, paid: false, source: null, expires_at: null, trial: false, paywall: true},
  limits: {limited: true, paywall_enabled: true}
};
const PRODUCTS = eligible => [
  {id: "mileset_monthly", displayPrice: "$12.99", price: 12.99, introTrialDays: 7, introEligible: eligible},
  {id: "mileset_yearly", displayPrice: "$79.99", price: 79.99, introTrialDays: 7, introEligible: eligible}];

// hy-actpop: the Save run sheet counts as already seen. On a slow machine it opened late and covered the card being tapped.
const b = await chromium.launch();
fs.mkdirSync(SHOTS, {recursive: true});
try {
  for (const [w, h] of [[393, 852], [320, 568]]) for (const theme of ["dark", "light"]) for (const eligible of [true, false]){
    if (!eligible && w !== 393) continue;
    const tag = w + "x" + h + "-" + theme + (eligible ? "" : "-trial-used");
    const ctx = await b.newContext({viewport: {width: w, height: h}, isMobile: true, hasTouch: true, deviceScaleFactor: 3, colorScheme: theme,
      timezoneId: "America/New_York", locale: "en-US", serviceWorkers: "block"});
    await ctx.clock.setFixedTime(new Date(NOW));
    await ctx.addInitScript(({theme, products}) => {
      localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-theme", theme);
      localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-ftour", "1"); localStorage.setItem("hy-actpop", '["a1","a2","a4"]');
      window.Capacitor = {isNativePlatform: () => true, getPlatform: () => "ios", Plugins: {
        MilesetStoreKit: {getProducts: async () => ({products}), purchase: async () => ({cancelled: true}), restorePurchases: async () => ({transactions: []})},
        Haptics: {impact: async () => {}, notification: async () => {}}}};
    }, {theme, products: PRODUCTS(eligible)});
    await ctx.route("**/*", r => { const u = new URL(r.request().url()); if (u.origin === ORIGIN) return r.continue();
      if (u.hostname === "fonts.googleapis.com") return r.fulfill({contentType: "text/css", body: FONT_CSS});
      if (u.pathname === "/api/me") return r.fulfill({json: ME});
      if (u.hostname.endsWith("workers.dev") || u.hostname.startsWith("api.")) return r.fulfill({json: {ok: true, items: [], list: []}});
      return r.abort(); });
    const p = await ctx.newPage(); const errs = [];
    p.on("pageerror", e => errs.push(e.message));
    try { const cdp = await ctx.newCDPSession(p); await cdp.send("Emulation.setSafeAreaInsetsOverride", {insets: h < 700 ? {top: 20, bottom: 0} : {top: 59, bottom: 34}}); } catch {}
    await p.goto(ORIGIN + "/"); await p.waitForSelector("#tabbar:not([hidden])"); await p.evaluate(() => document.fonts.ready);
    await p.evaluate(() => { document.querySelectorAll(".back").forEach(x => x.remove()); });
    // the app keeps its functions private, so open it the way a tap on "Upgrade to Mileset Pro" does
    await p.evaluate(() => { const e = document.createElement("button"); e.dataset.act = "openpaywall"; e.dataset.f = "upgrade"; e.hidden = true; document.body.append(e); e.click(); e.remove(); });
    // it slides up: halfway through, the sheet is still lower than where it ends
    await p.waitForTimeout(90);
    const mid = await p.evaluate(() => { const s = document.querySelector(".sheet.paywall"); return {anim: getComputedStyle(s).animationName, y: s.getBoundingClientRect().top}; });
    await p.waitForSelector('.sheet.paywall [data-act="skbuy"]:not([disabled])');
    await p.waitForTimeout(1300);
    const end = await p.evaluate(() => document.querySelector(".sheet.paywall").getBoundingClientRect().top);
    ok(mid.anim === "pw-up" && mid.y > end + 20, tag + ": the sheet slides up like an iPhone sheet (" + Math.round(mid.y) + " → " + Math.round(end) + ")");
    const st = await p.evaluate(() => {
      const q = s => document.querySelector(".sheet.paywall " + s), r = e => e.getBoundingClientRect();
      const yr = q('[data-id="mileset_yearly"]'), mo = q('[data-id="mileset_monthly"]');
      return {txt: document.querySelector(".sheet.paywall").innerText,
        side: yr && mo && Math.abs(r(yr).top - r(mo).top) < 2 && r(yr).right <= r(mo).left,
        yrOn: yr && yr.getAttribute("aria-checked") === "true", over: document.documentElement.scrollWidth > innerWidth + 1,
        offEdge: [...document.querySelectorAll(".sheet.paywall *")].filter(e => { const x = r(e); return x.width && (x.left < -1 || x.right > innerWidth + 1); }).map(e => e.className || e.tagName).slice(0, 3),
        buy: q('[data-act="skbuy"]').textContent};
    });
    ok(st.side && st.yrOn, tag + ": Yearly beside Monthly, Yearly picked (Jan 1, 2027)");
    ok(/\$79\.99/.test(st.txt) && /\$12\.99/.test(st.txt) && !/Save \d+%/.test(st.txt) && /\$6\.67 a month/.test(st.txt), tag + ": App Store prices and $6.67 a month shown, no Save sticker (Dec 21 design review)");
    // Free and Pro side by side one tap away, on a flat card in the page's own ink
    ok(await p.evaluate(() => { const i = [...document.querySelectorAll(".sheet.paywall .px-road i")]; return i.length > 8 && i.at(-1).className === "rc" && i.filter(x => x.className === "nw").length === 1; }) && /road to race day/.test(st.txt), tag + ": their own weeks up to race day are on top (Jan 1, 2027)");
    // no box around Back when a finger opened the table; a keyboard still gets one (Dec 24)
    const ring = () => p.evaluate(() => { const e = document.activeElement; return e.closest(".pw-bar, .pw-see") ? [e.textContent.trim().slice(0, 4), getComputedStyle(e).outlineStyle, e.style.outline] : null; });
    await p.locator(".sheet.paywall .pw-see").tap(); await p.waitForTimeout(150); const rT = await ring();
    await p.keyboard.press("Enter"); await p.waitForTimeout(150); await p.keyboard.press("Enter"); await p.waitForTimeout(150); const rK = await ring();
    ok(rT && rT[0] === "Back" && rT[1] === "none" && /none/.test(rT[2]) && rK && rK[0] === "Back" && rK[1] === "solid", tag + ": Back has no focus box after a tap, and has one from the keyboard " + JSON.stringify([rT, rK]));
    const tb = await p.evaluate(() => { const v = document.querySelector(".sheet.paywall .pw-tb"), h = document.querySelector(".sheet.paywall h2"), cs = getComputedStyle(v);
      const rows = [...v.querySelectorAll('[role="row"]')].slice(1).map(r => ({name: r.querySelector('[role="rowheader"]').textContent.trim(), cells: [...r.querySelectorAll('[role="cell"]')].map(c => c.textContent.trim() || c.querySelector("svg").getAttribute("aria-label")), h: r.getBoundingClientRect().height}));
      return {bg: cs.backgroundColor, img: cs.backgroundImage, h2: getComputedStyle(h).color, rows}; });
    const reddish = c => { const m = c.match(/\d+/g) || []; return +m[0] > 200 && +m[1] < 120; };
    ok(!reddish(tb.bg) && tb.img === "none" && tb.h2 !== tb.bg, tag + ": flat table, readable heading");
    ok(/Free/.test(st.txt) && /Pro/.test(st.txt) && tb.rows.length === 9 && tb.rows.every(r => r.cells.length === 2 && r.cells[0] && r.cells[1] && r.name.length <= 26 && r.h < 48), tag + ": Free and Pro side by side, 9 one-line rows");
    ok(tb.rows.filter(r => r.cells[0] === "Yes").length === 2 && !tb.rows.some(r => r.cells[1] === "No"), tag + ": what stays free is shown as free");
    ok(!st.over && !st.offEdge.length, tag + ": nothing runs off the screen " + st.offEdge.join(", "));
    await p.evaluate(() => document.querySelector('.sheet.paywall .pw-bar [data-act="pwall"]').click()); await p.waitForTimeout(150);
    ok(/Restore purchases/.test(st.txt) && /Terms of Use/.test(st.txt) && /Privacy Policy/.test(st.txt) && /automatically renews unless canceled/i.test(st.txt) && /Cancel anytime/.test(st.txt), tag + ": Restore, Terms, Privacy, renewal terms and Cancel anytime shown");
    if (eligible){
      ok(/Start 7-day free trial/.test(st.buy) && /7 days of Mileset Pro free, then \$79\.99 a year\. We'll remind you 2 days before it ends\. Cancel anytime/.test(st.txt), tag + ": trial button, and one sentence says what the trial does and costs (it replaced the timeline, Jan 1, 2027)");
    } else {
      ok(/Subscribe/.test(st.buy) && !/free trial|remind you/i.test(st.txt), tag + ": trial already used: no trial and no reminder promised");
    }
    ok(!errs.length, tag + ": no page errors " + errs.join("; "));
    await p.screenshot({path: path.join(SHOTS, "paywall-v2-" + tag + ".png")});
    // the bottom of the sheet too, where Apple's terms sit
    await p.evaluate(() => { const s = document.querySelector(".sheet.paywall"); s.scrollTop = s.scrollHeight; });
    await p.waitForTimeout(150);
    await p.screenshot({path: path.join(SHOTS, "paywall-v2-" + tag + "-bottom.png")});
    // picking Monthly re-draws the sheet without replaying the opening animation
    await p.evaluate(() => { document.querySelectorAll(".sheet.paywall :is(.pw-plan, .px-road, .pw-dock .btn)").forEach(x => { x.mark = 1; }); });
    await p.click('.sheet.paywall [data-id="mileset_monthly"]'); await p.waitForTimeout(250);
    ok(await p.evaluate(() => [...document.querySelectorAll(".sheet.paywall :is(.pw-plan, .px-road, .pw-dock .btn)")].every(x => x.mark) && getComputedStyle(document.querySelector('.sheet.paywall [data-id="mileset_monthly"]'), "::after").opacity > 0), tag + ": nothing is drawn again, so the pick fades over");
    const mo = await p.evaluate(() => ({on: document.querySelector('.sheet.paywall [data-id="mileset_monthly"]').getAttribute("aria-checked"),
      first: document.querySelector(".sheet.paywall").classList.contains("pw-first"), sum: document.querySelector(".sheet.paywall .pw-sum").textContent}));
    ok(mo.on === "true" && !mo.first && /\$12\.99 a month/.test(mo.sum), tag + ": tapping Monthly picks it and the terms follow ($12.99/month)");
    await ctx.close();
  }
  // Pro features stay in view with a small lock, and a tap opens the paywall with a line about that feature
  for (const theme of ["dark", "light", "founding"]){
    const founding = theme === "founding", tag = founding ? "lock-393x852-founding" : "lock-393x852-" + theme;
    const ctx = await b.newContext({viewport: {width: 393, height: 852}, isMobile: true, hasTouch: true, deviceScaleFactor: 3, colorScheme: founding ? "dark" : theme,
      timezoneId: "America/New_York", locale: "en-US", serviceWorkers: "block"});
    await ctx.clock.setFixedTime(new Date(NOW));
    await ctx.addInitScript(({theme, products}) => {
      localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-theme", theme);
      localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-ftour", "1"); localStorage.setItem("hy-actpop", '["a1","a2","a4"]');
      window.Capacitor = {isNativePlatform: () => true, getPlatform: () => "ios", Plugins: {
        MilesetStoreKit: {getProducts: async () => ({products}), purchase: async () => ({cancelled: true}), restorePurchases: async () => ({transactions: []})},
        Haptics: {impact: async () => {}, notification: async () => {}}}};
    }, {theme: founding ? "dark" : theme, products: PRODUCTS(true)});
    // Founding 100 (and any paid member) have no limits, so nothing shows a lock for them
    const ME2 = founding ? {...ME, user: {...ME.user, plan: "founding"}, entitlement: {tier: "founding", active: true, paid: true, source: "founding", expires_at: null, trial: false, founding_no: 12, paywall: true},
      limits: {limited: false, paywall_enabled: true, dynamic_fuel: true, auto_adjust: true, watch_workouts: true, meal_prep: true, race_search: true, history_days: null, max_devices: null, coach_week: {used: 0, limit: 3, remaining: null, unlimited: true}}} : {...ME, limits: {limited: true, paywall_enabled: true, dynamic_fuel: true, fuel_extras: false, auto_adjust: false, watch_workouts: false, meal_prep: false, race_search: false, history_days: 30, max_devices: 1, coach_week: {used: 0, limit: 3, remaining: 3, unlimited: false}}};
    await ctx.route("**/*", r => { const u = new URL(r.request().url()); if (u.origin === ORIGIN) return r.continue();
      if (u.hostname === "fonts.googleapis.com") return r.fulfill({contentType: "text/css", body: FONT_CSS});
      if (u.pathname === "/api/me") return r.fulfill({json: ME2});
      if (u.hostname.endsWith("workers.dev") || u.hostname.startsWith("api.")) return r.fulfill({json: {ok: true, items: [], list: []}});
      return r.abort(); });
    const p = await ctx.newPage(); const errs = [];
    p.on("pageerror", e => errs.push(e.message));
    try { const cdp = await ctx.newCDPSession(p); await cdp.send("Emulation.setSafeAreaInsetsOverride", {insets: {top: 59, bottom: 34}}); } catch {}
    await p.goto(ORIGIN + "/"); await p.waitForSelector("#tabbar:not([hidden])"); await p.evaluate(() => document.fonts.ready);
    await p.evaluate(() => { document.querySelectorAll(".back").forEach(x => x.remove()); });
    await p.evaluate(() => { const s = document.getElementById("splash"); if (s) s.remove(); });   // the fixed test clock keeps the opening logo up
    await p.evaluate(scr => { const e = document.createElement("button"); e.dataset.act = "go"; e.dataset.scr = scr; e.hidden = true; document.body.append(e); e.click(); e.remove(); }, founding ? "fuel" : "meals");
    if (founding){
      await p.waitForTimeout(1500);
      const st = await p.evaluate(() => ({locks: document.querySelectorAll(".rec.pro-lock, .abtn.pro-btn").length, title: /Food targets/.test(document.body.innerText) ? "Food targets" : ""}));
      ok(st.locks === 0 && /Food targets/.test(st.title), tag + ": a Founding 100 member sees no locks " + JSON.stringify(st));
      ok(!errs.length, tag + ": no page errors " + errs.join("; "));
      await ctx.close(); continue;
    }
    await p.waitForSelector(".rec.pro-lock", {timeout: 8000}).catch(() => {});
    const lk = await p.evaluate(() => { const l = document.querySelector(".rec.pro-lock"); if (!l) return null; l.scrollIntoView({block: "center"});
      return {tag: l.tagName, act: l.dataset.act, f: l.dataset.f, svg: !!l.querySelector(".pl-ic svg"), pro: (l.querySelector(".pl-pro") || {}).textContent, txt: l.textContent, h: l.getBoundingClientRect().height}; });
    ok(lk && lk.tag === "BUTTON" && lk.act === "openpaywall" && lk.f === "mealplan" && lk.svg && lk.pro === "Pro" && lk.h >= 44, tag + ": Meal prep shows with a lock and Pro, as one tap target " + JSON.stringify(lk && {f: lk.f, h: Math.round(lk.h)}));
    await p.waitForTimeout(200);
    await p.screenshot({path: path.join(SHOTS, "paywall-v2-" + tag + ".png")});
    if (lk){
      // a just-synced workout's sheet can open late, even between closing it and the tap: close it again and tap once more
      for (let i = 0; ; i++){
        await p.evaluate(() => { document.querySelectorAll(".back").forEach(x => x.remove()); });
        try { await p.click(".rec.pro-lock", {timeout: 3000}); break; } catch (e){ if (i >= 3) throw e; }
      }
      await p.waitForSelector('.sheet.paywall [data-act="skbuy"]:not([disabled])', {timeout: 8000}).catch(() => {});
      await p.waitForTimeout(1300);
      const why = await p.evaluate(() => { const e = [...document.querySelectorAll(".sheet.paywall h2")].pop(); return e ? {t: e.textContent, c: getComputedStyle(e).color} : null; });
      ok(why && /Your week of meals/.test(why.t), tag + ": the tap opens the paywall with a line about that feature");
      await p.screenshot({path: path.join(SHOTS, "paywall-v2-" + tag + "-open.png")});
    }
    ok(!errs.length, tag + ": no page errors " + errs.join("; "));
    await ctx.close();
  }
} finally { await b.close(); srv.close(); }
console.log(bad ? bad + " failed" : "ALL PASS"); process.exit(bad ? 1 : 0);
