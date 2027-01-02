// HQ > Members > Everyone (Dec 22): the real HQ page against the real API on a throwaway local database with made-up people.
// Checks: nothing shows without the HQ key or the owner's sign-in (a member's own account is refused); every sign-up source
// reads in plain words (never an underscore) and the raw tag is on no member screen; search, filters and "came from" work;
// giving and removing free access asks once more, changes only that account and is logged; a Founding or paying member
// can't be given it by mistake; no names or emails are written to the device; nothing overflows on a phone or a desktop.
//   cd api && node ../tests/hq_members.mjs            (SHOTS=<folder> saves the pictures)
import {spawn, execFileSync} from "node:child_process";
import {mkdtempSync, rmSync, writeFileSync, existsSync, readFileSync, statSync, mkdirSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import http from "node:http";
import crypto from "node:crypto";
import {createRequire} from "node:module";
import "../hq/srcname.js";
import {etDay} from "../api/active_today.mjs";
const {chromium} = createRequire(import.meta.url)("playwright");

let failed = 0; const ok = (c, m) => { console.log((c ? "ok " : "::error::") + m); if (!c) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ---------- the names ----------
const N = (k, x) => { const r = MilesetSrc.from(k, x); return r.name + (r.detail ? " / " + r.detail : ""); };
const WANT = {ig: "Instagram", ig_bio: "Instagram / Bio link", ig_dm_1208: "Instagram / Message", direct: "Direct visit / No link recorded", "home-nav": "Mileset website / Home page", intervals_forum: "Intervals.icu / Forum", macrumors: "MacRumors",
  "invite-today": "Friend's invite", reddit_socialsat_1216: "Reddit", perplexity: "Perplexity", meta_jan_v1_ad: "Meta ads / January", ig_intro_ad: "Meta ads / Intro", "said-friend": "A friend / They told us", "club_treasure-coast": "Treasure Coast / Run club", creator_maya: "Maya / Creator", cr_1231_charlie: "Charlie / Creator", amb_charlie: "Charlie / Ambassador", club1223_scv: "SCV / Run club", some_new_1220: "Some new"};
for (const [k, w] of Object.entries(WANT)) ok(N(k) === w, k + " reads \"" + N(k) + "\"");
ok(N("invite", {ref: "Chloe"}) === "Friend's invite / From Chloe" && N("creator_maya", {creator: "Maya Lopez"}) === "Maya Lopez / Creator" && N("direct", {said: "tiktok"}) === "TikTok / They told us" && N("direct", {said: "skip"}) === "Direct visit / No link recorded" && N("ig", {said: "friend"}) === "Instagram", "invites, creators and sign-up answers are used when we have them; a real link tag wins over an answer");
ok(["a_b_c", "__", "x_1", "zz-9_9", "reddit_a_b", "toString", "__proto__", "constructor"].every(k => !/_|undefined|function/.test(N(k) + MilesetSrc.part(k)) && MilesetSrc.from(k).name), "an unknown tag never shows an underscore or a blank");

// ---------- the API and the page ----------
const PORT = 8803, API = "http://127.0.0.1:" + PORT, dir = mkdtempSync(join(tmpdir(), "hm-")), qdir = mkdtempSync(join(tmpdir(), "hmq-")); let qn = 0;
const wr = (...a) => execFileSync("npx", ["wrangler", ...a], {encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], env: {...process.env, CI: "1"}, maxBuffer: 64 * 1024 * 1024});
const sql = q => { const f = join(qdir, "q" + (++qn) + ".sql"); writeFileSync(f, q); const o = JSON.parse(wr("d1", "execute", "hybrid", "--local", "--persist-to", dir, "--json", "--file", f)); return (o[o.length - 1] || {}).results || []; };
wr("d1", "migrations", "apply", "hybrid", "--local", "--persist-to", dir);
const dev = spawn("npx", ["wrangler", "dev", "--port", String(PORT), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir, "--var", "OUTBOX_URL:http://127.0.0.1:1/none"], {stdio: process.env.HM_DEBUG ? "inherit" : "ignore", detached: true});
const root = fileURLToPath(new URL("../", import.meta.url)), TYPES = {html: "text/html", js: "text/javascript", css: "text/css", json: "application/json", woff2: "font/woff2"};
const srv = http.createServer((q, r) => { const f = join(root, new URL(q.url, "http://x").pathname.replace(/\/$/, "/index.html")); if (!f.startsWith(root) || !existsSync(f) || statSync(f).isDirectory()){ r.writeHead(404); return r.end(); }
  r.writeHead(200, {"Content-Type": TYPES[f.split(".").pop()] || "application/octet-stream"}); r.end(readFileSync(f)); });
await new Promise(k => srv.listen(0, "127.0.0.1", k)); const HQURL = "http://127.0.0.1:" + srv.address().port + "/hq/", KEY = crypto.randomBytes(32).toString("base64url");
const SHOTS = process.env.SHOTS; if (SHOTS) mkdirSync(SHOTS, {recursive: true});
let browser, hqState = false; const BOX = "a".repeat(64);
try {
  for (let i = 0; i < 60; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await sleep(1000); }
  const PW = "Members-page-123!", J = {"Content-Type": "application/json", Origin: "http://localhost:8000"};
  const up = async (email, name) => (await (await fetch(API + "/api/signup", {method: "POST", headers: J, body: JSON.stringify({email, password: PW, name, agree: true})})).json()).token;
  const ownTok = await up("owner@hq.test", "Owner"); await up("plain@hq.test", "Riley Stone");
  await fetch(API + "/api/me", {headers: {Authorization: "Bearer " + ownTok}});
  const ago = d => new Date(Date.now() - d * 864e5).toISOString();
  // made-up people. [name, days since joining, tag, sign-up answer, extra columns, workouts, race goal]
  const P = [["Sam Okafor", .3, "ig_bio", null, {}, 0, "hyrox"], ["Jordan Vale", 1, "reddit_socialsat_1216", null, {}, 1, "half"], ["Priya Nair", 2, "direct", "friend", {}, 2, "marathon"], ["Leo Brandt", 3, "ig_dm_1208", null, {}, 3, "hyrox"], ["Casey Lin", 4, "macrumors", null, {}, 0, null],
    ["Noor Haddad", 5, "creator_maya", null, {referral_code: "maya", referral_free_until: ago(-25)}, 4, "10k"], ["Drew Castell", 6, "invite-today", null, {}, 2, "hyrox"], ["Tess Moran", 8, "meta_jan_v1_ad", null, {plan: "paid", source: "apple"}, 6, "half"], ["Eli Park", 9, "home-nav", null, {}, 0, null], ["Ana Ruiz", 11, "direct", null, {}, 5, "marathon"], ["Marcus Bell", 13, "intervals_forum", null, {}, 7, "hyrox"]];
  let S = "INSERT INTO creators (code, name, active, created, updated) VALUES ('maya', 'Maya Lopez', 1, '2026-12-01', '2026-12-01');";
  P.forEach(([name, d, src, said, x, w, goal], i) => { const id = "aa" + String(i).padStart(2, "0") + "f".repeat(28), c = {id, email: name.toLowerCase().replace(" ", ".") + "@people.test", name, pass_hash: "x", salt: "x", created: ago(d), src, ...(said ? {src_answer: said} : {}), last_seen: ago(d / 4), ...x}, q = v => "'" + String(v).replace(/'/g, "''") + "'";
    S += `INSERT INTO users (${Object.keys(c)}) VALUES (${Object.values(c).map(q)});`;
    if (goal) S += `INSERT INTO profiles (user_id, data, updated) VALUES ('${id}', '{"goal":"${goal}"}', '${ago(d)}');`;
    for (let k = 0; k < w; k++) S += `INSERT OR IGNORE INTO done (user_id, key) VALUES ('${id}', '${ago(Math.max(0, d - k)).slice(0, 10)}-run');`; });
  S += `UPDATE users SET ref = (SELECT id FROM users WHERE name = 'Marcus Bell') WHERE name = 'Drew Castell';`;
  // the first 100 are Founding members for life, so put 100 plain accounts ahead of the ones that must not be
  S += `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 99) INSERT INTO users (id, email, name, pass_hash, salt, created, src) SELECT 'bb' || printf('%030d', i), 'early' || i || '@people.test', 'Early Member ' || i, 'x', 'x', '2026-11-20T00:00:00.000Z', 'direct' FROM n;`;
  S += `UPDATE users SET created = '2026-11-19T00:00:00.000Z' WHERE email = 'plain@hq.test'; UPDATE users SET created = '2026-11-01T00:00:00.000Z' WHERE email = 'owner@hq.test';`;
  // everyone who joined before Jan 1, 2027 is free for life (tests/early_free.mjs), so the payer and the one given free access joined after
  S += `UPDATE users SET created = MAX(created, '2027-01-01T05:00:00.000Z') WHERE name IN ('Tess Moran', 'Leo Brandt');`;
  S += `INSERT INTO strava_links (user_id, athlete_id, access_token, refresh_token, expires_at) SELECT id, '1', 'x', 'x', 4102444800 FROM users WHERE name = 'Jordan Vale';`;
  // iPhone app or web app (Dec 31): through the real sign-up and the real open, then older members who only have a notification phone
  { const ios = {...J, Origin: "capacitor://localhost"}, j = async (h, b) => (await (await fetch(API + "/api/signup", {method: "POST", headers: h, body: JSON.stringify({password: PW, agree: true, ...b})})).json()).token;
    const t = await j(ios, {email: "ios@hq.test", name: "Ivy Phone"}); await fetch(API + "/api/me", {headers: {...ios, Authorization: "Bearer " + t}}); await fetch(API + "/api/me", {headers: {...J, Authorization: "Bearer " + t}});
    const w = await j(J, {email: "web@hq.test", name: "Wes Browser"}); await fetch(API + "/api/me", {headers: {Authorization: "Bearer " + w}});
    await sleep(500); const r = n => sql(`SELECT joined_on, iphone_at, web_at FROM users WHERE name = '${n}'`)[0], a = r("Ivy Phone"), b = r("Wes Browser");
    ok(a.joined_on === "iphone" && a.iphone_at && a.web_at, "joined on the iPhone app, then opened the web app: both are kept " + JSON.stringify(a));
    ok(b.joined_on === "web" && !b.iphone_at && !b.web_at, "joined on the web; a request that doesn't say which app it is is not guessed at " + JSON.stringify(b));
    const l = sql("SELECT detail, COUNT(*) AS n FROM events WHERE kind = 'signup_from' GROUP BY detail"); ok(l.some(x => x.detail === "iphone" && x.n === 1), "the sign-up log agrees " + JSON.stringify(l));
    S += `DELETE FROM users WHERE name IN ('Ivy Phone', 'Wes Browser');`; }
  S += `UPDATE users SET joined_on = NULL, iphone_at = NULL, web_at = NULL; UPDATE users SET joined_on = 'iphone', iphone_at = '${ago(0)}' WHERE name = 'Sam Okafor'; UPDATE users SET joined_on = 'web', web_at = '${ago(1)}', iphone_at = '${ago(0)}' WHERE name = 'Jordan Vale'; UPDATE users SET web_at = '${ago(1)}' WHERE name = 'Priya Nair';`;
  S += `INSERT INTO push_ios (user_id, token, created) SELECT id, 'made-up-token', '2026-12-28T00:00:00.000Z' FROM users WHERE name = 'Casey Lin';`;
  sql(S);

  browser = await chromium.launch();
  const mk = async (opt, tok) => { const ctx = await browser.newContext(opt), page = await ctx.newPage(), bad = [], sent = []; page.setDefaultTimeout(9000);
    page.on("pageerror", e => bad.push(String(e)));
    await ctx.route(/^https:\/\//, async r => { const q = r.request(), u = new URL(q.url());
      if (hqState && u.pathname === "/api/hq-state") u.search = "?box=" + BOX;      // Dec 30: Home and Active today read the live counts
      else if (!/workers\.dev$/.test(u.hostname) || /\/api\/hq/.test(u.pathname)) return r.fulfill({status: 404, headers: {"access-control-allow-origin": "*"}, body: ""});
      if (q.method() === "OPTIONS") return r.fulfill({status: 204, headers: {"access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*"}});
      if (q.method() !== "GET") sent.push(q.method() + " " + u.pathname);
      const a = await fetch(API + u.pathname + u.search, {method: q.method(), headers: {...J, ...(q.headers().authorization ? {Authorization: q.headers().authorization} : {})}, body: q.postData() || undefined});
      return r.fulfill({status: a.status, contentType: "application/json", headers: {"access-control-allow-origin": "*"}, body: await a.text()}); });
    if (tok) await ctx.addInitScript(t => localStorage.setItem("hp-token", t), tok);
    return {ctx, page, bad, sent}; };
  const PHONE = {viewport: {width: 390, height: 844}, deviceScaleFactor: 2, isMobile: true, hasTouch: true}, DESK = {viewport: {width: 1440, height: 900}, deviceScaleFactor: 2};
  const go = async (page, key) => { await page.goto(HQURL + (key ? "#k=" + KEY : "")); await page.click('#tabs [data-tab="members"]'); await page.evaluate(() => HQ.v2.goTo("#people")); };
  const shot = (page, n) => SHOTS && page.screenshot({path: join(SHOTS, n + ".png")});
  const fits = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1 && ![...document.querySelectorAll("#people *, #mb-sheet *")].some(e => { const r = e.getBoundingClientRect(); return r.width && !e.closest(".mb-f") && r.right > innerWidth + 1; }) && ![...document.querySelectorAll("#people *, #mb-sheet *")].some(e => [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) && e.getClientRects().length && parseFloat(getComputedStyle(e).fontSize) < 12));

  // 1. locks
  { const {ctx, page} = await mk(PHONE, ownTok); await go(page, false); await sleep(400);
    ok(!(await page.innerText("#t-members")).includes("@"), "without the HQ key no member shows, even signed in as the owner"); await ctx.close(); }
  { const {ctx, page, sent, bad} = await mk(PHONE); await go(page, true); await page.waitForSelector("#mb-login"); await shot(page, "phone-0-sign-in");
    const sign = async (e, p) => { await page.fill("#ap-mb-email", e); await page.fill("#ap-mb-pw", p); await page.click("#mb-login button"); };
    await sign("owner@hq.test", "wrong-password"); await page.waitForSelector(".mb-err"); ok(/wrong/i.test(await page.innerText(".mb-err")), "a wrong password says so");
    await sign("plain@hq.test", PW); await page.waitForFunction(() => /isn't the owner/.test((document.querySelector(".mb-err") || {}).textContent || ""));
    ok(!(await page.evaluate(() => localStorage.getItem("hp-token"))), "a member's own account is refused and not kept");
    await sign("owner@hq.test", PW); await page.waitForSelector(".mb-l li"); ok(true, "the owner signs in inside HQ and the list opens");
    ok(!bad.length && sent.every(s => /login/.test(s)), "signing in sends nothing but the sign-in"); await ctx.close(); }

  // 2. the list, on a phone and a desktop
  for (const [n, opt] of [["phone", PHONE], ["desktop", DESK]]){
    const {ctx, page, bad, sent} = await mk(opt, ownTok); await go(page, true); await page.waitForSelector(".mb-l li");
    const txt = await page.innerText("#people");
    ok(/111 members/.test(txt) && !/Owner/.test(txt), n + ": everyone is there, without the owner's own account");
    ok(/Instagram/.test(txt) && /Reddit/.test(txt) && /Maya Lopez/.test(txt) && /From Marcus Bell/.test(txt) && !/_/.test(txt), n + ": sources are plain words with no underscore on the page");
    ok(await fits(page), n + ": nothing overflows, no text under 12px"); await shot(page, n + "-1-everyone");
    const rowOf = async w => page.innerText(`.mb-l li:has-text("${w}") .mb-j`);
    ok(/iPhone app/.test(await rowOf("Sam Okafor")) && /iPhone \+ web/.test(await rowOf("Jordan Vale")) && /Web app/.test(await rowOf("Priya Nair")) && /App unknown/.test(await rowOf("Leo Brandt")) && /iPhone app/.test(await rowOf("Casey Lin")), n + ": each row says iPhone app, web app, both or unknown");
    ok(await page.evaluate(() => [...document.querySelectorAll(".mb-l .mb-j i")].every(e => e.scrollWidth <= e.clientWidth + 1 || getComputedStyle(e).display === "inline")), n + ": the app is never cut off");
    // the second web-only one is Riley, who signed in to HQ from a browser above
    for (const [k, c] of [["iphone", 3], ["web", 2], ["noapp", 106]]){ await page.click(`[data-mb-f="${k}"]`); await sleep(60); const t = await page.innerText(`[data-mb-f="${k}"]`); ok(t.endsWith(" " + c), n + ": the filter counts them: " + t); }
    await page.click('[data-mb-f="all"]');
    await page.fill("#ap-mb-q", "priya"); await page.waitForFunction(() => document.querySelectorAll(".mb-l li").length === 1);
    ok(/A friend/.test(await page.innerText(".mb-l")), n + ": search finds one person; someone with no link shows what they told us at sign-up");
    await page.evaluate(() => HQ.v2.redraw()); await sleep(80); ok(await page.inputValue("#ap-mb-q") === "priya", n + ": a refresh keeps the search");
    await page.fill("#ap-mb-q", ""); await page.selectOption("#mb-src", "Instagram"); await page.waitForFunction(() => document.querySelectorAll(".mb-l li").length === 2); ok(true, n + ": \"Came from\" Instagram shows both Instagram members, whatever link they used");
    await page.selectOption("#mb-src", ""); await page.click("[data-mb-more]"); await page.waitForFunction(() => document.querySelectorAll(".mb-l li").length === 80); ok(true, n + ": Show more adds the next 40");
    const openM = async who => { await page.fill("#ap-mb-q", who); await page.waitForFunction(() => document.querySelectorAll(".mb-l li").length === 1); await page.click("[data-mb-open]"); await page.waitForSelector("#mb-sheet:not([hidden])"); }, shut = () => page.keyboard.press("Escape");
    await openM("Sam"); const sam = await page.innerText("#mb-sheet"); ok(/On the iPhone app/.test(sam), n + ": where they joined"); await shut();
    await openM("Tess"); ok(/Pays for Pro through Apple/.test(await page.innerText("#mb-sheet")) && !(await page.locator("#mb-sheet [data-mb-do]").count()), n + ": a paying member has no free-access button, and it says why"); await shut();
    await openM("Casey"); ok(/Free for life because they joined before January 1, 2027/.test(await page.innerText("#mb-sheet")) && !(await page.locator("#mb-sheet [data-mb-do]").count()), n + ": someone who joined before Jan 1 but after spot 100 is already free for life"); await shut();
    await openM("Riley"); ok(/Founding 100 member/.test(await page.innerText("#mb-sheet")) && !(await page.locator("#mb-sheet [data-mb-do]").count()), n + ": a Founding member is already free for life"); await shut();
    ok(await page.evaluate(() => document.activeElement && document.activeElement.hasAttribute("data-mb-open")), n + ": closing goes back to the same row");

    // give, change and remove, on a made-up account
    const row = () => sql("SELECT plan, source, expires_at, comp_note FROM users WHERE name = 'Leo Brandt'")[0], others = () => JSON.stringify(sql("SELECT id, plan, source, expires_at FROM users WHERE name != 'Leo Brandt' ORDER BY id")), was = others();
    await openM("Jordan"); ok(/Strava workouts not counted/.test(await page.innerText("#mb-sheet")), n + ": a Strava member's page says those workouts are not counted (Strava's rules, #767)"); await shut();
    await openM("Leo"); const sh = await page.innerText("#mb-sheet"); ok(/Instagram/.test(sh) && !/Link tag|ig_dm_1208|\w_\w/.test(sh) && await fits(page), n + ": the member's page has the plain source and no raw link tag"); await shot(page, n + "-2-member");
    await page.click('[data-mb-do="pick"]'); await page.click('[data-mb-mode="until"]'); await page.fill("#mb-until", "2020-01-01"); await page.click('[data-mb-do="check"]'); ok(/after today/.test(await page.innerText("#mb-sheet .mb-err")), n + ": a past date is refused");
    await page.fill("#mb-until", "2027-03-31"); await page.fill("#mb-note", "Race helper"); await shot(page, n + "-3-give"); await page.click('[data-mb-do="check"]');
    ok(/Leo Brandt/.test(await page.innerText(".mb-ask")) && /Mar 31, 2027|Mar 31/.test(await page.innerText(".mb-ask")) && !row().plan && !sent.length, n + ": it asks once more, with the name and date, and nothing has been sent yet"); await shot(page, n + "-4-are-you-sure");
    await page.click('[data-mb-do="give"]'); await page.waitForFunction(() => /Free access until Mar 31/.test((document.querySelector("#mb-sheet .mb-now") || {}).textContent || "")); let r = row();
    ok(r.plan === "comp" && r.expires_at === "2027-03-31T23:59:59.999Z" && r.comp_note === "Race helper" && others() === was, n + ": Leo is free until that day and no other account changed"); await shot(page, n + "-5-given");
    await page.click('[data-mb-do="unsure"]'); await page.click('[data-mb-do="close"]'); ok(row().plan === "comp", n + ": Cancel leaves it alone");
    await page.click('[data-mb-do="unsure"]'); await page.click('[data-mb-do="remove"]'); await page.waitForFunction(() => /Standard account/.test((document.querySelector("#mb-sheet .mb-now") || {}).textContent || "")); r = row();
    ok(!r.plan && !r.expires_at && others() === was, n + ": removing puts Leo back, and only Leo");
    ok(sent.length === 2, n + ": two changes were sent for two confirmed answers (" + sent.length + ")");
    ok(!(await page.evaluate(() => JSON.stringify(localStorage) + JSON.stringify(sessionStorage))).includes("people.test"), n + ": no member's email is stored on the device");
    ok(!bad.length, n + ": no page errors " + bad.join(" | ")); await ctx.close(); }
  ok(sql("SELECT action FROM comp_log").length === 4, "every change is in the free-access log");

  // 3. Dec 30: Home's one row, and Members > Active today
  { const d = etDay(Date.now()), t0 = Date.parse(d.start), span = Date.now() - t0, seenAt = f => new Date(t0 + span * f).toISOString(), y = etDay(t0 - 6e4).day, Q = who => `(SELECT id FROM users WHERE name = '${who}')`;
    let A = `UPDATE users SET last_seen = '${new Date(t0 - 2 * 864e5).toISOString()}', created = MIN(created, '${new Date(t0 - 3 * 864e5).toISOString()}'); DELETE FROM done; DELETE FROM not_members WHERE user_id = ${Q("Owner")}; INSERT INTO not_members (user_id, why, created) VALUES (${Q("Owner")}, 'owner', '2026-11-01');
      INSERT INTO hq_box (box, d, iv, ct, created) VALUES ('${BOX}', 'tel', 'AAAAAAAAAAAAAAAA', 'Q2lwaGVydGV4dC1zdGFuZC1pbi0xMjM0NTY3OA', '${new Date().toISOString()}');`;
    [["Sam Okafor", .97], ["Priya Nair", .9], ["Casey Lin", .82], ["Leo Brandt", .7], ["Noor Haddad", .55], ["Drew Castell", .5], ["Tess Moran", .36], ["Riley Stone", .3]].forEach(([w, f]) => A += `UPDATE users SET last_seen = '${seenAt(f)}' WHERE name = '${w}';`);
    [["Sam Okafor", "run"], ["Priya Nair", "lift"], ["Priya Nair", "run"], ["Leo Brandt", "bike"], ["Marcus Bell", "run"], ["Eli Park", "swim"]].forEach(([w, k], i) => A += `INSERT INTO activities (id, user_id, source, ext_id, date, type, name, created) VALUES ('act${i}', ${Q(w)}, 'garmin', 'act${i}', '${d.day}', '${k}', 'x', '${d.start}');`);
    [["Sam Okafor", 4], ["Casey Lin", 6], ["Tess Moran", 1]].forEach(([w, k]) => { for (let i = 0; i < k; i++) A += `INSERT INTO food (id, user_id, date, meal, name, created) VALUES ('${w.slice(0, 3)}${i}', ${Q(w)}, '${d.day}', 'Lunch', 'Rice', '${d.start}');`; });
    A += `INSERT INTO done (user_id, key) VALUES (${Q("Noor Haddad")}, '${d.day}-0'); INSERT INTO ai_usage (user_id, day, count) VALUES (${Q("Drew Castell")}, 'ask:${d.day}', 2); UPDATE users SET created = '${d.start}' WHERE name = 'Riley Stone'; DELETE FROM active_slots;
      INSERT INTO active_slots (day, hm, active, opened, trained, food) VALUES ('${y}', '${d.hm}', 8, 7, 5, 2);`;
    for (let i = 13; i > 1; i--) A += `INSERT INTO active_slots (day, hm, active, opened, trained, food) VALUES ('${etDay(t0 - i * 864e5 + 36e5 * 12).day}', '23:45', ${6 + i * 5 % 7}, 5, ${3 + i * 3 % 5}, ${1 + i % 3});`;
    sql(A + `DELETE FROM sessions WHERE user_id != ${Q("Owner")};`); hqState = true;
    for (const [n, opt] of [["phone", PHONE], ["small", {...PHONE, viewport: {width: 320, height: 640}}], ["desktop", DESK]]){
      const {ctx, page, bad, sent} = await mk({...opt, timezoneId: "America/New_York"}, ownTok); await page.goto(HQURL + "#k=" + KEY); await page.waitForSelector("#htoday"); const flat = async s => (await page.innerText(s)).replace(/\s+/g, " ");
      const h = await flat("#htoday"); ok(/Active 10 Yesterday 8/.test(h) && /Trained 6 Yesterday 5/.test(h) && /Logged food 3 Yesterday 2/.test(h) && /counted up to \d+:\d\d [AP]M/.test(h), n + ": Home has one row with today against yesterday by the same time: " + h);
      ok(!/Okafor|Nair/.test(await page.innerText("#t-overview")), n + ": no names on Home");
      const wide = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1 && ![...document.querySelectorAll("#htoday *, #active-today *, #people *")].some(e => { const r = e.getBoundingClientRect(); return r.width && (!e.closest(".mb-f") && r.right > innerWidth + 1 || [...e.childNodes].some(c => c.nodeType === 3 && c.textContent.trim()) && parseFloat(getComputedStyle(e).fontSize) < 12); }));
      ok(await wide(), n + ": Home fits, no text under 12px"); await shot(page, n + "-6-home-today");
      await page.click("#htoday button"); await page.waitForSelector(".mb-l li"); ok(await page.evaluate(() => !document.querySelector(".aw-d").open && document.querySelector(".mb-l li").getBoundingClientRect().top + scrollY < 1100) && /midnight Eastern/.test(await flat("#active-today")), n + ": the names come soon after three numbers, and it says what active means"); await shot(page, n + "-7-active-today"); await page.click(".aw-d summary"); await sleep(120); const p = await flat("#active-today"), w = await flat("#people");
      ok(/Opened the app 8/.test(p) && /app not opened 2/.test(p) && /New members 1/.test(p) && /Foods logged 11/.test(p) && /Asked the coach 1/.test(p) && /Past days/.test(p), n + ": the opened page has the rest of the numbers");
const rows = await page.$$eval(".mb-l li", L => L.map(e => e.innerText.replace(/\s+/g, " "))), who = async () => page.$$eval(".mb-l .mb-n b", L => L.map(e => e.textContent)), R0 = x => rows.find(r => r.startsWith(x)) || "";
      ok(/10 members active today/.test(w) && rows.length === 10 && /Run · 4 foods logged/.test(R0("Sam Okafor")) && /Run.*Not opened/.test(R0("Marcus Bell")) && /Checked off a workout/.test(R0("Noor Haddad")) && /Joined today/.test(R0("Riley Stone")) && !/Owner/.test(w), n + ": everyone counted is listed with what they did: " + rows.slice(0, 3).join(" | "));
      ok((await who()).slice(0, 3).join() === "Sam Okafor,Priya Nair,Casey Lin" && await page.inputValue("#mb-sort") === "seen" && await page.getAttribute('[data-mb-f="today"]', "aria-pressed") === "true", n + ": the row opens the one members list, filtered to active today, latest visit first");
      await page.click('[data-mb-f="all"]'); await page.waitForFunction(() => !document.querySelector("#active-today")); ok((await who())[0] === "Riley Stone" && await page.inputValue("#mb-sort") === "new", n + ": Everyone goes back to newest first, without today's numbers");
      await page.selectOption("#mb-sort", "name"); await sleep(120); { const L = await who(); ok(L.length === 40 && L.every((x, i) => !i || L[i - 1].localeCompare(x, "en", {sensitivity: "base"}) <= 0), n + ": sorts by name"); }
      await page.selectOption("#mb-sort", "seen"); await sleep(120); ok((await who())[0] === "Sam Okafor", n + ": sorts by recently active"); await page.selectOption("#mb-sort", "most"); await sleep(120); ok(+(await page.innerText(".mb-l li:first-child .mb-w")).match(/\d+/)[0] >= 1, n + ": sorts by most workouts");
      await page.selectOption("#mb-sort", "old"); await sleep(120); ok(/^Early Member/.test((await who())[0]), n + ": sorts by oldest"); await page.click('[data-mb-f="active"]'); await sleep(120); ok(await page.locator(".mb-l li").count() === 6, n + ": Trained this week still filters, with any sort");
      await page.selectOption("#mb-sort", "new"); await page.click('[data-mb-f="all"]'); await sleep(120); ok(await wide(), n + ": the list with sorting fits"); await shot(page, n + "-8-everyone-sort");
      await page.click('[data-mb-f="today"]'); await page.selectOption("#mb-sort", "seen"); await page.waitForSelector("#active-today");
      ok(await wide(), n + ": the page fits, no text under 12px"); if (SHOTS) await page.screenshot({path: join(SHOTS, n + "-9-more-numbers.png"), fullPage: true});
      await page.evaluate(() => HQ.v2.redraw()); await sleep(150); ok(/checked off, logged, or sent by a watch/.test(await page.innerText(".aw-d")) && await page.evaluate(() => document.querySelector(".aw-d").open), n + ": it says what counts as active, and a refresh leaves that open");
      await page.click('.mb-l [data-mb-open]'); await page.waitForSelector("#mb-sheet:not([hidden]) #mb-t"); ok(/Sam Okafor/.test(await page.innerText("#mb-sheet")), n + ": tapping a person opens their page, straight from Home"); await page.keyboard.press("Escape");
      ok(!sent.length && !bad.length && !(await page.evaluate(() => JSON.stringify(localStorage) + JSON.stringify(sessionStorage))).match(/Okafor|people\.test/), n + ": nothing is changed or stored on the device, no page errors " + bad.join(" | ")); await ctx.close(); }
    { const {ctx, page} = await mk(PHONE); await page.goto(HQURL + "#k=" + KEY); await page.click("#htoday button"); await page.waitForSelector("#active-today .td-r"); ok(await page.locator("#mb-login").count() === 1 && !/Okafor/.test(await page.innerText("#t-members")), "without the owner's sign-in the counts show, and no names"); await ctx.close(); }
    const code = async tok => (await fetch(API + "/api/admin/members", {headers: tok ? {Authorization: "Bearer " + tok} : {}})).status, riley = (await (await fetch(API + "/api/login", {method: "POST", headers: J, body: JSON.stringify({email: "plain@hq.test", password: PW})})).json()).token;
    ok(await code() === 401 && await code(riley) === 403 && await code(ownTok) === 200, "the server gives the names to the owner's account only"); }
} catch(e){ ok(false, "crashed: " + (e && e.stack || e)); }
finally { if (browser) await browser.close(); srv.close(); try { process.kill(-dev.pid); } catch(e){} for (const d of [dir, qdir]) try { rmSync(d, {recursive: true, force: true}); } catch(e){} }
console.log(failed ? failed + " failed" : "all passed"); process.exit(failed ? 1 : 0);
