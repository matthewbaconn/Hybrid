// Prepares the static web bundle in www/ for Capacitor iOS from the existing app files.
// Keeps the live repo root untouched while bundling only the app assets (no api/, tests/, home/, hq/, docs/).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "www");

const FILES = [
  "index.html",
  "plan.js",
  "units.js",
  "privacy.html",
  "apple-touch-icon.png",
  "favicon.ico",
  "favicon.svg",
  "icon-192.png",
  "icon-512.png",
  "icon-maskable-512.png"
];

const DIRS = [
  "vendor",
  "splash"
];

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

for (const f of FILES) {
  const src = path.join(ROOT, f);
  if (fs.existsSync(src)) fs.copyFileSync(src, path.join(OUT, f));
}

for (const d of DIRS) {
  const src = path.join(ROOT, d);
  if (fs.existsSync(src)) fs.cpSync(src, path.join(OUT, d), { recursive: true });
}

// Copy only the app-facing brand assets (skip social videos/proofs in brand/ig and brand/logos)
const brandSrc = path.join(ROOT, "brand");
const brandOut = path.join(OUT, "brand");
if (fs.existsSync(brandSrc)) {
  fs.mkdirSync(brandOut, { recursive: true });
  for (const ent of fs.readdirSync(brandSrc, { withFileTypes: true })) {
    if (ent.isFile()) fs.copyFileSync(path.join(brandSrc, ent.name), path.join(brandOut, ent.name));
  }
}

console.log("Prepared iOS web bundle in www/");
