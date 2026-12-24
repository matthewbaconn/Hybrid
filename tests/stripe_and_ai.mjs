// Build 3 verification for Section 3 (AI Consent Audit) & Section 4 (Stripe Web Checkout + Webhooks)
// Run: cd api && node ../tests/stripe_and_ai.mjs

import crypto from "node:crypto";
import worker from "../api/worker.js";
import { NO_AI } from "../api/devices.mjs";
import { verifyStripeSignature } from "../api/billing.mjs";

let failed = 0;
const ok = (c, m) => { console.log((c ? "ok " : "::error::") + m); if (!c) failed++; };

// 1. Apple Health & third-party trackers excluded from NO_AI
ok(NO_AI.has("apple") && NO_AI.has("strava") && NO_AI.has("whoop") && NO_AI.has("oura") && NO_AI.has("wahoo") && NO_AI.has("polar"),
  "NO_AI strips Apple Health, Strava, WHOOP, Oura, Wahoo, and Polar from all AI prompts");

// 2. Stripe Webhook HMAC signature verification
const secret = "whsec_test_secret_12345";
const sampleRaw = JSON.stringify({ id: "evt_1", type: "invoice.paid" });
const tsNow = Math.floor(Date.now() / 1000);
const goodMac = crypto.createHmac("sha256", secret).update(tsNow + "." + sampleRaw).digest("hex");
ok(await verifyStripeSignature(sampleRaw, `t=${tsNow},v1=${goodMac}`, secret, tsNow), "valid Stripe webhook signature verifies");
ok(!(await verifyStripeSignature(sampleRaw + "x", `t=${tsNow},v1=${goodMac}`, secret, tsNow)), "tampered Stripe webhook body fails");
ok(!(await verifyStripeSignature(sampleRaw, `t=${tsNow - 999},v1=${goodMac}`, secret, tsNow)), "stale Stripe timestamp fails");

