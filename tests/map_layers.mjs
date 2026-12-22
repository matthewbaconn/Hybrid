// The map under every route (Dec 22, 2026, option A): Apple's light map in dark and light mode, and the Standard / Satellite / Hybrid
// button. A fake member and a mocked API; the iPhone's map plugin and Apple's MapKit JS are stand-ins, so this checks our side:
// the picture lines up with the route, the choice is kept, moves ask again, and every failure ends on a map or the route on its own.
// The real Apple map is checked in a simulator (docs/maps.md). Nothing leaves the machine.
// Run: node tests/map_layers.mjs        PART=dark|light|fail|web runs one part.        SHOTS=<dir> also saves phone pictures.
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import {fileURLToPath} from "node:url";
import {packTrack, garminRows} from "../api/track.mjs";
const root = path.resolve(process.env.ROOT || path.join(path.dirname(fileURLToPath(import.meta.url)), "..")), SHOTS = process.env.SHOTS || "";
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const read = f => fs.readFileSync(path.join(root, f), "utf8"), html = read("index.html");

/* ---- the iPhone side is wired up ---- */
const pbx = read("ios/App/App.xcodeproj/project.pbxproj"), sw = read("ios/App/App/MilesetMapPlugin.swift");
t((pbx.match(/MilesetMapPlugin\.swift/g) || []).length >= 6 && /MilesetMapPlugin\.swift in Sources \*\/,/.test(pbx), "the plugin is in the Xcode project and its build");
t(/registerPluginInstance\(MilesetMapPlugin\(\)\)/.test(read("ios/App/App/MilesetViewController.swift")) && /jsName = "MilesetMap"/.test(sw), "the app registers it as MilesetMap");
t(/userInterfaceStyle: \.light/.test(sw), "Apple's map is always drawn light");
t(!/a6-tiles|rc-tiles|dark-tiles/.test(html), "no dark filter is left on any map");

const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json", ".woff2": "font/woff2"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html"; const f = path.join(root, p); if (!f.startsWith(root)){ r.writeHead(404); r.end(); return; }
  fs.readFile(f, (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); });
