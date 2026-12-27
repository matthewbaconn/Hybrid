// The worked numbers in the page text (Dec 21, 2026, tools/seo-answers.mjs) are what the generator makes from plan.js today,
// match what the calorie calculator itself shows for the same person, and match the numbers written into the FAQ answer. Also: no
// page says Wahoo links directly while the app only gets it through Strava, and the FAQ data search engines read is the FAQ on the page.
//   node tests/seo_answers.mjs        (CHROME=/path/to/chrome if Playwright's browser isn't installed)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import {execFileSync} from "node:child_process"; import {fileURLToPath} from "node:url";
import {BLOCKS, render, targets, MAN, WOMAN, DAYS, FIVEK, GOALS, perMile, perKm, RUNWEEK, RUNRACES} from "../tools/seo-answers.mjs";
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
t(RUNWEEK[2].flat().filter(x => x[0] !== "lift").reduce((a, x) => a + x[2], 0) === RUNWEEK[0] && RUNWEEK[2].flat().filter(x => x[0] === "lift").length === 3 && RUNRACES.length === 4, "running plan table: the runs add up to the week's miles, with 3 lifts");
t(Object.values(BLOCKS).flatMap(Object.values).every(h => ["small", "b", "td", "tr", "table", "p", "h2", "h3"].every(x => (h.match(new RegExp("<" + x + "[ >]", "g")) || []).length === (h.match(new RegExp("</" + x + ">", "g")) || []).length)), "every table and paragraph the generator writes is closed properly");
t(!fs.readdirSync(path.join(root, "home")).some(f => /\.html$/.test(f) && /"operatingSystem": ?"[^"]*Android/.test(home(f))), "no page tells search engines there is an Android app");
// Dec 23: the 5K table is the page's own plan, and every line of the pace chart adds back up to its goal time
t(FIVEK.length === 4 && FIVEK.every(w => Math.abs(w.easy + w.fastMi + w.long - w.total) < .01), "5K table: weeks 1 to 4, and each week's runs add up to the plan's weekly miles");
{ // test 5k-first4: weeks 5 to 8 are not hidden in the page, they are not in it at all
  const s = home("5k-plan-for-beginners.html"), W = JSON.parse(s.match(/var W=(\{.*\});/)[1]);
  t(Object.keys(W).length === 72 && Object.keys(W).every(k => /-[1-4]$/.test(k)) && !/Sharpener|Race day · 5K|5K-pace|"Peak"|"Race week"/.test(s), "5K page: no session from weeks 5 to 8 anywhere in the source");
}
t(FIVEK.every((w, i) => !i || !w.long || !FIVEK[i - 1].long || w.long - FIVEK[i - 1].long <= 2), "5K table: the long run never grows by more than 2 miles, as the page says");
t(GOALS.every(([, km, ts]) => ts.every(s => Math.abs(perKm(km, s) * km - s) <= km / 2 + 1e-6 && Math.abs(perMile(km, s) * km / 1.609344 - s) <= km / 1.609344 / 2 + 1e-6)), "pace chart: each pace times the distance gives the goal time, within the rounding");
{ // the marathon page says "the exact week the Mileset marathon plan builds", so its sample weeks have to be what plan.js builds today
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "weeks-")), pages = ["5k-plan-for-beginners", "marathon-plan-with-lifting", "running-and-strength-training-plan"];
  for (const d of ["tools", "home"]) fs.mkdirSync(path.join(tmp, d));
  for (const f of ["plan.js", "tools/seo-weeks.mjs", ...pages.map(x => "home/" + x + ".html")]) fs.copyFileSync(path.join(root, f), path.join(tmp, f));
  execFileSync(process.execPath, [path.join(tmp, "tools/seo-weeks.mjs")]);
  for (const x of pages) t(fs.readFileSync(path.join(tmp, "home", x + ".html"), "utf8").replace(/\r\n/g, "\n") === home(x + ".html"), x + ": the sample weeks match the plan builder (re-run tools/seo-weeks.mjs after a change to plan.js)");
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
  await p.goto("http://localhost:8097/race-pace-calculator.html");
  const mmss = x => Math.floor(x / 60) + ":" + String(x % 60).padStart(2, "0");
  for (const [name, km, ts] of GOALS){
    await p.selectOption("#d", String(km));
    for (const s of ts){ await p.evaluate(v => { const set = (i, x) => { const e = document.getElementById(i); e.value = x; e.dispatchEvent(new Event("input", {bubbles: true})); }; set("th", Math.floor(v / 3600)); set("tm", Math.floor(v % 3600 / 60)); set("ts", v % 60); }, s); await p.waitForTimeout(20);
      const got = await p.evaluate(() => ["omi", "okm"].map(i => document.getElementById(i).textContent.replace(/[^0-9:]/g, "")));
      t(got[0] === mmss(perMile(km, s)) && got[1] === mmss(perKm(km, s)), name + " in " + s + " s: the calculator shows the chart's paces (" + got.join(", ") + ")"); }
  }
  for (const f of ["running-and-strength-training-plan", "5k-plan-for-beginners", "race-pace-calculator", "hybrid-training-plan", "run-or-lift-first", "how-long-to-train-for-hyrox", "hyrox-pace-calculator", "calorie-calculator-for-runners", "training-app-with-food-tracking", "index"]){
    await p.goto("http://localhost:8097/" + f + ".html"); await p.waitForTimeout(200);
    t(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), f + ": no sideways scroll at phone width");
  }
  await p.goto("http://localhost:8097/5k-plan-for-beginners.html"); await p.waitForTimeout(200);
  const chips = () => p.$$eval("#wk button", b => b.map(x => x.textContent + (x.getAttribute("aria-pressed") === "true" ? "*" : "")).join(" "));
  t(await chips() === "1* 2 3 4 5 to 8", "5K page: weeks 1 to 4, then one button for the rest (" + await chips() + ")");
  await p.click("#wk button:last-child"); const gate = await p.evaluate(() => ({h: document.getElementById("wt").textContent, a: document.querySelector("#week a").href, b: document.querySelector("#week a").textContent, days: document.querySelectorAll("#week .day").length, twice: document.getElementById("rest").offsetHeight > 0}));
  t(gate.days === 0 && !gate.twice && /in the app/.test(gate.h) && gate.b === "Sign up to get the rest" && /src=5k-first4&goal=5k$/.test(gate.a), "5K page: weeks 5 to 8 open the sign-up button " + JSON.stringify(gate));
  await p.click("#wk button:nth-child(4)"); t(await p.$$eval("#week .day", d => d.length) === 7 && await chips() === "1 2 3 4* 5 to 8", "5K page: going back to week 4 shows its seven days");
} finally { await b.close(); srv.close(); }
console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
