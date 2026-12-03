// Ambassador applications (Dec 3, 2026): POST /api/apply from the public site, owner-only read.
//   cd api && node ../tests/amb_apply.mjs      (starts wrangler dev on a throwaway local database)
import fs from "node:fs"; import path from "node:path";
import {spawn, execFileSync} from "node:child_process";
import {tmpdir} from "node:os";
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 8796, BASE = "http://127.0.0.1:" + PORT, dir = fs.mkdtempSync(path.join(tmpdir(), "amb-"));
const sql = q => JSON.parse(execFileSync("npx", ["wrangler", "d1", "execute", "hybrid", "--local", "--persist-to", dir, "--json", "--command", q], {encoding: "utf8", stdio: ["ignore", "pipe", "ignore"]}))[0].results;
execFileSync("npx", ["wrangler", "d1", "migrations", "apply", "hybrid", "--local", "--persist-to", dir], {stdio: "ignore", env: {...process.env, CI: "1"}});
const dev = spawn("npx", ["wrangler", "dev", "--port", String(PORT), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir], {stdio: "ignore", detached: true});
const H = {"Content-Type": "application/json", Origin: "https://milesetapp.com"};
const apply = async j => { const r = await fetch(BASE + "/api/apply", {method: "POST", headers: H, body: JSON.stringify(j)}); return {s: r.status, j: await r.json().catch(() => ({})), cors: r.headers.get("access-control-allow-origin")}; };
const good = {name: "Jane Runner", email: "jane.runner@example.org", instagram: "https://instagram.com/@Jane_Run?x=1", sport: "hyrox", about: "I run 40 miles a week and lift three days. Love the hybrid community.", src: "Home-Ambassador!", website: "", t: 9000};
try {
  for (let i = 0; i < 40; i++){ try { if ((await fetch(BASE + "/api/health")).ok) break; } catch(e){} await sleep(1500); }
  const ok1 = await apply(good);
  t(ok1.s === 200 && ok1.j.ok === true && !ok1.j.again && ok1.cors === "https://milesetapp.com", "valid application accepted, CORS allows milesetapp.com");
  let rows = sql("SELECT * FROM ambassador_apps");
  t(rows.length === 1 && rows[0].name === "Jane Runner" && rows[0].instagram === "jane_run" && rows[0].sport === "hyrox" && rows[0].src === "home-ambassador" && rows[0].status === "new", "stored and cleaned (" + JSON.stringify(rows[0]) + ")");
  const hp = await apply({...good, email: "bot@example.org", website: "http://spam"}), fast = await apply({...good, email: "fast@example.org", t: 800}), nt = await apply({...good, email: "nt@example.org", t: undefined});
  t(hp.j.ok && !fast.j.ok && /moment/.test(fast.j.error || "") && !nt.j.ok && sql("SELECT * FROM ambassador_apps").length === 1, "honeypot answers ok and stores nothing; a too-fast submit is asked to try again");
  const bad1 = await apply({...good, email: "not-an-email"}), bad2 = await apply({...good, email: "x@example.org", about: "too short"}), bad3 = await apply({...good, email: "y@example.org", name: "J"});
  t(bad1.s === 400 && bad1.j.error, "bad email gives 400 (" + JSON.stringify(bad1.j) + ")");
  t(bad2.s === 400 && /Tell us a little more about your training\./.test(JSON.stringify(bad2.j)), "short about gives 400 with the message");
  t(bad3.s === 400, "one-letter name gives 400");
  const dup = await apply({...good, email: "JANE.RUNNER@example.org"});
  t(dup.s === 200 && dup.j.again === true && sql("SELECT * FROM ambassador_apps").length === 1, "same email again returns again:true, no new row");
  await apply({...good, email: "odd@example.org", sport: "curling", instagram: ""});
  t(sql("SELECT sport FROM ambassador_apps WHERE email = 'odd@example.org'")[0].sport === "other", "unknown sport becomes other");
  const ev = JSON.stringify(sql("SELECT * FROM events"));
  t(/amb_apply/.test(ev) && !/jane|example\.org|Runner/i.test(ev), "event logged with no name or email in the events table");
  t((await fetch(BASE + "/api/admin/applications")).status === 401, "admin list needs sign-in");
  const su = async (email, name) => (await (await fetch(BASE + "/api/signup", {method: "POST", headers: H, body: JSON.stringify({email, password: "amb-apply-123", name, agree: true})})).json()).token;
  const owner = await su("owner-amb@amb.test", "Owner"), other = await su("other-amb@amb.test", "Other");
  const get = tok => fetch(BASE + "/api/admin/applications", {headers: {Authorization: "Bearer " + tok}});
  t((await get(other)).status === 403, "a non-owner is refused");
  const list = await (await get(owner)).json();
  t(list.applications && list.applications.length === 2 && list.applications[0].email === "odd@example.org" && list.applications.find(a => a.email === "jane.runner@example.org").about.includes("hybrid"), "owner sees newest first with all fields");
  const id = list.applications[0].id, post = (tok, j, i = id) => fetch(BASE + "/api/admin/applications/" + i, {method: "POST", headers: {...H, Authorization: "Bearer " + tok}, body: JSON.stringify(j)});
  t((await post(other, {status: "yes"})).status === 403, "a non-owner can't set status");
  t((await post(owner, {status: "bogus"})).status === 400, "bad status refused");
  t((await post(owner, {status: "yes"})).status === 200 && sql("SELECT status FROM ambassador_apps WHERE id = '" + id + "'")[0].status === "yes", "owner sets status");
} catch(e){ console.log("FAIL " + (e && e.stack || e)); bad++; }
finally { try { process.kill(-dev.pid); } catch(e){} fs.rmSync(dir, {recursive: true, force: true}); }
console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
