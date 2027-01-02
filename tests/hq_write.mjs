// HQ > Members (Jan 1, 2027): who is on a trial, paying, on Pro for free or on Free, and writing to members. The real HQ page against the
// real API on a throwaway database, made-up people, and a stand-in for the email service: nothing leaves this machine.
//   cd api && node ../tests/hq_write.mjs            (SHOTS=<folder> saves the pictures)
import {spawn, execFileSync} from "node:child_process";
import {mkdtempSync, rmSync, writeFileSync, existsSync, readFileSync, statSync, mkdirSync} from "node:fs";
import {tmpdir} from "node:os"; import {join} from "node:path"; import {fileURLToPath} from "node:url"; import http from "node:http"; import crypto from "node:crypto"; import {createRequire} from "node:module";
import {payOf} from "../api/hq_mail.mjs"; import {noteContent} from "../api/member_mail.mjs";
const {chromium} = createRequire(import.meta.url)("playwright");
let failed = 0; const ok = (c, m) => { console.log((c ? "ok " : "::error::") + m); if (!c) failed++; }, sleep = ms => new Promise(r => setTimeout(r, ms));

// ---------- who pays, and the words ----------
{ const t = Date.parse("2027-01-10T12:00:00Z"), g = (e, s = [], p = false) => payOf(e, s, p, t), A = {tier: "paid", source: "apple", trial: true, expires_at: "2027-01-15T00:00:00Z"};
  ok(g(A, [{source: "apple", test: 0, cancelled_at: "x", updated: "1"}]).group === "trial" && g(A, [{source: "apple", test: 0, cancelled_at: "x", updated: "1"}]).stops && g(A).via === "apple", "a trial, and one that won't renew");
  ok(g({...A, trial: false, source: "stripe"}).group === "paying" && g({...A, trial: false, source: "stripe"}).via === "web", "paying on the web");
  ok(g({...A, trial: false}, [{source: "apple", test: 1}]).group === "pro", "a test purchase is Pro for free, not paying");
  ok(["founding", "comp", "referral"].every(k => g({tier: k}, [], true).group === "pro"), "Founding, given and referral never count as paying");
  ok(g({tier: "free"}).group === "free" && !g({tier: "free"}).was && g({tier: "free"}, [], true).was === "paid" && g({tier: "free"}, [{test: 0, source: "apple", trial_ends: "2027-01-08T00:00:00Z"}]).was === "trial", "Free, used to pay, and a trial that ended");
  const N = m => noteContent({name: "Sam Okafor", subject: "x", message: m, unsub: "https://x.test/u", addr: "1 Road"});
  ok(/^Hey Sam,\n\nHow is it going\?\n\nThe Mileset Team/.test(N("How is it going?").text), "it says hello and is signed The Mileset Team");
  ok(!/Hey Sam/.test(N("Hi there,\n\nHow is it going?").text) && N("Hello.\n\nThanks,\nThe Mileset Team").text.match(/The Mileset Team/g).length === 1, "his own hello and signature aren't doubled");
  ok(!/<script>/.test(N("<script>alert(1)</script>").html), "what he types can't become code"); }

const PORT = 8811, API = "http://127.0.0.1:" + PORT, dir = mkdtempSync(join(tmpdir(), "hw-")), qdir = mkdtempSync(join(tmpdir(), "hwq-")); let qn = 0;
const wr = (...a) => execFileSync("npx", ["wrangler", ...a], {encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], env: {...process.env, CI: "1"}, maxBuffer: 64 * 1024 * 1024});
const sql = q => { const f = join(qdir, "q" + (++qn) + ".sql"); writeFileSync(f, q); const o = JSON.parse(wr("d1", "execute", "hybrid", "--local", "--persist-to", dir, "--json", "--file", f)); return (o[o.length - 1] || {}).results || []; };
// the stand-in email service
const box = []; let mode = 200, stopOn = true; const STOP = [{id: "s1", email: "casey.lin@people.test", origin: "bounce"}];
const mail = http.createServer((q, r) => { let b = ""; q.on("data", d => b += d).on("end", () => { const u = new URL(q.url, "http://x"), out = (c, j) => { r.writeHead(c, {"Content-Type": "application/json"}); r.end(JSON.stringify(j)); };
  if (u.pathname.startsWith("/suppressions")){ if (!stopOn) return out(403, {}); const one = decodeURIComponent(u.pathname.slice(14)); if (one){ const s = STOP.find(x => x.email === one); return s ? out(200, s) : out(404, {}); } return out(200, {has_more: false, data: STOP}); }
  if (q.method === "POST" && u.pathname.startsWith("/emails")){ if (mode !== 200) return out(mode, {message: "no"}); const L = JSON.parse(b), A = Array.isArray(L) ? L : [L]; box.push(...A.filter(x => /@(people|hq)\.test$/.test(x.to[0])));   // not the copy kept in our own inbox
    return out(200, {data: A.map((x, i) => ({id: "m" + i}))}); }
  out(404, {}); }); });
