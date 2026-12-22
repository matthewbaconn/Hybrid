// PREVIEW ONLY: the real web key against Apple, in this build served as app.milesetapp.com (mocked member, no live site touched).
import fs from "node:fs"; import path from "node:path"; import {open, b, srv, id} from "./base.mjs";
const O = process.env.OUT, tag = process.env.WK ? "safari" : "chrome"; fs.mkdirSync(O, {recursive: true}); const log = [];
for (const [site, theme] of [["https://app.milesetapp.com", "dark"], ["https://app.milesetapp.com", "light"], ["https://app.hybrdrunning.com", "dark"]]){
  const n = tag + "-" + (/hybrd/.test(site) ? "old-" : "") + theme; try {
  const {p, ctx, errs, go, net} = await open({site, theme, dsf: 2}); const shot = async k => { await p.waitForTimeout(4500); await p.screenshot({path: path.join(O, n + "-" + k + ".png")}); };
  await shot("1list"); await go(1); await shot("2workout");
  const st = () => p.evaluate(() => { const e = document.querySelector(".rcf-m") || document.querySelector(".rc-map"), k = e.querySelector(".map-mk"); return {plain: e.classList.contains("plain"), mk: !!k, btn: !!document.querySelector(".rc-ly") && getComputedStyle(document.querySelector(".rc-ly")).display !== "none", v: window.mapkit && mapkit.version,
    dom: k ? [...k.querySelectorAll("*")].slice(0, 60).map(x => x.tagName + "." + String(x.className && x.className.baseVal || x.className)).join(" ").slice(0, 900) : "", shadow: k ? [...k.querySelectorAll("*")].filter(x => x.shadowRoot).length : 0,
    links: k ? [...k.querySelectorAll("a")].map(a => { const q = a.getBoundingClientRect(); return a.textContent + "@" + [q.left, q.top, q.width, q.height].map(Math.round) + " hit " + (document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2) === a); }) : []}; });
  log.push(n, JSON.stringify(await st()));
  if (await p.locator(".rc .rc-ly").count()){ for (const k of ["satellite", "hybrid"]){ await p.locator(".rc .rc-ly").click({timeout: 15000}); await p.waitForTimeout(500); await p.locator('#lpm [data-k="' + k + '"]').click({timeout: 15000}); await shot("3" + k); } await p.locator(".rc .rc-ly").click(); await p.waitForTimeout(500); await p.locator('#lpm [data-k="standard"]').click(); }
  await p.waitForTimeout(500); await p.locator(".rc .rc-x").click({timeout: 15000}); await shot("4full"); const q = await p.locator(".rcf-m").boundingBox(); await p.mouse.move(200, q.y + 200); await p.mouse.down(); await p.mouse.move(120, q.y + 150, {steps: 6}); await p.mouse.up(); await shot("5dragged"); if (/mileset/.test(site)){ const pop = p.context().waitForEvent("page", {timeout: 15000}).then(x => x.url(), () => "none"); const h = await p.evaluate(() => { const c = [...document.querySelectorAll(".rcf-m .map-mk *")].map(e => [e.tagName, String(e.className), e.getBoundingClientRect()].map(x => x.toJSON ? [x.x, x.y, x.width, x.height].map(Math.round).join() : x).join(" ")); return c; }); log.push("dom " + JSON.stringify(h));
      const hit = []; for (const x of [70, 78, 84, 90, 96]){ await p.mouse.click(x, q.y + q.height - 36); hit.push(x); } log.push("legal tap opened " + await pop); await p.waitForTimeout(300); }
  log.push(JSON.stringify(await st()));
  log.push("errors " + JSON.stringify(errs), [...new Set(net)].slice(0, 25).join("\n")); await ctx.close(); } catch(e){ log.push(n + " STOPPED " + String(e).slice(0, 400)); }
  fs.writeFileSync(path.join(O, tag + ".txt"), log.join("\n")); }
await b.close(); srv.close(); process.exit(0);
