// HYROX and carb loading calculator upgrades (Dec 21, 2026, from the launch wording approved Dec 10): division weights, example
// splits for a goal, km/miles, pace from a 5K; race buttons, lb/kg, a plan for each day with example meals.
//   node tests/launch_calcs.mjs
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import {createRequire} from "node:module";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..", "home"), H = createRequire(import.meta.url)("../home/hyrox-math.js");
const T = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2"};
const srv = http.createServer((q, r) => { let p = q.url.split("?")[0]; if (!path.extname(p)) p += ".html"; fs.readFile(path.join(root, p), (e, b) => { r.writeHead(e ? 404 : 200, {"content-type": T[path.extname(p)] || "application/octet-stream"}); r.end(e ? "" : b); }); }).listen(8163);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };

// math, no browser
t(H.DIVISIONS.length === 9 && H.spec(1, "mo") === "50 m · 152 kg (335 lb)" && H.spec(1, "wo") === "50 m · 102 kg (225 lb)" && H.spec(1, "mp") === "50 m · 202 kg (445 lb)", "sled push by division");
t(H.spec(5, "wd") === "200 m · 2 × 16 kg (2 × 35 lb)" && H.spec(7, "mpd") === "100 reps · 9 kg (20 lb)" && H.spec(0, "mp") === "1,000 m", "carry, wall ball and SkiErg");
for (const [g, name] of [[4500, "1:15"], [5400, "1:30"], [6300, "1:45"], [7200, "2:00"]]){ const c = H.compute(H.preset(g)); t(c.total < g && g - c.total <= 60, "sub-" + name + " example adds up to " + H.fmt(c.total)); }
t(H.runFrom5k(1500) === 352 && H.runFrom5k(1200) === 281 && H.runFrom5k(0) === 0 && H.runFrom5k(9999) === 0, "25:00 5K = 5:52 per km, 20:00 = 4:41, nonsense = nothing");
const src = fs.readFileSync(path.join(root, "hyrox-pace-calculator.html"), "utf8");
t((src.match(/"@type":"Question"/g) || []).length === 3 && !/good HYROX time[^<]*"/.test(src.split("</script>")[1]), "the 3 new questions are plain text, not structured data");

const b = await chromium.launch();
async function open(pg, width = 390){ const ctx = await b.newContext({viewport: {width, height: 844}}), p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message)); await p.goto("http://localhost:8163/" + pg); return p; }
const tx = (p, s) => p.$eval(s, e => e.textContent.trim());
try {
  { const p = await open("hyrox-pace-calculator");
    t(await tx(p, "#ofin") === "1:25:35", "HYROX opens on the same example as before (1:25:35)");
    await p.selectOption("#div", "wo"); t(await tx(p, "#sp1") === "50 m · 102 kg (225 lb)" && await tx(p, "#ofin") === "1:25:35", "picking a division changes the weights, not the times");
    await p.fill("#sm1", "4"); const mine = await tx(p, "#ofin");
    await p.click('[data-goal="5400"]'); t(await tx(p, "#ofin") === "1:29:46" && await tx(p, "#ogap") === "-0:14" && await p.inputValue("#gh") === "1" && await p.inputValue("#gm") === "30", "Sub-1:30 fills the splits and the goal");
    await p.click('[data-goal="7200"]'); t(await tx(p, "#ofin") === "1:59:36" && await p.locator('#presets [aria-pressed="true"]').count() === 1, "Sub-2:00 after it");
    await p.click("#undo"); t(await tx(p, "#ofin") === mine && await p.inputValue("#sm1") === "4" && await p.locator("#undo").isHidden(), "Put my times back restores what was typed before the first example");
    await p.click('[data-u="mi"]'); t(await p.inputValue("#rm") + ":" + await p.inputValue("#rs") === "8:51" && await tx(p, "#ofin") === mine && /\/mi/.test(await tx(p, "#oneed")) && /per mile/.test(await tx(p, "#need")), "miles: 5:30 per km shows as 8:51 per mile, same finish");
    await p.click('[data-u="km"]'); t(await p.inputValue("#rm") + ":" + await p.inputValue("#rs") === "5:30", "and back to 5:30 exactly");
    await p.fill("#km", "25"); await p.fill("#ks", "0"); t(/5:52 per km/.test(await tx(p, "#k5out")) && await p.inputValue("#rm") === "5" && await p.inputValue("#rs") === "30", "a 5K time suggests 5:52 per km and changes nothing by itself");
    await p.click("#k5use"); t(await p.inputValue("#rs") === "52", "Use this pace puts it in");
    t(/Mileset turns this into a full plan/.test(await tx(p, ".leadin")), "lead-in line after the result"); t(await p.getAttribute(".handoff a", "href") === "https://app.milesetapp.com/?src=calc-hyrox&goal=hyrox", "the plan button still carries HYROX into the app"); t(!p.errs.length, "no script errors " + p.errs); }
  { const p = await open("carb-loading-calculator");
    const days = async () => p.$$eval(".dayp h3", x => x.map(e => e.textContent));
    t((await days()).join("|") === "3 days before395 to 555 g|2 days before795 g|The day before795 g|Race morning160 g", "marathon at 175 lb: a plan for each day (" + (await days()).join(", ") + ")");
    t(await p.locator("table.meals").count() === 2 && await p.locator("table.meals tr").count() === 10, "five example meals on each loading day");
    // every example meal adds up to about its target
    const g = {"large bagel": 50, "large bagels": 50, "slices": 12.5, "tbsp": 25 / 1.5, "banana": 25, "bananas": 25, "juice": 25 / 8, "drink": 25 / 12, "rice": 45, "pasta": 42, "pretzels": 25};
    const num = s => { const f = {"¼": .25, "½": .5, "¾": .75}; if (/^half/i.test(s)) return .5; const m = s.match(/^(\d*)([¼½¾]?)/); return (+m[1] || 0) + (f[m[2]] || 0); };
    const check = async () => (await p.$$eval("table.meals tr", r => r.map(x => [+x.lastChild.textContent.replace(/\D/g, ""), x.querySelector("small").textContent]))).map(([want, s]) => { const extra = +((s.match(/about (\d+) g more/) || [])[1] || 0);
      const got = extra + s.split(", ").filter(x => !/g more/.test(x)).reduce((a, x) => { const k = Object.keys(g).sort((a, b) => b.length - a.length).find(k => x.includes(k)); return a + num(x) * g[k]; }, 0); return [want, Math.round(got), s]; });
    for (const [w, u] of [["120", "lb"], ["175", "lb"], ["260", "lb"]]){ await p.fill("#w", w); const c = await check(), off = c.filter(x => Math.abs(x[0] - x[1]) > 20); t(!off.length, w + " lb: example foods match each meal's grams within 20 g " + JSON.stringify(off)); }
    await p.fill("#w", "175"); await p.click('[data-u="kg"]'); t(await p.inputValue("#w") === "79.4" && /795/.test(await tx(p, "#day")), "175 lb = 79.4 kg, same 795 g"); await p.click('[data-u="lb"]'); t(await p.inputValue("#w") === "175", "and back to 175 lb");
    await p.click('[data-r="HYROX"]'); t((await days()).length === 3 && /635/.test(await tx(p, "#day")), "HYROX: one loading day at 8 g/kg");
    await p.click('[data-r="Ironman"]'); t(await p.inputValue("#h") === "13" && (await days()).length === 4, "Ironman: two loading days");
    await p.click("#other"); await p.selectOption("#r", "5K"); t((await days()).join() === "Race morning160 g" && await p.locator("#swap").isHidden(), "Other, 5K: just race morning");
    await p.fill("#w", ""); t(!/NaN/.test(await tx(p, "main")) && !(await days()).length, "no weight: no plan, no NaN");
    t(/10 to 12 g of carbs per kg/.test(await tx(p, ".range")) && /Thomas/.test(await tx(p, ".range")) && /Mileset turns this into a full plan/.test(await tx(p, ".leadin")), "range, its study and the lead-in line"); t(!p.errs.length, "no script errors " + p.errs); }
  for (const pg of ["hyrox-pace-calculator", "carb-loading-calculator"]) for (const w of [320, 360, 393, 430, 768, 1440]){ const p = await open(pg, w); if (pg[0] === "h") await p.click('[data-goal="4500"]');
    const o = await p.evaluate(() => { const W = document.documentElement.clientWidth; return document.documentElement.scrollWidth > W ? "page" : [...document.querySelectorAll("main *")].filter(e => { const r = e.getBoundingClientRect(); return r.width && (r.right > W + 1 || r.left < -1); }).map(e => e.tagName + "." + e.className).slice(0, 3).join(); }); t(!o, pg + " fits at " + w + " " + o); await p.context().close(); }
} catch(e){ console.log("FAIL " + e.message); bad++; }
await b.close(); srv.close(); console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
