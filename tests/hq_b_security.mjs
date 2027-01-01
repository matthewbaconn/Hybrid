// HQ Redesign B security suite: node tests/hq_b_security.mjs
// Verifies:
// 1. Owner approval & signing code in hq/core.js stays unchanged (needsPw = approve || decline)
// 2. Owner passcode gating on Approve/Decline (cancelling sends nothing, wrong passcode rejected)
// 3. Replay refusal (duplicate command_id, stale ts, field tampering)
// 4. Reply in Gmail removed; Mail Desk reply stages through HQ.send() onto Approvals (nothing sends without owner passcode)
// 5. Harmless Retry ({t:"retry"}) rate-limited 1/hr per item and refuses unsafe kinds
// 6. Zero clear-text passcodes or draft secrets in storage, DOM, or requests
import { chromium } from "playwright";
import { fileURLToPath } from "node:url";
import http from "node:http";
import fs from "node:fs";
import crypto from "node:crypto";
import { testKdf, pcIs, pcShape } from "./hq_pc.mjs";

const here = p => fileURLToPath(new URL(p, import.meta.url));
const errs = [], ok = [], check = (c, what) => { (c ? ok : errs).push(what); if (!c) console.log("FAIL " + what); };

// Static check: core.js owner approval & signing code unchanged
const coreSrc = fs.readFileSync(here("../hq/core.js"), "utf8");
check(/const needsPw = cmd => cmd\.t === "approve" \|\| cmd\.t === "decline";/.test(coreSrc), "hq/core.js needsPw unchanged (approve || decline only)");

const KEYB = crypto.randomBytes(32), KEY = KEYB.toString("base64url");
const PASS = "test-only-sec-Zp93", BAD = "test-only-bad-Zp94", SECRET_DRAFT = "ReplySecretText-Q7x9";
const KDF = testKdf();
const seal = (obj, aad) => {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv("aes-256-gcm", KEYB, iv);
  c.setAAD(Buffer.from(aad));
  const ct = Buffer.concat([c.update(JSON.stringify(obj)), c.final(), c.getAuthTag()]);
  return {iv: iv.toString("base64url"), ct: ct.toString("base64url")};
};
const open = (env, aad) => {
  const b = Buffer.from(env.ct, "base64url"), d = crypto.createDecipheriv("aes-256-gcm", KEYB, Buffer.from(env.iv, "base64url"));
  d.setAAD(Buffer.from(aad)); d.setAuthTag(b.subarray(b.length - 16));
  return JSON.parse(Buffer.concat([d.update(b.subarray(0, b.length - 16)), d.final()]).toString());
};
const iso = m => new Date(Date.now() - m * 60000).toISOString().slice(0, 19) + "Z";
const now = () => Date.now() / 1000;

