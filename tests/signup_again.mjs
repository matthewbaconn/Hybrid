// The same sign-up asked twice (Dec 23, 2026: the database now and then holds every answer for up to 20 seconds, so a phone can
// ask again, or a member taps again, while the first try is still being made). Own local API, no real account. Checks: the same
// email and password again within 15 minutes gets the account it already made, never a second one and never "already has an
// account"; five at once make one account; everything after a sign-up (source, invite) happens once; another password, an older
// account and an account with two-step log-in still get "already has an account".
//   cd api && node ../tests/signup_again.mjs   (run from tests/webhooks.mjs)
import {spawn, execFileSync} from "node:child_process";
import {freshDb} from "./d1_template.mjs";
import {mkdtempSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join, dirname} from "node:path";
import {fileURLToPath} from "node:url";
const HERE = dirname(fileURLToPath(import.meta.url)), APIDIR = join(HERE, "..", "api");
let failed = 0;
const ok = (c, m) => { console.log((c ? "ok " : "::error::") + "sign-up again: " + m); if (!c) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 8818, API = "http://127.0.0.1:" + PORT, dir = mkdtempSync(join(tmpdir(), "sga-"));
const wr = a => execFileSync("npx", ["wrangler", "d1", ...a], {cwd: APIDIR, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], env: {...process.env, CI: "1"}});
const sql = q => JSON.parse(wr(["execute", "hybrid", "--local", "--persist-to", dir, "--json", "--command", q]))[0].results;
freshDb(dir, {cwd: APIDIR});
const dev = spawn("npx", ["wrangler", "dev", "--var", "AI_ASK_ALL:0", "--port", String(PORT), "--inspector-port", String(PORT + 1000), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir], {cwd: APIDIR, stdio: "ignore", detached: true});
const H = {"Content-Type": "application/json", Origin: "http://localhost:8000"}, PW = "Sign-again-test-123!";
const up = async (email, password = PW, more = {}, ip = "10.0.0.1") => { const r = await fetch(API + "/api/signup", {method: "POST", headers: {...H, "CF-Connecting-IP": ip}, body: JSON.stringify({email, password, name: "Again Test", agree: true, ...more})}); return {s: r.status, j: await r.json()}; };
const me = async token => (await fetch(API + "/api/me", {headers: {...H, Authorization: "Bearer " + token}})).json();
const count = email => sql(`SELECT COUNT(*) AS n FROM users WHERE email = '${email}'`)[0].n;
try {
  for (let i = 0; i < 40; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await sleep(1500); }
  const a = "again-" + Date.now() + "@example.com";
  const one = await up(a, PW, {src: "first_try"}), two = await up(a.toUpperCase(), PW, {src: "second_try"});
  ok(one.s === 200 && !!one.j.token, "the first try makes the account");
  ok(two.s === 200 && !!two.j.token && two.j.token !== one.j.token && two.j.user.id === one.j.user.id && !!two.j.user.terms_at, "the same email and password again gets the same account, logged in");
  ok(count(a) === 1 && sql(`SELECT src FROM users WHERE email = '${a}'`)[0].src === "first_try", "one account, and its source is the first try's");
  const m = await me(two.j.token);
  ok(m && m.user && m.user.id === one.j.user.id, "the second try's log-in works");
  const wrong = await up(a, "Another-pass-456!");
  ok(wrong.s === 409 && /already has an account/.test(wrong.j.error) && !wrong.j.token, "the same email with another password is still refused");
  sql(`UPDATE users SET created = '${new Date(Date.now() - 16 * 60e3).toISOString()}' WHERE email = '${a}'`);
  const old = await up(a);
  ok(old.s === 409 && !old.j.token, "an account made more than 15 minutes ago is told to log in, even with the right password");
  sql(`UPDATE users SET created = '${new Date().toISOString()}', totp_enabled = 1 WHERE email = '${a}'`);
  const tf = await up(a);
  ok(tf.s === 409 && !tf.j.token, "an account with two-step log-in is never let in this way");
  const c = "race-" + Date.now() + "@example.com", all = await Promise.all(Array.from({length: 5}, () => up(c, PW, {}, "10.0.0.2")));
  ok(count(c) === 1 && all.every(x => x.s === 200 && x.j.token) && new Set(all.map(x => x.j.user.id)).size === 1, "five tries landing at the same moment make one account, and every one is logged in to it (" + all.map(x => x.s).join(" ") + ")");
  // the phone stops waiting: the account is still finished
  const d = "gone-" + Date.now() + "@example.com";
  const ab = new AbortController(); const p = fetch(API + "/api/signup", {method: "POST", headers: H, body: JSON.stringify({email: d, password: PW, name: "Gone", agree: true, src: "left_early"}), signal: ab.signal}).catch(() => null);
  await sleep(40); ab.abort(); await p; await sleep(1500);
  const n = count(d), back = await up(d);
  ok(n <= 1 && back.s === 200 && count(d) === 1 && !!sql(`SELECT src FROM users WHERE email = '${d}'`)[0].src, "a phone that stopped waiting comes back to one finished account");
} catch(e){ ok(false, "test crashed: " + (e && e.message || e)); }
finally { try { process.kill(-dev.pid); } catch(e){} rmSync(dir, {recursive: true, force: true}); }
console.log(failed ? failed + " sign-up again check(s) failed" : "sign-up again: all checks pass");
process.exit(failed ? 1 : 0);
