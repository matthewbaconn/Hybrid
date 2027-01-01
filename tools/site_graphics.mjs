// Makes the pictures on milesetapp.com (Dec 6, 2026 site refresh to match the new app look).
//   node tools/site_graphics.mjs capture   -> app screens from THIS checkout, API mocked in the browser, made-up member,
//                                             never the live site or a real member. Saved to $CACHE (default tools/.site-cache, not committed).
//   node tools/site_graphics.mjs compose   -> composes those screens into the marketing graphics and writes the site files:
//                                             home/today|plan|fuel|recovery.(webp|jpg) and the OG images home/og-*.jpg (+ feature graphics).
//   node tools/site_graphics.mjs           -> both. ONLY=home/new-x.webp,... composes just those files (a "New in Mileset" refresh).
// Composing is HTML/CSS rendered with Playwright at deviceScaleFactor 2, then exported as webp and jpg.
import {mockWx} from "../tests/wx_mock.mjs";
import {chromium} from "playwright";
import {listFor} from "../api/devices.mjs";
import {BUILD13} from "../api/build13.mjs";
import {stackSvg} from "./logo.mjs";
const LOGO = stackSvg("#F6F2EB");   // the M above the word, never next to it (Boss, Dec 28)
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const cache = path.resolve(process.env.CACHE || path.join(root, "tools", ".site-cache")); fs.mkdirSync(cache, {recursive: true});
// SRC = the app checkout to capture (default: this one), so the pictures can come from a branch that is not this one.
const src = path.resolve(process.env.SRC || root);
const mode = process.argv[2] || "all";
// NOW=2026-12-24T15:10:00Z pins the day on the pictures (a midweek day shows a week under way). Default: right now.
const NOW = process.env.NOW ? new Date(process.env.NOW) : new Date();
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json", ".woff2": "font/woff2", ".jpg": "image/jpeg", ".webp": "image/webp"};
function serve(dir, port){ return http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(dir, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(port); }

/* ---------- 1. capture ---------- */
async function capture(){
  const PORT = 8092, srv = serve(src, PORT);
  const iso = x => x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0");
  const today = iso(NOW), add = (d, n) => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + n); return iso(x); };
  const dw = d => (new Date(d + "T12:00:00").getDay() + 6) % 7;
  await import(path.join(src, "plan.js")); const HP = globalThis.HP, mon = HP.mondayOf(today);
  const prof = {name: "Casey", goal: "half", raceDate: add(today, 84), days: [0, 3, 4, 6], longDay: 6, weekly: 22, longest: 8, prDist: "10k", prSec: 3000,
    lifts: 2, liftExp: "Some", weight: 160, start: HP.addDays(mon, -7 * 5), built: HP.addDays(mon, -7 * 5), pv: HP.PLAN_V, age: 30};
  const plan = HP.buildPlan(prof, today), acts = []; let n = 0;
  for (const w of plan.weeks) for (const d of w.days){ if (d.date >= today || d.date < prof.built) continue; d.sessions.forEach(s => {
    if (s.type === "easy" || s.type === "long" || (s.type === "workout" && s.mi)){ const mi = s.mi || 3; acts.push({id: "e" + n++, source: "garmin", date: d.date, type: "run", name: s.type === "long" ? "Long run" : s.type === "workout" ? String(s.title || "Workout").split(" · ")[0] : "Easy run", mi, minutes: Math.round(mi * 10.4), avg_hr: 142}); } }); }
  const USER = {id: "u1", name: "Casey Runner", email: "casey@example.com", terms_at: "2026-11-01T10:00:00Z", created: prof.built};
  const hd = (i, o) => ({date: add(today, -i), source: "garmin", ...o});
  const health = [hd(0, {sleep_h: 7.4, rhr: 49, hrv: 68, sleep_score: 84, recovery: 79}), hd(1, {sleep_h: 6.8, rhr: 51, hrv: 61, sleep_score: 76, recovery: 70}), hd(2, {sleep_h: 7.6, rhr: 50, hrv: 66, sleep_score: 85, recovery: 81}),
    hd(3, {sleep_h: 7.1, rhr: 50, hrv: 64, sleep_score: 80, recovery: 74}), hd(4, {sleep_h: 6.4, rhr: 53, hrv: 57, sleep_score: 69, recovery: 62}), hd(5, {sleep_h: 7.8, rhr: 49, hrv: 70, sleep_score: 88, recovery: 84}), hd(6, {sleep_h: 7.2, rhr: 50, hrv: 65, sleep_score: 81, recovery: 76})];
  for (let i = 7; i < 40; i++) health.push(hd(i, {sleep_h: 6.7 + (i * 7 % 10) / 10, rhr: 50 + i % 4, hrv: 58 + i * 5 % 9, sleep_score: 72 + i * 3 % 14, recovery: 68 + i * 5 % 14}));   // enough nights for "your normal"
  const meals = [["breakfast", "Oats with banana and peanut butter", 540, 21, 78, 17], ["lunch", "Chicken, rice and greens", 690, 52, 74, 18], ["dinner", "Salmon, potatoes and broccoli", 720, 46, 62, 31]];
  const food = []; [[0, 2], [1, 3], [2, 3], [3, 2], [4, 3], [5, 3]].forEach(([i, k]) => meals.slice(0, k).forEach((m, j) => food.push({id: "f" + i + j, date: add(today, -i), meal: m[0], name: m[1], cal: m[2], protein: m[3], carbs: m[4], fat: m[5]})));
  const base = {user: USER, profile: prof, activities: acts, done: plan.weeks.flatMap(w => w.days).filter(d => d.date < today && d.date >= prof.built).flatMap(d => d.sessions.map((x, i) => d.date + "-" + i)), // the 1.1 app as members have it: every feature of the Build 13 list on
    features: {...Object.fromEntries(BUILD13.map(k => [k, true])), friends: true, ask: true, rename: true, liftdays: true, rough: true}, coach: true, entitlement: {tier: "pro", active: true, paid: true, source: "apple"}, ai: {on: true, asked: true, needs: false, available: true}, strava: {available: true, connected: false}, garmin: {available: true, connected: true, workouts: 3, last_push: new Date(+NOW - 35 * 60e3).toISOString()}, health_link: {on: true, last_used: new Date(+NOW - 50 * 60e3).toISOString()},
    push: {key: "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U", devices: 0}, health, food, sleep: {pref: "garmin", sources: ["garmin", "oura"]},
    devices: listFor({OURA_CLIENT_ID: "x", OURA_CLIENT_SECRET: "x", WHOOP_CLIENT_ID: "x", WHOOP_CLIENT_SECRET: "x"}, [{provider: "oura", last_sync: new Date(+NOW - 40 * 60e3).toISOString(), status: "ok"}]),
    settings: {tips: ["today", "plan", "food", "training", "activities", "moved"], tz: "America/New_York", lat: 38.9, lon: -77.04, place: "Washington", run_time: "07:00", morning: "07:00", ai: true}, founding: null};
  const b = await chromium.launch();
  // every screen is taken as on an iPhone: room at the top for the clock and the island, and at the bottom for the home bar (Matthew, Dec 31: "make sure all phones look like iphones")
  async function open(theme, j, init = {}){
    const ctx = await b.newContext({viewport: {width: 390, height: 844}, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: theme});
    await ctx.addInitScript(init => { try { localStorage.setItem("hp-token", "preview"); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now())); for (const k in init) localStorage.setItem(k, init[k]); } catch(e){}
      try { Object.defineProperty(Notification, "permission", {get: () => "default"}); } catch(e){} }, init);
    const p = await ctx.newPage(); await (await ctx.newCDPSession(p)).send("Emulation.setSafeAreaInsetsOverride", {insets: {top: 54, topMax: 54, bottom: 30, bottomMax: 30, left: 0, right: 0}}); if (process.env.NOW) await p.clock.setFixedTime(NOW); p.on("pageerror", e => console.log("page error: " + e.message));
    await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
    // a made-up mild forecast, so Today shows the weather line instead of "Add your city"
    const hrs = Array.from({length: 72}, (_, i) => add(today, Math.floor(i / 24)) + "T" + String(i % 24).padStart(2, "0") + ":00"), all = v => hrs.map((_, i) => typeof v === "function" ? v(i % 24) : v);
    const warm = h => 38 + Math.round(12 * Math.max(0, Math.sin((h - 6) / 24 * 2 * Math.PI)));
    await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => { const u = new URL(r.request().url()); return r.fulfill({json: u.pathname === "/api/me" ? j : u.pathname === "/api/notifications" ? {items: [], unseen: 0} : {ok: true}}); });
    await mockWx(p, {current: {temperature_2m: 46, apparent_temperature: 44, dew_point_2m: 34, weather_code: 1}, hourly: {time: hrs, temperature_2m: all(warm), apparent_temperature: all(warm), dew_point_2m: all(34), precipitation_probability: all(5), weather_code: all(1), wind_speed_10m: all(5)}, daily: {time: [0, 1, 2].map(n => add(today, n)), temperature_2m_min: [38, 37, 39], temperature_2m_max: [50, 49, 51]}});
    await p.goto("http://localhost:" + PORT + "/"); await p.waitForTimeout(2600); return {p, ctx};
  }
  const click = (p, sel) => p.evaluate(sel => { const e = document.querySelector(sel); if (!e) throw new Error("missing " + sel); e.click(); }, sel);
  const top = p => p.evaluate(() => window.scrollTo(0, 0)).then(() => p.waitForTimeout(350));
  const show = (p, sel, off = 90) => p.evaluate(([s, o]) => { const e = document.querySelector(s); if (e){ e.scrollIntoView({block: "start"}); window.scrollBy(0, -o); } }, [sel, off]).then(() => p.waitForTimeout(350));
  const shot = (p, name) => p.screenshot({path: path.join(cache, name + ".png")});
  const goScr = (p, scr) => p.evaluate(s => { const x = document.createElement("button"); x.dataset.act = "go"; x.dataset.scr = s; x.hidden = true; document.body.appendChild(x); x.click(); x.remove(); }, scr).then(() => p.waitForTimeout(700));
  await Promise.all((process.env.CARDS ? [] : ["dark", "light"]).map(async theme => {
    const init = {"hy-theme": theme, "hy-actpop": JSON.stringify(acts.map(a => a.id))};
    const {p, ctx} = await open(theme, base, init);
    await top(p); await shot(p, "today-" + theme);
    await click(p, '#tabbar [data-tab="plan"]'); await p.waitForTimeout(800);
    if (await p.$(".sd.now")){ await click(p, ".sd.now"); await p.waitForTimeout(600); } await top(p); await shot(p, "plan-" + theme);
    await click(p, '#tabbar [data-tab="training"]'); await p.waitForTimeout(700);
    if (await p.$('[data-tab2="recovery"]')){ await click(p, '[data-tab2="recovery"]'); await p.waitForTimeout(700); } await top(p); await shot(p, "recovery-" + theme);
    // Fuel picture: the Food tab (bottom bar: Plan, Food, Today, Progress, Activities)
    if (await p.$('#tabbar [data-tab="food"]')) await click(p, '#tabbar [data-tab="food"]'); else await goScr(p, "fuel");   // a Food tab, or More > Food log
    await p.waitForTimeout(900); await top(p); await shot(p, "fuel-" + theme);
    await click(p, '#tabbar [data-tab="today"]'); await p.waitForTimeout(500);
    // Settings > Devices and apps (Apple Health + the sleep pick) and Appearance
    await click(p, "[data-act=profile]").catch(() => {}); await click(p, ".pfs [data-act=menu]").catch(() => {}); await p.waitForTimeout(400);
    await goScr(p, "set-watch"); await top(p); await shot(p, "devices-" + theme);
    await p.evaluate(() => { const e = [...document.querySelectorAll(".icard")].find(x => /^Apple Health/.test(x.textContent.trim())); if (e){ e.scrollIntoView({block: "start"}); window.scrollBy(0, -80); } }); await p.waitForTimeout(350); await shot(p, "apple-" + theme);
    if (await p.$(".sleeppick")){ await p.evaluate(() => { document.body.style.paddingBottom = "700px"; const e = document.querySelector(".sleeppick").closest(".card") || document.querySelector(".sleeppick"); e.scrollIntoView({block: "start"}); window.scrollBy(0, -150); }); await p.waitForTimeout(400); await shot(p, "sleep-" + theme); }
    await goScr(p, "settings"); if (await p.$(".thm")){ await show(p, ".thm", 150); await shot(p, "appearance-" + theme); }
    // Dec 8 site refresh: Units (Dec 7) and Your calendar (Dec 6) for the "New in Mileset" cards
    if (await p.$(".thm.unt")){ await show(p, ".thm.unt", 150); await shot(p, "units-" + theme); }
    await goScr(p, "set-notif"); if (await p.$(".calsub")){ await p.waitForTimeout(600); await show(p, ".calsub", 130); await shot(p, "calendar-" + theme); }
    await ctx.close();
  }));
  // Dec 25 site refresh: the "New in Mileset" cards for low recovery days, Make this week easy and more than one goal (Friends comes from
  // tools/site_community.mjs). Same made-up member. Dark only (the cards have no light twin). CARDS=1 captures just these.
  {
    const dark = {"hy-theme": "dark", "hy-actpop": JSON.stringify(acts.map(a => a.id))};
    // a short night: Today's own code makes the session easier and says why
    const o1 = await open("dark", {...base, health: [hd(0, {sleep_h: 4.6, rhr: 60, hrv: 38, sleep_score: 48, recovery: 28}), ...health.slice(1)]}, dark);
    if (!/Easier today because/.test(await o1.p.evaluate(() => (document.querySelector(".t6hero") || {}).innerText || ""))) console.log("today was not made easier");
    await show(o1.p, ".t6hero", 222); await shot(o1.p, "lowday-dark"); await o1.ctx.close();
    const o2 = await open("dark", base, dark);
    await click(o2.p, '#tabbar [data-tab="plan"]'); await o2.p.waitForTimeout(800); await click(o2.p, '[data-act="hurtpick"][data-v="easy"]'); await o2.p.waitForTimeout(8000);   // the note with Undo has gone
    await o2.p.evaluate(() => { const e = document.querySelector('[data-act="feelopen"]'); window.scrollTo(0, e.getBoundingClientRect().bottom + scrollY - 700); }); await o2.p.waitForTimeout(400); await shot(o2.p, "easyweek-dark"); await o2.ctx.close();
    const o3 = await open("dark", {...base, profile: {...prof, liftDays: [1, 5], bodyGoal: "lose", trackWeight: true, goalWeight: 152, raceName: "City Half", events: [{date: add(today, 43), name: "City 10K"}]}}, dark);
    await click(o3.p, '#tabbar [data-tab="plan"]'); await o3.p.waitForTimeout(700); await click(o3.p, '[data-act="edit"]'); await o3.p.waitForTimeout(1200); await shot(o3.p, "goals-dark"); await o3.ctx.close();
  }
  await b.close(); srv.close();
  console.log(fs.readdirSync(cache).filter(f => f.endsWith(".png")).join(" "));
}
if (mode === "capture" || mode === "all") await capture();

