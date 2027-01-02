// Subscriptions, StoreKit 2 / App Store Server API & Notifications V2 JWS verification,
// Sign in with Apple ID token verification, creator referral free month + 30% commission math,
// and daily photo quota helpers. Behind PAYWALL_ENABLED (default OFF).

const enc = new TextEncoder();
const dec = new TextDecoder();

export const APPLE_BUNDLE_ID = "com.milesetapp.app";
export const APPLE_PRODUCTS = new Set(["mileset_monthly", "mileset_yearly"]);
export const FREE_FOOD_PHOTOS_PER_DAY = 1;
export const PAID_FOOD_PHOTOS_PER_DAY = 30;
export const FREE_COACH_PER_WEEK = 3;
export const FREE_HISTORY_DAYS = 30;
export const PRO_HISTORY_DAYS = 120;   // what the Pro screen promises ("Pro shows the last 120"): workouts, weight, lifts, food, check-ins, sleep
export const FREE_MAX_DEVICES = 1;
export const REFERRAL_FREE_DAYS = 30;
export const CREATOR_COMMISSION_RATE = 0.30;
export const CREATOR_COMMISSION_DAYS = 365;
// Apple Root CA - G3 SHA-256 fingerprint (hex lowercase)
export const APPLE_ROOT_G3_SHA256 = "63343abfb89a6a03ebb57e9b3f5fa7be7c4f5c756f3017b3a8c488c3653e9179";

/* The paywall is on when PAYWALL_ENABLED says so, or once the PAYWALL_FROM date has passed (Dec 21, 2026, Matthew: charging
   for new members starts Jan 1 by date; Founding 100 members stay free for life through foundingNo). PAYWALL_ENABLED "off"
   (or "0") keeps it off even after that date, as an emergency stop. */
export const paywallOn = (env, now = Date.now()) => {
  if (!env) return false;
  const v = String(env.PAYWALL_ENABLED || "").toLowerCase();
  if (v === "1" || v === "true") return true;
  if (v === "0" || v === "off") return false;
  const from = Date.parse(env.PAYWALL_FROM || "");
  return Number.isFinite(from) && now >= from;
};

const unb64url = s => {
  const b = String(s || "").replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(String(s || "").length / 4) * 4, "=");
  return Uint8Array.from(atob(b), c => c.charCodeAt(0));
};
const unb64 = s => Uint8Array.from(atob(String(s || "").replace(/\s+/g, "")), c => c.charCodeAt(0));
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");

/* ---------- minimal ASN.1 DER reader for X.509 x5c ECDSA P-256 verification ---------- */
function derRead(bytes, off = 0){
  if (off >= bytes.length) throw new Error("asn1_eof");
  const tag = bytes[off++];
  let len = bytes[off++];
  if (len & 0x80){
    const n = len & 0x7f;
    if (!n || n > 4 || off + n > bytes.length) throw new Error("asn1_len");
    len = 0;
    for (let i = 0; i < n; i++) len = (len << 8) | bytes[off++];
  }
  const end = off + len;
  if (end > bytes.length) throw new Error("asn1_bounds");
  return {tag, hdrStart: off - (len >= 128 ? (bytes[off - 1] >= 0 ? 3 : 2) : 2), start: off, end, data: bytes.subarray(off, end)};
}

function derChildren(bytes, start, end){
  const list = [];
  let p = start;
  while (p < end){
    const s0 = p;
    const node = derRead(bytes, p);
    list.push({...node, raw: bytes.subarray(s0, node.end), rawStart: s0});
    p = node.end;
  }
  return list;
}

