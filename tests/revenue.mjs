// HQ Revenue checked against test payments (Dec 21, 2026). Sends real-shaped Apple and Stripe webhooks to a local copy of
// the API with a throwaway database, then reads /api/hq-state and compares every number with one worked out by hand.
// Covers: monthly, yearly (a twelfth a month), renewal, refund, cancelled but still paid up, ended, trial to paid, trial
// that ended, Founding, comped, Apple sandbox, Stripe test mode, the owner, another currency, a deleted account.
//   cd api && node ../tests/revenue.mjs
import {spawn, execFileSync} from "node:child_process";
import {mkdtempSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import crypto from "node:crypto";
import {d1exec} from "./d1_local.mjs";
import {APPLE_BUNDLE_ID} from "../api/billing.mjs";
import {revenueBlock, afterFees, monthOf} from "../api/revenue.mjs";

let failed = 0; const ok = (c, m) => { console.log((c ? "ok " : "::error::") + m); if (!c) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms)), DAY = 864e5, NOW = Date.now(), at = d => NOW + d * DAY;

// ---- the arithmetic on its own, at fixed dates ----
{ const T = Date.parse("2027-02-15T17:00:00Z"), users = new Map([["a", {plan: "paid", real: true}], ["b", {plan: "paid", real: true}]]);
  const pay = (u, source, cents, paid, end, x) => ({user_id: u, source, amount_cents: cents, currency: "USD", paid_at: paid, period_end: end, test: 0, ...x});
  const zero = revenueBlock({nowMs: T});
  ok(zero.any === false && zero.mrr_cents === 0 && zero.paying === 0 && zero.all_time.net_cents === 0, "no payments: nothing earned, every number is a plain zero");
  const r = revenueBlock({nowMs: T, users, payments: [pay("a", "apple", 7999, "2027-02-02T12:00:00Z", "2028-02-02T12:00:00Z"), pay("b", "stripe", 1299, "2027-01-20T12:00:00Z", "2027-02-20T12:00:00Z")]});
  ok(r.mrr_cents === 1966 && r.mrr_apple_cents === 667 && r.mrr_web_cents === 1299, "$79.99 a year is $6.67 a month; with one $12.99 monthly plan MRR is $19.66: " + r.mrr_cents);
  ok(r.new_month === 1 && r.this_month.gross_cents === 7999 && r.all_time.gross_cents === 9298, "only the February payment counts for February");
  ok(Math.round(afterFees({source: "apple", amount_cents: 1299})) === 1104 && Math.round(afterFees({source: "stripe", amount_cents: 1299})) === 1231, "after fees, $12.99 leaves $11.04 from Apple (15%) and $12.31 from Stripe (2.9% + 30c)");
  ok(monthOf("2027-02-01T04:30:00Z") === "2027-01" && monthOf("2027-02-01T05:30:00Z") === "2027-02", "a month turns over at midnight in New York"); }

const PORT = 8797, API = "http://127.0.0.1:" + PORT, SECRET = "whsec_local_test", dir = mkdtempSync(join(tmpdir(), "rev-")), BOX = "a".repeat(64);
const sql = q => { for (let i = 0; ; i++){ try { return JSON.parse(d1exec(dir, q))[0].results; } catch(e){ if (i >= 4) throw e; execFileSync("sleep", [String(1 + i)]); } } };
execFileSync("npx", ["wrangler", "d1", "migrations", "apply", "hybrid", "--local", "--persist-to", dir], {stdio: "ignore", env: {...process.env, CI: "1"}});
const V = v => ["--var", v];
const dev = spawn("npx", ["wrangler", "dev", "--port", String(PORT), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir, ...V("AI_ASK_ALL:0"), ...V("OUTBOX_URL:http://127.0.0.1:1/none"), ...V("HQ_GITHUB:off"),
  ...V("ALLOW_TEST_APPLE_JWS:1"), ...V("STRIPE_WEBHOOK_SECRET:" + SECRET), ...V("PAYWALL_ENABLED:1"), ...V("OWNER_EMAIL:owner@rev.test")], {stdio: process.env.REV_DEBUG ? "inherit" : "ignore", detached: true});
