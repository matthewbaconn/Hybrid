/* What HQ's Money, Home and App pages need beyond the revenue block (Dec 31, 2026, Boss: "yes build this in hq and add whatever else you think").
   - bills: the regular bills the owner types in himself. The amounts live only in the database, never in this public repo.
   - failed charges: when a renewal didn't go through, from Apple's and Stripe's own messages, until a payment works.
   - followUps: who that was, and who cancelled. Names and emails, so it is read by the owner-only /api/admin/hq-money alone.
   - week: the main numbers for the 7 days before this week, so HQ can say up or down.
   - store: the App Store's public page for Mileset (US): rating, ratings, version, newest reviews. Free, read every 3 hours by the cron.
   Everything in /api/hq-state is a count or a total. tests/hq_money.mjs */
import { trainedIn } from "./trained.mjs";

const DAY = 864e5, iso = t => new Date(t).toISOString(), day = t => iso(t).slice(0, 10);
export const BILLS = ["claude", "codex", "server", "cloudflare", "resend", "apple", "domain", "github", "meta_ads", "other"];
export const FOLLOW_DAYS = 30, STORE_EVERY = 3 * 3600e3;

export async function billsState(env){
  return ((await env.DB.prepare("SELECT key, cents, every, updated FROM hq_bills").all()).results || []).filter(b => BILLS.includes(b.key)); }
/** {key, cents, every}: cents null takes the amount off again. Returns an error in words, or null once saved. */
export async function saveBill(env, b, nowMs = Date.now()){
  if (!b || !BILLS.includes(b.key)) return "HQ doesn't know that bill.";
  if (b.cents === null){ await env.DB.prepare("DELETE FROM hq_bills WHERE key = ?").bind(b.key).run(); return null; }
  if (!Number.isInteger(b.cents) || b.cents < 0 || b.cents > 5e6) return "Type an amount from $0 to $50,000.";
  if (!["month", "year"].includes(b.every)) return "Pick monthly or yearly.";
  await env.DB.prepare("INSERT INTO hq_bills (key, cents, every, updated) VALUES (?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET cents = excluded.cents, every = excluded.every, updated = excluded.updated")
    .bind(b.key, b.cents, b.every, iso(nowMs)).run();
  return null; }

/** A renewal charge failed (at = when) or a payment went through (at = null). Never throws: a payment message must not fail because of this. */
export async function noteCharge(env, source, subId, at){
  if (!subId) return;
  try { await (at ? env.DB.prepare("UPDATE subscription_status SET failed_at = COALESCE(failed_at, ?) WHERE sub_id = ?").bind(at, source + ":" + subId)
    : env.DB.prepare("UPDATE subscription_status SET failed_at = NULL WHERE sub_id = ? AND failed_at IS NOT NULL").bind(source + ":" + subId)).run(); }
  catch(e){ console.log("failed_at", e && e.message); } }

// the same people the revenue block counts: real members who aren't free for life
const PAYS = d => d.REAL("u.") + " AND COALESCE(u.plan, '') NOT IN ('founding', 'comp') AND u.created >= '" + d.FOUNDING_END + "'";
export async function failedCharges(env, d, nowMs = Date.now()){
  const r = await env.DB.prepare("SELECT COUNT(DISTINCT s.user_id) AS n FROM subscription_status s JOIN users u ON u.id = s.user_id WHERE s.test = 0 AND s.failed_at >= ? AND " + PAYS(d)).bind(iso(nowMs - FOLLOW_DAYS * DAY)).first();
  return (r && +r.n) || 0; }
