// Screenshots every look and page at iPhone width (390) and desktop (1440). Run: node docs/previews/calm-home/shoot.mjs
import {chromium} from "playwright";
import path from "node:path";
import fs from "node:fs";
import {fileURLToPath, pathToFileURL} from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url)), out = path.join(here, "shots");
fs.mkdirSync(out, {recursive: true});
const PAGES = [["home", ""], ["how", "how"], ["ambassadors", "ambassadors"], ["app", "app"]];
const VIEWS = {iphone: {viewport: {width: 390, height: 844}, deviceScaleFactor: 2, isMobile: true, hasTouch: true}, desktop: {viewport: {width: 1440, height: 900}, deviceScaleFactor: 1}};
const b = await chromium.launch(); const problems = [];
for (const [vn, opts] of Object.entries(VIEWS)) {
  const ctx = await b.newContext(opts);
  for (const n of (process.env.LOOKS || "1,2,3,4").split(",")) for (const [pn, hash] of PAGES) {
    const p = await ctx.newPage(); const errs = [];
    p.on("pageerror", e => errs.push(String(e))); p.on("console", m => { if (m.type() === "error") errs.push(m.text()); });
    await p.goto(pathToFileURL(path.join(here, `look-${n}.html`)).href + (hash ? "#/" + hash : ""));
    await p.waitForTimeout(900); await p.evaluate(() => { document.querySelectorAll("img[loading=lazy]").forEach(i => { i.loading = "eager"; }); return Promise.race([new Promise(r => setTimeout(r, 4000)), Promise.all([...document.images].map(i => i.decode().catch(() => 0)))]); });
    const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (over > 0) problems.push(`look-${n} ${pn} ${vn}: horizontal overflow ${over}px`);
    if (errs.length) problems.push(`look-${n} ${pn} ${vn}: ${errs.join(" | ")}`);
    await p.screenshot({path: path.join(out, `look-${n}-${pn}-${vn}.png`), fullPage: true});
    await p.close();
  }
  await ctx.close();
}
await b.close(); console.log(problems.length ? problems.join("\n") : "no overflow, no errors"); 
