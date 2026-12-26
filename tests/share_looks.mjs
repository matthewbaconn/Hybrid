// Share overlays (Build 13, share_looks.js, held as features.overlays): Logo, Name and Side for every kind of workout.
// Checks: held accounts keep the older screen; every picture is clear behind, names Mileset, and names Garmin (with the watch) on Garmin
// workouts only; tidy watch names; long names stay inside; km; white and black; tap copies, hold shares; the Stats switches. Made-up data.
// Run: node tests/share_looks.mjs   (serves this folder itself; SHOT=<dir> saves screenshots)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), ".."), types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".woff2": "font/woff2"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html"; fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(8097);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const day = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10), d = day(1), J = JSON.stringify, W = (id, type, name, x) => ({id, date: d, type, name, mi: 0, ...x}), dev = s => J({dev: s});
export const ACTS = [
  W("run", "run", "Sunday long run", {mi: 8.02, minutes: 68.23, avg_hr: 148, elev_ft: 212, cal: 812, source: "garmin", stats: dev("Garmin Forerunner 265")}),
  W("longwatch", "run", "Half marathon in the rain with everyone from the club", {mi: 13.11, minutes: 112.4, avg_hr: 161, elev_ft: 1212, cal: 1512, source: "garmin", stats: dev("fenix 8 Pro Solar Sapphire Titanium MicroLED - 51mm")}),
  W("ride", "bike", "Easy ride", {mi: 31.4, minutes: 112.1, avg_hr: 131, elev_ft: 308, source: "strava"}),
  W("century", "bike", "Century", {mi: 103.6, minutes: 362, elev_ft: 5210, source: "garmin", stats: dev("Edge 840")}),
  W("swim", "swim", "Pool swim", {mi: 2000 / 1760, minutes: 41.33, source: "garmin", stats: dev("Garmin Swim 2")}),
  W("lift", "lift", "Lower body and press", {minutes: 54, source: "manual"}),
  W("strength", "lift", "Strength", {date: day(2), minutes: 52, avg_hr: 118, cal: 505, source: "garmin", stats: dev("vivoactive5")}),
  // no time saved: the list may not show it, so it is only drawn
  W("calonly", "lift", "Strength", {date: day(3), minutes: 0, cal: 505, source: "garmin"}),
  W("hyrox", "other", "HYROX race", {mi: 5, minutes: 77, avg_hr: 168, source: "garmin", stats: dev("Forerunner 965"), laps: J([282, 268, 291, 164, 302, 287, 305, 302, 310, 281, 304, 124, 308, 298, 331, 461].map((s, i) => [i % 2 ? 50 : 1000, s, 165]))}),
  W("walk", "other", "Evening walk", {sport: "Walking", mi: 2.2, minutes: 41.5, source: "apple", stats: dev("Apple Watch Series 10")}),
  W("yoga", "other", "Yoga", {sport: "Yoga", minutes: 30, avg_hr: 96, source: "garmin", stats: dev("Garmin Venu 3")}),
  W("soccer", "other", "Soccer", {sport: "Soccer", minutes: 90, cal: 640, source: "whoop"})];
