import fs from "node:fs"; import {chromium} from "playwright"; import http from "node:http"; import path from "node:path";
// Status words stand on their own (Dec 22, Matthew: "There's a little exclamation point next to what it says, and I want to ... get rid of that",
// "minimal, clean, aesthetic"): no "!", "✕" or "✓" in front of a status on Today, Progress or a workout. The word always says it, so
// colour is never the only sign, and the ring keeps its full label for VoiceOver. A ✓ that marks something you did (a done set) stays.
// Made-up member, no live API.  Run: node tests/status_words.mjs
let bad = 0; const t = (ok, name, info) => { if (!ok) bad++; console.log((ok ? "ok   " : "FAIL ") + name + (ok || info == null ? "" : " :: " + JSON.stringify(info))); };
const src = fs.readFileSync("index.html", "utf8");
const left = src.split("\n").map((l, i) => [i + 1, l]).filter(([, l]) => /(chip|paWd|\bt|pmx-c)\b[^\n]{0,80}["'`>](!|✕|✓) (?=["'A-Z])/.test(l) && !/ask-done|hit all your reps/.test(l)).map(([n]) => n);
t(!left.length, "no status in the code starts with a mark", left);
const hs = fs.readFileSync("tests/coach_bar_clear.mjs", "utf8"), cut = (a, b) => hs.slice(hs.indexOf(a), hs.indexOf(b));
const {ME, NOW} = new Function("const add=(d,n)=>{const x=new Date(d+'T12:00:00Z');x.setUTCDate(x.getUTCDate()+n);return x.toISOString().slice(0,10)};" + cut("const NOW", "const add") + cut("const USER", "let bad") + "; return {ME,NOW};")();
ME.activities.forEach(a => { a.mi = a.distance_mi; a.minutes = a.moving_sec / 60; a.type = a.type === "Run" ? "run" : "lift"; });
const T = {".html": "text/html", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p === "/") p = "/index.html"; fs.readFile(path.join(process.cwd(), p), (e, b) => { if (e){ r.writeHead(404); return r.end(); } r.writeHead(200, {"content-type": T[path.extname(p)] || "text/plain"}); r.end(b); }); }); await new Promise(o => srv.listen(0, "127.0.0.1", o)); const U = "http://127.0.0.1:" + srv.address().port;
const day = NOW.slice(0, 10), b = await chromium.launch(), OUT = process.env.OUT;
for (const [lev, night, word] of [["low", {sleep: 41, hrv: 38, rhr: 66}, /Rest|Take it easy/], ["high", {sleep: 91, hrv: 78, rhr: 48}, /Ready/]]) for (const th of ["dark", "light"]){
  const me = JSON.parse(JSON.stringify(ME)), days = []; for (let i = 20; i >= 0; i--){ const d = new Date(day + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() - i); const v = i ? {sleep: 80, hrv: 60, rhr: 52} : night; days.push({date: d.toISOString().slice(0, 10), source: "garmin", sleep_score: v.sleep, sleep_h: v.sleep > 60 ? 7.8 : 5.1, hrv: v.hrv, rhr: v.rhr, bb: v.sleep, stress: 30}); }
  me.health = days; me.garmin = {available: true, connected: true};
  const ctx = await b.newContext({viewport: {width: 393, height: 852}, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: th}); await ctx.clock.setFixedTime(new Date(NOW));
  await ctx.addInitScript(th => { for (const [k, v] of [["hp-token", "test"], ["hy-new", "9999"], ["hy-nask", String(Date.now())], ["hy-nonew", "1"], ["hy-ftour", "1"], ["hy-theme", th]]) localStorage.setItem(k, v); }, th);
  await ctx.route("**/*", r => { const u = new URL(r.request().url()); if (u.origin === U) return r.continue(); if (u.pathname === "/api/me") return r.fulfill({json: me}); if (u.hostname.endsWith("workers.dev")) return r.fulfill({json: {ok: true, items: [], list: []}}); return r.abort(); });
  const p = await ctx.newPage(), errs = []; p.on("pageerror", e => errs.push(e.message)); await p.goto(U + "/"); await p.waitForSelector("#tabbar:not([hidden])"); await p.waitForTimeout(900);
  await p.evaluate(() => { for (const k of document.querySelectorAll(".back")){ const x = k.querySelector('[data-act="close"],.x'); x ? x.click() : k.click(); } }); await p.waitForTimeout(500);
  const seen = async tab => { await p.click('#tabbar [data-tab="' + tab + '"]'); await p.waitForTimeout(600); return p.evaluate(() => [...document.querySelectorAll("#app .pane:not(.off) .pa-chip, #app .pane:not(.off) .pa-wd, #app .pane:not(.off) .t6chip, #app .pane:not(.off) .pmx-v, #app .pane:not(.off) .t6r, #app .pane:not(.off) .pv6-chip, #app .pane:not(.off) .tdy.t6 .card:first-of-type")].filter(e => e.checkVisibility()).map(e => e.innerText.replace(/\s+/g, " ").trim())); };
  const today = await seen("today"), ring = await p.locator('[data-act="t6rec"]').first().evaluate(e => [e.innerText.replace(/\s+/g, " "), e.getAttribute("aria-label")]).catch(() => null);
  t(ring && word.test(ring[0]) && !/[!✕✓]/.test(ring[0]), lev + " " + th + ": the Recovery ring says it in words, no mark", ring); t(ring && word.test(ring[1] || ""), lev + " " + th + ": VoiceOver hears the same word", ring);
  if (OUT) await p.screenshot({path: OUT + "/today-" + lev + "-" + th + ".png"});
  const prog = await seen("training"); if (OUT) await p.screenshot({path: OUT + "/progress-" + lev + "-" + th + ".png"}); const all = [...today, ...prog, ...await seen("plan")];
  t(all.length > 3 && !all.some(x => /(^|\s)[!✕✓] [A-Z0-9]/.test(x)), lev + " " + th + ": no status on Today, Progress or Plan starts with a mark", all.filter(x => /[!✕✓]/.test(x))); t(!errs.length, lev + " " + th + ": no errors", errs); await ctx.close();
}
await b.close(); srv.close(); console.log(bad ? bad + " FAIL" : "status words: all pass"); process.exit(bad ? 1 : 0);
