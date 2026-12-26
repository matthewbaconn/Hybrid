// The forecast, from Apple Weather (WeatherKit REST API), Dec 24, 2026. Matthew: "yes lets fix the weather".
// The free service the app used before is not for apps with subscriptions. Now the app asks our server, our server asks Apple, and
// the key never leaves the server. Apple's membership includes 500,000 requests a month; one answer is shared by everyone near the
// same place for 30 minutes. Apple gets a place rounded to about 5 km and a time zone, never who asked.
//
// Worker secrets (names only; the values live in Cloudflare, never in the repo):
//   WEATHERKIT_KEY         the .p8 key text from Apple Developer > Keys, with WeatherKit ticked
//   WEATHERKIT_KEY_ID      that key's 10-character Key ID
// Optional vars: WEATHERKIT_SERVICE_ID (default com.milesetapp.weather), APNS_TEAM_ID (the team), WEATHERKIT_HOST (tests only).
// Without the two secrets the answer is {off: true} and the app hides the weather. No other service is asked instead.
//
// Apple's rule: every screen that shows this forecast carries the Apple Weather mark and a link to ATTR_URL (wxCredit in index.html).
import { pemToDer, b64url, b64urlStr, APNS_TEAM } from "./apns.mjs";
import { PLACES, REGIONS } from "./places_data.mjs";

export const WX_TTL = 30 * 60, WX_DAYS = 3, WX_TIMEOUT = 8000;
const enc = new TextEncoder();
export const weatherReady = env => !!(env && env.WEATHERKIT_KEY && env.WEATHERKIT_KEY_ID);

let tok = null;
export function resetWeather(){ tok = null; }
/** The signed token Apple asks for (ES256), good for an hour and reused for 50 minutes. */
export async function weatherToken(env, nowMs = Date.now()){
  const team = String(env.APNS_TEAM_ID || APNS_TEAM).trim(), kid = String(env.WEATHERKIT_KEY_ID).trim(), sub = String(env.WEATHERKIT_SERVICE_ID || "com.milesetapp.weather").trim(), tag = [team, kid, sub, String(env.WEATHERKIT_KEY).length].join(":");
  if (tok && tok.tag === tag && nowMs - tok.at < 50 * 60e3) return tok.jwt;
  const key = await crypto.subtle.importKey("pkcs8", pemToDer(env.WEATHERKIT_KEY), {name: "ECDSA", namedCurve: "P-256"}, false, ["sign"]);
  const iat = Math.floor(nowMs / 1000), input = b64urlStr(JSON.stringify({alg: "ES256", kid, id: team + "." + sub})) + "." + b64urlStr(JSON.stringify({iss: team, iat, exp: iat + 3600, sub}));
  const sig = await crypto.subtle.sign({name: "ECDSA", hash: "SHA-256"}, key, enc.encode(input));
  tok = {jwt: input + "." + b64url(sig), at: nowMs, tag};
  return tok.jwt;
}

/* Apple's condition names in the app's words. A name not listed here is split into words ("BlowingSnow" -> "Blowing snow"). */
const WORDS = {MostlyClear: "Mostly clear", PartlyCloudy: "Partly cloudy", MostlyCloudy: "Mostly cloudy", Haze: "Hazy", Smoke: "Smoky", Dust: "Dusty", ScatteredShowers: "Scattered showers", IsolatedThunderstorms: "Thunderstorms",
  ScatteredThunderstorms: "Thunderstorms", Thunderstorm: "Thunderstorms", SevereThunderstorm: "Severe thunderstorms", StrongStorms: "Severe thunderstorms", Flurries: "Light snow", SunFlurries: "Light snow", SunShowers: "Showers", MixedRainfall: "Wintry mix", MixedRainAndSleet: "Wintry mix",
  MixedRainAndSnow: "Wintry mix", MixedSnowAndSleet: "Wintry mix", Frigid: "Very cold", Hot: "Very hot"};
export function condWords(c){ c = String(c || ""); if (!/^[A-Za-z]{2,40}$/.test(c)) return ""; const s = WORDS[c] || c.replace(/([a-z])([A-Z])/g, "$1 $2"); return s[0].toUpperCase() + s.slice(1).toLowerCase(); }

