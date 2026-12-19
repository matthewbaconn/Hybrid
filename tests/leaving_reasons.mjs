// "Why are you leaving?" (Dec 15, 2026): the optional answer on account delete. The delete must work exactly as before
// with no answer, an odd body or a bad body, and the answer is kept with no user id, email or name; owner-only read.
//   cd api && node ../tests/leaving_reasons.mjs      (starts wrangler dev on a throwaway local database)
import fs from "node:fs"; import path from "node:path";
import {spawn, execFileSync} from "node:child_process";
import {tmpdir} from "node:os";
import {d1exec} from "./d1_local.mjs";
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 8797, BASE = "http://127.0.0.1:" + PORT, dir = fs.mkdtempSync(path.join(tmpdir(), "leave-"));
const sql = q => JSON.parse(d1exec(dir, q))[0].results;
execFileSync("npx", ["wrangler", "d1", "migrations", "apply", "hybrid", "--local", "--persist-to", dir], {stdio: "ignore", env: {...process.env, CI: "1"}});
const dev = spawn("npx", ["wrangler", "dev", "--var", "AI_ASK_ALL:0", "--port", String(PORT), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir], {stdio: "ignore", detached: true});
const H = {"Content-Type": "application/json", Origin: "https://milesetapp.com"};
const su = async (email, name) => (await (await fetch(BASE + "/api/signup", {method: "POST", headers: H, body: JSON.stringify({email, password: "Leaving-box-123!", name, agree: true})})).json()).token;
const del = (tok, raw, extra = {}) => fetch(BASE + "/api/account", {method: "DELETE", headers: {...(raw === undefined ? {Origin: H.Origin} : H), Authorization: "Bearer " + tok, ...extra}, body: raw});
const gone = email => sql("SELECT COUNT(*) AS n FROM users WHERE email = '" + email + "'")[0].n === 0;
try {
  for (let i = 0; i < 40; i++){ try { if ((await fetch(BASE + "/api/health")).ok) break; } catch(e){} await sleep(1500); }
  const owner = await su("owner-leave@leave.test", "Owner");
  // 1. the same request as before the box: no body at all
  const a = await su("a@leave.test", "Ann"), ra = await del(a);
  t(ra.status === 200 && (await ra.json()).ok === true && gone("a@leave.test") && sql("SELECT COUNT(*) AS n FROM leaving_reasons")[0].n === 0, "no answer: account deleted, nothing saved");
  // 2. an answer
  const b = await su("b@leave.test", "Ben Runner"), rb = await del(b, JSON.stringify({reason: "  Too many   emails\nfrom you  "}));
  let rows = sql("SELECT * FROM leaving_reasons");
  t(rb.status === 200 && gone("b@leave.test") && rows.length === 1 && rows[0].reason === "Too many emails from you" && rows[0].days === 0 && /^\d{4}-/.test(rows[0].at), "answer saved, tidied, with days as a member (" + JSON.stringify(rows[0]) + ")");
  t(Object.keys(rows[0]).sort().join() === "at,days,id,reason", "no user id, email or name kept with the answer");
  // 3. long, angle brackets, junk shapes
  const c = await su("c@leave.test", "Cat"), rc = await del(c, JSON.stringify({reason: "<script>x</script>" + "y".repeat(500)}));
  rows = sql("SELECT reason FROM leaving_reasons ORDER BY id DESC LIMIT 1");
  t(rc.status === 200 && gone("c@leave.test") && rows[0].reason.length <= 300 && !/[<>]/.test(rows[0].reason), "long answer cut to 300, no angle brackets");
  const d = await su("d@leave.test", "Dee"), rd = await del(d, "not json at all");
  t(rd.status === 200 && gone("d@leave.test"), "a body that isn't JSON still deletes the account");
  const e = await su("e@leave.test", "Eve"), re_ = await del(e, JSON.stringify({reason: {nested: true}}));
  const f = await su("f@leave.test", "Fay"), rf = await del(f, JSON.stringify({reason: "   "}));
  const g = await su("g@leave.test", "Gus"), rg = await del(g, JSON.stringify([1, 2]));
  const h = await su("h@leave.test", "Hal"), rh = await del(h, "x".repeat(200000));
  t([re_, rf, rg, rh].every(r => r.status === 200) && ["e", "f", "g", "h"].every(x => gone(x + "@leave.test")) && sql("SELECT COUNT(*) AS n FROM leaving_reasons")[0].n === 2, "odd, blank, array and oversized bodies: deleted, nothing extra saved");
  // 4. still needs sign-in, and the reason can't target someone else
  t((await del("nope", JSON.stringify({reason: "x"}))).status === 401, "delete still needs sign-in");
  // 5. owner-only read
  const other = await su("other-leave@leave.test", "Other");
  t((await fetch(BASE + "/api/admin/leaving")).status === 401, "list needs sign-in");
  t((await fetch(BASE + "/api/admin/leaving", {headers: {Authorization: "Bearer " + other}})).status === 403, "a member is refused");
  const list = await (await fetch(BASE + "/api/admin/leaving", {headers: {Authorization: "Bearer " + owner}})).json();
  t(list.leaving && list.leaving.length === 2 && list.leaving[1].reason === "Too many emails from you" && !("id" in list.leaving[0]), "owner sees answers, newest first");
  const ev = JSON.stringify(sql("SELECT * FROM events"));
  t(!/Too many emails|leave\.test/.test(ev), "the answer and emails are not copied into events");
} catch(e){ console.log("FAIL " + (e && e.stack || e)); bad++; }
finally { try { process.kill(-dev.pid); } catch(e){} fs.rmSync(dir, {recursive: true, force: true}); }
console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
