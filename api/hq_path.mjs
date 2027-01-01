/* HQ > Members > "Where people drop off" (Boss, Jan 1, 2027: "Yes, build all four", "show me good analystics also the srever can read and
   work on"). Three questions and one watch list, from our own database and Apple's daily download report:
   - path:   downloaded, opened, signed up, made a plan, first workout, paying. iPhone app, website and everyone, each over the same full days.
   - stays:  by the week people joined and by where they came from, who still trained in their weeks 1 to 4.
   - stop:   planned workouts missed, trials and plans cancelled, app errors. What nobody sends (iPhone crashes) is null, never 0.
   - watch:  the last 14 days against the 28 before. `fell` is true only for a drop that small numbers rarely make by chance. Vesper
             reads it every morning (vesper/jobs_hq.py) and sends a real drop to be looked into.
   COUNTS ONLY: no member's id, name, email or words are kept or sent. Nothing from Strava is counted (api/trained.mjs), and a member with
   a Strava link is left out of the planned-workout totals, because a check-off of theirs may have come from it.
   Worked out by the cron about once an hour and kept as one row in app_config, so opening HQ costs one small read. docs/metrics.md,
   tests/hq_path.mjs */
import { trainedIn, trainedEver } from "./trained.mjs";
import "../hq/srcname.js";

const KEY = "hq_path", DAY = 864e5, iso = t => new Date(t).toISOString(), add = (d, n) => iso(Date.parse(d + "T12:00:00Z") + n * DAY).slice(0, 10);
export const EVERY = 55 * 60e3, SPAN = 28, LAUNCH = "2027-01-01", BATCH = 25, KEEP_DAYS = 60;
const pacific = t => new Date(t).toLocaleDateString("en-CA", {timeZone: "America/Los_Angeles"}), n0 = v => +v || 0, min = (a, b) => a < b ? a : b, max = (a, b) => a > b ? a : b;
const monday = d => add(d, -((new Date(d + "T12:00:00Z").getUTCDay() + 6) % 7));
const srcName = (tag, dev, joined) => { const x = globalThis.MilesetSrc.from(tag).name; return x === "Direct visit" && dev === "iphone" && joined >= LAUNCH ? "App Store, no link" : x; };

// ---------- who joined, one row each, held only while the totals are made ----------
// the same source key as sourceCounts in api/worker.js
const SRC = "CASE WHEN COALESCE(NULLIF(u.src, ''), 'unknown') IN ('unknown', 'direct') AND u.src_answer IS NOT NULL AND u.src_answer != 'skip' THEN 'said-' || u.src_answer ELSE COALESCE(NULLIF(u.src, ''), 'unknown') END";
const D0 = "substr(u.created, 1, 10)", WK = k => trainedIn("date(u.created, '+" + 7 * (k - 1) + " days')", "date(u.created, '+" + 7 * k + " days')");
export async function joiners(env, d){
  const q = dev => "SELECT u.created, " + dev + " AS dev, " + SRC + " AS src, EXISTS(SELECT 1 FROM profiles p WHERE p.user_id = u.id) AS plan, " + trainedEver("u") + " AS ever, " +
    trainedIn(D0, "date(u.created, '+4 days')") + " AS soon, " + [1, 2, 3, 4].map(k => WK(k) + " AS w" + k).join(", ") + ", " +
    "(COALESCE(u.plan, '') NOT IN ('founding', 'comp') AND u.created >= '" + d.FOUNDING_END + "') AS pays, " +
    "EXISTS(SELECT 1 FROM subscription_payments y WHERE y.user_id = u.id AND y.test = 0 AND y.amount_cents > 0) AS paid, " +
    "EXISTS(SELECT 1 FROM subscription_status s WHERE s.user_id = u.id AND s.test = 0 AND s.trial_started IS NOT NULL AND s.trial_ends > ?1 AND s.cancelled_at IS NULL) AS trial FROM users u WHERE " + d.REAL("u.");
  const all = s => env.DB.prepare(s).bind(iso(d.now)).all().then(r => r.results || []);
  const rows = await all(q("u.joined_on")).catch(() => all(q("NULL")));   // before migration 0085
  return rows.map(r => ({...r, t: Date.parse(r.created), day: String(r.created).slice(0, 10), dev: r.dev === "iphone" ? "iphone" : r.dev === "web" ? "web" : "", src: srcName(r.src, r.dev, String(r.created).slice(0, 10))})); }

