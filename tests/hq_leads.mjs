// HQ > Creators (Dec 26): the list rules on a throwaway database, then the real HQ page against the real API with made-up people.
// Checks: 10 new ones a day and never more than 20 untouched; nobody listed twice; his bucket, note and dates are never overwritten;
// the January message takes over at midnight Eastern; no email address or phone number gets in; only the owner's sign-in or Vesper's
// signature opens it; copy, open, "I sent it", undo, reminders and notes work on a phone and a computer; nothing overflows.
//   cd api && node ../tests/hq_leads.mjs            (SHOTS=<folder> saves the pictures, RULES=1 runs only the first part)
import {spawn, execFileSync} from "node:child_process";
import {mkdtempSync, rmSync, writeFileSync, existsSync, readFileSync, readdirSync, statSync, mkdirSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import http from "node:http";
import crypto from "node:crypto";
import {createRequire} from "node:module";
import {readLeads, addLeads, changeLead, vesperLeads, whoIs, SWITCH} from "../api/leads.mjs";
let failed = 0; const ok = (c, m) => { console.log((c ? "ok " : "::error::") + m); if (!c) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms)), root = fileURLToPath(new URL("../", import.meta.url));
const fails = async (f, re) => { try { await f(); return false; } catch(e){ return !re || re.test(e.message); } };

// ---------- made-up people ----------
const N = ["Maya Torres", "Owen Blake", "Priya Nair", "Lucas Hahn", "Tess Moreau", "Andre Silva", "Hannah Cole", "Kofi Mensah", "Elena Ruiz", "Jonah Pike", "Sofia Lind", "Marcus Webb", "Ines Duarte", "Theo Grant", "Naomi Park", "Felix Braun", "Aisha Khan", "Caleb Stone", "Lena Vogt", "Diego Ramos", "Ruth Adler", "Noah Finch", "Yuki Tanaka", "Sam Ortega"];
const NICHE = ["First 70.3", "HYROX and running", "Marathon and lifting", "First Ironman", "Running and strength", "Cycling and strength"], WHY = ["Training for a first half Ironman in May around a full-time job, and posts what they eat on long days.", "Runs four days a week, lifts three, and keeps asking followers how to fuel both.", "Films every week of a first marathon block and talks about sleep and recovery."];
const MSG = n => `Hey ${n.split(" ")[0]}, your long run recap was a good one, especially the part about running out of fuel at mile 11.\n\nWe're the team behind Mileset. It puts your runs and lifts in one plan, changes your food targets with each day's training, and reads recovery from Garmin, Apple Watch, WHOOP or Oura.\n\nIt stays free for you if you join before January 1.\n\nThe Mileset Team`;
const person = (n, i, o = {}) => ({platform: "instagram", handle: n.toLowerCase().replace(/ /g, ".") + ".test", name: n, niche: NICHE[i % 6], followers: 480 + i * 437, why: WHY[i % 3], offer: i % 4 === 3 ? "30% commission" : "Free for life + maybe 30%", tag: "ig_dm_test", msg: MSG(n), msg_2027: MSG(n).replace("It stays free for you if you join before January 1.", "It's free to try for 7 days."), ...o});

