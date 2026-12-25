// The backup's restore check (the "node -e" script inside .github/workflows/d1-backup.yml), run on made-up counts. No installs.
//   node tests/backup_compare.mjs
// Dec 25, 2026: a good backup was thrown away because one AI call was in progress at the moment of the export
// (ai_inflight: live 0 before / 0 after, restored 1). Real differences in members' tables must still fail.
import {spawnSync} from "node:child_process"; import fs from "node:fs"; import os from "node:os"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), ".."), dir = fs.mkdtempSync(path.join(os.tmpdir(), "bkc-"));
const yml = fs.readFileSync(path.join(root, ".github/workflows/d1-backup.yml"), "utf8");
const m = /node -e '\n([\s\S]*?process\.exit\(bad \? 1 : 0\);)'/.exec(yml);
if (!m) { console.log("::error::the restore check wasn't found in d1-backup.yml"); process.exit(1); }
let bad = 0; const ok = (c, t) => { console.log((c ? "ok   " : "::error::") + t); if (!c) bad++; };
const base = {users: 146, food: 900, events: 14266, ai_inflight: 0, oauth_states: 1};
function run(before, after, restored){
  const w = (n, x) => fs.writeFileSync(path.join(dir, n), JSON.stringify(x)), full = x => ({...base, ...x});
  w("before.json", [{results: [full(before)]}]); w("remote.json", [{results: [full(after)]}]);
  const L = full(restored)
  w("local.json", L);
  return spawnSync("node", ["-e", m[1]], {encoding: "utf8", env: {...process.env, RUNNER_TEMP: dir}});
}
ok(run({}, {}, {}).status === 0, "identical counts pass");
const today = run({}, {}, {ai_inflight: 1});
ok(today.status === 0, "one AI call in progress during the export passes (Dec 25)");
ok(/::notice::ai_inflight/.test(today.stdout), "and it is still noted in the log");
ok(run({ai_inflight: 1}, {ai_inflight: 1}, {ai_inflight: 0}).status === 0, "a different call before and after, none at the export, passes");
ok(run({}, {}, {oauth_states: 2}).status === 0, "a sign-in started and finished during the export passes");
ok(run({}, {}, {ai_inflight: 50}).status === 1, "far more rows than a few seconds can explain still fails");
ok(run({}, {}, {users: 145}).status === 1, "one missing member fails");
ok(run({}, {}, {food: 901}).status === 1, "one extra food row in an unchanged table fails");
ok(run({events: 14266}, {events: 14263}, {events: 14267}).status === 0, "a busy table inside its slack passes (Dec 16)");
ok(run({food: 900}, {food: 903}, {food: 700}).status === 1, "a changed table far outside its window fails");
fs.rmSync(dir, {recursive: true, force: true}); console.log(bad ? bad + " failed" : "backup compare: all checks pass"); process.exit(bad ? 1 : 0);
