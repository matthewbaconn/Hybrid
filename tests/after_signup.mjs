// After sign-up, version A, with purchase screen 2 (Dec 21, 2026, Matthew: "make a nicer one that also shows the found you 100 and
// it says I claim your spot beneath the 12997999 ... and then it ends January 1 so then the on boarding doesn't show that anymore").
//   node tests/after_signup.mjs        (CHROME=<path to chrome> to use an installed browser)
// 1 the Founding offer shows before the account with the days left to join and the real prices struck through,
//   in dark and light, no sideways scroll · 2 Claim opens the Save your plan sheet · 3 the offer stays when the 100 founding numbers are
//   gone or the count can't load, and goes on Jan 1 · 4 the trial step after the account is only for iPhone, with the paywall on, and never for
//   Founding, comp, a gift month or Pro · 5 the trial step draws the App Store paywall in place: Today / Day 5 / Day 7, selected
//   Yearly plan, Restore, Keep Free (which goes on) and no grab handle.
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
import {fileURLToPath} from "node:url";
const root = process.env.ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SHOTS = path.join(root, "docs", "after-signup"); fs.mkdirSync(SHOTS, {recursive: true});
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const PORT = 8247, BASE = "http://localhost:" + PORT + "/index.html";
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(PORT);
let bad = 0; const t = (ok, name, extra) => { console.log((ok ? "ok   " : "FAIL ") + name + (ok || !extra ? "" : "  (" + extra + ")")); if (!ok) bad++; };
const b = await chromium.launch(process.env.CHROME ? {executablePath: process.env.CHROME} : {});