// ---------- 1. the rules ----------
{ const {DatabaseSync} = await import("node:sqlite"), db = new DatabaseSync(":memory:"), dir = join(root, "api/migrations");
  db.exec("CREATE TABLE users (id TEXT PRIMARY KEY, email TEXT, src TEXT)"); db.exec(readFileSync(join(dir, readdirSync(dir).find(f => /creator_leads/.test(f))), "utf8"));
  const prep = q => ({q, a: [], bind(...a){ return {...this, a}; }, args(){ return /\?1/.test(this.q) ? [this.a[0]] : this.a; }, async all(){ return {results: db.prepare(this.q).all(...this.args())}; }, async first(){ return db.prepare(this.q).get(...this.args()) || null; }, async run(){ const r = db.prepare(this.q).run(...this.args()); return {meta: {changes: Number(r.changes)}}; }});
  const env = {DB: {prepare: prep, batch: async L => { const o = []; for (const s of L) o.push(await s.run()); return o; }}}, REAL = a => a + "email NOT LIKE '%@example.com'", T = Date.parse("2026-12-28T15:00:00Z"), D1 = "2026-12-28", DAY = 864e5;
  const read = (t, d) => readLeads(env, t, d, REAL), nu = L => L.leads.filter(l => l.status === "new");
  const a = await addLeads(env, N.slice(0, 23).map((n, i) => person(n, i)), "vesper", T, D1); ok(a.added === 23 && a.waiting === 23, "23 added, all waiting their turn");
  let r = await read(T, D1); ok(nu(r).length === 10 && r.waiting === 13 && nu(await read(T, D1)).length === 10, "10 come up on the first day, however often HQ is opened");
  ok(nu(r).map(l => l.name).join() === N.slice(0, 10).join(), "in the order Claude sent them, best first");
  r = await read(T + DAY, "2026-12-29"); ok(nu(r).length === 20 && r.waiting === 3, "10 more the next day"); r = await read(T + 2 * DAY, "2026-12-30"); ok(nu(r).length === 20 && r.waiting === 3, "none on top of 20 he hasn't dealt with");
  const x = nu(r).find(l => l.name === "Maya Torres"), y = nu(r).find(l => l.name === "Owen Blake");
  const s = await changeLead(env, x.id, {status: "messaged", note: "Sent from my phone"}, "hq", T + 2 * DAY, "2026-12-30"); ok(s.status === "messaged" && s.first_at === "2026-12-30" && s.last_at === "2026-12-30" && s.log.length === 1 && s.log[0][1] === "messaged", "marked as sent, with the day");
  r = await read(T + 2 * DAY, "2026-12-30"); ok(nu(r).length === 20 && r.waiting === 2, "and the next one waiting takes the place");
  const u = await changeLead(env, x.id, {status: "new"}, "hq", T + 2 * DAY + 5000, "2026-12-30"); ok(u.status === "new" && !u.first_at && !u.last_at, "undo the same day leaves no contact date");
  await changeLead(env, x.id, {status: "messaged"}, "hq", T + 2 * DAY, "2026-12-30"); await changeLead(env, x.id, {status: "talking"}, "vesper", T + 4 * DAY, "2027-01-01");
  const again = await addLeads(env, [person("Maya Torres", 0, {handle: "@Maya.Torres.TEST", status: "new", note: "Something else", offer: "Other"})], "vesper", T, D1), m = (await read(T + 4 * DAY, "2027-01-01")).leads.find(l => l.id === x.id);
  ok(again.added === 0 && again.already === 1 && m.status === "talking" && m.note === "Sent from my phone" && m.offer !== "Other" && m.first_at === "2026-12-30" && m.last_at === "2027-01-01", "adding them again changes nothing he or Claude set");
  const B4 = Date.parse(SWITCH) - 1000, one = async t => (await read(t, "2026-12-31")).leads.find(l => l.id === y.id);
  ok(/before January 1/.test((await one(B4)).msg) && /free to try for 7 days/.test((await one(B4 + 2000)).msg), "at midnight Eastern on January 1 the January message takes over");
  for (let i = 0; i < 100; i++) db.prepare("INSERT INTO users VALUES (?, ?, 'x')").run("full" + i, "full" + i + "@people.test");
  ok(/before January 1/.test((await one(B4)).msg), "the free message stays until January 1 even with the first 100 spots full");
  await addLeads(env, [{handle: "no.january.test", msg: "It stays free if you join before January 1."}], "hq", T, D1); const nj = (await read(B4 + 2000, "2027-01-01")).leads.find(l => l.handle === "no.january.test"); ok(nj.msg === null && nj.old_msg, "with no January message, none is offered, and HQ says why");
  const jan = await changeLead(env, y.id, {status: "messaged"}, "hq", B4 + 2000, "2027-01-01"); ok(/free to try/.test(jan.msg), "what was really sent is the one kept");
  await addLeads(env, [{handle: "offer.test", offer: "Free for life + 30%", msg: "Join before January 1.", msg_2027: "Free to start."}], "hq", T, D1); const of = async t => (await read(t, "2027-01-01")).leads.find(l => l.handle === "offer.test"), o1 = await of(B4), o2 = await of(B4 + 2000);
  ok(o1.offer === "Free for life + 30%" && o2.offer === "30%" && (await changeLead(env, o2.id, {status: "messaged"}, "hq", B4 + 2000, "2027-01-01")).offer === "30%", "from January 1 the offer stops saying free for life");
  ok(await fails(() => addLeads(env, [{handle: "a.b", note: "write to kim@people.test"}], "vesper", T, D1), /Leave out/) && await fails(() => addLeads(env, [{name: "Kim", note: "call +1 (772) 555-0134"}], "vesper", T, D1), /Leave out/), "email addresses and phone numbers are refused");
  ok(!(await fails(() => addLeads(env, [{handle: "dates.ok", note: "Asked on 2026-12-26 2027-01-04, 10,400 followers"}], "vesper", T, D1))), "dates and counts are fine");
  ok(whoIs("https://www.instagram.com/Some.One/?hl=en").handle === "some.one" && whoIs("@x_y").url === "https://www.instagram.com/x_y/" && whoIs("tiktok.com/@run.er").platform === "tiktok" && await fails(async () => whoIs("https://www.instagram.com/p/abc/"), /profile/) && await fails(async () => whoIs("javascript:alert(1)")) && await fails(async () => whoIs("http://evil.test/x")), "links and usernames are read, posts and odd links are refused");
  ok(await fails(() => addLeads(env, Array(51).fill({handle: "a"}), "vesper", T, D1)) && await fails(() => changeLead(env, x.id, {status: "gone"}, "hq", T, D1)) && await fails(() => changeLead(env, x.id, {next_on: "2026-02-31"}, "hq", T, D1)), "odd requests are refused");
  db.exec("INSERT INTO users VALUES ('1','a@b.test','IG_DM_TEST'),('2','c@example.com','ig_dm_test')"); ok((await read(T, D1)).joined.ig_dm_test === 1, "sign-ups from a link are counted, test accounts aren't");
  const v = await vesperLeads(env, {op: "read", status: "talking"}, T, D1), c = await vesperLeads(env, {op: "change", handle: "@maya.torres.test", status: "joined", note: "Said they signed up"}, T, "2027-01-02"); ok(v.leads.length === 1 && v.leads[0].handle === "maya.torres.test" && v.counts.talking === 1 && !("msg" in v.leads[0]) && c.ok && c.status === "joined", "Claude can read back where someone stands and move them");
  ok(await fails(() => vesperLeads(env, {op: "delete"}, T, D1)), "and nothing can be deleted"); }
