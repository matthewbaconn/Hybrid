// Does everyone who pays have Pro? (Dec 24, 2026; Boss: "Yes, build the check".) Made-up members, a stand-in Stripe that answers only
// reads, a stand-in Apple push service, the real worker and its real 15-minute job, a throwaway database and a clock the test moves.
// No network, no real money.   node tests/paid_check.mjs
import fs from "node:fs"; import path from "node:path"; import crypto from "node:crypto";
import {DatabaseSync} from "node:sqlite"; import {fileURLToPath} from "node:url";
const RealDate = Date; let shift = 0;
globalThis.Date = class extends RealDate { constructor(...a){ if (a.length) super(...a); else super(RealDate.now() + shift); } static now(){ return RealDate.now() + shift; } };
let clock = RealDate.parse("2026-12-30T15:00:00Z"); const setClock = t => { clock = typeof t === "string" ? RealDate.parse(t) : t; shift = clock - RealDate.now(); }, go = min => setClock(clock + min * 60e3); setClock(clock);
const {default: worker} = await import("../api/worker.js"); const {safeDetail} = await import("../api/events_safe.mjs");
let bad = 0; const t = (ok, m) => { console.log((ok ? "ok   " : "FAIL ") + m); if (!ok) bad++; };
const root = fileURLToPath(new URL("..", import.meta.url)), raw = new DatabaseSync(":memory:"), writes = [];
for (const f of fs.readdirSync(path.join(root, "api/migrations")).filter(x => x.endsWith(".sql")).sort()) raw.exec(fs.readFileSync(path.join(root, "api/migrations", f), "utf8"));
const st = (sql, p = []) => ({bind: (...a) => st(sql, a), first: async c => { const r = raw.prepare(sql).get(...p); return r ? c ? r[c] : r : null; }, all: async () => ({results: raw.prepare(sql).all(...p), success: true}),
  run: async () => { if (/^\s*(SELECT|WITH|PRAGMA)/i.test(sql)) return {results: raw.prepare(sql).all(...p)}; const i = raw.prepare(sql).run(...p); return {success: true, results: [], meta: {changes: Number(i.changes)}}; }});
const DB = {prepare: s => st(s), exec: async s => raw.exec(s), batch: async l => { const o = []; for (const s of l) o.push(await s.run()); return o; }};
const toml = fs.readFileSync(path.join(root, "api/wrangler.toml"), "utf8"), FROM = toml.match(/^PAYWALL_FROM = "([^"]+)"/m)[1], SECRET = "whsec_practice";
const env = {DB, OWNER_EMAIL: "owner@pay.test", PAYWALL_FROM: FROM, STRIPE_SECRET_KEY: "sk_practice", STRIPE_WEBHOOK_SECRET: SECRET, STRIPE_PRICE_MONTHLY: "price_m", STRIPE_PRICE_YEARLY: "price_y", STRIPE_API_BASE: "https://stand-in.stripe.test", ALLOW_TEST_APPLE_JWS: "1",
  APNS_HOST: "https://apns.test", APNS_KEY_ID: "TESTKEY123", APNS_KEY: crypto.generateKeyPairSync("ec", {namedCurve: "P-256"}).privateKey.export({type: "pkcs8", format: "pem"}).toString()};