// Parse an X.509 certificate into {tbsRaw, sigAlgOid, sigBytes, spkiRaw}
function parseX509Cert(der){
  const root = derRead(der, 0);
  if (root.tag !== 0x30) throw new Error("x509_root");
  const top = derChildren(der, root.start, root.end);
  if (top.length < 3) throw new Error("x509_parts");
  const tbs = top[0], sigBit = top[2];
  if (sigBit.tag !== 0x03 || sigBit.data.length < 2) throw new Error("x509_sigbits");
  const fields = derChildren(der, tbs.start, tbs.end);
  let idx = 0;
  if (fields[0] && fields[0].tag === 0xa0) idx++; // optional [0] version
  // serialNumber(0), signature(1), issuer(2), validity(3), subject(4), subjectPublicKeyInfo(5)
  const spki = fields[idx + 5];
  if (!spki || spki.tag !== 0x30) throw new Error("x509_spki");
  // Dec 14: keep r and s as numbers; their padded size depends on the signer's curve (Apple's root is P-384)
  const derSig = sigBit.data.subarray(1); // skip unused-bits byte
  const sigSeq = derRead(derSig, 0);
  if (sigSeq.tag !== 0x30) throw new Error("x509_ecdsa_seq");
  const rs = derChildren(derSig, sigSeq.start, sigSeq.end);
  if (rs.length !== 2) throw new Error("x509_ecdsa_rs");
  const sigAlg = derChildren(der, top[1].start, top[1].end)[0];
  return {tbsRaw: tbs.raw, spkiRaw: spki.raw, rs: rs.map(x => x.data), sigAlgHex: sigAlg ? hex(sigAlg.data) : "", tbsHex: hex(tbs.raw)};
}

// OIDs, hex of the DER content bytes
const OID_P256 = "2a8648ce3d030107", OID_P384 = "2b81040022";
const OID_ECDSA_SHA256 = "2a8648ce3d040302", OID_ECDSA_SHA384 = "2a8648ce3d040303";
// Apple's marker extensions: leaf = App Store receipt signing, intermediate = Apple WWDR. Apple's own library checks both, so a
// certificate Apple issued for something else (whose key a developer may hold) can't sign a receipt.
const OID_APPLE_RECEIPT_LEAF = "060a2a864886f76364060b01", OID_APPLE_WWDR_INTERMEDIATE = "060a2a864886f76364060201";

function curveOf(spkiRaw){
  const h = hex(spkiRaw);
  if (h.includes(OID_P384)) return {name: "P-384", size: 48};
  if (h.includes(OID_P256)) return {name: "P-256", size: 32};
  throw new Error("x509_curve");
}
function p1363(rs, size){
  const out = new Uint8Array(size * 2);
  for (let i = 0; i < 2; i++){
    let v = rs[i];
    while (v.length > size && v[0] === 0) v = v.subarray(1);
    if (v.length > size) throw new Error("x509_ecdsa_len");
    out.set(v, i * size + (size - v.length));
  }
  return out;
}
async function importEcSpki(spkiRaw){
  return crypto.subtle.importKey("spki", spkiRaw, {name: "ECDSA", namedCurve: curveOf(spkiRaw).name}, false, ["verify"]);
}
async function importP256Spki(spkiRaw){
  if (curveOf(spkiRaw).name !== "P-256") throw new Error("x509_leaf_curve");
  return crypto.subtle.importKey("spki", spkiRaw, {name: "ECDSA", namedCurve: "P-256"}, false, ["verify"]);
}

async function verifyX509Chain(x5cB64, expectedRootSha256, allowXcodeRoot, appleShape){
  if (!Array.isArray(x5cB64) || x5cB64.length < 1) throw new Error("missing_x5c");
  const ders = x5cB64.map(unb64);
  const certs = ders.map(parseX509Cert);
  // Check each child certificate is signed by its parent in x5c
  for (let i = 0; i < certs.length - 1; i++){
    const parentKey = await importEcSpki(certs[i + 1].spkiRaw);
    const hash = certs[i].sigAlgHex === OID_ECDSA_SHA384 ? "SHA-384" : certs[i].sigAlgHex === OID_ECDSA_SHA256 ? "SHA-256" : null;
    if (!hash) throw new Error("x509_sig_alg");
    const ok = await crypto.subtle.verify({name: "ECDSA", hash}, parentKey, p1363(certs[i].rs, curveOf(certs[i + 1].spkiRaw).size), certs[i].tbsRaw);
    if (!ok) throw new Error("x5c_chain_invalid");
  }
  const topDer = ders[ders.length - 1];
  const topFp = hex(await crypto.subtle.digest("SHA-256", topDer));
  if (expectedRootSha256 && topFp === expectedRootSha256.toLowerCase()){
    // Apple's real chain is exactly receipt-signing leaf, WWDR intermediate, root (Dec 14)
    if (appleShape && (certs.length !== 3 ||
      !certs[0].tbsHex.includes(OID_APPLE_RECEIPT_LEAF) || !certs[1].tbsHex.includes(OID_APPLE_WWDR_INTERMEDIATE))) throw new Error("x5c_not_apple_receipt");
    return certs[0];
  }
  if (allowXcodeRoot) return certs[0];
  throw new Error("x5c_root_untrusted");
}

