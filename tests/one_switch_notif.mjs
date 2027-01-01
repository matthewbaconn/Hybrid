// One notifications switch (Dec 22, 2026, Matthew: "The notifications should only be sent through the server ... It should just be
// a general allow notifications or not allow"). Mocks the API and the iPhone's plugins in the browser, no live data. Checks:
//   1. The iPhone's own reminders (101 "Time to train", 102 "Log your meals") are cancelled on every open, signed in or not,
//      push on or off, and nothing is ever scheduled on the phone again, whatever this phone had saved before
//   2. Settings > Notifications has one switch, no list of kinds and no time to pick, on iPhone and on the web
//   3. Turning it on registers the phone and turns every kind on in one save; turning it off unregisters every iPhone of the
//      account and switches no kind; someone who has it off stays off on the next open, and a kind turned off stays off
//   4. Blocked in iPhone Settings (even with the account's switch on): the button that opens iPhone Settings, and coming back
//      with them allowed turns it on again
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json", ".woff2": "font/woff2"};
const PORT = 8397;
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(PORT);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const iso = x => x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0");
const today = iso(new Date()), add = (d, n) => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + n); return iso(x); };
const monday = add(today, -((new Date(today + "T12:00:00").getDay() + 6) % 7));
const runner = {name: "Casey", goal: "fitness", weekly: 20, longest: 6, prDist: "none", days: [0, 1, 2, 3, 4, 5, 6], longDay: 6, lifts: 0, liftExp: "Some", weight: 170, start: add(monday, -7), built: add(today, -9), pv: 2};
const KEY = "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U";
const KINDS = ["n_morning", "n_run", "n_weekly", "n_bed", "n_stress", "n_evening", "n_recap", "n_food", "n_stats", "n_day1", "n_freq", "n_fyes", "n_kudos", "n_club", "n_train", "n_comments"];
const me = (push, settings = {}) => ({user: {id: "u1", name: "Casey", email: "u1@t.test", created: add(today, -20) + "T15:00:00Z", terms_at: "2026-11-01T10:00:00Z"}, profile: runner,
  activities: [], done: [], lifts: [], features: {}, settings: {notif_ask: today, ...settings}, strava: {available: true, connected: false}, garmin: {available: true, connected: true}, push});