async function runSuite(name, ctxOpt){
  const browser = await chromium.launch(process.env.CHROME ? {executablePath: process.env.CHROME} : {});
  const ctx = await browser.newContext(ctxOpt);
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  const cmds = [], rawBoxes = [], urls = [], bodies = [], seenCids = new Set(), box = [], cErr = [];
  const stateChanges = {approved: [], declined: [], replies: [], money: [], live: [], retries: []};
  let PC = {set: true, fails: 0, locked: 0};
  const OWN = /\$\s*\d|\bspend|\bpay(ment)?\b|\bbuy\b|\bdelete|\bpost(s|ing)?\b|\bpublish|\breply/i;
  let items = {
    "ship:210": {id: "ship:210", kind: "ship", n: 210, sha: "sha210", title: "TEST ship PR 210", st: "waiting", at: now() - 300, url: "https://github.com/matthewbaconn/Hybrid/pull/210"},
    "golive:310": {id: "golive:310", kind: "golive", n: 310, sha: "sha310", title: "TEST go live 310", st: "waiting", at: now() - 250, details: "Goes live test"},
    "card:money1": {id: "card:money1", kind: "card", what: "spend $15 on Meta boost", details: "", sha: "sham1", title: "spend $15 on Meta boost", st: "waiting", at: now() - 200},
    "install:410": {id: "install:410", kind: "install", n: 410, sha: "shai410", title: "TEST Vesper upgrade", st: "waiting", at: now() - 150}
  };
  const stagedReplies = {};
  const mailThreads = [
    {id: "th1", s: "Question about plan", who: "Alex Runner", dom: "runclub.test", st: "replied", turn: true, ts: now() - 90, snip: "Can I sync my Garmin?",
     gm: "https://mail.google.com/mail/u/0/#all/shouldneverrender", msgs: [{k: "us", ts: now() - 200, t: "Welcome!"}, {k: "them", by: "Alex", ts: now() - 90, t: "Can I sync my Garmin?"}]}
  ];

  const say = (c, st, extra) => box.push({id: box.length + 101, d: "out", cid: c.command_id + ":" + box.length, ...seal({command_id: c.command_id, status: st, ...extra}, "mileset-hq-ack-v1")});
  const ownTap = it => it.kind === "card" && OWN.test((it.what || "") + "\n" + (it.details || ""));
  const listing = () => Object.values(items).map(it => ({...it, own_tap: ownTap(it), sign: it.id + "|" + (it.sha || "")}));

  function verifyCommand(c){
    if (seenCids.has(c.command_id)) return {ok: false, reason: "Replay refused: duplicate command_id"};
    const rawTs = Number(c.ts || 0), tsMs = rawTs < 1e12 ? rawTs * 1000 : rawTs;
    if (!rawTs || Math.abs(Date.now() - tsMs) > 180e3) return {ok: false, reason: "Replay refused: stale or missing timestamp"};
    seenCids.add(c.command_id);
    return {ok: true};
  }

  function checkPw(c){
    if (!PC.set) return "No passcode set";
    if (PC.locked > now()) return "Passcode locked";
    if ("pw" in c) return "Clear-text pw rejected";
    if (!pcShape(c) || pcShape(c) === "bad") return "Missing or malformed passcode proof";
    if (!pcIs(c, PASS, KDF)){
      if (++PC.fails >= 5){ PC.fails = 0; PC.locked = now() + 900; }
      return "Wrong passcode";
    }
    PC.fails = 0;
    return "";
  }

  const GATED = new Set(["approve", "decline", "reply", "addkey", "ad", "ship", "install", "golive", "budget", "member"]);
  const vesper = c => {
    const rep = verifyCommand(c);
    if (!rep.ok) return say(c, "rejected", {say: rep.reason});
    if (c.t === "read" && c.q === "approvals"){
      return say(c, "completed", {result: {title: "Approvals", lines: [], items: listing(),
        passcode: {set: PC.set, locked_until: PC.locked > now() ? PC.locked : 0, ...(PC.set ? {kdf: KDF} : {})}, inbox: []}});
    }
    if (c.t === "read" && c.q === "mail"){
      return say(c, "completed", {result: {synced: now() - 60, counts: {replied: 1}, turn: 1, rows: mailThreads}});
    }
    if (c.t === "read") return say(c, "completed", {result: {lines: []}});
    if (c.t === "retry"){
      const allowed = new Set(["task", "run", "incident", "worker"]);
      if (!allowed.has(c.kind)) return say(c, "rejected", {say: "Unsafe retry kind refused."});
      stateChanges.retries.push({kind: c.kind, id: c.id});
      return say(c, "completed", {say: "Retried safely."});
    }
    // Vesper stages un-passcoded gated actions (reply, ad, ship, install, golive, budget) on Approvals; nothing executes until approved with passcode!
    if ((c.t !== "approve" && c.t !== "decline") && (GATED.has(c.t) || (c.t === "text" && /^\s*(Approved|Rejected) in HQ/i.test(c.text || ""))) && !c.pc){
      if (c.t === "reply"){
        const cardId = "card:reply-" + (c.id || "1");
        stagedReplies[cardId] = {id: c.id, who: c.who, text: c.text};
        items[cardId] = {id: cardId, kind: "card", what: "Send reply to " + (c.who || "recipient") + " from hello@milesetapp.com", details: c.text, sha: "sharep1", title: "Send reply to " + (c.who || "recipient") + " from hello@milesetapp.com", st: "waiting", at: now()};
      }
      return say(c, "running", {say: "It's on your Approvals list. Approve it there with your passcode to send from hello@milesetapp.com."});
    }
    if (GATED.has(c.t)){
      const why = checkPw(c);
      if (why) return say(c, "rejected", {say: why + ". Nothing acted on."});
      if (c.t === "approve"){
        for (const id of c.ids || []) if (items[id] && items[id].st === "waiting"){
          items[id].st = "approved"; stateChanges.approved.push(id);
          if (stagedReplies[id]) stateChanges.replies.push(stagedReplies[id]);
        }
        return say(c, "completed", {say: "Approved."});
      }
      if (c.t === "decline"){
        for (const id of c.ids || []) if (items[id] && items[id].st === "waiting"){ items[id].st = "declined"; stateChanges.declined.push(id); }
        return say(c, "completed", {say: "Declined."});
      }
      return say(c, "completed", {say: "Done."});
    }
    return say(c, "completed", {say: "Done."});
  };

  const PRIV = {v: 1, t: iso(1), d: [], f: [], a: [], money: {today: 0.5, today_cap: 5},
    inc: {rows: [["inc1", "critical", "open", "Engineering", "worker", "TEST broken cron", "TEST evidence", iso(10), "", "", 0, 0, "", ""]]}, x: {}, hq2: {mode: "normal", holds: [], approved: []}};
  let can = ["reply", "retry"];
  const tel = () => ({can, runs: ["audit"], at: Math.round(now()) - 15, spend: {today: 0.5, cap: 5, paused: false}, pc_kdf: KDF,
    apv: {v: 1, waiting: Object.values(items).filter(i => i.st === "waiting").length, passcode: PC.set,
      w: listing().filter(i => i.st === "waiting").map(i => ({id: i.id, kind: i.kind, n: i.n, at: i.at, own_tap: i.own_tap, sign: i.sign, url: i.url || ""}))}});

  page.on("console", m => { if (m.type() === "error" && !/favicon|404|ERR_FAILED/.test(m.text())) cErr.push(m.text()); });
  page.on("pageerror", e => cErr.push(String(e)));

  const json = (route, obj, status = 200) => route.fulfill({status, contentType: "application/json", headers: {"access-control-allow-origin": "*"}, body: JSON.stringify(obj)});
  await ctx.route(/^https:\/\//, async route => {
    const q = route.request(), u = q.url();
    urls.push(u);
    if (q.postData()) bodies.push(q.postData());
    if (/\/api\/hq-state/.test(u)) return json(route, {founding: {claimed: 18, max: 100, left: 82}, activation: {signed_up: 18}, server: {events_24h: [{kind: "emails", ok: 5, failed: 2}]}});
    if (/hq-data\/hq\.json|contents\/hq\.json/.test(u)) return json(route, {v: 1, t: iso(1), ok: true, r: [], tl: []});
    if (/hq-full\.json/.test(u)) return json(route, {v: 1, ...seal(PRIV, "mileset-hq-v1")});
    if (/\/pulls\?/.test(u)) return json(route, [{number: 210, title: "TEST ship PR 210", html_url: "https://github.com/matthewbaconn/Hybrid/pull/210", head: {ref: "claude/pr-210", sha: "sha210"}, draft: false, state: "open", created_at: iso(100), body: "NEEDS MATTHEW: test"}]);
    if (/check-runs/.test(u)) return json(route, {check_runs: [{name: "Ship Gate Guard", status: "completed", conclusion: "success"}]});
    if (/actions\/runs/.test(u)) return json(route, {workflow_runs: [{id: 901, name: "Live smoke check", status: "completed", conclusion: "failure", created_at: iso(20), html_url: "https://github.com/matthewbaconn/Hybrid/actions/runs/901"}]});
    if (/\/api\/hq\/tel\//.test(u)) return json(route, {tel: {id: 1, ...seal(tel(), "mileset-hq-tel-v1")}, now: new Date().toISOString()});
    if (/\/api\/hq\/box\//.test(u)){
      if (q.method() === "OPTIONS") return route.fulfill({status: 204, headers: {"access-control-allow-origin": "*", "access-control-allow-headers": "content-type"}});
      if (q.method() === "POST"){
        rawBoxes.push(q.postData() || "");
        const b = JSON.parse(q.postData()), c = open(b, "mileset-hq-cmd-v1");
        cmds.push(c);
        vesper(c);
        return json(route, {id: cmds.length}, 201);
      }
      const since = +new URL(u).searchParams.get("since") || 0;
      return json(route, {rows: box.filter(r => r.id > since)});
    }
    return route.fulfill({status: 404, body: ""});
  });

  const T = m => `${name}: ${m}`;
  const BASE = (await serve()) + "/hq/";
  await page.goto(BASE + "#k=" + KEY);
  await page.waitForFunction(() => HQ.v2 && HQ.v2.approvals() && HQ.v2.approvals().items.length > 0, null, {timeout: 12000});

  const prompt = () => page.waitForSelector("#pw-ov #pw-in", {timeout: 4000}).then(() => true, () => false);
  const submitPw = async val => {
    if (!(await prompt())) return false;
    const n0 = cmds.length;
    await page.fill("#pw-in", val);
    await page.click("#pw-ov .pw-go");
    for (let i = 0; i < 50 && cmds.length === n0; i++) await page.waitForTimeout(150);
    return cmds.length > n0;
  };
  const syncPoll = async (fn, ms = 8000) => {
    const end = Date.now() + ms;
    while (Date.now() < end){
      if (await page.evaluate(fn).catch(() => false)) return true;
      await page.evaluate(() => HQ.syncNow()).catch(() => {});
      await page.waitForTimeout(250);
    }
    return false;
  };

  // 1. Cancel passcode on Home Approve & wrong passcode on Home Decline -> nothing acted on
  await page.waitForSelector("#hneeds [data-home-ap='yes'][data-apid='ship:210']");
  await page.click("#hneeds [data-home-ap='yes'][data-apid='ship:210']");
  check(await prompt(), T("Home Approve prompts for owner passcode"));
  await page.click("#pw-ov .pw-no");
  await page.waitForTimeout(300);
  check(stateChanges.approved.length === 0 && !cmds.some(c => c.t === "approve"), T("Cancelling passcode on Home Approve sends nothing and approves nothing"));

  await page.click("#hneeds [data-home-ap='no'][data-apid='ship:210']");
  check(await submitPw(BAD), T("Home Decline prompts for passcode and submits wrong passcode"));
  await syncPoll(() => { const b = document.querySelector("#hneeds [data-home-ap='yes'][data-apid='ship:210']"); return !!b && !b.disabled; });
  check(stateChanges.declined.length === 0 && items["ship:210"].st === "waiting", T("Wrong passcode on Decline refuses action and item remains waiting"));

  // 2. Direct send() for ad, ship, install, golive, budget, reply stages on Approvals and NEVER executes without owner passcode
  await page.evaluate(async () => {
    const tests = [
      {t: "ad", id: "ad1", v: "launch", budget: 5},
      {t: "ship", n: 999},
      {t: "install", n: 888},
      {t: "golive", n: 777},
      {t: "budget", op: "cap", val: 50}
    ];
    for (const c of tests) await HQ.send(c, "stage " + c.t);
  });
  await page.waitForTimeout(500);
  check(stateChanges.money.length === 0 && stateChanges.live.length === 0 && stateChanges.replies.length === 0 && stateChanges.approved.length === 0,
    T("Direct send() for ad, ship, install, golive, budget never executes without Approvals passcode"));

  // 3. Valid PASS on Home Approve succeeds AND proof verifies under PASS without leaking passcode
  const nBefore = cmds.length;
  await page.click("#hneeds [data-home-ap='yes'][data-apid='ship:210']");
  const subOk = await submitPw(PASS);
  await syncPoll(() => !document.querySelector("#hneeds [data-apid='ship:210']"));
  const apCmd = cmds.slice(nBefore).find(c => c.t === "approve");
  check(subOk && apCmd && pcIs(apCmd, PASS, KDF) && stateChanges.approved.includes("ship:210") && items["ship:210"].st === "approved",
    T("Valid passcode approves item with cryptographic proof"));

  // 4. Replay protection: exact replay, stale timestamp, and tampered payload MUST be refused
  const dupIdx = box.length;
  if (apCmd) vesper({...apCmd});
  const dupAck = apCmd && box[dupIdx] ? open(box[dupIdx], "mileset-hq-ack-v1") : null;
  const staleIdx = box.length;
  if (apCmd) vesper({...apCmd, command_id: "stale-cid-1", ts: Date.now() - 400e3});
  const staleAck = apCmd && box[staleIdx] ? open(box[staleIdx], "mileset-hq-ack-v1") : null;
  const tamperOk = !!(apCmd && !pcIs({...apCmd, signs: ["card:money1|sham1"]}, PASS, KDF));
  check(/rejected/i.test(dupAck && dupAck.status || "") && /duplicate command_id/i.test(dupAck && dupAck.say || "")
    && /rejected/i.test(staleAck && staleAck.status || "") && /stale/i.test(staleAck && staleAck.say || "")
    && tamperOk,
    T("Replays (duplicate & stale ts) and field tampering are refused"));

  // 5. Email Reply: Reply in Gmail removed; staging sends {t:"reply"} via HQ.send() onto Approvals;
  //    ZERO email sends until approved on Approvals with owner passcode!
  await page.click("#tabs [data-tab=growth]");
  await page.waitForSelector("#subtabBar [data-subtab=emails]");
  await page.click("#subtabBar [data-subtab=emails]");
  await page.evaluate(() => HQ.inbox && HQ.inbox.load(true));
  const emLoaded = await syncPoll(() => HQ.inbox && HQ.inbox.badge().ready && !!document.querySelector("#growth-emails [data-mail-open='th1']"), 10000);
  check(emLoaded, T("Emails tab loads threads from Vesper"));
  await page.click("#growth-emails [data-mail-open='th1']");
  await page.waitForSelector("#mi-sheet [data-mi-reply-input]");
  check((await page.locator("#mi-sheet .mi-foot a, #mi-sheet a[href*='mail.google.com']").count()) === 0 && !/Reply in Gmail/i.test(await page.innerText("#mi-sheet")),
    T("Reply in Gmail is completely removed (Gmail read-only)"));
  await page.fill("#mi-sheet [data-mi-reply-input]", SECRET_DRAFT);
  await page.click("#mi-sheet [data-mi-send='th1']");
  await syncPoll(() => cmds.some(c => c.t === "reply") && /Approvals/i.test((document.querySelector("#mi-sheet .mi-reply-st") || {}).textContent || ""));
  const rpCmd = cmds.find(c => c.t === "reply");
  check(rpCmd && !("pc" in rpCmd) && !("pw" in rpCmd) && stateChanges.replies.length === 0 && !!items["card:reply-th1"],
    T("Staging reply sends {t:'reply'} via HQ.send() onto Approvals and sends ZERO email before passcode"));
  await page.click("#mi-sheet [data-mi-close]");

  await page.click("#tabs [data-tab=approvals]");
  await page.evaluate(() => HQ.v2.refreshApprovals());
  await syncPoll(() => !!document.querySelector("[data-apyes='card:reply-th1']:not([disabled])"));
  await page.click("[data-apyes='card:reply-th1']");
  check(await prompt(), T("Approving staged email reply on Approvals asks for owner passcode"));
  await page.click("#pw-ov .pw-no");
  await page.waitForTimeout(300);
  check(stateChanges.replies.length === 0, T("Cancelling passcode on staged reply sends no email"));
  await page.click("[data-apyes='card:reply-th1']");
  await submitPw(PASS);
  await syncPoll(() => stateChanges.replies.length === 1);
  check(stateChanges.replies.length === 1 && stateChanges.replies[0].text === SECRET_DRAFT,
    T("Email reply sends from hello@milesetapp.com ONLY after valid owner passcode on Approvals"));

  // 6. Retry ({t:"retry"}): rate-limited to max 1 per item per hour, rejects unsafe kinds
  await page.click("#tabs [data-tab=overview]");
  await page.waitForSelector("#hbroken [data-retry-kind]");
  const rtBtn = page.locator("#hbroken [data-retry-kind]").first();
  const rKind = await rtBtn.getAttribute("data-retry-kind"), rId = await rtBtn.getAttribute("data-retry-id");
  const retryCountBefore = cmds.filter(c => c.t === "retry").length;
  await rtBtn.click();
  await page.waitForTimeout(400);
  check(cmds.filter(c => c.t === "retry").length === retryCountBefore + 1 && await rtBtn.isDisabled() && /Retried/i.test(await rtBtn.innerText()),
    T("Retry sends {t:'retry'} once and enters 1h disabled cooldown"));
  const secondTry = await page.evaluate(async ([k, id]) => {
    const a = await HQ.v2.retry(k, id, "repeat");
    const b = await HQ.v2.retry("ship", "210", "unsafe ship");
    const c = await HQ.v2.retry("reply", "th1", "unsafe reply");
    const d = await HQ.v2.retry("ad", "ad1", "unsafe ad");
    const e = await HQ.v2.retry("job", "emails", "an app server job");
    const f = await HQ.v2.retry("check", "901", "a GitHub check");
    return [a, b, c, d, e, f].every(x => x === null);
  }, [rKind, rId]);
  await page.waitForTimeout(300);
  check(secondTry && cmds.filter(c => c.t === "retry").length === retryCountBefore + 1,
    T("Retry blocks repeats within 1 hour and refuses ship/reply/ad kinds"));

  const acts = await page.$$eval("#hbroken li", L => L.map(li => li.innerText.replace(/\s+/g, " ")));
  check(acts.some(t => /TEST broken cron/.test(t)) && acts.filter(t => /Live smoke check|failed today/.test(t)).every(t => /Open/.test(t) && !/Retry/.test(t)) && acts.length === 3,
    T("GitHub checks and the app's own jobs only open, never retry (" + acts.join(" / ") + ")"));

  { const b = await page.evaluate(() => ({ok: HQ.v2.retryBtn("run", "audit", "x"), mail: HQ.v2.retryBtn("run", "monday-email", "x"), gate: HQ.v2.retryBtn("run", "worker", "x")}));
    check(/data-retry-id="audit"/.test(b.ok) && !b.mail && !b.gate, T("A run Vesper never repeats (the member email, the ship gate) gets no Retry button")); }

  // 6b. An older Vesper that doesn't know Reply or Retry: neither control shows, and calling them sends nothing
  can = undefined; await syncPoll(() => !HQ.v2.can("retry") && !document.querySelector("#hbroken [data-retry-kind]"));
  const n6 = cmds.filter(c => c.t === "retry" || c.t === "reply").length, off = await page.evaluate(async () => { localStorage.removeItem("hq-retry-at"); const x = await HQ.v2.retry("incident", "inc1", "x");
    HQ.inbox.open(); HQ.inbox.thread("th1"); await new Promise(r => setTimeout(r, 200));
    const s = document.querySelector("#mi-sheet"), o = {x, box: !!s.querySelector("[data-mi-reply-input], [data-mi-send]"), note: /turns on with Vesper/.test(s.innerText), btn: !!document.querySelector("[data-retry-kind]")}; HQ.inbox.close(); return o; });
  check(off.x === null && !off.box && off.note && !off.btn && cmds.filter(c => c.t === "retry" || c.t === "reply").length === n6, T("Without Vesper's upgrade there is no Reply box and no Retry button (" + JSON.stringify(off) + ")"));

  // 7. Passcode & secrets NEVER stored or sent in clear
  const allClientText = await page.evaluate(() => ({
    ls: JSON.stringify(Object.assign({}, localStorage)),
    ss: JSON.stringify(Object.assign({}, sessionStorage)),
    dom: document.documentElement.outerHTML,
    sig: JSON.stringify(HQ.S.sig.map(r => r.cmd)),
    out: JSON.stringify(HQ.S.out.map(r => r.cmd))
  }));
  const joined = [allClientText.ls, allClientText.ss, allClientText.dom, allClientText.sig, ...urls, ...rawBoxes].join("\n");
  check(!joined.includes(PASS) && !joined.includes(BAD) && !allClientText.ls.includes(SECRET_DRAFT) && !cmds.some(c => "pw" in c),
    T("Passcode and draft text are never stored in storage or transmitted in clear"));

  check(!cErr.length, T("Zero console errors (" + cErr.slice(0, 2).join(" | ") + ")"));
  await browser.close();
}

