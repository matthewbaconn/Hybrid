// Site SEO pages (Dec 1, 2026: marathon plan with lifting, running and strength plan, HYROX plan with food, calorie
// calculator, carb loading calculator). Static checks (title, description, canonical, sitemap, one H1, each page's own
// ?src= tag, FAQ structured data matching the visible FAQ, the shared first-touch script, no green) and a phone browser
// check of every page: no errors, no sideways scroll, every builder combination has a week, the calculators give the
// app's numbers. Nothing leaves the machine.
//   node tests/seo_pages.mjs        (CHROME=/path/to/chrome if Playwright's browser isn't installed)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const home = f => fs.readFileSync(path.join(root, "home", f), "utf8");
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const PAGES = {
  "marathon-plan-with-lifting": "seo-marathon-lift",
  "running-and-strength-training-plan": "seo-run-strength",
  "hyrox-training-plan": "hyroxplan",
  "calorie-calculator-for-runners": "calc-cal",
  "carb-loading-calculator": "calc-carbload"
};
const sitemap = home("sitemap.xml"), firstTouch = s => (s.match(/<script>\/\* First-touch source[\s\S]*?<\/script>/) || [""])[0];
const refScript = firstTouch(home("fueling-calculator.html"));
const strip = s => s.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
for (const [slug, src] of Object.entries(PAGES)){
  const s = home(slug + ".html");
  t(/<title>[^<]{20,}<\/title>/.test(s), slug + ": has a title");
  t(/<meta name="description" content="[^"]{80,170}">/.test(s), slug + ": has an 80 to 170 character description");
  t(s.includes('<link rel="canonical" href="https://milesetapp.com/' + slug + '">'), slug + ": canonical is its own address");
  t(sitemap.includes("<loc>https://milesetapp.com/" + slug + "</loc>"), slug + ": in the sitemap");
  t((s.match(/<h1[\s>]/g) || []).length === 1, slug + ": one H1");
  const links = [...s.matchAll(/href="(https:\/\/app\.milesetapp\.com\/[^"]*)"/g)].map(m => new URL(m[1].replace(/&amp;/g, "&")));
  t(links.length >= 2 && links.every(u => u.searchParams.get("src") === src), slug + ": every app link carries ?src=" + src + " (" + links.length + ")");
  t(firstTouch(s) === refScript && refScript.length > 100, slug + ": shared first-touch source script, unchanged");
  t(!/#(34D399|A3E635|22C55E|10B981|4ADE80|16A34A)/i.test(s), slug + ": no green");
  const at = Math.max(s.indexOf('class="faq'), s.indexOf("<h2>FAQ</h2>")), rest = at < 0 ? "" : s.slice(at + 12), end = rest.search(/<h2|<\/section>|<footer/);
  const qs = [...(end < 0 ? rest : rest.slice(0, end)).matchAll(/<h3>([\s\S]*?)<\/h3>\s*<p[^>]*>([\s\S]*?)<\/p>/g)];
  const ldm = s.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  let ld = null; try { ld = JSON.parse(ldm[1]); } catch(e){}
  const fp = ld && (ld["@type"] === "FAQPage" ? ld : (ld["@graph"] || []).find(x => x["@type"] === "FAQPage"));
  t(!!fp && qs.length >= 3 && fp.mainEntity.length === qs.length && fp.mainEntity.every((q, i) => q.name === strip(qs[i][1]) && q.acceptedAnswer.text === strip(qs[i][2])),
    slug + ": FAQ structured data matches the " + qs.length + " visible questions");
}
// Dec 18 launch: the new homepage footer writes its links in full (https://milesetapp.com/<page>); either spelling counts.
t(Object.keys(PAGES).filter(k => k !== "hyrox-training-plan").every(k => home("index.html").includes('href="/' + k + '"') || home("index.html").includes('href="https://milesetapp.com/' + k + '"')), "home page footer links every new page");

const types = {".html": "text/html", ".js": "text/javascript", ".png": "image/png", ".jpg": "image/jpeg"};
const srv = http.createServer((q, r) => { const p = path.join(root, "home", decodeURIComponent(q.url.split("?")[0]));
  fs.readFile(p, (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(8099);
const b = await chromium.launch(process.env.CHROME ? {executablePath: process.env.CHROME} : {});
async function open(slug, qs){
  const ctx = await b.newContext({viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true}), p = await ctx.newPage(), errs = [];
  p.on("pageerror", e => errs.push(e.message)); await p.route(/^https?:\/\/(?!localhost)/, r => r.abort());
  await p.goto("http://localhost:8099/" + slug + ".html" + (qs || "")); await p.waitForTimeout(200);
  return {p, ctx, errs};
}
const text = (p, sel) => p.$eval(sel, e => e.textContent.trim());
const noSideScroll = p => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
try {
  for (const slug of Object.keys(PAGES)){
    const {p, ctx, errs} = await open(slug);
    t(await noSideScroll(p), slug + ": no sideways scroll at phone width");
    if (slug.endsWith("plan") || slug.includes("plan-")){
      t(await p.$$eval("#week .day", d => d.length) === 7, slug + ": week shows 7 days");
      // every combination of the selects has a week, and every week has food targets
      const sels = await p.$$eval("main select", s => s.map(x => ({id: x.id, v: [...x.options].map(o => o.value)})));
      const combos = sels.reduce((a, s) => a.flatMap(c => s.v.map(v => ({...c, [s.id]: v}))), [{}]);
      let missing = 0;
      for (const c of combos){
        const ok = await p.evaluate(c => { const el = document.getElementById("week"); el.innerHTML = "";
          for (const id in c){ const s = document.getElementById(id); s.value = c[id]; s.dispatchEvent(new Event("change")); }
          return el.querySelectorAll(".day").length === 7 && (!window.MS_BUILD || el.querySelectorAll(".food").length === 7); }, c);
        if (!ok) missing++;
      }
      t(missing === 0, slug + ": all " + combos.length + " combinations build a full week" + (missing ? " (" + missing + " missing)" : ""));
      t(/\d/.test(await p.$$eval("#fuel, #macros", e => e.map(x => x.textContent).join(" "))), slug + ": food targets show");
    }
    t(errs.length === 0, slug + ": no page errors " + errs.join(" | "));
    await ctx.close();
  }
  { // running + strength: the chosen race goes to the app, the page's own tag stays
    const {p, ctx} = await open("running-and-strength-training-plan");
    await p.selectOption("#gl", "marathon");
    const hrefs = await p.$$eval("a.goal-link", a => a.map(x => x.href));
    t(hrefs.length === 3 && hrefs.every(h => /[?&]goal=marathon/.test(h) && /[?&]src=seo-run-strength/.test(h)), "run+strength: picking Marathon sends goal=marathon with its own tag");
    await ctx.close();
  }
  { // a visitor who arrived from Instagram keeps that tag, the goal still rides along
    const ctx = await b.newContext(), p = await ctx.newPage(); await p.route(/^https?:\/\/(?!localhost)/, r => r.abort());
    await p.goto("http://localhost:8099/fueling-calculator.html?src=ig"); await p.goto("http://localhost:8099/running-and-strength-training-plan.html");
    await p.selectOption("#gl", "10k");
    const h = await p.$eval("a.go-btn", a => a.href);
    t(/src=ig/.test(h) && /goal=10k/.test(h), "run+strength: first-touch tag kept and the goal added (" + h + ")");
    await ctx.close();
  }
  { // calorie calculator: the app's math (plan.js fuel) for the default athlete
    const {p, ctx} = await open("calorie-calculator-for-runners");
    t(/^3,360/.test(await text(p, "#cal")), "calories: male, 30, 5'10\", 175 lb, 6 mi + 45 min lift = 3,360 (" + await text(p, "#cal") + ")");
    t(/^160/.test(await text(p, "#pro")) && /^55/.test(await text(p, "#fat")), "calories: protein 160 g, fat 55 g");
    await p.selectOption("#goal", "lose"); await p.waitForTimeout(50);
    const lose = parseInt((await text(p, "#cal")).replace(/,/g, ""));
    // base = 2376 - 400 = 1976, training 981 x .75 = 736 -> 2,710
    t(lose === 2710, "calories: losing weight takes 400 off and counts 75% of training (" + lose + ")");
    await p.fill("#lb", ""); await p.waitForTimeout(50);
    t(!/NaN/.test(await p.$eval("main", m => m.textContent)), "calories: an empty weight never shows NaN");
    await ctx.close();
  }
  { // carb loading: 175 lb marathon at 10 g/kg for 2 days
    const {p, ctx} = await open("carb-loading-calculator");
    t(/795/.test(await text(p, "#day")) && /2/.test(await text(p, "#days")) && /160/.test(await text(p, "#bf")), "carb loading: 175 lb marathon = 795 g a day for 2 days, 160 g breakfast");
    await p.click("#other"); await p.selectOption("#r", "5K"); await p.waitForTimeout(50);
    t(/0/.test(await text(p, "#days")), "carb loading: a 5K needs no loading days");
    await p.fill("#w", ""); await p.waitForTimeout(50);
    t(!/NaN/.test(await p.$eval("main", m => m.textContent)), "carb loading: bad weight never shows NaN");
    await ctx.close();
  }
} catch(e){ console.log("FAIL " + e.message); bad++; }
await b.close(); srv.close();
console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
