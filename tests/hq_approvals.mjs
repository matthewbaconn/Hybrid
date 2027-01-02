// HQ Approvals with the owner passcode (hq/core.js askPasscode + sendSigned, hq/v2.js Approvals tab): node tests/hq_approvals.mjs
// Serves the repo on localhost, fakes Vesper's heartbeat, GitHub and the HQ mailbox, and plays Vesper's side of the passcode
// rules (vesper/passcode.py, vesper/hqbox.py) in this file: `pw` rides inside the sealed command, a wrong one is refused in
// plain words, five wrong ones lock it, a locked one is refused even when right.
// Checks: an older Vesper never gets the new read; the Approvals tab shows only a passcode status line (set / not set /
// locked) and no Face ID or passkey setup; Approve asks for the passcode in a prompt (password field, autocomplete off, big
// tap targets); cancelling sends nothing; a wrong passcode says so and nothing runs; Approve all sends ONE `pw`; Decline asks
// too (Dec 4), hold, the lights and a plain typed request need none; saving a key clears the value before the prompt; the passcode and the key are never left in the page,
// storage, a URL or the offline queue; the Ship Gate's Approve goes through the passcode. Everything below is a TEST-ONLY
// fixture with a throwaway passcode; it is never published.
import { chromium } from "playwright";
import { fileURLToPath } from "node:url";
import http from "node:http";
import fs from "node:fs";
import crypto from "node:crypto";
import { testKdf, pcIs, pcShape } from "./hq_pc.mjs";
const here = p => fileURLToPath(new URL(p, import.meta.url)), SHOTS = process.env.SHOTS || "";
if (SHOTS) fs.mkdirSync(SHOTS, {recursive: true});
const errs = [], ok = [], check = (c, what) => { (c ? ok : errs).push(what); if (!c) console.log("FAIL " + what); };
const KEYB = crypto.randomBytes(32), KEY = KEYB.toString("base64url");
const PASS = "test-only-passcode-Zq81", BAD = "test-only-wrong-Zq82", KEYVAL = "TEST-value-123";
const KDF = testKdf();                       // Vesper's public salts for the throwaway passcode (tests/hq_pc.mjs)
const hasPc = c => pcIs(c, PASS, KDF);          // the command carries an answer made with PASS, and never the passcode itself
const seal = (obj, aad) => { const iv = crypto.randomBytes(12), c = crypto.createCipheriv("aes-256-gcm", KEYB, iv); c.setAAD(Buffer.from(aad));
  const ct = Buffer.concat([c.update(JSON.stringify(obj)), c.final(), c.getAuthTag()]); return {iv: iv.toString("base64url"), ct: ct.toString("base64url")}; };
const open = (env, aad) => { const b = Buffer.from(env.ct, "base64url"), d = crypto.createDecipheriv("aes-256-gcm", KEYB, Buffer.from(env.iv, "base64url")); d.setAAD(Buffer.from(aad)); d.setAuthTag(b.subarray(b.length - 16));
  return JSON.parse(Buffer.concat([d.update(b.subarray(0, b.length - 16)), d.final()]).toString()); };
const sha = x => crypto.createHash("sha256").update(x).digest();
const iso = m => new Date(Date.now() - m * 60000).toISOString().slice(0, 19) + "Z";

// ---- Vesper's side, as in vesper/approvals.py and vesper/passcode.py ----
const OWN = /\$\s*\d|\bspend|\bpay(ment)?\b|\bbuy\b|\bdelete|\bpost(s|ing)?\b|\bpublish/i;
const now = () => Date.now() / 1000;
const GATED_FREE = ["install", "hold", "read", "defer", "text", "focus", "agenda", "block", "agent", "capture", "rollback"];   // Dec 4: only approvals ask
function freshItems(){ const t = now() - 600;
  return {"install:367": {id: "install:367", kind: "install", n: 367, sha: "aaa367", title: "TEST Vesper upgrade: approvals", st: "waiting", at: t},
    "ship:190": {id: "ship:190", kind: "ship", n: 190, sha: "bbb190", title: "TEST HQ change that needs you", st: "waiting", at: t + 1},
    "card:ab12": {id: "card:ab12", kind: "card", what: "restart the Mac worker", details: "TEST details", sha: "ccc", title: "restart the Mac worker", st: "waiting", at: t + 2},
    "card:cd34": {id: "card:cd34", kind: "card", what: "spend $20 on a TEST ad", details: "", sha: "ddd", title: "spend $20 on a TEST ad", st: "waiting", at: t + 3},
    "ship:192": {id: "ship:192", kind: "ship", n: 192, sha: "eee192", title: "TEST gate change", st: "waiting", at: t + 4},
    "golive:300": {id: "golive:300", kind: "golive", n: 300, sha: "fff300", title: "TEST rest-day card", st: "waiting", at: t + 5,
      details: "TEST The Today screen shows a rest-day card. Members see it on rest days. To undo it, say undo 300.", shots: ["mobile", "desktop"]},
    "golive:301": {id: "golive:301", kind: "golive", n: 301, sha: "fff301", title: "TEST food tab", st: "waiting", at: t + 6,
      details: "TEST A second public change. To undo it, say undo 301.", shots: ["mobile", "desktop"]}}; }
const PVJPG = "data:image/jpeg;base64," + fs.readFileSync(here("label.jpg")).toString("base64");   // stands in for the gate's preview
const ownTap = it => it.kind === "card" && OWN.test((it.what || "") + "\n" + (it.details || ""));
const lineOf = it => it.id + "|" + (it.sha || "");
const hhmm = s => new Date(s * 1000).toLocaleTimeString([], {hour: "2-digit", minute: "2-digit", hour12: false});

