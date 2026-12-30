// Every screen, every button, as an iPhone (Dec 23, 2026). Written after two bugs our checks missed:
//   - Apple's notifications question landed on top of the calendar pop-up after setup. The crawler skipped every button that opens an
//     iPhone pop-up, the other tests' pretend iPhone closed them at once, and setup never opened by itself in a test browser.
//   - Swim days had an empty space where the icon goes. The crawler's only member was a runner, and a missing icon drew nothing, quietly.
// So this one takes members of every sport and taps everything, with a pretend iPhone whose pop-ups stay open for a while, and checks:
//   1. never two pop-ups at once: Apple's over Apple's, or one of ours arriving under or over an open Apple one
//   2. every icon on every screen is really drawn
//   3. no "undefined", "NaN" or raw error on screen, no page error, nothing sideways or off the edge
//   4. the setup screens after a first plan, by every route through them
// Made-up members, mocked API.  Run: node tests/every_button.mjs    WHO=triathlete,setup   THEME=light  W=320 H=568   B13=0 (Build 13 off)
process.env.ENGINE = process.env.ENGINE || "chromium"; process.env.SWEEP = "0";
import {chromium} from "playwright";
const {openApp, member, pageChecks, TODAY, srv} = await import("../tools/build11_audit_shots.mjs");
const W = +process.env.W || 393, H = +process.env.H || 852, THEME = process.env.THEME || "dark", ON = process.env.B13 !== "0", UP = 1500;
let bad = 0, taps = 0, miss = 0; const t = (ok, name, x) => { if (!ok) bad++; if (!ok || !name.startsWith("~")) console.log((ok ? "ok   " : "FAIL ") + name + (ok || !x ? "" : "\n     " + x)); };
const add = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const LIST = await import("../api/build13.mjs"), F13 = Object.fromEntries([...LIST.BUILD13, ...LIST.NEXT].map(k => [k, ON]));
// the first-time tab guides are already seen here: they cover the page, and tests/calm_start.mjs tests them
const base = o => { const m = member(o); m.features = {ask: true, rename: true, liftdays: true, rough: true, ready2: true, friends: true, ...F13}; m.settings = {...m.settings, tips: ["today", "plan", "food", "training", "activities"]}; m.push = {key: "x", devices: 0, ios: 0, ios_push: false, ios_ready: true}; return m; };
const tri = {raceDate: add(TODAY, 90), goalSec: null, swimLevel: "ok", hours: 7, days: [0, 1, 3, 4, 5, 6], lifts: 1, liftDays: [2], prDist: "none", prSec: null, pv: 4, rwFit: 1, peak: null};
const WHO = {
  runner: () => base({profile: {pv: 4, rwFit: 1, classes: [{sport: "swim", days: [2], min: 45, from: "2026-11-23"}, {sport: "yoga", days: [4], min: 30, from: "2026-11-23"}]}}),
  triathlete: () => base({profile: {goal: "tri_olympic", ...tri}}),
  hyrox: () => base({profile: {goal: "hyrox", raceDate: add(TODAY, 66), goalSec: null, pv: 4, rwFit: 1}}),
  newrunner: () => { const m = base({profile: {goal: "5k", raceDate: null, goalSec: null, weekly: 0, longest: null, prDist: "none", prSec: null, paceUnknown: true, days: [1, 3, 5], longDay: 5, lifts: 0, noLift: true, liftDays: [], pv: 4, rwFit: 1, peak: null, start: "2026-12-14", built: "2026-12-14"}});
    Object.assign(m, {activities: [], done: [], health: [], devices: [], food: [], weights: [], garmin: {available: true, connected: false}, strava: {available: true, connected: false}}); return m; },
  everyday: () => base({profile: {goal: "everyday", raceDate: null, goalSec: null, daily: "some", hours: 4, pv: 4, rwFit: 1}}),
};
// a pretend iPhone: everything Apple shows on top of the app stays up for UP ms, and says so if anything else shows up meanwhile
const PHONE = up => {
  const S = window.__pop = {open: [], clash: [], seen: {}}, L = {};
  const pop = (name, out) => (...a) => { S.seen[name] = (S.seen[name] || 0) + 1; if (S.open.length) S.clash.push(name + " over " + S.open.join(", ")); S.open.push(name);
    return new Promise(r => setTimeout(() => { S.open.splice(S.open.indexOf(name), 1); r(typeof out === "function" ? out(...a) : out); }, up)); };
  const on = {addListener(ev, fn){ (L[ev] = L[ev] || []).push(fn); return {remove: async () => {}}; }}, ok = async () => ({});
  let perm = "prompt", lperm = "prompt";
  const real = {
    PushNotifications: {...on, checkPermissions: async () => ({receive: perm}), requestPermissions: pop("the notifications question", () => ({receive: perm = "denied"})), register: ok, unregister: ok, removeAllDeliveredNotifications: ok},
    LocalNotifications: {...on, checkPermissions: async () => ({display: lperm}), requestPermissions: pop("the notifications question", () => ({display: lperm = "denied"})), schedule: ok, cancel: ok, getPending: async () => ({notifications: []})},
    Share: {share: pop("the share sheet", {activityType: ""}), canShare: async () => ({value: true})}, Filesystem: {writeFile: async o => ({uri: "file:///cache/" + o.path}), deleteFile: ok},
    Camera: {getPhoto: pop("the camera", {}), requestPermissions: pop("the camera question", {camera: "denied", photos: "denied"}), checkPermissions: async () => ({camera: "granted", photos: "granted"})},
    Browser: {...on, open: async o => { await pop("a web page", {})(o); (L.browserFinished || []).forEach(f => f({})); }, close: ok},
    MilesetHealthKit: {...on, isAvailable: async () => ({available: true}), requestAuthorization: pop("the Apple Health question", {granted: false}), sync: async () => ({workouts: [], days: []})},
    MilesetStoreKit: {...on, getProducts: async () => ({products: [{id: "mileset_monthly", displayPrice: "$12.99", price: 12.99}, {id: "mileset_yearly", displayPrice: "$79.99", price: 79.99}]}), purchase: pop("the App Store purchase", {cancelled: true}), restore: pop("the App Store sign-in", {entitlements: []}), manageSubscriptions: pop("the subscription page", {})},
    MilesetReview: {request: pop("the App Store rating question", {asked: true})}, MilesetAppleAuth: {authorize: pop("Sign in with Apple", {})}, MilesetGoogleAuth: {authorize: pop("Google sign-in", {})},
    MilesetAppearance: {set: ok, openSettings: ok}, Haptics: {impact: ok, notification: ok, selectionStart: ok, selectionChanged: ok, selectionEnd: ok}, StatusBar: {setStyle: ok, setBackgroundColor: ok, setOverlaysWebView: ok},
    SplashScreen: {hide: ok}, Keyboard: {...on, setAccessoryBarVisible: ok, setResizeMode: ok, setScroll: ok, hide: ok}, App: {...on, getInfo: async () => ({version: "1.1", build: "13"}), getState: async () => ({isActive: true})}
  };
  window.Capacitor = {isNativePlatform: () => true, getPlatform: () => "ios", Plugins: real};
  // one of our own sheets arriving while Apple's is up
  new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1 && n.classList.contains("back") && S.open.length) S.clash.push("our own “" + (n.innerText || "").trim().slice(0, 40).replace(/\s+/g, " ") + "” under " + S.open.join(", ")); }).observe(document, {childList: true, subtree: true});
  try { if (!sessionStorage.getItem("eb-first")){ sessionStorage.setItem("eb-first", "1"); localStorage.removeItem("hy-nask"); } localStorage.setItem("hy-onb-test", "1"); } catch(e){}
};
const LOOK = () => {
  const vis = e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const gone = [...document.querySelectorAll("svg")].filter(s => vis(s) && !s.querySelector("path,circle,rect,line,polyline,polygon,ellipse,image,text,use")).map(s => (s.dataset.i ? "icon “" + s.dataset.i + "”" : "an empty drawing (" + (s.getAttribute("class") || "no name") + ")") + " in “" + ((s.closest("button,a,li,section,article,div") || s.parentElement).innerText || "").trim().slice(0, 40).replace(/\s+/g, " ") + "”");
  // the Sources page (#1020) opens over the sheet it was tapped in on purpose, and closing it goes back there: one of it is fine, two isn't
  const over = [...document.querySelectorAll(".back.srcs:not(.out)")].filter(vis).length, sheets = [...document.querySelectorAll(".back:not(.out)")].filter(vis).length - (over === 1 ? 1 : 0), P = window.__pop, c = P.clash.splice(0);
  return {gone: [...new Set(gone)], sheets, clash: c, up: P.open.length};
};
const NO = /^(logout|signout|delacct|acctdel\w*|gtstart|tcp)$/;   // leaves the account, or starts the full-screen workout timer (tests/guided_timer.mjs); tcp is a dot on a chart
const btns = p => p.evaluate(() => { const r0 = document.querySelector(".back.srcs:not(.out)") || document.querySelector(".back:not(.out)") || document.querySelector("#onb:not([hidden]):not(.onb-out) .onb-p:not(.gone)") || document.querySelector("#app");
  const all = [...r0.querySelectorAll("button,[data-act]")].filter(e => !e.disabled && !e.closest(".pane.off") && e.getClientRects().length && e.tagName !== "INPUT" && e.tagName !== "SELECT");
  return all.map((e, i) => ({i, act: e.dataset.act || "", txt: (e.getAttribute("aria-label") || e.innerText || "").trim().replace(/\s+/g, " ").slice(0, 46)})); });