/* ---------- Verify StoreKit 2 JWS & App Store Server Notifications V2 JWS ---------- */
export async function verifyAppleJws(jws, env = {}){
  const raw = String(jws || "").trim();
  const parts = raw.split(".");
  if (parts.length !== 3 || raw.length > 32768) throw new Error("bad_jws_format");
  let header, payload;
  try {
    header = JSON.parse(dec.decode(unb64url(parts[0])));
    payload = JSON.parse(dec.decode(unb64url(parts[1])));
  } catch { throw new Error("bad_jws_json"); }
  if (!header || !payload) throw new Error("bad_jws_empty");

  // Unit-test fast path ONLY when explicitly opted in via env flag (never set in Cloudflare prod)
  if (env.ALLOW_TEST_APPLE_JWS === "1" && header.alg === "none"){
    return {header, payload};
  }
  if (header.alg !== "ES256") throw new Error("bad_jws_alg");

  const allowXcode = env.APPLE_ALLOW_XCODE === "1" && (payload.environment === "Xcode" || (payload.data && payload.data.environment === "Xcode"));
  const rootPin = env.APPLE_TEST_ROOT_SHA256 || APPLE_ROOT_G3_SHA256;
  // the Apple shape check is always on with Apple's own root; tests with their own root can turn it on (APPLE_TEST_SHAPE)
  const appleShape = !env.APPLE_TEST_ROOT_SHA256 || env.APPLE_TEST_SHAPE === "1";
  const leaf = await verifyX509Chain(header.x5c, rootPin, allowXcode, appleShape);
  const leafKey = await importP256Spki(leaf.spkiRaw);
  const sig = unb64url(parts[2]);
  const signed = enc.encode(parts[0] + "." + parts[1]);
  const ok = await crypto.subtle.verify({name: "ECDSA", hash: "SHA-256"}, leafKey, sig, signed);
  if (!ok) throw new Error("bad_jws_signature");
  return {header, payload};
}

export function cleanReferralCode(raw){
  const s = String(raw || "").trim().toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 40);
  return s || null;
}

export function referralExpiryIso(createdIso){
  const ms = Date.parse(createdIso || "") || Date.now();
  return new Date(ms + REFERRAL_FREE_DAYS * 864e5).toISOString();
}

// Strava is not in this list (Dec 21, 2026): its API Policy 5.8 doesn't let an app charge for access to Strava, so connecting it is free
// for everyone, it never uses the Free plan's one device spot and it is never paused.
export async function connectedDevicesFor(env, userId){
  const q = async (sql, ...args) => { try { return (await env.DB.prepare(sql).bind(...args).all()).results || []; } catch(e){ return []; } };
  const [g, d, ik, hk] = await Promise.all([
    q("SELECT connected AS at FROM garmin_links WHERE user_id = ?", userId),
    q("SELECT provider, connected AS at FROM device_links WHERE user_id = ?", userId),
    q("SELECT created AS at FROM import_keys WHERE user_id = ?", userId),
    q("SELECT MIN(updated) AS at FROM health_daily WHERE user_id = ? AND source = 'apple'", userId)
  ]);
  const list = [];
  if (g[0]) list.push({id: "garmin", at: g[0].at || "9999"});
  for (const r of d) if (r && r.provider) list.push({id: r.provider, at: r.at || "9999"});
  const appleAt = [ik[0] && ik[0].at, hk[0] && hk[0].at].filter(Boolean).sort()[0];
  if (ik[0] || (hk[0] && hk[0].at)) list.push({id: "apple", at: appleAt || "9999"});
  list.sort((a, b) => (a.at || "9999").localeCompare(b.at || "9999") || a.id.localeCompare(b.id));
  return {list, primary: list[0] ? list[0].id : null};
}

