// How often a member may be emailed (Matthew, Dec 23, 2026: "very organized and that there's no overlapping of emails ... we want
// to retain members and not annoy them"). One record and one set of rules, for the app and for Vesper:
//   - never two in one day (GAP_DAY), and an automatic one-person email also stays 48 hours clear of any other (GAP_AUTO)
//   - at most two in any 7 days, the Friday email included
//   - a member who has never trained gets at most two automatic emails, then nothing but Friday's
//   - Fridays belong to the Friday email: no one-person email that day, and someone who joined that morning waits for the next one
//   - 60 days without opening the app: nothing but the monthly surprise
//   - race week goes first (api/race_mail.mjs): with that email due within a week, other one-person emails to that member wait
//   - nobody who turned emails off, ever
// The record: lifecycle_mail has one row per member per email (kind; Vesper's are "v:<tag>"; via 'push' = a notification, which
// doesn't count) and mail_sent has one row per email to everyone, counted only for members who had joined by then.
// Not counted and never held back: the welcome, password resets, direct replies and the trial-ending notice (FREE_KINDS).
// tests/mail_rules.mjs
export const DAY = 864e5, HOUR = 36e5;
export const GAP_DAY = 20 * HOUR, GAP_AUTO = 48 * HOUR, WEEK = 7 * DAY, WEEK_MAX = 2, UNANSWERED_MAX = 2, LONG_QUIET = 60 * DAY;
export const FREE_KINDS = ["trial_end", "welcome"];
const COUNTS = "via = 'mail' AND kind NOT IN (" + FREE_KINDS.map(k => "'" + k + "'").join(", ") + ")";
const iso = ms => new Date(ms).toISOString();

/** Why this member can't be emailed at `at`, or null. mails: times (ms) of every counted email they got.
    seen: when they last opened the app (or joined). weekday: theirs, "Fri". Pure. */
export function heldBack({mails, own, trained, seen, weekday}, at, gap = GAP_AUTO){
  if (weekday === "Fri") return "friday";
  if (seen && at - Date.parse(seen) > LONG_QUIET) return "long_quiet";
  const past = mails.filter(m => m <= at);
  if (past.some(m => at - m < gap)) return "too_soon";
  if (past.filter(m => at - m < WEEK).length >= WEEK_MAX) return "week_full";
  if (!trained && own >= UNANSWERED_MAX) return "unanswered";
  return null;
}
/** The counted emails this member got: {mails: [ms], own: how many were just to them}. */
export async function mailsOf(env, id, created){
  const [o, b] = await env.DB.batch([
    env.DB.prepare("SELECT sent_at FROM lifecycle_mail WHERE user_id = ? AND " + COUNTS).bind(id),
    env.DB.prepare("SELECT sent_at FROM mail_sent WHERE sent > 0 AND sent_at >= ? ORDER BY sent_at DESC LIMIT 20").bind(String(created || ""))]);
  const ms = r => (r.results || []).map(x => Date.parse(x.sent_at)).filter(Number.isFinite);
  return {mails: [...ms(o), ...ms(b)], own: (o.results || []).length};
}
/** Members the Friday email leaves out this week: joined or emailed in the last day, already at two this week, or gone quiet for 60
    days (they get only the monthly surprise). Returns a Set of ids. */
