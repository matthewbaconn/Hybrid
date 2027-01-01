// Nightly: every way a workout gets into Mileset, checked on the LIVE app (Dec 8, Matthew: "shouldn't we have a worker that
// goes to the app and test literally everything on it, like everything, all the integrations and everything, and then make
// sure that it's working, and if it's not, it fixes the issues"). Runs in .github/workflows/nightly.yml next to the browser
// test (tests/e2e.mjs, every screen) and the health report; a failure there is written to the live event log as
// nightly_audit, so Vesper opens an incident and sends a worker to fix it.
// One throwaway @example.com account (the nightly robot's kind, left out of every member count), deleted at the end.
// Checks, plain HTTP, no secrets:
//   - a workout logged by hand comes in
//   - the Apple Health Shortcut path: a key, a run and a night's sleep and HRV sent the way the Shortcut sends them come in
//   - every Connect button that is live (Strava, Garmin, and each device the server offers) hands out a sign-in link on the
//     right site with the app's id and our own callback, so a member can really connect
//   - Garmin's and Strava's delivery addresses answer (a dead route would mean no workout from that service arrives)
//   - the account and everything in it are gone after delete
//   node tests/live_integrations.mjs            (API=<base> to point it elsewhere, e.g. a local wrangler dev)
const API = process.env.API || "https://hybrid-api.hybridapp.workers.dev";
const ORIGIN = process.env.ORIGIN || "https://app.milesetapp.com";
let failed = 0;
const ok = (cond, msg, extra) => { console.log((cond ? "ok " : "::error::") + msg + (cond || extra === undefined ? "" : "  (" + JSON.stringify(extra).slice(0, 300) + ")")); if (!cond) failed++; };
const call = async (method, path, o = {}) => {
  const r = await fetch(API + path, {method, headers: {"Content-Type": "application/json", Origin: ORIGIN, ...(o.token ? {Authorization: "Bearer " + o.token} : {})}, ...(o.body !== undefined ? {body: typeof o.body === "string" ? o.body : JSON.stringify(o.body)} : {}), signal: AbortSignal.timeout(20000)});
  let j = null; try { j = await r.json(); } catch(e){}
  return {s: r.status, j: j || {}};
};
const today = new Date().toISOString().slice(0, 10);
const email = "integrations-" + Date.now() + "@example.com", pass = "Nightly-int-" + Math.random().toString(36).slice(2, 10) + "!";
let token = null;
try {
  const su = await call("POST", "/api/signup", {body: {email, password: pass, name: "Nightly", agree: true}});
  token = su.j.token;
  ok(su.s === 200 && !!token, "sign up a throwaway account", su);
  if (!token) throw new Error("no account");
  const me = async () => (await call("GET", "/api/me", {token})).j;

  // 1. by hand
  const man = await call("POST", "/api/activity", {token, body: {date: today, type: "run", name: "Nightly check run", mi: 3.1, minutes: 28}});
  ok(man.s === 200, "a workout logged by hand is saved", man);
  ok(((await me()).activities || []).some(a => a.source === "manual" && a.date === today && a.type === "run"), "…and shows in the app");

  // 2. every live Connect button gives a real sign-in link. Before Apple Health: since January 1, 2027 a new account is on Free, which
  // has room for one device, and Apple Health takes it
  const j0 = await me();
  const cb = name => encodeURIComponent(API + name);
  // Dec 9: Strava caps the app (STRAVA_CAP); while it's full, Connect is the waitlist, so check that answer and don't ask for a
  // sign-in link (that would also put this robot on the waitlist). /api/me says strava_full when the cap is reached.
  if (j0.strava_full) ok(j0.strava && j0.strava.available, "Strava is full: Connect offers the waitlist (no sign-in link while capped)", j0.strava);
  const st = j0.strava_full ? null : await call("POST", "/api/strava/start", {token});
  if (st && j0.strava && j0.strava.available) ok(st.s === 200 && /^https:\/\/www\.strava\.com\/oauth\//.test(st.j.url || "") && /client_id=\d+/.test(st.j.url) && st.j.url.includes(cb("/api/strava/callback")), "Connect Strava gives a Strava sign-in link with our callback", st.j.url || st);
  const gm = await call("POST", "/api/garmin/start", {token});
  if (gm.s !== 503) ok(gm.s === 200 && /^https:\/\/connect\.garmin\.com\//.test(gm.j.url || "") && /client_id=[^&]+/.test(gm.j.url) && gm.j.url.includes(cb("/api/garmin/callback")), "Connect Garmin gives a Garmin sign-in link with our callback", gm.j.url || gm);
  const hosts = {oura: "cloud.ouraring.com", whoop: "api.prod.whoop.com", coros: "open.coros.com", polar: "flow.polar.com", suunto: "cloudapi-oauth.suunto.com", wahoo: "api.wahooligan.com"};
  for (const d of (j0.devices || []).filter(d => d.available)){
    const r = await call("POST", "/api/device/" + d.id + "/start", {token});
    const u = (() => { try { return new URL(r.j.url); } catch(e){ return null; } })();
    ok(r.s === 200 && u && u.protocol === "https:" && (!hosts[d.id] || u.hostname === hosts[d.id]) && !!u.searchParams.get("client_id") && u.searchParams.get("redirect_uri") === API + "/api/device/" + d.id + "/callback",
      "Connect " + d.name + " gives a sign-in link on " + d.name + "'s site with our callback", r.j.url || r);
  }
  ok((j0.devices || []).some(d => d.id === "oura" && d.available) && (j0.devices || []).some(d => d.id === "whoop" && d.available), "Oura and WHOOP can be connected", (j0.devices || []).map(d => d.id + ":" + d.available));

  // 3. Apple Health Shortcut (what Apple Watch members without Strava use)
  const k = await call("POST", "/api/import-key", {token});
  ok(k.s === 200 && /^hl_/.test(k.j.key || ""), "an Apple Health key is handed out", k);
  const at = h => today + "T" + h + ":00" + "-05:00";
  const ap = await call("POST", "/api/apple/sync", {body: {key: k.j.key, tz: "America/New_York",
    workouts: [{start: at("06:10"), duration: "32 min", type: "Running", distance: "3.4 mi", energy: "350 kcal"}],
    sleep: [{start: at("00:15"), end: at("06:00"), value: "Asleep"}], hrv: [{date: at("05:30"), value: "61 ms"}]}});
  ok(ap.s === 200 && ap.j.ok && (ap.j.workouts || {}).new === 1, "the Shortcut's Apple Watch run is taken in", ap.j);
  const j2 = await me();
  ok((j2.activities || []).some(a => a.source === "apple" && a.type === "run" && a.date === today), "…and shows in the app as an Apple Watch run", (j2.activities || []).map(a => a.source + ":" + a.type));
  ok((j2.health || []).some(h => h.date === today && h.hrv === 61), "…with last night's HRV", (j2.health || []).filter(h => h.date === today));
  // Free has room for one device: a second one is refused with the upgrade answer (a Pro or free for life account gets its link)
  const g2 = await call("POST", "/api/garmin/start", {token});
  if (g2.s !== 503) ok(gm.s === 200 && (g2.s === 200 || (g2.s === 402 && g2.j.code === "PAYWALL" && g2.j.feature === "devices")), "a second device gets its link, or the upgrade answer on Free", g2);

  // 4. the addresses Garmin and Strava deliver workouts to are up (nothing is sent that could touch member data)
  const gp = await call("POST", "/api/garmin/push", {body: "[]"});
  ok(gp.s === 200, "Garmin's delivery address answers", gp.s);
  const sw = await call("GET", "/api/strava/webhook?hub.mode=subscribe&hub.challenge=x&hub.verify_token=wrong-on-purpose");
  ok(sw.s === 403, "Strava's delivery address answers (and refuses a wrong token)", sw.s);
} catch(e){ ok(false, "the integrations check crashed: " + (e && e.message || e)); }
finally {
  if (token){
    const del = await call("DELETE", "/api/account", {token, body: {password: pass}}).catch(() => ({s: 0}));
    ok(del.s === 200, "the throwaway account is deleted", {status: del.s, error: del.j && del.j.error});
    // Dec 10: one live run got a 409 here right after a 200 delete, and the re-run passed; the Worker has no 409 on
    // GET /api/me, so it came from outside our code. Ask once more after a short pause before calling it a failure, and
    // print what came back (status and the error text, never a token) so a real failure can be traced.
    let gone = await call("GET", "/api/me", {token}).catch(() => ({s: 0, j: {}}));
    if (gone.s !== 401){ console.log("note: after delete /api/me answered " + gone.s + " " + JSON.stringify(gone.j.error || "").slice(0, 120) + "; asking once more");
      await new Promise(r => setTimeout(r, 3000)); gone = await call("GET", "/api/me", {token}).catch(() => ({s: 0, j: {}})); }
    ok(gone.s === 401, "…and can't be used any more", {status: gone.s, error: gone.j.error});
  }
}
console.log(failed ? failed + " integration check(s) failed" : "integrations: all checks pass");
process.exit(failed ? 1 : 0);