async function open(o = {}){
  const ctx = await b.newContext({viewport: {width: 393, height: 852}, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: o.light ? "light" : "dark", serviceWorkers: "block"});
  if (o.now) await ctx.clock.setFixedTime(new Date(o.now));
  const p = await ctx.newPage(); const st = {errors: [], prof: null, buys: 0};
  await p.addInitScript(o => { try { Object.defineProperty(Navigator.prototype, "webdriver", {get: () => false, configurable: true});
    localStorage.setItem("hy-theme", o.light ? "light" : "dark"); localStorage.setItem("hp-intro-seen", "1"); sessionStorage.setItem("hp-intro-seen", "1");
    if (o.ios) window.Capacitor = {isNativePlatform: () => true, getPlatform: () => "ios", Plugins: {
      MilesetHealthKit: {async isAvailable(){ return {available: true}; }, async requestAuthorization(){ return {granted: true}; }, async enableBackgroundDelivery(){ return {enabled: true}; },
        async syncData(){ return {tz: "America/New_York", workouts: [], sleep: [], hrv: [], rhr: [], days: []}; }},
      MilesetAppleAuth: {async authorize(){ return {identityToken: "apple.id.jwt", user: "001.apple", email: "casey@mileset.app", fullName: "Casey"}; }},
      MilesetStoreKit: {getProducts: async () => ({products: [
        {id: "mileset_monthly", displayPrice: "$12.99", price: 12.99, introTrialDays: 7, introEligible: true},
        {id: "mileset_yearly", displayPrice: "$79.99", price: 79.99, introTrialDays: 7, introEligible: true}]}),
        purchase: async () => ({cancelled: true}), restorePurchases: async () => ({transactions: []})},
      PushNotifications: {async checkPermissions(){ return {receive: "prompt"}; }, async requestPermissions(){ return {receive: "granted"}; }, async register(){ return {}; }, addListener(){ return {remove: async () => {}}; }},
      LocalNotifications: {async checkPermissions(){ return {display: "prompt"}; }, async requestPermissions(){ return {display: "granted"}; }, async schedule(){}, async cancel(){}},
      Haptics: {async notification(){}, async impact(){}, async selectionChanged(){}}}};
  } catch(e){} }, o);
  p.on("pageerror", e => st.errors.push(e.message));
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo|connect\.facebook|accounts\.google|appleid\.cdn/, r => r.abort());
  const user = {id: "ua1", name: "Casey", email: "casey@mileset.app", terms_at: "2026-12-18"};
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => { const u = new URL(r.request().url()), m = r.request().method(), raw = r.request().postData();
    if (u.pathname === "/api/founding") return o.founding === "fail" ? r.fulfill({status: 500, json: {error: "x"}}) : r.fulfill({json: o.founding || {left: 47, max: 100, members: 53, ends: "2027-01-01"}});
    if (u.pathname === "/api/auth/google/config") return r.fulfill({json: {client_id: "x.apps.googleusercontent.com", ios_client_id: "y.apps.googleusercontent.com"}});
    if (u.pathname === "/api/auth/apple") return r.fulfill({json: {token: "tok-as", user}});
    if (u.pathname === "/api/profile" && m === "PUT"){ try { st.prof = JSON.parse(raw).profile; } catch(e){} return r.fulfill({json: {ok: true}}); }
    if (u.pathname === "/api/me") return r.fulfill({json: {user, profile: st.prof, activities: [], health: [], food: [], push: {ios_ready: true, devices: 0},
      entitlement: Object.assign({tier: "free", active: false, paid: false, source: null, expires_at: null, trial: false, founding_no: null, paywall: false}, o.ent || {}),
      limits: {limited: !!(o.ent && o.ent.paywall), paywall_enabled: !!(o.ent && o.ent.paywall)}}});
    return r.fulfill({json: {ok: true}}); });
  await p.goto(BASE); await p.waitForSelector(".welcome h1");
  await p.waitForFunction(() => !document.querySelector("#splash:not(.out)"), null, {timeout: 8000}).catch(() => {});
  await p.evaluate(() => { const s = document.getElementById("splash"); if (s) s.remove(); });
  return {ctx, p, st};
}
const tap = (p, sel) => p.evaluate(s => { const n = document.querySelector(s); if (!n) throw new Error("missing " + s); n.click(); }, sel);
const has = async (p, sel) => (await p.locator(sel).count()) > 0;
const wait = (p, sel, ms = 8000) => p.waitForSelector(sel, {timeout: ms}).then(() => true, () => false);
const next = p => tap(p, '.obg-foot [data-act="gnext"]');
// welcome, run goal, no race, about you; then the offer or the Save your plan sheet
async function toEnd(p){
  await tap(p, '.welcome [data-act="d1"]'); await wait(p, "#obg-h");
  await tap(p, '[data-act="gpick"][data-k="pick"][data-v="run"]'); await next(p);
  await wait(p, '[data-act="gpick"][data-k="goal"]');
  await tap(p, '[data-act="gpick"][data-k="goal"][data-v="half"]'); await wait(p, "#g-rdate");
  await p.evaluate(() => { const d = new Date(); d.setDate(d.getDate() + 112); const e = document.getElementById("g-rdate"); e.value = d.toISOString().slice(0, 10); e.dispatchEvent(new Event("input", {bubbles: true})); });
  await next(p); await wait(p, "#g-miles"); await next(p); await wait(p, ".ob-about");
  await tap(p, '[data-act="gopen"][data-v="sex"]'); await tap(p, '[data-act="gpick"][data-k="sex"][data-v="m"]');
  await tap(p, '[data-act="gsheet"][data-v="height"]'); await wait(p, ".ob-psheet");
  await p.evaluate(() => { const [ft, inch] = document.querySelectorAll(".ob-psheet .wh"); ft.scrollTop = 36; inch.scrollTop = 360; }); await p.waitForTimeout(200); await tap(p, ".ob-psheet-ok");
  await p.waitForTimeout(200); await next(p);
  if (!await wait(p, ".obg-ready", 15000)) return "stuck before the plan"; await next(p);   // Jan 1, 2027: their real first week, before the account
  await Promise.race([wait(p, ".obg-offer"), wait(p, ".ob-sheet")]);
  return (await has(p, ".obg-offer")) ? "offer" : (await has(p, ".ob-sheet")) ? "sheet" : "stuck:" + (await p.evaluate(() => (document.querySelector("#obg-h") || {}).textContent));
}
const sideways = p => p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
const snap = async (p, f) => { await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(450); await p.screenshot({path: path.join(SHOTS, f)}); };
// Apple sign-up from the sheet, then the steps after the account until the trial step or Today
async function afterAccount(p){
  if (await has(p, ".obg-offer")){ await tap(p, ".ofr-cta"); }
  await wait(p, '.ob-sheet [data-act="appleauth"]');
  const agree = await p.$(".ob-sheet input[type=checkbox]"); if (agree) await agree.check().catch(() => {});
  await tap(p, '.ob-sheet [data-act="appleauth"]');
  await wait(p, ".ob-wear", 15000);
  await next(p);
  if (await wait(p, '[data-act="gahallow"]', 3000)) await tap(p, '[data-act="gahallow"]');
  if (await wait(p, '[data-act="gnotifallow"]', 3000)) await tap(p, '[data-act="gnotifallow"]');
  await Promise.race([wait(p, ".obg-pro .pw-inline .pw-plans", 8000), wait(p, "#tabbar:not([hidden])", 8000)]);
  return (await has(p, ".obg-pro")) ? "pro" : (await has(p, "#tabbar:not([hidden])")) ? "today" : "stuck:" + (await p.evaluate(() => (document.querySelector("#obg-h,#pw-h") || {}).textContent));
}

