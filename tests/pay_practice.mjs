// Payment practice run (Dec 23, 2026; Boss: "Yes, test payments"). The whole life of a subscription with no real money: the Jan 1
// switch, free trial, first payment, renewal, cancel, refund, a failed card and account deletion, on the website (a stand-in Stripe
// that keeps its own customers and sends signed events in both shapes Stripe uses: "old" and since its March 2025 version, "new") and
// on iPhone (made-up App Store receipts). Founding members are walked through every step too. Real worker code, throwaway database,
// a clock the test moves. No network.
//   node tests/pay_practice.mjs
import fs from "node:fs"; import path from "node:path"; import crypto from "node:crypto";
import {DatabaseSync} from "node:sqlite"; import {fileURLToPath} from "node:url";
const RealDate = Date; let shift = 0;
globalThis.Date = class extends RealDate { constructor(...a){ if (a.length) super(...a); else super(RealDate.now() + shift); } static now(){ return RealDate.now() + shift; } };
const setClock = iso => { shift = RealDate.parse(iso) - RealDate.now(); };
const {default: worker} = await import("../api/worker.js");
const {revenueBlock} = await import("../api/revenue.mjs");
let bad = 0; const t = (ok, m) => { console.log((ok ? "ok   " : "FAIL ") + m); if (!ok) bad++; };
const root = fileURLToPath(new URL("..", import.meta.url)), raw = new DatabaseSync(":memory:");
for (const f of fs.readdirSync(path.join(root, "api/migrations")).filter(x => x.endsWith(".sql")).sort()) raw.exec(fs.readFileSync(path.join(root, "api/migrations", f), "utf8"));
const st = (sql, p = []) => ({bind: (...a) => st(sql, a), first: async c => { const r = raw.prepare(sql).get(...p); return r ? c ? r[c] : r : null; }, all: async () => ({results: raw.prepare(sql).all(...p), success: true}),
  run: async () => { if (/^\s*(SELECT|WITH|PRAGMA)/i.test(sql)) return {results: raw.prepare(sql).all(...p)}; const i = raw.prepare(sql).run(...p); return {success: true, results: [], meta: {changes: Number(i.changes)}}; }});
const DB = {prepare: s => st(s), exec: async s => raw.exec(s), batch: async l => { const o = []; for (const s of l) o.push(await s.run()); return o; }};
const toml = fs.readFileSync(path.join(root, "api/wrangler.toml"), "utf8"), FROM = toml.match(/^PAYWALL_FROM = "([^"]+)"/m)[1];
const SECRET = "whsec_practice";
const env = {DB, OWNER_EMAIL: "owner@pay.test", PAYWALL_FROM: FROM, STRIPE_SECRET_KEY: "sk_test_practice", STRIPE_WEBHOOK_SECRET: SECRET, STRIPE_PRICE_MONTHLY: "price_m", STRIPE_PRICE_YEARLY: "price_y",
  STRIPE_API_BASE: "https://stand-in.stripe.test", ALLOW_TEST_APPLE_JWS: "1", OUTBOX_URL: "http://127.0.0.1:1/none"};
