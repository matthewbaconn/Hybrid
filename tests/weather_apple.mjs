// The forecast from Apple Weather (api/weather.mjs, Dec 24, 2026): the signed request, Apple's answer in the app's shape, one shared
// answer per place, every way it can fail, the city list, and Apple's credit on every screen that shows the forecast.
// A made-up key and a stand-in Apple; nothing leaves this computer.   node tests/weather_apple.mjs   (SHOTS=dir saves pictures)
import {chromium} from "playwright"; import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import {webcrypto as wc} from "node:crypto";
import {getWeather, weatherToken, resetWeather, weatherAsk, shapeWeather, condWords, localHour, dayStart, findPlace} from "../api/weather.mjs"; import {wxShape} from "./wx_mock.mjs";
process.env.TZ = "America/New_York";   // the pretend phone is there: from 7 PM New York time a computer on UTC is already on the next day
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const root = path.resolve(path.dirname(decodeURIComponent(new URL(import.meta.url).pathname)), "..");

/* ---------- the server ---------- */
const pair = await wc.subtle.generateKey({name: "ECDSA", namedCurve: "P-256"}, true, ["sign", "verify"]);
const pem = "-----BEGIN PRIVATE KEY-----\n" + Buffer.from(await wc.subtle.exportKey("pkcs8", pair.privateKey)).toString("base64").replace(/(.{64})/g, "$1\n") + "\n-----END PRIVATE KEY-----\n";
const env = {WEATHERKIT_KEY: pem, WEATHERKIT_KEY_ID: "ABC123DEFG"}, NY = "America/New_York", NOW = Date.parse("2026-12-24T15:20:00Z");   // 10:20 AM in New York
const dec = s => JSON.parse(Buffer.from(s, "base64url").toString()), jwt = await weatherToken(env, NOW), [h, c, s] = jwt.split(".");
t(dec(h).alg === "ES256" && dec(h).kid === "ABC123DEFG" && dec(h).id === "64M99NJFKH.com.milesetapp.weather", "the token's header names the key, the team and the service");
t(dec(c).iss === "64M99NJFKH" && dec(c).sub === "com.milesetapp.weather" && dec(c).exp - dec(c).iat === 3600 && Object.keys(dec(c)).length === 4, "the token holds only the four claims Apple lists, for one hour");
t(await wc.subtle.verify({name: "ECDSA", hash: "SHA-256"}, pair.publicKey, Buffer.from(s, "base64url"), Buffer.from(h + "." + c)), "the signature checks out with the key's public half");
t(await weatherToken(env, NOW + 49 * 60e3) === jwt && await weatherToken(env, NOW + 51 * 60e3) !== jwt, "a token is reused for 50 minutes, then made again"); resetWeather();
const apple = (from, tz) => ({currentWeather: {temperature: 20, temperatureApparent: 21.4, temperatureDewPoint: 10, conditionCode: "MostlyClear"},
  forecastDaily: {days: [0, 1, 2].map(d => ({forecastStart: new Date(from + d * 86400e3).toISOString(), temperatureMin: 5, temperatureMax: 25}))},
  forecastHourly: {hours: Array.from({length: 72}, (_, i) => ({forecastStart: new Date(from + i * 3600e3).toISOString(), temperature: i % 24, temperatureApparent: i % 24 - 1, humidity: .5, ...(i % 2 ? {} : {temperatureDewPoint: 3}), precipitationChance: .35, windSpeed: 16.09344, conditionCode: "Rain"}))}});
