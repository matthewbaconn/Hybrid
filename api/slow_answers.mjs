// Slow answers on the way in (Dec 23, 2026). Matthew: "if something's failing ... and it's keeping people from signing up ...
// we need to fix that". Now and then a sign-up, a log-in or opening the app got no answer for about 20 seconds, and no error
// was logged, because nothing failed: it only waited. Now a request on that path that is still running after SLOW_MS leaves
// one failed "slow_answer" event: the route, how long it took, and how long the database needed for the smallest possible
// question asked at that moment. "db 15" = the database was stuck; "db 0" = it was fine and something else was slow.
// Codes and whole seconds only: never an address, a name, an email or an account. tests/slow_answers.mjs
export const SLOW_MS = 6000;   // past the 5 seconds opening the app may wait for a Strava read
const WATCHED = new Set(["POST /api/signup", "POST /api/login", "POST /api/login/2fa", "POST /api/auth/google", "POST /api/auth/apple",
  "GET /api/me", "PUT /api/settings", "PUT /api/profile", "POST /api/account/terms", "POST /api/account/setup-step"]);
export const watched = (method, path) => WATCHED.has(method + " " + path);
/** The event's text, from numbers and the route only. */
export const slowDetail = (method, route, ms, dbMs, finished) => method + " " + route + " " + Math.round(ms / 1000) + ", db " + Math.round(dbMs / 1000) + (finished ? "" : ", down");
let lastAt = 0;   // one event a minute per copy of the Worker: a stall touches many requests at once
/** Watches one request without ever delaying or changing its answer. work: the request's promise. log(detail): writes the event. */
export async function watchSlow({work, method, route, ping, log, slowMs = SLOW_MS, maxMs = 25000, gapMs = 60000, now = () => Date.now()}){
  const t0 = now(); let timer, settled = false;
  const end = Promise.resolve(work).then(() => {}, () => {}).then(() => { settled = true; });
  const after = ms => new Promise(r => { timer = setTimeout(r, ms); });
  await Promise.race([end, after(slowMs)]); clearTimeout(timer);
  if (settled || t0 - lastAt < gapMs) return false;
  lastAt = t0;
  const p0 = now(); let dbMs = null;
  const asked = Promise.resolve().then(ping).then(() => {}, () => {}).then(() => { dbMs = now() - p0; });
  await Promise.race([Promise.all([end, asked]), after(maxMs - slowMs)]); clearTimeout(timer);
  await log(slowDetail(method, route, now() - t0, dbMs === null ? now() - p0 : dbMs, settled));
  return true;
}
export const _reset = () => { lastAt = 0; };   // tests only
