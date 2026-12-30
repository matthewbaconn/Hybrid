// For tests/open_app_trips.mjs only: the real server with every trip to the database made 40 ms long, and counted for GET /api/me.
import w from "../api/worker.js";
const TRIP = 40, nap = ms => new Promise(r => setTimeout(r, ms));
function far(db, st){
  const go = async f => { st.trips++; await nap(TRIP); return f(); };
  const stmt = (s, raw = s) => new Proxy({}, {get(_, k){
    if (k === "raw_") return raw;
    if (k === "bind") return (...a) => stmt(raw.bind(...a));
    return (...a) => go(() => raw[k](...a)); }});
  return {prepare: q => stmt(db.prepare(q)), batch: a => go(() => db.batch(a.map(x => x.raw_ || x))), exec: q => db.exec(q)};
}
export default {async fetch(req, env, ctx){
  if (new URL(req.url).pathname !== "/api/me") return w.fetch(req, env, ctx);
  const st = {trips: 0}, t0 = Date.now(), r = await w.fetch(req, {...env, DB: far(env.DB, st)}, ctx), h = new Headers(r.headers);
  h.set("x-trips", String(st.trips)); h.set("x-in-a-row", String(Math.round((Date.now() - t0) / TRIP)));
  return new Response(r.body, {status: r.status, headers: h}); }};
