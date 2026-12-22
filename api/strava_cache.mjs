// Strava workouts are a 7-day copy, not a store (Dec 21, 2026, after Strava turned down more athletes; Matthew: "yes start
// the fixes"). Strava's API Policy: 6.2 keep Strava data at most 7 days; 6.3 what a member deletes on Strava goes here too;
// 7.4 when a member removes Mileset, their Strava data and what was worked out from it are deleted.
//
// How it works (migration 0070):
//   - every Strava row says when it was read (activities.fetched_at). expireStrava() runs with the cron and deletes rows,
//     and the coach notes written from them, before they are 7 days old.
//   - opening the app reads the member's Strava window again once the last full read is 6 days old (stravaReload in
//     worker.js), so a member who uses Mileset never sees a gap.
//   - what the member typed themselves (name, effort, notes, tag, shoes, how it felt) is theirs. It moves to strava_own
//     when a row goes and back when the workout is read again. stravaActId() gives a workout the same id every time, so
//     nothing from Strava has to be kept to match them up.
export const KEEP_MS = 7 * 864e5;            // the policy's limit
export const EXPIRE_MS = KEEP_MS - 3 * 3600e3;   // the cron runs every 15 minutes: 3 hours of room for a missed run
export const RELOAD_MS = 6 * 864e5;          // a full read this old is done again when the app opens
export const YOUNG_MS = 864e5;               // a full read leaves copies under a day old as they are (laps, calories)
export const WINDOW_DAYS = 120;              // what the app shows (actDays in /api/me)
export const OFF_DAYS = 14;                  // a sign-in Strava stopped accepting: everything goes after this (policy: 30 at most)

const OWN = ["title", "rpe", "venue", "descr", "type_set", "tag", "note", "gear_id"];
const iso = ms => new Date(ms).toISOString();
const chunks = (list, n) => { const out = []; for (let i = 0; i < list.length; i += n) out.push(list.slice(i, i + n)); return out; };

/** The same 20-hex id for the same workout every time, from the member's own id and Strava's (one way). */
export async function stravaActId(userId, extId){
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("strava:" + userId + ":" + extId)));
  return [...h].slice(0, 10).map(b => b.toString(16).padStart(2, "0")).join("");
}

/** A coach note on a Strava workout, down to what came from the member: how they said it felt and what the coach made of
    that (the coach never sees Strava's numbers). null when they didn't say: then the note is only Strava's numbers. */
export function ownNote(data){
  let r; try { r = typeof data === "string" ? JSON.parse(data) : data; } catch(e){ return null; }
  if (!r || !r.feel) return null;
  return {headline: r.headline || "Done", numbers: "", meaning: r.meaning || "", next: r.next || "", verdict: "extra", feel: r.feel, kept: 1};
}

/** Statements that move what the member typed on these rows ({id, ext_id, ...OWN, rv}) to strava_own. */
async function keepOwn(env, rows){
  const ops = [];
  for (const r of rows){
    const note = ownNote(r.rv);
    if (!note && !OWN.some(c => r[c] != null)) continue;
    ops.push(env.DB.prepare("INSERT INTO strava_own (user_id, act_id, " + OWN.join(", ") + ", review) VALUES (?, ?, " + OWN.map(() => "?").join(", ") + ", ?) " +
      "ON CONFLICT (user_id, act_id) DO UPDATE SET " + OWN.map(c => c + " = COALESCE(excluded." + c + ", " + c + ")").join(", ") + ", review = COALESCE(excluded.review, review)")
      .bind(r.user_id, await stravaActId(r.user_id, r.ext_id), ...OWN.map(c => r[c] == null ? null : r[c]), note ? JSON.stringify(note) : null));
  }
  return ops;
}
const ROWS = "SELECT a.id, a.user_id, a.ext_id, a.fetched_at, " + OWN.map(c => "a." + c).join(", ") + ", r.data AS rv FROM activities a LEFT JOIN reviews r ON r.activity_id = a.id WHERE a.source = 'strava' AND ";

/** Delete these Strava rows and their notes, keeping what the member typed (unless forget). */
export async function dropStrava(env, rows, forget){
  for (const part of chunks(rows, 25)){
    const q = part.map(() => "?").join(","), ids = part.map(r => r.id);
    await env.DB.batch([...(forget ? [] : await keepOwn(env, part)),
      env.DB.prepare("DELETE FROM reviews WHERE activity_id IN (" + q + ")").bind(...ids),
      env.DB.prepare("DELETE FROM activities WHERE source = 'strava' AND id IN (" + q + ")").bind(...ids)]);
  }
  return rows.length;
}

/** Put back what the member typed on the workouts that were just read again. */
export async function restoreOwn(env, userId){
  const own = (await env.DB.prepare("SELECT o.*, a.date AS date FROM strava_own o JOIN activities a ON a.id = o.act_id AND a.user_id = o.user_id WHERE o.user_id = ?").bind(userId).all()).results || [];
  for (const o of own) await env.DB.batch([
    env.DB.prepare("UPDATE activities SET " + OWN.map(c => c + " = COALESCE(" + c + ", ?)").join(", ") + " WHERE id = ? AND user_id = ?").bind(...OWN.map(c => o[c]), o.act_id, userId),
    ...(o.review ? [env.DB.prepare("INSERT INTO reviews (activity_id, user_id, date, data, created) VALUES (?, ?, ?, ?, ?) ON CONFLICT (activity_id) DO NOTHING").bind(o.act_id, userId, o.date, o.review, iso(Date.now()))] : []),
    env.DB.prepare("DELETE FROM strava_own WHERE user_id = ? AND act_id = ?").bind(userId, o.act_id)]);
  return own.length;
}