// 3. Mock DB + Stripe Checkout, Portal, Webhook, Referral Commission & AI Consent Checks
const store = {
  users: [], sessions: [], settings: [], garmin_links: [], subscription_payments: [],
  profiles: [], done: [], food: [], ai_usage: [], food_photo_usage: [], checkins: [],
  weights: [], activities: [], not_members: [], strava_links: [], reviews: [], coach_notes: [],
  push_subs: [], notif_log: [], import_keys: [], health_daily: [], health_nights: [],
  reports: [], link_keys: [], lift_logs: [], meal_plans: [], crew_members: [], plan_reviews: [],
  gear: [], move_codes: [], device_links: [], cal_tokens: [], events: [], crews: []
};
const db = {
  prepare(sql){
    const s = { p: [], bind(...a){ s.p = a; return s; }, async first(){ return (await s.all()).results[0] || null; },
      async run(){
        const p = s.p;
        if (/^INSERT INTO users/i.test(sql)){
          store.users.push({id: p[0], email: p[1], name: p[2], pass_hash: p[3], salt: p[4], created: p[5], terms_at: p[6], plan: null, source: null, expires_at: null, trial: 0, stripe_customer_id: null, referral_code: null, referral_free_until: null});
          return {meta: {changes: 1}};
        }
        if (/INSERT INTO sessions/i.test(sql)){ store.sessions.push({token_hash: p[0], user_id: p[1], created: p[2], expires: p[3]}); return {meta: {changes: 1}}; }
        if (/UPDATE users SET referral_code/i.test(sql)){ const u = store.users.find(x => x.id === p[2]); if (u){ u.referral_code = p[0]; u.referral_free_until = p[1]; } return {meta: {changes: 1}}; }
        if (/UPDATE users SET stripe_customer_id = \? WHERE id = \?/i.test(sql)){ const u = store.users.find(x => x.id === p[1]); if (u) u.stripe_customer_id = p[0]; return {meta: {changes: 1}}; }
        if (/UPDATE users SET plan = 'paid', source = 'stripe', stripe_customer_id/i.test(sql)){ const u = store.users.find(x => x.id === p[1]); if (u){ u.plan = "paid"; u.source = "stripe"; u.stripe_customer_id ||= p[0]; } return {meta: {changes: 1}}; }
        if (/UPDATE users SET plan = \?, source = 'stripe', expires_at = \?, trial = \?, stripe_customer_id/i.test(sql)){ const u = store.users.find(x => x.id === p[4]); if (u){ u.plan = p[0]; u.source = "stripe"; u.expires_at = p[1]; u.trial = p[2]; u.stripe_customer_id ||= p[3]; } return {meta: {changes: 1}}; }
        if (/UPDATE users SET plan = 'paid', source = 'stripe', expires_at = \?, trial = 0/i.test(sql)){ const u = store.users.find(x => x.id === p[1]); if (u){ u.plan = "paid"; u.source = "stripe"; u.expires_at = p[0]; u.trial = 0; } return {meta: {changes: 1}}; }
        if (/UPDATE users SET plan = 'free', trial = 0/i.test(sql)){ const u = store.users.find(x => x.id === p[0] || x.id === p[1]); if (u){ u.plan = "free"; u.trial = 0; u.expires_at = null; } return {meta: {changes: 1}}; }
        if (/INSERT INTO settings/i.test(sql) || /ON CONFLICT \(user_id\) DO UPDATE SET/i.test(sql) && /settings/i.test(sql)){
          const existing = store.settings.find(x => x.user_id === p[0]);
          const data = typeof p[1] === "string" && p[1].startsWith("{") ? p[1] : p[1];
          if (existing) existing.data = data; else store.settings.push({user_id: p[0], data});
          return {meta: {changes: 1}};
        }
        if (/INSERT OR IGNORE INTO subscription_payments/i.test(sql)){
          if (!store.subscription_payments.some(x => x.tx_id === p[2])){
            store.subscription_payments.push({id: p[0], user_id: p[1], tx_id: p[2], source: p[3], product_id: p[4], referral_code: p[5], amount_cents: p[6], net_cents: p[7], currency: p[8], commission_cents: p[9], commission_eligible: p[10]});
          }
          return {meta: {changes: 1}};
        }
        if (/UPDATE subscription_payments SET amount_cents = 0/i.test(sql)){
          const r = store.subscription_payments.find(x => x.tx_id === p[0]);
          if (r){ r.amount_cents = 0; r.net_cents = 0; r.commission_cents = 0; r.commission_eligible = 0; }
          return {meta: {changes: 1}};
        }
        if (/INSERT INTO checkins/i.test(sql)){
          store.checkins.push({user_id: p[0], date: p[1]}); return {meta: {changes: 1}};
        }
        if (/INSERT INTO profiles/i.test(sql)){ store.profiles.push({user_id: p[0], data: p[1]}); return {meta: {changes: 1}}; }
        return {meta: {changes: 0}};
      },
      async all(){
        const p = s.p;
        if (/FROM creators WHERE code = \?/i.test(sql)) return {results: p[0] === "partner-lee" ? [{code: "partner-lee", name: "Partner Lee", photo_url: null, clip_url: null, active: 1}] : []};   // one switched-on creator
        if (/FROM sessions s JOIN users u/i.test(sql)){
          const ss = store.sessions.find(x => x.token_hash === p[0]);
          const u = ss ? store.users.find(x => x.id === ss.user_id) : null;
          return {results: u ? [{...u, expires: ss.expires}] : []};
        }
        if (/SELECT 1 FROM users WHERE email/i.test(sql)) return {results: store.users.filter(x => x.email === p[0])};
        if (/SELECT \* FROM users WHERE id/i.test(sql)) return {results: store.users.filter(x => x.id === p[0])};
        if (/SELECT \* FROM users WHERE stripe_customer_id/i.test(sql)) return {results: store.users.filter(x => x.stripe_customer_id === p[0])};
        if (/SELECT created, email FROM users WHERE id/i.test(sql)) return {results: store.users.filter(x => x.id === p[0])};
        if (/SELECT COUNT\(\*\) AS n FROM users/i.test(sql)) return {results: [{n: p[0] ? store.users.filter(u => u.created <= p[0]).length : store.users.length}]};
        if (/SELECT 1 FROM garmin_links WHERE user_id/i.test(sql)) return {results: store.garmin_links.filter(x => x.user_id === p[0])};
        if (/SELECT data FROM settings WHERE user_id/i.test(sql)) return {results: store.settings.filter(x => x.user_id === p[0])};
        if (/SELECT data FROM profiles WHERE user_id/i.test(sql)) return {results: store.profiles.filter(x => x.user_id === p[0])};
        if (/FROM subscription_payments WHERE tx_id = \?/i.test(sql)) return {results: store.subscription_payments.filter(x => x.tx_id === p[0])};
        return {results: []};
      }
    };
    return s;
  },
  async batch(ops){ return Promise.all(ops.map(o => o.run())); }
};

