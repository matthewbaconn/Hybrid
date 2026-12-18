// Screenshots look-5.html: every page, iPhone (390) and desktop (1440), light and dark. Run: node docs/previews/calm-home/shoot-site.mjs
import {chromium} from "playwright";
import path from "node:path";
import fs from "node:fs";
import {fileURLToPath, pathToFileURL} from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url)), out = path.join(here, "shots");
fs.mkdirSync(out, {recursive: true});
const PAGES = (process.env.PAGES || "home,new,how,ambassadors,founder,app").split(",");
const VIEWS = {iphone: {viewport: {width: 390, height: 844}, deviceScaleFactor: 2, isMobile: true, hasTouch: true}, desktop: {viewport: {width: 1440, height: 900}, deviceScaleFactor: 1}};
const b = await chromium.launch({channel: "chrome"}); const problems = [];
for (const theme of ["dark", "light"]) for (const [vn, opts] of Object.entries(VIEWS)) {
  const ctx = await b.newContext({...opts, colorScheme: theme});
  await ctx.addInitScript(t => { try { localStorage.setItem("hy-theme", t); } catch (e) {} }, theme);
  for (const pn of PAGES) {
    const p = await ctx.newPage(); const errs = [];
    p.on("pageerror", e => errs.push(String(e))); p.on("console", m => { if (m.type() === "error") errs.push(m.text()); });
    await p.goto(pathToFileURL(path.join(here, "look-5.html")).href + "#/" + (pn === "home" ? "" : pn));
    await p.waitForTimeout(pn === "home" ? 4200 : 900);
    if (pn === "home") await p.evaluate(() => { const v = document.querySelector(".bgv video"); return v && new Promise(r => { if (v.readyState >= 3) r(); else v.addEventListener("canplay", () => r(), {once: true}); setTimeout(r, 5000); }); });
    await p.evaluate(() => { document.querySelectorAll("img[loading=lazy]").forEach(i => { i.loading = "eager"; }); return Promise.race([new Promise(r => setTimeout(r, 3000)), Promise.all([...document.images].map(i => i.decode().catch(() => 0)))]); });
    if (pn === "founder") { await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight)); await p.waitForTimeout(400); await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(400); await p.addStyleTag({content: ".tl::after{transform:scaleY(1)!important}.tl li:not(.q)::before{background:var(--tint)!important;box-shadow:0 0 0 2px var(--tint)!important}"}); }
    if (pn === "how") { await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight)); await p.waitForTimeout(500); await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(400); await p.addStyleTag({content: ".spine i{transform:scaleY(1)!important}.step::after{background:var(--tint)!important}.step .num{-webkit-text-stroke-color:var(--tint)!important}.js .how .shot{opacity:1!important;transform:none!important}"}); await p.waitForTimeout(300); }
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
