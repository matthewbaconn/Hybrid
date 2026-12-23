// Emergency words in the coach get help at once (Dec 22): chest pain, fainting, can't breathe. Never the upgrade page, never a wait for
// the AI or a signal. Part 1 the words, part 2 the real app with a mocked API that refuses every question. Made-up member.
//   cd api && node ../tests/coach_emergency.mjs   (serves this folder itself)
import "../plan.js"; import {chromium} from "playwright"; import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import {fileURLToPath} from "node:url";
const HP = globalThis.HP, root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), PORT = 8157; let bad = 0; const t = (ok, n) => { console.log((ok ? "ok   " : "FAIL ") + n); if (!ok) bad++; };
const has = q => !!(HP.urgentHelp && HP.urgentHelp(q));
for (const q of ["I'm having chest pain on my run", "my chest hurts", "My chest feels really tight", "pain in my chest after the hills", "pressure in chest", "I fainted this morning", "I almost blacked out", "I can’t breathe", "trouble breathing at night", "is this a heart attack"]) t(has(q), "gets help: " + q);
for (const q of ["Chest day or legs today?", "Swap bench press for another chest exercise", "I have trouble breathing in freestyle", "My legs hurt", "heart rate too high on easy runs?", "I passed my goal", "What should I eat before my long run?", "chest strap or wrist heart rate?", ""]) t(!has(q), "a normal question: " + (q || "(empty)"));
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html"; fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(PORT);
const b = await chromium.launch(), ctx = await b.newContext({viewport: {width: 390, height: 844}, serviceWorkers: "block"}), p = await ctx.newPage(); let asked = 0;
p.on("pageerror", e => t(false, "page error: " + e.message));
await ctx.addInitScript(() => { try { localStorage.setItem("hp-token", "a".repeat(64)); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-nask", String(Date.now())); } catch(e){} });
await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo|accounts\.google/, r => r.abort());
await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => { const u = new URL(r.request().url()).pathname;
  if (u === "/api/ask"){ asked++; return r.fulfill({status: 402, json: {error: "You've used all 3 free coach questions this week.", code: "PAYWALL", feature: "coach"}}); }
  if (u === "/api/me") return r.fulfill({json: {user: {id: "u1", name: "Avery Tester", email: "avery@t.test", terms_at: "2026-11-01T10:00:00Z", created: "2026-11-01T10:00:00Z"}, profile: {name: "Avery", goal: "fitness", days: [1, 3, 5], longDay: 5, weight: 170, height: 70, age: 30, sex: "m", weekly: 15, longest: 6, lifts: 0},
    coach: true, ai: {on: true, asked: true, needs: false, available: true}, features: {ask: true}, activities: [], done: [], settings: {onb: {done: "2026-11-02"}}, strava: {available: true, connected: false}, garmin: {available: true, connected: false}, push: {devices: 0}}});
  return r.fulfill({json: u === "/api/founding" ? {left: 80, max: 100, members: 20} : {}}); });
await p.goto("http://localhost:" + PORT + "/?test=1"); await p.waitForSelector("#tabbar", {state: "visible", timeout: 10000}); await p.waitForTimeout(500);
await p.locator('[data-act="askopen"]').first().click(); await p.waitForSelector("#ask-q"); await p.fill("#ask-q", "I have chest pain when I run"); await p.keyboard.press("Enter"); await p.waitForTimeout(700);
const x = await p.innerText("body"); t(/get medical help right away/.test(x) && /911/.test(x), "the coach says to get medical help"); t(asked === 0 && !/Mileset Pro gives|per month/.test(x), "nothing was sent, and no upgrade page");
await p.locator("#ask-q").fill("What should I eat before my run?").catch(() => {}); await p.keyboard.press("Enter"); await p.waitForTimeout(500); t(asked === 1, "the next normal question still goes to the coach");
await b.close(); srv.close(); console.log(bad ? bad + " failed" : "Coach emergency words OK"); process.exit(bad ? 1 : 0);
