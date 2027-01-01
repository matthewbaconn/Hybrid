// Creator gift pages (Dec 9, 2026): app.milesetapp.com/c/<code>, "A gift from <creator>".
// Runs its own local API on a throwaway database and a local copy of the app, so it never touches live data.
//   cd api && node ../tests/creators.mjs                      (SHOTS=<dir> also writes the light and dark phone pictures there)
// Checks:
//   - the /c/<code> route (on the app's address): an active creator counts one visit and lands on /?src=creator_<code>;
//     an unknown, switched-off or malformed code lands on the plain front door; bots and previews aren't counted
//   - the creator list: owner only to read or change; bad codes, bad photo and clip links are refused; the seeded test creator is off
//   - GET /api/creator/<code> answers for active creators only (name, photo, clip; nothing else)
//   - sign-up with referral_code stores referral_code and referral_free_until (+30 days), logs referral_signup, leaves the
//     Founding 100 number alone, and an unknown/off/missing code stores nothing; /api/me carries both fields (iOS build 2)
//   - HQ: /api/hq-state carries visits, sign-ups and started per creator
//   - the page: copy, three checks, button, light and dark; unknown code -> the normal page; ?ref=<code> works and shows as
//     ?src=creator_<code>; the Meta Pixel PageView still fires; the code survives a reload and the sign-up and is gone after 30 days
import http from "node:http";
import fs from "node:fs"; import path from "node:path";
import {spawn, execFileSync} from "node:child_process";
import {mkdtempSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createRequire} from "node:module";
import {d1exec} from "./d1_local.mjs";
const {chromium} = createRequire(import.meta.url)("playwright");   // CommonJS lookup also finds a globally installed Playwright

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const PORT = 8795, APP_PORT = 8796, API = "http://127.0.0.1:" + PORT, SITE = "http://localhost:8000/", OWNER = "owner-creators@mileset-test.dev";
const BOX = "ab".repeat(32);
let failed = 0;
const ok = (cond, msg) => { console.log((cond ? "ok " : "::error::") + msg); if (!cond) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));

const dir = mkdtempSync(join(tmpdir(), "creators-"));
const sql = q => JSON.parse(d1exec(dir, q))[0].results;
execFileSync("npx", ["wrangler", "d1", "migrations", "apply", "hybrid", "--local", "--persist-to", dir], {stdio: "ignore", env: {...process.env, CI: "1"}});
const dev = spawn("npx", ["wrangler", "dev", "--var", "AI_ASK_ALL:0", "--port", String(PORT), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir,
  "--inspector-port", "9295", "--var", "OWNER_EMAIL:" + OWNER, "--var", "HQ_GITHUB:off"], {stdio: ["ignore", process.env.DEV_LOG ? fs.openSync(process.env.DEV_LOG, "w") : "ignore", process.env.DEV_LOG ? fs.openSync(process.env.DEV_LOG, "a") : "ignore"], detached: true});
// a second copy of the same Worker and database that sees itself as app.milesetapp.com, to test the /c/<code> route
// (--local-upstream is the host the Worker believes it was called on)
const appDev = () => spawn("npx", ["wrangler", "dev", "--var", "AI_ASK_ALL:0", "--port", String(APP_PORT), "--inspector-port", "9296", "--local-upstream", "app.milesetapp.com", "--persist-to", dir,
  "--var", "OWNER_EMAIL:" + OWNER, "--var", "HQ_GITHUB:off"], {stdio: "ignore", detached: true});
let dev2 = null;

// the app, from this checkout, pointed at the local API (what the PR checks do with sed)
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json", ".webp": "image/webp"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; }
    if (p === "/index.html") b = Buffer.from(b.toString().replace('const API = "https://hybrid-api.hybridapp.workers.dev";', 'const API = "' + API + '";'));
    r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(8000);