let stripeBodies = [], aiHits = 0;
const origFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  const sUrl = String(url);
  if (sUrl.includes("mock-stripe.local")){
    stripeBodies.push({path: new URL(sUrl).pathname, body: init.body});
    return new Response(JSON.stringify({id: "cs_test_1", url: "https://checkout.stripe.com/pay/cs_test_1"}), {status: 200, headers: {"Content-Type": "application/json"}});
  }
  if (sUrl.includes("api.anthropic.com")){
    aiHits++;
    return new Response(JSON.stringify({stop_reason: "end_turn", content: [{type: "text", text: JSON.stringify({answer: "hi", actions: []})}]}), {status: 200, headers: {"Content-Type": "application/json"}});
  }
  return origFetch(url, init);
};

const envOff = {DB: db, ANTHROPIC_API_KEY: "test-key", STRIPE_SECRET_KEY: "sk_test", STRIPE_WEBHOOK_SECRET: secret, STRIPE_PRICE_MONTHLY: "price_m", STRIPE_PRICE_YEARLY: "price_y", STRIPE_API_BASE: "https://mock-stripe.local"};
const envOn = {...envOff, PAYWALL_ENABLED: "1"};
const call = async (env, method, path, tok, bodyObj, hdrs = {}) => {
  const r = await worker.fetch(new Request("https://api.milesetapp.com" + path, {
    method, headers: {"Content-Type": "application/json", ...(tok ? {Authorization: "Bearer " + tok} : {}), ...hdrs},
    body: typeof bodyObj === "string" ? bodyObj : bodyObj ? JSON.stringify(bodyObj) : undefined
  }), env, {waitUntil: () => {}});
  return {status: r.status, j: await r.json().catch(() => ({}))};
};

// Seed 101 founding users so new test users are non-founding
for (let i = 0; i < 101; i++) store.users.push({id: "f" + i, email: `f${i}@mileset-test.dev`, created: i === 0 ? "2025-12-01T00:00:00Z" : "2026-01-01T00:00:00Z"});

// User A: referred web user
const suA = await call(envOn, "POST", "/api/signup", null, {email: "web@mileset-test.dev", password: "Password123-1!", name: "WebUser", agree: true, referral_code: "partner-lee"});
const uA = store.users.find(x => x.email === "web@mileset-test.dev");

// Checkout OFF when PAYWALL_ENABLED=off
const chkOff = await call(envOff, "POST", "/api/billing/stripe/checkout", suA.j.token, {plan: "monthly"});
ok(chkOff.status === 404, "Stripe checkout 404 when PAYWALL_ENABLED is off");
// Dec 24: charging is on but Stripe isn't set up yet (no key, or no price): a kind line, never "not enabled" or "not configured"
const stripeBefore = stripeBodies.length;
for (const [why, off] of [["no key", {STRIPE_SECRET_KEY: undefined}], ["no price", {STRIPE_PRICE_MONTHLY: undefined}]]){
  const soon = await call({...envOn, ...off}, "POST", "/api/billing/stripe/checkout", suA.j.token, {plan: "monthly"});
  ok(soon.status >= 400 && soon.j.error === "Paying on the website opens soon. You can keep using Free for now." && stripeBodies.length === stripeBefore, "Upgrade before Stripe is set up (" + why + ") says paying opens soon: " + JSON.stringify(soon));
}

