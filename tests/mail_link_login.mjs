// Email links keep the login (incident activation-none-trained, Nov 27, 2026). Every member who joined before the
// Nov 21 move has their login saved only at app.hybrdrunning.com, but with the switch on every email's button opens
// app.milesetapp.com, where they landed signed out. All 9 plan holders who never trained joined before the move; 8 got
// the first-workout email and none opened the app after it. Email links now carry ?m=1, and a signed-out tab that
// opens such a link on the new address steps once to the old one, which hands the login straight back (#move=).
// Serves this folder at both addresses inside the browser (no live site, API mocked). Checks:
//   - old-address login + email link on the new address -> signed in on the new address at #today, no token or ?m=1 left in the bar
//   - a login already on the new address is kept (no hop, never swapped for the old one)
//   - an ordinary visit (no ?m=1) never leaves the new address
//   - signed out on both addresses -> one hop and back, then the sign-in screen (no loop)
//   - the Worker's member emails mark their app links with ?m=1
// Dec 3 (security: login CSRF): the link carries a one-time code from the server (/api/move/start), never the login, and
// a link never signs anyone in without showing whose account it is:
//   - a link someone else made, opened signed out: "Sign in as Sam?" and nothing happens until the member says so ("Not me" keeps them signed out)
//   - the same link opened while signed in as someone else: "Switch to Sam?", staying is the easy answer, nothing changes by itself
//   - a link for the account already signed in here asks nothing and changes nothing
//   - the member's own hop (a ?m=1 email link: this tab asked for it, proof kept in this tab) needs no question
//   - a made-up hop proof (hn) does not skip the question
// Run: node tests/mail_link_login.mjs
import {chromium} from "playwright";
import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const NEWA = "https://app.milesetapp.com", OLDA = "https://app.hybrdrunning.com";
const OLD_T = "a".repeat(64), NEW_T = "b".repeat(64), CODE = "c".repeat(64), FIN_T = "d".repeat(64);   // FIN_T: the fresh session the server gives when a code is used
const b = await chromium.launch();

async function run({oldToken = null, newToken = null, url, you = false, click = null}){
  const ctx = await b.newContext({viewport: {width: 390, height: 844}, serviceWorkers: "block"});
  const visits = [];
  for (const host of [NEWA, OLDA]) await ctx.route(host + "/**", r => {
    let p = new URL(r.request().url()).pathname; if (p.endsWith("/")) p += "index.html";
    const f = path.join(root, p);
    if (r.request().resourceType() === "document") visits.push(r.request().url());
    if (!fs.existsSync(f)) return r.fulfill({status: 404, body: ""});
    r.fulfill({status: 200, contentType: types[path.extname(p)] || "application/octet-stream", body: fs.readFileSync(f)});
  });
  // the API: /api/home says the switch is on; the sign-in link calls answer like the Worker; anything else never answers (the login must survive, never be judged)
  const calls = [], cors = {"access-control-allow-origin": "*", "access-control-allow-headers": "Content-Type, Authorization", "access-control-allow-methods": "GET, POST, OPTIONS"};
  await ctx.route("https://hybrid-api.hybridapp.workers.dev/**", r => {
    const q = r.request(), p = new URL(q.url()).pathname, j = o => r.fulfill({status: 200, contentType: "application/json", headers: cors, body: JSON.stringify(o)});
    if (q.method() === "OPTIONS") return r.fulfill({status: 204, headers: cors});
    if (p === "/api/home") return j({live: true, app: NEWA + "/", site: "https://milesetapp.com/"});
    if (p === "/api/move/start"){ calls.push(p); const a = q.headers()["authorization"] || ""; return a === "Bearer " + OLD_T ? j({code: CODE}) : r.fulfill({status: 401, contentType: "application/json", headers: cors, body: "{}"}); }
    if (p === "/api/move/peek"){ calls.push(p); return j({name: "Sam", email: "sam@example.com", you}); }
    if (p === "/api/move/finish"){ calls.push(p); return j({token: FIN_T}); }
    /* hang */ });
  await ctx.route(/^https:\/\/(?!app\.(milesetapp|hybrdrunning)\.com|hybrid-api)/, r => r.abort());
  await ctx.addInitScript(([oldToken, newToken, OLDA, NEWA]) => {
    try { if (sessionStorage.getItem("seeded")) return; sessionStorage.setItem("seeded", "1");
      const t = location.origin === OLDA ? oldToken : location.origin === NEWA ? newToken : null;
      if (t) localStorage.setItem("hp-token", t); } catch(e){}
  }, [oldToken, newToken, OLDA, NEWA]);
  const page = await ctx.newPage();
  await page.goto(url);
  await page.waitForTimeout(3500);
  const sheet = await page.locator(".sheet").first().innerText({timeout: 500}).catch(() => null);
  if (click && sheet){ await page.locator(click).click(); await page.waitForTimeout(2000); }
  const out = {url: page.url(), visits, calls, sheet, token: await page.evaluate(() => localStorage.getItem("hp-token")).catch(() => null)};
  await ctx.close();
  return out;
}

