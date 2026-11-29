// Checks that deploying the Worker keeps the settings and keys already on Cloudflare (Nov 29).
// Run: node tests/api_deploy.mjs   (no network; it runs the key helper from api.yml against a fake wrangler)
import { readFileSync, writeFileSync, mkdtempSync, chmodSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";

const yml = readFileSync(new URL("../.github/workflows/api.yml", import.meta.url), "utf8");
let fails = 0;
const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) fails++; };

// 1. Every wrangler deploy keeps dashboard variables.
const deploys = yml.split("\n").filter(l => /wrangler deploy/.test(l) && !/^\s*#/.test(l));
ok(deploys.length > 0 && deploys.every(l => /--keep-vars/.test(l)), "wrangler deploy always runs with --keep-vars");

// 2. Keys from repository secrets go through put_key (saved only when missing), not a bare secret put.
for (const k of ["ANTHROPIC_API_KEY", "STRAVA_CLIENT_ID", "STRAVA_CLIENT_SECRET", "MAIL_ADDRESS"]) {
  ok(new RegExp(`put_key ${k}\\b`).test(yml) && !new RegExp(`secret put ${k}\\b`).test(yml), `${k} is saved only when missing`);
}

// 3. The helper really keeps an existing key, saves a missing one, and overwrites on refresh.
const m = yml.match(/cat > \.\.\/put_key\.sh <<'SH'\n([\s\S]*?)\n\s*SH\n/);
ok(!!m, "put_key helper found in api.yml");
if (m) {
  const body = m[1].replace(/^ {10}/gm, "");
  const dir = mkdtempSync(join(tmpdir(), "apideploy-"));
  writeFileSync(join(dir, "put_key.sh"), body);
  writeFileSync(join(dir, "have-keys.txt"), '[{"name":"ANTHROPIC_API_KEY","type":"secret_text"}]');
  writeFileSync(join(dir, "npx"), '#!/bin/sh\ncat > /dev/null\necho "PUT $4" >> "$GITHUB_WORKSPACE/puts.txt"\n');
  chmodSync(join(dir, "npx"), 0o755);
  const run = (refresh) => {
    writeFileSync(join(dir, "puts.txt"), "");
    execFileSync("bash", ["-c", `. ./put_key.sh; printf x | put_key ANTHROPIC_API_KEY; printf y | put_key MAIL_ADDRESS`],
      { cwd: dir, env: { PATH: `${dir}:${process.env.PATH}`, GITHUB_WORKSPACE: dir, REFRESH_KEYS: refresh } });
    return readFileSync(join(dir, "puts.txt"), "utf8").trim().split("\n").filter(Boolean);
  };
  const normal = run("");
  ok(!normal.includes("PUT ANTHROPIC_API_KEY"), "a key already on Cloudflare is kept");
  ok(normal.includes("PUT MAIL_ADDRESS"), "a missing key is saved");
  const refresh = run("1");
  ok(refresh.includes("PUT ANTHROPIC_API_KEY") && refresh.includes("PUT MAIL_ADDRESS"), "refresh_keys overwrites both");
}

if (fails) { console.log(`\n${fails} check(s) failed`); process.exit(1); }
console.log("\nDeploy keeps settings: all checks passed");
