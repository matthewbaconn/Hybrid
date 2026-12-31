// The website's launch night lines (home/launch.js, from Jan 1, 2027 in New York): "Your plan is free", what to look for in the App Store,
// the three money questions on /get-the-app, the magazine link and the WHOOP and Oura limits. None shows a moment before.
//   node tests/launch_night.mjs   (SHOTS=<dir> saves pictures)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..", "home"), PORT = 8311, SHOTS = process.env.SHOTS;
const T = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".woff2": "font/woff2"};
const srv = http.createServer((q, r) => { let p = q.url.split("?")[0]; if (p === "/") p = "/index.html"; else if (!path.extname(p)) p += ".html";
  fs.readFile(path.join(root, p), (e, b) => { r.writeHead(e ? 404 : 200, {"content-type": T[path.extname(p)] || "application/octet-stream"}); r.end(e ? "" : b); }); }).listen(PORT);
let bad = 0; const t = (ok, n) => { console.log((ok ? "ok   " : "FAIL ") + n); if (!ok) bad++; };
const b = await chromium.launch(), B4 = "2027-01-01T04:58:00Z", AF = "2027-01-01T05:01:00Z";
const IOS = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1", AND = "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
async function open(u, at, o = {}){ const ctx = await b.newContext({viewport: {width: o.w || 393, height: o.h || 852}, deviceScaleFactor: SHOTS ? 2 : 1, reducedMotion: "reduce", ...(o.ua ? {userAgent: o.ua} : {}), colorScheme: o.light ? "light" : "dark"}), p = await ctx.newPage(); p.errs = [];
  p.on("pageerror", e => p.errs.push(e.message)); await p.route(/workers\.dev/, r => r.fulfill({json: {left: 0, members: 113, ...(o.old === undefined ? {oldlook: true} : o.old === null ? {} : {oldlook: o.old})}})); await p.clock.install({time: new Date(at)}); await p.goto("http://localhost:" + PORT + u); await p.waitForTimeout(250); if (u === "/" && o.old === undefined) await p.evaluate(() => document.documentElement.classList.add("oldapp")); return p; }
