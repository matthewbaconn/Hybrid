// The day-7 question (backlog #4, Nov 30, 2026): a week after joining, Today asks once "What almost made you quit?" (or
// "What's kept you from starting?" before the first workout), one tap, then points to the one thing that helps. The answer
// goes to settings (q7, q7k); the Worker keeps the first answer and the nightly stores totals only. Mocks the API.
// Run: node tests/day7_question.mjs  (serves this folder itself; SHOTS=<dir> saves phone screenshots)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(8097);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
let me = null; const put = [];
const b = await chromium.launch();
const iso = x => x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0");
const today = iso(new Date()), add = (d, n) => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + n); return iso(x); };
const dw = d => (new Date(d + "T12:00:00").getDay() + 6) % 7, monday = add(today, -dw(today));
const prof = {name: "Casey", goal: "fitness", weekly: 20, longest: 6, prDist: "none", days: [0,1,2,3,4,5,6], longDay: 6, lifts: 0, liftExp: "Some", weight: 170, start: add(monday, -7), built: add(today, -8), pv: 2};
const base = (joined, extra) => ({user: {id: "abcdef1234567890", name: "Casey Runner", email: "u1@t.test", terms_at: "2026-11-01T10:00:00Z", created: add(today, -joined) + "T10:00:00Z"},
  profile: prof, activities: [], done: [], features: {}, strava: {available: true, connected: false}, garmin: {available: true, connected: false}, ...extra});
