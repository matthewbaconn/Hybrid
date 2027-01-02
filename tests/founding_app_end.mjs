// The Founding 100 in the app around launch day. The offer closes at the start of Jan 1, 2027 (New York time): from then no screen offers a
// spot, even one left open overnight with a count already loaded. What's new drops its
// old Founding entry at the same moment. A Founding member's own badge never changes. API mocked, no real account.   node tests/founding_app_end.mjs   (SHOTS=<dir>)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json", ".woff2": "font/woff2"};
const srv = http.createServer((q, r) => { const p = q.url.split("?")[0]; fs.readFile(path.join(root, p === "/" ? "/index.html" : p), (e, b) => { r.writeHead(e ? 404 : 200, {"content-type": types[path.extname(p)] || "text/html"}); r.end(e ? "" : b); }); }).listen(8176);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const SHOTS = process.env.SHOTS, b = await chromium.launch(), shot = (p, n) => SHOTS ? p.screenshot({path: path.join(SHOTS, n + ".png")}) : null;
const DEC = "2026-12-29T17:00:00Z", JAN1 = "2027-01-01T17:00:00Z", JAN2 = "2027-01-02T17:00:00Z", OFFER = /founding 100|first 100|spots? left|free for life/i;
// any other current entry (old ones leave the list after about two weeks, so none is named here)
const KEEP = [...fs.readFileSync(path.join(root, "index.html"), "utf8").split("const NEWS = [")[1].split("\n];")[0].matchAll(/^  \["[a-z0-9-]+", "([^"]+)"/gm)].map(m => m[1]).find(x => !/Founding|free for life|fasting/i.test(x));   // the fasting entry only shows with the timer on
const profile = {name: "Casey", sex: "m", age: 30, heightIn: 70, weightLb: 175, goal: "half", raceDate: "2027-04-11", start: "2026-12-07", days: 5, lifts: 2, level: "mid", miles: 20};
async function open(at, member){
  const ctx = await b.newContext({viewport: {width: 393, height: 852}, deviceScaleFactor: SHOTS ? 2 : 1, timezoneId: "America/New_York", serviceWorkers: "block"}), p = await ctx.newPage();
  p.on("pageerror", e => t(false, "page error: " + e.message));
  if (member) await p.addInitScript(() => { localStorage.setItem("hp-token", "tok-test"); localStorage.setItem("hy-new", "9999"); });
  await p.route(/fonts\.googleapis|fonts\.gstatic|openstreetmap|open-meteo/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev|\/api\//, r => { const u = new URL(r.request().url()).pathname;
    if (u === "/api/founding") return r.fulfill({json: {left: 36}});   // an old answer on purpose: the real server says 0 from Jan 1
    if (u === "/api/me") return r.fulfill({json: {user: {id: "u1234567890abcdef", email: "c@t.test", name: "Casey", terms_at: "x"}, founding: 12, profile, done: [], food: [], checkins: [], weights: [], activities: []}});
    return r.fulfill({json: {}}); });
  await p.clock.install({time: new Date(at)}); await p.goto("http://localhost:8176/index.html"); await p.waitForTimeout(900);
  return p; }
try {
  // a visitor on the sign-up path: today, on launch day, and with the page left open since before midnight
  for (const [at, name] of [["2026-12-22T17:00:00Z", "today"], ["2027-01-01T04:30:00Z", "overnight"], [JAN1, "launchday"], [JAN2, "jan2"]]){
    const p = await open(at), join = async () => { await p.click('[data-act="authlogin"]'); await p.click('[data-act="authsignup"]'); await p.waitForSelector("#a-email"); await p.waitForTimeout(400); return p.innerText("body"); };
    let w = await join(); await shot(p, "app-signup-" + name);
    if (name === "today" || name === "overnight") t(/Free for life when you join before January 1/.test(w) && !/spots?\b|first 100/i.test(w), name + ": sign-up shows the offer before it closes"); else t(!OFFER.test(w), name + ": sign-up offers no spot, whatever the count says");
    if (name === "overnight"){ await p.clock.setSystemTime(new Date(JAN1)); w = await join(); t(!OFFER.test(w), "left open past midnight: the offer is gone the next time sign-up shows"); }
    await p.context().close();
  }
  // the sign-up form left open while the clock passes midnight: the line goes by itself and what was typed stays
  { const p = await open("2027-01-01T04:58:00Z"); await p.click('[data-act="authlogin"]'); await p.click('[data-act="authsignup"]'); await p.waitForSelector("#a-email"); await p.fill("#a-email", "casey@t.test");
    t(OFFER.test(await p.innerText("body")), "11:58 PM: the sign-up form shows the offer");
    await p.clock.runFor(180000); await p.waitForTimeout(300);
    t(!OFFER.test(await p.innerText("body")) && await p.inputValue("#a-email") === "casey@t.test", "12:01 AM, same form untouched: the offer is gone and the email typed is still there"); await p.context().close(); }
  // the offer screen itself, and the plan screens' buttons, drawn at 11:58 PM and still on screen at midnight
  { const p = await open("2027-01-01T04:58:00Z");
    await p.evaluate(() => { document.body.insertAdjacentHTML("beforeend", '<div id="t-old" class="obg-offer"><button type="button" class="ofr-cta">Join free for life</button></div><div id="t-save"><p class="fline">Free for life</p><button type="button" data-act="d1save">Save my plan, free for life</button></div>'); window.tapped = 0; document.querySelector("#t-old .ofr-cta").addEventListener("click", e => { e.stopPropagation(); window.tapped++; }); });
    await p.clock.runFor(180000); await p.waitForTimeout(200);
    t(await p.evaluate(() => window.tapped === 1 && document.querySelector("#t-save").innerText.trim() === "Save my plan"), "left open: the offer screen moves on once, and the save button stops saying free for life"); await p.context().close(); }
  // a Founding member: What's new, and their own badge
  for (const [at, name] of [[DEC, "today"], [JAN1, "launchday"], [JAN2, "jan2"]]){
    const p = await open(at, true); await p.waitForTimeout(500); await p.locator('[aria-label*="rofile"]:visible').first().click(); await p.waitForSelector('.pfs [data-act="wnopen"]');
    t(/Founding Member #12 · Pro, free for life/.test(await p.textContent(".pfs")), name + ": the member's Founding badge says Pro, free for life"); await shot(p, "app-badge-" + name);
    await p.locator('[data-act="wnopen"]').first().click(); await p.waitForSelector(".wnew"); const wn = await p.innerText(".wnew"), has = /Free for life before January 1/.test(wn);
    t(has === (at === DEC) && wn.includes(KEEP), name + ": What's new " + (at !== DEC ? "drops the Founding entry, keeps the rest" : "still has the Founding entry"));
    if (has) await p.locator(".wnew .wn", {hasText: "Free for life before January 1"}).first().scrollIntoViewIfNeeded(); else await p.locator(".wnew .wn", {hasText: KEEP}).first().scrollIntoViewIfNeeded();
    await shot(p, "app-whatsnew-" + name); await p.context().close();
  }
} catch(e){ t(false, e.message); }
await b.close(); srv.close(); process.exit(bad ? 1 : 0);
