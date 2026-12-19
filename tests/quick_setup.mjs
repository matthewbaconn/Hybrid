import {answerTracking} from "./run_walk.mjs";
// Quicker setup (Dec 1, 2026 feature audit: the body step was the only step with several required typed fields, before
// the account wall, even for a 5K runner; 6 of 18 members have logged a first workout). Race and run goals now take
// height and age as optional. Mocks the API in the browser. Checks:
//   - a 10K plan: Height and Age are marked optional, weight alone moves on to the week step and the plan builds
//     with no heightIn or age saved (calories fall back to the weight-based estimate, as for older profiles)
//   - one of height and age without the other is still caught, with a clear message
//   - an everyday "lose weight" plan still needs height and age (its calorie targets depend on them)
// Run: node tests/quick_setup.mjs  (serves this folder itself)
import {chromium} from "playwright";
import {runTo} from "./run_walk.mjs";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const PORT = 8093;
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(PORT);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const b = await chromium.launch();
async function open(){
  const ctx = await b.newContext({viewport: {width: 390, height: 844}});
  await ctx.addInitScript(() => { try { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-new", "9999"); } catch(e){} });
  const p = await ctx.newPage(), state = {saved: null};
  p.on("pageerror", e => { console.log("FAIL page error: " + e.message); bad++; });
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, async r => {
    const u = new URL(r.request().url());
    if (u.pathname === "/api/me") return r.fulfill({json: {user: {id: "u1", name: "Casey Runner", email: "u1@t.test", terms_at: "2026-11-01T10:00:00Z"}, profile: null, activities: [], done: [], features: {}, strava: {available: false, connected: false}}});
    if (u.pathname === "/api/profile" && r.request().method() === "PUT"){ state.saved = JSON.parse(r.request().postData() || "{}").profile; return r.fulfill({json: {ok: true}}); }
    return r.fulfill({json: {}});
  });
  await p.goto("http://localhost:" + PORT + "/");
  await p.waitForSelector("h2.sec-t >> text=What's your goal?", {timeout: 15000});
  return {p, ctx, state};
}
const err = p => p.evaluate(() => { const e = document.querySelector("#s-err"); return e ? e.textContent.trim() : ""; });
try {
  let {p, ctx, state} = await open();
  await p.click('label.opt:has(input[value="10k"])');
  await p.fill("#s-date", new Date(Date.now() + 70 * 864e5).toISOString().slice(0, 10));
  await p.click('[data-act="next"]'); await p.waitForSelector("#s-weekly");
  await p.fill("#s-weekly", "12"); await p.fill("#s-longest", "5");
  await runTo(p, "body"); await p.waitForSelector("#s-ft", {timeout: 5000});   // Dec 10: one running question per screen
  const lbl = await p.evaluate(() => [document.querySelector('label[for="s-ft"]').textContent, document.querySelector('label[for="s-age"]').textContent]);
  t(lbl.every(x => /optional/.test(x)), "10K plan: Height and Age are marked optional (" + lbl.join(" / ") + ")");
  await p.fill("#s-w", "160"); await p.fill("#s-ft", "5");
  await p.click('[data-act="next"]'); await p.waitForTimeout(300);
  t(/leave height and age both empty/.test(await err(p)) && !!(await p.$("#s-ft")), "height without age: a clear message, still on the body step (" + await err(p) + ")");
  t(await p.inputValue("#s-w") === "160", "the weight they typed is still there after the message");
  await p.fill("#s-ft", "");
  await p.click('[data-act="next"]'); await p.waitForSelector('section.rsetup[data-rs="preview"]', {timeout: 5000});
  t(true, "weight alone moves on to the plan preview");
  await p.click('[data-act="next"]'); await p.waitForSelector("#tabbar", {timeout: 15000}); await p.waitForTimeout(1500);
  t(!!state.saved && state.saved.weight === 160 && state.saved.heightIn == null && state.saved.age == null, "the plan builds and saves weight with no height or age (" + JSON.stringify(state.saved && {w: state.saved.weight, h: state.saved.heightIn, a: state.saved.age}) + ")");
  await p.click('[data-act="tabmenu"]').then(() => p.click('#lpm [data-tab="more"]'));   /* Dec 8: More is in the header (#322) */ await p.click('.scard:has-text("Food log and calorie targets")'); await p.waitForTimeout(400);
  t(/cal/i.test(await p.innerText("body")), "the Fuel screen still shows a calorie target");
  await ctx.close();
  ({p, ctx, state} = await open());
  await p.click('label.opt:has(input[value="fit-lose"])');
  await p.click('[data-act="next"]'); await p.waitForTimeout(400);
  await p.click('[data-act="next"]'); await answerTracking(p); await p.waitForSelector("#s-ft", {timeout: 5000});
  t(!/optional/.test(await p.evaluate(() => document.querySelector('label[for="s-ft"]').textContent)), "lose-weight plan: Height is not marked optional");
  await p.fill("#s-w", "200"); await p.fill("#s-gw", "185");
  await p.click('[data-act="next"]'); await p.waitForTimeout(300);
  t(/height/i.test(await err(p)) && !!(await p.$("#s-ft")), "lose-weight plan: height and age still required (" + await err(p) + ")");
  await ctx.close();
} catch(e){ console.log("FAIL error: " + e.message); bad++; }
await b.close(); srv.close();
console.log(bad ? bad + " FAILED" : "ALL PASS"); process.exit(bad ? 1 : 0);