const sec = () => Math.floor(Date.now() / 1000); let seq = 0; const nid = p => p + "_" + (++seq);
const S = {subs: [], refunds: [], down: 0, refundsDown: false, page: 100, calls: []}, phone = []; let phoneOn = true;
globalThis.fetch = async (url, init = {}) => {
  const u = new URL(String(url)), J = (o, status = 200) => new Response(JSON.stringify(o), {status});
  if (u.host === "apns.test"){ if (!phoneOn) return J({reason: "InternalServerError"}, 500); const b = JSON.parse(init.body); phone.push({title: b.aps.alert.title, body: b.aps.alert.body, url: b.url}); return new Response("", {status: 200}); }
  if (u.host !== "stand-in.stripe.test") return new Response("{}", {status: 503});
  S.calls.push((init.method || "GET") + " " + u.pathname);
  if (S.down) return J({error: {message: "no"}}, S.down);
  const list = L => { const a = u.searchParams.get("starting_after"), i = a ? L.findIndex(x => x.id === a) + 1 : 0; return J({data: L.slice(i, i + S.page), has_more: i + S.page < L.length}); };
  if (init.method === "GET" && u.pathname === "/v1/subscriptions") return u.searchParams.get("expand[]") === "data.latest_invoice" ? list(S.subs.filter(s => s.status !== "canceled")) : J({}, 400);
  if (init.method === "GET" && u.pathname === "/v1/refunds") return S.refundsDown ? J({error: {message: "no"}}, 403) : u.searchParams.get("expand[]") === "data.charge" ? list(S.refunds) : J({}, 400);
  return J({error: {message: "not allowed here"}}, 404);
};
async function api(method, p, tok, body, headers = {}){
  const waits = [], r = await worker.fetch(new Request("https://hybrid-api.hybridapp.workers.dev" + p, {method, headers: {Origin: "https://app.milesetapp.com", "Content-Type": "application/json", ...(tok ? {Authorization: "Bearer " + tok} : {}), ...headers}, body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body)}), env, {waitUntil: x => waits.push(Promise.resolve(x).catch(() => {}))});
  const j = await r.json().catch(() => ({})); await Promise.all(waits); return {s: r.status, j};
}
/* the real 15-minute job; returns the payment alerts it sent */
const users = () => JSON.stringify(raw.prepare("SELECT id, plan, source, expires_at, trial, stripe_customer_id, apple_orig_tx_id FROM users ORDER BY id").all());
let touched = 0;
async function run(){ const n = phone.length, before = users(), waits = []; await worker.scheduled({}, env, {waitUntil: x => waits.push(x)}); await Promise.all(waits); if (users() !== before) touched++; return phone.slice(n).filter(p => /Pro|Stripe|account/.test(p.title)); }
let who = 0; async function join(name){ const email = name.toLowerCase().replace(/\W/g, "") + (++who) + "@pay.test", r = await api("POST", "/api/signup", null, {email, password: "Practice-run-1!", name, agree: true}, {"CF-Connecting-IP": "10.0.0." + who}); if (r.s !== 200) throw new Error("signup " + r.s + JSON.stringify(r.j)); return {id: r.j.user.id, tok: r.j.token, email}; }
const hook = async (type, object) => { const body = JSON.stringify({id: nid("evt"), type, created: sec(), livemode: true, data: {object}}), ts = sec(), v1 = crypto.createHmac("sha256", SECRET).update(ts + "." + body).digest("hex"); const r = await api("POST", "/api/billing/stripe/webhook", null, body, {"Stripe-Signature": `t=${ts},v1=${v1}`}); if (r.s !== 200) t(false, "Stripe event " + type + " " + r.s); };
/* someone subscribes on the website: Stripe has it. heard = its messages reached us. */
const bill = (s, cents) => { s.latest_invoice = {id: nid("in"), status: "paid", amount_paid: cents, created: sec(), status_transitions: {paid_at: sec()}}; s.ch = {id: nid("ch"), customer: s.customer, created: sec(), amount: cents, amount_refunded: 0, refunded: false}; };
async function subscribe(m, {trial = false, heard = true, live = true, noMeta = false} = {}){
  const end = sec() + (trial ? 7 : 30) * 86400, s = {id: nid("sub"), object: "subscription", customer: nid("cus"), status: trial ? "trialing" : "active", livemode: live, metadata: noMeta ? {} : {user_id: m.id}, created: sec(), start_date: sec(), trial_start: trial ? sec() : null, trial_end: trial ? end : null, items: {data: [{price: {id: "price_m"}, current_period_start: sec(), current_period_end: end}]}};
  bill(s, trial ? 0 : 1299); S.subs.push(s); if (heard) await tellUs(s); return s;
}
async function tellUs(s){ await hook("customer.subscription.updated", {...s, latest_invoice: s.latest_invoice.id});
  if (s.latest_invoice.amount_paid) await hook("invoice.paid", {id: s.latest_invoice.id, customer: s.customer, amount_paid: s.latest_invoice.amount_paid, currency: "usd", created: sec(), lines: {data: [{period: {end: s.items.data[0].current_period_end}, pricing: {price_details: {price: "price_m"}}}]}}); }