const days = n => Array.from({length: n}, (_, i) => add(today, -1 - i) + "-0");
async function page(){
  const ctx = await b.newContext({viewport: {width: 390, height: 844}}), p = await ctx.newPage();
  p.on("pageerror", e => { console.log("FAIL page error: " + e.message); bad++; });
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev|\/api\//, async r => {
    const u = new URL(r.request().url());
    if (u.pathname === "/api/me") return r.fulfill({json: me});
    if (u.pathname === "/api/founding") return r.fulfill({json: {left: 80}});
    if (u.pathname === "/api/settings" && r.request().method() === "PUT"){ const j = JSON.parse(r.request().postData() || "{}"); if (j.q7) put.push(j.q7 + ":" + j.q7k); return r.fulfill({json: {settings: {...(me.settings || {}), ...(j.q7 ? {q7: j.q7, q7k: j.q7k} : {})}}}); }
    if (u.pathname === "/api/invites") return r.fulfill({json: {joined: 0, plan: 0, reward: {have: 0, need: 2}}});
    return r.fulfill({json: {ok: true}});
  });
  await ctx.addInitScript(() => { try { localStorage.setItem("hp-token", "test"); (localStorage.setItem("hy-new", "9999"), localStorage.setItem("hy-nod1p", "1")); localStorage.setItem("hy-nask", String(Date.now())); } catch(e){} });
  return {ctx, p};
}
const open = async (p, j) => { me = j; await p.goto("http://localhost:8097/"); await p.waitForSelector("#tabbar", {timeout: 15000}); await p.waitForTimeout(900); };
const txt = p => p.$eval(".q7c", e => e.innerText.replace(/\s+/g, " ")).catch(() => "");
const shot = async (p, f) => { if (!process.env.SHOTS) return; await p.waitForTimeout(1500); await p.evaluate(() => { const c = document.querySelector(".q7c"); if (c) c.scrollIntoView({block: "center"}); }); await p.waitForTimeout(300); await p.screenshot({path: process.env.SHOTS + "/" + f}); };
try {
  let {ctx, p} = await page();
  await open(p, base(5));
  t(!(await p.$(".q7c")), "joined 5 days ago: no question yet");
  await open(p, base(8));
  t(/What's kept you from starting\?/.test(await txt(p)), "joined 8 days ago, never trained: What's kept you from starting? (" + (await txt(p)).slice(0, 80) + ")");
  t((await p.$$(".q7c [data-act=q7pick]")).length === 6, "five answers plus Not now");
  await shot(p, "q7-start.png");
  await p.click('.q7c [data-v=time]'); await p.waitForTimeout(400);
  t(put.join() === "time:start", "the server is told the answer and which question (" + put.join() + ")");
  t(/Pause my plan/.test(await txt(p)) && !!(await p.$('.q7c [data-act=pauseopen]')), "No time: it points to Pause my plan");
  await shot(p, "q7-tip.png");
  await p.click('.q7c [data-act=pauseopen]'); await p.waitForTimeout(400);
  t(!!(await p.$('[data-act=pauseset]')), "the button opens the pause sheet");
  await p.keyboard.press("Escape").catch(() => {}); await p.evaluate(() => { const c = document.querySelector('[data-act=close]'); if (c) c.click(); }); await p.waitForTimeout(300);
  await p.click('.q7c [data-act=q7done]').catch(() => {}); await p.waitForTimeout(300);
  t(!(await p.$(".q7c")), "Done: the card is gone");
  t(/^time start abcdef12$/.test(await p.evaluate(() => localStorage.getItem("hy-q7"))), "the answer is remembered on this phone, for this account");
  await open(p, base(9, {settings: {q7: "time", q7k: "start"}}));
  t(!(await p.$(".q7c")), "reopened: never asked twice");
  await ctx.close();

  ({ctx, p} = await page());
  await open(p, base(10, {done: days(2)}));
  t(/What almost made you quit\?/.test(await txt(p)), "trained member: What almost made you quit?");
  await p.click('.q7c [data-v=hard]'); await p.waitForTimeout(400);
  t(put.slice(-1)[0] === "hard:quit" && !!(await p.$('.q7c [data-act=edit]')), "Plan felt too hard: it offers Change days or miles (" + put.slice(-1)[0] + ")");
  await ctx.close();

  ({ctx, p} = await page());
  await open(p, base(10, {done: days(2)}));
  await p.click('.q7c [data-v=sync]'); await p.waitForTimeout(400);
  t(!!(await p.$('.q7c [data-act=go][data-scr=set-watch]')), "Watch or sync trouble: Link your watch");
  await open(p, base(10, {done: days(2)}));
  t(!(await p.$(".q7c")), "after an answer this phone never asks again, even before the server has it");
  await ctx.close();

  ({ctx, p} = await page());
  await open(p, base(10));
  await p.click('.q7c [data-v=skip]'); await p.waitForTimeout(400);
  t(!(await p.$(".q7c")) && put.slice(-1)[0] === "skip:start", "Not now: gone, and saved as skip so it isn't asked again (" + put.slice(-1)[0] + ")");
  await ctx.close();

  ({ctx, p} = await page());
  await ctx.addInitScript(() => { try { localStorage.setItem("hy-q7", "good quit"); } catch(e){} });
  const n0 = put.length; await open(p, base(10, {done: days(2)}));
  t(!(await p.$(".q7c")) && put.slice(n0).join() === "good:quit", "answered on this phone before the server knew: sent once (" + put.slice(n0).join() + ")");
  await ctx.close();

  ({ctx, p} = await page());
  await ctx.addInitScript(() => { try { localStorage.setItem("hy-q7", "good quit zzzzzzzz"); } catch(e){} });
  const n1 = put.length; await open(p, base(10));
  t(!!(await p.$(".q7c")) && put.length === n1, "another account's answer on this phone: this member is still asked, nothing sent for them");
  await ctx.close();

  ({ctx, p} = await page());
  await open(p, base(10, {done: days(3), features: {refreward: true}}));
  t(!!(await p.$(".pmc")) && !(await p.$(".q7c")), "the partner ask is showing: no second ask on the same screen");
  await open(p, base(10, {features: {source: true}}));
  t(!!(await p.$(".srcq")) && !(await p.$(".q7c")), "the how-did-you-hear question is showing: the day-7 question waits");
  await ctx.close();
} catch(e){ console.log("FAIL error: " + e.message); bad++; }
await b.close(); srv.close();
console.log(bad ? bad + " FAILED" : "ALL PASS"); process.exit(bad ? 1 : 0);
