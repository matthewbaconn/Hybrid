// No app without an account (Dec 15, 2026; Matthew's brother tested the web app and reached the bottom tabs and the menu without
// logging in, through "See a sample plan"). A signed-out visitor sees only the plan builder, sign-up and log-in: no sample link,
// no tab bar, no More menu, even if something tries to open the sample. A real browser is simulated (navigator.webdriver false),
// because test browsers keep the sample so other tests can reach the tabs. API mocked; no real account is made.
//   node tests/no_app_signed_out.mjs
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = process.env.ROOT || path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const PORT = 8237;
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(PORT);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const b = await chromium.launch(process.env.CHROME ? {executablePath: process.env.CHROME} : {});
async function open(fr){
  const ctx = await b.newContext({viewport: {width: 390, height: 844}}), p = await ctx.newPage();
  await p.addInitScript(() => { try { Object.defineProperty(Navigator.prototype, "webdriver", {get: () => false, configurable: true}); } catch(e){} });
  p.on("pageerror", e => { console.log("FAIL page error: " + e.message); bad++; });
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo|connect\.facebook/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev|\/api\//, r => { const u = new URL(r.request().url()); if (u.pathname === "/api/founding") return r.fulfill({json: {left: 40}}); return r.fulfill({json: {}}); });
  await p.goto("http://localhost:" + PORT + "/index.html?fr=" + fr); await p.waitForSelector(".setup");
  return {ctx, p};
}
const tabsShown = p => p.evaluate(() => { const n = document.getElementById("tabbar"); return !!n && !n.hidden; });
try {
  for (const fr of ["current", "week"]){
    const {ctx, p} = await open(fr);
    t(await p.evaluate(() => navigator.webdriver) === false, fr + ": runs as a real browser");
    t(await p.locator('[data-act="sample"]').count() === 0, fr + ": welcome has no sample link");
    t(await p.locator('.setup [data-act="authlogin"]').count() >= 1, fr + ": the first screen still has Log in");
    t(!(await tabsShown(p)) && await p.locator(".ibar-more").count() === 0, fr + ": no tab bar and no More menu");
    // something still asking for the sample (an old page, a stray button) gets nothing
    await p.evaluate(() => { const x = document.createElement("button"); x.dataset.act = "sample"; x.id = "fake-sample"; document.querySelector("#app").appendChild(x); x.click(); });
    await p.waitForTimeout(600);
    t(!(await tabsShown(p)) && await p.locator(".setup").count() === 1, fr + ": a sample request is ignored; the builder stays");
    // the builder still works, with no tabs on the way
    if (fr === "current"){ await p.click('.welcome [data-act="intent"][data-v="run"]'); await p.click('.welcome [data-act="d1"]'); await p.waitForTimeout(400);
      t(!(await tabsShown(p)) && await p.locator('.d1').count() === 1, fr + ": the next builder screen opens, still no tabs"); }
    await ctx.close();
  }
} finally { await b.close(); srv.close(); }
console.log(bad ? bad + " problem(s)" : "no app without an account: all checks pass");
process.exit(bad ? 1 : 0);
