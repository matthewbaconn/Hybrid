// Fills /jan1/ with the new web app from a commit of Build 13's branch (api/jan1.mjs).   node tools/jan1_build.mjs <commit>
import { execFileSync } from "node:child_process"; import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url"; import { JAN1_FILES } from "../api/jan1.mjs";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), ref = process.argv[2]; if (!/^[0-9a-f]{7,40}$/.test(ref || "")){ console.error("which commit?"); process.exit(1); }
const at = f => execFileSync("git", ["show", ref + ":" + f], {cwd: ROOT, maxBuffer: 64e6});
for (const f of JAN1_FILES){ const to = path.join(ROOT, "jan1" + f); fs.mkdirSync(path.dirname(to), {recursive: true}); fs.writeFileSync(to, at(f.slice(1))); }
fs.writeFileSync(path.join(ROOT, "tests/jan1_e2e.mjs"), at("tests/e2e.mjs"));   // the phone test that fits the new app (tests/e2e.mjs hands over to it)
console.log(JAN1_FILES.size + " files and the phone test from " + ref);
