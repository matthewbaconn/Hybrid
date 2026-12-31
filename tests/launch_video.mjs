// The launch video on the homepage (home/index.html, api/range.mjs): never before midnight New York time on January 1, 2027, no empty spot when a file is
// missing, no sound and no download until someone taps, and iPhones get the parts they ask for.   node tests/launch_video.mjs   (SHOTS=<folder>, STAND_IN=<folder of files>)
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import { chromium } from "playwright";
import { rangeOf, withRange } from "../api/range.mjs"; import { logoHtml, logoPath, LOGO_START } from "../api/logo_switch.mjs"; import { sharedRoot } from "../api/domains.mjs";
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), ".."), STAND = process.env.STAND_IN || "", SH = process.env.SHOTS || "";
let bad = 0; const t = (ok, name) => { if (!ok) bad++; console.log((ok ? "ok   " : "FAIL ") + name); };
const NAMES = ["launch-video.mp4", "launch-video-phone.mp4", "launch-video-1280.webp", "launch-video-640.webp"];

/* 1. the files (the real ones, unless STAND_IN is given) */
const at = n => path.join(STAND || path.join(ROOT, "home"), n), have = NAMES.filter(n => fs.existsSync(at(n)));
if (!STAND){ t(have.length === NAMES.length, "the final video and its pictures are in home/ " + NAMES.filter(n => !have.includes(n)));
  for (const n of have) t(fs.statSync(at(n)).size < (/mp4/.test(n) ? 24e6 : 150e3), n + " is small enough (" + Math.round(fs.statSync(at(n)).size / 1e3) + " KB; Cloudflare Pages takes no file over 25 MB)"); }

/* 2. parts of a file, the way iPhone Safari asks */
const ten = () => new Response("0123456789", {headers: {"Content-Type": "video/mp4", ETag: '"a"'}}), ask = (range, o = {}) => withRange(new Request("https://x/v.mp4", {method: o.method || "GET", headers: {...(range ? {Range: range} : {}), ...o.h}}), o.res || ten());
{ let r = await ask("bytes=0-1"); t(r.status === 206 && r.headers.get("Content-Range") === "bytes 0-1/10" && r.headers.get("Content-Length") === "2" && await r.text() === "01", "the first two bytes: 206, Safari's opening question");
  r = await ask("bytes=4-"); t(r.status === 206 && await r.text() === "456789", "from the middle to the end"); r = await ask("bytes=-3"); t(await r.text() === "789", "the last three");
  r = await ask("bytes=8-99"); t(r.headers.get("Content-Range") === "bytes 8-9/10" && await r.text() === "89", "past the end is cut to the end"); r = await ask("bytes=10-"); t(r.status === 416 && r.headers.get("Content-Range") === "bytes */10", "outside the file: 416");
  r = await ask(""); t(r.status === 200 && r.headers.get("Accept-Ranges") === "bytes" && await r.text() === "0123456789", "no range: the whole file"); r = await ask("bytes=0-1,4-5"); t(r.status === 200 && await r.text() === "0123456789", "several ranges: the whole file");
  r = await ask("bytes=0-1", {h: {"If-Range": '"old"'}}); t(r.status === 200, "a changed file is sent whole"); r = await ask("bytes=0-1", {res: new Response("no", {status: 404})}); t(r.status === 404, "a missing file stays missing"); t(rangeOf("bytes=5-2", 10) === null && rangeOf("junk", 10) === null, "nonsense is ignored"); }