if (process.env.RULES){ console.log(failed ? failed + " failed" : "all passed"); process.exit(failed ? 1 : 0); }

// ---------- 2. the real API and page ----------
const {chromium} = createRequire(import.meta.url)("playwright");
const PORT = 8811, API = "http://127.0.0.1:" + PORT, dir = mkdtempSync(join(tmpdir(), "hl-")), qdir = mkdtempSync(join(tmpdir(), "hlq-"));
const wr = (...a) => execFileSync("npx", ["wrangler", ...a], {encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], env: {...process.env, CI: "1"}, maxBuffer: 64 * 1024 * 1024});
const sql = q => { const f = join(qdir, crypto.randomUUID() + ".sql"); writeFileSync(f, q); const o = JSON.parse(wr("d1", "execute", "hybrid", "--local", "--persist-to", dir, "--json", "--file", f)); return (o[o.length - 1] || {}).results || []; };
wr("d1", "migrations", "apply", "hybrid", "--local", "--persist-to", dir);
const {publicKey, privateKey} = crypto.generateKeyPairSync("ed25519"), PUB = Buffer.from(publicKey.export({format: "jwk"}).x, "base64url").toString("base64");
const dev = spawn("npx", ["wrangler", "dev", "--port", String(PORT), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir, "--var", "VESPER_ADMIN_PUB:" + PUB], {stdio: process.env.HM_DEBUG ? "inherit" : "ignore", detached: true});
const TYPES = {html: "text/html", js: "text/javascript", css: "text/css", json: "application/json", woff2: "font/woff2"};
const srv = http.createServer((q, r) => { const f = join(root, new URL(q.url, "http://x").pathname.replace(/\/$/, "/index.html")); if (!f.startsWith(root) || !existsSync(f) || statSync(f).isDirectory()){ r.writeHead(404); return r.end(); }
  r.writeHead(200, {"Content-Type": TYPES[f.split(".").pop()] || "application/octet-stream"}); r.end(readFileSync(f)); });
