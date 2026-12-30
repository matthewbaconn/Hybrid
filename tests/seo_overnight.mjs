// The Dec 22, 2026 website bundle: the sign-up line and button at the top of the plan, calculator and guide pages (home/offer.js),
// each page's data and "Updated" date, and the new tables on the HYROX, sleep, half marathon and calorie pages.
//   node tests/seo_overnight.mjs        (CHROME=/path/to/chrome if Playwright's browser isn't installed; STATIC=1 skips the browser)
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import {createRequire} from "node:module"; import {fileURLToPath} from "node:url";
import {targets, MAN, PACES, OTHER} from "../tools/seo-answers.mjs";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), home = f => fs.readFileSync(path.join(root, "home", f), "utf8").replace(/\r\n/g, "\n");
const HM = createRequire(import.meta.url)("../home/hyrox-math.js");
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const strip = s => s.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();
const one = (s, re) => { const m = [...s.matchAll(re)]; return m.length === 1 ? strip(m[0][1]) : null; };
// page: [offer key, the button's own tag]
// the 5K page left the offer list for its own test (5k-first4: the first 4 weeks, then sign up), which runs past Jan 1
const OFFER = {"half-marathon-plan-for-lifters": ["half", "half"], "marathon-plan-with-lifting": ["marathon-lift", "seo-marathon-lift"], "marathon-plan-that-adapts-to-sleep": ["sleep", "sleep"],
  "hyrox-training-plan": ["hyrox-plan", "hyroxplan"], "triathlon-training-plan": ["tri", "tri"], "race-pace-calculator": ["pace", "web_pace"], "fueling-calculator": ["fuel", "web_fuel"], "carb-loading-calculator": ["carbload", "calc-carbload"],
  "calorie-calculator-for-runners": ["calories", "calc-cal"], "training-load-check": ["load", "load"], "hyrox-pace-calculator": ["hyrox", "web_hyrox"], "hybrid-training-plan": ["hybrid-plan", "seo-hybrid-plan"], "run-or-lift-first": ["run-or-lift", "seo-run-or-lift"],
  "strength-training-for-runners": ["strength-runners", "seo-strength-runners"], "how-long-to-train-for-hyrox": ["hyrox-weeks", "seo-hyrox-weeks"], "lose-weight-marathon-training": ["lose-marathon", "seo-lose-marathon"], "running-and-lifting-app": ["run-lift-app", "seo-run-lift-app"]};
const COMPARE = ["runna-alternative-with-food-tracking", "strava-plus-nutrition", "training-app-with-food-tracking"];

