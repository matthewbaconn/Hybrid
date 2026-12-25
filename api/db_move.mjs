// Moving the members' database to a fresh one (Dec 24, 2026). The database the app started with stops answering for up to
// 20 seconds at every ten-minute mark; a fresh one beside it doesn't. tools/db_move.py copies everything over; this file is the
// switch. The new database holds one small table, _db_move, whose only row says which database the app uses:
//   old    the first one (also when the table isn't there yet)
//   pause  neither: a copy is running, so the app says "back in a minute" and nothing is written anywhere. It ends by itself
//          at the time in `until`, back to old, so a copy that dies can't leave the app shut
//   new    the fresh one
// Nothing happens at all until wrangler.toml has the second database (binding DB_NEW).
import {dbErr} from "./events_safe.mjs";
export const FRESH_MS = 10000;      // each running copy of the server looks again after this long; the move waits longer than that
export const PAUSE_RETRY = 20;
export class Moving extends Error { constructor(){ super("Mileset is moving to a faster home. Try again in a minute."); this.name = "Moving"; } }
// Dec 24, 9:11 to 9:31 PM ET: a look at the switch that failed told members "moving" while nothing moved. So a failed look is tried
// again, each request looks for itself (another request's look may never come back), and if the switch still can't be read, "old"
// seen under KEEP_MS ago still counts. The move waits 45 s after "pause" before it copies (SETTLE in tools/db_move.py), so that
// answer has ended, with time to spare for open work, long before the copy starts. "pause" and "new" are never carried over so.
export const KEEP_MS = 20000, TRY_MS = 4000;
const WAITS = [0, 100, 250, 500, 1000];   // five looks: up to one in four failed that night
const later = ms => new Promise(r => setTimeout(r, ms));
let seen = null;
// Dec 25: every request whose look failed is remembered here, codes only, and written to the event log (kind db_look) by the next
// request that knows which database is in use: what was asked, "worked" (a later try did), "kept" (the last answer still counted) or
// "refused" (told to come back), how many looks failed, the last error's words, and how
// many seconds before the event's own time it was asked. A refusal is lost if its server stops first.
const MISSED = 100, missed = [];
export const takeMissed = (now = Date.now()) => missed.splice(0).map(m => ({ok: m.ok, detail: m.detail + " ago " + Math.max(0, Math.round((now - m.at) / 1000))}));
const read = async (db, at) => {
  let row, clock; const slow = new Promise((_, no) => { clock = setTimeout(() => no(new Error("no answer in " + TRY_MS / 1000 + " s")), TRY_MS); });
  try { row = await Promise.race([db.prepare("SELECT state, until FROM _db_move WHERE id = 1").first(), slow]); }
  catch(e){ if (/no such table/i.test(String(e && e.message || e))) row = null; else throw e; }
  finally { clearTimeout(clock); }
  return {at, state: row && ["pause", "new"].includes(row.state) ? row.state : "old", until: row && Date.parse(row.until) || 0};
};
/** env as the app should use it now: env.DB is the database in use. Throws Moving while the copy runs, or when the switch can't
 *  be read: guessing could save something in the wrong database. */
export async function withDb(env, now = Date.now(), what = "other"){
  if (!env || !env.DB_NEW) return env;
  const t0 = Date.now(), clock = () => now + Date.now() - t0, age = () => seen ? clock() - seen.at : Infinity;
  let failed = 0, why = ""; const note = end => { if (failed && missed.length < MISSED) missed.push({at: now, ok: end !== "refused", detail: what + " " + end + " " + failed + " " + why}); };
  if (seen && now < seen.at) seen = null;
  for (let i = 0; age() >= FRESH_MS; i++){
    if (i === WAITS.length){ if (seen && seen.state === "old" && age() < KEEP_MS){ note("kept"); failed = 0; break; } note("refused"); throw new Moving(); }
    if (WAITS[i]) await later(WAITS[i]);
    try { const s = await read(env.DB_NEW, clock()); if (!seen || s.at >= seen.at) seen = s; break; }   // a slow, older answer never replaces a newer one
    catch(e){ failed++; why = dbErr(e); console.log("db move: the switch can't be read, try " + (i + 1), e && e.message); }
  }
  note("worked");
  if (seen.state === "pause" && clock() < seen.until) throw new Moving();
  return seen.state === "new" ? {...env, DB: env.DB_NEW} : env;
}
/** env for what still answers during the copy (the website and the app's own pages): any use of the database fails at once */
export const withoutDb = env => { const no = () => { throw new Moving(); }; return {...env, DB: {prepare: no, batch: async () => no(), exec: async () => no()}}; };
// A watch's delivery that arrives during the pause waits in the new database, next to the switch, and is handled as soon as the
// app is open again: Garmin says it tries again, but not for how long. tools/db_move.py leaves this table out of the copy.
const PART = 400000, MOST = 300;      // letters per row (a row holds 2 MB at most), rows
const HELD = "CREATE TABLE IF NOT EXISTS _db_move_held (post TEXT NOT NULL, part INTEGER NOT NULL, trusted INTEGER NOT NULL, body TEXT NOT NULL, at TEXT NOT NULL, PRIMARY KEY (post, part))";
/** Keep one delivery. false = it couldn't be kept, so the sender must hear "try again". */
export async function hold(env, body, trusted, now = Date.now()){
  try {
    const db = env.DB_NEW, post = crypto.randomUUID(), at = new Date(now).toISOString(), rows = [];
    for (let i = 0; i < body.length; i += PART) rows.push(body.slice(i, i + PART));
    await db.prepare(HELD).run();
    if (!rows.length || ((await db.prepare("SELECT COUNT(*) AS n FROM _db_move_held").first()).n || 0) + rows.length > MOST) return false;
    await db.batch(rows.map((x, i) => db.prepare("INSERT INTO _db_move_held (post, part, trusted, body, at) VALUES (?, ?, ?, ?, ?)").bind(post, i, trusted ? 1 : 0, x, at)));
    return true;
  } catch(e){ console.log("db move: a delivery couldn't be kept", e && e.message); return false; }
}
/** The app is open again: hand each kept delivery to handle(data, trusted), oldest first. One that fails is tried again next time. */
export async function release(env, handle){
  if (!env.DB_NEW) return 0;
  const db = env.DB_NEW; let posts, n = 0;
  try { posts = (await db.prepare("SELECT post, MIN(at) AS at, MAX(trusted) AS trusted FROM _db_move_held GROUP BY post ORDER BY at LIMIT 20").all()).results; }
  catch(e){ if (/no such table/i.test(String(e && e.message || e))) return 0; throw e; }
  for (const p of posts) try {
    const parts = (await db.prepare("SELECT body FROM _db_move_held WHERE post = ? ORDER BY part").bind(p.post).all()).results;
    await handle(JSON.parse(parts.map(x => x.body).join("")), !!p.trusted);
    await db.prepare("DELETE FROM _db_move_held WHERE post = ?").bind(p.post).run(); n++;
  } catch(e){ console.log("db move: a kept delivery wasn't handled", e && e.message); }
  return n;
}
/** for tests */
export const forget = () => { seen = null; missed.length = 0; };