// ---------- the path ----------
const sum = (L, f) => L.reduce((t, x) => t + n0(f(x)), 0), cnt = (L, f) => L.filter(f).length;
/** the steps after signing up. A first workout may still come from someone who joined under 3 days ago, and a first charge comes 7 days
    after a trial starts, so those two also say how many have had the time. */
function joined(L, now){ const P = L.filter(r => r.plan), old = P.filter(r => r.t <= now - 3 * DAY), able = L.filter(r => r.pays && r.t <= now - 8 * DAY);
  return [{k: "join", n: L.length}, {k: "plan", n: P.length}, {k: "train", n: cnt(P, r => r.ever), ripe: [cnt(old, r => r.ever), old.length], young: P.length - old.length},
    {k: "paid", n: cnt(L, r => r.pays && r.paid), ripe: [cnt(able, r => r.paid), able.length], trial: cnt(L, r => r.pays && r.trial && !r.paid), free: cnt(L, r => !r.pays)}]; }
/** the step that loses the most people, before and after signing up: [from, to, lost, of]. Only where 20 or more got to it and had the time. */
export function worst(steps){ const best = L => { let b = null; for (const x of L) if (x && x[3] >= 20 && x[2] > 0 && (!b || x[2] / x[3] > b[2] / b[3])) b = x; return b; }, at = steps.findIndex(s => s.k === "join"), pairs = [];
  for (let i = 1; i < steps.length; i++){ const a = steps[i - 1], b = steps[i]; if (b.k === "paid") continue; pairs[i] = b.ripe ? [a.k, b.k, b.ripe[1] - b.ripe[0], b.ripe[1]] : a.n == null || b.n == null ? null : [a.k, b.k, a.n - b.n, a.n]; }
  return [best(pairs.slice(1, at + 1)), best(pairs.slice(at + 1))]; }
/** People who joined before the app said which one it was (migration 0085) belong to neither tab: `nolabel` says how many. When they are
    more than 1 in 10 of the sign-ups, no loss before signing up is named, because most of it would only be the missing label. */
const split = (P, nolabel) => ({...P, nolabel, worst: [10 * nolabel > nolabel + P.steps.find(s => s.k === "join").n ? null : P.worst[0], P.worst[1]]});
const path = (from, to, head, L, now, more) => { const steps = [...head, ...joined(L, now)]; return {from, to, steps, worst: worst(steps), ...more}; };

/** iPhone: Apple's days (Pacific). It ends with the newest day Apple has sent, and starts the day after first opens began to be counted. */
function iphonePath(R, dl, opens, now){
  const yest = add(pacific(now), -1), D = (dl && dl.days) || {}, last = Object.keys(D).sort().pop(), on = !!last && last >= LAUNCH && last >= add(yest, -3), to = on ? min(last, yest) : yest;
  const first = opens && opens.length ? opens.map(r => r.day).sort()[0] : null, counted = !!first && add(first, 1) <= to, from = max(max(LAUNCH, add(to, 1 - SPAN)), counted ? add(first, 1) : LAUNCH);
  const inn = x => x >= from && x <= to; let missing = 0; if (on) for (let x = from; x <= to; x = add(x, 1)) if (!(x in D)) missing++;
  const head = [{k: "down", n: on && from <= to ? sum(Object.entries(D).filter(([x]) => inn(x)), x => x[1]) : null, missing}, {k: "open", n: counted ? sum(opens.filter(r => inn(r.day)), r => r.opens) : null, soon: !!first && !counted}];
  const L = R.filter(r => inn(pacific(r.t)));
  return split(path(from, to, head, L.filter(r => r.dev === "iphone"), now, {source: !dl ? "off" : on ? "on" : "wait"}), cnt(L, r => !r.dev)); }

// ---------- who stays ----------
function stays(R, now){
  const P = R.filter(r => r.plan), ripe = (r, k) => r.t <= now - 7 * k * DAY, K = [1, 2, 3, 4], today = iso(now).slice(0, 10);
  const weeks = {}; for (const r of P) (weeks[monday(r.day)] = weeks[monday(r.day)] || []).push(r);
  // a week's square is filled once everyone who joined that week has had the time, so an unfinished week never looks like a bad one
  const list = Object.entries(weeks).sort((a, b) => a[0] < b[0] ? 1 : -1).map(([w, L]) => [w, L.length, ...K.map(k => add(w, 7 + 7 * k) <= today ? cnt(L, r => r["w" + k]) : null)]);
  const by = {}; for (const r of P.filter(r => ripe(r, 2))) (by[r.src] = by[r.src] || []).push(r);
  const src = Object.entries(by).map(([name, L]) => [name.slice(0, 40), L.length, cnt(L, r => r.w1), cnt(L, r => r.w2)]).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  const rest = src.slice(11); if (rest.length > 1) src.splice(11, rest.length, ["Everything else", ...[1, 2, 3].map(i => sum(rest, x => x[i]))]);
  return {all: K.map(k => { const L = P.filter(r => ripe(r, k)); return [cnt(L, r => r["w" + k]), L.length]; }), weeks: list.slice(0, 10), older: list.length - Math.min(10, list.length), src}; }

