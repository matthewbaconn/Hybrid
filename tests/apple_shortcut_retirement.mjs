import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync, readdirSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
import worker from "../api/worker.js";

const dir = new URL("../api/migrations/", import.meta.url);
const migration = "0068_remove_health_shortcut.sql";
const sql = new DatabaseSync(":memory:");
for (const file of readdirSync(dir).filter(file => file.endsWith(".sql") && file < migration).sort()){
  sql.exec(readFileSync(new URL(file, dir), "utf8"));
}
const run = (query, ...args) => sql.prepare(query).run(...args);
const rows = query => sql.prepare(query).all();
const count = table => rows("SELECT COUNT(*) AS n FROM " + table)[0].n;
const hash = key => createHash("sha256").update(key).digest("hex");
const now = new Date().toISOString();
const day = now.slice(0, 10);
const v1 = "hl_" + "a".repeat(48), v2 = "hk_" + "b".repeat(48);
const code = "msc_" + "c".repeat(40), token = "d".repeat(64);

for (const member of ["old", "both", "pending"]){
  run("INSERT INTO users (id, email, name, pass_hash, salt, created, terms_at) VALUES (?, ?, ?, 'x', 'x', ?, ?)",
    member, member + "@example.com", member, now, now);
}
run("INSERT INTO import_keys (user_id, key_hash, created) VALUES ('old', ?, ?)", hash(v1), now);
run("INSERT INTO import_keys (user_id, key_hash, link_hash, v2_last, created) VALUES ('both', ?, ?, ?, ?)",
  hash(v2), hash("hl_" + "e".repeat(48)), now, now);
run("INSERT INTO apple_setup (code_hash, user_id, created) VALUES (?, 'pending', ?)", hash(code), now);
run("INSERT INTO sessions (token_hash, user_id, created, expires) VALUES (?, 'both', ?, '2099-01-01')", hash(token), now);
run("INSERT INTO activities (id, user_id, source, ext_id, date, type, name, created) VALUES ('shortcut-run', 'both', 'apple', 'historic', ?, 'run', 'Imported run', ?)", day, now);
run("INSERT INTO garmin_links (user_id, garmin_user_id, access_token, refresh_token, expires_at, connected) VALUES ('both', 'g', 'gt', 'gr', 4102444800, ?)", now);
run("INSERT INTO link_keys (key_hash, user_id, kind, created) VALUES ('garmin-hash', 'both', 'garmin', ?)", now);
run("INSERT INTO strava_links (user_id, athlete_id, access_token, refresh_token, expires_at, apple_on, apple_seen) VALUES ('both', 's', 'st', 'sr', 4102444800, ?, ?)", now, now);
for (const provider of ["oura", "whoop"]){
  run("INSERT INTO device_links (user_id, provider, access_token, connected) VALUES ('both', ?, ?, ?)", provider, provider + "-token", now);
}

function statement(query, params = []){
  return {
    bind: (...args) => statement(query, args),
    first: async () => sql.prepare(query).get(...params) || null,
    all: async () => ({results: sql.prepare(query).all(...params)}),
    run: async () => {
      const stmt = sql.prepare(query);
      if (stmt.columns().length) return {results: stmt.all(...params)};
      return {meta: {changes: Number(stmt.run(...params).changes)}};
    },
  };
}
const DB = {
  prepare: statement,
  async batch(stmts){
    const out = [];
    sql.exec("BEGIN");
    try {
      for (const stmt of stmts) out.push(await stmt.run());
      sql.exec("COMMIT");
    } catch (error){
      sql.exec("ROLLBACK");
      throw error;
    }
    return out;
  },
};
async function request(method, path, payload, auth, env = {DB}){
  const background = [];
  const headers = {"Content-Type": "application/json"};
  if (auth) headers.Authorization = "Bearer " + auth;
  const response = await worker.fetch(new Request("https://api.milesetapp.com" + path, {
    method, headers, body: typeof payload === "string" ? payload : JSON.stringify(payload),
  }), env, {waitUntil: promise => background.push(promise)});
  await Promise.all(background);
  return {status: response.status, body: await response.json(), background: background.length};
}

