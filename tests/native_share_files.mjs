// The calendar file and the workouts CSV in the iPhone app (Dec 15, Matthew: "use the native iOS share sheet, and only say
// 'on its way' once it has actually gone"). The app's web view ignores <a download>, so a member saw "on its way" and got
// nothing. Runs index.html with a mocked Capacitor iOS bridge (Share + Filesystem) and checks:
//   - Add workouts to my calendar writes mileset-workouts.ics to the cache and opens the share sheet with it
//   - the "on its way" message appears only after the share sheet finishes, and never when it is closed
//   - Export workouts as CSV goes through the same sheet, with its message only once it has gone
//   - on the web (no bridge) the calendar still downloads as before
// Run: node tests/native_share_files.mjs  (serves this folder itself)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const PORT = 8097;
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(PORT);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const iso = x => x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0");
const today = iso(new Date()), add = (d, n) => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + n); return iso(x); };
const dw = d => (new Date(d + "T12:00:00").getDay() + 6) % 7, monday = add(today, -dw(today));
const PROF = {name: "Casey", goal: "half", raceDate: add(today, 84), weekly: 20, longest: 8, prDist: "none", days: [0, 2, 4, 6], longDay: 6, lifts: 0, liftExp: "Some", weight: 170, start: monday, built: add(today, -3), pv: 1};
const ACTS = [{id: "a1", date: add(today, -2), type: "Run", name: "Easy run", miles: 4, secs: 2400, source: "manual"}];
const b = await chromium.launch();
async function open(native){
  const ctx = await b.newContext({viewport: {width: 390, height: 844}, acceptDownloads: true});
  await ctx.addInitScript(nat => { try { localStorage.setItem("hp-token", "a".repeat(64)); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hp-onb-v1-u1", "1"); } catch(e){}
    if (!nat) return;
    window.__calls = []; window.__shareGo = null;
    const plain = n => new Proxy({}, {get: (_, m) => m === "then" ? undefined : (m === "addListener" ? () => ({remove(){}}) : async o => { window.__calls.push([n, m, o]); return {}; })});
    const Filesystem = {writeFile: async o => { window.__calls.push(["Filesystem", "writeFile", o]); return {uri: "file:///cache/" + o.path}; }};
    const Share = {share: o => { window.__calls.push(["Share", "share", o]); return new Promise((res, rej) => { window.__shareGo = how => how === "cancel" ? rej(new Error("Share canceled")) : res({activityType: "com.apple.UIKit.activity.SaveToFiles"}); }); }};
    window.Capacitor = {isNativePlatform: () => true, getPlatform: () => "ios",
      Plugins: {...Object.fromEntries(["Keyboard", "StatusBar", "Haptics", "App", "Browser", "MilesetAppearance"].map(n => [n, plain(n)])), Filesystem, Share}};
  }, native);
  const p = await ctx.newPage(); p.on("pageerror", e => { console.log("FAIL page error: " + e.message); bad++; });
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo|connect\.facebook\.net/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => { const u = new URL(r.request().url()).pathname;
    if (u === "/api/activities/export") return r.fulfill({json: {activities: ACTS, lifts: [], gear: []}});
    return r.fulfill({json: u === "/api/me" ? {user: {id: "u1", name: "Casey Runner", email: "u1@t.test", terms_at: "2026-11-01T10:00:00Z", created: add(today, -30) + " 10:00:00"}, profile: PROF, activities: ACTS, done: [], features: {},
      strava: {available: false, connected: false}, push: {devices: 0}, settings: {tz: "America/New_York", run_time: "06:30"}} : {ok: true}}); });
  await p.goto("http://localhost:" + PORT + "/"); await p.waitForSelector("#tabbar", {timeout: 15000}); await p.waitForTimeout(800);
  return {ctx, p};
}
const click = (p, sel) => p.evaluate(sel => { const e = document.querySelector(sel); if (!e) throw new Error("missing " + sel); e.click(); }, sel);
const goCal = async p => { if (!(await p.$("[data-act=calics]"))){ await click(p, "[data-act=profile]"); await click(p, ".pfs [data-act=menu]"); await p.waitForTimeout(400); await click(p, '[data-act=go][data-scr="set-notif"]'); await p.waitForTimeout(600); } };
const addToCal = async p => { await goCal(p); await click(p, "[data-act=calics]"); };
const exportCsv = async p => { await click(p, '[data-tab="activities"]'); await p.waitForTimeout(600); await click(p, "[data-act=actcsv]"); };
const toastText = p => p.evaluate(() => { const e = document.querySelector(".toast"); return e ? e.textContent : ""; });
const clearToast = p => p.evaluate(() => { const e = document.querySelector(".toast"); if (e) e.remove(); });
try {
  const {ctx, p} = await open(true);
  await addToCal(p); await p.waitForTimeout(300);
  const calls = await p.evaluate(() => window.__calls.filter(c => c[0] === "Filesystem" || c[0] === "Share"));
  const wr = calls.find(c => c[1] === "writeFile"), sh = calls.find(c => c[1] === "share");
  t(wr && wr[2].path === "mileset-workouts.ics" && wr[2].directory === "CACHE" && wr[2].encoding === "utf8" && /BEGIN:VCALENDAR/.test(wr[2].data), "the calendar file is written to the app's cache as mileset-workouts.ics");
  t(sh && sh[2].files && sh[2].files[0] === "file:///cache/mileset-workouts.ics", "the iOS share sheet opens with that file");
  t(!/on their way/.test(await toastText(p)), "no \"on its way\" while the share sheet is still open");
  await p.evaluate(() => window.__shareGo("done")); await p.waitForTimeout(200);
  t(/on their way to your calendar/.test(await toastText(p)), "\"on its way\" shows once the file has gone (" + (await toastText(p)).slice(0, 50) + ")");
  await clearToast(p);
  await addToCal(p); await p.waitForTimeout(300);
  await p.evaluate(() => window.__shareGo("cancel")); await p.waitForTimeout(200);
  t(!/on their way/.test(await toastText(p)), "closing the share sheet shows no \"on its way\"");
  await p.evaluate(() => { window.__calls = []; }); await clearToast(p);
  await exportCsv(p); await p.waitForTimeout(500);
  const c2 = await p.evaluate(() => window.__calls.filter(c => c[0] === "Filesystem" || c[0] === "Share"));
  const w2 = c2.find(c => c[1] === "writeFile");
  t(w2 && /^mileset-workouts-\d{4}-\d{2}-\d{2}\.csv$/.test(w2[2].path) && /Easy run/.test(w2[2].data), "the CSV goes to the share sheet as a file (" + (w2 && w2[2].path) + ")");
  t(!/Exported/.test(await toastText(p)), "no \"Exported\" while the sheet is open");
  await p.evaluate(() => window.__shareGo("done")); await p.waitForTimeout(200);
  t(/Exported 1 workout\./.test(await toastText(p)), "\"Exported 1 workout.\" once it has gone");
  await ctx.close();
  const w = await open(false);
  const [dl] = await Promise.all([w.p.waitForEvent("download", {timeout: 5000}), addToCal(w.p)]);
  t(dl.suggestedFilename() === "mileset-workouts.ics", "on the web the calendar still downloads (" + dl.suggestedFilename() + ")");
  await w.ctx.close();
} catch(e){ console.log("FAIL " + e.message); bad++; }
await b.close(); srv.close();
console.log(bad ? bad + " FAILED" : "ALL PASS"); process.exit(bad ? 1 : 0);
