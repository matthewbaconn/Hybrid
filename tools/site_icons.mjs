// Every Mileset icon and logo picture, drawn from the one logo in tools/logo.mjs (Daniel's files, Dec 28, 2026).
//   favicon.svg + favicon.ico (round, 16/32/48 px), home/favicon-192.png (round), apple-touch-icon.png (180, opaque), icon-192/512.png,
//   icon-maskable-512.png (the M inside the 80% safe circle), home/icon.png, home/mark-96.png, brand/mileset-mark-192.png (app header, member
//   emails and Vesper's emails read it under this name, so the name stays), brand/mileset-profile-1024.png, the iPhone app's icons and the
//   App Store icon, the opening's red launch pictures (splash/ for the web app, Splash.imageset for the iPhone app), and brand/logo/*.svg.
// Favicons are ROUND (Matthew, Dec 9, 2026: "i want it to fill out the circle, no border"): Google shows every site's icon 18 px wide
// inside its own 28 px gray circle, so a square icon read as a square in a circle.
// The iPhone rounds the corners of its own icons, so those are plain opaque squares, as Apple asks.
// Run: node tools/site_icons.mjs   (needs Playwright, plus python3 + Pillow to scale)
import {chromium} from "playwright";
import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import {execFileSync} from "node:child_process"; import {fileURLToPath} from "node:url";
import {iconSvg, markSvg, wordSvg, stackSvg, RED, TILE_R} from "./logo.mjs";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const favSvg = S => iconSvg(S, {disc: true, fill: .72});
// The phone's launch picture: the dark opening's red (the app's default look), brighter at the bottom (Boss, Dec 28). index.html's --sp-launch is the same.
export const LAUNCH = ["#A51F22", "#C4292E"];
// Daniel's mileset_launch_background.png (darker at the bottom): the light opening and the profile picture.
export const DEEP = ["#A51F22", "#7A0D12"];
export const HQ_BG = "#0C0D10";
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
const IOS = "ios/App/App/Assets.xcassets/";
const iosIcons = () => JSON.parse(fs.readFileSync(path.join(root, IOS + "AppIcon.appiconset/Contents.json"), "utf8")).images
  .map(i => [IOS + "AppIcon.appiconset/" + i.filename, Math.round(parseFloat(i.size) * parseInt(i.scale))]);
const OUT = () => [
  ["apple-touch-icon.png", 180], ["icon-192.png", 192], ["icon-512.png", 512], ["icon-maskable-512.png", 512, {fill: .56}],
  ["home/icon.png", 192], ["home/mark-96.png", 96], ["store-assets/AppStoreIcon-1024.png", 1024], ...iosIcons(),
  // HQ: the same M in white on HQ's own near black, so it never looks like the app beside it on a Home Screen
  ...["hq/", "hq/next/", "hq/classic/"].flatMap(d => [["apple-touch-icon.png", 180], ["icon-192.png", 192], ["icon-512.png", 512]].map(([f, S]) => [d + f, S, {bg: HQ_BG}])),
  ["home/favicon-192.png", 192, {disc: true, fill: .72}, true], ["brand/mileset-mark-192.png", 192, {round: 192 * TILE_R}, true],
];
const FADE = "import sys\nfrom PIL import Image\na,b=[tuple(int(c[i:i+2],16) for i in (1,3,5)) for c in sys.argv[1:3]]\nfor s in sys.argv[3:]:\n f,w,h=s.split('|');w,h=int(w),int(h)\n im=Image.new('RGB',(1,h))\n for y in range(h): im.putpixel((0,y),tuple(round(p+(q-p)*y/(h-1)) for p,q in zip(a,b)))\n im.resize((w,h),0).save(f,optimize=True)";
if (process.argv[1] && process.argv[1].endsWith("site_icons.mjs")){
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "icons-")), P = f => path.join(root, f);
  const b = await chromium.launch(), p = await b.newPage({deviceScaleFactor: 1});
  const shoot = async (svg, W, H = W) => { await p.setViewportSize({width: W, height: H}); await p.setContent(`<body style="margin:0;background:transparent">${svg}`); return p.locator("svg").screenshot({omitBackground: true}); };
  // tiny sizes are drawn at their own size, so the browser hints the edges
  fs.writeFileSync(P("favicon.ico"), packIco(await [16, 32, 48].reduce(async (a, S) => [...await a, {size: S, buf: await shoot(favSvg(S), S)}], [])));
  fs.writeFileSync(P("favicon.svg"), favSvg(64).replace(/ width="64" height="64"/, "") + "\n");
  for (const f of ["favicon.ico", "favicon.svg"]) fs.copyFileSync(P(f), P("home/" + f));
  const scale = (f, S, alpha) => execFileSync("python3", ["-I", "-c", "import sys;from PIL import Image;Image.open(sys.argv[1]).convert(sys.argv[4]).resize((int(sys.argv[3]),)*2, Image.LANCZOS).save(sys.argv[2], optimize=True)", path.join(tmp, "big.png"), P(f), String(S), alpha ? "RGBA" : "RGB"]);
  for (const [f, S, opt, alpha] of OUT()){   // drawn at 4x (2x when large) and scaled down, for smooth edges at every size
    const k = S > 512 ? 2 : 4; fs.writeFileSync(path.join(tmp, "big.png"), await shoot(iconSvg(S, opt).replace(`width="${S}" height="${S}"`, `width="${S * k}" height="${S * k}"`), S * k)); scale(f, S, alpha);
  }
  // the profile picture: the M over MILESET, white on the opening's red
  await p.setViewportSize({width: 1024, height: 1024}); await p.setContent(`<body style="margin:0;width:1024px;height:1024px;display:grid;place-items:center;background:linear-gradient(${DEEP})"><div style="width:640px;line-height:0">${stackSvg("#fff")}</div>`);
  fs.writeFileSync(path.join(tmp, "big.png"), await p.screenshot()); scale("brand/mileset-profile-1024.png", 1024);
  const launch = fs.readdirSync(P("splash")).filter(f => /^launch-\d+x\d+\.png$/.test(f)).map(f => [P("splash/" + f), ...f.match(/\d+/g)].join("|"));
  const ios = JSON.parse(fs.readFileSync(P(IOS + "Splash.imageset/Contents.json"), "utf8")).images.map(i => [P(IOS + "Splash.imageset/" + i.filename), 2732, 2732].join("|"));
  execFileSync("python3", ["-I", "-c", FADE, ...LAUNCH, ...launch, ...ios]);
  fs.mkdirSync(P("brand/logo"), {recursive: true});
  for (const [n, ink] of [["red", RED], ["white", "#FFFFFF"], ["black", "#090A0D"]]) for (const [k, svg] of [["mark", markSvg], ["wordmark", wordSvg], ["stacked", stackSvg]]) fs.writeFileSync(P(`brand/logo/mileset-${k}-${n}.svg`), svg(ink) + "\n");
  fs.writeFileSync(P("brand/logo/mileset-icon.svg"), iconSvg(512, {round: 512 * TILE_R}) + "\n");
  await b.close(); fs.rmSync(tmp, {recursive: true});
  console.log("icons written");
}