async function run(){
  const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
  const browser = await chromium.launch(), ctx = await browser.newContext({viewport: {width: 390, height: 844}, deviceScaleFactor: 2, userAgent: IPHONE});
  const page = await ctx.newPage(), cmds = [], box = [], cErr = [], urls = [], bodies = [];
  const PC = {set: true, fails: 0, locked: 0};                    // Vesper's passcode state (vesper/passcode.py)
  let apv = false, items = freshItems(), keysSaved = [], listed = [], newer = {}, noList = false, longSay = "", dropBox = 0, dropCode = 0, dropped = [];
  // Jan 1, 2027 ("it's just stuck on approving"): as on the live mailbox, hours of older answers sit in front of the ones to
  // this page (1,160 that morning), a read gives 50 at a time, and the heartbeat is the newest row when the page opens.
  const OLD = 1200, oldRow = {d: "out", cid: null, ...seal({command_id: "someone-else", status: "completed", say: "old"}, "mileset-hq-ack-v1")};
  const mail = since => [...Array.from({length: Math.max(0, OLD - 1 - since)}, (_, i) => ({id: since + i + 1, ...oldRow})).slice(0, 50), ...box.filter(r => r.id > since)].slice(0, 50);
  const say = (c, st, extra) => box.push({id: OLD + box.length + 1, d: "out", cid: c.command_id + ":" + box.length, ...seal({command_id: c.command_id, status: st, ...extra}, "mileset-hq-ack-v1")});
  const listing = () => Object.values(items).map(it => ({...it, own_tap: ownTap(it), sign: lineOf(it), upd: it.upd || it.at})).sort((a, b) => a.at - b.at);
  // passcode.check(): not set refuses; locked refuses even a right one; no or malformed answer doesn't count; a wrong
  // answer counts, five lock; a right one clears. Dec 3: HQ sends pc = {m, r} (made in the browser), never the passcode.
  function checkPw(c){ if (!PC.set) return "No passcode is set. Set it over SSH first";
    if (PC.locked > now()) return "The passcode is locked until " + hhmm(PC.locked);
    if ("pw" in c) return "The passcode itself was sent";
    if (!pcShape(c) || pcShape(c) === "bad") return "The passcode is needed for this";
    if (!hasPc(c)){ if (++PC.fails >= 5){ PC.fails = 0; PC.locked = now() + 900; return "That passcode isn't right. Too many wrong tries: locked until " + hhmm(PC.locked); } return "That passcode isn't right"; }
    PC.fails = 0; return ""; }
  const vesper = c => {
    if (c.t === "read" && c.q === "approvals" && noList) return;          // too big for the mailbox: no answer ever lands
    if (c.t === "read" && c.q === "approvals") return say(c, "completed", {result: {title: "Approvals", lines: [], items: listing(), passcode: {set: PC.set, locked_until: PC.locked > now() ? PC.locked : 0, ...(PC.set ? {kdf: KDF} : {})},
      inbox: [{id: "n2", at: now() - 60, text: "TEST budget stop <b>bold</b>", kind: "budget", urgent: true, unread: true, tg: false},
              {id: "n1", at: now() - 600, text: "TEST installed #360\nline two", kind: "upgrade", urgent: false, unread: false, tg: false}]}});
    if (c.t === "read" && c.q === "preview"){ const it = items[c.id];
      return say(c, "completed", {result: it && it.kind === "golive" && it.st === "waiting" && (it.shots || []).includes(c.v) ? {img: PVJPG, v: c.v} : {none: "no preview of that kind for this change"}}); }
    if (c.t === "read") return say(c, "completed", {result: {title: "Finance", lines: ["burn"]}});
    if (c.t === "decline"){ const why = checkPw(c); if (why) return say(c, "rejected", {say: why + ". Nothing was declined."}); for (const i of c.ids || []) if (items[i] && items[i].st === "waiting") Object.assign(items[i], {st: "declined", upd: now(), via: "HQ"}); return say(c, "completed", {say: "Declined 1. Nothing ran."}); }
    if (c.t === "approve"){ const chosen = (c.ids || []).map(i => items[i]);
      if (!chosen.length || chosen.some(x => !x || x.st !== "waiting")) return say(c, "rejected", {say: "One of those is no longer on the list. Nothing ran."});
      if (chosen.length > 1 && chosen.some(ownTap)) return say(c, "rejected", {say: "Money, public posts and deletes need their own tap. Nothing ran."});
      if (JSON.stringify([...(c.signs || [])].sort()) !== JSON.stringify(chosen.map(lineOf).sort())) return say(c, "rejected", {say: "This was just updated. Look again and tap Approve. Nothing was approved yet."});
      const why = checkPw(c); if (why) return say(c, "rejected", {say: why + ". Nothing ran."});
      if (chosen.length === 1 && newer[chosen[0].id]){ const x = chosen[0]; Object.assign(x, newer[x.id], {upd: now(), note: "This was just updated. Look again and tap Approve."}); delete newer[x.id];
        return say(c, "failed", {say: "#" + x.n + ": This was just updated. Look again and tap Approve. Nothing was approved yet."}); }
      for (const x of chosen) Object.assign(x, {st: "approved", upd: now(), via: "HQ, passcode"});
      return say(c, "completed", {say: "Approved " + chosen.length + "." + longSay}); }
    // Dec 6: without a passcode answer, Vesper puts a gated command on the Approvals list (vesper/hqbox.py to_approvals)
    if ((c.t === "addkey" || !GATED_FREE.includes(c.t) || (c.t === "text" && /^\s*((Approved|Rejected) in HQ\s*:|green\s*-?\s*light\b)/i.test(c.text || ""))) && !c.pc){ listed.push({t: c.t, name: c.name}); return say(c, "running", {say: "It's on your Approvals list. Approve it there with your passcode and it runs."}); }
    if (c.t === "addkey"){ const why = checkPw(c); if (why) return say(c, "rejected", {say: why + ". Nothing was saved."}); keysSaved.push(c.name); return say(c, "completed", {say: c.name + " added. Vesper uses it from now on."}); }
    if (!GATED_FREE.includes(c.t)){ const why = checkPw(c); if (why) return say(c, "rejected", {say: why + ". Nothing ran."}); return say(c, "completed", {say: "Done."}); }
    say(c, "completed", {say: "Done."}); };
  const tel = () => ({at: Math.round(now()) - 20, spend: {today: 0.5, cap: 5, limit: 5, paused: false, reason: "", month: 3, month_cap: 17}, ...(apv && PC.set ? {pc_kdf: KDF} : {}), ...(apv ? {apv: {v: 1, waiting: listing().filter(i => i.st === "waiting").length, passcode: PC.set,
    w: listing().filter(i => i.st === "waiting").map(i => ({id: i.id, kind: i.kind, n: i.n, at: i.at, own_tap: i.own_tap, sign: i.sign, url: i.kind === "card" || i.n === 392 ? "" : "https://github.com/x/y/pull/" + i.n}))}} : {}),
    // the heartbeat's own list of changes (vesper/hqfloor.py pipe_compact), which HQ takes a card's name from
    pipe: [{n: 392, r: "vesper", t: "TEST later upgrade", st: "Awaiting Telegram Tap"}, {n: 386, r: "app", t: "TEST another repo's 386", st: "Open"},
      {n: 227, r: "app", t: "NEEDS MATTHEW: TEST HQ half of a pair", st: "Awaiting Telegram Tap"}]});
  const PRIV = {v: 1, t: iso(1), d: [], f: [], a: [], money: {today: 0.5, today_cap: 5}, inc: {rows: []}, x: {}, hq2: {mode: "normal", holds: [], approved: []}};
  const PULLS = [{number: 192, title: "TEST gate change", html_url: "https://github.com/matthewbaconn/Hybrid/pull/192", head: {ref: "claude/gate", sha: "eee192"}, draft: false, state: "open",
    created_at: iso(300), merged_at: null, body: "NEEDS MATTHEW: changes how approvals work.\n\nMore."}];
  page.on("console", m => { if (m.type() === "error" && !/favicon|404|ERR_FAILED/.test(m.text())) cErr.push(m.text()); }); page.on("pageerror", e => cErr.push(String(e)));
  const json = (route, obj, status = 200) => route.fulfill({status, contentType: "application/json", headers: {"access-control-allow-origin": "*"}, body: JSON.stringify(obj)});
  const routes = async route => { const q = route.request(), u = q.url(); urls.push(u); if (q.postData()) bodies.push(q.postData());
    if (/\/api\/hq-state/.test(u)) return json(route, {error: "not here"}, 404);
    if (/hq-data\/hq\.json|contents\/hq\.json/.test(u)) return json(route, {v: 1, t: iso(1), ok: true, r: [], tl: []});
    if (/hq-full\.json/.test(u)) return json(route, {v: 1, ...seal(PRIV, "mileset-hq-v1")});
    if (/\/pulls\?/.test(u)) return json(route, PULLS);
    if (/check-runs/.test(u)) return json(route, {check_runs: [{name: "Ship Gate Guard", status: "completed", conclusion: "success"}]});
    if (/actions\/runs/.test(u)) return json(route, {workflow_runs: []});
    if (/\/api\/founding/.test(u)) return json(route, {left: 80, max: 100, members: 20});
    if (/\/api\/me$/.test(u)) return json(route, {error: "no"}, 401);
    if (/\/api\/hq\/tel\//.test(u)) return json(route, {tel: {id: OLD, ...seal(tel(), "mileset-hq-tel-v1")}, now: new Date().toISOString()});
    if (/\/api\/hq\/box\//.test(u)){
      if (q.method() === "OPTIONS") return route.fulfill({status: 204, headers: {"access-control-allow-origin": "*", "access-control-allow-headers": "content-type"}});
      if (q.method() === "POST"){ const b = JSON.parse(q.postData());
        if (dropBox > 0){ dropBox--; dropped.push(b.cid); return dropCode ? json(route, {error: "busy"}, dropCode) : route.abort(); }   // Dec 6: a lost request
        if (cmds.some(x => x.command_id === b.cid)) return json(route, {id: 1, dup: true});      // the mailbox stores an id once
        const c = open(b, "mileset-hq-cmd-v1"); cmds.push(c); vesper(c); return json(route, {id: OLD + box.length}, 201); }
      const since = +new URL(u).searchParams.get("since") || 0; return json(route, {rows: mail(since)}); }
    return route.fulfill({status: 404, body: ""}); };
  await ctx.route(/^https:\/\//, routes);
  const base = await serve(), BASE = base + "/hq/";
  const txt = s => page.innerText(s).catch(() => ""), shot = n => SHOTS ? page.screenshot({path: `${SHOTS}/approvals-${n}.png`, fullPage: true}) : null;
  const wait = (fn, arg, ms) => page.waitForFunction(fn, arg, {timeout: ms || 9000}).catch(() => {});
  const sync = () => page.evaluate(() => HQ.syncNow());
  const settle = async (fn, arg, ms) => { const end = Date.now() + (ms || 20000); while (Date.now() < end){ if (await page.evaluate(fn, arg).catch(() => false)) return true; await sync(); await page.waitForTimeout(500); } return false; };   // polls the mailbox until fn is true (or ms pass)
  const apReads = () => cmds.filter(c => c.t === "read" && c.q === "approvals").length;
  const prompt = () => page.waitForSelector("#pw-ov #pw-in", {timeout: 4000}).then(() => true, () => false);
  // types the passcode and confirms, then waits until the sealed command has reached the mailbox (HQ derives the answer
  // with PBKDF2 first, so the command lands a moment after the tap)
  const answer = async v => { if (!(await prompt())) return false; const n = cmds.length; await page.fill("#pw-in", v); await page.click("#pw-ov .pw-go");
    for (let i = 0; i < 40 && cmds.length === n; i++) await page.waitForTimeout(150); return true; };
  const promptGone = async () => (await page.locator("#pw-ov").count()) === 0;
  // everything the page keeps: storage, the in-memory command lists, the whole document
  const leftover = s => page.evaluate(s => JSON.stringify(Object.assign({}, localStorage)) + JSON.stringify(Object.assign({}, sessionStorage)) + JSON.stringify(HQ.S.sig.map(r => r.cmd)) + JSON.stringify(HQ.S.out)
    + JSON.stringify(HQ.S.out.map(r => r.cmd)) + document.documentElement.outerHTML + [...document.querySelectorAll("input")].map(i => i.value).join("|"), s);
  const clean = async (what, ...vals) => { const t = await leftover(); return vals.every(v => !t.includes(v)); };

  // 1. unlock; an older Vesper (no approvals in its heartbeat) never gets the new read
  await page.goto(BASE + "#k=" + KEY); await page.reload(); await page.waitForSelector("#tabs [data-tab=approvals]");
  check(await page.locator("#tabs [role=tab]").count() === 6, "six tabs, Approvals among them");
  await page.click("#tabs [data-tab=approvals]"); await page.waitForTimeout(1500);
  check(/turns on once the Vesper upgrade/.test(await txt("#t-approvals")) && apReads() === 0, "older Vesper: the tab says what it waits for and sends Vesper nothing new");

  // 2. the upgrade is in: the list arrives with a passcode status line and no Face ID / passkey setup anywhere
  apv = true; await sync();
  await wait(() => /TEST Vesper upgrade/.test(document.querySelector("#t-approvals").textContent));
  const t0 = await txt("#t-approvals");
  check(apReads() >= 1 && /TEST Vesper upgrade/.test(t0) && /restart the Mac worker/.test(t0) && /Its own tap/i.test(t0), "the list shows installs, changes and cards; the money card is marked its own tap");
  check(/Approvals( \(7\)|\s*7\b)/.test(await txt("#tabs")) && await page.locator("#tabs [data-tab=approvals] b.tn").getAttribute("aria-label") === "7 waiting", "the tab shows how many wait (a corner badge on a phone)");
  check(/Goes live when you approve #300/i.test(t0) && await page.isVisible("[data-apid='golive:300'] p.live")
    && /To undo it, say undo 300/.test(await txt("[data-apid='golive:300'] p.live")) && await page.locator("[data-apid='golive:300'] details").count() === 0,
    "a public change shows its plain-language description in full, with how to undo it");
  await wait(() => document.querySelectorAll("[data-apid='golive:300'] .shots img").length === 2, null, 8000);
  { const alts = await page.locator("[data-apid='golive:300'] .shots img").evaluateAll(a => a.map(i => i.alt + "|" + (i.naturalWidth > 0) + "|" + i.src.slice(0, 23)));
    const pvReads = cmds.filter(c => c.t === "read" && c.q === "preview");
    check(alts.length === 2 && alts.every(a => /\|true\|data:image\/jpeg;base64,/.test(a)) && /phone/.test(alts[0]) && /computer/.test(alts[1])
      && pvReads.length === 2 && pvReads.every(c => c.id === "golive:300") && await page.locator("[data-apid='ship:190'] .shots").count() === 0,
      "a public change shows its phone and desktop previews next to the description (read through the mailbox)");
    // Dec 7 (Matthew: "it's showing that vespers mailbox is full"): only the top public change reads its pictures by
    // itself; the next one waits for "Show preview", and nothing is read again on its own over time
    await page.waitForTimeout(2500);
    check(cmds.filter(c => c.t === "read" && c.q === "preview").length === 2 && await page.locator("[data-apid='golive:301'] .shots").count() === 0
      && /Show preview/.test(await txt("[data-apid='golive:301'] [data-appv]")),
      "a second public change shows a Show preview button and reads nothing from Vesper's mailbox until tapped");
    await page.click("[data-apid='golive:301'] [data-appv]");
    await wait(() => document.querySelectorAll("[data-apid='golive:301'] .shots img").length === 2, null, 8000);
    check(cmds.filter(c => c.t === "read" && c.q === "preview" && c.id === "golive:301").length === 2, "tapping Show preview reads that change's two pictures once");
    const stored = await page.evaluate(() => JSON.stringify(Object.assign({}, localStorage)));
    check(!/data:image\/jpeg/.test(stored), "the preview pictures are never stored on the device"); }
  { const ap = await page.innerText("#t-approvals");
    check(await page.locator("#pcstate").count() === 0 && !/Face ID|passkey|Windows Hello|QR code|Set up|Add this/i.test(ap) && await page.locator("#faceid, [data-ap=enroll], [data-ap=enroll2], [data-aprm], #ap-dev").count() === 0,
      "Approvals is only the list once a passcode is set: no passcode card, Face ID card, passkey list, QR flow or setup button");
    check(!(await page.isDisabled("[data-ap=all]")) && /Approve all 6? ?with passcode|Approve all \d+ with passcode/.test(await txt("[data-ap=all]")), "Approve all is on when a passcode is set"); }
  check(await page.locator("[data-apsel='card:cd34']").count() === 0 && await page.locator("[data-apsel='install:367']").count() === 1, "the money card has no checkbox (never in a batch)");
  await shot("1-list");
  { check(await page.locator("#t-approvals #inbox").count() === 0, "Approvals is only the list to approve: Vesper's messages are not repeated there");
    await page.click("#tabs [data-tab=overview]"); await page.waitForTimeout(200);
    check(/Vesper: TEST budget stop <b>bold<\/b>/.test(await txt("#hlook")) && !/<b>bold/.test(await page.innerHTML("#hlook")), "an urgent new message from Vesper shows in Home's Needs a look");
    await page.evaluate(() => HQ.v2.goTo("#passcode")); await page.waitForSelector("#pcstate"); check(/Passcode set/.test(await txt("#pcstate")), "Behind the scenes says a passcode is set");
    await page.evaluate(() => HQ.v2.goTo("#inbox")); await page.waitForSelector("#t-system #inbox");
    { const ib = await page.textContent("#t-system #inbox").catch(() => "")   /* Dec 31: on the Activity log page */, raw = await page.innerHTML("#t-system #inbox").catch(() => "");
      check(/From Vesper/.test(ib) && /TEST budget stop <b>bold<\/b>/.test(ib) && !/<b>bold/.test(raw) && /Urgent/.test(ib) && /New/.test(ib) && /TEST installed #360/.test(ib),
        "From Vesper: Vesper's messages show on the Activity log page, urgent and new marked, text never run as HTML"); }
    check(await page.evaluate(() => !Object.keys(localStorage).some(k => /TEST budget stop/.test(localStorage.getItem(k) || ""))), "From Vesper is never written to this device's storage");
    await page.click("#tabs [data-tab=overview]"); await page.waitForTimeout(200); check(!/TEST budget stop/.test(await txt("#hlook")), "once he has read it, Home stops pointing at it");
    await page.click("#tabs [data-tab=approvals]"); await page.waitForTimeout(200); }

  // 3. one Approve: the prompt appears; cancelling sends nothing; a wrong passcode is said plainly and nothing runs
  const n0 = cmds.length; await page.click("[data-apyes='install:367']");
  check(await prompt(), "Approve opens the passcode prompt");
  { const f = await page.evaluate(() => { const i = document.querySelector("#pw-in"), r = x => Math.round(x.getBoundingClientRect().height), d = document.querySelector("#pw-ov [role=dialog]");
      return {type: i.type, ac: i.autocomplete, aria: i.getAttribute("aria-label"), im: i.getAttribute("inputmode"), h: r(i), bh: [...document.querySelectorAll("#pw-ov button")].map(r), modal: d && d.getAttribute("aria-modal"), focus: document.activeElement === i}; });
    check(f.type === "password" && f.ac === "off" && f.im === "text" && !!f.aria && f.modal === "true" && f.focus, "the prompt is a modal with a password field (autocomplete off, inputmode text, aria label) that has focus");
    check(f.h >= 44 && f.bh.length === 2 && f.bh.every(h => h >= 44), "big tap targets on the prompt (" + f.h + "px field, " + f.bh.join("/") + "px buttons)"); }
  await shot("2-prompt");
  await page.click("#pw-ov .pw-no"); await page.waitForTimeout(400);
  check(await promptGone() && !cmds.slice(n0).some(c => c.t === "approve") && items["install:367"].st === "waiting", "Cancel closes the prompt and sends nothing");
  await page.waitForSelector("[data-apyes='install:367']:not([disabled])");
  await page.click("[data-apyes='install:367']"); await page.fill("#pw-in", BAD); await page.click("#pw-ov .pw-go");
  await wait(() => /isn't right/.test(document.querySelector("#toast").textContent) || /isn't right/.test((document.querySelector("#apres") || {}).textContent || ""), null, 12000);
  await settle(() => /isn't right/.test((document.querySelector("#apres") || {}).textContent || ""));
  check(/isn't right/.test(await txt("#toast") + await txt("#apres")) && items["install:367"].st === "waiting", "a wrong passcode says so in plain words (Vesper's reply) and nothing ran");
  check(await promptGone() && await clean("wrong", BAD), "the wrong passcode is gone from the page, storage and memory as soon as it was sent");
  await page.waitForTimeout(2500); await sync(); await wait(() => !document.querySelector("[data-apyes='install:367']").disabled);
  const a1 = cmds.length; await page.click("[data-apyes='install:367']"); await answer(PASS);
  await settle(() => /HQ, passcode/.test((document.querySelector("#apv") || {}).textContent || ""));
  { const c = cmds.slice(a1).find(x => x.t === "approve");
    check(c && hasPc(c) && c.ids.join() === "install:367" && items["install:367"].st === "approved", "the right passcode becomes an answer for this exact command (never the passcode itself) and Vesper approves");
    check(!(await page.evaluate(() => /"pw"/.test(JSON.stringify(HQ.S.sig.map(r => Object.keys(r.cmd || {})))))), "the page's copy of the command never holds the passcode");
    check(await promptGone() && await clean("right", PASS), "the passcode is not left in the page, any field, storage or the offline queue after approving"); }

  // 4. Approve all: one prompt, one pw, installs + changes + ordinary cards, never the money card
  await page.waitForTimeout(2500); await sync(); await wait(() => !document.querySelector("[data-ap=all]").disabled);
  // Dec 7: the earlier single approval leaves "Approved 1." on the tab, so wait for a NEW answer, not any "Approved n"
  // (on a slow runner the old line matched at once and the check below read it before Vesper's answer landed)
  const apSay = () => ((document.querySelector("#apres") || {}).textContent || "").split(" · ")[0].trim(), r0 = await page.evaluate(apSay);
  const b0 = cmds.length; await page.click("[data-ap=all]");
  check(await prompt(), "Approve all opens one passcode prompt"); await answer(PASS);
  await settle(r0 => { const t = ((document.querySelector("#apres") || {}).textContent || "").split(" · ")[0].trim(); return /Approved \d/.test(t) && t !== r0; }, r0);
  { const all = cmds.slice(b0).filter(c => c.t === "approve");
    check(all.length === 1 && hasPc(all[0]) && !all[0].ids.includes("card:cd34") && all[0].ids.includes("ship:190") && all[0].ids.includes("card:ab12"), "Approve all sends ONE approve command with ONE passcode answer, money card left out (" + all.map(c => c.ids.join(", ")).join(" | ") + ")");
    check(all[0] && all[0].ids.join() === "ship:190,ship:192,card:ab12,golive:300,golive:301", "Approve all sends app changes first, then Vesper upgrades, then asks, then go-lives (" + (all[0] ? all[0].ids.join(", ") : "none") + ")");
    check(items["card:cd34"].st === "waiting" && items["ship:190"].st === "approved", "Vesper accepted it; the money card still waits");
    check(await clean("all", PASS), "nothing of the passcode is left after Approve all"); }
  check(/Settled in the last two days/i.test(await txt("#apv")) && /HQ, passcode/.test(await txt("#apv")), "settled items show who approved and how");
  check(/Approved 5/.test(await txt("#apres")), "Vesper's answer stays on the tab after Approve all (" + (await txt("#apres")).slice(0, 60) + ")");

  // 5. the money card on its own; then Decline needs the passcode too (Dec 4: approving OR rejecting)
  await page.click("[data-apyes='card:cd34']"); await answer(PASS); await page.waitForTimeout(900);
  { const one = cmds.filter(c => c.t === "approve").pop(); check(one && one.ids.length === 1 && one.ids[0] === "card:cd34" && hasPc(one) && items["card:cd34"].st === "approved", "a money card is approved on its own tap, with the passcode"); }
  items["ship:192"] = {...freshItems()["ship:192"]};                  // Approve all took it; bring it back to test Decline
  await page.evaluate(() => HQ.v2.refreshApprovals());
  await settle(() => { const b = document.querySelector("[data-apno='ship:192']"); return !!b && !b.disabled; });
  await page.click("[data-apno='ship:192']"); await page.waitForTimeout(100);
  check(!cmds.some(c => c.t === "decline"), "one tap arms Decline; nothing is sent yet");
  await page.click("[data-apno='ship:192']"); check(await prompt(), "the second tap on Decline asks for the passcode");
  await page.click("#pw-ov .pw-no"); await page.waitForTimeout(500);
  check(!cmds.some(c => c.t === "decline") && items["ship:192"].st === "waiting", "cancelling the Decline prompt declines nothing");
  await settle(() => { const b = document.querySelector("[data-apno='ship:192']"); return !!b && !b.disabled; });
  await page.click("[data-apno='ship:192']"); await page.waitForTimeout(100); await page.click("[data-apno='ship:192']"); await answer(PASS); await page.waitForTimeout(800);
  { const dc = cmds.find(c => c.t === "decline");
    check(dc && !("pw" in dc) && hasPc(dc) && dc.ids[0] === "ship:192" && items["ship:192"].st === "declined" && await promptGone() && await clean("decline", PASS),
          "with the passcode, Decline carries an answer bound to that item (never the passcode itself) and Vesper declines it"); }
  { const s0 = cmds.length; await page.evaluate(() => HQ.send({t: "hold", n: 77}, "hold 77")); await page.waitForTimeout(500);
    check(await promptGone() && cmds.slice(s0).some(c => c.t === "hold" && !("pw" in c) && !("pc" in c)), "hold needs no passcode (a stop always works)"); }
  // Dec 4: the lights and every other non-approval change go out with no prompt and no answer
  { const s0 = cmds.length, a0 = await page.evaluate(() => document.querySelectorAll("#pw-ov").length);
    await page.evaluate(() => HQ.send({t: "text", text: "From HQ, for the Govee lights (control_govee): turn the lights off."}, "Govee lights off")); await page.waitForTimeout(600);
    const g = cmds.slice(s0).find(c => c.t === "text");
    check(g && /control_govee/.test(g.text) && !("pc" in g) && !("pw" in g) && await promptGone() && a0 === 0, "a lights command goes out at once: no passcode prompt, no passcode answer"); }

  // 5b. Dec 6 (Matthew: "i tried to approve 447 and it said That didn't reach Vesper"): a dropped request is sent again,
  // the same sealed command with the same id, so one network blip doesn't lose his approval; three in a row say so plainly
  items["install:447"] = {id: "install:447", kind: "install", n: 447, sha: "abc447", title: "TEST retry", st: "waiting", at: now() - 5};
  await page.evaluate(() => HQ.v2.refreshApprovals()); await settle(() => { const b = document.querySelector("[data-apyes='install:447']"); return !!b && !b.disabled; });
  dropBox = 1; dropCode = 0; dropped.length = 0; await page.click("[data-apyes='install:447']"); await answer(PASS);
  for (let i = 0; i < 40 && items["install:447"].st !== "approved"; i++) await page.waitForTimeout(500);
  { const ap = cmds.filter(c => c.t === "approve" && c.ids[0] === "install:447");
    check(dropped.length === 1 && ap.length === 1 && dropped[0] === ap[0].command_id && items["install:447"].st === "approved" && hasPc(ap[0]),
      "a dropped approval is resent once with the same id and goes through (approved once)"); }
  items["install:448"] = {id: "install:448", kind: "install", n: 448, sha: "abc448", title: "TEST busy", st: "waiting", at: now() - 5};
  await page.evaluate(() => HQ.v2.refreshApprovals()); await settle(() => { const b = document.querySelector("[data-apyes='install:448']"); return !!b && !b.disabled; });
  dropBox = 3; dropCode = 0; dropped.length = 0; await page.click("[data-apyes='install:448']"); await answer(PASS);
  await settle(() => /didn't reach Vesper \(no connection\)/.test(document.querySelector("#toast").textContent), null, 20000);
  check(dropped.length === 3 && items["install:448"].st === "waiting" && /Nothing was approved/.test(await txt("#toast")),
    "three failed tries: HQ says plainly it didn't get through, and nothing is approved");
  dropBox = 0; dropCode = 0; delete items["install:448"]; delete items["install:447"]; await page.evaluate(() => HQ.v2.refreshApprovals());

  // 6. add a key (Dec 6: no prompt here; Vesper puts it on the Approvals list, where the passcode is asked); the value
  // leaves the screen at once and never stays on the device
  await page.evaluate(() => HQ.v2.goTo("#addkey")); await page.waitForSelector("#ap-kname");       // Dec 31: on Behind the scenes, Passcode and keys
  await page.fill("#ap-kname", "meta_ads_token"); await page.fill("#ap-kval", KEYVAL);
  await page.click("[data-ap=addkey]"); check(!(await prompt()), "saving a key doesn't ask for the passcode here (only Approvals does)");
  check(await page.inputValue("#ap-kval") === "" && !(await page.evaluate(() => document.documentElement.outerHTML)).includes("TEST-value-123"), "the key's value is off the screen once it's sent");
  await page.waitForTimeout(600);
  { const ak = cmds.find(c => c.t === "addkey");
    check(ak && ak.name === "META_ADS_TOKEN" && ak.value === KEYVAL && !("pc" in ak) && !("pw" in ak) && listed.some(x => x.name === "META_ADS_TOKEN") && !keysSaved.includes("META_ADS_TOKEN"),
      "Add a key: the name goes upper-case, the sealed command carries the value and no passcode, and it waits on the Approvals list instead of being saved");
    check(await clean("key", KEYVAL, PASS), "the key's value is never kept on the device");
    check(!(await page.evaluate(() => HQ.S.out.some(r => /approve|addkey|decline/.test(r.cmd && r.cmd.t)))), "approvals never enter the offline queue"); }
  await page.click("#tabs [data-tab=approvals]"); await page.waitForTimeout(300);

  // 7. Dec 6 (Matthew: "the only thing that needs my passcode in the hq is the approvals, nothing else"): outside the
  // Approvals list nothing asks: SHIP IT, a hold release, a greenlight, a member action, raising the cap and an approval
  // echo go out with no prompt and no answer, and Vesper lists them for his passcode
  for (const [cmd, what] of [[{t: "ship", n: 501}, "SHIP IT"], [{t: "unhold", n: 501}, "releasing a hold"], [{t: "greenlight", n: 11}, "a greenlight"],
                             [{t: "member", act: "reset", uid: "u1", who: "Ana"}, "a member action"], [{t: "budget", op: "cap", val: 9}, "raising the spend cap"],
                             [{t: "text", text: "Approved in HQ: TEST the email to Casey [card:ab12]"}, "an approval card's echo"]]){
    const s0 = cmds.length, l0 = listed.length; await page.evaluate(c => HQ.send(c, "TEST"), cmd); await page.waitForTimeout(500);
    const c = cmds.slice(s0).find(x => x.t === cmd.t);
    check(c && !("pc" in c) && !("pw" in c) && await promptGone() && listed.length === l0 + 1, what + " asks for no passcode outside Approvals; Vesper lists it there"); }
  { const s0 = cmds.length; await page.evaluate(() => HQ.send({t: "text", text: "TEST hello vesper"}, "Tell Vesper hello")); await page.waitForTimeout(600);
    const c = cmds.slice(s0).find(x => x.t === "text");
    check(c && !("pc" in c) && !("pw" in c) && await promptGone(), "a plain typed request goes out with no passcode prompt"); }

  // 8. a NEEDS MATTHEW change is approved from Approvals with the passcode. Dec 6 (Matthew: "why is there another ship gate box
  // in the home section on hq?"): with the Approvals tab on, Home no longer repeats the old Ship Gate card.
  items["ship:192"] = {...freshItems()["ship:192"]}; await page.waitForTimeout(1500); await page.evaluate(() => HQ.v2.refreshApprovals());
  await wait(() => (HQ.v2.approvals() || {items: []}).items.some(i => i.id === "ship:192" && i.st === "waiting"));
  await page.click("#tabs [data-tab=overview]"); await page.waitForTimeout(500);
  check(!(await page.locator("#gate").count()), "Home has no second Ship Gate box once the Approvals tab is on (Approvals is the one list)");
  await page.click("#tabs [data-tab=approvals]"); await page.waitForSelector("[data-apyes='ship:192']:not([disabled])");
  const g0 = cmds.length, yes = "[data-apyes='ship:192']";
  noList = true;              // Dec 2, 10:23 PM: the list asked for after his tap is slow (here it never comes), so the one on screen is from before it
  await page.click(yes); await answer(PASS); await page.waitForTimeout(1200);
  const ga = cmds.slice(g0).find(c => c.t === "approve" || c.t === "ship");
  check(ga && ga.t === "approve" && ga.ids[0] === "ship:192" && hasPc(ga) && items["ship:192"].st === "approved", "Approve on a NEEDS MATTHEW change goes through the passcode, not a bare SHIP IT");
  await settle(() => !HQ.S.sig.some(r => r.op === "approve" && !HQ.FINAL.includes(r.st)));
  await page.click("#tabs [data-tab=approvals]"); await page.waitForTimeout(300);
  { const L = await page.evaluate(() => HQ.v2.approvals()), it = L && L.items.find(i => i.id === "ship:192");
    check(it && it.st === "approved" && !(await page.locator("[data-apyes='ship:192']").count()),
      "Dec 2, 10:23 PM: once Vesper has answered, the change he just approved doesn't come back as waiting from the list asked for before his tap (" + (it ? it.st : "missing") + ")"); }
  await shot("3-after");

  // 8a. Dec 2, 6:35 AM (Matthew: "1 is not working"): a new install asked for after the last full list shows from the minute
  // heartbeat straight away, approvable with one passcode, while the full list is slow; the batch answer stays short on the phone
  items["install:410"] = {id: "install:410", kind: "install", n: 410, sha: "lll410", title: "TEST kept-yes fix", st: "waiting", at: now() - 5};
  longSay = " " + "Installing #384 (TEST a long upgrade title that goes on). Back in about five minutes. ".repeat(6);
  await page.click("#tabs [data-tab=approvals]");
  await settle(() => { const b = document.querySelector("[data-apyes='install:410']"); return !!b && !b.disabled; });
  { const tl = await txt("#t-approvals");
    check(!(await page.isDisabled("[data-apyes='install:410']")) && /Vesper upgrade #410/.test(tl) && /Just added/.test(tl) && /Approve all 1 with passcode/.test(await txt("[data-ap=all]")),
      "a new install in the heartbeat shows at once with Approve and Approve all, before the full list has it");
    const s0 = cmds.length; await page.click("[data-ap=all]"); await answer(PASS);
    for (let k = 0; k < 20 && items["install:410"].st === "waiting"; k++){ await sync(); await page.waitForTimeout(500); }
    const a = cmds.slice(s0).find(c => c.t === "approve");
    check(a && a.ids.join() === "install:410" && hasPc(a) && items["install:410"].st === "approved", "that one passcode approves #410's exact head and Vesper accepts it");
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
    check(/short list/i.test(tl) && /Vesper upgrade #391/i.test(tl) && !/TEST secret title|TEST card words/.test(tl) && !/Not set: set it over SSH/.test(tl), "full list missing: an upgrade HQ has no name for shows by number, a card's words never show, and it never claims the passcode is missing");
    // Dec 24 (Matthew's phone showed only numbers): a card shows its name when HQ already holds it, and always its link
    const card = id => page.evaluate(i => { const e = document.querySelector("[data-apid='" + i + "']"), a = e && e.querySelector("a"); return e ? {t: e.querySelector(".t").textContent.trim(), url: a ? a.href : ""} : {}; }, id);
    const c392 = await card("install:392"), c386 = await card("install:386"), c227 = await card("ship:227");
    check(c392.t === "TEST later upgrade" && c227.t === "TEST HQ half of a pair", "short list: cards show their plain names (" + c392.t + " | " + c227.t + ")");
    check(c386.t === "Vesper upgrade #386", "short list: an app change with the same number never lends its name to a Vesper upgrade (" + c386.t + ")");
    check(c392.url === "https://github.com/matthewbaconn/vesper-relay/pull/392", "short list: a card without a link in the heartbeat still gets its Details link (" + c392.url + ")");
    check(!(await page.isDisabled("[data-apyes='install:391']")) && await page.isDisabled("[data-apyes='card:ef56']") && await page.isDisabled("[data-apno='card:ef56']")
      && await page.locator("[data-ap=sel]").count() === 0, "short list: installs and app changes can be approved; Vesper's asks wait for the full list");
    check(await page.isVisible("[data-ap=all]") && !(await page.isDisabled("[data-ap=all]")) && /Approve all 4 with passcode/.test(await txt("[data-ap=all]")), "short list: Approve all is there, for the 4 installs and app changes");
    await shot("4-short"); }
  { const s0 = cmds.length; await page.click("[data-apyes='install:391']"); await answer(PASS);
    for (let k = 0; k < 20 && items["install:391"].st === "waiting"; k++){ await sync(); await page.waitForTimeout(500); }
    const a = cmds.slice(s0).find(c => c.t === "approve");
    check(a && a.ids.length === 1 && a.ids[0] === "install:391" && hasPc(a) && items["install:391"].st === "approved", "short list: Approve with the passcode works"); }
  { await page.waitForTimeout(2500); await sync(); await wait(() => /Approve all 3/.test((document.querySelector("[data-ap=all]") || {}).textContent || ""), null, 15000);
    const s0 = cmds.length; await page.click("[data-ap=all]"); await answer(PASS);
    for (let k = 0; k < 20 && items["install:392"].st === "waiting"; k++){ await sync(); await page.waitForTimeout(500); }
    const a = cmds.slice(s0).filter(c => c.t === "approve");
    check(a.length === 1 && a[0].ids.join() === "ship:227,install:386,install:392" && hasPc(a[0]) && items["card:ef56"].st === "waiting",
      "short list: Approve all takes one passcode, app change first then upgrades by number, Vesper's ask left for the full list (" + a.map(c => c.ids.join(", ")).join(" | ") + ")"); }
  noList = false; await page.evaluate(() => HQ.v2.refreshApprovals());
  await wait(() => /TEST card words/.test(document.querySelector("#t-approvals").textContent), null, 15000);
  check(!/short list/i.test(await txt("#t-approvals")) && /TEST card words/.test(await txt("#t-approvals")), "once the full list comes back, it replaces the short list");

  // 9. five wrong passcodes lock it: HQ says until when, and turns Approve off; not set says how to set it
  items["ship:230"] = {id: "ship:230", kind: "ship", n: 230, sha: "kkk230", title: "TEST lock", st: "waiting", at: now() - 30};
  await page.evaluate(() => HQ.v2.refreshApprovals()); await settle(() => { const b = document.querySelector("[data-apyes='ship:230']"); return !!b && !b.disabled; });
  PC.fails = 4; await page.click("[data-apyes='ship:230']"); await answer(BAD);
  await settle(() => /locked until/i.test((document.querySelector("#apres") || {}).textContent || ""));
  check(/Too many wrong tries: locked until \d\d:\d\d/.test(await txt("#apres")), "the fifth wrong passcode: HQ shows Vesper's plain 'locked until' words");
  await page.evaluate(() => HQ.v2.refreshApprovals()); await settle(() => /Locked until/.test((document.querySelector("#pcstate") || {}).textContent || ""));
  check(new RegExp("Locked until " + hhmm(PC.locked)).test(await txt("#pcstate")) && await page.isDisabled("[data-apyes='ship:230']") && await page.isDisabled("[data-ap=all]") && await page.isDisabled("[data-apno='ship:230']"),
    "locked: the status line says 'Locked until HH:MM', Approve / Approve all / Decline are off (Dec 4: declining needs the passcode too)");
  await page.evaluate(() => HQ.v2.goTo("#addkey")); await page.waitForSelector("[data-ap=addkey]"); check(await page.isDisabled("[data-ap=addkey]"), "locked: saving a key is off too"); await page.click("#tabs [data-tab=approvals]"); await page.waitForTimeout(300);
  PC.locked = 0; PC.set = false; await page.evaluate(() => HQ.v2.refreshApprovals()); await settle(() => /Not set/.test((document.querySelector("#pcstate") || {}).textContent || ""));
  check(/Not set: set it over SSH, see docs/.test(await txt("#pcstate")) && await page.isDisabled("[data-ap=all]") && await page.isDisabled("[data-apyes='ship:230']"), "not set: the status line says to set it over SSH, and nothing can be approved");
  await shot("5-notset"); PC.set = true;

  // 9b. Dec 7 (Matthew: his Approvals list was empty, read_waiting returned nothing, and Home still said something needed him):
  // Home's "Needs you" count is exactly the Approvals list (what read_waiting returns). The owner queue's "SHIP IT" line for a
  // change he already approved, a staged-ad card, a backlog item and the held change itself in GitHub's list are not on that
  // list, so they never count; the change he approved shows in Home's Ship gate box as "Approved, going live" with its state.
  { const needsN = () => page.evaluate(() => ({home: HQ.home.needs ? HQ.home.needs(HQ.v2.homeCtx()).n : +((document.querySelector("#hneeds .hoff") || {}).textContent || "0").replace(/\D.*/, ""), list: (HQ.v2.approvals() || {items: []}).items.filter(i => i.st === "waiting").length,
      core: +((document.querySelector("#hneeds") || {}).dataset || {}).n}));   // Dec 9: the Needs you section carries the count (the core left Home)
    const before = JSON.parse(JSON.stringify(items));                       // put back afterwards: the layout checks below need waiting items
    for (const it of Object.values(items)) if (it.st === "waiting") Object.assign(it, {st: "declined", upd: now(), via: "HQ"});
    items["ship:192"].st = "approved";
    PRIV.a = [{k: "backlog", n: "SHIP IT 192", tag: "SHIP IT 192", title: "TEST gate change", url: "", why: "Reply SHIP IT 192 · held by the ship gate"},
              {k: "ad", id: "ad9", title: "Run your top post as a $5.00/day Meta ad", cost: 5, url: "", why: "TEST staged ad"},
              {k: "backlog", n: "backlog 4", tag: "backlog 4", title: "TEST backlog item", url: "", why: "Decide or reply"}];
    noList = false; await page.evaluate(() => HQ.v2.refreshApprovals());
    await settle(() => { const L = HQ.v2.approvals(); return !!L && !L.items.some(i => i.st === "waiting") && L.items.some(i => i.id === "ship:192" && i.st === "approved"); });
    await page.click("#tabs [data-tab=approvals]"); await settle(() => /#192/.test((document.querySelector("#ap-approved") || {}).textContent || "")); const going = await page.innerText("#ap-approved").catch(() => "");   // Dec 31: what's going live shows on Approvals
    await page.click("#tabs [data-tab=overview]"); await settle(() => /Nothing needs you/.test((document.querySelector("#hneeds") || {}).textContent || ""));
    const z = await needsN();
    check(z.list === 0 && z.home === z.list && z.core === z.list, `Needs you count == the Approvals list (read_waiting) when nothing waits (home ${z.home}, core ${z.core}, list ${z.list})`);
    check(/Nothing needs you/.test(await txt("#hneeds")) && !/needs? you\.|wait only for your OK|waits only for your OK/.test((await txt("#home")).replace(/Nothing needs you\./, "")),
      "with nothing waiting, Home says \"Nothing needs you\" and nothing else on Home claims he's needed");
    check(/Going live/.test(going) && /#192/.test(going) && /waiting for the ship gate|in line|Next to go live|Re-testing|Sent back/.test(going) && !/#192/.test(await txt("#hneeds")),
      "the change he already approved shows on Approvals under \"Going live\" with its state, never in Needs you: " + going.slice(0, 500));
    items["install:470"] = {id: "install:470", kind: "install", n: 470, sha: "nnn470", title: "TEST one real ask", st: "waiting", at: now() - 5};
    await page.evaluate(() => HQ.v2.refreshApprovals());
    await settle(() => (HQ.v2.approvals() || {items: []}).items.some(i => i.id === "install:470" && i.st === "waiting" && i.title) && /1 item waiting/.test((document.querySelector("#hneeds") || {}).textContent || ""));
    const o = await needsN();
    check(o.list === 1 && o.home === o.list && o.core === o.list && /Vesper upgrade #470/.test(await txt("#hneeds")), `Needs you count == the Approvals list with one item waiting (home ${o.home}, core ${o.core}, list ${o.list})`);
    items = before; PRIV.a = []; await page.evaluate(() => HQ.v2.refreshApprovals()); }

  // 10. layout, and the passcode never travelled in the clear
  await page.evaluate(() => HQ.v2.refreshApprovals());
  await page.click("#tabs [data-tab=approvals]"); await page.waitForTimeout(300);
  check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "Approvals: no sideways scroll on a phone");
  check(await page.evaluate(() => { const b = document.querySelector("#apv .bulk"), g = document.querySelector("#apv .gate"); if (!b || !g) return false; const clear = () => { const r = b.getBoundingClientRect(); return [...g.querySelectorAll(".item")].every(i => { const q = i.getBoundingClientRect(); return q.top >= r.bottom - 1 || q.bottom <= r.top + 1; }); };
    const y = scrollY, a = clear(); scrollTo(0, 300); const c = clear(); scrollTo(0, y); return a && c; }), "on a phone, Approve all sits above the list and never covers an item, scrolled or not");
  check(!urls.some(u => u.includes(PASS) || u.includes(BAD) || u.includes(KEYVAL)) && !bodies.some(b => b.includes(PASS) || b.includes(BAD) || b.includes(KEYVAL)), "the passcode and the key value never appear in a URL or a request body in the clear (only sealed)");
  const html = fs.readFileSync(here("../hq/core.js"), "utf8") + fs.readFileSync(here("../hq/v2.js"), "utf8");
  check(!/navigator\.credentials|PublicKeyCredential|webauthn/i.test(html) && !/Face ID|passkey/i.test(fs.readFileSync(here("../hq/index.html"), "utf8")), "HQ has no WebAuthn code and no Face ID / passkey wording left");

  // 8b. Dec 25 (#641, refused twice): a change updated after he looked. HQ holds its Approve button, fetches the new version by
  // itself, says what to do, and the next tap signs the new version.
  items = {"install:641": {id: "install:641", kind: "install", n: 641, sha: "old641", title: "TEST forum reader", st: "waiting", at: now() - 60}}; newer = {"install:641": {sha: "new641", title: "TEST forum reader, updated"}};
  await page.evaluate(() => HQ.v2.refreshApprovals()); await settle(() => /TEST forum reader/.test(document.querySelector("#t-approvals").textContent));
  { const card = "[data-apid='install:641']", n0 = cmds.length; noList = true;       // the new list is still on its way
    await page.click(card + " [data-apyes]"); await answer(PASS);
    await settle(() => /Getting the new version/.test((document.querySelector("[data-apid='install:641'] [data-apyes]") || {}).textContent || ""));
    check(await page.isDisabled(card + " [data-apyes]") && /Look again and tap Approve/.test(await txt("#apres")), "a change updated after he looked: Approve holds while HQ fetches the new version, and the tab says what to do");
    noList = false; await page.evaluate(() => HQ.v2.refreshApprovals());
    await settle(() => { const b = document.querySelector("[data-apid='install:641'] [data-apyes]"); return b && !b.disabled; });
    check(/TEST forum reader, updated/.test(await txt(card)) && /This was just updated\. Look again and tap Approve\./.test(await txt(card + " .apback")), "its card shows the new version and says to look again (" + (await txt(card)).replace(/\s+/g, " ").slice(0, 200) + ")");
    await shot("updated"); await page.click(card + " [data-apyes]"); await answer(PASS); await settle(() => /Approved 1/.test((document.querySelector("#apres") || {}).textContent || ""));
    const ap = cmds.slice(n0).filter(c => c.t === "approve").map(c => c.signs[0]);
    check(JSON.stringify(ap) === JSON.stringify(["install:641|old641", "install:641|new641"]) && items["install:641"].st === "approved", "the first tap signs only what he saw; the second signs the new version (" + ap.join(", ") + ")"); }

  // 9a. Dec 2, 5:54 PM (Matthew: "every time I scroll on the app it just moves me and refreshes"): HQ redraws as its
  // numbers change ("seen 12s ago" changes every second). On the phone, a redraw must patch the page in place: the same
  // elements stay, the page stays where he scrolled it, and the swiped strip of status dots at the top stays put.
  for (const tab of ["system", "approvals"]){                 // Behind the scenes holds the lines that change every second
    await page.evaluate(t => HQ.v2.setTab(t, t === "system" ? "main" : "queue"), tab); await page.waitForTimeout(400);
    const r = await page.evaluate(async t => { document.body.style.paddingBottom = "3000px"; scrollTo(0, 300); await new Promise(z => setTimeout(z, 50));
      const pane = document.querySelector("#t-" + t), els = [...pane.querySelectorAll("*")], y0 = scrollY, h0 = pane.innerHTML;
      const id0 = HQ.S.telId; HQ.S.telId = 1e9;              // hold this heartbeat, and age it: "seen Ns ago" changes on every redraw
      for (let k = 0; k < 6; k++){ HQ.S.tel.at -= 7; await HQ.syncNow(); await new Promise(z => setTimeout(z, 1100)); }
      HQ.S.telId = id0;
      const out = {kept: els.filter(e => e.isConnected).length, total: els.length, y0, y: scrollY, redrawn: pane.innerHTML !== h0};
      document.body.style.paddingBottom = ""; scrollTo(0, 0); return out; }, tab);
    check(r.redrawn && r.total > 5 && r.kept >= 0.9 * r.total && Math.abs(r.y - r.y0) < 2 && r.y0 > 0,
      `${tab}: on a phone, a redraw keeps the page where he scrolled it and its elements in place (${r.kept}/${r.total} kept, scroll ${r.y0}→${r.y}, ${r.redrawn ? "" : ", nothing redrew"})`); }
  { const sent = JSON.stringify(cmds) + bodies.join("") + urls.join("");
    check(cmds.some(c => c.pc) && !sent.includes(PASS) && !sent.includes(BAD) && !cmds.some(c => "pw" in c),
      "the passcode never leaves the page: no command Vesper received, request body or URL holds it, right or wrong"); }
  check(!cErr.length, "no console errors" + (cErr.length ? ": " + cErr.slice(0, 3).join(" | ") : ""));
  await browser.close();
}
let srvUrl = null;
function serve(){ if (srvUrl) return srvUrl;
  const TYPES = {html: "text/html", js: "text/javascript", json: "application/json", png: "image/png", webmanifest: "application/manifest+json"};
  const srv = http.createServer((q, r) => { const f = here("../") + decodeURIComponent(new URL(q.url, "http://x").pathname).replace(/^\/+/, "").replace(/\/$/, "/index.html");
    if (f.includes("..") || !fs.existsSync(f) || fs.statSync(f).isDirectory()){ r.writeHead(404); return r.end(); }
    r.writeHead(200, {"Content-Type": TYPES[f.split(".").pop()] || "application/octet-stream"}); fs.createReadStream(f).pipe(r); });
  return srvUrl = new Promise(k => srv.listen(0, "127.0.0.1", () => k(`http://localhost:${srv.address().port}`))); }

await run();
{ // the gate's preview pictures (tests/gate_shots.mjs): local build only, both JPEGs small enough for one HQ mailbox row
  const {spawnSync} = await import("node:child_process"), r = spawnSync(process.execPath, [here("gate_shots.mjs"), "--selftest"], {encoding: "utf8", timeout: 120000});
  check(r.status === 0, "gate_shots.mjs: refuses the live site, and makes a phone and a desktop JPEG under 25,000 bytes"); if (r.status) console.log(r.stdout + r.stderr); }
console.log(ok.length + " passed, " + errs.length + " failed");
if (errs.length){ console.log("FAILED:\n- " + errs.join("\n- ")); process.exit(1); }
console.log("HQ Approvals OK: passcode asked per action, one pw for a batch, wrong and locked said plainly, nothing of it kept");
process.exit(0);
