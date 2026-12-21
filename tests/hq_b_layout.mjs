// HQ Redesign B layout & screenshot suite: node tests/hq_b_layout.mjs
// Verifies all 7 sections and sub-tabs at 1440x900 (desktop) and 390x844 (phone):
// - Phone uses a bottom tab bar and stacked rows instead of tables
// - Text never under 12px across all 7 sections
// - Full Approvals queue with description, preview pictures, Approve and Decline
// - Zero horizontal overflow or clipped cards
// - Working row buttons (Open, Reply, Retry)
// - Captures 14 screenshots (7 desktop + 7 phone) under previews/hq-redesign-b/shots/
import { chromium } from "playwright";
import { fileURLToPath } from "node:url";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { testKdf } from "./hq_pc.mjs";

const here = p => fileURLToPath(new URL(p, import.meta.url));
const SHOT_DIR = path.resolve(here("../previews/hq-redesign-b/shots"));
fs.mkdirSync(SHOT_DIR, {recursive: true});

const errs = [], ok = [], check = (c, what) => { (c ? ok : errs).push(what); if (!c) console.log("FAIL " + what); };
const KEYB = crypto.randomBytes(32), KEY = KEYB.toString("base64url");
const KDF = testKdf();
const PVJPG = "data:image/jpeg;base64," + fs.readFileSync(here("label.jpg")).toString("base64");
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
const dayAgo = n => { const d = new Date(); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10); };
const iso = m => new Date(Date.now() - m * 60000).toISOString().slice(0, 19) + "Z";
const now = () => Date.now() / 1000;

const TABS = [
  {tab: "overview", file: "01-home", subs: ["overview", "incidents"]},
  {tab: "approvals", file: "02-approvals", subs: ["queue", "approved", "history"]},
  {tab: "members", file: "03-members", subs: ["all", "training", "quiet", "plans"]},
  {tab: "app", file: "04-app", subs: ["builds", "gate", "errors", "store"]},
  {tab: "growth", file: "05-growth", subs: ["founding", "instagram", "outreach", "emails", "ads"]},
  {tab: "office", file: "06-team", subs: ["agents", "live", "workers", "usage"]},
  {tab: "system", file: "07-settings", subs: ["budgets", "devices", "keys", "logs"]}
];