const refund = (s, cents = 1299) => { s.ch.amount_refunded += cents; s.ch.refunded = s.ch.amount_refunded >= s.ch.amount; S.refunds.unshift({id: nid("re"), status: "succeeded", amount: cents, charge: s.ch}); };
const hq = async () => { const {revenueState} = await import("../api/revenue.mjs"); return (await revenueState(env, {REAL: (a = "") => `${a}email NOT LIKE '%@example.com' AND ${a}id NOT IN (SELECT user_id FROM not_members)`, FOUNDING_END: FROM, FOUNDING_MAX: 100, charging: true, from: FROM})); };
const ev = kind => raw.prepare("SELECT ok, detail FROM events WHERE kind = ? ORDER BY rowid DESC").all(kind);

await join("owner"); raw.prepare("UPDATE users SET email = 'owner@pay.test'").run(); await api("GET", "/api/founding");
raw.prepare("INSERT INTO push_ios (token, user_id, env, created) SELECT ?, id, 'prod', '2026-12-24' FROM users WHERE email = 'owner@pay.test'").run("ab".repeat(32));
const founder = await join("Fran");

/* before Jan 1 */
let a = await run(); t(!a.length && S.calls.includes("GET /v1/subscriptions") && ev("paid_check")[0].ok === 1, "before Jan 1 it already reads Stripe, so we know the key works, and stays quiet");
setClock(RealDate.parse(FROM) + 3600e3);

/* the cases Boss's check is for */
const ok1 = await join("Paula"); const sOk = await subscribe(ok1), tOk = await subscribe(await join("Tina"), {trial: true});
const comp = await join("Cora"); raw.prepare("UPDATE users SET plan = 'comp', source = 'comp' WHERE id = ?").run(comp.id); await subscribe(comp);
await subscribe(founder);
go(45); a = await run(); t(!a.length, "no alert: paid with Pro, a running trial with Pro, a founding member and someone with free access");
const lost = await join("Lost Person"), sLost = await subscribe(lost, {heard: false});
go(10); a = await run(); t(!a.length, "10 minutes after a payment: still waiting, no alert yet");
go(25); a = await run(); t(a.length === 1 && a[0].title === "Paid, but no Pro: Lost" && a[0].url === "./#members", "Stripe's messages never reached us, 35 minutes on: the phone says so (" + (a[0] && a[0].title + " / " + a[0].body) + ")");
t(!/@|\$|\d{2}|cus_|sub_|in_/.test(a.map(x => x.title + x.body).join()), "no email, amount or Stripe id in the alert");
t((await hq()).pro_check.missing === 1, "HQ counts 1 person without Pro");
go(15); a = await run(); S.subs = S.subs.filter(s => s !== tOk); go(60 * 24 * 20 - 15); const a2 = await run(); t(!a.length && !a2.length, "the same case is never alerted twice, not even 20 days later");
await tellUs(sLost); setClock(clock + 900e3); a = await run(); t(!a.length && (await hq()).pro_check.missing === 0, "once Pro is on, HQ's count goes back to 0");
bill(sLost, 1299); raw.prepare("UPDATE users SET plan = 'free' WHERE id = ?").run(lost.id); go(31); a = await run(); t(a.length === 1, "a new payment without Pro is a new case");
sLost.status = "canceled";