async function api(method, p, tok, body, headers = {}){
  const waits = [], r = await worker.fetch(new Request("https://hybrid-api.hybridapp.workers.dev" + p, {method, headers: {Origin: "https://app.milesetapp.com", "Content-Type": "application/json", ...(tok ? {Authorization: "Bearer " + tok} : {}), ...headers},
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body)}), env, {waitUntil: x => waits.push(Promise.resolve(x).catch(() => {}))});
  const j = await r.json().catch(() => ({})); await Promise.all(waits); return {s: r.status, j};
}
/* ---------- the stand-in Stripe ---------- */
const AMT = {price_m: 1299, price_y: 7999}, DAY = 86400, sec = () => Math.floor(Date.now() / 1000);
let S = {subs: [], sessions: [], deleted: [], down: false}, seq = 0, shape = "new"; const nid = p => p + "_" + (++seq);
globalThis.fetch = async (url, init = {}) => {
  const u = new URL(String(url)); if (u.host !== "stand-in.stripe.test") return new Response("{}", {status: 503});
  const J = (o, status = 200) => new Response(JSON.stringify(o), {status}), f = new URLSearchParams(init.body || u.search), m = init.method || "GET";
  if (init.headers.Authorization !== "Bearer sk_test_practice") return J({error: {message: "bad key"}}, 401);
  if (S.down) return J({error: {message: "Stripe is down"}}, 500);
  if (m === "POST" && u.pathname === "/v1/checkout/sessions"){ const s = Object.fromEntries(f); S.sessions.push(s); return J({id: nid("cs_test"), url: "https://checkout.stripe.test/" + S.sessions.length}); }
  if (m === "POST" && u.pathname === "/v1/billing_portal/sessions") return J({url: "https://portal.stripe.test/" + f.get("customer")});
  if (m === "GET" && u.pathname === "/v1/subscriptions") return J({data: S.subs.filter(s => s.customer === f.get("customer") && (f.get("status") === "all" || s.status !== "canceled")).map(subObj)});
  const c = u.pathname.match(/^\/v1\/customers\/(\w+)$/);
  if (m === "DELETE" && c){ const l = S.subs.filter(s => s.customer === c[1]); if (!l.length) return J({error: {code: "resource_missing", message: "No such customer"}}, 404); l.forEach(s => { s.status = "canceled"; }); S.deleted.push(c[1]); return J({id: c[1], deleted: true}); }
  return J({error: {message: "not in the stand-in: " + m + " " + u.pathname}}, 404);
};
function subObj(s){
  const o = {id: s.id, object: "subscription", customer: s.customer, status: s.status, metadata: s.metadata, trial_start: s.trial_start, trial_end: s.trial_end, cancel_at_period_end: !!s.off, cancel_at: s.off ? s.end : null, canceled_at: s.canceled_at || null,
    items: {data: [{price: {id: s.price}}]}};
  if (shape === "new") o.items.data[0].current_period_end = s.end; else o.current_period_end = s.end; return o;
}
function invObj(s, amount, id){
  const line = {period: {start: sec(), end: s.end}}; const o = {id, object: "invoice", customer: s.customer, amount_paid: amount, currency: "usd", created: sec(), lines: {data: [line]}};
  if (shape === "new"){ line.pricing = {price_details: {price: s.price}}; o.parent = {type: "subscription_details", subscription_details: {subscription: s.id, metadata: s.metadata}}; }
  else { line.price = {id: s.price}; o.subscription = s.id; o.subscription_details = {metadata: s.metadata}; } return o;
}
async function hook(type, object){
  const body = JSON.stringify({id: nid("evt"), type, created: sec(), livemode: false, data: {object}}), ts = sec(), v1 = crypto.createHmac("sha256", SECRET).update(ts + "." + body).digest("hex");
  const r = await api("POST", "/api/billing/stripe/webhook", null, body, {"Stripe-Signature": `t=${ts},v1=${v1}`}); if (r.s !== 200) t(false, "Stripe event " + type + " answered " + r.s); return r;
}
/* the member finishes Stripe's page: what Stripe then does and sends */
async function finishCheckout(order = 0){
  const c = S.sessions.at(-1), days = +c["subscription_data[trial_period_days]"] || 0, end = +c["subscription_data[trial_end]"] || (days ? sec() + days * DAY : 0);
  const s = {id: nid("sub"), customer: c.customer || nid("cus"), price: c["line_items[0][price]"], status: end ? "trialing" : "active", metadata: {user_id: c["subscription_data[metadata][user_id]"]}, trial_start: end ? sec() : null, trial_end: end || null, end: end || sec() + 30 * DAY};
  S.subs.push(s); const ev = [["checkout.session.completed", {id: "cs", client_reference_id: c.client_reference_id, customer: s.customer}], ["customer.subscription.created", subObj(s)], ["invoice.paid", invObj(s, end ? 0 : AMT[s.price], nid("in"))]];
  for (const e of order ? ev.reverse() : ev) await hook(...e); return s;
}
async function charge(s){ s.status = "active"; s.end = sec() + (s.price === "price_y" ? 365 : 30) * DAY; const inv = invObj(s, AMT[s.price], nid("in")); s.ch = {id: nid("ch"), customer: s.customer, payment_intent: nid("pi"), amount: AMT[s.price], amount_refunded: 0, currency: "usd", created: sec(), ...(shape === "old" ? {invoice: inv.id} : {})};
  await hook("customer.subscription.updated", subObj(s)); await hook("invoice.paid", inv); await hook("invoice.payment_succeeded", inv); }
