import { paidCheckState } from "./paid_check.mjs";
import { failedCharges } from "./hq_money.mjs";

/* HQ Revenue (Dec 21, 2026, Boss: "can you add a section for revenue"). Our own payment records, no outside service.
   subscription_payments has one row per charge (Apple and Stripe; a renewal is a new row, a refund is a negative row).
   subscription_status has trial dates and the day a member turned renewal off. revenueBlock() is pure and gives counts and
   totals only: never a member's id, name or email. Tested by tests/revenue.mjs, through the real billing webhooks.

   Left out of every number: test purchases (Apple sandbox, Stripe test mode), the owner's and robots' accounts, and
   Founding and comped members. Prices in another currency are counted as members but never added to a dollar total. */
const YEARLY_OVER_DAYS = 45;   // a paid period longer than this is a yearly plan (Mileset sells monthly and yearly)
const STRIPE_PCT = 0.029, STRIPE_FIXED = 30;   // Stripe's standard US card fee, 2.9% + 30 cents. An estimate: the real fee isn't sent to us.

const ms = v => Date.parse(v || "") || 0;
/** "2027-01" for a time, in Boss's time zone, so "this month" turns over at his midnight */
export const monthOf = t => { const p = new Intl.DateTimeFormat("en-CA", {timeZone: "America/New_York", year: "numeric", month: "2-digit"}).formatToParts(new Date(t)); return p.find(x => x.type === "year").value + "-" + p.find(x => x.type === "month").value; };
/** one payment as cents per month: a yearly plan is a twelfth */
export function monthlyCents(p){ const days = (ms(p.period_end) - ms(p.paid_at)) / 864e5; return days > YEARLY_OVER_DAYS || /year/i.test(p.product_id || "") ? p.amount_cents / 12 : +p.amount_cents; }
/** what's left of one row after the store's fee. Apple hands its cut back on a refund; Stripe keeps its fee. */
export function afterFees(p, appleRate = 0.85){ const a = +p.amount_cents || 0;
  if (p.source === "apple") return a * appleRate;
  return a > 0 ? Math.max(0, a - a * STRIPE_PCT - STRIPE_FIXED) : a; }

