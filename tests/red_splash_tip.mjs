// iPhone red launch flash note (Dec 7, 2026; Matthew: "people who had the old intro animation are still seeing red when opening the app").
// Mocks the API in the browser (no live data): the one-time note in More shows only in the iPhone Home Screen app, only for accounts
// made before LOGO_FROM (the day the new logo reaches members, Dec 28), and "Got it" hides it for good. Never in Safari, on Android or for newer accounts.
// Run: node tests/red_splash_tip.mjs  (serves this folder itself)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const PORT = 8131;
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(PORT);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36";
const day = n => { const d = new Date(Date.now() + n * 864e5); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const mon = (() => { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7) - 14); return day(Math.round((d - Date.now()) / 864e5)); })();
const profile = {name: "T", goal: "half", start: mon, raceDate: day(70), goalSec: 6240, weekly: 20, longest: 8, prDist: "10k", prSec: 2910, weight: 178, goalWeight: 172, lifts: 3, liftExp: "Some", days: [0, 1, 2, 3, 4, 5, 6], longDay: 6};
const b = await chromium.launch();
async function open({ua, standalone, created, keep, host}){
  const ctx = await b.newContext({viewport: {width: 390, height: 844}, userAgent: ua, storageState: keep}), p = await ctx.newPage();
  await p.route(/fonts\.googleapis|fonts\.gstatic/, r => r.abort());
  if (host) await p.route(u => new URL(u).hostname === host, async r => { const u = new URL(r.request().url()), res = await fetch("http://localhost:" + PORT + u.pathname);
    return r.fulfill({status: res.status, body: Buffer.from(await res.arrayBuffer()), contentType: res.headers.get("content-type") || "text/html"}); });
  await p.route(/hybrid-api\.hybridapp\.workers\.dev|api\.milesetapp\.com/, r => {
    const u = new URL(r.request().url());
    if (u.pathname === "/api/me") return r.fulfill({json: {user: {id: "u1", name: "Tess", email: "t@t.test", created, terms_at: "2026-11-01T00:00:00Z"}, profile, activities: [], features: {}}});
    return r.fulfill({json: {}});
  });
  await ctx.addInitScript(s => { try { if (!localStorage.getItem("hp-token")) { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-nask", String(Date.now())); } } catch(e){}
    if (s) Object.defineProperty(navigator, "standalone", {get: () => true}); }, standalone);
  await p.goto(host ? "http://" + host + "/index.html" : "http://localhost:" + PORT + "/index.html");
  await p.waitForSelector('[data-act="profile"]:visible', {timeout: 10000});
  await p.click('[data-act="profile"]:visible'); await p.click('.pfs [data-act="menu"]'); await p.waitForTimeout(400);
  return {ctx, p, has: async () => (await p.$$('[data-act="redtipok"]')).length > 0};
}
const FROM = fs.readFileSync(path.join(root, "index.html"), "utf8").match(/const LOGO_FROM = "([\d-]+)"/)[1];   // the day Build 13 reaches members
let s = await open({ua: IPHONE, standalone: true, created: "2026-11-20 14:00:00"});
t(await s.has(), "iPhone Home Screen app, account from before the new logo: the note shows in Settings");
{ const x = await s.p.textContent("body"); t(x.includes("Mileset has a new logo") && x.includes("delete the Mileset icon"), "it says why, and how to fix it"); }
await s.p.click('[data-act="redtipok"]'); await s.p.waitForTimeout(300);
t(!(await s.has()), "Got it hides it");
const keep = await s.ctx.storageState(); await s.ctx.close();
s = await open({ua: IPHONE, standalone: true, created: "2026-11-20 14:00:00", keep});
t(!(await s.has()), "and it stays hidden the next time the app opens"); await s.ctx.close();
s = await open({ua: IPHONE, standalone: false, created: "2026-11-20 14:00:00"});
t(!(await s.has()), "never in Safari (not the Home Screen app)"); await s.ctx.close();
s = await open({ua: ANDROID, standalone: true, created: "2026-11-20 14:00:00"});
t(!(await s.has()), "never on Android at the new address (its launch screen updates itself)"); await s.ctx.close();
s = await open({ua: IPHONE, standalone: true, created: FROM + " 09:00:00"});
t(!(await s.has()), "never for accounts made on or after the day the new logo reaches members (their icon is already the new one)"); await s.ctx.close();
// The old name (Matthew: "when it asked to allow location can you make sure it says mileset and not hybrid"): an icon still on the old address
const OLD = "app.hybrdrunning.com";
s = await open({ua: ANDROID, standalone: true, created: "2026-12-06 09:00:00", host: OLD});
t(await s.has(), "Home Screen app still on the old address, any phone, any account: the note shows");
const txt = await s.p.textContent("body");
t(txt.includes("Get the new Mileset icon") && txt.includes("app.milesetapp.com in Chrome"), "Android: it says to add the icon again from Chrome at app.milesetapp.com"); await s.ctx.close();
s = await open({ua: IPHONE, standalone: true, created: "2026-12-06 09:00:00", host: OLD});
t((await s.p.textContent("body")).includes("app.milesetapp.com in Safari"), "iPhone on the old address: from Safari"); await s.ctx.close();
await b.close(); srv.close();
console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