const tap = (p, x) => p.waitForFunction(() => window.__pop && !window.__pop.open.length, null, {timeout: 9000}).catch(() => {}).then(() => p.evaluate(x => { if (window.__pop.open.length) return false; const r0 = document.querySelector(".back.srcs:not(.out)") || document.querySelector(".back:not(.out)") || document.querySelector("#onb:not([hidden]):not(.onb-out) .onb-p:not(.gone)") || document.querySelector("#app");
  const all = [...r0.querySelectorAll("button,[data-act]")].filter(e => !e.disabled && !e.closest(".pane.off") && e.getClientRects().length && e.tagName !== "INPUT" && e.tagName !== "SELECT");
  const e = all.find(e => (e.dataset.act || "") === x.act && (e.getAttribute("aria-label") || e.innerText || "").trim().replace(/\s+/g, " ").slice(0, 46) === x.txt); if (!e) return false; e.click(); return true; }, x));
const told = new Set(); let sheets = new Set();
async function look(p, where, errs, e0){
  const once = (k, name, x) => { if (told.has(k + x)) return; told.add(k + x); t(false, name, x); };
  let s = await p.evaluate(LOOK); if (s.up){ await p.waitForTimeout(UP + 1100); const s2 = await p.evaluate(LOOK); s = {gone: s.gone.concat(s2.gone), sheets: s2.sheets, clash: s.clash.concat(s2.clash)}; }   // stays for whatever comes after it closes
  if (s.gone.length) once("i", where + ": every icon is drawn", s.gone.slice(0, 4).join("; "));
  if (s.clash.length) once("c", where + ": one pop-up at a time", [...new Set(s.clash)].join("; "));
  if (s.sheets > 1) once("s", where + ": one sheet at a time", s.sheets + " open");
  const fits = async () => (await p.evaluate(pageChecks, null).catch(() => [])).filter(c => c.k === "sideways" || c.k === "offscreen" || (c.k === "words" && /^(code value|raw error)/.test(c.m)));
  let w = await fits(); if (w.length){ await p.waitForTimeout(900); w = await fits(); }   // a page still sliding in or out isn't off the edge
  for (const c of w.slice(0, 2)) once("w", where + ": reads and fits right", c.m);
  for (const e of errs.slice(e0)) if (!/Capacitor|request failed/.test(e)) once("e", where + ": no page error", e);
}
const b = await chromium.launch();
async function crew(who, part, parts){   // one page walks its share of the screens
  const me = WHO[who](), {ctx, p, errs} = await openApp(b, {theme: THEME, native: true, me, w: W, h: H, dsf: 1, init: PHONE, initArg: UP});
  await p.waitForTimeout(UP + 900); await look(p, who + ", opening the app", errs, 0);
  const keep = JSON.stringify(me.profile), scrs = await p.evaluate(() => ["today", "plan", "food", "training", "activities"].map(x => "tab:" + x).concat(Object.keys(__t.SCR_T)));
  const open = async s => { me.profile = JSON.parse(keep); await p.evaluate(s => { try { __t.close(); } catch(e){} document.querySelectorAll(".back").forEach(x => x.remove()); if (document.getElementById("onb")){ document.getElementById("onb").remove(); __t.ev("onb = null"); } __t.ev("setup = null, actSel = null, aw = {open: false, err: '', busy: false}");
    __t.scr = null; if (s.startsWith("tab:")) __t.setTab(s.slice(4)); else { __t.scr = s; __t.render(); } scrollTo(0, 0); }, s); await p.waitForTimeout(260); };
  let wentIn = false; for (let k = part; k < scrs.length; k += parts){ const s = scrs[k]; let e0 = errs.length;
    try { await open(s); } catch(e){ t(false, who + ", " + s + " opens", e.message.slice(0, 160)); continue; }
    await look(p, who + ", " + s, errs, e0); const list = await btns(p), did = {};
    const at = () => p.evaluate(s => !document.querySelector(".back:not(.out)") && !__t.setup && (s.startsWith("tab:") ? !__t.scr && __t.tab === s.slice(4) : __t.scr === s), s).catch(() => false);
    const calm = () => p.waitForFunction(() => window.__pop && !window.__pop.open.length, null, {timeout: 9000}).catch(() => {});   // nobody can tap behind Apple's pop-up
    const go = async (x, say, again) => { await calm(); e0 = errs.length; let hit = await tap(p, x).catch(() => false);
      if (!hit && again){ await p.goto(p.url().split("#")[0]).catch(() => {}); await p.waitForTimeout(1500); await calm(); await open(s).catch(() => {}); hit = await tap(p, x).catch(() => false); }   // an earlier tap changed the screen: start fresh
      if (!hit){ miss++; if (process.env.TELL) console.log("     gone: " + s + " > " + x.act + " " + x.txt); return false; }
      taps++; await p.waitForTimeout(260); await look(p, who + ", " + s + " > “" + say + "”", errs, e0).catch(async e => { if (/navigation|destroyed/i.test(e.message)) await p.waitForTimeout(1500); else throw e; }); return true; };
    for (const x of list){ if (NO.test(x.act) || (did[x.act] = (did[x.act] || 0) + 1) > (x.act ? 3 : 2)) continue;
      if (!await at() || wentIn) await open(s).catch(() => {}); wentIn = false;
      const nm = x.txt || x.act; if (!await go(x, nm, true)) continue;
      // a sheet it opened: every button in there too, each from a freshly opened sheet
      const inside = !sheets.has(x.act) && await p.evaluate(() => !!document.querySelector(".back:not(.out)")).catch(() => false) ? await btns(p).catch(() => []) : [];
      if (inside.length){ sheets.add(x.act); wentIn = true; const dd = {}; let n = 0;
        for (const y of inside){ if (NO.test(y.act) || y.act === "close" || (dd[y.act] = (dd[y.act] || 0) + 1) > 2 || ++n > 14) continue; if (n > 1){ await calm(); await open(s).catch(() => {}); if (!await tap(p, x).catch(() => false)) break; await p.waitForTimeout(300); } await go(y, nm + " > " + (y.txt || y.act)); } }
      if (!await p.evaluate(() => !!(window.__t && document.querySelector("#app"))).catch(() => false)){ await p.goto(p.url().split("#")[0]); await p.waitForTimeout(1500); }
    } }
  const seen = await p.evaluate(() => window.__pop.seen).catch(() => ({})); await ctx.close(); return seen;
}
// setup after a first plan: every route, each from a fresh start
async function setupPaths(){
  const paths = [[]], seen = {}; let done = 0;
  const one = async path => { const me = WHO.newrunner(); me.user.created = TODAY + "T10:00:00Z"; me.profile = {...me.profile, start: "2026-12-14", built: TODAY, startOn: add(TODAY, path.later ? 1 : 0)}; me.settings = {...me.settings, onb: {s: path.at || "gear", v: "auto"}};
    const {ctx, p, errs} = await openApp(b, {theme: THEME, native: true, me, w: W, h: H, dsf: 1, keepSheet: true, init: PHONE, initArg: UP});
    await p.waitForTimeout(700); const say = "setup" + (path.later ? ", starting tomorrow" : "") + path.map(x => " > “" + (x.txt || x.act) + "”").join("");
    for (const x of path){ const e0 = errs.length; if (!await tap(p, x)) break; taps++; await p.waitForTimeout(700); await look(p, say, errs, e0); }
    const at = await p.evaluate(() => !!document.querySelector("#onb:not([hidden]):not(.onb-out) .onb-p:not(.gone)") && !document.querySelector(".back:not(.out)")), next = at ? await btns(p) : [];
    if (!at) await p.waitForTimeout(2600), await look(p, say + ", then a moment later", errs, errs.length);
    Object.assign(seen, await p.evaluate(() => window.__pop.seen)); await ctx.close(); done++;
    return next.filter(x => x.act !== "onbback" && !NO.test(x.act)).map(x => Object.assign(path.concat([x]), {at: path.at, later: path.later})); };
  let wave = [false, true].flatMap(later => ["gear", "start", "first"].map(at => Object.assign([], {at, later}))), known = new Set(), first = true;
  for (let deep = 0; deep < 3 && wave.length; deep++){ const nx = []; for (let i = 0; i < wave.length; i += 6) (await Promise.all(wave.slice(i, i + 6).map(one))).forEach(x => nx.push(...x));
    if (first){ t(nx.length > 5, "setup opens by itself after a first plan", nx.length + " buttons"); first = false; }
    wave = nx.filter(x => { const k = x.later + "|" + x.slice(-1).map(y => y.act + (y.act === "onbcon" ? y.txt : "")).join(">"); if (known.has(k)) return false; known.add(k); return true; }); }
  console.log("     " + done + " routes through setup"); return seen;
}
const seen = {}, note = o => { for (const [k, n] of Object.entries(o)) seen[k] = (seen[k] || 0) + n; };
for (const who of (process.env.WHO || "setup," + Object.keys(WHO).join()).split(",")){ const b0 = bad, n0 = taps, t0 = Date.now(); sheets = new Set();
  if (who === "setup") note(await setupPaths()); else (await Promise.all([0, 1, 2, 3].map(i => crew(who, i, 4)))).forEach(note);
  t(who === "setup" || taps - n0 > 250 && miss < (taps - n0) / 6, who + ": the buttons were really tapped", (taps - n0) + " tapped, " + miss + " gone before their turn"); miss = 0;
  t(bad === b0, who + ": " + (taps - n0) + " taps in " + Math.round((Date.now() - t0) / 1000) + " s, one pop-up at a time, every icon drawn, nothing broken", (bad - b0) + " problems above"); }
console.log("     Apple's pop-ups that opened: " + (Object.entries(seen).map(([k, n]) => k + " " + n).join(", ") || "none"));
await b.close(); srv.close(); console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
