// Paid ad landing (Dec 7): a visitor from a paid ad (?src=<channel>_ad, e.g. the Intro Reel's ?src=ig_intro_ad) opens the
// "See your Day 1" picker, the same screen the website's go=plan links open, and keeps the ad's tag for the sign-up.
// Other tags (ig, ig_bio, none) still open the welcome screen. Mocks the API; no network, no member data.
//   node tests/ad_landing.mjs
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const PORT = +(process.env.PORT || 8097);
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(PORT);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const b = await chromium.launch();
async function open(query){
  const ctx = await b.newContext({viewport: {width: 390, height: 844}}), p = await ctx.newPage(), errs = [];
  p.on("pageerror", e => errs.push(e.message));
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  await p.route(/workers\.dev|api\.milesetapp\.com|\/api\//, r => new URL(r.request().url()).pathname.startsWith("/api/") ? r.fulfill({json: {left: 76}}) : r.fallback());
  await p.goto("http://localhost:" + PORT + "/index.html" + query); await p.waitForTimeout(900);
  const out = {picker: !!(await p.$('[data-act="d1pick"]')), welcome: !!(await p.$('.welcome [data-act="d1"]')), src: await p.evaluate(() => localStorage.getItem("hp-src")),
    text: (await p.innerText("body")).replace(/\s+/g, " "), errs};
  if (out.picker){ await p.click('[data-act="prev"]'); await p.waitForTimeout(250); out.backToSignup = !!(await p.$('.welcome [data-act="authlogin"]')); }
  await ctx.close(); return out;
}
const ad = await open("?src=ig_intro_ad&fbclid=IwTEST");
t(ad.picker && /Set up your first week/.test(ad.text) && /Lifting days/.test(ad.text), "?src=ig_intro_ad opens the See your Day 1 picker (goal, lifting days, long run day)");
t(ad.src === "ig_intro_ad", "the ad's tag is kept for the sign-up");
t(ad.backToSignup, "Back from the picker reaches the welcome screen's sign-up");
t(!ad.errs.length, "no page errors" + (ad.errs.length ? ": " + ad.errs[0] : ""));
for (const [q, name] of [["?src=fb_leg_ad", "another channel's ad tag"], ["?src=ig_intro_ad&go=plan", "the ad tag with go=plan"]])
  t((await open(q)).picker, name + " opens the picker too");
for (const [q, name] of [["?src=ig", "?src=ig"], ["?src=ig_bio", "?src=ig_bio"], ["", "no tag"], ["?src=ad", "a bare ?src=ad"], ["?src=road", "?src=road (ends in ad, no underscore)"]]){
  const o = await open(q); t(!o.picker && o.welcome, name + " still opens the welcome screen");
}
await b.close(); srv.close();
console.log(bad ? bad + " ad landing check(s) failed" : "ad landing: all checks pass");
process.exit(bad ? 1 : 0);
