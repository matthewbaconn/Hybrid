// HQ Approvals with Face ID (hq/core.js sendSigned + enroll, hq/v2.js Approvals tab): node tests/hq_approvals.mjs
// Serves the repo on localhost, fakes Vesper's heartbeat, GitHub and the HQ mailbox, and plays Vesper's side of the
// approval rules (vesper/approvals.py + vesper/passkey.py) in this file, checking every passkey assertion exactly as
// Vesper does: the challenge (command id, time, operation, every item with its head), the origin, the site, user
// verification and the ES256 signature. Chromium's virtual authenticator stands in for Face ID.
// Checks: an older Vesper never gets the new read; setup sends no assertion and shows the same six digits Vesper's
// Telegram card will; Approve all leaves out money, posts and deletes; a change that moved after he looked is refused;
// Decline needs no Face ID; a key's value never stays on the device; the Ship Gate's Approve goes through Face ID
// once it is set up. Everything below is a TEST-ONLY fixture with a throwaway key; it is never published.
import { chromium } from "playwright";
import { fileURLToPath } from "node:url";
import http from "node:http";
import fs from "node:fs";
import crypto from "node:crypto";
const here = p => fileURLToPath(new URL(p, import.meta.url)), SHOTS = process.env.SHOTS || "";
if (SHOTS) fs.mkdirSync(SHOTS, {recursive: true});
const errs = [], ok = [], check = (c, what) => { (c ? ok : errs).push(what); if (!c) console.log("FAIL " + what); };
const KEYB = crypto.randomBytes(32), KEY = KEYB.toString("base64url"), BOX = crypto.createHash("sha256").update("mileset-hq-box-v1:" + KEY).digest("hex");
const seal = (obj, aad) => { const iv = crypto.randomBytes(12), c = crypto.createCipheriv("aes-256-gcm", KEYB, iv); c.setAAD(Buffer.from(aad));
  const ct = Buffer.concat([c.update(JSON.stringify(obj)), c.final(), c.getAuthTag()]); return {iv: iv.toString("base64url"), ct: ct.toString("base64url")}; };
const open = (env, aad) => { const b = Buffer.from(env.ct, "base64url"), d = crypto.createDecipheriv("aes-256-gcm", KEYB, Buffer.from(env.iv, "base64url")); d.setAAD(Buffer.from(aad)); d.setAuthTag(b.subarray(b.length - 16));
  return JSON.parse(Buffer.concat([d.update(b.subarray(0, b.length - 16)), d.final()]).toString()); };
const sha = x => crypto.createHash("sha256").update(x).digest();
const iso = m => new Date(Date.now() - m * 60000).toISOString().slice(0, 19) + "Z";

// ---- Vesper's side, as in vesper/approvals.py and vesper/passkey.py ----
const OWN = /\$\s*\d|\bspend|\bpay(ment)?\b|\bbuy\b|\bdelete|\bpost(s|ing)?\b|\bpublish/i;
const challenge = (cid, ts, op, lines) => sha(["mileset-hq-approve-v1", cid, String(Math.trunc(ts)), op, ...lines].join("\n"));
const codeOf = spki => { const v = sha(spki).readUInt32BE(0) % 1e6, s = String(v).padStart(6, "0"); return s.slice(0, 3) + " " + s.slice(3); };
const now = () => Date.now() / 1000;
function freshItems(){ const t = now() - 600;
  return {"install:367": {id: "install:367", kind: "install", n: 367, sha: "aaa367", title: "TEST Vesper upgrade: approvals", st: "waiting", at: t},
    "ship:190": {id: "ship:190", kind: "ship", n: 190, sha: "bbb190", title: "TEST HQ change that needs you", st: "waiting", at: t + 1},
    "card:ab12": {id: "card:ab12", kind: "card", what: "restart the Mac worker", details: "TEST details", sha: "ccc", title: "restart the Mac worker", st: "waiting", at: t + 2},
    "card:cd34": {id: "card:cd34", kind: "card", what: "spend $20 on a TEST ad", details: "", sha: "ddd", title: "spend $20 on a TEST ad", st: "waiting", at: t + 3},
    "ship:192": {id: "ship:192", kind: "ship", n: 192, sha: "eee192", title: "TEST gate change", st: "waiting", at: t + 4},
    "golive:300": {id: "golive:300", kind: "golive", n: 300, sha: "fff300", title: "TEST rest-day card", st: "waiting", at: t + 5,
      details: "TEST The Today screen shows a rest-day card. Members see it on rest days. To undo it, say undo 300.", shots: ["mobile", "desktop"]}}; }
const PVJPG = "data:image/jpeg;base64," + fs.readFileSync(here("label.jpg")).toString("base64");   // stands in for the gate's preview
const ownTap = it => it.kind === "card" && OWN.test((it.what || "") + "\n" + (it.details || ""));
const lineOf = it => it.id + "|" + (it.sha || "");