// 1 and 2: the offer, dark then light; Claim opens the sheet
for (const light of [false, true]){
  const o = await open({light, now: "2026-12-22T17:00:00Z"}), p = o.p, k = light ? "light" : "dark";
  const end = await toEnd(p);
  t(end === "offer", k + ": the Founding offer comes right before the account", end);
  if (end === "offer"){
    const tx = (await p.innerText(".obg-offer")).replace(/\s+/g, " ");
    t(/10 days left/.test(tx) && /Join before January 1/.test(tx) && /Join free for life/.test(tx) && /53 athletes already in/.test(tx) && !/100|spot/i.test(tx), k + ": open to everyone until Jan 1, days left and who's in, no limit", tx.slice(0, 160));
    t(/\$79\.99\/yr/.test(tx) && /\$12\.99\/mo/.test(tx) && /You pay \$0/.test(tx) && /Ends Jan 1/.test(tx), k + ": real prices struck through, You pay $0, Ends Jan 1");
    t(await p.locator(".ofr-price s").count() === 2, k + ": both prices are struck through");
    t(!(await sideways(p)), k + ": no sideways scroll");
    const fits = await p.evaluate(() => { const c = document.querySelector(".ofr-cta").getBoundingClientRect(); return c.bottom <= innerHeight && c.height >= 44; });
    t(fits, k + ": Claim is on screen and at least 44pt tall");
    await snap(p, "offer-" + k + ".png");
    await tap(p, ".ofr-cta");
    t(await wait(p, ".ob-sheet"), k + ": Claim opens Save your plan");
    t(await has(p, ".ob-dimmed .ob-week"), k + ": the sheet dims their own first week, not the offer");
  }
  t(o.st.errors.length === 0, k + ": no page errors", o.st.errors[0]); await o.ctx.close();
}

// 3: only the date closes it: member 101 and later see the same offer, and it's gone from Jan 1
for (const [name, opt, want] of [["all 100 founding numbers taken", {now: "2026-12-30T17:00:00Z", founding: {left: 0, max: 100, members: 120}}, "offer"], ["the count not loading", {now: "2026-12-30T17:00:00Z", founding: "fail"}, "offer"], ["the date past Jan 1", {now: "2027-01-02T15:00:00Z"}, "sheet"]]){
  const o = await open(opt); const end = await toEnd(o.p);
  t(end === want, "with " + name + ": " + (want === "offer" ? "the offer still shows" : "straight to Save your plan"), end);
  if (want === "offer" && end === "offer"){ const tx = (await o.p.innerText(".obg-offer")).replace(/\s+/g, " "); t(/2 days left/.test(tx) && !/spot|only 100|full/i.test(tx), "  and it says nothing about spots", tx.slice(0, 160)); 
    await tap(o.p, ".ofr-cta"); await wait(o.p, ".ob-sheet"); t(/Join before January 1\s*Free for life/.test(await o.p.innerText(".ob-sheet")), "  Save your plan says it too"); }
  t(o.st.errors.length === 0, name + ": no page errors", o.st.errors[0]); await o.ctx.close();
}

