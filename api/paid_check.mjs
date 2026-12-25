/* Does everyone who pays have Pro? (Dec 24, 2026, Boss: "Yes, build the check")
   Every 15 minutes this compares what the stores say was paid with who has Pro, and tells the owner's phone about anyone who paid
   and doesn't have it. It asks Stripe directly, so it also works when Stripe's messages to this server never arrive (a wrong webhook
   secret, for example). It only reads and alerts: it never changes a member's plan, refunds, cancels, or writes to a member.

   Website (Stripe): every running subscription, whether or not we heard about it.
   iPhone (Apple): our own records only, because Apple has no list to ask for. Apple's notice about a purchase that no account has claimed
   is kept (noteApplePurchase) and alerted too. A purchase that neither Apple's notice nor the app told us about can't be seen here.

   Quiet, for HQ only: Pro still on after a full refund or after the subscription ended. Founding and free-access members are never in
   either list. Nothing here is a member's id, name or email except the first name in the owner's own alert. tests/paid_check.mjs */
import { stripePost, stripeSubEnd, entitlementOf } from "./billing.mjs";

export const WAIT_MS = 30 * 60e3;          // the stores' messages normally land within seconds; half an hour rules out a slow one
export const BLIND_MS = 3 * 3600e3;        // Stripe couldn't be read for this long: say so, or the silence would look like "all good"
const DAY = 864e5, REFUNDS_BACK = 400;     // days: longer than a yearly plan
const ms = v => Date.parse(v || "") || 0, sec = v => (+v || 0) * 1000;
const all = async (env, q, ...p) => (await env.DB.prepare(q).bind(...p).all()).results || [];

/** every row of a Stripe list (GET only) */
async function stripeAll(env, path, params){
  const out = []; let after;
  for (let page = 0; page < 50; page++){
    const j = await stripePost(env, path, {...params, limit: 100, starting_after: after}, "GET"), rows = j.data || [];
    out.push(...rows);
    if (!j.has_more || !rows.length) return out;
    after = rows[rows.length - 1].id;
  }
  throw new Error("stripe_list_too_long");
}
/* when each customer's fully refunded payments were made. A part refund keeps Pro, so it isn't in here. */
function refundedCharges(refunds){
  const by = new Map();
  for (const r of refunds){ const c = r.charge; if (!c || typeof c !== "object" || !c.refunded || !c.customer) continue;
    const k = String(c.customer); if (!by.has(k)) by.set(k, []); by.get(k).push(sec(c.created)); }
  return by;
}
const ours = (env, s) => !!(s.metadata && s.metadata.user_id) || ((s.items && s.items.data) || []).some(i => i.price && [env.STRIPE_PRICE_MONTHLY, env.STRIPE_PRICE_YEARLY].includes(i.price.id));
/* one running subscription as we need it: whose, since when, and whether money has moved */
function readSub(s, refunded){
  const inv = s.latest_invoice && typeof s.latest_invoice === "object" ? s.latest_invoice : null;
  const paidAt = inv && inv.status === "paid" ? sec(inv.status_transitions && inv.status_transitions.paid_at) || sec(inv.created) : 0;
  const items = (s.items && s.items.data) || [], from = sec(s.current_period_start) || Math.max(0, ...items.map(i => sec(i.current_period_start))) || sec(s.start_date) || sec(s.created);
  const customer = s.customer ? String(s.customer.id || s.customer) : null;
  return {id: String(s.id), user: s.metadata && s.metadata.user_id ? String(s.metadata.user_id) : null, customer, running: s.status === "active" || s.status === "trialing",
    known: ["active", "trialing", "past_due"].includes(s.status), charged: !!paidAt && +inv.amount_paid > 0, trial: s.status === "trialing", since: paidAt || from, end: stripeSubEnd(s),
    invoice: String((inv && inv.id) || (typeof s.latest_invoice === "string" && s.latest_invoice) || "start"),
    // the payment that covers this period was given back in full (its charge is made at most a day before the invoice is marked paid)
    refunded: !!paidAt && +inv.amount_paid > 0 && (refunded.get(customer) || []).some(t => t >= paidAt - DAY)};
}

// the founding place is asked for every time: a founding member who once bought Pro is stored as "paid", and is still free for life
const hasPro = async (env, d, u) => entitlementOf(env, u, await d.foundingNo(env, u.id));

