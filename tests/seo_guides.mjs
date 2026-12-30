// Training guide pages (Dec 18, 2026, tools/seo-guides.mjs): each page is exactly what the generator makes from plan.js today,
// has its own title, description, canonical, sitemap entry, one H1, its own ?src= on every app link, the shared first-touch
// script, FAQ structured data matching the visible FAQ, a link from at least one older page, and on a phone: no page errors,
// no sideways scroll, a full sample week where there is one. Nothing leaves the machine.
//   node tests/seo_guides.mjs        (CHROME=/path/to/chrome if Playwright's browser isn't installed)
import {chromium} from "playwright";
import {spawnSync} from "node:child_process"; import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import os from "node:os";
import {execFileSync} from "node:child_process"; import {fileURLToPath} from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const home = f => fs.readFileSync(path.join(root, "home", f), "utf8").replace(/\r\n/g, "\n");
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const PAGES = {
  "hybrid-training-plan": "seo-hybrid-plan",
  "strength-training-for-runners": "seo-strength-runners",
  "run-or-lift-first": "seo-run-or-lift",
  "how-long-to-train-for-hyrox": "seo-hyrox-weeks",
  "lose-weight-marathon-training": "seo-lose-marathon",
  "running-and-lifting-app": "seo-run-lift-app",
};
const WEEK = ["hybrid-training-plan", "strength-training-for-runners", "how-long-to-train-for-hyrox"];
const strip = s => s.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const firstTouch = s => (s.match(/<script>\/\* First-touch source[\s\S]*?<\/script>/) || [""])[0];
const refScript = firstTouch(home("fueling-calculator.html")), sitemap = home("sitemap.xml"), llms = home("llms.txt");
const others = fs.readdirSync(path.join(root, "home")).filter(f => f.endsWith(".html") && !Object.keys(PAGES).includes(f.slice(0, -5)));

// the committed pages are what the generator makes now (run it on a copy, compare)
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "guides-"));
  fs.mkdirSync(path.join(tmp, "home")); fs.mkdirSync(path.join(tmp, "tools"));
  for (const f of ["plan.js", "tools/seo-guides.mjs", "home/5k-plan-for-beginners.html", "home/fueling-calculator.html"]) fs.copyFileSync(path.join(root, f), path.join(tmp, f));
  execFileSync(process.execPath, [path.join(tmp, "tools", "seo-guides.mjs")], {stdio: "ignore"});
  for (const slug of Object.keys(PAGES))
    t(fs.readFileSync(path.join(tmp, "home", slug + ".html"), "utf8").replace(/\r\n/g, "\n") === home(slug + ".html"), slug + ": matches tools/seo-guides.mjs (re-run it after a change to plan.js)");
  fs.rmSync(tmp, {recursive: true, force: true});
}