const body = async p => (await p.innerText("body")).replace(/\s+/g, " "), all = async p => (await p.evaluate(() => document.querySelector("main").textContent)).replace(/\s+/g, " ");
const FREE = "Your plan is free, every week to race day. Pro is optional.", LOOK = "Look for Mileset Training & Nutrition. Its new icon and look arrive as a free update.";
const count = (s, x) => s.split(x).length - 1;
try {
  for (const u of ["/", "/get-the-app"]){ const p = await open(u, B4), w = await all(p); t(!/Pro is optional|Look for Mileset|Sustain|What does Pro add|How do I cancel/.test(w), u + " at 11:58 PM: none of it"); await p.context().close(); }
  for (const [n, o] of [["iPhone", {ua: IOS}], ["small iPhone", {ua: IOS, w: 320, h: 568}], ["Android", {ua: AND, w: 412, h: 915}], ["computer", {w: 1440, h: 900}]]){
    let p = await open("/", AF, o), w = await body(p);
    t(count(w, FREE) === 1 && count(w, LOOK) === 1, n + ", homepage: the free plan line and what to look for, once each");
    const y = await p.evaluate(() => { const r = q => document.querySelector(q).getBoundingClientRect(), n = [...document.querySelectorAll(".hero .lfree, .hero .lnote")].map(e => e.getBoundingClientRect()); return {c: r(".hero .ctas").bottom, a: n[0].top, b: n[0].bottom, d: n[1].top, end: n[1].bottom, hero: r(".hero").bottom, fit: document.documentElement.scrollWidth <= innerWidth, vis: [...document.querySelectorAll(".hero .lfree, .hero .lnote")].every(e => getComputedStyle(e).opacity === "1")}; });
    t(y.c <= y.a && y.b <= y.d && y.end <= y.hero && y.fit && y.vis, n + ", homepage: under the buttons, inside the first screen's block, nothing overlaps " + (y.fit ? "" : "(too wide)"));
    t(!/113|athletes already|members/i.test(await p.innerText(".hero")), n + ", homepage: no member count");
    t((await p.$$eval(".how3-apps li", l => l.filter(x => /WHOOP|Oura/.test(x.textContent)).map(x => /Spots are limited right now/.test(x.textContent)))).join() === "true,true" && /sleep and recovery\. WHOOP, Oura and Strava connect too, but their spots are limited right now/.test(w), n + ", homepage: WHOOP and Oura limits in the list and step 1");
    t(/moves missed days, and sends workouts to your watch/.test(await p.evaluate(() => [...document.querySelectorAll(".pc")].pop().textContent)), n + ", homepage: the Pro card says what Pro adds");
    t((await p.textContent(".how3-item h3")) === "Connect your watch, if you have one", n + ", homepage: step 1 doesn't ask for a watch");
    t(await p.getAttribute(".how3-press a", "href") === "https://sustainhealth.fit/lifestyle/mileset-app/" && fs.readFileSync(path.join(root, "founder.html"), "utf8").includes("https://sustainhealth.fit/lifestyle/mileset-app/"), n + ", homepage: the magazine link is the founder page's");
    t(!p.errs.length, n + ", homepage: no script errors " + p.errs);
    if (SHOTS){ await p.screenshot({path: path.join(SHOTS, "home-" + n.replace(" ", "-") + ".png")}); if (n === "iPhone") for (const [q, f] of [[".how3-item", "home-step1"], [".how3-apps", "home-devices"]]){ await p.$eval(q, e => scrollTo(0, e.getBoundingClientRect().top + scrollY - 90)); await p.waitForTimeout(500); await p.screenshot({path: path.join(SHOTS, f + ".png")}); } }
    await p.context().close();
    p = await open("/get-the-app", AF, o); w = await body(p);
    t(count(w, FREE) === 1 && count(w, LOOK) === 1 && await p.evaluate(() => document.querySelector(".inner h1").nextElementSibling.textContent.startsWith("Your plan is free")), n + ", get the app: both lines, the first right under the title");
    t(await p.evaluate(() => { const a = document.querySelector(".path.main .lnote").getBoundingClientRect(), c = document.querySelector(".path.main").getBoundingClientRect(), g = document.querySelector(".path.main .asb, .path.main .go-l").getBoundingClientRect(); return a.top >= g.bottom && a.bottom <= c.bottom && document.documentElement.scrollWidth <= innerWidth; }), n + ", get the app: the App Store line is under the button, inside its card");
    const q = await p.$$eval(".faq details", l => l.slice(0, 4).map(x => [x.querySelector("summary").textContent, x.querySelector("p").textContent])), ld = await p.$$eval('script[type="application/ld+json"]', s => s.map(x => JSON.parse(x.textContent)).find(j => j["@type"] === "FAQPage").mainEntity.map(e => [e.name, e.acceptedAnswer.text]));
    t(q.map(x => x[0]).slice(0, 3).join("|") === "Is Mileset free?|What does Pro add?|How do I cancel?" && q.slice(0, 3).every((x, i) => x[0] === ld[i][0] && x[1] === ld[i][1]) && q[3][0] === "What do I need to start?", n + ", get the app: the three questions come first and match what search engines read");
    const f = await all(p); t(!/WHOOP and Oura connect right away/.test(f) && /Garmin and Apple Health connect right away/.test(f) && /WHOOP, Oura and Strava spots are limited right now/.test(f) && !ld.some(x => /WHOOP and Oura connect right away/.test(x[1])), n + ", get the app: WHOOP and Oura limits"); t(!p.errs.length, n + ", get the app: no script errors " + p.errs);
    if (SHOTS){ await p.screenshot({path: path.join(SHOTS, "app-" + n.replace(" ", "-") + ".png")}); if (n === "iPhone"){ await p.$$eval(".faq details", l => l.slice(0, 3).forEach(x => x.open = true)); await p.$eval(".faq", e => scrollTo(0, e.getBoundingClientRect().top + scrollY - 80)); await p.waitForTimeout(400); await p.screenshot({path: path.join(SHOTS, "app-questions.png")}); } }
    await p.context().close();
  }
  // the facts, against the terms, the plan's own Pro list and the server's limits
  const terms = fs.readFileSync(path.join(root, "terms.html"), "utf8"), wk = fs.readFileSync(path.join(root, "../api/billing.mjs"), "utf8");
  t(/\$12\.99\/month or \$79\.99\/year/.test(terms) && /up to 30 AI meal photo estimates/.test(terms) && /up to 40 AI coach questions a day/.test(terms) && /last 120 days/.test(terms) && /last 30 days/.test(terms) && /at least 24 hours before/.test(terms), "prices and limits are the terms'");
  t(/PRO_PLAN = \["strengthProgression", "hyroxSims"\]/.test(fs.readFileSync(path.join(root, "../plan.js"), "utf8")), "only changing sets and reps and HYROX simulations are left out of a free plan");
  t(/FREE_HISTORY_DAYS\s*=\s*30/.test(wk) && /FREE_COACH_PER_WEEK\s*=\s*3/.test(wk) && /FREE_MAX_DEVICES\s*=\s*1/.test(wk), "the server's free limits");
  // the App Store line: only while our server says the store still has 1.0. 1.1 out, or no answer (or an older server): gone, the rest stays
  for (const u of ["/", "/get-the-app"]) for (const [n, old] of [["1.1 is out", false], ["no answer about the version", null]]){ const p = await open(u, AF, {old}), w = await body(p); t(!/Look for Mileset|free update/.test(w) && w.includes(FREE) && !p.errs.length, u + ", " + n + ": the App Store line isn't there, the rest stays"); await p.context().close(); }
  // pages that say it in their own words, whatever the date
  for (const f of ["support", "running-and-lifting-app", "5k-plan-for-beginners", "marathon-plan-that-adapts-to-sleep", "how-it-works"]) t(/WHOOP(, Oura and Strava| and Oura) spots are limited right now/.test(fs.readFileSync(path.join(root, f + ".html"), "utf8")), f + ": says WHOOP and Oura spots are limited");
  t(!/WHOOP,? and Oura connect immediately/.test(fs.readFileSync(path.join(root, "support.html"), "utf8")), "support: no longer promises WHOOP and Oura right away");
} catch(e){ t(false, e.stack); }
await b.close(); srv.close(); console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
