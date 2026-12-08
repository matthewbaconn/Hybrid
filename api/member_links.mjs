// Linked-app health for the owner's Members screen (Dec 7, 2026). Pure, so tests/member_links.mjs can check it.
// A link is "failing" when the service told us it needs a reconnect, "stale" when nothing has come in for over 48 hours
// (or never, once it has been linked for 48 hours), otherwise "ok". Strava members on the waitlist are "waitlist".
// Strava and Apple Health only send when there's something new, so "stale" can also mean a quiet two days: it's a
// prompt to look, not proof the link broke.
export const STALE_MS = 48 * 3600e3;
const ms = t => { const x = Date.parse(t || ""); return isFinite(x) ? x : null; };

export function linkHealth(l, nowMs = Date.now()){
  if (l.waitlist && !l.connected) return "waitlist";
  if (!l.connected) return "off";
  if (l.status === "reconnect") return "failing";
  const last = ms(l.last), since = ms(l.since);
  if (last != null) return nowMs - last > STALE_MS ? "stale" : "ok";
  return since == null || nowMs - since > STALE_MS ? "stale" : "ok";   // linked, nothing in yet
}

// rows from the link tables -> {user id: [{app, name, since, last, health, note}]}, in a fixed order
export function linksByMember({strava = [], waitlist = [], garmin = [], apple = [], devices = []}, names = {}, nowMs = Date.now()){
  const out = {}, add = (id, x) => { (out[id] || (out[id] = [])).push({...x, health: linkHealth(x, nowMs)}); };
  const wl = new Set(waitlist.map(r => r.user_id)), sv = new Set(strava.map(r => r.user_id));
  for (const r of strava) add(r.user_id, {app: "strava", name: "Strava", connected: true, since: null, last: r.last_sync || null});
  for (const id of wl) if (!sv.has(id)) add(id, {app: "strava", name: "Strava", connected: false, waitlist: true, since: null, last: null});
  for (const r of garmin) add(r.user_id, {app: "garmin", name: "Garmin", connected: true, since: r.connected || null, last: r.last_push || null});
  for (const r of apple) add(r.user_id, {app: "apple", name: "Apple Health", connected: true, since: r.created || null, last: r.last_used || null});
  for (const r of devices) add(r.user_id, {app: r.provider, name: names[r.provider] || r.provider, connected: true, since: r.connected || null, last: r.last_sync || null, status: r.status || null, tried: r.last_try || null});
  for (const id of Object.keys(out)) out[id] = out[id].map(({connected, waitlist, status, ...x}) => x);   // the screen needs health, not the raw flags
  return out;
}