// Checkout ON uses trial_end after referral_free_until!
const chkRef = await call(envOn, "POST", "/api/billing/stripe/checkout", suA.j.token, {plan: "yearly"});
const lastStripe = stripeBodies[stripeBodies.length - 1];
ok(chkRef.status === 200 && !!lastStripe && /trial_end\]=\d+/.test(decodeURIComponent(lastStripe.body)) && lastStripe.body.includes("price_y"), "Referred member Stripe Checkout uses yearly price & trial_end aligned with referral_free_until");

// Founding member blocked from Stripe checkout
const suF = store.users[0]; // f0 created 2026-01-01 -> Founding #1
store.sessions.push({token_hash: crypto.createHash("sha256").update("f".repeat(64)).digest("hex"), user_id: suF.id, created: new Date().toISOString(), expires: "2029-01-01T00:00:00Z"});
const chkFound = await call(envOn, "POST", "/api/billing/stripe/checkout", "f".repeat(64), {plan: "monthly"});
ok(chkFound.status === 400, "Founding member cannot open Stripe checkout (got " + chkFound.status + ")");

// Non-referred free user gets 7-day trial_period_days
uA.referral_free_until = null;
const chk7 = await call(envOn, "POST", "/api/billing/stripe/checkout", suA.j.token, {plan: "monthly"});
ok(chk7.status === 200 && decodeURIComponent(stripeBodies[stripeBodies.length - 1].body).includes("trial_period_days]=7"), "Standard user Stripe Checkout gets 7-day free trial");

// Stripe Webhook: invoice.paid records 30% of net Stripe proceeds (97% of $12.99 = $12.60 -> 30% = $3.78)
const signWebhook = obj => {
  const raw = JSON.stringify(obj), ts = Math.floor(Date.now() / 1000);
  const sig = crypto.createHmac("sha256", secret).update(ts + "." + raw).digest("hex");
  return {raw, hdr: `t=${ts},v1=${sig}`};
};
const w1 = signWebhook({id: "evt_cs", type: "checkout.session.completed", data: {object: {client_reference_id: uA.id, customer: "cus_abc"}}});
ok((await call(envOn, "POST", "/api/billing/stripe/webhook", null, w1.raw, {"Stripe-Signature": w1.hdr})).status === 200 && uA.stripe_customer_id === "cus_abc", "checkout.session.completed links stripe_customer_id");

const w2 = signWebhook({id: "evt_inv", type: "invoice.paid", data: {object: {id: "in_123", customer: "cus_abc", amount_paid: 1299, currency: "usd", created: Math.floor(Date.now() / 1000), lines: {data: [{price: {id: "price_m"}, period: {end: Math.floor(Date.now() / 1000) + 30 * 86400}}]}}}});
await call(envOn, "POST", "/api/billing/stripe/webhook", null, w2.raw, {"Stripe-Signature": w2.hdr});
ok(store.subscription_payments.length === 1 && store.subscription_payments[0].commission_cents === 378 && store.subscription_payments[0].referral_code === "partner-lee", "Stripe invoice.paid records 30% net creator commission ($3.78)");

// Stripe Customer Portal returns URL when stripe_customer_id linked
const port = await call(envOn, "POST", "/api/billing/stripe/portal", suA.j.token, {});
ok(port.status === 200 && !!port.j.url, "Stripe Customer Portal opens for subscribed web member");

// Comped member also blocked from Stripe checkout
const compU = {id: "comp_1", email: "comp@mileset-test.dev", created: "2026-12-01T00:00:00Z", plan: "comp", source: "comp", expires_at: null};
store.users.push(compU);
store.sessions.push({token_hash: crypto.createHash("sha256").update("c".repeat(64)).digest("hex"), user_id: compU.id, created: new Date().toISOString(), expires: "2029-01-01T00:00:00Z"});
const chkComp = await call(envOn, "POST", "/api/billing/stripe/checkout", "c".repeat(64), {plan: "monthly"});
ok(chkComp.status === 400, "Comped member cannot open Stripe checkout (got " + chkComp.status + ")");