const stop = () => { try { process.kill(-dev.pid); } catch(e){} rmSync(dir, {recursive: true, force: true}); };
const b64 = o => Buffer.from(JSON.stringify(o)).toString("base64url"), jws = o => b64({alg: "none"}) + "." + b64(o) + ".x";
const post = async (path, body, headers = {}) => { const r = await fetch(API + path, {method: "POST", headers: {"Content-Type": "application/json", Origin: "http://localhost:8000", ...headers}, body: typeof body === "string" ? body : JSON.stringify(body)}); return {status: r.status, j: await r.json().catch(() => null)}; };
const bad = []; let N = 0;
const tx = (orig, id, plan, paid, end, x = {}) => ({bundleId: APPLE_BUNDLE_ID, productId: "mileset_" + plan, originalTransactionId: orig, transactionId: id, purchaseDate: paid, expiresDate: end, price: plan === "yearly" ? 79990 : 12990, currency: "USD", environment: "Production", ...x});
const apple = async (type, t, subtype, signedDate = NOW) => { const r = await post("/api/billing/apple/notifications", {signedPayload: jws({notificationType: type, subtype, notificationUUID: "n" + ++N, signedDate, data: {signedTransactionInfo: jws(t)}})}); if (r.status !== 200) bad.push(type + " " + r.status + " " + JSON.stringify(r.j)); };
const stripe = async (type, object, x = {}) => { const raw = JSON.stringify({id: "evt_" + ++N, type, livemode: true, created: Math.floor(NOW / 1000), data: {object}, ...x}), ts = Math.floor(Date.now() / 1000);
  const r = await post("/api/billing/stripe/webhook", raw, {"Stripe-Signature": `t=${ts},v1=${crypto.createHmac("sha256", SECRET).update(ts + "." + raw).digest("hex")}`}); if (r.status !== 200) bad.push(type + " " + r.status + " " + JSON.stringify(r.j)); };
const s = ms => Math.floor(ms / 1000), inv = (id, cus, uid, cents, paid, end) => ({id, customer: cus, metadata: {user_id: uid}, amount_paid: cents, currency: "usd", created: s(paid), lines: {data: [{price: {id: "price_x"}, period: {end: s(end)}}]}});