const okTz = tz => { try { new Intl.DateTimeFormat("en", {timeZone: tz}); return typeof tz === "string" && tz.length < 60; } catch(e){ return false; } };
const fmts = new Map();
/** "2026-12-24T07:00" for a moment in a time zone, the hour cut to the full hour */
export function localHour(ms, tz){
  let f = fmts.get(tz); if (!f){ f = new Intl.DateTimeFormat("en-US", {timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23"}); if (fmts.size > 200) fmts.clear(); fmts.set(tz, f); }
  const p = {}; for (const x of f.formatToParts(ms)) p[x.type] = x.value;
  return p.year + "-" + p.month + "-" + p.day + "T" + p.hour + ":00";
}
/** the moment today began in a time zone (stepping back by the hour stays right on the two clock-change days) */
export function dayStart(nowMs, tz){ const d = localHour(nowMs, tz).slice(0, 10); let t = Math.floor(nowMs / 900e3) * 900e3; for (let i = 0; i < 104 && localHour(t - 900e3, tz).slice(0, 10) === d; i++) t -= 900e3; return t; }

const F = c => c * 9 / 5 + 32, num = v => typeof v === "number" && Number.isFinite(v), r1 = x => Math.round(x * 10) / 10;
/* dew point from temperature and humidity (Magnus), for an hour where Apple leaves it out */
const dewC = (t, h) => { const g = Math.log(Math.max(.01, h)) + 17.625 * t / (243.04 + t); return 243.04 * g / (17.625 - g); };
const dewOf = h => num(h.temperatureDewPoint) ? h.temperatureDewPoint : num(h.humidity) ? dewC(h.temperature, h.humidity) : null;
/** Apple's answer (Celsius, km/h, 0 to 1) in the app's own shape (Fahrenheit, mph, percent); null when it can't be used */
export function shapeWeather(j, tz, nowMs){
  const c = j && j.currentWeather, H = j && j.forecastHourly && j.forecastHourly.hours, D = j && j.forecastDaily && j.forecastDaily.days;
  if (!c || !num(c.temperature) || !Array.isArray(H) || !H.length) return null;
  const hours = H.filter(h => num(h.temperature) && dewOf(h) != null).map(h => ({t: localHour(Date.parse(h.forecastStart), tz), temp_f: r1(F(h.temperature)), feels_f: r1(F(num(h.temperatureApparent) ? h.temperatureApparent : h.temperature)), dew_f: r1(F(dewOf(h))),
    precip_pct: num(h.precipitationChance) ? Math.round(h.precipitationChance * 100) : null, wind_mph: num(h.windSpeed) ? r1(h.windSpeed / 1.609344) : null, cond: condWords(h.conditionCode)}));
  if (!hours.length) return null;
  const at = localHour(nowMs, tz), today = at.slice(0, 10), here = hours.find(h => h.t === at), day = Array.isArray(D) ? D.find(d => localHour(Date.parse(d.forecastStart), tz).slice(0, 10) === today) : null;
  const temps = hours.filter(h => h.t.slice(0, 10) === today).map(h => h.temp_f), dew = dewOf(c), T = temps.length ? temps : [F(c.temperature)];
  return {now: {temp_f: Math.round(F(c.temperature)), feels_f: Math.round(F(num(c.temperatureApparent) ? c.temperatureApparent : c.temperature)), dew_f: Math.round(dew != null ? F(dew) : (here || hours[0]).dew_f), cond: condWords(c.conditionCode) || "—", precip_pct: here ? here.precip_pct : null},
    today: {lo_f: Math.round(day && num(day.temperatureMin) ? F(day.temperatureMin) : Math.min(...T)), hi_f: Math.round(day && num(day.temperatureMax) ? F(day.temperatureMax) : Math.max(...T))}, hours};
}

const cell = x => (Math.round(x * 20) / 20).toFixed(2).replace(/^-(0\.00)$/, "$1");   // about 5 km: people in one town share an answer
/** What to ask Apple for a place, or null when the place isn't real. Pure. */
export function weatherAsk(q, nowMs){
  const has = v => v !== null && v !== undefined && String(v).trim() !== "", lat = +q.lat, lon = +q.lon;
  if (!has(q.lat) || !has(q.lon) || !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  const tz = okTz(q.tz) ? q.tz : "America/New_York", a = cell(lat), o = cell(lon), from = dayStart(nowMs, tz), iso = ms => new Date(ms).toISOString().slice(0, 19) + "Z";
  return {tz, key: a + "," + o + "/" + encodeURIComponent(tz) + "/" + localHour(nowMs, tz).slice(0, 10),
    path: "/api/v1/weather/en/" + a + "/" + o + "?dataSets=currentWeather,forecastDaily,forecastHourly&timezone=" + encodeURIComponent(tz) + "&hourlyStart=" + iso(from) + "&hourlyEnd=" + iso(from + WX_DAYS * 86400e3) + "&dailyStart=" + iso(from) + "&dailyEnd=" + iso(from + WX_DAYS * 86400e3)};
}

/** {off: true} without a key, {bad: true} for a place that isn't one, {fail: why} when Apple didn't answer, else the forecast.
    o = {fetch, cache, now, wait}: stand-ins for tests. */
export async function getWeather(env, q, o = {}){
  if (!weatherReady(env)) return {off: true};
  const nowMs = o.now || Date.now(), ask = weatherAsk(q, nowMs); if (!ask) return {bad: true};
  const cache = o.cache !== undefined ? o.cache : typeof caches !== "undefined" ? caches.default : null, ck = "https://weather.milesetapp.com/v1/" + ask.key;
  if (cache) try { const hit = await cache.match(ck); if (hit) return await hit.json(); } catch(e){}
  let j;
  try {
    const r = await (o.fetch || fetch)((env.WEATHERKIT_HOST || "https://weatherkit.apple.com") + ask.path, {headers: {Authorization: "Bearer " + await weatherToken(env, nowMs), Accept: "application/json"}, signal: AbortSignal.timeout(WX_TIMEOUT)});
    if (!r.ok){ if (r.status === 401) tok = null; return {fail: "Apple " + r.status}; }
    j = await r.json();
  } catch(e){ return {fail: e && (e.name === "TimeoutError" || e.name === "AbortError") ? "Apple took too long" : "no answer (" + ((e && e.name) || "error") + ")"}; }
  let out = null; try { out = shapeWeather(j, ask.tz, nowMs); } catch(e){}
  if (!out) return {fail: "an answer without a forecast"};
  if (cache){ const put = Promise.resolve(cache.put(ck, new Response(JSON.stringify(out), {headers: {"Content-Type": "application/json", "Cache-Control": "public, max-age=" + WX_TTL}}))).catch(() => {}); if (o.wait) o.wait(put); else await put; }
  return out;
}

/* ---------- a typed city, from our own list (GeoNames; tools/places_build.mjs). Nothing is sent anywhere. ---------- */
export const norm = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/ß/g, "ss").replace(/ø/g, "o").replace(/ł/g, "l").replace(/æ/g, "ae").replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/^(saint|sankt) /, "st ").replace(/^ft /, "fort ").replace(/^mt /, "mount ");
const ALIAS = {nyc: "new york city", "new york": "new york city", "new york ny": "new york city", manhattan: "new york city", la: "los angeles", sf: "san francisco", dc: "washington", "washington dc": "washington", "washington d c": "washington", philly: "philadelphia", vegas: "las vegas", nola: "new orleans"};
const LANDS = {us: "US", usa: "US", "united states": "US", america: "US", uk: "GB", "united kingdom": "GB", england: "GB", scotland: "GB", wales: "GB", "great britain": "GB", canada: "CA", australia: "AU", "new zealand": "NZ", ireland: "IE", germany: "DE", france: "FR", spain: "ES", italy: "IT",
  mexico: "MX", netherlands: "NL", portugal: "PT", sweden: "SE", norway: "NO", denmark: "DK", finland: "FI", switzerland: "CH", austria: "AT", belgium: "BE", poland: "PL", brazil: "BR", india: "IN", japan: "JP", "south africa": "ZA", singapore: "SG", philippines: "PH"};
const PROV = {ab: "alberta", bc: "british columbia", mb: "manitoba", nb: "new brunswick", nl: "newfoundland and labrador", ns: "nova scotia", on: "ontario", pe: "prince edward island", qc: "quebec", sk: "saskatchewan"};
let idx = null;
function index(){
  if (idx) return idx;
  const reg = new Map(REGIONS.split("\n").map(l => { const i = l.indexOf("|"); return [l.slice(0, i), l.slice(i + 1)]; })), by = new Map();
  for (const l of PLACES.split("\n")){ const k = norm(l.slice(0, l.indexOf("|"))), b = k.slice(0, 2); let a = by.get(b); if (!a) by.set(b, a = []); a.push([k, l]); }
  return idx = {reg, by};
}
/** "Vero Beach", "Vero Beach, FL", "austin tx", "Paris, France": {lat, lon, place} or null. The bigger town wins a tie. */
export function findPlace(q){
  q = String(q || "").slice(0, 80); const {reg, by} = index();
  const look = (city, want) => {
    let n = norm(city), w = norm(want); if (n.length < 2) return null;
    if (ALIAS[n] && !(w && n === "new york" && w !== "ny")){ if (!w && /^(dc|washington d ?c)$/.test(n)) w = "dc"; n = ALIAS[n]; }
    const land = LANDS[w] || (/^[a-z]{2}$/.test(w) ? w.toUpperCase() : null); let best = null, top = -1;
    for (const [k, l] of by.get(n.slice(0, 2)) || []){
      if (!k.startsWith(n) || (k.length > n.length && k[n.length] !== " " && n.length < 4)) continue;
      const [name, c, a, lat, lon, pop] = l.split("|"), rn = reg.get(c + "." + a) || "";
      let fit = 1; if (w){ const r = norm(rn); fit = (c === "US" && a.toLowerCase() === w) ? 1e6 : (c === "CA" && PROV[w] && r === PROV[w]) ? 1e5 : (w.length > 2 && r.startsWith(w)) ? 1e4 : c === land ? 1e3 : 0; if (!fit) continue; }
      const s = (+pop + 1) * fit * (k === n ? 50 : 1); if (s > top){ top = s; best = {lat: +lat, lon: +lon, place: (name + (rn && rn !== name ? ", " + rn : "")).slice(0, 60)}; }
    }
    return best;
  };
  const cut = q.indexOf(","); if (cut >= 0) return look(q.slice(0, cut), q.slice(cut + 1).split(",")[0]) || null;
  const whole = look(q, ""), words = q.trim().split(/\s+/);
  if (words.length > 1) for (let i = words.length - 1; i > 0; i--){ const g = look(words.slice(0, i).join(" "), words.slice(i).join(" ")); if (g && (!whole || norm(whole.place.split(",")[0]) !== norm(q))) return g; }
  return whole;
}