await new Promise(k => srv.listen(0, "127.0.0.1", k)); const HQURL = "http://127.0.0.1:" + srv.address().port + "/hq/", KEY = crypto.randomBytes(32).toString("base64url");
const SHOTS = process.env.SHOTS; if (SHOTS) mkdirSync(SHOTS, {recursive: true});
let browser;
try {
  for (let i = 0; i < 60; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await sleep(1000); }
  const J = {"Content-Type": "application/json", Origin: "http://localhost:8000"};
  const up = async (email, name) => (await (await fetch(API + "/api/signup", {method: "POST", headers: J, body: JSON.stringify({email, password: "Creators-page-123!", name, agree: true})})).json()).token;
  const ownTok = await up("owner@hq.test", "Owner"), plainTok = await up("plain@hq.test", "Riley Stone"); await fetch(API + "/api/me", {headers: {Authorization: "Bearer " + ownTok}});
  const call = (m, p, tok, b) => fetch(API + "/api/admin/leads" + p, {method: m, headers: {...J, ...(tok ? {Authorization: "Bearer " + tok} : {})}, body: b ? JSON.stringify(b) : undefined});
  const vesper = (p, o = {}) => { const doc = JSON.stringify(p), ts = String(o.ts || Math.floor(Date.now() / 1000)), nonce = o.nonce || crypto.randomBytes(12).toString("hex"), msg = ["mileset-admin-v1", "leads-sync", crypto.createHash("sha256").update(o.other || doc).digest("hex"), ts, nonce].join("|");
    return fetch(API + "/api/admin/leads-sync", {method: "POST", headers: J, body: JSON.stringify({doc, ts, nonce, sig: crypto.sign(null, Buffer.from(msg), privateKey).toString("base64")})}); };
  // locks
  ok((await call("GET", "")).status === 401 && (await call("GET", "", plainTok)).status === 403 && (await call("POST", "", plainTok, {handle: "x.y"})).status === 403 && (await call("POST", "/" + "a".repeat(20), plainTok, {status: "no"})).status === 403, "only the owner's sign-in opens or changes the list");
  ok((await vesper({op: "read"}, {other: "x"})).status === 401 && (await vesper({op: "read"}, {ts: 1700000000})).status === 401 && (await fetch(API + "/api/admin/leads-sync", {method: "POST", headers: J, body: "{}"})).status === 400, "the way in for Vesper needs its signature on exactly those words, and a fresh one");
  const same = {ts: Math.floor(Date.now() / 1000), nonce: "ab".repeat(12)}; ok((await vesper({op: "read"}, same)).status === 200 && (await vesper({op: "read"}, same)).status === 409, "each signature works once");
  const day = n => new Date(Date.now() + n * 864e5).toLocaleDateString("en-CA", {timeZone: "America/New_York"});
  const past = [["Sofia Lind", "messaged", 1], ["Marcus Webb", "messaged", 3], ["Ines Duarte", "messaged", 5], ["Theo Grant", "talking", 2], ["Naomi Park", "talking", 4], ["Felix Braun", "joined", 3], ["Aisha Khan", "joined", 6], ["Caleb Stone", "promoting", 5], ["Lena Vogt", "messaged", 24], ["Diego Ramos", "messaged", 31], ["Ruth Adler", "no", 9]];
  const got = await (await vesper({op: "add", leads: [...past.map(([n, status, d], i) => person(n, i, {status, first_at: day(-d - (status === "messaged" ? 0 : 2)), last_at: day(-d), msg_2027: undefined})), ...N.slice(0, 10).map((n, i) => person(n, i, i === 1 ? {comment: "That last interval looked rough. What did you eat before it?"} : {})), ...N.slice(21).map((n, i) => person(n, i))]})).json();
  ok(got.added === 24 && got.waiting === 13, "Vesper adds 24 people, 13 of them new and waiting"); sql("UPDATE users SET src = 'ig_dm_test' WHERE email = 'plain@hq.test'");

  browser = await chromium.launch();
  const mk = async (opt, tok) => { const ctx = await browser.newContext({...opt, permissions: ["clipboard-read", "clipboard-write"]}), p = await ctx.newPage(), bad = []; p.setDefaultTimeout(15000);
    p.on("pageerror", e => bad.push(String(e))); p.on("console", m => { if (/Content Security/i.test(m.text())) bad.push(m.text()); });
    await ctx.route(/^https:\/\//, async r => { const q = r.request(), u = new URL(q.url());
      if (/instagram\.com$/.test(u.hostname)) return r.fulfill({contentType: "text/html", body: "<title>profile</title>"});
      if (!/workers\.dev$/.test(u.hostname) || /\/api\/hq/.test(u.pathname)) return r.fulfill({status: 404, headers: {"access-control-allow-origin": "*"}, body: ""});
      if (q.method() === "OPTIONS") return r.fulfill({status: 204, headers: {"access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*"}});
      const a = await fetch(API + u.pathname + u.search, {method: q.method(), headers: {...J, ...(q.headers().authorization ? {Authorization: q.headers().authorization} : {})}, body: q.postData() || undefined});
      return r.fulfill({status: a.status, contentType: "application/json", headers: {"access-control-allow-origin": "*"}, body: await a.text()}); });
    if (tok) await ctx.addInitScript(t => { try { localStorage.setItem("hp-token", t); } catch(e){} }, tok);
    return {ctx, p, bad}; };
  const PHONE = {viewport: {width: 393, height: 852}, deviceScaleFactor: 2, isMobile: true, hasTouch: true}, DESK = {viewport: {width: 1440, height: 900}, deviceScaleFactor: 2};
  const go = async p => { await p.goto(HQURL + "#k=" + KEY); await p.waitForSelector('#tabs [data-tab="growth"]'); await p.evaluate(() => HQ.v2.goTo("leads")); };
  const fits = p => p.evaluate(() => [...document.querySelectorAll("#leads *, #ld-sheet *, #tabs *")].filter(e => { const r = e.getBoundingClientRect(); return r.width && !e.closest(".ld-bk") && (r.right > innerWidth + 1 || r.left < -1 || (e.children.length === 0 && e.textContent.trim() && e.tagName !== "OPTION" && parseFloat(getComputedStyle(e).fontSize) < 12)); }).map(e => e.outerHTML.slice(0, 90)).concat(document.documentElement.scrollWidth > innerWidth + 1 ? ["page wider than the screen"] : []).join(" | "));
  { const {ctx, p} = await mk(PHONE); await go(p); await p.waitForSelector("#mb-login"); ok(/your creators/.test(await p.innerText("#t-growth")) && !(await p.locator(".ld-r").count()), "without the owner's sign-in there's only the sign-in"); await ctx.close(); }
  for (const [n, opt] of [["phone", PHONE], ["desktop", DESK]]){
    const {ctx, p, bad} = await mk(opt, ownTok), shot = async k => SHOTS && p.screenshot({path: join(SHOTS, "creators-" + n + "-" + k + ".png")}), P = n === "phone" ? "#ld-sheet .mb-p" : "#ld-pane";
    const count = async k => +(await p.innerText(`[data-ld-b="${k}"] b`)), was = {};
    await go(p); await p.waitForSelector(".ld-r"); for (const k of ["new", "messaged", "talking", "joined", "promoting", "old", "no"]) was[k] = await count(k);
    ok(was.new === (n === "phone" ? 10 : 10) && was.old === 2 && was.promoting === 1 && was.no === 1 && !(await p.locator('[data-ld-b="due"]').count()), n + ": 10 new ones today, older ones in their own bucket " + JSON.stringify(was));
    ok(!(await fits(p)), n + ": nothing overflows, no text under 12px " + await fits(p)); await p.evaluate(() => scrollTo(0, 0)); await shot("1-new");
    const firstId = await p.getAttribute(".ld-r", "data-ld"), firstName = await p.innerText(".ld-r b");
    if (n === "phone") await p.click(".ld-r"); await p.waitForSelector(P + " #ld-t"); await sleep(200);
    ok((await p.innerText(P + " #ld-t")) === firstName, n + ": the person opens with their name"); ok(!(await fits(p)), n + ": the open person fits " + await fits(p)); await shot("2-person");
    await p.click(P + ' [data-ld-copy="msg"]'); await p.waitForSelector(P + " a.btn.yes"); ok(/The Mileset Team$/.test(await p.evaluate(() => navigator.clipboard.readText())), n + ": the whole message is copied, and opening their page is next");
    const [pop] = await Promise.all([ctx.waitForEvent("page"), p.click(P + " [data-ld-open]")]); ok(/^https:\/\/www\.instagram\.com\/[a-z.]+\.test\/$/.test(pop.url()), n + ": their Instagram opens"); await pop.close(); await p.waitForSelector(P + ' [data-ld-to="messaged"].yes'); await shot("3-sent-next");
    await p.click(P + ' [data-ld-to="messaged"]'); await p.waitForSelector(P + " .ld-done"); ok(new RegExp(firstName + " is in Messaged now").test(await p.innerText(P)) && (await p.innerText(P + " #ld-t")) !== firstName && await count("messaged") === was.messaged + 1 && await count("new") === was.new - 1, n + ": 'I sent it' files them under Messaged and opens the next person"); await sleep(200); await shot("4-next");
    await p.click(P + " [data-ld-undo]"); await p.waitForFunction(([P, n]) => document.querySelector(P + " #ld-t").textContent === n, [P, firstName]); ok(await count("new") === was.new && await count("messaged") === was.messaged, n + ": undo puts them back");
    await p.fill(P + " #ld-note", "Asked about HYROX in Miami"); await p.click(P + " [data-ld-savenote]"); await p.waitForSelector(P + " [data-ld-savenote]", {state: "detached"}); const tomorrow = await p.locator(P + " #ld-nx option", {hasText: "Tomorrow"}).getAttribute("value"); await p.selectOption(P + " #ld-nx", tomorrow); await p.waitForFunction(v => document.querySelector("#ld-nx").value === v && !document.querySelector("#ld-nx").disabled, tomorrow);
    let row = sql(`SELECT note, next_on, status FROM creator_leads WHERE id = '${firstId}'`)[0]; ok(row.note === "Asked about HYROX in Miami" && row.next_on === day(1) && row.status === "new", n + ": the note and the reminder are saved");
    if (n === "phone"){ await p.click("#ld-sheet .lbs-x"); ok(await p.locator("#ld-sheet[hidden]").count() === 1 && await p.evaluate(id => document.activeElement.dataset.ld === id, firstId), "phone: closing goes back to the same row"); }
    sql(`UPDATE creator_leads SET next_on = '${day(0)}' WHERE id = '${firstId}'`); await p.reload(); await p.waitForSelector('#tabs [data-tab="growth"]'); await p.evaluate(() => HQ.v2.goTo("leads")); await p.waitForSelector('[data-ld-b="due"]'); ok(await count("due") === 1, n + ": on the day, they're under Follow up"); sql(`UPDATE creator_leads SET next_on = NULL, note = NULL WHERE id = '${firstId}'`);
    await p.click('[data-ld-b="talking"]'); await p.waitForFunction(() => document.querySelectorAll(".ld-r").length === 2); if (n === "phone") await p.click(".ld-r"); await p.waitForSelector(P + " .ld-tag"); ok(/1 person joined from the link \d+ of them got/.test(await p.innerText(P)) && /Talking/.test(await p.innerText(P + " dl")), n + ": someone talking to us shows what happened and who joined from the link"); await sleep(150); await shot("5-talking"); if (n === "phone") await p.keyboard.press("Escape");
    await p.click('[data-ld-b="old"]'); await p.waitForFunction(() => /two weeks ago or more/.test(document.querySelector(".ld-sub").textContent)); await shot("6-older");
    await p.click('[data-ld-b="new"]'); await p.selectOption("#ld-offer", "30% commission"); await p.waitForFunction(() => [...document.querySelectorAll(".ld-r s")].every(s => s.textContent === "30% commission") && document.querySelector(".ld-r")); ok(await p.locator(".ld-r").count() === 2, n + ": the offer filter works"); await p.selectOption("#ld-offer", "");
    await p.fill("#ap-ld-q", "caleb"); await p.waitForFunction(() => document.querySelectorAll(".ld-r").length === 1 && /Caleb/.test(document.querySelector(".ld-r").textContent)); ok(/Caleb Stone/.test(await p.innerText(".ld-l")), n + ": search looks in every bucket"); await p.fill("#ap-ld-q", ""); await p.waitForFunction(() => document.querySelectorAll(".ld-r").length > 1);
    await p.click("[data-ld-add]"); await p.fill("#ap-ld-new", "https://www.instagram.com/reel/abc/"); await p.click("#ld-form button"); await p.waitForSelector("#ld-form .mb-err"); ok(/profile/.test(await p.innerText("#ld-form")) && !(await fits(p)), n + ": a link to a post is explained, not saved"); await p.fill("#ap-ld-new", "@added." + n + ".test"); await p.click("#ld-form button"); await p.waitForFunction(h => document.querySelector("#ld-t") && document.querySelector("#ld-t").textContent === h, "@added." + n + ".test"); ok(/No message is written/.test(await p.innerText(P)), n + ": someone he adds is there at once"); sql(`DELETE FROM creator_leads WHERE handle LIKE 'added.%'`);
    ok(!(await p.evaluate(() => JSON.stringify(localStorage) + JSON.stringify(sessionStorage))).match(/Torres|caleb|\.test\/|Mileset Team/i), n + ": no names are kept on the device"); ok(!bad.length, n + ": no page errors " + bad.join(" | ")); await ctx.close(); }
  for (const w of [320, 360, 820, 1024, 1200]){ const {ctx, p} = await mk({viewport: {width: w, height: 800}}, ownTok); await go(p); await p.waitForSelector(".ld-r"); ok(!(await fits(p)), w + " wide: nothing overflows " + await fits(p)); if (w < 1200){ await p.click(".ld-r"); await p.waitForSelector("#ld-sheet #ld-t"); ok(!(await fits(p)), w + " wide: the open person fits " + await fits(p)); } if (w === 320 || w === 820) SHOTS && await p.screenshot({path: join(SHOTS, "creators-" + w + ".png")}); await ctx.close(); }
} catch(e){ ok(false, "crashed: " + (e && e.stack || e)); }
finally { if (browser) await browser.close(); srv.close(); try { process.kill(-dev.pid); } catch(e){} for (const d of [dir, qdir]) try { rmSync(d, {recursive: true, force: true}); } catch(e){} }
console.log(failed ? failed + " failed" : "all passed"); process.exit(failed ? 1 : 0);