/* free access that is running now. Once its end date has passed, a payment has to be able to turn Pro on (Dec 24: it was ignored,
   because the account still said "comp"). */
export const compNow = (user, nowMs = Date.now()) => !!user && (user.plan === "comp" || user.source === "comp") && (!user.expires_at || Date.parse(user.expires_at) > nowMs);

export function entitlementOf(env, user, foundingNo = null){
  const on = paywallOn(env);
  if (!user) return {tier: "free", active: false, paid: false, source: null, expires_at: null, trial: false, founding_no: null, paywall: on};
  // 0: joined before Jan 1, 2027 but after the 100 founding spots (foundingNo in worker.js). Free for life, whatever the account row says
  if (foundingNo === 0 && user.plan !== "founding"){
    return {
      tier: "comp", active: true, paid: true, source: "early",
      expires_at: null, trial: false, founding_no: null,
      referral_code: user.referral_code || null, referral_free_until: user.referral_free_until || null,
      paywall: on
    };
  }
  if (foundingNo != null || user.plan === "founding"){
    return {
      tier: "founding", active: true, paid: true, source: "founding",
      expires_at: null, trial: false, founding_no: foundingNo || null,
      referral_code: user.referral_code || null, referral_free_until: user.referral_free_until || null,
      paywall: on
    };
  }
  const nowMs = Date.now();
  if (compNow(user, nowMs)){
    return {
      tier: "comp", active: true, paid: true, source: "comp",
      expires_at: user.expires_at || null, trial: false, founding_no: null,
      comp_note: user.comp_note || null,
      referral_code: user.referral_code || null, referral_free_until: user.referral_free_until || null,
      paywall: on
    };
  }
  const paidExp = user.expires_at ? Date.parse(user.expires_at) : null;
  if (user.plan === "paid" && (!paidExp || paidExp > nowMs)){
    return {
      tier: "paid", active: true, paid: true, source: user.source || "apple",
      expires_at: user.expires_at || null, trial: !!user.trial, founding_no: null,
      referral_code: user.referral_code || null, referral_free_until: user.referral_free_until || null,
      paywall: on
    };
  }
  const refExp = user.referral_free_until ? Date.parse(user.referral_free_until) : null;
  if (refExp && refExp > nowMs){
    return {
      tier: "referral", active: true, paid: true, source: "referral",
      expires_at: user.referral_free_until, trial: false, founding_no: null,
      referral_code: user.referral_code || null, referral_free_until: user.referral_free_until,
      paywall: on
    };
  }
  return {
    tier: "free", active: false, paid: false, source: user.source || null,
    expires_at: user.expires_at || null, trial: false, founding_no: null,
    referral_code: user.referral_code || null, referral_free_until: user.referral_free_until || null,
    paywall: on
  };
}

export function computeCommission({userCreated, referralCode, source, grossCents, paidAt, appleNetRate = 0.85}){
  if (!referralCode || !grossCents || grossCents <= 0){
    return {netCents: 0, commissionCents: 0, eligible: false};
  }
  const createdMs = Date.parse(userCreated || "");
  const paidMs = Date.parse(paidAt || "") || Date.now();
  const eligible = !createdMs || (paidMs - createdMs) <= CREATOR_COMMISSION_DAYS * 864e5;
  const netRate = source === "apple" ? appleNetRate : 0.97;
  const netCents = Math.round(grossCents * netRate);
  const commissionCents = eligible ? Math.round(netCents * CREATOR_COMMISSION_RATE) : 0;
  return {netCents, commissionCents, eligible};
}

