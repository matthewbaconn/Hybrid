// Onboarding and log-in polish, version A (Dec 21, 2026): the checks from the build brief, on a 393x852 phone.
//   node tests/onboarding_polish.mjs        (CHROME=<path to chrome> to use an installed browser)
// 1 welcome fits with no scroll · 2 the route and chips animate, and stay still with reduced motion · 3 each goal has its own
// icon colour · 4 birthday and height open a sheet with Cancel / Done, Done saves, Cancel keeps the old value, under 18 is refused ·
// height is the app's own wheel, never a native select (Dec 22, TestFlight build 11: "Can't alter height"), in ft and in and in cm ·
// 5 a refresh mid-way comes back to the same screen and answers · 6 Apple shows only with the iPhone app's plugin · 7 the full
// sign-up form refuses Apple and Google without the 18+ box · 8 the old-icon note is one line · 9 haptics on iPhone only.
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
import {fileURLToPath} from "node:url";
const root = process.env.ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const PORT = 8243, BASE = "http://localhost:" + PORT + "/index.html";
const serve = (p, r) => fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); });
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html"; serve(p, r); }).listen(PORT);
let bad = 0; const t = (ok, name, extra) => { console.log((ok ? "ok   " : "FAIL ") + name + (ok || !extra ? "" : "  (" + extra + ")")); if (!ok) bad++; };
const b = await chromium.launch(process.env.CHROME ? {executablePath: process.env.CHROME} : {});

async function open(opt = {}){
  const ctx = await b.newContext({viewport: {width: 393, height: 852}, isMobile: true, hasTouch: true, colorScheme: "dark", reducedMotion: opt.reduced ? "reduce" : "no-preference"});
  const p = await ctx.newPage(); const st = {errors: [], apple: 0, google: 0, haptics: []};
  await p.exposeFunction("__hap", k => st.haptics.push(k));
  await p.addInitScript(o => { try { Object.defineProperty(Navigator.prototype, "webdriver", {get: () => false, configurable: true});
    if (!sessionStorage.getItem("pol-init")){ sessionStorage.setItem("pol-init", "1"); localStorage.setItem("hy-theme", "dark"); sessionStorage.setItem("hp-intro-seen", "1"); }
    if (o.units) localStorage.setItem("hy-units", o.units);
    if (o.standalone) Object.defineProperty(Navigator.prototype, "standalone", {get: () => true, configurable: true});
    if (o.ios) window.Capacitor = {isNativePlatform: () => true, getPlatform: () => "ios", Plugins: {
      MilesetAppleAuth: {async authorize(){ window.__appleCalls = (window.__appleCalls || 0) + 1; return {}; }},
      MilesetGoogleAuth: {async authorize(){ window.__googleCalls = (window.__googleCalls || 0) + 1; return {}; }},
      Haptics: {async impact(x){ window.__hap("impact:" + ((x && x.style) || "")); }, async notification(x){ window.__hap("notification:" + ((x && x.type) || "")); }, async selectionChanged(){ window.__hap("selection"); }}}};
    } catch(e){} }, opt);
  p.on("pageerror", e => st.errors.push(e.message));
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo|connect\.facebook|accounts\.google|appleid\.cdn/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => { const u = new URL(r.request().url());
    if (u.pathname === "/api/founding") return r.fulfill({json: {left: 32, max: 100}});
    if (u.pathname === "/api/auth/google/config") return r.fulfill({json: {client_id: "x.apps.googleusercontent.com", ios_client_id: "y.apps.googleusercontent.com"}});
    if (u.pathname === "/api/auth/apple") st.apple++;
    if (u.pathname === "/api/auth/google") st.google++;
    return r.fulfill({json: {}}); });
  if (opt.host) await p.route(u => u.hostname === opt.host, r => { const u = new URL(r.request().url()); let f = decodeURIComponent(u.pathname); if (f.endsWith("/")) f += "index.html";
    const file = path.join(root, f); if (!fs.existsSync(file)) return r.fulfill({status: 404, body: ""});
    return r.fulfill({body: fs.readFileSync(file), contentType: types[path.extname(f)] || "application/octet-stream"}); });
  await p.goto(opt.host ? "https://" + opt.host + "/index.html" : BASE); await p.waitForSelector(".welcome h1");
  return {ctx, p, st};
}
const tap = (p, sel) => p.evaluate(s => { const n = document.querySelector(s); if (!n) throw new Error("missing " + s); n.click(); }, sel);
const has = async (p, sel) => (await p.locator(sel).count()) > 0;
const wait = (p, sel, ms = 8000) => p.waitForSelector(sel, {timeout: ms}).then(() => true, () => false);
const done = async (name, o) => { t(o.st.errors.length === 0, name + ": no page errors", o.st.errors[0]); await o.ctx.close(); };
async function toAbout(p, picks = ["run", "strength"]){
  if (await has(p, '.welcome [data-act="d1"]')){ await tap(p, '.welcome [data-act="d1"]'); await wait(p, "#obg-h"); }
  for (const v of picks) await tap(p, '.ob-list [data-act="gpick"][data-v="' + v + '"]');
  for (let i = 0; i < 10 && !(await has(p, ".ob-about")); i++){
    if (await has(p, '.obg-foot [data-act="gnext"][disabled]') && await has(p, '.ob-list [data-act="gpick"]')) await tap(p, '.ob-list [data-act="gpick"]');
    await tap(p, '.obg-foot [data-act="gnext"]'); await p.waitForTimeout(150);
  }
  return wait(p, ".ob-about");
}
const wheel = (p, n, txt) => p.evaluate(([n, txt]) => { const w = document.querySelectorAll(".ob-psheet .wh")[n], i = [...w.children].findIndex(e => e.textContent === txt); if (i < 0) throw Error("no " + txt); w.scrollTop = i * 36; }, [n, txt]).then(() => p.waitForTimeout(200));   // turn the height wheel to a row
const rowText = (p, k) => p.evaluate(k => { const n = document.querySelector('[data-act="gsheet"][data-v="' + k + '"]'); return n ? n.innerText.replace(/\s+/g, " ") : ""; }, k);