async function refund(s, cents){ const ch = s.ch; ch.amount_refunded += cents; ch.refunded = ch.amount_refunded >= ch.amount; const re = {id: nid("re"), object: "refund", charge: ch.id, payment_intent: ch.payment_intent, amount: cents, currency: "usd", status: "succeeded", created: sec(), metadata: {}};
  for (const e of [["refund.created", {...re}], ["charge.refunded", {...ch}], ["refund.updated", {...re}], ["charge.refund.updated", {...re}]]) await hook(...e); }
const me = async m => (await api("GET", "/api/me", m.tok)).j, ent = async m => (await me(m)).entitlement;
const ledger = m => raw.prepare("SELECT amount_cents, net_cents, product_id FROM subscription_payments WHERE user_id = ? ORDER BY rowid").all(m.id), money = m => ledger(m).reduce((a, r) => a + r.amount_cents, 0);
let who = 0; async function join(name, extra = {}){ const email = name + (++who) + "@pay.test", r = await api("POST", "/api/signup", null, {email, password: "Practice-run-1!", name, agree: true, ...extra}, {"CF-Connecting-IP": "10.0.0." + who}); if (r.s !== 200) throw new Error("sign-up " + r.s + " " + JSON.stringify(r.j)); return {id: r.j.user.id, tok: r.j.token, email}; }
const buy = (m, plan = "monthly") => api("POST", "/api/billing/stripe/checkout", m.tok, {plan});
const near = (iso, unix) => iso && Math.abs(Date.parse(iso) / 1000 - unix) < 5;

/* ---------- 1. the Jan 1 switch and founding members ---------- */
setClock("2026-12-30T15:00:00Z"); await join("owner"); raw.prepare("UPDATE users SET email = 'owner@pay.test' WHERE email LIKE 'owner%'").run(); await api("GET", "/api/founding");
const f1 = await join("founder"); setClock(RealDate.parse(FROM) - 60e3 > 0 ? new RealDate(RealDate.parse(FROM) - 60e3).toISOString() : FROM); const f2 = await join("lastminute");
t((await me(f1)).limits.limited === false && (await buy(f1)).s === 404, "before Jan 1: nothing is limited and nothing can be bought");
setClock(new RealDate(RealDate.parse(FROM) + 60e3).toISOString()); const n0 = await join("newyear"), e0 = await me(n0);
t(e0.entitlement.tier === "free" && e0.limits.limited === true && e0.entitlement.paywall === true, "one minute into Jan 1: a new sign-up works and is on the free plan");
for (const [f, what] of [[f1, "a founding member"], [f2, "someone who joined one minute before midnight"]]){
  const x = await me(f); t(x.entitlement.tier === "founding" && x.entitlement.expires_at === null && x.limits.limited === false, what + " keeps everything with no end date");
  const n = S.sessions.length; t((await buy(f)).s === 400 && (await buy(f, "yearly")).s === 400 && S.sessions.length === n, what + " can't reach a payment page");
}
setClock("2028-06-01T12:00:00Z"); const fl = await api("POST", "/api/login", null, {email: f1.email, password: "Practice-run-1!"}); t(fl.s === 200 && (await ent({tok: fl.j.token})).tier === "founding", "a founding member is still free in 2028");

