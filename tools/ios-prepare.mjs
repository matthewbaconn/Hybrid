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

// Dec 10 (build 5 review): the iPhone app ships with no Meta Pixel code at all. The pixel already stays off inside the app
// (capacitor: check in index.html), but cutting it out of the bundle means no ad or tracking script is even in the app,
// which keeps Apple's privacy answers simple (no tracking, no App Tracking Transparency prompt).
{
  const f = path.join(OUT, "index.html");
  let html = fs.readFileSync(f, "utf8");
  const a = html.indexOf("/* px:start"), b = html.indexOf("/* px:end */");
  if (a < 0 || b < a) throw new Error("ios-prepare: Meta Pixel markers px:start / px:end not found in index.html");
  const stub = 'const px = {eid(){ try { if (crypto.randomUUID) return crypto.randomUUID(); } catch(e){} return Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, "0")).join(""); }, ' +
    'view(){ return false; }, body(){ return undefined; }, signedUp(){ return false; }};   // iOS bundle: no Meta Pixel (tools/ios-prepare.mjs)\n';
  html = html.slice(0, a) + stub + html.slice(b + "/* px:end */".length);
  if (/fbevents\.js|connect\.facebook\.net|2638138973279384/.test(html)) throw new Error("ios-prepare: Meta Pixel code still in the iOS bundle");
  fs.writeFileSync(f, html);
}

// Native text follows iOS text size without changing WebKit's viewport scale. Convert the
// app's authored CSS text sizes and line heights (including inline styles) to root-relative
// units. At the default 16px root size these resolve to the original design values.
{
  const f = path.join(OUT, "index.html");
  const html = fs.readFileSync(f, "utf8").replace(
    /(?<![\w-])(font(?:-size)?|line-height):(?![\w-]*=)([^;{}<>"'\n]+)(?=[;{}<>"'\n])/g,
    (declaration, property, value) => property + ":" + value.replace(
      /(?<![\w.-])(\d+(?:\.\d+)?)px\b/g,
      (_, size) => (Number(size) / 16) + "rem"
    )
  );
  fs.writeFileSync(f, html);
}

// Dec 11 (polish pass): the brand fonts ship inside the app instead of loading from Google at every launch. The first screen
// paints in the right type straight away (no font swap flash), works with no signal, and the app makes no call to Google.
{
  const fontsSrc = path.join(ROOT, "ios", "fonts");
  fs.cpSync(fontsSrc, path.join(OUT, "fonts"), { recursive: true });
  const f = path.join(OUT, "index.html");
  let html = fs.readFileSync(f, "utf8");
  html = html.replace(
    '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">',
    '<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover">'
  );
  if (!html.includes("maximum-scale=1,user-scalable=no,viewport-fit=cover")) {
    throw new Error("ios-prepare: could not configure the native viewport");
  }
  html = html.replace('<html lang="en"', '<html lang="en" class="native-ios"');
  const before = html;
  html = html.replace(/<link rel="preconnect" href="https:\/\/fonts\.(googleapis|gstatic)\.com"[^>]*>\n?/g, "");
  html = html.replace(/<link rel="preload" as="style" href="https:\/\/fonts\.googleapis\.com\/[^"]*"[^>]*>\n?/, () =>
    '<link rel="preload" as="font" type="font/woff2" href="fonts/instrument-sans-latin.woff2" crossorigin>\n' +
    '<link rel="preload" as="font" type="font/woff2" href="fonts/archivo-latin.woff2" crossorigin>\n' +
    "<style id=\"app-fonts\">\n" + fs.readFileSync(path.join(fontsSrc, "fonts.css"), "utf8") + "</style>\n");
  html = html.replace(/<noscript><link rel="stylesheet" href="https:\/\/fonts\.googleapis\.com\/[^"]*"><\/noscript>\n?/, "");
  if (html === before || /fonts\.googleapis\.com|fonts\.gstatic\.com/.test(html)) throw new Error("ios-prepare: Google Fonts links still in the iOS bundle");
  fs.writeFileSync(f, html);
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
