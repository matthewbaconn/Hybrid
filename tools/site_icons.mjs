// Site and app icons (Matthew, Dec 7, 2026: "Fix the site icon so the Mileset logo fills the icon in search results and
// browser tabs ... scale the mark up so it takes about 70 to 80% of the square, centered, with even edges").
// Draws the Mileset mark (the same path as MARK in index.html) in white on the app's red, full-bleed square, and writes:
//   favicon.svg + favicon.ico (round, 16/32/48 px, packed in Node), home/favicon-192.png (round), apple-touch-icon.png (180,
//   opaque), icon-192.png, icon-512.png, icon-maskable-512.png (mark inside the 80% safe circle), home/icon.png (192).
// Small sizes get a thicker stroke so the mark stays readable at 16 and 32 px.
// Favicons are ROUND (Matthew, Dec 9, 2026: "i want it to fill out the circle, no border"): Google shows every site's icon
// 18 px wide inside its own 28 px gray circle, so a square icon read as a square in a circle. favicon.ico/.svg are now a
// red disc with see-through corners, so it sits in Google's circle as one red dot (Google's own ring can't be removed).
// The home-screen/app icons stay square (phones round them).
// Run: node tools/site_icons.mjs   (needs Playwright, plus python3 + Pillow to scale the square app icons)
//      node tools/site_icons.mjs --favicons-only   (just the round favicon.ico/.svg, no python)
import {chromium} from "playwright";
import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import {execFileSync} from "node:child_process"; import {fileURLToPath} from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
// the mark's path (index.html MARK) and its bounding box without stroke: x 4..58, y -10..300
const PATHS = ["M58 -10 L30 95 L52 102 L18 205 L44 212 L26 300", "M30 95 L8 140 M18 205 L4 236"];
const BOX = {x0: 4, x1: 58, y0: -10, y1: 300};
// stroke width as a share of the icon, thicker when small
const strokeOf = S => S <= 16 ? 0.14 * S : S <= 32 ? 0.10 * S : S <= 48 ? 0.08 * S : 0.056 * S;
export function iconSvg(S, {fill = 0.76, stroke = strokeOf(S), round = 0, disc = false} = {}){
  const H = fill * S, k = (H - stroke) / (BOX.y1 - BOX.y0), sw = stroke / k;
  const cx = (BOX.x0 + BOX.x1) / 2, cy = (BOX.y0 + BOX.y1) / 2;
  const t = `translate(${S / 2} ${S / 2}) scale(${k.toFixed(5)}) translate(${-cx} ${-cy})`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}" viewBox="0 0 ${S} ${S}">` +
    `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#C8383F"/><stop offset="1" stop-color="#800000"/></linearGradient></defs>` +
    (disc ? `<circle cx="${S / 2}" cy="${S / 2}" r="${S / 2}" fill="url(#g)"/>` :
      `<rect width="${S}" height="${S}"${round ? ` rx="${round}"` : ""} fill="url(#g)"/>`) +
    `<g transform="${t}" fill="none" stroke="#fff" stroke-width="${sw.toFixed(2)}" stroke-linecap="round" stroke-linejoin="round">` +
    PATHS.map(d => `<path d="${d}"/>`).join("") + `</g></svg>`;
}
// round favicon: the bolt fits inside the disc (about 66% of it tall), thicker strokes when tiny
const favStroke = S => S <= 16 ? 0.13 * S : S <= 32 ? 0.10 * S : 0.085 * S;
export const favSvg = S => iconSvg(S, {disc: true, fill: 0.66, stroke: favStroke(S)});
// pack PNGs into one .ico (PNG entries, read by every current browser and by Google)
export function packIco(pngs){
  const head = Buffer.alloc(6 + 16 * pngs.length); head.writeUInt16LE(1, 2); head.writeUInt16LE(pngs.length, 4);
  let off = head.length;
  pngs.forEach(({size, buf}, i) => { const o = 6 + 16 * i;
    head.writeUInt8(size >= 256 ? 0 : size, o); head.writeUInt8(size >= 256 ? 0 : size, o + 1);
    head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6); head.writeUInt32LE(buf.length, o + 8); head.writeUInt32LE(off, o + 12);
    off += buf.length; });
  return Buffer.concat([head, ...pngs.map(q => q.buf)]);
}
async function writeFavicons(p){
  const pngs = [];
  for (const S of [16, 32, 48]){
    await p.setViewportSize({width: S, height: S});
    await p.setContent(`<html><body style="margin:0;background:transparent">${favSvg(S)}</body></html>`);
    pngs.push({size: S, buf: await p.locator("svg").screenshot({omitBackground: true})});
  }
  fs.writeFileSync(path.join(root, "favicon.ico"), packIco(pngs));
  fs.writeFileSync(path.join(root, "favicon.svg"), favSvg(64).replace(/ width="64" height="64"/, "") + "\n");
  for (const f of ["favicon.ico", "favicon.svg"]) fs.copyFileSync(path.join(root, f), path.join(root, "home", f));
  // Dec 11, 2026: a large round PNG for the website (home/favicon-192.png, 192 = a multiple of 48 as Google asks), so the
  // only big icon the site offers Google is round, not the square 180 px apple-touch-icon.
  await p.setViewportSize({width: 192, height: 192});
  await p.setContent(`<html><body style="margin:0;background:transparent">${favSvg(64).replace(/ width="64" height="64"/, ' width="192" height="192"')}</body></html>`);
  await p.locator("svg").screenshot({path: path.join(root, "home", "favicon-192.png"), omitBackground: true});
}
const OUT = [
  ["apple-touch-icon.png", 180], ["icon-192.png", 192], ["icon-512.png", 512],
  ["icon-maskable-512.png", 512, {fill: 0.58, stroke: 0.06 * 512}], ["home/icon.png", 192],
];
if (process.argv[1] && process.argv[1].endsWith("site_icons.mjs")){
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "icons-"));
  const b = await chromium.launch(); const p = await b.newPage({deviceScaleFactor: 1});
  await writeFavicons(p);
  // --favicons-only: just the round favicons (no python needed)
  if (!process.argv.includes("--favicons-only")) for (const [name, S, opt] of OUT){
    // draw at 4x and let the browser scale down, for smooth edges at every size
    const svg = iconSvg(S, opt).replace(`width="${S}" height="${S}"`, `width="${S * 4}" height="${S * 4}"`);
    await p.setViewportSize({width: S * 4, height: S * 4});
    await p.setContent(`<html><body style="margin:0;background:#000">${svg}</body></html>`);
    const big = path.join(tmp, path.basename(name));
    await p.locator("svg").screenshot({path: big});
    execFileSync("python3", ["-I", "-c", "import sys;from PIL import Image;Image.open(sys.argv[1]).convert('RGB').resize((int(sys.argv[3]),)*2, Image.LANCZOS).save(sys.argv[2], optimize=True)", big, path.join(root, name), String(S)]);
  }
  await b.close();
  console.log("icons written");
}
