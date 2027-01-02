// App Store messages in every order Apple can send them (Jan 1, 2027): a failed card inside Apple's grace period, monthly to
// yearly, a refund that Apple takes back, part refunds, and late, repeated or out-of-order messages. Real worker code, a
// throwaway database, made-up receipts, a clock the test moves. No network.
//   node tests/apple_notices.mjs
import fs from "node:fs"; import path from "node:path";
import {DatabaseSync} from "node:sqlite"; import {fileURLToPath} from "node:url";
const RealDate = Date; let shift = 0;
globalThis.Date = class extends RealDate { constructor(...a){ if (a.length) super(...a); else super(RealDate.now() + shift); } static now(){ return RealDate.now() + shift; } };
globalThis.fetch = async () => new Response("{}", {status: 503});
const {default: worker} = await import("../api/worker.js");
const {accessFrom, effectOf, refundCents} = await import("../api/apple_notice.mjs");
let bad = 0; const t = (ok, m) => { console.log((ok ? "ok   " : "FAIL ") + m); if (!ok) bad++; };
const root = fileURLToPath(new URL("..", import.meta.url)), raw = new DatabaseSync(":memory:"); let breakOn = null;
for (const f of fs.readdirSync(path.join(root, "api/migrations")).filter(x => x.endsWith(".sql")).sort()) raw.exec(fs.readFileSync(path.join(root, "api/migrations", f), "utf8"));
const st = (sql, p = []) => ({bind: (...a) => st(sql, a), first: async c => { const r = raw.prepare(sql).get(...p); return r ? c ? r[c] : r : null; }, all: async () => ({results: raw.prepare(sql).all(...p), success: true}),
  run: async () => { if (breakOn && breakOn.test(sql)) throw new Error("D1 is down"); if (/^\s*(SELECT|WITH|PRAGMA)/i.test(sql)) return {results: raw.prepare(sql).all(...p)}; const i = raw.prepare(sql).run(...p); return {success: true, results: [], meta: {changes: Number(i.changes)}}; }});
const env = {DB: {prepare: s => st(s), exec: async s => raw.exec(s), batch: async l => { const o = []; for (const s of l) o.push(await s.run()); return o; }}, OWNER_EMAIL: "owner@pay.test", PAYWALL_FROM: "2027-01-01T05:00:00Z", ALLOW_TEST_APPLE_JWS: "1", OUTBOX_URL: "http://127.0.0.1:1/none"};
async function api(method, p, tok, body, ip = "10.0.0.1"){
  const waits = [], r = await worker.fetch(new Request("https://hybrid-api.hybridapp.workers.dev" + p, {method, headers: {"Content-Type": "application/json", "CF-Connecting-IP": ip, ...(tok ? {Authorization: "Bearer " + tok} : {})}, body: body === undefined ? undefined : JSON.stringify(body)}), env, {waitUntil: x => waits.push(Promise.resolve(x).catch(() => {}))});
  const j = await r.json().catch(() => ({})); await Promise.all(waits); return {s: r.status, j};
}
const b64 = o => Buffer.from(JSON.stringify(o)).toString("base64url"), jws = o => b64({alg: "none"}) + "." + b64(o) + ".x", DAY = 864e5;
let clock = RealDate.parse("2027-02-01T12:00:00Z"), seq = 0; const go = d => { clock += d * DAY; shift = clock - RealDate.now(); }; go(0);
const join = async () => { const r = await api("POST", "/api/signup", null, {email: "a" + ++seq + "@pay.test", password: "Practice-run-77!", name: "Practice", agree: true}, "10.0.1." + seq); if (!r.j.token) throw new Error("sign-up " + JSON.stringify(r)); return {id: r.j.user.id, tok: r.j.token}; };
const tx = (sub, days, x = {}) => ({bundleId: "com.milesetapp.app", productId: "mileset_monthly", originalTransactionId: sub, transactionId: "tx" + ++seq, purchaseDate: Date.now(), expiresDate: Date.now() + days * DAY, signedDate: Date.now(), price: 12990, currency: "USD", environment: "Production", ...x});
const send = (m, x) => api("POST", "/api/billing/apple/verify", m.tok, {signedTransaction: jws({...x, signedDate: Date.now()})});
const msg = (type, x, subtype, {at = Date.now(), renewal, uuid = "n" + ++seq} = {}) => ({signedPayload: jws({notificationType: type, subtype, notificationUUID: uuid, signedDate: at, data: {signedTransactionInfo: jws(x), ...(renewal ? {signedRenewalInfo: jws({originalTransactionId: x.originalTransactionId, ...renewal})} : {})}})});
const deliver = m => api("POST", "/api/billing/apple/notifications", null, m), note = (...a) => deliver(msg(...a));
const ent = async m => (await api("GET", "/api/me", m.tok)).j.entitlement;
const money = m => raw.prepare("SELECT COALESCE(SUM(amount_cents), 0) n FROM subscription_payments WHERE user_id = ?").get(m.id).n;
const near = (a, ms) => Math.abs(Date.parse(a) - ms) < 2000, sub = s => raw.prepare("SELECT * FROM subscription_status WHERE sub_id = ?").get("apple:" + s);

