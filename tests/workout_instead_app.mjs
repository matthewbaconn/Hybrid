// Today and Plan when someone did a different workout than the planned one (Dec 22, 2026; Matthew: a member who starts her
// workouts on an Oura Ring still saw "not completed"). A fake member on Thursday Dec 10, 2026, 6pm ET, lifting Tue and Thu.
//   1 Pilates from the ring on a lift day: Done, and it never asks for weights
//   2 a ride on a lift day: "You did ...", no Start, Plan says "Did ..." and nothing is moved
//   3 yoga today: says so, the lift stays startable
//   4 yoga on Tuesday, a bike ride on Tuesday: Plan never says Missed; the light one moves the lift, the ride doesn't
//   5 nothing done: exactly as before (Start and Done, Missed in Plan)
//   7 the save sheet asks what it was, once, and remembers the answer
//   6 layout at 320 and 393 wide, dark and light, large text; no page errors
// Run: node tests/workout_instead_app.mjs   (SHOTS=<dir> for pictures, ROOT=<checkout> for another copy of the app)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
import {fileURLToPath} from "node:url";
const root = path.resolve(process.env.ROOT || path.join(path.dirname(fileURLToPath(import.meta.url)), "..")), SHOTS = process.env.SHOTS || "";
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json", ".woff2": "font/woff2"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); });
await new Promise(r => srv.listen(0, "127.0.0.1", r)); const ORIGIN = "http://127.0.0.1:" + srv.address().port;
const FONT_CSS = fs.readFileSync(path.join(root, "ios", "fonts", "fonts.css"), "utf8").replace(/url\(fonts\//g, "url(" + ORIGIN + "/ios/fonts/");
const today = "2026-12-10", tue = "2026-12-08";
const PROF = {name: "Jamie", goal: "half", raceDate: "2027-03-07", weekly: 22, longest: 8, prDist: "10k", prSec: 3300, days: [0, 2, 5, 6], longDay: 6, lifts: 2, liftDays: [1, 3], liftExp: "Some", ownWeek: 1, weight: 140, heightIn: 65, age: 27, sex: "f", start: "2026-11-23", built: "2026-11-23", pv: 4};
const act = (id, date, type, sport, name, minutes) => ({id, source: "oura", date, type, sport, name, minutes, mi: 0, start_local: date + "T07:30"});
const base = ["2026-12-07-0", "2026-12-09-0"];
const me = o => ({user: {id: "u1", name: "Jamie Test", email: "fit@example.com", terms_at: "2026-11-01T10:00:00Z", created: "2026-11-20"}, profile: o.prof || PROF, activities: o.acts || [], done: o.done || base.concat(tue + "-0"), features: o.rename ? {rename: true} : {}, strava: {available: true, connected: false},
  garmin: {available: true, connected: false}, devices: [{id: "oura", name: "Oura", group: "recovery", available: true, connected: true, last_sync: today + "T22:50:00Z"}], push: {key: "x", devices: 0}, settings: {tz: "America/New_York", run_time: "07:00", units_pref: "imperial"}});
let bad = 0; const t = (ok, name, info) => { console.log((ok ? "ok   " : "FAIL ") + name + (ok || info == null ? "" : " :: " + String(info).slice(0, 500))); if (!ok) bad++; };
const b = await chromium.launch(process.env.CHROME ? {executablePath: process.env.CHROME} : {});
async function open(o = {}){
  const ctx = await b.newContext({viewport: {width: o.w || 393, height: 852}, isMobile: true, hasTouch: true, deviceScaleFactor: SHOTS ? 2 : 1, timezoneId: "America/New_York", locale: "en-US"});
  await ctx.clock.setFixedTime(new Date("2026-12-10T23:00:00Z"));
  await ctx.addInitScript(([th, sc]) => { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-theme", th);
    window.Capacitor = {isNativePlatform: () => true, getPlatform: () => "ios", Plugins: {}};
    if (sc !== 1) addEventListener("DOMContentLoaded", () => { document.documentElement.style.fontSize = (16 * sc) + "px"; }); }, [o.theme || "dark", o.scale || 1]);
  const p = await ctx.newPage(), errs = [], puts = []; p.on("pageerror", e => errs.push(e.message));
  await p.route(/fonts\.googleapis\.com/, r => r.fulfill({contentType: "text/css", body: FONT_CSS}));
  await p.route(/fonts\.gstatic|tile\.openstreetmap|open-meteo|posthog|connect\.facebook\.net|googletagmanager/, r => r.abort());
  await p.route(/workers\.dev|api\.milesetapp\.com|api\.hybrdrunning\.com/, r => { const q = r.request(), u = new URL(q.url()); if (u.pathname === "/api/me") return r.fulfill({json: me(o)});
    if (q.method() === "PUT") puts.push({path: u.pathname, body: JSON.parse(q.postData() || "{}")}); return r.fulfill({json: /details$/.test(u.pathname) ? {ok: true, activity: JSON.parse(q.postData() || "{}")} : {ok: true}}); });
  await p.goto(ORIGIN + "/"); await p.waitForTimeout(1500); if (!o.sheet) await p.evaluate(() => document.querySelectorAll(".back").forEach(x => x.remove())); else await p.waitForTimeout(500);
  return {ctx, p, errs, puts};
}
const txt = (p, s) => p.evaluate(s => { const e = [...document.querySelectorAll(s)].find(x => !x.closest(".pane.off")); return e ? e.innerText.replace(/\s+/g, " ").trim() : ""; }, s);
const has = (p, s) => p.evaluate(s => [...document.querySelectorAll(s)].some(x => !x.closest(".pane.off")), s);
const plan = async p => { await p.evaluate(() => document.querySelector('.tabbar [data-tab="plan"]').click()); await p.waitForTimeout(600); };
const shot = async (p, n) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, {recursive: true}); await p.waitForTimeout(900); await p.screenshot({path: path.join(SHOTS, n + ".png")}); };
const swaps = puts => puts.filter(x => x.path === "/api/profile").map(x => JSON.stringify(x.body.profile.swaps));
const PIL = act("p", today, "other", "pilates", "Pilates", 45), RIDE = act("r", today, "bike", "cycling", "Cycling", 50), YOGA = act("y", today, "other", "yoga", "Yoga", 40);