/** Who to follow up with, newest first: [{name, email, why: "failed" | "cancelled" | "trial", at, source}] */
export async function followUps(env, d, nowMs = Date.now()){
  const since = iso(nowMs - FOLLOW_DAYS * DAY);
  const L = (await env.DB.prepare("SELECT u.id, u.name, u.email, s.source, s.failed_at, s.cancelled_at, EXISTS(SELECT 1 FROM subscription_payments p WHERE p.user_id = u.id AND p.test = 0 AND p.amount_cents > 0) AS paid " +
    "FROM subscription_status s JOIN users u ON u.id = s.user_id WHERE s.test = 0 AND (s.failed_at >= ?1 OR s.cancelled_at >= ?1) AND " + PAYS(d) + " LIMIT 200").bind(since).all()).results || [], by = new Map();
  for (const r of L){ const failed = r.failed_at && r.failed_at >= since, x = {name: r.name || "", email: r.email, why: failed ? "failed" : r.paid ? "cancelled" : "trial", at: failed ? r.failed_at : r.cancelled_at, source: r.source}, o = by.get(r.id);
    if (!o || (x.why === "failed") > (o.why === "failed") || (x.why === "failed") === (o.why === "failed") && x.at > o.at) by.set(r.id, x); }
  return [...by.values()].sort((a, b) => (b.why === "failed") - (a.why === "failed") || (a.at < b.at ? 1 : -1)); }

/** joined and trained in the 7 days before this week's 7, by the same rules as this week's numbers (api/hq_state.mjs, api/trained.mjs) */
export async function weekBefore(env, REAL, nowMs = Date.now()){
  const r = await env.DB.prepare("SELECT COALESCE(SUM(u.created >= ?1 AND u.created < ?2), 0) AS joined, COALESCE(SUM(" + trainedIn("?3", "?4", "u") + "), 0) AS trained FROM users u WHERE " + REAL("u."))
    .bind(iso(nowMs - 14 * DAY), iso(nowMs - 7 * DAY), day(nowMs - 13 * DAY), day(nowMs - 6 * DAY)).first();
  return {joined: +r.joined || 0, trained: +r.trained || 0}; }

// ---------- the App Store's public page ----------
const KEY = "hq_store", get = u => fetch(u, {cf: {cacheTtl: 0}, signal: AbortSignal.timeout(10000)}).then(r => r.ok ? r.json() : Promise.reject(new Error("store " + r.status)));
const label = x => String((x && x.label) || "");
/** Apple's public review list -> {week, latest: [{stars, title, text, at}]}. The reviewer's name is never kept. */
export function reviewsOf(j, nowMs){
  const e = j && j.feed && j.feed.entry, L = (Array.isArray(e) ? e : e ? [e] : []).filter(x => x["im:rating"]).map(x => ({stars: +label(x["im:rating"]) || 0, title: label(x.title).slice(0, 80), text: label(x.content).slice(0, 240), at: label(x.updated)}))
    .filter(x => x.stars && Date.parse(x.at)).sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  return {week: L.filter(x => Date.parse(x.at) > nowMs - 7 * DAY).length, latest: L.slice(0, 3)}; }
export async function storeState(env){
  const r = await env.DB.prepare("SELECT value FROM app_config WHERE key = ?").bind(KEY).first(), v = r && JSON.parse(r.value);
  return v && v.at ? v : null; }
export async function storeRefresh(env, bundleId, nowMs = Date.now()){
  const r = await env.DB.prepare("SELECT value, updated_at FROM app_config WHERE key = ?").bind(KEY).first();
  if (r && nowMs - Date.parse(r.updated_at) < STORE_EVERY) return false;
  let v = r ? JSON.parse(r.value) : {};
  try {
    const a = ((await get((env.APP_LOOKUP_URL || "https://itunes.apple.com/lookup") + "?country=us&bundleId=" + encodeURIComponent(bundleId) + "&t=" + Math.floor(nowMs / 6e5))).results || []).find(x => x && x.bundleId === bundleId);
    v = a ? {at: iso(nowMs), live: Date.parse(a.releaseDate) <= nowMs, version: String(a.version || "").slice(0, 20), rating: +a.averageUserRating || 0, ratings: +a.userRatingCount || 0, reviews: v.reviews || null} : {at: iso(nowMs), live: false};
    if (a && a.trackId) v.reviews = await get((env.APP_REVIEWS_URL || "https://itunes.apple.com/us/rss/customerreviews/page=1/id=" + (+a.trackId) + "/sortby=mostrecent/json")).then(j => reviewsOf(j, nowMs)).catch(() => null);
  } catch(e){ console.log("hq_store", e && e.message); }   // Apple didn't answer: the last numbers stay, with their own time, until the next try
  await env.DB.prepare("INSERT INTO app_config (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at").bind(KEY, JSON.stringify(v), iso(nowMs)).run();
  return true; }
