// What the website says since January 1, 2027, when the free-for-life offer closed and the iPhone app reached the App Store. It is in the pages
// themselves: each one is read twice here, without scripts (link previews, search engines, AI assistants) and with them, and must say the same.
//   node tests/launch_swap.mjs
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..", "home"), STORE = "https://apps.apple.com/us/app/mileset-training-nutrition/id6845660114";
const T = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".woff2": "font/woff2"};
const srv = http.createServer((q, r) => { let p = q.url.split("?")[0]; if (p === "/") p = "/index.html"; else if (!path.extname(p)) p += ".html";
  fs.readFile(path.join(root, p), (e, b) => { r.writeHead(e ? 404 : 200, {"content-type": T[path.extname(p)] || "application/octet-stream"}); r.end(e ? "" : b); }); }).listen(8164);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const b = await chromium.launch(), NOW = "2027-01-02T15:00:00Z";
async function open(url, {js = true, w = 393, at = NOW} = {}){ const ctx = await b.newContext({viewport: {width: w, height: 852}, reducedMotion: "reduce", javaScriptEnabled: js}), p = await ctx.newPage(); p.errs = [];
  p.on("pageerror", e => p.errs.push(e.message)); await p.route(/^https?:\/\/(?!localhost)/, r => r.abort()); if (js) await p.clock.install({time: new Date(at)});
  await p.goto("http://localhost:8164" + url); await p.waitForTimeout(120); return p; }