/* ---------- 2. website, in both event shapes ---------- */
for (shape of ["new", "old"]){
  const L = "web, " + shape + " Stripe events: "; let clock = RealDate.parse("2027-01-05T12:00:00Z"); const go = d => { clock += d * 864e5; setClock(new RealDate(clock).toISOString()); }; go(0);
  for (const order of [0, 1]){
    const m = await join("trial"); const c = await buy(m); t(c.s === 200 && S.sessions.at(-1)["subscription_data[trial_period_days]"] === "7" && S.sessions.at(-1)["line_items[0][price]"] === "price_m", L + "checkout opens with a 7-day trial");
    const s = await finishCheckout(order), e = await ent(m);
    t(e.tier === "paid" && e.trial === true && near(e.expires_at, s.trial_end) && money(m) === 0, L + "trial opens Pro, shows as a trial with its end date, costs $0" + (order ? " (events in the other order)" : ""));
    if (order) continue;
    const n = S.sessions.length, again = await buy(m, "yearly"); t(S.sessions.length === n && /portal/.test(again.j.url || ""), L + "tapping Upgrade again opens the plan they have, never a second subscription");
    s.off = true; s.canceled_at = sec(); await hook("customer.subscription.updated", subObj(s)); t((await ent(m)).active === true, L + "cancel during the trial keeps Pro until the trial ends");
    go(7.1); s.status = "canceled"; await hook("customer.subscription.deleted", subObj(s)); const z = await me(m); t(z.entitlement.tier === "free" && z.limits.limited && money(m) === 0, L + "canceled trial ends on the free plan with nothing charged"); go(-7.1);
  }
  const p = await join("payer"); await buy(p); const s = await finishCheckout(); go(7); await charge(s); let e = await ent(p);
  t(e.tier === "paid" && e.trial === false && near(e.expires_at, s.end) && money(p) === 1299 && ledger(p).length === 1 && ledger(p)[0].product_id === "price_m", L + "the first $12.99 is recorded once and Pro runs to the next date");
  go(30); await charge(s); t(money(p) === 2598 && near((await ent(p)).expires_at, s.end), L + "the renewal is recorded and moves the date");
  await refund(s, 500); e = await ent(p); t(e.tier === "paid" && money(p) === 2098, L + "a $5 refund is counted once and keeps Pro (money left " + money(p) + ", " + e.tier + ")");
  await refund(s, 799); e = await ent(p); t(e.tier === "free" && money(p) === 1299, L + "refunding the rest counts once and ends Pro (money left " + money(p) + ", " + e.tier + ")");
  const y = await join("yearly"); await buy(y, "yearly"); const sy = await finishCheckout(); go(7); await charge(sy); t(money(y) === 7999 && near((await ent(y)).expires_at, sy.end), L + "yearly: $79.99 and a year of Pro");
  await refund(sy, 7999); t((await ent(y)).tier === "free" && money(y) === 0 && ledger(y).reduce((a, r) => a + r.net_cents, 0) === 0, L + "a full refund ends Pro and brings the money to zero (" + money(y) + ")");
  const d = await join("declined"); await buy(d); const sd = await finishCheckout(); go(7); sd.status = "past_due"; await hook("customer.subscription.updated", subObj(sd));
  { const n = S.sessions.length, r = await buy(d); t(money(d) === 0 && S.sessions.length === n && /portal/.test(r.j.url || ""), L + "a declined card charges nothing, and Upgrade leads to fixing the card, not a second subscription"); }
  await charge(sd); t((await ent(d)).tier === "paid" && money(d) === 1299, L + "once the card works, Pro is back");
  const g = await join("leaver"); await buy(g); const sg = await finishCheckout(); S.down = true; const del0 = await api("DELETE", "/api/account", g.tok); S.down = false;
  t(del0.s >= 500 && !!raw.prepare("SELECT 1 FROM users WHERE id = ?").get(g.id) && !!(await ent(g)), L + "if Stripe can't be reached, the account isn't deleted with a subscription still running");
  const del = await api("DELETE", "/api/account", g.tok); t(del.s === 200 && sg.status === "canceled", L + "deleting the account stops the subscription (" + sg.status + ")");
  for (const [until, what] of [["2027-01-02T04:59:59.999Z", "ended"], ["2030-01-01T04:59:59.999Z", "still running"], [null, "for life"]]){   // Dec 24: free access given by hand, then a payment
    const c = await join("gift"), over = what === "ended"; setClock("2027-01-01T12:00:00Z"); raw.prepare("UPDATE users SET plan = 'comp', source = 'comp', expires_at = ? WHERE id = ?").run(until, c.id); go(0);
    if (!over){ t((await buy(c)).s === 400, L + "free access " + what + ": no payment page opens"); await hook("customer.subscription.updated", {id: "sub_g", customer: nid("cus"), status: "canceled", metadata: {user_id: c.id}}); t((await ent(c)).tier === "comp", L + "free access " + what + ": no Stripe event can take it away"); continue; }
    t((await ent(c)).tier === "free" && (await buy(c)).s === 200, L + "free access ended: they are on the free plan and can subscribe"); const sc = await finishCheckout(); let e = await ent(c); t(e.tier === "paid" && e.trial === true, L + "free access ended, then the trial starts: Pro is on (" + e.tier + ")");
    go(7); await charge(sc); e = await ent(c); t(e.tier === "paid" && near(e.expires_at, sc.end), L + "and stays on after the first payment"); sc.status = "canceled"; await hook("customer.subscription.deleted", subObj(sc)); t((await ent(c)).tier === "free", L + "and ends with the subscription, not before"); go(-7);
  }
  const fo = {id: f1.id, tok: fl.j.token}; setClock("2027-03-01T12:00:00Z");
  await hook("customer.subscription.deleted", {id: "sub_x", customer: "cus_f", status: "canceled", metadata: {user_id: f1.id}}); t((await ent(fo)).tier === "founding", L + "no Stripe event can take free for life away");
}

