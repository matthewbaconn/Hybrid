// Weather-adjusted paces (Dec 8, 2026; Matthew: "pace adjusting based off of the weather, like Runna and Endorphin").
// Today's outdoor easy, long and workout runs slow with temperature + dew point; a mild day changes nothing; a treadmill run is left alone.
// The forecast and the member are made up in the browser; nothing touches the live site.   node tests/weather_pace.mjs
import {chromium} from "playwright"; import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(decodeURIComponent(new URL(import.meta.url).pathname)), "..");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json", ".woff2": "font/woff2"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(8148);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const iso = x => x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0");
const today = iso(new Date()), add = (d, n) => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + n); return iso(x); };
const dw = d => (new Date(d + "T12:00:00").getDay() + 6) % 7;
await import(path.join(root, "plan.js")); const HP = globalThis.HP, mon = HP.mondayOf(today);
const prof = {name: "Casey", goal: "half", raceDate: add(today, 84), days: [dw(today), (dw(today) + 2) % 7, (dw(today) + 4) % 7, (dw(today) + 5) % 7], longDay: (dw(today) + 5) % 7, weekly: 22, longest: 8, prDist: "10k", prSec: 3000,
  lifts: 0, liftExp: "Some", weight: 160, start: HP.addDays(mon, -7 * 3), built: HP.addDays(mon, -7 * 3), pv: 2, age: 30};
const me = {user: {id: "u1", name: "Casey Runner", email: "casey@example.com", terms_at: "2026-11-01T10:00:00Z", created: prof.built}, profile: prof, activities: [], done: [], features: {}, strava: {available: true, connected: false}, garmin: {available: true, connected: false},
  health_link: {on: false}, push: {key: "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U", devices: 0}, health: [], food: [], devices: [], settings: {tz: "America/New_York", run_time: "07:00", morning: "07:00", ai: false, lat: 40.7, lon: -74, place: "Test City"}, founding: null};
const forecast = (tf, df, wind = 0) => { const time = [], T = [], D = []; for (let d = 0; d < 3; d++) for (let h = 0; h < 24; h++){ time.push(add(today, d) + "T" + String(h).padStart(2, "0") + ":00"); T.push(tf); D.push(df); }
  return {current: {temperature_2m: tf, apparent_temperature: tf, dew_point_2m: df, weather_code: 1}, daily: {temperature_2m_min: [tf - 8], temperature_2m_max: [tf + 6]}, hourly: {time, temperature_2m: T, apparent_temperature: T, dew_point_2m: D, precipitation_probability: T.map(() => 0), weather_code: T.map(() => 1), wind_speed_10m: T.map(() => wind)}}; };
