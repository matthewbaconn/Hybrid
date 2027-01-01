// The stores' own messages, sent to the address the stores have (Dec 31, 2026). App Store Connect and our setup notes name
// app.milesetapp.com, and that address answered every POST with 405 (it only served the app's pages), so no Apple notice ever
// arrived; the other payment tests call the API's own address and never saw it. This sends Apple's real format (a signed notice
// holding a signed purchase and a signed renewal, with Apple-shaped certificates) and a signed Stripe event to BOTH addresses.
// Real worker code, throwaway database, made-up people, no network.   node tests/store_hooks.mjs
import fs from "node:fs"; import path from "node:path"; import crypto from "node:crypto";
import {DatabaseSync} from "node:sqlite"; import {fileURLToPath} from "node:url";
import {chain, jws} from "./apple_chain_kit.mjs";
const {default: worker} = await import("../api/worker.js");
globalThis.fetch = async () => new Response("", {status: 503});   // nothing leaves this computer
let bad = 0; const t = (ok, m) => { console.log((ok ? "ok " : "::error::FAIL ") + m); if (!ok) bad++; };
const root = fileURLToPath(new URL("..", import.meta.url)), raw = new DatabaseSync(":memory:");
for (const f of fs.readdirSync(path.join(root, "api/migrations")).filter(x => x.endsWith(".sql")).sort()) raw.exec(fs.readFileSync(path.join(root, "api/migrations", f), "utf8"));
const st = (sql, p = []) => ({bind: (...a) => st(sql, a), first: async c => { const r = raw.prepare(sql).get(...p); return r ? c ? r[c] : r : null; }, all: async () => ({results: raw.prepare(sql).all(...p), success: true}),
  run: async () => { if (/^\s*(SELECT|WITH|PRAGMA)/i.test(sql)) return {results: raw.prepare(sql).all(...p)}; const i = raw.prepare(sql).run(...p); return {success: true, results: [], meta: {changes: Number(i.changes)}}; }});
const DB = {prepare: s => st(s), exec: async s => raw.exec(s), batch: async l => { const o = []; for (const s of l) o.push(await s.run()); return o; }};
const apple = chain(), SECRET = "whsec_made_up";
const env = {DB, OWNER_EMAIL: "owner@hook.test", MILESET_DOMAIN: "on", APP_URL: "https://app.milesetapp.com/", STRIPE_WEBHOOK_SECRET: SECRET, APPLE_TEST_ROOT_SHA256: apple.pin, APPLE_TEST_SHAPE: "1", PAYWALL_FROM: "2027-01-01T05:00:00.000Z"};
const send = async (url, body, headers = {}, method = "POST", e = env) => { const w = [], r = await worker.fetch(new Request(url, {method, headers: {"Content-Type": "application/json", ...headers}, ...(method === "GET" ? {} : {body})}), e, {waitUntil: p => w.push(Promise.resolve(p).catch(() => {}))});
  const x = await r.text(); await Promise.all(w); let j = {}; try { j = JSON.parse(x); } catch {} return {s: r.status, j, x}; };
const add = (id, orig) => raw.prepare("INSERT INTO users (id, email, name, pass_hash, salt, created, terms_at, plan, source, trial, apple_orig_tx_id) VALUES (?, ?, 'Alex', 'x', 'x', '2027-01-02', '2027-01-02', 'paid', 'apple', 1, ?)").run(id, id + "@hook.test", orig);
const APP = "https://app.milesetapp.com", API = "https://hybrid-api.hybridapp.workers.dev", AP = "/api/billing/apple/notifications", SP = "/api/billing/stripe/webhook";
let n = 0; const day = 864e5, now = Date.now();
// Apple's version 2 notice: signedPayload > {notificationType, subtype, notificationUUID, version, signedDate, data: {signedTransactionInfo, signedRenewalInfo}}
const notice = (type, subtype, orig, x = {}) => { const tx = {transactionId: orig, originalTransactionId: orig, webOrderLineItemId: "1" + orig, bundleId: "com.milesetapp.app", productId: "mileset_monthly", subscriptionGroupIdentifier: "22000001",
    purchaseDate: now, originalPurchaseDate: now, expiresDate: now + 7 * day, quantity: 1, type: "Auto-Renewable Subscription", inAppOwnershipType: "PURCHASED", signedDate: now, offerType: 1, offerDiscountType: "FREE_TRIAL", environment: "Sandbox", transactionReason: "PURCHASE", storefront: "USA", storefrontId: "143441", price: 0, currency: "USD", ...x};
  return JSON.stringify({signedPayload: jws(apple, {notificationType: type, subtype, notificationUUID: "00000000-0000-4000-8000-" + String(++n).padStart(12, "0"), version: "2.0", signedDate: now,
    data: {appAppleId: 1, bundleId: "com.milesetapp.app", bundleVersion: "14", environment: tx.environment, status: 1, signedTransactionInfo: jws(apple, tx), signedRenewalInfo: jws(apple, {originalTransactionId: orig, autoRenewProductId: "mileset_monthly", productId: "mileset_monthly", autoRenewStatus: 0, environment: tx.environment, signedDate: now})}})}); };