// everything a visitor, a link preview or a search engine reads
const words = p => p.evaluate(() => [document.title, document.body.innerText, ...[...document.querySelectorAll("details")].map(e => e.textContent), ...[...document.querySelectorAll("meta[content]")].map(m => m.content), ...[...document.querySelectorAll('script[type="application/ld+json"]')].map(s => { JSON.parse(s.textContent); return s.textContent; }), ...[...document.querySelectorAll("a[href]")].map(a => a.href)].join("\n"));
const head = p => p.evaluate(() => [document.title, ...["description", "og:title", "og:description", "twitter:title", "twitter:description"].map(n => { const m = document.querySelector(`meta[name="${n}"],meta[property="${n}"]`); return m ? m.content : ""; })].join(" | "));
const tx = (p, s) => p.$eval(s, e => e.textContent.replace(/\s+/g, " ").trim());
const graph = p => p.$$eval('script[type="application/ld+json"]', s => s.flatMap(x => { const j = JSON.parse(x.textContent); return j["@graph"] || [j]; }));
const OLD = /founding 100|founding member|free for life|first 100|never pay|spots? (left|taken)|spots are limited|free-for-life|claim (my|a|your) spot|before january 1|by december 31|testflight|\bbeta\b|countdown|starting in january|next update|free update/i;
try {
  const files = fs.readdirSync(root).filter(f => /\.html$/.test(f) && !/^google|^404/.test(f)).map(f => "/" + f.replace(/(index)?\.html$/, ""));
  await Promise.all([0, 1, 2, 3].map(async k => { for (const u of files.filter((_, i) => i % 4 === k)){ const keep = /ambassadors|terms|support/.test(u);   // these still protect members who have it
    const a = await open(u, {js: false}), wa = await words(a), ha = await head(a), c = await open(u), wc = await words(c), hc = await head(c), m = keep ? null : OLD.exec(wa) || OLD.exec(wc);
    t(!m && !c.errs.length && !/NaN|undefined/.test(wc), u + ": no ended offer, beta or countdown, with or without scripts" + (m ? " (" + m[0] + ")" : "") + c.errs);
    t(ha === hc, u + ": the title and description are the same with and without scripts" + (ha === hc ? "" : "\n  " + ha + "\n  " + hc));
    const app = (await graph(a)).find(n => n["@type"] === "SoftwareApplication"); if (app) t(app.operatingSystem === "iOS, Web" && app.downloadUrl === STORE && app.offers.map(o => o.price).join() === "0,12.99,79.99", u + ": search engines read iPhone and web, the App Store address and the prices");
    const y = /© (\d{4}|20\d\d) Mileset/.exec((await c.innerText("body")).replace(/\s+/g, " ")); if (y) t(y[1] === "2027", u + ": © 2027"); await a.context().close(); await c.context().close(); } }));
  for (const js of [false, true]){ const how = js ? "" : " without scripts", p = await open("/", {js}), all = (await p.evaluate(() => document.querySelector("main").textContent)).replace(/\s+/g, " ");
    t(await tx(p, ".hero h1") === "Start anywhere.Train for anything." && /in one app\. Now on iPhone\.$/.test(await tx(p, ".hero .lead")), "homepage" + how + ": headline and the line under it");
    t(await p.getAttribute(".hero .asb", "href") === STORE && await tx(p, ".hero .ctas .btn") === "Try it in your browser" && await p.getAttribute(".final .asb", "href") === STORE, "homepage" + how + ": App Store badge, and the browser beside it");
    t(/Mileset is one app for your training plan, strength work and food tracking\./.test(all) && /\$12\.99 a month/.test(all) && /\$79\.99 a year \(save 48%\)\. 7 days free\./.test(all) && /1 daily meal photo estimate and 3 coach questions a week/.test(all), "homepage" + how + ": what it is, Free and Pro");
    t(await p.isVisible(".hero h1") && await p.isVisible(".hero .asb"), "homepage" + how + ": the page can be seen"); await p.context().close();
    const g = await open("/get-the-app", {js}); t(await g.getAttribute(".path.main", "href") === STORE && await g.title() === "Get Mileset: iPhone app and web app" && /Download Mileset from the App Store/.test(await tx(g, ".path.main")), "/get-the-app" + how + ": the iPhone card opens the App Store"); t(await g.isVisible(".path.main"), "/get-the-app" + how + ": the page can be seen"); await g.context().close(); }
  { const p = await open("/support", {at: "2029-03-01T12:00:00Z"}); t(/© 2029 Mileset/.test(await p.innerText("footer, body")), "the year at the bottom follows the calendar"); await p.context().close();
    const q = await open("/support", {js: false}); t(/© 2027 Mileset/.test((await q.innerText("body")).replace(/\s+/g, " ")), "and says 2027 without scripts"); await q.context().close(); }
  { const tpl = fs.readFileSync(path.join(root, "..", "tools", "partner-page.template.html"), "utf8").replace(/\{\{NAME\}\}/g, "Test Run Club").replace(/\{\{[A-Z0-9_]+\}\}/g, ""), p = await open("/links");   // a club's or gym's page (none exist yet)
    await p.route("**/founding/test-club", r => r.fulfill({contentType: "text/html", body: tpl})); await p.goto("http://localhost:8164/founding/test-club"); t(!OLD.test((await words(p)).replace(/https?:\S+/g, "")), "a partner page doesn't make the offer"); await p.context().close(); }
  { const p = await open("/train-together"); await p.fill("#when", "tonight"); t(/tonight\. Want to do it with me\?.*It's free to start\./.test(await tx(p, "#msg")), "/train-together: the invite text is right after typing"); await p.context().close(); }
  for (const u of ["/", "/get-the-app"]) for (const w of [320, 393, 768, 1440]){ const p = await open(u, {w}); t(await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), u + " fits at " + w); await p.context().close(); }
  // the small Pro label (Boss, Dec 22: "Yes, add the labels"), only on what only Pro has
  for (const u of files){ const p = await open(u), n = await p.locator(".ptag").count(), want = /^\/(strava-plus-nutrition|runna-alternative-with-food-tracking|training-app-with-food-tracking)$/.test(u) ? 2 : 0;
    if (n !== want) t(false, u + ": " + n + " Pro labels, expected " + want);
    if (n) t(await p.$$eval(".ptag", l => l.every(e => { const r = document.createRange(); r.selectNodeContents(e.parentElement); const a = r.getClientRects()[0], b = e.getBoundingClientRect(); return b.top < a.bottom && b.bottom > a.top; })), u + ": each label sits on the same line as its last word"); await p.context().close(); }
} catch(e){ console.log("FAIL " + e.stack); bad++; }
await b.close(); srv.close(); console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
