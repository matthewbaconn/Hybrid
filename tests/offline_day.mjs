// A day with a bad signal (Jan 1, 2027). Found on a walk through the app as a member: food couldn't be saved with no signal, one tap on
// Finish or End ended a workout with no way back, Activities jumped when the friends answer came, and the "No signal" message sat
// behind the "Waiting for signal" pill. Mocks the API in the browser (no live data), with the server's rule for food: one save per cid.
//   - food with no signal is on the page and in the totals at once, is still there after a reload, and is sent once, even if the answer is lost
//   - removing it before it was sent takes only that food out; removing it while it's being sent removes it on the server too
//   - a food the server refuses leaves the page, with a message
//   - Finish well before the end asks first, the clock keeps going, and a double tap keeps going; at the end it finishes at once
//   - End on a guided workout can be taken back
//   - You | Friends is there from the start once Friends was on, offline too, and never shows the "no friends" page before it knows
// Run: node tests/offline_day.mjs  (serves this folder itself).
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(process.env.ROOT || path.join(path.dirname(new URL(import.meta.url).pathname), ".."));
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); });
await new Promise(r => srv.listen(0, r)); const PORT = srv.address().port;
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const iso = x => x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0");
const today = iso(new Date()), add = (d, n) => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + n); return iso(x); };
const dw = d => (new Date(d + "T12:00:00").getDay() + 6) % 7, monday = add(today, -dw(today));
const base = {name: "Casey", goal: "fitness", weekly: 15, longest: 6, prDist: "none", weight: 170, start: monday, built: add(today, -3), pv: 2, liftExp: "Some"};
const RUN = {...base, days: [dw(today), dw(add(today, 3))], longDay: dw(add(today, 3)), lifts: 0};
const LIFT = {...base, days: [dw(add(today, 1)), dw(add(today, 3))], longDay: dw(add(today, 3)), lifts: 3, liftDays: [dw(today), dw(add(today, 2)), dw(add(today, 5))]};
const b = await chromium.launch();
async function open(profile, o = {}){
  const ctx = await b.newContext({viewport: {width: 393, height: 852}, hasTouch: true}), p = await ctx.newPage(), net = {down: false, lost: false, refuse: false, slowCm: 0, slowFood: 0}, db = {}, calls = [];
  p.on("pageerror", e => { console.log("FAIL page error: " + e.message); bad++; });
  await p.clock.install();
  await ctx.addInitScript(() => { try { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now())); } catch(e){} });
  const me = () => ({user: {id: "u1", name: "Casey Runner", email: "u1@t.test", terms_at: "2026-11-01T10:00:00Z"}, profile, activities: [], done: [], features: {}, settings: {}, food: Object.values(db).flat().filter(x => x.date === today),
    strava: {available: true, connected: false}, garmin: {available: true, connected: false}, push: {key: "x", devices: 0}});
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev|api\.milesetapp\.com/, async r => { const q = r.request(), u = new URL(q.url()).pathname, m = q.method();
    if (net.down) return r.abort("internetdisconnected");
    let d = null; try { d = q.postDataJSON(); } catch(e){}
    if (m !== "GET") calls.push({m, u, d});
    if (u === "/api/food" && m === "POST"){
      if (net.refuse) return r.fulfill({status: 400, json: {error: "That food couldn't be read."}});
      db[d.cid] = db[d.cid] || d.items.map((x, i) => ({...x, id: d.cid + "srv" + i, date: d.date, meal: d.meal})).filter(x => x.name);   // one save per cid, as in the Worker
      if (net.lost) return r.abort("connectionreset");
      if (net.slowFood) await new Promise(x => setTimeout(x, net.slowFood));
      return r.fulfill({json: {items: db[d.cid]}}); }
    if (/^\/api\/food\/./.test(u) && m === "DELETE"){ for (const k in db) db[k] = db[k].filter(x => x.id !== u.slice(10)); return r.fulfill({json: {ok: true}}); }
    if (u === "/api/community"){ if (o.noFriends) return r.fulfill({status: 404, json: {error: "Not found"}}); if (net.slowCm) await new Promise(x => setTimeout(x, net.slowCm)); return r.fulfill({json: {on: false, friends: [], requests: []}}); }
    return r.fulfill({json: u === "/api/me" ? me() : u === "/api/founding" ? {left: 80, max: 100, members: 20} : {}}); });
  await p.goto("http://localhost:" + PORT + "/"); await ready(p);
  return {p, ctx, net, db, calls, rows: () => Object.values(db).flat()};
}
async function ready(p){ await p.waitForSelector("#tabbar", {timeout: 15000}); await p.waitForFunction(() => !document.querySelector("#splash:not(.out)"), null, {timeout: 8000}).catch(() => {}); await p.waitForTimeout(1200); }
const wait = (p, ms) => p.waitForTimeout(ms), body = p => p.$eval("#app", e => e.innerText), box = p => p.evaluate(() => JSON.parse(localStorage.getItem("hy-outbox") || "[]"));
const tab = (p, k) => p.click('#tabbar [data-tab="' + k + '"]');
const act = (p, a, o = {}) => p.evaluate(([a, o]) => { const x = document.createElement("button"); x.dataset.act = a; Object.assign(x.dataset, o); document.querySelector("#app").append(x); x.click(); x.remove(); }, [a, o]);
const online = async (p, net) => { net.down = false; await p.evaluate(() => dispatchEvent(new Event("online"))); await wait(p, 900); };
async function eat(p, name, cal){ await act(p, "fztype"); await p.waitForSelector("#m-name"); await p.fill("#m-name", name); await p.fill("#m-cal", String(cal)); await p.click('[data-act="fsave"]:visible'); await wait(p, 700); }
const remove = (p, name) => p.evaluate(n => [...document.querySelectorAll('[data-act="fdel"]')].find(e => (e.getAttribute("aria-label") || "").includes(n)).click(), name);

