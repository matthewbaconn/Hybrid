// Two copies of the app with a made-up member, for the simulator. OLD=<folder> NEW=<folder> node serve.mjs
// :8001 is an icon added from the old app, :8002 one added from the new app. /__set?... changes what the open page shows; /__swap makes :8001 serve the new code.
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const src = fs.readFileSync(path.join(process.env.NEW, "tests/coach_bar_clear.mjs"), "utf8"), cut = (a, b) => src.slice(src.indexOf(a), src.indexOf(b));
const {ME, NOW} = new Function("const add=(d,n)=>{const x=new Date(d+'T12:00:00Z');x.setUTCDate(x.getUTCDate()+n);return x.toISOString().slice(0,10)};" + cut("const NOW", "const add") + cut("const USER", "let bad") + "; return {ME,NOW};")();
ME.features = {ask: true, friends: true}; ME.activities.forEach(a => { a.mi = a.distance_mi; a.minutes = a.moving_sec / 60; a.type = a.type === "Run" ? "run" : "lift"; });
const T = {".html": "text/html", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".jpg": "image/jpeg", ".json": "application/json", ".webmanifest": "application/manifest+json"};
let st = {theme: "dark", tab: "today", y: 0, n: 1, out: 0}, swapped = false;
function mock(ME, NOW){
  const S = Date.parse(NOW) - Date.now(), D = Date; window.Date = class extends D { constructor(...a){ a.length ? super(...a) : super(D.now() + S); } static now(){ return D.now() + S; } };
  let st = {theme: window.__th || "dark", tab: window.__tab || "today", y: window.__y || 0, n: 1}; try { const x = new XMLHttpRequest(); x.open("GET", "/__state", false); x.send(); st = JSON.parse(x.responseText); } catch(e){}
  const L = localStorage; for (const [k, v] of [["hy-new", "9999"], ["hy-nask", String(Date.now())], ["hy-nonew", "1"], ["hy-ftour", "1"], ["hy-theme", st.theme]]) L.setItem(k, v);
  st.out ? L.removeItem("hp-token") : L.setItem("hp-token", "test");
  const f = window.fetch.bind(window); window.fetch = (u, o) => { const x = new URL(u && u.url || u, location.href); if (x.origin === location.origin) return f(u, o);
    return Promise.resolve(new Response(JSON.stringify(x.pathname === "/api/me" ? ME : x.pathname === "/api/community" ? {on: true, name: "Alex Runner", handle: "alex", focus: "run", friends: 0, requests: 0, photo: null} : {ok: true, items: [], list: [], shared: [], trains: [], posts: []}), {headers: {"content-type": "application/json"}})); };
  try { navigator.serviceWorker.register = () => Promise.reject(new Error("off")); } catch(e){}
  const shut = () => document.querySelectorAll(".back:not(.out)").forEach(b => { const x = b.querySelector('[data-act="close"],[aria-label="Close"],.x'); (x || b).click(); });
  const show = () => { shut(); if (st.scr){ const x = document.createElement("button"); x.dataset.act = "go"; x.dataset.scr = st.scr; document.body.append(x); x.click(); x.remove(); } else { const t = document.querySelector('#tabbar [data-tab="' + st.tab + '"]'); t && t.click(); } setTimeout(() => { shut(); scrollTo(0, +st.y); rep(); }, 900); };
  const rep = () => { const i = document.createElement("i"); i.style.cssText = "position:fixed;height:env(safe-area-inset-top,0px)"; document.body.append(i); const h = document.querySelector("#app .ibar");
    f("/__log?" + encodeURIComponent(JSON.stringify({port: location.port, alone: navigator.standalone, inset: i.offsetHeight, inner: innerHeight, w: innerWidth, y: scrollY, sh: document.documentElement.scrollHeight, bar: h && h.getBoundingClientRect().toJSON(), ua: navigator.userAgent.match(/Version\/\S+/)}))); i.remove(); };
  addEventListener("load", () => { setTimeout(show, 3500); setInterval(() => f("/__state").then(r => r.json()).then(s => { if (s.n === st.n) return; if (s.theme !== st.theme || s.out !== st.out) return location.reload(); st = s; show(); }).catch(() => {}), 700); });
}
// INJECT=<index.html> Y=<scroll> TH=<dark|light> TAB=<tab>: write the made-up member into the iPhone app's own page instead (native.sh)
if (process.env.INJECT){ const f = process.env.INJECT; fs.writeFileSync(f, fs.readFileSync(f, "utf8").replace("<head>", "<head><script>window.__y=" + (+process.env.Y || 0) + ";window.__th=" + JSON.stringify(process.env.TH || "dark") + ";window.__tab=" + JSON.stringify(process.env.TAB || "today") + ";(" + mock + ")(" + JSON.stringify(ME) + "," + JSON.stringify(NOW) + ")</script>")); process.exit(); }
const go = (port, name) => http.createServer((q, r) => { const u = new URL(q.url, "http://x"), p = decodeURIComponent(u.pathname);
  if (p === "/__state"){ r.setHeader("cache-control", "no-store"); return r.end(JSON.stringify(st)); }
  if (p === "/__set"){ st = {theme: st.theme, tab: "today", y: 0, out: 0, ...Object.fromEntries(u.searchParams), n: st.n + 1}; return r.end("ok"); }
  if (p === "/__swap"){ swapped = true; return r.end("ok"); }
  if (p === "/__log"){ console.log("PAGE " + decodeURIComponent(u.search.slice(1))); return r.end(); }
  const root = port === 8001 && !swapped ? process.env.OLD : process.env.NEW;
  fs.readFile(path.join(root, p.endsWith("/") ? p + "index.html" : p), (e, b) => { if (e){ r.writeHead(404); return r.end(); }
    if (p.endsWith("/") || p.endsWith(".html")) b = String(b).replace("<head>", "<head><script>(" + mock + ")(" + JSON.stringify(ME) + "," + JSON.stringify(NOW) + ")</script>").replace('app-title" content="Mileset"', 'app-title" content="' + name + '"');
    if (p.endsWith(".webmanifest")) b = String(b).replaceAll('"Mileset"', '"' + name + '"');
    r.writeHead(200, {"content-type": T[path.extname(p)] || (p.endsWith("/") ? "text/html" : "application/octet-stream"), "cache-control": "no-store"}); r.end(b); }); }).listen(port, "127.0.0.1");
go(8001, "EdgeOld"); go(8002, "EdgeNew");