await new Promise(k => mail.listen(0, "127.0.0.1", k));
wr("d1", "migrations", "apply", "hybrid", "--local", "--persist-to", dir);
const DAY0 = new Date().toISOString().slice(0, 10) + "T16:00:00.000Z", NOW = new Date(Date.parse(DAY0) + (new Date(DAY0).getUTCDay() === 5 ? 864e5 : 0)).toISOString();   // the server's day: today, never a Friday (the Friday email would be in the way)
const dev = spawn("npx", ["wrangler", "dev", "--port", String(PORT), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir, ...["OUTBOX_URL:http://127.0.0.1:1/none", "RESEND_API_KEY:test", "RESEND_URL:http://127.0.0.1:" + mail.address().port + "/emails", "MAIL_NOW:" + NOW].flatMap(v => ["--var", v])], {stdio: process.env.HW_DEBUG ? "inherit" : "ignore", detached: true});
const root = fileURLToPath(new URL("../", import.meta.url)), TYPES = {html: "text/html", js: "text/javascript", css: "text/css", json: "application/json", woff2: "font/woff2"};
const srv = http.createServer((q, r) => { const f = join(root, new URL(q.url, "http://x").pathname.replace(/\/$/, "/index.html")); if (!f.startsWith(root) || !existsSync(f) || statSync(f).isDirectory()){ r.writeHead(404); return r.end(); }
  r.writeHead(200, {"Content-Type": TYPES[f.split(".").pop()] || "application/octet-stream"}); r.end(readFileSync(f)); });
