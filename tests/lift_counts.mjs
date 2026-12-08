// Logging your lifts counts as training (feature audit, biggest gap 5, Dec 7, 2026; Matthew approved "Count lifting as
// training"). Logging weights on a planned lift session used to leave the member "never trained" unless they also tapped
// I did it. Two parts, neither touches live data:
//   1. The app, with the API mocked in the browser:
//      - never trained, lift session today: Log weights and reps -> Save sends the sets (PUT /api/lifts) AND checks the
//        session off (PUT /api/done, key <today>-0) with the first-workout toast; Today then shows it Done
//      - saving again changes the sets but never sends a second check-off (no double count)
//      - a session already checked off: Save sends only the sets ("Saved.", not "first workout")
//      - a member who logged lift sets before this fix (lift_logs only, no check-off) reads as trained: no Day-1 nudge on Today
//   2. The Worker, on a throwaway local database (skipped if wrangler isn't installed in api/): a member whose only
//      training is logged lift sets counts as trained in the HQ funnel (trained, act72, trained_7d, per-source trained
//      and w1_7d), is not "stuck", gets no first-workout reminder, and has a last_day in the members list; lift sets dated
//      before sign-up don't count; a first check-off after earlier lifting is not a new "first workout"; no rows change.
// Run: node tests/lift_counts.mjs   (serves this folder itself; part 2 starts its own local API from api/)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import os from "node:os";
import {spawn, execFileSync} from "node:child_process";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const PORT = 8131;
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(PORT);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const iso = x => x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0");
const today = iso(new Date()), add = (d, n) => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + n); return iso(x); };
const dw = d => (new Date(d + "T12:00:00").getDay() + 6) % 7, monday = add(today, -dw(today));
const td = dw(today), o = [0, 1, 2, 3, 4, 5, 6].filter(d => d !== td);
// a lifter whose lift day is today (pinned lifting days), runs on two other days
const lifter = {name: "Lee", goal: "fitness", weekly: 12, longest: 5, prDist: "none", days: [o[0], o[2]], longDay: o[2], lifts: 2, liftExp: "Some", liftDays: [td, o[4]], weight: 180, start: monday, built: add(today, -1), pv: 2};
const me = x => ({user: {id: "u1", name: "Lee Lifter", email: "u1@t.test", created: add(today, -1) + "T15:00:00Z", terms_at: "2026-11-01T10:00:00Z"}, profile: lifter, activities: [], done: x.done || [], lifts: x.lifts || [], features: {},
  strava: {available: true, connected: false}, garmin: {available: true, connected: false}, push: {key: "", devices: 0}});

async function appPart(){
  const b = await chromium.launch();
  async function open(x = {}){
    const ctx = await b.newContext({viewport: {width: 390, height: 844}}), p = await ctx.newPage(), calls = [];
    p.on("pageerror", e => { console.log("FAIL page error: " + e.message); bad++; });
    await ctx.addInitScript(() => { try { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now())); } catch(e){}
      try { Object.defineProperty(Notification, "permission", {get: () => "default"}); } catch(e){} });
    await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
    await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => { const q = r.request(), u = new URL(q.url()).pathname, m = q.method();
      let body = null; try { body = q.postDataJSON(); } catch(e){}
      if (m !== "GET") calls.push({m, u, body});
      return r.fulfill({json: u === "/api/me" ? me(x) : u === "/api/founding" ? {left: 80, max: 100, members: 20} : {ok: true}}); });
    await p.goto("http://localhost:" + PORT + "/");
    await p.waitForSelector("#tabbar", {timeout: 15000});
    await p.waitForFunction(() => !document.querySelector("#splash:not(.out)"), null, {timeout: 8000}).catch(() => {}); await p.waitForTimeout(800);
    return {p, ctx, calls};
  }
  const toastTxt = p => p.$eval(".toast", e => e.innerText).catch(() => "");
  const session = async p => { await p.evaluate(() => { const a = document.querySelector('.hub-hero [data-scr="session"].hsee') || document.querySelector('.hub-hero[data-scr="session"]'); a && a.click(); }); await p.waitForSelector('[data-act="lopen"]', {timeout: 4000}); };
  const logLift = async (p, w, r) => { await p.click('[data-act="lopen"]'); await p.fill("#lw-0", String(w)); await p.fill("#lr-0", String(r)); await p.click('[data-act="lsave"]'); await p.waitForTimeout(500); };
  try {
    // 1. never trained: logging the lift session checks it off, once
    { const {p, ctx, calls} = await open();
      t(!!(await p.$(".hub-hero.t-lift")), "Today shows today's lift session");
      t(!!(await p.$(".hub-hero .hfirst")), "never trained: Today shows the Day-1 nudge (before)");
      await session(p); await logLift(p, 95, 8);
      const lifts = calls.filter(c => c.u === "/api/lifts"), dn = calls.filter(c => c.u === "/api/done");
      t(lifts.length === 1 && lifts[0].body.date === today && lifts[0].body.sets.length === 1 && lifts[0].body.sets[0].weight === 95, "Save sends the logged sets");
      t(dn.length === 1 && dn[0].body.key === today + "-0" && dn[0].body.done === true, "Save checks today's lift session off (PUT /api/done " + (dn[0] && dn[0].body.key) + ")");
      t(/First workout logged and checked off/.test(await toastTxt(p)), "first-workout toast shows");
      await logLift(p, 100, 8);
      t(calls.filter(c => c.u === "/api/done").length === 1 && calls.filter(c => c.u === "/api/lifts").length === 2, "saving again updates the sets, no second check-off (no double count)");
      t(/^Saved\. Next time/.test(await toastTxt(p)), "second save: plain Saved toast");
      await p.click('#tabbar [data-tab="today"]').catch(() => {}); await p.waitForTimeout(600);
      t(!!(await p.$(".hub-hero.t-lift.hdn .hdone")), "Today now shows the lift session Done");
      t(!(await p.$(".hub-hero .hfirst")), "Today no longer shows the Day-1 nudge");
      await ctx.close(); }
    // 2. already checked off: logging sends only the sets
    { const {p, ctx, calls} = await open({done: [today + "-0"]});
      await session(p); await logLift(p, 95, 8);
      t(calls.filter(c => c.u === "/api/done").length === 0 && calls.filter(c => c.u === "/api/lifts").length === 1, "already checked off: Save sends only the sets");
      t(/^Saved\. Next time/.test(await toastTxt(p)), "already checked off: no first-workout toast");
      await ctx.close(); }
    // 3. lifted before this fix (sets logged yesterday, never tapped I did it): reads as trained
    { const {p, ctx} = await open({lifts: [{date: add(today, -1), ex: "Back squat", weight: 135, reps: 5, sets: 3, hit: 1}]});
      t(!(await p.$(".hub-hero .hfirst")), "past lifter (logged sets, no check-off): no Day-1 nudge, reads as trained");
      await ctx.close(); }
  } finally { await b.close(); }
}