await new Promise(r => srv.listen(0, "127.0.0.1", r)); const ORIGIN = "http://127.0.0.1:" + srv.address().port;
const TODAY = new Date().toLocaleDateString("en-CA", {timeZone: "America/New_York"}), add = n => { const x = new Date(TODAY + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
function enc(pts){ let out = "", pl = 0, pg = 0; const one = v => { v = v < 0 ? ~(v << 1) : v << 1; let s = ""; while (v >= 0x20){ s += String.fromCharCode((0x20 | (v & 0x1f)) + 63); v >>= 5; } return s + String.fromCharCode(v + 63); };
  for (const [la, lg] of pts){ const a = Math.round(la * 1e5), g = Math.round(lg * 1e5); out += one(a - pl) + one(g - pg); pl = a; pg = g; } return out; }
const START = [38.889, -77.023], loop = Array.from({length: 120}, (_, i) => { const a = i / 119 * 1.8 * Math.PI; return [38.889 + .009 * Math.sin(a), -77.035 + .012 * Math.cos(a)]; });
const id = n => String(n).padStart(20, "0"), poly = enc(loop);
const track = packTrack(garminRows(Array.from({length: 580}, (_, i) => { const a = i / 579 * 1.8 * Math.PI, d = i / 579 * 8047; return {latitudeInDegree: 38.889 + .009 * Math.sin(a), longitudeInDegree: -77.035 + .012 * Math.cos(a),
  startTimeInSeconds: 1796900000 + i * 5, timerDurationInSeconds: i * 5, totalDistanceInMeters: d + 60 * Math.sin(a * 3), heartRate: Math.round(140 + 25 * Math.sin(a)), elevationInMeters: 20 + 15 * Math.sin(a * 2)}; })), enc);
const ACTS = Array.from({length: 9}, (_, i) => ({id: id(i + 1), source: "garmin", ext_id: "g" + i, date: add(-1 - i), start_local: add(-1 - i) + "T07:10", type: "run", name: i ? "Run " + (i + 1) : "Long run", mi: 5, minutes: 47.6, avg_hr: 148, max_hr: 170, poly, trk: i === 0 ? 1 : 0}));
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
// Apple's map as the page would get it: land, a street grid fixed to the ground and the type's color, so a wrong area shows
const NATIVE = mode => { window.__shots = []; window.__mode = mode;
  const snapshot = q => { window.__shots.push(q); if (window.__mode === "fail") return Promise.reject(new Error("offline"));
    const c = document.createElement("canvas"); c.width = q.width * q.scale; c.height = q.height * q.scale; const g = c.getContext("2d"); g.fillStyle = {standard: "#F7F3E9", satellite: "#3E4A35", hybrid: "#4B5A40"}[q.type]; g.fillRect(0, 0, c.width, c.height);
    g.strokeStyle = q.type === "standard" ? "#FFFFFF" : "#7D8A70"; g.lineWidth = 6 * q.scale; const st = 1 / 131072;
    for (let x = Math.floor(q.x / st) * st; x < q.x + q.w; x += st){ const X = (x - q.x) / q.w * c.width; g.beginPath(); g.moveTo(X, 0); g.lineTo(X, c.height); g.stroke(); }
    for (let y = Math.floor(q.y / st) * st; y < q.y + q.h; y += st){ const Y = (y - q.y) / q.h * c.height; g.beginPath(); g.moveTo(0, Y); g.lineTo(c.width, Y); g.stroke(); }
    return new Promise(ok => setTimeout(() => ok({image: c.toDataURL("image/jpeg", .8)}), 40)); };
  const quiet = new Proxy({}, {get: (o, k) => k === "then" ? undefined : k === "addListener" ? () => Promise.resolve({remove(){}}) : () => new Promise(() => {})});
  window.Capacitor = {isNativePlatform: () => true, getPlatform: () => "ios", Plugins: new Proxy({MilesetMap: {snapshot}}, {get: (o, k) => o[k] || (typeof k === "string" && /^[A-Z]/.test(k) ? quiet : undefined)})}; };
const MAPKIT = refuse => `(() => { const L = {}; window.__mk = {maps: [], live: 0}; class MapRect { constructor(x, y, w, h){ Object.assign(this, {x, y, w, h}); } }
  class Map { constructor(el, o){ this.el = el; this.o = o; this.mapType = o.mapType; __mk.maps.push(this); __mk.live++; el.style.background = "#F7F3E9"; el.innerHTML = '<a href="https://example.com/legal">Legal</a>'; }
    setVisibleMapRectAnimated(r){ this.rect = r; } destroy(){ this.dead = 1; __mk.live--; } }
  Map.ColorSchemes = {Light: "light", Dark: "dark"}; Map.MapTypes = {Standard: "standard", Satellite: "satellite", Hybrid: "hybrid"};
  class Padding { constructor(t, r, b, l){ Object.assign(this, {t, r, b, l}); } } window.mapkit = {Map, MapRect, Padding, ColorScheme: {Light: "light"}, MapType: Map.MapTypes, addEventListener: (k, f) => { L[k] = f; }, load: () => Promise.resolve()}; ${refuse ? 'setTimeout(() => L.error && L.error({status: "Unauthorized"}), 60);' : ""} })();`;

const b = await chromium.launch();
async function open({theme = "dark", native = "", host = "", refuse = false, tiles = true, kind = ""} = {}){
  const ctx = await b.newContext({viewport: {width: 393, height: 852}, isMobile: true, hasTouch: true, deviceScaleFactor: SHOTS ? 2 : 1, timezoneId: "America/New_York", locale: "en-US", serviceWorkers: "block"});
  if (native) await ctx.addInitScript(NATIVE, native);
  await ctx.addInitScript(([theme, ids, kind]) => { try { if (sessionStorage.getItem("set")) return; sessionStorage.setItem("set", "1"); localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-theme", theme);
    localStorage.setItem("hy-actpop", JSON.stringify(ids)); localStorage.setItem("hp-hint", "1"); if (kind) localStorage.setItem("hy-map", kind); } catch(e){} }, [theme, ACTS.map(a => a.id), kind]);
  ctx.setDefaultTimeout(6000); const p = await ctx.newPage(), errs = []; let osm = 0; p.on("pageerror", e => errs.push(e.message));
  await p.route(/fonts\.googleapis|fonts\.gstatic|open-meteo|posthog|connect\.facebook\.net|googletagmanager/, r => r.abort());
  await p.route(/tile\.openstreetmap/, r => { osm++; return tiles ? r.fulfill({contentType: "image/png", body: PNG}) : r.abort(); });
  await p.route(/cdn\.apple-mapkit\.com/, r => r.fulfill({contentType: "text/javascript", headers: {"access-control-allow-origin": "*"}, body: MAPKIT(refuse)}));
  // the web key only counts on app.milesetapp.com: that address and the old one are both served from this copy
  const site = {new: "https://app.milesetapp.com", old: "https://app.hybrdrunning.com"}[host]; let apple = 0; p.on("request", r => { if (/apple-mapkit/.test(r.url())) apple++; });
  if (site) await p.route(u => u.origin === site, r => { const u = new URL(r.request().url()), f = path.join(root, u.pathname === "/" ? "index.html" : u.pathname); return fs.existsSync(f) ? r.fulfill({contentType: types[path.extname(f)] || "application/octet-stream", body: fs.readFileSync(f)}) : r.fulfill({status: 404, body: ""}); });
  const PROFILE = {name: "Alex", goal: "half", raceDate: add(84), goalSec: 6300, weekly: 28, longest: 9, prDist: "10k", prSec: 2880, days: [0, 1, 3, 5, 6], longDay: 6, lifts: 2, liftDays: [1, 4], liftExp: "Some", ownWeek: 1, weight: 168, heightIn: 69, age: 31, sex: "f", start: add(-17), built: add(-17), pv: 3, peak: 40};
  const me = {user: {id: "u1", name: "Alex Runner", email: "fit@example.com", terms_at: "2026-11-01T10:00:00Z", created: add(-40)}, profile: PROFILE, activities: ACTS, lifts: [], done: [], features: {ask: true}, strava: {available: true}, garmin: {available: true, connected: true}, push: {available: true}, settings: {tz: "America/New_York", hr_max: 188}};
  await p.route(/workers\.dev|api\.milesetapp\.com|api\.hybrdrunning\.com/, r => { const u = new URL(r.request().url()); if (/\/track$/.test(u.pathname)) return r.fulfill({json: {track: u.pathname.includes(id(1)) ? track : null}});
    return r.fulfill({json: u.pathname === "/api/me" ? me : {ok: true}}); });
  await p.goto((site || ORIGIN) + "/"); await p.waitForTimeout(1200); await p.evaluate(() => document.querySelector('.tabbar [data-tab="activities"]').click()); await p.waitForTimeout(900);
  const go = async k => { await p.evaluate(i => { const c = document.querySelector('.a6[data-id="' + i + '"]'); (c.querySelector('[data-act="act"],[data-act="actsel"],[data-act="actopen"]') || c).click(); }, id(k)); await p.waitForTimeout(1100); };
  return {p, ctx, errs, go, osm: () => osm, apple: () => apple};
}
const shot = async (p, name) => { if (SHOTS){ fs.mkdirSync(SHOTS, {recursive: true}); await p.waitForTimeout(250); await p.screenshot({path: path.join(SHOTS, name + ".png")}); } };
// how far (px) the picture's own start of the route is from the dot the app draws there
const off = (p, box) => p.evaluate(([box, [la, lg]]) => { const el = document.querySelector(box), im = [...el.querySelectorAll("img.map-pic")].sort((a, b) => b.style.zIndex - a.style.zIndex)[0]; if (!im) return 999;
  const bb = im.getBoundingClientRect(), q = window.__shots.filter(s => Math.abs(s.width - bb.width) < 2 && Math.abs(s.height - bb.height) < 2).pop(); if (!q) return 998;
  const X = (lg + 180) / 360, r = la * Math.PI / 180, Y = (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2, x = bb.left + (X - q.x) / q.w * bb.width, y = bb.top + (Y - q.y) / q.h * bb.height;
  const dots = [...el.querySelectorAll(".leaflet-overlay-pane path")].map(d => d.getBoundingClientRect()).filter(d => d.width > 8 && d.width < 26 && Math.abs(d.width - d.height) < 1);
  return Math.min(...dots.map(d => Math.hypot(d.left + d.width / 2 - x, d.top + d.height / 2 - y))); }, [box, START]);
const kinds = p => p.evaluate(() => window.__shots.map(s => s.type)), menu = async (p, box) => { await p.locator(box + " .rc-ly").click(); await p.waitForTimeout(400); };
const pick = async (p, name) => { await p.locator('#lpm [data-act="mapkind"]', {hasText: name}).click(); await p.waitForTimeout(700); };

/* ---- 1. the iPhone app, dark and light ---- */
const PART = process.env.PART || "", part = k => !PART || PART === k;
for (const theme of ["dark", "light"].filter(part)){
  const {p, ctx, errs, go, osm} = await open({theme, native: "ok"}), T = theme + " iPhone: ";
  t(await p.locator(".a6-map img.map-pic").count() >= 2 && osm() === 0, T + "the list shows Apple's map, no street tiles asked (" + await p.locator(".a6-map img.map-pic").count() + ")");
  t(await off(p, ".a6-map") < 1.5, T + "the list's map lines up with the route (" + (await off(p, ".a6-map")).toFixed(2) + " px)");
  t(await p.locator(".a6-map .rc-ly, .a6 .rc-ly").count() === 0, T + "no layer button in the list"); await shot(p, "list-" + theme);
  await go(1); t(await off(p, ".rc-map") < 1.5, T + "a workout's map lines up (" + (await off(p, ".rc-map")).toFixed(2) + " px)");
  t(await p.locator(".rc-map .rc-s0, .rc-map .rc-s1, .rc-map .rc-s2").count() > 0, T + "the colored route is on it");
  t(await p.evaluate(() => getComputedStyle(document.querySelector(".rc-map")).backgroundColor) === "rgb(246, 242, 235)", T + "light behind the map while it loads");
  await p.locator(".rc .rc-ly").scrollIntoViewIfNeeded(); const r = await p.locator(".rc .rc-ly").boundingBox(), x = await p.locator(".rc .rc-x").boundingBox();
  t(r.width === 44 && r.height === 44 && r.y >= x.y + 44 && Math.abs(r.x - x.x) < 1, T + "the layer button is 44 px, under the full-screen one");
  await shot(p, "workout-" + theme); await menu(p, ".rc");
  const m = await p.evaluate(() => { const e = document.querySelector("#lpm .lp-menu"), q = e.getBoundingClientRect(); return {b: [...e.querySelectorAll("button")].map(x => x.textContent + (x.getAttribute("aria-checked") === "true" ? "*" : "")).join(), in: q.left >= 0 && q.right <= innerWidth && q.bottom <= innerHeight, role: e.getAttribute("role")}; });
  t(m.b === "Standard*,Satellite,Hybrid" && m.in && m.role === "menu", T + "it offers Standard, Satellite and Hybrid, the current one checked (" + m.b + ")"); await shot(p, "menu-" + theme);
  await pick(p, "Satellite"); t((await kinds(p)).pop() === "satellite" && await p.locator(".rc-map img.map-pic").count() === 1 && await p.locator(".rcf").count() === 0, T + "Satellite swaps the picture and doesn't open the full screen"); await shot(p, "satellite-" + theme);
  t(await p.locator(".rc-map .rc-s0, .rc-map .rc-s1, .rc-map .rc-s2").count() > 0 && await off(p, ".rc-map") < 1.5, T + "the colored route stays, still lined up");
  // full screen: same choice, drag asks for the new area
  await p.locator(".rc .rc-x").click(); await p.waitForTimeout(1100); t((await kinds(p)).slice(-2).join() === "satellite,satellite" && await p.locator(".rcf-m img.map-pic").count() === 2, T + "full screen opens on Satellite, with a wider picture under it for dragging");
  t(await off(p, ".rcf-m") < 1.5, T + "full screen lines up (" + (await off(p, ".rcf-m")).toFixed(2) + " px)");
  const n0 = (await kinds(p)).length, bx = await p.locator(".rcf-m").boundingBox(); await p.mouse.move(200, bx.y + 200); await p.mouse.down(); await p.mouse.move(120, bx.y + 150, {steps: 6}); await p.mouse.up(); await p.waitForTimeout(1200);
  t((await kinds(p)).length > n0 && await off(p, ".rcf-m") < 1.5 && await p.locator(".rcf-m img.map-pic").count() === 2, T + "dragging fetches the new area, lined up, old pictures gone");
  const cl = await p.locator(".rcf .rc-x").boundingBox(), ly = await p.locator(".rcf .rc-ly").boundingBox(); t(Math.abs(cl.y - ly.y) < 1 && ly.x + ly.width <= 393 - 15, T + "full screen: Close on the left, layers on the right, same height");
  await menu(p, ".rcf"); t(await p.evaluate(() => { const q = document.querySelector("#lpm .lp-menu button").getBoundingClientRect(); return !!document.elementFromPoint(q.left + 20, q.top + 20).closest("#lpm"); }), T + "its menu opens above the full screen"); await pick(p, "Hybrid"); await shot(p, "full-hybrid-" + theme);
  t((await kinds(p)).includes("hybrid") && await p.locator(".rcf").count() === 1, T + "Hybrid there");
  await p.locator(".rcf .rc-x").click(); await p.waitForTimeout(700); const back = await p.evaluate(() => document.querySelector(".rc-map")._map && window.__shots.length); await p.reload(); await p.waitForTimeout(1200); await p.evaluate(() => document.querySelector('.tabbar [data-tab="activities"]').click()); await p.waitForTimeout(900);
  t(back > 0 && (await kinds(p)).every(k => k === "standard"), T + "the list stays Standard whatever was picked"); await go(1); t((await kinds(p)).includes("hybrid"), T + "the choice is remembered after closing the app");
  await p.locator('[data-act="actback"]').first().click(); await p.waitForTimeout(500); await go(2); t(await p.locator(".rc-m .rc-ly").count() === 1 && await p.locator(".rc-m .rc-x").count() === 0, T + "a workout without color data has the layer button too");
  t(errs.length === 0, T + "no script errors " + errs.slice(0, 2)); await ctx.close();
}
/* ---- 2. when Apple's map can't load ---- */
if (part("fail")){
  let o = await open({native: "fail"}); await o.p.waitForTimeout(1600); await o.go(1); await o.p.waitForTimeout(1700);
  t(o.osm() > 0 && await o.p.locator(".rc-map .leaflet-tile-loaded").count() > 0, "iPhone, Apple's map fails: the street map takes over");
  t(!await o.p.locator(".rc .rc-ly").isVisible(), "and the layer button goes, since there is nothing to choose"); t(o.errs.length === 0, "no script errors " + o.errs.slice(0, 2)); await o.ctx.close();
  o = await open({native: "fail", tiles: false}); await o.p.waitForTimeout(1600); await o.go(1); await o.p.waitForTimeout(2200);
  t(await o.p.locator(".rc-map > svg polyline").count() > 0, "offline: the route is still drawn"); t(o.errs.length === 0, "no script errors " + o.errs.slice(0, 2)); await o.ctx.close();
  o = await open({native: "ok"}); await o.go(1); await o.p.evaluate(() => { window.__mode = "fail"; }); await menu(o.p, ".rc"); await pick(o.p, "Hybrid"); await o.p.waitForTimeout(1400);
  t(await o.p.locator(".rc-map img.map-pic").count() === 1 && /Couldn't load that map/.test(await o.p.evaluate(() => document.body.innerText)), "a type that can't load keeps the map you had and says so"); await o.ctx.close();
}
/* ---- 3. the web app ---- */
if (part("web")){
  let o = await open({host: "old"}); await o.go(1);
  t(o.osm() > 0 && await o.p.locator(".rc-ly").count() === 0 && o.apple() === 0, "the old address (app.hybrdrunning.com): the street map, no layer button, Apple isn't asked");
  t(await o.p.evaluate(() => [...document.querySelectorAll(".rc-map .leaflet-tile-pane, .rc-map .leaflet-layer")].every(e => getComputedStyle(e).filter === "none")), "and it isn't darkened in dark mode");
  t(await o.p.evaluate(() => /OpenStreetMap/.test(document.querySelector(".rc-map .leaflet-control-attribution").textContent)), "and OpenStreetMap is credited"); await o.p.locator(".rc .rc-x").click(); await o.p.waitForTimeout(700);
  t(await o.p.locator(".rcf-m .leaflet-tile-loaded").count() > 0 && await o.p.locator(".rcf .rc-ly").count() === 0 && o.errs.length === 0, "and full screen too, with no script errors " + o.errs.slice(0, 2)); await o.ctx.close();
  o = await open({host: "new", kind: "satellite"}); t(o.osm() === 0 && await o.p.evaluate(() => __mk.maps.length > 0 && __mk.maps.every(m => m.mapType === "standard" && m.o.colorScheme === "light")), "web with a key: Apple's light map in the list, always Standard");
  await o.go(1); const f = () => o.p.evaluate(([la, lg]) => { const m = __mk.maps.filter(x => !x.dead).pop(), q0 = m.el.getBoundingClientRect(), q = {left: q0.left, top: q0.top, width: q0.width, height: q0.height - m.o.padding.b}, r = la * Math.PI / 180, X = (lg + 180) / 360, Y = (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2;
      const x = q.left + (X - m.rect.x) / m.rect.w * q.width, y = q.top + (Y - m.rect.y) / m.rect.h * q.height, d = [...m.el.parentElement.querySelectorAll(".leaflet-overlay-pane path")].map(e => e.getBoundingClientRect()).filter(e => e.width > 8 && e.width < 26 && Math.abs(e.width - e.height) < 1);
      return {off: Math.min(...d.map(e => Math.hypot(e.left + e.width / 2 - x, e.top + e.height / 2 - y))), type: m.mapType}; }, START);
  let s = await f(); t(s.type === "satellite" && s.off < 1.5, "a workout opens on the remembered type, lined up (" + s.off.toFixed(2) + " px)");
  await menu(o.p, ".rc"); await pick(o.p, "Hybrid"); t((await f()).type === "hybrid", "the button changes the live map");
  await o.p.locator(".rc .rc-x").click(); await o.p.waitForTimeout(900); const bx = await o.p.locator(".rcf-m").boundingBox(); await o.p.mouse.move(200, bx.y + 200); await o.p.mouse.down(); await o.p.mouse.move(130, bx.y + 160, {steps: 5}); await o.p.mouse.up(); await o.p.waitForTimeout(500);
  s = await f(); t(s.type === "hybrid" && s.off < 1.5, "full screen follows a drag (" + s.off.toFixed(2) + " px)");
  t(await o.p.evaluate(() => { const a = [...document.querySelectorAll(".rcf-m .map-mk a")][0], q = a.getBoundingClientRect(); return document.elementFromPoint(q.left + 3, q.top + 3) === a; }), "Apple's legal link can be tapped");
  await o.p.locator(".rcf .rc-x").click(); await o.p.waitForTimeout(700); await o.p.evaluate(() => document.querySelector('[data-act="actback"]').click()); await o.p.waitForTimeout(400); await o.p.evaluate(() => scrollTo(0, 9999)); await o.p.waitForTimeout(700);
  t(await o.p.evaluate(() => __mk.live) <= 9, "live maps are taken down again (" + await o.p.evaluate(() => __mk.live) + " left)"); t(o.errs.length === 0, "no script errors " + o.errs.slice(0, 2)); await o.ctx.close();
  o = await open({host: "new", refuse: true}); await o.go(1); t(o.osm() > 0 && await o.p.locator(".rc-map .leaflet-tile-loaded").count() > 0 && !await o.p.locator(".rc .rc-ly").isVisible().catch(() => false), "a refused key falls back to the street map, no button"); t(o.errs.length === 0, "no script errors " + o.errs.slice(0, 2)); await o.ctx.close();
}
await b.close(); srv.close(); console.log(bad ? bad + " map check(s) failed" : "map layers: all checks pass"); process.exit(bad ? 1 : 0);
