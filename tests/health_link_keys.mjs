// Apple Health keys (Dec 15, 2026, incident fail-health_import): a member has one row in import_keys, and both the old
// Shortcut's link (POST /api/import-key, then GET/POST /api/import) and the new Shortcut (POST /api/apple/sync, which
// trades a setup code for its own key) used to write the same key_hash, so setting up one silently broke the other:
// the old Shortcut's morning run got "That link isn't valid anymore" (a failed health_import) every day after the member
// connected the new one, and copying a link broke the new Shortcut. Both keys must keep working side by side.
//   cd api && node ../tests/health_link_keys.mjs      (starts wrangler dev on a throwaway local database)
import fs from "node:fs"; import path from "node:path";
import {spawn, execFileSync} from "node:child_process";
import {tmpdir} from "node:os";
let bad = 0; const t = (ok, name, extra) => { console.log((ok ? "ok   " : "FAIL ") + name + (ok || extra == null ? "" : " (" + extra + ")")); if (!ok) bad++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 8798, BASE = "http://127.0.0.1:" + PORT, dir = fs.mkdtempSync(path.join(tmpdir(), "hkeys-"));
execFileSync("npx", ["wrangler", "d1", "migrations", "apply", "hybrid", "--local", "--persist-to", dir], {stdio: "ignore", env: {...process.env, CI: "1"}});
const dev = spawn("npx", ["wrangler", "dev", "--var", "AI_ASK_ALL:0", "--port", String(PORT), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir], {stdio: "ignore", detached: true});
const H = {"Content-Type": "application/json", Origin: "https://milesetapp.com"};
const call = async (m, p, tok, b) => { const r = await fetch(BASE + p, {method: m, headers: {...H, ...(tok ? {Authorization: "Bearer " + tok} : {})}, body: b ? JSON.stringify(b) : undefined}); return {status: r.status, j: await r.json().catch(() => ({}))}; };
const v1 = (key, rhr) => call("GET", "/api/import?key=" + encodeURIComponent(key) + "&rhr=" + rhr);
const day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const v2body = extra => ({tz: "America/New_York", rhr: [{value: 51, start: day(-1) + "T07:00:00-05:00", end: day(-1) + "T07:01:00-05:00"}], ...extra});
try {
  for (let i = 0; i < 40; i++){ try { if ((await fetch(BASE + "/api/health")).ok) break; } catch(e){} await sleep(1500); }
  const tok = (await call("POST", "/api/signup", null, {email: "keys@hk.test", password: "Health-keys-123!", name: "Kim", agree: true})).j.token;
  t(!!tok, "test member signed up");
  // 1. the old Shortcut: a link, then its morning run
  const link = (await call("POST", "/api/import-key", tok)).j.key;
  let r = await v1(link, 52); t(r.status === 200, "old Shortcut link works", r.status);
  // 2. the member connects the new Shortcut: its first run trades the setup code for its own key
  const code = (await call("POST", "/api/apple/setup", tok)).j.code;
  r = await call("POST", "/api/apple/sync", null, v2body({code}));
  const v2key = r.j.key; t(r.status === 200 && !!v2key, "new Shortcut's first run gets its key", r.status + " " + JSON.stringify(r.j).slice(0, 160));
  // the bug: the old Shortcut keeps running every morning and was refused from here on
  r = await v1(link, 53); t(r.status === 200, "old Shortcut link still works after the new Shortcut connects", r.status + " " + (r.j.error || ""));
  r = await call("POST", "/api/apple/sync", null, v2body({key: v2key})); t(r.status === 200, "new Shortcut's next run works", r.status);
  // 3. the member makes or copies a link again: the new Shortcut must keep working, and the new link works
  const link2 = (await call("POST", "/api/import-key", tok)).j.key;
  r = await call("POST", "/api/apple/sync", null, v2body({key: v2key})); t(r.status === 200, "new Shortcut still works after a new link is made", r.status + " " + (r.j.error || ""));
  r = await v1(link2, 54); t(r.status === 200, "the new link works", r.status);
  r = await v1(link, 55); t(r.status === 401, "the replaced link is refused", r.status);
  // 4. a member with only the old Shortcut who makes a new link: the old link stops, as before
  const tok2 = (await call("POST", "/api/signup", null, {email: "keys2@hk.test", password: "Health-keys-123!", name: "Lee", agree: true})).j.token;
  const l1 = (await call("POST", "/api/import-key", tok2)).j.key, l2 = (await call("POST", "/api/import-key", tok2)).j.key;
  t((await v1(l1, 50)).status === 401 && (await v1(l2, 50)).status === 200, "old-Shortcut-only member: a new link replaces the old one");
  // 5. another member's key never reaches this member, and Disconnect stops both Shortcuts
  t((await v1(l2, 50)).j.saved && true, "keys stay per member");
  await call("DELETE", "/api/import-key", tok);
  r = await v1(link2, 56); const r2 = await call("POST", "/api/apple/sync", null, v2body({key: v2key}));
  t(r.status === 401 && r2.status === 401, "Disconnect stops both the link and the new Shortcut", r.status + "/" + r2.status);
  // 6. a junk key is refused
  t((await v1("x".repeat(30), 50)).status === 401, "a made-up key is refused");
} catch(e){ console.log("FAIL crashed: " + (e && e.stack || e)); bad++; }
finally { try { process.kill(-dev.pid); } catch(e){} fs.rmSync(dir, {recursive: true, force: true}); }
console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