/** payments: rows of subscription_payments; status: rows of subscription_status; users: Map id -> {plan, real, founding} */
export function revenueBlock({payments = [], status = [], users = new Map(), nowMs = Date.now(), appleRate = 0.85, charging = false, from = null}){
  const month = monthOf(nowMs), inMonth = t => ms(t) > 0 && ms(t) <= nowMs && monthOf(ms(t)) === month;
  const out = u => !u || !u.real || u.founding || u.plan === "founding" || u.plan === "comp";
  const usd = p => String(p.currency || "USD").toUpperCase() === "USD";
  let test = 0, foundingCharged = new Set(); const rows = [];
  for (const p of payments){
    if (+p.test){ if (p.amount_cents > 0) test++; continue; }
    // a deleted account: the money was real, but there is no member left to count
    if (p.user_id){ const u = users.get(p.user_id); if (out(u)){ if (u && u.real && p.amount_cents > 0) foundingCharged.add(p.user_id); continue; } }
    rows.push(p);
  }
  const subs = new Map(), key = p => p.user_id + "|" + p.source;
  for (const p of rows) if (p.user_id){ const k = key(p); if (!subs.has(k)) subs.set(k, {user: p.user_id, source: p.source, last: null, first: Infinity, refundedAt: 0});
    const s = subs.get(k), t = ms(p.paid_at);
    if (p.amount_cents > 0){ if (!s.last || t > ms(s.last.paid_at)) s.last = p; s.first = Math.min(s.first, t); } else s.refundedAt = Math.max(s.refundedAt, t); }
  const stOf = new Map(), real = [];
  for (const s of status){ if (+s.test || out(users.get(s.user_id))) continue; real.push(s); const k = key(s), o = stOf.get(k);
    if (!o || ms(s.updated) > ms(o.updated)) stOf.set(k, s); }

  const by = {apple: {mrr: 0, paying: new Set()}, stripe: {mrr: 0, paying: new Set()}}, paying = new Set(), other = new Set(), yearly = new Set(), leaving = new Set(), firstPaid = new Map(), gone = new Map();
  for (const [k, s] of subs){ if (!s.last) continue; const st = stOf.get(k), end = ms(s.last.period_end), active = users.get(s.user).plan === "paid" && end > nowMs;
    firstPaid.set(s.user, Math.min(firstPaid.get(s.user) ?? Infinity, s.first));
    if (active){ paying.add(s.user); const b = by[s.source] || by.stripe; b.paying.add(s.user);
      if (usd(s.last)) b.mrr += monthlyCents(s.last); else other.add(s.user);
      if (monthlyCents(s.last) !== +s.last.amount_cents) yearly.add(s.user); }
    // a cancellation counts on the day renewal was turned off, or, if no store told us, the day the paid time ran out
    const cancelled = st && ms(st.cancelled_at) >= s.first ? ms(st.cancelled_at) : !active ? (s.refundedAt >= ms(s.last.paid_at) ? s.refundedAt : Math.min(end || nowMs, nowMs)) : 0;
    if (active && cancelled) leaving.add(s.user);
    if (cancelled) gone.set(s.user, Math.max(gone.get(s.user) || 0, cancelled)); else gone.set(s.user, Infinity); }

  // trials: running now, and what happened to the ones that ended
  const trials = {running: 0, finished: 0, became_paid: 0}, seen = new Map();
  for (const s of real) if (s.trial_started){ const o = seen.get(s.user_id); if (!o || ms(s.trial_started) < ms(o.trial_started)) seen.set(s.user_id, s); }
  for (const [u, s] of seen){ const paid = firstPaid.has(u) && firstPaid.get(u) >= ms(s.trial_started);
    if (paid || ms(s.trial_ends) <= nowMs){ trials.finished++; if (paid) trials.became_paid++; } else if (users.get(u).plan === "paid") trials.running++; else trials.finished++; }

  const money = L => { const g = {gross: 0, refunds: 0, net: 0, apple: 0, web: 0};
    for (const p of L.filter(usd)){ const n = afterFees(p, appleRate); if (p.amount_cents > 0) g.gross += +p.amount_cents; else g.refunds -= +p.amount_cents; g.net += n; g[p.source === "apple" ? "apple" : "web"] += n; }
    return {gross_cents: g.gross, refunds_cents: g.refunds, fees_cents: g.gross - g.refunds - Math.round(g.net), net_cents: Math.round(g.net), apple_net_cents: Math.round(g.apple), web_net_cents: Math.round(g.net) - Math.round(g.apple)}; };
  const R = x => Math.round(x), appleMrr = R(by.apple.mrr), mrr = R(by.apple.mrr + by.stripe.mrr);
  return {
    any: rows.some(p => p.amount_cents > 0), charging: !!charging, charging_from: from, month,
    mrr_cents: mrr, mrr_apple_cents: appleMrr, mrr_web_cents: mrr - appleMrr,
    paying: paying.size, paying_apple: by.apple.paying.size, paying_web: by.stripe.paying.size, paying_yearly: yearly.size,
    new_month: [...firstPaid.values()].filter(t => t <= nowMs && monthOf(t) === month).length,
    cancelled_month: [...gone.values()].filter(t => t !== Infinity && inMonth(new Date(t).toISOString())).length,
    leaving: leaving.size, trials,
    this_month: money(rows.filter(p => inMonth(p.paid_at))), all_time: money(rows),
    week: [0, 7].map(b => money(rows.filter(p => ms(p.paid_at) <= nowMs - b * 864e5 && ms(p.paid_at) > nowMs - (b + 7) * 864e5)).net_cents),   // after fees: the last 7 days, and the 7 before (HQ Home, Dec 31)
    apple_fee_pct: Math.round(100 * (1 - appleRate)),
    other_currency: other.size, founding_charged: foundingCharged.size, test_left_out: test};
}

/** reads the rows and builds the block; d = {REAL, FOUNDING_MAX, FOUNDING_END, charging, from} from api/worker.js */
export async function revenueState(env, d, nowMs = Date.now()){
  const all = async q => (await env.DB.prepare(q).all()).results || [];
  const [payments, status] = await Promise.all([
    all("SELECT user_id, source, product_id, amount_cents, currency, paid_at, period_end, test FROM subscription_payments"),
    all("SELECT user_id, source, test, trial_started, trial_ends, cancelled_at, updated FROM subscription_status")]);
  const users = new Map();
  if (payments.length || status.length){
    const cols = await all("SELECT u.id, u.plan, (" + d.REAL("u.") + ") AS is_real, (u.created < '" + d.FOUNDING_END + "' AND " + d.REAL("u.") +
      ") AS founding FROM users u " +
      "WHERE u.id IN (SELECT user_id FROM subscription_payments UNION SELECT user_id FROM subscription_status)");   // founding = free for life: the same rule as foundingNo(), numbered or not
    for (const u of cols) users.set(u.id, {plan: u.plan, real: !!u.is_real, founding: !!u.founding});
  }
  const r = Number(env.APPLE_NET_RATE), appleRate = r > 0 && r <= 1 ? r : 0.85;
  const block = revenueBlock({payments, status, users, nowMs, appleRate, charging: d.charging, from: d.from});
  return {...block, failed_charges: await failedCharges(env, d, nowMs).catch(() => null), pro_check: await paidCheckState(env).catch(() => null)};   // Dec 24: paid without Pro, and Pro left on (counts only)
}