/* the height sheet, already open: Done untouched, Cancel, the wheel, a redraw behind it, the arrow keys and a finger */
async function heightChecks(p, x){
  const row = () => rowText(p, "height"), reopen = async () => { await tap(p, '[data-act="gsheet"][data-v="height"]'); await wait(p, ".ob-psheet"); await p.waitForTimeout(450); };
  const mid = () => p.evaluate(() => [...document.querySelectorAll(".ob-psheet .wh")].map(w => { const r = w.getBoundingClientRect(), s = w.querySelector('[aria-selected="true"]'), q = s.getBoundingClientRect();
    return s.textContent + (Math.abs(q.top + q.height / 2 - r.top - r.height / 2) < 2 && w.getAttribute("aria-activedescendant") === s.id ? "" : " (off centre)"); }));
  const saved = () => p.evaluate(() => { const f = o => o && typeof o === "object" ? (typeof o.heightIn === "number" ? o.heightIn : Object.values(o).map(f).find(v => v != null)) : null; return f(JSON.parse(localStorage.getItem("hp-obdraft"))); });
  await p.waitForTimeout(450);
  t(await p.evaluate(() => !document.querySelector(".ob-psheet select") && document.querySelectorAll(".ob-psheet .wh").length) === x.n && (await mid()).join() === x.shown.join(), x.shown.join(" ") + ": the sheet shows the app's wheel, not a native select", (await mid()).join());
  t(await p.evaluate(() => document.activeElement === document.querySelector(".ob-psheet .wh")), "height: the wheel has the keyboard");
  t(await p.evaluate(() => { const c = getComputedStyle(document.querySelector(".ob-psheet")).backgroundColor; return !/^rgba/.test(c); }), "height: the page behind doesn't show through the wheel");
  await tap(p, ".ob-psheet-ok"); t((await row()) === "Height " + x.untouched, "height: Done without turning it saves what it shows", await row());
  await reopen(); for (const [n, v] of x.turn) await wheel(p, n, v);
  await tap(p, ".ob-psheet-x"); t((await row()) === "Height " + x.untouched, "height: Cancel puts the old value back", await row());
  await reopen(); for (const [n, v] of x.turn) await wheel(p, n, v);
  await p.evaluate(() => { const b = document.createElement("button"); b.dataset.act = "gpick"; b.dataset.k = "sex"; b.dataset.v = "x"; document.querySelector(".ob-about").append(b); b.click(); }); await p.waitForTimeout(150);   // another answer redraws the page behind the sheet
  t((await mid()).join(" ") === x.turned, "height: a redraw behind the sheet keeps the wheel where it was", (await mid()).join(" "));
  await tap(p, ".ob-psheet-ok"); t((await row()) === "Height " + x.turned && (await saved()) === x.inches, "height: Done saves the turned wheel", (await row()) + " " + (await saved()));
  await reopen(); await p.locator(".ob-psheet .wh").nth(x.row).focus(); await p.keyboard.press("ArrowDown"); await p.waitForTimeout(150);
  await tap(p, ".ob-psheet-ok"); t((await row()) === "Height " + x.next, "height: the down arrow moves it one row", await row());
  await reopen(); const b = await p.locator(".ob-psheet .wh").nth(x.row).boundingBox(), cdp = await p.context().newCDPSession(p);
  const at = dy => [{x: b.x + b.width / 2, y: b.y + b.height / 2 - dy}]; await cdp.send("Input.dispatchTouchEvent", {type: "touchStart", touchPoints: at(0)});
  for (let i = 1; i <= 9; i++){ await p.waitForTimeout(16); await cdp.send("Input.dispatchTouchEvent", {type: "touchMove", touchPoints: at(i * 10)}); } await cdp.send("Input.dispatchTouchEvent", {type: "touchEnd", touchPoints: []}); await p.waitForTimeout(800);
  t(await has(p, ".ob-psheet") && !/off/.test((await mid()).join()), "height: a finger turns the wheel and it settles on a row", (await mid()).join());
  await tap(p, ".ob-psheet-ok"); t(x.swipe.test(await row()), "height: what the finger picked is saved", await row());
}

