// HQ > Growth > Emails (Dec 25): the real HQ page against the real API on a throwaway local database, made-up people and a
// stand-in for Resend that only remembers what it was asked. Checks: only the owner can read it; what's going out and when,
// the Friday rules, one row per email however many members got it, replies, outreach and others sorted; every email opens as
// it was sent (his own copy of one to everyone); no address, unsubscribe, cancel or password link ever leaves the server;
// nothing is sent or changed; it still works when Resend can't be read; nothing overflows on a phone or a desktop.
//   cd api && node ../tests/hq_emails.mjs            (SHOTS=<folder> saves the pictures)
import {spawn, execFileSync} from "node:child_process";
import {mkdtempSync, rmSync, writeFileSync, existsSync, readFileSync, statSync, mkdirSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import http from "node:http";
import crypto from "node:crypto";
import {createRequire} from "node:module";
import {clean, kindOfTag} from "../api/hq_emails.mjs";
import {editionFor} from "../api/weekly_features.mjs";
const {chromium} = createRequire(import.meta.url)("playwright");
let failed = 0; const ok = (c, m) => { console.log((c ? "ok " : "::error::") + m); if (!c) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms)), NOW = "2026-12-25T18:30:00.000Z";

ok(kindOfTag("club1223_x").to === "clubs" && kindOfTag("cr1222_x").to === "coaches and creators" && kindOfTag("pr1222_x") && kindOfTag("bump_1") && !kindOfTag("open_meteo_ask") && !kindOfTag("member_reply") && !kindOfTag("project_x") && !kindOfTag(undefined), "Vesper's tags sort into outreach or not");
{ const x = clean('<a href="https://h.dev/api/unsubscribe?u=1&s=abc">Unsubscribe</a> <a href=\'https://a/#reset=ff00\'>go</a> https://h.dev/api/weekly/0123456789abcdef0123456789abcdef To Kim@People.test <script>x()</script>', ["kim@people.test"]);
  ok(!/unsubscribe\?|ff00|0123456789abcdef|people\.test|<script|href/i.test(x) && /Unsubscribe/.test(x), "links that act, password keys, scripts and the address are gone; the words stay"); }

// ---------- a stand-in for Resend ----------
const RS = {mode: "ok", posts: 0, list: [], byId: {}};
const stamp = iso => iso.replace("T", " ").replace("Z", "000+00");
const add = (at, to, subject, o = {}) => { const id = crypto.randomUUID(); RS.list.push({id, to: [to], from: o.from || "Mileset <hello@milesetapp.com>", created_at: stamp(at), subject, last_event: o.event || "delivered"});
  RS.byId[id] = {id, to: [to], subject, created_at: stamp(at), html: o.html || null, text: o.text || "Hi,\n\nThese are the words of: " + subject + "\n\nBest,\nThe Mileset Team\n\nUnsubscribe: https://api.test/api/unsubscribe?u=1&s=SECRETSIG", tags: o.tag ? [{name: "category", value: o.tag}] : []}; };
const {send_after: _plain, ...FILE} = JSON.parse(readFileSync(new URL("../mail/outbox.json", import.meta.url), "utf8")), OUT = JSON.stringify({...FILE, requires: "app_store", send_after_live: "2027-01-01T14:00:00Z"});   // the page is tested with an email that waits for the App Store
const rsrv = http.createServer((q, r) => { const u = new URL(q.url, "http://x"), send = (c, j) => { r.writeHead(c, {"Content-Type": "application/json"}); r.end(JSON.stringify(j)); };
  if (u.pathname === "/outbox.json"){ r.writeHead(200, {"Content-Type": "application/json"}); return r.end(OUT); }
  if (q.method !== "GET"){ RS.posts++; return send(200, {id: "x"}); }
  if (RS.mode !== "ok") return send(401, {name: "restricted_api_key"});
  const id = u.pathname.split("/")[2]; if (id) return RS.byId[id] ? send(200, RS.byId[id]) : send(404, {});
  const a = u.searchParams.get("after"), i = a ? RS.list.findIndex(x => x.id === a) + 1 : 0, n = +u.searchParams.get("limit"); send(200, {object: "list", has_more: i + n < RS.list.length, data: RS.list.slice(i, i + n)}); });
await new Promise(k => rsrv.listen(0, "127.0.0.1", k)); const RURL = "http://127.0.0.1:" + rsrv.address().port;