// Stripe charge.refunded records negative refund ledger row & nets commission to 0
const w3 = signWebhook({id: "evt_ref", type: "charge.refunded", data: {object: {id: "ch_123", customer: "cus_abc", invoice: "in_123", amount: 1299, amount_refunded: 1299, refunded: true}}});
await call(envOn, "POST", "/api/billing/stripe/webhook", null, w3.raw, {"Stripe-Signature": w3.hdr});
const sumAmt = store.subscription_payments.reduce((t, r) => t + r.amount_cents, 0);
const sumComm = store.subscription_payments.reduce((t, r) => t + r.commission_cents, 0);
ok(uA.plan === "free" && store.subscription_payments.length === 2 && store.subscription_payments[1].amount_cents === -1299 && sumAmt === 0 && sumComm === 0, "charge.refunded revokes plan & logs negative refund netting commission to 0");

// Stripe refund.created (partial/independent refund event) logs negative ledger row too
const w4 = signWebhook({id: "evt_r2", type: "refund.created", data: {object: {id: "re_456", customer: "cus_abc", amount: 500, currency: "usd", status: "succeeded", metadata: {user_id: uA.id, partial: "1"}}}});
uA.plan = "paid";
await call(envOn, "POST", "/api/billing/stripe/webhook", null, w4.raw, {"Stripe-Signature": w4.hdr});
ok(store.subscription_payments.some(x => x.tx_id === "refund:re_456" && x.amount_cents === -500 && x.commission_cents < 0), "refund.created records negative partial refund amount & negative commission");

// 4. AI Consent Checks: Garmin unasked, No-device "no", AI_ASK_ALL unasked
store.settings.push({user_id: uA.id, data: JSON.stringify({tz: "America/New_York", ai: false})}); // Member says NO (no devices)
const preHits = aiHits;
ok((await call(envOff, "POST", "/api/ask", suA.j.token, {q: "Adjust my week"})).status === 403 && aiHits === preHits, "No-device member with ai=false: /api/ask blocked with 0 Anthropic calls");
ok((await call(envOff, "POST", "/api/mealplan", suA.j.token, {cal: 2500, protein: 160})).status === 403 && aiHits === preHits, "No-device member with ai=false: /api/mealplan blocked with 0 Anthropic calls");
ok((await call(envOff, "POST", "/api/review/feel", suA.j.token, {feel: "easy", activity_id: "x"})).status === 403 && aiHits === preHits, "No-device member with ai=false: /api/review/feel blocked with 0 Anthropic calls");
await call(envOff, "PUT", "/api/checkin", suA.j.token, {date: "2026-12-09", sleep_h: 8, sleep_q: 4, soreness: 2, energy: 4, stress: 2});
ok(aiHits === preHits, "No-device member with ai=false: /api/checkin skips Anthropic morningNote");

// Member with Garmin (ai unset -> must ask first)
store.settings = store.settings.filter(x => x.user_id !== uA.id);
store.garmin_links.push({user_id: uA.id});
ok((await call(envOff, "POST", "/api/ask", suA.j.token, {q: "Hi"})).status === 403 && aiHits === preHits, "Garmin member never asked: /api/ask blocked with 0 Anthropic calls");

// Member with NO devices under AI_ASK_ALL=1 (ai unset -> asks first)
store.garmin_links = [];
ok((await call({...envOff, AI_ASK_ALL: "1"}, "POST", "/api/ask", suA.j.token, {q: "Hi"})).status === 403 && aiHits === preHits, "AI_ASK_ALL=1: no-device member must consent before /api/ask");

// Dec 14 (Apple 5.1.2(i)): production asks every member before the AI coach reads their data
{ const fsx = await import("node:fs"), toml = fsx.readFileSync(new URL("../api/wrangler.toml", import.meta.url), "utf8");
  ok(/^AI_ASK_ALL = "1"$/m.test(toml), "wrangler.toml: AI_ASK_ALL is on, so nobody's data reaches the AI before they say yes"); }

globalThis.fetch = origFetch;
if (failed) process.exit(1);
console.log("all Stripe web checkout & AI consent checks passed.");
