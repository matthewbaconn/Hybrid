// Meta ad sign-up tracking (Dec 15, 2026). Meta ads link to the app as ?src=meta_jan_v1_ad / meta_jan_v3_ad / meta_intro_reel_ad
// (plus &go=plan). Checks that such a visitor is counted as "meta" in guest_steps (not "other"), that their sign-up stores the exact
// tag in users.src, that the tag stays in the page address (so Instagram's "Open in Safari" carries it), that the iPhone app keeps a
// tag from a link that opens it, and that HQ adds every ad tag into one "Meta ads" line with each tag listed under it.
//   cd api && node ../tests/meta_ad_src.mjs        (local API on a throwaway database; never live data)
//   NO_API=1 node tests/meta_ad_src.mjs            (static parts only)
// The browser part needs Chromium (Playwright's, or CHROME=/path/to/chrome); without one it posts the same two requests the app
// sends (the guest step and the sign-up, with the tag from the link) straight to the local API and says so.
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
import {spawn, execFileSync} from "node:child_process"; import {mkdtempSync, rmSync} from "node:fs"; import {tmpdir} from "node:os";
import {d1exec} from "./d1_local.mjs";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const TAG = "meta_jan_v1_ad";
const W = fs.readFileSync(path.join(root, "api", "worker.js"), "utf8"), H = fs.readFileSync(path.join(root, "index.html"), "utf8"), V2 = fs.readFileSync(path.join(root, "hq", "v2.js"), "utf8");

// ---------- 1. the server's tag groups (guest_steps.src) ----------
const gs = new Function(W.slice(W.indexOf("const GUEST_SRC"), W.indexOf("const OWN_COOKIE")) + "\nreturn guestSrc;")();
t(["meta_jan_v1_ad", "meta_jan_v3_ad", "meta_intro_reel_ad", "meta", "meta_day1"].every(s => gs(s) === "meta"), "Meta ad tags are their own group, meta (was: other)");
t(gs("x-scale-winner-1207-75e0-v3") === "meta" && gs("ig_intro_ad") === "meta", "older ad tags (x-scale-..., ig_intro_ad) count as Meta ads too, not X or Instagram");
t(gs("ig_bio") === "ig" && gs("x") === "x" && gs("x-post") === "x" && gs("home-goal") === "home" && gs("") === "none" && gs("metal") === "other" && gs("<script>_ad") === "other" && gs("x".repeat(60) + "_ad") === "other",
  "other tags keep their groups (ig_bio -> ig, x -> x), junk stays other");

// ---------- 2. HQ: one "Meta ads" line, each tag listed under it ----------
const pre = "const words = s => String(s); const cap1 = s => String(s).charAt(0).toUpperCase() + String(s).slice(1);\n";
const hq = new Function(pre + V2.slice(V2.indexOf("const SRCN = "), V2.indexOf("const VERD = ")) + "\nreturn {srcGroups, srcName};")();
const G = hq.srcGroups({meta_jan_v1_ad: {signed_up: 3, trained: 1, w1_7d: 1, w2_7d: 0}, meta_intro_reel_ad: {signed_up: 1, trained: 1, w1_7d: 1, w2_7d: 1},
  "x-scale-winner-1207-75e0-v3": {signed_up: 1, trained: 0, w1_7d: 0, w2_7d: 0}, ig_bio: {signed_up: 4, trained: 2, w1_7d: 2, w2_7d: 1}, direct: {signed_up: 2, trained: 0, w1_7d: 0, w2_7d: 0}});
const meta = G.find(r => r.name === "Meta ads");
t(meta && meta.signed_up === 5 && meta.trained === 2 && meta.w2_7d === 1 && meta.tags.map(x => x.k).join() === "meta_jan_v1_ad,meta_intro_reel_ad,x-scale-winner-1207-75e0-v3",
  "HQ adds the ad tags into one Meta ads line (5 joined, 2 trained) with each tag under it (" + JSON.stringify(meta && meta.tags.map(x => [x.k, x.signed_up])) + ")");
