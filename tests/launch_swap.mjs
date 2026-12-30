// What the website says from launch day on (home/launch.js). Before Jan 1, 2027 no page even downloads it. The App Store swap (wording
// approved Dec 10, 2026) starts Jan 1 and needs its switch and a real address. The Founding 100 leaves every page at the same moment, not before.   node tests/launch_swap.mjs
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..", "home"), FILE = fs.readFileSync(path.join(root, "launch.js"), "utf8"), SRC = FILE.replace("var ON = true;", "var ON = false;").replace(/var APP_STORE = "[^"]*";/, 'var APP_STORE = "";');   // these checks start with the switch off, whatever the file has
const T = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".woff2": "font/woff2"};
let serve = SRC;
const srv = http.createServer((q, r) => { let p = q.url.split("?")[0]; if (p === "/") p = "/index.html"; else if (!path.extname(p)) p += ".html";
  if (p === "/launch.js"){ r.writeHead(200, {"content-type": "text/javascript"}); r.end(serve); return; }
  fs.readFile(path.join(root, p), (e, b) => { r.writeHead(e ? 404 : 200, {"content-type": T[path.extname(p)] || "application/octet-stream"}); r.end(e ? "" : b); }); }).listen(8164);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
t(/var ON = false;/.test(SRC) && /var APP_STORE = "";/.test(SRC), "the switch and the address are where these checks set them (tests/app_store_link.mjs checks the real ones)");
const b = await chromium.launch(), DEC31 = Date.parse("2027-01-01T04:58:00Z"), JAN1 = Date.parse("2027-01-01T05:00:30Z"), DEC = Date.parse("2026-12-22T12:00:00Z"), URL1 = "https://apps.apple.com/us/app/mileset/id1234567890";
async function open(url, at, host = "localhost", width = 393){ const ctx = await b.newContext({viewport: {width, height: 852}, reducedMotion: "reduce"}), p = await ctx.newPage(); p.reqs = []; p.errs = [];
  p.on("request", r => p.reqs.push(r.url())); p.on("pageerror", e => p.errs.push(e.message)); await p.route(/workers\.dev/, r => r.fulfill({json: {left: 36, members: 64}}));
  await p.clock.install({time: at}); await p.goto("http://" + host + ":8164" + url); await p.waitForTimeout(150); return p; }
