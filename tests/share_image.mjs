// Share pictures (Build 11, share.js): open a workout, tap Share. See-through pictures come first with one-tap Copy, full
// pictures (photo, map, bars, big number) second, and Stats has a switch for each thing on the picture.
// Checks every kind of workout, the switches, heart rate off by default, Garmin's name (its rules want it on every picture),
// the hidden start and finish, no-signal maps, metric, copy, share and download. Made-up data only.
// Run: node tests/share_image.mjs   (serves this folder itself; SHOT=<dir> saves screenshots)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".woff2": "font/woff2"};
let OFF = false; const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (OFF && p === "/share.js") b = Buffer.from(String(b).replace("SH_GARMIN_SEE = true", "SH_GARMIN_SEE = false")); if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(8099);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const day = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10), d = day(1), J = JSON.stringify;
const enc = pts => { let o = "", a = 0, b = 0; const f = v => { v = v < 0 ? ~(v << 1) : v << 1; let s = ""; while (v >= 32){ s += String.fromCharCode((32 | (v & 31)) + 63); v >>= 5; } return s + String.fromCharCode(v + 63); }; for (const [y, x] of pts){ const Y = Math.round(y * 1e5), X = Math.round(x * 1e5); o += f(Y - a) + f(X - b); a = Y; b = X; } return o; };
const loop = Array.from({length: 121}, (_, i) => { const k = i / 120 * 2 * Math.PI; return [40 + .012 * Math.sin(k), -100 + .02 * Math.cos(k)]; }), poly = enc(loop);
const ACTS = [
  {id: "run", date: d, type: "run", name: "Sunday long run", mi: 7.85, minutes: 71.7, avg_hr: 148, elev_ft: 212, cal: 812, source: "garmin", poly, laps: J([572, 564, 560, 551, 546, 541, 531].map(s => [1609, s, 150]).concat([[1368, 438, 160]]))},
  {id: "ride", date: d, type: "bike", name: "Easy ride", mi: 10.1, minutes: 41.3, avg_hr: 131, elev_ft: 308, source: "strava", poly},
  {id: "swim", date: d, type: "swim", name: "Pool swim", mi: 1000 / 1760, minutes: 18.6, source: "garmin", laps: J([108, 111, 113, 118, 120, 115, 109, 107, 110, 105].map(s => [91.44, s, 130]))},
  {id: "lift", date: d, type: "lift", name: "Lower body and press", mi: 0, minutes: 54, source: "garmin"},
  {id: "hyrox", date: d, type: "other", name: "HYROX race", mi: 5, minutes: 77, avg_hr: 168, source: "garmin", laps: J([282, 268, 291, 164, 302, 287, 305, 302, 310, 281, 304, 124, 308, 298, 331, 461].map((s, i) => [i % 2 ? 50 : 1000, s, 165]))},
  {id: "walk", date: d, type: "other", sport: "Walking", name: "Evening walk", mi: 2.2, minutes: 41.5, source: "apple", poly},
  {id: "yoga", date: d, type: "other", sport: "Yoga", name: "Yoga", mi: 0, minutes: 45, avg_hr: 96, source: "manual"}];