const calls = [], box = new Map(), cache = {match: async k => box.has(k) ? new Response(box.get(k)) : undefined, put: async (k, r) => { box.set(k, await r.text()); }};
const ok = async (u, o) => { calls.push([u, o]); return new Response(JSON.stringify(apple(dayStart(NOW, NY))), {status: 200}); };
const w = await getWeather(env, {lat: "27.64", lon: "-80.4", tz: NY}, {fetch: ok, cache, now: NOW}), u = new URL(calls[0][0]);
t(u.origin === "https://weatherkit.apple.com" && u.pathname === "/api/v1/weather/en/27.65/-80.40" && /^Bearer ey/.test(calls[0][1].headers.Authorization), "Apple is asked for a place rounded to about 5 km, with the token (" + u.pathname + ")");
t(u.searchParams.get("dataSets") === "currentWeather,forecastDaily,forecastHourly" && u.searchParams.get("timezone") === NY && u.searchParams.get("hourlyStart") === "2026-12-24T05:00:00Z" && u.searchParams.get("hourlyEnd") === "2026-12-27T05:00:00Z", "three days from midnight in the member's time zone");
t(w.now.temp_f === 68 && w.now.feels_f === 71 && w.now.dew_f === 50 && w.now.cond === "Mostly clear" && w.now.precip_pct === 35 && w.today.lo_f === 41 && w.today.hi_f === 77, "Celsius and 0 to 1 become Fahrenheit and percent " + JSON.stringify(w.now));
t(w.hours.length === 72 && w.hours[0].t === "2026-12-24T00:00" && w.hours[7].t === "2026-12-24T07:00" && w.hours[7].temp_f === 44.6 && w.hours[7].wind_mph === 10, "each hour carries its local time, and wind is in mph");
t(Math.abs(w.hours[21].dew_f - 50.1) < .4, "an hour without a dew point gets one from its humidity (" + w.hours[21].dew_f + ")");
await getWeather(env, {lat: "27.66", lon: "-80.41", tz: NY}, {fetch: ok, cache, now: NOW + 60e3}); t(calls.length === 1, "a neighbor in the same town shares the answer: Apple was asked once");
await getWeather(env, {lat: "28.4", lon: "-80.41", tz: NY}, {fetch: ok, cache, now: NOW}); t(calls.length === 2, "another town is asked for on its own");
let n = 0; const never = async () => { n++; throw new Error("asked"); };
t((await getWeather({}, {lat: 1, lon: 1}, {fetch: never, cache: null})).off === true && n === 0, "without the key the answer is off, and nobody is asked");
for (const q of [{}, {lat: "", lon: ""}, {lat: null, lon: null}, {lat: "x", lon: 1}, {lat: 91, lon: 0}, {lat: 0, lon: 181}, {lat: "../../", lon: "1"}]) t((await getWeather(env, q, {fetch: never, cache: null})).bad === true && n === 0, "a place that isn't one is refused: " + JSON.stringify(q));
t(weatherAsk({lat: 1, lon: 1, tz: "Not/AZone&x=1"}, NOW).tz === NY, "a made-up time zone falls back");
for (const [name, f] of [["Apple 401", async () => new Response("", {status: 401})], ["Apple 429", async () => new Response("", {status: 429})], ["Apple 500", async () => new Response("", {status: 500})], ["an answer without a forecast", async () => new Response("{}")], ["no answer (SyntaxError)", async () => new Response("<html>")],
  ["no answer (TypeError)", async () => { throw new TypeError("net"); }], ["Apple took too long", async () => { throw new DOMException("x", "TimeoutError"); }]]){ const b2 = new Map(), r = await getWeather(env, {lat: 1, lon: 1, tz: NY}, {fetch: f, cache: {match: async () => undefined, put: async (k, v) => b2.set(k, v)}, now: NOW}); t(r.fail === name && !b2.size, "a failure says why and is never kept: " + r.fail); }