/** Workouts Strava no longer lists for this member (deleted there, or no longer shared): gone here too. What the member typed on
    them is set aside, not thrown away, in case Strava's list was the one that was wrong. before = when the read started, so a workout that arrived meanwhile stays. */
export async function dropMissing(env, userId, listed, fromDate, before){
  const have = (await env.DB.prepare(ROWS + "a.user_id = ? AND a.date >= ?").bind(userId, fromDate).all()).results || [];
  const gone = have.filter(r => !listed.has(String(r.ext_id)) && (r.fetched_at || "") < before);
  if (gone.length) await dropStrava(env, gone);
  return gone.length;
}

/** Everything that came from Strava for one member. keep: "link" keeps the link row (Strava stopped accepting the sign-in, so
    the app can offer Reconnect) and what the member typed or got checked off; otherwise nothing is left. */
export async function forgetStrava(env, userId, keep){
  if (keep === "link"){
    const n = await dropStrava(env, (await env.DB.prepare(ROWS + "a.user_id = ?").bind(userId).all()).results || []);
    await env.DB.prepare("UPDATE strava_links SET athlete_name = '', loaded_at = NULL, last_sync = NULL WHERE user_id = ?").bind(userId).run();
    return n;
  }
  const S = "(SELECT id FROM activities WHERE user_id = ?1 AND source = 'strava')", p = q => env.DB.prepare(q).bind(userId);
  await env.DB.batch([
    p("DELETE FROM reviews WHERE user_id = ?1 AND activity_id IN " + S),
    p("DELETE FROM done WHERE user_id = ?1 AND key IN (SELECT key FROM done_auto WHERE user_id = ?1 AND src = 'strava')"),
    p("DELETE FROM done_auto WHERE user_id = ?1 AND src = 'strava'"),
    p("DELETE FROM notif_log WHERE user_id = ?1 AND kind IN (SELECT 'v:' || id FROM activities WHERE user_id = ?1 AND source = 'strava' UNION SELECT 'r:' || substr(start_local, 1, 16) FROM activities WHERE user_id = ?1 AND source = 'strava')"),
    p("DELETE FROM strava_own WHERE user_id = ?1"),
    p("DELETE FROM activities WHERE user_id = ?1 AND source = 'strava'"),
    p("DELETE FROM strava_links WHERE user_id = ?1")]);
}

/** Once, in the first cron after migration 0070 (which only adds): the rows that were already there get when they were read and
    which app a check-off came from, and Strava's own line leaves the daily totals we kept (policy 5.4). */
export async function fillStrava(env){
  if (await env.DB.prepare("SELECT 1 AS k FROM app_config WHERE key = 'strava_filled'").first()) return false;
  await env.DB.batch([
    env.DB.prepare("UPDATE activities SET fetched_at = created WHERE source = 'strava' AND fetched_at IS NULL"),
    env.DB.prepare("UPDATE done_auto SET src = (SELECT a.source FROM activities a WHERE a.id = done_auto.act_id) WHERE act_id IS NOT NULL AND src IS NULL"),
    env.DB.prepare("UPDATE funnel_daily SET synced_7d = json_remove(synced_7d, '$.strava') WHERE synced_7d LIKE '%\"strava\"%'"),
    env.DB.prepare("INSERT OR IGNORE INTO app_config (key, value) VALUES ('strava_filled', ?)").bind(iso(Date.now()))]);
  return true;
}

/** The cron's step: delete copies before they are 7 days old. Off while app_config strava_expire is "off". */
export async function expireStrava(env, nowMs = Date.now()){
  const sw = await env.DB.prepare("SELECT value FROM app_config WHERE key = 'strava_expire'").first();
  if (sw && String(sw.value) === "off") return {off: true, rows: 0, notes: 0, links: 0};
  const cut = iso(nowMs - EXPIRE_MS);
  // coach notes first: a note can be older than a row that was read again
  const old = (await env.DB.prepare("SELECT r.activity_id AS id, r.data FROM reviews r JOIN activities a ON a.id = r.activity_id WHERE a.source = 'strava' AND r.created < ? AND json_extract(r.data, '$.kept') IS NULL LIMIT 400").bind(cut).all()).results || [];
  for (const part of chunks(old, 40)) await env.DB.batch(part.map(r => { const n = ownNote(r.data);
    return n ? env.DB.prepare("UPDATE reviews SET data = ? WHERE activity_id = ?").bind(JSON.stringify(n), r.id) : env.DB.prepare("DELETE FROM reviews WHERE activity_id = ?").bind(r.id); }));
  const rows = (await env.DB.prepare(ROWS + "COALESCE(a.fetched_at, a.created) < ? LIMIT 400").bind(cut).all()).results || [];
  await dropStrava(env, rows);
  const off = (await env.DB.prepare("SELECT user_id FROM strava_links WHERE status = 'reconnect' AND off_at < ? LIMIT 20").bind(iso(nowMs - OFF_DAYS * 864e5)).all()).results || [];
  for (const l of off) await forgetStrava(env, l.user_id);
  // the start minutes that keep one run to one notification (runMark): only needed for a couple of days
  await env.DB.prepare("DELETE FROM notif_log WHERE kind LIKE 'r:%' AND day < ?").bind(iso(nowMs - 6 * 864e5).slice(0, 10)).run();
  return {rows: rows.length, notes: old.length, links: off.length};
}
