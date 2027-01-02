// node tests/health_import_failures.mjs — real Worker, local requests, disposable SQLite only.
import worker from "../api/worker.js";
import {parseWhen, minutesOf} from "../api/apple_health.mjs";
import {DatabaseSync} from "node:sqlite";
import {readdirSync, readFileSync} from "node:fs";
import {createHash} from "node:crypto";

globalThis.fetch = async () => { throw Error("External request blocked"); };
const db = new DatabaseSync(":memory:"), dir = new URL("../api/migrations/", import.meta.url);
for (const f of readdirSync(dir).sort()) db.exec(readFileSync(new URL(f, dir), "utf8"));
function prepare(sql, args = []){
  const stmt = db.prepare(sql);
  return {
    bind: (...a) => prepare(sql, a),
    first: async k => { const row = stmt.get(...args); return (k ? row?.[k] : row) ?? null; },
    all: async () => ({results: stmt.all(...args)}),
    run: async () => ({meta: stmt.run(...args)})
  };
}
const DB = {prepare, batch: list => Promise.all(list.map(s => s.run()))};
const sha = s => createHash("sha256").update(s).digest("hex");
const key = sha("shortcut"), old = sha("legacy"), token = sha("session"), now = new Date().toISOString();
db.prepare("INSERT INTO users(id,email,name,pass_hash,salt,created,terms_at) VALUES ('u','test@example.invalid','Test','x','x',?,?)").run(now,now);
db.prepare("INSERT INTO sessions(token_hash,user_id,created,expires) VALUES (?,'u',?,?)").run(sha(token),now,new Date(Date.now()+86400000).toISOString());
db.prepare("INSERT INTO import_keys(user_id,key_hash,link_hash,created) VALUES ('u',?,?,?)").run(sha(key),sha(old),now);
const app = "/api/healthkit/sync", shortcut = "/api/apple/sync", legacy = "/api/import";
async function post(path, data){
  const jobs = [], headers = {"Content-Type":"application/json"};
  if (path === app) headers.Authorization = "Bearer " + token;
  const req = new Request("http://127.0.0.1" + path, {method:"POST",headers,body:JSON.stringify(data)});
  const r = await worker.fetch(req, {DB, AI_ASK_ALL:"0", PAYWALL_ENABLED:"off"}, {waitUntil:p=>jobs.push(p)});
  await Promise.all(jobs);
  return {...await r.json(), status:r.status};
}
let failed = 0;
function ok(c,m){ console.log((c ? "ok " : "::error::") + m); if (!c) failed++; }
ok((await post(shortcut,{code:sha("used")})).status === 401, "used setup link");
ok((await post(legacy,{key:sha("replaced")})).status === 401, "replaced legacy key");
ok((await post(legacy,{key:old})).status === 400, "empty legacy post");
ok((await post(legacy,{key:old,pad:"x".repeat(1000001)})).status === 413, "oversize legacy body is not a broken link");
ok((await post(legacy,{key:old,steps:{toString:null},rhr:55})).saved?.rhr === 55, "bad legacy field leaves good readings intact");
ok((await post(shortcut,{key})).ok, "empty Shortcut window continues");
const l = await post(legacy,{key:old,weight:"٧٠٫٥ kg",sleep:"6 hr; 30 min",steps:"unknown",active:"?"});
ok(l.saved?.weight === 155.4 && l.saved.sleep_h === 6.5, "legacy key, decimal kg and split night");
ok(l.saved && !("steps" in l.saved || "active_cal" in l.saved), "missing totals are not zero");
const lb = await post(legacy,{key:old,weight:"175 lb",sleep:"450 min"});
ok(lb.saved?.sleep_h === 7.5 && lb.saved.weight === 175, "pounds and minutes");
const date = new Date(Date.now()-86400000).toISOString().slice(0,10), at = h => date+"T0"+h+":00:00Z";
await post(app,{days:[{date,steps:300,active_cal:20}]});
await post(app,{days:[{date,steps:null,active_cal:""}]});
const totals = db.prepare("SELECT steps,active_cal FROM health_daily WHERE date=?").get(date);
ok(totals?.steps === 300 && totals.active_cal === 20, "missing native totals preserve the earlier reading");
ok(!parseWhen(date+"T08:00+02:90","UTC"), "invalid offset");
const sleep = [[1,4,"Core"],[3,5,"Deep"],[5,6,"2"],[6,8,"REM"]].map(([a,b,value])=>({start:at(a),end:at(b),value}));
const night = await post(shortcut,{key,tz:"UTC",sleep});
ok(night.days?.[date]?.sleep_h === 6, "merge overlap, exclude numeric awake stage");
for (const path of [shortcut,app]){
  const mixed = await post(path,{key,hrv:[{date:at(1),value:{toString:null}},{date:at(2),value:"٥٢٫٥ ms"}]});
  ok(mixed.samples?.sent === 1 && mixed.skipped["hrv: value out of range"] === 1, path+" keeps readable rows");
  ok((await post(path,{key,pad:"x".repeat(3000001)})).status === 413, path+" large first post");
}
const repeat = {key,rhr:[{date:at(3),value:"52,5"}]};
const pair = await Promise.all([post(shortcut,repeat),post(shortcut,repeat)]);
ok(pair[0].samples?.new + pair[1].samples?.new === 1 && (await post(app,repeat)).samples?.new === 0, "simultaneous and replayed samples stored once");
ok((await post(app,{})).ok, "empty HealthKit read still reports success, including possible denied access");
const bad = {hrv:[{date:"not a date",value:40}]};
ok((await post(shortcut,{key,...bad})).ok === false && (await post(app,bad)).ok, "all skipped rows warn the Shortcut but still succeed in the app");
const capped = await post(app,{rhr:[...Array(8000).fill(null),{date:at(5),value:60}]});
ok(capped.samples?.sent === 0 && capped.skipped["rhr: date not readable"] === 8000, "per-kind cap silently leaves out later readings");
// Simulate losing the response after a write. The next app sync resends the same window.
const window = {hrv:[{date:at(6),value:73}]};
await post(app,window);
ok((await post(app,window)).samples?.new === 0, "a lost acknowledgement does not duplicate readings");
ok(!parseWhen("2026-02-30T08:00Z","UTC") && !parseWhen("Dec 5, 2026 at 14:00 PM","UTC"), "invalid dates and clocks never roll forward");
ok(parseWhen("Dec 5, 2026 at 11:41 PM","America/New_York").ms === Date.parse("2026-12-05T23:41-05:00"), "12-hour local time and offset");
ok(parseWhen("２０２６-１２-０５T２３:４１Z","UTC")?.ms === Date.parse("2026-12-05T23:41Z") && minutesOf("١٫٥ hr") === 90, "local digits in dates and durations");
db.close();
process.exitCode = failed ? 1 : 0;
