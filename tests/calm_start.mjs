// The beginning, as a brand-new member sees it (Dec 25, 2026). Boss: "make sure what we have right now in the beginning isn't overwhelming and
// feels like a legit app", and tips "gradually as you go through it, not all at one time". A made-up person, a mocked API, nothing live.
// Walks from the first screen to Today, then opens every tab, on the iPhone app and the website, and counts every stop on the way.
//   node tests/calm_start.mjs      SHOTS=<dir> saves 2x pictures    THEME=light    W=320 H=568    KIND=ios|web    B13=0 the held side    LIST=1 prints the stops
import {chromium} from "playwright"; import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(process.env.ROOT || path.join(path.dirname(new URL(import.meta.url).pathname), "..")), SH = process.env.SHOTS, W = +(process.env.W || 393), H = +(process.env.H || 852);
const T = {".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".json": "application/json", ".woff2": "font/woff2"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html"; const f = path.join(root, p); if (!f.startsWith(root)){ r.writeHead(404); return r.end(); }
  fs.readFile(f, (e, b) => { if (e){ r.writeHead(404); return r.end(); } r.writeHead(200, {"content-type": T[path.extname(p)] || "application/octet-stream"}); r.end(b); }); });
await new Promise(r => srv.listen(0, "127.0.0.1", r)); const URL_ = "http://localhost:" + srv.address().port + "/";
let bad = 0; const t = (c, m, x) => { console.log((c ? "ok   " : "FAIL ") + m + (c || x === undefined ? "" : " " + JSON.stringify(x))); if (!c) bad++; };
const NOW = process.env.NOW || "2027-01-06T15:00:00Z", b = await chromium.launch(), UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148";
const NATIVE = () => { const on = async () => ({remove: async () => {}}), S = window.__s = {push: 0, health: 0}; window.Capacitor = {isNativePlatform: () => true, getPlatform: () => "ios", Plugins: {
  MilesetHealthKit: {async isAvailable(){ return {available: true}; }, async requestAuthorization(){ S.health++; return {granted: true}; }, async enableBackgroundDelivery(){ return {enabled: true}; }, async syncData(){ return {tz: "America/New_York", workouts: [], sleep: [], hrv: [], rhr: [], days: []}; }, addListener: on},
  MilesetAppleAuth: {async authorize(){ return {}; }}, PushNotifications: {async checkPermissions(){ return {receive: S.push ? "granted" : "prompt"}; }, async requestPermissions(){ S.push++; return {receive: "granted"}; }, async register(){}, addListener: on},
  LocalNotifications: {async checkPermissions(){ return {display: "granted"}; }, async requestPermissions(){ return {display: "granted"}; }, async schedule(){}, async cancel(){}, addListener: on}, Haptics: {async notification(){}, async impact(){}}, App: {addListener: on}, Keyboard: {addListener: on, async setAccessoryBarVisible(){}}, StatusBar: {async setStyle(){}, async setBackgroundColor(){}}}}; };
