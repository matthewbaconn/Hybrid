// Watch workouts check themselves off (Dec 11, 2026, owner approved). Members who train with a watch (Garmin, Strava,
// Oura, Apple Health and the rest) often never tap "I did it". The app already shows a synced workout that matches the
// plan as done (index.html, HP.dayMatches); this makes the server agree, so emails, HQ and pushes treat it as done too.
//
// Each cron run (api/worker.js cron, after the watch/device syncs): members with an activity row created in the last
// 3 hours, dated within the member's last 3 local days, are matched against their plan exactly as the app does
// (loadUser + HP.dayMatches). For each matched session: a done_auto row first (migration 0065); only if that row is new
// AND the member hadn't checked it off already, a done row with key YYYY-MM-DD-i. done_auto stays, so a session the
// member unticks is never added back. Test accounts (@example.com, not_members) are skipped. At most 25 members a run.
// Returns the sessions newly checked off, so the caller can send one "logged" push per member per day.
export const LOOKBACK_H = 3, DAYS_BACK = 2, MAX_MEMBERS = 25;
const HP = () => globalThis.HP;

/** deps = {loadUser, settingsOf, localNow, REAL}; nowMs for tests. */
export async function autoDone(env, deps, nowMs = Date.now()){
  const since = new Date(nowMs - LOOKBACK_H * 3600e3).toISOString(), minDate = new Date(nowMs - (DAYS_BACK + 2) * 864e5).toISOString().slice(0, 10);
  const rows = (await env.DB.prepare(
    "SELECT a.user_id, a.date FROM activities a JOIN users u ON u.id = a.user_id WHERE a.created >= ? AND a.date >= ? AND " + deps.REAL("u.") +
    " AND NOT EXISTS (SELECT 1 FROM done_auto da WHERE da.user_id = a.user_id AND da.act_id = a.id) GROUP BY a.user_id, a.date ORDER BY MAX(a.created) DESC LIMIT 200")
    .bind(since, minDate).all()).results || [];
  const byUser = new Map();
  for (const r of rows){ if (!byUser.has(r.user_id)){ if (byUser.size >= MAX_MEMBERS) continue; byUser.set(r.user_id, new Set()); } byUser.get(r.user_id).add(r.date); }
  const marked = [];
  let members = 0;
  for (const [uid, dates] of byUser){
    try {
      const st = await deps.settingsOf(env, uid), L = deps.localNow(st.tz), lo = HP().addDays(L.date, -DAYS_BACK);
      const want = [...dates].filter(d => d >= lo && d <= L.date).sort();
      if (!want.length) continue;
      const U = await deps.loadUser(env, uid, L.date); if (!U || !U.plan) continue;
      members++;
      for (const date of want){
        if (HP().preStart(U.plan, date)) continue;
        const day = HP().dayOf(U.plan, date); if (!day || !day.sessions.length) continue;
        const m = HP().dayMatches(U.plan, U.acts, date);
        for (const i of Object.keys(m)){
          const s = day.sessions[+i], a = m[i]; if (!s || s.skipped || !a || !a.id) continue;
          const key = date + "-" + i;
          const had = !!(await env.DB.prepare("SELECT 1 FROM done WHERE user_id = ? AND key = ?").bind(uid, key).first());
          const ins = await env.DB.prepare("INSERT OR IGNORE INTO done_auto (user_id, key, act_id, created, src) VALUES (?, ?, ?, ?, ?)").bind(uid, key, had ? null : a.id, new Date(nowMs).toISOString(), had ? null : a.source || null).run();
          if (!ins.meta.changes || had) continue;   // seen before (maybe unticked since), or the member's own check-off
          const d = await env.DB.prepare("INSERT OR IGNORE INTO done (user_id, key) VALUES (?, ?)").bind(uid, key).run();
          if (d.meta.changes) marked.push({user_id: uid, key, date, i: +i, act: a, session: s, today: L.date, st});
          if (d.meta.changes) Object.assign(marked[marked.length - 1], {acts: U.acts, name: s.title});   // for the notification's main number
        }
      }
    } catch(e){ console.log("autodone", e && e.message); }
  }
  return {members, marked};
}

/** in-app check-offs only: SQL condition on done row alias d (server auto rows with an activity are left out). */
export const IN_APP = d => "NOT EXISTS (SELECT 1 FROM done_auto da WHERE da.user_id = " + d + ".user_id AND da.key = " + d + ".key AND da.act_id IS NOT NULL)";