let r = await run({oldToken: OLD_T, url: NEWA + "/?m=1#today"});
t(r.url.startsWith(NEWA + "/") && r.token === FIN_T && !r.sheet, "email link, login only on the old address: signed in on the new address with a fresh session, no question asked (" + r.url + ")");
t(/#today$/.test(r.url) && !/m=1|move=/.test(r.url), "lands on #today with no token or ?m=1 in the address bar");
t(r.visits.some(u => u.startsWith(OLDA)) && r.visits.length <= 3, "one step to the old address and back (" + r.visits.length + " page loads)");

r = await run({oldToken: OLD_T, newToken: NEW_T, url: NEWA + "/?m=1#today"});
t(r.token === NEW_T && !r.visits.some(u => u.startsWith(OLDA)), "a login already on the new address is kept: no hop, never swapped");

r = await run({oldToken: OLD_T, url: NEWA + "/#today"});
t(!r.visits.some(u => u.startsWith(OLDA)) && r.token === null, "an ordinary visit without ?m=1 never leaves the new address");

r = await run({url: NEWA + "/?m=1#today"});
t(r.url.startsWith(NEWA + "/") && r.token === null && r.visits.length <= 3 && !/m=1/.test(r.url), "signed out everywhere: one hop and back, then sign in (no loop, " + r.visits.length + " page loads)");

r = await run({oldToken: OLD_T, url: OLDA + "/?m=1#today"});
t(r.url.startsWith(NEWA + "/") && r.token === null && /Sign in as Sam\?/.test(r.sheet || ""), "an old-address link (this tab did not ask for the hop): asks first, signs nobody in by itself");
r = await run({oldToken: OLD_T, url: OLDA + "/?m=1#today", click: "#mvgo"});
t(r.token === FIN_T && !/m=1|move=/.test(r.url) && /#today$/.test(r.url), "…and after \"Sign in as Sam\" the member is in on the new address (" + r.url + ")");

// Dec 3: login CSRF. A link someone else made carries THEIR code.
const evil = NEWA + "/#move=" + CODE;
r = await run({url: evil});
t(r.token === null && /Sign in as Sam\?/.test(r.sheet || "") && !/move=/.test(r.url), "someone else's link, signed out: asks \"Sign in as Sam?\", signs nobody in, the code is gone from the address bar");
t(r.calls.includes("/api/move/peek") && !r.calls.includes("/api/move/finish"), "…and the code was only looked at, not used");
r = await run({url: evil, click: "#mvno"});
t(r.token === null && r.calls.every(c => c !== "/api/move/finish"), "\"Not me\" keeps the member signed out and uses nothing up");
r = await run({url: evil, click: "#mvgo"});
t(r.token === FIN_T && r.calls.includes("/api/move/finish"), "\"Sign in as Sam\" signs in with the fresh session");
r = await run({url: evil + "&hn=" + "e".repeat(16)});
t(r.token === null && /Sign in as Sam\?/.test(r.sheet || ""), "a made-up hop proof does not skip the question");
r = await run({newToken: NEW_T, url: evil});
t(r.token === NEW_T && /Switch to Sam\?/.test(r.sheet || "") && /signed in as/.test(r.sheet || ""), "someone else's link, signed in as another account: asks \"Switch to Sam?\", the login stays");
r = await run({newToken: NEW_T, url: evil, click: "#mvno"});
t(r.token === NEW_T && !r.calls.includes("/api/move/finish"), "\"Stay signed in\" keeps the login and uses nothing up");
r = await run({newToken: NEW_T, url: evil, click: "#mvgo"});
t(r.token === FIN_T, "\"Switch to Sam\" switches, only because the member said so");
r = await run({newToken: NEW_T, url: evil, you: true});
t(r.token === NEW_T && !r.sheet && !r.calls.includes("/api/move/finish"), "a link for the account already signed in here asks nothing and changes nothing");
r = await run({newToken: NEW_T, url: NEWA + "/#move=" + NEW_T});
t(r.token === NEW_T && !r.calls.includes("/api/move/finish"), "the old link format (a session token) signs nobody in");

// Worker: every member email's app link carries ?m=1 (links are written as app.milesetapp.com)
// Dec 23: the words live in api/member_mail.mjs and api/weekly_mail.mjs, so read the links from the finished emails (html and text).
const {welcomeContent, firstWorkoutContent, nudgeContent, updateContent} = await import("../api/member_mail.mjs"), {weeklyMail} = await import("../api/weekly_mail.mjs"), {featureLink} = await import("../api/weekly_features.mjs");
const mm = {name: "Sam", unsub: "https://api.example/u"};
const mails = [welcomeContent(mm), firstWorkoutContent({...mm, when: "Today", title: "Easy run"}), nudgeContent(mm), updateContent({...mm, subject: "An update", body: "Hey Sam,\n\nNews."}),
  weeklyMail({body: "Hey Sam,\n\nThanks.", unsub: mm.unsub, features: [{icon: "run", title: "A", line: "B", link: featureLink("plan"), kind: "plan", fresh: true}]})];
const w = mails.map(m => m.html + "\n" + m.text).join("\n") + "\n" + fs.readFileSync(path.join(root, "api/worker.js"), "utf8");
// Nov 28 (#173): the first-workout nudge links straight to app.milesetapp.com with its own ?src= tag, so count both addresses.
// Pictures (the invite page's preview image) are not links.
const links = [...w.matchAll(/https:\/\/app\.(?:hybrdrunning|milesetapp)\.com\/[^"'\s\\<]*/g)].map(m => m[0].replace(/&amp;/g, "&"))
  .filter(u => !/\/brand\//.test(u) && !/\.png(\?v=\d+)?$/.test(u) && !/^https:\/\/app\.(?:hybrdrunning|milesetapp)\.com\/$/.test(u))
  .filter(u => !/[?&]src=ios-banner\b/.test(u));   // Dec 10: the website's iPhone launch banner (IOS_LAUNCH_BANNER), not an email link
const marked = u => { try { return new URL(u).searchParams.get("m") === "1"; } catch(e){ return false; } };
t(links.length >= 10 && mails.every(m => /[?&](?:amp;)?m=1/.test(m.html) && /[?&]m=1/.test(m.text)) && links.every(marked), "member emails mark their app links with ?m=1 (" + links.length + " links" + (links.filter(u => !marked(u)).length ? "; unmarked: " + links.filter(u => !marked(u)).join(" ") : "") + ")");

await b.close();
console.log(bad ? bad + " FAILED" : "ALL PASS");
process.exit(bad ? 1 : 0);
