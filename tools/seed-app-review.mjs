#!/usr/bin/env node
// Seed (or reset) the App Review demo account in D1.
// Reads password from APP_REVIEW_PASSWORD env var (never hardcodes credentials in the repo).
// Marks the user in `not_members` so it is excluded from member counts, HQ alerts, welcome emails, and weekly briefs.
// Usage:
//   APP_REVIEW_PASSWORD="..." node tools/seed-app-review.mjs          # local D1
//   APP_REVIEW_PASSWORD="..." node tools/seed-app-review.mjs --remote # production D1 (only when ready)

import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import { writeFileSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const password = process.env.APP_REVIEW_PASSWORD;
if (!password || password.length < 8){
  console.error("Set APP_REVIEW_PASSWORD (at least 8 chars) in your environment before running this script.");
  process.exit(1);
}

const args = process.argv.slice(2);
const remote = args.includes("--remote");
const paid = args.includes("--paid");
const emailArg = (args.find(a => a.startsWith("--email=")) || "").slice(8).trim().toLowerCase();
const email = emailArg || process.env.APP_REVIEW_EMAIL || "reviewer@milesetapp.com";
const uid = "appreview_demo_001";

const salt = crypto.randomBytes(16).toString("hex");
const passHash = crypto.pbkdf2Sync(password, salt, 100000, 32, "sha256").toString("hex");

const nowIso = new Date().toISOString();
const dayOffset = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const today = dayOffset(0);
// Monday of current week
const dt = new Date(today + "T12:00:00Z");
const dow = (dt.getUTCDay() + 6) % 7;
const weekStart = dayOffset(-dow);

const profile = {
  name: "Alex",
  goal: "half",
  raceDate: dayOffset(63),
  raceName: "City Half Marathon",
  fitLevel: "regular",
  weeklyMiles: 24,
  lifts: 3,
  liftDays: 3,
  days: [0, 1, 2, 3, 4, 5],
  longDay: 6,
  heightIn: 70,
  weight: 168,
  age: 30,
  sex: "m",
  daily: "some",
  bodyGoal: "maintain",
  start: weekStart,
  built: today,
  pv: 1
};

const q = s => `'${String(s).replace(/'/g, "''")}'`;

const stmts = [
  // Clean previous data for this fixed demo id
  ...["sessions", "profiles", "done", "food", "checkins", "weights", "activities", "health_daily", "health_nights", "food_photo_usage"]
    .map(t => `DELETE FROM ${t} WHERE user_id = ${q(uid)};`),

  // Upsert demo user + mark in not_members so excluded from REAL() metrics & alerts
  `INSERT INTO users (id, email, name, pass_hash, salt, created, terms_at, plan, source, expires_at, trial)
   VALUES (${q(uid)}, ${q(email)}, 'Alex Reviewer', ${q(passHash)}, ${q(salt)}, ${q(nowIso)}, ${q(nowIso)}, ${q(paid ? "paid" : "free")}, ${paid ? q("apple") : "NULL"}, ${paid ? q(dayOffset(30) + "T00:00:00Z") : "NULL"}, 0)
   ON CONFLICT (id) DO UPDATE SET
     email = excluded.email,
     pass_hash = excluded.pass_hash,
     salt = excluded.salt,
     terms_at = excluded.terms_at,
     plan = excluded.plan,
     source = excluded.source,
     expires_at = excluded.expires_at;`,

  `INSERT OR IGNORE INTO not_members (user_id, why, created) VALUES (${q(uid)}, 'review', ${q(nowIso)});`,

  `INSERT INTO profiles (user_id, data, updated) VALUES (${q(uid)}, ${q(JSON.stringify(profile))}, ${q(nowIso)})
   ON CONFLICT (user_id) DO UPDATE SET data = excluded.data, updated = excluded.updated;`,

  // A week of completed runs & strength sessions
  `INSERT INTO activities (id, user_id, source, ext_id, date, type, name, mi, minutes, cal, avg_hr, max_hr, start_local, sport, created) VALUES
   ('rv_act_1', ${q(uid)}, 'manual', NULL, ${q(dayOffset(-5))}, 'run', 'Easy aerobic run', 4.5, 41, 460, 142, 156, ${q(dayOffset(-5) + "T07:10")}, 'Running', ${q(nowIso)}),
   ('rv_act_2', ${q(uid)}, 'manual', NULL, ${q(dayOffset(-4))}, 'lift', 'Lower body strength', 0, 50, 340, 118, 144, ${q(dayOffset(-4) + "T07:15")}, 'Strength', ${q(nowIso)}),
   ('rv_act_3', ${q(uid)}, 'manual', NULL, ${q(dayOffset(-3))}, 'run', 'Threshold intervals', 6.0, 49, 620, 161, 179, ${q(dayOffset(-3) + "T07:05")}, 'Running', ${q(nowIso)}),
   ('rv_act_4', ${q(uid)}, 'manual', NULL, ${q(dayOffset(-2))}, 'lift', 'Upper body strength', 0, 45, 290, 112, 138, ${q(dayOffset(-2) + "T07:20")}, 'Strength', ${q(nowIso)}),
   ('rv_act_5', ${q(uid)}, 'manual', NULL, ${q(dayOffset(-1))}, 'run', 'Recovery shakeout', 3.5, 33, 360, 136, 149, ${q(dayOffset(-1) + "T07:30")}, 'Running', ${q(nowIso)});`,

  `INSERT INTO done (user_id, key) VALUES
   (${q(uid)}, ${q(dayOffset(-5) + "-0")}),
   (${q(uid)}, ${q(dayOffset(-4) + "-0")}),
   (${q(uid)}, ${q(dayOffset(-3) + "-0")}),
   (${q(uid)}, ${q(dayOffset(-2) + "-0")}),
   (${q(uid)}, ${q(dayOffset(-1) + "-0")});`,

  // Check-ins & watch/health daily numbers
  `INSERT INTO checkins (user_id, date, sleep_h, sleep_q, soreness, energy, stress) VALUES
   (${q(uid)}, ${q(dayOffset(-2))}, 7.5, 4, 2, 4, 2),
   (${q(uid)}, ${q(dayOffset(-1))}, 7.75, 4, 2, 4, 2),
   (${q(uid)}, ${q(today)}, 8.0, 5, 1, 5, 2);`,

  `INSERT INTO health_daily (user_id, date, sleep_h, rhr, hrv, steps, active_cal, source, updated) VALUES
   (${q(uid)}, ${q(dayOffset(-1))}, 7.7, 51, 64, 10840, 610, 'apple', ${q(nowIso)}),
   (${q(uid)}, ${q(today)}, 8.0, 50, 68, 7200, 420, 'apple', ${q(nowIso)});`,

  // Body weight entry
  `INSERT INTO weights (user_id, date, lb) VALUES (${q(uid)}, ${q(dayOffset(-2))}, 168.4), (${q(uid)}, ${q(today)}, 168.0);`,

  // Sample food logs across yesterday and today
  `INSERT INTO food (id, user_id, date, meal, name, cal, protein, carbs, fat, created) VALUES
   ('rv_f1', ${q(uid)}, ${q(dayOffset(-1))}, 'Breakfast', '3 eggs and sourdough toast', 520, 32, 44, 22, ${q(nowIso)}),
   ('rv_f2', ${q(uid)}, ${q(dayOffset(-1))}, 'Lunch', 'Grilled chicken burrito bowl', 740, 52, 78, 22, ${q(nowIso)}),
   ('rv_f3', ${q(uid)}, ${q(dayOffset(-1))}, 'Dinner', 'Salmon with rice and roasted vegetables', 790, 48, 74, 30, ${q(nowIso)}),
   ('rv_f4', ${q(uid)}, ${q(today)}, 'Breakfast', 'Greek yogurt, berries, and granola', 460, 34, 54, 11, ${q(nowIso)}),
   ('rv_f5', ${q(uid)}, ${q(today)}, 'Lunch', 'Turkey avocado sandwich and apple', 640, 42, 66, 20, ${q(nowIso)});`
];

const sql = stmts.join("\n");
const apiDir = join(dirname(fileURLToPath(import.meta.url)), "..", "api");
const npx = process.platform === "win32" ? "npx.cmd" : "npx";
const sqlFile = join(tmpdir(), `mileset-review-seed-${process.pid}.sql`);
writeFileSync(sqlFile, sql, "utf8");
const cmdArgs = ["wrangler", "d1", "execute", "hybrid", remote ? "--remote" : "--local", "--file", sqlFile];
if (remote) cmdArgs.push("--yes");

console.log(`Seeding App Review demo account (${email}) on ${remote ? "REMOTE" : "LOCAL"} D1...`);
try {
  execFileSync(npx, cmdArgs, { cwd: apiDir, stdio: "inherit", shell: process.platform === "win32" });
} finally {
  try { unlinkSync(sqlFile); } catch {}
}
console.log("App Review demo account ready.");
