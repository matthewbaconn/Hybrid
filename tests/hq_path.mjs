// "Where people drop off" in HQ (Jan 1, 2027): api/hq_path.mjs against the real migrations in memory, under a chosen clock, with made-up
// people. Checks: every step over the same full days; a step nobody records is null, never 0; the iPhone path follows Apple's days; week 2
// is the same number as hq-state's; an unfinished week is empty, not bad; Strava is in no count; robots and our own accounts are left out;
// planned workouts are sorted by the app's own rules, a few members per run; only a big drop that chance rarely makes is called one; and
// nothing that names anyone is kept.
//   node tests/hq_path.mjs
import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import "../plan.js";
import { BATCH, dayOfPlan, fell, fewer, pathRefresh, pathState, watch, worst } from "../api/hq_path.mjs";
import { trainedIn } from "../api/trained.mjs";

let failed = 0; const ok = (c, m) => { console.log((c ? "ok " : "::error::") + m); if (!c) failed++; }, eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? "" : ": " + JSON.stringify(a) + " not " + JSON.stringify(b)));
const HP = globalThis.HP, M = new URL("../api/migrations/", import.meta.url), FILES = readdirSync(M).filter(f => f.endsWith(".sql")).sort();
const REAL = (a = "") => `${a}email NOT LIKE '%@example.com' AND ${a}id NOT IN (SELECT user_id FROM not_members)`, FOUNDING_END = "2027-01-01T05:00:00.000Z";
function fresh(){ const db = new DatabaseSync(":memory:"); db.exec("PRAGMA foreign_keys = OFF"); for (const f of FILES) db.exec(readFileSync(new URL(f, M), "utf8"));
  const env = {DB: {prepare: q => { let v = []; const o = {bind: (...a) => { v = a; return o; }, first: async () => db.prepare(q).get(...num(q, v)) || null, all: async () => ({results: db.prepare(q).all(...num(q, v))}), run: async () => db.prepare(q).run(...num(q, v))}; return o; }}};
  let i = 0; const user = (at, {dev = "iphone", plan = 1, src = "", email, paid, ...x} = {}) => { const id = "secret-id-" + String(++i).padStart(4, "0");
    db.prepare("INSERT INTO users (id, email, name, pass_hash, salt, created, src, joined_on, plan) VALUES (?, ?, 'Secret Name', '', '', ?, ?, ?, ?)").run(id, email || id + "@people.test", at, src, dev, x.tier || null);
    if (plan) db.prepare("INSERT INTO profiles (user_id, data, updated) VALUES (?, '{}', ?)").run(id, at); return id; };
  const did = (id, day, k = 0) => db.prepare("INSERT OR IGNORE INTO done (user_id, key) VALUES (?, ?)").run(id, day + "-" + k);
  return {db, env, user, did, d: {REAL, FOUNDING_END, HP, loadUser: async () => null}}; }