// 1-3, 4, 5 and the web side of 6, in the web app
{ const o = await open(), p = o.p;
  await p.waitForTimeout(1300);
  const sz = await p.evaluate(() => [document.documentElement.scrollHeight, innerHeight, document.documentElement.scrollWidth, innerWidth]);
  t(sz[0] <= sz[1] + 1 && sz[2] <= sz[3] + 1, "welcome fits 393x852 with no scrolling", sz.join());
  const an = await p.evaluate(() => [...document.querySelectorAll(".welcome .wel-art *")].map(n => getComputedStyle(n)).filter(c => c.animationName !== "none")
    .map(c => ({n: c.animationName, end: (parseFloat(c.animationDelay) + parseFloat(c.animationDuration)) * (/ms$/.test(c.animationDuration) ? 0.001 : 1)})));
  t(an.some(a => a.n === "wa-draw") && an.filter(a => a.n === "wa-chip" || /chip|pop/.test(a.n)).length >= 3, "welcome: the route line draws in and the chips follow", JSON.stringify(an.map(a => a.n)));
  t(an.length && Math.max(...an.map(a => a.end)) <= 1.2, "welcome: the animation is over within 1.2 seconds", String(Math.max(...an.map(a => a.end))));
  await tap(p, '.welcome [data-act="d1"]'); await wait(p, "#obg-h");
  const cols = await p.evaluate(() => [...document.querySelectorAll(".ob-list .ob-gic")].map(n => getComputedStyle(n).backgroundColor));
  // color key v3 (Dec 21): run, weight loss and HYROX red; strength Bone; ride, swim and tri rose; other Stone
  const KEY = {run: "rgb(168, 31, 35)", strength: "rgb(246, 242, 235)", hyrox: "rgb(168, 31, 35)", bike: "rgb(255, 154, 165)", swim: "rgb(255, 154, 165)", tri: "rgb(255, 154, 165)", lose: "rgb(168, 31, 35)", other: "rgb(185, 179, 170)"};
  const byGoal = await p.evaluate(() => Object.fromEntries([...document.querySelectorAll('.ob-list [data-act="gpick"]')].map(r => [r.dataset.v, getComputedStyle(r.querySelector(".ob-gic")).backgroundColor])));
  const off = Object.entries(KEY).filter(([k, c]) => byGoal[k] && byGoal[k] !== c);
  t(cols.length >= 6 && !off.length, "goals: icon tiles follow the color key (red, Bone, rose, Stone)", JSON.stringify(off));
  t(!cols.some(c => { const m = c.match(/\d+(\.\d+)?/g).map(Number); return m[1] > m[0] + 40 && m[1] > m[2] + 40; }), "goals: no green icon (Matthew's no-green rule)");
  await tap(p, '.ob-list [data-act="gpick"][data-v="run"]');
  const chk = await p.evaluate(() => getComputedStyle(document.querySelector('.ob-row[aria-pressed="true"] .ob-chk')).backgroundColor);
  t(chk === "rgb(246, 242, 235)", "goals: a chosen goal shows a Bone check", chk);
  t(o.st.haptics.length === 0, "web app: no haptics call (iPhone only)");
  await o.ctx.close(); }

