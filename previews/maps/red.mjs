// PREVIEW ONLY: the plain red route on Apple's real map (mocked member).
import fs from "node:fs"; import path from "node:path"; import {open, b, srv} from "./base.mjs";
const O = process.env.OUT; fs.mkdirSync(O, {recursive: true}); const log = [];
for (const theme of ["dark", "light"]) try {
  const {p, ctx, errs, go} = await open({site: "https://app.milesetapp.com", theme, dsf: 2}); const shot = async k => { await p.waitForTimeout(9000); await p.screenshot({path: path.join(O, theme + "-" + k + ".png")}); };
  await shot("1list"); await go(1); await shot("2standard");
  for (const k of ["satellite", "hybrid"]){ await p.locator(".rc-ly").first().click({timeout: 20000}); await p.waitForTimeout(700); await p.locator('#lpm [data-k="' + k + '"]').click({timeout: 20000}); await shot("3" + k); }
  log.push(theme, JSON.stringify(errs), "apple " + await p.evaluate(() => document.querySelectorAll(".map-mk").length)); await ctx.close(); } catch(e){ log.push(theme + " STOPPED " + String(e).slice(0, 500)); }
fs.writeFileSync(path.join(O, "red.txt"), log.join("\n")); console.log(log.join("\n")); await b.close(); srv.close(); process.exit(0);
