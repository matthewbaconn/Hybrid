// The facts people and answer engines look up (Jan 1, 2027): /pricing, /devices and /mileset-vs-bevel. Each has its own title,
// description, address, one H1, a place in the sitemap and llms.txt, links in from older pages, question data that matches the page,
// its own ?src=, and fits a phone. Older pages no longer say Mileset is browser only. The Free and Pro numbers are in promises.mjs.
//   node tests/seo_facts.mjs        (CHROME=/path/to/chrome if Playwright's browser isn't installed; SHOTS=<dir> saves pictures)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import {fileURLToPath} from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), home = f => fs.readFileSync(path.join(root, "home", f), "utf8").replace(/\r\n/g, "\n");
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const strip = s => s.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const STORE = "https://apps.apple.com/us/app/mileset-training-nutrition/id6845660114";
const PAGES = {pricing: "pricing", devices: "devices", "mileset-vs-bevel": "cmp-bevel"}, map = home("sitemap.xml"), llms = home("llms.txt");
const firstTouch = s => (s.match(/<script>\/\* First-touch source[\s\S]*?<\/script>/) || [""])[0], ref = firstTouch(home("fueling-calculator.html"));
const old = fs.readdirSync(path.join(root, "home")).filter(f => /\.html$/.test(f) && !PAGES[f.slice(0, -5)]);
const nodes = s => [...s.matchAll(/ld\+json">([\s\S]*?)<\/script>/g)].flatMap(m => { const j = JSON.parse(m[1]); return j["@graph"] || [j]; });
for (const [slug, src] of Object.entries(PAGES)){
  const s = home(slug + ".html"), url = "https://milesetapp.com/" + slug, title = (s.match(/<title>([^<]*)</) || [])[1] || "", desc = (s.match(/<meta name="description" content="([^"]*)"/) || [])[1] || "", g = nodes(s), pg = g.find(x => x["@type"] === "WebPage"), faq = g.find(x => x["@type"] === "FAQPage");
  t(title.length >= 20 && title.length <= 62 && desc.length >= 80 && desc.length <= 170, slug + ": title and description lengths (" + title.length + ", " + desc.length + ")");
  t(s.includes('<link rel="canonical" href="' + url + '">') && !/noindex/.test(s) && (s.match(/<h1[\s>]/g) || []).length === 1, slug + ": its own address, can be indexed, one H1");
  t(llms.includes(url + ")") && old.some(f => home(f).includes('href="/' + slug + '"')), slug + ": in llms.txt and linked from an older page");
  const day = (s.match(/<time datetime="([\d-]+)">/) || [])[1];
  t(pg && pg.name === title && pg.description === desc && pg.dateModified === day && map.includes("<loc>" + url + "</loc><lastmod>" + day), slug + ": page data, the date people see and the sitemap agree (" + day + ")");
  const qs = [...s.slice(s.indexOf("<h2>FAQ</h2>")).matchAll(/<h3>([\s\S]*?)<\/h3>\s*<p[^>]*>([\s\S]*?)<\/p>/g)];
  t(faq && qs.length === faq.mainEntity.length && faq.mainEntity.every((q, i) => q.name === strip(qs[i][1]) && q.acceptedAnswer.text === strip(qs[i][2])), slug + ": question data matches the " + qs.length + " questions on the page");
  t([...s.matchAll(/href="(https:\/\/app\.milesetapp\.com\/[^"]*)"/g)].every(m => m[1].endsWith("?src=" + src)) && firstTouch(s) === ref, slug + ": every app link says ?src=" + src + " and keeps the first source");
  t(!/aggregateRating|"review"/.test(s) && [...s.matchAll(/href="\/([a-z0-9-]+)"/g)].every(m => m[1] === "privacy" || fs.existsSync(path.join(root, "home", m[1] + ".html"))), slug + ": no rating data, and every link goes to a real page");
}
t(home("pricing.html").includes(STORE), "pricing: links the App Store page");
const all = [...old, "llms.txt"].map(f => [f, home(f)]);
t(!all.some(([, s]) => /Do I need to download anything\?[^?]{0,80}No\. Mileset runs on any phone from the browser/.test(s)), "no page answers \"do I need to download anything\" without the App Store");
t(!all.some(([, s]) => /spots? (are|is) temporarily full|when a spot opens/i.test(s)), "no page says spots are full");
t(!/Safari, tap Share|early demo|planned\.|30 food reads|when a spot opens/.test(fs.readFileSync(path.join(root, "README.md"), "utf8")), "README: none of the demo's old facts");
const P = 8171, srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]).slice(1) || "index.html"; if (!/\./.test(p)) p += ".html"; fs.readFile(path.join(root, "home", p), (e, b) => { r.writeHead(e ? 404 : 200, {"content-type": {".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml"}[path.extname(p)] || "application/octet-stream"}); r.end(e ? "" : b); }); }).listen(P);
const b = await chromium.launch(process.env.CHROME ? {executablePath: process.env.CHROME} : {});
try { for (const slug of Object.keys(PAGES)) for (const w of [320, 393, 1280]) for (const theme of ["light", "dark"]){
  const c = await b.newContext({viewport: {width: w, height: 852}, colorScheme: theme, deviceScaleFactor: process.env.SHOTS ? 2 : 1}), p = await c.newPage(), errs = []; p.on("pageerror", e => errs.push(e.message)); await p.route(/^https?:\/\/(?!localhost)/, r => r.abort());
  await p.goto("http://localhost:" + P + "/" + slug); await p.waitForTimeout(150);
  t(!errs.length && await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), slug + " fits at " + w + ", " + theme + " " + errs);
  if (process.env.SHOTS && w > 320){ fs.mkdirSync(process.env.SHOTS, {recursive: true}); await p.screenshot({path: path.join(process.env.SHOTS, slug + "-" + w + "-" + theme + ".png"), fullPage: true}); }
  await c.close(); } } finally { await b.close(); srv.close(); }
console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
