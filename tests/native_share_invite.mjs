// Invite and crew sharing in the iPhone app (Dec 15, Matthew: "Invite and crew sharing: use the native iOS share sheet").
// Runs index.html with a mocked Capacitor iOS bridge and checks:
//   - More > Invite a friend opens Capacitor's Share with the invite text and link
//   - a crew's Share invite opens it with the crew name and code
//   - closing the sheet copies nothing and shows nothing; on the web with no share sheet the invite is copied as before
// Run: node tests/native_share_invite.mjs  (serves this folder itself)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const PORT = 8099;
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(PORT);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const iso = x => x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0");
const today = iso(new Date()), add = (d, n) => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + n); return iso(x); };
const dw = d => (new Date(d + "T12:00:00").getDay() + 6) % 7, monday = add(today, -dw(today));
const PROF = {name: "Casey", goal: "half", raceDate: add(today, 84), weekly: 20, longest: 8, prDist: "none", days: [0, 2, 4, 6], longDay: 6, lifts: 0, liftExp: "Some", weight: 170, start: monday, built: add(today, -3), pv: 1};
const CREW = {id: "cr1", name: "Dawn Patrol", code: "DAWN42", metric: "workouts", members: 2, owner: true, nickname: "Casey", board: [{nickname: "Casey", value: 12, you: true}, {nickname: "Sam", value: 8}]};
const b = await chromium.launch();
async function open(native){
  const ctx = await b.newContext({viewport: {width: 390, height: 844}, permissions: ["clipboard-read", "clipboard-write"]});
  await ctx.addInitScript(nat => { try { localStorage.setItem("hp-token", "a".repeat(64)); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hp-onb-v1-u1", "1"); } catch(e){}
    try { delete Navigator.prototype.share; } catch(e){}
    if (!nat) return;
    window.__shares = []; window.__shareHow = "done";
    const plain = n => new Proxy({}, {get: (_, m) => m === "then" ? undefined : (m === "addListener" ? () => ({remove(){}}) : async () => ({}))});
    const Share = {share: async o => { window.__shares.push(o); if (window.__shareHow === "cancel") throw new Error("Share canceled"); return {activityType: "com.apple.UIKit.activity.Message"}; }};
    window.Capacitor = {isNativePlatform: () => true, getPlatform: () => "ios",
      Plugins: {...Object.fromEntries(["Keyboard", "StatusBar", "Haptics", "App", "Browser", "MilesetAppearance"].map(n => [n, plain(n)])), Share}};
  }, native);
  const p = await ctx.newPage(); p.setDefaultTimeout(8000); p.on("crash", () => console.log("FAIL page crashed")); p.on("close", () => { if (process.env.DBG) console.log("page closed"); }); p.on("console", m => { if (process.env.DBG) console.log("console: " + m.text()); }); p.on("pageerror", e => { console.log("FAIL page error: " + e.message); bad++; });
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo|connect\.facebook\.net/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => { const u = new URL(r.request().url()).pathname;
    return r.fulfill({json: u === "/api/me" ? {user: {id: "u1", name: "Casey Runner", email: "u1@t.test", terms_at: "2026-11-01T10:00:00Z", created: "2026-10-01 10:00:00"}, profile: PROF, activities: [], done: [], features: {}, crews: [CREW],
      strava: {available: false, connected: false}, push: {devices: 0}, settings: {tz: "America/New_York"}} : {ok: true}}); });
  await p.goto("http://localhost:" + PORT + "/"); await p.waitForSelector("#tabbar", {timeout: 15000}); await p.waitForTimeout(800);
  return {ctx, p};
}
const click = (p, sel) => p.evaluate(sel => { const e = document.querySelector(sel); if (!e) throw new Error("missing " + sel); e.click(); }, sel);
const has = (p, sel) => p.evaluate(sel => !!document.querySelector(sel), sel);
const invite = async p => { if (!(await has(p, "[data-act=invite]"))){ await click(p, "[data-act=profile]"); await click(p, ".pfs [data-act=menu]"); await p.waitForSelector("[data-act=invite]", {timeout: 5000}); await p.waitForTimeout(300); } await click(p, "[data-act=invite]"); };
const toastText = p => p.evaluate(() => { const e = document.querySelector(".toast"); return e ? e.textContent : ""; });
try {
  const {ctx, p} = await open(true);
  await invite(p); await p.waitForTimeout(400);
  let sh = await p.evaluate(() => window.__shares);
  t(sh.length === 1 && /training with Mileset/.test(sh[0].text) && /https?:\/\//.test(sh[0].text), "Invite a friend opens the iOS share sheet with the invite and link");
  t(!/copied/i.test(await toastText(p)), "and doesn't fall back to copying");
  await p.evaluate(() => { window.__shareHow = "cancel"; });
  await invite(p); await p.waitForTimeout(400);
  t(!/copied/i.test(await toastText(p)), "closing the sheet copies nothing");
  await p.evaluate(() => { window.__shareHow = "done"; window.__shares = []; });
  await p.reload(); await p.waitForSelector("[data-act=profile]", {timeout: 15000}); await p.waitForTimeout(600);
  await click(p, '[data-act="profile"]'); await click(p, '.pfs [data-tab="more"]'); await p.waitForSelector('[data-act="go"][data-scr="crews"]', {timeout: 5000});
  await click(p, '[data-act="go"][data-scr="crews"]'); await p.waitForSelector('[data-act="crewopen"]', {timeout: 5000});
  await click(p, '[data-act="crewopen"]'); await p.waitForTimeout(500);
  await click(p, '[data-act="crewshare"]'); await p.waitForTimeout(400);
  sh = await p.evaluate(() => window.__shares);
  t(sh.length === 1 && /Dawn Patrol/.test(sh[0].text) && /DAWN42/.test(sh[0].text), "a crew's Share invite opens the iOS share sheet with its name and code");
  await ctx.close();
  const w = await open(false);
  await invite(w.p); await w.p.waitForTimeout(400);
  t(/Invite copied/.test(await toastText(w.p)) && /training with Mileset/.test(await w.p.evaluate(() => navigator.clipboard.readText())), "on the web with no share sheet, the invite is copied as before");
  await w.ctx.close();
} catch(e){ console.log("FAIL " + e.message); bad++; }
await b.close().catch(() => {}); srv.close();
console.log(bad ? bad + " FAILED" : "ALL PASS"); process.exit(bad ? 1 : 0);