// ---------- why people stop ----------
async function stops(env, d, days, now){
  const one = (q, ...v) => env.DB.prepare(q).bind(...v).first().catch(() => null), c30 = iso(now - 30 * DAY), c7 = iso(now - 7 * DAY), c14 = iso(now - 14 * DAY);
  const PAYS = d.REAL("u.") + " AND COALESCE(u.plan, '') NOT IN ('founding', 'comp') AND u.created >= '" + d.FOUNDING_END + "'", PAID = "EXISTS(SELECT 1 FROM subscription_payments y WHERE y.user_id = u.id AND y.test = 0 AND y.amount_cents > 0)";
  const [c, left, e] = await Promise.all([
    one("SELECT COUNT(DISTINCT CASE WHEN s.trial_started IS NOT NULL AND NOT " + PAID + " THEN u.id END) AS trial, COUNT(DISTINCT CASE WHEN " + PAID + " THEN u.id END) AS paid FROM subscription_status s JOIN users u ON u.id = s.user_id WHERE s.test = 0 AND s.cancelled_at >= ?1 AND " + PAYS, c30),
    one("SELECT COUNT(*) AS n FROM leaving_reasons WHERE at >= ?1", c30),
    one("SELECT SUM(detail LIKE 'iphone %' AND ts >= ?1) AS i, SUM(detail LIKE 'iphone %' AND ts < ?1) AS i0, SUM(detail LIKE 'web %' AND ts >= ?1) AS w, SUM(detail LIKE 'web %' AND ts < ?1) AS w0 FROM events WHERE kind = 'app_error' AND ts >= ?2", c7, c14)]);
  const D = Object.entries(days).sort((a, b) => a[0] < b[0] ? 1 : -1), last = D.length ? D[0][0] : null, wk = (a, b) => D.filter(([x]) => x <= add(last, -a) && x > add(last, -b)).map(x => x[1]), tot = L => L.length ? L.reduce((t, v) => t.map((x, i) => i ? x + n0(v[i]) : Math.max(x, n0(v[0]))), [0, 0, 0, 0, 0, 0]) : null;
  return {plan: last ? {to: last, days: wk(0, 7).length, now: tot(wk(0, 7)), before: wk(7, 14).length === 7 ? tot(wk(7, 14)) : null} : null,   // [most members in a day, planned, done, did another workout instead, missed, skipped]
    cancelled: c ? {trial: n0(c.trial), paid: n0(c.paid)} : null, left: left ? n0(left.n) : null, day7: d.day7 || {}, errors: e ? {iphone: d.iosErrors ? [n0(e.i), n0(e.i0)] : null, web: [n0(e.w), n0(e.w0)]} : null, crashes: null}; }

// ---------- the watch list ----------
const NOW = 14, BEFORE = 28, Z = 2.33;   // one-sided, p under 0.01
/** [hits, people] now and before -> is the drop bigger than chance and big enough to matter (a quarter or more)? Pure. */
export function fell([a, n], [b, m]){ if (n < 30 || m < 30 || !b) return false; const p = a / n, q = b / m, s = (a + b) / (n + m);
  return b * n / m >= 5 && p <= .75 * q && (q - p) / Math.sqrt(s * (1 - s) * (1 / n + 1 / m) || 1) >= Z; }
