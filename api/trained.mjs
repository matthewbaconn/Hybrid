// ONE definition of "trained" (Matthew, Dec 7, 2026: "3 numbers disagree ... write ONE definition ... use that single
// function for HQ, ceo_state, the morning brief and HQ alerts"). Written out in docs/metrics.md.
//
// A member "trained" on a day when that day has ANY completed workout:
//   - an in-app check-off (done), or
//   - a lift log (lift_logs), or
//   - a workout in activities: logged by hand, or synced from Garmin, Wahoo or any other linked device except Strava.
// Strava is left out of every count here (Dec 21, 2026): its API Policy 5.4 bars using Strava data for analytics, even as
// totals. That covers the workouts (COUNTED) and a session the server checked off because of one (COUNTED_DONE). A member
// who only trains through Strava counts once they check off a session, log a lift or log a workout in Mileset.
// Only days on or after the member's sign-up day count (a Strava/Garmin history import of older runs is not training
// WITH Mileset; Matthew, Nov 18). Real members only (the owner and test accounts are left out).
//
// Every number below is a COUNT. No member id, name, email or workout leaves this file.
//   trained_ever       members who trained on any day since joining
//   trained_7d         members who trained in the last 7 days (today and the 6 days before)
//   workouts_7d        training days in the last 7 days: one per member per day, however many check-offs, lifts or synced
//                      workouts that day held (so a run checked off AND synced counts once)
//   synced_7d          workouts that came in from a linked device in the last 7 days: {source: {members, workouts}}

const FOREVER = "'9999-12-31'";
/** SQL conditions for a row alias of activities / done that may be counted: nothing that came from Strava. */
export const COUNTED = a => a + ".source != 'strava'";
export const COUNTED_DONE = d => "NOT EXISTS(SELECT 1 FROM done_auto xs WHERE xs.user_id = " + d + ".user_id AND xs.key = " + d + ".key AND xs.src = 'strava')";

// SQL: did member `u` (a users row in the query) train on a day in [lo, hi)? lo and hi are SQL expressions (dates as
// YYYY-MM-DD text); lo is raised to the sign-up day. Fixed strings only, never user input.
export const trainedIn = (lo, hi, u = "u") => {
  const L = "max(substr(" + u + ".created, 1, 10), " + lo + ")";
  return "(EXISTS(SELECT 1 FROM done tx WHERE tx.user_id = " + u + ".id AND " + COUNTED_DONE("tx") + " AND substr(tx.key, 1, 10) >= " + L + " AND substr(tx.key, 1, 10) < " + hi + ") OR " +
    "EXISTS(SELECT 1 FROM lift_logs tl WHERE tl.user_id = " + u + ".id AND tl.date >= " + L + " AND tl.date < " + hi + ") OR " +
    "EXISTS(SELECT 1 FROM activities ta WHERE ta.user_id = " + u + ".id AND " + COUNTED("ta") + " AND ta.date >= " + L + " AND ta.date < " + hi + "))";
};
export const trainedEver = (u = "u") => trainedIn("substr(" + u + ".created, 1, 10)", FOREVER, u);
export const trained7d = (from, u = "u") => trainedIn(from, FOREVER, u);   // from = SQL expression for the first day of the window

// {trained_ever, trained_7d, workouts_7d, synced_7d}. real = the REAL(prefix) member filter from the Worker.
export async function trainedCounts(env, real, nowMs = Date.now()) {
  const from = new Date(nowMs - 6 * 864e5).toISOString().slice(0, 10);   // today + the 6 days before
  const h = await env.DB.prepare(
    "SELECT SUM(" + trainedEver("u") + ") AS ever, SUM(" + trained7d("?1", "u") + ") AS d7 FROM users u WHERE " + real("u.")).bind(from).first();
  // training days: distinct (member, day) pairs across check-offs, lifts and activities, inside the 7-day window and after sign-up
  const days = await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM (SELECT d.user_id AS m, substr(d.key, 1, 10) AS dd FROM done d WHERE " + COUNTED_DONE("d") + " UNION SELECT l.user_id, l.date FROM lift_logs l " +
    "UNION SELECT a.user_id, a.date FROM activities a WHERE " + COUNTED("a") + ") t JOIN users u ON u.id = t.m WHERE " + real("u.") + " AND t.dd >= ?1 AND t.dd >= substr(u.created, 1, 10)").bind(from).first();
  const rows = (await env.DB.prepare(
    "SELECT a.source AS s, COUNT(DISTINCT a.user_id) AS members, COUNT(*) AS workouts FROM activities a JOIN users u ON u.id = a.user_id WHERE " + real("u.") +
    " AND a.source != 'manual' AND " + COUNTED("a") + " AND a.date >= ?1 AND a.date >= substr(u.created, 1, 10) GROUP BY a.source").bind(from).all()).results || [];
  const synced = {};
  for (const r of rows) synced[String(r.s).slice(0, 24)] = {members: r.members || 0, workouts: r.workouts || 0};
  return {trained_ever: (h && h.ever) || 0, trained_7d: (h && h.d7) || 0, workouts_7d: (days && days.n) || 0, synced_7d: synced};
}