/* a phone and its member: features held for Build 13 are on (B13=0: off), the server keeps settings, the plan and food */
export async function phone(kind, theme, o = {}){
  const ctx = await b.newContext({viewport: {width: o.w || W, height: o.h || H}, deviceScaleFactor: SH ? 2 : 1, isMobile: true, hasTouch: true, colorScheme: theme, timezoneId: "America/New_York", locale: "en-US", serviceWorkers: "block", ...(kind === "ios" ? {userAgent: UA} : {})}), p = await ctx.newPage(), st = o.st || {prof: null, set: {}, food: [], me: 0, puts: [], created: NOW};
  st.errs = []; p.on("pageerror", e => st.errs.push(e.message)); p.setDefaultTimeout(8000); await ctx.clock.install({time: new Date(o.now || NOW)});
  await ctx.addInitScript(([th, tok]) => { try { Object.defineProperty(Navigator.prototype, "webdriver", {get: () => false, configurable: true}); localStorage.setItem("hy-theme", th); localStorage.setItem("hp-intro-seen", "1"); sessionStorage.setItem("hp-intro-seen", "1"); if (tok) localStorage.setItem("hp-token", "tok"); } catch(e){} }, [theme, !!o.token]);
  if (process.env.LOOK) await ctx.addInitScript(l => { try { localStorage.setItem("hy-guide", l); } catch(e){} }, process.env.LOOK);
  if (kind === "ios") await ctx.addInitScript(NATIVE); else await ctx.addInitScript(() => { window.__s = {push: 0, health: 0}; Object.defineProperty(Notification, "permission", {get: () => window.__s.push ? "granted" : "default"}); Notification.requestPermission = async () => { window.__s.push++; return "granted"; }; });
  const on = process.env.B13 !== "0" && !o.held, F = Object.fromEntries(["autoshare", "raceplan", "effort", "nextmeal", "weekreview", "simple", "classes", "weekswap", "dragday", "eatplan", "longdays", "weekmix", "tabtips", "calmstart"].map(k => [k, on]));
  await p.route(/^https?:\/\/(?!localhost)/, r => { const q = r.request(), u = new URL(q.url()), m = q.method(); let d = {}; try { d = JSON.parse(q.postData() || "{}"); } catch(e){}
    if (!/workers\.dev|api\.milesetapp/.test(u.host)) return r.abort(); if (m !== "GET") st.puts.push([u.pathname, d]);
    if (u.pathname === "/api/founding") return r.fulfill({json: {left: 42, max: 100, members: 58, simple: on, eatplan: on, longdays: on}});
    if (u.pathname === "/api/signup") return r.fulfill({json: {token: "tok", user: {id: "u1", name: "Casey"}}});
    if (u.pathname === "/api/me") return r.fulfill({json: {user: {id: "u1", name: "Casey", email: "c@example.com", terms_at: "x", created: st.created}, profile: st.prof, activities: o.acts || [], done: o.done || [], food: st.food, checkins: [], weights: [], health: [], devices: [], settings: st.set, coach: true, ai: {on: true, asked: true, needs: false, available: true}, push: kind === "ios" ? {key: null, devices: 0, ios: 0, ios_push: false, ios_ready: true} : {key: "x", devices: 0}, garmin: {available: true, connected: false}, strava: {available: true, connected: false}, features: {friends: true, ask: true, source: true, rough: true, ...F}}});
    if (u.pathname === "/api/profile" && m === "PUT"){ st.prof = d.profile; return r.fulfill({json: {ok: true}}); }
    if (u.pathname === "/api/settings" && m === "PUT"){ st.set = {...st.set, ...d, ...(d.tips ? {tips: [...new Set([...(st.set.tips || []), ...d.tips])]} : {})}; return r.fulfill({json: {settings: st.set}}); }
    if (u.pathname === "/api/onboarding"){ const n = {...(st.set.onb || {})}; if (["meal", "gear", "start", "first"].includes(d.step)) n.s = d.step; if (d.step === "first" && d.act !== "seen" || d.step === "flow" && /^(close|done)$/.test(d.act)) n.done = "2027-01-06"; st.set.onb = n; return r.fulfill({json: {onb: n}}); }
    return r.fulfill({json: {ok: true, items: []}}); });
  if (process.env.FS) await ctx.addInitScript(f => addEventListener("DOMContentLoaded", () => { document.documentElement.style.fontSize = f; }), process.env.FS);
  await p.goto(URL_); await p.waitForTimeout(2600); return {ctx, p, st};
}
// what is on the screen: its name, big buttons, questions, things over it
const see = p => p.evaluate(() => { const q = s => [...document.querySelectorAll(s)].filter(e => { const r = e.getBoundingClientRect(); return r.width && r.height && !e.closest(".pane.off,[inert],[hidden]") && getComputedStyle(e).visibility !== "hidden"; });
  const top = q("#onb").pop() || q(".back:not(.out)").pop() || q(".ob-sheet").pop() || document.querySelector("#app"), h = [...top.querySelectorAll("h1,h2")].find(e => e.getClientRects().length && !e.closest(".pane.off"));
  return {name: h ? h.textContent.trim().slice(0, 50) : "?", over: q("#onb").length ? "guide" : q(".back:not(.out)").length ? "sheet" : "", tabs: q("#tabbar").length > 0, toast: q(".toast").map(e => e.textContent)[0] || "", tip: q(".tg p").map(e => e.textContent.trim()), words: top.innerText.split(/\s+/).length}; });