try {
  {
    const {p, ctx, net, calls, rows} = await open(RUN); await tab(p, "food"); await wait(p, 500);
    net.down = true; await eat(p, "Oatmeal", 300);
    t(/300 eaten/.test(await body(p)) && /Oatmeal/.test(await body(p)), "no signal: the food is on the page and in the total at once");
    const over = await p.evaluate(() => { const a = document.querySelector(".toast"), b = document.querySelector("#obpill"); if (!a || !b) return null; const x = a.getBoundingClientRect(), y = b.getBoundingClientRect(); return !(x.top >= y.bottom || x.bottom <= y.top); });
    t(over === false, "the message and the waiting for signal pill don't cover each other");
    await p.reload(); await ready(p); await tab(p, "food"); await wait(p, 500);
    t(/300 eaten/.test(await body(p)), "opened again with no signal: still there");
    net.lost = true; await online(p, net); t(rows().length === 1 && (await box(p)).length === 1, "the answer got lost: it stays on the phone");
    net.lost = false; await online(p, net); t(rows().length === 1 && !(await box(p)).length, "sent again: one food on the server, nothing waiting");
    t((await p.$$('[data-act="fdel"]')).length === 1 && /300 eaten/.test(await body(p)), "one food on the page, not two");
    net.down = true; await eat(p, "Apple", 90); await eat(p, "Bagel", 280); await remove(p, "Apple"); await p.clock.runFor(6000); await wait(p, 300);
    t((await box(p)).length === 1, "a food removed before it was sent is never sent");
    await online(p, net); t(rows().map(x => x.name).join() === "Oatmeal,Bagel", "the others are");
    net.down = true; await eat(p, "Candy", 50); await remove(p, "Candy"); await online(p, net); await p.clock.runFor(6000); await wait(p, 500);
    t(!rows().some(x => x.name === "Candy") && !/Candy · |Remove Candy/.test(await body(p)), "removed while it was being sent: gone on the server too");
    net.down = true; await eat(p, "Mystery", 10); net.refuse = true; await online(p, net);
    t(!(await box(p)).length && !(await p.$('[data-act="fdel"][aria-label*="Mystery"]')), "a food the server refuses leaves the page");
    await ctx.close();
  }
  {
    const {p, ctx} = await open(RUN); await act(p, "play", {key: today + "-0"}); await p.waitForSelector("#player .pl-btns"); await p.clock.runFor(61000);
    await p.click('#player [data-pl="end"]'); t(/Finish early\?/.test(await p.$eval("#player", e => e.innerText)), "Finish a minute in asks first");
    const clock = () => p.$eval("#player", e => e.innerText.replace(/\S*[–-]\S*/g, "")), c1 = await clock(); await p.clock.runFor(3000); t(await clock() !== c1, "the clock keeps going while it asks");
    const where = await p.$eval('#player [data-pl="endno"]', e => { const r = e.getBoundingClientRect(); return [r.left, r.right]; });
    await p.click('#player [data-pl="endno"]'); const f = await p.$eval('#player [data-pl="end"]', e => { const r = e.getBoundingClientRect(); return (r.left + r.right) / 2; });
    t(f > where[0] && f < where[1], "a double tap on Finish lands on Keep going"); t(!!(await p.$('#player [data-pl="next"]')), "Keep going goes back to the run");
    await p.click('#player [data-pl="end"]'); await p.click('#player [data-pl="endyes"]'); await wait(p, 600); t(!(await p.$("#player")), "Finish again ends it");
    await ctx.close();
  }
  {
    const {p, ctx} = await open(LIFT); await act(p, "gtstart", {key: today + "-0"}); await p.waitForSelector('#gtimer [data-gt="done"]'); await p.clock.runFor(60000);
    const before = await p.$eval("#gtimer", e => e.innerText); await p.click('#gtimer [data-gt="end"]'); await p.waitForSelector('#gtimer [data-gt="goon"]'); await p.clock.runFor(120000);
    await p.click('#gtimer [data-gt="goon"]'); t((await p.$eval("#gtimer", e => e.innerText)).slice(0, 60) === before.slice(0, 60), "End, then Keep going: the same set as before");
    await p.click('#gtimer [data-gt="end"]'); await wait(p, 200); t(/\b1 min\b/.test(await p.$eval("#gtimer", e => e.innerText)), "the minutes it was ended don't count"); await ctx.close();
  }
  {
    const {p, ctx, net} = await open(RUN); await tab(p, "activities"); await p.waitForSelector(".cm-seg,[data-act='cmseg']", {timeout: 4000}).catch(() => {}); const has = () => p.evaluate(() => /You\s*\n\s*Friends/.test(document.querySelector("#app").innerText));
    t(await has(), "You | Friends is there"); net.slowCm = 4000; await p.reload(); await ready(p); await tab(p, "activities"); await wait(p, 200); t(await has(), "next time it's there before the answer");
    await p.getByText("Friends", {exact: true}).first().click(); await wait(p, 200); t(!/Train with people you know/.test(await body(p)), "not the page for someone with no friends until it knows"); await wait(p, 4500); t(/Train with people you know/.test(await body(p)), "then the right page");
    net.down = true; await p.reload(); await ready(p); await tab(p, "activities"); await p.getByText("Friends", {exact: true}).first().click(); await wait(p, 500); t(/Try again/.test(await body(p)), "no signal: says so, with Try again"); await ctx.close();
    const n = await open(RUN, {noFriends: true}); await tab(n.p, "activities"); await wait(n.p, 600); t(!(await n.p.evaluate(() => localStorage.getItem("hy-cm"))), "Friends switched off on the server: no switch"); await n.ctx.close();
  }
} catch(e){ console.log("FAIL " + e.stack); bad++; }
await b.close(); srv.close(); console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
