// Skip on "How much do you run now?" starts gently (Jan 1, 2027). It used to save 15 miles a week without saying so, three times what a new runner
// should start with. Mocked API, no network, made-up visitor. Run: node tests/skip_miles.mjs   (SHOTS=<dir> saves pictures)
import {createRequire} from "node:module"; import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import {fileURLToPath} from "node:url"; import vm from "node:vm";
const {chromium} = createRequire(import.meta.url)("playwright"), root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const at = p => { const j = path.join(root, "jan1", p); return fs.existsSync(j) ? j : path.join(root, p); };   // members get the web app from /jan1/ until Hybrid #877 puts it in its normal place
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png"};
const srv = http.createServer((q, r) => { let p = q.url.split("?")[0]; if (p.endsWith("/")) p += "index.html"; fs.readFile(at(p), (e, b) => { r.writeHead(e ? 404 : 200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); });
await new Promise(r => srv.listen(0, r)); const url = "http://localhost:" + srv.address().port + "/";
const box = vm.createContext({}); box.globalThis = box; vm.runInContext(fs.readFileSync(at("plan.js"), "utf8"), box); const HP = box.HP;
let bad = 0; const t = (ok, m, x) => { console.log((ok ? "ok   " : "FAIL ") + m + (ok || x == null ? "" : " :: " + x)); if (!ok) bad++; };
const b = await chromium.launch();
async function sign(race, answer, dark = true){
  const ctx = await b.newContext({viewport: {width: 390, height: 844}, deviceScaleFactor: 2, isMobile: true, hasTouch: true}), p = await ctx.newPage(), errs = []; p.on("pageerror", e => errs.push(e.message));
  await ctx.addInitScript(th => { sessionStorage.setItem("hp-intro-seen", "1"); localStorage.setItem("hy-theme", th); }, dark ? "dark" : "light");
  await p.route(/^https:/, r => /\/api\//.test(r.request().url()) ? r.fulfill({json: {}}) : r.abort());
  await p.goto(url); await p.waitForSelector(".welcome h1"); const tap = async s => { await p.evaluate(s => document.querySelector(s).click(), s); await p.waitForTimeout(150); }, next = () => tap('.obg-foot [data-act="gnext"]');
  await tap('.welcome [data-act="d1"]'); await p.waitForSelector("#obg-h"); await tap('.ob-list [data-v="run"]'); await next(); await tap('.ob-list [data-v="' + race + '"]'); await next(); await p.waitForSelector("#g-miles");
  const said = await p.evaluate(() => document.querySelector(".obg").innerText); if (process.env.SHOTS && answer === "skip"){ await p.waitForTimeout(600); await p.screenshot({path: process.env.SHOTS + "/miles-" + (dark ? "dark" : "light") + ".png"}); }
  const wheel = x => p.evaluate(x => { const w = document.querySelector("#g-miles .wh"), it = [...w.children]; w.style.scrollBehavior = "auto"; w.scrollTop = it.findIndex(e => e.textContent === x) * 36; }, x).then(() => p.waitForTimeout(150));
  if (answer === "turned, then skip"){ await wheel("45 mi"); await tap(".obg-skip"); } else if (answer === "skip") await tap(".obg-skip"); else { await wheel(answer); await next(); }
  let back = ""; if (answer === "skip"){ await tap('[data-act="gback"]'); back = await p.locator('#g-miles .wh-i[aria-selected="true"]').textContent(); await tap(".obg-skip"); }
  for (let i = 0; i < 6 && !await p.evaluate(() => localStorage.getItem("hp-pending")); i++) await next();
  const prof = await p.evaluate(() => JSON.parse(localStorage.getItem("hp-pending"))); t(!errs.length, race + ", " + answer + ": no page errors", errs.join()); await ctx.close();
  const w = HP.buildPlan(prof, prof.built).weeks.filter(w => w.days.every(d => !d.pre)).slice(0, 4).map(w => Math.round(w.days.reduce((a, d) => a + d.sessions.reduce((c, s) => c + (s.mi || 0), 0), 0) * 10) / 10);
  return {weekly: prof.weekly, longest: prof.longest, w, said, back}; }
for (const race of ["5k", "marathon", "fitness"]) for (const a of ["skip", "turned, then skip"]){ const x = await sign(race, a);
  t(x.weekly === 0 && x.longest === 2, race + ", " + a + ": saved like someone not running yet", x.weekly + " / " + x.longest);
  t(Math.max(...x.w) <= 8, race + ", " + a + ": the first four weeks stay at 8 miles or less (" + x.w.join(", ") + ")");
  if (a === "skip"){ t(/Skip for a gentle start/.test(x.said), race + ": the question says what Skip does", x.said.slice(0, 200)); t(x.back === "Not running yet", race + ": Back shows what Skip chose", x.back); } }
{ const x = await sign("half", "45 mi"); t(x.weekly === 45 && x.longest === 14, "an answer is saved as before", x.weekly + " / " + x.longest); }
{ const x = await sign("half", "15 mi"); t(x.weekly === 15 && x.longest === 5, "choosing 15 still gives 15", x.weekly + " / " + x.longest); }
if (process.env.SHOTS) await sign("5k", "skip", false);
await b.close(); srv.close(); console.log(bad ? bad + " failed" : "ALL PASS"); process.exit(bad ? 1 : 0);
