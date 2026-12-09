// Apple Health Shortcut in 6-hour windows (Dec 9, 2026). iOS caps how many Health items one action may share, so the
// Shortcut sends 6-hour windows: 56 on a first Connect (14 days), 28 a morning. A window with nothing in it arrives as empty
// strings in every column and must come back ok, or the Shortcut stops its loop. Runs its own local API on a throwaway
// database. Checks: all 56 windows answer ok (about half empty), and all 14 nights show in /api/me.
//   cd api && node ../tests/apple_windows.mjs
import {spawn, execFileSync} from "node:child_process";
import {mkdtempSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createHash, randomBytes} from "node:crypto";

const PORT = 8854, API = "http://127.0.0.1:" + PORT, TZ = "America/New_York";
let failed = 0; const ok = (c, m) => { console.log((c ? "ok " : "::error::") + m); if (!c) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms)), sha = s => createHash("sha256").update(s).digest("hex"), hex = n => randomBytes(n).toString("hex");
const dir = mkdtempSync(join(tmpdir(), "ahw-"));
const sql = q => execFileSync("npx", ["wrangler", "d1", "execute", "hybrid", "--local", "--persist-to", dir, "--json", "--command", q], {encoding: "utf8", stdio: ["ignore", "pipe", "ignore"]});
execFileSync("npx", ["wrangler", "d1", "migrations", "apply", "hybrid", "--local", "--persist-to", dir], {stdio: "ignore", env: {...process.env, CI: "1"}});
const dev = spawn("npx", ["wrangler", "dev", "--port", String(PORT), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir], {stdio: "ignore", detached: true});
const stop = () => { try { process.kill(-dev.pid); } catch(e){} rmSync(dir, {recursive: true, force: true}); };
const call = (path, o = {}) => fetch(API + path, {method: o.method || "POST", headers: {"Content-Type": "application/json", ...(o.token ? {Authorization: "Bearer " + o.token} : {})}, ...(o.body ? {body: JSON.stringify(o.body)} : {})})
  .then(async r => ({status: r.status, j: await r.json().catch(() => ({}))}));
