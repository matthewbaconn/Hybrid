// Approve one change from a chat link (hq/ok/ + /api/hq/ok, Dec 1, 2026). Runs its own local API on a throwaway database
// with a TEST Vesper key pair, and plays Vesper's side in this file. Nothing here touches live data.
//   cd api && node ../tests/hq_ok.mjs
// API checks: only a link Vesper signed is stored (forged, altered, expired, replayed and over-30-minute links refused);
// the table never holds the link's secret; the first Face ID answer wins and only the real link can send one; a link
// that ran out takes no answer; only Vesper can post the result, once.
// Page checks (phone size, Chromium's virtual passkey standing in for Face ID): the page shows the one change and its
// plain description; Face ID is asked inside the tap; the passkey signs exactly that change, Vesper's command id and
// time and "oklink" (checked here the way vesper/passkey.py checks it), so the same answer can't approve in HQ; a link
// signed by any other key, or one that ran out, offers no Face ID; Vesper's result shows on the page.
import {spawn, execFileSync} from "node:child_process";
import {mkdtempSync, rmSync, readFileSync, existsSync, statSync, mkdirSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import crypto from "node:crypto";
import http from "node:http";

const PORT = 8803, API = "http://127.0.0.1:" + PORT, SHOTS = process.env.SHOTS || "";
if (SHOTS) mkdirSync(SHOTS, {recursive: true});
let failed = 0;
const ok = (cond, msg) => { console.log((cond ? "ok " : "::error::") + msg); if (!cond) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const here = p => fileURLToPath(new URL(p, import.meta.url));
const kp = crypto.generateKeyPairSync("ed25519"), other = crypto.generateKeyPairSync("ed25519");
const pubOf = k => k.publicKey.export({format: "der", type: "spki"}).subarray(-32).toString("base64");
const PUB = pubOf(kp);
const sha = x => crypto.createHash("sha256").update(x).digest(), shx = x => sha(x).toString("hex");
const dir = mkdtempSync(join(tmpdir(), "hqok-"));
const sql = q => JSON.parse(execFileSync("npx", ["wrangler", "d1", "execute", "hybrid", "--local", "--persist-to", dir, "--json", "--command", q], {encoding: "utf8", stdio: ["ignore", "pipe", "ignore"]}))[0].results;
execFileSync("npx", ["wrangler", "d1", "migrations", "apply", "hybrid", "--local", "--persist-to", dir], {stdio: "ignore", env: {...process.env, CI: "1"}});
const dev = spawn("npx", ["wrangler", "dev", "--port", String(PORT), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir,
  "--var", "OUTBOX_URL:http://127.0.0.1:1/none", "--var", "VESPER_ADMIN_PUB:" + PUB], {stdio: process.env.HQOK_DEBUG ? "inherit" : "ignore", detached: true});
let srv = null;
const stop = () => { try { process.kill(-dev.pid); } catch(e){} try { srv && srv.close(); } catch(e){} rmSync(dir, {recursive: true, force: true}); };
const H = {"Content-Type": "application/json", Origin: "http://localhost:8000"};
const call = async (m, p, b) => { for (let i = 0; ; i++){ try { const r = await fetch(API + p, {method: m, headers: H, ...(b ? {body: JSON.stringify(b)} : {})}); let j = {}; try { j = await r.json(); } catch(e){} return {s: r.status, j}; } catch(e){ if (i >= 3) throw e; await sleep(800); } } };
const now = () => Math.floor(Date.now() / 1000);

// Vesper's side: make a link (what vesper/hqok.py does), sign it, read the answer, post the result
function makeLink(o = {}){
  const t = crypto.randomBytes(32).toString("hex"), h = shx(t), exp = o.exp ?? now() + 1800, ts = o.ts ?? now(), nonce = crypto.randomBytes(12).toString("hex");
  const rec = JSON.stringify({v: 1, h, id: "golive:300", kind: "golive", n: 300, title: "TEST New welcome screen",
    what: "TEST The welcome screen gets a bigger Start button.", see: "TEST New members see the bigger button.", undo: "TEST Undo in HQ puts the old screen back in a minute.",
    url: "https://github.com/matthewbaconn/Hybrid/pull/300", line: "golive:300|" + "a".repeat(40), cid: crypto.randomUUID(), ts: Date.now(), op: "oklink",
    keys: o.keys || [], exp, pics: [], ...(o.rec || {})});
  const sig = crypto.sign(null, Buffer.from(`mileset-admin-v1|okrec|${h}|${exp}|${ts}|${nonce}|${shx(rec)}`), o.key || kp.privateKey).toString("base64");
  return {t, h, body: {h, rec, exp: String(exp), ts: String(ts), nonce, sig}, rec: JSON.parse(rec)}; }
const result = (h, res, key = kp.privateKey, ts = now()) => { const nonce = crypto.randomBytes(12).toString("hex"), doc = JSON.stringify(res);
  return {h, res: doc, ts: String(ts), nonce, sig: crypto.sign(null, Buffer.from(`mileset-admin-v1|okres|${h}|${ts}|${nonce}|${shx(doc)}`), key).toString("base64")}; };
const challenge = (cid, ts, op, lines) => sha(["mileset-hq-approve-v1", String(cid), String(Math.trunc(ts)), String(op), ...lines].join("\n"));
const fakeAns = {id: "AAAAAAAAAAAAAAAAAAAA", cdj: "AAAAAAAAAAAA", ad: "AAAAAAAAAAAA", sig: "AAAAAAAAAAAA"};

try {
  for (let i = 0; i < 40; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await sleep(1500); }

  // 1. only Vesper can open a link
  const A = makeLink();
  ok((await call("POST", "/api/hq/ok", makeLink({key: other.privateKey}).body)).s === 401, "a link signed by another key is refused");
  ok((await call("POST", "/api/hq/ok", {...A.body, rec: A.body.rec.replace("bigger", "smaller")})).s === 401, "a link whose description was changed after signing is refused");
  ok((await call("POST", "/api/hq/ok", makeLink({ts: now() - 900}).body)).s === 401, "a signature older than 5 minutes is refused");
  ok((await call("POST", "/api/hq/ok", makeLink({exp: now() + 7200}).body)).s === 400, "a link may last 30 minutes at most");
  ok((await call("POST", "/api/hq/ok", makeLink({exp: now() - 5}).body)).s === 400, "a link that already ran out is refused");
  ok((await call("POST", "/api/hq/ok", {...A.body, h: "x"})).s === 400, "a malformed link name is refused");
  ok((await call("POST", "/api/hq/ok", A.body)).s === 200, "a link Vesper signed is stored");
  ok((await call("POST", "/api/hq/ok", A.body)).s === 409, "the same signature can't be used twice");
  const rows = sql("SELECT * FROM hq_ok");
  ok(rows.length === 1 && !JSON.stringify(rows).includes(A.t), "the table holds the link's hash only, never its secret part");

  // 2. reading and answering
  const g = await call("GET", "/api/hq/ok/" + A.h);
  ok(g.s === 200 && g.j.rec === A.body.rec && g.j.signed.sig === A.body.sig && g.j.open === true && g.j.ans === null, "the page gets the signed record, open, no answer yet");
  ok((await call("GET", "/api/hq/ok/" + "0".repeat(64))).s === 404, "a made-up link gets nothing");
  ok((await call("POST", "/api/hq/ok/answer", {t: "1".repeat(64), ans: fakeAns})).s === 404, "only the real link can send an answer (its hash names the row)");
  ok((await call("POST", "/api/hq/ok/answer", {t: A.h, ans: fakeAns})).s === 404, "knowing the stored hash isn't enough to answer");
  ok((await call("POST", "/api/hq/ok/answer", {t: A.t, ans: {...fakeAns, sig: "<script>"}})).s === 400, "a malformed answer is refused");
  ok((await call("POST", "/api/hq/ok/answer", {t: A.t, ans: fakeAns})).s === 200, "the link's first Face ID answer is kept");
  ok((await call("POST", "/api/hq/ok/answer", {t: A.t, ans: {...fakeAns, sig: "BBBBBBBBBBBB"}})).s === 409, "a second answer is refused (the first one wins)");
  const g2 = await call("GET", "/api/hq/ok/" + A.h);
  ok(g2.j.ans && g2.j.ans.sig === fakeAns.sig && g2.j.open === false, "Vesper reads the first answer; the link is no longer open");

  // 3. the result
  ok((await call("POST", "/api/hq/ok/result", result(A.h, {ok: true, said: "x"}, other.privateKey))).s === 401, "a result signed by another key is refused");
  ok((await call("POST", "/api/hq/ok/result", result(A.h, {ok: true, said: "TEST live"}))).s === 200, "Vesper's signed result is stored");
  ok((await call("POST", "/api/hq/ok/result", result(A.h, {ok: false, said: "x"}))).s === 409, "the result can't be changed afterwards");
  ok((await call("GET", "/api/hq/ok/" + A.h)).j.res === JSON.stringify({ok: true, said: "TEST live"}), "the page reads the result");

  // 4. a link that ran out takes no answer
  const B = makeLink({exp: now() + 2});
  ok((await call("POST", "/api/hq/ok", B.body)).s === 200, "a short test link is stored");
  await sleep(3500);
  const late = await call("POST", "/api/hq/ok/answer", {t: B.t, ans: fakeAns});
  ok(late.s === 409 && /ran out/.test(late.j.error || ""), "an answer after the link ran out is refused, in plain words");
  ok((await call("GET", "/api/hq/ok/" + B.h)).j.open === false, "a link that ran out shows as not open");

  // 5. the page, in a phone-sized browser, with a virtual passkey for Face ID
  let chromium = null; try { ({chromium} = await import("playwright")); } catch(e){}
  let browser = null; try { browser = chromium && await chromium.launch(); } catch(e){ browser = null; }
  if (!browser){ ok(!process.env.CI, "the page test needs Chromium (skipped outside CI only)"); }
  else {
    const TYPES = {html: "text/html", js: "text/javascript", png: "image/png"};
    srv = http.createServer((q, r) => { const f = here("../") + decodeURIComponent(new URL(q.url, "http://x").pathname).replace(/^\/+/, "").replace(/\/$/, "/index.html");
      if (f.includes("..") || !existsSync(f) || statSync(f).isDirectory()){ r.writeHead(404); return r.end(); }
      let b = readFileSync(f); if (f.endsWith("hq/ok/index.html")) b = Buffer.from(b.toString().replace(/(<meta name="vesper-pub" content=")[^"]*/, "$1" + PUB));   // the TEST key
      r.writeHead(200, {"Content-Type": TYPES[f.split(".").pop()] || "application/octet-stream"}); r.end(b); });
    const base = await new Promise(k => srv.listen(0, "127.0.0.1", () => k(`http://localhost:${srv.address().port}`)));   // WebAuthn needs a name, not 127.0.0.1
    const ctx = await browser.newContext({viewport: {width: 390, height: 844}, deviceScaleFactor: 2});
    await ctx.addInitScript(() => { window.__faceInTap = []; addEventListener("click", () => { window.__tap = true; }, true); addEventListener("click", () => { window.__tap = false; });
      const C = navigator.credentials, get = C && C.get.bind(C); if (get) C.get = o => { window.__faceInTap.push(!!window.__tap); return get(o); }; });
    await ctx.route(/^https:\/\/hybrid-api\.hybridapp\.workers\.dev\//, async route => { const q = route.request(), u = new URL(q.url());
      if (q.method() === "OPTIONS") return route.fulfill({status: 204, headers: {"access-control-allow-origin": "*", "access-control-allow-headers": "content-type", "access-control-allow-methods": "GET, POST"}});
      const r = await fetch(API + u.pathname + u.search, {method: q.method(), headers: {"Content-Type": "application/json", Origin: "http://localhost:8000"}, body: q.method() === "POST" ? q.postData() : undefined});
      return route.fulfill({status: r.status, contentType: "application/json", headers: {"access-control-allow-origin": "*"}, body: await r.text()}); });
    const page = await ctx.newPage(), errs = [];
    page.on("pageerror", e => errs.push(String(e)));
    const cdp = await ctx.newCDPSession(page); await cdp.send("WebAuthn.enable");
    await cdp.send("WebAuthn.addVirtualAuthenticator", {options: {protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true}});
    const shot = n => SHOTS ? page.screenshot({path: `${SHOTS}/approve-link-${n}.png`, fullPage: true}) : null;
    const txt = s => page.innerText(s).catch(() => "");
    const open = async u => { await page.goto("about:blank"); await page.goto(base + u); };   // a fresh load each time (a link differs only after #)
    // his HQ passkey, made on this "phone" the way HQ makes it (what Vesper holds: id + public key)
    await page.goto(base + "/hq/ok/");
    const cred = await page.evaluate(async () => { const c = await navigator.credentials.create({publicKey: {challenge: new Uint8Array(32), rp: {id: "localhost", name: "Mileset HQ"},
      user: {id: new Uint8Array(16), name: "hq", displayName: "Mileset HQ approvals"}, pubKeyCredParams: [{type: "public-key", alg: -7}],
      authenticatorSelection: {residentKey: "required", userVerification: "required"}}});
      const u = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
      return {id: c.id, spki: u(c.response.getPublicKey())}; });
    let count = 0;
    const verify = (pk, want, origin) => {   // vesper/passkey.py verify(), ported
      const cdjRaw = Buffer.from(pk.cdj, "base64url"), cdj = JSON.parse(cdjRaw), ad = Buffer.from(pk.ad, "base64url");
      if (cdj.type !== "webauthn.get") return "not a Face ID check";
      if (Buffer.compare(Buffer.from(cdj.challenge, "base64url"), want)) return "the Face ID check was for something else";
      if (cdj.origin !== origin || cdj.crossOrigin === true) return "wrong site";
      if (Buffer.compare(ad.subarray(0, 32), sha("localhost"))) return "wrong site";
      if (!(ad[32] & 1) || !(ad[32] & 4)) return "no user verification";
      if (pk.id !== cred.id) return "unknown passkey";
      const c = ad.readUInt32BE(33); if ((c || count) && c <= count) return "counter went backwards";
      const key = crypto.createPublicKey({key: Buffer.from(cred.spki, "base64url"), format: "der", type: "spki"});
      if (!crypto.verify("sha256", Buffer.concat([ad, sha(cdjRaw)]), key, Buffer.from(pk.sig, "base64url"))) return "bad signature";
      count = c; return ""; };

    // 5a. a link signed by another key: no Face ID offered
    const F = makeLink({key: other.privateKey}); sql(`INSERT INTO hq_ok (h, rec, sig, created, expires) VALUES ('${F.h}', '${F.body.rec.replace(/'/g, "''")}', '${JSON.stringify({ts: F.body.ts, nonce: F.body.nonce, exp: F.body.exp, sig: F.body.sig})}', '${new Date().toISOString()}', '${new Date(Date.now() + 9e5).toISOString()}');`);
    await open("/hq/ok/#t=" + F.t); await page.waitForSelector("#msg:not([hidden])", {timeout: 9000}).catch(() => {});
    const m5a = await txt("#msg"); ok(/wasn't made by Vesper/.test(m5a) && !(await page.isVisible("#go")), "a link signed by any other key is refused on the page, no Face ID button" + (/wasn't made by Vesper/.test(m5a) ? "" : " (page said: " + m5a + ")"));

    // 5b. the real thing
    const L = makeLink({keys: [cred.id]});
    ok((await call("POST", "/api/hq/ok", L.body)).s === 200, "page test link stored");
    await open("/hq/ok/#t=" + L.t); await page.waitForSelector("#go", {state: "visible", timeout: 9000}).catch(() => {});
    ok((await txt("#title")).includes("TEST New welcome screen") && (await txt("#what")).includes("bigger Start button") && (await txt("#undo")).includes("Undo in HQ"), "the page shows the one change, what changes and how to undo it");
    ok(/Works once/.test(await txt("#left")), "the page says the link works once and for how long");
    await shot("1-ready");
    await page.click("#go");
    await page.waitForFunction(() => /Vesper is checking/.test(document.getElementById("msg").innerText), null, {timeout: 9000}).catch(() => {});
    ok((await page.evaluate(() => window.__faceInTap)).join() === "true", "Face ID is asked inside the tap");
    const ans = (await call("GET", "/api/hq/ok/" + L.h)).j.ans;
    ok(!!ans && verify(ans, challenge(L.rec.cid, L.rec.ts, "oklink", [L.rec.line]), base) === "", "the passkey signed exactly this change, Vesper's id and time, and oklink (checked as Vesper checks it)");
    count = 0;
    ok(!!ans && verify(ans, challenge(L.rec.cid, L.rec.ts, "approve", [L.rec.line]), base) !== "", "the same answer can't approve anything in HQ (different operation)");
    ok(!!ans && verify(ans, challenge(L.rec.cid, L.rec.ts, "oklink", ["golive:300|" + "b".repeat(40)]), base) !== "", "nor a different head of the same change");
    await shot("2-sent");
    ok((await call("POST", "/api/hq/ok/result", result(L.h, {ok: true, said: "TEST #300 is live. Undo in HQ if needed."}))).s === 200, "Vesper posts its result");
    await page.waitForFunction(() => /Done\./.test(document.getElementById("msg").innerText), null, {timeout: 12000}).catch(() => {});
    ok(/Done\. TEST #300 is live/.test(await txt("#msg")) && !(await page.isVisible("#go")), "the page shows Vesper's result and no button");
    await shot("3-done");
    await page.reload(); await page.waitForSelector("#msg:not([hidden])", {timeout: 9000}).catch(() => {});
    ok(/Done\./.test(await txt("#msg")) && !(await page.isVisible("#go")), "opening the link again shows the result, never a second Face ID");

    // 5c. a link that ran out
    const X = makeLink({keys: [cred.id], exp: now() + 2}); await call("POST", "/api/hq/ok", X.body); await sleep(3000);
    await open("/hq/ok/#t=" + X.t); await page.waitForSelector("#msg:not([hidden])", {timeout: 9000}).catch(() => {});
    ok(/ran out/.test(await txt("#msg")) && (await page.isDisabled("#go").catch(() => true)), "a link that ran out offers no Face ID");
    await open("/hq/ok/"); await page.waitForSelector("#msg:not([hidden])", {timeout: 9000}).catch(() => {});
    ok(/incomplete/.test(await txt("#msg")), "a link without its secret part says so");
    ok(!errs.length, "no page errors" + (errs.length ? ": " + errs.join(" | ") : ""));
    await browser.close(); }
} catch(e){ console.log("::error::" + (e && e.stack || e)); failed++; }
finally { stop(); }
console.log(failed ? `${failed} failed` : "Approve links OK: Vesper-signed only, one answer, signed result, Face ID inside the tap, bound to one change");
process.exit(failed ? 1 : 0);
