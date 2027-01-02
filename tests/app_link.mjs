// Where the website's "open Mileset" buttons go, and what the pages say a new member can connect (live page check, Jan 1, 2027).
//   node tests/app_link.mjs
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..", "home"), STORE = "https://apps.apple.com/us/app/mileset-training-nutrition/id6845660114";
const T = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".webp": "image/webp", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2"};
const srv = http.createServer((q, r) => { let p = q.url.split("?")[0]; if (p === "/") p = "/index.html"; else if (!path.extname(p)) p += ".html";
  fs.readFile(path.join(root, p), (e, b) => { r.writeHead(e ? 404 : 200, {"content-type": T[path.extname(p)] || "application/octet-stream"}); r.end(e ? "" : b); }); }).listen(8171);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const UA = {iphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1", android: "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36"};
const b = await chromium.launch();
const open = async (url, who) => { const c = await b.newContext({userAgent: UA[who], viewport: {width: 393, height: 852}, reducedMotion: "reduce"}), p = await c.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
  await p.route(/^https?:\/\/(?!localhost)/, r => r.abort()); await p.goto("http://localhost:8171" + url); return p; };
const links = p => p.$$eval("a[href]", a => a.map(x => [x.id, x.href]).filter(([, h]) => /^https:\/\/(app\.milesetapp\.com|apps\.apple\.com)\//.test(h)));
try {
  const pages = fs.readdirSync(root).filter(f => /\.html$/.test(f) && fs.readFileSync(path.join(root, f), "utf8").includes('src="/app-link.js"')).map(f => "/" + f.slice(0, -5));
  t(pages.length >= 24, pages.length + " guide, plan, calculator and comparison pages load app-link.js");
  for (const u of pages){ const i = await open(u + "?src=ig", "iphone"), a = await open(u, "android"), li = await links(i), la = await links(a);
    const web = li.filter(([id]) => id !== "handoff");
    t(web.length > 0 && web.every(([, h]) => h === STORE) && !i.errs.length, u + " on an iPhone: every button opens the App Store " + i.errs);
    t(la.length === li.length && la.every(([, h]) => h.startsWith("https://app.milesetapp.com/?src=") || (u === "/pricing" && h === STORE)) && !a.errs.length, u + " anywhere else: the web app, with the page's tag " + a.errs); await i.context().close(); await a.context().close(); }
  { const p = await open("/race-pace-calculator", "iphone"); t(/^https:\/\/app\.milesetapp\.com\/\?src=calc-pace.*goal=/.test(await p.$eval("#handoff", a => a.href)), "race pace: the result still goes along to the web app"); await p.context().close(); }
  { const p = await open("/5k-plan-for-beginners", "iphone"); t((await links(p)).every(([, h]) => /src=5k-first4/.test(h)), "5K page: its sign-up test is left alone"); await p.context().close(); }
  { const p = await open("/triathlon-training-plan", "android"), goals = () => p.$$eval("a.goal-link", a => [...new Set(a.map(x => new URL(x.href).searchParams.get("goal")))].join()); t(await goals() === "tri_olympic", "triathlon buttons carry the distance"); await p.selectOption("#gl", "tri_half"); t(await goals() === "tri_half", "and follow the one picked"); await p.context().close();
    const i = await open("/triathlon-training-plan", "iphone"); await i.selectOption("#gl", "tri_half"); t((await links(i)).every(([, h]) => h === STORE) && !i.errs.length, "on an iPhone the App Store link stays clean"); await i.context().close(); }
  for (const u of ["/", "/get-the-app", "/founder", "/how-it-works", "/whats-new"]){ const p = await open(u, "iphone"); await p.evaluate(() => scrollTo(0, document.body.scrollHeight)); await p.waitForTimeout(500);
    const r = await p.evaluate(() => { const s = document.querySelector("#stk"), on = s && s.classList.contains("show") ? s.getBoundingClientRect().top : innerHeight; const last = Math.max(...[...document.querySelectorAll("footer a, footer summary, footer span")].filter(e => e.checkVisibility({contentVisibilityAuto: true}) && !(e.closest("details:not([open])") && !e.closest("summary"))).map(e => e.getBoundingClientRect().bottom)); return [Math.round(last), Math.round(on)]; });
    t(r[0] <= r[1], u + ": the red button never covers the last footer line " + r); await p.context().close(); }
  const src = f => fs.readFileSync(path.join(root, f), "utf8"), all = [...fs.readdirSync(root).filter(f => /\.html$/.test(f)), "llms.txt"];
  t(!all.some(f => /No download|Strava, one more connected|Garmin, Strava and Apple Health/.test(src(f))), "no page says No download or promises Strava to new members");
  for (const f of ["runna-alternative-with-food-tracking.html", "strava-plus-nutrition.html", "training-app-with-food-tracking.html"]) t((src(f).match(/recovery from Garmin\. Data from Strava, Apple Health, WHOOP and Oura never goes to it\./g) || []).length === 2, f + ": says what the coach reads, in the page and for search engines");   // tests/coach_data_out.mjs holds the server to it
  t((fs.readFileSync(path.join(root, "..", "privacy.html"), "utf8").match(/<strong>Friends and clubs/g) || []).length === 1, "privacy: Friends and clubs once");
  { const src = fs.readFileSync(path.join(root, "triathlon-training-plan.html"), "utf8"), T = JSON.parse(src.match(/^var T=(\[.*\]);$/m)[1]), W = JSON.parse(src.match(/^var W=(\{.*\});$/m)[1]), off = new Set();   // tools/seo-tri-weeks.mjs
    for (const w of Object.values(W)) for (const s of w[2].flat()){ const st = s[3].map(i => T[i]); if (!/^Bike intervals/.test(T[s[1]])) continue;
      const sum = st.reduce((n, x) => { const r = /(\d+) × (\d+) min.*?(\d+) min easy/.exec(x), c = /^(?:Warm up|Cool down)? ?(\d+) min/.exec(x); return n + (r ? r[1] * r[2] + (r[1] - 1) * r[3] : c ? +c[1] : NaN); }, 0); if (sum !== s[2]) off.add(T[s[1]] + " = " + sum); }
    t(!off.size, "triathlon: each interval ride's steps add up to its title " + [...off].slice(0, 4)); }
  { const p = await open("/hyrox-training-plan", "android"); await p.fill("#lb", "175"); t(/Rest day2,380 cal/.test((await p.textContent("#fuel")).replace(/\s+/g, " ")), "a 175 lb rest day is 2,380 calories, as in the calculator"); await p.context().close(); }
} catch(e){ console.log("FAIL " + e.stack); bad++; }
await b.close(); srv.close(); console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