/* ---------- 3. iPhone: receipts and Apple's notices ---------- */
{ const b64 = o => Buffer.from(JSON.stringify(o)).toString("base64url"), jws = o => b64({alg: "none"}) + "." + b64(o) + ".x"; let clock = RealDate.parse("2027-01-05T12:00:00Z"); const go = d => { clock += d * 864e5; setClock(new RealDate(clock).toISOString()); }; go(0);
  const tx = (o, days, x = {}) => ({bundleId: "com.milesetapp.app", productId: "mileset_monthly", originalTransactionId: o, transactionId: nid("tx"), purchaseDate: Date.now(), expiresDate: Date.now() + days * 864e5, price: 12990, currency: "USD", environment: "Sandbox", ...x});
  const send = (m, x) => api("POST", "/api/billing/apple/verify", m.tok, {signedTransaction: jws(x)});
  const note = (type, x, subtype) => api("POST", "/api/billing/apple/notifications", null, {signedPayload: jws({notificationType: type, subtype, notificationUUID: nid("n"), signedDate: Date.now(), data: {signedTransactionInfo: jws(x)}})});
  const m = await join("iphone"), t0 = tx("A1", 7, {offerType: 1, price: 0}), r = await send(m, t0); t(r.s === 200 && r.j.entitlement.tier === "paid" && r.j.entitlement.trial && money(m) === 0, "iPhone: the trial opens Pro and costs $0");
  await note("SUBSCRIBED", t0, "INITIAL_BUY"); await note("DID_CHANGE_RENEWAL_STATUS", t0, "AUTO_RENEW_DISABLED"); t((await ent(m)).active, "iPhone: cancel during the trial keeps Pro until it ends");
  go(7.1); t((await ent(m)).tier === "free", "iPhone: a canceled trial ends by itself, even if Apple's notice never comes"); await note("EXPIRED", t0, "VOLUNTARY"); t((await ent(m)).tier === "free" && money(m) === 0, "iPhone: nothing was charged");
  const p = await join("iphonepayer"), a = tx("B1", 7, {offerType: 1, price: 0}); await send(p, a); go(7.01); const b1 = tx("B1", 30); await note("DID_RENEW", b1); await send(p, b1);
  t((await ent(p)).trial === false && money(p) === 1299, "iPhone: the first $12.99 is counted once, from the app and from Apple"); t((await send(await join("other"), b1)).s === 409, "iPhone: one purchase can't open a second account");
  await note("REFUND", {...b1, revocationDate: Date.now()}); t((await ent(p)).tier === "free" && money(p) === 0, "iPhone: a refund ends Pro and brings the money to zero");
  t((await send(p, {...b1, revocationDate: Date.now()})).j.entitlement.tier === "free", "iPhone: Restore can't bring a refunded purchase back");
  for (const [until, tier] of [["2027-01-02T04:59:59.999Z", "paid"], ["2030-01-01T04:59:59.999Z", "comp"]]){ const c = await join("phonegift"), g = tx("G" + tier, 30); raw.prepare("UPDATE users SET plan = 'comp', source = 'comp', expires_at = ? WHERE id = ?").run(until, c.id);
    t((await send(c, g)).j.entitlement.tier === tier, "iPhone: a purchase " + (tier === "paid" ? "after free access ended turns Pro on" : "while free access runs leaves it alone"));
    if (tier === "paid"){ raw.prepare("UPDATE users SET plan = 'comp', source = 'comp', expires_at = ? WHERE id = ?").run(until, c.id); await note("DID_RENEW", tx("G" + tier, 60)); t((await ent(c)).tier === "paid", "iPhone: Apple's own notice turns it on too"); } }
  setClock("2027-03-01T12:00:00Z"); const fo = {id: f1.id, tok: fl.j.token}; await send(fo, tx("F1", 30)); await note("EXPIRED", tx("F1", -1)); await note("REFUND", tx("F1", 30)); t((await ent(fo)).tier === "founding", "iPhone: no purchase, refund or notice can take free for life away"); }
t(raw.prepare("SELECT COUNT(*) n FROM subscription_payments WHERE test = 0").get().n === 0, "every practice payment is marked as a test, so HQ leaves it out of revenue");
console.log(bad ? bad + " FAILED" : "ALL PASS"); process.exit(bad ? 1 : 0);
