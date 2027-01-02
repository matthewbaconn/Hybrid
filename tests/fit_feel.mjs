// Fit and feel (Dec 21, 2026, Matthew: "nothing misaligned or uneven or text falling out of boxes and also it FEELS smooth and
// not just looks it, it should feel like a real iOS app in every way"). Runs index.html as the iPhone app (mocked Capacitor bridge,
// Haptics calls recorded) with a fake member, no live API, at 320 and 393 wide, Dark and Light, and checks:
//   - the rest blocks between strides on Today's workout bar stay small (a card style called .rec also matched them, so on a
//     strides day they were 30 px boxes running off the right edge of the session card)
//   - on/off settings are iOS switches (51 x 31, right of their label, inside the card), not web check boxes
//   - a switch and a segmented control each give one haptic tap, a primary button never more than one; a tap whose own handler already gives one
//     (a tab change) doesn't get a second
//   - the invite page never shows a raw program error to a member
// Run: node tests/fit_feel.mjs
import fs from "node:fs"; import http from "node:http"; import path from "node:path";
import { createRequire } from "node:module";
const { chromium } = createRequire(process.cwd() + "/package.json")("playwright");
const root = process.cwd();
let failed = 0; const ok = (c, m) => { console.log((c ? "ok   " : "::error::") + m); if (!c) failed++; };
const MIME = { html: "text/html; charset=utf-8", js: "text/javascript", css: "text/css", svg: "image/svg+xml", png: "image/png", woff2: "font/woff2", json: "application/json", webmanifest: "application/manifest+json" };
const srv = http.createServer((q, r) => { const p = decodeURIComponent(new URL(q.url, "http://x").pathname).replace(/^\//, "") || "index.html", f = path.join(root, p);
  if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()){ r.writeHead(404); return r.end(); }
  r.writeHead(200, { "Content-Type": MIME[f.split(".").pop()] || "application/octet-stream" }); fs.createReadStream(f).pipe(r); });
await new Promise(r => srv.listen(0, "127.0.0.1", r)); const BASE = "http://127.0.0.1:" + srv.address().port + "/index.html";
const day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const ME = { user: { id: "u1", name: "Tess", email: "t@t.test", terms_at: "2026-11-01T00:00:00Z" },
  profile: { name: "Tess", goal: "half", start: day(-9), raceDate: day(70), goalSec: 6240, weekly: 20, longest: 8, prDist: "10k", prSec: 2910, weight: 178, lifts: 2, liftExp: "Some", days: [0, 1, 2, 3, 4, 5, 6], longDay: 6 },
  activities: [], done: [], health: [], weights: [], food: [], features: {}, ai: { on: true, asked: true, needs: false, available: true }, coach: true,
  garmin: { available: true, connected: false }, strava: { available: true, connected: false }, settings: { tz: "America/New_York", run_time: "07:00" } };
const GO = (p, x) => p.evaluate(x => { const b = document.createElement("button"); b.dataset.act = "go"; b.dataset.scr = x; document.querySelector(".view").appendChild(b); b.click(); }, x);
const haps = p => p.evaluate(() => window.__calls.filter(c => c[0] === "Haptics" && c[1] !== "selectionStart").length);
const tapOnce = async (p, sel) => { const before = await haps(p); const has = await p.evaluate(s => { const e = [...document.querySelectorAll(s)].find(e => e.getBoundingClientRect().width > 0); if (!e) return false; e.click(); return true; }, sel);
  await p.waitForTimeout(250); return has ? (await haps(p)) - before : null; };

