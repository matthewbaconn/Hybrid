// Watch auto-complete, the app half (Dec 11, 2026; Matthew approved the plan: 6 members train through watch sync and never tap
// anything, 7 built a plan and never came back, only 8 of 35 have notifications on). Mocks the API in the browser, no live data.
// Checks:
//   1. Big Done: today's run has one large, full-width Done on the Today card; one tap checks it off (PUT /api/done), and the
//      card fits a 320 px and a 390 px phone
//   2. Lift Done: Done opens "How did the lift go?"; Did it as planned sends the plan's sets (PUT /api/lifts: the suggested
//      weight, the planned reps, bodyweight moves reps only, a lift with no weight known yet left out) and then PUT /api/done
//   3. Change opens the usual lift log with those same values already typed, and sends nothing until Save
//   4. The watch lift card: a lift matched by a synced strength workout with no weights logged asks "Did you do today's
//      Mileset lift?"; Not now hides it for that date (and stays hidden after a reload); yesterday's is asked too, and Did it
//      as planned saves it under yesterday's date
//   5. The nudge question: on Today with a plan and notifications off it asks once ("Want a nudge to train?", at most 2 a day);
//      Not now saves notif_ask = today; the small Today card comes back only once that answer is 7 days old, and its Not now
//      saves today again
//   6. iPhone app (window.Capacitor stub with a PushNotifications mock): the Notifications sheet comes first (each kind with its
//      time and a switch, Apple not asked yet); Not now leaves Apple's one ask unused; Allow asks Apple's permission, registers,
//      posts the token to /api/push/ios (env prod), saves the switches (PUT /api/settings), cancels the fixed local "Time to
//      train" reminder (id 101) and keeps the meal one; tapping a notification opens the screen in its url; Settings shows
//      Training reminders with the evening, after-workout and Sunday toggles; the Settings switch opens the sheet while Apple
//      hasn't asked yet
// Run: node tests/watch_done.mjs  (serves this folder itself). SHOTS=<dir> saves phone screenshots.
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json", ".woff2": "font/woff2"};
const PORT = 8176;
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(PORT);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const iso = x => x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0");
const today = iso(new Date()), add = (d, n) => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + n); return iso(x); };
const dw = d => (new Date(d + "T12:00:00").getDay() + 6) % 7, monday = add(today, -dw(today)), yday = add(today, -1);
const td = dw(today), others = [0, 1, 2, 3, 4, 5, 6].filter(d => d !== td && d !== dw(yday));
// a runner with a run every day (no lifting); a lifter whose lift day is today (pinned lifting days), runs on two other days
const runner = {name: "Casey", goal: "fitness", weekly: 20, longest: 6, prDist: "none", days: [0, 1, 2, 3, 4, 5, 6], longDay: 6, lifts: 0, liftExp: "Some", weight: 170, start: add(monday, -7), built: add(today, -9), pv: 2};
const lifter = {name: "Lee", goal: "fitness", weekly: 12, longest: 5, prDist: "none", days: [others[0], others[2]], longDay: others[2], lifts: 2, liftExp: "Some", liftDays: [td, others[4]], weight: 180, start: add(monday, -7), built: add(today, -9), pv: 2};
const liftYday = {...lifter, liftDays: [dw(yday), others[4]]};
const KEY = "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U";
const me = (profile, x = {}) => ({user: {id: "u1", name: "Lee Lifter", email: "u1@t.test", created: add(today, -20) + "T15:00:00Z", terms_at: "2026-11-01T10:00:00Z"}, profile,
  activities: x.activities || [], done: x.done || [], lifts: x.lifts || [], features: {}, settings: x.settings || {}, strava: {available: true, connected: false}, garmin: {available: true, connected: true},
  push: x.push || {key: "", devices: 0}});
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
    Browser: {async open(){}, async close(){}, addListener(){ return {remove: async () => {}}; }}
  }};
  window.__pnFire = (ev, data) => (L[ev] || []).forEach(f => f(data));
};
async function open(j, {width = 390, init = {}, ios = false, theme = null} = {}){
  const ctx = await b.newContext({viewport: {width, height: 844}}), p = await ctx.newPage(), calls = [];
  p.on("pageerror", e => { console.log("FAIL page error: " + e.message); bad++; });
  await ctx.addInitScript(([init, theme]) => { try { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-ftour", "1");
      if (theme) localStorage.setItem("hy-theme", theme);
      for (const k in init) if (localStorage.getItem(k) == null) localStorage.setItem(k, init[k]); } catch(e){}
    // headless Chromium reports "denied"; a phone that was never asked reports "default"
    try { Object.defineProperty(Notification, "permission", {get: () => "default"}); } catch(e){} }, [init, theme]);
  if (ios) await ctx.addInitScript(IOS_STUB);
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  const state = {j};
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => { const q = r.request(), u = new URL(q.url()).pathname, m = q.method();
    let body = null; try { body = q.postDataJSON(); } catch(e){}
    if (m !== "GET") calls.push({m, u, body});
    if (u === "/api/me") return r.fulfill({json: state.j});
    if (u === "/api/founding") return r.fulfill({json: {left: 80, max: 100, members: 20}});
    if (u === "/api/settings" && m === "PUT") return r.fulfill({json: {settings: {...(state.j.settings || {}), ...body}}});
    if (u === "/api/push/ios") return r.fulfill({json: {ok: true, ios_push: true}});
    return r.fulfill({json: {ok: true}}); });
  await p.goto("http://localhost:" + PORT + "/");
  await p.waitForSelector("#tabbar", {timeout: 15000});
  await p.waitForFunction(() => !document.querySelector("#splash:not(.out)"), null, {timeout: 8000}).catch(() => {}); await p.waitForTimeout(800);
  return {p, ctx, calls, state};
}
const noSideScroll = p => p.evaluate(() => document.scrollingElement.scrollWidth <= window.innerWidth + 1);
const shot = async (p, f, sel) => { if (!SHOTS) return; if (sel) await p.$eval(sel, e => e.scrollIntoView({block: "center"})).catch(() => {}); await p.waitForTimeout(250); await p.screenshot({path: SHOTS + "/" + f}); };
// the plan's sets as Did it as planned should save them. The app's helpers live inside its closure, so this rebuilds the plan with
// the shared plan.js (window.HP, the same buildPlan the app calls) and copies the four small lift helpers (lb units, the test's history)
const expectSets = (p, key, prof, hist = []) => p.evaluate(([k, prof, hist, today]) => {
  const exName = st => String(st).replace(/\s+\d+\s*[×x].*$/, "").replace(/\s+\d+\s*(rounds?|min).*$/i, "").trim();
  const exTarget = st => { const sc = (String(st).match(/(\d+\s*[×x]\s*[^,]+)$/) || [])[1] || "", m = sc.match(/(\d+)\s*[×x]\s*(\d+)?/); return {sets: m ? +m[1] : null, reps: m && m[2] ? +m[2] : null}; };
  const isBodyweight = ex => /plank|push-?up|pull-?up|chin|dip|lunge|step-?up|bridge|dead bug|bird dog|carry|hang|jump|bound|hollow|inverted/i.test(ex) && !/db|dumbbell|barbell|weighted|goblet/i.test(ex);
  const s = HP.dayOf(HP.buildPlan(prof, today), k.slice(0, 10)).sessions[+k.slice(11)];
  return s.steps.map(st => { const ex = exName(st[0]), tg = exTarget(st[0]);
    const last = hist.filter(x => x.ex.toLowerCase() === ex.toLowerCase() && x.date < today).sort((a, b) => b.date.localeCompare(a.date))[0];
    const next = last && last.weight ? (last.hit ? last.weight + (/squat|deadlift|rdl|hip thrust|leg press|trap/i.test(ex) ? 10 : 5) : last.weight) : null;
    return {ex, bw: isBodyweight(ex), next, reps: tg.reps, sets: tg.sets}; }); }, [key, prof, hist, today]);
