/* App Store downloads for HQ > App (Boss, Dec 31, 2026: "a spot on the hq that tells me how many downloads the app is getting").
   Apple's daily Summary Sales report (App Store Connect API), read by the cron. Only first downloads of Mileset count (types 1, 1F):
   not re-downloads (3, 3F), not updates (7, 7F), not subscriptions. The report names nobody, and only a number per day is kept.
   A day is Apple's. Its report is there the next morning, so there is no count for today. A day Apple hasn't sent yet is missing, never zero.
   Four Cloudflare secrets switch it on: ASC_SALES_KEY (the .p8 text of a TEAM key with the Sales role), ASC_SALES_KEY_ID, ASC_ISSUER_ID,
   ASC_VENDOR_NUMBER. Without them nothing is asked and HQ says it isn't connected. No cost per call. tests/hq_downloads.mjs */
import { pemToDer, b64url, b64urlStr } from "./apns.mjs";

const KEY = "hq_downloads", DAY = 864e5, HOUR = 3600e3, iso = t => new Date(t).toISOString();
export const APP_ID = "6845660114", FIRST_DAY = "2026-12-30", EVERY = HOUR, PER_RUN = 10, SHOWN = 30;
export const downloadsReady = env => !!(env && env.ASC_SALES_KEY && env.ASC_SALES_KEY_ID && env.ASC_ISSUER_ID && env.ASC_VENDOR_NUMBER);
const pacific = t => new Date(t).toLocaleDateString("en-CA", {timeZone: "America/Los_Angeles"}), next = (d, n = 1) => iso(Date.parse(d + "T12:00:00Z") + n * DAY).slice(0, 10);

/** The signed pass Apple asks for, good for 10 minutes (20 at most). */
export async function salesToken(env, nowMs = Date.now()){
  const key = await crypto.subtle.importKey("pkcs8", pemToDer(env.ASC_SALES_KEY), {name: "ECDSA", namedCurve: "P-256"}, false, ["sign"]), iat = Math.floor(nowMs / 1000);
  const input = b64urlStr(JSON.stringify({alg: "ES256", kid: String(env.ASC_SALES_KEY_ID).trim(), typ: "JWT"})) + "." + b64urlStr(JSON.stringify({iss: String(env.ASC_ISSUER_ID).trim(), iat, exp: iat + 600, aud: "appstoreconnect-v1"}));
  return input + "." + b64url(await crypto.subtle.sign({name: "ECDSA", hash: "SHA-256"}, key, new TextEncoder().encode(input))); }

/** Apple's tab-separated report -> first downloads of our app. Throws if it isn't that report, so a changed layout is never read as zero. */
export function firstDownloads(text, appId = APP_ID){
  const L = text.split(/\r?\n/).filter(x => x.trim()).map(x => x.split("\t").map(c => c.trim())), at = n => (L[0] || []).indexOf(n), id = at("Apple Identifier"), type = at("Product Type Identifier"), units = at("Units");
  if (id < 0 || type < 0 || units < 0) throw new Error("layout");
  let n = 0; for (const r of L.slice(1)) if (r[id] === appId && ["1", "1F"].includes(r[type])){ const u = Number(r[units]); if (!Number.isFinite(u)) throw new Error("layout"); n += u; }
  return Math.max(0, n); }

// one day: a number, or null when Apple hasn't made it yet. Throws "key" (refused), "vendor", "layout" or "apple".
async function readDay(env, jwt, day){
  const q = new URLSearchParams({"filter[frequency]": "DAILY", "filter[reportType]": "SALES", "filter[reportSubType]": "SUMMARY", "filter[vendorNumber]": String(env.ASC_VENDOR_NUMBER).trim(), "filter[reportDate]": day});
  const r = await fetch((env.ASC_HOST || "https://api.appstoreconnect.apple.com") + "/v1/salesReports?" + q, {headers: {Authorization: "Bearer " + jwt, Accept: "application/a-gzip, application/json"}, signal: AbortSignal.timeout(15000)}).catch(() => { throw new Error("apple"); });
  if (r.ok){ const b = new Uint8Array(await r.arrayBuffer());
    return firstDownloads(b[0] === 0x1f && b[1] === 0x8b ? await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream("gzip"))).text() : new TextDecoder().decode(b), String(env.ASC_APP_ID || APP_ID)); }
  const why = (await r.text().catch(() => "")).slice(0, 2000);
  if (r.status === 401 || r.status === 403) throw new Error("key");
  if (r.status === 404) return /no sales/i.test(why) ? 0 : null;   // "There were no sales for the date specified" is a real zero; anything else is "not yet"
  if (r.status === 400 && /vendor/i.test(why)) throw new Error("vendor");
  throw new Error("apple"); }

