// The crowd test's app server: the real api/worker.js, run in several copies (Cloudflare runs as many as it needs), all
// asking the one database in db.mjs. Every outside service is a stand-in inside this process, so nothing can reach a member,
// an AI bill, a phone, an inbox, Garmin, Strava or Stripe: globalThis.fetch itself is replaced before the app is loaded.
import http from "node:http";
import {createECDH, randomBytes} from "node:crypto";
const {SOCK, DB_SOCK, AT, DB_MS = "5", AI_MS = "3000", PUSH_MS = "60", CAP = "10000", VARS = "{}", MAIL_RATE = "0", AI_BUSY = "0", ID_KEY = ""} = process.env;
const RealDate = Date, off = AT ? RealDate.parse(AT) - RealDate.now() : 0;
if (off){ globalThis.Date = class extends RealDate { constructor(...a){ a.length ? super(...a) : super(RealDate.now() + off); } static now(){ return RealDate.now() + off; } }; }
// Cloudflare lets one request or one run of the 15-minute job make 10,000 calls (database and outside) on the paid plan
// (developers.cloudflare.com/workers/platform/limits, "Subrequests"); past that every call fails. Outside calls made by the job are
// counted by hand (job), since only one job runs at a time here.
let job = null; const over = c => { if (++c.calls > +CAP) throw new Error("Too many API requests by single Worker invocation."); };
const mail = {s: 0, n: 0}, wait = ms => new Promise(r => setTimeout(r, ms)), out = {};
const json = (o, s = 200) => new Response(JSON.stringify(o), {status: s, headers: {"Content-Type": "application/json"}});
globalThis.fetch = async (u, o = {}) => {
  const url = new URL(typeof u === "string" ? u : u.url), h = url.hostname; if (job) over(job); out[h] = (out[h] || 0) + 1;
  if (h === "push.crowd.invalid"){ await wait(+PUSH_MS); return new Response(null, {status: 201}); }
  if (h === "ai.crowd.invalid"){ if (Math.random() < +AI_BUSY) return json({type: "error", error: {type: "overloaded_error"}}, 529); await wait(+AI_MS); return json({stop_reason: "end_turn", content: [{type: "text", text: '{"title":"Easy day","body":"Keep it easy today.","answer":"Keep it easy today.","actions":[],"items":[{"name":"Oats","cal":300,"protein":10,"carbs":50,"fat":6}]}'}], usage: {input_tokens: 900, output_tokens: 80}}); }
  // Resend takes 10 requests a second for the whole team, a batch counting as one (resend.com/docs/api-reference/rate-limit)
  if (h === "mail.crowd.invalid"){ await wait(80); const s = Math.floor(RealDate.now() / 1e3); if (s !== mail.s) Object.assign(mail, {s, n: 0}); if (+MAIL_RATE && ++mail.n > +MAIL_RATE){ out.mail429 = (out.mail429 || 0) + 1; return json({name: "rate_limit_exceeded"}, 429); } return json({id: "crowd"}); }
  if (ID_KEY && (/^www\.googleapis\.com$/.test(h) || url.pathname === "/auth/keys")) return json({keys: [JSON.parse(ID_KEY)]});
  if (/garmin/.test(h)){ await wait(150); return json({workoutId: 1, workoutScheduleId: 1, permissions: ["WORKOUT_IMPORT"]}); }
  if (h === "mileset-site.pages.dev"){ await wait(20); return new Response("<!doctype html><title>Mileset</title><main id=\"top\"></main>", {headers: {"Content-Type": "text/html"}}); }
  return json({error: "not in the crowd test"}, 503);
};
const agent = new http.Agent({keepAlive: true, maxSockets: 512});
const trip = list => new Promise((ok, no) => { const q = http.request({socketPath: DB_SOCK, path: "/", method: "POST", agent}, r => { const p = []; r.on("data", c => p.push(c)); r.on("end", () => { try { const j = JSON.parse(Buffer.concat(p)); j.error ? no(new Error(j.error)) : ok(j); } catch(e){ no(e); } }); }); q.on("error", no); q.end(JSON.stringify(list)); });
// D1 as one request sees it: every call is a trip of DB_MS there and back, six at a time at most, all counted
function d1(c){
  let open = 0; const line = [];
  const go = async list => { over(c); c.trips++; if (open >= 6) await new Promise(r => line.push(r)); open++;
    try { if (+DB_MS) await wait(+DB_MS); const r = await trip(list); for (const x of r) c.sql += x.meta.duration; return r; } finally { open--; const n = line.shift(); if (n) n(); } };
  const mk = (q, a) => ({q, a, bind: (...b) => mk(q, b.map(v => { if (v === undefined) throw new Error("D1_TYPE_ERROR: Type 'undefined' not supported"); return typeof v === "boolean" ? +v : v; })),
    all: async () => (await go([{q, a}]))[0], run: async () => (await go([{q, a}]))[0], raw: async () => (await go([{q, a}]))[0].results.map(Object.values),
    first: async k => { const r = (await go([{q, a}]))[0].results[0]; return r === undefined ? null : k ? r[k] : r; }});
  return {prepare: q => mk(q, []), batch: l => go(l.map(({q, a}) => ({q, a}))), exec: async () => { throw new Error("not used"); }};
}
const seen = new Map();
const limiter = max => ({limit: async ({key}) => { const k = max + key, m = Math.floor(RealDate.now() / 6e4), x = seen.get(k); if (!x || x.m !== m){ seen.set(k, {m, n: 1}); return {success: true}; } return {success: ++x.n <= max}; }});
setInterval(() => { const m = Math.floor(RealDate.now() / 6e4); for (const [k, x] of seen) if (x.m < m) seen.delete(k); }, 6e4).unref();
const ec = createECDH("prime256v1"); ec.setPrivateKey(Buffer.from("11".repeat(32), "hex"));
const VAR = {APP_URL: "https://app.milesetapp.com/", MILESET_DOMAIN: "on", PAYWALL_FROM: "2027-01-01T05:00:00.000Z", AI_ASK_ALL: "0", AI_DAY_USD: "10", AI_USER_DAY_USD: "2", AI_USER_INFLIGHT: "2", AI_INFLIGHT: "20", AI_ALERT_PCT: "80", AI_PAUSE: "",
  STRAVA_CAP: "10", OWNER_EMAIL: "owner@crowd.invalid", ANTHROPIC_API_KEY: "crowd", ANTHROPIC_URL: "https://ai.crowd.invalid/", RESEND_API_KEY: "crowd", RESEND_URL: "https://mail.crowd.invalid/emails",
  VAPID_PUBLIC: ec.getPublicKey("base64url"), VAPID_PRIVATE: Buffer.from("11".repeat(32), "hex").toString("base64url"), GARMIN_CLIENT_ID: "crowd", GARMIN_CLIENT_SECRET: "crowd", GARMIN_PUSH_SECRET: "crowd-crowd-crowd-crowd-crowd-crowd", ...JSON.parse(VARS)};
