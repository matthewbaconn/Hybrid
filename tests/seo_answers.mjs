// The worked numbers in the page text (Dec 21, 2026, tools/seo-answers.mjs) are what the generator makes from plan.js today,
// match what the calorie calculator itself shows for the same person, and match the numbers written into the FAQ answer. Also: no
// page says Wahoo links directly while the app only gets it through Strava, and the FAQ data search engines read is the FAQ on the page.
//   node tests/seo_answers.mjs        (CHROME=/path/to/chrome if Playwright's browser isn't installed)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import {fileURLToPath} from "node:url";
import {BLOCKS, render, targets, MAN, WOMAN, DAYS} from "../tools/seo-answers.mjs";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), home = f => fs.readFileSync(path.join(root, "home", f), "utf8").replace(/\r\n/g, "\n");
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
for (const [f, b] of Object.entries(BLOCKS)) t(render(home(f), b) === home(f), f + ": tables match tools/seo-answers.mjs (re-run it after a change to plan.js)");
const n = x => x.toLocaleString("en-US"), calc = home("calorie-calculator-for-runners.html"), at = calc.indexOf("How many calories should a runner eat a day?</h3>");
t(at > 0 && [targets(MAN, 0, 0), targets(MAN, 6, 45), targets(WOMAN, 0, 0), targets(WOMAN, 6, 45)].every(x => calc.slice(at, at + 520).includes(n(x.cal))), "calculator: the FAQ answer uses the same four numbers");
const strip = s => s.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&#x27;/g, "'").replace(/\s+/g, " ").trim();
for (const f of ["runna-alternative-with-food-tracking.html", "strava-plus-nutrition.html", "training-app-with-food-tracking.html"]){   // get-the-app.html: its Wahoo line follows after #766, which edits next to it
  const s = home(f), vis = [...s.matchAll(/<details[^>]*><summary>([\s\S]*?)<\/summary><p>([\s\S]*?)<\/p><\/details>/g)];
  const fp = [...s.matchAll(/ld\+json">([\s\S]*?)<\/script>/g)].flatMap(m => { const j = JSON.parse(m[1]); return j["@graph"] || [j]; }).find(x => x["@type"] === "FAQPage");
  t(!!fp && vis.length === fp.mainEntity.length && fp.mainEntity.every((q, i) => q.name === strip(vis[i][1]) && q.acceptedAnswer.text === strip(vis[i][2])), f + ": FAQ data matches the " + vis.length + " questions on the page");
  t(!/<b>Wahoo<\/b>|Wahoo links directly/.test(s), f + ": Wahoo is described as coming through Strava");
}
const srv = http.createServer((q, r) => { fs.readFile(path.join(root, "home", decodeURIComponent(q.url.split("?")[0])), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": /css/.test(q.url) ? "text/css" : "text/html"}); r.end(b); }); }).listen(8097);
const b = await chromium.launch(process.env.CHROME ? {executablePath: process.env.CHROME} : {});
try {
  const ctx = await b.newContext({viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true}), p = await ctx.newPage(); await p.route(/^https?:\/\/(?!localhost)/, r => r.abort());
  await p.goto("http://localhost:8097/calorie-calculator-for-runners.html");
  for (const who of [MAN, WOMAN]){
    await p.selectOption("#sex", who.sex); await p.fill("#lb", String(who.weight)); await p.fill("#ft", "5"); await p.fill("#in", String(who.heightIn - 60));
    for (const [label, mi, lift] of DAYS){
      await p.fill("#mi", String(mi)); await p.fill("#lift", String(lift)); await p.waitForTimeout(30);
      const got = await p.evaluate(() => ["cal", "pro", "carb", "fat"].map(i => parseInt(document.getElementById(i).textContent.replace(/,/g, "")))), x = targets(who, mi, lift);
      t(got.join() === [x.cal, x.pro, x.carb, x.fat].join(), who.weight + " lb, " + label + ": the calculator shows the table's numbers (" + got.join(" / ") + ")");
    }
  }
  for (const f of ["calorie-calculator-for-runners", "training-app-with-food-tracking", "index"]){
    await p.goto("http://localhost:8097/" + f + ".html"); await p.waitForTimeout(200);
    t(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), f + ": no sideways scroll at phone width");
  }
} finally { await b.close(); srv.close(); }
console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