let k = 0; for (const [host, what] of [[API, "the API's own address"], [APP, "app.milesetapp.com"]]) for (const kind of ["Sandbox", "Production"]){
  const orig = "20000000" + ++k, id = "hook" + k; add(id, orig);
  const body = notice("DID_CHANGE_RENEWAL_STATUS", "AUTO_RENEW_DISABLED", orig, {environment: kind}), r = await send(host + AP, body, {"User-Agent": "AppStoreServerNotifications"});
  const row = raw.prepare("SELECT cancelled_at, test FROM subscription_status WHERE sub_id = ?").get("apple:" + orig);
  t(r.s === 200 && !!row && !!row.cancelled_at && row.test === (kind === "Sandbox" ? 1 : 0), what + ": a " + kind + " cancellation from Apple is saved (" + r.s + ", " + body.length + " characters)");
}
{ add("again", "3000000001"); const b = notice("DID_CHANGE_RENEWAL_STATUS", "AUTO_RENEW_DISABLED", "3000000001"), a = await send(APP + AP, b), c = await send(API + AP, b);
  t(a.s === 200 && !a.j.duplicate && c.s === 200 && c.j.duplicate === true, "the same Apple notice sent again, even to the other address, is handled once"); }
t((await send(APP + AP, JSON.stringify({signedPayload: "a.b.c"}))).s === 401, "app.milesetapp.com: a notice Apple didn't sign is refused");
const evt = (id, u) => JSON.stringify({id, type: "customer.subscription.created", livemode: true, created: Math.floor(now / 1000), data: {object: {id: "sub_" + u, customer: "cus_" + u, status: "trialing", trial_start: Math.floor(now / 1000), trial_end: Math.floor(now / 1000) + 604800, metadata: {user_id: u}, items: {data: [{current_period_end: Math.floor(now / 1000) + 604800}]}}}});
const sign = b => { const s = Math.floor(Date.now() / 1000); return {"Stripe-Signature": "t=" + s + ",v1=" + crypto.createHmac("sha256", SECRET).update(s + "." + b).digest("hex")}; }, on = {...env, PAYWALL_ENABLED: "1"};
for (const [host, what, u] of [[API, "the API's own address", "hook1"], [APP, "app.milesetapp.com", "hook2"]]){
  const b = evt("evt_" + u, u), r = await send(host + SP, b, sign(b), "POST", on);
  t(r.s === 200 && !!raw.prepare("SELECT trial_started FROM subscription_status WHERE sub_id = ?").get("stripe:cus_" + u), what + ": a website trial from Stripe is saved (" + r.s + ")");
  t((await send(host + SP, b, sign(b), "POST", on)).j.duplicate === true, what + ": the same Stripe event sent again is handled once");
  t((await send(host + SP, b, {"Stripe-Signature": "t=1,v1=00"}, "POST", on)).s === 401, what + ": a Stripe event with a wrong signature is refused");
}
// only these two addresses, only POST, only on the app's address: everything else stays as it was
for (const [m, u] of [["POST", APP + "/api/login"], ["POST", APP + "/"], ["DELETE", APP + "/api/account"], ["PUT", APP + AP], ["POST", APP + AP + "/x"], ["POST", "https://milesetapp.com" + AP]]) t((await send(u, "{}", {}, m)).s === 405, m + " " + u.slice(8) + " is still refused");
console.log(bad ? bad + " FAILED" : "ALL PASS"); process.exit(bad ? 1 : 0);