const IOS = (on, ready = true) => ({key: null, devices: 0, ios: on ? 1 : 0, ios_push: on, ios_ready: ready});
const OLD = JSON.stringify({workoutOn: true, workoutTime: "07:00", mealOn: true, mealTime: "12:30"});   // what an earlier version saved on the phone
const b = await chromium.launch();
const SHOTS = process.env.SHOTS; if (SHOTS) fs.mkdirSync(SHOTS, {recursive: true});
const IOS_STUB = () => {
  const L = {}; window.__pn = {perm: localStorage.getItem("pn-perm") || "prompt", checks: 0, requests: 0, registers: 0, cancelled: [], scheduled: []};
  const TOKEN = "ab".repeat(32);
  window.Capacitor = {isNativePlatform: () => true, getPlatform: () => "ios", Plugins: {
    PushNotifications: {
      async checkPermissions(){ window.__pn.checks++; return {receive: window.__pn.perm}; },
      async requestPermissions(){ window.__pn.requests++; window.__pn.perm = "granted"; return {receive: "granted"}; },
      async register(){ window.__pn.registers++; setTimeout(() => (L.registration || []).forEach(f => f({value: TOKEN})), 60); },
      async unregister(){},
      addListener(ev, fn){ (L[ev] = L[ev] || []).push(fn); window.__pn.listeners = Object.keys(L); return {remove: async () => {}}; }
    },
    LocalNotifications: {
      async checkPermissions(){ return {display: "granted"}; }, async requestPermissions(){ return {display: "granted"}; },
      async schedule(o){ window.__pn.scheduled = (o && o.notifications || []).map(n => n.id); },
      async cancel(o){ window.__pn.cancelled.push(...(o && o.notifications || []).map(n => n.id)); }
    },
    Haptics: {async notification(){}, async impact(){}},
    MilesetHealthKit: {async isAvailable(){ return {available: false}; }, addListener(){ return {remove: async () => {}}; }},
    MilesetStoreKit: {async getProducts(){ return {products: []}; }, addListener(){ return {remove: async () => {}}; }},
    StatusBar: {async setStyle(){}, async setBackgroundColor(){}}, Keyboard: {async setAccessoryBarVisible(){}, addListener(){ return {remove: async () => {}}; }}, SplashScreen: {async hide(){}},
    App: {addListener(){ return {remove: async () => {}}; }},
    MilesetAppearance: {async set(){}, async openSettings(){ window.__pn.settings = (window.__pn.settings || 0) + 1; }},
    Browser: {async open(){}, async close(){}, addListener(){ return {remove: async () => {}}; }}
  }};
  window.__pnFire = (ev, data) => (L[ev] || []).forEach(f => f(data));
};
// a browser that can subscribe: a service worker registration kept in memory
const WEB_STUB = () => {
  let sub = localStorage.getItem("t-sub") ? {} : null; const make = () => ({endpoint: "https://push.test/1", toJSON: () => ({endpoint: "https://push.test/1", keys: {}}), unsubscribe: async () => { sub = null; localStorage.removeItem("t-sub"); return true; }});
  if (sub) sub = make();
  const reg = {pushManager: {getSubscription: async () => sub, subscribe: async () => { localStorage.setItem("t-sub", "1"); return (sub = make()); }}, update: async () => {}, addEventListener(){}};
  let perm = localStorage.getItem("t-sub") ? "granted" : "default";
  Object.defineProperty(navigator, "serviceWorker", {get: () => ({ready: Promise.resolve(reg), register: async () => reg, getRegistration: async () => reg, addEventListener(){}, controller: null})});
  Object.defineProperty(Notification, "permission", {get: () => perm}); Notification.requestPermission = async () => (perm = "granted");
};
async function open(j, {ios = false, init = {}, theme = "dark", token = true, dsf = 1} = {}){
  const ctx = await b.newContext({viewport: {width: 393, height: 852}, deviceScaleFactor: dsf, serviceWorkers: "block"}), p = await ctx.newPage(), calls = [];
  p.on("pageerror", e => { console.log("FAIL page error: " + e.message); bad++; });
  await ctx.addInitScript(([init, theme, token]) => { if (token) localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-ftour", "1"); localStorage.setItem("hy-theme", theme);
    localStorage.setItem("hy-nask", String(Date.now())); for (const k in init) if (localStorage.getItem(k) == null) localStorage.setItem(k, init[k]); }, [init, theme, token]);
  await ctx.addInitScript(ios ? IOS_STUB : WEB_STUB);
  await p.route(/^https?:\/\/(?!localhost)/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => { const q = r.request(), u = new URL(q.url()).pathname, m = q.method();
    let body = null; try { body = q.postDataJSON(); } catch(e){}
    if (m !== "GET") calls.push({m, u, body});
    if (u === "/api/me") return r.fulfill({json: j});
    if (u === "/api/founding") return r.fulfill({json: {left: 80, max: 100, members: 20}});
    if (u === "/api/settings" && m === "PUT") return r.fulfill({json: {settings: (j.settings = {...j.settings, ...body})}});
    if (u === "/api/push/ios"){ j.push.ios_push = true; return r.fulfill({json: {ok: true, ios_push: true}}); }
    if (u === "/api/push/ios/off"){ j.push.ios_push = !!(body && body.token) && !!j.twoPhones; return r.fulfill({json: {ok: true, ios_push: j.push.ios_push}}); }
    return r.fulfill({json: {ok: true}}); });
  await p.goto("http://localhost:" + PORT + "/"); await p.waitForTimeout(token ? 2600 : 1500);
  return {p, ctx, calls};
}
const settings = async p => { await p.click("[data-act=profile]"); await p.click(".pfs [data-act=menu]"); await p.waitForTimeout(400);
  const row = await p.$eval('[data-act=go][data-scr="set-notif"]', e => e.innerText.replace(/\s+/g, " ")); await p.click('[data-act=go][data-scr="set-notif"]'); await p.waitForTimeout(600); return row; };