/** the same for a plain count (sign-ups): 14 days against 28, so a third of them is what chance alone would put in the newer part */
export const fewer = (a, b) => { const t = a + b, e = t * NOW / (NOW + BEFORE); return t >= 45 && a <= .75 * b / 2 && (e - a) / Math.sqrt(e * BEFORE / (NOW + BEFORE)) >= Z; };
export function watch(R, {visits = [], dl = null, opens = [], days = {}} = {}, now = Date.now()){
  const t0 = Date.parse(iso(now).slice(0, 10)), win = (L, wait) => [0, NOW].map((off, i) => { const hi = t0 - (wait + off) * DAY, lo = hi - (i ? BEFORE : NOW) * DAY; return L.filter(r => r.t >= lo && r.t < hi); });
  const part = (L, f) => [cnt(L, f), L.length], split = (A, B, f, key) => [...new Set([...A, ...B].map(r => r[key]))].filter(Boolean).map(k => [k, part(A.filter(r => r[key] === k), f), part(B.filter(r => r[key] === k), f)]).sort((a, b) => b[1][1] + b[2][1] - a[1][1] - a[2][1]).slice(0, 5);
  const step = (k, name, L, f, wait) => { const [A, B] = win(L, wait), x = part(A, f), y = part(B, f); return {k, name, now: x, before: y, fell: fell(x, y), ...(fell(x, y) ? {dev: split(A, B, f, "dev"), src: split(A, B, f, "src")} : {})}; };
  const P = R.filter(r => r.plan), [J, J0] = win(R, 0), out = [{k: "signups", name: "New sign-ups", now: [J.length, null], before: [J0.length, null], fell: fewer(J.length, J0.length), ...(fewer(J.length, J0.length) ? {dev: split(J, J0, () => 1, "dev"), src: split(J, J0, () => 1, "src")} : {})}];
  // daily totals against sign-ups on the same device. Skipped until both windows are whole: a count that started halfway isn't a rise
  const top = (k, name, rows, dev, tz) => { const L = rows.map(([x, v]) => ({t: Date.parse(x), v})), S = R.filter(r => r.dev === dev).map(r => ({t: Date.parse(tz(r.t))})), [A, B] = win(L, 1), [a, b] = win(S, 1), whole = new Set(L.map(r => r.t)).size && Math.min(...L.map(r => r.t)) <= t0 - (1 + NOW + BEFORE) * DAY;
    if (!whole) return; const x = [a.length, sum(A, r => r.v)], y = [b.length, sum(B, r => r.v)]; out.push({k, name, now: x, before: y, fell: x[0] <= x[1] && y[0] <= y[1] && fell(x, y)}); };
  const perDay = {}; for (const r of visits) if (r.site === "site") perDay[r.day] = n0(perDay[r.day]) + n0(r.n);
  top("visit", "Website visitors who sign up", Object.entries(perDay), "web", t => iso(t).slice(0, 10));
  top("down", "iPhone downloads that become a sign-up", Object.entries((dl && dl.days) || {}), "iphone", pacific);
  top("open", "People who open the iPhone app and sign up", opens.map(r => [r.day, n0(r.opens)]), "iphone", pacific);
  out.push(step("plan", "Sign-ups that make a plan", R, r => r.plan, 0), step("train", "First workout within 3 days", P, r => r.soon, 4), step("week2", "Still training in week 2", P, r => r.w2, 14));
  const D = Object.entries(days).map(([x, v]) => ({t: Date.parse(x), v})), [A, B] = win(D, 1), tot = (L, i) => sum(L, r => r.v[i]), x = [tot(A, 2) + tot(A, 3), tot(A, 1)], y = [tot(B, 2) + tot(B, 3), tot(B, 1)];
  if (A.length >= NOW - 1 && B.length >= BEFORE - 2) out.push({k: "done", name: "Planned workouts done", now: x, before: y, fell: Math.max(0, ...A.map(r => n0(r.v[0]))) >= 15 && fell(x, y)});   // many workouts are one person's, so it also needs 15 people
  return out; }

// ---------- planned workouts, one day at a time ----------
/** [done, instead, missed, skipped] of one member's planned workouts that day, by the app's own rules. Rest, race-free days off, days
    before the plan began and days away are none of them. HP = plan.js, U = loadUser. Pure. */
export function dayOfPlan(HP, U, day){
  const S = (HP.dayOf(U.plan, day) || {}).sessions || [], m = HP.dayMatches(U.plan, U.acts, day);
  const B = HP.dayBlocks(U.plan, day, S.map((_, i) => !!m[i] || U.done.has(day + "-" + i)), HP.addDays(day, 1), {...HP.optionalOn(U.plan, U.acts, day, m), ...HP.insteadOf(U.plan, U.acts, day, m)});
  return ["done", "instead", "missed", "skipped"].map(s => cnt(B, b => b.state === s)); }
