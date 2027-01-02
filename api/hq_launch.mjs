// HQ > Home > Launch day (Boss, Dec 31, 2026: "can we add something in the hq for stuff for the app from the app that any
// developer would wanna see on launch day"). GET /api/hq/launch?box=<64 hex>: today so far, from our own database.
//
// COUNTS and route names only: never a member's name, email, id or workout. The pass is the same as /api/hq-state: a mailbox
// Vesper writes to, or a 404. It only reads. "Today" starts at midnight Eastern, except the AI allowance, whose day is UTC.
// What nobody sends us (App Store downloads, iPhone versions, iPhone crashes, failed charges) is not here, and HQ says so.
// Failed Strava connections are counted, as in events_safe.mjs; nothing that came from Strava is. tests/hq_launch.mjs
import { trainedEver } from "./trained.mjs";
import { aiCosts } from "./ai_costs.mjs";
import { paidCheckState } from "./paid_check.mjs";

const FMT = new Intl.DateTimeFormat("en-US", {timeZone: "America/New_York", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23"});
const sinceMidnight = t => { const p = Object.fromEntries(FMT.formatToParts(new Date(t)).map(x => [x.type, +x.value])); return (p.hour * 3600 + p.minute * 60 + p.second) * 1000 + new Date(t).getUTCMilliseconds(); };
/** When the Eastern day of `t` began, in ms. Right on clock-change days too: the guess is moved until it reads midnight. */
export function dayStart(t){ let s = t - sinceMidnight(t); const off = sinceMidnight(s); if (off) s += off > 432e5 ? 864e5 - off : -off; return s; }

/** The iPhone app's build number ("16"), or "". Its own requests arrive as "App/16 CFNetwork/... Darwin/...", with no Origin. */
export const iphoneBuild = req => !req.headers.get("Origin") && (/^App\/(\d{1,6}) CFNetwork\//.exec(req.headers.get("User-Agent") || "") || [])[1] || "";

/** Did this sign-up come from the iPhone app? The app says so (ios), and its pages have their own address. */
// Jan 1: the app in the App Store sends its requests itself, with no Origin, as "App/16 CFNetwork/... Darwin/...", and its email form doesn't say ios. People who
// signed up by email on an iPhone were noted as "web".
export const isAppRequest = req => !req.headers.get("Origin") && /^App\/[\d.]+ CFNetwork\//.test(req.headers.get("User-Agent") || "");
export const fromApp = (req, b) => !!b && (b.ios === true || b.ios === 1) || String(req.headers.get("Origin") || "").startsWith("capacitor://") || isAppRequest(req);

// A sign-up or log-in that was turned away (wrong password, address already used, too many tries) is an answer, not a fault, and
// left no trace. Now it is one ok "auth_refused" event with the route and the status, nothing about who. ok = 1 on purpose, so no
// alarm treats a wrong password as a failure. At most 60 a minute per copy of the Worker: a robot guessing can't fill the log.
const DOORS = new Set(["/api/signup", "/api/login", "/api/login/2fa", "/api/auth/google", "/api/auth/apple"]);
let minute = 0, inMinute = 0;
// Boss, Dec 31 ("investigate and fix these"): "3 not accepted" were our own live tests, and the page couldn't say so or why. Every
// robot account ends in @example.com (nobody can own one), so those are left out; the rest carry one fixed word for the reason,
// read from our own answer. The words are in events_safe.mjs; the email and password are never written down.
const ours = new WeakSet();
export const noteDoor = (req, path, b) => { if (DOORS.has(path) && b && /@example\.com\s*$/i.test(String(b.email || ""))) ours.add(req); };
const WHY = [[/^Enter a valid email/, "bad_email"], [/at least 10 characters/, "pw_short"], [/capital letter|special character/, "pw_simple"], [/too common|email address|password.*(guess|contain)/i, "pw_common"], [/18 or older/, "terms"],
  [/already/, "used"], [/^Email or password is wrong/, "wrong"], [/code/, "bad_code"], [/^(Google|Apple) sign-in|share an email/, "provider"]];
export const refusedWhy = (status, msg) => status === 429 ? "often" : (WHY.find(([re]) => re.test(String(msg || ""))) || [0, "unclear"])[1];
export function refusedDetail(method, path, status, route, t = Date.now(), msg = "", req = null){
  if (method !== "POST" || !DOORS.has(path) || !(status >= 400 && status < 500) || req && ours.has(req)) return null;
  if (/Tick the 18\+/.test(msg)) return null;   // Google or Apple with a new address: the app asks for the terms box next, nobody was turned away
  const m = Math.floor(t / 6e4); if (m !== minute){ minute = m; inMinute = 0; }
  return ++inMinute > 60 ? null : "POST " + route + " HTTP " + status + " " + refusedWhy(status, msg);
}

const n = v => +v || 0;
const DOOR = /^POST \/api\/(signup|login|auth)\b/;
/** Today's event rows [{kind, detail, ok, failed, failed_hour}] to HQ's health block. Pure (tests/hq_launch.mjs). */
export function healthBlock(rows){
  const sum = (f, c = "failed") => rows.filter(f).reduce((t, r) => t + n(r[c]), 0), K = (...k) => r => k.includes(r.kind);
  const mail = r => /_mail$/.test(r.kind) || r.detail === "mail" || r.kind === "weekly_auto", err = K("server_error"), door = r => DOOR.test(r.detail || "");
  const routes = {}; for (const r of rows.filter(err)){ const m = /^[A-Z]+ (\/api[a-z0-9_:/-]*)/.exec(r.detail || ""), k = m ? m[1] : "other"; routes[k] = (routes[k] || 0) + n(r.failed); }
  const no = {signup: {}, login: {}}, why = {signup: {}, login: {}}; for (const r of rows.filter(K("auth_refused"))){ const m = /^POST (\S+) HTTP (\d+)(?: ([a-z_]+))?$/.exec(r.detail || ""); if (!m) continue;
    const w = m[1] === "/api/signup" ? "signup" : "login", y = m[3] || "unclear"; no[w][m[2]] = (no[w][m[2]] || 0) + n(r.ok); why[w][y] = (why[w][y] || 0) + n(r.ok); }
  // someone who pressed Cancel on the watch's own page didn't fail to connect
  const link = r => /^(garmin|strava|device)_connect$/.test(r.kind) && !/^cancelled/.test(r.detail || ""), links = {};
  for (const r of rows.filter(link)) if (n(r.failed)){ const k = r.kind === "device_connect" ? String(r.detail || "").split(" ")[0] : r.kind.split("_")[0]; links[k] = (links[k] || 0) + n(r.failed); }
  return {server_errors: sum(err), server_errors_hour: sum(err, "failed_hour"), routes: Object.entries(routes).sort((a, b) => b[1] - a[1]).slice(0, 3),
    door_errors: sum(r => err(r) && door(r)), door_slow: sum(r => r.kind === "slow_answer" && door(r)), slow: sum(K("slow_answer")), db_busy: sum(K("db_busy")),
    refused: no, refused_why: why, app_errors_web: sum(r => r.kind === "app_error" && /^web /.test(r.detail || "")), app_errors_iphone: sum(r => r.kind === "app_error" && /^iphone /.test(r.detail || "")),
    links, links_ok: sum(K("garmin_connect", "device_connect"), "ok"),
    mail_failed: sum(mail), welcome_ok: sum(K("welcome_mail"), "ok"), welcome_failed: sum(K("welcome_mail")), reset_failed: sum(K("pw_reset_mail")),
    push_failed: sum(K("push", "push_ios"))};
}

/** d = {REAL, FOUNDING_END, charging} from api/worker.js. null = not a mailbox Vesper writes to. */
export async function launchState(env, box, d, nowMs = Date.now()){
  const DB = env.DB, iso = ms => new Date(ms).toISOString();
  if (!(await DB.prepare("SELECT 1 FROM hq_box WHERE box = ? AND d IN ('tel', 'state') LIMIT 1").bind(box).first())) return null;
  const s0 = dayStart(nowMs), start = iso(s0), hour = iso(nowMs - 36e5), utc = iso(nowMs).slice(0, 10) + "T00:00:00.000Z";
  const R = d.REAL("u."), yest = dayStart(s0 - 36e5), t0 = Date.now();
  // a part that can't be read is null, and HQ says so: never a zero
  const safe = async f => { try { return await f(); } catch(e){ return null; } }, one = (q, ...b) => safe(() => DB.prepare(q).bind(...b).first()), all = (q, ...b) => safe(async () => (await DB.prepare(q).bind(...b).all()).results || []);
  await one("SELECT 1 AS x"); const dbMs = Date.now() - t0;
  // whose money counts is api/revenue.mjs's rule: real members who aren't free for life; a deleted account's payment was still real
  const PAYS = "(u.id IS NOT NULL AND " + R + " AND COALESCE(u.plan, '') NOT IN ('founding', 'comp') AND u.created >= '" + d.FOUNDING_END + "')";
  const [ppl, before, src, via, trials, pays, pro, ev, cron, ai, stops, builds] = await Promise.all([
    one("SELECT COUNT(*) AS signups, COALESCE(SUM(u.created >= ?2), 0) AS hour, COALESCE(SUM(EXISTS(SELECT 1 FROM profiles p WHERE p.user_id = u.id)), 0) AS plan, COALESCE(SUM(" + trainedEver("u") + "), 0) AS workout FROM users u WHERE " + R + " AND u.created >= ?1", start, hour),
    one("SELECT COALESCE(SUM(u.created < ?2), 0) AS by_now, COUNT(*) AS whole FROM users u WHERE " + R + " AND u.created >= ?1 AND u.created < ?3", iso(yest), iso(yest + (nowMs - s0)), start),
    all("SELECT COALESCE(u.src, 'direct') AS k, COUNT(*) AS n FROM users u WHERE " + R + " AND u.created >= ? GROUP BY 1 ORDER BY 2 DESC", start),
    all("SELECT detail, COUNT(*) AS n FROM events WHERE kind = 'signup_from' AND ts >= ? GROUP BY detail", start),
    all("SELECT s.source, COUNT(*) AS n FROM subscription_status s LEFT JOIN users u ON u.id = s.user_id WHERE s.test = 0 AND s.trial_started >= ? AND " + PAYS + " GROUP BY s.source", start),
    all("SELECT p.source, SUM(p.amount_cents > 0) AS n, SUM(p.amount_cents < 0) AS refunds, SUM(CASE WHEN p.amount_cents > 0 AND upper(COALESCE(p.currency, 'USD')) = 'USD' THEN p.amount_cents ELSE 0 END) AS cents " +
      "FROM subscription_payments p LEFT JOIN users u ON u.id = p.user_id WHERE p.test = 0 AND p.paid_at >= ? AND (p.user_id IS NULL OR " + PAYS + ") GROUP BY p.source", start),
    safe(() => paidCheckState(env)),
    all("SELECT kind, detail, SUM(ok = 1) AS ok, SUM(ok = 0) AS failed, SUM(ok = 0 AND ts >= ?2) AS failed_hour FROM events WHERE ts >= ?1 AND (kind IN ('server_error', 'app_error', 'slow_answer', 'db_busy', 'auth_refused', " +
      "'garmin_connect', 'strava_connect', 'device_connect', 'push', 'push_ios', 'weekly_auto') OR kind LIKE '%!_mail' ESCAPE '!' OR detail = 'mail') GROUP BY kind, detail", start, hour),
    one("SELECT MAX(ts) AS at FROM events WHERE kind = 'cron' AND ok = 1"),
    safe(() => aiCosts(env, nowMs)),
    one("SELECT COALESCE(SUM(detail = 'limited'), 0) AS cap, COALESCE(SUM(detail = 'user limited'), 0) AS person, COALESCE(SUM(detail IN ('busy', 'queue full')), 0) AS busy FROM events WHERE kind = 'ai_guard' AND ok = 0 AND ts >= ?", utc),
    all("SELECT u.iphone_build AS k, COUNT(*) AS n FROM users u WHERE " + R + " AND u.iphone_build IS NOT NULL AND u.iphone_at >= ? GROUP BY 1 ORDER BY CAST(u.iphone_build AS INTEGER) DESC LIMIT 6", iso(nowMs - 7 * 864e5))]);
  const of = (L, k, c = "n") => L ? L.filter(r => r.source === k).reduce((t, r) => t + n(r[c]), 0) : 0, tot = (L, c = "n") => L.reduce((t, r) => t + n(r[c]), 0), viaN = k => via.filter(r => r.detail === k).reduce((t, r) => t + n(r.n), 0);
  return {v: 1, now: iso(nowMs), day_start: start, db_ms: dbMs, iphone_builds: builds && builds.map(r => [String(r.k), n(r.n)]),   // Jan 1: members on each iPhone build, last 7 days
    people: ppl && {signups: n(ppl.signups), hour: n(ppl.hour), plan: n(ppl.plan), workout: n(ppl.workout), yesterday: before && {by_now: n(before.by_now), whole: n(before.whole)},
      sources: src && Object.fromEntries(src.map(r => [String(r.k), n(r.n)])), iphone: via && viaN("iphone"), web: via && viaN("web")},
    money: {charging: !!d.charging, trials: trials && {n: tot(trials), iphone: of(trials, "apple"), web: of(trials, "stripe")},
      paid: pays && {n: tot(pays), iphone: of(pays, "apple"), web: of(pays, "stripe"), cents: tot(pays, "cents"), refunds: tot(pays, "refunds")},
      no_pro: pro ? n(pro.missing) : null, checked: pro ? pro.stripe_checked : null},
    health: ev && {...healthBlock(ev), iphone_errors_on: env.APP_ERRORS_IOS === "on"}, cron_last_ok: cron ? cron.at : null,
    ai: ai && {today_usd: ai.today_usd, cap_usd: ai.cap_usd, stopped: stops && {cap: n(stops.cap), person: n(stops.person), busy: n(stops.busy)}}};
}