const exercises = async (p, key, prof) => (await expectSets(p, key, prof)).map(x => ({ex: x.ex, bw: x.bw}));
try {
  // 1. big Done on a run day
  for (const width of [320, 390]){
    const {p, ctx, calls} = await open(me(runner, {done: [yday + "-0"]}), {width, init: {"hy-nask": String(Date.now())}});   // trained before: the plain Today card
    const bd = await p.$(".tdy .hub-hero .hbig");
    t(!!bd && (await bd.innerText()).trim() === "Done" && await bd.getAttribute("data-act") === "done", width + " px: today's run has a big Done button");
    const box = bd && await bd.boundingBox(), row = await p.$eval(".tdy .hub-hero .hgo", e => e.getBoundingClientRect().width).catch(() => 0);
    t(!!box && box.height >= 52 && Math.abs(box.width - row) <= 2, width + " px: it is full width and tall (" + (box ? Math.round(box.width) + "x" + Math.round(box.height) : "none") + " of " + Math.round(row) + ")");
    t(await noSideScroll(p), width + " px: Today doesn't scroll sideways");
    if (width === 390) await shot(p, "big-done-run.png", ".tdy .hub-hero");
    await bd.click(); await p.waitForTimeout(600);
    const dn = calls.filter(c => c.u === "/api/done");
    t(dn.length === 1 && dn[0].body.key === today + "-0" && dn[0].body.done === true, width + " px: Done checks today's run off (" + JSON.stringify(dn.map(c => c.body)) + ")");
    t(!!(await p.$(".tdy .hub-hero .hdone")) && !(await p.$(".tdy .hub-hero .hbig")), width + " px: the card then shows Done, and the button is gone");
    await ctx.close();
  }

  // 2. lift Done: Did it as planned. First read the session's exercises, then give all but one weighted lift a history
  let key, hist = [];
  { const {p, ctx} = await open(me(lifter), {init: {"hy-nask": String(Date.now())}});
    key = await p.$eval('.tdy .hub-hero .hbig[data-act="ldone"]', e => e.dataset.key).catch(() => null);
    t(!!key, "lift day: the big Done opens the lift question (data-act ldone)");
    if (key){ const xs = await exercises(p, key, lifter), weighted = xs.filter(x => !x.bw);
      hist = weighted.slice(0, Math.max(1, weighted.length - 1)).map((x, i) => ({date: add(today, -7), ex: x.ex, weight: 100 + i * 10, reps: 5, sets: 3, hit: 1}));
      t(weighted.length >= 1, "the lift session has weighted exercises (" + xs.map(x => x.ex).join(", ") + ")"); }
    await ctx.close(); }
  if (key){
    const {p, ctx, calls} = await open(me(lifter, {lifts: hist}), {init: {"hy-nask": String(Date.now())}});
    await p.click(".tdy .hub-hero .hbig"); await p.waitForSelector(".sheet.ldone", {timeout: 4000}).catch(() => {});
    const sh = await p.$eval(".sheet.ldone", e => e.innerText).catch(() => "");
    t(/How did the lift go\?/.test(sh) && /Did it as planned/.test(sh) && /Change/.test(sh), "Done opens 'How did the lift go?' with Did it as planned and Change");
    t(await p.$eval(".sheet.ldone", e => e.getAttribute("role") === "dialog" && e.getAttribute("aria-modal") === "true").catch(() => false), "the sheet is a dialog");
    t(!calls.some(c => c.u === "/api/lifts" || c.u === "/api/done"), "opening it saves nothing");
    await shot(p, "lift-done-sheet.png");
    const want = await expectSets(p, key, lifter, hist);
    await p.click('.sheet.ldone [data-act="liftplan"]'); await p.waitForTimeout(700);
    const li = calls.filter(c => c.u === "/api/lifts"), dn = calls.filter(c => c.u === "/api/done"), sets = li[0] ? li[0].body.sets : [];
    t(li.length === 1 && li[0].m === "PUT" && li[0].body.date === today, "Did it as planned sends PUT /api/lifts for today");
    const exp = want.map(w => w.bw ? (w.reps == null ? null : {ex: w.ex, weight: null, reps: w.reps}) : w.next == null ? null : {ex: w.ex, weight: w.next, reps: w.reps}).filter(Boolean);
    t(JSON.stringify(sets.map(x => ({ex: x.ex, weight: x.weight, reps: x.reps}))) === JSON.stringify(exp), "the sets are the plan's: suggested weight, planned reps (" + JSON.stringify(sets) + " vs " + JSON.stringify(exp) + ")");
    t(sets.every(x => x.hit === true) && hist.every(h => { const x = sets.find(y => y.ex === h.ex); return x && x.weight > h.weight; }), "every set is marked done in full, one step up from last time");
    const unknown = want.find(w => !w.bw && w.next == null);
    t(!unknown || !sets.some(x => x.ex === unknown.ex), "a lift with no weight known yet is left out of the log (" + (unknown ? unknown.ex : "none in this plan") + ")");
    t(want.filter(w => w.bw && w.reps != null).every(w => sets.some(x => x.ex === w.ex && x.weight === null)), "bodyweight moves save reps only");
    t(dn.length === 1 && dn[0].body.key === key && dn[0].body.done === true && calls.indexOf(li[0]) < calls.indexOf(dn[0]), "then PUT /api/done checks the session off, after the sets");
    t(!!(await p.$(".tdy .hub-hero .hdone")), "Today shows the lift as Done");
    await ctx.close();
  }

  // 3. Change: the lift log, already filled in with the planned values
  if (key){
    const {p, ctx, calls} = await open(me(lifter, {lifts: hist}), {init: {"hy-nask": String(Date.now())}});
    const want = await expectSets(p, key, lifter, hist);
    await p.click(".tdy .hub-hero .hbig"); await p.waitForSelector(".sheet.ldone", {timeout: 4000}).catch(() => {});
    await p.click('.sheet.ldone [data-act="liftchg"]'); await p.waitForSelector(".liftlog", {timeout: 4000}).catch(() => {});
    t(!(await p.$(".back:not(.out) .sheet.ldone")) && !!(await p.$(".liftlog")), "Change closes the sheet and opens the lift log");
    const vals = await p.evaluate(n => Array.from({length: n}, (_, i) => [(document.getElementById("lw-" + i) || {}).value || "", (document.getElementById("lr-" + i) || {}).value || ""]), want.length);
    const okPre = want.every((w, i) => { const [wv, rv] = vals[i]; if (w.bw) return wv === "" && rv === (w.reps == null ? "" : String(w.reps)); if (w.next == null) return wv === "" && rv === ""; return +wv === w.next && rv === String(w.reps); });
    t(okPre, "the log is prefilled with the planned weights and reps (" + JSON.stringify(vals) + ")");
    t(!calls.some(c => c.u === "/api/lifts" || c.u === "/api/done"), "nothing is saved until Save");
    await shot(p, "lift-change-prefilled.png", ".liftlog");
    const first = want.findIndex(w => !w.bw && w.next != null);
    if (first >= 0){ await p.fill("#lw-" + first, String(want[first].next + 5)); await p.click('[data-act="lsave"]'); await p.waitForTimeout(600);
      const li = calls.filter(c => c.u === "/api/lifts"), x = li[0] && li[0].body.sets.find(y => y.ex === want[first].ex);
      t(!!x && x.weight === want[first].next + 5 && calls.some(c => c.u === "/api/done" && c.body.key === key), "Save sends the edited weight and checks it off"); }
    await ctx.close();
  }

  // 4. the watch lift card
  { const strength = d => ({id: "g-" + d, source: "garmin", date: d, type: "lift", name: "Strength", minutes: 48});
    const {p, ctx, calls} = await open(me(lifter, {activities: [strength(today)]}), {init: {"hy-nask": String(Date.now()), "hy-actpop": JSON.stringify(["g-" + today])}});
    const c = await p.$eval(".tdy .liftask", e => e.innerText).catch(() => "");
    t(/Did you do today's Mileset lift\?/.test(c) && /Did it as planned/.test(c) && /Change/.test(c) && /Not now/.test(c), "a lift synced from the watch with no weights logged: the card asks (" + c.replace(/\s+/g, " ").slice(0, 70) + ")");
    t(!!(await p.$(".tdy .hub-hero.hdn")), "the session already counts as done from the watch");
    await shot(p, "lift-confirm-card.png", ".tdy .liftask");
    await p.click('.tdy .liftask [data-act="liftasknot"]'); await p.waitForTimeout(300);
    t(!(await p.$(".tdy .liftask")) && await p.evaluate(d => !!localStorage.getItem("hy-liftask-" + d), today), "Not now hides it for today");
    t(!calls.some(c => c.u === "/api/lifts"), "Not now saves no lifts");
    await p.reload(); await p.waitForSelector("#tabbar", {timeout: 15000}); await p.waitForTimeout(900);
    t(!(await p.$(".tdy .liftask")), "still hidden after a reload");
    await ctx.close(); }
  { const strength = d => ({id: "g-" + d, source: "garmin", date: d, type: "lift", name: "Strength", minutes: 48});
    const {p, ctx, calls} = await open(me(lifter, {activities: [strength(today)], lifts: []}), {init: {"hy-nask": String(Date.now()), "hy-actpop": JSON.stringify(["g-" + today])}});
    const k = await p.$eval('.tdy .liftask [data-act="liftplan"]', e => e.dataset.key).catch(() => "");
    await p.click('.tdy .liftask [data-act="liftplan"]').catch(() => {}); await p.waitForTimeout(700);
    t(calls.some(c => c.u === "/api/done" && c.body.key === k) && !(await p.$(".tdy .liftask")), "Did it as planned on the card checks it off and the card goes (" + k + ")");
    await ctx.close(); }
  { const strength = d => ({id: "g-" + d, source: "garmin", date: d, type: "lift", name: "Strength", minutes: 48});
    const {p, ctx, calls} = await open(me(liftYday, {activities: [strength(yday)], lifts: hist.map(h => ({...h, date: add(today, -8)}))}), {init: {"hy-nask": String(Date.now()), "hy-actpop": JSON.stringify(["g-" + yday])}});
    const c = await p.$eval(".tdy .liftask", e => e.innerText).catch(() => "");
    t(/Did you do yesterday's Mileset lift\?/.test(c), "yesterday's matched lift, not answered: the card asks about yesterday (" + c.replace(/\s+/g, " ").slice(0, 60) + ")");
    await p.click('.tdy .liftask [data-act="liftplan"]').catch(() => {}); await p.waitForTimeout(700);
    const li = calls.filter(x => x.u === "/api/lifts");
    t(li.length <= 1 && (!li.length || li[0].body.date === yday) && calls.some(x => x.u === "/api/done" && x.body.key.startsWith(yday)), "Did it as planned saves it under yesterday's date");
    await ctx.close(); }

  // 5. the nudge question on the web
  const push = {key: KEY, devices: 0};
  { const {p, ctx, calls} = await open(me(runner, {push, done: [yday + "-0"]}), {theme: "light"});
    await p.waitForSelector(".sheet.nask", {timeout: 6000}).catch(() => {});
    const sh = await p.$eval(".sheet.nask", e => e.innerText).catch(() => "");
    t(/Want a nudge to train\?/.test(sh) && /Your plan in the morning/.test(sh) && /Never overnight/.test(sh), "plan, notifications off, never answered: the sheet asks (" + sh.replace(/\s+/g, " ").slice(0, 80) + ")");
    const labels = await p.$$eval(".sheet.nask button", bs => bs.map(x => x.textContent.trim())).catch(() => []);
    t(labels[0] === "Turn on" && labels[1] === "Not now", "buttons: Turn on, Not now (" + labels.join(", ") + ")");
    await shot(p, "nudge-sheet-light.png");
    await p.click('.sheet.nask [data-act="nasknot"]'); await p.waitForTimeout(400);
    const st = calls.filter(c => c.u === "/api/settings" && c.body && "notif_ask" in c.body);
    t(st.length === 1 && st[0].body.notif_ask === today, "Not now saves notif_ask = today (" + JSON.stringify(st.map(c => c.body)) + ")");
    t(!(await p.$(".tdy .nudge")), "no Today card the same day");
    await ctx.close(); }
  for (const [ago, want] of [[0, false], [6, false], [7, true]]){
    const {p, ctx, calls} = await open(me(runner, {push, done: [yday + "-0"], settings: {notif_ask: add(today, -ago)}}));
    await p.waitForTimeout(2600);   // the service worker check, then the 1.8 s ask
    t(!(await p.$(".sheet.nask")), "answered " + ago + " days ago: the sheet doesn't come back");
    t(!!(await p.$(".tdy .nudge")) === want, "answered " + ago + " days ago: the Today card " + (want ? "asks again" : "stays away"));
    if (want){
      const c = await p.$eval(".tdy .nudge", e => e.innerText).catch(() => "");
      t(/Want a nudge to train\?/.test(c) && /Turn on/.test(c) && /Not now/.test(c), "the card: Want a nudge to train?, Turn on, Not now");
      await shot(p, "nudge-card.png", ".tdy .nudge");
      await p.click('.tdy .nudge [data-act="nudgeno"]'); await p.waitForTimeout(300);
      t(calls.some(x => x.u === "/api/settings" && x.body && x.body.notif_ask === today) && !(await p.$(".tdy .nudge")), "its Not now saves today again and hides it");
    }
    await ctx.close();
  }

  // 6. the iPhone app: Apple's prompt, the token to the server, one morning reminder, a tap opens the screen
  { const iosPush = {key: null, devices: 0, ios: 0, ios_push: false, ios_ready: true};
    const {p, ctx, calls} = await open(me(runner, {push: iosPush, done: [yday + "-0"]}), {ios: true, init: {"hp-iosn-u1": JSON.stringify({workoutOn: true, workoutTime: "07:00", mealOn: true, mealTime: "12:30"})}});
    await p.waitForSelector(".sheet.nprime", {timeout: 6000}).catch(() => {});
    const sh = await p.$eval(".sheet.nprime", e => e.innerText).catch(() => "");
    t(/Notifications/.test(sh) && /Today's plan/.test(sh) && /Evening reminder/.test(sh) && /6:00 PM/.test(sh) && /Workout logged/.test(sh) && /Sunday recap/.test(sh) && /Log your meals/.test(sh) && /Never overnight/.test(sh) && /Allow notifications/.test(sh) && /Not now/.test(sh),
      "iPhone app, server push ready: the Notifications sheet lists each kind with its time (" + sh.replace(/\s+/g, " ").slice(0, 90) + ")");
    t((await p.$$eval('.sheet.nprime input[role="switch"]', a => a.length)) === 5 && (await p.$eval('.sheet.nprime input[data-npt="morning"]', e => e.value).catch(() => "")) === "07:00", "five switches, the morning time is editable (07:00)");
    t((await p.evaluate(() => window.__pn.requests)) === 0, "Apple hasn't been asked while the sheet is open");
    await shot(p, "iphone-notif-sheet.png", ".sheet.nprime");
    const m0 = await p.$eval('.sheet.nprime input[data-npt="mealTime"]', e => !!e.closest("label").hidden).catch(() => null);
    await p.click('.sheet.nprime input[data-np="n_evening"]', {force: true}).catch(() => {});
    await p.click('.sheet.nprime input[data-np="meal"]', {force: true}).catch(() => {});
    const m1 = await p.$eval('.sheet.nprime input[data-npt="mealTime"]', e => !!e.closest("label").hidden).catch(() => null);
    await p.click('.sheet.nprime input[data-np="meal"]', {force: true}).catch(() => {});   // back on
    const m2 = await p.$eval('.sheet.nprime input[data-npt="mealTime"]', e => !!e.closest("label").hidden).catch(() => null);
    t(m0 === false && m1 === true && m2 === false, "a switch hides its time when off and shows it again when on (" + [m0, m1, m2] + ")");
    await p.fill('.sheet.nprime input[data-npt="morning"]', "06:30").catch(() => {}); await p.dispatchEvent('.sheet.nprime input[data-npt="morning"]', "change").catch(() => {});
    t(!calls.some(c => c.u === "/api/settings"), "nothing is saved before Allow");
    await p.click('.sheet.nprime [data-act="npyes"]').catch(() => {}); await p.waitForTimeout(900);
    const pn = await p.evaluate(() => window.__pn);
    t(pn.requests === 1 && pn.registers === 1, "Allow asks Apple's permission and registers (" + JSON.stringify({checks: pn.checks, requests: pn.requests, registers: pn.registers}) + ")");
    const put = calls.filter(c => c.u === "/api/settings" && c.body && "n_evening" in c.body);
    t(put.length === 1 && put[0].body.n_evening === false && put[0].body.n_morning === true && put[0].body.n_run === true && put[0].body.n_recap === true && put[0].body.morning === "06:30",
      "Allow saves the switches and the morning time (" + JSON.stringify(put[0] && put[0].body) + ")");
    const reg = calls.filter(c => c.u === "/api/push/ios");
    t(reg.length === 1 && reg[0].body.token === "ab".repeat(32) && reg[0].body.env === "prod", "the token goes to POST /api/push/ios with env prod");
    t(pn.cancelled.includes(101) && !pn.cancelled.includes(102), "the fixed 'Time to train' reminder (101) is cancelled, the meal one (102) is kept");
    t(/Notifications are on/.test(await p.$eval(".toast", e => e.innerText).catch(() => "")), "a toast says notifications are on");
    t((pn.listeners || []).includes("pushNotificationActionPerformed"), "a notification tap is listened for");
    await p.evaluate(() => window.__pnFire("pushNotificationActionPerformed", {actionId: "tap", notification: {data: {url: "./#training"}}})); await p.waitForTimeout(700);
    t(await p.evaluate(() => location.hash === "#training" && (document.querySelector("#tabbar [aria-current]") || {dataset: {}}).dataset.tab === "training"), "tapping a notification opens the screen in its url (#training)");
    // Settings: Training reminders, with the evening and Sunday switches (push is on now: the server said ios_push)
    await p.click("[data-act=profile]"); await p.click(".pfs [data-act=menu]"); await p.waitForTimeout(400); await p.click('[data-act=go][data-scr="set-notif"]'); await p.waitForTimeout(600);   // the app keeps go() in its closure
    const set = await p.$eval(".nset", e => e.innerText).catch(() => "");
    t(/Training reminders/.test(set) && /Evening reminder if the workout isn't done/.test(set) && /Summary after each workout/.test(set) && /Sunday recap of your week/.test(set) && /Meal log reminder/.test(set) && !/Daily workout reminder/.test(set),
      "Settings on iPhone: Training reminders with the evening and Sunday switches, the meal reminder stays (" + set.replace(/\s+/g, " ").slice(0, 120) + ")");
    await shot(p, "iphone-notif-settings.png", ".nset");
    await p.click('.nset input[data-set="n_evening"]').catch(() => {}); await p.waitForTimeout(300);
    t(calls.some(c => c.u === "/api/settings" && c.body && c.body.n_evening === false), "turning the evening reminder off saves n_evening: false");
    await ctx.close(); }
  // iPhone app, Not now on the sheet: Apple's one ask stays unused; Settings' switch opens the sheet while Apple hasn't asked
  { const {p, ctx, calls} = await open(me(runner, {push: {key: null, devices: 0, ios: 0, ios_push: false, ios_ready: true}}), {ios: true});
    await p.waitForSelector(".sheet.nprime", {timeout: 6000}).catch(() => {});
    await p.click('.sheet.nprime [data-act="nasknot"]').catch(() => {}); await p.waitForTimeout(500);
    t((await p.evaluate(() => window.__pn.requests)) === 0 && !(await p.$(".back:not(.out) .sheet.nprime")) && calls.some(c => c.u === "/api/settings" && c.body && c.body.notif_ask),
      "Not now: the sheet closes, Apple isn't asked, notif_ask is saved");
    await p.click("[data-act=profile]"); await p.click(".pfs [data-act=menu]"); await p.waitForTimeout(400); await p.click('[data-act=go][data-scr="set-notif"]'); await p.waitForTimeout(600);
    await p.click('.nset input[data-iospush]').catch(() => {}); await p.waitForTimeout(600);
    t(!!(await p.$(".back:not(.out) .sheet.nprime")) && (await p.evaluate(() => window.__pn.requests)) === 0 && !(await p.$eval('.nset input[data-iospush]', e => e.checked).catch(() => true)),
      "Settings > Training reminders, Apple not asked yet: the switch opens the Notifications sheet instead of Apple's prompt");
    await p.click('.sheet.nprime [data-act="npyes"]').catch(() => {}); await p.waitForTimeout(900);
    t((await p.evaluate(() => window.__pn.requests)) === 1 && /Training reminders/.test(await p.$eval(".nset", e => e.innerText).catch(() => "")) && (await p.$eval('.nset input[data-iospush]', e => e.checked).catch(() => false)),
      "Allow from there: Apple asks, and Training reminders shows on");
    await ctx.close(); }
  // startup in the iPhone app with push already on: listens and registers again, so a new token reaches the server
  { const {p, ctx} = await open(me(runner, {push: {key: null, devices: 0, ios: 1, ios_push: true, ios_ready: true}}), {ios: true, init: {"hy-nask": String(Date.now()), "pn-perm": "granted"}});
    await p.waitForTimeout(600);
    const pn = await p.evaluate(() => window.__pn);
    t(pn.registers >= 1 && pn.requests === 0 && (pn.listeners || []).includes("registration"), "push already on: registers again at startup without asking (" + JSON.stringify({registers: pn.registers, requests: pn.requests}) + ")");
    await ctx.close(); }
} catch(e){ console.log("FAIL error: " + (e && e.stack || e)); bad++; }
await b.close(); srv.close();
console.log(bad ? bad + " FAILED" : "ALL PASS"); process.exit(bad ? 1 : 0);
