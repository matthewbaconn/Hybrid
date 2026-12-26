// Dec 7, 2026 security review (branch security/hardening-dec7). Runs its own local API and a throwaway local database,
// never the live site or a real member. Checks every fix from that review, plus the things that must NOT change:
//   - member A and member B can't read or change each other's data (every table is scoped by the signed-in member)
//   - a request body over 1 MB (3 MB for a food photo) is refused before it is read whole
//   - the sign-up email check can't be made slow (length before pattern), and new emails are NFKC + plain ASCII,
//     so a full-width or Cyrillic look-alike of a member's address can't become a second account
//   - existing members still sign in exactly as before, even with an address stored before these rules
//   - names lose invisible and direction-changing characters; a crew can't hold two nicknames that only look different
//   - a password-reset link and an OAuth "state" (Strava, Garmin, Oura/WHOOP...) work once, even when raced
//   - Strava's webhook check token is compared in constant time and still works; push subscriptions have sane sizes
//   - the unsubscribe and weekly-email pages can't be framed and never send their address on
//   - the error scrubber stays fast on huge input; the Vesper HUD page can't be made to run script from a link
//   cd api && node ../tests/security_hardening.mjs
import {spawn, execFileSync} from "node:child_process";
import {freshDb} from "./d1_template.mjs";
import {mkdtempSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createHash} from "node:crypto";
import {scrub} from "../api/growth_tools.mjs";
import {d1exec} from "./d1_local.mjs";

