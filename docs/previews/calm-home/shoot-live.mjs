// The "We're live" state of the countdown (what visitors see from Jan 1), phone and desktop, dark and light.
import {chromium} from "playwright";
import path from "node:path";
import {fileURLToPath, pathToFileURL} from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url)), out = path.join(here, "shots");
const b = await chromium.launch({channel: "chrome"});
for (const theme of ["dark", "light"]) for (const [vn, o] of Object.entries({iphone: {viewport: {width: 390, height: 844}, deviceScaleFactor: 2, isMobile: true, hasTouch: true}, desktop: {viewport: {width: 1440, height: 900}}})) {
  const ctx = await b.newContext({...o, colorScheme: theme}); await ctx.addInitScript(t => { try { localStorage.setItem("hy-theme", t); } catch (e) {} }, theme);
  const p = await ctx.newPage(); await p.goto(pathToFileURL(path.join(here, "look-5.html")).href + "?sim=live"); await p.waitForTimeout(3800);
  await p.screenshot({path: path.join(out, `look-5-home-live-${vn}-${theme}.png`)}); await ctx.close();
}
await b.close(); console.log("live shots done");