const day = back => { const t = new Intl.DateTimeFormat("en-CA", {timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit"}).format(new Date()); return new Date(Date.parse(t + "T12:00:00Z") - back * 864e5).toISOString().slice(0, 10); };
const at = (d, hm) => d + "T" + hm + ":00-05:00";
// one night as the Shortcut sends it: columns, one item per line (about 30 sleep stages, a few HRV readings, one resting HR)
function oneDay(back){
  const d = day(back), prev = day(back + 1), S = [], E = [], V = [];
  for (let i = 0; i < 30; i++){ const m0 = 23 * 60 + i * 15, m1 = m0 + 15, hm = m => String(Math.floor(m / 60) % 24).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
    S.push(at(m0 >= 1440 ? d : prev, hm(m0))); E.push(at(m1 >= 1440 ? d : prev, hm(m1))); V.push(["Core", "Deep", "REM"][i % 3]); }
  return {tz: TZ, sleep: {start: S.join("\n"), end: E.join("\n"), value: V.join("\n"), source: Array(30).fill("Apple Watch").join("\n")},
    hrv: {date: [at(d, "01:30"), at(d, "04:30")].join("\n"), value: "55 ms\n60 ms"}, rhr: {date: at(d, "08:00"), value: "50 count/min"}};
}

// every sample of 14 nights, then sent the way the 6-hour Shortcut does: window k covers (now-6(k+1)h, now-6k h], filtered by start
const all = []; for (let b = 0; b < 14; b++){ const d = oneDay(b); const S = d.sleep.start.split("\n"), E = d.sleep.end.split("\n"), V = d.sleep.value.split("\n");
  S.forEach((s, i) => all.push({k: "sleep", t: Date.parse(s), start: s, end: E[i], value: V[i]}));
  d.hrv.date.split("\n").forEach((s, i) => all.push({k: "hrv", t: Date.parse(s), date: s, value: d.hrv.value.split("\n")[i]}));
  all.push({k: "rhr", t: Date.parse(d.rhr.date), date: d.rhr.date, value: d.rhr.value}); }
const win = k => { const hi = Date.now() - k * 6 * 3600e3, lo = hi - 6 * 3600e3, f = kind => all.filter(x => x.k === kind && x.t > lo && x.t <= hi), col = (a, p) => a.map(x => x[p]).join("\n");
  const sl = f("sleep"), hv = f("hrv"), rh = f("rhr");
  return {tz: TZ, workouts: [], sleep: {start: col(sl, "start"), end: col(sl, "end"), value: col(sl, "value"), source: sl.map(() => "Apple Watch").join("\n")},
    hrv: {date: col(hv, "date"), value: col(hv, "value")}, rhr: {date: col(rh, "date"), value: col(rh, "value")}}; };
try {
  for (let i = 0; i < 60; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await sleep(1500); }
  const id = "ahw-" + hex(4), token = hex(32);
  sql(`INSERT INTO users (id, email, name, pass_hash, salt, created, terms_at) VALUES ('${id}', '${id}@example.com', 'T', 'x', 'x', '2026-11-01T00:00:00Z', '2026-11-01T00:00:00Z'); INSERT INTO sessions (token_hash, user_id, created, expires) VALUES ('${sha(token)}', '${id}', '2026-11-01T00:00:00Z', '2099-01-01T00:00:00Z')`);
  const code = (await call("/api/apple/setup", {token})).j.code;
  let key = null, empty = 0, lastMsg = ""; const bad = [];
  for (let k = 0; k < 56; k++){ const p = win(k); if (!p.sleep.start && !p.hrv.date && !p.rhr.date) empty++;
    const r = await call("/api/apple/sync", {body: {...p, code, ...(key ? {key} : {})}}); if (r.j.key) key = r.j.key; lastMsg = r.j.message || ""; if (r.status !== 200 || !r.j.ok) bad.push(k + ":" + r.status + ":" + (r.j.message || r.j.error)); }
  ok(!!key, "first window traded the code for a key");
  ok(!bad.length, "all 56 windows answered ok (" + empty + " of them empty) " + bad.slice(0, 3).join(" | "));
  const me = (await call("/api/me", {method: "GET", token})).j, h = (me.health || []).filter(x => x.sleep_h > 0);
  ok(h.length >= 13, "nights with sleep in /api/me: " + h.length + "; latest " + JSON.stringify(h.sort((a, b) => a.date < b.date ? 1 : -1)[0]));
  ok(/^Synced 7 days to Mileset/.test(lastMsg), "the last post's message (the one the Shortcut shows) counts the week, not the empty oldest window: " + lastMsg);
  // a member whose iPhone hands the Shortcut nothing (Health switch off) is told where the switch is
  const id2 = "ahw-" + hex(4), token2 = hex(32);
  sql(`INSERT INTO users (id, email, name, pass_hash, salt, created, terms_at) VALUES ('${id2}', '${id2}@example.com', 'T', 'x', 'x', '2026-11-01T00:00:00Z', '2026-11-01T00:00:00Z'); INSERT INTO sessions (token_hash, user_id, created, expires) VALUES ('${sha(token2)}', '${id2}', '2026-11-01T00:00:00Z', '2099-01-01T00:00:00Z')`);
  const code2 = (await call("/api/apple/setup", {token: token2})).j.code, blank = {tz: TZ, workouts: [], sleep: {start: "", end: "", value: "", source: ""}, hrv: {date: "", value: ""}, rhr: {date: "", value: ""}};
  const nothing = await call("/api/apple/sync", {body: {...blank, code: code2}});
  ok(nothing.status === 200 && nothing.j.ok && /Data Access & Devices > Shortcuts, tap Turn On All/.test(nothing.j.message || ""), "nothing from Apple Health: ok, and the message names the Health switch: " + nothing.j.message);
  const second = await call("/api/apple/sync", {body: {...win(0), code, key}});
  ok(second.status === 200 && second.j.ok, "a later post that still carries the used code works with the key");
} finally { stop(); }
console.log(failed ? failed + " FAILED" : "ALL PASS"); process.exit(failed ? 1 : 0);