const b = await chromium.launch();
async function todayCard(tf, df, venue, wind){
  const ctx = await b.newContext({viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true}), p = await ctx.newPage(); p.on("pageerror", e => console.log("page error: " + e.message));
  await ctx.addInitScript(() => { try { localStorage.setItem("hp-token", "preview"); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-theme", "dark"); } catch(e){} });
  await p.route(/fonts\.g|tile\.openstreetmap|geocoding/, r => r.abort());
  await p.route(/api\.open-meteo\.com/, r => r.fulfill({json: forecast(tf, df, wind)}));
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => { const u = new URL(r.request().url()); return r.fulfill({json: u.pathname === "/api/me" ? me : {ok: true}}); });
  await p.goto("http://localhost:8148/"); await p.waitForTimeout(2800);
  if (venue) await p.evaluate(v => { const e = document.querySelector('[data-act="venue"][data-v="' + v + '"]'); if (e) e.click(); }, venue), await p.waitForTimeout(500);
  const hs = await p.evaluate(() => { const h = document.querySelector(".hero .hs"); return h ? h.innerText.replace(/\s+/g, " ") : null; });   // the Today card
  // the Plan tab draws today's workout card in full (steps and note)
  await p.evaluate(() => document.querySelector('#tabbar [data-tab="plan"]').click()); await p.waitForTimeout(2500); await p.evaluate(() => { const e = document.querySelector(".sd.now, .pv6-sd.now"); if (e) { e.click(); const c = document.getElementById("d-" + e.dataset.date); if (c) c.click(); }   // Plan v6: the day strip scrolls, the day card opens it }); await p.waitForTimeout(900);
  const r = await p.evaluate(() => ({note: [...document.querySelectorAll(".sess .fbnote")].map(x => x.innerText).join(" | "), steps: [...document.querySelectorAll(".sess .steps")].map(x => x.innerText.replace(/\s+/g, " ")).join(" || ")}));
  if (process.env.DBG) { console.log("HS", hs, "URL", await p.evaluate(() => document.body.innerText.slice(0, 300))); await p.screenshot({path: "/tmp/dbg.png"}); }
  r.stats = hs;
  await ctx.close(); return r;
}
const mild = await todayCard(58, 44), hot = await todayCard(88, 74), treadmill = await todayCard(88, 74, "treadmill"), windy = await todayCard(58, 44, null, 20), cold = await todayCard(20, 10), calm = await todayCard(58, 44, null, 5);
console.log("mild:", JSON.stringify(mild)); console.log("hot:", JSON.stringify(hot));
// a pace range "9:46–10:36" or, on a quality day (Dec 16: a Wednesday threshold run shows "8:14 /mi"), a single pace "8:14"
const secs = txt => { const m = /(\d+):(\d\d)(?:\s*[–-]\s*(\d+):(\d\d))?\s*\/(?:mi|km)/.exec(txt || ""); return m ? [+m[1] * 60 + +m[2], m[3] ? +m[3] * 60 + +m[4] : +m[1] * 60 + +m[2]] : null; };
const allPaces = txt => [...String(txt || "").matchAll(/(\d+):(\d\d)(?:\s*[–-]\s*(\d+):(\d\d))?\s*\/(?:mi|km)/g)].map(m => [+m[1] * 60 + +m[2], m[3] ? +m[3] * 60 + +m[4] : +m[1] * 60 + +m[2]]);
const pm = secs(mild && mild.stats), ph = secs(hot && hot.stats);
// The Plan tab can draw more than one workout card (other days sit first on some weekdays), and another day's easy run can share
// today's mild pace, so matching on the mild pace alone can pick the wrong card (Dec 10: CI picked Monday's card on a Thursday).
// Today's card is the one whose mild pace equals the Today card's mild pace AND whose hot pace equals the Today card's hot pace;
// if the heat never reached the workout card, no card matches and the check below fails as it should.
const blocks = x => ((x && x.steps) || "").split(" || "), same = (a, c) => a && c && a[0] === c[0] && a[1] === c[1];
// a card's steps hold several paces (warm-up, the work, cool-down): look for today's pace anywhere in the card, at the same spot hot and mild
const hit = (x, i) => { const a = allPaces(x), c = allPaces(blocks(hot)[i]); const j = a.findIndex((q, k) => same(q, pm) && same(c[k], ph)); return j >= 0 ? [a[j], c[j]] : null; };
const bi = pm && ph ? blocks(mild).findIndex((x, i) => !!hit(x, i)) : -1;
const sm = bi >= 0 ? hit(blocks(mild)[bi], bi)[0] : null, sh = bi >= 0 ? hit(blocks(mild)[bi], bi)[1] : null;
t(!!mild && !!hot && !!mild.stats, "today has an outdoor run card");
t(mild && !/for the heat/.test(mild.note), "a mild morning shows no heat note");
t(hot && /paces include [0-9.]+% for heat/.test(hot.note), "a hot, humid morning says paces are slower for the heat");
t(pm && ph && ph[0] > pm[0] + 10 && ph[1] > pm[1] + 10, "today's pace is slower when hot (" + pm + " -> " + ph + ")");
t(sm && sh && sh[0] > sm[0] + 10, "the workout card's step pace is slower when hot too (" + sm + " -> " + sh + ")");
const pw = secs(windy && windy.stats), pc = secs(cold && cold.stats);
t(windy && /paces include [0-9.]+% for wind 20 mph/.test(windy.note) && pw && pw[0] > pm[0] + 20, "a 20 mph wind slows paces and says so (" + pm + " -> " + pw + ")");
t(cold && /paces include [0-9.]+% for cold/.test(cold.note) && pc && pc[0] > pm[0] + 8, "a 20°F morning slows paces a little and says so (" + pm + " -> " + pc + ")");
t(calm && !/paces include/.test(calm.note) && secs(calm.stats)[0] === pm[0], "a light 5 mph breeze changes nothing");
t(treadmill && !/for the heat/.test(treadmill.note || ""), "a treadmill run gets no heat note");
await b.close(); srv.close(); console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
