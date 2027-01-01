// HQ's money page, server half (Dec 31): api/hq_money.mjs against the real migrations in memory, under a chosen clock, with a
// stand-in for Apple. No live data, made-up people. Checks: a bill is saved, changed and taken off, and nonsense is refused; a
// failed charge counts until a payment works, never twice; tests, the owner and people who are free for life never count; who to
// follow up with is one line a person, failed charges first; the week before is really the 7 days before; the App Store read keeps
// no reviewer's name, waits 3 hours, and keeps its last numbers when Apple doesn't answer. The webhooks are in tests/revenue.mjs.
//   node tests/hq_money.mjs
import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import http from "node:http";
import { BILLS, billsState, saveBill, noteCharge, failedCharges, followUps, weekBefore, reviewsOf, storeState, storeRefresh } from "../api/hq_money.mjs";

let failed = 0; const ok = (c, m) => { console.log((c ? "ok " : "::error::") + m); if (!c) failed++; };
const db = new DatabaseSync(":memory:"), M = new URL("../api/migrations/", import.meta.url);
db.exec("PRAGMA foreign_keys = OFF");
for (const f of readdirSync(M).filter(f => f.endsWith(".sql")).sort()) db.exec(readFileSync(new URL(f, M), "utf8"));
const wrap = q => { let v = []; const bind = () => /\?\d/.test(q) ? [Object.fromEntries(v.map((x, i) => ["?" + (i + 1), x]))] : v, run = k => db.prepare(q)[k](...bind());
  const o = {bind: (...a) => { v = a; return o; }, first: async () => run("get") || null, all: async () => ({results: run("all")}), run: async () => run("run")}; return o; };
const env = {DB: {prepare: wrap}}, REAL = a => `${a}email NOT LIKE '%@example.com' AND ${a}id NOT IN (SELECT user_id FROM not_members)`;
const NOW = Date.parse("2027-02-15T17:00:00Z"), DAY = 864e5, ago = d => new Date(NOW - d * DAY).toISOString(), d = {REAL, FOUNDING_END: "2027-01-01T05:00:00.000Z"};

// 1. his bills
ok(await saveBill(env, {key: "server", cents: 1200, every: "month"}, NOW) === null && await saveBill(env, {key: "domain", cents: 2400, every: "year"}, NOW) === null, "a monthly and a yearly bill are saved");
ok(await saveBill(env, {key: "server", cents: 0, every: "month"}, NOW) === null, "a bill can be free"); await saveBill(env, {key: "server", cents: 1500, every: "month"}, NOW);
{ const L = await billsState(env); ok(L.length === 2 && L.find(b => b.key === "server").cents === 1500 && L.find(b => b.key === "domain").every === "year", "saving again changes it, one row a bill"); }
for (const [b, why] of [[{key: "rent", cents: 100, every: "month"}, "an unknown bill"], [{key: "codex", cents: 12.5, every: "month"}, "half a cent"], [{key: "codex", cents: -5, every: "month"}, "below zero"], [{key: "codex", cents: 9e9, every: "month"}, "too much"],
  [{key: "codex", cents: "100", every: "month"}, "words for a number"], [{key: "codex", cents: 100, every: "week"}, "an odd period"], [null, "nothing"]]) ok(typeof await saveBill(env, b, NOW) === "string", why + " is refused, in words");
