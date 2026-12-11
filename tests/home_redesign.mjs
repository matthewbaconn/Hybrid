// milesetapp.com homepage redesign (Dec 2, 2026; Matthew: "smoother, cleaner, faster ... a legit app website",
// ambassadors get a spot on the website, a section for businesses). Checks: every app link has its own ?src= tag and
// the plan buttons carry go=plan; no hybrdrunning.com link; no green; the first view stays light (no eager screenshot,
// self-hosted subset font under 60 KB); Ambassadors and Partners show "coming soon" with no names while the data files
// are empty, and show names only from those files, as text (a name with HTML in it stays text).
//   CHROME=/path/to/chromium node tests/home_redesign.mjs
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..", "home");
const H = fs.readFileSync(path.join(root, "index.html"), "utf8");
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };

const hrefs = [...H.matchAll(/href="([^"]+)"/g)].map(m => m[1].replace(/&amp;/g, "&"));
const app = hrefs.filter(h => h.startsWith("https://app.milesetapp.com/")).map(h => new URL(h));
t(app.length >= 15 && app.every(u => u.searchParams.get("src")), "every app link has a ?src= tag (" + app.length + ")");
const srcs = app.map(u => u.searchParams.get("src") + "|" + (u.searchParams.get("goal") || ""));
t(new Set(srcs).size === srcs.length || srcs.filter(s => s === "home|").length <= 2, "app links are told apart by tag or goal");
t(app.filter(u => u.searchParams.get("src") !== "home" || u.searchParams.get("go")).every(u => u.searchParams.get("go") === "plan"), "plan buttons carry go=plan (the footer one is Build my free plan, src=home-footer-cta)");
const ok = /^(5k|10k|half|marathon|50k|hyrox|tri_sprint|tri_olympic|tri_half|tri_full|swim|bike|fitness|fit-(lose|maintain|gain))$/;
const chips = app.filter(u => u.searchParams.get("src") === "home-goal");
t(chips.length >= 12 && chips.every(u => ok.test(u.searchParams.get("goal") || "")), "every goal button carries a goal the app picks up (" + chips.length + ")");
// api/worker.js sends /icon-*, /apple-touch-icon*, /brand/ and /privacy.html on milesetapp.com to the app's folder, not
// home/, so a homepage file at one of those paths shows broken on the live site (the logo did, Dec 2).
const local = [...H.matchAll(/(?:src|href)="([^"#:]+)"/g)].map(m => m[1].replace(/^\.?\//, "")).filter(x => !/^mailto/.test(x));
// Dec 7: the shared app icons (apple-touch-icon.png, icon-*.png at the repo root) may be linked on purpose; only a file that
// exists in home/ but not at the root would show broken
const shared = local.map(x => x.replace(/\?.*$/, "")).filter(x => /^(brand\/|icon-|apple-touch-icon)/.test(x) && !fs.existsSync(path.join(root, "..", x)));
t(shared.length === 0, "no homepage file sits at a path the live site serves from the app folder (" + shared.join(", ") + ")");
t(local.filter(x => /\.(png|webp|jpg|svg|woff2)$/.test(x)).every(x => fs.existsSync(path.join(root, x))), "every homepage image and font file exists in home/");
t(!/hybrdrunning\.com/i.test(H), "no hybrdrunning.com link");
t(!/#34D399|#A3E635|#22C55E|#10B981/i.test(H), "no green in the palette");
t(!/<img[^>]+\.(jpg|webp)"[^>]*>/.test(H.replace(/<img[^>]+loading="lazy"[^>]*>/g, "")), "every screenshot is lazy-loaded");
const font = fs.statSync(path.join(root, "fonts/archivo.woff2")).size;
t(font < 60 * 1024 && /url\(\/fonts\/archivo\.woff2\)/.test(H) && fs.existsSync(path.join(root, "fonts/archivo-OFL.txt")), "self-hosted Archivo subset (" + Math.round(font / 1024) + " KB) with its license");
t(!/fonts\.googleapis|fonts\.gstatic/.test(H), "no Google Fonts request on the homepage");
// Dec 6: 45 KB -> 52 KB. The page now carries the light-mode colours and the "New in Mileset" cards inline, so its first view still
// needs no extra stylesheet request; the page is still one small file (about 12 KB over the wire).
// Dec 6 (proof section): 52 KB -> 62 KB for the press line, live count, quotes block and the 5-question FAQ with its JSON-LD (no new request).
t(H.length < 62000, "homepage HTML stays under 62 KB (" + H.length + ")");
const isans = fs.statSync(path.join(root, "fonts/instrument-sans.woff2")).size;
t(isans < 60 * 1024 && /url\(\/fonts\/instrument-sans\.woff2\)/.test(H) && fs.existsSync(path.join(root, "fonts/instrument-sans-OFL.txt")), "self-hosted Instrument Sans subset (" + Math.round(isans / 1024) + " KB) with its license, preloaded");
t(/rel="preload" href="\/fonts\/instrument-sans\.woff2"/.test(H), "the text font is preloaded, the number font loads when used");
// Dec 6: the light set is keyed on html[data-theme] (set in <head> from the device or the Light/Dark/System switch, theme.js)
t(/\[data-theme=light\]\{color-scheme:light;--bg:/.test(H) && /:root\{color-scheme:dark;--bg:#0A0B0F/.test(H) && /localStorage\.getItem\("hy-theme"\)[^<]*prefers-color-scheme: light/.test(H.slice(0, 900)),
  "the homepage has a light set (html[data-theme], chosen before the first paint) with dark as the default");
t(/--bg:#0A0B0F/.test(H) && /--red:#BE383E/.test(H) && !/#140A0B/.test(H), "the new palette: page #0A0B0F, Mileset red #BE383E, no old maroon-tinted page");
t(!/--easy:#22D3EE|#FACC15|#FF6FB5/i.test(H), "the old cyan, yellow and pink workout colours are gone");
t(!/(#C97B5A|--z4)/i.test(H) , "no orange from the app's palette (it never sits next to the purple long run)");
for (const f of ["ambassadors.json", "founding/partners.json"]){
  const j = JSON.parse(fs.readFileSync(path.join(root, f), "utf8")); const list = j.ambassadors || j.partners;
  t(Array.isArray(list), f + " is a list the page can read");
}

const types = {".html": "text/html", ".json": "application/json", ".woff2": "font/woff2", ".png": "image/png", ".webp": "image/webp", ".jpg": "image/jpeg"};
let amb = null, part = null;
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  if (p === "/ambassadors.json" && amb) { r.writeHead(200, {"content-type": "application/json"}); return r.end(JSON.stringify(amb)); }
  if (p === "/founding/partners.json" && part) { r.writeHead(200, {"content-type": "application/json"}); return r.end(JSON.stringify(part)); }
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(8097);
const b = await chromium.launch(process.env.CHROME ? {executablePath: process.env.CHROME} : {});
async function open(w){
  const ctx = await b.newContext({viewport: {width: w, height: 844}}), p = await ctx.newPage(), errs = [];
  p.on("pageerror", e => errs.push(e.message));
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => r.fulfill({json: {left: 82}, headers: {"Access-Control-Allow-Origin": "*"}}));
  await p.route(/app\.milesetapp\.com\/brand/, r => r.fulfill({status: 204}));
  await p.goto("http://localhost:8097/index.html"); await p.waitForTimeout(700); return {ctx, p, errs};
}
try {
  let {ctx, p, errs} = await open(390);
  t(errs.length === 0, "no script errors (" + errs.join("; ") + ")");
  t(/82 spots left/.test(await p.locator("#fspots").innerText()), "Founding 100 count comes from the API");
  t(await p.locator("#ambassadors").isHidden() && await p.locator("#ambwall .slot.taken").count() === 0, "no ambassadors yet: ambassador section hidden, no names");
  t(await p.locator("#partners").isHidden(), "no partners yet: partner section hidden");
  t(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "nothing overflows sideways on a phone");
  await p.click("#menubtn"); t(await p.locator("#links").isVisible(), "phone menu opens");
  await p.keyboard.press("Escape"); t(!(await p.locator("#links").isVisible()), "Escape closes it");
  await ctx.close();

  amb = {ambassadors: [{name: "Sam Rivera", sport: "Marathon"}, {name: "<img src=x onerror=alert(1)>"}]};
  part = {partners: [{name: "Vero Run Club", kind: "club", slug: "vero-run-club", city: "Vero Beach, FL"}, {name: "Bad", slug: "../x"}]};
  ({ctx, p, errs} = await open(1280));
  t(!(await p.locator("#ambassadors").isHidden()) && await p.locator("#ambwall .slot.taken").count() === 2 && (await p.locator("#ambwall .slot.taken").first().innerText()).includes("Sam Rivera"), "ambassadors from the data file unhide section and take the first spots");
  t(await p.locator("#ambwall img").count() === 0 && (await p.locator("#ambwall").innerText()).includes("<img"), "a name with HTML in it stays text");
  t(!(await p.locator("#partners").isHidden()) && await p.locator("#plist a").count() === 1 && await p.locator("#plist a").getAttribute("href") === "/founding/vero-run-club", "partners unhide section and link to their Founding page; a bad slug is skipped");
  t(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "nothing overflows sideways on desktop");
  await ctx.close();
} catch(e){ t(false, "test crashed: " + e.message); }
await b.close(); srv.close();
console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