async function stripeCases(env, d, now){
  // read before Stripe's list, so someone who subscribes in between is never taken for "Pro without a subscription"
  const onStripe = await all(env, "SELECT * FROM users WHERE plan = 'paid' AND source = 'stripe'");
  const list = (await stripeAll(env, "/v1/subscriptions", {"expand[]": "data.latest_invoice"})).filter(s => s.livemode !== false && ours(env, s));
  let refunds = [], partly = null;
  try { refunds = await stripeAll(env, "/v1/refunds", {"expand[]": "data.charge", "created[gte]": Math.floor((now - REFUNDS_BACK * DAY) / 1000)}); }
  catch(e){ partly = e; }   // a paid member without Pro matters more than a possible refund: carry on, and report the failed read
  const back = refundedCharges(refunds), subs = list.map(s => readSub(s, back)), missing = [], extra = [];
  for (const s of subs){
    if (!s.running || s.refunded || now - s.since < WAIT_MS) continue;
    const u = (s.user && await env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(s.user).first()) ||
      (s.customer && await env.DB.prepare("SELECT * FROM users WHERE stripe_customer_id = ?").bind(s.customer).first()) || null;
    if (u && (await hasPro(env, d, u)).active) continue;
    missing.push({id: "stripe:" + s.id + ":" + s.invoice, name: u ? u.name : null, nobody: !u, what: s.charged ? "paid" : s.trial ? "trial" : "plan", where: "website"});
  }
  if (!partly) for (const u of onStripe){
    const e = await hasPro(env, d, u); if (e.tier !== "paid") continue;
    const mine = subs.filter(s => s.user === u.id || (s.customer && s.customer === u.stripe_customer_id));
    if (!mine.some(s => s.known && !s.refunded)) extra.push({id: "extra:stripe:" + (u.stripe_customer_id || (mine[0] && mine[0].id) || "unknown")});
  }
  return {seen: subs.filter(s => s.running).length, missing, extra, partly};
}

async function appleCases(env, d, now){
  const pays = await all(env, "SELECT user_id, tx_id, amount_cents, paid_at, period_end FROM subscription_payments WHERE source = 'apple' AND test = 0 AND user_id IS NOT NULL ORDER BY paid_at");
  const last = new Map(), back = new Map(), missing = [], extra = [];
  for (const p of pays) if (+p.amount_cents > 0) last.set(p.user_id, p); else back.set(p.tx_id, (back.get(p.tx_id) || 0) - p.amount_cents);
  const load = id => env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(id).first();
  for (const [id, p] of last){
    const refunded = (back.get("refund:" + p.tx_id) || 0) >= +p.amount_cents, u = await load(id); if (!u) continue;
    const e = await hasPro(env, d, u);
    if (refunded){ if (e.tier === "paid" && e.source === "apple") extra.push({id: "extra:apple:" + p.tx_id}); continue; }
    if (!e.active && ms(p.period_end) > now && now - ms(p.paid_at) >= WAIT_MS) missing.push({id: "apple:" + p.tx_id, name: u.name, what: "paid", where: "iPhone"});
  }
  for (const s of await all(env, "SELECT sub_id, user_id, trial_started FROM subscription_status WHERE source = 'apple' AND test = 0 AND cancelled_at IS NULL AND trial_ends > ?", new Date(now).toISOString())){
    if (last.has(s.user_id) || now - ms(s.trial_started) < WAIT_MS) continue;
    const u = await load(s.user_id); if (u && !(await hasPro(env, d, u)).active) missing.push({id: s.sub_id + ":trial", name: u.name, what: "trial", where: "iPhone"});
  }
  // purchases Apple told us about that no account had claimed at the time: "apple?:<first purchase>:<this purchase>"
  for (const c of await all(env, "SELECT case_id, seen_at FROM paid_check WHERE kind = 'apple' AND open = 1")){
    const [, orig, tx] = c.case_id.split(":");
    const claimed = await env.DB.prepare("SELECT 1 FROM users WHERE apple_orig_tx_id = ? UNION SELECT 1 FROM subscription_payments WHERE tx_id = ? UNION SELECT 1 FROM subscription_status WHERE sub_id = ? LIMIT 1").bind(orig, tx, "apple:" + orig).first();
    if (claimed || now - ms(c.seen_at) > 35 * DAY) await env.DB.prepare("UPDATE paid_check SET open = 0 WHERE case_id = ?").bind(c.case_id).run();
    else if (now - ms(c.seen_at) >= WAIT_MS) missing.push({id: c.case_id, nobody: true, what: "paid", where: "iPhone"});
  }
  return {missing, extra};
}

/** Apple's notice named a purchase no account has (api/worker.js, the unmatched branch). Kept until an account claims it. Never throws. */
export async function noteApplePurchase(env, kind, tx, test){
  try {
    const orig = String(tx.originalTransactionId || tx.transactionId || ""), id = "apple?:" + orig + ":" + String(tx.transactionId || "");
    if (!orig || test) return;
    if (["SUBSCRIBED", "DID_RENEW", "OFFER_REDEEMED"].includes(kind)) await env.DB.prepare("INSERT OR IGNORE INTO paid_check (case_id, kind, seen_at) VALUES (?, 'apple', ?)").bind(id, new Date().toISOString()).run();
    else if (["REFUND", "REVOKE", "EXPIRED", "GRACE_PERIOD_EXPIRED"].includes(kind)) await env.DB.prepare("UPDATE paid_check SET open = 0 WHERE kind = 'apple' AND substr(case_id, 1, ?) = ?").bind(orig.length + 8, "apple?:" + orig + ":").run();
  } catch(e){ console.log("paid_check", e && e.message); }
}

