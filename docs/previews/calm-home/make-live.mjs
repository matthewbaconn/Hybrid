// Turns the Look 5 pages in static/ into the real site: copies a base home/ folder to --out (or edits it in place when
// --out is the same folder) and lays the new pages, media and sitemap entries over it. Nothing existing is deleted:
// every current address (calculators, guides, privacy, terms, support, ambassadors application, comparison pages) stays as it is.
//   node make-live.mjs --base ../../../home --out ../../../home
import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
const arg = n => { const i = process.argv.indexOf("--" + n); return i > 0 ? path.resolve(process.argv[i + 1]) : null; };
const base = arg("base") || path.resolve(here, "../../../home"), out = arg("out") || base;
if (out !== base) { fs.rmSync(out, {recursive: true, force: true}); fs.cpSync(base, out, {recursive: true}); }
const st = path.join(here, "static");
const put = (src, dst, fix) => { let b = fs.readFileSync(src); if (fix) b = Buffer.from(fix(b.toString("utf8"))); fs.writeFileSync(path.join(out, dst), b); };
const fixHtml = s => s.replace(/data-alt="hero-loop\.webm"/g, 'data-alt="/hero-loop.webm"').replace(/data-safe="hero-marathon\.mp4"/g, 'data-safe="/hero-marathon.mp4"');
put(path.join(st, "index.html"), "index.html", fixHtml);
for (const p of ["how-it-works", "whats-new", "founder", "get-the-app"]) put(path.join(st, p, "index.html"), p + ".html", fixHtml);
// the Ambassadors application page already exists live: keep it
for (const f of ["hero-loop.mp4", "hero-loop.webm", "hero-marathon.mp4", "hero-poster.webp", "app-loop.webm", "app-loop-poster.webp", "whats-new.json"]) fs.copyFileSync(path.join(here, f), path.join(out, f));
if (fs.existsSync(path.join(here, "founder.jpg"))) fs.copyFileSync(path.join(here, "founder.jpg"), path.join(out, "founder.jpg"));
// sitemap: add the new addresses once
const sm = path.join(out, "sitemap.xml"); let x = fs.readFileSync(sm, "utf8");
for (const loc of ["how-it-works", "whats-new", "founder", "get-the-app"]) {
  const u = `https://milesetapp.com/${loc}`; if (!x.includes(`<loc>${u}</loc>`)) x = x.replace("</urlset>", `  <url><loc>${u}</loc><lastmod>2026-12-18</lastmod></url>\n</urlset>`);
}
fs.writeFileSync(sm, x);
console.log("site ready in", out);