const num = (q, v) => { const n = Math.max(0, ...[...q.matchAll(/\?(\d+)/g)].map(m => +m[1])); return n ? v.slice(0, n) : v; };
const put = (db, key, value) => db.prepare("INSERT OR REPLACE INTO app_config (key, value, updated_at) VALUES (?, ?, '')").run(key, JSON.stringify(value));
const day = (d, n) => new Date(Date.parse(d + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10), step = (p, k) => p.steps.find(s => s.k === k);

{ // the path
  const {db, env, user, did, d} = fresh(), now = Date.parse("2027-01-21T12:00:00Z");
  put(db, "hq_downloads", {days: {"2026-12-31": 9, "2027-01-05": 30, "2027-01-06": 20, "2027-01-08": 10, "2027-01-19": 5}});
  db.exec("CREATE TABLE iphone_first_opens (day TEXT PRIMARY KEY, opens INTEGER, signups INTEGER, logins INTEGER); INSERT INTO iphone_first_opens VALUES ('2027-01-04', 99, 0, 0), ('2027-01-05', 25, 0, 0), ('2027-01-08', 15, 0, 0), ('2027-01-20', 40, 0, 0)");
  for (const [x, n] of [["2027-01-10", 50], ["2027-01-20", 30], ["2027-01-21", 7]]) db.prepare("INSERT INTO site_visitors (day, site, src, n) VALUES (?, 'site', 'none', ?)").run(x, n);
  db.exec("INSERT INTO site_visitors (day, site, src, n) VALUES ('2027-01-10', 'app', 'none', 500); INSERT INTO guest_steps (day, src, step, n) VALUES ('2027-01-10', 'x', 'door', 60), ('2027-01-21', 'x', 'door', 9), ('2027-01-10', 'x', 'form', 20)");
  const a = user("2027-01-06T20:00:00.000Z"), b = user("2027-01-06T21:00:00.000Z"); user("2027-01-09T21:00:00.000Z", {plan: 0}); did(a, "2027-01-12"); did(b, "2027-01-07");
  user("2027-01-05T03:00:00.000Z");                                                        // still January 4 in California: before first opens were whole
  user("2027-01-20T07:30:00.000Z");                                                        // January 19 there: in. Under 3 days old
  user("2027-01-20T20:00:00.000Z");                                                        // January 20: Apple hasn't sent that day
  user("2027-01-07T12:00:00.000Z", {email: "robot@example.com"}); const own = user("2027-01-07T12:00:00.000Z"); db.prepare("INSERT INTO not_members (user_id, why, created) VALUES (?, 'review', '')").run(own);
  const w = user("2027-01-06T12:00:00.000Z", {dev: "web"}), pre = user("2026-12-28T12:00:00.000Z", {dev: "web", tier: "founding"}); user("2027-01-21T01:00:00.000Z", {dev: "web"});
  const pay = (u, c, test = 0) => db.prepare("INSERT INTO subscription_payments (id, user_id, source, product_id, amount_cents, currency, paid_at, period_end, created, test) VALUES (?, ?, 'apple', 'm', ?, 'USD', '2027-01-14T00:00:00Z', '2027-02-14T00:00:00Z', '', ?)").run(u + c + test, u, c, test);
  pay(a, 1299); pay(b, 1299, 1); pay(w, 0); pay(pre, 1299);
  const trial = (u, ends, off = null) => db.prepare("INSERT INTO subscription_status (sub_id, user_id, source, test, trial_started, trial_ends, cancelled_at, updated) VALUES (?, ?, 'apple', 0, '2027-01-16', ?, ?, '')").run("s" + u, u, ends, off);
  trial(w, "2027-01-23T00:00:00Z"); trial(a, "2027-01-14T00:00:00Z", "2027-01-15T00:00:00Z"); trial(b, "2027-01-22T00:00:00Z", "2027-01-18T00:00:00Z");
  eq(await pathState(env), null, "before the first run there is nothing, not zeros");
  eq(await pathRefresh(env, d, now), true, "the cron works it out"); const s = await pathState(env), P = s.path, i = P.iphone;
  eq([i.from, i.to], ["2027-01-05", "2027-01-19"], "iPhone: from the day after first opens began to Apple's newest day");
  eq([step(i, "down"), step(i, "open")], [{k: "down", n: 65, missing: 11}, {k: "open", n: 40, soon: false}], "downloads and first opens over exactly those days, missing days said");
  eq([step(i, "join").n, step(i, "plan").n], [4, 3], "sign-ups by California day; robots and our own accounts left out");
  eq(step(i, "train"), {k: "train", n: 2, ripe: [2, 2], young: 1}, "first workouts, and who hasn't had 3 days yet");
  eq(step(i, "paid"), {k: "paid", n: 1, ripe: [1, 3], trial: 0, free: 0}, "a test purchase isn't paying, a cancelled trial isn't running");
  { const keep = db.prepare("SELECT value FROM app_config WHERE key = 'hq_path'").get().value, v0 = [i.nolabel, P.web.nolabel], ids = []; for (let k = 0; k < 3; k++) ids.push(user("2027-01-08T12:00:00.000Z", {dev: null}));
    db.prepare("UPDATE app_config SET value = json_set(value, '$.at', '2027-01-01T00:00:00.000Z', '$.run', 0) WHERE key = 'hq_path'").run(); await pathRefresh(env, d, now + 2 * 36e5); const P2 = (await pathState(env)).path;
    eq([P2.iphone.nolabel - v0[0], P2.web.nolabel - v0[1], step(P2.iphone, "join").n, P2.iphone.worst[0]], [3, 3, step(i, "join").n, null], "no iPhone or website label: counted apart, never as a loss before signing up");
    for (const x of ids) db.prepare("DELETE FROM users WHERE id = ?").run(x); db.prepare("UPDATE app_config SET value = ? WHERE key = 'hq_path'").run(keep); }
  eq([P.web.from, P.web.to, step(P.web, "visit").n, step(P.web, "door").n, step(P.web, "join").n], ["2026-12-24", "2027-01-20", 80, 60, 2], "website: 28 full days, no visitors to the app, nothing from today");
  eq(step(P.web, "paid"), {k: "paid", n: 0, ripe: [0, 1], trial: 1, free: 1}, "free for life and a $0 row are not paying; a running trial is said");
  eq([P.all.steps.map(x => x.k), step(P.all, "join").n], [["join", "plan", "train", "paid"], 8], "everyone starts at signing up");
  eq(s.stop.cancelled, {trial: 1, paid: 1}, "a cancelled trial and a cancelled paid plan are told apart"); ok(s.stop.crashes === null && s.stop.errors.iphone === null, "crashes and iPhone errors nobody sends are null");
  eq(await pathRefresh(env, d, now + 10 * 60e3), false, "not worked out again within the hour"); eq(await pathRefresh(env, d, now + 60 * 60e3), true, "and again after it");
  const raw = db.prepare("SELECT value FROM app_config WHERE key = 'hq_path'").get().value; ok(!/secret|@|Secret/.test(raw), "no id, name or email is kept"); }
{ // before the first opens table, and before Apple answers
  const {env, user, d, db} = fresh(); user("2027-01-02T20:00:00.000Z"); await pathRefresh(env, d, Date.parse("2027-01-04T12:00:00Z")); let i = (await pathState(env)).path.iphone;
  eq([step(i, "down").n, step(i, "open").n, step(i, "join").n, i.source, i.from, i.to], [null, null, 1, "off", "2027-01-01", "2027-01-03"], "no Apple numbers, no first opens: null, and sign-ups still count");
  put(db, "hq_downloads", {days: {"2026-12-31": 4}}); await pathRefresh(env, d, Date.parse("2027-01-04T14:00:00Z")); i = (await pathState(env)).path.iphone; eq([i.source, step(i, "down").n], ["wait", null], "Apple hasn't sent a day since launch: still null, not 0"); }
{ // who stays: the same week 2 as hq-state
  const {db, env, user, did, d} = fresh(), now = Date.parse("2027-01-21T12:00:00Z"); let n = 0;
  for (let k = 0; k < 40; k++){ const at = day("2026-12-01", k), u = user(at + "T15:00:00.000Z", {src: k % 2 ? "ig_bio" : "reddit_a", plan: k % 10 ? 1 : 0}); if (k % 2) did(u, at); if (k % 4 === 1) did(u, day(at, 8)); if (k % 8 === 1) did(u, day(at, 22)); if (k === 2){ db.prepare("INSERT INTO activities (id, user_id, source, ext_id, date, type, name, mi, minutes, created) VALUES ('x', ?, 'strava', '1', ?, 'run', '', 3, 30, '')").run(u, day(at, 8)); did(u, day(at, 9)); db.prepare("INSERT INTO done_auto (user_id, key, src, created) VALUES (?, ?, 'strava', '')").run(u, day(at, 9) + "-0"); } n++; }
  await pathRefresh(env, d, now); const s = (await pathState(env)).stays, D0 = "substr(u.created, 1, 10)";
  const hs = db.prepare("SELECT COUNT(*) AS e, SUM(" + trainedIn("date(u.created, '+7 days')", "date(u.created, '+14 days')") + ") AS w2, SUM(" + trainedIn(D0, "date(u.created, '+7 days')") + ") AS w1 FROM users u WHERE " + REAL("u.") + " AND EXISTS(SELECT 1 FROM profiles p WHERE p.user_id = u.id) AND u.created <= ?").get(new Date(now - 14 * 864e5).toISOString());
  eq(s.all[1], [hs.w2, hs.e], "week 2 is exactly hq-state's retention number"); eq([s.src.reduce((t, x) => t + x[3], 0), s.src.reduce((t, x) => t + x[1], 0)], s.all[1], "the sources add up to it");
  eq(s.src.map(x => x[0]).sort(), ["Instagram", "Reddit"], "sources in plain words"); eq(s.src.find(x => x[0] === "Reddit").slice(2), [0, 0], "a workout from Strava, or checked off because of one, is in no count");
  const wk = Object.fromEntries(s.weeks.map(x => [x[0], x.slice(2)])); ok(wk["2026-12-07"].every(x => x !== null) && wk["2027-01-04"][0] !== null && wk["2027-01-04"][1] === null, "a week's square stays empty until everyone in it has had the time"); }
{ // planned workouts, through the app's own plan
  const today = "2026-12-14", U0 = {done: new Set(), acts: [], plan: HP.buildPlan({name: "T", goal: "half", level: "mid", sex: "m", age: 30, weight: 170, height: 70, mpw: 20, days: 4, lift: 2, start: today, built: today, raceDate: "2027-04-04"}, today)}, days = U0.plan.weeks[0].days.filter(x => x.sessions.length), x0 = days[0], n = x0.sessions.length;
  eq(dayOfPlan(HP, U0, x0.date), [0, 0, n, 0], "nothing done: missed"); eq(dayOfPlan(HP, {...U0, done: new Set(x0.sessions.map((_, i) => x0.date + "-" + i))}, x0.date), [n, 0, 0, 0], "checked off: done");
  const rest = U0.plan.weeks[0].days.find(x => !x.sessions.length); if (rest) eq(dayOfPlan(HP, U0, rest.date), [0, 0, 0, 0], "a rest day isn't planned work");
  const {db, env, user, d} = fresh(), now = Date.parse(x0.date + "T12:00:00Z") + 864e5; let seen = 0; const N = BATCH + 3;
  for (let k = 0; k < N; k++) db.prepare("UPDATE users SET last_seen = ? WHERE id = ?").run(new Date(now - 864e5).toISOString(), user("2026-12-10T00:00:00.000Z"));
  const st = user("2026-12-10T00:00:00.000Z"); db.prepare("UPDATE users SET last_seen = ? WHERE id = ?").run(new Date(now).toISOString(), st); db.prepare("INSERT INTO strava_links (user_id, athlete_id, access_token, refresh_token, expires_at) VALUES (?, '1', '', '', 0)").run(st);
  user("2026-12-01T00:00:00.000Z");   // gone quiet
  const dd = {...d, loadUser: async (e, id) => { seen++; if (id === st) throw new Error("a Strava member was read"); return seen === 1 ? null : U0; }}, kept = () => JSON.parse(db.prepare("SELECT value FROM app_config WHERE key = 'hq_path'").get().value);
  await pathRefresh(env, dd, now - 4 * 3600e3); eq(seen, 0, "not before yesterday is over in the US"); await pathRefresh(env, dd, now); eq([seen, Object.keys(kept().days).length], [BATCH, 0], "a few members at a time, and no half-counted day"); 
  await pathRefresh(env, dd, now + 15 * 60e3); eq([seen, kept().days[x0.date], kept().run], [N, [N - 1, (N - 1) * n, 0, 0, (N - 1) * n, 0], null], "then the whole day, once; no Strava members, nobody who went quiet");
  await pathRefresh(env, dd, now + 30 * 60e3); eq(seen, N, "a finished day isn't read again"); await pathRefresh(env, dd, now + 2 * 3600e3); eq((await pathState(env)).stop.plan.now, [N - 1, (N - 1) * n, 0, 0, (N - 1) * n, 0], "and it reaches HQ"); }
{ // what counts as a drop
  ok(!fell([8, 29], [60, 90]) && !fell([20, 60], [50, 120]) && !fell([1, 40], [6, 100]) && fell([12, 60], [60, 120]) && !fell([58, 60], [60, 60]), "small numbers, small drops and rare things aren't called a drop; a real one is"); ok(fewer(20, 120) && !fewer(45, 100) && !fewer(3, 20) && !fewer(60, 100), "the same for sign-ups");
  eq(worst([{k: "visit", n: 100}, {k: "door", n: null}, {k: "join", n: 30}, {k: "plan", n: 28}, {k: "train", n: 10, ripe: [9, 25]}]), [null, ["plan", "train", 16, 25]], "the biggest loss is never worked out across a step nobody counts");
  const now = Date.parse("2027-03-01T12:00:00Z"), t0 = Date.parse("2027-03-01"), R = []; for (let k = 1; k <= 60; k++) for (let j = 0; j < 4; j++) R.push({t: t0 - k * 864e5 + 36e5, dev: j % 2 ? "iphone" : "web", src: j ? "Instagram" : "Reddit", plan: 1, soon: k > 18 ? j < 2 : j < 1 && k % 2, w2: j < 1});
  const W = Object.fromEntries(watch(R, {}, now).map(x => [x.k, x])); ok(W.train.fell && W.train.now[1] === 56 && W.train.before[1] === 112, "a real fall in first workouts is caught, over whole days: " + JSON.stringify(W.train.now) + " " + JSON.stringify(W.train.before));
  ok(W.train.dev.find(x => x[0] === "iphone")[1][0] === 0 && !W.signups.fell && !W.week2.fell && !W.plan.fell, "it says on which device, and the steady ones stay quiet"); ok(!W.visit && !W.down && !W.open && !W.done, "nothing is watched before it has 6 weeks behind it"); }
console.log(failed ? failed + " failed" : "all good"); process.exit(failed ? 1 : 0);