await new Promise(k => srv.listen(0, "127.0.0.1", k)); const HQURL = "http://127.0.0.1:" + srv.address().port + "/hq/", KEY = crypto.randomBytes(32).toString("base64url");
const SHOTS = process.env.SHOTS; if (SHOTS) mkdirSync(SHOTS, {recursive: true});
let browser;
try {
  for (let i = 0; i < 60; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await sleep(1000); }
  const PW = "Members-page-123!", J = {"Content-Type": "application/json", Origin: "http://localhost:8000"}, up = async (email, name) => (await (await fetch(API + "/api/signup", {method: "POST", headers: J, body: JSON.stringify({email, password: PW, name, agree: true})})).json()).token;
  const own = await up("owner@hq.test", "Owner"), plain = await up("plain@hq.test", "Riley Stone"); await fetch(API + "/api/me", {headers: {Authorization: "Bearer " + own}}); await sleep(600); box.length = 0;
  const NOWMS = Date.now(), at = d => new Date(NOWMS + d * 864e5).toISOString(), q = v => v == null ? "NULL" : "'" + String(v).replace(/'/g, "''") + "'", id = i => "aa" + String(i).padStart(2, "0") + "f".repeat(28);
  // [name, plan columns, subscription row]
  const P = [["Sam Okafor", {plan: "paid", source: "apple", expires_at: at(5), trial: 1}, {source: "apple", trial_ends: at(5)}], ["Jordan Vale", {plan: "paid", source: "stripe", expires_at: at(3), trial: 1}, {source: "stripe", trial_ends: at(3)}],
    ["Priya Nair", {plan: "paid", source: "apple", expires_at: at(6), trial: 1}, {source: "apple", trial_ends: at(6), cancelled_at: at(-1)}], ["Casey Lin", {plan: "paid", source: "apple", expires_at: at(7), trial: 1}, {source: "apple", trial_ends: at(7)}],
    ["Tess Moran", {plan: "paid", source: "apple", expires_at: at(25)}, {source: "apple"}], ["Leo Brandt", {plan: "paid", source: "stripe", expires_at: at(12)}, {source: "stripe", failed_at: at(-1)}],
    ["Noor Haddad", {}, {source: "apple", trial_ends: at(-2)}], ["Drew Castell", {}, null], ["Ana Ruiz", {plan: "comp", source: "comp"}, null], ["Marcus Bell", {no_mail: 1}, null],
    ...[["Eli Park", 9], ["Maya Torres", 10]].map(([w, d]) => [w, {plan: "paid", source: "apple", expires_at: at(d), trial: 1}, {source: "apple", trial_ends: at(d)}])];
  let S = `UPDATE users SET created = '2026-11-01T00:00:00.000Z' WHERE email = 'owner@hq.test'; UPDATE users SET created = '2026-11-19T00:00:00.000Z' WHERE email = 'plain@hq.test';
    WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 99) INSERT INTO users (id, email, name, pass_hash, salt, created, src) SELECT 'bb' || printf('%030d', i), 'early' || i || '@people.test', 'Early Member ' || i, 'x', 'x', '2026-11-20T00:00:00.000Z', 'direct' FROM n;`;
  P.forEach(([name, x, s], i) => { const c = {id: id(i), email: name.toLowerCase().replace(" ", ".") + "@people.test", name, pass_hash: "x", salt: "x", created: new Date(Date.parse("2027-01-01T06:00:00Z") + i * 36e5).toISOString(), src: "ig_bio", last_seen: at(-.2 * i), ...x};
    S += `INSERT INTO users (${Object.keys(c)}) VALUES (${Object.values(c).map(q)});`;
    if (s) S += `INSERT INTO subscription_status (user_id, source, test, trial_ends, cancelled_at, failed_at, updated) VALUES ('${id(i)}', '${s.source}', 0, ${q(s.trial_ends)}, ${q(s.cancelled_at)}, ${q(s.failed_at)}, '${at(-1)}');`; });
  sql(S + `INSERT INTO lifecycle_mail (user_id, kind, sent_at, ok, via) VALUES ('${id(1)}', 'first_workout', '${new Date(Date.parse(NOW) - 36e5).toISOString()}', 1, 'mail');`);
  const call = async (path, b, tok = own, m = "POST") => { const r = await fetch(API + "/api/admin/write" + path, {method: m, headers: {...J, Authorization: "Bearer " + tok}, body: b ? JSON.stringify(b) : undefined}); return {s: r.status, ...(await r.json().catch(() => ({})))}; };
  const D = {subject: "Hi", message: "How is training going?"}, key = () => crypto.randomBytes(8).toString("hex");

  // ---------- the server's own locks ----------
  ok([(await call("/preview", {ids: [id(0)], ...D}, plain)).s, (await call("/send", {ids: [id(0)], ...D, key: key(), n: 1}, plain)).s, (await call("?id=" + id(0), null, plain, "GET")).s].every(s => s === 403) && (await call("/send", {ids: [id(0)], ...D, key: key(), n: 1}, "nope")).s === 401 && !box.length, "only the owner's own sign-in can preview, send or read");
  ok((await call("/send", {ids: [id(0)], ...D, key: key(), n: 2})).again && !box.length, "a different number than he was shown sends nothing");
  ok(!(await call("/preview", {ids: [id(9)], ...D})).n && !(await call("/preview", {ids: [id(3)], ...D})).n && (await call("/send", {ids: [id(9)], ...D, key: key(), n: 1})).again && !box.length, "unsubscribed and bounced people can't be written to");
  stopOn = false; { const r = await call("/preview", {ids: [id(0)], ...D}); ok(r.n === 1 && /couldn't check/.test(r.warn.join()), "if the bounce list can't be read, it says so"); } stopOn = true;
  mode = 422; { const k = key(), r = await call("/send", {ids: [id(7)], ...D, key: k, n: 1}); ok(r.failed === 1 && !sql(`SELECT 1 FROM lifecycle_mail WHERE kind = 'h:${k}'`).length, "a refused email isn't recorded as one"); }
  mode = 500; { const r = await call("/send", {ids: [id(7)], ...D, key: key(), n: 1}); ok(r.unsure === 1 && (await call("?id=" + id(7), null, own, "GET")).emails[0].state === "unsure", "no clear answer is kept as unsure"); } mode = 200; box.length = 0;

  // ---------- the page ----------
  browser = await chromium.launch();
  const mk = async opt => { const ctx = await browser.newContext({timezoneId: "America/New_York", ...opt}), page = await ctx.newPage(), bad = []; page.setDefaultTimeout(9000); page.on("pageerror", e => bad.push(String(e)));
    await ctx.route(/^https:\/\//, async r => { const q = r.request(), u = new URL(q.url()), H = {"access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*"}; if (/\.(png|jpg)$/.test(u.pathname)){ const f = join(root, u.pathname); if (existsSync(f)) return r.fulfill({status: 200, headers: H, contentType: "image/png", body: readFileSync(f)}); }
      if (!/workers\.dev$/.test(u.hostname) || /\/api\/hq/.test(u.pathname)) return r.fulfill({status: 404, headers: H, body: ""});
      if (q.method() === "OPTIONS") return r.fulfill({status: 204, headers: H});
      const a = await fetch(API + u.pathname + u.search, {method: q.method(), headers: {...J, ...(q.headers().authorization ? {Authorization: q.headers().authorization} : {})}, body: q.postData() || undefined}); return r.fulfill({status: a.status, contentType: "application/json", headers: H, body: await a.text()}); });
    await ctx.addInitScript(t => window === top && localStorage.setItem("hp-token", t), own); return {ctx, page, bad}; };
  const PHONE = {viewport: {width: 390, height: 844}, deviceScaleFactor: 2, isMobile: true, hasTouch: true}, DESK = {viewport: {width: 1440, height: 900}, deviceScaleFactor: 2};
  for (const [n, opt] of [["phone", PHONE], ["desktop", DESK]]){
    const {ctx, page, bad} = await mk(opt), shot = async k => { if (SHOTS){ await sleep(150); await page.screenshot({path: join(SHOTS, n + "-" + k + ".png")}); } };
    const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1 && ![...document.querySelectorAll("#people *, #mb-sheet *, #wr-sheet *")].some(e => { const r = e.getBoundingClientRect(); return r.width && !e.closest(".mb-f") && (r.right > innerWidth + 1 || [...e.childNodes].some(c => c.nodeType === 3 && c.textContent.trim()) && parseFloat(getComputedStyle(e).fontSize) < 12); }));
    await page.goto(HQURL + "#k=" + KEY); await page.click('#tabs [data-tab="members"]'); await page.evaluate(() => HQ.v2.goTo("#people")); await page.waitForSelector(".mb-l li");
    const chip = k => page.innerText(`[data-mb-p="${k}"]`), want = {trial: 6, paying: 2, pro: 101, free: 3}; let all = true; for (const k in want) if (!(await chip(k)).endsWith(" " + want[k])) { all = false; console.log(k, await chip(k)); }
    ok(all, n + ": four groups, counted"); await shot("1-members"); ok(await fits(), n + ": the list fits");
    await page.click('[data-mb-p="paying"]'); await sleep(150); ok((await page.innerText(".mb-l")).match(/Tess Moran|Leo Brandt/g).length === 2 && /Card failed/.test(await page.innerText(".mb-l")), n + ": Paying shows only people who pay, and a failed card");
    await page.click('[data-mb-p="trial"]'); await sleep(150); const names = await page.$$eval(".mb-l .mb-n b", L => L.map(e => e.textContent)); ok(names.join() === "Jordan Vale,Sam Okafor,Priya Nair,Casey Lin,Eli Park,Maya Torres", n + ": trials, the one ending first on top: " + names); await shot("2-trials"); ok(await fits(), n + ": trials fit");

    // one member
    const who = n === "phone" ? 0 : 4, full = P[who][0], first = full.split(" ")[0]; if (who) await page.click('[data-mb-p="paying"]');
    await page.click(`[data-mb-open="${id(who)}"]`); await page.waitForSelector("#mb-sheet .mb-em, #mb-sheet h3:has-text('Emails') + p:has-text('None')"); await shot("3-member"); ok(await fits(), n + ": the member's page fits");
    await page.click("#mb-sheet [data-mb-write]"); await page.click('[data-wr="see"]'); ok(/Add a subject/.test(await page.innerText("#wr-sheet")), n + ": an empty email is stopped");
    await page.fill("#wr-s", "How is your first week going?"); await page.fill("#wr-m", "I saw you finished two workouts."); ok(await page.isVisible("#wr-i"), n + ": a nudge to write \"we\"");
    await page.fill("#wr-m", "We saw you finished your first two workouts this week. Nice work.\n\nIs the plan hitting the right days for you? Reply here and we'll help you change it."); ok(!(await page.isVisible("#wr-i")) && await fits(), n + ": no nudge, and it fits"); await shot("4-write");
    const had = box.length; await page.click('[data-wr="see"]'); await page.waitForSelector("#wr-sheet iframe"); const fr = page.frameLocator("#wr-sheet iframe"); await fr.locator("body").waitFor(); const seen = await fr.locator("body").innerText();
    ok(seen.includes("Hey " + first + ",") && /The Mileset Team/.test(seen) && box.length === had, n + ": the whole email shows before anything is sent"); ok(await fits(), n + ": the preview fits"); await shot("5-see-it");
    await page.click('[data-wr="send"]'); await page.waitForSelector("text=Sent to " + full); const m = box[box.length - 1];
    ok(box.length === had + 1 && m.to[0] === full.toLowerCase().replace(" ", ".") + "@people.test" && /hello@milesetapp\.com|hello@/.test(m.from) && m.headers["List-Unsubscribe"], n + ": one email, to that member only, from " + m.from); await shot("6-sent");
    await page.click('#wr-sheet .wr-b [data-wr="close"]'); await page.waitForSelector("#mb-sheet .mb-em li"); ok(/How is your first week going/.test(await page.innerText("#mb-sheet .mb-em")), n + ": it shows on their page"); await page.click("#mb-sheet .mb-em summary"); await page.locator("#mb-sheet .mb-em").scrollIntoViewIfNeeded(); await shot("7-their-emails"); ok(await fits(), n + ": and fits");
    await page.click("#mb-sheet [data-mb-write]"); await page.fill("#wr-s", "One more thing"); await page.fill("#wr-m", "We forgot to say well done."); await page.click('[data-wr="see"]'); await page.waitForSelector("#wr-sheet iframe"); ok(/already got an email from us today/.test(await page.innerText("#wr-sheet")) && /Send anyway/.test(await page.innerText("#wr-sheet")), n + ": a second email the same day warns first"); await shot("8-second-today");
    await page.keyboard.press("Escape"); ok(await page.isHidden("#wr-sheet") && await page.isVisible("#mb-sheet"), n + ": Escape closes only the email"); await page.keyboard.press("Escape");

    // a group
    sql("DELETE FROM lifecycle_mail WHERE kind LIKE 'h:%'; DELETE FROM hq_mail;");
    await page.click('[data-mb-p="trial"]'); await page.click("[data-mb-group]"); await page.fill("#wr-s", "A tip for your trial"); await page.fill("#wr-m", "Log one meal today and your food targets start to follow your training."); await page.click('[data-wr="see"]'); await page.waitForSelector("#wr-sheet iframe");
    const g = 4, t = await page.innerText("#wr-sheet"), b0 = box.length;
    ok(t.includes("Send to " + g + " people") && /bounced/.test(t) && /already has an email today/.test(t), n + ": the group shows how many get it and who is left out, with why"); await shot("9-group");
    await page.click('[data-wr="sure"]'); ok(box.length === b0 && /can't be taken back/.test(await page.innerText("#wr-sheet")), n + ": it asks once more with the number"); await shot("10-group-sure"); ok(await fits(), n + ": and fits");
    await page.click('[data-wr="send"]'); await page.waitForSelector("text=Sent to " + g); ok(box.length === b0 + g && !box.slice(b0).some(x => /casey|jordan/.test(x.to[0])) && box.slice(b0).every(x => x.to.length === 1), n + ": each person gets their own, nobody left out is written to");
    await page.click('#wr-sheet .wr-b [data-wr="close"]'); ok(!(await page.evaluate(() => JSON.stringify(localStorage) + JSON.stringify(sessionStorage))).includes("people.test"), n + ": no address is kept on the device"); ok(!bad.length, n + ": no page errors " + bad.join(" | ")); await ctx.close(); }

  { const k = key(), n0 = box.length, ids = [id(8), id(6)], a = await call("/send", {ids, ...D, key: k, n: 2}), b = await call("/send", {ids, ...D, key: k, n: 2}); ok(a.sent === 2 && b.s === 409 && box.length === n0 + 2, "the same group email can't go out twice"); }
  { const t = await (await fetch(API + "/api/login", {method: "POST", headers: J, body: JSON.stringify({email: "plain@hq.test", password: PW})})).json(), r = sql("SELECT id FROM users WHERE email = 'plain@hq.test'")[0].id, k = key(); await call("/send", {ids: [r], ...D, key: k, n: 1});
    await fetch(API + "/api/account", {method: "DELETE", headers: {...J, Authorization: "Bearer " + t.token}, body: JSON.stringify({password: PW})}); const left = sql(`SELECT 1 FROM hq_mail WHERE id = '${k}'`).length, gone = !sql("SELECT 1 FROM users WHERE email = 'plain@hq.test'").length; ok(!gone || !left, "deleting an account removes what was written only to them" + (gone ? "" : " (NOT CHECKED)")); if (!gone) failed++; }
} catch(e){ failed++; if (browser) for (const c of browser.contexts()) for (const p of c.pages()) console.log((await p.innerText('#wr-sheet').catch(() => '')).slice(0, 600)); console.log("::error::" + (e.stack || e)); }
finally { if (browser) await browser.close().catch(() => {}); srv.close(); mail.close(); try { process.kill(-dev.pid, "SIGKILL"); } catch(e){} for (const d of [dir, qdir]) rmSync(d, {recursive: true, force: true}); }
console.log(failed ? failed + " failed" : "all good"); process.exit(failed ? 1 : 0);