t((await getWeather({...env, WEATHERKIT_KEY: "not a key"}, {lat: 1, lon: 1}, {fetch: never, cache: null, now: NOW})).fail && n === 0, "a badly pasted key fails quietly instead of crashing"); resetWeather();
for (const [now, d0, hrs] of [["2027-03-14T18:00:00Z", "2027-03-14T05:00:00.000Z", 23], ["2027-11-07T18:00:00Z", "2027-11-07T04:00:00.000Z", 25]]){ const a = dayStart(Date.parse(now), NY), z = dayStart(Date.parse(now) + 86400e3, NY); t(new Date(a).toISOString() === d0 && (z - a) / 3600e3 === hrs, "midnight is right on the clock-change day (" + hrs + " hours)"); }
t(localHour(Date.parse("2026-12-24T18:30:00Z"), "Asia/Kolkata") === "2026-12-25T00:00" && shapeWeather({currentWeather: {temperature: 1}}, NY, NOW) === null, "midnight reads 00, and half an answer is no answer");
t(condWords("ScatteredThunderstorms") === "Thunderstorms" && condWords("BlowingSnow") === "Blowing snow" && condWords("<b>") === "" && condWords(undefined) === "", "condition names read as plain words");
for (const [q, want] of [["Vero Beach", "Vero Beach, Florida"], ["vero beach fl", "Vero Beach, Florida"], ["Portland, ME", "Portland, Maine"], ["Portland", "Portland, Oregon"], ["New York", "New York City, New York"], ["saint louis mo", "St. Louis, Missouri"], ["Paris, France", "Paris, Île-de-France"], ["London, Ontario", "London, Ontario"], ["Boston, MA, USA", "Boston, Massachusetts"], ["zurich", "Zürich, Zurich"]]) t((findPlace(q) || {}).place === want, "city list: " + q + " is " + want);
for (const q of ["", "a", "Zzzzqq", null, "|||", "x".repeat(500), "$&", "Portland, Narnia"]) t(findPlace(q) === null, "city list: nothing for " + JSON.stringify(q).slice(0, 24));
const html = fs.readFileSync(path.join(root, "index.html"), "utf8"); t(!/open-meteo/i.test(html) && !/WEATHERKIT|weatherkit\.apple\.com/.test(html), "the app itself never calls a weather service, old or new");

/* ---------- the screens ---------- */
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json", ".woff2": "font/woff2"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html"; fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(0);
await new Promise(r => srv.once("listening", r)); const O = "http://localhost:" + srv.address().port, SHOTS = process.env.SHOTS;
await import(path.join(root, "plan.js")); const HP = globalThis.HP, today = HP.isoLocal(new Date()), dw = (new Date(today + "T12:00:00").getDay() + 6) % 7, start = HP.addDays(HP.mondayOf(today), -21);
const prof = {name: "Casey", goal: "half", raceDate: HP.addDays(today, 84), days: [dw, (dw + 2) % 7, (dw + 4) % 7, (dw + 5) % 7], longDay: (dw + 5) % 7, weekly: 22, longest: 8, prDist: "10k", prSec: 3000, lifts: 0, liftExp: "Some", weight: 160, start, built: start, pv: 2, age: 30};
const clockAt = h => { const d = new Date(today + "T00:00:00"); d.setHours(h, 20); return +d; };   // a set time today, so the line's words ("best today 8–11 AM") don't depend on when this runs
const me = o => ({user: {id: "u1", name: "Casey Runner", email: "casey@example.com", terms_at: "2026-11-01T10:00:00Z", created: start}, profile: prof, activities: o.d1 ? [] : [{id: "a1", date: HP.addDays(today, -2), type: "run", name: "Run", mi: 4, minutes: 40, source: "manual"}], done: [], features: o.f || {}, strava: {available: true, connected: false}, garmin: {available: true, connected: !!o.sync, last_push: o.sync ? new Date((o.at != null ? clockAt(o.at) : Date.now()) - 36 * 6e4).toISOString() : null}, health_link: {on: false}, push: {key: "", devices: 0}, health: [{date: today, steps: 6200, sleep_h: 7.4, rhr: 52, hrv: 61, source: "garmin"}], food: [], devices: [],
  settings: {tz: NY, run_time: "07:00", morning: "07:00", ai: false, ...(o.city === false ? {} : {lat: 40.7, lon: -74, place: "Test City"})}, founding: null});
