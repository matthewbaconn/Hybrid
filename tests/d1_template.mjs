// A fresh throwaway local database for a test (Dec 7: PR checks were timing out). Applying all the migrations takes about
// 30 seconds of CPU, and tests/webhooks.mjs runs a dozen tests that each need a fresh database. So webhooks.mjs applies
// them ONCE into a template database and hands its path to its sub-tests in HYBRID_D1_TEMPLATE; each sub-test then gets
// its own private copy of it (same tables, same rows, nothing shared). A test run on its own, or with no template, still
// applies every migration itself, exactly as before.
import {execFileSync} from "node:child_process";
import {cpSync, existsSync} from "node:fs";

export const applyMigrations = (dir, opts = {}) =>
  execFileSync("npx", ["wrangler", "d1", "migrations", "apply", "hybrid", "--local", "--persist-to", dir], {stdio: "ignore", ...opts, env: {...process.env, CI: "1"}});

// dir: an empty throwaway --persist-to folder. opts: extra execFileSync options (cwd) for when the migrations are applied here.
export function freshDb(dir, opts = {}){
  const t = process.env.HYBRID_D1_TEMPLATE;
  if (t && existsSync(t)){ cpSync(t, dir, {recursive: true}); return; }
  applyMigrations(dir, opts);
}