const healthkit = hour => ({
  tz: "UTC",
  days: [{date: day, steps: 8400, active_cal: 420}],
  workouts: [{uuid: "native-" + hour, start: day + "T" + hour + ":00:00Z", duration: "30 min", type: "Running", distance: "3 mi"}],
});
const nativeBefore = await request("POST", "/api/healthkit/sync", healthkit("06"), token);
assert.equal(nativeBefore.status, 200);
assert.equal(nativeBefore.body.workouts.new, 1);

const preserved = ["users", "sessions", "activities", "health_daily", "health_nights", "health_samples", "garmin_links", "link_keys", "strava_links", "device_links"];
const snapshot = () => preserved.map(table => rows("SELECT * FROM " + table + " ORDER BY rowid"));
const before = snapshot();
const migrationSql = readFileSync(new URL(migration, dir), "utf8");
sql.exec(migrationSql);
assert.equal(count("import_keys"), 0);
assert.equal(count("apple_setup"), 0);
assert.deepEqual(snapshot(), before, "migration preserves imported data and other connections");
const removed = () => rows("SELECT value FROM app_config WHERE key = 'apple_health_shortcut_connections_removed'")[0].value;
assert.equal(removed(), "2");
console.log("Apple Health Shortcut connections removed:", removed());

// In-flight requests on the previous Worker version cannot mint new credentials between migration and deploy.
run("INSERT INTO import_keys (user_id, key_hash, created) VALUES ('old', 'replacement', ?)", now);
run("INSERT INTO apple_setup (code_hash, user_id, created) VALUES ('replacement', 'pending', ?)", now);
sql.exec(migrationSql);
assert.equal(count("import_keys"), 0);
assert.equal(count("apple_setup"), 0);
assert.equal(removed(), "2", "re-running the SQL preserves the original removal count");

const eventsBefore = rows("SELECT * FROM events ORDER BY rowid");
for (const [method, path, payload, auth] of [
  ["GET", "/api/import?key=" + v1 + "&sleep=7h"],
  ["POST", "/api/import", {key: v1, hrv: 61}],
  ["POST", "/api/apple/sync", {key: v2, workouts: healthkit("14").workouts}],
  ["POST", "/api/apple/sync", {code}],
  ["POST", "/api/apple/sync/", "invalid json", v2],
]){
  const response = await request(method, path, payload, auth, {get DB(){ assert.fail("retired requests must skip D1"); }});
  assert.deepEqual(response, {status: 200, body: {ok: true, message: "Apple Health Shortcuts are no longer supported."}, background: 0});
}
for (const path of ["/api/import-key", "/api/apple/setup"]){
  const setup = await request("POST", path, {}, token);
  assert.deepEqual(setup, {status: 410, body: {error: "Apple Health connects in the Mileset iPhone app."}, background: 0});
}
assert.deepEqual(rows("SELECT * FROM events ORDER BY rowid"), eventsBefore, "retired requests generate no events or incidents");
assert.deepEqual(snapshot(), before, "retired uploads cannot add or alter health data");

const nativeAfter = await request("POST", "/api/healthkit/sync", healthkit("09"), token);
assert.equal(nativeAfter.status, 200);
assert.equal(nativeAfter.body.workouts.new, 1);
assert.equal(count("activities"), 3, "both native workouts and the imported Shortcut workout are present");
assert.equal((await request("POST", "/api/healthkit/sync", healthkit("12"), v2)).status, 401);
const me = await request("GET", "/api/me", undefined, token);
assert.equal(me.status, 200);
assert.equal(me.body.health_link.on, false);
assert.ok(me.body.healthkit.last_sync);
assert.equal(count("import_keys"), 0);
assert.equal(count("apple_setup"), 0);
sql.close();
console.log("Shortcut retirement and native HealthKit checks passed");