await saveBill(env, {key: "server", cents: null}, NOW); ok((await billsState(env)).length === 1, "emptying the box takes the amount off again"); ok(new Set(BILLS).size === BILLS.length, "every bill has its own name");
{ const page = readFileSync(new URL("../hq/pages.js", import.meta.url), "utf8"), k = [...page.slice(page.indexOf("const BILLS"), page.indexOf("const FROM")).matchAll(/\["(\w+)", "/g)].map(x => x[1]); ok(k.join() === BILLS.join(), "HQ's list and the server's list are the same bills"); }

// 2. failed charges and who to follow up with
const U = (id, o = {}) => db.exec(`INSERT INTO users (id, email, name, pass_hash, salt, created, plan) VALUES ('${id}', '${id}@people.test', '${o.name === undefined ? id : o.name}', 'x', 'x', '${o.created || ago(20)}', ${o.plan ? `'${o.plan}'` : "'paid'"})`);
const cols = db.prepare("PRAGMA table_info(subscription_status)").all().map(c => c.name), SUB = (sub, u, o = {}) => { const r = {sub_id: sub, user_id: u, source: sub.split(":")[0], test: 0, ...o};
  for (const c of db.prepare("PRAGMA table_info(subscription_status)").all()) if (c.notnull && c.dflt_value == null && !(c.name in r)) r[c.name] = ago(20);
  const k = Object.keys(r).filter(c => cols.includes(c)); db.prepare(`INSERT INTO subscription_status (${k.join()}) VALUES (${k.map(() => "?").join()})`).run(...k.map(c => r[c])); };
for (const u of ["fail", "both", "gone", "old", "fine"]) U(u); U("founder", {plan: "founding"}); U("early", {created: "2026-12-20T00:00:00.000Z"}); U("me"); U("tester"); db.exec("INSERT INTO not_members (user_id, why, created) VALUES ('me', 'owner', '2026-12-01')");
SUB("apple:a1", "fail"); SUB("stripe:c1", "both", {cancelled_at: ago(1)}); SUB("apple:a2", "both"); SUB("apple:a3", "gone", {cancelled_at: ago(2)}); SUB("apple:a4", "old", {cancelled_at: ago(45)}); SUB("apple:a5", "fine");
SUB("apple:a6", "founder"); SUB("apple:a7", "me"); SUB("apple:a8", "tester", {test: 1}); SUB("apple:a9", "early");
for (const s of ["a1", "a2", "a5", "a6", "a7", "a8", "a9"]) await noteCharge(env, "apple", s, ago(5)); await noteCharge(env, "apple", "a1", ago(1));
ok(db.prepare("SELECT failed_at FROM subscription_status WHERE sub_id = 'apple:a1'").get().failed_at === ago(5), "a second try that fails keeps the day it first failed");
ok(await failedCharges(env, d, NOW) === 3, "three people have a failed charge; the owner, a test purchase and people free for life don't count: " + await failedCharges(env, d, NOW));
await noteCharge(env, "apple", "a5", null); ok(await failedCharges(env, d, NOW) === 2, "a payment that works takes it off");
await noteCharge(env, "apple", null, ago(1)); await noteCharge({DB: {prepare(){ throw new Error("down"); }}}, "apple", "a1", ago(1)); ok(true, "a payment message never fails because of this note");
{ const L = await followUps(env, d, NOW), say = L.map(x => x.name + ":" + x.why).join();
  ok(say === "fail:failed,both:failed,gone:trial" || say === "both:failed,fail:failed,gone:trial", "one line a person, failed charges first; someone who never paid ended a trial; 45 days ago is left out: " + say);
  ok(L.every(x => x.email && x.at && x.source), "each line has an address, a day and where they pay"); }
ok(await failedCharges(env, d, NOW + 40 * DAY) === 0, "after 30 days it no longer counts");

// 3. the 7 days before this week
U("w1", {created: ago(8)}); U("w2", {created: ago(13.9)}); U("w3", {created: ago(6.9)}); U("w4", {created: ago(14.1)});
ok((await weekBefore(env, REAL, NOW)).joined === 2, "joined the week before: from 14 to 7 days ago, no more and no less");

// 4. the App Store's public page
const label = x => ({label: x}), entry = (stars, title, at) => ({author: {name: label("Private Person")}, "im:rating": label(String(stars)), title: label(title), content: label("text of " + title), updated: label(at)});
{ const r = reviewsOf({feed: {entry: [{title: label("the app itself")}, entry(5, "old", ago(20)), entry(4, "new", ago(1)), entry(2, "newer", ago(.5))]}}, NOW);
  ok(r.week === 2 && r.latest.map(x => x.title).join() === "newer,new,old" && !/Private/.test(JSON.stringify(r)), "reviews: newest first, two this week, no reviewer's name kept"); }
ok(reviewsOf({feed: {}}, NOW).week === 0 && reviewsOf({feed: {entry: entry(5, "one", ago(1))}}, NOW).latest.length === 1, "no reviews, or a single one, both read right");
let mode = "ok", hits = 0; const srv = http.createServer((q, r) => { hits++; if (mode === "down"){ r.writeHead(503); return r.end(); } r.setHeader("Content-Type", "application/json");
  r.end(JSON.stringify(q.url.startsWith("/reviews") ? {feed: {entry: [entry(5, "good", ago(1))]}} : {results: mode === "none" ? [] : [{bundleId: "app.test", trackId: 7, releaseDate: ago(3), version: "1.0", averageUserRating: 4.8, userRatingCount: 6}]})); });
await new Promise(k => srv.listen(0, "127.0.0.1", k)); const U0 = "http://127.0.0.1:" + srv.address().port; env.APP_LOOKUP_URL = U0 + "/lookup"; env.APP_REVIEWS_URL = U0 + "/reviews";
ok(await storeState(env) === null, "before the first read there is nothing, not a zero");
mode = "none"; await storeRefresh(env, "app.test", NOW); ok((await storeState(env)).live === false, "not in the App Store yet says so");
mode = "ok"; const h0 = hits; ok(await storeRefresh(env, "app.test", NOW + 3600e3) === false && hits === h0, "it doesn't ask Apple again within 3 hours");
await storeRefresh(env, "app.test", NOW + 4 * 3600e3); { const s = await storeState(env); ok(s.live && s.rating === 4.8 && s.ratings === 6 && s.version === "1.0" && s.reviews.week === 1, "rating, how many, version and reviews"); }
mode = "down"; await storeRefresh(env, "app.test", NOW + 8 * 3600e3); { const s = await storeState(env); ok(s.rating === 4.8 && s.at === new Date(NOW + 4 * 3600e3).toISOString(), "when Apple doesn't answer, the last numbers stay with their own time"); }
srv.close(); srv.closeAllConnections();
console.log(failed ? failed + " failed" : "all passed"); process.exit(failed ? 1 : 0);