{ const m = await join(), a = tx("G1", 30); await send(m, a); await note("SUBSCRIBED", a, "INITIAL_BUY"); go(30.1);
  t((await ent(m)).tier === "free", "a month that ran out with no word from Apple is not Pro");
  const graceEnds = a.expiresDate + 16 * DAY; await note("DID_FAIL_TO_RENEW", a, "GRACE_PERIOD", {renewal: {gracePeriodExpiresDate: graceEnds}});
  let e = await ent(m); t(e.tier === "paid" && near(e.expires_at, graceEnds), "the card failed: Pro stays until Apple's grace period ends");
  e = (await send(m, a)).j.entitlement; t(e.tier === "paid" && near(e.expires_at, graceEnds), "opening the iPhone app in the grace period doesn't take Pro away");
  t(money(m) === 1299 && !!sub("G1").failed_at, "nothing extra is counted, and HQ sees the failed charge");
  go(3); const b = tx("G1", 27); await note("DID_RENEW", b, "BILLING_RECOVERY"); e = await ent(m);
  t(e.tier === "paid" && near(e.expires_at, b.expiresDate) && money(m) === 2598 && !sub("G1").failed_at, "the card works again: paid once more, and the failed charge is cleared"); }

{ const m = await join(), a = tx("H1", 30); await send(m, a); go(30.1); await note("DID_FAIL_TO_RENEW", a, "GRACE_PERIOD", {renewal: {gracePeriodExpiresDate: a.expiresDate + 16 * DAY}});
  go(16); await note("GRACE_PERIOD_EXPIRED", a); t((await ent(m)).tier === "free", "the grace period ran out: Pro ends");
  t((await send(m, a)).j.entitlement.tier === "free", "and the iPhone can't bring it back with the old purchase"); await note("EXPIRED", a, "BILLING_RETRY");
  const n = tx("H1", 30); await note("SUBSCRIBED", n, "RESUBSCRIBE"); t((await ent(m)).tier === "paid" && sub("H1").cancelled_at === null, "subscribing again opens Pro again"); }

{ const m = await join(), a = tx("E1", 30); await send(m, a); await note("DID_FAIL_TO_RENEW", a, "GRACE_PERIOD", {renewal: {gracePeriodExpiresDate: Date.now() + 40 * DAY}}); await note("EXPIRED", a, "VOLUNTARY");
  t((await ent(m)).tier === "free", "Apple ending a subscription early in grace ends Pro");
  t((await deliver({signedPayload: jws({notificationType: "DID_FAIL_TO_RENEW", subtype: "GRACE_PERIOD", notificationUUID: "x1", signedDate: Date.now(), data: {signedTransactionInfo: jws(a), signedRenewalInfo: "forged"}})})).s === 401, "renewal details Apple didn't sign are refused"); }

{ const m = await join(), a = tx("U1", 30); await send(m, a); go(10); const y = tx("U1", 365, {productId: "mileset_yearly", price: 79990}); await note("DID_CHANGE_RENEWAL_PREF", y, "UPGRADE");
  let e = await ent(m); t(e.tier === "paid" && near(e.expires_at, y.expiresDate) && money(m) === 1299 + 7999, "monthly to yearly: the year of Pro and the payment count at once");
  await send(m, a); await note("EXPIRED", a); e = await ent(m); t(e.tier === "paid" && near(e.expires_at, y.expiresDate), "the old month running out doesn't touch the year");
  await note("DID_CHANGE_RENEWAL_PREF", y, "DOWNGRADE"); t(near((await ent(m)).expires_at, y.expiresDate) && money(m) === 9298, "choosing monthly for next year changes nothing now");
  await note("REFUND", {...y, revocationDate: Date.now()}); t((await ent(m)).tier === "free" && money(m) === 1299, "the year refunded: the month it replaced doesn't come back"); }

{ const m = await join(), a = tx("R1", 30); await send(m, a); go(2); const back = {...a, revocationDate: Date.now()}; const first = msg("REFUND", back); await deliver(first);
  t((await ent(m)).tier === "free" && money(m) === 0, "a refund ends Pro and brings the money to zero"); await deliver(first); t(money(m) === 0, "the same message twice counts once");
  go(1); await note("REFUND_REVERSED", a); let e = await ent(m); t(e.tier === "paid" && near(e.expires_at, a.expiresDate) && money(m) === 1299 && sub("R1").cancelled_at === null, "Apple took the refund back: Pro and the money return");
  t((await api("POST", "/api/billing/apple/verify", m.tok, {signedTransaction: jws({...back, signedDate: Date.now() - DAY})})).j.entitlement.tier === "paid", "an iPhone still holding the refunded copy from before can't take it away again");
  go(1); await note("REFUND", {...a, revocationDate: Date.now()}); t(money(m) === 0 && (await ent(m)).tier === "free", "refunded a second time counts again");
  go(40); await note("REFUND_REVERSED", a); t((await ent(m)).tier === "free" && money(m) === 1299, "a refund taken back after the month is over returns the money, not Pro"); }

