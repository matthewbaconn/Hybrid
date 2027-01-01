// Fasting timer (Jan 1, 2027). The owner: "a fasting button for the food tab, in case people want to fast, and that locks the food
// tracking section and holds a timer and sends a notification on when its done."
//   - 12, 14 or 16 hours, never longer. Members under 18 are refused here as well as in the app.
//   - Food targets don't change because of a fast, and nothing here stops food from being saved: the app pauses its own buttons, and
//     saving food for today ends the fast.
//   - The app starts a fast on a quarter hour, so it ends on one and the 15-minute job sends "Fast done" on time. In quiet hours it waits
//     for the morning. It answers the member's own timer, so like a workout review it is outside the daily limit.
//   - Held with api/build13.mjs ("fasting"). tests/fast.mjs
import { tidy } from "./member_push.mjs";
export const HOURS = [12, 14, 16], LATE_MS = 12 * 3600e3;
const MIN = 60e3, H = 3600e3, iso = ms => new Date(ms).toISOString();
export const doneCopy = (hours, endsAt) => tidy({title: "Fast done · " + hours + " h", body: "Food logging is open again. Log your first meal.", tag: "fast-" + endsAt.slice(0, 16), url: "./#food"});

/** What the app asked for, checked: {started_at, hours, ends_at}, or {error} in words a member can read. */
export function fastOf(b, nowMs){
  const hours = +(b && b.hours), at = Date.parse(b && b.start);
  if (!HOURS.includes(hours)) return {error: "Pick 12, 14 or 16 hours."};
  if (!Number.isFinite(at) || at > nowMs + 2 * MIN || at < nowMs - 24 * H) return {error: "Check the time you last ate."};
  const s = Math.floor(at / (15 * MIN)) * 15 * MIN, e = s + hours * H;
  if (e <= nowMs) return {error: "That fast would already be over. Pick a longer one or a later time."};
  return {started_at: iso(s), hours, ends_at: iso(e)};
}
export const fasting = ({ok, HttpError, settingsOf, quietNow, pushTo, logEvent}) => {
  const out = r => r && {start: r.started_at, end: r.ends_at, hours: r.hours};
  /** the fast running now, or null. Never breaks /api/me */
  const current = async (env, id) => { try { return out(await env.DB.prepare("SELECT * FROM fasts WHERE user_id = ? AND ends_at > ?").bind(id, iso(Date.now())).first()); } catch(e){ return null; } };
  async function start(env, user, b){
    if (!(await ok(env, user.id, "fasting"))) throw new HttpError(404, "Not found.");
    const p = await env.DB.prepare("SELECT data FROM profiles WHERE user_id = ?").bind(user.id).first(); let age = 0; try { age = +JSON.parse(p.data).age || 0; } catch(e){}
    if (age && age < 18) throw new HttpError(403, "The fasting timer is for adults.");
    const f = fastOf(b, Date.now()); if (f.error) throw new HttpError(400, f.error);
    await env.DB.prepare("INSERT INTO fasts (user_id, started_at, hours, ends_at, told) VALUES (?1, ?2, ?3, ?4, 0) ON CONFLICT (user_id) DO UPDATE SET started_at = ?2, hours = ?3, ends_at = ?4, told = 0").bind(user.id, f.started_at, f.hours, f.ends_at).run();
    return {fast: out(f)};
  }
  async function end(env, user){ await env.DB.prepare("DELETE FROM fasts WHERE user_id = ?").bind(user.id).run(); return {ok: true}; }
  /** every 15 minutes: the fasts that are over and not told yet. The claim is one UPDATE, so two runs at once send one notification */
  async function sendDue(env){
    const t = Date.now(), due = (await env.DB.prepare("SELECT * FROM fasts WHERE told = 0 AND ends_at <= ? LIMIT 500").bind(iso(t)).all()).results || [];
    let n = 0;
    for (const f of due){ try {
      const st = await settingsOf(env, f.user_id), late = t - Date.parse(f.ends_at) > LATE_MS;
      if (!late && quietNow(st)) continue;   // the next run after quiet hours
      const c = await env.DB.prepare("UPDATE fasts SET told = 1 WHERE user_id = ? AND told = 0 AND ends_at = ?").bind(f.user_id, f.ends_at).run();
      if (!c.meta.changes || late) continue;
      if (await pushTo(env, f.user_id, doneCopy(f.hours, f.ends_at)) > 0) n++;
    } catch(e){ await logEvent(env, "fast", false, "push " + (e && e.name || "error")); } }
    return n;
  }
  return {current, start, end, sendDue};
};
