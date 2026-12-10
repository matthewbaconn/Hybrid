// Visual-equality check for the perf pass (Dec 10, 2026): phone screenshots (390x844, dpr 1, animations off) of the same screens from two
// folders, compared byte for byte.  ROOT_A=<folder> ROOT_B=<folder> node tests/perf_shots.mjs
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const serve = (root, port) => http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(port);
const iso = x => x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0");
const today = iso(new Date()), add = (d, n) => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + n); return iso(x); };
const dw = d => (new Date(d + "T12:00:00").getDay() + 6) % 7, monday = add(today, -dw(today));
const prof = {name: "Casey", goal: "half", raceDate: add(monday, 7 * 14 + 6), weekly: 20, longest: 8, prDist: "none", days: [0, 1, 2, 3, 4, 5, 6].filter(d => d !== dw(add(today, 1))), longDay: dw(add(today, 2)), lifts: 0, liftExp: "Some", weight: 170, start: add(monday, -14), built: add(monday, -14), pv: 2};
const me = {user: {id: "u1", name: "Casey Runner", email: "u1@t.test", terms_at: "2026-11-01T10:00:00Z"}, profile: prof, activities: [], done: [add(today, -9) + "-0"], features: {}, strava: {available: true, connected: false}, garmin: {available: true, connected: false}, push: {key: "", devices: 0}};
const roots = [process.env.ROOT_A, process.env.ROOT_B], ports = [8171, 8172], srvs = roots.map((r, i) => serve(r, ports[i]));
const b = await chromium.launch({args: ["--no-sandbox"]});
async function shots(port){
  const ctx = await b.newContext({viewport: {width: 390, height: 844}, deviceScaleFactor: 1, reducedMotion: "reduce", serviceWorkers: "block"}), p = await ctx.newPage(), out = {};
  await ctx.addInitScript(() => { try { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-ck-" + new Date().toISOString().slice(0, 10), "1"); } catch(e){} });
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => { const u = new URL(r.request().url()).pathname; return r.fulfill({json: u === "/api/me" ? me : u === "/api/founding" ? {left: 80, max: 100, members: 20} : {ok: true}}); });
  const css = "*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}";
  const fresh = async () => { await p.goto("http://localhost:" + port + "/"); await p.waitForSelector("#tabbar:not([hidden])"); await p.waitForTimeout(2500); await p.addStyleTag({content: css}); };
  const snap = async n => { await p.waitForTimeout(500); out[n] = await p.screenshot(); };
  await fresh(); await snap("today"); await p.click('#tabbar [data-tab="plan"]'); await snap("plan");
  await p.click('[data-act="goday"].now'); await snap("session");
  await fresh(); await p.click('#tabbar [data-tab="food"]'); await snap("fuel");
  await p.click('[data-act="menu"]'); await snap("settings");
  await fresh(); const l = await p.$('button[data-act="pauseopen"]'); if (l){ await l.scrollIntoViewIfNeeded(); await l.click(); await snap("sheet"); }
  await ctx.close(); return out;
}
const A = await shots(ports[0]), B = await shots(ports[1]); let bad = 0;
for (const k of Object.keys(A)){ const same = B[k] && A[k].equals(B[k]); if (!same) bad++; console.log((same ? "same " : "DIFF ") + k); }
await b.close(); srvs.forEach(s => s.close()); process.exit(bad ? 1 : 0);