export async function recordSubscriptionPayment(env, {id, user, txId, source, productId, grossCents, currency = "USD", paidAt, periodEnd, isTrial, test = false}){
  if (isTrial || !grossCents || grossCents <= 0 || !txId) return null;
  const referralCode = user && user.referral_code ? String(user.referral_code) : null;
  const netRate = Number(env.APPLE_NET_RATE) > 0 && Number(env.APPLE_NET_RATE) <= 1 ? Number(env.APPLE_NET_RATE) : 0.85;
  const {netCents, commissionCents, eligible} = computeCommission({
    userCreated: user && user.created, referralCode, source, grossCents, paidAt, appleNetRate: netRate
  });
  await env.DB.prepare(
    "INSERT OR IGNORE INTO subscription_payments (id, user_id, tx_id, source, product_id, referral_code, amount_cents, net_cents, currency, commission_cents, commission_eligible, paid_at, period_end, created, test) " +
    "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
  ).bind(
    id, user ? user.id : null, String(txId), source, productId || null, referralCode,
    Math.round(grossCents), netCents, String(currency || "USD").slice(0, 8),
    commissionCents, eligible ? 1 : 0, paidAt, periodEnd || null, new Date().toISOString(), test ? 1 : 0
  ).run();
  return {netCents, commissionCents, eligible};
}

export async function recordSubscriptionRefund(env, {id, user, txId, originalTxId = null, source, productId = null, refundCents = 0, currency = "USD", paidAt, periodEnd = null, test = false}){
  if (!txId) return null;
  const orig = originalTxId
    ? await env.DB.prepare("SELECT product_id, referral_code, amount_cents, net_cents, currency, commission_cents, commission_eligible FROM subscription_payments WHERE tx_id = ? LIMIT 1").bind(String(originalTxId)).first().catch(() => null)
    : null;
  const gross = Math.round(Math.abs(Number(refundCents || (orig && orig.amount_cents) || 0)));
  if (!gross) return null;
  const refCode = (orig && orig.referral_code) || (user && user.referral_code) || null;
  const pId = productId || (orig && orig.product_id) || null;
  const netRate = Number(env.APPLE_NET_RATE) > 0 && Number(env.APPLE_NET_RATE) <= 1 ? Number(env.APPLE_NET_RATE) : 0.85;
  let netCents, commissionCents, eligible;
  if (orig && orig.amount_cents > 0 && gross >= orig.amount_cents){
    netCents = orig.net_cents;
    commissionCents = orig.commission_cents;
    eligible = !!orig.commission_eligible;
  } else {
    ({netCents, commissionCents, eligible} = computeCommission({
      userCreated: user && user.created, referralCode: refCode, source, grossCents: gross, paidAt, appleNetRate: netRate
    }));
  }
  await env.DB.prepare(
    "INSERT INTO subscription_payments (id, user_id, tx_id, source, product_id, referral_code, amount_cents, net_cents, currency, commission_cents, commission_eligible, paid_at, period_end, created, test) " +
    "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) " +
    // once per refund; one Apple reversed (set to 0 below) and then refunded again counts again
    "ON CONFLICT (tx_id) DO UPDATE SET amount_cents = excluded.amount_cents, net_cents = excluded.net_cents, commission_cents = excluded.commission_cents, paid_at = excluded.paid_at WHERE subscription_payments.amount_cents = 0"
  ).bind(
    id, user ? user.id : null, "refund:" + String(txId), source, pId, refCode,
    -gross, -Math.abs(netCents), String((orig && orig.currency) || currency || "USD").slice(0, 8),
    -Math.abs(commissionCents), eligible ? 1 : 0, paidAt || new Date().toISOString(), periodEnd, new Date().toISOString(), test ? 1 : 0
  ).run();
  return {amountCents: -gross, netCents: -Math.abs(netCents), commissionCents: -Math.abs(commissionCents)};
}

/** Apple reversed a refund (the member withdrew it): the money stayed with us, so the refund line counts for nothing. */
export const undoSubscriptionRefund = (env, txId) => txId ? env.DB.prepare("UPDATE subscription_payments SET amount_cents = 0, net_cents = 0, commission_cents = 0 WHERE tx_id = ?").bind("refund:" + String(txId)).run() : null;

// Parse price from StoreKit 2 JWS transaction payload (milliunits in price, or known USD catalog fallback)
/** Apple marks sandbox, TestFlight and App Review purchases in the signed transaction; none of them is real money */
export const isTestTx = tx => !!(tx && tx.environment && tx.environment !== "Production");

/* HQ Revenue (Dec 21): a subscription's trial dates and the day renewal was turned off (api/revenue.mjs). It only
   keeps a record: it never changes what a member can use, and a failure here never stops a purchase or a webhook.
   cancelledAt: a time = renewal is off (the first one is kept), null = it's on again, left out = no change. */