/* ---------- 2. compose ---------- */
const FONT = "@font-face{font-family:'Instrument Sans';src:url(/home/fonts/instrument-sans.woff2) format('woff2');font-weight:400 700}@font-face{font-family:Archivo;src:url(/home/fonts/archivo.woff2) format('woff2');font-weight:100 900;font-stretch:62% 125%}";
const png = n => { const f = path.join(cache, n + ".png"); if (process.env.ONLY && !fs.existsSync(f)){ missing.add(n); return "missing:" + n; } return "data:image/png;base64," + fs.readFileSync(f).toString("base64"); }, missing = new Set();   // ONLY: a screen another picture needs may be missing
// a drawn phone: bezel, thin metal edge, island, soft depth. w = outer width in px (screen ratio 390:844).
// what iOS draws over every app: the clock, the island, signal and battery, the home bar. u = screen width / 390
const ios = (u, dark, pad = 0) => { const c = dark ? "#fff" : "#000"; return `<i style="width:${112 * u}px;height:${33 * u}px;top:${pad + 11 * u}px"></i><i style="width:${134 * u}px;height:${5 * u}px;bottom:${pad + 8 * u}px;background:${c}"></i>
    <b style="left:${pad + 46 * u}px;top:${pad + 17 * u}px;font-size:${16.5 * u}px;color:${c}">9:41</b><svg style="right:${pad + 32 * u}px;top:${pad + 21 * u}px;height:${12.5 * u}px" viewBox="0 0 48 12" fill="${c}"><rect y="8" width="3" height="4" rx="1"/><rect x="5" y="5.5" width="3" height="6.5" rx="1"/><rect x="10" y="3" width="3" height="9" rx="1"/><rect x="15" width="3" height="12" rx="1"/><rect x="24.5" y=".5" width="20" height="11" rx="3.2" fill="none" stroke="${c}" stroke-opacity=".45"/><rect x="26" y="2" width="17" height="8" rx="2"/><path d="M46 4v4a2.2 2.2 0 0 0 0-4z" fill-opacity=".5"/></svg>`; };
