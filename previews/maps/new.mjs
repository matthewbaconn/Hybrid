// "New": the same screens with Apple Maps pictures under the app's own route drawing, plus the map button and its menu.
import fs from "node:fs"; import {open, b, srv} from "./base.mjs";
const IN = process.env.IN, OUT = process.env.OUT; fs.mkdirSync(OUT, {recursive: true}); const rects = JSON.parse(fs.readFileSync(IN + "/rects.json"));
const CSS = `.leaflet-tile-pane,.rc-tiles,.a6-tiles{filter:none!important}.leaflet-control-attribution{display:none!important}
.rcf-s{transform:translateY(-20px)}
.mlb{position:absolute;z-index:2;right:8px;top:60px;width:44px;height:44px;border:0;border-radius:50%;background:var(--a6-card);color:var(--a6-tx);display:grid;place-items:center}
.rcf .mlb{right:16px;top:12px}.mlb svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.75;stroke-linejoin:round;stroke-linecap:round}
.mlm{position:absolute;z-index:5;right:16px;top:64px;width:216px;border-radius:14px;overflow:hidden;background:color-mix(in srgb,var(--a6-card) 94%,transparent);backdrop-filter:blur(24px);box-shadow:0 8px 32px rgba(0,0,0,.28);color:var(--a6-tx)}
.mlm div{display:grid;grid-template-columns:20px 1fr;gap:10px;align-items:center;min-height:44px;padding:0 16px 0 12px;font:400 1.0625rem/1.375rem var(--f-body)}.mlm div+div{border-top:.5px solid var(--a6-sep)}.mlm svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round}`;
const LAY = '<svg viewBox="0 0 24 24"><path d="M9 4L3 6.5v13.5l6-2.5 6 2.5 6-2.5V4l-6 2.5L9 4zM9 4v13.5M15 6.5V20"/></svg>';
const put = (p, sel, name, img) => p.evaluate(async ([sel, r, src]) => { const el = document.querySelector(sel), m = window.__maps.filter(x => x.getContainer() === el).pop(), z = m.getZoom(), s = 256 * Math.pow(2, z);
  m.eachLayer(l => { if (l instanceof L.TileLayer) l.remove(); }); const c = (x, y) => m.unproject([x * s, y * s], z);
  const o = L.imageOverlay(src, [c(r.x, r.y), c(r.x + r.w, r.y + r.h)], {pane: "tilePane"}).addTo(m); await o._image.decode(); await new Promise(f => setTimeout(f, 400)); }, [sel, rects[name], "data:image/png;base64," + fs.readFileSync(IN + "/" + name + "-" + img + ".png").toString("base64")]);
const btn = (p, host) => p.evaluate(([h, i]) => { const e = document.querySelector(h), x = document.createElement("button"); x.className = "mlb"; x.innerHTML = i; e.appendChild(x); }, [host, LAY]);
const F1 = '.a6-map[data-map$="01"]', F2 = '.a6-map[data-map$="12"]';
async function run(theme){
  const {p, ctx, go} = await open({theme, dsf: 2}); await p.addStyleTag({content: CSS});
  const std = theme === "dark" ? ["standard-light", "standard-dark"] : ["standard-light"], all = [...std, "satellite-light", "hybrid-light"], sh = n => p.screenshot({path: OUT + "/" + n + "-" + theme + ".png"});
  const wipe = sel => p.evaluate(s => { const el = document.querySelector(s); window.__maps.filter(x => x.getContainer() === el).pop().eachLayer(l => { if (l instanceof L.ImageOverlay) l.remove(); }); }, sel);
  for (const s of std){ await put(p, F1, "feed", s); await put(p, F2, "feed2", s); await sh("feed-" + s); await wipe(F1); await wipe(F2); }
  await go(1); await btn(p, ".rc-m"); for (const s of all){ await put(p, ".rc-map", "workout", s); await sh("workout-" + s); await wipe(".rc-map"); }
  await p.locator(".rc-x").first().click(); await p.waitForTimeout(900); await btn(p, ".rcf"); for (const s of all){ await put(p, ".rcf-m", "full", s); await sh("full-" + s); if (s !== all[all.length - 1]) await wipe(".rcf-m"); }
  await wipe(".rcf-m"); await put(p, ".rcf-m", "full", "standard-light"); await p.evaluate(() => { const m = document.createElement("div"); m.className = "mlm"; const ck = '<svg viewBox="0 0 24 24"><path d="M5 13l4.5 4.5L19 7"/></svg>'; m.innerHTML = "<div>" + ck + "Standard</div><div><i></i>Satellite</div><div><i></i>Hybrid</div>"; document.querySelector(".rcf").appendChild(m); }); await sh("menu-standard-light");
  await ctx.close();
}
await Promise.all(["dark", "light"].map(run)); await b.close(); srv.close();