const b = await chromium.launch(); const errs = [];
for (const theme of ["dark", "light"]) for (const W of [320, 393]){
  const tag = theme + " " + W;
  const ctx = await b.newContext({ viewport: { width: W, height: 852 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  await ctx.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo|connect\.facebook\.net/, r => r.abort());
  await ctx.route(/hybrid-api\.hybridapp\.workers\.dev/, r => { const u = new URL(r.request().url()).pathname;
    if (u === "/api/me") return r.fulfill({ json: ME }); if (u === "/api/invites") return r.fulfill({ status: 500, json: { error: "boom" } }); return r.fulfill({ json: { ok: true } }); });
  const p = await ctx.newPage(); p.on("pageerror", e => errs.push(tag + ": " + e.message));
  await p.addInitScript(th => { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-ftour", "1");
    if (th === "light") localStorage.setItem("hy-theme", "light");
    window.__calls = [];
    const rec = name => new Proxy({}, { get: (_, m) => m === "then" ? undefined : (m === "addListener" ? () => ({ remove(){} }) : async o => { window.__calls.push([name, m, o]); return name === "MilesetHealthKit" ? { available: true } : {}; }) });
    window.Capacitor = { isNativePlatform: () => true, getPlatform: () => "ios", Plugins: Object.fromEntries(["Keyboard", "StatusBar", "Haptics", "App", "Browser", "MilesetAppearance", "MilesetHealthKit", "MilesetStoreKit"].map(n => [n, rec(n)])) };
  }, theme);
  await p.goto(BASE); await p.waitForTimeout(2200); await p.keyboard.press("Escape");

  // 1. the strides bar: a rest block is a thin block, not a 30 px card
  const eb = await p.evaluate(() => { const t = document.createElement("div"); t.className = "tdy"; t.innerHTML = '<div class="eb" style="width:120px"><i class="z5" style="flex:.03;height:90%"></i><i class="rec z1" style="flex:.075;height:35%"></i><i class="z5" style="flex:.03;height:90%"></i></div>';
    document.body.appendChild(t); const e = t.querySelector(".eb"), i = t.querySelector("i.rec"), r = i.getBoundingClientRect(), er = e.getBoundingClientRect(), cs = getComputedStyle(i);
    const out = { h: Math.round(r.height), right: Math.round(r.right), ebRight: Math.round(er.right), pad: cs.paddingLeft, border: cs.borderTopWidth, last: Math.round(t.querySelector("i:last-child").getBoundingClientRect().right) }; t.remove(); return out; });
  ok(eb.h <= 11 && eb.pad === "0px" && eb.border === "0px" && eb.last <= eb.ebRight, `${tag}: strides rest blocks stay thin and inside the bar (${JSON.stringify(eb)})`);
  // 1b. Today's workout card: the last strides bars stay inside the card's padding (Boss's Today pictures, Dec 21: they ran nearly to the edge)
  for (const n of [6, 12]){
    const sb = await p.evaluate(n => { const t = document.createElement("div"); t.className = "tdy t6"; t.style.cssText = "position:absolute;left:0;top:0;width:260px";
      let blocks = ""; for (let k = 0; k < n; k++){ blocks += '<i class="z5" style="flex:0.033;height:100%"></i>'; if (k < n - 1) blocks += '<i class="rec z1" style="flex:0.075;height:35%"></i>'; }
      /* the same markup effortBar writes on a strides day, with its own min-width for 3 px blocks and 2 px gaps */
      t.innerHTML = '<div class="t6shape"><div class="effort"><div class="eg" style="flex:3.000"><div class="eb"><i class="z1" style="flex:3.000;height:40%"></i></div><span><b>Easy</b></span></div><div class="eg" data-edge="1" style="flex:' + (n * .033 + (n - 1) * .075).toFixed(3) + ';min-width:' + ((2 * n - 1) * 3 + (2 * n - 2) * 2) + 'px"><div class="eb">' + blocks + '</div><span><b>Strides</b></span></div></div></div>';
      document.body.appendChild(t); const e = t.querySelector(".effort"), er = e.getBoundingClientRect(); let mx = 0; e.querySelectorAll("i").forEach(k => { const q = k.getBoundingClientRect(); if (q.width) mx = Math.max(mx, q.right); });
      const out = {right: Math.round(er.right), last: Math.round(mx)}; t.remove(); return out; }, n);
    ok(sb && sb.last <= sb.right, `${tag}: ${n} strides on a 260 px workout card stay inside it (${JSON.stringify(sb)})`);
  }

  // 2. on/off settings are switches, beside their label, inside the card
  await GO(p, "set-train"); await p.waitForTimeout(700);
  const sw = await p.evaluate(() => [...document.querySelectorAll(".tgl")].filter(l => l.getBoundingClientRect().width > 0).map(l => { const i = l.querySelector("input"), s = l.querySelector("span"), ir = i.getBoundingClientRect(), sr = s.getBoundingClientRect(), c = l.closest(".card, section") || document.body, cr = c.getBoundingClientRect();
    return { w: Math.round(ir.width), h: Math.round(ir.height), rightOfText: ir.left >= sr.right - 1, inside: ir.right <= cr.right + 0.5 && sr.left >= cr.left, mid: Math.abs((ir.top + ir.bottom) / 2 - (sr.top + sr.bottom) / 2) <= Math.max(2, sr.height / 2) }; }));
  ok(sw.length > 0, `${tag}: Coaching and training shows its on/off settings (${sw.length})`);
  ok(sw.every(s => s.w === 51 && s.h === 31), `${tag}: each on/off setting is an iOS-size switch (${JSON.stringify(sw.map(s => s.w + "x" + s.h))})`);
  ok(sw.every(s => s.rightOfText && s.inside && s.mid), `${tag}: each switch sits right of its label, level with it, inside the card`);
  ok(await tapOnce(p, ".tgl input") === 1, `${tag}: flipping a switch gives one haptic tap`);

  // 3. a segmented control and a primary button
  await GO(p, "set-hr"); await p.waitForTimeout(700);
  const seg = await tapOnce(p, ".seg button:not(.on):not([aria-pressed=true]), .zseg button:not(.on)");
  ok(seg === null || seg === 1, `${tag}: a segmented control gives one haptic tap (${seg})`);
  await GO(p, "set-email"); await p.waitForTimeout(700);
  ok(await tapOnce(p, ".btn.primary") <= 1, `${tag}: a primary button gives at most one haptic tap (a plain one is quiet since Jan 1, 2027: tests/haptics.mjs)`);
  // a save that ends in a "Saved" message gives the success haptic (the weigh-in)
  await GO(p, "weight"); await p.waitForTimeout(700);
  const n0 = await p.evaluate(() => window.__calls.length);
  const hasW = await p.evaluate(() => { const i = [...document.querySelectorAll("#w-lb")].find(e => e.getBoundingClientRect().width > 0), b = [...document.querySelectorAll('[data-act="wsave"]')].find(e => e.getBoundingClientRect().width > 0); if (!i || !b) return false; i.value = "171.4"; b.click(); return true; });
  await p.waitForTimeout(600);
  const sc = await p.evaluate(n => window.__calls.slice(n).filter(c => c[0] === "Haptics").map(c => c[1] + ":" + (c[2] && (c[2].type || c[2].style))), n0);
  ok(hasW && sc.includes("notification:SUCCESS"), `${tag}: saving a weigh-in gives the success haptic (${sc.join(",")})`);
  // any Save button that reaches the server ends in the success haptic (heart rate zones)
  await GO(p, "set-hr"); await p.waitForTimeout(700);
  const n1 = await p.evaluate(() => window.__calls.length);
  const hasH = await p.evaluate(() => { const hb = document.querySelector("#hr-base"); if (hb) hb.value = "188"; const b = [...document.querySelectorAll('[data-act="hrsave"]')].find(e => e.getBoundingClientRect().width > 0); if (b) b.click(); return !!b; });
  await p.waitForTimeout(700);
  const hs = await p.evaluate(n => window.__calls.slice(n).filter(c => c[0] === "Haptics").map(c => c[1] + ":" + (c[2] && (c[2].type || c[2].style))), n1);
  ok(!hasH || hs.filter(x => x === "notification:SUCCESS").length === 1, `${tag}: saving heart rate zones gives one success haptic (${hasH ? hs.join(",") : "no Save button"})`);
  // a tab change gives its own tap, and only one
  ok(await tapOnce(p, '#tabbar button[data-tab="plan"]') === 1, `${tag}: a tab change gives exactly one haptic tap`);

  // tab labels level with each other (the Today mark sat half a pixel low)
  const tops = await p.evaluate(() => [...document.querySelectorAll(".tabbar button span")].map(e => e.getBoundingClientRect().top));
  ok(tops.length && Math.max(...tops) - Math.min(...tops) < 0.25, `${tag}: tab bar labels sit on one line (${tops.map(t => t.toFixed(1)).join(",")})`);
  // settings rows: plain glyphs, no colored tiles; zone and pace rows: no colored stripe down the left
  await GO(p, "settings"); await p.waitForTimeout(700);
  const tiles = await p.evaluate(() => [...document.querySelectorAll(".slist > .srow > svg.ic, .scards > .scard .mi > svg.ic")].filter(e => e.getBoundingClientRect().width > 0).map(e => getComputedStyle(e).backgroundColor));
  ok(tiles.length > 0 && tiles.every(c => c === "rgba(0, 0, 0, 0)"), `${tag}: Settings rows show plain icons, no colored tiles (${tiles.length})`);
  for (const [scr, sel] of [["set-hr", ".zr"], ["t-paces", ".pz"]]){ await GO(p, scr); await p.waitForTimeout(600);
    const bl = await p.evaluate(s => [...document.querySelectorAll(s)].filter(e => e.getBoundingClientRect().width > 0).map(e => parseFloat(getComputedStyle(e).borderLeftWidth)), sel);
    ok(bl.length > 0 && bl.every(w => w === 0), `${tag}: ${scr} rows have no colored stripe down the left (${bl.join(",")})`); }
  // segmented labels never break inside a word (Recovery's "Readines/s" at 320)
  await p.evaluate(() => { const b = [...document.querySelectorAll("#tabbar button, .pfs button")].find(b => b.dataset.tab === "training"); if (b) b.click(); }); await p.waitForTimeout(400);
  await p.evaluate(() => { const b = document.querySelector('[data-tab2="recovery"]'); if (b) b.click(); }); await p.waitForTimeout(500);
  const segs = await p.evaluate(() => [...document.querySelectorAll(".mseg button")].filter(b => b.getBoundingClientRect().width > 0 && !/\s/.test(b.textContent.trim())).map(b => { const r = document.createRange(); r.selectNodeContents(b); return b.textContent.trim() + ":" + r.getClientRects().length; }));
  ok(segs.every(x => x.endsWith(":1")), `${tag}: one-word segment labels stay on one line (${segs.join(" ")})`);

  // 5. clipped descenders (Boss, Dec 21: "Message your coach" cut off the bottom of g and y): every one-line text box that hides its
  //    overflow is at least as tall as its font's ascent plus descent, the coach bar's label included
  for (const fs of [16, 28]){
    const clip = await p.evaluate(fs => { document.documentElement.style.fontSize = fs + "px"; const ab = document.querySelector("#askbar"); if (ab) ab.hidden = false;
      const cv = document.createElement("canvas").getContext("2d"), bad = [];
      for (const e of document.querySelectorAll("#askbar .t, #tabbar *, .ibar *, .view *")){
        const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
        const c = getComputedStyle(e); if (!/hidden|clip/.test(c.overflowY) || c.whiteSpace !== "nowrap") continue;
        const t = [...e.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join("").trim(); if (!/[gjpqy]/.test(t)) continue;
        cv.font = c.font; const m = cv.measureText(t), need = Math.max(m.actualBoundingBoxAscent + m.actualBoundingBoxDescent, (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent) * .9), have = e.clientHeight - parseFloat(c.paddingTop) - parseFloat(c.paddingBottom) + parseFloat(c.paddingBottom);
        if (have + 0.5 < need) bad.push((e.className || e.tagName) + " '" + t.slice(0, 24) + "' " + have.toFixed(1) + "<" + need.toFixed(1));
      }
      document.documentElement.style.fontSize = ""; return bad; }, fs);
    ok(clip.length === 0, `${tag}: no one-line label clips its g, j, p, q or y at ${fs}px text (${clip.slice(0, 4).join("; ")})`);
  }

  // 4. no raw program errors on the invite page
  await GO(p, "invites"); await p.waitForTimeout(900);
  const txt = await p.evaluate(() => document.body.innerText);
  ok(!/Cannot read|undefined|TypeError|HTTP 5\d\d/.test(txt), `${tag}: the invite page shows no program error text`);
  await ctx.close();
}
ok(!errs.length, "no page errors" + (errs.length ? ": " + errs.slice(0, 3).join(" | ") : ""));
await b.close(); srv.close();
console.log(failed ? `${failed} fit/feel check(s) failed` : "all fit/feel checks passed"); process.exit(failed ? 1 : 0);
