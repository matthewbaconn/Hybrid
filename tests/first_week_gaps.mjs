// The gaps in the first weeks (Jan 1, 2027): a rest day says what comes next, a quiet week gets one way back in, workouts checked off by
// hand count on Progress and Activities, and no screen calls a member "Behind". Mocks the API. Run: node tests/first_week_gaps.mjs
import {chromium} from "playwright"; import fs from "node:fs"; import {serve} from "./guided_walk.mjs";
const PORT = +process.env.PORT || 8163, srv = serve(PORT); let bad = 0;
const t = (ok, n, x) => { console.log((ok ? "ok   " : "FAIL ") + n + (ok || !x ? "" : " :: " + String(x).replace(/\n+/g, " | ").slice(0, 300))); if (!ok) bad++; };
const F = Object.fromEntries((/^BUILD13_OPEN *= *"([^"]*)"/m.exec(fs.readFileSync(new URL("../api/wrangler.toml", import.meta.url), "utf8")) || ["", ""])[1].split(",").map(x => [x.trim(), true]));
const add = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const NOW = "2027-01-13";   // a Wednesday, a rest day in this plan
const prof = (start, x) => ({name: "Casey", goal: "half", race: "half", raceDate: add(start, 84), weekly: 12, longest: 5, prDist: "none", days: [0, 1, 3, 5, 6], liftDays: [1, 3], longDay: 5, lifts: 2, liftExp: "Some", weight: 170, height: 69, age: 30, sex: "f", start, built: start, pv: 7, ...x});
const SIX = ["04", "05", "07", "09", "10", "11"].map(d => "2027-01-" + d + "-0");
const b = await chromium.launch();
async function open({start = "2027-01-04", so, done = [], dark = true, at = NOW, acts = [], free = true, w = 393, race}){
  const ctx = await b.newContext({viewport: {width: w, height: 852}, deviceScaleFactor: 2, colorScheme: dark ? "dark" : "light", timezoneId: "America/New_York", isMobile: true, hasTouch: true, serviceWorkers: "block"}), p = await ctx.newPage(), puts = [];
  await p.clock.install({time: new Date(at + "T09:00:00-05:00")}); p.on("pageerror", e => t(false, "page error", e.message));
  const me = {user: {id: "u1", name: "Casey", email: "c@t.test", created: (so || start) + "T12:00:00Z", terms_at: start + "T10:00:00Z"}, profile: prof(start, {...(so ? {startOn: so} : {}), ...(race ? {raceDate: race} : {})}), activities: acts, done, features: F, settings: {tips: ["moved", "today", "plan", "food", "progress", "acts", "activities"], tz: "America/New_York"}, strava: {available: true, connected: false}, garmin: {available: true, connected: false}, entitlement: {tier: "free"}, ...(free ? {subscription: {tier: "free"}, limits: {}} : {})};
  await p.route(/fonts\.g|openstreetmap|open-meteo|maps/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev|\/api\//, r => { const u = new URL(r.request().url()); if (u.pathname === "/api/me") return r.fulfill({json: me}); if (u.pathname === "/api/done") puts.push(r.request().postDataJSON()); return r.fulfill({json: {ok: true}}); });
  await ctx.addInitScript(th => { try { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-tips", "all"); localStorage.setItem("hy-theme", th); } catch(e){} }, dark ? "dark" : "light");
  const go = async () => { await p.goto("http://localhost:" + PORT + "/"); await p.waitForSelector("#tabbar", {timeout: 20000}); await p.clock.runFor(2500); }; await go();
  const text = s => p.evaluate(s => (document.querySelector(s) || {}).innerText || "", s), tap = async s => { const ok = await p.evaluate(s => { const e = document.querySelector(s); if (e) e.click(); return !!e; }, s); await p.clock.runFor(1500); return ok; };
  const snap = async n => { if (process.env.SHOTS){ await p.evaluate(() => [...document.querySelectorAll("body > :not(#app) button")].filter(e => e.textContent.trim() === "Skip").forEach(e => e.click())); await p.clock.runFor(1500); await p.waitForTimeout(900); await p.evaluate(() => window.scrollTo(0, 0)); await p.screenshot({path: process.env.SHOTS + "/" + n + (dark ? "-dark" : "-light") + ".png"}); } };
  return {ctx, p, puts, text, tap, snap, go, tab: n => tap('#tabbar [data-tab="' + n + '"]')};
}
for (const dark of [true, false]){
  const w = dark ? "dark" : "light";
  { const A = await open({start: "2027-01-11", so: NOW, dark}), h = await A.text(".t6hero"); await A.snap("first-day-rest");
    t(/Your first workout: tomorrow, Easy run/.test(h) && /Do it today/.test(h), w + ": a first day that is a rest day names the first workout and offers it today", h);
    t(!(await A.p.$(".fwc")), w + ": the same offer isn't on the page twice");
    await A.tap('.t6hero [data-act="fwnow"]'); const h2 = await A.text("#app"); t(/Easy run/.test(h2) && !/Recover\n/.test(h2), w + ": Do it today puts it on today", h2); await A.ctx.close(); }
  { const A = await open({done: SIX.concat("2027-01-12-0"), dark}), h = await A.text(".t6hero"); await A.snap("rest-day");
    t(/Tomorrow, Easy run/.test(h) && !/first workout|Do it today/i.test(h), w + ": any other rest day names the next workout, with no offer", h);
    await A.tap('.t6hero [data-act="fwsee"]'); t(/Plan/.test(await A.text("#app h1")) || /Easy run/.test(await A.text("#app")), w + ": its tap opens the plan");
    await A.tab("training"); const g = await A.text("#app"); await A.snap("progress-checked");
    t(/7 workouts checked off/.test(g) && /2 weeks in a row/.test(g) && !/starts with your first workout/.test(g), w + ": Progress counts workouts checked off by hand", g);
    await A.tab("activities"); const c = await A.text("#app"); t(/The 7 workouts you checked off are on Plan/.test(c) && !/No workouts yet/.test(c), w + ": Activities doesn't say there are none", c); await A.ctx.close(); }
  { const A = await open({start: "2026-12-28", done: ["2026-12-28-0", "2026-12-29-0"], dark}), h = await A.text(".qspell"); await A.snap("quiet-week");
    t(/Pick up from here/i.test(h) && /need to make anything up/.test(h) && /week is lighter/.test(h), w + ": a quiet week gets one way back in, and says the plan eased", h);
    t(!/behind|failed|missed/i.test(h), w + ": without blame", h); t(!/Not checked off/i.test(await A.text("#app")), w + ": and doesn't also ask about yesterday");
    await A.tap('[data-act="quietok"]'); t(!(await A.p.$(".qspell")), w + ": Got it puts it away"); await A.go(); t(!(await A.p.$(".qspell")), w + ": and it stays away after a reload"); await A.ctx.close(); }
}
for (const race of ["2027-01-14", NOW]){ const A = await open({start: "2026-11-02", done: ["2026-11-02-0"], race}), x = await A.text("#app"), on = !!(await A.p.$(".qspell"));   // race day is about the race, not the quiet week before it
  t(on === (race !== NOW) && !(race === NOW && /Not checked off/i.test(x)), race === NOW ? "on race day nobody is asked to pick up from here" : "the day before a race, the way back in still shows", x); await A.ctx.close(); }
{ const A = await open({start: "2026-12-28", done: ["2026-12-28-0"]}); t(/I did yesterday's/.test(await A.text(".qspell")), "someone who trained and forgot to tap can still say so");
  await A.tap('.qspell [data-act="mdid"]'); t(A.puts.some(x => x.done === true && /^2027-01-12/.test(x.key)), "it checks off yesterday's workout", JSON.stringify(A.puts)); t(!(await A.p.$(".qspell")), "and the card is gone"); await A.ctx.close(); }
{ const A = await open({start: "2026-12-28", done: ["2026-12-28-0", "2026-12-29-0"], free: false}), h = await A.text(".qspell"); await A.snap("quiet-week-adjusting");
  t(/2 workouts moved to open days this week\. Let anything older go/.test(h) && !/need to make/.test(h), "a plan that adjusts itself says what it already moved", h); await A.ctx.close(); }
{ const A = await open({done: SIX}); t(/Not checked off: yesterday/i.test(await A.text(".mcard")), "one missed day still gets its own question", await A.text(".mcard")); await A.ctx.close(); }
{ const A = await open({start: "2027-01-11", so: NOW, done: []}); t(!(await A.p.$(".qspell")), "a brand new member never sees the quiet week card"); await A.tab("training"); t(/starts with your first workout/.test(await A.text("#app")), "and Progress still says how it starts"); await A.ctx.close(); }
{ const acts = [{id: "a1", source: "manual", date: "2027-01-04", type: "run", name: "Run", mi: 3, minutes: 30}], A = await open({done: ["2027-01-04-0"], acts}); await A.tab("training"); const g = await A.text("#app"); await A.snap("progress-count");
  t(!/\bBehind\b|Some missed/.test(g) && /\d+ of \d+/.test(g), "Progress gives the count, never Behind", g); await A.ctx.close(); }
{ const A = await open({done: SIX.slice(0, 2)}); t(!(await A.p.$(".pmc")), "two workouts: nobody is asked to invite anyone"); await A.ctx.close(); }
{ const A = await open({done: SIX}); await A.tap('[data-act="go"][data-scr="foryou"]'); const c = await A.text(".pmc"); await A.snap("partner");
  t(/Training with someone\?/.test(c) && /They get their own plan, free/.test(c) && !/January 1|for life|Matthew/.test(c), "after the third workout, one invitation with today's true offer", c);
  await A.p.evaluate(() => { window.__sent = []; navigator.share = d => { __sent.push(d.text); return Promise.resolve(); }; }); await A.tap('[data-act="pmsend"]'); const m = await A.p.evaluate(() => __sent[0]);
  t(/The plan is free\. Want to do it with me\?/.test(m) && /src=ref-week1$/.test(m) && !/January/.test(m), "the message they send promises nothing that ended", m); t(!(await A.p.$(".pmc")), "asked once"); await A.ctx.close(); }
for (const o of [{start: "2027-01-11", so: NOW}, {start: "2026-12-28", done: ["2026-12-28-0"]}]){ const A = await open({...o, w: 320});   // smallest phone, largest text
  await A.p.evaluate(() => { document.documentElement.style.fontSize = "130%"; }); await A.p.clock.runFor(500);
  const o2 = await A.p.evaluate(() => [...document.querySelectorAll(".t6hero *, .qspell *")].filter(e => { const r = e.getBoundingClientRect(); return r.width && (r.right > innerWidth + 1 || r.left < -1); }).length + Math.max(0, document.documentElement.scrollWidth - innerWidth)); t(!o2, "nothing runs off a 320 point screen", String(o2)); await A.ctx.close(); }
await b.close(); srv.close(); console.log(bad ? bad + " FAILED" : "ALL PASSED"); process.exit(bad ? 1 : 0);