const look = p => p.$eval(".nset", e => ({text: e.innerText.replace(/\s+/g, " "), boxes: e.querySelectorAll('input[type="checkbox"]').length, on: !!(e.querySelector('input[type="checkbox"]') || {}).checked, times: e.querySelectorAll('input[type="time"]').length})).catch(() => ({text: "", boxes: -1, times: -1}));
const one = l => l.boxes === 1 && l.times === 0 && !/lunch photo nudge if nothing's logged .*Evening|Kudos|Sunday recap|Bedtime|Meal log/i.test(l.text);
const kinds = calls => calls.filter(c => c.u === "/api/settings" && c.body && Object.keys(c.body).some(k => /^n_/.test(k)));
const flip = async p => { await p.click('.nset input[type="checkbox"]'); await p.waitForTimeout(900); };
const shot = async (p, f) => { if (SHOTS){ await p.waitForTimeout(3500); await p.evaluate(() => window.scrollTo(0, 0)); await p.screenshot({path: SHOTS + "/" + f}); } };
// the clean-up runs 8 seconds after opening, so nothing else the page asks the phone waits behind it
const late = async p => { await p.waitForFunction(() => window.__pn.cancelled.length, null, {timeout: 12000}).catch(() => {}); return p.evaluate(() => window.__pn); };
const gone = (pn, name) => t(pn.cancelled.includes(101) && pn.cancelled.includes(102) && !pn.scheduled.length, name + ": both of the phone's own reminders are cancelled, none scheduled (" + JSON.stringify({cancelled: pn.cancelled, scheduled: pn.scheduled}) + ")");
try {
  // iPhone, notifications on, an earlier version's reminders saved on the phone
  { const {p, ctx, calls} = await open(me(IOS(true), {n_food: false}), {ios: true, init: {"pn-perm": "granted", "hp-iosn-u1": OLD}});
    gone(await late(p), "iPhone, on");
    const row = await settings(p), l = await look(p); t(one(l) && l.on && /On$/.test(row), "iPhone, on: one switch, on, no kinds and no times (" + JSON.stringify(l) + ")");
    t(!kinds(calls).length, "a kind this member turned off is left alone until they use the switch");
    await flip(p); const off = calls.filter(c => c.u === "/api/push/ios/off");
    t(off.length === 1 && !(off[0].body || {}).token && !(await look(p)).on, "off: every iPhone of the account is unregistered and the switch shows off (" + JSON.stringify(off) + ")");
    t(!kinds(calls).length && !(await p.evaluate(() => window.__pn.scheduled.length)), "off: no kind is switched and nothing is scheduled on the phone");
    await p.reload(); await p.waitForTimeout(2600); const row2 = await settings(p);
    t(/Off$/.test(row2) && !(await look(p)).on && !calls.some(c => c.u === "/api/push/ios" && calls.indexOf(c) > calls.indexOf(off[0])), "off stays off on the next open");
    gone(await late(p), "iPhone, off");
    await flip(p); const k = kinds(calls);
    t(k.length === 1 && KINDS.every(x => k[0].body[x] === true) && k[0].body.tz && (await look(p)).on, "on again: every kind is on, in one save (" + JSON.stringify(k.map(x => x.body)) + ")");
    t(!(await p.evaluate(() => window.__pn.scheduled.length)), "on again: nothing is scheduled on the phone");
    await ctx.close(); }
  // signed out, and a build whose server or plugin can't push
  { const {p, ctx} = await open(me(IOS(false)), {ios: true, token: false, init: {"hp-iosn-u1": OLD}}); gone(await late(p), "iPhone, signed out"); await ctx.close(); }
  { const {p, ctx} = await open(me(IOS(false, false)), {ios: true, init: {"hp-iosn-u1": OLD}}); gone(await late(p), "iPhone, push not ready");
    await settings(p); const l = await look(p); t(l.boxes === 0 && l.times === 0 && /Update/.test(l.text), "iPhone, push not ready: says to update the app, offers no reminder of its own (" + JSON.stringify(l) + ")"); await ctx.close(); }
  // blocked in iPhone Settings, account switch on and off
  for (const on of [true, false]){ const {p, ctx} = await open(me(IOS(on)), {ios: true, init: {"pn-perm": "denied"}}); const row = await settings(p), l = await look(p);
    t(/Off$/.test(row) && l.boxes === 0 && /iPhone Settings/.test(l.text), "blocked in iPhone Settings (account " + (on ? "on" : "off") + "): says so, no switch that does nothing (" + l.text + ")");
    await p.click('.nset [data-act="nsettings"]'); t((await p.evaluate(() => window.__pn.settings)) === 1, "its button opens iPhone Settings");
    await p.evaluate(() => { window.__pn.perm = "granted"; document.dispatchEvent(new Event("visibilitychange")); }); await p.waitForTimeout(900);
    const l2 = await look(p); t(one(l2) && l2.on, "back with them allowed: the switch is there and on"); await ctx.close(); }
  // the web
  { const {p, ctx, calls} = await open(me({key: KEY, devices: 0}, {n_kudos: false})); const row = await settings(p), l = await look(p);
    t(one(l) && !l.on && /Off$/.test(row), "web, off: one switch, off, no kinds and no times (" + JSON.stringify(l) + ")");
    await flip(p); const k = kinds(calls);
    t(calls.some(c => c.u === "/api/push/subscribe") && k.length === 1 && KINDS.every(x => k[0].body[x] === true), "web, on: this browser is subscribed and every kind is on, in one save");
    const l2 = await look(p); t(one(l2) && l2.on, "web, on: still one switch (" + JSON.stringify(l2) + ")");
    await flip(p); t(calls.some(c => c.u === "/api/push/unsubscribe") && !(await look(p)).on && kinds(calls).length === 1, "web, off again: unsubscribed, no kind is switched"); await ctx.close(); }
  if (SHOTS) for (const theme of ["dark", "light"]){
    { const {p, ctx} = await open(me(IOS(true)), {ios: true, theme, dsf: 2, init: {"pn-perm": "granted"}}); await settings(p); await shot(p, "iphone-on-" + theme + ".png"); await ctx.close(); }
    { const {p, ctx} = await open(me(IOS(false)), {ios: true, theme, dsf: 2, init: {"pn-perm": "granted"}}); await settings(p); await shot(p, "iphone-off-" + theme + ".png"); await ctx.close(); }
    { const {p, ctx} = await open(me(IOS(true)), {ios: true, theme, dsf: 2, init: {"pn-perm": "denied"}}); await settings(p); await shot(p, "iphone-blocked-" + theme + ".png"); await ctx.close(); }
    { const {p, ctx} = await open(me({key: KEY, devices: 1}), {theme, dsf: 2, init: {"t-sub": "1"}}); await settings(p); await shot(p, "web-on-" + theme + ".png"); await ctx.close(); } }
} catch(e){ console.log("FAIL error: " + (e && e.stack || e)); bad++; }
await b.close(); srv.close();
console.log(bad ? bad + " FAILED" : "ALL PASS"); process.exit(bad ? 1 : 0);
