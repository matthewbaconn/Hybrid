// One picture for the pop-up after an app update (index.html, NEWS_UP): a part of a real screen, whole, in the middle of the page colour.
//   node tools/update-pop-pic.mjs <name> <light screenshot> <dark screenshot> <top> <bottom> [x]
// Screenshots: a 393 point wide phone at 2x (786 wide). top and bottom are in the screenshot's own pixels; x is a pixel column, clear of any
// card, whose colour at `top` fills the rest (4 if left out). Writes brand/up-<name>-light.webp and -dark.webp, 786 x 880.
// Cut between cards, never through a row. On a Mac the screenshots get Apple's own font; elsewhere a stand-in, so retake them on a Mac.
import {chromium} from "playwright"; import fs from "node:fs"; import path from "node:path";
const [name, light, dark, top, bottom, x = "4"] = process.argv.slice(2), root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
if (!/^[a-z0-9-]+$/.test(name || "") || !(+bottom > +top)){ console.error("usage: node tools/update-pop-pic.mjs <name> <light.png> <dark.png> <top> <bottom> [x]"); process.exit(1); }
const b = await chromium.launch(), p = await b.newPage();
for (const [th, f] of [["light", light], ["dark", dark]]){
  const url = await p.evaluate(async ([src, y0, y1, x]) => {
    const i = new Image(); i.src = src; await i.decode();
    if (i.width !== 786 || y1 > i.height) throw new Error("expected a 786 wide screenshot at least " + y1 + " tall, got " + i.width + " x " + i.height);
    const c = document.createElement("canvas"); c.width = 786; c.height = 880; const g = c.getContext("2d");
    g.drawImage(i, x, y0, 1, 1, 0, 0, 1, 1); const d = g.getImageData(0, 0, 1, 1).data; g.fillStyle = "rgb(" + d[0] + "," + d[1] + "," + d[2] + ")"; g.fillRect(0, 0, 786, 880);
    const h = y1 - y0, k = Math.min(1, 800 / h); g.imageSmoothingQuality = "high";
    g.drawImage(i, 0, y0, 786, h, (786 - 786 * k) / 2, (880 - h * k) / 2, 786 * k, h * k); g.fillRect(0, 0, 4, 880); g.fillRect(782, 0, 4, 880);   // the hairline down a sheet's sides
    return c.toDataURL("image/webp", .9);
  }, ["data:image/png;base64," + fs.readFileSync(f).toString("base64"), +top, +bottom, +x]);
  const out = path.join(root, "brand", "up-" + name + "-" + th + ".webp"); fs.writeFileSync(out, Buffer.from(url.split(",")[1], "base64")); console.log(out, fs.statSync(out).size);
}
await b.close();
