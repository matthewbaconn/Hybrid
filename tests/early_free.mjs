// Dec 28, 2026 (Boss: "anyone before Jan 1st is free"): a member who joins before Jan 1, 2027 (midnight Eastern) but after the 100
// founding spots keeps Pro free for life, without a founding number. The 100 keep their numbers, anyone from Jan 1 is on the Free plan,
// and Apple's review account still shows the purchase screen. Made-up people, no network. Run: node tests/early_free.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
import worker from "../api/worker.js";
import { revenueState } from "../api/revenue.mjs";

const raw = new DatabaseSync(":memory:"), dir = new URL("../api/migrations/", import.meta.url);
const stmt = (sql, p = []) => ({
  bind: (...a) => stmt(sql, a),
  first: async col => { const r = raw.prepare(sql).get(...p); return !r ? null : col ? r[col] : r; },
  all: async () => ({results: raw.prepare(sql).all(...p), success: true}),
  run: async () => { if (/^\s*(SELECT|WITH|PRAGMA)\b/i.test(sql) || /\bRETURNING\b/i.test(sql)) return {results: raw.prepare(sql).all(...p), success: true, meta: {changes: 0}};
    const i = raw.prepare(sql).run(...p); return {success: true, results: [], meta: {changes: Number(i.changes)}}; }});
const DB = {prepare: s => stmt(s), exec: async s => raw.exec(s), batch: async l => { const o = []; for (const s of l) o.push(await s.run()); return o; }};
for (const f of fs.readdirSync(dir).filter(x => x.endsWith(".sql")).sort()) raw.exec(fs.readFileSync(new URL(f, dir), "utf8"));

const base = {DB, OWNER_EMAIL: "owner@early.test", STRIPE_SECRET_KEY: "sk_test_mock", STRIPE_PRICE_MONTHLY: "price_m", APP_URL: "https://app.milesetapp.com", OUTBOX_URL: "http://127.0.0.1:1/none"};
const ON = {...base, PAYWALL_ENABLED: "1"}, BEFORE = {...base, PAYWALL_FROM: "2999-01-01T05:00:00.000Z"};   // charging on (as from Jan 1), and not started yet
const call = async (env, method, path, tok, body) => { const r = await worker.fetch(new Request("https://hybrid-api.hybridapp.workers.dev" + path, {method,
  headers: {Origin: "https://app.milesetapp.com", ...(tok ? {Authorization: "Bearer " + tok} : {}), ...(body ? {"Content-Type": "application/json"} : {})}, body: body && JSON.stringify(body)}), env, {waitUntil(p){ Promise.resolve(p).catch(() => {}); }});
  return {s: r.status, j: await r.json().catch(() => ({}))}; };
const join = async (who, created) => { const r = await call(ON, "POST", "/api/signup", null, {email: who + "@early.test", password: "Password123!", name: who, agree: true}); assert.equal(r.s, 200, who);
  raw.prepare("UPDATE users SET created = ? WHERE id = ?").run(created, r.j.user.id); return {id: r.j.user.id, tok: r.j.token}; };
const ent = async (env, m) => { const r = await call(env, "GET", "/api/me", m.tok); assert.equal(r.s, 200); return r.j; };

const owner = await join("owner", "2026-11-01T00:00:00.000Z");
for (let n = 1; n <= 99; n++) raw.prepare("INSERT INTO users (id, email, name, pass_hash, salt, created) VALUES (?, ?, 'P', 'x', 'x', ?)").run("p" + n, "p" + n + "@early.test", new Date(Date.UTC(2026, 10, 2) + n * 6e4).toISOString());
const last = await join("hundredth", "2026-12-20T00:00:00.000Z"), early = await join("early", "2026-12-28T20:00:00.000Z");
const edge = await join("edge", "2027-01-01T04:59:59.999Z"), late = await join("late", "2027-01-01T05:00:00.000Z"), review = await join("review", "2026-12-10T00:00:00.000Z");
raw.exec("PRAGMA foreign_keys = OFF");
raw.prepare("UPDATE sessions SET user_id = 'appreview_demo_001' WHERE user_id = ?").run(review.id);
raw.prepare("UPDATE users SET id = 'appreview_demo_001', plan = 'free' WHERE id = ?").run(review.id);
raw.prepare("INSERT OR IGNORE INTO not_members (user_id, why, created) VALUES ('appreview_demo_001', 'review', '2026-12-10')").run();
await ent(ON, owner);

