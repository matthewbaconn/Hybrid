// Moving the members' database to a fresh one (Dec 24, 2026). The database the app started with stops answering for up to
// 20 seconds at every ten-minute mark; a fresh one beside it doesn't. tools/db_move.py copies everything over; this file is the
// switch. The new database holds one small table, _db_move, whose only row says which database the app uses:
//   old    the first one (also when the table isn't there yet)
//   pause  neither: a copy is running, so the app says "back in a minute" and nothing is written anywhere. It ends by itself
//          at the time in `until`, back to old, so a copy that dies can't leave the app shut
//   new    the fresh one
// Nothing happens at all until wrangler.toml has the second database (binding DB_NEW).
export const FRESH_MS = 10000;      // each running copy of the server looks again after this long; the move waits longer than that
export const PAUSE_RETRY = 20;
export class Moving extends Error { constructor(){ super("Mileset is moving to a faster home. Try again in a minute."); this.name = "Moving"; } }
let seen = null, asking = null;
const read = async (db, now) => {
  let row; try { row = await db.prepare("SELECT state, until FROM _db_move WHERE id = 1").first(); }
  catch(e){ if (/no such table/i.test(String(e && e.message || e))) row = null; else throw e; }
  return {at: now, state: row && ["pause", "new"].includes(row.state) ? row.state : "old", until: row && Date.parse(row.until) || 0};
};
/** env as the app should use it now: env.DB is the database in use. Throws Moving while the copy runs, or when the switch can't
 *  be read: guessing could save something in the wrong database. */
export async function withDb(env, now = Date.now()){
  if (!env || !env.DB_NEW) return env;
  if (!seen || now - seen.at >= FRESH_MS || now < seen.at){
    asking = asking || read(env.DB_NEW, now).then(s => { seen = s; }).finally(() => { asking = null; });
    try { await asking; } catch(e){ console.log("db move: the switch can't be read", e && e.message); throw new Moving(); }
  }
  if (seen.state === "pause" && now < seen.until) throw new Moving();
  return seen.state === "new" ? {...env, DB: env.DB_NEW} : env;
}
/** env for what still answers during the copy (the website and the app's own pages): any use of the database fails at once */
export const withoutDb = env => { const no = () => { throw new Moving(); }; return {...env, DB: {prepare: no, batch: async () => no(), exec: async () => no()}}; };
/** for tests */
export const forget = () => { seen = null; asking = null; };
