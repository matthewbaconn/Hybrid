// PREVIEW ONLY: puts a made-up member and a self-driving tour into www/index.html, for the simulator.
import fs from "node:fs"; const M = JSON.parse(fs.readFileSync("previews/maps/mock.json", "utf8"));
const drive = `(() => { const M = ${JSON.stringify(M).replace(/</g, "\\u003c")}, D0 = Date, off = new D0(M.NOW).getTime() - D0.now();
  window.Date = class extends D0 { constructor(...a){ if (a.length) super(...a); else super(D0.now() + off); } static now(){ return D0.now() + off; } };
  const ls = localStorage, light = ls.getItem("zz-light") === "1", say = s => console.log("ZZ " + s); addEventListener("error", e => say("ERROR " + e.message + " " + e.lineno)); addEventListener("unhandledrejection", e => say("REJECT " + String(e.reason).slice(0, 160)));
  const acts = M.ACTS.concat(Array.from({length: 14}, (_, i) => ({...M.ACTS[i % 2], id: String(500 + i).padStart(20, "0"), name: "Run " + (i + 3), date: "2026-11-" + String(28 - i).padStart(2, "0"), start_local: "2026-11-" + String(28 - i).padStart(2, "0") + "T07:10", trk: 0})));
  Object.entries({"hp-token": "test", "hy-new": "9999", "hy-nask": String(Date.now()), "hy-nonew": "1", "hy-theme": light ? "light" : "dark", "hy-actpop": JSON.stringify(acts.map(a => a.id))}).forEach(([k, v]) => ls.setItem(k, v)); if (!light) ls.removeItem("hy-map");
  window.fetch = (u, o) => { u = String(u && u.url || u); const m = u.match(/\\/api\\/activity\\/(\\d+)\\/track/), j = m ? {track: M.TRK[m[1]] || null} : /\\/api\\/me(\\?|$)/.test(u) ? {...M.me, activities: acts} : {ok: true}; return Promise.resolve(new Response(JSON.stringify(j), {status: 200, headers: {"content-type": "application/json"}})); };
  const w = ms => new Promise(r => setTimeout(r, ms)), $ = q => document.querySelector(q), shot = async n => { await w(2500); say("SHOT " + (light ? "light-" : "dark-") + n); await w(2500); };
  const tap = q => { const e = $(q); say("tap " + q + " " + !!e); if (e) e.click(); };
  addEventListener("load", async () => { try { await w(4000); const P = window.Capacitor.Plugins.MilesetMap; say("plugin " + !!P);
    tap('.tabbar [data-tab="activities"]'); await shot("1list");
    say("pics " + document.querySelectorAll(".a6-map img.map-pic").length + " tiles " + document.querySelectorAll(".leaflet-tile").length);
    for (const type of ["standard", "satellite", "hybrid"]){ const t = performance.now(); try { const j = await P.snapshot({x: .2860, y: .3825 + Math.random() / 1e4, w: .00012, h: .0001, width: 361, height: 300, scale: 3, type}); say("snapshot " + type + " " + Math.round(performance.now() - t) + "ms " + Math.round(j.image.length / 1024) + "KB"); } catch(e){ say("snapshot " + type + " FAILED " + (e.message || e)); } }
    { let last = performance.now(), gaps = [], y = 0; await new Promise(done => { const f = n => { gaps.push(n - last); last = n; y += 14; scrollTo(0, y); if (y < 4200) requestAnimationFrame(f); else done(); }; requestAnimationFrame(f); }); gaps.sort((a, b) => a - b); say("scroll frames " + gaps.length + " median " + gaps[gaps.length >> 1].toFixed(1) + " p95 " + gaps[Math.floor(gaps.length * .95)].toFixed(1) + " worst " + gaps[gaps.length - 1].toFixed(1)); }
    await shot("2scrolled"); scrollTo(0, 0); await w(400); const c = $('.a6[data-id="' + M.ACTS[0].id + '"]'); (c.querySelector('[data-act="act"],[data-act="actsel"],[data-act="actopen"]') || c).click(); await shot("3workout");
    tap(".rc .rc-ly"); await shot("4menu"); tap('#lpm [data-k="satellite"]'); await shot("5satellite"); tap(".rc .rc-ly"); await w(500); tap('#lpm [data-k="hybrid"]'); await shot("6hybrid");
    tap(".rc .rc-x"); await shot("7full-hybrid"); tap(".rcf .rc-ly"); await w(500); tap('#lpm [data-k="standard"]'); await shot("8full"); 
    say("full pics " + document.querySelectorAll(".rcf-m img.map-pic").length + " layer " + ls.getItem("hy-map"));
    if (!light){ ls.setItem("zz-light", "1"); ls.setItem("hy-map", "standard"); location.reload(); } else say("END"); } catch(e){ say("STOPPED " + e.stack); say("END"); } }); })();`;
const f = "www/index.html", h = fs.readFileSync(f, "utf8"); fs.writeFileSync(f, h.replace("<head>", () => "<head><script>" + drive + "</scr" + "ipt>"));
