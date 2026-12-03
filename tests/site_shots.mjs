// Before/after pictures of milesetapp.com (home/) on a phone and a desktop, for the preview Matthew asked for with every
// change (Dec 1, 2026). Serves one checkout's home/ folder on this machine; the API is mocked (82 spots left, an
// application is accepted) so no live data shows and nothing is sent.   ROOT=<checkout>/home OUT=<folder> node site_shots.mjs
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(process.env.ROOT || "home"), out = path.resolve(process.env.OUT || "shots"), after = !!process.env.AFTER, WK = process.env.WK || "", SHORT = !!process.env.SHORT; fs.mkdirSync(out, {recursive: true});
const types = {".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".png": "image/png", ".webp": "image/webp", ".jpg": "image/jpeg", ".woff2": "font/woff2", ".svg": "image/svg+xml", ".json": "application/json"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html"; let f = path.join(root, p);
  if (!fs.existsSync(f) && fs.existsSync(f + ".html")) f += ".html"; if (!fs.existsSync(f)){ r.writeHead(404); return r.end(); }
  r.writeHead(200, {"content-type": types[path.extname(f)] || "application/octet-stream"});
  if (WK && f.endsWith("index.html")) return r.end(fs.readFileSync(f, "utf8").replace(/data-style="[a-z]+"/, 'data-style="' + WK + '"'));
  fs.createReadStream(f).pipe(r); }).listen(8093);
const b = await chromium.launch(); let bad = 0, posted = 0;
const wait = ms => new Promise(r => setTimeout(r, ms));
for (const [name, vp, mob] of [["phone", {width: 390, height: 844}, true], ["desktop", {width: 1440, height: 900}, false]]){
  const ctx = await b.newContext({viewport: vp, deviceScaleFactor: mob ? 2 : 1, isMobile: mob, hasTouch: mob}), p = await ctx.newPage();
  p.on("pageerror", e => { console.log(name + " page error: " + e.message); bad++; });
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => { if (/\/api\/apply/.test(r.request().url())){ posted++; return r.fulfill({json: {ok: true}, headers: {"Access-Control-Allow-Origin": "*"}}); } return r.fulfill({json: {left: 82}, headers: {"Access-Control-Allow-Origin": "*"}}); });
  await p.goto("http://localhost:8093/", {waitUntil: "load"}); await p.addStyleTag({content: "html{scroll-behavior:auto!important}"}); await wait(1600);
  await p.screenshot({path: path.join(out, name + "-1-top.png")});
  console.log(name + " sideways overflow: " + await p.evaluate(() => document.documentElement.scrollWidth - innerWidth) + "px");
  if (after){
    await p.click('#pick [data-g="hyrox"]'); await wait(1200);
    if (mob) await p.evaluate(() => document.querySelector(".week").scrollIntoView({block: "start"})), await wait(500);
    await p.screenshot({path: path.join(out, name + "-2-hyrox-week.png")});
    console.log(name + " hero button after HYROX: " + await p.getAttribute("#herogo", "href"));
    await p.evaluate(() => scrollTo(0, 0));
  }
  // How it works, reading the Fuel part
  await p.evaluate(() => { const e = document.getElementById("nutrition") || document.querySelector("#how"); e.scrollIntoView({block: "center"}); }); await wait(1400);
  await p.screenshot({path: path.join(out, name + "-3-how.png")});
  if (SHORT){ await ctx.close(); continue; }
  await p.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 500){ scrollTo(0, y); await new Promise(r => setTimeout(r, 100)); } scrollTo(0, 0); });
  await wait(800);
  await p.screenshot({path: path.join(out, name + "-9-full.png"), fullPage: true});
  if (after){
    await p.evaluate(() => document.getElementById("ambassadors").scrollIntoView({block: "start"})); await wait(1200);
    await p.screenshot({path: path.join(out, name + "-4-ambassadors.png")});
    await p.click("#applybtn"); await p.waitForSelector("dialog.apd[open]", {timeout: 8000}); await wait(500);
    await p.screenshot({path: path.join(out, name + "-5-form.png")});
    await p.fill("dialog input[name=name]", "Casey Runner"); await p.fill("dialog input[name=email]", "casey@example.com"); await p.fill("dialog input[name=instagram]", "@caseyruns");
    await p.selectOption("dialog select[name=sport]", "hybrid"); await p.fill("dialog textarea[name=about]", "Training for a spring half while lifting 3 days a week. I post my runs most days.");
    await wait(3200); await p.screenshot({path: path.join(out, name + "-6-form-filled.png")});
    await p.click("dialog [type=submit]"); await p.waitForSelector("dialog .ap-done:not([hidden])", {timeout: 8000}); await wait(400);
    await p.screenshot({path: path.join(out, name + "-7-form-sent.png")});
    await p.goto("http://localhost:8093/ambassadors", {waitUntil: "load"}); await p.addStyleTag({content: "html{scroll-behavior:auto!important}"}); await wait(1500);
    await p.evaluate(() => document.getElementById("apply").scrollIntoView({block: "start"})); await wait(400);
    await p.screenshot({path: path.join(out, name + "-8-ambassadors-page.png")});
  }
  await ctx.close();
}
console.log("applications posted to the mock: " + posted);
await b.close(); srv.close(); process.exit(bad ? 1 : 0);
