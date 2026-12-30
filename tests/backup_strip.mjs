// The encrypted backup holds no Strava data (Dec 21, 2026; tools/backup_strip.py). A made-up dump, no installs.
//   node tests/backup_strip.mjs
import {execFileSync, spawnSync} from "node:child_process"; import fs from "node:fs"; import os from "node:os"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), ".."), dir = fs.mkdtempSync(path.join(os.tmpdir(), "bks-"));
let bad = 0; const ok = (c, m) => { console.log((c ? "ok   " : "::error::") + m); if (!c) bad++; };
const dump = `PRAGMA defer_foreign_keys=TRUE;
CREATE TABLE activities (id TEXT PRIMARY KEY, user_id TEXT, source TEXT, name TEXT);
INSERT INTO "activities" VALUES('a1','u1','strava','Morning; run
second line');
INSERT INTO "activities" ("id","user_id","source","name") VALUES('a2','u1','garmin','I use strava');
INSERT INTO "activities" VALUES('a3','u2','manual','It''s a lift');
CREATE TABLE reviews (activity_id TEXT PRIMARY KEY, data TEXT);
INSERT INTO "reviews" VALUES('a1','{"headline":"strava one"}');
INSERT INTO "reviews" VALUES('a2','{"headline":"garmin one"}');
CREATE TABLE strava_links (user_id TEXT PRIMARY KEY, athlete_name TEXT);
INSERT INTO "strava_links" VALUES('u1','Pat');
CREATE TABLE strava_own (user_id TEXT, note TEXT);
INSERT INTO "strava_own" VALUES('u1','left calf');
CREATE INDEX i1 ON activities(user_id);
`;
const f = n => path.join(dir, n); fs.writeFileSync(f("in.sql"), dump);
const out = execFileSync("python3", [path.join(root, "tools/backup_strip.py"), f("in.sql"), f("out.sql")], {encoding: "utf8"}), got = fs.readFileSync(f("out.sql"), "utf8");
ok(/1 activities, 1 reviews, 1 strava_links/.test(out) && !/Pat|Morning|calf/.test(out), "prints counts only");
ok(!/Morning|strava one|'Pat'/.test(got), "Strava workouts, their notes and the links are gone");
ok(got === dump.replace(/INSERT INTO "activities" VALUES\('a1'[\s\S]*?second line'\);\n/, "").replace(/.*strava one.*\n/, "").replace(/.*'Pat'.*\n/, ""), "every other statement is untouched, byte for byte");
fs.writeFileSync(f("mix.sql"), dump + `INSERT INTO "activities" VALUES('b1','u','strava','x'),('b2','u','garmin','y');\n`);
const r = spawnSync("python3", [path.join(root, "tools/backup_strip.py"), f("mix.sql"), f("mix-out.sql")], {encoding: "utf8"});
ok(r.status !== 0 && !fs.existsSync(f("mix-out.sql")), "a statement it can't split stops the backup instead of dropping a member's row");
fs.rmSync(dir, {recursive: true, force: true}); console.log(bad ? bad + " failed" : "backup strip: all checks pass"); process.exit(bad ? 1 : 0);