export async function start(kind, theme){
  const X = await phone(kind, theme), {p} = X, list = []; let n = 0;
  const stop = async k => { await p.waitForTimeout(450); const s = await see(p); list.push(s); if (SH){ fs.mkdirSync(SH, {recursive: true}); await p.screenshot({path: SH + "/" + kind + "-" + theme + "-" + String(++n).padStart(2, "0") + "-" + (k || s.name).toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 30) + ".png"}); } return s; };
  const nx = () => p.click('.obg:not(.ob-still) .obg-foot [data-act="gnext"]');
  await stop("welcome"); await p.click('.welcome [data-act="d1"]'); await p.waitForSelector("#obg-h");
  await p.click('[data-act="gpick"][data-k="pick"][data-v="run"]'); await p.click('[data-act="gpick"][data-k="pick"][data-v="lift"]').catch(() => {});
  for (let i = 0; i < 24; i++){ const s = await stop();
    if (await p.$(".ob-sheet")){ await p.click('.ob-sheet [data-act="authemail"]'); await p.waitForSelector("#a-pass"); await stop("account-form"); await p.fill("#a-name", "Casey"); await p.fill("#a-email", "c@example.com"); await p.fill("#a-pass", "Testpass123-1!"); await p.check("#a-agree"); await p.click('#authform [type="submit"]'); await p.waitForTimeout(1500); continue; }
    if (await p.$("#onb:not([hidden])")){ const btn = await p.$('#onb .onb-p:not(.gone) .onb-skip') || await p.$('#onb .onb-p:not(.gone) .onb-cta'); const cta = /When do you start/.test(s.name) ? await p.$('#onb .onb-p:not(.gone) .onb-cta') : btn; await cta.click(); await p.waitForTimeout(1300); continue; }
    if (s.tabs) break;
    if (/Building/.test(s.name)){ await p.waitForSelector(".obg-ready", {timeout: 20000}); continue; }
    if (await p.$('[data-act="gahallow"]')){ await p.click('[data-act="gahallow"]'); continue; }
    if (await p.$('[data-act="gnotifallow"]')){ await p.click('[data-act="gnotifallow"]'); continue; }
    if (/race|focus/i.test(s.name)){ const g = await p.$('[data-act="gpick"][data-k="goal"][data-v="half"]'); if (g){ await g.click(); await p.waitForTimeout(200); } }
    await nx().catch(async e => { console.log("stuck on " + s.name + ": " + e.message.split("\n")[0]); throw e; }); if (/Your plan is ready|weeks to/.test(s.name)) await p.waitForTimeout(1500); }
  return {...X, list, stop};
}
if (process.env.LIST){ for (const kind of (process.env.KIND || "ios,web").split(",")){ const X = await start(kind, process.env.THEME || "dark"); console.log("\n" + kind + ": " + X.list.length + " stops"); X.list.forEach((s, i) => console.log(String(i + 1).padStart(3), s.name, s.over && "[" + s.over + "]", s.words + " words", s.toast && "toast: " + s.toast));
  await X.p.waitForTimeout(3000); console.log("then:", JSON.stringify(await see(X.p)), await X.p.evaluate(() => window.__s)); for (const k of ["plan", "food", "training", "activities", "today"]){ await X.p.click('#tabbar [data-tab="' + k + '"]'); await X.p.waitForTimeout(700); const s = await X.stop("tab-" + k); console.log("tab", k, JSON.stringify(s)); }
  console.log(X.st.errs); await X.ctx.close(); } await b.close(); srv.close(); process.exit(0); }

/* ---- the checks ---- */
const tabTo = async (p, k) => { await p.click('#tabbar [data-tab="' + k + '"]'); await p.waitForTimeout(500); return see(p); }, TABS = ["plan", "food", "training", "activities", "today"];
const box = p => p.evaluate(() => { const R = e => e.getBoundingClientRect(), c = document.querySelector(".tg-c"), r = R(c), h = R(document.querySelector(".tg-hole")), k = R(document.querySelector('[data-tg="skip"]')), n = R(document.querySelector('[data-tg="next"]')), low = Math.min(...["#tabbar", "#askbar"].map(s => document.querySelector(s)).filter(e => e && e.getClientRects().length).map(e => R(e).top));
  return {in: r.left >= 8 && r.right <= innerWidth - 8 && r.top >= 8 && r.bottom <= innerHeight - 8, all: c.scrollHeight <= c.clientHeight + 1, lit: h.width > 40 && h.height > 40 && h.top >= 0 && h.bottom <= low + 1, clear: r.top >= h.bottom || r.bottom <= h.top, skip: k.width >= 44 && k.height >= 44, next: n.width >= 44 && n.height >= 44, voice: document.querySelector(".tg").getAttribute("role") === "dialog" && document.activeElement.matches(".tg p"), side: document.documentElement.scrollWidth <= innerWidth + 1}; });