const LIFTS = [{date: day(10), ex: "Back squat", weight: 215, reps: 5, sets: 4}, {date: d, ex: "Back squat", weight: 225, reps: 5, sets: 5}, {date: d, ex: "Bench press", weight: 155, reps: 6, sets: 4}];
const PROF = {name: "Casey", goal: "half", raceDate: day(-84), weekly: 20, longest: 8, prDist: "none", days: [0, 1, 2, 3, 4, 5, 6], longDay: 6, lifts: 2, liftExp: "Some", weight: 170, start: day(3), built: day(3), pv: 1};
let units = "imperial"; const b = await chromium.launch();
async function open(theme, extra){
  const ctx = await b.newContext({viewport: {width: 393, height: 852}, hasTouch: true, isMobile: true, permissions: ["clipboard-read", "clipboard-write"]}), p = await ctx.newPage();
  p.errs = []; p.on("pageerror", e => p.errs.push(e.message)); p.on("console", m => { if (/share picture/.test(m.text())) p.errs.push(m.text()); }); p.sent = [];
  await ctx.route(/fonts\.g|tile\.openstreetmap/, r => r.abort()); await ctx.route(/openfreemap/, r => { p.sent.push(r.request().url()); return r.abort(); });   // no signal
  await ctx.route(/hybrid-api|\/api\//, r => { const u = new URL(r.request().url()).pathname; return r.fulfill({json: /\/track$/.test(u) ? {track: null} : u === "/api/me" ? {user: {id: "u1", name: "Casey Runner", email: "u1@t.test", terms_at: "2026-11-01T10:00:00Z", created: day(30) + " 10:00:00"}, profile: PROF, activities: ACTS, lifts: LIFTS, done: [], features: {}, strava: {available: false, connected: false}, push: {devices: 0}, settings: {tz: "America/New_York", run_time: "06:30", units_pref: units}} : {ok: true}}); });
  await ctx.addInitScript(th => { localStorage.setItem("hp-token", "a".repeat(64)); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hp-onb-v1-u1", "1"); localStorage.setItem("hy-theme", th);
    window.__shared = null; navigator.canShare = () => true; navigator.share = async x => { const f = x.files[0], bm = await createImageBitmap(f), g = new OffscreenCanvas(bm.width, bm.height).getContext("2d"); g.drawImage(bm, 0, 0); window.__shared = {name: f.name, w: bm.width, h: bm.height, corner: g.getImageData(4, 4, 1, 1).data[3]}; }; }, theme);
  if (extra) await ctx.addInitScript(extra);
  await p.goto("http://localhost:8099/"); await p.waitForSelector("#tabbar"); await p.waitForTimeout(700); return p;
}
const sheet = async (p, id) => { await p.evaluate(() => document.querySelector('.shs [data-sh="done"]')?.click()); await p.evaluate(() => document.querySelector('.back [data-sh="close"], .back [data-act="close"]')?.click()); await p.waitForTimeout(400); await p.evaluate(() => document.querySelector('[data-tab="activities"]').click()); await p.waitForTimeout(300);
  await p.evaluate(i => document.querySelector('[data-act="actopen"][data-id="' + i + '"]').click(), id); await p.waitForSelector('[data-act="ashare"]'); await p.evaluate(() => document.querySelector('[data-act="ashare"]').click()); await drawn(p); };
const drawn = p => p.waitForFunction(() => { const x = [...document.querySelectorAll(".shs-p > span")]; return x.length && x.every(e => e.querySelector("canvas")); }, null, {timeout: 20000});
const keys = p => p.$$eval(".shs-p > span", e => e.map(x => x.dataset.k)), sw = (p, k) => p.click('.shs label:has([data-shk="' + k + '"])');
const pix = p => p.evaluate(() => document.querySelector(".shs-p canvas").toDataURL().length + ":" + document.querySelector(".shs-p canvas").height);
const shot = async (p, n) => { if (process.env.SHOT) await p.screenshot({path: path.join(process.env.SHOT, n + ".png")}); };

let p = await open("dark");
const want = {run: [["mark", "fine", "split", "tag", "miles", "plan", "route", "bars", "stack", "line", "number"], ["photo", "map", "bars", "number"]], ride: [["mark", "fine", "split", "tag", "route", "stack", "line", "number"], ["photo", "map", "number"]], swim: [["mark", "split", "tag", "miles", "bars", "stack", "line", "number"], ["photo", "bars", "number"]], lift: [["mark", "split", "tag", "best", "lifts", "stack", "line", "number"], ["photo", "bar", "best", "number"]], hyrox: [["mark", "split", "tag", "bars", "stack", "line", "number"], ["photo", "bars", "number"]], walk: [["mark", "fine", "split", "tag", "route", "stack", "line", "number"], ["photo", "map", "number"]], yoga: [["mark", "tag", "number"], ["photo", "number"]]};
for (const id of Object.keys(want)){
  await sheet(p, id); const see = await keys(p);
  await p.click('[data-sh="tab"][data-v=""]'); await drawn(p); const full = await keys(p);
  t(J([see, full]) === J(want[id]), id + ": see-through " + see.join(", ") + "; full " + full.join(", "));
}
// the switches
await sheet(p, "run"); await p.click('[data-sh="opts"]'); await p.waitForSelector(".shs-list"); await drawn(p); await shot(p, "stats");
let L = await p.$$eval(".shs-list input", e => e.map(x => [x.dataset.shk, x.checked]));
t(["dist", "time", "pace", "climb", "hr", "cal", "name"].every(k => L.some(x => x[0] === k)), "Stats has a switch for " + L.map(x => x[0]).join(", "));
t(L.find(x => x[0] === "hr")[1] === false, "heart rate is off until the member turns it on");
t(!L.some(x => /src|dev|garmin/i.test(x[0])) && /Garmin requires it/.test(await p.textContent(".shs-list")), "a Garmin workout has no switch for Garmin's name, and says why");
const h0 = await pix(p); await sw(p, "hr"); await p.waitForFunction(h => { const c = document.querySelector(".shs-p canvas"); return c.toDataURL().length + ":" + c.height !== h; }, h0, {timeout: 5000}); t(true, "a switch changes the picture straight away");
await p.evaluate(() => { const c = document.querySelector(".shs-car"), e = c.children[2]; c.scrollTo({left: e.offsetLeft - (c.clientWidth - e.offsetWidth) / 2}); }); await p.waitForTimeout(500);
t(await p.isChecked('[data-shk="time"]') && await p.isChecked('[data-shk="hr"]'), "swiping to another picture shows that picture's own switches");
await p.reload(); await p.waitForSelector("#tabbar"); await p.waitForTimeout(700); await sheet(p, "run"); await p.click('[data-sh="opts"]');
t(await p.isChecked('[data-shk="hr"]'), "the choice is still there after reopening the app"); await drawn(p);
await sheet(p, "hyrox"); await p.click('[data-sh="opts"]'); t(!(await p.isChecked('[data-shk="hr"]')), "and it only changes that kind of workout"); await drawn(p);
await sheet(p, "ride"); await p.click('[data-sh="opts"]'); L = await p.$$eval(".shs-list input", e => e.map(x => [x.getAttribute("aria-label"), x.checked]));
t(!/Garmin/.test(await p.textContent(".shs-list")) && L.some(x => /app or watch/i.test(x[0]) && !x[1]), "other apps' names are off, with a switch"); await drawn(p);
// everything off still makes a picture
for (const k of await p.$$eval(".shs-list input:checked", e => e.map(x => x.dataset.shk))) await sw(p, k);
await p.waitForTimeout(500); t(await p.evaluate(() => { const c = document.querySelector(".shs-p canvas"); return c.width > 20 && c.height > 20; }), "with every switch off there is still a picture");
// Garmin's name is drawn on every picture of a Garmin workout; start and finish are hidden
const drew = await p.evaluate(async acts => { const M = window.MSShare.on, out = {}, F = CanvasRenderingContext2D.prototype.fillText; let seen = []; CanvasRenderingContext2D.prototype.fillText = function(s){ seen.push(String(s)); return F.apply(this, arguments); };
  for (const a of acts){ const D = M.open(a); for (const [see, st] of [...M.styles(D, true).map(x => [true, x[0]]), ...M.styles(D, false).map(x => [false, x[0]])]) for (const size of see ? ["-"] : ["story", "sq"]){ seen = []; if (see) await M.see(D, st, "#fff", 1); else await M.full(D, st, size, 1, null); out[[a.id, see ? "see" : size, st].join(" ")] = [seen.includes("Garmin"), seen.some(s => /MILESET/i.test(s)), seen.some(s => /bpm/.test(s))]; } }
  CanvasRenderingContext2D.prototype.fillText = F; return out; }, ACTS);
const D = Object.entries(drew), src = k => ACTS.find(a => a.id === k.split(" ")[0]).source;
// the only pictures of a Garmin workout without the word: the plan's own words, and lifts the member logged in Mileset
const FREE = ["run see plan", ...["mark", "split", "tag", "best", "lifts", "number"].map(x => "lift see " + x)], due = k => src(k) === "garmin" && !FREE.includes(k);
t(D.length > 40 && FREE.every(k => k in drew) && D.every(([k, v]) => v[0] === due(k)), "Garmin's name is on all " + D.filter(([k]) => due(k)).length + " pictures that show something Garmin recorded and on no others" + D.filter(([k, v]) => v[0] !== due(k)).map(x => " " + x[0]).join());
const wd = await p.evaluate(a => { const M = window.MSShare.on, F = CanvasRenderingContext2D.prototype.fillText, out = []; for (const k of ["time", "hr", "name"]){ const old = localStorage.getItem("hy-share"); localStorage.setItem("hy-share", JSON.stringify({on: {lift: {[k]: true}}})); let seen = []; CanvasRenderingContext2D.prototype.fillText = function(s){ seen.push(String(s)); return F.apply(this, arguments); }; const D = M.open({...a, avg_hr: 112}); for (const st of ["mark", "split", "tag", "best", "lifts", "stack", "line", "number"]){ seen = []; M.see(D, st, "#fff", 1); out.push(seen.includes("Garmin")); } CanvasRenderingContext2D.prototype.fillText = F; old == null ? localStorage.removeItem("hy-share") : localStorage.setItem("hy-share", old); } return out; }, ACTS.find(a => a.id === "lift"));
t(wd.length === 24 && wd.every(Boolean), "switch on the watch's time, heart rate or name on a lift and Garmin's name comes back");
// white text on a white photo: there has to be something dark right around it
const edge = await p.evaluate(a => { const M = window.MSShare.on, D = M.open(a); return M.styles(D, true).map(([st]) => { const c = M.see(D, st, "#fff", 1), o = document.createElement("canvas"); o.width = c.width; o.height = c.height; const g = o.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, o.width, o.height); g.drawImage(c, 0, 0); const q = g.getImageData(0, o.height - 110, o.width, 80).data; let lo = 255; for (let i = 0; i < q.length; i += 4) lo = Math.min(lo, q[i + 1]); return [st, lo]; }); }, ACTS[0]);
t(edge.every(x => x[1] < 110), "white text has a dark edge that reads on a bright photo (" + edge.map(x => x.join(" ")).join(", ") + ")");
t(D.every(([, v]) => v[1]), "the Mileset name is on every picture" + D.filter(([, v]) => !v[1]).map(x => " " + x[0]).join());
t(D.filter(([k]) => !k.startsWith("run")).every(([, v]) => !v[2]), "no picture shows heart rate by default");
const gap = await p.evaluate(a => { const P = window.MSShare.on.points(a), R = 6371000, r = Math.PI / 180, m = (x, y) => Math.hypot((x[0] - y[0]) * r * R, (x[1] - y[1]) * r * R * Math.cos(x[0] * r)); return [m(P[0], [40, -99.98]), m(P[P.length - 1], [40, -99.98])]; }, ACTS[0]);
t(gap.every(x => x > 150), "the route stops short of where it started and finished (" + gap.map(Math.round).join(" m, ") + " m)");
t(p.sent.length > 0 && p.sent.every(u => /^https:\/\/tiles\.openfreemap\.org\/planet\/latest\/\d+\/\d+\/\d+\.pbf$/.test(u)), "the map asks for plain street tiles, nothing about the member; with no signal the route is drawn alone");
// copy, share, save
await p.reload(); await p.waitForSelector("#tabbar"); await p.waitForTimeout(700);
await sheet(p, "swim"); await p.click('[data-sh="copy"]'); await p.waitForSelector('[data-sh="copy"].ok', {timeout: 8000});
const clip = await p.evaluate(async () => { const it = (await navigator.clipboard.read())[0], bm = await createImageBitmap(await it.getType("image/png")), g = new OffscreenCanvas(bm.width, bm.height).getContext("2d"); g.drawImage(bm, 0, 0); const q = g.getImageData(0, 0, bm.width, bm.height).data; let n = 0; for (let i = 3; i < q.length; i += 4) if (!q[i]) n++; return [bm.width, Math.round(n / (bm.width * bm.height) * 100)]; });
t(clip[1] > 30, "Copy puts a see-through picture on the clipboard (" + clip[1] + "% clear)");
await p.click('[data-sh="share"]'); await p.waitForFunction(() => window.__shared); let s = await p.evaluate(() => window.__shared);
t(s.corner === 0 && /^mileset-.*\.png$/.test(s.name), `Share sends it see-through (${s.w}x${s.h})`);
await p.click('[data-sh="tab"][data-v=""]'); await drawn(p); await p.setInputFiles('.shs input[type="file"]', path.join(root, "icon-512.png")); await p.waitForFunction(() => /Change photo/.test(document.querySelector(".shs-p em").textContent)); await drawn(p);
for (const [size, h] of [["sq", 1080], ["story", 1920]]){ await p.click('[data-sh="size"][data-v="' + size + '"]'); await drawn(p); await p.evaluate(() => { window.__shared = null; }); await p.click('[data-sh="share"]'); await p.waitForFunction(() => window.__shared); s = await p.evaluate(() => window.__shared); t(s.w === 1080 && s.h === h && s.corner === 255, `your own photo as a ${s.w}x${s.h} picture`); }
await p.evaluate(() => { navigator.canShare = () => false; }); const [dl] = await Promise.all([p.waitForEvent("download", {timeout: 10000}), p.click('.shs [data-sh="share"]')]);
t(/^mileset-.*\.png$/.test(dl.suggestedFilename()), "without a share sheet it saves the picture");
t(!p.errs.length, "no errors on screen" + p.errs.slice(0, 3).map(x => " " + x).join()); await p.context().close();
// light, metric, and the switch colour (never green)
units = "metric"; p = await open("light"); await sheet(p, "run"); await p.click('[data-sh="opts"]'); await drawn(p); await shot(p, "stats-light");
const li = await p.textContent(".shs-list"); t(/12\.6\d? km/.test(li) && /\/km/.test(li) && !/ mi\b/.test(li), "metric members get km");
const col = await p.evaluate(() => getComputedStyle(document.querySelector(".shs-list input:checked + i")).backgroundColor.match(/\d+/g).map(Number)); t(Math.max(...col) < 60, "a switch that's on is near-black in light mode (" + col + ")");
await p.context().close();
// iPhone app: Copy and Share go through the phone
p = await open("dark", () => { window.__nat = []; const P = {MilesetClipboard: {image: async o => { window.__nat.push(["copy", o.data.slice(0, 8)]); return {}; }}, Share: {share: async o => { window.__nat.push(["share", o.files[0]]); }}, Filesystem: {writeFile: async o => ({uri: "file:///cache/" + o.path})}}; window.Capacitor = {isNativePlatform: () => true, getPlatform: () => "ios", Plugins: P}; });
await sheet(p, "walk"); await p.click('[data-sh="copy"]'); await p.waitForSelector('[data-sh="copy"].ok', {timeout: 8000}); await p.click('[data-sh="share"]'); await p.waitForFunction(() => window.__nat.length > 1, null, {timeout: 8000}).catch(() => {});
const nat = await p.evaluate(() => window.__nat); t(nat.length === 2 && nat[0][1] === "iVBORw0K" && /\.png$/.test(nat[1][1]), "in the iPhone app, Copy and Share hand the picture to the phone");
await p.context().close();
// our own one-line switch: with it off, no see-through picture says Garmin and full pictures still do
OFF = true; p = await open("dark"); await sheet(p, "run");
const offd = await p.evaluate(async acts => { const M = window.MSShare.on, F = CanvasRenderingContext2D.prototype.fillText, out = []; let seen = []; CanvasRenderingContext2D.prototype.fillText = function(s){ seen.push(String(s)); return F.apply(this, arguments); }; for (const a of acts){ const D = M.open(a); for (const see of [true, false]) for (const [st] of M.styles(D, see)){ seen = []; see ? M.see(D, st, "#fff", 1) : await M.full(D, st, "story", 1, null); out.push([see, seen.includes("Garmin")]); } } return out; }, ACTS.filter(a => a.source === "garmin"));
t(offd.every(([see, g]) => g === !see), "with SH_GARMIN_SEE off, the word leaves every see-through picture and stays on full ones");
await b.close(); srv.close(); process.exit(bad ? 1 : 0);