const PORT = 8821, API = "http://127.0.0.1:" + PORT;
let failed = 0;
const ok = (cond, msg) => { console.log((cond ? "ok " : "::error::") + msg); if (!cond) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const sha = s => createHash("sha256").update(s).digest("hex");
const dir = mkdtempSync(join(tmpdir(), "sec-"));
const sql = q => JSON.parse(d1exec(dir, q))[0].results;
freshDb(dir);
const dev = spawn("npx", ["wrangler", "dev", "--var", "AI_ASK_ALL:0", "--port", String(PORT), "--inspector-port", String(PORT + 1000), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir, "--var", "STRAVA_VERIFY:verify-token-for-tests"], {stdio: "ignore", detached: true});
const stop = () => { try { process.kill(-dev.pid); } catch(e){} rmSync(dir, {recursive: true, force: true}); };

// pure checks first (no server needed)
{ const t = Date.now(); scrub("x".repeat(2_000_000) + "@", 300); scrub("a@".repeat(400_000), 300); ok(Date.now() - t < 1500, "error scrubber stays fast on 2 MB of hostile text (" + (Date.now() - t) + " ms)"); }

try {
  for (let i = 0; i < 40; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await sleep(1500); }
  let ipN = 0;   // each call from its own address, so the 10-a-minute limit isn't what is tested
  const raw = async (method, path, tok, data, extra = {}) => fetch(API + path, {method, redirect: "manual", headers: {"Content-Type": "application/json", Origin: "http://localhost:8000", "CF-Connecting-IP": "10.1." + (++ipN % 250) + ".1", ...(tok ? {Authorization: "Bearer " + tok} : {}), ...extra}, body: data == null ? undefined : typeof data === "string" ? data : JSON.stringify(data)});
  const call = async (...a) => { const r = await raw(...a); return {status: r.status, j: await r.json().catch(() => ({})), h: r.headers}; };
  const stamp = Date.now(), emailA = "owner" + stamp + "@mileset-test.dev", emailB = "other" + stamp + "@mileset-test.dev", PW = "Hardening-test-123!";
  const mk = async (email, name) => call("POST", "/api/signup", null, {email, password: PW, name, agree: true, adult: true});
  const sA = await mk(emailA, "Ada Owner"), sB = await mk(emailB, "Bo‮Other​");
  const tokA = sA.j.token, tokB = sB.j.token;
  ok(!!tokA && !!tokB, "signed up two throwaway local members");
  ok(sB.j.user && sB.j.user.name === "Bo Other", "a name loses its direction-override and zero-width characters (" + JSON.stringify(sB.j.user && sB.j.user.name) + ")");

  /* ---------- 12. member A can't read or change member B's data ---------- */
  const fa = await call("POST", "/api/food", tokA, {date: "2026-12-07", meal: "Lunch", items: [{name: "A's private lunch", cal: 600}]});
  const foodId = fa.j.items && fa.j.items[0].id;
  const aa = await call("POST", "/api/activity", tokA, {date: "2026-12-06", type: "run", mi: 5, minutes: 40, name: "A's secret run"});
  const actId = aa.j.activity && aa.j.activity.id;
  await call("PUT", "/api/weight", tokA, {date: "2026-12-07", lb: 181});
  await call("PUT", "/api/checkin", tokA, {date: "2026-12-07", sleep_h: 7, sleep_q: 3, soreness: 2, energy: 4, stress: 2});
  const ga = await call("POST", "/api/gear", tokA, {name: "A's shoes", start_mi: 10});
  ok(!!foodId && !!actId && !!ga.j.id, "member A logged food, a run, a weight, a check-in and shoes");
  // A's weight is matched as "lb":181, not a bare 181: B's own timestamps and ids can hold those digits (flaky, Dec 7)
  const meB = await call("GET", "/api/me", tokB), sB2 = JSON.stringify(meB.j);
  ok(meB.status === 200 && !/A's private lunch|A's secret run|A's shoes|"lb":181\b/.test(sB2) && meB.j.food.length === 0 && meB.j.activities.length === 0 && meB.j.weights.length === 0 && meB.j.checkins.length === 0, "B's /api/me holds none of A's food, runs, weights, check-ins or shoes");
  ok(!JSON.stringify((await call("GET", "/api/activities/export", tokB)).j).includes("A's secret run"), "B's workout export holds none of A's workouts");
  await call("DELETE", "/api/food/" + foodId, tokB);
  await call("DELETE", "/api/activity/" + actId, tokB);
  ok((await call("PUT", "/api/activity/" + actId + "/name", tokB, {name: "pwned"})).status === 404, "B can't rename A's workout");
  ok((await call("PUT", "/api/activity/" + actId + "/details", tokB, {note: "pwned"})).status === 404, "B can't edit A's workout notes");
  await call("PUT", "/api/activity/" + actId + "/effort", tokB, {rpe: 9});
  await call("PUT", "/api/gear/" + ga.j.id, tokB, {name: "pwned", retired: true});
  const meA = (await call("GET", "/api/me", tokA)).j;
  ok(meA.food.some(f => f.id === foodId) && meA.activities.some(a => a.id === actId && a.name === "A's secret run" && !a.rpe), "A's food and run survived B's delete, rename and effort tries");
  ok(meA.gear.some(g => g.id === ga.j.id && g.name === "A's shoes" && !g.retired), "A's shoes survived B's edit try");
  ok((await call("PUT", "/api/activity/" + actId + "/details", tokB, {gear_id: ga.j.id})).status === 404, "B can't put A's shoes on anything");
  ok((await call("GET", "/api/admin/members", tokB)).status === 403 && (await call("GET", "/api/admin/applications", tokB)).status === 403, "a non-owner gets 403 from the owner's member list and applications");
  ok((await call("GET", "/api/me", null)).status === 401 && (await call("GET", "/api/me", "f".repeat(64))).status === 401, "no token or a made-up token reads nothing");

  /* ---------- crews: only members see a crew; look-alike nicknames refused ---------- */
  const cr = await call("POST", "/api/crews", tokA, {name: "Dawn​ Patrol", nickname: "Matt"});
  const crew = cr.j.crews && cr.j.crews[0];
  ok(!!crew && crew.name === "Dawn Patrol", "crew made; its name lost the zero-width space");
  ok((await call("PUT", "/api/crews/" + crew.id + "/nickname", tokB, {nickname: "x"})).status === 404, "a non-member can't touch a crew by its id");
  const look = await call("POST", "/api/crews/join", tokB, {code: crew.code, nickname: "Mаtt"});   // Cyrillic а
  ok(look.status === 409, "joining as a Cyrillic look-alike of another member's nickname is refused (" + look.status + ")");
  ok((await call("POST", "/api/crews/join", tokB, {code: crew.code, nickname: "MATT"})).status === 409, "…and so is the same nickname in other letter case");
  ok((await call("POST", "/api/crews/join", tokB, {code: crew.code, nickname: "Sam"})).status === 200, "a different nickname joins fine");
  ok((await call("PUT", "/api/crews/" + crew.id + "/nickname", tokB, {nickname: "M a t t"})).status === 409, "renaming to a spaced-out copy is refused");
  ok((await call("PUT", "/api/crews/" + crew.id + "/nickname", tokA, {nickname: "Matt"})).status === 200, "a member can keep their own nickname");

  /* ---------- 2/7. sizes and the slow-pattern email ---------- */
  ok((await call("POST", "/api/signup", null, "{\"email\":\"" + "a".repeat(1_100_000) + "\"}")).status === 413, "a 1.1 MB sign-up is refused as too large");
  const fr = await call("POST", "/api/food/analyze", tokA, {text: "x", image: "A".repeat(1_900_000)});   // the photo limit itself is 2,000,000 characters
  ok(fr.status !== 413 && fr.status !== 500, "a 1.9 MB food photo (over the 1 MB form cap) still gets through the size check (" + fr.status + ")");
  let t0 = Date.now();
  const slow = await call("POST", "/api/signup", null, {email: "a@" + ".".repeat(60000) + "@", password: PW, agree: true});
  ok(slow.status === 400 && Date.now() - t0 < 3000, "a 60k-character email is refused at once (" + (Date.now() - t0) + " ms), the pattern never runs on it");
  ok((await call("POST", "/api/signup", null, {email: "ownеr" + stamp + "@mileset-test.dev", password: PW, agree: true})).status === 400, "a Cyrillic look-alike of a member's email can't sign up");
  const fw = emailA.replace(/[a-z]/g, c => String.fromCharCode(c.charCodeAt(0) + 0xFEE0));
  ok((await call("POST", "/api/signup", null, {email: fw, password: PW + "x", agree: true})).status === 409, "a full-width copy of a member's email is the same address (409, not a second account)");
  // Dec 23: the member's own sign-up asked again (same email, same password, minutes later) gets their own account, never a second one
  const mine = await call("POST", "/api/signup", null, {email: fw, password: PW, agree: true}), meFw = await call("GET", "/api/me", tokA);
  ok(mine.status === 200 && !!mine.j.user.id && mine.j.user.id === meFw.j.user.id && mine.j.user.email === emailA, "with that member's own password too, minutes after joining, it is that same account");
  ok((await call("POST", "/api/account/email", tokB, {email: "а" + emailB, password: PW})).status === 400, "changing to a non-ASCII look-alike address is refused");
  ok((await call("POST", "/api/login", null, {email: emailA, password: "p".repeat(5000)})).status === 401, "an overlong password is just a wrong password");
  ok((await call("POST", "/api/push/subscribe", tokA, {subscription: {endpoint: "https://push.example/" + "a".repeat(5000), keys: {p256dh: "k", auth: "a"}}})).status === 400, "an overlong push subscription is refused");
  ok((await call("POST", "/api/push/subscribe", tokA, {subscription: {endpoint: "https://push.example/sub-" + stamp, keys: {p256dh: "B".repeat(87), auth: "C".repeat(22)}}})).status === 200, "a normal push subscription still saves");

  /* ---------- sign-in keeps working for everyone ---------- */
  const lA = await call("POST", "/api/login", null, {email: " " + emailA.toUpperCase() + " ", password: PW});
  ok(lA.status === 200 && /^[a-f0-9]{64}$/.test(lA.j.token || ""), "an existing member signs in (any case, spaces trimmed)");
  ok((await call("POST", "/api/login", null, {email: emailA, password: PW + "x"})).status === 401, "a wrong password is still refused");
  const legacy = "josé" + stamp + "@mileset-test.dev";   // an address stored before the ASCII rule
  sql("UPDATE users SET email = '" + legacy + "' WHERE email = '" + emailB + "'");
  ok((await call("POST", "/api/login", null, {email: legacy, password: PW})).status === 200, "a member whose stored address has an accent still signs in exactly as before");
  const legacy2 = "josé" + stamp + "@mileset-test.dev";   // the same address typed with a combining accent
  ok((await call("POST", "/api/login", null, {email: legacy2, password: PW})).status === 200, "…and typing it in another Unicode form still finds the account");
  sql("UPDATE users SET email = '" + emailB + "' WHERE email = '" + legacy + "'");

  /* ---------- 6. one-time reset link, raced ---------- */
  const code = "ab".repeat(32), uidA = sql("SELECT id FROM users WHERE email = '" + emailA + "'")[0].id;
  sql("INSERT INTO pw_resets (token_hash, user_id, expires) VALUES ('" + sha(code) + "', '" + uidA + "', '" + new Date(Date.now() + 3600e3).toISOString() + "')");
  const race = await Promise.all([1, 2, 3].map(() => call("POST", "/api/password/reset", null, {code, password: "New-pass-!" + stamp})));
  ok(race.filter(r => r.status === 200).length === 1 && race.filter(r => r.status === 400).length === 2, "three racing uses of one reset link: exactly one works (" + race.map(r => r.status).join(",") + ")");
  ok((await call("POST", "/api/login", null, {email: emailA, password: "New-pass-!" + stamp})).status === 200, "the new password signs in");
  const code2 = "cd".repeat(32);
  sql("INSERT INTO pw_resets (token_hash, user_id, expires) VALUES ('" + sha(code2) + "', '" + uidA + "', '" + new Date(Date.now() - 1000).toISOString() + "')");
  ok((await call("POST", "/api/password/reset", null, {code: code2, password: "Another-pass-1!"})).status === 400, "an expired reset link does nothing");

  /* ---------- 6. OAuth state works once (Strava, Garmin, devices) ---------- */
  const uidB = sql("SELECT id FROM users WHERE email = '" + emailB + "'")[0].id, nowIso = new Date().toISOString();
  for (const [st, prov, path] of [["s1" + stamp, null, "/api/strava/callback"], ["g1" + stamp, null, "/api/garmin/callback"], ["o1" + stamp, "oura", "/api/device/oura/callback"]]){
    sql("INSERT INTO oauth_states (state, user_id, created, verifier, ret, provider) VALUES ('" + st + "', '" + uidB + "', '" + nowIso + "', 'v', NULL, " + (prov ? "'" + prov + "'" : "NULL") + ")");
    const r1 = await raw("GET", path + "?state=" + st + "&error=access_denied"), r2 = await raw("GET", path + "?state=" + st + "&error=access_denied");
    const l1 = r1.headers.get("Location") || "", l2 = r2.headers.get("Location") || "";
    ok(/=cancelled/.test(l1) && /=expired/.test(l2) && sql("SELECT COUNT(*) AS n FROM oauth_states WHERE state = '" + st + "'")[0].n === 0, path + ": a sign-in state is used up by its first answer (" + l1.split("?")[1] + " then " + l2.split("?")[1] + ")");
  }

  /* ---------- 14. Strava webhook check token ---------- */
  const sv = await raw("GET", "/api/strava/webhook?hub.mode=subscribe&hub.verify_token=verify-token-for-tests&hub.challenge=abc123");
  ok(sv.status === 200 && (await sv.json())["hub.challenge"] === "abc123", "Strava's subscription check still answers with the right token");
  ok((await raw("GET", "/api/strava/webhook?hub.verify_token=verify-token-for-test&hub.challenge=x")).status === 403, "…and refuses a near-miss token");

  /* ---------- 10/headers: pages whose address is a key ---------- */
  for (const p of ["/api/unsubscribe?u=abcdef12&s=nope", "/api/weekly/" + "0".repeat(32)]){
    const r = await raw("GET", p);
    ok(r.headers.get("x-frame-options") === "DENY" && /frame-ancestors 'none'/.test(r.headers.get("content-security-policy") || "") && r.headers.get("referrer-policy") === "no-referrer" && /no-store/.test(r.headers.get("cache-control") || ""), p.split("?")[0] + ": can't be framed, isn't cached, never sends its address on");
  }
  ok(/no-store/.test((await raw("GET", "/api/me", tokA)).headers.get("cache-control") || ""), "signed-in API answers are never cached");
} catch(e){ ok(false, "test crashed: " + (e && e.stack || e)); }
finally { stop(); }

/* ---------- 17. the Vesper HUD can't run script from a crafted link ---------- */
try {
  const {chromium} = await import("playwright");
  const b = await chromium.launch(), page = await b.newPage();
  let fired = false; page.on("dialog", d => { fired = true; d.dismiss().catch(() => {}); });
  await page.route(/telegram\.org/, r => r.abort());
  const evil = {t: "7:00 AM", hq: {sk: [1, "7<img src=x onerror=alert(1)>"], r: [["x\"><img src=x onerror=alert(2)>", "w\"><img src=x onerror=alert(3)>", "", "", "", "<img src=x onerror=alert(4)>", ""]], tl: [["1", "<img src=x onerror=alert(5)>", "ok", "x"]]}, wo: "<img src=x onerror=alert(6)>"};
  const hash = Buffer.from(JSON.stringify(evil)).toString("base64").replace(/\+/g, "-").replace(/\//g, "_");
  await page.goto(new URL("../vesper-hud/hq.html", import.meta.url).href + "#d=" + hash);
  await page.waitForTimeout(800);
  ok(!fired && (await page.locator("img").count()) === 0, "a crafted #d= link puts no element or script into the HUD");
  ok(/Runs today\s*0/.test(await page.locator("#chips").innerText()), "…and the HUD still draws (runs counted as a number)");
  await b.close();
} catch(e){ ok(false, "HUD check crashed: " + (e && e.message || e)); }

console.log(failed ? failed + " security hardening check(s) failed" : "security hardening: all checks pass");
process.exit(failed ? 1 : 0);
