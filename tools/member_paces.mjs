// Set one member's own training paces (profile.paceZones) when they ask for it. Matthew runs this; it never prints an email.
// Reads the live database through wrangler (CLOUDFLARE_API_TOKEN), so run it from a private machine, never in CI: its output
// has the member's runs.
//   node tools/member_paces.mjs --name "First Last" --interval 6:35-7:00            dry run: their runs, efforts, before/after week
//   node tools/member_paces.mjs --name "First Last" --interval 6:35-7:00 --apply    writes the new paces to their profile only
// What it changes: one key, profile.paceZones, through HP.setZones (a new entry from today, or tomorrow if today's run is
// done). Past and finished workouts keep their paces (HP.paceAt); every other profile field and every other table is left
// alone. The member's Garmin workouts follow at the next daily Garmin push, or when they open the app.
import {execFileSync} from "node:child_process";
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
await import(path.join(root, "units.js")); await import(path.join(root, "plan.js")); const HP = globalThis.HP;
const arg = k => { const i = process.argv.indexOf("--" + k); return i > -1 ? process.argv[i + 1] : null; };
const name = arg("name"), band = (arg("interval") || "").split("-").map(x => HP.parseTime(x.trim())), apply = process.argv.includes("--apply");
if (!name || band.length !== 2 || !band[0] || !band[1]) { console.log('Usage: node tools/member_paces.mjs --name "First Last" --interval 6:35-7:00 [--apply]'); process.exit(2); }
const api = path.join(root, "api"), bin = path.join(api, "node_modules", ".bin", "wrangler");
// wrangler.toml has a placeholder database id (the deploy workflow fills it in): look the id up and use a temporary copy
const dbId = JSON.parse(execFileSync(bin, ["d1", "list", "--json"], {cwd: api, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"]})).find(d => d.name === "hybrid").uuid;
const cfg = path.join(api, ".member-paces.toml");
fs.writeFileSync(cfg, fs.readFileSync(path.join(api, "wrangler.toml"), "utf8").replace("REPLACED_BY_DEPLOY_WORKFLOW", dbId));
process.on("exit", () => { try { fs.rmSync(cfg); } catch(e){} });
const W = args => execFileSync(bin, ["d1", "execute", "hybrid", "--remote", "--config", cfg].concat(args), {cwd: api, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"]});
const sql = q => JSON.parse(W(["--json", "--command", q]))[0].results;
const q = s => "'" + String(s).replace(/'/g, "''") + "'";
const f = HP.fmtPace, today = HP.isoLocal(new Date());

// 1. the member, by name only (no email selected)
const users = sql("SELECT id, name FROM users WHERE lower(trim(name)) = lower(trim(" + q(name) + "))");
if (users.length !== 1){ console.log(users.length ? "More than one member has that name; stopping." : "No member with that name."); process.exit(1); }
const uid = users[0].id;
const prow = sql("SELECT data FROM profiles WHERE user_id = " + q(uid))[0];
if (!prow){ console.log("That member has no plan yet."); process.exit(1); }
const profile = JSON.parse(prow.data);
const acts = sql("SELECT id, date, type, name, title, sport, source, mi, minutes, laps, rpe, avg_hr, work_pace, venue, tag, elev_ft FROM activities WHERE user_id = " + q(uid) + " AND date >= " + q(HP.addDays(today, -70)) + " ORDER BY date");
const done = sql("SELECT key FROM done WHERE user_id = " + q(uid)).map(r => r.key);

// 2. their plan as it is now, and what their runs say
const before = HP.applyAuto(HP.buildPlan(profile, today), acts, today);
const runs = acts.filter(a => a.type === "run" && a.mi > 0 && a.minutes > 0);
console.log("Member found. Goal: " + HP.raceName(profile) + ", plan from " + before.start + ". Runs in the last 10 weeks: " + runs.length + ".");
console.log("\nRuns and efforts (date · distance · pace · fast-lap pace · effort):");
const fast = [];
for (const a of runs){
  const w = HP.workPace(a, before.Pauto || before.P), pc = HP.runSecs(a) / a.mi, eff = a.rpe ? a.rpe + "/10" : "–";
  if (w && w.n >= 2) fast.push(w.pace);
  console.log("  " + a.date + " · " + a.mi.toFixed(1) + " mi · " + f(pc) + "/mi · " + (w ? f(w.pace) + "/mi (" + w.n + " laps)" : "–") + " · " + eff);
}
const med = xs => { const s = xs.slice().sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : null; };
const [lo, hi] = [Math.min(...band), Math.max(...band)], mid = (lo + hi) / 2, seen = med(fast);
// interval pace: the middle of the band she asked for, nudged toward what her fast laps show when they sit inside it
const I = Math.round(seen && seen >= lo && seen <= hi ? (mid + seen) / 2 : mid);
let a = 20, b = 85; for (let i = 0; i < 50; i++){ const m = (a + b) / 2; if (HP.vdotZones(m).I > I) a = m; else b = m; }
const zones = HP.vdotZones((a + b) / 2);
console.log("\nFast laps median: " + (seen ? f(seen) + "/mi" : "none") + ". Interval target " + f(I) + "/mi (band " + f(lo) + "–" + f(hi) + "), VDOT " + ((a + b) / 2).toFixed(1) + ".");

// 3. after: a new entry from today (tomorrow if today's run is done)
const tdy = HP.dayOf(before, today), m = HP.dayMatches(before, acts, today);
const ranToday = tdy && tdy.sessions.some((s, i) => s.mi > 0 && (m[i] || done.includes(today + "-" + i)));
const from = ranToday ? HP.addDays(today, 1) : today;
const next = HP.setZones(profile, zones, from, null), after = HP.applyAuto(HP.buildPlan(next, today), acts, today);
const Z = P => HP.ZONE_KEYS.map(k => HP.ZONE_NAME[k] + " " + (k === "E" ? HP.pace(P, "E") : f(P[k] - 5) + "–" + f(P[k] + 5))).join(" · ");
console.log("\nBefore: " + Z(before.P) + "\nAfter:  " + Z(after.P) + "\nStarts " + from + ".");
const week = pl => { const out = []; for (let k = 0; k < 7; k++){ const d = HP.addDays(from, k), day = HP.dayOf(pl, d); if (!day) continue;
  day.sessions.forEach(s => { if (!(s.mi > 0)) return; const P = HP.paceAt(pl, d), key = s.type === "race" ? "G" : s.k;
    out.push(d + " " + s.title + " · " + (key === "E" || key === "L" ? HP.pace(P, key) : f(P[key] - 5) + "–" + f(P[key] + 5)) + "/mi"); }); } return out; };
const wb = week(before), wa = week(after);
console.log("\nUpcoming week, before → after:"); wb.forEach((l, i) => console.log("  " + l + "\n    → " + (wa[i] || "").replace(/^\S+ /, "")));
fs.writeFileSync(path.join(os.tmpdir(), "member_paces.json"), JSON.stringify({before: HP.zoneAuto(before.P), after: HP.zoneAuto(after.P), from, weekBefore: wb, weekAfter: wa}, null, 1));

// 4. write only profile.paceZones
if (!apply){ console.log("\nDry run: nothing written. Add --apply to save."); process.exit(0); }
const cur = JSON.parse(sql("SELECT data FROM profiles WHERE user_id = " + q(uid))[0].data);
if (JSON.stringify(cur) !== JSON.stringify(profile)){ console.log("The profile changed while this ran; run it again."); process.exit(1); }
const out = {...cur, paceZones: next.paceZones}, file = path.join(os.tmpdir(), "member_paces.sql");
fs.writeFileSync(file, "UPDATE profiles SET data = " + q(JSON.stringify(out)) + ", updated = " + q(new Date().toISOString()) + " WHERE user_id = " + q(uid) + ";\n");
W(["--file", file]); fs.rmSync(file);
const check = HP.zoneList(JSON.parse(sql("SELECT data FROM profiles WHERE user_id = " + q(uid))[0].data));
console.log(check.length && check[check.length - 1].I === zones.I ? "\nSaved: paces start " + from + "." : "\nSave didn't stick; check the profile.");