/** Yesterday's planned workouts, a few members per run of the cron. Who: a plan, in the app or training in the last 14 days, no Strava link. */
async function planDay(env, d, v, now){
  const day = add(iso(now).slice(0, 10), -1); if (new Date(now).getUTCHours() < 10 || v.days[day]) return;   // after 10:00 UTC yesterday is over everywhere in the US
  const r = v.run && v.run.day === day ? v.run : {day, after: "", sum: [0, 0, 0, 0, 0, 0]};
  const L = (await env.DB.prepare("SELECT u.id FROM users u WHERE " + d.REAL("u.") + " AND u.id > ?1 AND u.created < ?2 AND EXISTS(SELECT 1 FROM profiles p WHERE p.user_id = u.id) AND NOT EXISTS(SELECT 1 FROM strava_links s WHERE s.user_id = u.id) AND " +
    "(COALESCE(u.last_seen, '') >= ?3 OR " + trainedIn("?4", "?5") + ") ORDER BY u.id LIMIT " + BATCH).bind(r.after, day + "T00:00:00.000Z", iso(now - 14 * DAY), add(day, -13), add(day, 1)).all()).results || [];
  for (const {id} of L){ try { const U = await d.loadUser(env, id, add(day, 1)), x = U && U.plan ? dayOfPlan(d.HP, U, day) : [0, 0, 0, 0], all = x[0] + x[1] + x[2] + x[3];
      if (all) r.sum = [r.sum[0] + 1, r.sum[1] + all, ...[0, 1, 2, 3].map(i => r.sum[i + 2] + x[i])]; } catch(e){ console.log("hq_path plan", e && e.name); }
    r.after = id; }
  if (L.length < BATCH){ v.days[day] = r.sum; v.run = null; for (const k of Object.keys(v.days)) if (k < add(day, -KEEP_DAYS)) delete v.days[k]; } else v.run = r; }

// ---------- kept as one row ----------
const load = async env => { const r = await env.DB.prepare("SELECT value FROM app_config WHERE key = ?").bind(KEY).first(); return r ? JSON.parse(r.value) : {}; };
/** The cron's part. d = {REAL, FOUNDING_END, HP, loadUser, day7()} from api/worker.js. True when something was worked out. */
export async function pathRefresh(env, d, now = Date.now()){
  const v = await load(env), was = JSON.stringify([v.run, v.days]); v.days = v.days || {};
  await planDay(env, d, v, now);
  const due = !v.at || now - Date.parse(v.at) >= EVERY; if (!due && JSON.stringify([v.run, v.days]) === was) return false;
  if (due){ const all = (q, ...b) => env.DB.prepare(q).bind(...b).all().then(r => r.results || []).catch(() => []), to = add(iso(now).slice(0, 10), -1), from = add(to, 1 - SPAN);
    const [R, visits, door, opens, dlRow] = await Promise.all([joiners(env, {...d, now}), all("SELECT day, site, SUM(n) AS n FROM site_visitors WHERE day >= ? GROUP BY day, site", add(to, -NOW - BEFORE - 2)), all("SELECT day, SUM(n) AS n FROM guest_steps WHERE step = 'door' AND day >= ? GROUP BY day", from),
      all("SELECT day, opens FROM iphone_first_opens ORDER BY day"), env.DB.prepare("SELECT value FROM app_config WHERE key = 'hq_downloads'").first().catch(() => null)]);
    const dl = dlRow ? JSON.parse(dlRow.value) : null, inn = r => r.day >= from && r.day <= to, span = R.filter(inn), web = [{k: "visit", n: visits.length ? sum(visits.filter(r => r.site === "site" && inn(r)), r => r.n) : null}, {k: "door", n: door.length ? sum(door.filter(inn), r => r.n) : null}];
    v.path = {iphone: iphonePath(R, dl, opens, now), web: split(path(from, to, web, span.filter(r => r.dev === "web"), now), cnt(span, r => !r.dev)), all: path(from, to, [], span, now)};
    v.stays = stays(R, now); v.stop = await stops(env, {...d, day7: d.day7 ? await d.day7(env).catch(() => ({})) : {}, iosErrors: env.APP_ERRORS_IOS === "on"}, v.days, now);
    v.watch = watch(R, {visits, dl, opens, days: v.days}, now); v.at = iso(now); }
  await env.DB.prepare("INSERT INTO app_config (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at").bind(KEY, JSON.stringify(v), iso(now)).run();
  return true; }
/** For /api/hq-state. null = not worked out yet. */
export async function pathState(env){ const v = await load(env); return v.at ? {at: v.at, path: v.path, stays: v.stays, stop: v.stop, watch: v.watch} : null; }