try {
  let up = false; for (let i = 0; i < 40 && !up; i++){ try { up = (await fetch(API + "/api/health", {signal: AbortSignal.timeout(4000)})).ok; } catch(e){} if (!up) await sleep(1500); }
  const hs = async () => (await fetch(API + "/api/hq-state?box=" + BOX)).json();
  const id = {}, tok = {}, names = ["owner", "monthly", "yearly", "renewed", "refunded", "leaving", "ended", "converted", "trialing", "trialdone", "founder", "comped", "sandbox", "euro", "webmonth", "webyear", "webtest", "webgone", "deleted"];
  for (const n of names){ const r = await post("/api/signup", {email: n + "@rev.test", password: "Rev-test-1234!", name: n, agree: true}, {"CF-Connecting-IP": "10.0.0." + names.indexOf(n)}); if (!r.j || !r.j.user) throw new Error("sign-up " + n + " " + r.status + JSON.stringify(r.j)); id[n] = r.j.user.id; tok[n] = r.j.token; }
  sql(`INSERT INTO hq_box (box, d, cid, iv, ct, created) VALUES ('${BOX}', 'tel', 'c1', 'AAAAAAAAAAAAAAAA', 'Q2lwaGVydGV4dC1zdGFuZC1pbi0xMjM0NTY3OA', '${new Date().toISOString()}');
    INSERT OR IGNORE INTO not_members (user_id, why, created) VALUES ('${id.owner}', 'owner', '2026-12-01');
    UPDATE users SET created = '2027-02-01T12:00:00.000Z', plan = NULL, source = NULL WHERE id != '${id.founder}';
    UPDATE users SET created = '2026-12-01T12:00:00.000Z' WHERE id = '${id.founder}';
    UPDATE users SET plan = 'comp', source = 'comp' WHERE id = '${id.comped}';
    UPDATE users SET apple_orig_tx_id = 'o-' || name;`);
  const z = (await hs()).revenue;
  ok(z && z.any === false && z.mrr_cents === 0 && z.paying === 0 && z.trials.running === 0, "before anyone pays: any = false and every number is 0");

  // Apple
  await apple("SUBSCRIBED", tx("o-monthly", "t1", "monthly", at(0), at(30)));
  await apple("SUBSCRIBED", tx("o-yearly", "t2", "yearly", at(0), at(365)));
  await apple("SUBSCRIBED", tx("o-renewed", "t3", "monthly", at(-40), at(-10))); await apple("DID_RENEW", tx("o-renewed", "t4", "monthly", at(-10), at(20)));
  await apple("DID_RENEW", tx("o-renewed", "t4", "monthly", at(-10), at(20)));                                    // the same renewal told twice
  await apple("SUBSCRIBED", tx("o-refunded", "t5", "monthly", at(0), at(30))); await apple("REFUND", tx("o-refunded", "t5", "monthly", at(0), at(30), {revocationDate: NOW}));
  await apple("SUBSCRIBED", tx("o-leaving", "t6", "monthly", at(-40), at(-10))); await apple("DID_RENEW", tx("o-leaving", "t6b", "monthly", at(-10), at(20))); await apple("DID_CHANGE_RENEWAL_STATUS", tx("o-leaving", "t6b", "monthly", at(-10), at(20)), "AUTO_RENEW_DISABLED");
  await apple("SUBSCRIBED", tx("o-ended", "t7", "monthly", at(-80), at(-50))); await apple("EXPIRED", tx("o-ended", "t7", "monthly", at(-80), at(-50)), "VOLUNTARY", at(-50));
  await apple("SUBSCRIBED", tx("o-converted", "t8", "monthly", at(-7), at(0), {offerType: 1, price: 0})); await apple("DID_RENEW", tx("o-converted", "t9", "monthly", at(0), at(30)));
  await apple("SUBSCRIBED", tx("o-trialing", "t10", "monthly", at(-2), at(5), {offerType: 1, price: 0}));
  await apple("SUBSCRIBED", tx("o-trialdone", "t11", "monthly", at(-20), at(-13), {offerType: 1, price: 0})); await apple("EXPIRED", tx("o-trialdone", "t11", "monthly", at(-20), at(-13), {offerType: 1, price: 0}), "VOLUNTARY", at(-13));
  await apple("SUBSCRIBED", tx("o-comped", "t13", "monthly", at(0), at(30)));
  await apple("SUBSCRIBED", tx("o-sandbox", "t14", "monthly", at(0), at(30), {environment: "Sandbox"}));
  await apple("SUBSCRIBED", tx("o-euro", "t15", "monthly", at(0), at(30), {currency: "EUR", price: 13990}));
  await apple("SUBSCRIBED", tx("o-owner", "t16", "monthly", at(0), at(30)));
  await apple("SUBSCRIBED", tx("o-deleted", "t17", "monthly", at(0), at(30)));
  const v = await post("/api/billing/apple/verify", {signedTransaction: jws(tx("o-founder", "t12", "monthly", at(0), at(30)))}, {Authorization: "Bearer " + tok.founder});
  ok(v.status === 200 && v.j.entitlement.tier === "founding", "a Founding member who buys by mistake stays Founding: " + v.status);
  // Stripe
  await stripe("customer.subscription.created", {id: "sub_1", customer: "cus_m", metadata: {user_id: id.webmonth}, status: "trialing", trial_start: s(at(-7)), trial_end: s(at(0)), current_period_end: s(at(0))});
  await stripe("customer.subscription.updated", {id: "sub_1", customer: "cus_m", metadata: {user_id: id.webmonth}, status: "active", trial_start: s(at(-7)), trial_end: s(at(0)), current_period_end: s(at(30))});
  await stripe("invoice.paid", inv("in_1", "cus_m", id.webmonth, 1299, at(0), at(30))); await stripe("invoice.payment_succeeded", inv("in_1", "cus_m", id.webmonth, 1299, at(0), at(30)));
  await stripe("invoice.paid", inv("in_2", "cus_y", id.webyear, 7999, at(0), at(365)));
  await stripe("invoice.paid", inv("in_3", "cus_t", id.webtest, 1299, at(0), at(30)), {livemode: false});
  await stripe("invoice.paid", inv("in_4", "cus_g", id.webgone, 1299, at(-40), at(-10))); await stripe("invoice.paid", inv("in_5", "cus_g", id.webgone, 1299, at(-10), at(20)));
  await stripe("charge.refunded", {id: "ch_5", customer: "cus_g", invoice: "in_5", amount: 1299, amount_refunded: 1299, refunded: true, currency: "usd", created: s(at(-10))}); await stripe("customer.subscription.deleted", {id: "sub_g", customer: "cus_g", canceled_at: s(NOW)});
  const del = await fetch(API + "/api/account", {method: "DELETE", headers: {Authorization: "Bearer " + tok.deleted, Origin: "http://localhost:8000"}});
  ok(!bad.length, "every test webhook was accepted" + (bad.length ? ": " + bad.join(" | ") : ""));

  const J = await hs(), r = J.revenue; console.log(JSON.stringify(r));
  // paying: monthly, yearly, renewed, leaving, converted, euro (Apple 6) + webmonth, webyear (Stripe 2)
  ok(r.any === true && r.paying === 8 && r.paying_apple === 6 && r.paying_web === 2 && r.paying_yearly === 2, "8 paying members: 6 Apple, 2 web, 2 of them yearly");
  ok(r.mrr_cents === 7828 && r.mrr_apple_cents === 5863 && r.mrr_web_cents === 1965, "MRR $78.28: five $12.99 plans and two $79.99 yearly plans at $6.67 a month: " + r.mrr_cents);
  ok(r.mrr_apple_cents + r.mrr_web_cents === r.mrr_cents, "Apple and web add up to the total");
  ok(r.trials.running === 1 && r.trials.finished === 3 && r.trials.became_paid === 2, "trials: 1 running, 3 finished, 2 became paid (one Apple, one web)");
  ok(r.leaving === 1, "1 member turned renewal off and is still paid up");
  // New: monthly, yearly, refunded, converted, euro, webmonth, webyear (first payment this month)
  ok(r.new_month === 7, "7 new paying members this month: " + r.new_month);
  ok(r.cancelled_month === 3, "3 cancelled this month (a refund, renewal turned off, a web refund), not the one that ended 50 days ago: " + r.cancelled_month);
  const A = 1299, Y = 7999, inMo = d => monthOf(at(d)) === monthOf(NOW), t10 = inMo(-10) ? 1 : 0;
  const appleNet = 0.85 * (A + Y + A + A + t10 * 2 * A), appleGross = A + Y + A + A + A + t10 * 2 * A, fee = c => c - c * .029 - 30, webNet = fee(A) + fee(Y) + t10 * fee(A) - A, webGross = A + Y + t10 * A;
  ok(r.this_month.gross_cents === appleGross + webGross, "charged this month matches by hand: " + r.this_month.gross_cents + " vs " + (appleGross + webGross));
  ok(r.this_month.refunds_cents === 2 * A, "two refunds this month, the web one on the day it was refunded, not the day it was paid");
  ok(Math.abs(r.this_month.net_cents - (appleNet + webNet)) <= 1, "after fees this month matches by hand: " + r.this_month.net_cents + " vs " + Math.round(appleNet + webNet));
  ok(r.this_month.gross_cents - r.this_month.refunds_cents - r.this_month.fees_cents === r.this_month.net_cents && r.this_month.apple_net_cents + r.this_month.web_net_cents === r.this_month.net_cents, "charged, minus refunds, minus fees is what's left, and Apple plus web is the same number");
  ok(r.test_left_out === 2, "an Apple sandbox purchase and a Stripe test payment are left out: " + r.test_left_out);
  ok(r.founding_charged === 1, "the Founding member's mistaken purchase is flagged, not counted: " + r.founding_charged);
  ok(r.other_currency === 1, "the euro member is counted as paying but not in the dollars");
  ok(del.status === 200 && !sql(`SELECT 1 FROM subscription_status WHERE user_id = '${id.deleted}'`).length && sql("SELECT user_id FROM subscription_payments WHERE tx_id = 't17'")[0].user_id === null, "deleting an account clears its subscription record; the payment stays with no name on it");
  const text = JSON.stringify(r); ok(!Object.values(id).some(x => text.includes(x)) && !/@rev\.test/.test(text), "no member id or email in the numbers");
  ok(!J.not_connected.some(x => x.key === "mrr"), "MRR is off the not-connected list");
  // Dec 31: failed charges, the last 7 days, his bills and who to follow up with
  ok(r.failed_charges === 0 && Array.isArray(r.week) && r.week.length === 2 && r.week[0] > 0, "no failed charge yet, and the last 7 days sit beside the 7 before: " + JSON.stringify(r.week));
  await apple("DID_FAIL_TO_RENEW", tx("o-monthly", "t1", "monthly", at(0), at(30)), "GRACE_PERIOD"); await stripe("invoice.payment_failed", {id: "in_9", customer: "cus_m", metadata: {user_id: id.webmonth}, amount_due: 1299, currency: "usd", created: s(NOW)});
  await stripe("invoice.payment_failed", {id: "in_10", customer: "cus_t", metadata: {user_id: id.webtest}, amount_due: 1299, currency: "usd", created: s(NOW)}, {livemode: false});
  ok((await hs()).revenue.failed_charges === 2, "one failed Apple renewal and one failed card count as 2; a test card doesn't: " + (await hs()).revenue.failed_charges);
  const adm = async (method, t, body) => { const x = await fetch(API + "/api/admin/hq-money", {method, headers: {"Content-Type": "application/json", Origin: "http://localhost:8000", ...(t ? {Authorization: "Bearer " + t} : {})}, body: body && JSON.stringify(body)}); return {status: x.status, j: await x.json().catch(() => null)}; };
  ok((await adm("GET")).status === 401 && (await adm("GET", tok.monthly)).status === 403 && (await adm("POST", tok.monthly, {key: "codex", cents: 1, every: "month"})).status === 403, "only the owner can see who, or change a bill");
  const fu = await adm("GET", tok.owner); ok(fu.status === 200 && fu.j.follow.filter(x => x.why === "failed").map(x => x.name).sort().join() === "monthly,webmonth" && fu.j.follow.some(x => x.name === "leaving" && x.why === "cancelled"), "the owner sees who: " + JSON.stringify((fu.j.follow || []).map(x => x.name + ":" + x.why)));
  await apple("DID_RENEW", tx("o-monthly", "t1c", "monthly", at(0), at(30))); await stripe("invoice.paid", inv("in_9", "cus_m", id.webmonth, 1299, at(0), at(30)));
  ok((await hs()).revenue.failed_charges === 0 && !bad.length, "once both payments work, nothing is failing" + bad.join(" | "));
  const sv = await adm("POST", tok.owner, {key: "codex", cents: 2000, every: "month"}); ok(sv.status === 200 && (await hs()).bills.some(b => b.key === "codex" && b.cents === 2000) && (await adm("POST", tok.owner, {key: "codex", cents: -1, every: "month"})).status === 400, "a bill he types shows in HQ, and nonsense is refused");
} catch(e){ ok(false, "crashed: " + (e && e.stack || e)); }
finally { stop(); }
console.log(failed ? failed + " failed" : "all passed"); process.exit(failed ? 1 : 0);