/* trials */
const tr = await join("Theo"), sT = await subscribe(tr, {trial: true, heard: false}); go(31); a = await run();
t(a.length === 1 && /^Trial, but no Pro: Theo$/.test(a[0].title) && /Not charged yet/.test(a[0].body), "a trial that started without Pro is told apart from a payment (" + (a[0] && a[0].body) + ")");
go(60 * 24 * 7); sT.status = "active"; bill(sT, 1299); go(31); a = await run(); t(a.length === 1 && /^Paid, but no Pro: Theo$/.test(a[0].title), "and alerts again when the trial's first real payment goes through");
sT.status = "canceled";

/* refunds */
const rf = await join("Rita"), sR = await subscribe(rf, {heard: false}); refund(sR); go(31); a = await run(); t(!a.length, "paid, no Pro, but refunded in full: no alert, even if we never heard of the refund");
const pt = await join("Pat"), sP = await subscribe(pt, {heard: false}); refund(sP, 500); go(31); a = await run(); t(a.length === 1, "a part refund still means they paid: alert"); sP.status = sR.status = "canceled";

/* the quiet list: Pro left on */
const base = (await hq()).pro_check.extra; const x1 = await join("Xena"), s1 = await subscribe(x1); refund(s1); a = await run(); t(!a.length && (await hq()).pro_check.extra === base + 1, "Pro still on after a full refund: counted in HQ, no phone alert");
const x2 = await join("Xavi"), s2 = await subscribe(x2); s2.status = "canceled"; a = await run(); t(!a.length && (await hq()).pro_check.extra === base + 2, "Pro still on after the subscription ended: counted in HQ, no phone alert");
raw.prepare("UPDATE users SET plan = 'free' WHERE id IN (?, ?)").run(x1.id, x2.id); s1.status = "canceled"; await run(); t((await hq()).pro_check.extra === base, "and it leaves the count when Pro is off");
t(base === 0, "founding and free-access members are never in that count (" + base + ")");

/* nobody to match, test mode, somebody else's product */
S.subs.push({...(await subscribe({id: "gone"}, {heard: false})), id: nid("sub"), metadata: {}, items: {data: [{price: {id: "price_other"}}]}}); await subscribe(await join("Testy"), {heard: false, live: false});
go(31); a = await run(); t(a.length === 1 && a[0].title === "Paying with no account", "a running plan that matches no account alerts; test-mode plans and other products don't"); S.subs = [sOk]; await run(); t((await hq()).pro_check.extra === 0, "a founding member who once bought Pro and whose plan ended is never counted");

/* free access that ran out, then they subscribe */
const cx = await join("Cass"); raw.prepare("UPDATE users SET plan = 'comp', source = 'comp', expires_at = '2027-01-02T00:00:00.000Z' WHERE id = ?").run(cx.id); const sC = await subscribe(cx); go(31); a = await run();
console.log("note " + (a.length ? "someone whose free access ran out and then pays does NOT get Pro today (existing fault, now caught)" : "someone whose free access ran out and then pays gets Pro")); sC.status = "canceled"; await hook("customer.subscription.deleted", sC);   // Stripe tells us it ended, so their Pro ends too (#909)

/* the phone can't be reached; many at once; more than one page */
phoneOn = false; await subscribe(await join("Nora"), {heard: false}); go(31); await run(); phoneOn = true; a = await run(); t(a.length === 1 && /Nora/.test(a[0].title), "if the phone couldn't be reached, it tries again next time");
S.page = 2; for (const n of ["Ann", "Ben", "Cal", "Dee", "Eve"]) await subscribe(await join(n), {heard: false}); go(31); a = await run(); t(a.length === 1 && a[0].title === "5 people have no Pro", "five at once is one alert, and long lists are read to the end"); S.page = 100;