// Per member, for the owner's Members screen only (Dec 7): the same training days as workouts_7d above (one per member
// per day across check-offs, lifts and activities, on or after sign-up), grouped by member. trained = days > 0, so the
// screen's "trained" count is trained_ever exactly. Returns Map(user id -> {first, last, days, days_7d}); it never leaves
// the Worker except as the owner's own screen.
export async function memberTraining(env, real, nowMs = Date.now()){
  const from = new Date(nowMs - 6 * 864e5).toISOString().slice(0, 10);
  const rows = (await env.DB.prepare(
    "SELECT t.m AS id, MIN(t.dd) AS first, MAX(t.dd) AS last, COUNT(*) AS days, SUM(t.dd >= ?1) AS d7 FROM (SELECT d.user_id AS m, substr(d.key, 1, 10) AS dd FROM done d WHERE " + COUNTED_DONE("d") + " " +
    "UNION SELECT l.user_id, l.date FROM lift_logs l UNION SELECT a.user_id, a.date FROM activities a WHERE " + COUNTED("a") + ") t JOIN users u ON u.id = t.m WHERE " + real("u.") +
    " AND t.dd >= substr(u.created, 1, 10) GROUP BY t.m").bind(from).all()).results || [];
  return new Map(rows.map(r => [r.id, {first: r.first, last: r.last, days: r.days || 0, days_7d: r.d7 || 0}]));
}

// ONE definition of "started" (Dec 9, 2026, Matthew approved: "make a new member's first meal count as getting started").
// A member has started once, on or after their sign-up day, they:
//   - logged a workout: an in-app check-off (done), a lift log (lift_logs) or a workout logged by hand (activities, manual), or
//   - synced a workout from Garmin (activities, source garmin; not Strava since Dec 21, see COUNTED), or
//   - logged a meal (food).
// Other linked sources (Oura, WHOOP, Apple Health) don't make a member started on their own. Real members only, counts only.
// funnelCounts (api/worker.js) sums it as `started`: HQ's "X of N started" and funnel_daily.started, which ceo_state shows,
// so both read the same number. `trained` / logged_first_workout above stay their own counts.
export const startedIn = (lo, hi, u = "u") => {
  const L = "max(substr(" + u + ".created, 1, 10), " + lo + ")";
  return "(EXISTS(SELECT 1 FROM done sx WHERE sx.user_id = " + u + ".id AND " + COUNTED_DONE("sx") + " AND substr(sx.key, 1, 10) >= " + L + " AND substr(sx.key, 1, 10) < " + hi + ") OR " +
    "EXISTS(SELECT 1 FROM lift_logs sl WHERE sl.user_id = " + u + ".id AND sl.date >= " + L + " AND sl.date < " + hi + ") OR " +
    "EXISTS(SELECT 1 FROM activities sa WHERE sa.user_id = " + u + ".id AND sa.source IN ('manual', 'garmin') AND sa.date >= " + L + " AND sa.date < " + hi + ") OR " +
    "EXISTS(SELECT 1 FROM food sf WHERE sf.user_id = " + u + ".id AND sf.date >= " + L + " AND sf.date < " + hi + "))";
};
export const startedEver = (u = "u") => startedIn("substr(" + u + ".created, 1, 10)", FOREVER, u);