let browser;
const stop = async () => { try { process.kill(-dev.pid); } catch(e){} try { if (dev2) process.kill(-dev2.pid); } catch(e){} srv.close(); try { if (browser) await browser.close(); } catch(e){} rmSync(dir, {recursive: true, force: true}); };

// a request to the app's own address (app.milesetapp.com): same Worker, the Host header says which site it is
const hit = (p, ua = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148") => new Promise((res, rej) => {
  const q = http.request({host: "127.0.0.1", port: APP_PORT, path: p, method: "GET", headers: {"User-Agent": ua}}, r => { r.resume(); r.on("end", () => res({status: r.statusCode, loc: r.headers.location || "", cc: r.headers["cache-control"] || ""})); });
  q.on("error", rej); q.end(); });
// one retry on a dropped idle connection (the local server closes sockets that sat idle while a database query ran)
const call = async (token, method, p, data, hdr = {}) => { const go = () => fetch(API + p, {method, headers: {"Content-Type": "application/json", Origin: "http://localhost:8000", ...hdr, ...(token ? {Authorization: "Bearer " + token} : {})}, body: data ? JSON.stringify(data) : undefined});
  try { return await go(); } catch(e){ await sleep(300); return await go(); } };
const signup = async (email, extra = {}) => { const r = await call(null, "POST", "/api/signup", {email, password: "Creator-test-123!", name: "Creator Test", agree: true, adult: true, ...extra}); return {status: r.status, ...(await r.json())}; };
const q1 = s => sql(s)[0];
const day = () => new Date().toISOString().slice(0, 10);

