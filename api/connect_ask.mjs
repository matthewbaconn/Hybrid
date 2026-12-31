// One reminder to connect a watch or ring, a week into the plan (Dec 30, 2026). The owner: "remind people to connect 1 week into their
// plan if they don't have one via notification and pop up, and then never again."
// It is ONE reminder with two doors: a notification that opens Devices and apps, and a small card on Today ("pop-up" below).
//   - Each door is a row in notif_log with the day "ever", claimed by one INSERT, so two phones, two tabs, the app and the web, a
//     reinstall or a new plan can never make it show twice. The nightly tidy-up only drops rows with an older date, so these stay.
//   - The same INSERT looks for a connected device, so someone who connected a second ago is left alone.
//   - The pop-up came first: no notification any more. The notification came first: its tap opens Devices and apps and counts as the
//     pop-up too; not tapped, the pop-up comes once on the next visit.
//   - Held with api/build13.mjs ("connectask"), and nobody hears without CONNECT_FROM (the release day, YYYY-MM-DD): members whose
//     first week was already over that day are left out until the owner decides about them.
// Pure rules at the top, the database below. tests/connect_ask.mjs checks both. plan.js (HP) is loaded first.
import { joinDay, tidy } from "./member_push.mjs";
const HP = () => globalThis.HP, isDay = x => /^\d{4}-\d\d-\d\d$/.test(x || "");
export const ASK_AT = "11:00", PUSH_DAYS = 7, POP = "connect-pop", PUSH = "connect-push", EVER = "ever";
export const askCopy = date => tidy({title: "Got a watch or ring?", body: "Connect it and your sleep sets your recovery each morning.", tag: "connect-" + date, url: "./#connect"});

/** Is this member's first week over, and did it end on or after the release? early: the held accounts, who have no release day yet. */
export function askDue({profile, created, tz, date, from, early}){
  const joined = joinDay(created, tz), day = HP().connectDay(profile, joined); if (!day || date < day) return null;
  if (!early && !(isDay(from) && HP().addDays(joined, 7) >= from)) return null;
  return day;
}
/** Days the notification may go: the first 7 after the week, Tuesday to Saturday, so it never costs anyone the Sunday recap or
    Monday's week. After that only the pop-up is left. */
export const pushDay = (day, date, weekday) => date < HP().addDays(day, PUSH_DAYS) && !["Sun", "Mon"].includes(weekday);

/* anything connected, now or before: someone who disconnected on purpose doesn't need telling */
const LINKED = "(EXISTS (SELECT 1 FROM garmin_links WHERE user_id = ?1) OR EXISTS (SELECT 1 FROM strava_links WHERE user_id = ?1) OR EXISTS (SELECT 1 FROM device_links WHERE user_id = ?1) " +
  "OR EXISTS (SELECT 1 FROM import_keys WHERE user_id = ?1 AND last_used IS NOT NULL) OR EXISTS (SELECT 1 FROM health_daily WHERE user_id = ?1) OR EXISTS (SELECT 1 FROM health_nights WHERE user_id = ?1) " +
  "OR EXISTS (SELECT 1 FROM activities WHERE user_id = ?1 AND source != 'manual'))";
const claim = async (env, id, kind) => (await env.DB.prepare("INSERT OR IGNORE INTO notif_log (user_id, kind, day) SELECT ?1, ?2, '" + EVER + "' WHERE NOT " + LINKED +
  " AND NOT EXISTS (SELECT 1 FROM notif_log WHERE user_id = ?1 AND kind = '" + POP + "' AND day = '" + EVER + "')").bind(id, kind).run()).meta.changes > 0;
const seen = async (env, id) => new Set((await env.DB.prepare("SELECT kind FROM notif_log WHERE user_id = ? AND day = '" + EVER + "' AND kind IN ('" + POP + "', '" + PUSH + "')").bind(id).all()).results.map(x => x.kind));

export const connectAsk = ({ok, open, localNow, settingsOf, memberPush, logEvent}) => {
  const from = env => String(env.CONNECT_FROM || "");
  /** The app asks before it shows the pop-up. {show: true} is said once in the life of the account. done: don't ask again. */
  async function popup(env, user){
    if (!(await ok(env, user.id, "connectask"))) return {show: false};
    if ((await seen(env, user.id)).has(POP)) return {show: false, done: true};
    const [u, p, st] = [await env.DB.prepare("SELECT created FROM users WHERE id = ?").bind(user.id).first(), await env.DB.prepare("SELECT data FROM profiles WHERE user_id = ?").bind(user.id).first(), await settingsOf(env, user.id)];
    let profile = null; try { profile = JSON.parse(p.data); } catch(e){} if (!u || !profile) return {show: false};
    const L = localNow(st.tz), early = !open(env, "connectask");
    if (!askDue({profile, created: u.created, tz: st.tz, date: L.date, from: from(env), early})) return {show: false};
    if (!(await claim(env, user.id, POP))) return {show: false};
    // the small Link a watch card stops too: never again means everywhere. json_set touches this one setting and nothing beside it
    await env.DB.prepare("INSERT INTO settings (user_id, data) VALUES (?, '{\"connect_asked\":true}') ON CONFLICT (user_id) DO UPDATE SET data = json_set(data, '$.connect_asked', json('true'))").bind(user.id).run();
    await logEvent(env, "connect_ask", true, "popup");
    return {show: true};
  }
  /** One member's turn in the 15-minute job, at 11:00 their time. mailed: a member email went to everyone today. */
  async function turn(env, {id, created}, st, L, load, mailed){
    const early = !open(env, "connectask"); if (early && !(await ok(env, id, "connectask"))) return;
    if (!early && !isDay(from(env))) return;
    const joined = joinDay(created, st.tz); if (!early && (HP().addDays(joined, 7) < from(env) || L.date < HP().addDays(joined, 7))) return;   // most members stop here, before anything is read
    if ((await seen(env, id)).size) return;
    const u = await load(); if (!u || !u.plan || HP().pauseOn(u.plan, L.date) || HP().preStart(u.plan, L.date)) return;
    const day = askDue({profile: u.plan.profile, created, tz: st.tz, date: L.date, from: from(env), early}); if (!day || !pushDay(day, L.date, L.weekday)) return;
    // on a day with nothing else from us: no other notification yet, and no email in the last 18 hours. Another day of the seven will do
    if (await env.DB.prepare("SELECT 1 FROM notif_log WHERE user_id = ? AND day = ? AND kind LIKE 'p:%'").bind(id, L.date).first() || await mailed()) return;
    if (await env.DB.prepare("SELECT 1 FROM lifecycle_mail WHERE user_id = ? AND via = 'mail' AND sent_at > ?").bind(id, new Date(Date.now() - 18 * 3600e3).toISOString()).first()) return;
    if (!(await claim(env, id, PUSH))) return;
    const n = await memberPush(env, id, "connect", askCopy(L.date), st, L);
    if (n === -1) await env.DB.prepare("DELETE FROM notif_log WHERE user_id = ? AND kind = ? AND day = '" + EVER + "'").bind(id, PUSH).run();   // held back before it was sent: another day may still try. A send that failed is never tried again
    else await logEvent(env, "connect_ask", n > 0, "push");
  }
  return {popup, turn};
};