const fc = (tf, df) => { const time = [], T = []; for (let d = 0; d < 3; d++) for (let h = 0; h < 24; h++){ time.push(HP.addDays(today, d) + "T" + String(h).padStart(2, "0") + ":00"); T.push(tf + (h > 12 && h < 18 ? 5 : 0)); } const z = x => T.map(() => x);
  return wxShape({current: {temperature_2m: tf, apparent_temperature: tf + 5, dew_point_2m: df, weather_code: 1}, daily: {temperature_2m_min: [tf - 8], temperature_2m_max: [tf + 6]}, hourly: {time, temperature_2m: T, apparent_temperature: T, dew_point_2m: z(df), precipitation_probability: z(10), weather_code: z(1), wind_speed_10m: z(4)}}); };
const b = await chromium.launch();
async function open(o = {}){
  const ctx = await b.newContext({viewport: {width: o.w || 393, height: 852}, deviceScaleFactor: SHOTS ? 2 : 1, isMobile: true, hasTouch: true, colorScheme: o.th || "dark", timezoneId: NY}), p = await ctx.newPage(), asked = [], out = []; if (o.at != null) await p.clock.setFixedTime(clockAt(o.at));
  p.on("pageerror", e => t(false, "page error: " + e.message)); p.on("request", r => { const x = new URL(r.url()); if (/meteo|weather/.test(x.host)) out.push(x.host); });
  await ctx.addInitScript(th => { const s = localStorage; s.setItem("hp-token", "t"); s.setItem("hy-new", "9999"); s.setItem("hy-nask", String(Date.now())); s.setItem("hy-ftour", "1"); s.setItem("hy-nonew", "1"); s.setItem("hy-theme", th); }, o.th || "dark");
  await p.route("**/*", r => { const x = new URL(r.request().url()); if (x.origin === O) return r.continue(); if (!/workers\.dev$/.test(x.host)) return r.abort();
    if (x.pathname === "/api/weather"){ asked.push(x.search); return r.fulfill(o.fail ? {status: 502, json: {error: "x"}} : {json: o.off ? {off: true} : fc(...(o.fc || [88, 74]))}); }
    if (x.pathname === "/api/places") return r.fulfill({json: {place: findPlace(x.searchParams.get("q"))}});
    return r.fulfill({json: x.pathname === "/api/me" ? me(o) : {ok: true}}); });
  await p.goto(O + "/"); await p.waitForSelector(".tdy.t6", {timeout: 20000}); await p.waitForTimeout(1500);
  return {ctx, p, asked, out, snap: async k => { if (SHOTS){ fs.mkdirSync(SHOTS, {recursive: true}); await p.waitForTimeout(500); await p.screenshot({path: path.join(SHOTS, k + "-" + (o.th || "dark") + ".png")}); } }};
}
const credit = (p, sel) => p.evaluate(sel => { const e = [...document.querySelectorAll(sel + " .wxcr")].find(x => x.getClientRects().length); if (!e) return null; const a = e.querySelector("a"), r = e.getBoundingClientRect(), m = e.querySelector(".wxcr-m svg").getBoundingClientRect(); return {txt: e.innerText.replace(/\s+/g, " "), href: a.href, off: r.right > innerWidth || r.left < 0, mark: m.width > 6 && m.height > 6, size: parseFloat(getComputedStyle(e).fontSize)}; }, sel);
const LINK = "https://developer.apple.com/weatherkit/data-source-attribution/", good = c => !!c && /Weather/.test(c.txt) && /Data sources/.test(c.txt) && c.href === LINK && !c.off && c.mark && c.size >= 11;
// Today's quiet form (Boss, Dec 26): Apple's mark, no link. The link is on the Weather screen that line opens, and on the workout page.
const quiet = p => p.evaluate(() => { const e = [...document.querySelectorAll(".tdy.t6 .t6wxm, .tdy.t6 .wxcr")].filter(x => x.getClientRects().length); if (!e.length) return null; const x = e[0], r = x.getBoundingClientRect(), m = x.querySelector(".wxcr-m svg").getBoundingClientRect(), b = x.closest(".t6wx"), t = b && b.querySelector("b").getBoundingClientRect();
  return {n: e.length, txt: x.innerText.replace(/\s+/g, " "), links: document.querySelectorAll('.tdy.t6 a[href*="weatherkit"]').length, fits: r.right <= innerWidth && r.left >= 0 && m.width > 6 && m.height > 6 && x.scrollWidth <= x.clientWidth + 1, inLine: !!b && Math.abs((t.top + t.bottom) / 2 - (r.top + r.bottom) / 2) < 3, px: parseFloat(getComputedStyle(x).fontSize)}; });
