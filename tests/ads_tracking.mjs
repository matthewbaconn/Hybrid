// Paid-acquisition tracking, end to end (Dec 9, before the Dec 15 ads launch). Runs its own local API on a throwaway
// database, a stand-in for Meta's Conversions API and for Google's key list, serves this checkout's app pointed at that
// API, and drives a real browser through ad-tagged sign-ups. Nothing reaches the live app, Meta or Google. Checks that
//   - ?src=ig_intro_ad (and January-style <channel>_<name>_ad tags) is kept in the browser and opens the plan builder,
//     like ?go=plan, instead of the welcome page
//   - an email sign-up saves users.src (what HQ's sign-ups-by-source counts), fires ONE browser CompleteRegistration
//     with only an event ID, and the server sends Meta the same event ID (dedupe) with src and no personal data
//   - a Google sign-up does the same (Dec 9 fix: it used to send Meta nothing); a Google sign-in of a member does not
//   - a test account (@example.com) sends nothing to Meta and is left out of HQ's real-member counts
//   cd api && node ../tests/ads_tracking.mjs
import {spawn, execFileSync} from "node:child_process";
import {mkdtempSync, rmSync, readFileSync, existsSync} from "node:fs";
import {tmpdir} from "node:os";
import {join, extname, dirname} from "node:path";
import {fileURLToPath} from "node:url";
import http from "node:http";
import crypto from "node:crypto";
import {chromium} from "playwright";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PORT = 8807, KEYS = 8808, META = 8809, SITE_PORT = 8000, API = "http://127.0.0.1:" + PORT, SITE = "http://localhost:" + SITE_PORT + "/";
const CID = "test-client.apps.googleusercontent.com", TOKEN = "TESTTOKEN_abcdefghijklmnopqrstuvwxyz";
let failed = 0; const ok = (c, m) => { console.log((c ? "ok " : "::error::") + m); if (!c) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));

// stand-in Google keys (as tests/google_signin.mjs)
const good = crypto.generateKeyPairSync("rsa", {modulusLength: 2048});
const jwk = {...good.publicKey.export({format: "jwk"}), kid: "k1", alg: "RS256", use: "sig"};
const keySrv = http.createServer((q, r) => { r.writeHead(200, {"Content-Type": "application/json"}); r.end(JSON.stringify({keys: [jwk]})); }).listen(KEYS, "127.0.0.1");
const b64 = x => Buffer.from(typeof x === "string" ? x : JSON.stringify(x)).toString("base64url"), now = () => Math.floor(Date.now() / 1000);
const idToken = c => { const h = b64({alg: "RS256", kid: "k1", typ: "JWT"}), b = b64({iss: "https://accounts.google.com", aud: CID, iat: now(), exp: now() + 3600, email_verified: true, sub: "1" + Math.random(), ...c});
  return h + "." + b + "." + crypto.sign("RSA-SHA256", Buffer.from(h + "." + b), good.privateKey).toString("base64url"); };

// stand-in Meta Conversions API: keeps every event the Worker sends
const metaGot = [];
const metaSrv = http.createServer((q, r) => { let s = ""; q.on("data", d => s += d); q.on("end", () => {
  if (q.method === "POST" && /\/events\?access_token=/.test(q.url)){ try { metaGot.push(...JSON.parse(s).data); } catch(e){} r.writeHead(200, {"Content-Type": "application/json"}); r.end('{"events_received":1}'); }
  else { r.writeHead(404); r.end("{}"); } }); }).listen(META, "127.0.0.1");

// this checkout's app, pointed at the local API
const TYPES = {".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json"};
const idx = readFileSync(join(ROOT, "index.html"), "utf8").replace('const API = "https://hybrid-api.hybridapp.workers.dev";', 'const API = "' + API + '";');
const siteSrv = http.createServer((q, r) => { let p = decodeURIComponent(new URL(q.url, SITE).pathname); if (p === "/") p = "/index.html";
  if (p === "/index.html"){ r.writeHead(200, {"Content-Type": "text/html"}); return r.end(idx); }
  const f = join(ROOT, p); if (!f.startsWith(ROOT) || f.startsWith(join(ROOT, "api")) || !existsSync(f)){ r.writeHead(404); return r.end(); }
  r.writeHead(200, {"Content-Type": TYPES[extname(f)] || "application/octet-stream"}); r.end(readFileSync(f)); }).listen(SITE_PORT);