export async function noteSubscription(env, {subId, userId, source, test = false, trialStarted = null, trialEnds = null, cancelledAt, strict = false}){
  if (!subId || !userId) return;
  const id = source + ":" + subId, t = new Date().toISOString();
  const set = cancelledAt === undefined ? "cancelled_at" : cancelledAt === null ? "NULL" : "COALESCE(cancelled_at, excluded.cancelled_at)";
  try {
    await env.DB.prepare("INSERT INTO subscription_status (sub_id, user_id, source, test, trial_started, trial_ends, cancelled_at, updated) VALUES (?, ?, ?, ?, ?, ?, ?, ?) " +
      "ON CONFLICT (sub_id) DO UPDATE SET user_id = excluded.user_id, test = excluded.test, trial_started = COALESCE(trial_started, excluded.trial_started), " +
      "trial_ends = COALESCE(excluded.trial_ends, trial_ends), cancelled_at = " + set + ", updated = excluded.updated")
      .bind(id, userId, source, test ? 1 : 0, trialStarted, trialEnds, cancelledAt || null, t).run();
  } catch(e){ if (strict) throw e; console.log("subscription_status", e && e.message); }   // strict: a store message, which the store sends again if it fails
}

export function txGrossCents(tx){
  if (tx && typeof tx.price === "number" && tx.price >= 0) return Math.round(tx.price / 10); // Apple sends price in milliunits
  if (tx && tx.offerType === 1) return 0; // intro free trial
  if (tx && tx.productId === "mileset_monthly") return 1299;
  if (tx && tx.productId === "mileset_yearly") return 7999;
  return 0;
}

// Verify an Apple Sign In identityToken JWT (RS256 against Apple's JWKS)
let appleKeysCache = {at: 0, keys: []};
export async function verifyAppleIdToken(env, idToken){
  const raw = String(idToken || "").trim();
  const parts = raw.split(".");
  if (parts.length !== 3 || raw.length > 8192) throw new Error("apple_bad_token");
  let head, claims;
  try {
    head = JSON.parse(dec.decode(unb64url(parts[0])));
    claims = JSON.parse(dec.decode(unb64url(parts[1])));
  } catch { throw new Error("apple_bad_json"); }
  if (head.alg !== "RS256" || typeof head.kid !== "string") throw new Error("apple_bad_alg");
  if (!appleKeysCache.keys.some(k => k.kid === head.kid) || Date.now() - appleKeysCache.at > 3600e3){
    const r = await fetch(env.APPLE_KEYS_URL || "https://appleid.apple.com/auth/keys");
    if (r.ok){
      const j = await r.json().catch(() => ({}));
      if (Array.isArray(j.keys)) appleKeysCache = {at: Date.now(), keys: j.keys};
    }
  }
  const jwk = appleKeysCache.keys.find(k => k.kid === head.kid && k.kty === "RSA");
  if (!jwk) throw new Error("apple_key_not_found");
  const key = await crypto.subtle.importKey("jwk", {kty: "RSA", n: jwk.n, e: jwk.e, alg: "RS256", ext: true}, {name: "RSASSA-PKCS1-v1_5", hash: "SHA-256"}, false, ["verify"]);
  const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, unb64url(parts[2]), enc.encode(parts[0] + "." + parts[1]));
  const t = Date.now() / 1000;
  const auds = String(env.APPLE_CLIENT_IDS || env.APPLE_BUNDLE_ID || APPLE_BUNDLE_ID).split(",").map(x => x.trim()).filter(Boolean);
  if (!ok || claims.iss !== "https://appleid.apple.com" || !auds.includes(claims.aud) || !(claims.exp > t) || !claims.sub){
    throw new Error("apple_claims_invalid");
  }
  return claims;
}

/* ---------- Stripe Checkout, Customer Portal & Webhook Signature Verification ---------- */
function safeHexEq(a, b){
  const sa = String(a || "").toLowerCase(), sb = String(b || "").toLowerCase();
  if (sa.length !== sb.length || !sa.length) return false;
  let d = 0;
  for (let i = 0; i < sa.length; i++) d |= sa.charCodeAt(i) ^ sb.charCodeAt(i);
  return d === 0;
}