{ const m = await join(), a = tx("P1", 30); await send(m, a); go(18); await note("REFUND", {...a, revocationDate: Date.now(), revocationType: "REFUND_PRORATED", revocationPercentage: 40000});
  t(money(m) === 1299 - 520 && (await ent(m)).tier === "free", "a part refund counts only the part that went back (" + money(m) + ")"); }

{ const m = await join(), a = tx("L1", 30); await send(m, a); const oldEnd = a.expiresDate; go(30); const b = tx("L1", 30); await note("DID_RENEW", b);
  await note("EXPIRED", a, "VOLUNTARY", {at: oldEnd - 1000}); t((await ent(m)).tier === "paid", "a late 'expired' for last month can't end this month");
  await note("REFUND", {...a, revocationDate: Date.now()}); t((await ent(m)).tier === "paid" && money(m) === 1299 && sub("L1").cancelled_at === null, "a refund of last month returns that money and keeps this month");
  await note("DID_CHANGE_RENEWAL_STATUS", b, "AUTO_RENEW_ENABLED"); await note("DID_CHANGE_RENEWAL_STATUS", b, "AUTO_RENEW_DISABLED", {at: Date.now() - DAY}); t(sub("L1").cancelled_at === null, "a late 'renewal off' can't undo a newer 'renewal on'"); }

{ const m = await join(), a = tx("O1", 30), b = {...tx("O1", 60), purchaseDate: Date.now() + 30 * DAY}; await send(m, a); go(31); await note("DID_RENEW", b); await note("SUBSCRIBED", a, "INITIAL_BUY", {at: a.purchaseDate});
  t(near((await ent(m)).expires_at, b.expiresDate) && money(m) === 2598, "the first purchase arriving after the renewal doesn't shorten Pro");
  await note("REFUND", {...b, revocationDate: Date.now()}); await note("DID_RENEW", b, undefined, {at: b.purchaseDate}); t((await ent(m)).tier === "free" && money(m) === 1299, "a late renewal message for a refunded month doesn't give it back"); }

{ const m = await join(), a = tx("N1", 30); await note("SUBSCRIBED", a, "INITIAL_BUY"); await note("REFUND", {...a, revocationDate: Date.now()}, undefined, {at: Date.now() + 5}); go(0.01);
  t((await send(m, {...a})).j.entitlement.tier === "free", "refunded before the phone first spoke up: still no Pro"); }

{ const m = await join(), a = tx("D1", 30); await send(m, a); go(5); const off = msg("DID_CHANGE_RENEWAL_STATUS", a, "AUTO_RENEW_DISABLED");
  for (const q of [/INTO subscription_status/, /INTO apple_notices/]){ breakOn = q; t((await deliver(off)).s >= 500, "a message we couldn't keep is answered with an error, so Apple sends it again"); } breakOn = null;
  t((await deliver(off)).s === 200 && !!sub("D1").cancelled_at, "and the second try works"); t((await deliver(off)).j.duplicate === true, "a third copy is ignored"); }

{ const m = await join(), a = tx("C1", 30); await send(m, a); for (const k of ["PRICE_INCREASE", "CONSUMPTION_REQUEST", "REFUND_DECLINED", "SOMETHING_NEW"]) await note(k, a); t((await ent(m)).tier === "paid" && money(m) === 1299, "messages that change nothing change nothing, new kinds too");
  await note("RENEWAL_EXTENDED", {...a, expiresDate: a.expiresDate + 5 * DAY}); t(near((await ent(m)).expires_at, a.expiresDate + 5 * DAY), "extra days from Apple count"); }

const seen = raw.prepare("SELECT DISTINCT detail FROM events WHERE kind = 'apple_webhook'").all().map(r => r.detail);
t(seen.includes("REFUND_REVERSED") && seen.includes("DID_FAIL_TO_RENEW GRACE_PERIOD") && seen.filter(d => d === "[removed]").length <= 1, "the event log names each message (" + seen.join(" ") + ")");
t(!Object.keys(raw.prepare("SELECT * FROM apple_notices LIMIT 1").get()).some(k => /user|email|name/.test(k)), "the list of messages holds no member");
t(accessFrom([]).open === false && effectOf("DID_FAIL_TO_RENEW", "") === null && refundCents({revocationPercentage: 100000}, 1299) === 1299 && refundCents({}, 1299) === 1299, "no messages, a failed card without grace, and a full refund");
console.log(bad ? bad + " FAILED" : "ALL PASS"); process.exit(bad ? 1 : 0);
