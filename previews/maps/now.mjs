// "Now": the app as built, with its real street tiles. Also writes the exact area each map shows, for the Apple pictures.
import fs from "node:fs"; import {open, b, srv, R1, R2, longMi} from "./base.mjs";
const OUT = process.env.OUT; fs.mkdirSync(OUT, {recursive: true}); console.log("miles", R1.mi, R2.mi, "plan", longMi);
const rects = {};
const rect = (p, sel) => p.evaluate(sel => { const el = document.querySelector(sel), m = window.__maps.filter(x => x.getContainer() === el).pop(); const b = m.getPixelBounds(), s = 256 * Math.pow(2, m.getZoom()), z = m.getSize(); return {x: b.min.x / s, y: b.min.y / s, w: z.x / s, h: z.y / s, W: z.x, H: z.y, tiles: el.querySelectorAll(".leaflet-tile-loaded").length}; }, sel);
for (const theme of ["dark", "light"]){
  const {p, ctx, go, errs} = await open({theme, dsf: 2});
  await p.waitForSelector(".a6-map .leaflet-tile-loaded", {timeout: 15000}).catch(() => 0); await p.waitForTimeout(4000);
  rects.feed = await rect(p, ".a6-map"); await p.screenshot({path: OUT + "/now-feed-" + theme + ".png"});
  await go(1); await p.waitForTimeout(4000); rects.workout = await rect(p, ".rc-map"); await p.screenshot({path: OUT + "/now-workout-" + theme + ".png"});
  await p.locator(".rc-x").first().click(); await p.waitForTimeout(5000); rects.full = await rect(p, ".rcf-m"); await p.screenshot({path: OUT + "/now-full-" + theme + ".png"});
  console.log(theme, errs, JSON.stringify(rects)); await ctx.close();
}
await b.close(); srv.close(); fs.writeFileSync(OUT + "/rects.json", JSON.stringify(rects));
