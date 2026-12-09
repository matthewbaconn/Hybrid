// Strava waitlist test (Dec 6, 2026, Matthew: "keep the 10-athlete cap ... change the 'ask Matthew' message to a waitlist").
// Runs its own local API against a fake Strava and a throwaway local database, with the cap set to 3. Checks that
//   - Strava saying "limit" on connect puts the member on strava_waitlist, once, and sends them back with ?strava=limit
//   - /api/me gives strava_wait {position, open} only to a member on the list (open = a spot is free and they are in the first ones)
//   - connecting for real takes the member off the list
//   - the 15-minute cron asks at most (cap - linked) members, never the same one twice within 48 hours, and nobody when full
//   - Dec 8 (Matthew: "Is the waiting list showing for people that can't connect Strava?"): when the spots are full, /api/me says
//     strava_full, Connect puts the member straight on the list instead of sending them to Strava, a refusal on Strava's own page
//     counts as full (not a cancel), and every try is logged as strava_connect
//   cd api && node ../tests/strava_wait.mjs
import http from "node:http";
import {spawn, execFileSync} from "node:child_process";
import {mkdtempSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";

const PORT = 8798, MOCK = 9918, API = "http://127.0.0.1:" + PORT;
let failed = 0, strava = "limit";   // what the fake Strava answers to the code exchange
const ok = (cond, msg) => { console.log((cond ? "ok " : "::error::") + msg); if (!cond) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const mock = http.createServer((req, res) => { let b = ""; req.on("data", c => b += c); req.on("end", () => { res.setHeader("Content-Type", "application/json");
  if (req.url.startsWith("/oauth/token")){
    if (strava === "limit"){ res.statusCode = 403; res.end(JSON.stringify({message: "Rate Limit Exceeded", errors: [{resource: "Application", field: "athlete_count", code: "limit exceeded"}]})); return; }
    res.end(JSON.stringify({access_token: "t", refresh_token: "r", expires_at: Math.floor(Date.now() / 1000) + 21600, athlete: {id: 4242, firstname: "Pat", lastname: "Runner"}})); return; }
  res.statusCode = 404; res.end("{}"); }); }).listen(MOCK, "127.0.0.1");

const dir = mkdtempSync(join(tmpdir(), "swait-"));
const sql = q => { for (let i = 1; ; i++){ try { return JSON.parse(execFileSync("npx", ["wrangler", "d1", "execute", "hybrid", "--local", "--persist-to", dir, "--json", "--command", q], {encoding: "utf8", stdio: ["ignore", "pipe", "pipe"]}))[0].results; } catch(e){ if (i >= 4) throw e; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1500 * i); } } };
execFileSync("npx", ["wrangler", "d1", "migrations", "apply", "hybrid", "--local", "--persist-to", dir], {stdio: "ignore", env: {...process.env, CI: "1"}});
const dev = spawn("npx", ["wrangler", "dev", "--port", String(PORT), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir, "--test-scheduled",
  "--var", "STRAVA_BASE:http://127.0.0.1:" + MOCK, "--var", "STRAVA_CLIENT_ID:cid", "--var", "STRAVA_CLIENT_SECRET:sec", "--var", "STRAVA_CAP:3"], {stdio: "ignore", detached: true});
const stop = () => { try { process.kill(-dev.pid); } catch(e){} mock.close(); rmSync(dir, {recursive: true, force: true}); };

// a time zone where it's about noon right now, so the 8 am-9 pm window is open
let off = 12 - new Date().getUTCHours(); if (off > 12) off -= 24; if (off < -11) off += 24;
const tz = off === 0 ? "Etc/GMT" : "Etc/GMT" + (off > 0 ? "-" : "+") + Math.abs(off);

try {
  for (let i = 0; i < 40; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await sleep(1500); }
  const call = (token, method, path, data) => fetch(API + path, {method, headers: {"Content-Type": "application/json", Origin: "http://localhost:8000", ...(token ? {Authorization: "Bearer " + token} : {})}, body: data ? JSON.stringify(data) : undefined});
  const t0 = Date.now(), tok = {};
  for (const n of ["Owner", "Linka", "Linkb", "Ann", "Bob", "Cy", "Dee", "Eve"]){ tok[n] = (await (await call(null, "POST", "/api/signup", {email: n.toLowerCase() + "-" + t0 + "@sw.test", password: "strava-wait-123", name: n, agree: true, adult: true})).json()).token; ok(!!tok[n], "signed up " + n); }
  const id = {}; for (const r of sql("SELECT id, name FROM users")) id[r.name] = r.id;
  // two members already linked: 2 of the 3 spots are taken
  sql(`INSERT INTO strava_links (user_id, athlete_id, access_token, refresh_token, expires_at) VALUES ('${id.Linka}', 'a1', 't', 'r', 1), ('${id.Linkb}', 'a2', 't', 'r', 1);
       INSERT INTO settings (user_id, data) VALUES ('${id.Ann}', '{"tz":"${tz}"}'), ('${id.Bob}', '{"tz":"${tz}"}') ON CONFLICT (user_id) DO UPDATE SET data = excluded.data;
       INSERT INTO push_subs (endpoint, user_id, p256dh, auth, created) VALUES ('https://push.invalid/ann', '${id.Ann}', 'k', 'a', '2026-12-01'), ('https://push.invalid/bob', '${id.Bob}', 'k', 'a', '2026-12-01')`);
  const tryConnect = async name => {   // the member taps Connect Strava, comes back from Strava with a code
    const j = await (await call(tok[name], "POST", "/api/strava/start")).json();
    const state = new URL(j.url).searchParams.get("state");
    const r = await fetch(API + "/api/strava/callback?state=" + state + "&code=abc&scope=read,activity:read_all", {redirect: "manual"});
    return r.headers.get("location") || "";
  };
  const me = async name => await (await call(tok[name], "GET", "/api/me")).json();
  const wl = () => sql("SELECT user_id, notified FROM strava_waitlist ORDER BY created");

  // 0. Dee and Eve start connecting while a spot is still free (their Strava page is open)
  const startState = async name => new URL((await (await call(tok[name], "POST", "/api/strava/start")).json()).url).searchParams.get("state");
  const deeState = await startState("Dee"), eveState = await startState("Eve");
  ok(!("strava_full" in (await me("Cy"))), "with a spot free, /api/me does not say strava_full");
  const eveBack = (await fetch(API + "/api/strava/callback?state=" + eveState + "&error=access_denied", {redirect: "manual"})).headers.get("location") || "";
  ok(/strava=cancelled/.test(eveBack), "Eve backs out on Strava's page with a spot free: cancelled, not the waitlist (" + eveBack + ")");

  // 1. Strava is full: the member is put on the list, once
  ok(/strava=limit/.test(await tryConnect("Ann")), "Ann: Strava says full, she comes back with strava=limit");
  await sleep(20);
  ok(/strava=limit/.test(await tryConnect("Bob")), "Bob: same");
  ok(/strava=limit/.test(await tryConnect("Ann")), "Ann tries again");
  ok(wl().length === 2 && wl()[0].user_id === id.Ann && wl()[1].user_id === id.Bob, "two rows, in the order they joined, Ann only once");
  ok(sql("SELECT COUNT(*) AS n FROM strava_links")[0].n === 2, "nobody was linked by it (Strava still needs their own tap)");

  // 2. /api/me: only for members on the list; one spot is free, so only the first is open
  const a = await me("Ann"), b = await me("Bob");
  ok(a.strava_wait && a.strava_wait.position === 1 && a.strava_wait.open === true, "Ann: position 1, spot open (" + JSON.stringify(a.strava_wait) + ")");
  ok(b.strava_wait && b.strava_wait.position === 2 && b.strava_wait.open === false, "Bob: position 2, not open (" + JSON.stringify(b.strava_wait) + ")");
  ok(!("strava_wait" in (await me("Cy"))), "a member not on the list gets no strava_wait");

  // 3. the cron asks at most (cap - linked) = 1 member, once
  const tick = async () => { for (let k = 0; k < 4; k++){ try { if ((await fetch(API + "/__scheduled?cron=*+*+*+*+*")).ok) break; } catch(e){} await sleep(1000); } await sleep(4000); };
  await tick();
  let w = wl(); const first = w[0].notified;
  ok(!!first && w[1].notified === null, "cron asked Ann only (one spot), Bob not (" + JSON.stringify(w.map(x => !!x.notified)) + ")");
  ok(sql("SELECT COUNT(*) AS n FROM events WHERE kind = 'strava_wait' AND detail = '1 open, 1 sent'")[0].n === 1, "the log has counts only");
  await tick();
  ok(wl()[0].notified === first && wl()[1].notified === null, "second cron run: Ann is not asked again within 48 hours");
  sql(`UPDATE strava_waitlist SET notified = '${new Date(Date.now() - 49 * 3600e3).toISOString()}' WHERE user_id = '${id.Ann}'`);
  await tick();
  ok(wl()[0].notified > first && wl()[1].notified === null, "49 hours later she is asked once more");

  // 4. Ann connects for real: off the list, spots now full
  strava = "ok";
  ok(/strava=connected/.test(await tryConnect("Ann")), "Ann connects when her spot is open");
  ok(sql("SELECT COUNT(*) AS n FROM strava_links WHERE user_id = '" + id.Ann + "'")[0].n === 1 && wl().length === 1 && wl()[0].user_id === id.Bob, "Ann is linked and off the list, Bob remains");
  const b2 = await me("Bob"), a2 = await me("Ann");
  ok(b2.strava_wait && b2.strava_wait.position === 1 && b2.strava_wait.open === false, "Bob is now first in line but no spot is open (" + JSON.stringify(b2.strava_wait) + ")");
  ok(!("strava_wait" in a2) && a2.strava.connected === true, "Ann no longer has strava_wait");
  const before = sql("SELECT COUNT(*) AS n FROM events WHERE kind = 'strava_wait'")[0].n;
  await tick();
  ok(wl()[0].notified === null && sql("SELECT COUNT(*) AS n FROM events WHERE kind = 'strava_wait'")[0].n === before, "cron with Strava full asks nobody");

  // 5. all 3 spots taken: the app is told up front, and Connect joins the list without a trip to Strava
  const c = await me("Cy");
  ok(c.strava_full === true && !("strava_wait" in c), "Cy (not linked, not waiting) gets strava_full");
  ok(!("strava_full" in b2) && !("strava_full" in a2), "Bob (waiting) and Ann (linked) do not");
  const cj = await (await call(tok.Cy, "POST", "/api/strava/start")).json();
  ok(!cj.url && cj.waitlist && cj.waitlist.position === 2, "Cy taps Connect: no Strava link, straight onto the list at #2 (" + JSON.stringify(cj) + ")");
  ok(wl().length === 2 && wl()[1].user_id === id.Cy && !("strava_full" in (await me("Cy"))) && (await me("Cy")).strava_wait.position === 2, "Cy is on the list and /api/me now shows his place instead");
  // 6. Dee's Strava page refuses her (the app is full there too): waitlist, not "cancelled"
  const deeBack = (await fetch(API + "/api/strava/callback?state=" + deeState + "&error=access_denied", {redirect: "manual"})).headers.get("location") || "";
  ok(/strava=limit/.test(deeBack) && wl().some(x => x.user_id === id.Dee), "Dee refused on Strava's page while full: strava=limit and on the list (" + deeBack + ")");
  const ev = sql("SELECT detail, COUNT(*) AS n FROM events WHERE kind = 'strava_connect' GROUP BY detail");
  const evn = d => (ev.find(x => x.detail === d) || {n: 0}).n;
  ok(evn("limited") >= 5 && evn("cancelled") === 1 && evn("connected") === 1, "every connect try is logged, counts only (" + JSON.stringify(ev) + ")");
  // a full app is expected demand, not a failure: "limited" must never count against the failure detector
  ok(sql("SELECT COUNT(*) AS n FROM events WHERE kind = 'strava_connect' AND detail = 'limited' AND ok = 0")[0].n === 0, "waitlist hits are logged ok, not as failures");
} catch(e){ ok(false, "test crashed: " + (e && e.message)); }
stop();
console.log(failed ? failed + " check(s) failed" : "ALL PASS");
process.exit(failed ? 1 : 0);