const on = p => p.evaluate(() => document.documentElement.hasAttribute("data-launched")), tx = (p, s) => p.$eval(s, e => e.textContent.replace(/\s+/g, " ").trim());
const app = p => p.$$eval('script[type="application/ld+json"]', s => s.flatMap(x => { const j = JSON.parse(x.textContent); return j["@graph"] || [j]; }).find(n => n["@type"] === "SoftwareApplication"));
const armed = SRC.replace("var ON = false;", "var ON = true;"), full = armed.replace('var APP_STORE = "";', 'var APP_STORE = "' + URL1 + '";');
try {
  for (const u of ["/", "/get-the-app"]){
    let p = await open(u, DEC); t(!await on(p) && !p.reqs.some(r => /launch\.js/.test(r)), u + " today: no swap, launch.js not even requested"); await p.context().close();
    p = await open(u, JAN1); t(!await on(p) && p.reqs.some(r => /launch\.js/.test(r)), u + " after Jan 1, switch off: no App Store swap"); if (u === "/") t(await tx(p, ".hero h1") === "Start anywhere.Train for anything." && (await app(p)).operatingSystem === "Web", "  headline and structured data are today's"), t(await tx(p, ".hero .spots") === "Free to start.", "  no spots count or App Store date left"); if (u === "/"){
      // Boss, Dec 24 ("switch it anyway"): the prices and the one-sentence line show on Jan 1 with or without Apple, and no link goes to the App Store
      const all = (await p.innerText("main")).replace(/\s+/g, " "); t(/Mileset is one app for your training plan, strength work and food tracking\./.test(all) && /\$12\.99 a month/.test(all) && /\$79\.99 a year/.test(all) && /food targets that rise on training days/.test(all) && await p.locator("#pricing").count() === 1, "  Free and Pro prices show without the App Store");
      t((await app(p)).offers.map(o => o.price).join() === "0,12.99,79.99" && !(await app(p)).downloadUrl, "  structured data: prices, no App Store address"); }
    t(!/App Store/i.test(await p.innerText("body")) && await p.locator('a[href*="apps.apple.com"], .asb').count() === 0 && await p.locator('a[href*="app.milesetapp.com"]').count() > 0, "  no App Store words or links; the web app is linked"); if (u === "/") t(await p.locator(".cd1").count() === 0, "  the countdown is gone"); await p.context().close();
    serve = armed; p = await open(u, JAN1); t(!await on(p), u + ": ON without a real App Store address does nothing"); await p.context().close();
    serve = full; p = await open(u, DEC); t(!await on(p), u + ": ON and the address, before Jan 1, does nothing"); await p.context().close();
    p = await open(u + "?launch=1", DEC, "127.0.0.1"); t(!await on(p), u + ": ?launch=1 does nothing off localhost"); await p.context().close();
    p = await open(u, JAN1); t(await on(p) && await p.locator('a[href="' + URL1 + '"]').count() > 0, u + ": all three set, swapped and linked to the App Store"); await p.context().close(); serve = SRC;
  }
  { const p = await open("/?launch=1", DEC);
    t(await tx(p, ".hero h1") === "Start anywhere.Train for anything.", "the headline stays"); t(await tx(p, ".hero .lead") === "Your training, food, recovery and the people you train with, in one app. Now on iPhone.", "line under it");
    t(await p.locator('.hero .asb img[alt="Download on the App Store"]').isVisible() && await tx(p, ".hero .ctas .btn") === "Try it in your browser", "App Store badge and Try it in your browser");
    const w = new URL(await p.getAttribute(".hero .ctas .btn", "href")); t(w.host === "app.milesetapp.com" && /^home-calm/.test(w.searchParams.get("src")), "the browser button keeps its tracking tag");
    const all = (await p.innerText("main")).replace(/\s+/g, " "); t(/Mileset is one app for your training plan, strength work and food tracking\./.test(all), "one-sentence definition");
    t(/\$12\.99 a month/.test(all) && /\$79\.99 a year \(save 48%\)\. 7 days free\./.test(all) && /food targets that rise on training days/.test(all) && /1 daily meal photo estimate and 3 coach questions a week/.test(all) && !/founding|for life/i.test(all), "pricing");
    t(!/TestFlight|iPhone beta|spots left|App Store launch|Join free/.test(all + await tx(p, "#stk")), "no beta, spots or Join free wording left");
    const a = await app(p); t(a.operatingSystem === "iOS, Web" && /apps\.apple\.com/.test(a.downloadUrl) && a.offers.map(o => o.price).join() === "0,12.99,79.99", "structured data: iOS and web, App Store address, prices"); t(!p.errs.length, "no script errors " + p.errs); }
  { const p = await open("/get-the-app?launch=1&sim=live", DEC); t(await p.innerText(".gwrap") === "Get the app", "/get-the-app header: Get the app"); const all = await tx(p, "main");
    t(!/TestFlight|beta/i.test(all + await p.title()) && /Download Mileset from the App Store/.test(all) && await p.getAttribute(".path.main", "href") === "https://apps.apple.com/", "/get-the-app: App Store card, no beta wording");
    const f = await p.$$eval('script[type="application/ld+json"]', s => s.map(x => JSON.parse(x.textContent)).find(j => j["@type"] === "FAQPage").mainEntity[0].acceptedAnswer.text); t(/\$12\.99/.test(f) && f === await tx(p, ".faq details p"), "/get-the-app: Is Mileset free? answer matches its structured data"); t(!p.errs.length, "no script errors " + p.errs); }
  // every page, before and after: the ended offer is gone from the visible words, title, descriptions and structured data
  const OLD = /founding 100|founding member|free for life|first 100 members (before|get|who join )|for the first 100|first 100 people|our first 100|never pay|spots? left|spots taken|free-for-life spot|claim (my|a|your) spot/i;
  const words = p => p.evaluate(() => [document.title, document.body.innerText, ...[...document.querySelectorAll("details")].map(e => e.textContent), ...[...document.querySelectorAll("meta[content]")].map(m => m.content), ...[...document.querySelectorAll('script[type="application/ld+json"]')].map(s => { JSON.parse(s.textContent); return s.textContent; })].join("\n"));
  // (founder, how-it-works and whats-new only say it in a header line that the site's own countdown already hides at the start of Jan 1)
  const files = fs.readdirSync(root).filter(f => /\.html$/.test(f) && !/^google|^404/.test(f)).map(f => "/" + f.replace(/(index)?\.html$/, "")); let had = 0;
  await Promise.all([0, 1, 2, 3].map(async k => { for (const u of files.filter((_, i) => i % 4 === k)){
    let p = await open(u, DEC); const now = await words(p); if (OLD.test(now)) had++; if (p.reqs.some(r => /launch\.js/.test(r))) t(false, u + " asks for launch.js before Jan 1"); await p.context().close();
    if (OLD.test(now) && !/^\/$|get-the-app|founder|how-it-works|whats-new/.test(u)){ p = await open(u, DEC31); const j = await words(p); if (!OLD.test(j) || p.reqs.some(r => /launch\.js/.test(r))) t(false, u + " changed before Jan 1"); await p.context().close(); }
    p = await open(u, JAN1); const w = await words(p), m = /ambassadors|terms|support/.test(u) ? null : w.match(OLD); t(!m && !p.errs.length && !/NaN|undefined/.test(w), u + " from Jan 1: no Founding 100" + (m ? " (" + w.slice(Math.max(0, m.index - 60), m.index + 80) + ")" : "") + p.errs);
    if (OLD.test(now) && !/ambassadors|terms|support|founder|how-it-works|whats-new/.test(u)) t(/free to start|start free|free plan/i.test(w), "  says what's true now"); await p.context().close(); } }));
  // every page with the App Store swap on: nothing a visitor or a search engine reads still offers the beta, and today's pages do
  { let beta = 0; const B = /testflight|\bbeta\b/i, links = p => p.$$eval("a[href]", l => l.map(a => a.href).join(" "));
    for (const u of files){ let p = await open(u, DEC); if (B.test(await words(p) + await links(p))) beta++; await p.context().close();
      p = await open(u + "?launch=1", DEC); const w = await words(p) + " " + await links(p), m = w.match(B); t(!m && !p.errs.length, u + " with the swap on: no beta or TestFlight" + (m ? " (" + w.slice(Math.max(0, m.index - 60), m.index + 60) + ")" : "") + p.errs); await p.context().close(); }
    t(beta >= 3, beta + " pages offer the beta today"); }
  t(had >= 24, had + " pages make the offer today, unchanged until Jan 1");
  { const tpl = fs.readFileSync(path.join(root, "..", "tools", "partner-page.template.html"), "utf8").replace(/\{\{NAME\}\}/g, "Test Run Club").replace(/\{\{[A-Z0-9_]+\}\}/g, "");   // a club's or gym's page (none exist yet)
    for (const at of [DEC31, JAN1]){ const p = await open("/links", at); await p.route("**/founding/test-club", r => r.fulfill({contentType: "text/html", body: tpl})); await p.goto("http://localhost:8164/founding/test-club"); await p.waitForTimeout(200);
      const w = (await words(p)).replace(/https?:\S+/g, ""); t(at === DEC31 ? OLD.test(w) : !OLD.test(w), "a partner page " + (at === DEC31 ? "keeps the offer through Dec 31" : "drops it on Jan 1" + (w.match(OLD) || ""))); await p.context().close(); } }
  { const p = await open("/train-together", JAN1); await p.fill("#when", "tonight"); t(/tonight\. Want to do it with me\?.*It's free to start\./.test(await tx(p, "#msg")), "/train-together: the invite text is right after typing"); }
  for (const u of ["/?launch=1", "/get-the-app?launch=1"]) for (const w of [320, 393, 768, 1440]){ const p = await open(u, DEC, "localhost", w); t(await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), u + " fits at " + w); await p.context().close(); }
  // Dec 22 (Boss: "Yes, add the labels"): the small Pro label, from the same moment and not before, only on what only Pro has
  const labs = p => p.$$eval(".ptag", l => l.map(e => e.closest("p,li,h2,h3,span:not([style])").textContent.replace(/\s+/g, " ").trim()));
  for (const [u, want] of [["/", []], ["/how-it-works", []], ["/get-the-app", []], ["/lose-weight-marathon-training", []],
    ["/strava-plus-nutrition", ["grocery list Pro, and race fueling", "go to your watch. Pro"]], ["/run-clubs", []]]){
    if (!fs.existsSync(path.join(root, (u === "/" ? "/index" : u) + ".html"))) continue;
    let p = await open(u, DEC31); t(!(await labs(p)).length, u + ": no Pro label before Jan 1"); await p.context().close();
    p = await open(u, JAN1); const got = await labs(p); t(!/never pay|try the beta/i.test(await p.evaluate(() => document.body.textContent)), u + ": no \"never pay\" or \"Try the beta\" from Jan 1"); t(got.length === want.length && want.every((x, i) => got[i].includes(x)), u + ": " + want.length + " Pro label(s) from Jan 1" + (got.length !== want.length ? " GOT " + got.join(" | ") : ""));
    t(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1 && [...document.querySelectorAll(".ptag")].every(e => !/readiness|goal weight|barcode|fueling Pro/i.test(e.textContent))) && !p.errs.length, u + ": labels fit the phone"); t(await p.$$eval(".ptag", l => l.every(e => { const r = document.createRange(); r.selectNodeContents(e.parentElement); const a = r.getClientRects()[0], b = e.getBoundingClientRect(); return b.top < a.bottom && b.bottom > a.top; })), u + ": each label sits on the same line as its last word"); await p.context().close();
  }
} catch(e){ console.log("FAIL " + e.message); bad++; }
await b.close(); srv.close(); console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