// a drawn iPhone: titanium edge, black bezel, side buttons. w = outer width in px (screen ratio 390:844)
const phone = (n, w, extra = "") => { const pad = Math.round(w * .034), sw = w - pad * 2, sh = Math.round(sw * 844 / 390), r = Math.round(w * .165), k = w / 236;
  const key = (side, t, h) => `<u style="${side}:${-3.5 * k}px;top:${t}%;height:${h}%;width:${3 * k}px"></u>`;
  return `<div class="ph" style="width:${w}px;height:${sh + pad * 2}px;border-radius:${r}px;padding:${pad}px;${extra}">${key("left", 17, 3.6)}${key("left", 24, 7)}${key("left", 33, 7)}${key("right", 27, 11)}<img src="${png(n)}" style="width:${sw}px;height:${sh}px;border-radius:${r - pad}px">${ios(sw / 390, true, pad)}</div>`; };
const BASE_CSS = FONT + `*{box-sizing:border-box;margin:0}body{background:#090A0D;font-family:'Instrument Sans',system-ui,sans-serif;color:#F5F6FA;-webkit-font-smoothing:antialiased;overflow:hidden}
.ph{position:absolute;background:#08090B;box-shadow:inset 0 0 0 1.5px #77787e,inset 0 0 0 2.5px #2b2c30,0 50px 90px -30px rgba(0,0,0,.85)}
.ph img{display:block;object-fit:cover;object-position:top}.ph u{position:absolute;background:#55565c;border-radius:2px}.ios b,.ph b{position:absolute;font-weight:600;line-height:1.25;letter-spacing:-.01em}.ios svg,.ph svg{position:absolute}.ios i,.ph i{position:absolute;left:50%;transform:translateX(-50%);background:#000;border-radius:99px}
.glow{display:none}
.grain{display:none}
.brand{position:absolute;left:64px;top:48px}.brand svg{height:62px;width:auto;display:block}
h1{position:absolute;left:64px;font-weight:700;letter-spacing:-.035em;line-height:1.04}p.s{position:absolute;left:64px;color:#8E8E93;font-size:27px;line-height:1.35;letter-spacing:-.01em}`;
async function compose(){
  const PORT = 8093, srv = serve(root, PORT), b = await chromium.launch(), report = [];
  const only = process.env.ONLY ? process.env.ONLY.split(",").map(x => x.trim()) : null;   // ONLY=home/new-a.webp,...: compose just these files
  const shoot = async (html, w, h, outs) => {
    if (only){ outs = outs.filter(o => only.includes(o.file)); if (!outs.length) return; }
    const gone = [...missing].filter(n => html.includes('"missing:' + n + '"')); if (gone.length) throw new Error("no screen " + gone.join(", ") + ": run capture first");
    const ctx = await b.newContext({viewport: {width: w, height: h}, deviceScaleFactor: 2}), p = await ctx.newPage();
    const doc = `<!doctype html><meta charset=utf-8><style>${BASE_CSS}</style><body style="width:${w}px;height:${h}px;position:relative;overflow:hidden">${html}</body>`;
    const sd = path.join(root, "tools", ".site-cache"); fs.mkdirSync(sd, {recursive: true}); fs.writeFileSync(path.join(sd, "_scene.html"), doc);   // pictures are inlined, so this works whatever CACHE is
    await p.goto("http://localhost:" + PORT + "/tools/.site-cache/_scene.html"); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(300);
    const buf = await p.screenshot({type: "png"});
    for (const o of outs){
      const data = await p.evaluate(async ([b64, W, H, type, q]) => { const im = new Image(); im.src = "data:image/png;base64," + b64; await im.decode(); const c = document.createElement("canvas"); c.width = W; c.height = H;
        const g = c.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(im, 0, 0, W, H); return c.toDataURL(type === "webp" ? "image/webp" : "image/jpeg", q).split(",")[1]; }, [buf.toString("base64"), o.w, o.h, o.type, o.q]);
      const f = path.join(root, o.file); fs.writeFileSync(f, Buffer.from(data, "base64")); report.push(o.file + " " + o.w + "x" + o.h + " " + Math.round(fs.statSync(f).size / 1024) + " KB");
    }
    await ctx.close();
  };
  // in-page screens: the page draws its own phone frame, so these are the clean app screens (dark, and light for visitors on a light phone)
  for (const n of ["today", "plan", "fuel", "recovery"]){
    const tall = (theme, name) => `<div style="position:absolute;inset:0;background:${theme === "dark" ? "#0A0B0F" : "#F6F2EB"}"></div><img src="${png(name)}" style="position:absolute;left:0;top:0;width:390px;height:844px"><div class="ios">${ios(1, theme === "dark")}</div>`;
    await shoot(tall("dark", n + "-dark"), 390, 844, [{file: "home/" + n + ".webp", type: "webp", w: 640, h: 1385, q: .8}, {file: "home/" + n + ".jpg", type: "jpg", w: 780, h: 1688, q: .82}]);
    await shoot(tall("light", n + "-light"), 390, 844, [{file: "home/" + n + "-light.webp", type: "webp", w: 640, h: 1385, q: .8}]);
  }
  // Friends and clubs: real screens from tools/site_community.mjs (run it first, with the same CACHE)
  for (const n of ["together", "club", "clubinvite"]) for (const th of ["dark", "light"])
    await shoot(`<img src="${png(n + "-" + th)}" style="position:absolute;left:0;top:0;width:390px;height:844px"><div class="ios">${ios(1, th === "dark")}</div>`, 390, 844, [{file: "home/" + n + (th === "light" ? "-light" : "") + ".webp", type: "webp", w: 640, h: 1385, q: .8}]);
  // 1200x630 share images: caption on the left, phones cropped by the bottom edge on the right
  const og = (file, title, sub, shots) => {
    const ph = shots.map(([n, x, y, w, rot]) => phone(n, w, `left:${x}px;top:${y}px;${rot ? `transform:rotate(${rot}deg);` : ""}`)).join("");
    return shoot(`<div class="glow"></div><div class="grain"></div><div class="brand">${LOGO}</div>
      <h1 style="top:176px;width:600px;font-size:68px">${title}</h1><p class="s" style="top:${sub[1]}px;width:540px">${sub[0]}</p>${ph}`, 1200, 630, [{file, type: "jpg", w: 1200, h: 630, q: .84}]);
  };
  await og("home/og-home.jpg", "Train for anything. Eat for it too.", ["Your training, food, recovery and the people you train with, in one app.", 392], [["today-dark", 690, 100, 236], ["together-dark", 946, 150, 236]]);
  await og("home/og-clubs.jpg", "Your club’s week, in one place.", ["One link, one weekly meetup, everyone on their own plan.", 392], [["club-dark", 690, 100, 236], ["clubinvite-dark", 946, 150, 236]]);
  await og("home/og-plan.jpg", "Every session, laid out to race day.", ["Runs, lifts and rest, moved when your week changes.", 392], [["plan-dark", 690, 100, 236], ["today-dark", 946, 150, 236]]);
  await og("home/og-fuel.jpg", "Food targets that move with your training.", ["Calories and macros that add what you burn.", 424], [["fuel-dark", 690, 100, 236], ["today-dark", 946, 150, 236]]);
  await og("home/og-recovery.jpg", "Tired? See it before you train.", ["Sleep, HRV and a quick check-in, in one morning score.", 392], [["recovery-dark", 690, 100, 236], ["today-dark", 946, 150, 236]]);
  await og("home/og-compare.jpg", "Training, food and friends, in one app.", ["Your plan, your food log and the people you train with.", 392], [["today-dark", 690, 100, 236], ["fuel-dark", 946, 150, 236]]);
  // "Connects to" graphic: the official logos unmodified (Garmin tag, WHOOP and Oura wordmarks), Strava and Apple Health as text: Apple's badge may not be shared on social media (brand/README.txt)
  const conn = `<div class="glow"></div><div class="grain"></div><div class="brand">${LOGO}</div>
    <h1 style="top:158px;width:600px;font-size:60px">Connects to the watch and apps you already use.</h1>
    <div style="position:absolute;left:64px;top:400px;display:flex;align-items:center;gap:26px;flex-wrap:wrap;width:580px"><img src="/brand/garmin-tag-on-black.png" style="height:52px;margin:-16px -14px;mix-blend-mode:screen"><img src="/brand/whoop-wordmark-white.svg" style="height:20px"><img src="/brand/oura-white.svg" style="height:22px"></div>
    <p class="s" style="top:458px;width:560px;font-size:25px">Garmin, Apple Health, WHOOP and Oura connect directly.</p>
    ${phone("devices-dark", 236, "left:690px;top:100px;")}${phone("recovery-dark", 236, "left:946px;top:150px;")}`;
  await shoot(conn, 1200, 630, [{file: "home/og-devices.jpg", type: "jpg", w: 1200, h: 630, q: .84}, {file: "home/connects.webp", type: "webp", w: 1200, h: 630, q: .8}]);
  // feature art for the "New" cards on the homepage: 800x640, phone cropped at the bottom
  const art = (file, shots) => shoot(`<div class="glow" style="--gx:50%;--gy:100%"></div><div class="grain"></div>${shots.map(([n, x, y, w, rot]) => phone(n, w, `left:${x}px;top:${y}px;${rot ? `transform:rotate(${rot}deg);` : ""}`)).join("")}`, 800, 640, [{file, type: "webp", w: 800, h: 640, q: .8}])  ;
  // Dec 25: friends and clubs, low recovery days, Make this week easy, more than one goal
  await art("home/new-friends.webp", [["together-dark", 250, 40, 300]]);
  await art("home/new-lowday.webp", [["lowday-dark", 250, 40, 300]]);
  await art("home/new-easyweek.webp", [["easyweek-dark", 250, 40, 300]]);
  await art("home/new-goals.webp", [["goals-dark", 250, 40, 300]]);
  await b.close(); srv.close(); console.log(report.join("\n"));
}
if (mode === "compose" || mode === "all") await compose();