const load = async env => { const r = await env.DB.prepare("SELECT value FROM app_config WHERE key = ?").bind(KEY).first(); return r ? JSON.parse(r.value) : {days: {}}; };
/** Reads the days still missing, oldest first, at most once an hour. The newest two are read again: an early zero may be a report still filling. */
export async function downloadsRefresh(env, nowMs = Date.now()){
  if (!downloadsReady(env)) return false;
  const v = await load(env); if (v.tried && nowMs - Date.parse(v.tried) < EVERY) return false;
  const last = next(pacific(nowMs), -1), want = []; for (let d = FIRST_DAY; d <= last; d = next(d)) if (!(d in v.days) || v.days[d] === 0 && d >= next(last, -1)) want.push(d);
  v.tried = iso(nowMs); v.err = null;
  if (want.length) try { const jwt = await salesToken(env, nowMs).catch(() => { throw new Error("key"); });
    for (const d of want.slice(0, PER_RUN)){ const n = await readDay(env, jwt, d); if (n !== null){ v.days[d] = n; v.at = iso(nowMs); } } }
  catch(e){ v.err = ["key", "vendor", "layout"].includes(e.message) ? e.message : "apple"; console.log("hq_downloads", v.err); }
  await env.DB.prepare("INSERT INTO app_config (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at").bind(KEY, JSON.stringify(v), v.tried).run();
  return true; }

/** For /api/hq-state: {on, at, err, total, since, missing, days: [[day, first downloads]]}, newest 30 days. */
export async function downloadsState(env, nowMs = Date.now()){
  if (!downloadsReady(env)) return {on: false};
  const v = await load(env), D = Object.entries(v.days).sort((a, b) => a[0] < b[0] ? -1 : 1), end = D.length ? D[D.length - 1][0] : null; let missing = 0;
  if (end) for (let d = FIRST_DAY; d < end; d = next(d)) if (!(d in v.days)) missing++;
  return {on: true, at: v.at || null, err: v.err || null, total: D.reduce((t, d) => t + d[1], 0), since: FIRST_DAY, missing, days: D.slice(-SHOWN)}; }

/* Jan 2, 2027: Apple's count as one alert a day on Boss's phone, for days with downloads. TOLD holds the newest day already told. The first
   run only sets it, so days from before this went live are never sent. Between 9 AM and 9 PM Eastern; a day that comes in at night waits. */
const TOLD = "hq_downloads_told";
const named = (d, o) => new Date(d + "T12:00:00Z").toLocaleDateString("en-US", {timeZone: "UTC", ...o}), count = n => n.toLocaleString("en-US") + " download" + (n === 1 ? "" : "s");
/** {title, body} for the days not told yet, or null. Marks them told, so nothing is sent twice. */
export async function downloadsNews(env, nowMs = Date.now()){
  if (!downloadsReady(env)) return null;
  const hour = Number(new Date(nowMs).toLocaleString("en-US", {timeZone: "America/New_York", hour: "numeric", hourCycle: "h23"})); if (hour < 9 || hour >= 21) return null;
  const s = await downloadsState(env, nowMs), newest = s.days.length ? s.days[s.days.length - 1][0] : null; if (!newest) return null;
  const r = await env.DB.prepare("SELECT value FROM app_config WHERE key = ?").bind(TOLD).first(), fresh = r ? s.days.filter(([d, n]) => d > r.value && n > 0) : [];
  if (r && !fresh.length) return null;   // a day at zero isn't told or marked: Apple may still be filling it
  await env.DB.prepare("INSERT INTO app_config (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at").bind(TOLD, r ? fresh[fresh.length - 1][0] : newest, iso(nowMs)).run();
  if (!r) return null;
  const [day, n] = fresh.pop(), before = fresh.slice(-2).map(([d, k]) => k.toLocaleString("en-US") + " on " + named(d, {weekday: "long"})).join(" and ");
  return {title: count(n) + " on " + named(day, {weekday: "long"}), body: "Apple's count for " + named(day, {month: "long", day: "numeric"}) + "." + (before ? " Also " + before + "." : "") + (s.missing ? "" : " " + s.total.toLocaleString("en-US") + " since launch.")}; }
