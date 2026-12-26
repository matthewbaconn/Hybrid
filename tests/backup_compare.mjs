// The backup's own check: a restored copy has to match the live database, but a row that only lives for seconds may come and go
// while the copy is made (Dec 25, 2026: one AI answer under way failed the whole backup). Runs the check as the workflow has it.
//   node tests/backup_compare.mjs
import {spawnSync} from "node:child_process"; import fs from "node:fs"; import os from "node:os"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), ".."), dir = fs.mkdtempSync(path.join(os.tmpdir(), "bkc-"));
let bad = 0; const ok = (c, m) => { console.log((c ? "ok   " : "::error::") + m); if (!c) bad++; };
const yml = fs.readFileSync(path.join(root, ".github/workflows/d1-backup.yml"), "utf8"), js = (/\n {10}node -e '\n([\s\S]*?process\.exit\(bad \? 1 : 0\);)'/.exec(yml) || [])[1];
ok(!!js, "the check is found in the workflow"); if (!js) process.exit(1);
const put = (n, x) => fs.writeFileSync(path.join(dir, n), JSON.stringify(x));
const run = (before, after, restored) => { put("before.json", [{results: [before]}]); put("remote.json", [{results: [after]}]); put("local.json", restored);
  const r = spawnSync("node", ["-e", js], {encoding: "utf8", env: {...process.env, RUNNER_TEMP: dir}}); return {code: r.status, out: r.stdout + r.stderr}; };
const same = {users: 146, food: 801, ai_inflight: 0};
let r = run(same, same, same); ok(r.code === 0 && /all 3 tables match/.test(r.out), "the same everywhere: passes");
r = run(same, same, {...same, ai_inflight: 1}); ok(r.code === 0, "an AI answer under way during the copy doesn't fail it"); ok(/ai_inflight/.test(r.out) && !/DIFF/.test(r.out), "and the log still shows it");
r = run(same, same, {...same, ai_inflight: 500}); ok(r.code === 1, "but far too many of them still does");
r = run(same, same, {...same, users: 145}); ok(r.code === 1 && /DIFF users/.test(r.out), "one member missing: fails");
r = run(same, same, {...same, food: 802}); ok(r.code === 1 && /DIFF food/.test(r.out), "one row too many in a member's table: fails");
r = run(same, {...same, food: 805}, {...same, food: 803}); ok(r.code === 0, "a table members add to during the copy: passes, as before");
fs.rmSync(dir, {recursive: true, force: true}); console.log(bad ? bad + " failed" : "backup compare: all checks pass"); process.exit(bad ? 1 : 0);