const map = home("sitemap.xml"), titles = new Map(), descs = new Map();
for (const [, slug, mod] of map.matchAll(/<loc>https:\/\/milesetapp\.com\/([^<]*)<\/loc><lastmod>([\d-]+)/g)){
  const s = home((slug || "index") + ".html"), ti = one(s, /<title>([\s\S]*?)<\/title>/g), de = one(s, /<meta name="description" content="([^"]*)"/g);
  t(!!ti && !!de && one(s, /<link rel="canonical" href="([^"]*)"/g) === "https://milesetapp.com/" + slug && (s.match(/<h1[ >]/g) || []).length === 1, "/" + slug + ": one title, one description, one headline, its own address");
  if (titles.has(ti) || descs.has(de)) t(false, "/" + slug + " shares a title or description with /" + (titles.get(ti) || descs.get(de))); titles.set(ti, slug); descs.set(de, slug);
  if (!OFFER[slug] && !COMPARE.includes(slug)) continue;
  const nodes = [...s.matchAll(/ld\+json">([\s\S]*?)<\/script>/g)].flatMap(m => { const j = JSON.parse(m[1]); return j["@graph"] || [j]; });
  const pg = nodes.find(x => x["@type"] === "WebPage" || x["@type"] === "Article"), shown = [...s.matchAll(/<time datetime="([\d-]+)">([^<]*)<\/time>/g)];
  t(!!pg && pg.dateModified === mod && shown.length === 1 && shown[0][1] === mod && shown[0][2] === new Date(mod + "T12:00:00Z").toLocaleDateString("en-US", {timeZone: "UTC", year: "numeric", month: "long", day: "numeric"}), "/" + slug + ": the date people see, the page data and the sitemap agree (" + mod + ")");
  t(pg.publisher && pg.publisher["@id"] === "https://milesetapp.com/#organization" && pg.description === de && (pg["@type"] === "Article" || pg.name === ti) && nodes.some(x => x["@type"] === "BreadcrumbList"), "/" + slug + ": page data names Mileset and matches the title and description");
}
t(!/offer\.js|jan\.js|founding|free for life|first 100/i.test(home("5k-plan-for-beginners.html")), "5K page: nothing about the Founding offer, in the page or its scripts");
for (const slug of Object.keys(OFFER)){ const s = home(slug + ".html");
  t(!/Founding spots left|sign up before Jan 1/.test(s) && (s.match(/<p class="ms1">Mileset is one app for your [a-zA-Z ]+, your food and your recovery\.<\/p>/g) || []).length === 1, slug + ": says what Mileset is; the offer line and the count are not in the page source"); }

// Pinterest and Meta check the homepage for these two codes (added Dec 1 and Dec 8, lost in the Dec 19 redesign, put back Dec 22)
t(home("index.html").split('<meta name="p:domain_verify" content="36130afa2b419a08a04e789be88e12ad">').length === 2 && home("index.html").split('<meta name="facebook-domain-verification" content="vkqqxqwv2vnkh8l40ship1vhwniomr">').length === 2, "homepage: the Pinterest and Meta codes are there, once each");

// tables
{ const s = home("hyrox-pace-calculator.html"), rows = [...s.slice(s.indexOf("<!--ANSWER:pace-->"), s.indexOf("<!--/ANSWER:pace-->")).matchAll(/<tr><td>([\s\S]*?)<\/tr>/g)].map(m => [...m[0].matchAll(/<td>([\s\S]*?)<\/td>/g)].map(x => strip(x[1])));
  t(rows.length === PACES.length && rows.every((r, i) => r[0].startsWith(HM.fmt(PACES[i])) && OTHER.every((m, k) => r[k + 1] === HM.fmt(HM.compute({run: PACES[i], st: [m * 60], zone: 0, goal: 0}).total))), "HYROX: the finish-time table is what the calculator's own math gives"); }
{ const lead = one(home("calorie-calculator-for-runners.html"), /<p class="lead">([\s\S]*?)<\/p>/g), n = x => x.toLocaleString("en-US");
  t(lead.includes(n(targets(MAN, 0, 0).cal) + " on a rest day") && lead.includes(n(targets(MAN, 12, 0).cal) + " on a 12-mile day"), "calorie calculator: the first lines use the table's numbers"); }

// Dec 27: tools/pages-under-test.json says which pages must be left alone, and the last day of each test. The ship gate's search rule reads it,
// so a new test adds its page here and an ended one can stay (its date has passed)
{ const u = JSON.parse(fs.readFileSync(path.join(root, "tools/pages-under-test.json"), "utf8"));
  t(Object.entries(u).every(([p, d]) => /^[a-z0-9-]+$/.test(p) && fs.existsSync(path.join(root, "home", p + ".html")) && /^20\d\d-[01]\d-[0-3]\d$/.test(d)), "pages under test: every one is a real page with a last day"); }
// Dec 27: the lifting and running answer on /how-it-works, the two outside articles, and what llms.txt says about both
{ const how = strip(home("how-it-works.html")), fo = home("founder.html"), ll = home("llms.txt"), art = ["https://sustainhealth.fit/lifestyle/mileset-app/", "https://the5krunner.com/2026/12/05/mileset-run-lift-training-plan-garmin/"];
  t(/Lifting four days and running most of the week\?/.test(how) && /Mileset suggests an easier session/.test(how) && home("how-it-works.html").includes('<a href="/running-and-lifting-app">See a full week with the food</a>'), "/how-it-works: the lifting and running answer, with the free plan's wording and its link");
  t(art.every(u => fo.includes('href="' + u + '" target="_blank" rel="noopener"') && ll.includes(u)) && /written by our founder/.test(fo) && /written by Mileset's founder/.test(ll), "/founder and llms.txt: both articles, and the one our founder wrote says so");
  t(!/every week in one table/.test(ll) && /weeks 5 to 8 are in the app/.test(ll), "llms.txt: the 5K line matches the page"); }

if (!process.env.STATIC){
  const {chromium} = await import("playwright");
  const T = {".css": "text/css", ".js": "text/javascript", ".png": "image/png", ".svg": "image/svg+xml", ".webp": "image/webp", ".jpg": "image/jpeg", ".woff2": "font/woff2"};
  const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (!path.extname(p)) p += ".html"; fs.readFile(path.join(root, "home", p), (e, b) => { r.writeHead(e ? 404 : 200, {"content-type": T[path.extname(p)] || "text/html"}); r.end(e ? "" : b); }); }).listen(8096);
  const b = await chromium.launch(process.env.CHROME ? {executablePath: process.env.CHROME} : {});
  const DEC = "2026-12-23T15:00:00Z", LAST = "2027-01-01T04:59:00Z", JAN = "2027-01-01T05:00:00Z";
  async function open(url, {now = DEC, left = 31, w = 390} = {}){
    const ctx = await b.newContext({viewport: {width: w, height: 844}, isMobile: w < 700, hasTouch: w < 700}), p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
    await p.addInitScript(ms => { Date.now = () => ms; }, Date.parse(now));
    await p.route(/^https?:\/\/(?!localhost)/, r => /api\/founding$/.test(r.request().url()) && left !== null ? r.fulfill({status: 200, headers: {"access-control-allow-origin": "*"}, contentType: "application/json", body: JSON.stringify({left, members: 100 - left})}) : r.abort());
    await p.goto("http://localhost:8096/" + url); await p.waitForTimeout(150); return p;
  }
  const top = p => p.evaluate(() => { const a = document.querySelector("a.go-btn"), o = document.querySelector(".offer"), u = new URL(a.href), r = a.getBoundingClientRect(); return {src: u.searchParams.get("src"), go: u.searchParams.get("go"), goal: u.searchParams.get("goal"), ref: u.searchParams.get("ref"), host: u.host, bottom: r.bottom + scrollY, n: document.querySelectorAll("a.go-btn").length, offer: o ? o.textContent : "", wide: document.documentElement.scrollWidth > innerWidth + 1}; });
  try {
    for (const [slug, [key, own]] of Object.entries(OFFER)){
      let p = await open(slug), x = await top(p);
      t(x.src === "offer-" + key && x.go === "plan" && x.host === "app.milesetapp.com" && x.n === 1 && x.offer === "Everyone who joins before January 1, 2027 gets Mileset free for life, including paid features." && !x.wide && x.bottom < 844 && !p.errs.length, slug + ": one button on the first phone screen, with the offer " + JSON.stringify([x.src, Math.round(x.bottom), x.wide]) + p.errs);
      await p.context().close();
      p = await open(slug, {now: JAN}); x = await top(p); t(x.src === own && !x.offer && !x.go && !p.errs.length, slug + ": from Jan 1 no offer, and the button is the page's own (" + x.src + ")"); await p.context().close();
    }
    let p = await open("hyrox-pace-calculator", {now: LAST}), x = await top(p); t(!!x.offer, "the offer still shows in the last minute of Dec 31, New York time"); await p.context().close();
    p = await open("hyrox-pace-calculator", {left: null}); x = await top(p); t(x.offer === "Everyone who joins before January 1, 2027 gets Mileset free for life, including paid features." && x.src === "offer-hyrox", "count can't be read: no number is shown"); await p.context().close();
    p = await open("hyrox-pace-calculator", {left: 0}); x = await top(p); t(x.offer === "Everyone who joins before January 1, 2027 gets Mileset free for life, including paid features." && x.src === "offer-hyrox", "a zero count does not end the offer"); await p.context().close();
    p = await open("hyrox-pace-calculator?src=ig_bio&ref=abcd1234"); x = await top(p); t(x.src === "ig_bio" && x.ref === "abcd1234", "a visitor who came in with a tag or an invite keeps it"); await p.context().close();
    // the race a page is about is already tapped on the app's first question
    for (const [slug, goal] of [["hyrox-pace-calculator", "hyrox"], ["hyrox-training-plan", "hyrox"], ["how-long-to-train-for-hyrox", "hyrox"], ["5k-plan-for-beginners", "5k"], ["half-marathon-plan-for-lifters", "half"], ["marathon-plan-that-adapts-to-sleep", "marathon"], ["lose-weight-marathon-training", "marathon"], ["marathon-plan-with-lifting", "marathon"], ["race-pace-calculator", null]]){
      p = await open(slug); x = await top(p); t(x.goal === goal, slug + ": the button carries " + (goal || "no race")); await p.context().close(); }
    p = await open("running-and-strength-training-plan"); t(await p.locator(".offer, .ms1").count() === 0, "the running and strength page's title test is left alone"); await p.context().close();
    p = await open("half-marathon-plan-for-lifters");
    const wk = await p.evaluate(() => [[...document.querySelectorAll("#week .day")].map(d => [d.querySelector("b").textContent, ...[...d.querySelectorAll(".chip")].map(c => c.textContent)]), [...document.querySelectorAll("table.wk tbody tr")].map(r => [...r.children].map(c => c.textContent))]);
    t(wk[0].length === 7 && wk[1].length === 7 && wk[1].every((r, i) => { const d = wk[0][i], run = d.slice(1).find(c => /run|Intervals/.test(c) && !/legs/.test(c)) || "None", lift = d.slice(1).find(c => /body/.test(c)) || "None"; return r[0] === d[0] && r[1] === run && r[2].replace(", after the run", "") === lift; }), "half marathon: the sample week is the one the planner opens with " + JSON.stringify(wk[0])); await p.context().close();
    p = await open("marathon-plan-that-adapts-to-sleep");
    const adj = async (q) => { await p.locator('.seg[data-k="sleep_h"] button', {hasText: q}).first().click(); const o = {}; for (const s of ["easy", "workout", "long", "lift"]){ await p.selectOption("#ses", s); o[s] = await p.textContent("#adj"); } return [await p.textContent("#word"), o]; };
    const easier = await adj("6"), rest = await adj("<5"), tb = await p.$$eval("main table tbody tr", r => r.map(x => [...x.children].map(c => c.textContent)));
    t(easier[0] === "Go easier today" && /strictly conversational/.test(easier[1].easy) && /one rep fewer.*slow end/.test(easier[1].workout) && /cut 2 mi/.test(easier[1].long) && /one set/.test(easier[1].lift) && rest[0] === "Recovery day" && /20–30 min very easy/.test(rest[1].easy) && /30–40 min very easy.*Move/.test(rest[1].workout) && /half the distance/.test(rest[1].long) && /Skip it/.test(rest[1].lift) && tb.length === 4, "sleep: the table says what the check itself says"); await p.context().close();
    for (const slug of COMPARE.concat(["index"])) for (const w of [360, 390, 1280]){ p = await open(slug, {w}); t(!await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1) && !p.errs.length && (slug === "index" || await p.locator(".answer h2").count() === 1), slug + ": fits at " + w); await p.context().close(); }
  } catch(e){ t(false, e.message); } finally { await b.close(); srv.close(); }
}
console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