t(G.length === 3 && G[0].name === "Meta ads" && G.some(r => r.k === "ig_bio" && r.signed_up === 4) && !G.some(r => r.k === TAG), "other sources stay their own lines, sorted by sign-ups; no ad tag is left on a line of its own");
t(hq.srcGroups({ig_bio: {signed_up: 1}}).every(r => r.name !== "Meta ads"), "no Meta ads line when no one came from an ad");
// Dec 15: an iPhone app install from the App Store or TestFlight can't carry the ad tag, so the sign-up question has
// "An Instagram or Facebook ad"; an untagged member who picks it is counted as said-ad, under Meta ads.
const G2 = hq.srcGroups({"said-ad": {signed_up: 2, trained: 1}, meta_jan_v1_ad: {signed_up: 1}, "said-instagram": {signed_up: 3}});
const m2 = G2.find(r => r.name === "Meta ads");
t(!!m2 && m2.signed_up === 3 && m2.tags.some(x => x.k === "said-ad" && x.name === "They told us: an Instagram or Facebook ad") && G2.some(r => r.k === "said-instagram"),
  "HQ: \"An Instagram or Facebook ad\" answers add into Meta ads; a plain Instagram answer stays its own line");
const SQ = H.slice(H.indexOf("const SRC_Q = "), H.indexOf("function srcAsk"));
t(/\["ad", "An Instagram or Facebook ad"\]/.test(SQ) && /"ad", "instagram"/.test(fs.readFileSync(path.join(root, "api", "worker.js"), "utf8")), "the sign-up question offers the ad answer and the server accepts it");
t(/srcGroups\(\(M\.hs && M\.hs\.sources\) \|\| \{\}\)/.test(V2) && /srcGroups\(hs\.sources\)/.test(V2) && /C\.srcGroups/.test(fs.readFileSync(path.join(root, "hq", "home.js"), "utf8")),
  "HQ's sources table, the members card and the home page bars all use the grouping");

// ---------- 3. the iPhone app keeps a tag from a link that opens it ----------
const ks = H.slice(H.indexOf("const keepSrc = "), H.indexOf("if (App && typeof App.getLaunchUrl"));
const keepWith = (tok, store) => { const ls = {getItem: k => store[k] == null ? null : store[k], setItem: (k, v) => { store[k] = String(v); }};
  return new Function("token", "localStorage", ks + "\nreturn keepSrc;")(tok, ls); };
