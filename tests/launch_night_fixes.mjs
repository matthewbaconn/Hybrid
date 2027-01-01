// Jan 1, two small things. (1) "Get app" in an iPhone's browser opens the App Store from midnight Eastern, not the Home Screen steps.
// (2) "Connect your wearable" at sign-up: while Strava has no open spots, Strava and COROS (which comes through it) say Waitlist.
//   node tests/launch_night_fixes.mjs        (everything is mocked)
import { serve, visitor, walk } from "./guided_walk.mjs";
import playwright from "playwright";
const srv = serve(8437), b = await playwright.chromium.launch(); let bad = 0;
const t = (ok, m) => { console.log((ok ? "ok   " : "FAIL ") + m); if (!ok) bad++; };
const user = {id: "u1234567890abcdef", email: "v@t.test", name: "Vis", terms_at: "x"};
for (const full of [true, false]){
  const {ctx, p, st} = await visitor(b, 8437);
  await p.route("**/api/me", r => r.fulfill({json: {user, profile: st.saved, done: [], food: [], checkins: [], weights: [], activities: [], features: {}, strava: {available: true, connected: false}, ...(full ? {strava_full: true} : {})}}));
  await walk(p, {picks: ["run"], goal: "half"});
  await p.click('[data-act="authemail"]'); await p.waitForSelector("#a-pass");
  await p.fill("#a-email", "v@t.test"); await p.fill("#a-pass", "Mileset-Runner-11!"); await p.fill("#a-name", "Vis"); await p.check("#a-agree");
  await p.click('#authform [type="submit"]'); await p.waitForSelector(".ob-wear");
  await p.waitForTimeout(500);
  const label = id => p.innerText('.ob-conn[data-v="' + id + '"]');
  if (full){
    t(/waitlist/i.test(await label("coros")) && /waitlist/i.test(await label("strava")), "Strava full: COROS and Strava say Waitlist at sign-up");
    t(/^connect$/i.test((await label("garmin")).trim()) && /^connect$/i.test((await label("oura")).trim()), "Garmin and Oura still say Connect");
    await p.click('.ob-conn[data-v="coros"]');
    const tx = await p.innerText(".obg");
    t(/join its waitlist right after your plan is ready/.test(tx) && !/link the ones you added/.test(tx), "picking COROS promises the waitlist, not a link");
    if (process.env.SHOT) await p.screenshot({path: process.env.SHOT});
    await p.click('.ob-conn[data-v="garmin"]');
    t(/link the ones you added/.test(await p.innerText(".obg")), "adding Garmin too brings its own line back");
  } else t(/^connect$/i.test((await label("coros")).trim()) && /^connect$/i.test((await label("strava")).trim()), "Strava open: both say Connect, as before");
  t(!st.errs.length, "no page errors" + (st.errs.length ? ": " + st.errs[0] : "")); await ctx.close();
}
const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";
for (const [when, ua, store] of [["2027-01-01T05:01:00Z", UA, true], ["2027-01-01T04:58:00Z", UA, false], ["2027-01-01T05:01:00Z", null, false]]){
  const ctx = await b.newContext({viewport: {width: 390, height: 844}, ...(ua ? {userAgent: ua} : {})}), p = await ctx.newPage(); let went = "";
  await p.clock.setFixedTime(new Date(when));
  await p.route(/apps\.apple\.com/, r => { went = r.request().url(); return r.fulfill({contentType: "text/html", body: "store"}); });
  await p.route(/fonts\.googleapis|fonts\.gstatic|open-meteo/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => r.fulfill({json: {}}));
  await p.goto("http://localhost:8437/index.html"); await p.waitForSelector(".welcome h1");
  // the red button as the page draws it; a signed-out visitor may be asked to save the plan first, and can go straight on
  await p.evaluate(() => { const x = document.createElement("button"); x.type = "button"; x.dataset.act = "getapp"; document.querySelector("#app, main, body").appendChild(x); x.click(); });
  await p.waitForTimeout(300); const sk = p.locator('[data-act="getappskip"]'); if (await sk.count()) await sk.first().click(); await p.waitForTimeout(1200);
  t(store ? /id6845660114/.test(went) : !went, (ua ? "iPhone" : "another browser") + " at " + when.slice(11, 16) + " UTC: Get app " + (store ? "opens the App Store" : "keeps today's steps") + (went ? " (" + went + ")" : ""));
  await ctx.close();
}
await b.close(); srv.close(); console.log(bad ? bad + " failed" : "all good"); process.exit(bad ? 1 : 0);
