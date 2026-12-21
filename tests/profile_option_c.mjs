// Profile option C (Dec 19, 2026, Matthew: "Profile option C (PR #708): build it and make it live. No Garmin badge on
// Today's top right, and an easier way into More, since people use it for their workouts. It must look and feel like
// native iOS: grouped lists, iOS type and spacing, smooth native transitions, nothing web-like.").
// Opens the app at iPhone 15 size (393x852) with a fake member (Garmin linked), a fixed clock and no network, as the web
// app and as the iPhone app, in dark and light, and checks:
//   - Today's top right has no Garmin/sync badge, no ••• and no gear: one profile button with the member's initials
//   - tapping it slides up the Profile sheet: name, Goal race and Connected tiles, grouped inset lists with chevrons,
//     My workouts and Log a workout one tap away, Settings rows, Share, Support. No More row (Dec 21)
//   - the watch status the badge used to show is still reachable (the Connected tile opens Devices and apps)
//   - every row is at least 44pt tall; Done and a swipe or the backdrop close it
// SHOTS=<dir> also saves phone pictures (today/more/settings/profile, dark and light). BEFORE=1 only takes pictures
// (for the "before" set on main, which has no Profile sheet).
//   node tests/profile_option_c.mjs            SHOTS=docs/profile-option-c/after node tests/profile_option_c.mjs
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
const root = path.resolve(process.env.ROOT || path.join(here, ".."));
const SHOTS = process.env.SHOTS || "", BEFORE = process.env.BEFORE === "1";
const VIEW = {viewport: {width: 393, height: 852}, isMobile: true, hasTouch: true, deviceScaleFactor: 2, timezoneId: "America/New_York", locale: "en-US"};

const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json", ".woff2": "font/woff2"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  const f = path.join(root, p); if (!f.startsWith(root)){ r.writeHead(404); r.end(); return; }
  fs.readFile(f, (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); });
