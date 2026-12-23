// One pop-up at a time after setup (Dec 23, 2026: a member on an iPhone 15 Pro got Apple's notifications question on top of the
// calendar pop-up). "Add to calendar" on the last setup screen used to open the share sheet and close setup at once, and closing
// setup asks about notifications 0.9 s later. Runs index.html with a mocked iPhone bridge and API, no live data. Checks:
//   1. iPhone app: while the calendar's share sheet is open, notifications aren't asked about and setup stays behind it; once it
//      is closed (sent, cancelled or failed), setup closes and Apple's question comes once. A double tap opens one share sheet
//   2. Not now on that screen still asks straight after
//   3. Home Screen app on iPhone: the page can't tell when the calendar's own pop-up is gone, so the question waits for the next
//      open; Not now still asks. Other browsers download the file without a pop-up and still ask
// Run: node tests/one_popup.mjs  (serves this folder itself)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json", ".woff2": "font/woff2"};
const PORT = 8439;
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(PORT);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const iso = x => x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0");
const today = iso(new Date()), add = (d, n) => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + n); return iso(x); };
const monday = add(today, -((new Date(today + "T12:00:00").getDay() + 6) % 7));
const profile = {name: "Casey", goal: "fitness", weekly: 15, longest: 6, prDist: "none", days: [0, 1, 2, 3, 4, 5, 6], longDay: 6, lifts: 0, liftExp: "Some", weight: 170, start: monday, startOn: add(today, 1), built: today, pv: 2};
const KEY = "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";
const NATIVE = () => {
  const L = {}, S = window.__s = {perm: "prompt", asks: 0, shares: 0, open: false, askedOver: false};
  window.Capacitor = {isNativePlatform: () => true, getPlatform: () => "ios", Plugins: {
    PushNotifications: {async checkPermissions(){ return {receive: S.perm}; },
      async requestPermissions(){ S.asks++; if (S.open) S.askedOver = true; S.perm = "denied"; return {receive: "denied"}; }, async register(){}, async unregister(){},
      addListener(ev, fn){ (L[ev] = L[ev] || []).push(fn); return {remove: async () => {}}; }},
    LocalNotifications: {async checkPermissions(){ return {display: "granted"}; }, async cancel(){}, addListener(){ return {remove: async () => {}}; }},
    Filesystem: {writeFile: async o => ({uri: "file:///cache/" + o.path})},
    Share: {share: () => { S.shares++; S.open = true; return new Promise((res, rej) => { window.__shareGo = how => { S.open = false; how === "sent" ? res({activityType: "x"}) : rej(new Error(how === "cancel" ? "Share canceled" : "broken")); }; }); }},
    Haptics: {async notification(){}, async impact(){}}, StatusBar: {async setStyle(){}, async setBackgroundColor(){}}, SplashScreen: {async hide(){}},
    MilesetHealthKit: {async isAvailable(){ return {available: false}; }, addListener(){ return {remove: async () => {}}; }},
    MilesetStoreKit: {async getProducts(){ return {products: []}; }, addListener(){ return {remove: async () => {}}; }},
    Keyboard: {async setAccessoryBarVisible(){}, addListener(){ return {remove: async () => {}}; }}, App: {addListener(){ return {remove: async () => {}}; }},
    MilesetAppearance: {async set(){}, async openSettings(){}}, Browser: {async open(){}, async close(){}, addListener(){ return {remove: async () => {}}; }}
  }};
};
const WEB = home => {   // a browser that could subscribe and hasn't been asked
  const reg = {pushManager: {getSubscription: async () => null}, update: async () => {}, addEventListener(){}};
  Object.defineProperty(navigator.serviceWorker, "ready", {get: () => Promise.resolve(reg)}); navigator.serviceWorker.register = async () => reg;
  Object.defineProperty(Notification, "permission", {get: () => "default"});
  if (home) Object.defineProperty(navigator, "standalone", {get: () => true});
};
const b = await chromium.launch();
async function lastScreen(kind){   // a new member whose plan starts tomorrow, on the last setup screen, not asked about notifications yet
  const ctx = await b.newContext({viewport: {width: 393, height: 852}, hasTouch: true, acceptDownloads: true, ...(kind === "web" ? {} : {userAgent: IPHONE, isMobile: true})}), p = await ctx.newPage();
  p.on("pageerror", e => { console.log("FAIL page error: " + e.message); bad++; });
  await ctx.addInitScript(() => { try { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-onb-test", "1"); } catch(e){} });
  await ctx.addInitScript(kind === "native" ? NATIVE : WEB, kind === "home");
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo|connect\.facebook\.net/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => { const u = new URL(r.request().url()).pathname;
    return r.fulfill({json: u === "/api/me" ? {user: {id: "u1", name: "Casey Runner", email: "u1@t.test", terms_at: "2026-11-01T10:00:00Z", created: today + "T10:00:00.000Z"}, profile, activities: [], done: [], features: {},
      settings: {onb: {s: "start", v: "auto"}}, devices: [], strava: {available: true, connected: false}, garmin: {available: true, connected: false},
      push: kind === "native" ? {key: null, devices: 0, ios: 0, ios_push: false, ios_ready: true} : {key: KEY, devices: 0}} : u === "/api/onboarding" ? {onb: {s: "first", v: "auto"}} : {}}); });
  await p.goto("http://localhost:" + PORT + "/"); await p.waitForSelector("#onb .onb-p:not(.gone)", {timeout: 15000}); await p.waitForTimeout(2200);   // past the ask on open, which setup holds back
  await p.click('#onb .onb-p:not(.gone) [data-act="onbstart"][data-v="keep"]'); await p.waitForTimeout(600);
  return {ctx, p};
}
const CTA = '#onb .onb-p:not(.gone) [data-act="onbgo"]', NOT = '#onb .onb-p:not(.gone) [data-act="onbnot"]';
const S = p => p.evaluate(() => ({...window.__s, setup: !!document.querySelector("#onb:not(.onb-out)"), sheet: !!document.querySelector(".nask")}));
try {
  for (const how of ["sent", "cancel", "fail"]){
    const {ctx, p} = await lastScreen("native");
    t(/Add to calendar/.test(await p.innerText(CTA)) && (await S(p)).asks === 0, how + ": the last screen offers Add to calendar, nothing asked yet");
    await p.evaluate(sel => { const e = document.querySelector(sel); e.click(); e.click(); }, CTA); await p.waitForTimeout(2200);
    let s = await S(p);
    t(s.shares === 1 && s.asks === 0 && s.setup, how + ": with the calendar pop-up open, notifications aren't asked about (" + JSON.stringify(s) + ")");
    await p.evaluate(h => window.__shareGo(h), how); await p.waitForTimeout(2000); s = await S(p);
    t(!s.setup && s.asks === 1 && !s.askedOver, how + ": once it is closed, setup closes and the question comes once, on its own (" + JSON.stringify(s) + ")");
    await ctx.close();
  }
  { const {ctx, p} = await lastScreen("native"); await p.click(NOT); await p.waitForTimeout(2000); const s = await S(p);
    t(s.shares === 0 && s.asks === 1, "Not now: the question comes on its own, no calendar pop-up"); await ctx.close(); }
  for (const [kind, sel, want, name] of [["home", CTA, false, "Home Screen app, Add to calendar: no question over the calendar pop-up"], ["home", NOT, true, "Home Screen app, Not now: the question still comes"], ["web", CTA, true, "other browsers, Add to calendar: the question still comes"]]){
    const {ctx, p} = await lastScreen(kind); await p.click(sel); await p.waitForTimeout(2200); const s = await S(p);
    t(!s.setup && s.sheet === want, name + " (" + JSON.stringify(s) + ")"); await ctx.close(); }
} catch(e){ console.log("FAIL " + e.message); bad++; }
await b.close(); srv.close(); console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