for (const [slug, src] of Object.entries(PAGES)){
  const s = home(slug + ".html");
  const title = (s.match(/<title>([^<]*)<\/title>/) || [])[1] || "";
  t(title.length >= 20 && title.length <= 62, slug + ": title 20 to 62 characters (" + title.length + ")");
  t(/<meta name="description" content="[^"]{80,170}">/.test(s), slug + ": has an 80 to 170 character description");
  t(s.includes('<link rel="canonical" href="https://milesetapp.com/' + slug + '">'), slug + ": canonical is its own address");
  t(sitemap.includes("<loc>https://milesetapp.com/" + slug + "</loc>"), slug + ": in the sitemap");
  t(llms.includes("https://milesetapp.com/" + slug + ")"), slug + ": in llms.txt");
  t((s.match(/<h1[\s>]/g) || []).length === 1, slug + ": one H1");
  const links = [...s.matchAll(/href="(https:\/\/app\.milesetapp\.com\/[^"]*)"/g)].map(m => new URL(m[1].replace(/&amp;/g, "&")));
  t(links.length >= 2 && links.every(u => u.searchParams.get("src") === src), slug + ": every app link carries ?src=" + src + " (" + links.length + ")");
  t(firstTouch(s) === refScript && refScript.length > 100, slug + ": shared first-touch source script, unchanged");
  t(!/#(34D399|A3E635|22C55E|10B981|4ADE80|16A34A)/i.test(s), slug + ": no green");
  t(!/undefined|NaN/.test(strip(s.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ""))), slug + ": no undefined or NaN in the text");
  t(!s.includes('href="/privacy.html"'), slug + ": privacy link skips the redirect");
  const at = s.indexOf("<h2>FAQ</h2>"), rest = at < 0 ? "" : s.slice(at + 12), end = rest.search(/<h2|<\/section>|<footer/);
  const qs = [...(end < 0 ? rest : rest.slice(0, end)).matchAll(/<h3>([\s\S]*?)<\/h3>\s*<p[^>]*>([\s\S]*?)<\/p>/g)];
  let ld = null; try { ld = JSON.parse(s.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]); } catch(e){}
  const fp = ld && (ld["@graph"] || []).find(x => x["@type"] === "FAQPage");
  t(!!fp && qs.length >= 3 && fp.mainEntity.length === qs.length && fp.mainEntity.every((q, i) => q.name === strip(qs[i][1]) && q.acceptedAnswer.text === strip(qs[i][2])),
    slug + ": FAQ structured data matches the " + qs.length + " visible questions");
  const art = ld && (ld["@graph"] || []).find(x => x["@type"] === "Article"), shown = (s.match(/<time datetime="(\d{4}-\d\d-\d\d)">/) || [])[1];
  t(!!art && art.dateModified === shown && art.datePublished <= art.dateModified && /Mileset/.test(art.author.name), slug + ": the date and author search engines read are the ones on the page (" + shown + ")");
  const bc = ld && (ld["@graph"] || []).find(x => x["@type"] === "BreadcrumbList");
  t(!!bc && bc.itemListElement.length === 2 && bc.itemListElement[1].item === "https://milesetapp.com/" + slug, slug + ": breadcrumb names the page");
  t(others.some(f => home(f).includes('href="/' + slug + '"')), slug + ": linked from at least one older page");
  for (const m of s.matchAll(/href="\/([a-z0-9-]+)"/g))
    if (!fs.existsSync(path.join(root, "home", m[1] + ".html")) && !["privacy"].includes(m[1])) t(false, slug + ": link /" + m[1] + " goes to a page that exists");
}

const types = {".html": "text/html", ".js": "text/javascript", ".png": "image/png", ".jpg": "image/jpeg", ".css": "text/css"};
const srv = http.createServer((q, r) => { const p = path.join(root, "home", decodeURIComponent(q.url.split("?")[0]));
  fs.readFile(p, (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(8098);
const b = await chromium.launch(process.env.CHROME ? {executablePath: process.env.CHROME} : {});
try {
  for (const slug of Object.keys(PAGES)){
    const ctx = await b.newContext({viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true}), p = await ctx.newPage(), errs = [];
    p.on("pageerror", e => errs.push(e.message)); await p.route(/^https?:\/\/(?!localhost)/, r => r.abort());
    await p.goto("http://localhost:8098/" + slug + ".html"); await p.waitForTimeout(200);
    t(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), slug + ": no sideways scroll at phone width");
    if (WEEK.includes(slug)) t(await p.$$eval("#week .day", d => d.length) === 7, slug + ": sample week shows 7 days");
    t(errs.length === 0, slug + ": no page errors " + errs.join(" | "));
    await ctx.close();
  }
} finally { await b.close(); srv.close(); }
// Dec 21: the worked food numbers on the calculator and food pages (tests/seo_answers.mjs), in the same check
if (spawnSync(process.execPath, [path.join(root, "tests/seo_answers.mjs")], {stdio: "inherit"}).status !== 0) bad++;
// Dec 22: the sign-up line at the top of the pages, page data and dates, and the new tables (tests/seo_overnight.mjs)
if (spawnSync(process.execPath, [path.join(root, "tests/seo_overnight.mjs")], {stdio: "inherit"}).status !== 0) bad++;
console.log(bad ? bad + " failed" : "all guide page checks pass");
process.exit(bad ? 1 : 0);