const PORT = 8807, API = "http://127.0.0.1:" + PORT, dir = mkdtempSync(join(tmpdir(), "he-")), qdir = mkdtempSync(join(tmpdir(), "heq-")); let qn = 0;
const wr = (...a) => execFileSync("npx", ["wrangler", ...a], {encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], env: {...process.env, CI: "1"}, maxBuffer: 64 * 1024 * 1024});
const sql = q => { const f = join(qdir, "q" + (++qn) + ".sql"); writeFileSync(f, q); const o = JSON.parse(wr("d1", "execute", "hybrid", "--local", "--persist-to", dir, "--json", "--file", f)); return (o[o.length - 1] || {}).results || []; };
wr("d1", "migrations", "apply", "hybrid", "--local", "--persist-to", dir);
const vars = {OUTBOX_URL: RURL + "/outbox.json", RESEND_URL: RURL + "/emails", RESEND_API_KEY: "re_test", WEEKLY_NOW: NOW};
const dev = spawn("npx", ["wrangler", "dev", "--port", String(PORT), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir, ...Object.entries(vars).flatMap(([k, v]) => ["--var", k + ":" + v])], {stdio: process.env.HM_DEBUG ? "inherit" : "ignore", detached: true});
const root = fileURLToPath(new URL("../", import.meta.url)), TYPES = {html: "text/html", js: "text/javascript", css: "text/css", json: "application/json", woff2: "font/woff2"};
const srv = http.createServer((q, r) => { const f = join(root, new URL(q.url, "http://x").pathname.replace(/\/$/, "/index.html")); if (!f.startsWith(root) || !existsSync(f) || statSync(f).isDirectory()){ r.writeHead(404); return r.end(); }
  r.writeHead(200, {"Content-Type": TYPES[f.split(".").pop()] || "application/octet-stream"}); r.end(readFileSync(f)); });