/** the words on the owner's phone: a first name at most, never an email, an amount or a store's id */
export function alertText(c){
  const first = String(c.name || "").replace(/[^\s@]*@\S*/g, "").trim().split(/\s+/)[0].slice(0, 14) || "a member";
  if (c.nobody) return {title: c.where === "iPhone" ? "iPhone purchase, no Pro" : "Paying with no account", body: c.where === "iPhone" ? "Apple took a purchase that no Mileset account has claimed. Ask Duet to look." : "Stripe has a running plan that matches no Mileset account. Ask Duet to look."};
  if (c.what === "trial") return {title: "Trial, but no Pro: " + first, body: "Their free trial started on the " + c.where + " but Pro is off. Not charged yet. Ask Duet."};
  if (c.what === "plan") return {title: "Subscribed, no Pro: " + first, body: "Their " + c.where + " plan is running but Pro is off. Ask Duet to look."};
  return {title: "Paid, but no Pro: " + first, body: "Their " + c.where + " payment went through but Pro is off. Ask Duet to look."};
}

/** d = {ownerId, pushTo, ownTag, foundingNo, logEvent} from api/worker.js */
export async function paidCheck(env, d, now = Date.now()){
  const at = new Date(now).toISOString();
  const stripeOn = !!env.STRIPE_SECRET_KEY;
  if (!stripeOn && !d.paywallOn(env)) return null;
  const tell = async (msg, ids) => {
    const own = await d.ownerId(env), n = own ? await d.pushTo(env, own, {...msg, tag: d.ownTag("paid"), url: "./#members"}).catch(() => 0) : 0;
    await d.logEvent(env, "paid_notice", n > 0, "sent " + n);
    if (n > 0) for (const id of ids) await env.DB.prepare("UPDATE paid_check SET alerted_at = ? WHERE case_id = ?").bind(at, id).run();   // no phone reached: try again next time
  };
  let web = {seen: 0, missing: [], extra: []}, err = null;
  if (stripeOn){ try { web = await stripeCases(env, d, now); err = web.partly || null; } catch(e){ err = e; web = null; } }
  const phone = await appleCases(env, d, now), missing = [...(web ? web.missing : []), ...phone.missing], extra = [...(web ? web.extra : []), ...phone.extra];

  // Stripe couldn't be read: nothing about website payments is known, so what was open stays open
  const keep = c => err && /^(extra:)?stripe:/.test(c), found = new Set([...missing, ...extra].map(c => c.id));
  for (const r of await all(env, "SELECT case_id FROM paid_check WHERE kind IN ('missing', 'extra') AND open = 1")) if (!found.has(r.case_id) && !keep(r.case_id)) await env.DB.prepare("UPDATE paid_check SET open = 0 WHERE case_id = ?").bind(r.case_id).run();
  for (const [kind, L] of [["missing", missing], ["extra", extra]]) for (const c of L)
    await env.DB.prepare("INSERT INTO paid_check (case_id, kind, seen_at) VALUES (?, ?, ?) ON CONFLICT (case_id) DO UPDATE SET open = 1").bind(c.id, kind, at).run();
  const told = new Set((await all(env, "SELECT case_id FROM paid_check WHERE alerted_at IS NOT NULL")).map(r => r.case_id)), fresh = missing.filter(c => !told.has(c.id));
  if (fresh.length > 3) await tell({title: fresh.length + " people have no Pro", body: "They paid or started a trial and Pro is off. Stripe or Apple may not be reaching us. Ask Duet."}, fresh.map(c => c.id));
  else for (const c of fresh) await tell(alertText(c), [c.id]);

  if (stripeOn){
    const run = await env.DB.prepare("SELECT seen_at, alerted_at FROM paid_check WHERE case_id = 'run:stripe'").first();
    if (!err) await env.DB.prepare("INSERT INTO paid_check (case_id, kind, seen_at) VALUES ('run:stripe', 'run', ?) ON CONFLICT (case_id) DO UPDATE SET seen_at = excluded.seen_at, alerted_at = NULL, open = 1").bind(at).run();
    // open = 0 on this row means "never had a good look yet": its time is the first try
    else if (!run) await env.DB.prepare("INSERT INTO paid_check (case_id, kind, seen_at, open) VALUES ('run:stripe', 'run', ?, 0)").bind(at).run();
    else if (!run.alerted_at && now - ms(run.seen_at) >= BLIND_MS) await tell({title: "Can't check Stripe payments", body: "Stripe hasn't answered the payment check for 3 hours. Ask Duet to look."}, ["run:stripe"]);
  }
  await d.logEvent(env, "paid_check", !err, err ? "error" + (err.http ? " HTTP " + err.http : "") : web.seen + " subscription, " + missing.length + " missing");
  return {missing: missing.length, extra: extra.length, ok: !err};
}

/** HQ > Revenue: counts only */
export async function paidCheckState(env){
  const rows = await all(env, "SELECT kind, seen_at, alerted_at, open FROM paid_check"), run = rows.find(r => r.kind === "run");
  return {stripe_checked: run && +run.open ? run.seen_at : null, missing: rows.filter(r => (r.kind === "missing" || (r.kind === "apple" && r.alerted_at)) && +r.open).length, extra: rows.filter(r => r.kind === "extra" && +r.open).length};
}