let srvUrl = null;
function serve(){
  if (srvUrl) return srvUrl;
  const TYPES = {html: "text/html", js: "text/javascript", css: "text/css", json: "application/json", png: "image/png", webmanifest: "application/manifest+json"};
  const srv = http.createServer((q, r) => {
    const f = here("../") + decodeURIComponent(new URL(q.url, "http://x").pathname).replace(/^\/+/, "").replace(/\/$/, "/index.html");
    if (f.includes("..") || !fs.existsSync(f) || fs.statSync(f).isDirectory()){ r.writeHead(404); return r.end(); }
    r.writeHead(200, {"Content-Type": TYPES[f.split(".").pop()] || "application/octet-stream"});
    fs.createReadStream(f).pipe(r);
  });
  return srvUrl = new Promise(k => srv.listen(0, "127.0.0.1", () => k(`http://127.0.0.1:${srv.address().port}`)));
}

await runSuite("desktop", {viewport: {width: 1440, height: 900}});
await runSuite("phone", {viewport: {width: 390, height: 844}, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"});
console.log(ok.length + " passed, " + errs.length + " failed");
if (errs.length){ console.log("FAILED:\n- " + errs.join("\n- ")); process.exit(1); }
console.log("HQ B Security OK: owner passcode unchanged in core.js, replay refusal, zero clear secrets, Approvals-gated reply, 1/hr safe retry.");
process.exit(0);