const dir = mkdtempSync(join(tmpdir(), "ads-"));
const sql = q => JSON.parse(execFileSync("npx", ["wrangler", "d1", "execute", "hybrid", "--local", "--persist-to", dir, "--json", "--command", q], {encoding: "utf8", stdio: ["ignore", "pipe", "ignore"]}))[0].results;
execFileSync("npx", ["wrangler", "d1", "migrations", "apply", "hybrid", "--local", "--persist-to", dir], {stdio: "ignore", env: {...process.env, CI: "1"}});
const vars = ["GOOGLE_CLIENT_ID:" + CID, "GOOGLE_CERTS_URL:http://127.0.0.1:" + KEYS, "META_CAPI_TOKEN:" + TOKEN, "META_GRAPH_BASE:http://127.0.0.1:" + META, "META_CAPI:on"];
const dev = spawn("npx", ["wrangler", "dev", "--port", String(PORT), "--inspector-port", String(PORT + 1000), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir, ...vars.flatMap(v => ["--var", v])], {stdio: "ignore", detached: true});
let browser;
const stop = async () => { try { if (browser) await browser.close(); } catch(e){} try { process.kill(-dev.pid); } catch(e){} [keySrv, metaSrv, siteSrv].forEach(s => s.close()); rmSync(dir, {recursive: true, force: true}); };

// a visitor arriving from an ad: US time zone, the pixel's test switch on, Meta's script replaced by a recorder
async function visit(query){
  const ctx = await browser.newContext({timezoneId: "America/New_York", viewport: {width: 390, height: 844}});
  await ctx.route(/connect\.facebook\.net|accounts\.google\.com/, r => r.abort());
  await ctx.addInitScript(() => { try { localStorage.setItem("ms-px-test", "1"); } catch(e){}
    window.__fbq = []; const f = function(){ window.__fbq.push(Array.from(arguments)); }; f.queue = []; f.push = f; f.loaded = true; f.version = "2.0"; window.fbq = f; window._fbq = f;
    // Google's button script, replaced: the app hands it the callback a real "Continue with Google" tap would call
    window.google = {accounts: {id: {initialize: o => { window.__gcb = o.callback; }, renderButton: () => {}, prompt: () => {}, cancel: () => {}}}}; });
  const page = await ctx.newPage(); await page.goto(SITE + query, {waitUntil: "networkidle"}); await page.waitForTimeout(600);
  return {ctx, page};
}
const fbq = page => page.evaluate(() => window.__fbq);
const crOf = async page => (await fbq(page)).filter(c => c[0] === "track" && c[1] === "CompleteRegistration");
// the app's own "Create account" / "Log in" buttons (data-act authsignup / authlogin), as the plan builder's "Save my plan" uses
const openAuth = async (page, act) => { await page.evaluate(a => { const b = document.createElement("button"); b.type = "button"; b.dataset.act = a; document.body.appendChild(b); b.click(); b.remove(); }, act); await page.waitForSelector("#authform"); };
const openSignup = page => openAuth(page, "authsignup");
const google = async (page, tok) => { await page.waitForFunction(() => typeof window.__gcb === "function", null, {timeout: 10000}); await page.evaluate(t => window.__gcb({credential: t}), tok); };
const emailSignup = async (page, email, name) => { await openSignup(page); await page.fill("#a-name", name); await page.fill("#a-email", email); await page.fill("#a-pass", "pass-word-123"); await page.check("#a-agree");
  await page.click('#authform [type="submit"]'); await page.waitForTimeout(2500); await sleep(1500); };
const metaFor = eid => metaGot.find(e => e.event_id === eid);

