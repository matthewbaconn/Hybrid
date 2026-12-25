// Server-enforced Free vs Paid limits behind PAYWALL_ENABLED (OFF by default):
//   - PAYWALL_ENABLED OFF: nothing is blocked
//   - PAYWALL_ENABLED ON:
//     * Free: 1 food photo/day, 3 coach questions/week, 30-day history cutoff, 1 active device (extra paused, not deleted, resumes on upgrade), no meal prep / race search / Garmin watch workouts / auto-adjust / race-week carb load
//     * Trial, Paid (up to 30 photos/day), Founding 100, Comped, Referral month: all unlocked
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import worker from "../api/worker.js";

const root = fileURLToPath(new URL("..", import.meta.url));
function openSqliteD1(){
  const raw = new DatabaseSync(":memory:");
  const wrapStmt = (sql, params = []) => {
    const stmt = raw.prepare(sql);
    return {
      bind(...args){ return wrapStmt(sql, args); },
      async first(col){
        const row = stmt.get(...params);
        if (!row) return null;
        return col ? row[col] : row;
      },
      async all(){ return { results: stmt.all(...params), success: true }; },
      async run(){
        if (/^\s*(SELECT|WITH|PRAGMA)\b/i.test(sql)) return { results: stmt.all(...params), success: true };
        const info = stmt.run(...params);
        return { success: true, results: [], meta: { changes: Number(info.changes), last_row_id: Number(info.lastInsertRowid) } };
      },
    };
  };
  const db = {
    raw,
    prepare(sql){ return wrapStmt(sql); },
    async exec(sql){ raw.exec(sql); },
    async batch(stmts){
      const out = [];
      raw.exec("BEGIN");
      try { for (const s of stmts) out.push(await s.run()); raw.exec("COMMIT"); }
      catch(e){ try { raw.exec("ROLLBACK"); } catch{} throw e; }
      return out;
    },
  };
  const migDir = path.join(root, "api", "migrations");
  for (const f of fs.readdirSync(migDir).filter(x => x.endsWith(".sql")).sort()){
    raw.exec(fs.readFileSync(path.join(migDir, f), "utf8"));
  }
  return db;
}

// Local mock HTTP server for Anthropic + Garmin watch push (no network)
const mockSrv = http.createServer((req, res) => {
  let body = "";
  req.on("data", d => body += d);
  req.on("end", () => {
    if (req.url.includes("/v1/messages")){
      let text = JSON.stringify({items: [{name: "Eggs", cal: 210, protein: 18, carbs: 2, fat: 14}], note: ""});
      if (/coach/i.test(body)) text = JSON.stringify({answer: "Keep your easy pace relaxed today.", actions: []});
      else if (/preps/i.test(body)) text = JSON.stringify({preps: [{label: "Prep 1", meals: [{slot: "Breakfast", name: "Oats", cal: 500, protein: 30, how: "Cook"}]}], grocery: [{section: "Grains & bread", items: ["Oats"]}], tips: ["Stay hydrated"]});
      else if (/races/i.test(body)) text = JSON.stringify({races: [{name: "Boston Marathon", date: "2028-04-17", city: "Boston", sport: "marathon", url: "https://example.org"}]});
      res.writeHead(200, {"Content-Type": "application/json"});
      return res.end(JSON.stringify({content: [{type: "text", text}], usage: {input_tokens: 10, output_tokens: 10}}));
    }
    if (req.url.includes("/user/permissions")){
      res.writeHead(200, {"Content-Type": "application/json"});
      return res.end(JSON.stringify({permissions: ["ACTIVITY_EXPORT", "WORKOUT_IMPORT"]}));
    }
    if (req.url.includes("/training-api/")){
      res.writeHead(200, {"Content-Type": "application/json"});
      return res.end(JSON.stringify({workoutId: "wk-1", workoutScheduleId: "sch-1"}));
    }
    res.writeHead(200, {"Content-Type": "application/json"});
    res.end("{}");
  });
});
await new Promise(r => mockSrv.listen(0, "127.0.0.1", r));
const mockBase = "http://127.0.0.1:" + mockSrv.address().port;

const db = openSqliteD1();
const baseEnv = {
  DB: db,
  OWNER_EMAIL: "owner@lim.test",
  APP_URL: "https://app.milesetapp.com",
  OUTBOX_URL: "http://127.0.0.1:1/none",
  ANTHROPIC_API_KEY: "sk-ant-mock",
  ANTHROPIC_URL: mockBase + "/v1/messages",
  GARMIN_API: mockBase,
  GARMIN_CLIENT_ID: "g-id",
  GARMIN_CLIENT_SECRET: "g-sec",
  OURA_CLIENT_ID: "o-id",
  OURA_CLIENT_SECRET: "o-sec",
  STRAVA_CLIENT_ID: "s-id",
  STRAVA_CLIENT_SECRET: "s-sec",
};
const envOff = {...baseEnv, PAYWALL_ENABLED: "0"};
const envOn = {...baseEnv, PAYWALL_ENABLED: "1"};
const ctx = { waitUntil(p){ return Promise.resolve(p).catch(() => {}); } };

