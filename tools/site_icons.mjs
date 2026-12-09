// Site and app icons (Matthew, Dec 7, 2026: "Fix the site icon so the Mileset logo fills the icon in search results and
// browser tabs ... scale the mark up so it takes about 70 to 80% of the square, centered, with even edges").
// Draws the Mileset mark (the same path as MARK in index.html) in white on the app's red, full-bleed square, and writes:
//   favicon.svg, favicon-16/32/48 PNGs (packed into favicon.ico by the python step below), apple-touch-icon.png (180,
//   opaque), icon-192.png, icon-512.png, icon-maskable-512.png (mark inside the 80% safe circle), home/icon.png (192).
// Small sizes get a thicker stroke so the mark stays readable at 16 and 32 px.
// Run: node tools/site_icons.mjs   (needs Playwright; then the script runs python3 + Pillow to pack favicon.ico)
import {chromium} from "playwright";
import fs from "node:fs"; import path from "node:path"; import {execFileSync} from "node:child_process";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
// the mark's path (index.html MARK) and its bounding box without stroke: x 4..58, y -10..300
const PATHS = ["M58 -10 L30 95 L52 102 L18 205 L44 212 L26 300", "M30 95 L8 140 M18 205 L4 236"];
const BOX = {x0: 4, x1: 58, y0: -10, y1: 300};
// stroke width as a share of the icon, thicker when small
const strokeOf = S => S <= 16 ? 0.14 * S : S <= 32 ? 0.10 * S : S <= 48 ? 0.08 * S : 0.056 * S;
export function iconSvg(S, {fill = 0.76, stroke = strokeOf(S), round = 0} = {}){
  const H = fill * S, k = (H - stroke) / (BOX.y1 - BOX.y0), sw = stroke / k;
  const cx = (BOX.x0 + BOX.x1) / 2, cy = (BOX.y0 + BOX.y1) / 2;
  const t = `translate(${S / 2} ${S / 2}) scale(${k.toFixed(5)}) translate(${-cx} ${-cy})`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}" viewBox="0 0 ${S} ${S}">` +
    `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#C8383F"/><stop offset="1" stop-color="#800000"/></linearGradient></defs>` +
    `<rect width="${S}" height="${S}"${round ? ` rx="${round}"` : ""} fill="url(#g)"/>` +
    `<g transform="${t}" fill="none" stroke="#fff" stroke-width="${sw.toFixed(2)}" stroke-linecap="round" stroke-linejoin="round">` +
    PATHS.map(d => `<path d="${d}"/>`).join("") + `</g></svg>`;
}
const OUT = [
  ["favicon-16.png", 16], ["favicon-32.png", 32], ["favicon-48.png", 48],
  ["apple-touch-icon.png", 180], ["icon-192.png", 192], ["icon-512.png", 512],
  ["icon-maskable-512.png", 512, {fill: 0.58, stroke: 0.06 * 512}], ["home/icon.png", 192],
];
if (process.argv[1] && process.argv[1].endsWith("site_icons.mjs")){
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || "/tmp", "icons-"));
  const b = await chromium.launch(); const p = await b.newPage({deviceScaleFactor: 1});
  for (const [name, S, opt] of OUT){
    // draw at 4x and let the browser scale down, for smooth edges at every size
    const svg = iconSvg(S, opt).replace(`width="${S}" height="${S}"`, `width="${S * 4}" height="${S * 4}"`);
    await p.setViewportSize({width: S * 4, height: S * 4});
    await p.setContent(`<html><body style="margin:0;background:#000">${svg}</body></html>`);
    const big = path.join(tmp, path.basename(name));
    await p.locator("svg").screenshot({path: big});
    execFileSync("python3", ["-I", "-c", "import sys;from PIL import Image;Image.open(sys.argv[1]).convert('RGB').resize((int(sys.argv[3]),)*2, Image.LANCZOS).save(sys.argv[2], optimize=True)", big, path.join(root, name), String(S)]);
  }
  await b.close();
  fs.writeFileSync(path.join(root, "favicon.svg"), iconSvg(64, {stroke: 0.075 * 64}).replace(/ width="64" height="64"/, "") + "\n");
  execFileSync("python3", ["-I", "-c", "import sys;from PIL import Image;ims=[Image.open(f) for f in sys.argv[2:]];ims[-1].save(sys.argv[1], format='ICO', sizes=[i.size for i in ims], append_images=ims[:-1])",
    path.join(root, "favicon.ico"), ...["favicon-16.png", "favicon-32.png", "favicon-48.png"].map(f => path.join(root, f))]);
  for (const f of ["favicon.ico", "favicon.svg"]) fs.copyFileSync(path.join(root, f), path.join(root, "home", f));
  for (const f of ["favicon-16.png", "favicon-32.png", "favicon-48.png"]) fs.rmSync(path.join(root, f));
  console.log("icons written");
}
