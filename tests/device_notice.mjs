// An Oura or WHOOP link that needs a new sign-in tells the member (Dec 26). Its own local API on a throwaway database, with a
// stand-in Apple server: nothing live is touched. Checks: one notice per break, the right words and screen, held in quiet hours and
// sent the next day, never again while the link stays broken (also after a month), a new notice only after it worked again, nothing for
// a healthy link, another device or someone else. Garmin's own notice has the same once-only rule.
//   cd api && node ../tests/device_notice.mjs
import http from "node:http";
import {spawn} from "node:child_process";
import {d1exec} from "./d1_local.mjs";
import {freshDb} from "./d1_template.mjs";
import {mkdtempSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
let failed = 0; const ok = (c, m) => { console.log((c ? "ok " : "::error::") + m); if (!c) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms)), ago = n => new Date(Date.now() - n * 864e5).toISOString(), D = n => ago(n).slice(0, 10);
const PORT = 8867, MOCK = 9967, API = "http://127.0.0.1:" + PORT, apple = [];
const mock = http.createServer((q, r) => { let b = ""; q.on("data", c => b += c); q.on("end", () => { apple.push({token: q.url.split("/").pop(), ...JSON.parse(b)}); r.writeHead(200); r.end(); }); }).listen(MOCK, "127.0.0.1");
const kp = await crypto.subtle.generateKey({name: "ECDSA", namedCurve: "P-256"}, true, ["sign", "verify"]);
const der = Buffer.from(await crypto.subtle.exportKey("pkcs8", kp.privateKey)).toString("base64");
const zone = hour => { let off = hour - new Date().getUTCHours(); if (off > 12) off -= 24; if (off < -11) off += 24; return off === 0 ? "Etc/GMT" : "Etc/GMT" + (off > 0 ? "-" : "+") + Math.abs(off); };
const dir = mkdtempSync(join(tmpdir(), "dn-")), sql = q => JSON.parse(d1exec(dir, q))[0].results;
freshDb(dir);
const dev = spawn("npx", ["wrangler", "dev", "--port", String(PORT), "--inspector-port", String(PORT + 1000), "--test-scheduled", "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir, "--var", "AI_ASK_ALL:0",
  "--var", "OUTBOX_URL:http://127.0.0.1:1/none", "--var", "SYNC_WATCH_HOUR:0", "--var", "APNS_KEY:" + der, "--var", "APNS_KEY_ID:TESTKEY123", "--var", "APNS_HOST:http://127.0.0.1:" + MOCK], {stdio: process.env.DN_DEBUG ? "inherit" : "ignore", detached: true});
try {
  for (let i = 0; i < 40; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await sleep(1500); }
  const call = async (m, p, t, b) => (await fetch(API + p, {method: m, headers: {"Content-Type": "application/json", Origin: "http://localhost:8000", ...(t ? {Authorization: "Bearer " + t} : {})}, body: JSON.stringify(b)})).json();
  const id = {}, tok = {}, day = zone(11), night = zone(2);
  for (const [i, k] of ["Oura", "Whoop", "Fine", "Night", "Garmin", "Wahoo"].entries()){
    const t = (await call("POST", "/api/signup", null, {email: k.toLowerCase() + Date.now() + "@dn.test", password: "Device-notice-123!", name: k, agree: true})).token;
    tok[k] = ("b" + i + "c".repeat(64)).slice(0, 64);
    await call("POST", "/api/push/ios", t, {token: tok[k]}); await call("PUT", "/api/settings", t, {tz: k === "Night" ? night : day, n_morning: false, n_evening: false, n_recap: false, n_food: false});
    id[k] = sql(`SELECT id FROM users WHERE name = '${k}'`)[0].id;
  }
  const link = (k, p, status, n) => sql(`INSERT INTO device_links (user_id, provider, access_token, refresh_token, expires_at, connected, last_sync, last_try, status) VALUES ('${id[k]}', '${p}', 'x', 'x', 9999999999, '${ago(60)}', '${ago(n)}', '${ago(0)}', '${status}')`);
  link("Oura", "oura", "reconnect", 40); link("Whoop", "whoop", "reconnect", 1); link("Fine", "oura", "ok", 0); link("Night", "oura", "reconnect", 1); link("Wahoo", "wahoo", "reconnect", 1);
  sql(`INSERT INTO garmin_links (user_id, garmin_user_id, access_token, refresh_token, expires_at, connected, last_push) VALUES ('${id.Garmin}', 'g1', 'x', 'x', 9999999999, '${ago(90)}', '${ago(45)}')`);
  const sync = /^(Reconnect (Oura|WHOOP)|Garmin stopped syncing)$/;
  // one midday check: today's mark and yesterday's pushes are cleared first, as a new day would
  const tick = async () => { apple.length = 0; sql("DELETE FROM notif_log WHERE kind = 'syncwatch' OR kind LIKE 'p:%' OR kind LIKE 'h:%'");
    await fetch(API + "/__scheduled?cron=*+*+*+*+*"); await sleep(6000); return apple.filter(x => sync.test(x.aps.alert.title)); };
  const of = (l, k) => l.filter(x => x.token === tok[k]);

  let l = await tick();
  const o = of(l, "Oura")[0], w = of(l, "Whoop")[0];
  ok(of(l, "Oura").length === 1 && o.aps.alert.title === "Reconnect Oura" && o.aps.alert.body === "Your sleep and recovery stopped coming in. Sign in again to fix it.", "Oura refused: one notice, in plain words");
  ok(of(l, "Whoop").length === 1 && w.aps.alert.title === "Reconnect WHOOP", "WHOOP refused: one notice");
  ok(o && w && o.url === "./#go=set-watch" && w.url === o.url, "a tap opens Devices and apps");
  ok(!of(l, "Fine").length && !of(l, "Wahoo").length, "nothing for a working link or another device");
  ok(!of(l, "Night").length, "nothing at 2 in the morning");
  ok(of(l, "Garmin").length === 1, "Garmin quiet: its own notice once");
  l = await tick(); l = l.concat(await tick());
  ok(!l.length, "still broken the next days: no repeats, also when it broke over 30 days ago (" + l.map(x => x.aps.alert.title) + ")");
  sql(`UPDATE settings SET data = json_set(data, '$.tz', '${day}') WHERE user_id = '${id.Night}'`);
  l = await tick(); ok(of(l, "Night").length === 1 && l.length === 1, "the one held at night goes at the next daytime check");
  sql(`UPDATE device_links SET last_sync = '${ago(0)}' WHERE user_id = '${id.Oura}'`);   // linked again, synced, then refused again
  l = await tick(); ok(of(l, "Oura").length === 1 && l.length === 1, "it worked again and broke again: one new notice");
} finally { try { process.kill(-dev.pid); } catch(e){} mock.close(); rmSync(dir, {recursive: true, force: true}); }
console.log(failed ? failed + " failed" : "all passed"); process.exit(failed ? 1 : 0);