const okQ = c => !!c && c.n === 1 && !c.links && c.fits && c.px >= 12 && /Weather/.test(c.txt);
for (const th of ["dark", "light"]){
  { const x = await open({th, sync: true, fc: [58, 44], at: 10}), c = await quiet(x.p); t(okQ(c) && /10 AM–1 PM/.test(await x.p.innerText(".t6wx")), th + ": with the longest words the mark still shows whole, on the line or under it " + JSON.stringify(c)); await x.ctx.close(); }
  { const x = await open({th, sync: true, fc: [58, 44], at: 8}), p = x.p, c = await quiet(p); t(okQ(c) && c.inLine && /58°/.test(await p.innerText(".t6wx")), th + ": Today shows the forecast with Apple's mark at the end of its line and no link " + JSON.stringify(c)); await x.snap("mild");
    t(await p.evaluate(() => { const l = q => { const r = document.createRange(); r.selectNodeContents(document.querySelector(q)); return r.getBoundingClientRect().left; }; return Math.abs(l(".t6rcard .syncline") - l(".t6rcard .srcb span")) < 1; }), th + ": the lines under the rings start at the same place"); await x.ctx.close(); }
  const x = await open({th, sync: true}), p = x.p, c1 = await quiet(p); t(okQ(c1) && /88°/.test(await p.innerText(".t6wx")), th + ": and on a hot day " + JSON.stringify(c1)); await x.snap("today");
  await p.click(".t6wx"); await p.waitForSelector(".wx-t"); await p.waitForTimeout(700); const c2 = await credit(p, ".card:has(.wx-t) ~"); t(good(c2), th + ": the Weather screen has it too " + JSON.stringify(c2)); await x.snap("weather");
  t(x.asked.length === 1 && /lat=40\.7&lon=-74&tz=America%2FNew_York/.test(x.asked[0]) && !x.out.length, th + ": the phone asks only our server, once (" + x.asked + ")");
  await p.evaluate(() => document.querySelector('[data-act="back"]').click()); await p.waitForTimeout(700); await p.evaluate(() => document.querySelector('#tabbar [data-tab="plan"]').click()); await p.waitForTimeout(1500);
  await p.evaluate(() => { const e = document.querySelector(".sd.now, .pv6-sd.now"); if (e){ e.click(); const c = document.getElementById("d-" + e.dataset.date); if (c) c.click(); } }); await p.waitForTimeout(900);
  const c3 = await credit(p, ".sess"); t(good(c3) && /Changed by Mileset/.test(c3.txt), th + ": a workout with weather-adjusted paces says Mileset changed Apple's numbers"); await p.evaluate(() => { const e = document.querySelector(".sess .wxcr"); if (e) e.scrollIntoView({block: "center"}); }); await x.snap("workout");
  await x.ctx.close();
}
// Build 13's screens: the simpler Today, More for you, day one (no weather line there, but the workout's paces are ours) and the phone coach
const chg = c => good(c) && /Changed by Mileset/.test(c.txt), tap = (p, q) => p.evaluate(q => { const e = document.querySelector(q); if (!e) throw new Error("no " + q); e.click(); }, q), cnt = p => p.evaluate(() => [...document.querySelectorAll(".tdy.t6 .t6wxm, .tdy.t6 .wxcr")].filter(x => x.getClientRects().length).length);
for (const simple of [true, false]) for (const d1 of [false, true]){
  const x = await open({f: {simple}, d1}), p = x.p, nm = (simple ? "simpler Today" : "Today") + (d1 ? ", day one" : "");
  const c = await quiet(p); t(okQ(c) && /Changed by Mileset/.test(c.txt), nm + ": one quiet credit, saying the paces are changed " + JSON.stringify(c)); await x.snap("b13-" + (simple ? "simple" : "today") + (d1 ? "-day1" : ""));
  if (simple && !d1){ await tap(p, '[data-scr="foryou"]'); await p.waitForTimeout(900); const w = await p.evaluate(() => /Weather/.test((document.querySelector(".t6tiles") || {}).innerText || "")); t(w && good(await credit(p, ".t6tiles ~")), "More for you: the weather number has its credit"); await x.snap("b13-foryou"); await tap(p, '[data-act="back"]'); await p.waitForTimeout(700); }
  if (!d1 && !simple){ const pc = x => (/\d+:\d\d(–\d+:\d\d)?(?=\s*\/mi)/.exec(x) || [])[0], card = pc(await p.innerText(".t6hero .t6d")); await tap(p, '.t6hero [data-act="t6start"]'); await p.waitForTimeout(1200); const go = await p.$("#player"); t(!!go && chg(await credit(p, "#player")), "the phone coach on a hot day has it"); const got = pc(await p.innerText("#player")); t(!!card && got === card, "the phone coach shows the same hot-day pace as Today (" + card + ", " + got + ")"); await x.snap("b13-coach"); }
  await x.ctx.close();
}
{ const x = await open({f: {simple: true}, d1: true, fc: [58, 44]}); t(await cnt(x.p) === 0, "simpler Today, day one, mild: no weather shown, no credit"); await x.ctx.close(); }
{ const x = await open({f: {simple: true}, fc: [58, 44]}), c = await quiet(x.p); t(okQ(c) && !/Changed/.test(c.txt), "a mild day changes no paces, so the credit doesn't say so"); await x.ctx.close(); }
{ const x = await open({fc: [58, 44]}); await tap(x.p, '.t6hero [data-act="t6start"]'); await x.p.waitForTimeout(1200); t(!!await x.p.$("#player") && !await x.p.$("#player .wxcr"), "the phone coach on a mild day has no credit"); await x.ctx.close(); }
{ const x = await open({w: 320}); t(okQ(await quiet(x.p)) && await x.p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "smallest iPhone: the credit fits"); await x.ctx.close(); }
{ const x = await open({off: true}), txt = await x.p.innerText(".tdy.t6"); t(!/weather/i.test(txt) && !await x.p.$(".wxcr"), "no key yet: Today shows no weather, no error and no credit"); await x.snap("off");
  await x.p.evaluate(() => document.querySelector('#tabbar [data-tab="plan"]').click()); await x.p.waitForTimeout(1200); t(!/paces include/.test(await x.p.innerText("body")), "no key yet: paces are the plan's own"); await x.ctx.close(); }
{ const x = await open({fail: true}); t(/didn't load/.test(await x.p.innerText(".t6wx")) && !await x.p.$(".wxcr"), "Apple down: one line to try again"); await x.ctx.close(); }
{ const x = await open({city: false}), p = x.p; await p.click(".t6wx"); await p.waitForSelector("#wx-city"); await p.fill("#wx-city", "Nowhereville"); await p.click('[data-act="wxcity"]'); await p.waitForTimeout(500); t(/Couldn't find that city/.test(await p.innerText("body")), "an unknown city says so");
  await p.fill("#wx-city", "Vero Beach, FL"); await p.click('[data-act="wxcity"]'); await p.waitForSelector(".wx-t"); t(/Vero Beach, Florida/.test(await p.innerText(".wx-c")) && /lat=27\.64&lon=-80\.4&/.test(x.asked[0]), "a typed city finds its forecast"); await x.ctx.close(); }
await b.close(); srv.close(); console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
