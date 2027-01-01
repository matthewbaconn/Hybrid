// Migration 0086 (Jan 1): who joined on the iPhone app or the web between the Launch day page and 0085. In memory, made-up people.
// Checks: one note and one person in the same moment are matched; two people at once, no note, or an older account stay unknown; nothing
// but joined_on changes, and a saved answer is never overwritten.      node tests/joined_fill.mjs
import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
let failed = 0; const ok = (c, m) => { console.log((c ? "ok " : "::error::") + m); if (!c) failed++; };
const db = new DatabaseSync(":memory:"), M = new URL("../api/migrations/", import.meta.url), F = readdirSync(M).filter(f => f.endsWith(".sql")).sort(), FILL = "0086_joined_on_fill.sql"; db.exec("PRAGMA foreign_keys = OFF");
for (const f of F.filter(f => f < FILL)) db.exec(readFileSync(new URL(f, M), "utf8"));
const cols = db.prepare("PRAGMA table_info(users)").all().filter(c => c.notnull && c.dflt_value === null && !["id", "email", "created"].includes(c.name)).map(c => c.name);
const user = (id, created) => db.prepare(`INSERT INTO users (id, email, created${cols.map(c => ", " + c).join("")}) VALUES (?, ?, ?${cols.map(() => ", 'x'").join("")})`).run(id, id + "@people.test", created), note = (ts, detail) => db.prepare("INSERT INTO events (ts, kind, ok, detail) VALUES (?, 'signup_from', 1, ?)").run(ts, detail);
user("old", "2026-12-20T10:00:00.000Z"); note("2026-12-20T10:00:00.400Z", "web");
user("phone", "2026-12-31T19:51:45.500Z"); note("2026-12-31T19:51:45.960Z", "iphone"); user("web", "2027-01-01T00:03:08.100Z"); note("2027-01-01T00:03:08.356Z", "web");
user("twin1", "2027-01-01T05:00:00.100Z"); user("twin2", "2027-01-01T05:00:03.000Z"); note("2027-01-01T05:00:00.500Z", "iphone"); note("2027-01-01T05:00:03.400Z", "web");
user("close1", "2027-01-01T06:00:00.000Z"); user("close2", "2027-01-01T06:00:07.000Z"); note("2027-01-01T06:00:00.300Z", "web");
user("none", "2027-01-01T07:00:00.000Z"); user("saved", "2027-01-01T08:00:00.000Z"); note("2027-01-01T08:00:00.200Z", "web"); db.exec("UPDATE users SET joined_on = 'iphone' WHERE id = 'saved'");
const rows = () => db.prepare("SELECT * FROM users ORDER BY id").all(), before = rows(); db.exec(readFileSync(new URL(FILL, M), "utf8")); const after = rows(), on = Object.fromEntries(after.map(r => [r.id, r.joined_on]));
ok(on.phone === "iphone" && on.web === "web", "one note and one person in the same moment are matched"); ok(on.twin1 === null && on.twin2 === null && on.close1 === null && on.close2 === null, "two people seconds apart stay unknown");
ok(on.none === null && on.old === null, "no note, or an account from before, stays unknown"); ok(on.saved === "iphone", "a saved answer isn't overwritten");
const strip = L => JSON.stringify(L.map(({joined_on, ...r}) => r)); ok(strip(before) === strip(after), "nothing else about anyone changes");
console.log(failed ? failed + " failed" : "all passed"); process.exit(failed ? 1 : 0);
