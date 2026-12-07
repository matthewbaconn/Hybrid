// Embeddable HYROX pace calculator (Dec 6, 2026): shared math, the /embed page, its backlink, framing headers, the snippet
// on the main page. Plain node, no network; the browser part uses Playwright when it can be imported (local static server).
//   node tests/embed_calc.mjs
import fs from "node:fs"; import path from "node:path"; import http from "node:http"; import vm from "node:vm";
import {PAGE_HEADERS, EMBED_HEADERS, pageHeaders, isEmbedPath} from "../api/security.mjs";
import {fileURLToPath} from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const home = path.join(root, "home");
let bad = 0; const ok = (c, m) => { if (!c){ bad++; console.log("FAIL " + m); } else console.log("ok   " + m); };
const read = f => fs.readFileSync(path.join(root, f), "utf8");

// ---- 1. shared math (evaluated like a browser script, no window, then with a fake window) ----
const mathSrc = read("home/hyrox-math.js");
const sandbox = {}; vm.createContext(sandbox); vm.runInContext(mathSrc, sandbox);
const HM = sandbox.HyroxMath || (sandbox.module && sandbox.module.exports);
ok(HM && typeof HM.compute === "function" && typeof HM.fmt === "function" && HM.ST.length === 8, "hyrox-math.js evaluates in a bare vm context and exposes ST, fmt, compute");
const win = {}; new Function("window", mathSrc)(win);
ok(win.HyroxMath && win.HyroxMath.ST.length === 8, "sets window.HyroxMath in a browser-like scope");
ok(HM.fmt(5135) === "1:25:35" && HM.fmt(-265) === "-4:25" && HM.fmt(59) === "0:59" && HM.fmt(3600) === "1:00:00", "fmt formats h:mm:ss, m:ss and negatives");
// the page's old formula, kept here as the reference
function old(run, st, zone, goal){
  const stT = st.reduce((a, b) => a + b, 0), runT = run * 8, total = runT + stT + zone;
  return {stT, runT, total, gap: total - goal, need: (goal - stT - zone) / 8};
}
const defSt = HM.ST.map(s => s[2] * 60 + s[3]);
const d = HM.compute({run: 330, st: defSt, zone: 300, goal: 5400});
const o = old(330, defSt, 300, 5400);
ok(d.total === 5135 && HM.fmt(d.total) === "1:25:35" && d.total === o.total, "default inputs give a 1:25:35 total (5135 s), same as the old formula");
ok(d.runT === 2640 && d.stT === 2195 && d.gap === -265 && d.need === o.need && HM.fmt(d.need) === "6:03" && d.status === "on", "defaults: run 44:00, stations 36:35, 4:25 under a 1:30 goal, 6:03/km needed");
ok(d.mix === "Running 44:00 (51%) · stations 36:35 (43%) · Roxzone 5:00 (6%)." && /^You're on track: you could average 6:03 per km/.test(d.needText), "mix and need text identical to the page's wording");
ok(d.checkpoints.length === 16 && d.checkpoints[0].name === "Run 1" && d.checkpoints[1].name === "SkiErg" && d.checkpoints[15].name === "Wall Balls" && Math.abs(d.checkpoints[15].clock - 5135) < 1e-6, "16 checkpoints, last clock equals the total");
let same = true;
for (let k = 0; k < 300; k++){
  const run = 150 + Math.floor(Math.random() * 400), st = defSt.map(x => Math.floor(Math.random() * 700)), zone = Math.floor(Math.random() * 900), goal = Math.floor(Math.random() * 9000);
  const a = HM.compute({run, st, zone, goal}), b = old(run, st, zone, goal);
  if (a.total !== b.total || a.stT !== b.stT || a.runT !== b.runT || (goal > 0 && a.gap !== b.gap)) same = false;
  if (goal > 0 && (b.need > 120) !== (a.need !== null)) same = false;
}
ok(same, "300 random inputs match the old formula (total, stations, run, gap, need rule)");
ok(HM.compute({run: 0, st: [], zone: 0, goal: 0}).total === 0 && HM.compute({run: 300, st: defSt, zone: 0, goal: 2000}).status === "tight", "empty inputs give no total; a goal eaten by stations reports 'tight'");

// ---- 2. framing headers (pure helper) ----
const frame = p => pageHeaders(new Headers({"content-type": "text/html", "set-cookie": "a=1", "x-frame-options": "SAMEORIGIN"}), {embed: isEmbedPath(p)});
const e = frame("/embed/hyrox-pace-calculator");
ok(e.get("content-security-policy") === "frame-ancestors *; object-src 'none'; base-uri 'self'" && e.get("x-frame-options") === null, "/embed/hyrox-pace-calculator: frame-ancestors * and no X-Frame-Options");
ok(e.get("set-cookie") === null, "embed response never carries Set-Cookie");
ok(e.get("strict-transport-security") && e.get("x-content-type-options") === "nosniff" && /microphone=\(\)/.test(e.get("permissions-policy")), "embed keeps HSTS, nosniff and Permissions-Policy");
ok(isEmbedPath("/embed/hyrox-pace-calculator/") && isEmbedPath("/embed/a-1"), "trailing slash and hyphen/digit names are embeds");
for (const p of ["/", "/hyrox-pace-calculator", "/hyrox-pace-calculator.html", "/embed", "/embed/", "/embedx/hyrox-pace-calculator", "/hq", "/app", "/embed/../hq", "/embed/..", "/embed/a/b", "/embed//x", "/embed/%2e%2e/hq", "/embed/a%2fb", "/EMBED/x", "/Embed/x", "/embed/X", "/embed/a.html", "/x/embed/y", "", undefined]){
  const h = frame(p);
  ok(!isEmbedPath(p) && h.get("x-frame-options") === "DENY" && /frame-ancestors 'none'/.test(h.get("content-security-policy")), "not an embed, stays DENY + frame-ancestors 'none': " + JSON.stringify(p));
}
const plain = pageHeaders(new Headers());
ok(JSON.stringify([...plain]) === JSON.stringify([...pageHeaders(new Headers(), {embed: false})]) && plain.get("x-frame-options") === "DENY" && PAGE_HEADERS["X-Frame-Options"] === "DENY", "no options = today's headers exactly");
ok(!("X-Frame-Options" in EMBED_HEADERS), "EMBED_HEADERS has no X-Frame-Options");
const w = read("api/worker.js");
ok(/const embed = siteKind\(host\) === "site" && isEmbedPath\(u\.pathname\)/.test(w) && /pageHeaders\(h, \{embed\}\)/.test(w), "worker: embed only on the public website host (siteKind 'site')");
ok(/if \(!embed && env && ctx\)(\{ const seen = | )countView/.test(w) && /const tag = embed \? "" : clarityTag/.test(w), "worker: embed loads are not counted as visits and get no Clarity tag");
ok(/const GUEST_SRC = \["embed", "pdf",/.test(w), "GUEST_SRC has embed and pdf");

// ---- 3. page files ----
const emb = read("home/embed/hyrox-pace-calculator.html"), main = read("home/hyrox-pace-calculator.html");
ok(/<meta name="robots" content="noindex">/.test(emb) && /<link rel="canonical" href="https:\/\/milesetapp\.com\/hyrox-pace-calculator">/.test(emb), "embed: noindex + canonical to the main page");
ok(/<script src="\/hyrox-math\.js"><\/script>/.test(emb) && /<script src="\/hyrox-math\.js"><\/script>/.test(main), "both pages load /hyrox-math.js");
for (const bad1 of ["localStorage", "sessionStorage", "document.cookie", "clarity", "gtag", "fbq", "googletagmanager", "application/ld+json", "<nav", "<footer", "fonts.googleapis"]) ok(!new RegExp(bad1, "i").test(emb), "embed has no " + bad1);
ok(!/#34D399|green|#3[0-9a-f]d399/i.test(emb), "embed has no green");
ok(![...emb.matchAll(/(?:src|href)="(https?:)?\/\/[^"]+"/g)].some(m => !/^(src|href)="https:\/\/milesetapp\.com\//.test(m[0]) ), "embed references no external host except milesetapp.com links");
ok(/id="pow" href="https:\/\/milesetapp\.com\/hyrox-pace-calculator\?src=embed" target="_blank" rel="noopener"/.test(emb), "default backlink has ?src=embed, target=_blank, rel=noopener");
ok(!/innerHTML/.test(emb), "embed never uses innerHTML");
const fnSrc = emb.slice(emb.indexOf("/*backlink-start*/"), emb.indexOf("/*backlink-end*/"));
const backlink = new Function(fnSrc + "; return backlink;")();
ok(backlink("https://www.example.com/page") === "https://milesetapp.com/hyrox-pace-calculator?src=embed&site=www.example.com", "referrer www.example.com/page -> ...?src=embed&site=www.example.com");
ok(backlink("") === "https://milesetapp.com/hyrox-pace-calculator?src=embed" && backlink("not a url") === "https://milesetapp.com/hyrox-pace-calculator?src=embed" && backlink(undefined) === "https://milesetapp.com/hyrox-pace-calculator?src=embed", "no or bad referrer -> no &site=");
ok(backlink("https://EXAMPLE.org:8080/x?a=1") === "https://milesetapp.com/hyrox-pace-calculator?src=embed&site=example.org", "host lowercased, port and path dropped");
const long = backlink("https://" + "a".repeat(100) + ".com/");
ok(new URL(long).searchParams.get("site").length === 60, "site capped at 60 chars");
ok(!/[<>"' ]/.test(backlink("https://exämple.com/")) && new URL(backlink("https://exämple.com/")).searchParams.get("site") === "xn--exmple-cua.com", "non-ascii host comes out punycode, only [a-z0-9.-]");
const snip = '<iframe src="https://milesetapp.com/embed/hyrox-pace-calculator" title="HYROX pace calculator by Mileset" width="100%" height="640" style="border:0;width:100%;max-width:640px" loading="lazy"></iframe>';
const esc = snip.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
ok(main.includes(esc) && /id="embedcopy"[^>]*>Copy code</.test(main) && /readonly/.test(main.slice(main.indexOf('id="embedcode"') - 20, main.indexOf('id="embedcode"') + 80)), "main page: read-only snippet (title, width=100%, height, loading=lazy) and Copy code button");
ok(/@media print\{\.embedbox,/.test(main) && /Add this calculator to your site/.test(main), "main page: embed section hidden in print");
ok(/navigator\.clipboard\.writeText/.test(main) && /select\(\)/.test(main) && /"Copied"/.test(main), "copy button: clipboard API, select() fallback, 'Copied' label");

// ---- 4. browser checks (optional) ----
let chromium = null; try { ({chromium} = await import("playwright")); } catch (x) { console.log("note playwright not importable; browser checks skipped"); }
if (chromium){
  const types = {".html": "text/html", ".js": "text/javascript", ".png": "image/png"};
  const srv = http.createServer((q, r) => {
    let p = decodeURIComponent(q.url.split("?")[0]); if (p === "/hyrox-pace-calculator" || p === "/embed/hyrox-pace-calculator") p += ".html";
    const f = path.join(home, p);
    fs.readFile(f, (er, b) => { if (er || !f.startsWith(home)){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(f)] || "application/octet-stream"}); r.end(b); });
  }).listen(0);
  const base = "http://localhost:" + srv.address().port;
  let b; try { b = await chromium.launch(process.env.CHROME ? {executablePath: process.env.CHROME} : {}); } catch (x) { console.log("note chromium not launchable; browser checks skipped: " + String(x.message).split("\n")[0]); }
  if (b){
    const txt = (p, s) => p.locator(s).innerText();
    for (const width of [320, 390, 640]){
      const ctx = await b.newContext({viewport: {width, height: 640}}), p = await ctx.newPage(), reqs = [], errs = [];
      p.on("request", r => reqs.push(r.url())); p.on("pageerror", x => errs.push(String(x)));
      await p.goto(base + "/embed/hyrox-pace-calculator", {referer: "https://www.example.com/page"});
      ok(/1:25:35/.test(await txt(p, "#ofin")) && /^-4:25$/.test(await txt(p, "#ogap")) && /^6:03/.test(await txt(p, "#oneed")), width + "px: defaults show 1:25:35, -4:25, 6:03 /km");
      await p.fill("#rm", "6");
      ok(/1:33:35/.test(await txt(p, "#ofin")) && /^\+3:35$/.test(await txt(p, "#ogap")) && /3:35 out of the stations/.test(await txt(p, "#need")), width + "px: editing the run pace updates finish, gap and need text");
      await p.fill("#sm0", "9"); ok(/1:38:35/.test(await txt(p, "#ofin")), width + "px: editing a station updates the finish");
      await p.fill("#gh", "0"); await p.fill("#gm", "0"); await p.fill("#gs", "0");
      ok(/^–$/.test(await txt(p, "#ogap")) && /^–$/.test(await txt(p, "#oneed")), width + "px: no goal clears gap and pace needed");
      const ov = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      ok(ov <= 0, width + "px: no horizontal overflow (" + ov + ")");
      ok(await p.locator("#pow").getAttribute("href") === "https://milesetapp.com/hyrox-pace-calculator?src=embed&site=www.example.com", width + "px: backlink href built from the referrer");
      ok(await p.locator("#pow").getAttribute("target") === "_blank" && /noopener/.test(await p.locator("#pow").getAttribute("rel")), width + "px: backlink opens a new tab with noopener");
      const colors = await p.evaluate(() => [...document.querySelectorAll("*")].map(e => getComputedStyle(e)).flatMap(s => [s.color, s.backgroundColor, s.borderTopColor]).filter(c => { const m = c.match(/\d+/g); return m && +m[1] > +m[0] + 40 && +m[1] > +m[2] + 20; }));
      ok(colors.length === 0, width + "px: no green-ish computed colours");
      const st = await p.evaluate(() => ({ls: localStorage.length, ss: sessionStorage.length, ck: document.cookie}));
      ok(st.ls === 0 && st.ss === 0 && st.ck === "", width + "px: nothing in localStorage, sessionStorage or cookies");
      ok(reqs.every(u => u.startsWith(base + "/")) && errs.length === 0, width + "px: only same-origin requests, no page errors " + errs.join(";"));
      if (width === 320){ await p.locator("summary").click(); ok(await p.locator("#card tr").count() === 16, "checkpoint card opens with 16 rows"); }
      await ctx.close();
    }
    { const ctx = await b.newContext({viewport: {width: 390, height: 640}}), p = await ctx.newPage();
      await p.goto(base + "/embed/hyrox-pace-calculator");
      ok(await p.locator("#pow").getAttribute("href") === "https://milesetapp.com/hyrox-pace-calculator?src=embed", "no referrer: backlink has no site=");
      await ctx.close(); }
    { // the main page: same numbers, section present, copy button works
      const ctx = await b.newContext({viewport: {width: 390, height: 844}, permissions: ["clipboard-read", "clipboard-write"]}), p = await ctx.newPage(), errs = [];
      p.on("pageerror", x => errs.push(String(x)));
      await p.route(/fonts\.googleapis|fonts\.gstatic|app\.milesetapp|hybrid-api/, r => r.abort());
      await p.goto(base + "/hyrox-pace-calculator");
      ok(/1:25:35/.test(await txt(p, "#ofin")) && /^-4:25$/.test(await txt(p, "#ogap")) && /^6:03/.test(await txt(p, "#oneed")) && await p.locator("#card tr").count() === 16, "main page: same numbers and 16-row card from the shared math");
      ok(/Running 44:00 \(51%\)/.test(await txt(p, "#mix")) && /^You're on track/.test(await txt(p, "#need")), "main page: mix and need text unchanged");
      await p.fill("#rm", "6"); ok(/^\+3:35$/.test(await txt(p, "#ogap")) && await p.locator("#ogap").getAttribute("class") === "bad", "main page: behind goal shows + gap in the 'bad' class");
      await p.click("#embedcopy");
      ok((await txt(p, "#embedcopy")) === "Copied" && await p.evaluate(() => navigator.clipboard.readText()) === snip, "Copy code puts the exact snippet on the clipboard and says Copied");
      ok(errs.length === 0, "main page: no page errors " + errs.join(";"));
      await ctx.close(); }
    await b.close();
  }
  srv.close();
}
console.log(bad ? "\n" + bad + " FAILED" : "\nall ok");
process.exit(bad ? 1 : 0);