function makeFixtures(){
  const hist = [];
  for (let i = 13; i >= 0; i--) hist.push([dayAgo(i), 10 + (14 - i), 6 + Math.floor((14 - i) / 2), 5 + Math.floor((14 - i) / 2), 2]);
  const visDays = [];
  for (let i = 13; i >= 0; i--) visDays.push([dayAgo(i), 25 + (i % 7) * 5, 8 + (i % 3) * 2]);
  const HS = {
    founding: {claimed: 24, max: 100, left: 76, ends: "2027-01-01"},
    activation: {signed_up: 24, plan: 16, first_workout: 12, first_meal: null, within_72h: {trained: 8, eligible: 12}},
    signups: {d7: 6}, training: {trained_7d: 11, workouts_7d: 29},
    retention: {week2: 4, eligible: 10}, stalled_72h: {total: 5},
    guest_steps_7d: 34, visits: {site_7d: 410, app_7d: 96, days: visDays},
    history: hist,
    sources: {ig_bio: {signed_up: 11, trained: 7, w2_7d: 4}, meta_intro: {signed_up: 7, trained: 3, w2_7d: 2}, direct: {signed_up: 6, trained: 2, w2_7d: 1}},
    creators: [{code: "maya", name: "Maya Test", visits: 48, signed_up: 9, started: 6, active: true}],
    meta_pixel: {website_on: true, server_on: true, server: {sent_24h: 3, sent_7d: 12, failed_7d: 0}, meta_d7: {PageView: 412, CompleteRegistration: 12}},
    server: {cron_last_ok: iso(25), events_24h: [{kind: "garmin_push", ok: 14, failed: 1}, {kind: "emails", ok: 9, failed: 0}, {kind: "weekly", ok: 24, failed: 0}]}
  };
  const desks = {
    worker: {id: "worker", s: "w", last: iso(4), next: iso(-56), runs: 10, min: 145, sum: "Ship gate checking open PRs"},
    "growth-sprint": {id: "growth-sprint", s: "x", last: iso(95), next: iso(-20), runs: 2, min: 18, sum: "Stalled on outreach draft"},
    instagram: {id: "instagram", s: "i", last: iso(180), next: iso(-120), runs: 1, min: 12, sum: "Queued daily reel"}
  };
  const sc = {cards: [
    {key: "social", name: "Organic social", verdict: "up", num: "7 sign-ups, 3 first workouts", kpi: {kpi: "Daily IG reels + captions", rate_pct: 70, target_pct: 80}},
    {key: "retention", name: "Retention", value: 11, of: 24, verdict: "flat", kpi: {value: 11, of: 24, rate_pct: 46, target_pct: 60}}
  ], retired: [], ai_today: 0.42, ai_limit: 5, slots: ["08:30", "14:00"]};
  const PRIV = {v: 1, t: iso(1), d: Object.values(desks), f: [[iso(20), "worker", "ok", "Ship gate checked PR #721"], [iso(70), "growth-sprint", "failed", "Outreach worker timed out"]], a: [], money: {today: 1.45, today_cap: 5},
    inc: {rows: [{id: "inc-strava", severity: "red", at: iso(45), title: "Strava webhook queue lag"}]}, x: {exps: [["E12", "running", "Test Founding 100 onboarding card", "", "2026-12-28"]]},
    hq2: {mode: "normal", duet: {t: iso(10), n24: 12}, scorecard: sc, dev: {stark: {ts: iso(3), ok: true, busy: false}, mac: {ts: iso(2000), ok: true}},
      ads: {ready: true, today: 1.27, cap: 5, pause_at: 10, spend_total: 28.5, clicks_total: 155, signups_total: 3, last_sync: {at: iso(15), ok: true}, outside: [],
        card: {mode: "live", at: iso(15), campaigns: [{id: "c1", name: "Mileset Intro Reel", status: "active", daily_cap: 5, src: ["meta_intro"], signups: 3, cps: 8.68, today: {spend: 1.27, impressions: 140, reach: 130, link_clicks: 12, cpc: 0.11, ctr: 8.5, cpm: 9.07, freq: 1.07}, d7: {spend: 24, impressions: 2100, reach: 1800, link_clicks: 120, cpc: 0.2, ctr: 5.7, cpm: 11.4, freq: 1.16}, life: {spend: 26.04, impressions: 2300, reach: 1900, link_clicks: 146, cpc: 0.18, ctr: 6.3, cpm: 11.3, freq: 1.2}, ads: []}]}},
      appstore: {at: iso(30), items: [{id: "as1", area: "Build", text: "TestFlight build uploaded", status: "verified", proof: "Build 1.0.4"}, {id: "as2", area: "Privacy", text: "Submit App Store review", status: "pending", his: true}]}}};
  const items = [
    {id: "golive:720", kind: "golive", n: 720, sha: "sha720", title: "Rest-day recovery card on Today", st: "waiting", at: now() - 400, url: "https://github.com/matthewbaconn/Hybrid/pull/720", sign: "golive:720|sha720",
     details: "Shows a calm rest-day recovery card with hydration and stretch tips. To undo it, say undo 720.", shots: ["mobile", "desktop"]},
    {id: "install:721", kind: "install", n: 721, sha: "sha721", title: "Vesper Retry router upgrade", st: "waiting", at: now() - 300, url: "https://github.com/matthewbaconn/Hybrid/pull/721", sign: "install:721|sha721"}
  ];
  return {HS, desks, sc, PRIV, items};
}