let j = await ent(ON, last);
assert.deepEqual([j.entitlement.tier, j.entitlement.founding_no, j.founding], ["founding", 100, 100], "spot 100 keeps its number");
for (const [who, m] of [["after spot 100", early], ["the last moment before Jan 1", edge]]){
  j = await ent(ON, m); const e = j.entitlement;
  assert.deepEqual([e.tier, e.source, e.active, e.expires_at, e.founding_no], ["comp", "early", true, null, null], who + ": free for life, no number");
  assert.ok(!j.founding, who + ": no Founding Member badge");
  assert.deepEqual([j.limits.limited, j.limits.watch_workouts, j.limits.meal_prep, j.limits.max_devices, j.limits.history_days], [false, true, true, null, null], who + ": everything in Pro is open");
  const c = await call(ON, "POST", "/api/billing/stripe/checkout", m.tok, {plan: "monthly"});
  assert.equal(c.s, 400, who + ": can't be charged"); assert.match(c.j.error, /complimentary/);
}
j = await ent(BEFORE, early); assert.equal(j.entitlement.active, true, "and before charging starts too");
j = await ent(ON, late); assert.deepEqual([j.entitlement.tier, j.entitlement.active, j.limits.limited], ["free", false, true], "midnight Eastern on Jan 1 is the Free plan");

// a month from a store or an end date on the row never ends it
raw.prepare("UPDATE users SET plan = 'free', source = 'apple', expires_at = '2026-12-30T00:00:00.000Z' WHERE id = ?").run(early.id);
assert.equal((await ent(ON, early)).entitlement.active, true, "a lapsed plan on the account row doesn't end it");

// Apple's review account: on the Free plan with charging on for it, before Jan 1 and after, so the purchase screen shows
for (const env of [BEFORE, ON]){ j = await ent(env, review); assert.deepEqual([j.entitlement.tier, j.entitlement.active, j.entitlement.paywall, j.limits.limited], ["free", false, true, true], "Apple's review account sees the purchase screen"); }

// any account marked as a review account later leaves the free offer at once, whether it held a founding spot or joined after them
const apple1 = await join("apple1", "2026-11-03T00:00:00.000Z"), apple2 = await join("apple2", "2026-12-29T00:00:00.000Z");
assert.deepEqual([(await ent(ON, apple1)).entitlement.tier, (await ent(ON, apple2)).entitlement.source], ["founding", "early"], "before they are marked, both are free for life");
for (const m of [apple1, apple2]){ raw.prepare("INSERT INTO not_members (user_id, why, created) VALUES (?, 'review', '2026-12-29')").run(m.id);
  j = await ent(ON, m); assert.deepEqual([j.entitlement.tier, j.entitlement.active, j.entitlement.paywall, j.founding], ["free", false, true, null], "a review account marked later is on the Free plan and sees the purchase screen"); }

// HQ: the member list says the same as the app, and a mistaken payment is flagged instead of counted as revenue
const list = (await call(ON, "GET", "/api/admin/members", owner.tok)).j.members, of = m => list.find(x => x.id === m.id).access;
assert.deepEqual([of(last).tier, of(early).source, of(edge).source, of(late).tier], ["founding", "early", "early", "free"], "HQ's member list");
assert.ok(![apple1, apple2].some(m => list.some(x => x.id === m.id)), "review accounts aren't in it");
raw.prepare("INSERT INTO subscription_payments (id, user_id, tx_id, source, product_id, amount_cents, currency, paid_at, created) VALUES ('x', ?, 't', 'stripe', 'mileset_monthly', 1299, 'USD', '2027-01-02T00:00:00.000Z', '2027-01-02T00:00:00.000Z')").run(early.id);
const rev = await revenueState(ON, {REAL: (a = "") => `${a}email NOT LIKE '%@example.com' AND ${a}id NOT IN (SELECT user_id FROM not_members)`, FOUNDING_MAX: 100, FOUNDING_END: "2027-01-01T05:00:00.000Z", charging: true, from: null}, Date.parse("2027-01-03T00:00:00Z"));
assert.equal(rev.founding_charged, 1, "a payment from someone free for life is flagged for a refund");
console.log("ALL PASS early_free");