try {
  let up = false; for (let i = 0; i < 40 && !up; i++){ try { up = (await fetch(API + "/api/health")).ok; } catch(e){} if (!up) await sleep(1500); }
  ok(up, "local API is up");
  browser = await chromium.launch();

  // 1. the Instagram intro ad, email sign-up
  { const {ctx, page} = await visit("?src=ig_intro_ad&utm_source=ig&utm_medium=paid&utm_campaign=120&fbclid=PAZXh0bgNhZW0BMAB");
    ok(await page.evaluate(() => localStorage.getItem("hp-src")) === "ig_intro_ad", "ig_intro_ad: the tag is kept in the browser on arrival");
    ok(!(await page.$(".welcome h1")), "ig_intro_ad: opens the plan builder (as ?go=plan), not the welcome page");
    ok((await fbq(page)).filter(c => c[1] === "PageView").length === 1, "browser pixel: one PageView");
    const email = "ad-ig-" + Date.now() + "@mileset-test.dev"; await emailSignup(page, email, "Ada");
    const cr = await crOf(page), eid = cr[0] && cr[0][3] && cr[0][3].eventID;
    ok(cr.length === 1 && /^[a-f0-9-]{32,36}$/.test(eid || "") && JSON.stringify(cr[0][2]) === "{}", "browser pixel: exactly one CompleteRegistration, an event ID and nothing else");
    const ev = metaFor(eid); ok(!!ev, "Meta got the server copy with the SAME event ID (counted once)");
    if (ev){ ok(ev.event_name === "CompleteRegistration" && ev.custom_data && ev.custom_data.src === "ig_intro_ad", "server event: CompleteRegistration, src=ig_intro_ad");
      ok(Object.keys(ev.user_data).sort().join() === "client_user_agent,fbc", "server event user_data: user agent and ad click ID only (" + Object.keys(ev.user_data) + ")");
      ok(!/Ada|mileset-test|@/.test(JSON.stringify(ev)) && /^https:\/\/app\.milesetapp\.com\/\?src=ig_intro_ad/.test(ev.event_source_url), "no email, name, health, nutrition or workout data: " + ev.event_source_url); }
    const row = sql("SELECT src FROM users WHERE email = '" + email + "'")[0]; ok(!!row && row.src === "ig_intro_ad", "HQ source: users.src = " + (row && row.src));
    await ctx.close(); }

  // 2. January-style ad tags: kept, and open the plan builder
  for (const tag of ["ig_jan_ad", "fb_jan1_ad", "ig_newyear_ad", "ig_jan_reel_ad"]){
    const {ctx, page} = await visit("?src=" + tag + "&utm_medium=paid&fbclid=AbCdEfGh1234");
    ok(await page.evaluate(() => localStorage.getItem("hp-src")) === tag && !(await page.$(".welcome h1")), tag + ": kept, opens the plan builder");
    await ctx.close(); }
  // ?go=plan on a non-ad tag too
  { const {ctx, page} = await visit("?src=x-test&go=plan"); ok(!(await page.$(".welcome h1")), "go=plan opens the plan builder"); await ctx.close(); }

  // 3. a January ad, Google sign-up, then the same Google account signing in again
  { const {ctx, page} = await visit("?src=fb_jan_ad&fbclid=GoOgLeAdClick99"), email = "g-jan-" + Date.now() + "@mileset-test.dev";
    await openSignup(page); await page.check("#a-agree");
    await google(page, idToken({email, given_name: "Gia"})); await page.waitForTimeout(2500); await sleep(1500);
    const cr = await crOf(page), eid = cr[0] && cr[0][3] && cr[0][3].eventID, ev = metaFor(eid);
    ok(cr.length === 1, "Google sign-up: one browser CompleteRegistration (" + cr.length + ")");
    ok(!!ev && ev.custom_data && ev.custom_data.src === "fb_jan_ad" && !/Gia|mileset-test|@/.test(JSON.stringify(ev)), "Google sign-up: Meta server copy, same event ID, src=fb_jan_ad, no personal data");
    const row = sql("SELECT src FROM users WHERE email = '" + email + "'")[0]; ok(!!row && row.src === "fb_jan_ad", "Google sign-up: users.src = " + (row && row.src));
    await ctx.close();
    const n = metaGot.length, v2 = await visit("?src=fb_jan_ad"); await openAuth(v2.page, "authlogin");
    await google(v2.page, idToken({email})); await v2.page.waitForTimeout(2500); await sleep(1500);
    ok(metaGot.length === n && !(await crOf(v2.page)).length, "Google sign-in of an existing member: no sign-up event");
    await v2.ctx.close(); }

  // 4. a test registration: nothing to Meta, not a real member in HQ
  { const n = metaGot.length, {ctx, page} = await visit("?src=ig_intro_ad"), email = "qa-" + Date.now() + "@example.com";
    await emailSignup(page, email, "QA");
    ok(metaGot.length === n, "test account (@example.com): nothing sent to Meta");
    ok(sql("SELECT COUNT(*) AS n FROM users WHERE email = '" + email + "' AND email NOT LIKE '%@example.com' AND id NOT IN (SELECT user_id FROM not_members)")[0].n === 0 &&
       sql("SELECT COUNT(*) AS n FROM users WHERE email = '" + email + "'")[0].n === 1, "test account is made but left out of HQ's real-member counts");
    await ctx.close(); }

  // 5. Dec 9 fix: a sign-up with no ad click (no fbclid). Live, every one of these failed at Meta (user agent alone isn't
  //    enough to match). With the pixel's browser ID (_fbp cookie) it is sent; with neither, it is skipped and logged.
  { const FBP = "fb.1.1765100000000.1234567890", {ctx, page} = await visit("?src=direct-test");
    await ctx.addCookies([{name: "_fbp", value: FBP, url: SITE}]);
    await emailSignup(page, "org-" + Date.now() + "@mileset-test.dev", "Ora");
    const cr = await crOf(page), ev = metaFor(cr[0] && cr[0][3] && cr[0][3].eventID);
    ok(!!ev && ev.user_data.fbp === FBP && !("fbc" in ev.user_data), "no ad click: the server copy carries the pixel's browser ID (fbp) and is sent");
    await ctx.close(); }
  { const n = metaGot.length, {ctx, page} = await visit("?src=direct-test2");
    await emailSignup(page, "org2-" + Date.now() + "@mileset-test.dev", "Ola");
    ok(metaGot.length === n && (await crOf(page)).length === 1, "no ad click and no browser ID: browser event only, no doomed server call");
    ok(sql("SELECT COUNT(*) AS n FROM events WHERE kind = 'meta_capi_skip'")[0].n >= 1 && sql("SELECT COUNT(*) AS n FROM events WHERE kind = 'meta_capi' AND ok = 0")[0].n === 0, "logged as a skip, never as a failure");
    await ctx.close(); }
} catch(e){ ok(false, "test crashed: " + (e && e.stack || e)); }
finally { await stop(); }
console.log(failed ? failed + " failed" : "Ads tracking OK");
process.exit(failed ? 1 : 0);
