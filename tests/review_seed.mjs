// The App Review demo account (tools/seed-app-review.mjs): run its SQL twice on a fresh local database, sign in as the
// reviewer on a real local server, and check Apple can see friends, a club, a request, and can report and block (1.2, 2.1).
// Local only, made-up people. Run: cd api && node ../tests/review_seed.mjs
import {execFileSync, spawn} from "node:child_process";
import {mkdtempSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {d1exec} from "./d1_local.mjs";
import {freshDb} from "./d1_template.mjs";

const PORT = 8953, API = "http://127.0.0.1:" + PORT, PASS = "made-up-pass-" + Date.now(), dir = mkdtempSync(join(tmpdir(), "rvseed-"));
let failed = 0; const ok = (c, m) => { console.log((c ? "ok " : "::error::FAIL ") + m); if (!c) failed++; };
freshDb(dir);
const seed = () => d1exec(dir, execFileSync(process.execPath, ["../tools/seed-app-review.mjs", "--print"], {encoding: "utf8", env: {...process.env, APP_REVIEW_PASSWORD: PASS}}));
seed(); seed();
ok(true, "the seed runs, and runs again");
// Dec 28 (Apple couldn't find the purchases): two new accounts, one of them marked as a review account the way one Apple makes could be
d1exec(dir, ["marked1", "member1"].map(id => "INSERT INTO users (id, email, name, pass_hash, salt, created, terms_at) SELECT '" + id + "', '" + id + "@milesetapp.com', 'Alex', pass_hash, salt, created, terms_at FROM users WHERE id = 'appreview_demo_001'; ").join("") +
  "INSERT INTO not_members (user_id, why, created) VALUES ('marked1', 'review', '2026-12-28'); UPDATE users SET created = '2026-12-28T12:00:00.000Z' WHERE id IN ('marked1', 'member1');");   // joined before Jan 1, 2027: free for life
const dev = spawn("npx", ["wrangler", "dev", "--port", String(PORT), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir, "--var", "OUTBOX_URL:http://127.0.0.1:1/none"], {stdio: "ignore", detached: true});
try {
  for (let i = 0; i < 60; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await new Promise(r => setTimeout(r, 1000)); }
  let tok = null;
  const call = async (method, path, data) => { const r = await fetch(API + path, {method, headers: {"Content-Type": "application/json", Origin: "http://localhost:8000", ...(tok ? {Authorization: "Bearer " + tok} : {})}, body: data ? JSON.stringify(data) : undefined}); return {s: r.status, ...await r.json().catch(() => ({}))}; };
  tok = (await call("POST", "/api/login", {email: "reviewer@milesetapp.com", password: PASS})).token; ok(!!tok, "the reviewer signs in");
  const demoTok = tok;
  for (const [mail, who, buys] of [["reviewer@milesetapp.com", "the demo account", true], ["marked1@milesetapp.com", "a new account marked as a review account", true], ["member1@milesetapp.com", "a new account that isn't marked", false]]){
    tok = (await call("POST", "/api/login", {email: mail, password: PASS})).token;
    const e = (await call("GET", "/api/me")).entitlement;
    ok(buys ? e.paywall && !e.active && e.tier === "free" : e.active && e.tier === "founding", who + (buys ? " sees the purchase screen" : " is founding, with nothing to buy"));
  }
  tok = demoTok;
  const me = await call("GET", "/api/community"), feed = (await call("GET", "/api/community/feed")).posts || [];
  ok(me.on && me.friends === 2, "profile on, two friends");
  ok(feed.some(p => p.who.name === "Sam") && feed.some(p => p.who.name === "Jordan") && feed.some(p => p.title === "Leg day"), "their shared workouts are in the feed");
  const sid = JSON.parse(d1exec(dir, "SELECT id FROM community_shares WHERE activity_id = 'rv_act_5'"))[0].results[0].id, talk = await call("POST", "/api/community/comments", {sid}), said = (talk.items || [])[0] || {};
  ok(talk.items && talk.items.length === 1 && said.text === "Nice work. Same again next week?" && (await call("POST", "/api/community/report", {comment: said.id, reason: "spam"})).ok && !(await call("POST", "/api/community/comments", {sid})).items.length, "a comment on their run, which can be reported and is hidden at once");
  const bell = await call("GET", "/api/notifications"); ok(JSON.stringify(bell).includes("Casey"), "a friend request is waiting");
  const crew = ((await call("GET", "/api/crews")).crews || [])[0] || {}, club = await call("POST", "/api/community/club", {club: crew.id});
  ok(crew.name === "Sunday Long Run Club" && crew.members === 3 && club.meet && club.meet.place === "City Park, main gate" && club.posts.length === 2, "a club with a meetup, members and shared workouts");
  ok((await call("POST", "/api/community/report", {handle: "demo_jordan", reason: "spam"})).ok && (await call("POST", "/api/community/report", {club: crew.id, reason: "name"})).ok, "a person and a club can be reported");
  await call("POST", "/api/community/block", {handle: "demo_jordan"}); ok(!(await call("GET", "/api/community/feed")).posts.some(p => p.who.name === "Jordan"), "blocked: gone from the feed");
  const q = d1exec(dir, "SELECT (SELECT COUNT(*) FROM users WHERE id LIKE 'appreview%') AS u, (SELECT COUNT(*) FROM not_members WHERE user_id LIKE 'appreview%') AS n, (SELECT COUNT(*) FROM users WHERE id LIKE 'appreview_friend%' AND no_mail = 1 AND email LIKE '%@example.com') AS m"), c = JSON.parse(q)[0].results[0];
  ok(c.u === 4 && c.n === 4 && c.m === 3, "all four are left out of member counts, and the made-up friends get no email");
} catch(e){ ok(false, "crashed: " + (e && e.stack || e)); }
finally { try { process.kill(-dev.pid); } catch(e){} rmSync(dir, {recursive: true, force: true}); }
console.log(failed ? failed + " failed" : "all passed"); process.exit(failed ? 1 : 0);