for (const theme of ["dark", "light"]){
  { const {ctx, p, errs} = await open({acts: [PIL], theme}); const h = await txt(p, ".t6hero");
    t(/Done Pilates/.test(h) && !/Start/.test(h) && !(await has(p, ".liftask")), "1 " + theme + ": 45 min of Pilates checks the lift off, no weights asked", h); await shot(p, "1-pilates-" + theme); t(!errs.length, "1 no page errors", errs[0]); await ctx.close(); }
  { const {ctx, p, errs} = await open({acts: [RIDE], theme}); const h = await txt(p, ".t6hero");
    t(/You did cycling · 50 min/.test(h) && !/Start\b/.test(h) && /Details/.test(h), "2 " + theme + ": a ride on a lift day is what they did instead", h); await shot(p, "2-ride-" + theme);
    await plan(p); t(/Did cycling/.test(await txt(p, "#d-" + today)), "2 Plan says so", await txt(p, "#d-" + today)); t(!errs.length, "2 no page errors", errs[0]); await ctx.close(); }
  { const {ctx, p, errs} = await open({acts: [YOGA], theme}); const h = await txt(p, ".t6hero");
    t(/You did yoga · 40 min/.test(h) && /Start/.test(h) && /still here if you want it/.test(h), "3 " + theme + ": yoga shows, the lift can still start", h); await shot(p, "3-yoga-" + theme); t(!errs.length, "3 no page errors", errs[0]); await ctx.close(); }
}
/* 7 the save sheet asks "What was this?" itself (Matthew, Dec 22: one pop-up, not two), and only when the workout isn't the planned one */
const ROW = act("aaaaaaaaaaaaaaaaaaaa", today, "other", "rowing", "Rowing", 56), RP = {...PROF, goal: "bike", raceDate: null, days: [0, 1, 3, 5], liftDays: [1, 3], bikeLong: 60}, ask = p => txt(p, ".apl-ask"), sheet = p => has(p, ".sheet.apls");
const tapS = async (p, s) => { await p.evaluate(s => { const e = document.querySelector(s), r = !e && /data-n="(\d+)"/.exec(s), i = r && document.querySelector("#apl-r"); if (i){ i.value = r[1]; i.dispatchEvent(new Event("input", {bubbles: true})); } else e.click(); }, s);   /* the iPhone app has a slider (Jan 2) */ await p.waitForTimeout(500); }, said = puts => puts.filter(x => /details$/.test(x.path)).map(x => x.body);
for (const theme of ["dark", "light"]){
  { const {ctx, p, errs, puts} = await open({acts: [ROW], theme, sheet: 1, prof: RP, rename: 1}); let h = await ask(p);
    t(await sheet(p) && /What was this\?/.test(h) && await p.evaluate(() => document.querySelector('.apl-ask [aria-pressed="true"]').innerText) === "Cardio machine" && await p.evaluate(() => document.querySelectorAll(".back:not(.out)").length) === 1, "7 " + theme + ": one sheet, it asks, the likely answer is picked", h);
    const top = await p.evaluate(() => document.querySelector(".apl-ask").getBoundingClientRect().top < document.querySelector(".apl-feel").getBoundingClientRect().top); t(top, "7 the question is above how it felt");
    const ttl = () => p.evaluate(() => document.querySelector(".svb-name").value ?? document.querySelector(".svb-name").innerText); t(await ttl() === "Rowing", "7 the title starts as the ring's name", await ttl());
    await tapS(p, '.apl-ask [data-k="class"]'); t(await ttl() === "Class", "7 the title follows the answer", await ttl()); await tapS(p, '.apl-ask [data-k="yoga"]'); t(await ttl() === "Yoga", "7 and changes with it", await ttl()); await tapS(p, '.apl-ask [data-k="class"]'); await tapS(p, '.apl-scale [data-n="7"]'); h = await ask(p); t(/optional now/.test(h), "7 it says what a class does to the day", h);
    await p.evaluate(() => document.querySelector(".sheet.apls").scrollTo(0, 0)); await shot(p, "6-sheet-" + theme);
    const sm = await p.evaluate(() => [...document.querySelectorAll(".apl-ask button")].filter(b => b.scrollWidth > b.clientWidth + 1).length); t(!sm, "7 every answer fits its button");
    await tapS(p, '[data-act="aplsave"]'); await p.waitForTimeout(700); t(JSON.stringify(said(puts)) === '[{"said":"class","rpe":7}]', "7 Save sends the answer and the effort", JSON.stringify(said(puts)));
    const day = await p.evaluate(() => [...document.querySelectorAll(".t6hero")].filter(x => !x.closest(".pane.off")).map(x => x.innerText.replace(/\s+/g, " ")).join(" | ")); t(/Done Class/.test(day) && /Optional today/.test(day), "7 Today: the ride is done, the lift is optional", day);
    await shot(p, "7-after-class-" + theme); t(!puts.some(x => /name$/.test(x.path)), "7 no name is sent as theirs");
    await p.evaluate(() => document.querySelector('.tabbar [data-tab="activities"]').click()); await p.waitForTimeout(700); const al = await p.evaluate(() => [...document.querySelectorAll(".pane:not(.off)")].map(x => x.innerText).join(" ")); t(/Class/.test(al) && !/Rowing/.test(al), "7 Activities has the same name", al.slice(0, 200)); t(!errs.length, "7 no page errors", errs[0]); await ctx.close(); } }
{ const {ctx, p, puts} = await open({acts: [ROW], sheet: 1}); await tapS(p, '.svb-x'); await p.waitForTimeout(500); t(!said(puts).length, "7 closed without an answer: nothing is saved", JSON.stringify(said(puts)));
  await p.evaluate(id => { location.hash = "#recap=" + id; }, ROW.id); await p.waitForSelector(".askrow", {timeout: 8000}).catch(() => {}); await p.evaluate(() => { const e = document.querySelector(".askrow"); if (e) e.scrollIntoView({block: "center"}); }); await shot(p, "9-later-dark"); const r = await txt(p, ".askrow"); t(/Tell us what it was/.test(r), "7 the workout's page offers it later", r);
  await tapS(p, ".askrow button"); t(/What was this/.test(await ask(p)), "7 and opens the same sheet"); await ctx.close(); }
{ const last = {...ROW, id: "bbbbbbbbbbbbbbbbbbbb", date: "2026-12-03", start_local: "2026-12-03T07:20", said: "class"}, {ctx, p, puts} = await open({acts: [last, ROW], sheet: 1}); const h = await ask(p);
  t(/Filled in from last time/.test(h) && await p.evaluate(() => document.querySelector('.apl-ask [aria-pressed="true"]').innerText) === "Class", "7 the next one like it is filled in, and says so", h); await shot(p, "8-remembered-dark");
  await tapS(p, '[data-act="aplsave"]'); t(said(puts)[0] && said(puts)[0].said === "class", "7 Save confirms it", JSON.stringify(said(puts))); await ctx.close(); }