async function call(env, m, p, tok, body){
  const headers = { Origin: "https://app.milesetapp.com" };
  if (tok) headers.Authorization = "Bearer " + tok;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const r = await worker.fetch(new Request("https://hybrid-api.hybridapp.workers.dev" + p, {
    method: m, headers, body: body === undefined ? undefined : JSON.stringify(body),
  }), env, ctx);
  return { s: r.status, j: await r.json().catch(() => ({})) };
}

try {
  // Seed owner + members (post-2027 dates so they aren't auto-Founding unless intended)
  const mk = async (email, founding = false) => {
    const r = await call(envOn, "POST", "/api/signup", null, { email, password: "Password123!", name: email.split("@")[0], agree: true });
    assert.equal(r.s, 200);
    if (!founding) await db.prepare("UPDATE users SET created = '2027-02-01T00:00:00.000Z' WHERE id = ?").bind(r.j.user.id).run();
    const tok = r.j.token, uid = r.j.user.id;
    await db.prepare("INSERT OR REPLACE INTO settings (user_id, data) VALUES (?, ?)").bind(uid, JSON.stringify({ai: true, tz: "America/New_York"})).run();
    await call(envOn, "PUT", "/api/profile", tok, {
      profile: {
        name: "Runner", start: "2027-01-25", raceDate: "2027-05-01", goal: "marathon",
        days: [1, 3, 5, 6], longDay: 6, lifts: 2, sex: "m", wt: 170, goalWt: 170, age: 30, ht: 70, act: "mod",
        runDays: [1, 3, 5, 6], liftDays: [2, 4],
      }
    });
    return { tok, uid };
  };

  await mk("owner@lim.test");
  const freeU = await mk("free@lim.test");
  const trialU = await mk("trial@lim.test");
  const paidU = await mk("paid@lim.test");
  const foundU = await mk("founder@lim.test", true);
  const compU = await mk("comp@lim.test");
  const refU = await mk("ref@lim.test");

  // Set tiers
  const fut = new Date(Date.now() + 20 * 864e5).toISOString();
  await db.prepare("UPDATE users SET plan = 'paid', source = 'apple', expires_at = ?, trial = 1 WHERE id = ?").bind(fut, trialU.uid).run();
  await db.prepare("UPDATE users SET plan = 'paid', source = 'stripe', expires_at = ?, trial = 0 WHERE id = ?").bind(fut, paidU.uid).run();
  await db.prepare("UPDATE users SET plan = 'comp', source = 'comp', expires_at = NULL WHERE id = ?").bind(compU.uid).run();
  await db.prepare("UPDATE users SET referral_code = 'CREATOR1', referral_free_until = ? WHERE id = ?").bind(fut, refU.uid).run();

  // Seed old (45d) & recent (5d) history rows + 2 devices (garmin older than oura) on freeU
  const d45 = new Date(Date.now() - 45 * 864e5).toISOString().slice(0, 10);
  const d5 = new Date(Date.now() - 5 * 864e5).toISOString().slice(0, 10);
  await db.prepare("INSERT INTO food (id, user_id, date, meal, name, cal, protein, carbs, fat, created) VALUES (?, ?, ?, 'Lunch', 'Old Meal', 500, 30, 50, 15, ?)").bind("f45", freeU.uid, d45, d45 + "T12:00:00Z").run();
  await db.prepare("INSERT INTO food (id, user_id, date, meal, name, cal, protein, carbs, fat, created) VALUES (?, ?, ?, 'Lunch', 'Recent Meal', 600, 40, 60, 20, ?)").bind("f5", freeU.uid, d5, d5 + "T12:00:00Z").run();
  await db.prepare("INSERT INTO activities (id, user_id, source, ext_id, date, type, name, mi, minutes, created) VALUES (?, ?, 'manual', 'e45', ?, 'run', 'Old Run', 5, 45, ?)").bind("a45", freeU.uid, d45, d45 + "T08:00:00Z").run();
  await db.prepare("INSERT INTO activities (id, user_id, source, ext_id, date, type, name, mi, minutes, created) VALUES (?, ?, 'manual', 'e5', ?, 'run', 'New Run', 4, 35, ?)").bind("a5", freeU.uid, d5, d5 + "T08:00:00Z").run();

  const futureExp = Math.floor(Date.now() / 1000) + 86400;
  await db.prepare("INSERT INTO garmin_links (user_id, garmin_user_id, access_token, refresh_token, expires_at, connected) VALUES (?, 'g1', 'gtok', 'gref', ?, '2027-02-01T00:00:00Z')").bind(freeU.uid, futureExp).run();
  await db.prepare("INSERT INTO device_links (user_id, provider, ext_user_id, access_token, refresh_token, expires_at, connected) VALUES (?, 'oura', 'o1', 'otok', 'oref', ?, '2027-02-02T00:00:00Z')").bind(freeU.uid, futureExp).run();

  // 1. PAYWALL_ENABLED OFF: nothing is blocked for freeU
  const meOff = await call(envOff, "GET", "/api/me", freeU.tok);
  assert.equal(meOff.s, 200);
  assert.equal(meOff.j.limits.limited, false);
  assert.equal(meOff.j.food.length, 2, "PAYWALL OFF keeps >30d food");
  assert.equal(meOff.j.activities.length, 2, "PAYWALL OFF keeps >30d activities");
  assert.equal(meOff.j.garmin.paused, false);
  assert.equal(meOff.j.devices.find(x => x.id === "oura").paused, false);
  for (let i = 0; i < 4; i++){
    assert.equal((await call(envOff, "POST", "/api/food/analyze", freeU.tok, { image: "aGVsbG8=" })).s, 200);
    assert.equal((await call(envOff, "POST", "/api/ask", freeU.tok, { q: "Question " + i })).s, 200);
  }
  assert.equal((await call(envOff, "POST", "/api/mealplan", freeU.tok, { cal: 2400, protein: 160 })).s, 200);
  assert.equal((await call(envOff, "POST", "/api/races/search", freeU.tok, { q: "Boston" })).s, 200);
  assert.equal((await call(envOff, "POST", "/api/device/strava/sync", freeU.tok)).s !== 402, true);
  assert.equal((await call(envOff, "POST", "/api/garmin/workouts", freeU.tok)).s, 200);

  // Reset usage counters for PAYWALL_ENABLED ON phase
  await db.prepare("DELETE FROM food_photo_usage").run();
  await db.prepare("DELETE FROM coach_weekly_usage").run();
  await db.prepare("DELETE FROM ai_usage").run();

  // 2. PAYWALL_ENABLED ON - Free user limits
  const meFree = await call(envOn, "GET", "/api/me", freeU.tok);
  assert.equal(meFree.s, 200);
  assert.equal(meFree.j.limits.limited, true);
  assert.equal(meFree.j.limits.auto_adjust, false);
  assert.equal(meFree.j.limits.dynamic_fuel, true, "rising food targets are free (Boss, Dec 24); Build 12 reads this");
  assert.equal(meFree.j.limits.fuel_extras, false);
  assert.equal(meFree.j.limits.watch_workouts, false);
  assert.equal(meFree.j.limits.meal_prep, false);
  assert.equal(meFree.j.limits.race_search, false);
  assert.equal(meFree.j.limits.history_days, 30);
  assert.equal(meFree.j.limits.max_devices, 1);
  assert.equal(meFree.j.food_photos.limit, 1);
  assert.equal(meFree.j.food.length, 1, "Free limited to last 30 days of food");
  assert.equal(meFree.j.activities.length, 1, "Free limited to last 30 days of activities");

  // Extra device paused, 1st active, link rows preserved!
  assert.equal(meFree.j.garmin.paused, false, "oldest connected device stays active");
  assert.equal(meFree.j.devices.find(x => x.id === "oura").paused, true, "extra device pauses instead of deleting");
  assert.equal((await call(envOn, "POST", "/api/device/oura/sync", freeU.tok)).s, 402, "paused extra device blocked on sync");
  // Dec 21: Strava is free for everyone (its API Policy 5.8): connecting works beside a full device spot, it never takes that
  // spot, is never paused, and its workouts aren't cut to 30 days
  const st = await call(envOn, "POST", "/api/strava/start", freeU.tok);
  assert.equal(st.s, 200, "a Free member with a device linked can still connect Strava"); assert.ok(/oauth/.test(st.j.url || ""), "…and gets Strava's sign-in");
  await db.prepare("INSERT INTO strava_links (user_id, athlete_id, athlete_name, access_token, refresh_token, expires_at, last_sync) VALUES (?, '77', 'Free', 't', 'r', ?, '2020-01-01T00:00:00Z')").bind(freeU.uid, futureExp).run();
  await db.prepare("INSERT INTO activities (id, user_id, source, ext_id, date, type, name, mi, minutes, created) VALUES ('s45', ?, 'strava', '45', ?, 'run', 'Old Strava Run', 5, 45, ?)").bind(freeU.uid, d45, d45 + "T08:00:00Z").run();
  const meS = await call(envOn, "GET", "/api/me", freeU.tok);
  assert.equal(meS.j.strava.connected, true); assert.equal(meS.j.strava.paused, false, "Strava is never paused");
  assert.equal(meS.j.garmin.paused, false, "Strava, linked first, doesn't take the Free plan's one device spot");
  assert.ok(!meS.j.limits.paused_devices.includes("strava") && meS.j.limits.primary_device !== "strava");
  assert.equal(meS.j.activities.filter(a => a.source === "strava").length, 1, "Strava workouts aren't cut to the Free plan's 30 days");
  assert.equal((await call(envOn, "POST", "/api/strava/sync", freeU.tok)).s !== 402, true, "syncing Strava is never behind Pro");
  await db.prepare("DELETE FROM strava_links WHERE user_id = ?").bind(freeU.uid).run(); await db.prepare("DELETE FROM activities WHERE id = 's45'").run();

  // Food photo: 1 allowed/day, 2nd returns 402
  assert.equal((await call(envOn, "POST", "/api/food/analyze", freeU.tok, { image: "aGVsbG8=" })).s, 200);
  const fp2 = await call(envOn, "POST", "/api/food/analyze", freeU.tok, { image: "aGVsbG8=" });
  assert.equal(fp2.s, 402);
  assert.equal(fp2.j.code, "PAYWALL");

  // Coach: 3 questions/week allowed, 4th returns 402
  for (let i = 1; i <= 3; i++){
    assert.equal((await call(envOn, "POST", "/api/ask", freeU.tok, { q: "Weekly coach question " + i })).s, 200);
  }
  const ask4 = await call(envOn, "POST", "/api/ask", freeU.tok, { q: "Question 4 should paywall" });
  assert.equal(ask4.s, 402);
  assert.equal(ask4.j.code, "PAYWALL");

  // Meal prep, race search, garmin workout push blocked on Free
  assert.equal((await call(envOn, "POST", "/api/mealplan", freeU.tok, { cal: 2400, protein: 160 })).s, 402);
  assert.equal((await call(envOn, "POST", "/api/races/search", freeU.tok, { q: "Chicago Marathon" })).s, 402);
  assert.equal((await call(envOn, "POST", "/api/garmin/workouts", freeU.tok)).s, 402);

  // Upgrade freeU -> both devices unpause seamlessly (nothing was deleted)!
  await db.prepare("UPDATE users SET plan = 'paid', source = 'stripe', expires_at = ? WHERE id = ?").bind(fut, freeU.uid).run();
  const meUpgraded = await call(envOn, "GET", "/api/me", freeU.tok);
  assert.equal(meUpgraded.j.limits.limited, false);
  assert.equal(meUpgraded.j.devices.find(x => x.id === "oura").paused, false, "paused device resumes on upgrade");
  assert.equal(meUpgraded.j.food.length, 2, "full food history returns on upgrade");

  // 3. Trial, Paid, Founding 100, Comped, Referral all unlock everything
  for (const [label, u] of [["trial", trialU], ["paid", paidU], ["founding", foundU], ["comp", compU], ["referral", refU]]){
    const me = await call(envOn, "GET", "/api/me", u.tok);
    assert.equal(me.j.limits.limited, false, label + " should not be limited");
    assert.equal(me.j.food_photos.limit, 30, label + " gets 30 photo reads/day");
    for (let i = 1; i <= 4; i++){
      assert.equal((await call(envOn, "POST", "/api/ask", u.tok, { q: label + " ask " + i })).s, 200, label + " coach Q#" + i);
    }
    assert.equal((await call(envOn, "POST", "/api/food/analyze", u.tok, { image: "aGVsbG8=" })).s, 200, label + " food #1");
    assert.equal((await call(envOn, "POST", "/api/food/analyze", u.tok, { image: "aGVsbG8=" })).s, 200, label + " food #2");
    assert.equal((await call(envOn, "POST", "/api/mealplan", u.tok, { cal: 2400, protein: 160 })).s, 200, label + " mealplan");
    assert.equal((await call(envOn, "POST", "/api/races/search", u.tok, { q: "Chicago Marathon" })).s, 200, label + " racesearch");
  }

  // Referral expires -> immediately limited
  await db.prepare("UPDATE users SET referral_free_until = '2020-01-01T00:00:00.000Z' WHERE id = ?").bind(refU.uid).run();
  const meRefExp = await call(envOn, "GET", "/api/me", refU.tok);
  assert.equal(meRefExp.j.limits.limited, true, "expired referral drops to Free limits");

  console.log("plan_limits: all checks pass");
} finally {
  mockSrv.close();
}