export async function fridaySkips(env, at, surprise = false){
  const wk = iso(at - WEEK + 12 * HOUR);   // last Friday's email is just outside: it went out at the same time of day
  const bulk = +((await env.DB.prepare("SELECT COUNT(*) AS n FROM mail_sent WHERE sent > 0 AND sent_at > ? AND sent_at <= ?").bind(wk, iso(at)).first()) || {}).n || 0;
  const rows = (await env.DB.prepare("SELECT user_id, MAX(sent_at) AS last, COUNT(*) AS n FROM lifecycle_mail WHERE " + COUNTS + " AND sent_at > ? AND sent_at <= ? GROUP BY user_id").bind(wk, iso(at)).all()).results || [];
  const more = (await env.DB.prepare("SELECT id FROM users WHERE (created > ?1 AND created <= ?2) OR (?3 = 0 AND max(created, COALESCE(last_seen, '')) < ?4)").bind(iso(at - GAP_DAY), iso(at), surprise ? 1 : 0, iso(at - LONG_QUIET)).all()).results || [];
  return new Set([...rows.filter(r => at - Date.parse(r.last) < GAP_DAY || r.n + bulk >= WEEK_MAX).map(r => r.user_id), ...more.map(r => r.id)]);
}
/** The latest email to everyone in the last day: {id, sent_at}, or null. Two never go out on one day. */
export async function bulkToday(env, at, not = ""){
  return await env.DB.prepare("SELECT id, sent_at FROM mail_sent WHERE sent > 0 AND sent_at > ? AND sent_at <= ? AND id <> ? ORDER BY sent_at DESC LIMIT 1").bind(iso(at - GAP_DAY), iso(at), not).first() || null;
}
/** Write the email in the record before it is sent. False = this member already had this one. */
export async function claimMail(env, id, kind, at, via = "mail"){
  return (await env.DB.prepare("INSERT OR IGNORE INTO lifecycle_mail (user_id, kind, sent_at, via) VALUES (?, ?, ?, ?)").bind(id, kind, iso(at), via).run()).meta.changes > 0;
}

/* ---------- Vesper asks before it emails members ----------
   uids: member ids. tag: Vesper's name for the email. untilTrained: leave out anyone who has trained since. trainedSQL: api/trained.mjs.
   Returns {allow: [ids], skip: {reason: count}}; every allowed member is written in the record in the same step, so an email
   Vesper sends and one the app sends can never land on top of each other, and the same tag never reaches someone twice. */
export async function claimForVesper(env, {uids, tag, untilTrained, weekday}, trainedSQL, real, at, race = async () => false){
  const allow = [], skip = {}, no = why => { skip[why] = (skip[why] || 0) + 1; };
  for (const id of uids){
    const u = await env.DB.prepare("SELECT u.id, u.created, u.no_mail, max(u.created, COALESCE(u.last_seen, '')) AS seen, " + trainedSQL + " AS trained, (" + real + ") AS real FROM users u WHERE u.id = ?").bind(id).first();
    if (!u || !u.real){ no("not_a_member"); continue; }
    if (u.no_mail){ no("unsubscribed"); continue; }
    if (untilTrained && u.trained){ no("trained"); continue; }
    const why = heldBack({...(await mailsOf(env, id, u.created)), trained: !!u.trained, seen: u.seen, weekday}, at);
    if (why){ no(why); continue; }
    if (await race(id)){ no("race_week"); continue; }
    if (!(await claimMail(env, id, "v:" + tag, at))){ no("already_sent"); continue; }
    allow.push(id);
  }
  return {allow, skip};
}

/* ---------- what goes out today ----------
   Names, times and counts only: never a member's name, address or id. */
export const MAIL_NAMES = {nudge7: "No plan yet, a week after joining", first_workout: "First workout reminder", first_workout2: "A smaller first workout", comeback: "Comeback", race: "Race week", trial_end: "Trial ending notice"};
export const mailName = kind => MAIL_NAMES[kind.replace(/^(comeback|race)_.*/, "$1")] || (/^v:/.test(kind) ? "Vesper: " + kind.slice(2) : kind);
/** Already sent on this day (from..to in ms), from the record. */
export async function sentToday(env, from, to){
  const a = (await env.DB.prepare("SELECT kind, COUNT(*) AS n, MIN(sent_at) AS first FROM lifecycle_mail WHERE via = 'mail' AND kind <> 'welcome' AND (ok = 1 OR kind LIKE 'v:%') AND sent_at >= ? AND sent_at < ? GROUP BY kind").bind(iso(from), iso(to)).all()).results || [];
  const b = (await env.DB.prepare("SELECT id, sent, sent_at FROM mail_sent WHERE sent > 0 AND sent_at >= ? AND sent_at < ?").bind(iso(from), iso(to)).all()).results || [];
  return [...a.map(r => ({email: mailName(r.kind), members: r.n, at: r.first, status: "sent"})),
    ...b.map(r => ({email: /-weekly$/.test(r.id) ? "Friday email" : "Update: " + r.id, members: r.sent, at: r.sent_at, status: "sent"}))];
}