for (const [row, typed, want] of [[{...ROW, name: "5 AM crew", src_name: "Rowing"}, null, null], [ROW, "Rowing with Sam", "Rowing with Sam"], [ROW, "Rowing", "Rowing"]]){ const {ctx, p, puts} = await open({acts: [row], sheet: 1, rename: 1}), nm = () => p.evaluate(() => document.querySelector("#apl-q").value);
  if (typed){ await tapS(p, '.apl-ask [data-k="class"]'); await p.fill("#apl-q", typed); await tapS(p, '.apl-scale [data-n="7"]'); } else await tapS(p, '.apl-ask [data-k="class"]');
  t(await nm() === (typed || "5 AM crew"), "7 a typed name stays: " + (typed || row.name), await nm()); await tapS(p, '[data-act="aplsave"]'); await p.waitForTimeout(500);
  const sent = puts.filter(x => /(name|details)$/.test(x.path)); t(want ? sent.length === 2 && /details$/.test(sent[0].path) && sent[1].body.name === want : sent.length === 1 && /details$/.test(sent[0].path), "7 saved right: " + (typed || row.name), JSON.stringify(sent)); await ctx.close(); }
for (const [a, what] of [[act("cccccccccccccccccccc", today, "lift", "strength_training", "Strength", 45), "the planned lift"], [act("dddddddddddddddddddd", today, "other", "house_work", "House work", 60), "housework"]]){
  const {ctx, p} = await open({acts: [a], sheet: 1}); t(await sheet(p) && !(await has(p, ".apl-ask")), "7 " + what + ": the sheet opens as before, no question"); await ctx.close(); }