async function run(){
  // Dec 2: the phone is an iPhone (HQ says Face ID there); section 10 adds his Windows PC (Windows Hello)
  const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
  const WINDOWS = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36 Edg/141.0.0.0";
  const browser = await chromium.launch(), ctx = await browser.newContext({viewport: {width: 390, height: 844}, deviceScaleFactor: 2, userAgent: IPHONE});
  // Dec 1: an iPhone shows Face ID only when it is asked inside the tap. This records, for each Face ID ask, whether the
  // tap's own click handling was still running (true) or the ask came later, after something was awaited (false).
  await ctx.addInitScript(() => { window.__faceInTap = []; addEventListener("click", () => { window.__tap = true; }, true); addEventListener("click", () => { window.__tap = false; });
    const C = navigator.credentials, get = C && C.get.bind(C); if (get) C.get = o => { window.__faceInTap.push(!!window.__tap); return get(o); }; });
  const page = await ctx.newPage(), cmds = [], box = [], cErr = [];
  let apv = false, items = freshItems(), creds = [], pending = null, keysSaved = [], origin = "", noList = false, longSay = "", rpAs = "";
  const say = (c, st, extra) => box.push({id: box.length + 1, d: "out", cid: c.command_id + ":" + box.length, ...seal({command_id: c.command_id, status: st, ...extra}, "mileset-hq-ack-v1")});
  const listing = () => Object.values(items).map(it => ({...it, own_tap: ownTap(it), sign: lineOf(it), upd: it.upd || it.at})).sort((a, b) => a.at - b.at);
  function verify(pk, want){
    if (!pk || !pk.id) return "Face ID is needed for this";
    let cdjRaw, cdj; try { cdjRaw = Buffer.from(pk.cdj, "base64url"); cdj = JSON.parse(cdjRaw); } catch(e){ return "the Face ID answer didn't come through"; }
    if (cdj.type !== "webauthn.get") return "that wasn't a Face ID check";
    if (Buffer.compare(Buffer.from(cdj.challenge, "base64url"), want)) return "the Face ID check was for something else (the list changed)";
    if (cdj.origin !== origin) return "the Face ID check came from the wrong site";
    const ad = Buffer.from(pk.ad, "base64url");
    if (Buffer.compare(ad.subarray(0, 32), sha("localhost"))) return "wrong site";
    if (!(ad[32] & 1) || !(ad[32] & 4)) return "Face ID (or your device passcode) has to confirm it, not just a tap";
    const cr = creds.find(x => x.id === pk.id); if (!cr) return "that passkey isn't set up for HQ approvals";
    const count = ad.readUInt32BE(33); if ((count || cr.count) && count <= cr.count) return "counter went backwards";
    const key = crypto.createPublicKey({key: Buffer.from(cr.spki, "base64url"), format: "der", type: "spki"});
    if (!crypto.verify("sha256", Buffer.concat([ad, sha(cdjRaw)]), key, Buffer.from(pk.sig, "base64url"))) return "the Face ID signature didn't check out";
    cr.count = count; return ""; }
  const vesper = c => {
    if (c.t === "read" && c.q === "approvals" && noList) return;          // too big for the mailbox: no answer ever lands
    if (c.t === "read" && c.q === "approvals") return say(c, "completed", {result: {title: "Approvals", lines: [], items: listing(), faceid: creds.length > 0,
      passkeys: creds.map(x => ({id: x.id.slice(0, 16), name: x.name, added: x.added, rp: x.rp})), rp_ids: ["localhost"],
      inbox: [{id: "n2", at: Date.now() / 1000 - 60, text: "TEST budget stop <b>bold</b>", kind: "budget", urgent: true, unread: true, tg: false},
              {id: "n1", at: Date.now() / 1000 - 600, text: "TEST installed #360\nline two", kind: "upgrade", urgent: false, unread: false, tg: false}]}});
    if (c.t === "read" && c.q === "preview"){ const it = items[c.id];      // as vesper/golive.py preview(): waiting golive items only
      return say(c, "completed", {result: it && it.kind === "golive" && it.st === "waiting" && (it.shots || []).includes(c.v) ? {img: PVJPG, v: c.v} : {none: "no preview of that kind for this change"}}); }
    if (c.t === "read") return say(c, "completed", {result: {title: "Finance", lines: ["burn"]}});
    if (c.t === "decline"){ for (const i of c.ids || []) if (items[i] && items[i].st === "waiting") Object.assign(items[i], {st: "declined", upd: now(), via: "HQ"}); return say(c, "completed", {say: "Declined 1. Nothing ran."}); }
    if (c.t === "approve"){ const chosen = (c.ids || []).map(i => items[i]);
      if (!chosen.length || chosen.some(x => !x || x.st !== "waiting")) return say(c, "rejected", {say: "One of those is no longer on the list. Nothing ran."});
      if (chosen.length > 1 && chosen.some(ownTap)) return say(c, "rejected", {say: "Money, public posts and deletes need their own tap. Nothing ran."});
      const why = verify(c.pk, challenge(c.command_id, c.ts, "approve", chosen.map(lineOf)));
      if (why) return say(c, "rejected", {say: why[0].toUpperCase() + why.slice(1) + ". Nothing ran."});
      for (const x of chosen) Object.assign(x, {st: "approved", upd: now(), via: "HQ, Face ID"});
      return say(c, "completed", {say: "Approved " + chosen.length + "." + longSay}); }
    if (c.t === "passkey" && c.op === "enroll"){ const cr = c.cred || {};
      if (!creds.length){ pending = {...cr, count: 0}; return say(c, "awaiting_telegram_approval", {say: "One last Telegram step: tap Approve on the card that shows " + codeOf(Buffer.from(cr.spki, "base64url")) + ", or send Vesper faceid " + codeOf(Buffer.from(cr.spki, "base64url")) + " there.", code: codeOf(Buffer.from(cr.spki, "base64url"))}); }
      const why = verify(c.pk, challenge(c.command_id, c.ts, "enroll", [cr.id + "|" + sha(Buffer.from(cr.spki, "base64url")).toString("hex")]));
      if (why) return say(c, "rejected", {say: why});
      creds.push({...cr, count: 0, added: now()}); return say(c, "completed", {say: "Added. This device can approve now."}); }
    if (c.t === "passkey" && c.op === "remove"){ const why = verify(c.pk, challenge(c.command_id, c.ts, "remove", ["remove|" + String(c.pid).slice(0, 16)]));
      if (why) return say(c, "rejected", {say: why}); creds = creds.filter(x => !x.id.startsWith(c.pid)); return say(c, "completed", {say: "Removed."}); }
    if (c.t === "addkey"){ const why = verify(c.pk, challenge(c.command_id, c.ts, "addkey", [c.name + "|" + sha(String(c.value)).toString("hex")]));
      if (why) return say(c, "rejected", {say: why + ". Nothing was saved."}); keysSaved.push(c.name); return say(c, "completed", {say: c.name + " added. Vesper uses it from now on."}); }
    say(c, "awaiting_telegram_approval", {say: "Waiting for your OK."}); };
  const tel = () => ({at: Math.round(now()) - 20, spend: {today: 0.5, cap: 5, limit: 5, paused: false, reason: "", month: 3, month_cap: 17}, ...(apv ? {apv: {v: 1, waiting: listing().filter(i => i.st === "waiting").length, faceid: creds.length > 0,
    w: listing().filter(i => i.st === "waiting").map(i => ({id: i.id, kind: i.kind, n: i.n, at: i.at, own_tap: i.own_tap, sign: i.sign, url: i.kind === "card" ? "" : "https://github.com/x/y/pull/" + i.n})),
    pk: creds.map(x => ({id: x.id.slice(0, 16), full: x.id, name: x.name, rp: rpAs || x.rp || "localhost"})), rp: ["localhost"]}} : {})});
  const PRIV = {v: 1, t: iso(1), d: [], f: [], a: [], money: {today: 0.5, today_cap: 5}, inc: {rows: []}, x: {}, hq2: {mode: "normal", holds: [], approved: []}};
  const PULLS = [{number: 192, title: "TEST gate change", html_url: "https://github.com/matthewbaconn/Hybrid/pull/192", head: {ref: "claude/gate", sha: "eee192"}, draft: false, state: "open",
    created_at: iso(300), merged_at: null, body: "NEEDS MATTHEW: changes how approvals work.\n\nMore."}];
  page.on("console", m => { if (m.type() === "error" && !/favicon|404|ERR_FAILED/.test(m.text())) cErr.push(m.text()); }); page.on("pageerror", e => cErr.push(String(e)));
  const json = (route, obj, status = 200) => route.fulfill({status, contentType: "application/json", headers: {"access-control-allow-origin": "*"}, body: JSON.stringify(obj)});
  const routes = async route => { const q = route.request(), u = q.url();
    if (/\/api\/hq-state/.test(u)) return json(route, {error: "not here"}, 404);
    if (/hq-data\/hq\.json|contents\/hq\.json/.test(u)) return json(route, {v: 1, t: iso(1), ok: true, r: [], tl: []});
    if (/hq-full\.json/.test(u)) return json(route, {v: 1, ...seal(PRIV, "mileset-hq-v1")});
    if (/\/pulls\?/.test(u)) return json(route, PULLS);
    if (/check-runs/.test(u)) return json(route, {check_runs: [{name: "Ship Gate Guard", status: "completed", conclusion: "success"}]});
    if (/actions\/runs/.test(u)) return json(route, {workflow_runs: []});
    if (/\/api\/founding/.test(u)) return json(route, {left: 80, max: 100, members: 20});
    if (/\/api\/me$/.test(u)) return json(route, {error: "no"}, 401);
    if (/\/api\/hq\/tel\//.test(u)) return json(route, {tel: {id: 9, ...seal(tel(), "mileset-hq-tel-v1")}, now: new Date().toISOString()});
    if (/\/api\/hq\/box\//.test(u)){
      if (q.method() === "OPTIONS") return route.fulfill({status: 204, headers: {"access-control-allow-origin": "*", "access-control-allow-headers": "content-type"}});
      if (q.method() === "POST"){ const b = JSON.parse(q.postData()), c = open(b, "mileset-hq-cmd-v1"); cmds.push(c); vesper(c); return json(route, {id: cmds.length}, 201); }
      const since = +new URL(u).searchParams.get("since") || 0; return json(route, {rows: box.filter(r => r.id > since)}); }
    return route.fulfill({status: 404, body: ""}); };
  await ctx.route(/^https:\/\//, routes);
  const base = await serve(); origin = base; const BASE = base + "/hq/";
  const txt = s => page.innerText(s).catch(() => ""), shot = n => SHOTS ? page.screenshot({path: `${SHOTS}/approvals-${n}.png`, fullPage: true}) : null;
  const wait = (fn, arg, ms) => page.waitForFunction(fn, arg, {timeout: ms || 9000}).catch(() => {});
  const sync = () => page.evaluate(() => HQ.syncNow());
  const settle = async (fn, arg, ms) => { const end = Date.now() + (ms || 20000); while (Date.now() < end){ if (await page.evaluate(fn, arg).catch(() => false)) return true; await sync(); await page.waitForTimeout(500); } return false; };   // polls the mailbox until fn is true (or ms pass)
  const apReads = () => cmds.filter(c => c.t === "read" && c.q === "approvals").length;

  // Face ID: Chromium's virtual platform authenticator (user verification on, like Face ID)
  const cdp = await ctx.newCDPSession(page); await cdp.send("WebAuthn.enable");
  const AUTH = transport => ({options: {protocol: "ctap2", transport, hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true}});
  const {authenticatorId: phoneAuth} = await cdp.send("WebAuthn.addVirtualAuthenticator", AUTH("internal"));

  // 1. unlock; an older Vesper (no approvals in its heartbeat) never gets the new read
  await page.goto(BASE + "#k=" + KEY); await page.reload(); await page.waitForSelector("#tabs [data-tab=approvals]");
  check(await page.locator("#tabs [role=tab]").count() === 5, "five tabs, Approvals among them");
  await page.click("#tabs [data-tab=approvals]"); await page.waitForTimeout(1500);
  check(/turns on once the Vesper upgrade/.test(await txt("#t-approvals")) && apReads() === 0, "older Vesper: the tab says what it waits for and sends Vesper nothing new");

  // 2. the upgrade is in: the list arrives; nothing can be approved before Face ID
  apv = true; await sync();
  await wait(() => /TEST Vesper upgrade/.test(document.querySelector("#t-approvals").textContent));
  const t0 = await txt("#t-approvals");
  check(apReads() >= 1 && /TEST Vesper upgrade/.test(t0) && /restart the Mac worker/.test(t0) && /Its own tap/i.test(t0), "the list shows installs, changes and cards; the money card is marked its own tap");
  check(/Approvals( \(6\)|\s*6\b)/.test(await txt("#tabs")) && await page.locator("#tabs [data-tab=approvals] b.tn").getAttribute("aria-label") === "6 waiting", "the tab shows how many wait (a corner badge on a phone)");
  check(/Goes live when you approve #300/i.test(t0) && await page.isVisible("[data-apid='golive:300'] p.live")
    && /To undo it, say undo 300/.test(await txt("[data-apid='golive:300'] p.live")) && await page.locator("[data-apid='golive:300'] details").count() === 0,
    "Dec 1: a public change shows its plain-language description in full, with how to undo it");
  await wait(() => document.querySelectorAll("[data-apid='golive:300'] .shots img").length === 2, null, 8000);
  { const alts = await page.locator("[data-apid='golive:300'] .shots img").evaluateAll(a => a.map(i => i.alt + "|" + (i.naturalWidth > 0) + "|" + i.src.slice(0, 23)));
    const pvReads = cmds.filter(c => c.t === "read" && c.q === "preview");
    check(alts.length === 2 && alts.every(a => /\|true\|data:image\/jpeg;base64,/.test(a)) && /phone/.test(alts[0]) && /computer/.test(alts[1])
      && pvReads.length === 2 && pvReads.every(c => c.id === "golive:300") && await page.locator("[data-apid='ship:190'] .shots").count() === 0,
      "Dec 1, 11:29 AM: a public change shows its phone and desktop previews next to the description (read through the mailbox)");
    const stored = await page.evaluate(() => JSON.stringify(Object.assign({}, localStorage)));
    check(!/data:image\/jpeg/.test(stored), "the preview pictures are never stored on the device"); }
  check(await page.isDisabled("[data-ap=all]") && await page.isVisible("[data-ap=enroll]"), "before Face ID is set up, Approve all is off and Set up Face ID shows");
  check(await page.locator("[data-apsel='card:cd34']").count() === 0 && await page.locator("[data-apsel='install:367']").count() === 1, "the money card has no checkbox (never in a batch)");
  await shot("1-list");
  { const ib = await txt("#t-approvals #inbox"), raw = await page.innerHTML("#t-approvals #inbox").catch(() => "");
    check(/From Vesper/.test(ib) && /TEST budget stop <b>bold<\/b>/.test(ib) && !/<b>bold/.test(raw) && /Urgent/.test(ib) && /New/.test(ib) && /TEST installed #360/.test(ib),
      "From Vesper: Vesper's messages show in HQ, urgent and new marked, text never run as HTML");
    await page.click("#tabs [data-tab=overview]"); await page.waitForTimeout(200);
    check(/TEST budget stop/.test(await txt("#t-overview")), "From Vesper also shows on Overview");
    check(await page.evaluate(() => !Object.keys(localStorage).some(k => /TEST budget stop/.test(localStorage.getItem(k) || ""))), "From Vesper is never written to this device's storage");
    await page.click("#tabs [data-tab=approvals]"); await page.waitForTimeout(200); }

  // 3. set up Face ID: no assertion is sent, and HQ shows the same code Vesper's Telegram card will
  await page.click("[data-ap=enroll]");
  await settle(() => /Telegram/.test((document.querySelector(".code") || {}).textContent || ""));      // Vesper's own step text (Nov 30)
  const en = cmds.find(c => c.t === "passkey" && c.op === "enroll");
  const code = en ? codeOf(Buffer.from(en.cred.spki, "base64url")) : "x";
  check(en && !en.pk && en.cred.rp === "localhost" && en.cred.alg === -7 && en.cred.id.length >= 16, "setup sends the new public key (ES256, this site) and no approval");
  check(new RegExp(code).test(await txt(".code")) && /Telegram/.test(await txt(".code")) && /faceid/.test(await txt(".code")), "HQ shows the six-digit code (" + code + ") and Vesper's step: the Telegram card, or faceid and the code");
  await shot("2-code");
  creds.push({...pending, added: now()}); say(en, "completed", {say: "Face ID is set up. You can approve from HQ now."});        // his one Telegram tap
  await sync(); await wait(() => !document.querySelector("[data-ap=all]").disabled);
  check(/Face ID is set up/.test(await txt("#faceid")) && !(await page.isDisabled("[data-ap=all]")), "after his Telegram tap, Face ID is on and Approve all works");

  // 4. a change that moved after he looked is refused (the challenge names its head)
  await page.evaluate(() => HQ.syncNow()); await page.waitForTimeout(300);
  items["ship:190"].sha = "moved190";
  await page.click("[data-apyes='ship:190']"); await wait(() => /list changed/.test(document.querySelector("#toast").textContent));
  check(/list changed/.test(await txt("#toast")) && items["ship:190"].st === "waiting", "a change whose head moved after he looked is refused; nothing ran");
  await page.waitForTimeout(2500); await sync(); await wait(() => !document.querySelector("[data-apyes='ship:190']") || !document.querySelector("[data-apyes='ship:190']").disabled);

  // 5. Approve all: one Face ID, installs + changes + ordinary cards, never the money card
  const n0 = cmds.length; await page.click("[data-ap=all]");
  await settle(() => /HQ, Face ID/.test((document.querySelector("#apv") || {}).textContent || ""));
  const all = cmds.slice(n0).find(c => c.t === "approve");
  check(all && all.ids.includes("install:367") && all.ids.includes("ship:190") && all.ids.includes("card:ab12") && all.ids.includes("ship:192") && !all.ids.includes("card:cd34") && all.pk && all.pk.sig,
    "Approve all: one command with a Face ID signature, money card left out (" + (all ? all.ids.join(", ") : "none") + ")");
  check(items["install:367"].st === "approved" && items["card:cd34"].st === "waiting", "Vesper accepted the signature; the money card still waits");
  check(all && all.ids.join() === "ship:190,ship:192,install:367,card:ab12,golive:300", "Approve all sends app changes first, then Vesper upgrades, then asks, then go-lives (" + (all ? all.ids.join(", ") : "none") + ")");
  { const f = await page.evaluate(() => window.__faceInTap.slice()); check(f.length >= 2 && f.every(Boolean), "every Face ID ask so far started inside the tap itself (" + f.join(",") + ")"); }
  check(/Settled in the last two days/i.test(await txt("#apv")) && /HQ, Face ID/.test(await txt("#apv")), "settled items show who approved and how");
  check(new RegExp("Approved " + (all ? all.ids.length : 4)).test(await txt("#apres")), "Vesper's answer stays on the tab after Approve all (" + (await txt("#apres")).slice(0, 60) + ")");

  // 6. the money card on its own; then Decline needs no Face ID
  await page.click("[data-apyes='card:cd34']"); await wait(() => true, null, 300); await page.waitForTimeout(800);
  const one = cmds.filter(c => c.t === "approve").pop();
  check(one && one.ids.length === 1 && one.ids[0] === "card:cd34" && items["card:cd34"].st === "approved", "a money card is approved on its own tap");
  items["ship:192"] = {...freshItems()["ship:192"]};                  // Approve all took it; bring it back to test Decline
  await page.evaluate(() => HQ.v2.refreshApprovals());
  await settle(() => { const b = document.querySelector("[data-apno='ship:192']"); return !!b && !b.disabled; });
  await page.click("[data-apno='ship:192']"); await page.waitForTimeout(100);
  check(!cmds.some(c => c.t === "decline"), "one tap arms Decline; nothing is sent yet");
  await page.click("[data-apno='ship:192']"); await page.waitForTimeout(800);
  const dc = cmds.find(c => c.t === "decline");
  check(dc && !dc.pk && dc.ids[0] === "ship:192" && items["ship:192"].st === "declined", "the second tap declines, with no Face ID needed");

  // 7. add a key: signed over name + hash; the value leaves the screen and is never stored
  await page.fill("#ap-kname", "meta_ads_token"); await page.fill("#ap-kval", "TEST-value-123");
  await page.click("[data-ap=addkey]"); await wait(() => /META_ADS_TOKEN added/.test(document.querySelector("#toast").textContent));
  const ak = cmds.find(c => c.t === "addkey");
  check(ak && ak.name === "META_ADS_TOKEN" && keysSaved.includes("META_ADS_TOKEN"), "Add a key: the name goes upper-case and Vesper accepts the Face ID over name + value hash");
  check(await page.inputValue("#ap-kval") === "", "the value is cleared from the screen");
  const stored = await page.evaluate(() => JSON.stringify(Object.assign({}, localStorage)) + JSON.stringify(HQ.S.sig.map(r => r.cmd)) + JSON.stringify(HQ.S.out));
  check(!/TEST-value-123/.test(stored) && !/"pk"/.test(await page.evaluate(() => JSON.stringify(Object.assign({}, localStorage)))), "the key's value and Face ID answers are never kept on the device");
  check(!(await page.evaluate(() => HQ.S.out.some(r => /approve|passkey|addkey|decline/.test(r.cmd && r.cmd.t)))), "approvals never enter the offline queue");

  // 8. the Ship Gate's Approve goes through Face ID once it is set up
  items["ship:192"] = {...freshItems()["ship:192"]}; await page.waitForTimeout(1500); await page.evaluate(() => HQ.v2.refreshApprovals());
  await wait(() => (HQ.v2.approvals() || {items: []}).items.some(i => i.id === "ship:192" && i.st === "waiting"));
  await page.click("#tabs [data-tab=overview]"); await wait(() => /TEST gate change/.test(document.querySelector("#gate").textContent));
  await page.waitForTimeout(500);
  const g0 = cmds.length, yes = '#gate .item:has-text("TEST gate change") [data-dec=yes]';
  noList = true;              // Dec 2, 10:23 PM: the list asked for after his tap is slow (here it never comes), so the one on screen is from before it
  await page.click(yes); await page.waitForTimeout(100); await page.click(yes); await page.waitForTimeout(1200);
  const ga = cmds.slice(g0).find(c => c.t === "approve" || c.t === "ship");
  check(ga && ga.t === "approve" && ga.ids[0] === "ship:192" && ga.pk && items["ship:192"].st === "approved", "Ship Gate Approve on a NEEDS MATTHEW change uses Face ID, not a bare SHIP IT");
  await settle(() => !HQ.S.sig.some(r => r.op === "approve" && !HQ.FINAL.includes(r.st)));
  await page.click("#tabs [data-tab=approvals]"); await page.waitForTimeout(300);
  { const L = await page.evaluate(() => HQ.v2.approvals()), it = L && L.items.find(i => i.id === "ship:192");
    check(it && it.st === "approved" && !(await page.locator("[data-apyes='ship:192']").count()),
      "Dec 2, 10:23 PM: once Vesper has answered, the change he just approved doesn't come back as waiting from the list asked for before his tap (" + (it ? it.st : "missing") + ")"); }
  await shot("3-after");

  // 8a. Dec 2, 6:35 AM (Matthew: "1 is not working"): a new install asked for after the last full list shows from the minute
  // heartbeat straight away, approvable with one Face ID, while the full list is slow; the batch answer stays short on the phone
  items["install:410"] = {id: "install:410", kind: "install", n: 410, sha: "lll410", title: "TEST kept-yes fix", st: "waiting", at: now() - 5};
  longSay = " " + "Installing #384 (TEST a long upgrade title that goes on). Back in about five minutes. ".repeat(6);
  await page.click("#tabs [data-tab=approvals]");
  await settle(() => { const b = document.querySelector("[data-apyes='install:410']"); return !!b && !b.disabled; });
  { const tl = await txt("#t-approvals");
    check(!(await page.isDisabled("[data-apyes='install:410']")) && /Vesper upgrade #410/.test(tl) && /Just added/.test(tl) && /Approve all 1 with Face ID/.test(await txt("[data-ap=all]")),
      "a new install in the heartbeat shows at once with Approve and Approve all, before the full list has it");
    const s0 = cmds.length; await page.click("[data-ap=all]");
    for (let k = 0; k < 20 && items["install:410"].st === "waiting"; k++){ await sync(); await page.waitForTimeout(500); }
    const a = cmds.slice(s0).find(c => c.t === "approve");
    check(a && a.ids.join() === "install:410" && a.pk && items["install:410"].st === "approved", "that one tap signs #410's exact head and Vesper accepts it");
    await settle(() => /Installing #384/.test((document.querySelector("#apres") || {}).textContent || ""));
    const r = await page.evaluate(() => { const e = document.querySelector("#apres"); return e ? {tag: e.tagName, h: e.getBoundingClientRect().height, s: e.textContent} : null; });
    check(r && r.tag === "DETAILS" && r.h < 140 && /Approved 1\./.test(r.s), "a long batch answer folds to one short line on the phone (" + (r ? r.tag + " " + Math.round(r.h) + "px" : "none") + ")"); }
  noList = false; longSay = ""; await page.evaluate(() => HQ.v2.refreshApprovals());
  await wait(() => (HQ.v2.approvals() || {items: []}).items.some(i => i.id === "install:410" && i.st === "approved" && i.title), null, 15000);
  check(await page.evaluate(() => (HQ.v2.approvals() || {items: []}).items.filter(i => i.id === "install:410").length === 1), "once the full list has it, #410 shows once, from the full list");

  // 8b. Dec 1: the full list never comes back (too big for the mailbox); the heartbeat's short list still lets him approve an install
  noList = true; items["install:391"] = {id: "install:391", kind: "install", n: 391, sha: "fff391", title: "TEST secret title", st: "waiting", at: now() - 60};
  items["card:ef56"] = {id: "card:ef56", kind: "card", what: "TEST card words", details: "", sha: "ggg", title: "TEST card words", st: "waiting", at: now() - 50};
  items["install:392"] = {id: "install:392", kind: "install", n: 392, sha: "hhh392", title: "TEST later upgrade", st: "waiting", at: now() - 45};
  items["install:386"] = {id: "install:386", kind: "install", n: 386, sha: "iii386", title: "TEST older upgrade", st: "waiting", at: now() - 40};
  items["ship:227"] = {id: "ship:227", kind: "ship", n: 227, sha: "jjj227", title: "TEST HQ half of a pair", st: "waiting", at: now() - 35};
  await page.reload(); await page.waitForSelector("#tabs [data-tab=approvals]"); await page.click("#tabs [data-tab=approvals]");
  await wait(() => /short list/i.test(document.querySelector("#t-approvals").textContent), null, 30000);
  { const tl = await txt("#t-approvals");
    check(/short list/i.test(tl) && /Vesper upgrade #391/i.test(tl) && !/TEST secret title|TEST card words/.test(tl), "full list missing: the short list names installs by number, no titles");
    check(!(await page.isDisabled("[data-apyes='install:391']")) && await page.isDisabled("[data-apyes='card:ef56']") && await page.isDisabled("[data-apno='card:ef56']")
      && await page.locator("[data-ap=sel]").count() === 0, "short list: installs and app changes can be approved; Vesper's asks wait for the full list");
    check(await page.isVisible("[data-ap=all]") && !(await page.isDisabled("[data-ap=all]")) && /Approve all 4 with Face ID/.test(await txt("[data-ap=all]")), "short list: Approve all is there, for the 4 installs and app changes");
    await shot("4-short"); }
  { const s0 = cmds.length; await page.click("[data-apyes='install:391']");
    for (let k = 0; k < 20 && items["install:391"].st === "waiting"; k++){ await sync(); await page.waitForTimeout(500); }
    const a = cmds.slice(s0).find(c => c.t === "approve");
    check(a && a.ids.length === 1 && a.ids[0] === "install:391" && a.pk && items["install:391"].st === "approved", "short list: Approve with Face ID signs the exact head and Vesper accepts it"); }
  { await page.waitForTimeout(2500); await sync(); await wait(() => /Approve all 3/.test((document.querySelector("[data-ap=all]") || {}).textContent || ""), null, 15000);
    const s0 = cmds.length; await page.click("[data-ap=all]");
    for (let k = 0; k < 20 && items["install:392"].st === "waiting"; k++){ await sync(); await page.waitForTimeout(500); }
    const a = cmds.slice(s0).find(c => c.t === "approve");
    check(a && a.ids.join() === "ship:227,install:386,install:392" && a.pk && ["ship:227", "install:386", "install:392"].every(i => items[i].st === "approved") && items["card:ef56"].st === "waiting",
      "short list: Approve all takes one Face ID, app change first then upgrades by number, Vesper's ask left for the full list (" + (a ? a.ids.join(", ") : "none") + ")");
    const f = await page.evaluate(() => window.__faceInTap.slice()); check(f.length >= 2 && f.every(Boolean), "short list: Face ID is asked inside the tap (" + f.join(",") + ")"); }
  noList = false; await page.evaluate(() => HQ.v2.refreshApprovals());
  await wait(() => /TEST card words/.test(document.querySelector("#t-approvals").textContent), null, 15000);
  check(!/short list/i.test(await txt("#t-approvals")) && /TEST card words/.test(await txt("#t-approvals")), "once the full list comes back, it replaces the short list");

  // 8c. Face ID that doesn't run says why on the card, and nothing is sent
  items["ship:230"] = {id: "ship:230", kind: "ship", n: 230, sha: "kkk230", title: "TEST face fail", st: "waiting", at: now() - 30};
  await page.evaluate(() => HQ.v2.refreshApprovals()); await settle(() => { const b = document.querySelector("[data-apyes='ship:230']"); return !!b && !b.disabled; });
  await page.evaluate(() => { const C = navigator.credentials, g = C.get; C.get = () => { C.get = g; return Promise.reject(new DOMException("no", "NotAllowedError")); }; });
  { const s0 = cmds.length; await page.click("[data-apyes='ship:230']"); await page.waitForTimeout(800);
    check(!cmds.slice(s0).some(c => c.t === "approve") && /no HQ passkey for this address/.test(await txt("#faceerr")), "Face ID that doesn't finish: nothing is sent and the card says why"); }

  // 8d. Dec 3 (Matthew: "my phone won't let me approve, it tells me the passkey isn't working"): the phone holds extra
  // "Mileset HQ approvals" passkeys from old setup tries and this browser forgot which one it made. HQ must ask Face ID
  // only for the passkeys Vesper holds (full ids from the heartbeat), so the phone can't offer an old one.
  await cdp.send("WebAuthn.addCredential", {authenticatorId: phoneAuth, credential: {credentialId: Buffer.from("TEST-stray-old-setup-key").toString("base64"),
    isResidentCredential: true, rpId: "localhost", userHandle: Buffer.from("stray").toString("base64"), signCount: 0,
    privateKey: crypto.generateKeyPairSync("ec", {namedCurve: "P-256"}).privateKey.export({format: "der", type: "pkcs8"}).toString("base64")}});
  await page.evaluate(() => { localStorage.removeItem("hq-pk"); const C = navigator.credentials, g = C.get.bind(C); window.__allow = [];
    C.get = o => { window.__allow.push((o.publicKey.allowCredentials || []).length); return g(o); }; });
  await sync(); await page.waitForTimeout(1500);
  items["ship:231"] = {id: "ship:231", kind: "ship", n: 231, sha: "lll231", title: "TEST forgot my key", st: "waiting", at: now() - 25};
  await page.evaluate(() => HQ.v2.refreshApprovals()); await settle(() => { const b = document.querySelector("[data-apyes='ship:231']"); return !!b && !b.disabled; });
  { const s0 = cmds.length; await page.click("[data-apyes='ship:231']");
    for (let k = 0; k < 20 && items["ship:231"].st === "waiting"; k++){ await sync(); await page.waitForTimeout(500); }
    const a = cmds.slice(s0).find(c => c.t === "approve"), al = await page.evaluate(() => window.__allow.slice());
    check(a && a.pk && items["ship:231"].st === "approved" && al.length && al[al.length - 1] === creds.length,
      "a phone that forgot its key and holds an old one: Face ID is asked only for the passkeys Vesper holds, and Vesper accepts it (" + al.join(",") + ")");
    check(await page.evaluate(n => JSON.parse(localStorage.getItem("hq-pk") || "[]").length >= 1, creds.length), "the passkey that worked is remembered for next time"); }
  // ...and when every passkey Vesper holds was made for the other HQ address, HQ says so instead of a bare failure
  rpAs = "app.example-other.com"; await sync(); await page.waitForTimeout(1500);
  await page.evaluate(() => localStorage.removeItem("hq-pk"));
  items["ship:232"] = {id: "ship:232", kind: "ship", n: 232, sha: "mmm232", title: "TEST other address", st: "waiting", at: now() - 20};
  await page.evaluate(() => HQ.v2.refreshApprovals()); await settle(() => { const b = document.querySelector("[data-apyes='ship:232']"); return !!b && !b.disabled; });
  { const s0 = cmds.length; await page.click("[data-apyes='ship:232']"); await page.waitForTimeout(800);
    check(!cmds.slice(s0).some(c => c.t === "approve") && /set up on app\.example-other\.com/.test(await txt("#faceerr")), "passkeys only for the other HQ address: nothing is sent and the card names the address"); }
  rpAs = ""; await sync();
  // the stray key was only for this check: the phone copied onto the PC below holds just its real passkey
  await cdp.send("WebAuthn.removeCredential", {authenticatorId: phoneAuth, credentialId: Buffer.from("TEST-stray-old-setup-key").toString("base64")});

  // 9. layout
  await page.click("#tabs [data-tab=approvals]"); await page.waitForTimeout(300);
  check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "Approvals: no sideways scroll on a phone");
  check(await page.evaluate(() => { const b = document.querySelector("#apv .bulk"); return !!b && getComputedStyle(b).position === "sticky"; }), "on a phone, Approve all stays at the bottom of the screen while the list scrolls");
  check(/with Face ID/.test(await txt("[data-ap=all]")) && (await page.locator("#t-approvals").count()) > 0 && !/Windows Hello/.test(await page.innerText("#t-approvals")), "on the iPhone the buttons say Face ID");

  // 9a. Dec 2, 5:54 PM (Matthew: "every time I scroll on the app it just moves me and refreshes"): HQ redraws as its
  // numbers change ("seen 12s ago" changes every second). On the phone, a redraw must patch the page in place: the same
  // elements stay, the page stays where he scrolled it, and the swiped strip of status dots at the top stays put.
  for (const tab of ["overview", "approvals"]){
    await page.click(`#tabs [data-tab=${tab}]`); await page.waitForTimeout(400);
    const r = await page.evaluate(async t => { document.body.style.paddingBottom = "3000px"; scrollTo(0, 300); await new Promise(z => setTimeout(z, 50));
      const pane = document.querySelector("#t-" + t), els = [...pane.querySelectorAll("*")], b = document.querySelector("#beats"), bk = [...b.children];
      b.style.maxWidth = "160px"; b.scrollLeft = 40; const bl = b.scrollLeft, y0 = scrollY, h0 = pane.innerHTML, bh0 = b.innerHTML;
      const id0 = HQ.S.telId; HQ.S.telId = 1e9;              // hold this heartbeat, and age it: "seen Ns ago" changes on every redraw
      for (let k = 0; k < 6; k++){ HQ.S.tel.at -= 7; await HQ.syncNow(); await new Promise(z => setTimeout(z, 1100)); }
      HQ.S.telId = id0;
      const out = {kept: els.filter(e => e.isConnected).length, total: els.length, y0, y: scrollY, redrawn: pane.innerHTML !== h0 || b.innerHTML !== bh0, beats: bk.every(e => e.isConnected), bl, bl2: b.scrollLeft};
      document.body.style.paddingBottom = ""; b.style.maxWidth = ""; scrollTo(0, 0); return out; }, tab);
    check(r.redrawn && r.total > 5 && r.kept >= 0.9 * r.total && Math.abs(r.y - r.y0) < 2 && r.y0 > 0 && r.beats && r.bl2 === r.bl,
      `${tab}: on a phone, a redraw keeps the page where he scrolled it and its elements in place (${r.kept}/${r.total} kept, scroll ${r.y0}→${r.y}, dots strip ${r.bl}→${r.bl2}${r.redrawn ? "" : ", nothing redrew"})`); }

  // 10. Dec 2 (Matthew: "can we set it up so on my windows desktop I can approve all"): his Windows PC gets its own
  // passkey (Windows Hello), vouched for once by his iPhone over the browser's QR code; after that Approve all on the
  // PC signs with Windows Hello. The phone's passkey is copied into a roaming ("usb") authenticator standing in for the phone over QR (this Chromium has no virtual "cable") on the PC.
  { const phoneKeys = (await cdp.send("WebAuthn.getCredentials", {authenticatorId: phoneAuth})).credentials;
    const dctx = await browser.newContext({viewport: {width: 1280, height: 860}, userAgent: WINDOWS}), gets = [];
    await dctx.route(/^https:\/\//, routes);
    await dctx.exposeFunction("__getOpts", o => { gets.push(o); });
    await dctx.addInitScript(() => { const C = navigator.credentials, get = C.get.bind(C), create = C.create.bind(C);
      C.get = o => { window.__getOpts({hints: (o.publicKey.hints || []).join(), allow: (o.publicKey.allowCredentials || []).length}); return get(o); };
      C.create = async o => { const c = await create(o); if (window.__made) await window.__made(o.publicKey.authenticatorSelection || {}); return c; }; });
    const dpage = await dctx.newPage(); dpage.on("pageerror", e => cErr.push("desktop: " + e));
    const dcdp = await dctx.newCDPSession(dpage); await dcdp.send("WebAuthn.enable");
    let hello = (await dcdp.send("WebAuthn.addVirtualAuthenticator", AUTH("internal"))).authenticatorId, made = null, madeSel = null;
    const qr = (await dcdp.send("WebAuthn.addVirtualAuthenticator", AUTH("usb"))).authenticatorId;
    for (const c of phoneKeys) await dcdp.send("WebAuthn.addCredential", {authenticatorId: qr, credential: c});
    // right after Windows Hello makes the PC's key, only the phone can answer (as when he picks his iPhone and scans the code)
    await dctx.exposeFunction("__made", async sel => { madeSel = sel; made = (await dcdp.send("WebAuthn.getCredentials", {authenticatorId: hello})).credentials;
      await dcdp.send("WebAuthn.removeVirtualAuthenticator", {authenticatorId: hello}); hello = null; });
    const dtxt = s => dpage.innerText(s).catch(() => ""), dshot = n => SHOTS ? dpage.screenshot({path: `${SHOTS}/approvals-${n}.png`, fullPage: true}) : null;
    const dsync = () => dpage.evaluate(() => HQ.syncNow());
    const dsettle = async fn => { for (let k = 0; k < 24; k++){ if (await dpage.evaluate(fn).catch(() => false)) return; await dsync(); await dpage.waitForTimeout(500); } };
    items["ship:240"] = {id: "ship:240", kind: "ship", n: 240, sha: "lll240", title: "TEST desktop change", st: "waiting", at: now() - 20};
    items["install:404"] = {id: "install:404", kind: "install", n: 404, sha: "mmm404", title: "TEST desktop upgrade", st: "waiting", at: now() - 10};
    await dpage.goto(BASE + "#k=" + KEY); await dpage.reload(); await dpage.waitForSelector("#tabs [data-tab=approvals]");
    await dpage.click("#tabs [data-tab=approvals]");
    await dsettle(() => !!document.querySelector("#faceid [data-ap=enroll2]"));
    const f0 = await dtxt("#faceid");
    check(/Approve from this computer/.test(f0) && /QR code/.test(f0) && /Windows Hello/.test(f0) && await dpage.inputValue("#ap-dev") === "Windows PC", "Windows: the card offers Add this computer, with the QR step, in Windows Hello words");
    check(/with Windows Hello/.test(await dtxt("[data-ap=all]")), "Windows: Approve all says Windows Hello");
    await dshot("5-desktop-add");
    const e0 = cmds.length; await dpage.click("[data-ap=enroll2]");
    await dsettle(() => /This one/.test((document.querySelector("#faceid") || {}).textContent || ""));
    const en2 = cmds.slice(e0).find(c => c.t === "passkey" && c.op === "enroll"), phoneId = phoneKeys[0] && phoneKeys[0].credentialId;
    const b64std = x => Buffer.from(String(x || ""), "base64url").toString("base64");
    check(en2 && en2.pk && b64std(en2.pk.id) === phoneId && en2.cred.id !== en2.pk.id && creds.length === 2, "the PC's new key is signed by his iPhone's passkey, and Vesper adds it");
    check(madeSel && madeSel.authenticatorAttachment === "platform" && gets.some(g => g.hints === "hybrid" && g.allow === 0), "the PC's key is made by Windows Hello itself, and the phone is asked over the QR code (" + JSON.stringify(gets) + ")");
    await dshot("6-desktop-added");
    // Windows Hello is back for the approvals that follow, holding the PC's key
    hello = (await dcdp.send("WebAuthn.addVirtualAuthenticator", AUTH("internal"))).authenticatorId;
    for (const c of made || []) await dcdp.send("WebAuthn.addCredential", {authenticatorId: hello, credential: c});
    await dcdp.send("WebAuthn.removeVirtualAuthenticator", {authenticatorId: qr});
    await dpage.evaluate(() => HQ.v2.refreshApprovals());
    await dsettle(() => /Approve all \d+ with Windows Hello/.test((document.querySelector("[data-ap=all]") || {}).textContent || "") && !document.querySelector("[data-ap=all]").disabled);
    const a0 = cmds.length, g0 = gets.length; await dpage.click("[data-ap=all]");
    await dsettle(() => /Approved/.test((document.querySelector("#apres") || {}).textContent || ""));
    const da = cmds.slice(a0).find(c => c.t === "approve");
    check(da && da.ids.includes("ship:240") && da.ids.includes("install:404") && da.pk && da.pk.id === en2.cred.id && items["install:404"].st === "approved",
      "Approve all on the PC: one Windows Hello check with the PC's own key, and Vesper accepts it");
    check(gets.slice(g0).some(g => g.allow === 1 && !g.hints), "on the PC, Windows Hello is asked for the PC's key only (no QR)");
    await dshot("7-desktop-after");
    check(await dpage.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "Approvals: no sideways scroll on the PC");
    await dctx.close(); }
  check(!cErr.length, "no console errors" + (cErr.length ? ": " + cErr.slice(0, 3).join(" | ") : ""));
  await browser.close();
}
let srvUrl = null;
function serve(){ if (srvUrl) return srvUrl;
  const TYPES = {html: "text/html", js: "text/javascript", json: "application/json", png: "image/png", webmanifest: "application/manifest+json"};
  const srv = http.createServer((q, r) => { const f = here("../") + decodeURIComponent(new URL(q.url, "http://x").pathname).replace(/^\/+/, "").replace(/\/$/, "/index.html");
    if (f.includes("..") || !fs.existsSync(f) || fs.statSync(f).isDirectory()){ r.writeHead(404); return r.end(); }
    r.writeHead(200, {"Content-Type": TYPES[f.split(".").pop()] || "application/octet-stream"}); fs.createReadStream(f).pipe(r); });
  // WebAuthn needs a real site name, so this one test runs on localhost (127.0.0.1 can't hold a passkey)
  return srvUrl = new Promise(k => srv.listen(0, "127.0.0.1", () => k(`http://localhost:${srv.address().port}`))); }

await run();
{ // the gate's preview pictures (tests/gate_shots.mjs): local build only, both JPEGs small enough for one HQ mailbox row
  const {spawnSync} = await import("node:child_process"), r = spawnSync(process.execPath, [here("gate_shots.mjs"), "--selftest"], {encoding: "utf8", timeout: 120000});
  check(r.status === 0, "gate_shots.mjs: refuses the live site, and makes a phone and a desktop JPEG under 25,000 bytes"); if (r.status) console.log(r.stdout + r.stderr); }
console.log(ok.length + " passed, " + errs.length + " failed");
if (errs.length){ console.log("FAILED:\n- " + errs.join("\n- ")); process.exit(1); }
console.log("HQ Approvals OK: Face ID setup, signed approvals, own-tap money, refused stale heads, keys never stored");
process.exit(0);