/* 3. the page */
const T = {".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".mp4": "video/mp4", ".webm": "video/webm", ".woff2": "font/woff2"};
const serve = (port, on, drop = []) => new Promise(ok => { const s = http.createServer((q, r) => { let p = q.url.split("?")[0]; if (p === "/") p = "/index.html"; const n = p.slice(1); if (!path.extname(p)) p += ".html";
  const file = NAMES.includes(n) ? (drop.includes(n) ? "" : at(n)) : path.join(ROOT, logoPath((sharedRoot(p) ? "" : "/home") + p, on ? LOGO_START : LOGO_START - 1)); if (!file || !fs.existsSync(file)) return r.writeHead(404).end();
  const b = fs.readFileSync(file); r.writeHead(200, {"content-type": T[path.extname(file)] || "application/octet-stream"}); r.end(on && /\.html$/.test(file) ? logoHtml(b.toString()) : b); }).listen(port, () => ok(s)); });
const S = [await serve(8181, false), await serve(8182, true), await serve(8183, true, NAMES), await serve(8184, true, NAMES.filter(n => /mp4/.test(n)))], b = await chromium.launch();
const open = async (port, when, w = 390, theme = "dark") => { const x = await b.newContext({viewport: w < 500 ? {width: w, height: 844} : {width: w, height: 800}, isMobile: w < 500, hasTouch: w < 500, deviceScaleFactor: SH ? 2 : 1, serviceWorkers: "block"}), p = await x.newPage(); p.errs = []; p.asked = [];
  p.on("pageerror", e => p.errs.push(e.message)); p.on("request", r => { if (/launch-video/.test(r.url())) p.asked.push(r.url().split("/").pop()); }); await p.route(/^https?:\/\/(?!localhost)/, r => r.abort());
  await p.addInitScript(o => { localStorage.setItem("hy-theme", o.theme); const D = Date, off = o.when - D.now(); globalThis.Date = class extends D { constructor(...a){ super(...(a.length ? a : [D.now() + off])); } static now(){ return D.now() + off; } }; }, {when, theme});
  await p.goto("http://localhost:" + port + "/"); await p.waitForTimeout(700); return p; };
const look = p => p.evaluate(() => { const s = document.getElementById("lv"), i = s && s.querySelector("img"), v = s && s.querySelector("video"); return {on: !!s && !s.hidden && s.offsetHeight > 0, pic: !!i && i.naturalWidth > 0, v: !!v, over: document.documentElement.scrollWidth - innerWidth}; });
const M = LOGO_START;
{ const p = await open(8181, M - 60e3), a = await look(p); t(!a.on && !p.asked.length && !p.errs.length, "a minute before midnight: nothing shows and nothing of it is asked for " + p.errs); await p.context().close(); }
await Promise.all([320, 390, 1280].flatMap(w => ["dark", "light"].map(async theme => { const p = await open(8182, M + 1000, w, theme), a = await look(p), N = w + " wide, " + theme + ": ";
  t(a.on && a.pic && !a.v && a.over <= 0 && p.asked.every(x => /webp/.test(x)) && !p.errs.length, N + "after midnight the picture shows, no video is loaded " + p.errs);
  await p.evaluate(() => document.getElementById("lv").scrollIntoView({block: "center", behavior: "instant"})); await p.waitForTimeout(500);
  if (w < 500){ const k = await p.evaluate(() => { const s = document.getElementById("stk"), r = s.getBoundingClientRect(), f = document.querySelector(".lv-f").getBoundingClientRect(); const c = document.querySelector(".hero .ctas").getBoundingClientRect(), stick = s.classList.contains("show") && r.bottom <= innerHeight; return {hero: c.bottom > 80, stick, clear: !stick || f.bottom <= r.top}; }); t((k.hero || k.stick) && k.clear, N + "a sign-up button is on the screen with the video and never over it " + JSON.stringify(k)); }
  if (SH && w !== 320) await p.screenshot({path: path.join(SH, (w < 500 ? "phone" : "computer") + "-" + theme + ".png")});
  await p.click(".lv-p"); await p.waitForTimeout(900); const v = await p.evaluate(() => { const v = document.querySelector("#lv video"), g = document.querySelector(".bgv .lo"); return v && {src: v.src.split("/").pop(), muted: v.muted, ctl: v.controls, inl: v.playsInline, t: v.currentTime, err: v.error && v.error.message, bg: g.paused, h: Math.round(v.getBoundingClientRect().height)}; });
  t(v && v.src === (w > 760 ? "launch-video.mp4" : "launch-video-phone.mp4") && !v.muted && v.ctl && v.inl && v.t > 0 && v.bg && v.h > 100, N + "a tap plays it with sound and controls, and the background video stops " + JSON.stringify(v)); await p.context().close(); })));
{ const p = await open(8183, M + 1000), a = await look(p); t(!a.on && !p.errs.length, "files missing: no empty spot"); await p.context().close(); }
{ const p = await open(8184, M + 1000), a = await look(p); await p.click(".lv-p"); await p.waitForTimeout(500); t(a.on && !(await look(p)).on, "picture there but no video: the section goes when tapped"); await p.context().close(); }
await b.close(); S.forEach(s => s.close()); console.log(bad ? bad + " FAILED" : "launch video: all checks pass"); process.exit(bad ? 1 : 0);
