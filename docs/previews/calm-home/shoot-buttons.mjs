// Screenshots the four button ideas (desktop and iPhone, dark and light) plus C with its popover open.
import {chromium} from "playwright";
import path from "node:path";
import {fileURLToPath, pathToFileURL} from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url)), out = path.join(here, "shots");
const b = await chromium.launch({channel: "chrome"}); const problems = [];
for (const theme of ["dark", "light"]) {
  for (const [vn, opts] of Object.entries({desktop: {viewport: {width: 1440, height: 900}}, iphone: {viewport: {width: 390, height: 844}, deviceScaleFactor: 2, isMobile: true, hasTouch: true}})) {
    const ctx = await b.newContext({...opts, colorScheme: theme});
    await ctx.addInitScript(t => { try { localStorage.setItem("hy-theme", t); } catch (e) {} }, theme);
    const p = await ctx.newPage(); const errs = []; p.on("pageerror", e => errs.push(String(e)));
    await p.goto(pathToFileURL(path.join(here, "look-5-buttons.html")).href); await p.waitForTimeout(900);
    const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (over > 0) problems.push(`buttons ${vn} ${theme}: overflow ${over}px`);
    if (errs.length) problems.push(errs.join(" | "));
    await p.screenshot({path: path.join(out, `look-5-buttons-${vn}-${theme}.png`), fullPage: true});
    if (vn === "desktop") { await p.click("#cbtn"); await p.waitForTimeout(500); await p.screenshot({path: path.join(out, `look-5-buttons-C-popover-${theme}.png`), fullPage: true}); }
    await ctx.close();
  }
}
await b.close(); console.log(problems.length ? problems.join("\n") : "buttons: no overflow, no errors");