await new Promise(k => srv.listen(0, "127.0.0.1", k)); const HQURL = "http://127.0.0.1:" + srv.address().port + "/hq/", KEY = crypto.randomBytes(32).toString("base64url");
const SHOTS = process.env.SHOTS; if (SHOTS) mkdirSync(SHOTS, {recursive: true});
let browser;
try {
  for (let i = 0; i < 60; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await sleep(1000); }
  const J = {"Content-Type": "application/json", Origin: "http://localhost:8000"};
  const up = async (email, name) => (await (await fetch(API + "/api/signup", {method: "POST", headers: J, body: JSON.stringify({email, password: "Emails-page-123!", name, agree: true})})).json()).token;
  const ownTok = await up("owner@hq.test", "Owner"), plainTok = await up("plain@hq.test", "Riley Stone");
  await fetch(API + "/api/me", {headers: {Authorization: "Bearer " + ownTok}});
  // 88 made-up members, last Friday's email to all of them, three reminders, and what Vesper sent
  const cards = JSON.stringify(editionFor("2026-12-25").cards).replace(/'/g, "''"), TOKEN = "0123456789abcdef0123456789abcdef";
  const body = "Hey {name},\n\nThanks for training with us this week.\n\nGot an idea? Just reply. We read every one.\nTraining tips on Instagram: https://www.instagram.com/milesetapp/\n\nThe Mileset Team";
  sql(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 86) INSERT INTO users (id, email, name, pass_hash, salt, created) SELECT 'bb' || printf('%030d', i), 'm' || i || '@people.test', 'Member ' || i, 'x', 'x', '2026-11-20T00:00:00.000Z' FROM n;
    UPDATE users SET created = '2026-11-01T00:00:00.000Z' WHERE email = 'owner@hq.test';
    INSERT INTO weekly_drafts (id, subject, message, source, created, send_after, status, token, cards) VALUES ('2026-12-25-weekly', 'Mileset has a new look', '${body}', 'template', '2026-12-25T15:00:00.000Z', '2026-12-25T17:00:00.000Z', 'sent', '${TOKEN}', '${cards}'), ('2026-12-18-weekly', 'See your easy runs get faster', '${body}', 'ai', '2026-12-18T15:00:00.000Z', '2026-12-18T17:00:00.000Z', 'sent', 'f${TOKEN.slice(1)}', NULL);
    INSERT INTO mail_sent (id, sent_at, sent) VALUES ('2026-12-25-weekly', '2026-12-25T17:15:53.000Z', 88), ('2026-12-18-weekly', '2026-12-18T17:00:20.000Z', 63);
    INSERT INTO lifecycle_mail (user_id, kind, sent_at, ok, via) SELECT id, 'first_workout', '2026-12-23T14:0' || substr(id, -1) || ':00.000Z', 1, 'mail' FROM users WHERE name IN ('Member 1', 'Member 2', 'Member 3');
    INSERT INTO lifecycle_mail (user_id, kind, sent_at, ok, via) SELECT id, 'v:referral_1224', '2026-12-24T12:50:00.000Z', 0, 'mail' FROM users WHERE name IN ('Member 4');`);
  const {weeklyMail} = await import("../api/weekly_mail.mjs"), W = n => weeklyMail({body: body.replace("{name}", n), card: null, features: editionFor("2026-12-25").cards, unsub: "https://api.test/api/unsubscribe?u=1&s=SECRETSIG", addr: ""});
  const copy = (at, s) => add(at, "milesetapp@gmail.com", s, {tag: "sent_copy"});
  for (let i = 1; i <= 86; i++){ add("2026-12-25T17:16:19.100Z", "m" + i + "@people.test", "Mileset has a new look", W("Member")); copy("2026-12-25T17:16:19.000Z", "Mileset has a new look"); }
  add("2026-12-25T17:16:18.500Z", "owner@hq.test", "Mileset has a new look", W("Boss"));
  add("2026-12-25T16:04:11.000Z", "Partner <help@developer.example-watch.com>", "A question about your logo", {tag: "logo_ask"});
  add("2026-12-25T15:00:05.000Z", "owner@hq.test", "[Test] Mileset has a new look", {text: "https://api.test/api/weekly/" + TOKEN});
  add("2026-12-24T12:55:00.000Z", "m4@people.test", "You're off to a great start", {tag: "referral_1224"});
  add("2026-12-24T12:50:00.000Z", "someone@people.test", "Sample for Boss: You're off to a great start", {tag: "sample"});
  add("2026-12-24T02:14:18.000Z", "m5@people.test", "Re: Mileset question", {tag: "member_reply", text: "Hi Sam,\n\nThat's a good point. We've added it to our list.\n\nBest,\nThe Mileset Team"});
  add("2026-12-24T00:07:37.000Z", "editor@run-mag.example", "Re: An app for your HYROX readers", {tag: "pr1222_mag_reply"});
  ["Lake", "Harbor", "Hill", "River", "Bay", "Park"].forEach((c, i) => add("2026-12-23T15:34:0" + (7 - i) + ".000Z", "hello@" + c.toLowerCase() + "-runclub.example", "A club page for " + c + " Run Club on Mileset", {tag: "club1223_" + c.toLowerCase()}));
  add("2026-12-23T14:20:00.000Z", "newbie@gone.test", "Reset your Mileset password", {html: '<p>Hi newbie@gone.test</p><a href="https://app.milesetapp.com/#reset=deadbeef00">Choose</a>'});
  for (let i = 3; i >= 1; i--) add("2026-12-23T14:0" + i + ":02.000Z", "m" + i + "@people.test", "Your first workout is ready, Member");
  for (let i = 0; i < 260; i++) copy("2026-12-20T12:00:00.000Z", "copy");                 // enough to need "Show earlier"
  for (let i = 63; i >= 1; i--) add("2026-12-18T17:00:21.000Z", "m" + i + "@people.test", "See your easy runs get faster", W("Member"));
  RS.posts = 0; const snap = () => JSON.stringify(["weekly_drafts", "mail_sent", "lifecycle_mail"].map(t => sql("SELECT * FROM " + t + " ORDER BY 1, 2"))), was = snap();

  // 1. locks
  const g = (p, tok) => fetch(API + "/api/admin/emails" + p, {headers: tok ? {Authorization: "Bearer " + tok, Origin: J.Origin} : {Origin: J.Origin}});
  for (const p of ["", "/tags?ids=" + RS.list[0].id, "/read?ref=auto:welcome"]) ok((await g(p)).status === 401 && (await g(p, plainTok)).status === 403, "only the owner can open /emails" + p.split("?")[0]);
  ok((await g("/read?ref=r:../../x", ownTok)).status === 404 && (await g("?after=../x", ownTok)).status === 400 && (await fetch(API + "/api/admin/emails", {method: "POST", headers: {...J, Authorization: "Bearer " + ownTok}, body: "{}"})).status >= 400, "odd addresses and writes are refused");

  // 2. the answer
  const raw = await (await g("", ownTok)).text(), A = JSON.parse(raw), find = (L, t) => L.filter(r => r.title === t), said = [raw];
  ok(!/@|SECRETSIG|0123456789abcdef|unsubscribe/i.test(raw), "the list holds no address, token or link");
  ok(A.next.length === 5 && A.next[0].title === "Mileset is on the App Store" && A.next[0].at === "2027-01-01T14:00:00.000Z" && A.next[0].earliest && /by 10 AM, the Friday email goes out at noon/.test(A.next[0].note) && A.next[0].n === 88, "Jan 1: the App Store email, what it waits for and what happens otherwise");
  ok(A.next[1].title === "Today is Quitter's Day. Let's skip it." && A.next[1].at === "2027-01-08T17:00:00.000Z" && /results/.test(A.next[2].title) && A.next[3].title === "Friday email" && A.next[4].title === "Your January" && /trained in January/.test(A.next[4].who), "the next four Fridays, noon Eastern, each with its own name");
  ok(A.auto.length === 8 && A.auto.find(a => a.title === "Race week").starts === "2027-01-26" && A.auto.find(a => a.title === "Trial ending").starts === "2027-01-01" && !A.auto.find(a => a.title === "Welcome").starts, "eight that send on their own, with the start date of the new ones");
  ok(A.mail.ok && A.mail.rows.filter(r => /new look/.test(r.title)).length === 0 && A.mail.copies["2026-12-25-weekly"].own && !find(A.mail.rows, "copy").length && !A.mail.rows.some(r => /Test|Sample/.test(r.title)), "88 copies of one email are one email; inbox copies, tests and samples are left out");
  const read = async ref => { const t = await (await g("/read?ref=" + encodeURIComponent(ref), ownTok)).text(); said.push(t); return JSON.parse(t); };
  const f = await read(A.mail.copies["2026-12-25-weekly"].ref); ok(/Hey Boss/.test(f.html) && !/href/.test(f.html), "the Friday email opens as his own copy, with no working links");
  const rp = await read(find(A.mail.rows, "Password reset")[0].ref); ok(!/deadbeef|gone\.test/.test(rp.html), "a password reset opens without its key or the address");
  for (const a of A.auto){ const e = await read(a.ref); ok(e.html && /Alex|Hi,/.test(e.html) && !/undefined|null|NaN/.test(e.text), a.title + " opens, with a made-up name"); }
  const nx = []; for (const r of A.next) nx.push(await read(r.ref));
  ok(/App Store/.test(nx[0].html) && /Hey Alex/.test(nx[1].html) && nx[2].unwritten && nx[3].unwritten && /made-up numbers/.test(nx[4].say) && /14 workouts/.test(nx[4].text), "upcoming ones show their current words, or say when they'll be written");
  const old = await read("b:2026-12-18-weekly"); ok(/Hey Alex/.test(old.html) && old.title === "See your easy runs get faster", "an older one can be redrawn from its saved words");
  ok(!said.join("").match(/SECRETSIG|0123456789abcdef|@people\.test|@hq\.test|api\/weekly/), "no email opened shows an address, an unsubscribe key or a cancel link");

  // 3. the page
  browser = await chromium.launch();
  const mk = async (opt, tok) => { const ctx = await browser.newContext(opt), p = await ctx.newPage(), bad = [], sent = []; p.setDefaultTimeout(15000); await p.clock.setFixedTime(new Date(NOW));
    p.on("pageerror", e => bad.push(String(e))); p.on("console", m => { if (/Content Security/i.test(m.text())) bad.push(m.text()); });
    await ctx.route(/^https:\/\//, async r => { const q = r.request(), u = new URL(q.url());
      if (u.hostname === "app.milesetapp.com"){ const file = join(root, u.pathname); return existsSync(file) ? r.fulfill({body: readFileSync(file), contentType: /png$/.test(file) ? "image/png" : "image/jpeg"}) : r.fulfill({status: 404, body: ""}); }
      if (!/workers\.dev$/.test(u.hostname) || /\/api\/hq/.test(u.pathname)) return r.fulfill({status: 404, headers: {"access-control-allow-origin": "*"}, body: ""});
      if (q.method() === "OPTIONS") return r.fulfill({status: 204, headers: {"access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*"}});
      if (q.method() !== "GET") sent.push(q.method() + " " + u.pathname);
      const a = await fetch(API + u.pathname + u.search, {method: q.method(), headers: {...J, ...(q.headers().authorization ? {Authorization: q.headers().authorization} : {})}, body: q.postData() || undefined});
      return r.fulfill({status: a.status, contentType: "application/json", headers: {"access-control-allow-origin": "*"}, body: await a.text()}); });
    if (tok) await ctx.addInitScript(t => { try { localStorage.setItem("hp-token", t); } catch(e){} }, tok);
    return {ctx, p, bad, sent}; };
  const PHONE = {viewport: {width: 393, height: 852}, deviceScaleFactor: 2, isMobile: true, hasTouch: true}, DESK = {viewport: {width: 1440, height: 900}, deviceScaleFactor: 2};
  const go = async p => { await p.goto(HQURL + "#k=" + KEY); await p.click('#tabs [data-tab="growth"]'); await p.click('#t-growth [data-go="#growth-emails"]'); };
  const fits = p => p.evaluate(() => { const bad = [...document.querySelectorAll("#em-next *, #em-sent *, #em-sheet *")].filter(e => { const r = e.getBoundingClientRect(); return r.width && ((!e.closest(".em-f") && r.right > innerWidth + 1) || (e.children.length === 0 && e.textContent.trim() && parseFloat(getComputedStyle(e).fontSize) < 12)); }).map(e => e.outerHTML.slice(0, 80)); return document.documentElement.scrollWidth <= innerWidth + 1 && !bad.length ? "" : "overflow " + bad.join(" "); });
  { const {ctx, p} = await mk(PHONE); await go(p); await p.waitForSelector("#mb-login"); ok(/your emails/.test(await p.innerText("#t-growth")) && !(await p.locator("#em-sent").count()), "without the owner's sign-in there's only the sign-in"); await ctx.close(); }
  for (const [n, opt] of [["phone", PHONE], ["desktop", DESK]]){
    const {ctx, p, bad, sent} = await mk(opt, ownTok), shot = async (k, full) => SHOTS && p.screenshot({path: join(SHOTS, "emails-" + n + "-" + k + ".png"), fullPage: !!full});
    await go(p); await p.waitForSelector("#em-sent .em-r"); await p.waitForFunction(() => /6 clubs/.test(document.querySelector("#em-sent").innerText));
    const S = async () => (await p.innerText("#em-sent")).replace(/\s+/g, " ");
    let s = await S(); ok(/Today, Dec 25 Mileset has a new look 88 members Friday email, 12:15 PM/.test(s) && (s.match(/new look/g) || []).length === 1, n + ": the Friday email is one row, with its time and count");
    ok(/Your|First workout reminder 3 members Sends on its own, 9:01 AM/.test(s) && /Emails to clubs 6 clubs Outreach, 10:34 AM/.test(s) && /You're off to a great start 1 member Personal email/.test(s) && !/Personal email to members/.test(s), n + ": reminders, outreach and Vesper's own emails are one row each");
    ok(!/@/.test(await p.innerText("#t-growth")) && !/easy runs/.test(s), n + ": no address on the page; older ones wait for Show earlier");
    ok(!(await fits(p)), n + ": nothing overflows, no text under 12px " + await fits(p)); await p.evaluate(() => scrollTo(0, 0)); await shot("1-list"); await shot("1-all", true);
    await p.locator("#em-sent").evaluate(e => scrollTo(0, e.getBoundingClientRect().top + scrollY - 130)); await sleep(100); await shot("2-sent");
    for (const [k, yes, no] of [["replies", /Re: Mileset question 1 member/, /new look|clubs/], ["outreach", /Emails to clubs/, /Re:|new look/], ["other", /A question about your logo .*example-watch\.com/, /clubs|Re:/], ["members", /new look/, /clubs|logo/]]){ await p.click(`[data-em-f="${k}"]`); await p.waitForSelector(`[data-em-f="${k}"][aria-pressed=true]`); s = await S(); ok(yes.test(s) && !no.test(s), n + ": filter " + k); }
    await p.click('[data-em-f="all"]'); await p.waitForSelector('[data-em-f="all"][aria-pressed=true]'); await p.click("[data-em-more]"); await p.waitForFunction(() => /easy runs/.test(document.querySelector("#em-sent").innerText)); s = await S(); ok(/See your easy runs get faster 63 members/.test(s) && (s.match(/easy runs/g) || []).length === 1, n + ": Show earlier reaches last week's");
    await p.click('[data-em-s="b:2026-12-25-weekly"]'); const fr = p.frameLocator("#em-sheet iframe"); await fr.locator("text=Hey Boss").first().waitFor({state: "attached"}); await sleep(400);
    ok(/Friday email\. Sent today, 12:15 PM to 88 members\. This is your own copy\./.test(await p.innerText("#em-sheet header")) && await fr.locator("img").first().evaluate(i => i.complete && i.naturalWidth > 0), n + ": tap opens the email itself, pictures included"); ok(!(await fits(p)), n + ": the open email fits " + await fits(p)); await shot("3-open");
    await p.keyboard.press("Escape"); ok(!(await p.locator("#em-sheet:not([hidden])").count()) && await p.evaluate(() => document.activeElement.dataset.emS === "b:2026-12-25-weekly"), n + ": closing goes back to the same row");
    await p.click('[data-em-s^="g:"]'); await p.click('[data-em-g="0"]'); await p.frameLocator("#em-sheet iframe").locator("text=The words of").waitFor(); await p.click("[data-em-close]"); ok(await p.locator("#em-sheet [data-em-g]").count() === 6, n + ": an outreach batch opens to its six emails, each readable"); await p.click("[data-em-close]");
    await p.click('[data-em-next="0"]'); await p.frameLocator("#em-sheet iframe").locator("text=App Store").first().waitFor({state: "attached"}); ok(/Going out Fri, Jan 1, 9:00 AM at the earliest\. About 88 members/.test(await p.innerText("#em-sheet header")), n + ": an upcoming email opens with its draft"); await shot("4-upcoming"); await p.click("[data-em-close]");
    await p.click('[data-em-next="3"]'); await p.waitForFunction(() => /written/.test((document.querySelector("#em-sheet .em-m") || {}).textContent || "")); ok(/written at 10 AM Eastern/.test(await p.innerText("#em-sheet")), n + ": one with no words yet says when they come"); await p.click("[data-em-close]");
    await p.click("[data-em-auto]"); await p.waitForSelector("[data-em-a]"); ok(/Starts Jan 26/.test(await p.innerText("#em-next")) && !(await fits(p)), n + ": the ones that send on their own unfold"); await p.locator("#em-next").evaluate(e => scrollTo(0, 260)); await shot("5-auto");
    ok(!(await p.evaluate(() => JSON.stringify(localStorage) + JSON.stringify(sessionStorage))).match(/new look|people\.test/), n + ": nothing read is stored on the device");
    ok(!sent.length && !bad.length, n + ": the page only reads, with no errors " + bad.join(" | ")); await ctx.close(); }

  // 4. Resend can't be read: the app's own records still show
  RS.mode = "no"; { const {ctx, p} = await mk(PHONE, ownTok); await go(p); await p.waitForSelector("#em-sent .em-r"); const s = (await p.innerText("#em-sent")).replace(/\s+/g, " ");
    ok(/can't be read right now/.test(s) && /new look 88 members/.test(s) && /easy runs/.test(s) && /Personal email to members 1 member/.test(s), "with Resend refusing, Friday's and the reminders still list, and it says so");
    await p.click('[data-em-s="b:2026-12-25-weekly"]'); await p.frameLocator("#em-sheet iframe").locator("text=Hey Alex").first().waitFor({state: "attached"}); ok(/redrawn from the saved words/.test(await p.innerText("#em-sheet")), "and it opens from the saved words, and says so"); await ctx.close(); }
  ok(RS.posts === 0 && snap() === was, "no email was sent and no record changed");
} catch(e){ ok(false, "crashed: " + (e && e.stack || e)); }
finally { if (browser) await browser.close(); srv.close(); rsrv.close(); rsrv.closeAllConnections(); try { process.kill(-dev.pid); } catch(e){} for (const d of [dir, qdir]) try { rmSync(d, {recursive: true, force: true}); } catch(e){} }
console.log(failed ? failed + " failed" : "all passed"); process.exit(failed ? 1 : 0);