const tipUp = async (p, ms = 3000) => { await p.waitForSelector(".tg", {timeout: ms}).catch(() => {}); await p.waitForTimeout(350); return see(p); };
async function newMember(kind, theme){
  const n = kind + " " + theme + ": ", X = await start(kind, theme), {p, st, list} = X, names = list.map(s => s.name), ready = names.findIndex(x => /weeks to your half marathon/.test(x));
  t(ready > 0 && names.slice(ready + 1).join() === "When do you start?,Today", n + "after the plan is ready, one question and then Today", names.slice(ready + 1));
  t(names.filter(x => /wearable|gear/i.test(x)).length === 1, n + "a watch is asked about once");
  await p.waitForTimeout(3500); let s = await see(p); t(!s.over && !s.tip.length, n + "Today opens with no tip and nothing over it", s); t(await p.evaluate(() => window.__s.push) === 1, n + "notifications are asked about once");
  t(st.set.onb.done && st.puts.some(x => x[0] === "/api/onboarding" && x[1].step === "flow" && x[1].act === "done"), n + "setup is finished, so it doesn't come back"); t(/Log one meal/.test(await p.innerText("#app")), n + "the first meal waits on Today's first-week card");
  for (const k of TABS){ await tabTo(p, k); s = await tipUp(p); let i = 0; for (; s.tip.length && i < 3; i++){ const q = await box(p); t(!s.over && Object.values(q).every(Boolean), n + k + ", step " + (i + 1) + ": points at the real thing, fits, with Skip", q); if (SH) await p.screenshot({path: SH + "/" + kind + "-" + theme + "-guide-" + k + "-" + (i + 1) + ".png"}); await p.click('[data-tg="next"]'); await p.waitForTimeout(400); s = await see(p); }
    t(i === (/training|activities/.test(k) ? 1 : 2) && !s.tip.length, n + k + ": one or two steps, then it's gone", i); }
  t(TABS.every(k => (st.set.tips || []).includes(k)), n + "each tip is saved to the account", st.set.tips);
  for (const k of TABS){ await tabTo(p, k); s = await tipUp(p, 1300); t(!s.tip.length, n + k + ": never again", s.tip); }
  t(!st.errs.length, n + "no page errors", st.errs); await X.ctx.close();
}
// a member who set up earlier: a tip under a sheet doesn't count, closing one does, a reload keeps it, a quick pass through a tab doesn't use it up
async function later(){
  const A = await start("ios", "dark"), st = A.st, seen = k => (st.set.tips || []).includes(k); await A.ctx.close(); let X = await phone("ios", "dark", {st, token: true}), {p} = X;
  let s = await tipUp(p); t(s.tip.length === 1 && !s.over, "next time the app opens, Today has its guide", s);
  await p.click('[data-tg="skip"]'); await p.waitForTimeout(400); s = await see(p); t(!s.tip.length && seen("today") && !seen("plan"), "Skip closes it for good, that tab only", st.set.tips);
  await p.click('#tabbar [data-tab="activities"]'); await p.waitForTimeout(300); await tabTo(p, "plan"); t(!seen("activities"), "a quick pass through a tab doesn't use its guide up", st.set.tips);
  await p.click('[data-act="profile"]'); await p.waitForTimeout(2500); s = await see(p); t(s.over === "sheet" && !s.tip.length && !seen("plan"), "nothing comes up over a sheet", s);
  await p.keyboard.press("Escape"); s = await tipUp(p, 4000); t(s.tip.length === 1, "it comes once the sheet is closed", s);
  await p.evaluate(() => { const e = document.createElement("div"); e.className = "back"; e.id = "late"; document.body.appendChild(e); }); await p.waitForTimeout(500); s = await see(p); t(!s.tip.length, "a pop-up that opens later puts it away", s); await p.evaluate(() => document.getElementById("late").remove());
  await tabTo(p, "food"); await tipUp(p); await p.click('[data-tg="next"]'); await p.waitForTimeout(500); await p.evaluate(() => { window.__way = 0; document.querySelector(".fz-ways").addEventListener("click", e => { window.__way++; e.preventDefault(); e.stopPropagation(); }, true); }); const h = await p.evaluate(() => { const q = document.querySelector(".tg-hole").getBoundingClientRect(); return [q.left + 30, q.top + q.height / 2]; }); await p.mouse.click(...h); await p.waitForTimeout(400); s = await see(p); { const w = await p.evaluate(() => window.__way); t(w === 1 && !s.tip.length && seen("food"), "a tap on the lit button presses it", [w, s, h, st.set.tips]); }
  await X.ctx.close(); X = await phone("ios", "dark", {st, token: true}); p = X.p; await tabTo(p, "food"); s = await tipUp(p, 1500); t(!s.tip.length, "on another phone too");
  await tabTo(p, "activities"); await tipUp(p); await p.click('[data-tg="skip"]'); await p.waitForTimeout(300); t(!seen("training"), "one skip leaves the other tabs"); st.set.tips = st.set.tips.filter(k => k !== "plan"); 
  await p.evaluate(() => localStorage.removeItem("hy-tips")); await X.ctx.close(); X = await phone("ios", "dark", {st: {...st, set: {...st.set, tips: []}}, token: true}); p = X.p; const S2 = X.st; await tipUp(p); await p.click('[data-tg="skip"]'); await p.waitForTimeout(300); await tabTo(p, "food"); await tipUp(p); await p.keyboard.press("Escape"); await p.waitForTimeout(400); t(S2.set.tips.length === 5, "skipped on two tabs: the rest don't come either", S2.set.tips);
  await p.click('[data-act="profile"]'); await p.waitForTimeout(700); await p.click('.pfs [data-act="menu"]'); await p.waitForTimeout(700); await p.click('[data-act="onbopen"]'); await p.waitForTimeout(900);
  s = await see(p); t(/meal/i.test(s.name), "Settings > Setup guide still has every page", s.name); t(!st.errs.length && !S2.errs.length, "no page errors", st.errs); await X.ctx.close();
}
async function bubble(){   // look b: nothing dims, and using the page puts the bubble away
  const A = await start("ios", "light"), st = A.st; await A.ctx.close(); process.env.LOOK = "b"; const {ctx, p} = await phone("ios", "light", {st, token: true}); delete process.env.LOOK; let s = await tipUp(p); t(s.tip.length === 1, "bubble: it's up", s);
  await p.click('#tabbar [data-tab="plan"]'); await p.waitForTimeout(400); s = await see(p); t(s.name === "Plan" && !s.tip.length && st.set.tips.includes("today"), "bubble: the tab bar still works under it, and it's gone", s); t(!st.errs.length, "no page errors", st.errs); await ctx.close();
}
async function tomorrow(){   // starting tomorrow: the meal still waits on Today
  const A = await start("web", "light"); A.st.set = {}; await A.ctx.close(); const Y = await phone("web", "light", {st: A.st, token: true}); await Y.p.waitForSelector("#onb"); await Y.p.click('[data-act="onbstart"][data-v="tomorrow"]'); await Y.p.waitForTimeout(400); await Y.p.click('[data-act="onbstartgo"]'); await Y.p.waitForTimeout(3000);
  const x = await Y.p.innerText("#app"); t(/starts tomorrow/.test(x) && /Log one meal/.test(x), "starting tomorrow: Today says so and offers the first meal"); if (SH) await Y.p.screenshot({path: SH + "/tomorrow.png"}); t(!A.st.errs.length, "no page errors", A.st.errs); await Y.ctx.close();
}
async function held(){   // everyone else, until Build 13 is released: the four pages, no tips
  const A = await start("ios", "dark"); const st = {...A.st, set: {}, created: NOW}; await A.ctx.close(); const X = await phone("ios", "dark", {st, token: true, held: true}), {p} = X; await p.waitForSelector("#onb"); let s = await see(p);
  t(/meal/i.test(s.name), "held: setup still starts with the meal page", s.name); await p.click('[data-act="onbx"]'); await p.waitForTimeout(600); for (const k of TABS){ s = await tabTo(p, k); if (s.tip.length) break; } t(!s.tip.length, "held: no tips"); t(/Export workouts/.test(await (await tabTo(p, "activities"), p.innerText("#app"))), "held: Activities is as it was"); await X.ctx.close();
}
const ALL = {ios: () => newMember("ios", "dark"), web: () => newMember("web", "light"), later, bubble, tomorrow, held}, run = (process.env.ONLY ? process.env.ONLY.split(",") : Object.keys(ALL)).map(k => ALL[k]);
for (const r of await Promise.allSettled(run.map(f => f()))) if (r.status === "rejected") t(false, "ran to the end: " + r.reason.message.split("\n").slice(0, 4).join(" "));
await b.close(); srv.close(); console.log(bad ? bad + " failed" : "all ok"); process.exit(bad ? 1 : 0);