export async function verifyStripeSignature(rawBody, sigHeader, secret, nowSec = Math.floor(Date.now() / 1000)){
  if (!secret || !sigHeader || typeof rawBody !== "string") return false;
  const parts = String(sigHeader).split(",").map(x => x.trim());
  const tPart = parts.find(p => p.startsWith("t="));
  const v1Parts = parts.filter(p => p.startsWith("v1=")).map(p => p.slice(3));
  if (!tPart || !v1Parts.length) return false;
  const ts = parseInt(tPart.slice(2), 10);
  if (!Number.isFinite(ts) || Math.abs(nowSec - ts) > 300) return false;
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), {name: "HMAC", hash: "SHA-256"}, false, ["sign"]);
  const mac = hex(await crypto.subtle.sign("HMAC", key, enc.encode(ts + "." + rawBody)));
  return v1Parts.some(v => safeHexEq(v, mac));
}

export async function stripePost(env, apiPath, formObj, method = "POST"){
  if (!env.STRIPE_SECRET_KEY) throw new Error("stripe_not_configured");
  const base = String(env.STRIPE_API_BASE || "https://api.stripe.com").replace(/\/+$/, "");
  const body = new URLSearchParams();
  for (const [k, v] of Object.entries(formObj || {})){
    if (v !== undefined && v !== null) body.set(k, String(v));
  }
  const get = method === "GET", q = body.toString();
  const r = await fetch(base + apiPath + (get && q ? "?" + q : ""), {
    method,
    headers: {
      Authorization: "Bearer " + env.STRIPE_SECRET_KEY,
      "Content-Type": "application/x-www-form-urlencoded"
    },
    ...(get ? {} : {body: q}),
    signal: AbortSignal.timeout(15000)
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error((j.error && j.error.message) || ("stripe_http_" + r.status)), {code: (j.error && j.error.code) || null, http: r.status});
  return j;
}

/* Stripe moved these fields in its March 2025 version ("basil"), and an account sends events in its own version, so both places are
   read: a subscription's end date sits on its items, an invoice line's price under pricing.price_details. (Dec 23, tests/pay_practice.mjs) */
const isoSec = s => s ? new Date(s * 1000).toISOString() : null;
export function stripeSubEnd(sub){
  const items = (sub && sub.items && sub.items.data) || [];
  return isoSec((sub && sub.current_period_end) || Math.max(0, ...items.map(x => +x.current_period_end || 0)));
}
export function stripeInvoiceLine(inv){
  const lines = (inv && inv.lines && Array.isArray(inv.lines.data) && inv.lines.data) || [], end = l => +(l.period && l.period.end) || 0;
  const l = lines.reduce((a, b) => a && end(a) >= end(b) ? a : b, null);   // a plan change adds a line for the old plan: the one that runs longest is the new one
  const pd = l && l.pricing && l.pricing.price_details;
  return {end: l ? isoSec(end(l)) : null, price: String((l && l.price && l.price.id) || (pd && pd.price) || "stripe")};
}
/* a subscription Stripe still runs (a trial, a paid plan, or a card it is still trying), so nobody can end up paying twice */
export async function stripeRunning(env, customerId){
  if (!customerId) return false;
  const j = await stripePost(env, "/v1/subscriptions", {customer: customerId, status: "all", limit: 20}, "GET").catch(e => { if (e.code === "resource_missing") return {data: []}; throw e; });
  return (j.data || []).some(s => ["trialing", "active", "past_due", "unpaid", "paused"].includes(s.status));
}
/* Stripe's charge.refunded carries the total given back so far on that charge, so a second part refund counts only what is new */
export async function stripeRefundPart(env, userId, charge){
  const id = String(charge.id || ""), total = Number(charge.amount_refunded || charge.amount || 0);
  const had = id ? await env.DB.prepare("SELECT COALESCE(SUM(-amount_cents), 0) AS n FROM subscription_payments WHERE tx_id = ? OR substr(tx_id, 1, ?) = ?").bind("refund:" + id, id.length + 8, "refund:" + id + ":").first().catch(() => null) : null;
  const before = Number(had && had.n) || 0;
  const paid = charge.invoice ? null : await env.DB.prepare("SELECT tx_id FROM subscription_payments WHERE user_id = ? AND source = 'stripe' AND amount_cents = ? ORDER BY paid_at DESC LIMIT 1").bind(userId, Number(charge.amount || 0)).first().catch(() => null);
  return {cents: Math.max(0, total - before), txId: before ? id + ":" + total : id, originalTxId: paid && paid.tx_id || null};
}

/* ---------- Sign in with Apple Client Secret, Code Exchange & Token Revocation (App Store 5.1.1(v)) ---------- */
const b64url = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

export async function signAppleClientSecret(env, nowSec = Math.floor(Date.now() / 1000)){
  const teamId = String((env && env.APPLE_TEAM_ID) || "").trim();
  const keyId = String((env && env.APPLE_KEY_ID) || "").trim();
  const pem = String((env && env.APPLE_SIGNIN_PRIVATE_KEY) || "").replace(/\\n/g, "\n").trim();
  const clientId = String((env && (env.APPLE_CLIENT_ID || env.APPLE_BUNDLE_ID)) || APPLE_BUNDLE_ID).trim();
  if (!teamId || !keyId || !pem || !clientId) return null;
  const der = unb64(pem.replace(/-----BEGIN PRIVATE KEY-----/g, "").replace(/-----END PRIVATE KEY-----/g, "").replace(/\s+/g, ""));
  const key = await crypto.subtle.importKey("pkcs8", der, {name: "ECDSA", namedCurve: "P-256"}, false, ["sign"]);
  const head = b64url(enc.encode(JSON.stringify({alg: "ES256", kid: keyId, typ: "JWT"})));
  const claims = b64url(enc.encode(JSON.stringify({iss: teamId, iat: nowSec, exp: nowSec + 300, aud: "https://appleid.apple.com", sub: clientId})));
  const signingInput = head + "." + claims;
  const sig = await crypto.subtle.sign({name: "ECDSA", hash: "SHA-256"}, key, enc.encode(signingInput));
  return signingInput + "." + b64url(sig);
}

export async function exchangeAppleAuthCode(env, authorizationCode){
  const code = String(authorizationCode || "").trim();
  if (!code) return null;
  const clientSecret = await signAppleClientSecret(env).catch(() => null);
  if (!clientSecret) return null;
  const clientId = String((env && (env.APPLE_CLIENT_ID || env.APPLE_BUNDLE_ID)) || APPLE_BUNDLE_ID).trim();
  const body = new URLSearchParams({client_id: clientId, client_secret: clientSecret, code, grant_type: "authorization_code"});
  const r = await fetch(env.APPLE_TOKEN_URL || "https://appleid.apple.com/auth/token", {
    method: "POST",
    headers: {"Content-Type": "application/x-www-form-urlencoded"},
    body: body.toString(),
    signal: AbortSignal.timeout(10000)
  }).catch(() => null);
  if (!r || !r.ok) return null;
  const j = await r.json().catch(() => ({}));
  return typeof j.refresh_token === "string" && j.refresh_token ? j.refresh_token : null;
}

export async function revokeAppleToken(env, token, tokenTypeHint = "refresh_token"){
  const tok = String(token || "").trim();
  if (!tok) return {ok: false, skipped: true};
  const clientSecret = await signAppleClientSecret(env).catch(() => null);
  if (!clientSecret) return {ok: false, skipped: true};
  const clientId = String((env && (env.APPLE_CLIENT_ID || env.APPLE_BUNDLE_ID)) || APPLE_BUNDLE_ID).trim();
  const body = new URLSearchParams({client_id: clientId, client_secret: clientSecret, token: tok, token_type_hint: tokenTypeHint});
  const r = await fetch(env.APPLE_REVOKE_URL || "https://appleid.apple.com/auth/revoke", {
    method: "POST",
    headers: {"Content-Type": "application/x-www-form-urlencoded"},
    body: body.toString(),
    signal: AbortSignal.timeout(10000)
  }).catch(() => null);
  return {ok: !!(r && r.ok), status: r ? r.status : 0};
}