// 4 and 5: from Jan 1, on iPhone, a new free member gets the App Store trial right after the account; Founding never does
for (const light of [false, true]){
  const k = light ? "light" : "dark";
  const o = await open({ios: true, light, now: "2027-01-02T15:00:00Z", ent: {tier: "free", paywall: true}}), p = o.p;
  const end = await toEnd(p);
  t(end === "sheet", k + " Jan 2: no Founding offer after Jan 1", end);
  const step = await afterAccount(p);
  t(step === "pro", k + ": a free member on iPhone gets the trial step after the account", step);
  if (step === "pro"){
    await p.waitForSelector('.pw-inline [data-act="skbuy"]:not([disabled])', {timeout: 8000}).catch(() => {});
    const tx = (await p.innerText(".pw-inline")).replace(/\s+/g, " ");
    t(/Your first week is on us/.test(tx), k + ": inline paywall headline", tx.slice(0, 120));
    const top = await p.evaluate(() => { const x = document.querySelector(".pw-inline .pwx"); return x && {h: x.querySelector("h2").textContent, bars: x.querySelectorAll(".px-road i").length, foot: x.querySelector(".px-rl2").textContent}; });
    t(top && top.bars > 3 && /your (road to race day|next \d+ weeks)/i.test(top.h) && !/Example/.test(top.foot), k + ": the top is their own new plan, week by week", JSON.stringify(top));
    t(/7 days of Mileset Pro free, then \$79\.99 a year\. We'll remind you 2 days before it ends/.test(tx), k + ": what the trial does and costs, in one sentence", tx.slice(0, 260));
    t(!(await has(p, ".pw-inline .pw-grab")) && !(await has(p, ".pw-inline .pw-remind")), k + ": no grab handle, no second reminder line");
    t(await has(p, '.pw-inline [data-act="skrestore"]') && /Keep Free/.test(tx), k + ": Restore purchases and Keep Free");
    t(/Terms of Use \(EULA\)/.test(tx) && /Privacy Policy/.test(tx) && /automatically renews/.test(tx), k + ": Apple's renewal text, Terms and Privacy");
    t(await p.locator('.pw-inline .pw-plan[aria-checked="true"][data-id="mileset_yearly"]').count() === 1, k + ": Yearly is picked first");
    t(!(await sideways(p)), k + ": no sideways scroll");
    await p.waitForTimeout(1200);   // the road has finished rising
    const kf = await p.evaluate(() => { const e = document.querySelector(".pw-inline .pw-keep"), r = e.getBoundingClientRect(), i = document.querySelector(".pw-inline h2"); return Math.abs(r.left + r.right - innerWidth) < 4 && getComputedStyle(e).color === getComputedStyle(i).color; });
    t(kf, k + ": Keep Free is centered, in the text color");
    await snap(p, "trial-" + k + ".png");
    const off = await p.evaluate(() => [...document.querySelectorAll(".pw-inline .pwx, .pw-inline .px-v, .pw-inline .pw-plan, .pw-inline [data-act=skbuy]")].filter(e => { const r = e.getBoundingClientRect(); return r.left < -0.5 || r.right > innerWidth + 0.5; }).map(e => e.className + ":" + Math.round(e.getBoundingClientRect().left) + "-" + Math.round(e.getBoundingClientRect().right)));
    t(off.length === 0, k + ": the card, plans and button sit inside the screen", off.join());
    await tap(p, '.pw-inline [data-act="gnext"]');
    t(await wait(p, "#tabbar:not([hidden])", 8000), k + ": Keep Free goes straight into the app");
  }
  t(o.st.errors.length === 0, k + " trial: no page errors", o.st.errors[0]); await o.ctx.close();
}
for (const [name, ent] of [["Founding", {tier: "founding", active: true, paid: true, founding_no: 41, paywall: true}], ["the paywall off", {tier: "free", paywall: false}]]){
  const o = await open({ios: true, now: "2027-01-02T15:00:00Z", ent}); await toEnd(o.p);
  const step = await afterAccount(o.p);
  t(step === "today", "no trial step for " + name, step);
  t(o.st.errors.length === 0, name + ": no page errors", o.st.errors[0]); await o.ctx.close();
}
{ const o = await open({ent: {tier: "free", paywall: true}}); await toEnd(o.p); await tap(o.p, ".ofr-cta").catch(() => {});
  t(await wait(o.p, ".ob-sheet"), "web: the sheet opens (no App Store trial step on the web)"); await o.ctx.close(); }

await b.close(); srv.close();
console.log(bad ? bad + " failed" : "ALL AFTER-SIGNUP TESTS PASSED"); process.exit(bad ? 1 : 0);
