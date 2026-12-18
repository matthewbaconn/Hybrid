// Screenshots look-5.html: every page, iPhone (390) and desktop (1440), light and dark. Run: node docs/previews/calm-home/shoot-site.mjs
import {chromium} from "playwright";
import path from "node:path";
import fs from "node:fs";
import {fileURLToPath, pathToFileURL} from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url)), out = path.join(here, "shots");
fs.mkdirSync(out, {recursive: true});
const PAGES = ["home", "how", "ambassadors", "founder", "app"];
const VIEWS = {iphone: {viewport: {width: 390, height: 844}, deviceScaleFactor: 2, isMobile: true, hasTouch: true}, desktop: {viewport: {width: 1440, height: 900}, deviceScaleFactor: 1}};
const b = await chromium.launch(); const problems = [];
for (const theme of ["dark", "light"]) for (const [vn, opts] of Object.entries(VIEWS)) {
  const ctx = await b.newContext({...opts, colorScheme: theme});
  await ctx.addInitScript(t => { try { localStorage.setItem("hy-theme", t); } catch (e) {} }, theme);
  for (const pn of PAGES) {
    const p = await ctx.newPage(); const errs = [];
    p.on("pageerror", e => errs.push(String(e))); p.on("console", m => { if (m.type() === "error") errs.push(m.text()); });
    await p.goto(pathToFileURL(path.join(here, "look-5.html")).href + "#/" + (pn === "home" ? "" : pn));
    await p.waitForTimeout(pn === "home" ? 2600 : 900);
    await p.evaluate(() => { document.querySelectorAll("img[loading=lazy]").forEach(i => { i.loading = "eager"; }); return Promise.race([new Promise(r => setTimeout(r, 3000)), Promise.all([...document.images].map(i => i.decode().catch(() => 0)))]); });
    const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    const th = await p.evaluate(() => document.documentElement.dataset.theme);
    if (th !== theme) problems.push(`look-5 ${pn} ${vn}: theme is ${th}, wanted ${theme}`);
    if (over > 0) problems.push(`look-5 ${pn} ${vn} ${theme}: horizontal overflow ${over}px`);
    if (errs.length) problems.push(`look-5 ${pn} ${vn} ${theme}: ${errs.join(" | ")}`);
    await p.screenshot({path: path.join(out, `look-5-${pn}-${vn}-${theme}.png`), fullPage: true});
    await p.close();
  }
  await ctx.close();
}
await b.close(); console.log(problems.length ? problems.join("\n") : "no overflow, no errors, themes applied");