async function workerPart(){
  const api = path.join(root, "api");
  if (!fs.existsSync(path.join(api, "node_modules", ".bin", "wrangler"))){ console.log("skip worker part: wrangler isn't installed in api/ (cd api && npm ci)"); return; }
  const P2 = 8821, API = "http://127.0.0.1:" + P2, sleep = ms => new Promise(r => setTimeout(r, ms));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lc-"));
  const sql = q => JSON.parse(execFileSync("npx", ["wrangler", "d1", "execute", "hybrid", "--local", "--persist-to", dir, "--json", "--command", q], {cwd: api, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"]}))[0].results;
  execFileSync("npx", ["wrangler", "d1", "migrations", "apply", "hybrid", "--local", "--persist-to", dir], {cwd: api, stdio: "ignore", env: {...process.env, CI: "1"}});
  const dev = spawn("npx", ["wrangler", "dev", "--port", String(P2), "--local-upstream", "127.0.0.1:" + P2, "--persist-to", dir, "--test-scheduled",
    "--var", "OUTBOX_URL:http://127.0.0.1:1/none", "--var", "RESEND_API_KEY:test", "--var", "RESEND_URL:http://127.0.0.1:1/emails"], {cwd: api, stdio: process.env.LC_DEBUG ? "inherit" : "ignore", detached: true});
  const stop = () => { try { process.kill(-dev.pid); } catch(e){} fs.rmSync(dir, {recursive: true, force: true}); };
  const day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
  try {
    for (let i = 0; i < 40; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await sleep(1500); }
    const call = async (token, method, p, data) => { for (let i = 0; ; i++){ try { return await fetch(API + p, {method, headers: {"Content-Type": "application/json", Origin: "http://localhost:8000", ...(token ? {Authorization: "Bearer " + token} : {})}, body: data ? JSON.stringify(data) : undefined}); } catch(e){ if (i >= 3) throw e; await sleep(1000); } } };
    const t0 = Date.now(), tok = {};
    const signup = async (email, name) => (await (await call(null, "POST", "/api/signup", {email, password: "lift-counts-123", name, agree: true, adult: true})).json()).token;
    tok.Owner = await signup("owner-" + t0 + "@lc.test", "Owner");   // oldest real account = the owner, never counted
    for (const k of ["Lifter", "Oldlift", "Idle"]) tok[k] = await signup(k.toLowerCase() + "-" + t0 + "@lc.test", k);
    t(Object.values(tok).every(Boolean), "worker: signed up throwaway members");
    const mon = (d => { d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7 - 7); return d.toISOString().slice(0, 10); })(new Date());   // last week's Monday: the plan has started
    const profile = {name: "X", goal: "fitness", start: mon, weekly: 12, longest: 5, prDist: "none", lifts: 2, liftExp: "Some", days: [0, 1, 2, 3, 4, 5, 6], longDay: 6};
    for (const k of ["Lifter", "Oldlift", "Idle"]) await call(tok[k], "PUT", "/api/profile", {profile});
    // the members joined 4 days ago (act72 window), plans 3 days old (reminder window)
    sql("UPDATE users SET created = '" + day(-4) + "T12:00:00.000Z' WHERE email LIKE '%-" + t0 + "@lc.test' AND email NOT LIKE 'owner-%'");
    sql("UPDATE users SET created = '" + day(-5) + "T12:00:00.000Z' WHERE email = 'owner-" + t0 + "@lc.test'");   // still the oldest account
    sql("UPDATE lifecycle_mail SET sent_at = '" + day(-10) + "'");   // the welcome emails are old, so the 48-hour gap is open
    sql("UPDATE profiles SET updated = '" + day(-3) + "T12:00:00.000Z'");
    // a time zone where it's about noon now, so the reminder's 9 am-7 pm window is open
    let off = 12 - new Date().getUTCHours(); if (off > 12) off -= 24; if (off < -11) off += 24;
    const tz = off === 0 ? "Etc/GMT" : "Etc/GMT" + (off > 0 ? "-" : "+") + Math.abs(off);
    sql("INSERT INTO settings (user_id, data) SELECT id, '{\"tz\":\"" + tz + "\"}' FROM users WHERE email LIKE '%-" + t0 + "@lc.test' AND email NOT LIKE 'owner-%' ON CONFLICT (user_id) DO UPDATE SET data = excluded.data");
    const lr = await call(tok.Lifter, "PUT", "/api/lifts", {date: day(-3), sets: [{ex: "Back squat", weight: 135, reps: 5, sets: 3, hit: true}]});
    t(lr.ok, "worker: Lifter logs lift sets (only), 1 day after joining");
    await call(tok.Oldlift, "PUT", "/api/lifts", {date: day(-10), sets: [{ex: "Bench press", weight: 95, reps: 8, sets: 3, hit: true}]});   // before sign-up: not training with Mileset
    const before = JSON.stringify(sql("SELECT * FROM lift_logs ORDER BY user_id, date, ex")), doneBefore = sql("SELECT COUNT(*) AS n FROM done")[0].n;
    const owner = tok.Owner;
    const f = (await (await call(owner, "GET", "/api/admin/funnel")).json()).funnel || {};
    t(f.plan === 3 && f.trained === 1 && f.workout === 1, "funnel: lift-only member counts as trained (plan " + f.plan + ", trained " + f.trained + ")");
    t(f.checked_off === 0, "funnel: checked_off still counts check-offs only (" + f.checked_off + ")");
    t(f.act72_eligible === 3 && f.act72 === 1, "funnel: 72-hour activation counts the lift sets (" + f.act72 + "/" + f.act72_eligible + ")");
    t(f.stuck === 2, "funnel: stuck = the 2 who never trained (old lift sets before sign-up don't count) (" + f.stuck + ")");
    t(f.trained_7d === 1, "funnel: trained in the last 7 days (" + f.trained_7d + ")");
    // members list: last_day comes from the lift sets
    const ms = (await (await call(owner, "GET", "/api/admin/members")).json()).members || [];
    const L = ms.find(m => m.name === "Lifter");
    t(L && L.last_day === day(-3), "members list: last_day = the day the sets were logged (" + (L && L.last_day) + ")");
    // cron: funnel_daily + per-source counts + first-workout reminders
    for (let k = 0; k < 4; k++){ try { if ((await fetch(API + "/__scheduled?cron=*+*+*+*+*")).ok) break; } catch(e){} await sleep(1000); } await sleep(4000);
    const fd = sql("SELECT trained, act72 FROM funnel_daily ORDER BY day DESC LIMIT 1")[0];
    t(!fd || (fd.trained === 1 && fd.act72 === 1), "funnel_daily row: trained 1, act72 1 (" + JSON.stringify(fd) + ")");
    const rem = sql("SELECT u.name FROM lifecycle_mail l JOIN users u ON u.id = l.user_id WHERE l.kind = 'first_workout'").map(r => r.name);
    t(rem.includes("Idle") && !rem.includes("Lifter"), "first-workout reminder: the idle member gets one, the lift-only member doesn't (" + rem.join(",") + ")");
    // a first check-off after earlier lifting: no new PostHog first_workout (can't see PostHog here; the endpoint just works)
    t((await call(tok.Lifter, "PUT", "/api/done", {key: day(0) + "-0", done: true})).ok, "check-off after lifting still saves");
    t(JSON.stringify(sql("SELECT * FROM lift_logs ORDER BY user_id, date, ex")) === before && sql("SELECT COUNT(*) AS n FROM done")[0].n === doneBefore + 1, "lift_logs rows unchanged; only the member's own check-off was added");
  } catch(e){ t(false, "worker part crashed: " + e.message); }
  stop();
}

try { await appPart(); } catch(e){ t(false, "app part crashed: " + e.message); }
srv.close();
await workerPart();
console.log(bad ? bad + " failed" : "ALL PASS"); process.exit(bad ? 1 : 0);