{ const o = await open(), p = o.p;
  t(await toAbout(p), "reach A bit about you");
  t(!(await has(p, ".ob-psheet")), "about: no sheet until a row is tapped");
  await tap(p, '[data-act="gsheet"][data-v="bday"]'); await wait(p, ".ob-psheet");
  const sh = await p.evaluate(() => ({cancel: document.querySelector(".ob-psheet .ob-psheet-x")?.textContent.trim(), done: document.querySelector(".ob-psheet .ob-psheet-ok")?.textContent.trim(),
    grab: !!document.querySelector(".ob-psheet .ob-grab"), dialog: document.querySelector(".ob-psheet")?.getAttribute("role"), date: document.querySelector(".ob-psheet input#g-bday")?.type,
    back: !!document.querySelector(".ob-psheet-back"), r: getComputedStyle(document.querySelector(".ob-psheet")).borderTopLeftRadius,
    w: document.querySelector(".ob-psheet").getBoundingClientRect().width}));
  t(sh.cancel === "Cancel" && sh.done === "Done" && sh.grab && sh.dialog === "dialog" && sh.date === "date" && sh.back, "birthday: a sheet with a grabber, Cancel, Done and the phone's date picker", JSON.stringify(sh));
  t(Math.abs(sh.w - 393) <= 1, "birthday: the sheet spans the phone's width", String(sh.w));
  await p.fill("#g-bday", "1999-04-02"); await tap(p, ".ob-psheet-x");
  t(!(await has(p, ".ob-psheet")) && /Add/.test(await rowText(p, "bday")), "birthday: Cancel closes and keeps the old value", await rowText(p, "bday"));
  await tap(p, '[data-act="gsheet"][data-v="bday"]'); await wait(p, ".ob-psheet");
  await p.fill("#g-bday", "2015-01-01"); await tap(p, ".ob-psheet-ok");
  t(await has(p, ".ob-psheet") && /18 and older/.test(await p.innerText(".ob-psheet")), "birthday: under 18 is refused, the sheet stays open");
  await p.fill("#g-bday", "1999-04-02"); await tap(p, ".ob-psheet-ok");
  t(!(await has(p, ".ob-psheet")) && /Apr 2, 1999/.test(await rowText(p, "bday")), "birthday: Done saves it", await rowText(p, "bday"));
  await tap(p, '[data-act="gsheet"][data-v="height"]'); await wait(p, ".ob-psheet");
  await p.keyboard.press("Escape"); await p.waitForTimeout(100);
  t(!(await has(p, ".ob-psheet")) && /Add/.test(await rowText(p, "height")), "height: Escape closes the sheet and sets nothing");   // the next check: it still opens on 5 ft 9 in, not on the first row
  await tap(p, '[data-act="gsheet"][data-v="height"]'); await wait(p, ".ob-psheet");
  await heightChecks(p, {n: 2, shown: ["5 ft", "9 in"], untouched: "5 ft 9 in", turn: [[0, "6 ft"], [1, "2 in"]], turned: "6 ft 2 in", inches: 74, row: 1, next: "6 ft 3 in", swipe: /^Height 6 ft ([4-9]|1[01]) in$/});
  await tap(p, '[data-act="gsheet"][data-v="height"]'); await wait(p, ".ob-psheet"); await wheel(p, 0, "5 ft"); await wheel(p, 1, "10 in"); await tap(p, ".ob-psheet-ok");
  t(/5 ft 10 in/.test(await rowText(p, "height")), "height: opened again and changed again", await rowText(p, "height"));
  await p.reload(); await p.waitForTimeout(600);
  t(await wait(p, ".ob-about") && /Apr 2, 1999/.test(await rowText(p, "bday")) && /5 ft 10 in/.test(await rowText(p, "height")), "a refresh mid-way comes back to the same screen with the answers");
  await tap(p, '.obg-foot [data-act="gnext"]'); if (await p.waitForSelector(".obg-offer", {timeout: 4000}).then(() => true, () => false)) await tap(p, ".ofr-cta"); await wait(p, ".ob-sheet");   // Dec 21: the Founding offer comes before the account
  await p.waitForSelector('.ob-sheet .ob-fbar [role="progressbar"]', {timeout: 5000}).catch(() => {});   // the count arrives a moment after the sheet; a slow machine read the bar too early (Dec 22)
  const sv = await p.evaluate(() => ({apple: document.querySelectorAll('.ob-sheet [data-act="appleauth"]').length, email: document.querySelectorAll('.ob-sheet [data-act="authemail"]').length,
    found: document.querySelector(".ob-sheet .ob-fbar")?.innerText.replace(/\s+/g, " "), bar: document.querySelector('.ob-sheet .ob-fbar [role="progressbar"]')?.getAttribute("aria-valuenow"),
    plan: document.querySelector(".ob-sheet #a-saveplan")?.textContent}));
  t(sv.apple === 0, "save sheet (web app): no Apple button");
  t(sv.email === 1 && /weeks to/.test(sv.plan || ""), "save sheet: the plan line and Continue with email", JSON.stringify(sv));
  t(/32 spots left/.test(sv.found || "") && sv.bar === "68", "save sheet: the real Founding 100 count as a bar", JSON.stringify(sv));
  // Mac simulator (Build 11): Log in reached from the sign-up form said "Your plan is ready. Create a free account..."
  await tap(p, '.ob-sheet [data-act="authemail"]'); await wait(p, "#a-email");
  await tap(p, '#authform [data-act="authlogin"]'); await wait(p, "#authform.lgA");
  const lt = await p.innerText("#authform");
  t(/Welcome back/.test(lt) && !/Your plan is ready|Create a free account/.test(lt), "Log in from the sign-up form: no sign-up line under Welcome back", lt.slice(0, 120));
  await tap(p, '#authform [data-act="authsignup"]'); await wait(p, "#a-email");
  await tap(p, '#authform [data-act="authback"]'); await p.waitForTimeout(200);
  if (!(await has(p, ".ob-sheet"))){ await tap(p, '.obg-foot [data-act="gnext"]').catch(() => {}); if (await wait(p, ".obg-offer", 3000)) await tap(p, ".ofr-cta"); await wait(p, ".ob-sheet", 3000); }
  await tap(p, '.ob-sheet [data-act="authback"]'); await p.waitForTimeout(150);
  await tap(p, '.obg-top [data-act="gback"], [data-act="gback"]'); await p.waitForTimeout(150);
  for (let i = 0; i < 8 && !(await has(p, ".welcome h1")); i++){ await tap(p, '[data-act="gback"]'); await p.waitForTimeout(120); }
  t(await p.evaluate(() => localStorage.getItem("hp-obdraft")) === null, "back on the start page: the saved answers are cleared");
  await done("web onboarding", o); }