/* Stripe can't be read */
const open = (await hq()).pro_check.missing; S.down = 403; a = await run(); go(60); a.push(...await run()); t(!a.length && (await hq()).pro_check.missing === open && ev("paid_check")[0].ok === 0, "Stripe down for an hour: logged, open cases stay open, no alert");
go(130); a = await run(); go(15); const b2 = await run(); t(a.length === 1 && a[0].title === "Can't check Stripe payments" && !b2.length, "after 3 hours without an answer the phone says the check is blind, once"); S.down = 0;
S.refundsDown = true; await subscribe(await join("Gus"), {heard: false}); go(31); a = await run(); t(a.some(x => /Gus/.test(x.title)), "if only refunds can't be read, a missing Pro is still alerted"); S.refundsDown = false; S.subs = [sOk];
await run();

/* iPhone, from our own records and Apple's notices */
const b64 = o => Buffer.from(JSON.stringify(o)).toString("base64url"), jws = o => b64({alg: "none"}) + "." + b64(o) + ".x";
const tx = (o, x = {}) => ({bundleId: "com.milesetapp.app", productId: "mileset_monthly", originalTransactionId: o, transactionId: nid("tx"), purchaseDate: Date.now(), expiresDate: Date.now() + 30 * 864e5, price: 12990, currency: "USD", environment: "Production", ...x});
const send = (m, x) => api("POST", "/api/billing/apple/verify", m.tok, {signedTransaction: jws(x)}), note = (type, x) => api("POST", "/api/billing/apple/notifications", null, {signedPayload: jws({notificationType: type, notificationUUID: nid("n"), signedDate: Date.now(), data: {signedTransactionInfo: jws(x)}})});
const i1 = await join("Ivy"); await send(i1, tx("A1")); const f2 = founder; const ft = tx("F9"); await note("SUBSCRIBED", ft); await send(f2, ft);
const early = await join("Ern"), et = tx("E1"); await note("SUBSCRIBED", et); await send(early, et);
await note("SUBSCRIBED", tx("SB", {environment: "Sandbox"})); go(31); a = await run(); t(!a.length, "iPhone: paid with Pro, a founding member, a notice that came before the app, and Apple's test store: no alert");
raw.prepare("UPDATE users SET plan = 'free' WHERE id = ?").run(i1.id); a = await run(); t(a.length === 1 && a[0].title === "Paid, but no Pro: Ivy", "iPhone: a recorded payment without Pro alerts");
await note("REFUND", {...et, revocationDate: Date.now()}); a = await run(); t(!a.length, "iPhone: refunded, so no Pro is right"); raw.prepare("UPDATE users SET plan = 'paid' WHERE id = ?").run(early.id); await run(); t((await hq()).pro_check.extra === 1, "iPhone: Pro left on after a refund is counted in HQ");
await note("SUBSCRIBED", tx("LOST")); go(31); a = await run(); t(a.length === 1 && a[0].title === "iPhone purchase, no Pro", "iPhone: Apple's notice about a purchase no account has claimed alerts");
const it = await join("Tim"); await send(it, tx("T1", {offerType: 1, price: 0, expiresDate: Date.now() + 7 * 864e5})); raw.prepare("UPDATE users SET plan = 'free' WHERE id = ?").run(it.id); go(31); a = await run(); t(a.length === 1 && /^Trial, but no Pro: Tim/.test(a[0].title), "iPhone: a trial without Pro alerts as a trial");

/* it only reads */
t(touched === 0, "no run ever changed anyone's plan"); t(S.calls.every(c => c.startsWith("GET ")), "Stripe was only ever read (" + S.calls.length + " calls, all GET)");
const det = [...ev("paid_check"), ...ev("paid_notice")]; t(det.every(e => e.detail === null || e.detail !== "[removed]"), "the event log keeps its codes (" + [...new Set(det.map(e => e.detail))].join("; ") + ")");
t(!/@|Lost|Theo/.test(JSON.stringify(raw.prepare("SELECT * FROM paid_check").all())), "the check's own table holds no name or email");
console.log(bad ? bad + " FAILED" : "ALL PASS"); process.exit(bad ? 1 : 0);
