#!/usr/bin/env node
// Read-only Garmin planned-workout delivery check (since PR #492 merged: 2026-12-09T15:38:04Z).
// Outputs anonymous aggregate counts and per-member delivery status only — NEVER prints names, emails, or user IDs.
// Usage:
//   node tools/garmin-delivery-check.mjs            # local D1
//   node tools/garmin-delivery-check.mjs --remote   # remote D1 (read-only SELECTs)
//   node tools/garmin-delivery-check.mjs --since=2026-12-09T15:38:04Z

import { execFileSync } from "node:child_process";
import { writeFileSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
const remote = args.includes("--remote");
const sinceArg = (args.find(a => a.startsWith("--since=")) || "").slice(8).trim();
const sinceIso = /^\d{4}-\d{2}-\d{2}T/.test(sinceArg) ? sinceArg : "2026-12-09T15:38:04Z";

const apiDir = join(dirname(fileURLToPath(import.meta.url)), "..", "api");
const npx = process.platform === "win32" ? "npx.cmd" : "npx";

function queryD1(sql){
  if (!/^\s*SELECT\b/i.test(sql)) throw new Error("Refusing non-SELECT query in read-only script");
  const sqlFile = join(tmpdir(), `mileset-garmin-check-${process.pid}-${Math.random().toString(36).slice(2, 8)}.sql`);
  writeFileSync(sqlFile, sql, "utf8");
  try {
    const cmdArgs = ["wrangler", "d1", "execute", "hybrid", remote ? "--remote" : "--local", "--json", "--file", sqlFile];
    if (remote) cmdArgs.push("--yes");
    const out = execFileSync(npx, cmdArgs, { cwd: apiDir, encoding: "utf8", shell: process.platform === "win32" });
    const parsed = JSON.parse(out);
    const first = Array.isArray(parsed) ? parsed[0] : parsed;
    return (first && first.results) || [];
  } finally {
    try { unlinkSync(sqlFile); } catch {}
  }
}

const esc = s => String(s).replace(/'/g, "''");

// 1. Anonymized per-member status (no user_id, no name, no email returned or printed)
const memberRows = queryD1(`
  SELECT
    CASE
      WHEN gl.permissions LIKE '%WORKOUT_IMPORT%' THEN 'granted'
      WHEN gl.permissions IS NULL OR gl.permissions = '' THEN 'unknown'
      ELSE 'missing'
    END AS workout_import_perm,
    gl.last_push IS NOT NULL AS has_last_push,
    COUNT(gw.date) AS rows_since,
    COALESCE(SUM(CASE WHEN gw.schedule_id IS NOT NULL AND gw.schedule_id != '' AND gw.hash != 'retry' THEN 1 ELSE 0 END), 0) AS succeeded_since,
    COALESCE(SUM(CASE WHEN gw.schedule_id IS NULL OR gw.schedule_id = '' OR gw.hash = 'retry' THEN 1 ELSE 0 END), 0) AS failed_since
  FROM garmin_links gl
  LEFT JOIN garmin_workouts gw
    ON gw.user_id = gl.user_id AND gw.updated >= '${esc(sinceIso)}'
  LEFT JOIN not_members nm
    ON nm.user_id = gl.user_id
  WHERE nm.user_id IS NULL
  GROUP BY gl.user_id
  ORDER BY gl.connected ASC
`);

// 2. Event log summary for garmin_workout pushes since #492
const eventRows = queryD1(`
  SELECT
    COUNT(*) AS total_events,
    COALESCE(SUM(CASE WHEN ok = 1 THEN 1 ELSE 0 END), 0) AS ok_events,
    COALESCE(SUM(CASE WHEN ok = 0 THEN 1 ELSE 0 END), 0) AS fail_events
  FROM events
  WHERE kind = 'garmin_workout' AND ts >= '${esc(sinceIso)}'
`);

const ev = eventRows[0] || { total_events: 0, ok_events: 0, fail_events: 0 };

let membersPushed = 0;
let membersSucceeded = 0;
let membersFailedOnly = 0;
let membersNotPushed = 0;
let totalWorkoutsSucceeded = 0;
let totalWorkoutsFailed = 0;

console.log(`Garmin Workout Delivery Check (${remote ? "REMOTE" : "LOCAL"} D1, read-only)`);
console.log(`Window start (#492 merged): ${sinceIso}`);
console.log(`Connected real Garmin members: ${memberRows.length}`);
console.log("---");

memberRows.forEach((m, idx) => {
  const rows = Number(m.rows_since || 0);
  const okN = Number(m.succeeded_since || 0);
  const failN = Number(m.failed_since || 0);
  totalWorkoutsSucceeded += okN;
  totalWorkoutsFailed += failN;

  let status = "no_push_since_cutoff";
  if (rows > 0){
    membersPushed++;
    if (okN > 0 && failN === 0){ status = "pushed_succeeded"; membersSucceeded++; }
    else if (okN > 0 && failN > 0){ status = "pushed_partial"; membersSucceeded++; }
    else { status = "pushed_failed"; membersFailedOnly++; }
  } else {
    membersNotPushed++;
  }

  console.log(`Member #${idx + 1}: status=${status}, perm=${m.workout_import_perm}, succeeded=${okN}, failed=${failN}`);
});

console.log("---");
console.log("Summary:");
console.log(`  Connected Garmin members:       ${memberRows.length}`);
console.log(`  Pushed since cutoff:            ${membersPushed}`);
console.log(`  Members with successful push:   ${membersSucceeded}`);
console.log(`  Members with failed push only:  ${membersFailedOnly}`);
console.log(`  Members not yet pushed:         ${membersNotPushed}`);
console.log(`  Workouts scheduled on watch:    ${totalWorkoutsSucceeded}`);
console.log(`  Workouts failed / retrying:     ${totalWorkoutsFailed}`);
console.log(`  garmin_workout events (ok/err): ${ev.total_events || 0} (${ev.ok_events || 0} ok, ${ev.fail_events || 0} failed)`);