let st = {}; keepWith(null, st)("https://app.milesetapp.com/?src=" + TAG + "&go=plan");
t(st["hp-src"] === TAG, "iPhone app: a link that opens the app with ?src=" + TAG + " keeps the tag for the sign-up");
st = {"hp-src": "ig_bio"}; keepWith(null, st)("https://app.milesetapp.com/?src=" + TAG);
t(st["hp-src"] === "ig_bio", "iPhone app: first source still wins");
st = {}; keepWith("a".repeat(64), st)("https://app.milesetapp.com/?src=" + TAG); keepWith(null, st)("https://app.milesetapp.com/?src=bad%20tag%3Cx%3E");
t(st["hp-src"] == null, "iPhone app: nothing is kept for a signed-in member or a malformed tag");
t(/App\.getLaunchUrl\(\)\.then\(r => \{ if \(r && r\.url\) keepSrc\(r\.url\); \}\)/.test(H) && /App\.addListener\("appUrlOpen", ev => \{\s*const raw = ev && ev\.url; if \(!raw\) return;\s*keepSrc\(raw\);/.test(H),
  "iPhone app: the tag is read at launch and when a link opens the running app");

// ---------- 4. browser + local API: land from the ad, sign up, read the database ----------
if (!process.env.NO_API){
  const PORT = 8796, API = "http://127.0.0.1:" + PORT, SITE = "http://localhost:8097", dir = mkdtempSync(path.join(tmpdir(), "metasrc-"));
  const sql = q => { const o = d1exec(dir, q); return JSON.parse(o.slice(o.indexOf("[")))[0].results; };
  execFileSync("npx", ["wrangler", "d1", "migrations", "apply", "hybrid", "--local", "--persist-to", dir], {stdio: "ignore", env: {...process.env, CI: "1"}});
  const dev = spawn("npx", ["wrangler", "dev", "--var", "AI_ASK_ALL:0", "--port", String(PORT), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir,
    "--var", "OUTBOX_URL:http://127.0.0.1:1/none"], {stdio: process.env.MS_DEBUG ? "inherit" : "ignore", detached: true});
  const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
  const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
    fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(8097);
  let browser = null;
  try {
    for (let i = 0; i < 40; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await sleep(1500); }
    const email = "meta-ad-" + Date.now() + "@example.com";
    try { const {chromium} = await import("playwright"); browser = await chromium.launch(process.env.CHROME ? {executablePath: process.env.CHROME} : {}); }
    catch(e){ console.log("(no Chromium here: " + String(e && e.message || e).split("\n")[0].slice(0, 120) + "; sending the app's two requests directly)"); }
    if (browser){
      const ctx = await browser.newContext({userAgent: "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36 Instagram 350.0"}), p = await ctx.newPage();
      await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo|connect\.facebook|accounts\.google/, r => r.abort());
      // the app's API calls go to the local API (the page itself is unchanged)
      await p.route(/hybrid-api\.hybridapp\.workers\.dev/, async r => { const q = r.request(), cors = {"access-control-allow-origin": "*", "access-control-allow-headers": "Content-Type, Authorization", "access-control-allow-methods": "GET, POST, PUT, DELETE, OPTIONS"};
        if (q.method() === "OPTIONS") return r.fulfill({status: 204, headers: cors});
        const h = {...q.headers(), origin: "http://localhost:8000"}; delete h.host;
        const res = await fetch(q.url().replace(/^https:\/\/hybrid-api\.hybridapp\.workers\.dev/, API), {method: q.method(), headers: h, body: ["GET", "HEAD"].includes(q.method()) ? undefined : q.postData()});
        return r.fulfill({status: res.status, headers: {...cors, "content-type": res.headers.get("content-type") || "application/json"}, body: Buffer.from(await res.arrayBuffer())}); });
      await p.goto(SITE + "/index.html?src=" + TAG + "&go=plan"); await p.waitForTimeout(1500);
      t(await p.evaluate(() => localStorage.getItem("hp-src")) === TAG, "the ad tag is kept in the browser on arrival");
      t(new URL(p.url()).searchParams.get("src") === TAG, "the tag stays in the page address, so Instagram's Open in Safari carries it to Safari");
      if (!(await p.$('.welcome')) && await p.$('[data-act="d1pick"]')){ await p.click('[data-act="prev"]'); await p.waitForTimeout(300); }
      if (await p.$('.welcome [data-act="authlogin"]')){ await p.click('.welcome [data-act="authlogin"]'); await p.waitForTimeout(200); }
      await p.click('[data-act="authsignup"]'); await p.waitForTimeout(300);
      await p.fill("#a-name", "Meta Ad Test"); await p.fill("#a-email", email); await p.fill("#a-pass", "Metaadtest123-1!");
      if (await p.$('[data-act="heardpick"][data-v="instagram"]')) await p.click('[data-act="heardpick"][data-v="instagram"]');
      await p.check("#a-agree"); await p.click('#authform button[type="submit"]');
      for (let i = 0; i < 40; i++){ if (sql(`SELECT COUNT(*) AS n FROM users WHERE email = '${email}'`)[0].n) break; await sleep(250); }
      await ctx.close();
    } else {
      const post = (u, j) => fetch(API + u, {method: "POST", headers: {"Content-Type": "application/json", Origin: "http://localhost:8000"}, body: JSON.stringify(j)});
      t((await post("/api/guest-step", {step: "door", src: TAG})).status === 200, "API: the front-door guest step with the ad tag is accepted");
      t((await post("/api/signup", {email, password: "Metaadtest123-1!", name: "Meta Ad Test", agree: true, src: TAG, heard: "instagram"})).status === 200, "API: the sign-up with the ad tag is accepted");
    }
    const u = sql(`SELECT src FROM users WHERE email = '${email}'`)[0] || {};
    t(u.src === TAG, "users.src = " + TAG + " for the @example.com sign-up (" + JSON.stringify(u) + ")");
    // iPhone app installed from TestFlight after tapping an ad: no tag on the device, the member picks the ad answer
    const app = "meta-ad-app-" + Date.now() + "@example.com";
    const r2 = await fetch(API + "/api/signup", {method: "POST", headers: {"Content-Type": "application/json", Origin: "http://localhost:8000"}, body: JSON.stringify({email: app, password: "Metaadtest123-1!", name: "App Ad Test", agree: true, heard: "ad"})});
    const u2 = sql(`SELECT COALESCE(src, '') AS src, src_answer FROM users WHERE email = '${app}'`)[0] || {};
    t(r2.status === 200 && u2.src_answer === "ad" && !/meta/.test(u2.src), "an untagged app sign-up that picks the ad answer is saved as src_answer = ad (" + JSON.stringify(u2) + ")");
    const g = sql("SELECT src, step, n FROM guest_steps ORDER BY step");
    t(g.length > 0 && g.every(r => r.src === "meta"), "guest_steps files the visit under meta (" + JSON.stringify(g) + ")");
  } catch(e){ t(false, "test crashed: " + (e && e.stack || e)); }
  finally { try { if (browser) await browser.close(); } catch(e){} srv.close(); try { process.kill(-dev.pid); } catch(e){} try { rmSync(dir, {recursive: true, force: true}); } catch(e){} }
}
console.log(bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
