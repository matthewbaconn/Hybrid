// The Google button on the dark sign-up and log-in pages has no white box behind it. Google draws the button in a frame whose page is light; inside a
// dark page the browser paints such a frame solid white (10 px wider than the button on each side) unless the frame's own color-scheme is light too.
// Run: node tests/google_button_box.mjs   (serves this folder itself; APP=/index.html checks another copy; SHOTS=<dir> saves pictures; no live data)
import { chromium } from "playwright"; import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), ".."), APP = process.env.APP || (fs.existsSync(path.join(root, "jan1/index.html")) ? "/jan1/index.html" : "/index.html");
const types = {".html": "text/html", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2"};
const FRAME = '<!doctype html><body style="margin:0"><div style="margin:2px 10px;height:38px;border:1px solid #dadce0;border-radius:4px;background:#fff;font:14px/38px Arial;text-align:center">Google</div>';
const srv = http.createServer((q, r) => {
  const p = q.url.split("?")[0]; if (p === "/frame"){ r.writeHead(200, {"content-type": "text/html"}); return r.end(FRAME); }
  fs.readFile(path.join(root, p), (e, b) => { r.writeHead(e ? 404 : 200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(e ? "" : b); });
});
await new Promise(ok => srv.listen(0, ok)); const at = "http://localhost:" + srv.address().port;
const GSI = `window.google = {accounts: {id: {initialize(){}, renderButton(el, o){ const f = document.createElement("iframe"); f.src = "${at}/frame";
  f.style.cssText = "border:0;display:block;height:44px;margin:-2px -10px;width:" + (o.width + 20) + "px"; el.appendChild(f); }}}};`;
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const b = await chromium.launch();
for (const [name, tap] of [["sign-up", "authsignup"], ["log-in", "authlogin"]]){
  const c = await b.newContext({viewport: {width: 393, height: 852}, deviceScaleFactor: 1, isMobile: true, hasTouch: true, colorScheme: "dark", userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148"}), p = await c.newPage();
  await p.route(u => !u.href.startsWith(at), r => { const u = new URL(r.request().url());
    if (u.pathname === "/gsi/client") return r.fulfill({contentType: "text/javascript", body: GSI});
    if (u.pathname === "/api/auth/google/config") return r.fulfill({json: {client_id: "test.apps.googleusercontent.com"}, headers: {"access-control-allow-origin": "*"}});
    return u.pathname.startsWith("/api/") ? r.fulfill({json: {ok: true}, headers: {"access-control-allow-origin": "*"}}) : r.abort(); });
  await p.goto(at + APP + "?src=meta_launch_ad&go=plan");
  await p.waitForSelector(".view"); await p.waitForTimeout(2500); await p.evaluate(a => { const x = document.createElement("button"); x.dataset.act = a; document.querySelector(".view").appendChild(x); x.click(); }, tap);
  const f = p.locator("#gbtn iframe"); await f.waitFor(); await p.waitForTimeout(600);
  const k = await f.boundingBox(), png = (await p.screenshot({clip: {x: k.x, y: k.y, width: k.width, height: k.height}})).toString("base64");
  if (process.env.SHOTS) await p.screenshot({path: path.join(process.env.SHOTS, name.replace(/\W+/g, "-") + ".png")});
  const [edge, mid] = await p.evaluate(async d => { const i = new Image(); i.src = "data:image/png;base64," + d; await i.decode(); const x = document.createElement("canvas"); x.width = i.width; x.height = i.height;
    const g = x.getContext("2d"); g.drawImage(i, 0, 0); const at = (a, b) => [...g.getImageData(a, b, 1, 1).data].slice(0, 3); return [at(3, 22), at(30, 22)]; }, png);
  t(Math.max(...edge) < 60, name + ": the page shows beside the button, no white box (rgb " + edge + ")"); t(Math.min(...mid) > 240, name + ": the button itself is still white (rgb " + mid + ")");
  await c.close();
}
await b.close(); srv.close(); console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