// the height wheel in cm (the unit of the report)
{ const o = await open({units: "metric"}), p = o.p;
  t(await toAbout(p), "metric: reach A bit about you");
  await tap(p, '[data-act="gsheet"][data-v="height"]'); await wait(p, ".ob-psheet");
  await heightChecks(p, {n: 1, shown: ["175 cm"], untouched: "175 cm", turn: [[0, "182 cm"]], turned: "182 cm", inches: 71.7, row: 0, next: "183 cm", swipe: /^Height (18[4-9]|19\d) cm$/});
  await done("height in cm", o); }

// 2 with reduced motion
{ const o = await open({reduced: true}), p = o.p;
  const an = await p.evaluate(() => [...document.querySelectorAll(".welcome .wel-art *")].filter(n => getComputedStyle(n).animationName !== "none").length);
  t(an === 0, "reduced motion: the welcome art doesn't animate", String(an));
  await done("reduced motion", o); }

// 6, 7 and haptics in the iPhone app (fake plugins)
{ const o = await open({ios: true}), p = o.p;
  await tap(p, '.welcome [data-act="d1"]'); await wait(p, "#obg-h");
  await tap(p, '.ob-list [data-act="gpick"][data-v="run"]'); await p.waitForTimeout(100);
  t(o.st.haptics.some(h => /impact:LIGHT|impact:light/i.test(h)), "iPhone app: a light tap when a goal is picked", o.st.haptics.join());
  t(await toAbout(p, ["strength"]), "iPhone app: reach A bit about you");
  await tap(p, '[data-act="gsheet"][data-v="bday"]'); await wait(p, ".ob-psheet"); await p.fill("#g-bday", "1999-04-02");
  const n0 = o.st.haptics.length; await tap(p, ".ob-psheet-ok"); await p.waitForTimeout(100);
  t(o.st.haptics.length > n0, "iPhone app: a light tap on Done");
  await tap(p, '.obg-foot [data-act="gnext"]'); if (await p.waitForSelector(".obg-offer", {timeout: 4000}).then(() => true, () => false)) await tap(p, ".ofr-cta"); await wait(p, ".ob-sheet");   // Dec 21: the Founding offer comes before the account
  await wait(p, '.ob-sheet .gsi [data-act="googleauth"]');
  const order = await p.evaluate(() => [...document.querySelectorAll(".ob-sheet .gsi button, .ob-sheet .emailbtn")].map(b => b.dataset.act));
  t(order.slice(0, 3).join() === "appleauth,googleauth,authemail", "save sheet (iPhone app): Apple, then Google, then email", order.join());
  await done("iPhone onboarding", o); }