async function runViewport(name, ctxOpt, prefix){
  const browser = await chromium.launch(process.env.CHROME ? {executablePath: process.env.CHROME} : {});
  const ctx = await browser.newContext(ctxOpt);
  const page = await ctx.newPage();
  const cErr = [], box = [], {HS, PRIV, items} = makeFixtures();
  const srch = {t: dayAgo(0), src: "Google Search Console", sites: [{key: "milesetapp.com", kind: "Website", tracked: true, pos: 14, impr: 210, clicks: 18, ctr: 0.085, wk: {impr: [110, 90], clicks: [10, 8], pos: [14, 16]}, days: [[dayAgo(2), 4, 40, 15], [dayAgo(1), 6, 70, 14]], queries: [["hybrid training plan", 11, 80, 7, "/"]]}], ideas: [], tried: []};
  const soc = {at: iso(30), every_h: 6, ig: {ok: true, user: "milesetapp", count: 21, followers: 142, d7: {views: 920, reach: 610, interactions: 44, taps: 18}, posts: [{kind: "Reel", cap: "Hybrid taper week explained", t: dayAgo(1), reach: 310, views: 480, likes: 24, comments: 3, url: "https://www.instagram.com/reel/test"}]}, fb: {ok: true, name: "Mileset", followers: 31, d7: {views: 110, engaged: 12}, posts: []}, tt: {why: "Not linked"}};
  const officePayload = {...PRIV, soc, srch, use: {days: [dayAgo(1), dayAgo(0)], roles: {worker: [[8, 90], [10, 145]]}, duet: {days: [8, 12], full: 0}}};
  const threads = [{id: "th1", s: "Run club Founding 100 promo", who: "Maya Coach", dom: "endurance.test", st: "replied", turn: true, ts: now() - 60, snip: "Happy to share with our Saturday run!", msgs: [{k: "us", ts: now() - 180, t: "Hey Maya!"}, {k: "them", by: "Maya", ts: now() - 60, t: "Happy to share with our Saturday run!"}]}];
  const say = (c, st, extra) => box.push({id: box.length + 1, d: "out", cid: c.command_id + ":" + box.length, ...seal({command_id: c.command_id, status: st, ...extra}, "mileset-hq-ack-v1")});
  page.on("console", m => { if (m.type() === "error" && !/favicon|404|ERR_FAILED/.test(m.text())) cErr.push(m.text()); });
  page.on("pageerror", e => cErr.push(String(e)));

  const json = (route, obj, status = 200) => route.fulfill({status, contentType: "application/json", headers: {"access-control-allow-origin": "*"}, body: JSON.stringify(obj)});
  await ctx.route(/^https:\/\//, async route => {
    const q = route.request(), u = q.url();
    if (/\/api\/hq-state/.test(u)) return json(route, HS);
    if (/hq-data\/hq\.json|contents\/hq\.json/.test(u)) return json(route, {v: 1, t: iso(1), ok: true, r: Object.values(PRIV.d), tl: [[iso(15), "worker", 1]]});
    if (/hq-full\.json/.test(u)) return json(route, {v: 1, ...seal(officePayload, "mileset-hq-v1")});
    if (/\/pulls\?/.test(u)) return json(route, [
      {number: 720, title: "Rest-day recovery card on Today", html_url: "https://github.com/matthewbaconn/Hybrid/pull/720", head: {ref: "claude/720", sha: "sha720"}, draft: false, state: "open", created_at: iso(100), body: "NEEDS MATTHEW: recovery"},
      {number: 721, title: "Vesper Retry router upgrade", html_url: "https://github.com/matthewbaconn/Hybrid/pull/721", head: {ref: "claude/721", sha: "sha721"}, draft: false, state: "open", created_at: iso(90), body: "NEEDS MATTHEW: retry"}
    ]);
    if (/check-runs/.test(u)) return json(route, {check_runs: [{name: "Ship Gate Guard", status: "completed", conclusion: "success"}]});
    if (/actions\/runs/.test(u)) return json(route, {workflow_runs: [{id: 501, name: "HQ check", status: "completed", conclusion: "failure", created_at: iso(30), html_url: "https://github.com/matthewbaconn/Hybrid/actions/runs/501"}]});
    if (/\/api\/hq\/tel\//.test(u)) return json(route, {tel: {id: 1, ...seal({at: Math.round(now()) - 10, spend: {today: 1.45, cap: 5, paused: false}, pc_kdf: KDF,
      apv: {v: 1, waiting: items.length, passcode: true, w: items}}, "mileset-hq-tel-v1")}, now: new Date().toISOString()});
    if (/\/api\/hq\/box\//.test(u)){
      if (q.method() === "OPTIONS") return route.fulfill({status: 204, headers: {"access-control-allow-origin": "*", "access-control-allow-headers": "content-type"}});
      if (q.method() === "POST"){
        const b = JSON.parse(q.postData()), c = open(b, "mileset-hq-cmd-v1");
        if (c.t === "read" && c.q === "approvals") say(c, "completed", {result: {title: "Approvals", lines: [], items, passcode: {set: true, locked_until: 0, kdf: KDF}, inbox: [{id: "n1", at: now() - 60, text: "2 PRs ready for review.", urgent: false}]}});
        else if (c.t === "read" && c.q === "preview") say(c, "completed", {result: {img: PVJPG, v: c.v}});
        else if (c.t === "read" && c.q === "mail") say(c, "completed", {result: {synced: now() - 30, counts: {replied: 1}, turn: 1, rows: threads}});
        else if (c.t === "read") say(c, "completed", {result: {fin: {burn: 21.4, run30: 21.4, days: [[dayAgo(1), 1.05], [dayAgo(0), 1.45]], by_job: {worker: 12.1}}}});
        else say(c, "completed", {say: "OK"});
        return json(route, {id: box.length}, 201);
      }
      const since = +new URL(u).searchParams.get("since") || 0;
      return json(route, {rows: box.filter(r => r.id > since)});
    }
    return route.fulfill({status: 404, body: ""});
  });

  const BASE = (await serve()) + "/hq/", T = m => `${name}: ${m}`;
  await page.goto(BASE + "#k=" + KEY);
  await page.waitForFunction(() => HQ.S.hs && HQ.v2 && HQ.v2.approvals() && HQ.v2.approvals().items.length > 0, null, {timeout: 12000});
  await page.waitForTimeout(400);

  // Verify phone bottom tab bar & desktop sidebar geometry
  const navGeo = await page.evaluate(ph => {
    const sb = document.querySelector(".sidebar"), nav = document.querySelector("#tabs"), btns = [...nav.querySelectorAll("button")];
    const nr = nav.getBoundingClientRect(), sr = sb.getBoundingClientRect();
    if (ph) return {
      ok: sr.top > innerHeight * 0.7 && sr.bottom <= innerHeight + 2 && nav.scrollWidth <= nav.clientWidth + 1 && btns.every(b => b.getBoundingClientRect().right <= innerWidth + 1 && Math.abs(b.getBoundingClientRect().top - btns[0].getBoundingClientRect().top) < 3),
      say: `bottom=${Math.round(sr.top)}..${Math.round(sr.bottom)}/${innerHeight}, nav=${nav.clientWidth}/${nav.scrollWidth}`
    };
    return {
      ok: sr.left <= 2 && sr.width >= 200 && sr.height >= innerHeight - 2 && btns.every((b, i) => i === 0 || b.getBoundingClientRect().top >= btns[i - 1].getBoundingClientRect().bottom - 2),
      say: `sidebar=${Math.round(sr.width)}x${Math.round(sr.height)}`
    };
  }, name === "phone");
  check(navGeo.ok, T((name === "phone" ? "Bottom tab bar fits cleanly" : "Desktop sidebar fits cleanly") + ` (${navGeo.say})`));

  for (const spec of TABS){
    await page.click(`#tabs [data-tab="${spec.tab}"]`);
    if (spec.tab === "approvals") await page.waitForFunction(() => {
      const imgs = [...document.querySelectorAll("#t-approvals [data-apid='golive:720'] .shots img")];
      return imgs.length === 2 && imgs.every(i => i.complete && i.naturalWidth > 0);
    }, null, {timeout: 12000}).catch(() => {});
    await page.waitForTimeout(350);
    await page.screenshot({path: path.join(SHOT_DIR, `${prefix}-${spec.file}.png`), fullPage: false});

    if (spec.tab === "approvals"){
      const apInfo = await page.evaluate(() => {
        const card = document.querySelector("#t-approvals [data-apid='golive:720']");
        if (!card) return {ok: false, why: "no card"};
        const imgs = [...card.querySelectorAll(".shots img")];
        const hasDesc = /rest-day recovery card/i.test(card.innerText);
        const hasBtns = !!card.querySelector("[data-apyes]") && !!card.querySelector("[data-apno]");
        const imgOk = imgs.length === 2 && imgs.every(i => i.complete && i.naturalWidth > 0);
        return {ok: imgOk && hasDesc && hasBtns, why: `imgs=${imgs.length}(${imgs.map(i => i.naturalWidth).join(",")}) desc=${hasDesc} btns=${hasBtns}`};
      });
      check(apInfo.ok, T(`Approvals queue shows description, both preview pictures, Approve and Decline (${apInfo.why})`));
    }

    for (const sub of spec.subs){
      const sb = page.locator(`#subtabBar [data-subtab="${sub}"]`);
      check((await sb.count()) === 1, T(`${spec.tab} -> ${sub} subtab button exists`));
      if (await sb.count()){ await sb.click(); await page.waitForTimeout(220); }
      const layout = await page.evaluate(ph => {
        const docSw = document.documentElement.scrollWidth, iw = window.innerWidth;
        const mainClips = [...document.querySelectorAll("main section:not([hidden]) .card, main section:not([hidden]) .hsec, main section:not([hidden]) .kpi-strip")]
          .filter(el => el.getBoundingClientRect().width > 0 && el.getBoundingClientRect().right > iw + 2)
          .map(el => el.id || el.className);
        const smallText = [];
        for (const el of document.querySelectorAll("body *")){
          if (el.closest("[hidden], svg, .sr-only")) continue;
          const r = el.getBoundingClientRect();
          if (r.width <= 0 || r.height <= 0) continue;
          const hasDirectText = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim().length > 0);
          if (!hasDirectText) continue;
          const cs = getComputedStyle(el);
          if (cs.visibility === "hidden" || cs.display === "none") continue;
          const fs = parseFloat(cs.fontSize);
          if (fs < 11.99) smallText.push(`${el.tagName}.${el.className}:${fs}px("${el.textContent.trim().slice(0, 20)}")`);
        }
        const stackedOk = !ph || [...document.querySelectorAll("main section:not([hidden]) .table-wrap")].every(tw => {
          const th = tw.querySelector("thead");
          const tr = tw.querySelector("tbody tr");
          return (!th || getComputedStyle(th).display === "none") && (!tr || getComputedStyle(tr).display === "grid");
        });
        return {overflow: docSw > iw + 1, docSw, iw, mainClips, smallText, stackedOk};
      }, name === "phone");
      check(!layout.overflow && !layout.mainClips.length, T(`${spec.tab}/${sub}: zero horizontal overflow (${layout.docSw}/${layout.iw}, clips: ${layout.mainClips.join(",")})`));
      check(!layout.smallText.length, T(`${spec.tab}/${sub}: all visible text >= 12px` + (layout.smallText.length ? " (" + layout.smallText.slice(0, 4).join(", ") + ")" : "")));
      if (name === "phone") check(layout.stackedOk, T(`${spec.tab}/${sub}: tables stack as rows on phone`));
    }
    await page.click(`#subtabBar [data-subtab="${spec.subs[0]}"]`).catch(() => {});
  }

  // Test interactive buttons across sections
  await page.click("#tabs [data-tab='overview']");
  await page.waitForSelector("#hneeds [data-mail]");
  await page.click("#hneeds [data-mail]");
  await page.waitForSelector("#mi-sheet:not([hidden])");
  check((await page.locator("#mi-sheet [data-mi-reply-input], #mi-sheet [data-mi-open]").count()) >= 1, T("Home Reply button opens Mail Desk"));
  await page.click("#mi-sheet [data-mi-close]");

  await page.click("#tabs [data-tab='app']");
  await page.waitForSelector("#app-builds a.row-btn");
  const openHref = await page.getAttribute("#app-builds a.row-btn", "href");
  check(/^https:\/\/github\.com\/matthewbaconn\/Hybrid\/pull\/\d+$/.test(openHref || ""), T("App PR Open button links directly to GitHub PR"));

  await page.click("#tabs [data-tab='overview']");
  await page.waitForSelector("#hbroken [data-retry-kind]");
  await page.click("#hbroken [data-retry-kind] >> nth=0");
  await page.waitForTimeout(200);
  check(await page.isDisabled("#hbroken [data-retry-kind] >> nth=0"), T("Home Retry button transitions to disabled cooldown"));

  check(!cErr.length, T("No console/page errors (" + cErr.slice(0, 2).join(" | ") + ")"));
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

await runViewport("desktop", {viewport: {width: 1440, height: 900}}, "desktop");
await runViewport("phone", {viewport: {width: 390, height: 844}, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"}, "iphone");
console.log(ok.length + " passed, " + errs.length + " failed");
if (errs.length){ console.log("FAILED:\n- " + errs.join("\n- ")); process.exit(1); }
console.log("HQ B Layout OK: all 7 sections + subtabs, bottom tab bar + stacked rows on phone, >=12px text, 14 screenshots saved.");
process.exit(0);
