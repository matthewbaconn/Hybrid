// Who is active today, for HQ (Boss, Dec 30, 2026: "I want to be able to see the people active today and all the
// statistics for that. That can be in the overview, but don't overwhelm it"). Written out in docs/metrics.md.
//
// "Today" is the Eastern day. A real member is active today when they did at least one of these:
//   opened    the app talked to Mileset while they were signed in (users.last_seen) since midnight Eastern, or they joined
//   trained   a workout dated today: a check-off, a lift log, or one logged or synced in activities. The same rules as
//             api/trained.mjs, so nothing that came from Strava counts
//   food      a food logged for today
// activeCounts and activeState are COUNTS only (they go to /api/hq-state). activeMembers has names and is read only by
// the owner-only /api/admin/members. Yesterday "by this time" comes from active_slots (migration 0083), which the
// 15-minute job fills with totals, because last_seen forgets yesterday's visit as soon as someone comes back today.
import { COUNTED, COUNTED_DONE } from "./trained.mjs";

const FMT = new Intl.DateTimeFormat("en-CA", {timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23"});
const et = t => { const p = Object.fromEntries(FMT.formatToParts(new Date(t)).map(x => [x.type, x.value])); return {day: p.year + "-" + p.month + "-" + p.day, hm: p.hour + ":" + p.minute}; };
const addDay = (d, n) => new Date(Date.parse(d + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const mins = hm => +hm.slice(0, 2) * 60 + +hm.slice(3);
/** {day, hm, next, start}: the Eastern day at `t`, the day after it, and the UTC time it began (right on clock-change days too). */
export function etDay(t){
  const e = et(t); let s = Math.floor(t / 6e4) * 6e4 - mins(e.hm) * 6e4;
  const x = et(s); if (x.day === e.day) s -= mins(x.hm) * 6e4; else s += (1440 - mins(x.hm)) * 6e4;
  return {...e, next: addDay(e.day, 1), start: new Date(s).toISOString()};
}

// one row per real member with a flag for each thing. ?1 = start of the day (UTC), ?2 = the day, ?3 = the day after
const ON = (t, a, more = "") => "EXISTS(SELECT 1 FROM " + t + " " + a + " WHERE " + a + ".user_id = u.id AND " + a + ".date = ?2" + more + ")";
const FLAGS = "(COALESCE(u.last_seen, '') >= ?1 OR u.created >= ?1) AS opened, " +   // joining today is opening it today
  "(EXISTS(SELECT 1 FROM done d WHERE d.user_id = u.id AND d.key >= ?2 AND d.key < ?3 AND " + COUNTED_DONE("d") + ") OR " +
    ON("lift_logs", "l") + " OR " + ON("activities", "a", " AND " + COUNTED("a")) + ") AS trained, " +
  "(SELECT COUNT(*) FROM food f WHERE f.user_id = u.id AND f.date = ?2) AS foods, " +
  ON("checkins", "c") + " AS checkin, " +
  "COALESCE((SELECT q.count FROM ai_usage q WHERE q.user_id = u.id AND q.day = 'ask:' || ?2), 0) AS asked, (u.created >= ?1) AS joined";
const n = v => +v || 0;

/** Today's totals. real = the REAL(prefix) member filter from the Worker. */
export async function activeCounts(env, real, t = Date.now()){
  const d = etDay(t), ago = k => new Date(t - k * 864e5).toISOString();
  const r = await env.DB.prepare("SELECT COUNT(*) AS members, SUM(opened OR trained OR foods > 0) AS active, SUM(opened) AS opened, SUM(trained) AS trained, SUM(foods > 0) AS food, SUM(foods) AS foods, " +
    "SUM(checkin) AS checkin, SUM(asked > 0) AS coach, SUM(joined) AS joined, SUM(trained AND NOT opened) AS synced_only, SUM(seen >= ?4) AS opened_7d, SUM(seen >= ?5) AS opened_30d " +
    "FROM (SELECT max(COALESCE(u.last_seen, ''), u.created) AS seen, " + FLAGS + " FROM users u WHERE " + real("u.") + ")").bind(d.start, d.day, d.next, ago(7), ago(30)).first();
  return {day: d.day, hm: d.hm, ...Object.fromEntries(Object.entries(r || {}).map(([k, v]) => [k, n(v)]))};
}

/** For /api/hq-state: today, yesterday at the last count at or before this time of day (null when none was kept), and past days. */
export async function activeState(env, real, t = Date.now()){
  const now = await activeCounts(env, real, t); let slot = null, days = [];
  try {
    [slot, days] = await Promise.all([
      env.DB.prepare("SELECT hm, active, opened, trained, food FROM active_slots WHERE day = ?1 AND hm <= ?2 AND hm >= ?3 ORDER BY hm DESC LIMIT 1")
        .bind(addDay(now.day, -1), now.hm, new Date(Math.max(0, mins(now.hm) - 60) * 6e4).toISOString().slice(11, 16)).first(),   // older than an hour isn't "this time"
      env.DB.prepare("SELECT day, active, trained, food, MAX(hm) AS hm FROM active_slots WHERE day >= ?1 AND day < ?2 GROUP BY day ORDER BY day").bind(addDay(now.day, -13), now.day).all().then(r => r.results || [])]);
  } catch(e){}   // before migration 0083
  return {...now, yesterday: slot || null, days: days.filter(r => r.hm >= "23:00").map(r => [r.day, r.active, r.trained, r.food])};   // a day the job missed the end of is left out, not shown low
}

/** The 15-minute job: today's totals so far. A finished day keeps only its last row, and nothing is kept past 60 days. */
export async function saveActive(env, real, t = Date.now()){
  const c = await activeCounts(env, real, t);
  await env.DB.batch([
    env.DB.prepare("INSERT OR REPLACE INTO active_slots (day, hm, active, opened, trained, food) VALUES (?, ?, ?, ?, ?, ?)").bind(c.day, c.hm, c.active, c.opened, c.trained, c.food),
    env.DB.prepare("DELETE FROM active_slots WHERE day < ?1 OR (day < ?2 AND hm < (SELECT MAX(b.hm) FROM active_slots b WHERE b.day = active_slots.day))").bind(addDay(c.day, -60), addDay(c.day, -1))]);
  return c;
}

/** Owner only: each active member and what they did today, newest visit first. Kinds of workout, never their details. */
export async function activeMembers(env, real, t = Date.now()){
  const d = etDay(t);
  const [rows, acts] = await Promise.all([
    env.DB.prepare("SELECT * FROM (SELECT u.id, u.name, u.email, u.last_seen, u.created, " + FLAGS + ", " + ON("lift_logs", "g") + " AS lifted FROM users u WHERE " + real("u.") + ") WHERE opened OR trained OR foods > 0").bind(d.start, d.day, d.next).all(),
    env.DB.prepare("SELECT a.user_id AS id, a.type FROM users u CROSS JOIN activities a ON a.user_id = u.id AND a.date = ?1 WHERE " + real("u.") + " AND " + COUNTED("a") + " GROUP BY a.user_id, a.type").bind(d.day).all()]);
  const kinds = {}; for (const a of acts.results || []) (kinds[a.id] || (kinds[a.id] = new Set())).add(String(a.type));
  const members = (rows.results || []).map(r => { const k = kinds[r.id] || new Set(); if (r.lifted) k.add("lift");
    return {id: r.id, name: r.name, email: r.email, at: r.opened ? [r.last_seen || "", r.created].sort().pop() : null, trained: !!r.trained, kinds: [...k].sort(), foods: n(r.foods), checkin: !!r.checkin, asked: n(r.asked), joined: !!r.joined}; });
  members.sort((a, b) => (b.at || "").localeCompare(a.at || "") || String(a.name || "").localeCompare(String(b.name || "")));
  return {day: d.day, now: new Date(t).toISOString(), members};
}