{ const o = await open({ios: true}), p = o.p;
  await tap(p, ".wel-login"); await wait(p, "#authform.lgA");
  t(await has(p, '#authform.lgA [data-act="appleauth"]'), "log in (iPhone app): Sign in with Apple shows");
  await tap(p, '[data-act="authsignup"]'); await wait(p, "#a-agree");
  await wait(p, '#authform [data-act="googleauth"]');   // Google shows once the server has answered, which a slow machine sees late
  t(await has(p, '#authform [data-act="appleauth"]') && await has(p, '#authform [data-act="googleauth"]'), "sign-up form (iPhone app): Apple and Google show");
  await tap(p, '#authform [data-act="appleauth"]'); await p.waitForTimeout(150);
  t(/18 or older/.test(await p.innerText("#authform")) && !(await p.evaluate(() => window.__appleCalls || 0)) && o.st.apple === 0, "sign-up: Apple is refused without the 18+ box");
  await tap(p, '#authform [data-act="googleauth"]'); await p.waitForTimeout(150);
  t(/18 or older/.test(await p.innerText("#authform")) && !(await p.evaluate(() => window.__googleCalls || 0)) && o.st.google === 0, "sign-up: Google is refused without the 18+ box");
  await p.check("#a-agree"); await tap(p, '#authform [data-act="appleauth"]'); await p.waitForTimeout(200);
  t(await p.evaluate(() => window.__appleCalls || 0) === 1, "sign-up: with the box ticked, Apple goes ahead");
  await done("iPhone sign-up", o); }

// web log-in: no Apple; the old-icon note is one line (an old Home Screen icon at app.hybrdrunning.com)
{ const o = await open(), p = o.p;
  await tap(p, ".wel-login"); await wait(p, "#authform.lgA");
  t(!(await has(p, '[data-act="appleauth"]')), "log in (web app): no Apple button");
  const lg = await p.evaluate(() => ({h: document.querySelector("#authform.lgA h2")?.textContent, sw: document.querySelector("#a-remember")?.getAttribute("role"), fg: !!document.querySelector('[data-act="authforgot"]'),
    card: document.querySelectorAll(".lgA-card #a-email, .lgA-card #a-pass").length}));
  t(lg.h === "Log in" && lg.sw === "switch" && lg.fg && lg.card === 2, "log in: grouped email and password, a Remember me switch, Forgot password?", JSON.stringify(lg));
  await done("web log in", o); }
{ const o = await open({host: "app.hybrdrunning.com", standalone: true}), p = o.p;
  await tap(p, ".wel-login"); await wait(p, "#authform.lgA");
  const n = await p.evaluate(() => { const e = document.querySelector(".oldicon"); if (!e) return null; const lh = parseFloat(getComputedStyle(e).lineHeight) || parseFloat(getComputedStyle(e).fontSize) * 1.4; return {h: e.getBoundingClientRect().height, lh, txt: e.innerText}; });
  t(n && n.h <= n.lh * 1.5, "old Home Screen icon: one muted line", JSON.stringify(n));
  await done("old icon", o); }

await b.close(); srv.close();
console.log(bad ? bad + " failed" : "ALL ONBOARDING POLISH CHECKS PASSED"); process.exit(bad ? 1 : 0);