const LIFTS = [{date: day(10), ex: "Back squat", weight: 215, reps: 5, sets: 4}, {date: d, ex: "Back squat", weight: 225, reps: 5, sets: 5}, {date: d, ex: "Bench press", weight: 185, reps: 5, sets: 4}, {date: d, ex: "Barbell row", weight: 155, reps: 8, sets: 3}];
const LONG = [["Single arm dumbbell Romanian deadlift", 1025, 12], ["Bulgarian split squat", 185, 10], ["Supercalifragilistic", 62.5, 15]].map(([ex, weight, reps]) => ({date: d, ex, weight, reps, sets: 3}));
const PROF = {name: "Casey", goal: "half", raceDate: day(-84), weekly: 20, longest: 8, prDist: "none", days: [0, 2, 4, 6], longDay: 6, lifts: 2, liftExp: "Some", weight: 170, start: day(3), built: day(3), pv: 1};
const b = await chromium.launch(), errs = [];
export async function phone({theme = "dark", units = "imperial", on = true, w = 393, h = 852, lifts = LIFTS, extra, scale = 2} = {}){
  const ctx = await b.newContext({viewport: {width: w, height: h}, deviceScaleFactor: scale, hasTouch: true, isMobile: true, permissions: ["clipboard-read", "clipboard-write"]}), p = await ctx.newPage(); p.on("pageerror", e => errs.push(e.message));
  await ctx.route(/^https?:\/\/(?!localhost)/, r => r.abort());
  await ctx.route(/hybrid-api|\/api\//, r => { const u = new URL(r.request().url()).pathname; return r.fulfill({json: /\/track$/.test(u) ? {track: null} : u === "/api/me" ? {user: {id: "u1", name: "Casey Runner", email: "u1@t.test", terms_at: "2026-11-01T10:00:00Z", created: day(60) + " 10:00:00"}, profile: PROF, activities: ACTS, lifts, done: [], features: {overlays: on}, strava: {available: false, connected: false}, push: {devices: 0}, settings: {tz: "America/New_York", run_time: "06:30", units_pref: units}} : {ok: true}}); });
  await ctx.addInitScript(th => { localStorage.setItem("hp-token", "a".repeat(64)); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hp-onb-v1-u1", "1"); localStorage.setItem("hy-theme", th); window.__sent = []; navigator.canShare = () => true; navigator.share = async x => { window.__sent.push([x.files[0].name, x.files[0].size, navigator.userActivation.isActive]); }; }, theme);
  if (extra) await ctx.addInitScript(extra);
  await p.goto("http://localhost:8097/"); await p.waitForSelector("#tabbar"); await p.waitForTimeout(700); return p;
}
export async function share(p, id){
  await p.evaluate(() => { const x = document.querySelector('.back [data-lk="close"], .back [data-sh="close"]'); if (x) x.click(); }); await p.waitForTimeout(450); await p.evaluate(() => { const x = document.querySelector('.back.apl:not(.out) [data-act="aplclose"], .back.apl:not(.out) [data-act="close"], .back.apl:not(.out) button[aria-label^="Close"]'); if (x) x.click(); }); await p.waitForTimeout(450); await p.evaluate(() => document.querySelector('[data-tab="activities"]').click()); await p.waitForTimeout(300);
  await p.evaluate(i => { const e = document.querySelector('[data-act="actopen"][data-id="' + i + '"]'); if (e) e.click(); }, id); await p.waitForSelector('[data-act="ashare"][data-id="' + id + '"]'); await p.evaluate(i => document.querySelector('[data-act="ashare"][data-id="' + i + '"]').click(), id); await p.waitForSelector(".slk canvas, .shs canvas"); await p.waitForTimeout(450);
}
const shot = async (p, n) => { if (process.env.SHOT) await p.screenshot({path: path.join(process.env.SHOT, n + ".png")}); };
if (process.argv[1] === new URL(import.meta.url).pathname){
  let p = await phone({on: false}); await share(p, "run"); t(await p.$(".shs") && !(await p.$(".slk")), "held: a member keeps the older share screen"); await p.context().close();
  p = await phone();
  for (const id of ACTS.map(a => a.id).filter(x => x !== "calonly")){ await share(p, id); t(await p.$$eval(".slk-c canvas", c => c.length === 3 && c.every(x => x.width > 60 && x.getBoundingClientRect().width <= x.closest(".slk-c").getBoundingClientRect().width - 20 && x.getBoundingClientRect().height <= x.closest(".slk-c").getBoundingClientRect().height - 10)), id + ": three pictures, each inside its card"); await shot(p, "screen-" + id); }
  // every picture, with the usual figures and with every switch on
  const all = await p.evaluate(async acts => { const L = window.MSShare.looks, F = CanvasRenderingContext2D.prototype.fillText, out = []; await L.fonts(); let seen;
    for (const every of [false, true]) for (const a of acts){ const D = L.read(a); if (every) localStorage.setItem("hy-share", JSON.stringify({looks: {[D.kind]: Object.fromEntries(["lifts", "name", "src", ...D.F.map(f => f.k)].map(k => [k, true]))}})); else localStorage.removeItem("hy-share");
      for (const k of L.keys){ seen = []; CanvasRenderingContext2D.prototype.fillText = function(s){ seen.push(String(s)); return F.apply(this, arguments); }; const c = L.draw(D, k, "black", 4); CanvasRenderingContext2D.prototype.fillText = F;
        const px = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let clear = 0, edge = 0; for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++){ const v = px[(y * c.width + x) * 4 + 3]; if (!v) clear++; else if (x < 3 || y < 3 || x > c.width - 4 || y > c.height - 4) edge++; }
        out.push({id: a.id + (every ? " all on" : ""), k, src: a.source, w: c.width, h: c.height, clear: clear / (c.width * c.height), edge, words: seen.join("|").replace(/\|/g, " ")}); } }
    localStorage.removeItem("hy-share"); return out; }, ACTS);
  const no = f => all.filter(x => !f(x)).map(x => " " + x.id + "/" + x.k).join();
  t(!no(x => x.clear > .5), "nothing behind any picture" + no(x => x.clear > .5)); t(!no(x => !x.edge), "nothing is cut off at an edge" + no(x => !x.edge));
  t(!no(x => /MILESET/.test(x.words.replace(/ /g, ""))), "Mileset's name is on all " + all.length + no(x => /MILESET/.test(x.words.replace(/ /g, ""))));
  t(!no(x => /Garmin/.test(x.words) === (x.src === "garmin")), "Garmin is named on Garmin workouts and nowhere else" + no(x => /Garmin/.test(x.words) === (x.src === "garmin")));
  t(!no(x => / all on/.test(x.id) || !/bpm/.test(x.words)), "no heart rate until it's switched on"); t(!no(x => x.w <= 1500 && x.h <= 1500 && x.w >= 500), "a sensible size" + no(x => x.w <= 1500 && x.h <= 1500 && x.w >= 500));
  const nm = await p.evaluate(() => ["forerunner265", "Garmin fenix 8 - 47mm", "vivoactive5", "Garmin", "", "unknown", "Edge 840", "venu 3S", "epix Pro (Gen 2)", "Forerunner 965"].map(window.MSShare.looks.garminName));
  t(J(nm) === J(["Garmin Forerunner 265", "Garmin fēnix 8", "Garmin vívoactive 5", "Garmin", "Garmin", "Garmin", "Garmin Edge 840", "Garmin Venu 3S", "Garmin epix Pro (Gen 2)", "Garmin Forerunner 965"]), "watch names read properly: " + nm.join(", "));
  if (process.env.SHOT){ await p.evaluate(() => window.MSShare.looks.fonts()); for (const every of [0, 1]) for (const a of ACTS) for (const k of ["logo", "name", "side"]) for (const ink of ["white", "black"]){ const u = await p.evaluate(([a, k, ink, every]) => { const L = window.MSShare.looks, D = L.read(a); if (every) localStorage.setItem("hy-share", JSON.stringify({looks: {[D.kind]: Object.fromEntries(["lifts", "name", "src", ...D.F.map(f => f.k)].map(k => [k, true]))}})); else localStorage.removeItem("hy-share"); const u = L.draw(D, k, ink, 4).toDataURL(); localStorage.removeItem("hy-share"); return u; }, [a, k, ink, every]); fs.writeFileSync(path.join(process.env.SHOT, ["png", a.id, k, ink].join("-") + (every ? "-all" : "") + ".png"), Buffer.from(u.split(",")[1], "base64")); } }
  // copy, hold, colors
  await share(p, "run"); await p.click('.slk-c[data-k="name"] > button'); await p.waitForSelector('.slk-c[data-k="name"].ok');
  const clip = () => p.evaluate(async () => { const it = (await navigator.clipboard.read())[0], bm = await createImageBitmap(await it.getType("image/png")), g = new OffscreenCanvas(bm.width, bm.height).getContext("2d"); g.drawImage(bm, 0, 0); const q = g.getImageData(0, 0, bm.width, bm.height).data; let n = 0, dark = 0, light = 0; for (let i = 3; i < q.length; i += 4){ if (!q[i]) n++; if (q[i] > 250) q[i - 3] < 60 ? dark++ : light++; } return {w: bm.width, clear: n / (bm.width * bm.height), dark, light}; });
  let c = await clip(); t(c.w > 1200 && c.clear > .2 && c.light > 0, `one tap copies it at full size, clear behind (${c.w} wide, ${Math.round(c.clear * 100)}% fully clear)`); await shot(p, "copied");
  await p.click('.slk-i.black'); await p.waitForTimeout(200); await p.click('.slk-c[data-k="logo"] > button'); await p.waitForSelector('.slk-c[data-k="logo"].ok'); c = await clip(); t(c.dark > 0 && !c.light, "the black version copies in black"); await shot(p, "black");
  await p.waitForTimeout(800); const bx = await (await p.$('.slk-c[data-k="side"]')).boundingBox(); await p.mouse.move(bx.x + 90, bx.y + 60); await p.mouse.down(); await p.waitForTimeout(600); t(await p.$(".slk-c.held") && !(await p.evaluate(() => window.__sent.length)), "holding dips the card and waits"); await p.mouse.up(); await p.waitForFunction(() => window.__sent.length);
  const s = await p.evaluate(() => window.__sent); t(s.length === 1 && /^mileset-.*side\.png$/.test(s[0][0]) && s[0][2] && !(await p.$('.slk-c[data-k="side"].ok')), "letting go opens the share sheet once, and doesn't also copy");
  await p.click('.slk-i.white');
  await p.click('[data-lk="close"]'); await p.waitForTimeout(600); t(!(await p.$(".slk")) && await p.$('[data-act="ashare"]'), "X closes Share, back to the workout"); await share(p, "run");
  // stats
  await p.click(".slk-o"); await p.waitForSelector(".slk-l"); await p.waitForTimeout(150); await shot(p, "stats"); const pic = () => p.evaluate(() => document.querySelector(".slk-c canvas").toDataURL()), was = await pic();
  t(/Garmin requires it/.test(await p.textContent(".slk-l")) && !(await p.$('[data-lks="src"]')) && !(await p.isChecked('[data-lks="hr"]')), "Stats: no switch for Garmin and why; heart rate starts off");
  await p.click('.slk-l label:has([data-lks="hr"])'); await p.waitForTimeout(200); t(await pic() !== was, "a switch changes the picture straight away"); await p.click('[data-lk="done"]'); await share(p, "yoga"); await p.click(".slk-o"); t(!(await p.isChecked('[data-lks="hr"]')), "and only for that kind of workout");
  for (const k of await p.$$eval(".slk-l input:checked", e => e.map(x => x.dataset.lks))) await p.click('.slk-l label:has([data-lks="' + k + '"])'); await p.waitForTimeout(200); t(await p.$eval(".slk-c canvas", c => c.width > 60), "with everything off there is still a picture"); await p.context().close();
  // lifts: none logged, long names; kilometers; small and light
  p = await phone({lifts: LONG, theme: "light", scale: 3}); await share(p, "lift"); await shot(p, "long-lifts"); await p.context().close();
  p = await phone({units: "metric", theme: "light"}); await share(p, "run"); const w = await p.evaluate(a => { const L = window.MSShare.looks; return L.pick(L.read(a)).F.map(f => f.v + " " + f.u).join(", "); }, ACTS[0]); t(/12\.9\d? km/.test(w) && /\/km/.test(w) && !/ mi\b/.test(w), "kilometers: " + w); await shot(p, "km"); await share(p, "lift"); await shot(p, "kg"); await p.context().close();
  p = await phone({w: 320, h: 568}); await share(p, "run"); await shot(p, "small"); t(await p.evaluate(() => { const q = document.querySelector(".slk"); return q.scrollWidth <= q.clientWidth && document.querySelector(".slk-f").getBoundingClientRect().bottom <= innerHeight; }), "fits the smallest phone"); await p.context().close();
  // iPhone app: copy goes through the phone's own clipboard, and a browser that can't copy is offered the share sheet
  p = await phone({extra: () => { window.__nat = []; const P = {MilesetClipboard: {image: async o => { window.__nat.push(["copy", o.data.slice(0, 8)]); return {}; }}, Share: {share: async o => { window.__nat.push(["share", o.files[0]]); }}, Filesystem: {writeFile: async o => ({uri: "file:///cache/" + o.path})}}; window.Capacitor = {isNativePlatform: () => true, getPlatform: () => "ios", Plugins: P}; }});
  await share(p, "walk"); await p.click('.slk-c[data-k="logo"] > button'); await p.waitForSelector(".slk-c.ok"); await p.focus('.slk-c[data-k="side"] .slk-s'); await p.keyboard.press("Enter"); await p.waitForFunction(() => window.__nat.length > 1);
  const nat = await p.evaluate(() => window.__nat); t(nat[0][0] === "copy" && nat[0][1] === "iVBORw0K" && nat[1][0] === "share", "in the iPhone app, Copy and Share hand the picture to the phone"); await p.context().close();
  p = await phone({extra: () => { delete window.ClipboardItem; }}); await share(p, "run"); await p.click('.slk-c[data-k="name"] > button'); await p.waitForFunction(() => window.__sent.length); t(true, "where pictures can't be copied, a tap opens the share sheet"); await p.context().close();
  t(!errs.length, "no errors on screen" + errs.slice(0, 3).join(", ")); await b.close(); srv.close(); process.exit(bad ? 1 : 0);
}