for (const [w, scale] of [[320, 1], [393, 1.75]]){ const {ctx, p} = await open({acts: [ROW], sheet: 1, w, scale}); const o = await p.evaluate(() => { const s = document.querySelector(".sheet.apls"); return s.scrollWidth - s.clientWidth; }); t(o <= 1, "7 fits " + w + " wide at " + scale + "x text", o); await ctx.close(); }
{ const {ctx, p, errs, puts} = await open({acts: [{...RIDE, date: tue, start_local: tue + "T07:30"}], done: base}); await plan(p); const d = await txt(p, "#d-" + tue);
  t(/Did cycling/.test(d) && !/Missed/.test(d) && !swaps(puts).length, "4 Tuesday's ride: not missed and nothing moved", d + swaps(puts)); await shot(p, "4-plan-dark"); t(!errs.length, "4 no page errors", errs[0]); await ctx.close(); }
{ const {ctx, p, errs, puts} = await open({acts: [{...YOGA, date: tue, start_local: tue + "T07:30"}], done: base}); const c = await txt(p, ".shiftc");
  t(swaps(puts)[0] === '[["2026-12-08","2026-12-11"]]' && /gave way to yoga & mobility|gave way to yoga/.test(c) && !/wasn't checked off/.test(c), "4 Tuesday's yoga: the lift moves to Friday and the card says why", c + swaps(puts)); await shot(p, "5-moved-dark"); t(!errs.length, "4 no page errors", errs[0]); await ctx.close(); }
{ const {ctx, p, errs, puts} = await open({done: base}); const h = await txt(p, ".t6hero"), c = await txt(p, ".shiftc");
  t(/Start/.test(h) && /Done/.test(h) && !/You did/.test(h) && swaps(puts).length === 1 && /wasn't checked off/.test(c), "5 nothing done: as before", h + " | " + c); t(!errs.length, "5 no page errors", errs[0]); await ctx.close(); }
for (const [w, scale, theme] of [[320, 1, "dark"], [393, 1.5, "light"], [320, 1.5, "light"]]) for (const a of [RIDE, YOGA]){
  const {ctx, p} = await open({acts: [a], w, scale, theme}); const o = await p.evaluate(() => { const h = [...document.querySelectorAll(".t6hero")].find(x => !x.closest(".pane.off")), r = h.getBoundingClientRect(); return {x: document.documentElement.scrollWidth - innerWidth, cut: [...h.querySelectorAll("*")].filter(e => { const q = e.getBoundingClientRect(); return q.width && (q.right > r.right + 1 || q.left < r.left - 1); }).length}; });
  t(o.x <= 0 && !o.cut, "6 " + w + " wide, text " + scale + "x, " + a.name + ": fits", JSON.stringify(o)); await ctx.close(); }
await b.close(); srv.close(); console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