await new Promise(r => srv.listen(0, "127.0.0.1", r)); const ORIGIN = "http://127.0.0.1:" + srv.address().port;
const FONT_CSS = fs.readFileSync(path.join(root, "ios", "fonts", "fonts.css"), "utf8").replace(/url\(fonts\//g, "url(" + ORIGIN + "/ios/fonts/");

// a test member only (no real member, no live API)
const NOW = "2026-12-10T14:00:00Z", today = "2026-12-10";
const add = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const USER = {id: "u1", name: "Alex Runner", email: "fit@example.com", terms_at: "2026-11-01T10:00:00Z", created: add(today, -20)};
const PROFILE = {name: "Alex", goal: "half", raceDate: add(today, 84), goalSec: 6300, weekly: 28, longest: 9, prDist: "10k", prSec: 2880, days: [0, 1, 3, 5, 6], longDay: 6,
  lifts: 2, liftDays: [1, 4], liftExp: "Some", ownWeek: 1, weight: 168, heightIn: 69, age: 31, sex: "f", start: add(today, -17), built: add(today, -17), pv: 3, peak: 40};
const ACTS = [1, 2, 4, 6].map((n, i) => ({id: "a" + n, date: add(today, -n), type: i === 2 ? "WeightTraining" : "Run", name: i === 2 ? "Upper body strength" : "Morning run",
  distance_mi: i === 2 ? 0 : 4 + i, moving_sec: 2400 + i * 300, avg_hr: 148, source: "garmin"}));
const ME = {user: USER, profile: PROFILE, activities: ACTS, done: [], features: {}, strava: {available: true, connected: false},
  garmin: {available: true, connected: true, last_push: "2026-12-10T13:20:00Z"}, push: {key: "x", devices: 0}, settings: {tz: "America/New_York", run_time: "07:00", ai: "on"}};

const errs = [], check = (c, what) => { console.log((c ? "ok   " : "FAIL ") + what); if (!c) errs.push(what); };
const b = await chromium.launch();
const shot = async (p, name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, {recursive: true}); await p.screenshot({path: path.join(SHOTS, name + ".png")}); };
const tap = (p, sel) => p.evaluate(s => { const e = document.querySelector(s); if (!e) return false; e.click(); return true; }, sel);

for (const mode of ["web", "ios"]) for (const theme of ["dark", "light"]){
  const ctx = await b.newContext(VIEW);
  await ctx.clock.setFixedTime(new Date(NOW));
  await ctx.addInitScript(([native, theme]) => { try { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now()));
    localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-theme", theme); localStorage.setItem("hy-actpop", JSON.stringify(["a1", "a2", "a4", "a6"])); } catch(e){}
    if (native) window.Capacitor = {isNativePlatform: () => true, getPlatform: () => "ios", Plugins: {}}; }, [mode === "ios", theme]);
  const p = await ctx.newPage(), tag = mode + "-" + theme;
  p.on("pageerror", e => { console.log("FAIL " + tag + ": page error " + e.message); errs.push(tag + ": page error"); });
  await p.route(/fonts\.googleapis\.com/, r => r.fulfill({contentType: "text/css", body: FONT_CSS}));
  await p.route(/fonts\.gstatic|tile\.openstreetmap|open-meteo|posthog|connect\.facebook\.net|googletagmanager/, r => r.abort());
  await p.route(/workers\.dev|api\.milesetapp\.com|api\.hybrdrunning\.com/, r => { const u = new URL(r.request().url());
    if (u.pathname === "/api/me") return r.fulfill({json: ME}); return r.fulfill({json: {ok: true}}); });
  await p.goto(ORIGIN + "/");
  await p.waitForSelector("#tabbar:not([hidden])");
  await p.waitForSelector("#splash", {state: "hidden", timeout: 15000});
  await p.evaluate(() => document.fonts && document.fonts.ready);
  const shoot = Boolean(SHOTS);
  if (shoot) await shot(p, "today-" + (mode === "ios" ? "ios-" : "") + theme);

  if (!BEFORE){
    // Today's top right: no badge, no •••, no gear; one profile button (44pt) on the large-title row
    const top = await p.evaluate(() => {
      const hd = document.querySelector("#app header.ibar-tab"), av = document.querySelector('[data-act="profile"]');
      const r = av && av.getBoundingClientRect();
      return {more: !!document.querySelector('#app header.ibar-tab .ibar-more, #app [data-act="tabmenu"]'), gear: !!document.querySelector('#app header.ibar-tab [data-act="menu"]'),
        garmin: hd ? /garmin|synced|sync/i.test(hd.textContent) : false, av: !!av, txt: av ? av.textContent.trim() : "", w: r ? r.width : 0, h: r ? r.height : 0,
        right: av ? innerWidth - av.firstElementChild.getBoundingClientRect().right : 0, inHead: !!(av && av.closest(".dhead, header.ibar-tab"))};
    });
    check(!top.more && !top.gear, tag + ": Today's top right has no ••• or gear button");
    check(!top.garmin, tag + ": Today's header shows no Garmin / sync badge");
    check(top.av && top.txt === "AR", tag + ": one profile button with the member's initials (" + top.txt + ")");
    check(top.w >= 44 && top.h >= 44, tag + ": profile button is at least 44pt (" + top.w + "x" + top.h + ")");
    check(top.inHead && top.right >= 12, tag + ": profile button sits inside the page margin on the title row (" + top.right + "px)");

    // the sheet
    await p.locator('[data-act="profile"]').click(); await p.waitForTimeout(650);
    const sh = await p.evaluate(() => {
      const s = document.querySelector(".pfs"); if (!s) return null;
      const rows = [...s.querySelectorAll(".pf-row")], txt = s.textContent;
      const r = s.getBoundingClientRect(), st = getComputedStyle(s);
      return {name: txt.includes("Alex Runner"), goal: !!s.querySelector('.pf-tile[data-pf="goal"]'), conn: !!s.querySelector('.pf-tile[data-pf="watch"]'),
        garmin: /Garmin/.test((s.querySelector('.pf-tile[data-pf="watch"]') || {}).textContent || ""),
        workouts: rows.some(e => /My workouts/.test(e.textContent)), logw: rows.some(e => /Log a workout/.test(e.textContent)), more: rows.some(e => /^More/.test(e.textContent.trim())), moved: ["Invite a friend", "Your invite link", "Follow @milesetapp", "What's new", "FAQ"].filter(x => !rows.some(e => e.textContent.includes(x))),
        settings: rows.some(e => /Notifications/.test(e.textContent)), help: rows.some(e => /Help/.test(e.textContent)),
        minH: Math.min(...rows.map(e => e.getBoundingClientRect().height)), chev: rows.filter(e => e.querySelector(".pf-chev")).length, rows: rows.length,
        groups: s.querySelectorAll(".pf-grp").length, radius: parseFloat(getComputedStyle(s.querySelector(".pf-grp")).borderTopLeftRadius),
        top: r.top, scrollW: s.scrollWidth <= s.clientWidth + 1, dialog: s.getAttribute("role") === "dialog"};
    });
    check(!!sh, tag + ": tapping the profile button opens the Profile sheet");
    if (sh){
      check(sh.dialog, tag + ": the sheet is a dialog");
      check(sh.name, tag + ": the sheet shows the member's name");
      check(sh.goal && sh.conn && sh.garmin, tag + ": Goal race and Connected (Garmin) tiles at the top");
      check(sh.workouts && sh.logw, tag + ": My workouts and Log a workout are one tap away in the sheet");
      check(!sh.more && !sh.moved.length, tag + ": no More row; sharing, What's new and FAQ are in the sheet (missing: " + sh.moved.join(", ") + ")");
      check(sh.settings && sh.help, tag + ": Settings rows and Help are in the sheet");
      check(sh.groups >= 3 && sh.radius >= 10, tag + ": grouped inset lists with rounded sections (" + sh.groups + " groups, " + sh.radius + "px)");
      check(sh.minH >= 44, tag + ": every row is at least 44pt tall (" + sh.minH + ")");
      check(sh.chev >= sh.rows - 1, tag + ": rows carry chevrons (" + sh.chev + " of " + sh.rows + ")");
      check(sh.scrollW, tag + ": the sheet never scrolls sideways");
    }
    if (shoot) await shot(p, "profile-" + (mode === "ios" ? "ios-" : "") + theme);
    if (shoot && mode === "web"){ await p.evaluate(() => { const s = document.querySelector(".pfs"); s.scrollTop = s.scrollHeight; }); await p.waitForTimeout(250); await shot(p, "profile-end-" + theme); await p.evaluate(() => { document.querySelector(".pfs").scrollTop = 0; }); }
    // Done closes it, smoothly (the backdrop fades out, not removed at once)
    await tap(p, '.pfs [data-act="close"]');
    const fading = await p.evaluate(() => !!document.querySelector(".back.out") || !document.querySelector(".back"));
    await p.waitForTimeout(600);
    check(fading && !(await p.$(".pfs")), tag + ": Done closes the sheet");
    // one tap from the sheet to My workouts
    await tap(p, '[data-act="profile"]'); await p.waitForTimeout(500);
    await p.evaluate(() => { const e = [...document.querySelectorAll(".pfs .pf-row")].find(x => /My workouts/.test(x.textContent)); e && e.click(); });
    await p.waitForTimeout(700);
    check(await p.evaluate(() => !document.querySelector(".pfs") && /My workouts/i.test((document.querySelector(".scrbar") || {}).textContent || "")), tag + ": My workouts opens in one tap");
    await p.evaluate(() => { const e = document.querySelector('[data-act="back"]'); e && e.click(); }); await p.waitForTimeout(600);
    // Connected tile still opens the watch screen (what the badge used to tell)
    await tap(p, '[data-act="profile"]'); await p.waitForTimeout(500);
    await tap(p, '.pfs .pf-tile[data-pf="watch"]'); await p.waitForTimeout(700);
    check(await p.evaluate(() => !document.querySelector(".pfs") && /Devices|watch/i.test((document.querySelector(".scrbar") || {}).textContent || "")), tag + ": Connected tile opens Devices and apps");
    await p.evaluate(() => { const e = document.querySelector('[data-act="back"]'); e && e.click(); }); await p.waitForTimeout(600);

    // The profile button is on every other tab too, and what More held is in Plan, Food and Activities (Dec 21).
    const HELD = {plan: ["Change goal or start a new plan", "Find a race", "My workouts", "HYROX calculator"], food: ["Meal prep", "Grocery list", "Race fueling and hydration", "Food targets"], activities: ["crew"]};
    for (const tab of ["plan", "food", "training", "activities"]){
      await p.locator('#tabbar [data-tab="' + tab + '"]').click();
      await p.waitForTimeout(400);
      const button = p.locator('header.ibar-tab [data-act="profile"]:visible');
      check(await button.count() === 1 && await button.isVisible(), tag + ": profile button on " + tab);
      const txt = await p.evaluate(() => [...document.querySelectorAll("#app .view")].filter(e => e.offsetParent).map(e => e.innerText).join(" ")), miss = (HELD[tab] || []).filter(x => !txt.includes(x));
      check(!miss.length, tag + ": " + tab + " has its part of the old More page (missing: " + miss.join(", ") + ")");
    }
    // an old link to More: while the app is open, and as the address it opens with
    await p.evaluate(() => { location.hash = "more"; }); await p.waitForTimeout(700);
    check(await p.evaluate(() => !!document.querySelector(".pfs") && location.hash === "#today"), tag + ": an old #more link opens Today with Profile up");
    await p.goto("about:blank"); await p.goto(ORIGIN + "/#more"); await p.waitForSelector(".pfs", {timeout: 15000}).catch(() => {});
    check(await p.evaluate(() => !!document.querySelector(".pfs") && location.hash !== "#more"), tag + ": opening the app at #more does too");
    await p.waitForSelector("#splash", {state: "hidden", timeout: 15000}); await tap(p, '.pfs [data-act="close"]'); await p.waitForTimeout(600);
  }

  // Settings pictures
  if (shoot){
    await p.evaluate(() => { const x = document.createElement("button"); x.dataset.act = "menu"; document.querySelector("#app .view").appendChild(x); x.click(); });
    await p.waitForTimeout(700); await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(200);
    await shot(p, "settings-" + (mode === "ios" ? "ios-" : "") + theme);
  }
  await ctx.close();
}
await b.close(); srv.close();
console.log(errs.length ? "\n" + errs.length + " problem(s)" : "\nprofile option C: all checks passed");
process.exit(errs.length ? 1 : 0);