globalThis.caches = globalThis.caches || {default: {match: async () => undefined, put: async () => {}}};
const log = []; console.log = (...a) => { if (log.length < 300) log.push(a.map(String).join(" ").slice(0, 300)); };
const W = (await import("../../api/worker.js")).default, limits = {LIMITER: limiter(10), APPLE_LIMITER: limiter(120)};
const mkEnv = c => ({...VAR, ...limits, DB: d1(c)});
const mkCtx = tails => ({waitUntil: p => { tails.push(Promise.resolve(p).catch(e => { log.push("tail " + (e && e.message)); })); }, passThroughOnException(){}});
const settle = async tails => { for (let i = 0; i < tails.length; i++) await tails[i]; };
http.createServer((q, s) => {
  if (q.url === "/__log"){ s.end(JSON.stringify({log, out})); return; }
  const parts = []; q.on("data", c => parts.push(c)); q.on("end", async () => {
    const c = {trips: 0, sql: 0, calls: 0}, tails = [];
    if (q.url === "/__cron"){
      const t0 = performance.now(), u0 = process.cpuUsage();
      let err = null; job = c; try { await W.scheduled({cron: "*/15 * * * *"}, mkEnv(c), mkCtx(tails)); await settle(tails); } catch(e){ err = e.message; } job = null;
      const u = process.cpuUsage(u0); s.end(JSON.stringify({ms: performance.now() - t0, cpu: (u.user + u.system) / 1000, trips: c.trips, calls: c.calls, sql: c.sql, out: {...out}, err, log: log.slice(-5)})); return;
    }
    const u0 = process.cpuUsage(), body = Buffer.concat(parts);
    const h = {...q.headers}; delete h.connection; delete h["content-length"]; delete h["transfer-encoding"]; delete h.host;
    try {
      const r = await W.fetch(new Request("https://" + (h["x-host"] || "hybrid-api.hybridapp.workers.dev") + q.url, {method: q.method, headers: {...h, Origin: "https://app.milesetapp.com"}, body: body.length ? body : undefined}), mkEnv(c), mkCtx(tails));
      const b = Buffer.from(await r.arrayBuffer()), front = c.trips; if (q.headers["x-tail"]) await settle(tails);
      const u = process.cpuUsage(u0);
      s.writeHead(r.status, {"content-type": r.headers.get("content-type") || "", "x-trips": front, "x-trips-all": c.trips, "x-sql": c.sql.toFixed(2), "x-cpu": ((u.user + u.system) / 1000).toFixed(1)}); s.end(b);
    } catch(e){ s.writeHead(599); s.end(String(e && e.stack || e)); }
  });
}).listen(SOCK, () => process.send && process.send("ready"));