try {
  for (let i = 0; i < 40; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await sleep(1500); }
  // sign-ups are limited to 10 a minute per address, so this test makes only 8 before the browser part
  const owner = (await signup(OWNER)).token, none1 = await signup("none-" + Date.now() + "@mileset-test.dev"), memberA = none1;
  ok(!!owner && !!none1.token, "signed up a throwaway owner and a member (no code)");

  // ---- the list and its rules ----
  ok((await call(null, "GET", "/api/admin/creators")).status === 401, "creator list: no login -> 401");
  ok((await call(memberA.token, "GET", "/api/admin/creators")).status === 403, "creator list: a member -> 403");
  ok((await call(memberA.token, "POST", "/api/admin/creators", {code: "nope", name: "Nope"})).status === 403, "adding a creator: a member -> 403");
  let list = (await (await call(owner, "GET", "/api/admin/creators")).json()).creators;
  ok(list.length === 1 && list[0].code === "test-creator" && list[0].active === false, "seeded with one test creator, switched off");
  ok((await call(null, "GET", "/api/creator/test-creator")).status === 404, "the test creator's page data is hidden while it is off");
  for (const [bad, why] of [[{code: "abcd1234", name: "X"}, "a code shaped like a member invite (8 hex characters)"], [{code: "A", name: "X"}, "a one-letter code"], [{code: "has space", name: "X"}, "a code with a space"], [{code: "good-code", name: ""}, "no name"],
      [{code: "good-code", name: "X", photo_url: "javascript:alert(1)"}, "a javascript: photo"], [{code: "good-code", name: "X", photo_url: "http://x.test/a.jpg"}, "a plain http photo"], [{code: "good-code", name: "X", clip_url: "brand/clip.mp4"}, "a clip that is not an https link"]]){
    const r = await call(owner, "POST", "/api/admin/creators", bad); ok(r.status === 400, "refused: " + why + " (" + r.status + ")"); }
  const add = await call(owner, "POST", "/api/admin/creators", {code: "Gift-Demo", name: "Demo Runner", photo_url: "brand/creator-test.svg", clip_url: "https://cdn.example.test/clip.mp4", active: true});
  list = (await add.json()).creators; const gd = list.find(c => c.code === "gift-demo");
  ok(add.status === 200 && gd && gd.name === "Demo Runner" && gd.active === true && gd.visits === 0, "owner adds a creator (code lowercased)");
  ok((await call(owner, "POST", "/api/admin/creators", {code: "gift-demo", name: "Demo Runner Two", photo_url: "brand/creator-test.svg", clip_url: null, active: true})).status === 200 && q1("SELECT name, clip_url FROM creators WHERE code = 'gift-demo'").name === "Demo Runner Two", "owner edits a creator");
  await call(owner, "POST", "/api/admin/creators", {code: "gift-demo", name: "Demo Runner", photo_url: "brand/creator-test.svg", clip_url: "https://cdn.example.test/clip.mp4", active: true});
  await call(owner, "POST", "/api/admin/creators", {code: "off-demo", name: "Off Demo", active: false});

  // ---- what the page reads ----
  const pub = await (await call(null, "GET", "/api/creator/gift-demo")).json();
  ok(JSON.stringify(Object.keys(pub).sort()) === JSON.stringify(["clip", "code", "name", "photo"]) && pub.name === "Demo Runner" && pub.photo === "brand/creator-test.svg" && pub.clip === "https://cdn.example.test/clip.mp4", "the page data is name, photo and clip only: " + JSON.stringify(pub));
  ok((await call(null, "GET", "/api/creator/nobody-here")).status === 404 && (await call(null, "GET", "/api/creator/off-demo")).status === 404 && (await call(null, "GET", "/api/creator/abcd1234")).status === 404, "unknown, switched-off and invite-shaped codes: 404");

  // ---- the route ----
  dev2 = appDev(); for (let i = 0; i < 40; i++){ try { if ((await hit("/c/x")).status === 302) break; } catch(e){} await sleep(1500); }
  const good = await hit("/c/gift-demo"), upper = await hit("/c/GIFT-DEMO/?utm_source=ig"), off = await hit("/c/off-demo"), none = await hit("/c/nobody-here?src=creator_nobody-here"), junk = await hit("/c/..%2f..%2fx");
  ok(good.status === 302 && good.loc === "/?src=creator_gift-demo" && /no-store/.test(good.cc), "/c/<code> -> 302 to /?src=creator_<code> (" + good.status + " " + good.loc + ")");
  ok(upper.status === 302 && upper.loc === "/?utm_source=ig&src=creator_gift-demo", "a capital letter and a trailing slash work, other link tags are kept (" + upper.loc + ")");
  ok(off.status === 302 && off.loc === "/" && none.status === 302 && none.loc === "/" && junk.status === 302 && junk.loc === "/", "switched-off, unknown and junk codes -> the normal front door, no creator tag");
  await hit("/c/gift-demo", "Mozilla/5.0 (compatible; Googlebot/2.1)"); await hit("/c/gift-demo", "facebookexternalhit/1.1"); await hit("/c/gift-demo", "curl/8.0");
  await sleep(500);
  const vis = sql("SELECT n FROM creator_visits WHERE code = 'gift-demo' AND day = '" + day() + "'");
  ok(vis.length === 1 && vis[0].n === 2, "visits: 2 real browser loads counted, bots and link previews not (" + JSON.stringify(vis) + ")");
  ok(sql("SELECT COUNT(*) AS n FROM creator_visits WHERE code IN ('off-demo', 'nobody-here')")[0].n === 0, "nothing counted for off or unknown codes");

  // ---- sign-up with a code ----
  const t0 = Date.now();
  const rcA = await signup("ref-a-" + Date.now() + "@mileset-test.dev", {referral_code: "gift-demo"});
  const aRow = q1("SELECT referral_code, referral_free_until, src FROM users WHERE id = '" + rcA.user.id + "'");
  const until = Date.parse(aRow.referral_free_until), days = (until - t0) / 864e5;
  ok(aRow.referral_code === "gift-demo" && days > 29.99 && days < 30.01, "referral sign-up: referral_code stored, free until sign-up + 30 days (" + aRow.referral_free_until + ")");
  ok(aRow.src === "creator_gift-demo", "with no other source, the sign-up's source is creator_<code>: " + aRow.src);
  const rcB = await signup("ref-b-" + Date.now() + "@mileset-test.dev", {referral_code: "gift-demo", src: "ig"});
  ok(q1("SELECT src, referral_code FROM users WHERE id = '" + rcB.user.id + "'").src === "ig" && q1("SELECT referral_code FROM users WHERE id = '" + rcB.user.id + "'").referral_code === "gift-demo", "an earlier source (ig) stays the source; the code is still kept");
  const unk = await signup("unk-" + Date.now() + "@mileset-test.dev", {referral_code: "nobody-here"}),
    offc = await signup("offc-" + Date.now() + "@mileset-test.dev", {referral_code: "off-demo"}), inv = await signup("inv-" + Date.now() + "@mileset-test.dev", {referral_code: "abcd1234"}),
    junk1 = await signup("junk-" + Date.now() + "@mileset-test.dev", {referral_code: "x'; DROP TABLE users;--"});
  ok([none1, unk, offc, inv, junk1].every(u => u.status === 200 && u.user && q1("SELECT referral_code, referral_free_until FROM users WHERE id = '" + u.user.id + "'").referral_code === null && q1("SELECT referral_free_until AS f FROM users WHERE id = '" + u.user.id + "'").f === null), "no code, an unknown code, a switched-off code, an invite-shaped code and junk: sign-up works, nothing stored");
  const ev = sql("SELECT detail, ok FROM events WHERE kind = 'referral_signup'");
  ok(ev.length === 2 && ev.every(e => e.ok === 1 && e.detail === "creator-gift-demo"), "referral_signup logged once per referred sign-up, with the code only (" + JSON.stringify(ev) + ")");
  // the Founding offer ended January 1, 2027: these two joined before it did, one after the other
  sql("UPDATE users SET created = '2026-12-01T12:00:00.000Z' WHERE id = '" + none1.user.id + "'"); sql("UPDATE users SET created = '2026-12-01T12:05:00.000Z' WHERE id = '" + rcA.user.id + "'");
  const meA = await (await call(rcA.token, "GET", "/api/me")).json(), meN = await (await call(none1.token, "GET", "/api/me")).json();
  ok(meA.user.referral_code === "gift-demo" && meA.user.referral_free_until === aRow.referral_free_until && meN.user.referral_code === null && meN.user.referral_free_until === null, "/api/me carries referral_code and referral_free_until (what iOS build 2 reads)");
  ok(meA.founding != null && meN.founding != null && meN.founding < meA.founding, "Founding 100 numbers still follow sign-up order, code or not (#" + meN.founding + " without, #" + meA.founding + " with)");
  ok(!(await (await call(rcA.token, "GET", "/api/me")).text()).includes("DROP TABLE"), "(nothing a visitor typed comes back)");

  // ---- HQ counts ----
  ok((await call(rcA.token, "PUT", "/api/profile", {profile: {name: "R", goal: "half", raceDate: "2027-05-01", goalSec: 6240, weekly: 20, longest: 8, prDist: "10k", prSec: 2910, weight: 178, goalWeight: 172, lifts: 2, days: [1, 3, 5, 6], longDay: 6}})).ok, "a referred member builds a plan");
  sql("INSERT INTO hq_box (box, d, iv, ct, created) VALUES ('" + BOX + "', 'tel', 'x', 'y', '" + new Date().toISOString() + "')");
  const hs = await (await call(null, "GET", "/api/hq-state?box=" + BOX)).json();
  const row = (hs.creators || []).find(c => c.code === "gift-demo");
  ok(row && row.visits === 2 && row.signed_up === 2 && row.started === 1 && row.active === true, "HQ: visits 2, sign-ups 2, started 1 for the creator: " + JSON.stringify(row));
  ok(JSON.stringify(hs.creators).indexOf("@") < 0 && !/"(email|name_of_member|id)"/.test(JSON.stringify(hs.creators)), "HQ's creator counts hold no member's details");
  const srcs = hs.sources || {}; ok(srcs["creator_gift-demo"] && srcs["creator_gift-demo"].signed_up >= 1, "HQ sources show creator_<code> beside the other sources");

  // ---- the page in a phone browser ----
  await sleep(61000);   // the sign-up limit above is per minute
  browser = await chromium.launch(process.env.CHROME ? {executablePath: process.env.CHROME} : {});
  const open = async (qs, opt = {}) => {
    const ctx = await browser.newContext({timezoneId: "America/New_York", viewport: {width: 390, height: 844}, deviceScaleFactor: 2, colorScheme: opt.scheme || "dark"});
    await ctx.route(/fonts\.googleapis|fonts\.gstatic|connect\.facebook\.net|accounts\.google\.com|cdn\.example\.test/, r => r.abort());
    await ctx.addInitScript(o => { try { if (!sessionStorage.getItem("seed")){ sessionStorage.setItem("seed", "1"); if (o.theme) localStorage.setItem("hy-theme", o.theme); }
      localStorage.setItem("ms-px-test", "1"); } catch(e){}
      window.__fbq = []; const f = function(){ window.__fbq.push(Array.from(arguments)); }; f.queue = []; f.push = f; f.loaded = true; f.version = "2.0"; window.fbq = f; window._fbq = f; }, {theme: opt.theme});
    const page = await ctx.newPage(); await page.goto(SITE + qs, {waitUntil: "load"}); await page.waitForTimeout(700); return {ctx, page};
  };
  const text = (page, sel) => page.evaluate(s => { const e = document.querySelector(s); return e ? e.textContent.replace(/\s+/g, " ").trim() : null; }, sel);
  {
    const {ctx, page} = await open("?src=creator_gift-demo"); await page.waitForSelector("#cr h1", {timeout: 8000}); await page.waitForTimeout(900);
    ok(await text(page, "#cr .cr-pill") === "A GIFT FROM DEMO RUNNER", "pill: A GIFT FROM DEMO RUNNER");
    ok(await text(page, "#cr h1") === "DEMO RUNNER WANTS TO GIVE YOU A MONTH OF MILESET FREE", "headline: " + await text(page, "#cr h1"));
    ok(await text(page, "#cr .cr-sub") === "One plan for running and lifting, with food targets that change with your training.", "subline");
    const li = await page.$$eval("#cr li", a => a.map(x => x.textContent.trim()));
    ok(JSON.stringify(li) === JSON.stringify(["Running and lifting in one plan", "Food targets that change with your training, with photo meal logging", "Syncs with Garmin, Strava, Apple Health, Oura, WHOOP and more"]), "the three checks");
    ok(await text(page, "#cr .btn") === "Get started" && await text(page, "#cr .cr-fine") === "Free to sign up. Cancel anytime.", "Get started, with 'Free to sign up. Cancel anytime.' under it");
    const look = await page.evaluate(() => { const c = getComputedStyle(document.querySelector("#cr .cr-pill")), p = document.querySelector("#cr .cr-ph"), bg = getComputedStyle(document.querySelector("#cr .cr-bg"));
      const css = [...document.querySelectorAll("style")].map(s => s.textContent).filter(t => t.includes("#cr")).join("");
      return {pill: c.backgroundColor, round: getComputedStyle(p).borderRadius, photo: p.tagName === "IMG" && p.getAttribute("src"), filter: bg.filter, hexes: css.match(/#[0-9a-fA-F]{3,8}\b/g) || [], rgbs: css.match(/rgba?\([^)]*\)/g) || [], tokens: (css.match(/var\(--[\w-]+/g) || []).every(v => getComputedStyle(document.querySelector("#cr")).getPropertyValue(v.slice(4)).trim())}; });
    ok(look.pill === "rgb(168, 31, 35)" && look.photo === "brand/creator-test.svg" && /50%/.test(look.round), "the app's red pill and a round photo (" + look.pill + ")");
    ok(/blur/.test(look.filter) && /brightness/.test(look.filter), "background is blurred and darkened: " + look.filter);
    ok(look.hexes.every(h => h === "#cr") && look.rgbs.length === 0 && look.tokens, "the page adds no colours of its own: only the app's variables, every one of them defined in the app's token block (" + look.hexes.join(" ") + " " + look.rgbs.join(" ") + ")");
    ok(await page.evaluate(() => localStorage.getItem("hp-src")) === "creator_gift-demo" && JSON.parse(await page.evaluate(() => localStorage.getItem("hp-cr"))).c === "gift-demo", "the code is kept in this browser (hp-cr) and as the source (hp-src)");
    ok((await page.evaluate(() => window.__fbq)).filter(c => c[1] === "PageView").length === 1, "the Meta Pixel's PageView still fires, once, with ?src=creator_<code> in the address");
    // the drift: a pointer move nudges the layers, a little and smoothly
    const t0 = await page.evaluate(() => document.querySelector("#cr .cr-bg").style.transform); await page.mouse.move(40, 60); await page.mouse.move(350, 700, {steps: 6}); await page.waitForTimeout(700);
    const t1 = await page.evaluate(() => document.querySelector("#cr .cr-bg").style.transform), m = (t1.match(/translate3d\(([-\d.]+)px,\s*([-\d.]+)px/) || []);
    ok(t1 !== t0 && Math.abs(+m[1]) <= 17 && Math.abs(+m[2]) <= 17, "parallax: the background drifts a few pixels with the pointer (" + t1 + ")");
    // Get started opens the existing sign-up flow
    await page.click("#cr .btn"); await page.waitForTimeout(600);
    ok(await page.locator("#cr").count() === 0 && await page.locator("#s-name, .d1, .obg, .welcome").count() > 0, "Get started closes the page and opens the app's sign-up flow");
    // the code survives a reload without the link, and goes with the sign-up
    await page.goto(SITE, {waitUntil: "networkidle"}); await page.waitForTimeout(500);
    ok(await page.locator("#cr").count() === 0, "a later visit to the plain address shows the normal page (the gift page is for the link)");
    await page.evaluate(() => { const b = document.createElement("button"); b.type = "button"; b.dataset.act = "authsignup"; document.body.appendChild(b); b.click(); b.remove(); }); await page.waitForSelector("#authform");
    const em = "ui-" + Date.now() + "@mileset-test.dev"; await page.fill("#a-name", "Via Link"); await page.fill("#a-email", em); await page.fill("#a-pass", "Pass-word-123!"); await page.check("#a-agree");
    await page.click('#authform [type="submit"]'); await page.waitForTimeout(3000);
    const ui = q1("SELECT referral_code, referral_free_until, src FROM users WHERE email = '" + em + "'");
    ok(ui && ui.referral_code === "gift-demo" && ui.referral_free_until && ui.src === "creator_gift-demo", "attribution survives the sign-up flow: referral_code, referral_free_until and the source reach the member (" + JSON.stringify(ui) + ")");
    ok(await page.evaluate(() => localStorage.getItem("hp-cr")) === null, "the saved code is cleared once the account exists");
    await ctx.close();
  }
  {   // ?ref=<code> on the app's front door
    const {ctx, page} = await open("?ref=gift-demo"); await page.waitForSelector("#cr h1", {timeout: 8000});
    ok(await text(page, "#cr .cr-pill") === "A GIFT FROM DEMO RUNNER" && await page.evaluate(() => location.search) === "?src=creator_gift-demo", "?ref=<code> shows the same page and the address becomes ?src=creator_<code> (" + await page.evaluate(() => location.search) + ")");
    ok((await page.evaluate(() => window.__fbq)).filter(c => c[1] === "PageView").length === 1, "?ref=<code>: the PageView fires too");
    await ctx.close();
  }
  {   // unknown code -> the normal page; a member's 8-character invite is not a creator
    const a = await open("?src=creator_nobody-here"); await a.page.waitForTimeout(1200);
    ok(await a.page.locator("#cr").count() === 0 && await a.page.locator(".welcome h1, #s-name, .d1").count() > 0, "an unknown code: the normal sign-up page, no gift page");
    ok(await a.page.evaluate(() => { try { const v = JSON.parse(localStorage.getItem("hp-cr")); return !!v; } catch(e){ return false; } }), "(an unknown code is remembered, but the server stores nothing for it: see the sign-up checks above)");
    await a.ctx.close();
    const b = await open("?ref=a1b2c3d4"); await b.page.waitForTimeout(1000);
    ok(await b.page.locator("#cr").count() === 0 && await b.page.evaluate(() => localStorage.getItem("hp-ref")) === "a1b2c3d4" && await b.page.evaluate(() => localStorage.getItem("hp-cr")) === null, "a member's invite (?ref=<8 hex>) still works as before and is not a creator");
    await b.ctx.close();
    const c = await open("?src=creator_off-demo"); await c.page.waitForTimeout(1000);
    ok(await c.page.locator("#cr").count() === 0, "a switched-off creator: the normal page"); await c.ctx.close();
  }
  {   // 30 days: what the sign-up would send, with the saved code 29 and 31 days old (the sign-up request is caught and refused)
    const got = [];
    for (const age of [29, 31]){
      const {ctx, page} = await open("");
      await page.route(/\/api\/signup$/, route => { got.push(JSON.parse(route.request().postData() || "{}").referral_code || null); route.fulfill({status: 400, contentType: "application/json", headers: {"access-control-allow-origin": "http://localhost:8000"}, body: JSON.stringify({error: "test"})}); });
      await page.evaluate(a => localStorage.setItem("hp-cr", JSON.stringify({c: "gift-demo", t: Date.now() - a * 864e5})), age);
      await page.evaluate(() => { const b = document.createElement("button"); b.type = "button"; b.dataset.act = "authsignup"; document.body.appendChild(b); b.click(); b.remove(); }); await page.waitForSelector("#authform");
      await page.fill("#a-name", "Aged"); await page.fill("#a-email", "aged@mileset-test.dev"); await page.fill("#a-pass", "Pass-word-123!"); await page.check("#a-agree");
      await page.click('#authform [type="submit"]'); await page.waitForTimeout(1200); await ctx.close();
    }
    ok(got[0] === "gift-demo" && got[1] === null, "the code is kept for 30 days, not longer (sent at 29 days: " + got[0] + ", at 31 days: " + got[1] + ")");
  }
  {   // light and dark phone pictures
    for (const th of ["dark", "light"]){
      const {ctx, page} = await open("?src=creator_gift-demo", {theme: th, scheme: th}); await page.waitForSelector("#cr h1", {timeout: 8000}); await page.waitForTimeout(1400);
      ok(await page.evaluate(() => document.documentElement.getAttribute("data-theme")) === th, th + ": the page follows the app's look");
      const box = await page.evaluate(() => { const m = document.querySelector("#cr .cr-main"), b = document.querySelector("#cr .btn").getBoundingClientRect(), r = m.getBoundingClientRect(); return {btnBottom: b.bottom, h: innerHeight, mainW: r.width, sw: document.documentElement.scrollWidth, cw: innerWidth}; });
      ok(box.sw <= box.cw && box.btnBottom <= box.h, th + ": fits a phone (no sideways scroll, button on the first screen)");
      if (process.env.SHOTS){ fs.mkdirSync(process.env.SHOTS, {recursive: true}); await page.screenshot({path: path.join(process.env.SHOTS, "creator-gift-" + th + ".png")}); }
      await ctx.close();
    }
  }
} catch(e){ console.log("::error::" + (e && e.stack || e)); failed++; }
await stop();
console.log(failed ? failed + " FAILED" : "all ok");
process.exit(failed ? 1 : 0);
