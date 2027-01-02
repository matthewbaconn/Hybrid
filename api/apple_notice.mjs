// What an App Store subscription is worth right now, worked out from everything Apple has signed about it (Jan 1, 2027).
// Apple resends, sends late and sends out of order, so one message alone must never decide: each one is written down
// (apple_notices, migration 0090) and the answer comes from all of them, in the order Apple SIGNED them.
//   grant   this purchase opens Pro until period_end (bought, renewed, upgraded, or Apple still retrying the card)
//   end     this purchase's time (and any earlier one's) ran out: closes what was signed before it, never a newer purchase
//   revoke  this one purchase was refunded or taken back
//   restore Apple reversed that refund
// Tested by tests/apple_notices.mjs.

const PAID = new Set(["SUBSCRIBED", "DID_RENEW", "OFFER_REDEEMED"]);
const iso = ms => ms ? new Date(ms).toISOString() : null;
export const txSub = tx => String(tx.originalTransactionId || tx.transactionId || "");
const isUpgrade = (kind, subtype) => kind === "DID_CHANGE_RENEWAL_PREF" && subtype === "UPGRADE";   // monthly to yearly starts, and is charged, at once

/** Apple charged for this purchase */
export const isPaidNotice = (kind, subtype) => PAID.has(kind) || isUpgrade(kind, subtype);

/** what one message does to access; null = nothing */
export function effectOf(kind, subtype){
  if (isPaidNotice(kind, subtype) || kind === "RENEWAL_EXTENDED" || (kind === "DID_FAIL_TO_RENEW" && subtype === "GRACE_PERIOD")) return "grant";
  if (kind === "EXPIRED" || kind === "GRACE_PERIOD_EXPIRED") return "end";
  if (kind === "REFUND" || kind === "REVOKE") return "revoke";
  return kind === "REFUND_REVERSED" ? "restore" : null;
}

/** how much of the price went back: Apple's revocationPercentage is in thousandths of a percent and only there for a part refund */
export function refundCents(tx, grossCents){
  const p = Number(tx && tx.revocationPercentage);
  return p > 0 && p < 100000 ? Math.round(grossCents * p / 100000) : grossCents;
}

/** rows of one subscription -> {open, end, trial}. end null with open = no end date. */
export function accessFrom(rows, nowMs = Date.now()){
  const L = rows.map((r, i) => ({...r, i})).sort((a, b) => a.signed_ms - b.signed_ms || a.i - b.i), revoked = new Map(), ends = []; let best = null;
  L.forEach((r, n) => { if (r.effect === "end") ends.push({n, tx: r.tx_id, t: Date.parse(r.period_end) || 0}); else if (r.effect === "revoke") revoked.set(r.tx_id, true); else if (r.effect === "restore") revoked.set(r.tx_id, false); });
  // an upgrade replaces the running month: Apple pays back the rest of it, so it isn't there to fall back on
  L.forEach((r, n) => { if (isUpgrade(r.kind, r.subtype)) ends.push({n, tx: null, t: Infinity}); });
  L.forEach((r, n) => {
    if ((r.effect !== "grant" && r.effect !== "restore") || revoked.get(r.tx_id)) return;
    const t = r.period_end ? Date.parse(r.period_end) : Infinity;
    if (ends.some(e => e.n > n && (e.tx === r.tx_id || t <= e.t))) return;
    if (!best || t > best.t) best = {t, end: r.period_end || null, trial: !!r.trial};
  });
  return best ? {open: best.t > nowMs, end: best.end, trial: best.trial} : {open: false, end: null, trial: false};
}

const save = (env, r) => env.DB.prepare("INSERT OR IGNORE INTO apple_notices (id, sub_id, tx_id, kind, subtype, product_id, effect, period_end, trial, signed_ms, received, test) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
  .bind(r.id, r.sub, r.tx, r.kind, r.subtype || null, r.product || null, r.effect, r.end, r.trial ? 1 : 0, r.signed, new Date().toISOString(), r.test ? 1 : 0).run();
const rowsOf = async (env, sub) => (await env.DB.prepare("SELECT tx_id, kind, subtype, effect, period_end, trial, signed_ms FROM apple_notices WHERE sub_id = ? ORDER BY signed_ms, rowid").bind(sub).all()).results || [];
const base = (tx, test) => ({sub: txSub(tx), tx: String(tx.transactionId || txSub(tx)), product: tx.productId, trial: !tx.revocationDate && tx.offerType === 1, test});

/** Apple's own message. graceEnds (ms) comes from the signed renewal info. Throws if it can't be kept, so Apple sends it again.
    newest = no renewal on/off, charge or end signed later is already known, so this one may set HQ's renewal notes. */
export async function noteNotice(env, {uuid, kind, subtype, signedMs, tx, graceEnds = null, test}){
  const b = base(tx, test), grace = kind === "DID_FAIL_TO_RENEW" && subtype === "GRACE_PERIOD";
  await save(env, {...b, id: "apple:" + (uuid || [b.tx, kind, signedMs].join(":")), kind, subtype, effect: effectOf(kind, subtype), end: iso((grace && graceEnds) || tx.expiresDate), signed: signedMs});
  const rows = await rowsOf(env, b.sub);
  const says = r => r.effect || r.kind === "DID_CHANGE_RENEWAL_STATUS" || r.kind === "DID_FAIL_TO_RENEW";
  return {...accessFrom(rows), newest: !rows.some(r => r.kind !== "APP" && says(r) && r.signed_ms > signedMs)};
}

/** The purchase an iPhone handed over, once per purchase (and once more if it comes back refunded). */
export async function noteFromApp(env, tx, test){
  const b = base(tx, test), back = !!tx.revocationDate;
  await save(env, {...b, id: "app:" + b.tx + (back ? ":back" : ""), kind: "APP", effect: back ? "revoke" : "grant", end: iso(tx.expiresDate), signed: +tx.signedDate || +(back ? tx.revocationDate : tx.purchaseDate) || Date.now()});
  return accessFrom(await rowsOf(env, b.sub));
}
